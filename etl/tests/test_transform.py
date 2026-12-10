import json
import unittest
from datetime import date, datetime
from zoneinfo import ZoneInfo

from etl.sync import fup_table_for, s1mme_table_for
from etl.transform import build_area_summary, build_daily_summary, build_15min_summary, build_detail_rows


class FupTransformTests(unittest.TestCase):
    def test_builds_detail_and_summaries(self):
        row = {
            "subscriberidentifier": "251928140502",
            "msisdn": "928140502",
            "pkg": "daily",
            "first_throttle_time": "2026-11-30 23:49:43.740",
            "location": json.dumps({"sai_cgi_ecgi": "251-01-1234", "layer3id": 35}),
            "dim_cgisai": "251-01-1234",
            "cell_name": "CELL-001",
            "layer3name": "AA",
            "xpos": "31.2357",
            "ypos": "30.0444",
        }
        details = build_detail_rows(
            [row],
            date(2026, 11, 30),
            "Africa/Cairo",
            "dc_run.edr_upcf_682",
            "ps.detail_cdr_s1mme_20787",
        )
        self.assertEqual(len(details), 1)
        detail = details[0]
        self.assertEqual(detail.pack_type, "DAILY")
        self.assertEqual(detail.area_name, "AA")
        self.assertEqual(detail.location_status, "MATCHED_WITH_COORD")
        self.assertEqual(detail.first_throttle_time, datetime(2026, 11, 30, 23, 49, 43, 740000, tzinfo=ZoneInfo("Africa/Cairo")))

        daily = build_daily_summary(details)
        self.assertEqual(daily[0]["total_count"], 1)
        self.assertEqual(daily[0]["daily_count"], 1)
        self.assertEqual(daily[0]["distinct_user_count"], 1)

        areas = build_area_summary(details)
        self.assertEqual(areas[0]["stat_date"], date(2026, 11, 30))
        self.assertEqual(areas[0]["area_name"], "AA")

        windows = build_15min_summary(details)
        self.assertEqual(windows[0]["window_start"].minute, 45)
        self.assertEqual(windows[0]["total_count"], 1)

    def test_source_table_suffixes(self):
        self.assertEqual(fup_table_for(date(2026, 11, 30)), "dc_run.edr_upcf_682")
        self.assertEqual(s1mme_table_for(date(2026, 11, 30)), "ps.detail_cdr_s1mme_20787")
        self.assertEqual(s1mme_table_for(date(2026, 12, 1)), "ps.detail_cdr_s1mme_20788")
        self.assertEqual(s1mme_table_for(date(2026, 12, 2)), "ps.detail_cdr_s1mme_20789")


if __name__ == "__main__":
    unittest.main()
