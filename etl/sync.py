"""Periodic Carbon FUP extraction and PostgreSQL aggregation for the dashboard."""

from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta
import hashlib
import json
import logging
from pathlib import Path
import os
import re
import sys
import time
from typing import Any
from zoneinfo import ZoneInfo

try:
    import fcntl
except ImportError:  # pragma: no cover - Windows development only
    fcntl = None

from .carbon_client import CarbonJdbcClient, CarbonQueryError, validate_identifier
from .postgres import connect, ensure_schema, execute_values
from .transform import build_area_summary, build_daily_summary, build_15min_summary, build_detail_rows


LOG = logging.getLogger("unlimited-fup-carbon-sync")
PIPELINE_NAME = "unlimited_package_user_care"
SOURCE_STATE_VERSION = 1
MISSING_TABLE_MARKERS = (
    "table or view not found",
    "table not found",
)


@contextmanager
def sync_lock(path: Path, wait_seconds: int = 0, poll_seconds: float = 5.0):
    """Acquire the sync lock, retrying up to wait_seconds before giving up."""
    path.parent.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + max(0, wait_seconds)
    with path.open("a+", encoding="utf-8") as handle:
        locked = False
        try:
            while True:
                if fcntl is not None:
                    try:
                        fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                        break
                    except BlockingIOError:
                        pass
                else:  # pragma: no cover - target ETL runs on Linux
                    import msvcrt

                    handle.seek(0)
                    handle.write("0")
                    handle.flush()
                    handle.seek(0)
                    try:
                        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
                        break
                    except OSError:
                        pass
                if time.monotonic() >= deadline:
                    yield False
                    return
                LOG.info("同步锁被占用，%.0f 秒后重试: %s", poll_seconds, path)
                time.sleep(poll_seconds)
            locked = True
            yield True
        finally:
            if locked:
                if fcntl is not None:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
                else:  # pragma: no cover
                    import msvcrt

                    handle.seek(0)
                    msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def load_config(path: Path) -> dict[str, Any]:
    config = json.loads(path.read_text(encoding="utf-8"))
    postgres = config.setdefault("postgres", {})
    for key, env_name in {
        "host": "UNLIMITED_PG_HOST",
        "port": "UNLIMITED_PG_PORT",
        "user": "UNLIMITED_PG_USER",
        "password": "UNLIMITED_PG_PASSWORD",
        "database": "UNLIMITED_PG_DATABASE",
    }.items():
        if os.environ.get(env_name):
            postgres[key] = os.environ[env_name]
    return config


def system_timezone_name() -> str:
    """Return the server-local IANA timezone on SLES/Linux deployments."""
    if os.name != "nt":
        try:
            resolved = Path("/etc/localtime").resolve().as_posix()
            match = re.search(r"(?:share/zoneinfo|zoneinfo)/([^/]+(?:/[^/]+)*)$", resolved)
            if match:
                return match.group(1)
        except OSError:
            pass
    return time.tzname[0]


def configured_timezone(config: dict[str, Any]) -> tzinfo:
    configured = str(config.get("sync", {}).get("timezone", "")).strip()
    if configured:
        return ZoneInfo(configured)
    server_zone = system_timezone_name()
    try:
        return ZoneInfo(server_zone)
    except Exception:
        # Development on Windows may expose a Windows tz label.  Production
        # SLES uses /etc/localtime, which yields an IANA zone above.
        return datetime.now().astimezone().tzinfo


def aged_dates(dates: list[date], today: date) -> list[date]:
    # Carbon EDR source ages within hours: a past-date rebuild would wipe
    # accumulated dashboard history, so batch sync must never target one.
    return [d for d in dates if d < today]

def target_dates(args: argparse.Namespace, config: dict[str, Any]) -> list[date]:
    if args.date:
        return [args.date]
    if args.start or args.end:
        if not args.start or not args.end:
            raise ValueError("--start 和 --end 必须同时提供")
        if args.start > args.end:
            raise ValueError("--start 不能晚于 --end")
        cursor, end = args.start, args.end
        result = []
        while cursor <= end:
            result.append(cursor)
            cursor += timedelta(days=1)
        return result

    timezone = configured_timezone(config)
    yesterday = datetime.now(timezone).date() - timedelta(days=1)
    lookback = max(1, int(args.lookback_days if args.lookback_days is not None else config.get("sync", {}).get("lookback_days", 1)))
    return [yesterday - timedelta(days=offset) for offset in range(lookback - 1, -1, -1)]


def month_suffix(value: date) -> int:
    return (value.year - 1970) * 12 + value.month - 1


def epoch_day_suffix(value: date) -> int:
    return (value - date(1970, 1, 1)).days


def fup_table_for(value: date) -> str:
    return f"dc_run.edr_upcf_{month_suffix(value)}"


def s1mme_table_for(value: date) -> str:
    return f"ps.detail_cdr_s1mme_{epoch_day_suffix(value)}"


def gbiups_table_for(value: date) -> str:
    return f"ps.detail_cdr_gbiups_{epoch_day_suffix(value)}"


def aiu_mm_table_for(value: date) -> str:
    return f"cs.tdr_aiu_mm_{epoch_day_suffix(value)}"


def state_path(config: dict[str, Any]) -> Path:
    state_dir = Path(config.get("sync", {}).get("state_dir", "./etl-state"))
    configured = config.get("sync", {}).get("source_state_file")
    return Path(configured) if configured else state_dir / "fup-source-state.json"


def load_state(path: Path) -> dict[str, Any] | None:
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        raise RuntimeError(f"无法读取源数据状态文件: {path}") from exc
    return state if state.get("version") == SOURCE_STATE_VERSION else None


def save_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {**state, "version": SOURCE_STATE_VERSION}
    temp_path = path.with_suffix(path.suffix + ".tmp")
    temp_path.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(temp_path, 0o600)
    except OSError:
        pass
    temp_path.replace(path)


def _missing_table(exc: CarbonQueryError) -> bool:
    """Only treat catalog-level table absence as a missing table.

    A transient HDFS ``File does not exist`` error must not be mistaken for a
    missing Carbon table; it means the rolling source was unstable.
    """
    message = str(exc).casefold()
    return (
        "table or view not found" in message
        or "table not found" in message
    )


def source_count(client: CarbonJdbcClient, table: str, target_date: date) -> int:
    sql = f"SELECT COUNT(1) AS source_row_count FROM {validate_identifier(table)} WHERE TIME = '{target_date.isoformat()}'"
    rows = client.query_rows(sql, max_rows=2)
    if len(rows) != 1:
        raise CarbonQueryError("FUP 源表行数查询没有返回唯一结果")
    return int(str(rows[0]["source_row_count"]).replace(",", ""))


def detail_sql(
    fup_table: str,
    s1mme_table: str,
    target_date: date,
    *,
    include_location: bool = True,
    window_start: datetime | None = None,
    window_end: datetime | None = None,
    fup_window: bool = True,
) -> str:
    fup = validate_identifier(fup_table)
    predicate = f"""
      (
           (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
      )
    """
    first_rows = f"""
      SELECT
        SubscriberIdentifier,
        TIME_WITH_MILLISECONDS,
        substr(SubscriberIdentifier, 4) AS msisdn,
        CASE
          WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
          THEN 'monthly'
          WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
          THEN 'weekly'
          WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
          THEN 'daily'
          WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
          THEN 'two_hourly'
          WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
          THEN 'hourly'
        END AS pkg
      FROM {fup}
      WHERE TIME = '{target_date.isoformat()}'
        AND {predicate}
    """
    if fup_window and window_start is not None and window_end is not None:
        first_rows += f"""
          AND TIME_WITH_MILLISECONDS >= '{window_start.strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]}'
          AND TIME_WITH_MILLISECONDS <  '{window_end.strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]}'
        """
    if not include_location:
        return f"""
          SELECT
            f.SubscriberIdentifier,
            f.msisdn,
            f.pkg,
            f.first_throttle_time,
            CAST(NULL AS STRING) AS sai_cgi_ecgi,
            CAST(NULL AS STRING) AS dim_cgisai,
            CAST(NULL AS STRING) AS cell_name,
            CAST(NULL AS STRING) AS layer3name,
            CAST(NULL AS DOUBLE) AS xpos,
            CAST(NULL AS DOUBLE) AS ypos
          FROM (
            SELECT SubscriberIdentifier, msisdn, pkg, MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
            FROM ({first_rows}) source_rows
            GROUP BY SubscriberIdentifier, msisdn, pkg
          ) f
        """.strip()

    s1mme = validate_identifier(s1mme_table)
    gbiups = validate_identifier(gbiups_table_for(target_date))
    aiumm = validate_identifier(aiu_mm_table_for(target_date))
    query_body = f"""
      SELECT
        f.SubscriberIdentifier,
        f.msisdn,
        f.pkg,
        f.first_throttle_time,
        s.location.sai_cgi_ecgi AS sai_cgi_ecgi,
        s.location.layer3id AS layer3id,
        g.location.sai_cgi_ecgi AS gbiups_sai_cgi_ecgi,
        a.msisdn AS aiu_msisdn,
        COALESCE(s.location.sai_cgi_ecgi, g.location.sai_cgi_ecgi, a.location.sai_cgi_ecgi) AS sai_cgi_ecgi,
        COALESCE(s.location.layer3id, g.location.layer3id, a.location.layer3id) AS layer3id,
        d.cgisai AS dim_cgisai,
        d.cell_name AS cell_name,
        d.layer3name AS layer3name,
        d.layer4name AS layer4name,
        -- dim_loc_cgisai stores micro-degrees (lon*1e6, lat*1e6), NOT web mercator meters
        (d.xpos / 1000000.0) AS xpos,
        (d.ypos / 1000000.0) AS ypos
      FROM (
        SELECT
          SubscriberIdentifier,
          msisdn,
          pkg,
          MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
        FROM ({first_rows}) source_rows
        GROUP BY SubscriberIdentifier, msisdn, pkg
      ) f
      LEFT JOIN (
        SELECT
          msisdn,
          MAX_BY(
            STRUCT(
              sai_cgi_ecgi AS sai_cgi_ecgi,
              layer3id AS layer3id
            ),
            STRUCT(proc_starttime, proc_starttime_msec)
          ) AS location
        FROM {s1mme}
        WHERE msisdn IS NOT NULL AND msisdn <> ''
    """
    query_body += f"""
        GROUP BY msisdn
      ) s
      ON f.msisdn = s.msisdn
      LEFT JOIN (
        SELECT
          msisdn,
          MAX_BY(
            STRUCT(
              sai_cgi_ecgi AS sai_cgi_ecgi,
              layer3id AS layer3id
            ),
            STRUCT(proc_starttime, proc_starttime_msec)
          ) AS location
        FROM {gbiups}
        WHERE msisdn IS NOT NULL AND msisdn <> ''
        GROUP BY msisdn
      ) g
        ON f.msisdn = g.msisdn
      LEFT JOIN (
        SELECT
          msisdn,
          MAX_BY(
            STRUCT(
              concat(mcc, mnc, lac, ci) AS sai_cgi_ecgi,
              layer3id AS layer3id
            ),
            STRUCT(starttime, millisec)
          ) AS location
        FROM {aiumm}
        WHERE msisdn IS NOT NULL AND msisdn <> ''
        GROUP BY msisdn
      ) a
        ON f.msisdn = a.msisdn
      LEFT JOIN (
        SELECT
          CGISAI,
          MAX(CELL_NAME) AS cell_name,
          MAX(Layer3Name) AS layer3name,
          MAX(Layer4Name) AS layer4name,
          MAX(XPOS) AS xpos,
          MAX(YPOS) AS ypos
        FROM nethouse.dim_loc_cgisai
        GROUP BY CGISAI
      ) d
        ON COALESCE(s.location.sai_cgi_ecgi, g.location.sai_cgi_ecgi, a.location.sai_cgi_ecgi) = d.CGISAI
    """
    return query_body.strip()


def collect_details(
    client: CarbonJdbcClient,
    config: dict[str, Any],
    target_date: date,
    timezone_name: str,
    *,
    window_start: datetime | None = None,
    window_end: datetime | None = None,
) -> tuple[list[Any], str, str]:
    fup_table = fup_table_for(target_date)
    s1mme_table = s1mme_table_for(target_date)
    max_rows = int(config.get("carbon", {}).get("max_rows", 100000))
    try:
        # Business rule: location = the subscriber's latest signaling record,
        # regardless of age, so the CDR subqueries carry no time bounds.  The
        # window args only slice FUP events for the live 15-minute refresh.
        rows = client.query_rows(
            detail_sql(
                fup_table, s1mme_table, target_date,
                window_start=window_start, window_end=window_end,
            ),
            max_rows=max_rows,
        )
    except CarbonQueryError as exc:
        if not _missing_table(exc):
            raise
        LOG.warning("位置日表不可用，仅导入 FUP 限速明细: %s (%s)", s1mme_table, exc)
        rows = client.query_rows(
            detail_sql(
                fup_table, s1mme_table, target_date, include_location=False,
                window_start=window_start, window_end=window_end,
            ),
            max_rows=max_rows,
        )
    details = build_detail_rows(rows, target_date, timezone_name, fup_table, s1mme_table)
    return details, fup_table, s1mme_table


def detail_values(details: list[Any]) -> list[tuple[Any, ...]]:
    return [
        (
            item.stat_date,
            item.subscriber_identifier,
            item.msisdn,
            item.pack_type,
            item.first_throttle_time,
            item.sai_cgi_ecgi,
            item.home_cell,
            item.area_name,
            item.longitude,
            item.latitude,
            item.location_status,
            item.event_id,
            item.source_fup_table,
            item.source_s1mme_table,
        )
        for item in details
    ]


def daily_values(rows: list[dict[str, Any]]) -> list[tuple[Any, ...]]:
    return [
        (
            row["stat_date"], row["monthly_count"], row["weekly_count"], row["daily_count"],
            row["two_hour_count"], row["hourly_count"], row["total_count"], row["distinct_user_count"],
        )
        for row in rows
    ]


def fifteen_values(rows: list[dict[str, Any]]) -> list[tuple[Any, ...]]:
    return [
        (
            row["window_start"], row["window_end"], row["monthly_count"], row["weekly_count"],
            row["daily_count"], row["two_hour_count"], row["hourly_count"], row["total_count"],
        )
        for row in rows
    ]


def area_values(rows: list[dict[str, Any]]) -> list[tuple[Any, ...]]:
    return [
        (
            row["stat_date"], row["area_name"], row["monthly_count"], row["weekly_count"],
            row["daily_count"], row["two_hour_count"], row["hourly_count"], row["total_count"],
        )
        for row in rows
    ]


def write_sync(
    connection,
    details: list[Any],
    process_dates: list[date],
    timezone_name: str,
    unknown_area_count: int,
    coordinate_count: int,
) -> None:
    if not process_dates:
        return
    detail_rows = detail_values(details)
    daily_rows = daily_values(build_daily_summary(details))
    fifteen_rows = fifteen_values(build_15min_summary(details))
    area_rows = area_values(build_area_summary(details))

    with connection:
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM dashboard.fup_user_detail WHERE stat_date = ANY(%s)", [sorted(process_dates)])
            execute_values(
                cursor,
                """INSERT INTO dashboard.fup_user_detail
                   (stat_date, subscriber_identifier, msisdn, pack_type, first_throttle_time,
                    sai_cgi_ecgi, home_cell, area_name, longitude, latitude,
                    location_status, event_id, source_fup_table, source_s1mme_table)
                   VALUES %s""",
                detail_rows,
            )
            cursor.execute("DELETE FROM dashboard.fup_daily_summary WHERE stat_date = ANY(%s)", [sorted(process_dates)])
            execute_values(
                cursor,
                """INSERT INTO dashboard.fup_daily_summary
                   (stat_date, monthly_count, weekly_count, daily_count, two_hour_count,
                    hourly_count, total_count, distinct_user_count)
                   VALUES %s""",
                daily_rows,
            )
            cursor.execute(
                "DELETE FROM dashboard.fup_15min_summary WHERE window_start >= %s AND window_start < %s",
                [
                    datetime.combine(process_dates[0], datetime.min.time()).astimezone(configured_timezone({"sync": {"timezone": timezone_name}})),
                    datetime.combine(process_dates[-1] + timedelta(days=1), datetime.min.time()).astimezone(configured_timezone({"sync": {"timezone": timezone_name}})),
                ],
            )
            execute_values(
                cursor,
                """INSERT INTO dashboard.fup_15min_summary
                   (window_start, window_end, monthly_count, weekly_count, daily_count,
                    two_hour_count, hourly_count, total_count)
                   VALUES %s""",
                fifteen_rows,
            )
            cursor.execute("DELETE FROM dashboard.fup_area_summary WHERE stat_date = ANY(%s)", [sorted(process_dates)])
            execute_values(
                cursor,
                """INSERT INTO dashboard.fup_area_summary
                   (stat_date, area_name, monthly_count, weekly_count, daily_count,
                    two_hour_count, hourly_count, total_count)
                   VALUES %s""",
                area_rows,
            )
            cursor.execute(
                """INSERT INTO dashboard.etl_sync_state
                   (pipeline_name, last_success_at, target_dates, detail_row_count,
                    unknown_area_count, coordinate_count, last_error)
                   VALUES (%s, now(), %s, %s, %s, %s, null)
                   ON CONFLICT (pipeline_name) DO UPDATE SET
                     last_success_at = excluded.last_success_at,
                     target_dates = excluded.target_dates,
                     detail_row_count = excluded.detail_row_count,
                     unknown_area_count = excluded.unknown_area_count,
                     coordinate_count = excluded.coordinate_count,
                     last_error = null""",
                [PIPELINE_NAME, len(process_dates), len(details), unknown_area_count, coordinate_count],
            )


def write_live_sync(
    connection,
    details: list[Any],
    target_date: date,
    timezone_name: str,
    unknown_area_count: int,
    coordinate_count: int,
) -> int:
    """Accumulate rolling Carbon rows without deleting already captured details."""
    detail_rows = detail_values(details)
    inserted_rows = 0
    with connection:
        with connection.cursor() as cursor:
            if detail_rows:
                execute_values(
                    cursor,
                    """INSERT INTO dashboard.fup_user_detail
                       (stat_date, subscriber_identifier, msisdn, pack_type, first_throttle_time,
                        sai_cgi_ecgi, home_cell, area_name, longitude, latitude,
                        location_status, event_id, source_fup_table, source_s1mme_table)
                       VALUES %s
                       ON CONFLICT (stat_date, subscriber_identifier, pack_type) DO NOTHING""",
                    detail_rows,
                )
                inserted_rows = cursor.rowcount

            # Rebuild the date's aggregates from all rows already captured in
            # PostgreSQL.  This preserves rows seen in previous rolling batches.
            cursor.execute("DELETE FROM dashboard.fup_daily_summary WHERE stat_date = %s", [target_date])
            cursor.execute(
                """INSERT INTO dashboard.fup_daily_summary
                   (stat_date, monthly_count, weekly_count, daily_count, two_hour_count,
                    hourly_count, total_count, distinct_user_count)
                   SELECT stat_date,
                          COUNT(*) FILTER (WHERE pack_type = 'MONTHLY'),
                          COUNT(*) FILTER (WHERE pack_type = 'WEEKLY'),
                          COUNT(*) FILTER (WHERE pack_type = 'DAILY'),
                          COUNT(*) FILTER (WHERE pack_type = 'TWO_HOUR'),
                          COUNT(*) FILTER (WHERE pack_type = 'HOURLY'),
                          COUNT(*),
                          COUNT(DISTINCT subscriber_identifier)
                   FROM dashboard.fup_user_detail
                   WHERE stat_date = %s
                   GROUP BY stat_date""",
                [target_date],
            )

            cursor.execute(
                """DELETE FROM dashboard.fup_15min_summary
                   WHERE window_start >= %s AND window_start < %s""",
                [
                    datetime.combine(target_date, datetime.min.time()).astimezone(ZoneInfo(timezone_name)),
                    datetime.combine(target_date + timedelta(days=1), datetime.min.time()).astimezone(ZoneInfo(timezone_name)),
                ],
            )
            cursor.execute(
                """WITH local_times AS (
                     SELECT
                       event_id,
                       first_throttle_time AT TIME ZONE %s AS local_time
                     FROM dashboard.fup_user_detail
                     WHERE stat_date = %s
                   ), windows AS (
                     SELECT
                       event_id,
                       date_trunc('hour', local_time)
                         + make_interval(mins => (FLOOR(EXTRACT(MINUTE FROM local_time) / 15) * 15)::integer)
                         AS window_start_local
                     FROM local_times
                   )
                   INSERT INTO dashboard.fup_15min_summary
                   (window_start, window_end, monthly_count, weekly_count, daily_count,
                    two_hour_count, hourly_count, total_count)
                   SELECT
                     window_start_local AT TIME ZONE %s,
                     window_start_local AT TIME ZONE %s + INTERVAL '15 minutes',
                     COUNT(*) FILTER (WHERE d.pack_type = 'MONTHLY'),
                     COUNT(*) FILTER (WHERE d.pack_type = 'WEEKLY'),
                     COUNT(*) FILTER (WHERE d.pack_type = 'DAILY'),
                     COUNT(*) FILTER (WHERE d.pack_type = 'TWO_HOUR'),
                     COUNT(*) FILTER (WHERE d.pack_type = 'HOURLY'),
                     COUNT(*)
                   FROM windows w
                   JOIN dashboard.fup_user_detail d
                     ON d.event_id = w.event_id
                    AND d.stat_date = %s
                   GROUP BY window_start_local
                   ORDER BY window_start_local""",
                [timezone_name, target_date, timezone_name, timezone_name, target_date],
            )

            cursor.execute("DELETE FROM dashboard.fup_area_summary WHERE stat_date = %s", [target_date])
            cursor.execute(
                """INSERT INTO dashboard.fup_area_summary
                   (stat_date, area_name, monthly_count, weekly_count, daily_count,
                    two_hour_count, hourly_count, total_count)
                   SELECT stat_date, area_name,
                          COUNT(*) FILTER (WHERE pack_type = 'MONTHLY'),
                          COUNT(*) FILTER (WHERE pack_type = 'WEEKLY'),
                          COUNT(*) FILTER (WHERE pack_type = 'DAILY'),
                          COUNT(*) FILTER (WHERE pack_type = 'TWO_HOUR'),
                          COUNT(*) FILTER (WHERE pack_type = 'HOURLY'),
                          COUNT(*)
                   FROM dashboard.fup_user_detail
                   WHERE stat_date = %s
                   GROUP BY stat_date, area_name""",
                [target_date],
            )

            cursor.execute(
                """INSERT INTO dashboard.etl_sync_state
                   (pipeline_name, last_success_at, target_dates, detail_row_count,
                    unknown_area_count, coordinate_count, last_error)
                   VALUES ('unlimited_package_user_care_live', now(), 1, %s, %s, %s, null)
                   ON CONFLICT (pipeline_name) DO UPDATE SET
                     last_success_at = excluded.last_success_at,
                     target_dates = excluded.target_dates,
                     detail_row_count = excluded.detail_row_count,
                     unknown_area_count = excluded.unknown_area_count,
                     coordinate_count = excluded.coordinate_count,
                     last_error = null""",
                [len(details), unknown_area_count, coordinate_count],
            )
    return inserted_rows


def _state_key(fup_table: str, target_date: date) -> str:
    return f"{fup_table}|{target_date.isoformat()}"


def live_source_dates(now: datetime, cross_day_minutes: int) -> list[date]:
    """Return source dates to refresh, including the previous date after midnight."""
    dates = [now.date()]
    day_start = datetime.combine(now.date(), datetime.min.time(), tzinfo=now.tzinfo)
    if now - day_start < timedelta(minutes=max(0, int(cross_day_minutes))):
        dates.insert(0, now.date() - timedelta(days=1))
    return dates


def live_window_for_date(
    target_date: date,
    window_start: datetime,
    window_end: datetime,
    cross_day_minutes: int,
) -> tuple[datetime, datetime]:
    """Clamp the rolling window; previous dates only recheck their late-night tail."""
    day_start = datetime.combine(target_date, datetime.min.time(), tzinfo=window_start.tzinfo)
    day_end = datetime.combine(target_date + timedelta(days=1), datetime.min.time(), tzinfo=window_start.tzinfo)
    if target_date < window_end.date():
        grace = timedelta(minutes=max(0, int(cross_day_minutes)))
        return day_end - grace, min(window_end, day_end)
    return max(window_start, day_start), window_end


def run(config_path: Path, args: argparse.Namespace) -> int:
    config = load_config(config_path)
    timezone = configured_timezone(config)
    timezone_name = str(timezone)
    dates = target_dates(args, config)
    if not args.live_15min:
        today = datetime.now(timezone).date()
        aged = aged_dates(dates, today)
        if aged:
            LOG.error(
                '拒绝同步历史日期 %s：Carbon EDR 源数小时内老化，历史重建会清空已积累的看板数据。'
                ' 仅允许 live 增量（当天）。',
                ','.join(map(str, aged)),
            )
            return 1
    state_dir = Path(config.get("sync", {}).get("state_dir", "./etl-state"))
    state_dir.mkdir(parents=True, exist_ok=True)
    lock_path = Path(config.get("sync", {}).get("lock_file", state_dir / "sync.lock"))
    state_file = state_path(config)
    previous_state = load_state(state_file) or {"fup_counts": {}}
    current_counts: dict[str, int] = dict(previous_state.get("fup_counts") or {})
    process_dates: list[date] = []
    all_details: list[Any] = []
    unknown_area_count = 0
    coordinate_count = 0

    lock_wait = max(0, int(config.get("sync", {}).get("lock_wait_seconds", 600)))
    with sync_lock(lock_path, wait_seconds=lock_wait) as acquired:
        if not acquired:
            LOG.warning("等待 %d 秒后仍未获得同步锁，本次跳过: %s", lock_wait, lock_path)
            return 0

        client = CarbonJdbcClient(config["carbon"], state_dir)
        connection = connect(config["postgres"])
        try:
            if args.init_schema:
                ensure_schema(connection, Path(__file__).resolve().parent / "schema.sql")
                LOG.info("PostgreSQL schema initialized")

            if args.live_15min:
                window_minutes = max(1, int(args.window_minutes))
                window_end = datetime.now(timezone)
                window_start = window_end - timedelta(minutes=window_minutes)
                source_dates = live_source_dates(window_end, args.cross_day_minutes)
                details_by_date: list[tuple[date, list[Any]]] = []
                for target_date in source_dates:
                    source_window_start, source_window_end = live_window_for_date(
                        target_date, window_start, window_end, args.cross_day_minutes
                    )
                    fup_table = fup_table_for(target_date)
                    s1mme_table = s1mme_table_for(target_date)
                    LOG.info(
                        "Live sync date=%s window=%s..%s fup=%s s1mme=%s",
                        target_date,
                        source_window_start.isoformat(timespec="milliseconds"),
                        source_window_end.isoformat(timespec="milliseconds"),
                        fup_table,
                        s1mme_table,
                    )
                    try:
                        details, _actual_fup_table, _actual_s1mme_table = collect_details(
                            client, config, target_date, timezone_name,
                            window_start=source_window_start,
                            window_end=source_window_end,
                        )
                    except CarbonQueryError as exc:
                        if _missing_table(exc):
                            LOG.warning("Carbon 日期表不可用，跳过 %s: %s", target_date, exc)
                            continue
                        raise
                    details_by_date.append((target_date, details))

                if not details_by_date:
                    return 0
                all_live_details = [item for _target_date, details in details_by_date for item in details]
                unknown_area_count = sum(
                    1 for item in all_live_details if item.area_name == "Unknown Area"
                )
                coordinate_count = sum(
                    1 for item in all_live_details
                    if item.location_status == "MATCHED_WITH_COORD"
                )
                LOG.info(
                    "Live extract dates=%s rows=%d coordinates=%d unknown_area=%d",
                    len(details_by_date), len(all_live_details), coordinate_count,
                    unknown_area_count,
                )
                if args.dry_run:
                    LOG.info("Dry run complete rows=%d", len(all_live_details))
                    return 0
                inserted_rows = 0
                for target_date, details in details_by_date:
                    inserted_rows += write_live_sync(
                        connection, details, target_date, timezone_name,
                        unknown_area_count, coordinate_count,
                    )
                LOG.info(
                    "Live sync committed dates=%s rows=%d inserted=%d coordinates=%d unknown_area=%d",
                    len(details_by_date), len(all_live_details), inserted_rows,
                    coordinate_count, unknown_area_count,
                )
                return 0

            for target_date in dates:
                fup_table = fup_table_for(target_date)
                state_key = _state_key(fup_table, target_date)
                try:
                    observed_source_count = source_count(client, fup_table, target_date)
                except CarbonQueryError as exc:
                    if _missing_table(exc):
                        LOG.warning("FUP 月表不可用，跳过 %s: %s", target_date, fup_table)
                        continue
                    raise
                current_counts[state_key] = observed_source_count
                previous_count = int((previous_state.get("fup_counts") or {}).get(state_key, -1))
                if observed_source_count == previous_count and not args.force:
                    LOG.info("跳过未变化日期 %s: source_rows=%d", target_date, observed_source_count)
                    continue
                if observed_source_count == 0:
                    LOG.warning("跳过空分区 %s: %s", target_date, fup_table)
                    continue

                LOG.info("同步 %s: fup_table=%s source_rows=%d", target_date, fup_table, observed_source_count)
                details, actual_fup_table, actual_s1mme_table = collect_details(
                    client, config, target_date, timezone_name
                )
                # The SQL selects the canonical table names.  Keep the actual
                # names in state even if a future helper routes a replacement.
                process_dates.append(target_date)
                all_details.extend(details)
                unknown_area_count += sum(1 for item in details if item.area_name == "Unknown Area")
                coordinate_count += sum(1 for item in details if item.location_status == "MATCHED_WITH_COORD")
                LOG.info(
                    "Extracted %s rows=%d coordinates=%d unknown_area=%d",
                    target_date, len(details), coordinate_count, unknown_area_count,
                )

            if args.dry_run:
                LOG.info(
                    "Dry run complete dates=%d process_dates=%d rows=%d coordinates=%d unknown_area=%d",
                    len(dates), len(process_dates), len(all_details), coordinate_count, unknown_area_count,
                )
                return 0

            write_sync(connection, all_details, process_dates, timezone_name, unknown_area_count, coordinate_count)
            save_state(state_file, {"fup_counts": current_counts})
            LOG.info(
                "Sync committed dates=%s process_dates=%d rows=%d coordinates=%d unknown_area=%d",
                len(dates), len(process_dates), len(all_details), coordinate_count, unknown_area_count,
            )
            return 0
        finally:
            connection.close()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Sync Carbon FUP data to PostgreSQL for the dashboard")
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--date", type=date.fromisoformat, help="Sync one source date")
    parser.add_argument("--start", type=date.fromisoformat, help="Inclusive range start")
    parser.add_argument("--end", type=date.fromisoformat, help="Inclusive range end")
    parser.add_argument("--lookback-days", type=int, help="Default rolling T-1 window size")
    parser.add_argument("--force", action="store_true", help="Rerun even when the Carbon partition row count is unchanged")
    parser.add_argument("--init-schema", action="store_true", help="Apply etl/schema.sql before synchronization")
    parser.add_argument("--live-15min", action="store_true", help="Refresh the current rolling 15-minute window")
    parser.add_argument("--window-minutes", type=int, default=15, help="Live extraction window size")
    parser.add_argument(
        "--cross-day-minutes", type=int, default=120,
        help="Minutes after midnight to also recheck the previous date's late-night rows"
    )
    parser.add_argument("--dry-run", action="store_true", help="Read and transform, but do not write PostgreSQL")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    logging.basicConfig(
        level=os.environ.get("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    try:
        return run(args.config, args)
    except Exception:
        LOG.exception("同步失败")
        return 1


if __name__ == "__main__":
    sys.exit(main())




