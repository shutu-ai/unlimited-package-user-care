import os
import re
import threading
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import etl.sync
from etl.sync import aged_dates, detail_sql, target_dates, month_suffix, live_source_dates, live_window_for_date

class FakeArgs:
    date = None
    start = None
    end = None
    lookback_days = None

class SyncSqlTests(unittest.TestCase):
    def test_detail_sql_uses_partition_layer3_and_single_statement(self):
        sql = detail_sql("dc_run.edr_upcf_682", "ps.detail_cdr_s1mme_20787", date(2026,11,30))
        self.assertIn("TIME = '2026-11-30'", sql)
        self.assertIn("FROM dc_run.edr_upcf_682", sql)
        self.assertIn("FROM ps.detail_cdr_s1mme_20787", sql)
        self.assertIn("Layer3Name", sql)
        self.assertNotIn("WITH ", sql.casefold())
        self.assertEqual(sql.count(";"), 0)

    def test_explicit_date_target(self):
        args = FakeArgs()
        args.date = date(2026,11,30)
        self.assertEqual(target_dates(args, {}), [date(2026,11,30)])

    def test_live_sql_filters_both_source_windows(self):
        start = datetime(2026, 12, 2, 10, 0)
        end = datetime(2026, 12, 2, 10, 15)
        sql = detail_sql(
            "dc_run.edr_upcf_683",
            "ps.detail_cdr_s1mme_20789",
            date(2026, 12, 2),
            window_start=start,
            window_end=end,
        )
        self.assertIn("TIME_WITH_MILLISECONDS >= '2026-12-02 10:00:00.000'", sql)
        self.assertIn("TIME_WITH_MILLISECONDS <  '2026-12-02 10:15:00.000'", sql)
        self.assertIn("concat(mcc, mnc, lac, ci)", sql)
        # Business rule: CDR location lookup is time-unbounded (latest record
        # wins), even for the live refresh.
        self.assertNotIn("FROM_UNIXTIME(", sql)


    def test_live_source_dates_include_previous_date_after_midnight(self):
        tz = timezone(timedelta(hours=3))
        early = datetime(2026, 12, 10, 0, 30, tzinfo=tz)
        late = datetime(2026, 12, 10, 2, 1, tzinfo=tz)
        self.assertEqual(
            live_source_dates(early, 120),
            [date(2026, 12, 9), date(2026, 12, 10)],
        )
        self.assertEqual(live_source_dates(late, 120), [date(2026, 12, 10)])

    def test_live_previous_date_window_covers_late_night_tail(self):
        tz = timezone(timedelta(hours=3))
        window_start = datetime(2026, 12, 9, 0, 30, tzinfo=tz)
        window_end = datetime(2026, 12, 10, 0, 30, tzinfo=tz)
        start, end = live_window_for_date(
            date(2026, 12, 9), window_start, window_end, 120
        )
        self.assertEqual(start, datetime(2026, 12, 9, 22, 0, tzinfo=tz))
        self.assertEqual(end, datetime(2026, 12, 10, 0, 0, tzinfo=tz))

    def test_detail_sql_falls_back_to_gbiups_and_aiu_mm(self):
        sql = detail_sql("dc_run.edr_upcf_682", "ps.detail_cdr_s1mme_20787", date(2026,11,30))
        self.assertIn("FROM ps.detail_cdr_gbiups_20787", sql)
        self.assertIn("FROM cs.tdr_aiu_mm_20787", sql)
        self.assertIn("concat(mcc, mnc, lac, ci)", sql)
        self.assertIn("COALESCE(s.location.sai_cgi_ecgi, g.location.sai_cgi_ecgi, a.location.sai_cgi_ecgi) = d.CGISAI", sql)

    def test_detail_sql_without_window_has_no_cdr_time_bound(self):
        sql = detail_sql("dc_run.edr_upcf_682", "ps.detail_cdr_s1mme_20787", date(2026,11,30))
        self.assertNotIn("FROM_UNIXTIME(", sql)


    def test_sync_lock_waits_for_holder_to_release(self):
        if os.name != "posix":
            self.skipTest("file-lock semantics are validated on the SLES target")
        with TemporaryDirectory() as directory:
            path = Path(directory) / "sync.lock"
            with sync_lock(path) as first:
                self.assertTrue(first)
                release = threading.Timer(1.0, first.__exit__, (None, None, None))
                release.start()
                with sync_lock(path, wait_seconds=10, poll_seconds=0.2) as second:
                    release.join()
                    self.assertTrue(second)

    def test_sync_module_avoids_shadowed_time_module(self):
        source = Path(etl.sync.__file__).read_text(encoding="utf-8")
        self.assertIsNone(re.search(r"\btime\.min\b", source))

    def test_location_lookup_is_time_unbounded(self):
        sql = detail_sql("dc_run.edr_upcf_682", "ps.detail_cdr_s1mme_20787", date(2026,11,30))
        self.assertNotIn("FROM_UNIXTIME(", sql)
        self.assertIn("GROUP BY msisdn", sql)

    def test_aged_dates_blocks_past_dates(self):
        today = date(2026, 12, 3)
        self.assertEqual(aged_dates([date(2026,12,2), today, date(2026,12,4)], today), [date(2026,12,2)])
        self.assertEqual(aged_dates([today], today), [])

    def test_month_suffix(self):
        self.assertEqual(month_suffix(date(2026,11,1)), 682)

if __name__ == "__main__":
    unittest.main()

