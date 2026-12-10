# Baseline Report — Dynamic NOC Live Animation

## Repository state

- Date: 2026-12-10, Africa/Cairo workspace time.
- Starting branch: `master`
- Starting HEAD: `760e4e71a98901ddbc2702bcacfc02a5d0297b0b`
- Starting worktree: clean.
- Implementation branch: `dynamic-noc-live-animation`

## Baseline execution

| Check | Result | Evidence |
|---|---|---|
| Unit tests | PASS — 4 tests, 1 file | npm test |
| Production build | PASS — Vue TypeScript + Vite | baseline terminal output |
| Browser render | PASS with local synthetic fixture | `evidence/baseline-1920x1080.png` |
| Initial FPS | 60 FPS in local Chromium, 1920×1080 | `evidence/baseline-performance.json` |
| Console errors | 0 | `evidence/baseline-performance.json` |

The browser baseline used a local Playwright route fixture because no local production database was started. It contains synthetic MSISDNs only.

## Observed implementation

- `ChartView.vue` updated every option with `setOption(option, true)`; this destroyed chart state for each update and replayed full option animation.
- The map used one GeoJSON source and rebuilt its FeatureCollection from filtered events. Feature identity was `eventId`; display was capped to the latest 220 geolocated rows.
- `dashboard.ts` replaced all four data arrays after every successful API call and did not compare the previous payload.
- `lastRefresh` stored the latest business data time, not the API synchronization time.
- API failure preserved the old dataset but had no explicit status or next-refresh feedback.
- Refresh ran every 60 seconds; business “now” was anchored to the latest 15-minute window in EAT.

## Scope preserved

The baseline did not modify ETL, PostgreSQL, Go API contracts, production configuration, camera controls, basemap rendering, filters, KPI aggregation, or the existing dark NOC layout.
