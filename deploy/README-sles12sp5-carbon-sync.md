# Unlimited FUP Carbon to PostgreSQL synchronization

The daily job extracts stable T-1 data from Carbon and rebuilds direct
PostgreSQL source tables for the dashboard.

## Package contents

The offline package must contain:

- `etl/` source and `etl/schema.sql`
- standalone CPython 3.11 runtime under `runtime/`
- offline wheelhouse containing `psycopg2-binary` and Windows-only `tzdata`
- `vendor/carbon/CarbonJdbcRunner.jar`
- systemd units and installer

The target supplies `/opt/client/Fiber`, `/opt/client/bigdata_env`, Java and
Kerberos configuration. No Carbon credentials are stored by this job.

## Installation

1. Extract the package under `/opt/unlimited-fup-carbon-sync`.
2. Copy `deploy/unlimited-fup-carbon-sync.env.example` to
   `/etc/unlimited-fup-carbon-sync.env`, set the PostgreSQL password, then
   `chmod 600 /etc/unlimited-fup-carbon-sync.env`.
3. Install the service without enabling the timer:

```bash
bash /opt/unlimited-fup-carbon-sync/deploy/install-carbon-sync.sh
```

4. Initialize tables and run the initial seven-day backfill:

```bash
/opt/unlimited-fup-carbon-sync/venv/bin/python -m etl.sync \
  --config /etc/unlimited-fup-carbon-sync.json \
  --init-schema \
  --start 2026-11-24 --end 2026-11-30
```

5. Install the cron schedules after validating PostgreSQL rows:

```bash
install -m 0644 \
  /opt/unlimited-fup-carbon-sync/deploy/unlimited-fup-carbon-sync.cron \
  /etc/cron.d/unlimited-fup-carbon-sync
systemctl restart cron
```

The cron file contains both required schedules:

- every 15 minutes for the map and `New Limited / Last 15 minutes` KPI;
- daily at 03:30 for the authoritative T-1 rebuild.

Do not deploy a dashboard with only the daily job enabled.

The timer uses the server-local timezone. Changing the server timezone changes
both the 03:30 execution time and the T-1 date. It always processes yesterday,
whose Carbon month
partition is expected to be complete and stable.
