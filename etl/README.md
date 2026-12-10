# Unlimited FUP Carbon to PostgreSQL ETL

This job periodically extracts stable T-1 FUP records from Carbon and rebuilds
the dashboard's direct PostgreSQL source tables. It deliberately avoids today's
rolling Carbon partition.

## Grain

`dashboard.fup_user_detail` stores one row per:

```text
source date + subscriber identifier + package type
```

Only the first throttle time for that grain is retained. The Area field comes
from the confirmed business mapping:

```text
Area = nethouse.dim_loc_cgisai.Layer3Name
```

The S1-MME table suffix is the next day after the Unix epoch day, for example:

| Date | S1-MME table |
|---|---|
| 2026-11-30 | `ps.detail_cdr_s1mme_20787` |
| 2026-12-01 | `ps.detail_cdr_s1mme_20788` |

FUP monthly-table suffixes use month sequence from 1970-01, for example
`dc_run.edr_upcf_682` is 2026-11.

## Location sources

Location is resolved with source priority:

1. `ps.detail_cdr_s1mme_<epoch_day>` for LTE users.
2. `ps.detail_cdr_gbiups_<epoch_day>` for Gb/IuPS users.
3. `cs.tdr_aiu_mm_<epoch_day>` for A/IuCS / legacy users.

The latest record per MSISDN is selected by
`proc_starttime + proc_starttime_msec`. `Layer3ID` is resolved through
`nethouse.dim_loc_cgisai.Layer3ID` to the confirmed dashboard Area field
`Layer3Name`.

## Update cadence

There are two schedules:

1. **Live 15-minute job** (`unlimited-fup-carbon-sync-live.timer`)
   - Runs every 15 minutes.
   - Reads today's `dc_run.edr_upcf_683` rolling partition and today's S1-MME
     daily table.
   - Extracts only the current 15-minute window.
   - Accumulates rows into PostgreSQL; it does not delete details already
     captured from an earlier rolling batch.
   - Rebuilds today's daily, 15-minute and Area summaries from accumulated
     PostgreSQL rows.

2. **Stable T-1 job** (`unlimited-fup-carbon-sync.timer`)
   - Runs daily at 03:30 in the server-local timezone.
   - Rebuilds yesterday from the stable monthly FUP partition and yesterday's
     S1-MME daily table.

The live job is required for the map and "New Limited / Last 15 minutes" KPI.
The daily job remains the authoritative rebuild for closed-day data. SLES 12's
systemd 228 calendar parser produced an incorrect next-elapse time for these
schedules, so deployment uses cron instead of systemd timers.

## Direct PostgreSQL tables

- `dashboard.fup_user_detail`: event/map/filter detail grain.
- `dashboard.fup_daily_summary`: Today KPI, pack donut, and daily trend.
- `dashboard.fup_15min_summary`: New Limited KPI.
- `dashboard.fup_area_summary`: FUP User per Area chart.
- `dashboard.etl_sync_state`: last run and quality counters.

`etl/schema.sql` is idempotent. The sync process does not recreate existing
business tables.

## Local / server run

```bash
python -m etl.sync --config etl/config.example.json --init-schema --date 2026-11-30
```

Production example:

```bash
/opt/unlimited-fup-carbon-sync/venv/bin/python -m etl.sync \
  --config /etc/unlimited-fup-carbon-sync.json \
  --date 2026-11-30
```

The default schedule runs once per day for the previous day. Use
`--start 2026-11-24 --end 2026-11-30` for the initial seven-day backfill.
`--force` reruns a date even when the Carbon partition row count is unchanged.
`--dry-run` reads and validates Carbon rows but writes nothing.

## State and locking

The local JSON state stores the FUP partition row count per date. A run skips a
date whose count is unchanged; `--force` overrides it. A non-blocking file lock
prevents timer and manual runs from overlapping.

## Offline package

The target needs the bundled offline wheelhouse and
`vendor/carbon/CarbonJdbcRunner.jar`. The target supplies the Fiber client,
`bigdata_env`, Java runtime and Kerberos environment. No credentials are stored
in source files.
