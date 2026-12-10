"""Transform Carbon FUP rows into the dashboard's PostgreSQL source grain."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone, tzinfo
import hashlib
import json
from typing import Any, Iterable, Mapping
from zoneinfo import ZoneInfo



def resolve_timezone(value: str | tzinfo) -> tzinfo:
    return ZoneInfo(value) if isinstance(value, str) else value

PACK_MAP = {
    "monthly": "MONTHLY",
    "weekly": "WEEKLY",
    "daily": "DAILY",
    "two_hourly": "TWO_HOUR",
    "hourly": "HOURLY",
}


@dataclass(frozen=True)
class FupDetail:
    stat_date: date
    subscriber_identifier: str
    msisdn: str
    pack_type: str
    first_throttle_time: datetime
    sai_cgi_ecgi: str | None
    home_cell: str
    area_name: str
    longitude: float | None
    latitude: float | None
    location_status: str
    event_id: str
    source_fup_table: str
    source_s1mme_table: str


def _value(row: Mapping[str, Any], name: str) -> Any:
    wanted = name.casefold()
    for key, value in row.items():
        if str(key).casefold() == wanted:
            return value
    return None


def clean_text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return None if not text or text.casefold() == "null" else text


def parse_float(value: Any) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def parse_source_datetime(value: Any, timezone: str | tzinfo) -> datetime | None:
    text = clean_text(value)
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace(" ", "T"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=resolve_timezone(timezone))
    return parsed.astimezone(resolve_timezone(timezone))


def parse_location(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    text = clean_text(value)
    if not text:
        return {}
    try:
        parsed = json.loads(text)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def normalise_pack(value: Any) -> str | None:
    return PACK_MAP.get(str(value or "").strip().casefold())


def _event_id(stat_date: date, subscriber: str, pack_type: str, occurred_at: datetime) -> str:
    seed = "|".join((
        stat_date.isoformat(),
        subscriber,
        pack_type,
        str(int(occurred_at.timestamp() * 1000)),
    ))
    return hashlib.md5(seed.encode("utf-8")).hexdigest()


def build_detail_rows(
    rows: Iterable[Mapping[str, Any]],
    target_date: date,
    timezone: str | tzinfo,
    fup_table: str,
    s1mme_table: str,
) -> list[FupDetail]:
    """Validate one Carbon aggregate row into one dashboard detail row."""

    target_tz = resolve_timezone(timezone)
    details: list[FupDetail] = []
    seen: set[tuple[str, str]] = set()

    for row in rows:
        subscriber = clean_text(_value(row, "subscriberidentifier")) or clean_text(_value(row, "subscriber_id"))
        msisdn = clean_text(_value(row, "msisdn"))
        pack_type = normalise_pack(_value(row, "pkg"))
        occurred_at = parse_source_datetime(_value(row, "first_throttle_time"), timezone)
        if not subscriber or not pack_type or occurred_at is None:
            continue
        if not msisdn and len(subscriber) > 3:
            msisdn = subscriber[3:]
        if not msisdn:
            continue

        key = (subscriber.casefold(), pack_type)
        if key in seen:
            continue
        seen.add(key)

        location = parse_location(_value(row, "location"))
        sai = clean_text(location.get("sai_cgi_ecgi"))
        dim_key = clean_text(_value(row, "dim_cgisai")) or sai
        home_cell = clean_text(_value(row, "cell_name")) or dim_key or sai or "Unknown Cell"
        area_name = clean_text(_value(row, "layer3name")) or "Unknown Area"
        longitude = parse_float(_value(row, "xpos"))
        latitude = parse_float(_value(row, "ypos"))

        if not sai and not dim_key:
            location_status = "NO_S1MME"
        elif not dim_key:
            location_status = "S1MME_NO_DIM"
        elif longitude is None or latitude is None:
            location_status = "S1MME_NO_COORD"
        else:
            location_status = "MATCHED_WITH_COORD"

        stat_date = occurred_at.astimezone(target_tz).date()
        if stat_date != target_date:
            continue

        details.append(
            FupDetail(
                stat_date=target_date,
                subscriber_identifier=subscriber,
                msisdn=msisdn,
                pack_type=pack_type,
                first_throttle_time=occurred_at,
                sai_cgi_ecgi=sai or dim_key,
                home_cell=home_cell,
                area_name=area_name,
                longitude=longitude,
                latitude=latitude,
                location_status=location_status,
                event_id=_event_id(target_date, subscriber, pack_type, occurred_at),
                source_fup_table=fup_table,
                source_s1mme_table=s1mme_table,
            )
        )

    details.sort(key=lambda item: (item.first_throttle_time, item.subscriber_identifier, item.pack_type))
    return details


PACK_KEYS = {
    "MONTHLY": "monthly_count",
    "WEEKLY": "weekly_count",
    "DAILY": "daily_count",
    "TWO_HOUR": "two_hour_count",
    "HOURLY": "hourly_count",
}


def _empty_counts() -> dict[str, int]:
    return {
        "monthly_count": 0,
        "weekly_count": 0,
        "daily_count": 0,
        "two_hour_count": 0,
        "hourly_count": 0,
        "total_count": 0,
    }


def _increment(counts: dict[str, int], detail: FupDetail) -> None:
    counts[PACK_KEYS[detail.pack_type]] += 1
    counts["total_count"] += 1


def build_daily_summary(details: Iterable[FupDetail]) -> list[dict[str, Any]]:
    by_date: dict[date, dict[str, int]] = defaultdict(_empty_counts)
    distinct: dict[date, set[str]] = defaultdict(set)
    for detail in details:
        by_date[detail.stat_date]
        _increment(by_date[detail.stat_date], detail)
        distinct[detail.stat_date].add(detail.subscriber_identifier.casefold())
    return [
        {
            "stat_date": stat_date,
            **counts,
            "distinct_user_count": len(distinct[stat_date]),
        }
        for stat_date, counts in sorted(by_date.items())
    ]


def floor_to_15_minutes(value: datetime) -> datetime:
    return value.replace(second=0, microsecond=0, minute=(value.minute // 15) * 15)


def build_15min_summary(details: Iterable[FupDetail]) -> list[dict[str, Any]]:
    by_window: dict[datetime, dict[str, int]] = defaultdict(_empty_counts)
    for detail in details:
        start = floor_to_15_minutes(detail.first_throttle_time)
        _increment(by_window[start], detail)
    return [
        {
            "window_start": start,
            "window_end": start + timedelta(minutes=15),
            **counts,
        }
        for start, counts in sorted(by_window.items())
    ]


def build_area_summary(details: Iterable[FupDetail]) -> list[dict[str, Any]]:
    by_date_area: dict[tuple[date, str], dict[str, int]] = defaultdict(_empty_counts)
    for detail in details:
        key = (detail.stat_date, detail.area_name)
        _increment(by_date_area[key], detail)
    return [
        {"stat_date": stat_date, "area_name": area_name, **counts}
        for (stat_date, area_name), counts in sorted(
            by_date_area.items(),
            key=lambda item: (item[0][0], -item[1]["total_count"], item[0][1]),
        )
    ]
