create schema if not exists dashboard;

-- One row per subscriber/package on each closed source day.  This is the
-- dashboard's canonical detail grain and supports map/event filtering.
create table if not exists dashboard.fup_user_detail (
  stat_date             date not null,
  subscriber_identifier text not null,
  msisdn                text not null,
  pack_type             text not null check (pack_type in ('MONTHLY', 'WEEKLY', 'DAILY', 'TWO_HOUR', 'HOURLY')),
  first_throttle_time   timestamptz not null,
  sai_cgi_ecgi          text,
  home_cell             text,
  area_name             text not null default 'Unknown Area',
  longitude             double precision,
  latitude              double precision,
  location_status       text not null check (location_status in (
                          'MATCHED_WITH_COORD', 'S1MME_NO_COORD', 'S1MME_NO_DIM', 'NO_S1MME'
                        )),
  event_id              text not null unique,
  source_fup_table      text not null,
  source_s1mme_table    text not null,
  loaded_at             timestamptz not null default now(),
  primary key (stat_date, subscriber_identifier, pack_type)
);

create index if not exists fup_user_detail_time_idx
  on dashboard.fup_user_detail (first_throttle_time);
create index if not exists fup_user_detail_area_date_idx
  on dashboard.fup_user_detail (area_name, stat_date);
create index if not exists fup_user_detail_pack_date_idx
  on dashboard.fup_user_detail (pack_type, stat_date);

-- Pre-aggregated direct source for the Today KPI, pack donut and 7-day trend.
create table if not exists dashboard.fup_daily_summary (
  stat_date            date primary key,
  monthly_count        bigint not null default 0 check (monthly_count >= 0),
  weekly_count         bigint not null default 0 check (weekly_count >= 0),
  daily_count          bigint not null default 0 check (daily_count >= 0),
  two_hour_count       bigint not null default 0 check (two_hour_count >= 0),
  hourly_count         bigint not null default 0 check (hourly_count >= 0),
  total_count          bigint not null default 0 check (total_count >= 0),
  distinct_user_count  bigint not null default 0 check (distinct_user_count >= 0)
);

-- Pre-aggregated direct source for the New Limited KPI.
create table if not exists dashboard.fup_15min_summary (
  window_start         timestamptz primary key,
  window_end           timestamptz not null,
  monthly_count        bigint not null default 0 check (monthly_count >= 0),
  weekly_count         bigint not null default 0 check (weekly_count >= 0),
  daily_count          bigint not null default 0 check (daily_count >= 0),
  two_hour_count       bigint not null default 0 check (two_hour_count >= 0),
  hourly_count         bigint not null default 0 check (hourly_count >= 0),
  total_count          bigint not null default 0 check (total_count >= 0)
);
create index if not exists fup_15min_summary_end_idx
  on dashboard.fup_15min_summary (window_end);

-- Pre-aggregated direct source for the FUP User per Area chart.
create table if not exists dashboard.fup_area_summary (
  stat_date            date not null,
  area_name            text not null,
  monthly_count        bigint not null default 0 check (monthly_count >= 0),
  weekly_count         bigint not null default 0 check (weekly_count >= 0),
  daily_count          bigint not null default 0 check (daily_count >= 0),
  two_hour_count       bigint not null default 0 check (two_hour_count >= 0),
  hourly_count         bigint not null default 0 check (hourly_count >= 0),
  total_count          bigint not null default 0 check (total_count >= 0),
  primary key (stat_date, area_name)
);

create table if not exists dashboard.etl_sync_state (
  pipeline_name        text primary key,
  last_success_at      timestamptz,
  target_dates         integer not null default 0,
  detail_row_count     integer not null default 0,
  unknown_area_count   integer not null default 0,
  coordinate_count     integer not null default 0,
  last_error           text
);
