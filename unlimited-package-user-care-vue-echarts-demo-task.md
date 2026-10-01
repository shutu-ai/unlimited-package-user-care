# Unlimited Package User Care — Vue 3 + ECharts Demo Dashboard Task Prompt

## 1. Objective

Build a complete, runnable frontend demo dashboard named:

**Unlimited Package User Care**

The dashboard is for telecom FUP / unlimited-package user care analysis.

The goal is not to produce a static mockup. The deliverable must be an interactive Vue application with:

- Vue 3
- TypeScript
- Vite
- ECharts 5
- Pinia
- Element Plus or lightweight custom components
- Mock/demo data generated automatically in the frontend
- Cross-component interaction and filtering
- Responsive large-screen layout
- Data models aligned with future real database / API integration
- Clean separation between UI, state, mock data, business logic, and chart logic

The project must be directly runnable with:

```bash
npm install
npm run dev
```

---

# 2. UI Style

Use the previously agreed visual concept as the target style:

- Dark navy / charcoal background
- Telecom operations center / NOC dashboard style
- Blue / cyan primary accent
- Green for normal / active metric values
- Yellow / orange for newly limited FUP users
- Subtle glow and panel borders
- Professional enterprise look
- Avoid excessive cyberpunk effects
- High readability
- Suitable for management review and large-screen display

Primary target resolution:

```text
1920 × 1080
```

Also adapt reasonably to:

```text
1366 × 768
1600 × 900
2560 × 1440
```

The page should fit inside one screen and should not require vertical scrolling under normal desktop resolutions.

---

# 3. Overall Dashboard Layout

Use this business structure:

```text
┌─────────────────────────────────────────────────────────────────────┐
│                    Unlimited Package User Care                      │
│                                         Last refresh: 11:45         │
├──────────────┬────────┬────────┬────────┬────────┬────────┬─────────┤
│ Today        │ Total  │Monthly │Weekly  │ Daily  │2 Hour  │ Hourly  │
│              │  100   │  13    │  13    │  13    │  13    │   13    │
├──────────────┼────────┼────────┼────────┼────────┼────────┼─────────┤
│ New Limited  │ Total  │Monthly │Weekly  │ Daily  │2 Hour  │ Hourly  │
│ Last 15min   │   18   │   4    │   3    │   5    │   2    │    4    │
├──────────────────────────────────────┬──────────────────────────────┤
│                                      │ Total FUP User per Day       │
│                                      │                              │
│  New Limited Users                   ├──────────────────────────────┤
│  Last 15 min Map                     │ FUP User per PACK Type       │
│                                      │                              │
│                                      ├──────────────────────────────┤
│                                      │ FUP User per Area            │
│                                      │                              │
└──────────────────────────────────────┴──────────────────────────────┘
```

Recommended layout ratio:

```text
Top KPI area: 22%–26%
Main content area: 74%–78%

Main content:
Left map panel: about 66%
Right chart column: about 34%
```

---

# 4. Core Data Model

The demo data structure must remain close to future production tables.

Do not invent a UI-only data model that would be difficult to replace with real APIs later.

## 4.1 Table 1 — Daily FUP Summary

Logical table name:

```text
daily_fup_summary
```

Granularity:

```text
1 day = 1 row
```

TypeScript interface:

```ts
export interface DailyFupSummary {
  myday: string;        // YYYY-MM-DD
  total: number;
  monthly: number;
  weekly: number;
  daily: number;
  twoHour: number;
  hourly: number;
}
```

Purpose:

- Today KPI row
- Total FUP User per Day chart

Business rule:

```text
One calendar day has one summary row.
```

For the current day, the row can be continuously recalculated / refreshed.

## 4.2 Table 2 — 15-Minute New Limited Summary

Logical table name:

```text
fup_15min_summary
```

Granularity:

```text
1 time window = 15 minutes = 1 row
```

Do not store only the latest row. Keep historical 15-minute windows.

TypeScript interface:

```ts
export interface Fup15MinSummary {
  windowStart: string;
  windowEnd: string;
  total: number;
  monthly: number;
  weekly: number;
  daily: number;
  twoHour: number;
  hourly: number;
}
```

A full day can contain up to:

```text
24 × 4 = 96 rows/day
```

Purpose:

- New Limited (Last 15min) KPI row
- Future 15-minute trend analysis
- Historical time-window filtering

## 4.3 Table 3 — FUP User Detail

Logical table name:

```text
fup_user_detail
```

TypeScript interface:

```ts
export type PackType =
  | "MONTHLY"
  | "WEEKLY"
  | "DAILY"
  | "TWO_HOUR"
  | "HOURLY";

export interface FupUserDetail {
  myday: string;
  msisdn: string;
  packType: PackType;
  fupTime: string;
  homeCell: string;
  area: string;
  region: string;
  lon: number;
  lat: number;
}
```

Purpose:

- FUP User per PACK Type
- FUP User per Area
- Drill-down detail
- Optional user-level map analysis

Internal PACK values must be normalized:

```text
MONTHLY
WEEKLY
DAILY
TWO_HOUR
HOURLY
```

Display labels:

```text
Monthly PACK
Weekly PACK
Daily PACK
2 Hour PACK
Hourly PACK
```

## 4.4 Table 4 — FUP Event Detail

Logical table name:

```text
fup_event_detail
```

This is an event stream, not a snapshot table overwritten every 15 minutes.

TypeScript interface:

```ts
export interface FupEventDetail {
  eventId: string;
  fupTime: string;
  msisdn: string;
  packType: PackType;
  homeCell: string;
  area: string;
  region: string;
  lon: number;
  lat: number;
}
```

The map panel named:

```text
New Limited Users (Last 15min)
```

must be derived from event records within the latest 15-minute interval.

---

# 5. Data Relationship

```text
                    FUP User Detail
                         Table 3
                            │
                            ├──────────────→ Daily Aggregation
                            │                    Table 1
                            │
                            │
                    FUP Event Detail
                         Table 4
                            │
                            └──────────────→ 15-min Aggregation
                                                 Table 2
```

Data must remain logically consistent.

For every summary row:

```text
Monthly + Weekly + Daily + TwoHour + Hourly = Total
```

The newest 15-minute summary Total must equal the number of events in that bucket.

---

# 6. Mock Data Generator

Create:

```text
src/mock/
```

Recommended structure:

```text
src/mock/
  generator.ts
  locations.ts
  distributions.ts
  seed.ts
  realtime.ts
```

Do not place random generation logic directly inside Vue components.

Support fixed seed generation, for example:

```ts
createDemoDataset({ seed: 20260929 })
```

---

# 7. Demo Data Scale

Generate at startup:

```text
Daily Summary:       30–60 days
15min Summary:       3–7 days / 288–672 rows
FUP User Detail:     3,000–8,000 rows
FUP Event Detail:    2,000–5,000 rows
```

---

# 8. Realistic Business Distribution

Do not use uniform random generation.

Recommended PACK distribution:

```text
MONTHLY      28%
WEEKLY       22%
DAILY        23%
TWO_HOUR     13%
HOURLY       14%
```

Allow ±3–5% variation.

Time distribution should also be weighted:

```text
00:00–06:00   Low
06:00–09:00   Medium
09:00–12:00   High
12:00–14:00   Medium
14:00–18:00   High
18:00–23:00   Very High
23:00–00:00   Medium
```

---

# 9. Geographic Demo Data

Use realistic clustered geographic data rather than world-wide random coordinates.

Example demo areas:

```text
Cairo
Giza
Alexandria
Nasr City
New Cairo
Maadi
Heliopolis
6th of October
Shubra
Mansoura
```

Each area should have:

- center lon/lat
- weight
- HomeCell pool
- region

Random user/event positions should be small offsets around the area center.

Example HomeCell IDs:

```text
CAI-NASR-001
CAI-NASR-002
GIZ-OCT-011
ALX-SMO-008
```

---

# 10. Header

Show:

```text
Unlimited Package User Care
Last refresh: HH:mm:ss
● Live Demo
```

Optional:

```text
Auto Refresh: ON
```

---

# 11. KPI Row 1 — Today

Show:

```text
Total
Monthly PACK
Weekly PACK
Daily PACK
2 Hour PACK
Hourly PACK
```

Use the latest daily summary row.

Each KPI card should contain:

- label
- current value
- icon
- subtle sparkline / micro bar decoration
- hover state
- active filter state

---

# 12. KPI Row 2 — New Limited (Last 15min)

Use the newest 15-minute bucket.

The values must be much smaller than Today values.

Use a yellow/green accent to distinguish this row from Today.

---

# 13. Main Map Panel

Panel title:

```text
New Limited Users (Last 15min)
```

Use ECharts `geo + effectScatter` where practical.

Each event is a glowing point.

Default event color:

```text
yellow / orange
```

Selected event:

```text
cyan / white ring
```

Tooltip fields:

```text
MSISDN
Package
FUP Time
Home Cell
Area
Region
```

The panel must include filters:

```text
Area
PACK Type
```

Optional:

```text
Region
```

Do not require Google Maps, Mapbox, Baidu, or any online token.

Bundle a lightweight local GeoJSON or use a simplified abstract regional map.

---

# 14. Chart — Total FUP User per Day

Default chart:

```text
Bar chart
```

Display latest 7 days.

Provide selector:

```text
7D
14D
30D
```

Tooltip should show:

```text
Date
Total
Monthly
Weekly
Daily
2 Hour
Hourly
```

---

# 15. Chart — FUP User per PACK Type

Use a donut chart.

Categories:

```text
Monthly PACK
Weekly PACK
Daily PACK
2 Hour PACK
Hourly PACK
```

Center:

```text
Total
XXXX
```

Legend should show count and percentage.

---

# 16. Chart — FUP User per Area

Use a horizontal bar chart by default.

Sort descending.

Default:

```text
Top 10 Areas
```

Provide optional selector:

```text
Top 5
Top 10
All
```

---

# 17. Cross-Component Interaction — Mandatory

Use Pinia or equivalent shared state.

Recommended filter state:

```ts
interface DashboardFilter {
  selectedDate: string | null;
  selectedPackType: PackType | null;
  selectedArea: string | null;
  selectedRegion: string | null;
  selected15MinWindow: {
    start: string;
    end: string;
  } | null;
}
```

## 17.1 Click PACK Type Donut

When clicking `Monthly PACK`:

- map shows only Monthly new-limited events
- Area chart recalculates for Monthly users
- related KPI card becomes active
- active filter tag appears

Click the same type again or Clear Filters to reset.

## 17.2 Click Area Chart

When clicking an area such as `Nasr City`:

- map filters to that area
- PACK chart recalculates for that area
- selected area bar is highlighted
- active filter tag appears

## 17.3 Click Map Point

Selecting a map point should:

- highlight the point
- show detailed tooltip/info
- optionally highlight its pack type and area

Do not automatically filter the entire dashboard to one MSISDN.

## 17.4 Click Daily Trend Bar

When clicking a date:

- enter historical-day mode
- Today KPI changes to selected day data
- PACK chart changes to that day
- Area chart changes to that day
- map changes to that day's relevant events
- show `Viewing: YYYY-MM-DD`
- provide `Back to Today`

## 17.5 Click KPI Card

Clicking a PACK KPI card should behave like clicking the same PACK in the donut chart.

Clicking `Total` clears the PACK filter.

---

# 18. Active Filter Bar

Show active filters as removable tags:

```text
PACK: Monthly ×
Area: Nasr City ×
Date: 2026-09-27 ×
```

Provide:

```text
Clear All
```

The user must always understand why numbers changed.

---

# 19. Auto-Refresh Demo Simulation

Implement simulated real-time updates.

Default:

```text
refresh every 10 seconds
```

Each refresh should:

- advance the demo clock
- generate 1–5 new FUP events when appropriate
- append events rather than regenerate the whole dataset
- update latest 15-minute aggregation
- update Today's summary
- refresh KPI/chart/map values
- update Last refresh time

Controls:

```text
Auto Refresh ON/OFF
```

Optional Demo Control panel:

```text
Generate 1 Event
Generate 10 Events
Advance +15 min
Reset Dataset
Randomize Seed
```

---

# 20. Demo Clock

Implement a store value:

```ts
demoNow
```

Do not depend solely on OS clock after initialization.

This makes simulation reproducible.

---

# 21. Fixed 15-Minute Bucket Logic

Use fixed telecom reporting buckets:

```text
11:00–11:15
11:15–11:30
11:30–11:45
11:45–12:00
```

Implement conceptually:

```ts
function floorTo15Minutes(date: Date): Date
```

Example:

```text
11:47 → 11:45
11:31 → 11:30
11:14 → 11:00
```

Then derive the active bucket consistently.

---

# 22. Reusable Business Functions

Create:

```text
src/domain/
  aggregate.ts
  filter.ts
  format.ts
  types.ts
```

Functions should conceptually include:

```ts
aggregateDailySummary(...)
aggregate15MinSummary(...)
filterUsers(...)
filterEvents(...)
groupByPackType(...)
groupByArea(...)
getLatest15MinEvents(...)
```

Do not duplicate aggregation logic across Vue components.

---

# 23. Suggested Project Structure

```text
src/
├── assets/
├── components/
│   ├── dashboard/
│   │   ├── DashboardHeader.vue
│   │   ├── KpiRow.vue
│   │   ├── KpiCard.vue
│   │   ├── FilterBar.vue
│   │   ├── MapPanel.vue
│   │   ├── DailyTrendChart.vue
│   │   ├── PackTypeChart.vue
│   │   └── AreaChart.vue
│   └── common/
├── domain/
│   ├── aggregate.ts
│   ├── filter.ts
│   ├── format.ts
│   └── types.ts
├── mock/
│   ├── generator.ts
│   ├── locations.ts
│   ├── distributions.ts
│   ├── realtime.ts
│   └── seed.ts
├── repositories/
│   ├── DashboardRepository.ts
│   └── MockDashboardRepository.ts
├── stores/
│   └── dashboard.ts
├── views/
│   └── DashboardView.vue
├── styles/
│   ├── variables.scss
│   ├── dashboard.scss
│   └── reset.scss
├── App.vue
└── main.ts
```

Equivalent clean structure is acceptable.

---

# 24. Repository Abstraction

Do not let UI components depend directly on mock generators.

Use:

```text
Component
   ↓
Store
   ↓
Repository
   ↓
Mock / future API
```

Example:

```ts
interface DashboardRepository {
  getDailySummary(): Promise<DailyFupSummary[]>;
  get15MinSummary(): Promise<Fup15MinSummary[]>;
  getUsers(): Promise<FupUserDetail[]>;
  getEvents(): Promise<FupEventDetail[]>;
}
```

Implement `MockDashboardRepository` now.

This should make a future `ApiDashboardRepository` possible without rewriting dashboard components.

---

# 25. ECharts Architecture

Each chart component must:

- initialize ECharts once
- update via `setOption`
- react to shared store state
- resize using `ResizeObserver`
- dispose on unmount

Avoid recreating chart instances on every filter change.

Create shared chart theme helpers so all charts have consistent styles.

---

# 26. Responsive Layout

Use CSS Grid/Flexbox rather than absolute-positioning everything.

Suggested main grid:

```css
.dashboard-main {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(360px, 1fr);
}
```

Right chart column:

```css
.right-column {
  display: grid;
  grid-template-rows: repeat(3, minmax(0, 1fr));
}
```

---

# 27. Empty-State Handling

Filtered data can legitimately return no results.

Show a clear empty state such as:

```text
No users match current filters
```

Never display:

```text
undefined
NaN
```

Charts and map must not crash.

---

# 28. Synthetic MSISDN Only

Do not use real subscriber identifiers.

Generate obviously synthetic values such as:

```text
201000000001
201000000002
...
```

---

# 29. Optional Drill-Down Table

Add a collapsible panel or modal with:

```text
MSISDN
PACK Type
FUP Time
Home Cell
Area
Region
```

Support sorting and pagination if practical.

This is secondary to the main dashboard.

---

# 30. Performance

The application should remain smooth with at least:

```text
5,000+ user rows
5,000+ event rows
```

Use computed/cached aggregations.

Avoid scanning full arrays repeatedly inside Vue templates.

Avoid unnecessary deep watchers.

---

# 31. README

Create a concise but complete `README.md` containing:

- project purpose
- tech stack
- install/run commands
- dashboard layout
- four logical data tables
- mock data generation rules
- cross-filter behavior
- auto-refresh behavior
- how to replace Mock repository with a real API repository

---

# 32. Acceptance Requirements

The task is complete only after actual validation.

## Build

```bash
npm install
npm run build
```

must pass.

If lint exists:

```bash
npm run lint
```

must pass.

If tests exist:

```bash
npm test
```

must pass.

## Functional Acceptance

### A. Initial Render

- dashboard loads successfully
- no console errors
- both KPI rows render
- all three right-side charts render
- map renders
- generated demo data is visible

### B. Today KPI

- uses latest daily summary
- Total equals sum of five PACK categories

### C. New Limited KPI

- uses latest 15-minute bucket
- Total equals sum of five PACK categories

### D. PACK Interaction

Click Monthly PACK:

- PACK state becomes active
- map updates
- Area chart updates
- corresponding KPI is highlighted
- active filter tag appears

### E. Area Interaction

Click an area:

- map filters to that area
- PACK chart updates
- active area tag appears

### F. Date Interaction

Click a historical date:

- KPI row changes to selected day
- PACK chart changes
- Area chart changes
- map changes
- historical mode is visible
- Back to Today works

### G. Map Interaction

Click a map point:

- selected point is visually highlighted
- event detail is shown correctly

### H. Clear Filters

Clear All:

- all global filters are removed
- dashboard returns to default state

### I. Auto Refresh

With Auto Refresh ON:

- events are appended incrementally
- refresh time changes
- latest 15-minute aggregation changes when appropriate
- charts update without full-page reload

### J. Empty Results

A filter combination returning zero rows:

- must not crash
- should show empty state
- KPI values remain valid

---

# 33. Data Validation Tests

Add lightweight tests for important domain logic.

At minimum verify:

```text
PACK counts sum to Total
15-minute bucket calculation
daily aggregation
15-minute aggregation
PACK filter
Area filter
fixed-seed reproducibility
```

---

# 34. Deliverables

Final project should include:

```text
1. Complete Vue 3 source code
2. ECharts dashboard
3. Automatic mock-data generator
4. Four logical data models
5. Pinia state and cross-filtering logic
6. Auto-refresh simulation
7. Responsive NOC-style UI
8. README.md
9. Build/test validation
10. docs/acceptance-report.md
```

---

# 35. Acceptance Report

Create:

```text
docs/acceptance-report.md
```

Include actual evidence for:

```text
Build result
Lint result
Test result
Main components
Generated data volume
Interaction scenarios tested
Known limitations
Exact run command
```

Do not simply write "completed" without verification.

---

# 36. Implementation Priority

Implement in this order:

```text
P0
- project runs
- data models
- mock generator
- KPI rows
- three charts
- map
- core styling

P1
- shared Pinia filters
- PACK linkage
- Area linkage
- Date linkage
- map selection
- Clear All

P2
- auto refresh
- historical mode
- demo control panel
- drill-down detail
- visual polish

P3
- tests
- README
- acceptance report
```

Do not spend excessive time on decorative effects before P0/P1 behavior is complete.

---

# 37. Core Design Principle

This is not a static dashboard screenshot.

The implementation must demonstrate a complete analytical interaction chain:

```text
Data
  ↓
Aggregation
  ↓
KPI / Charts / Map
  ↓
User Selection
  ↓
Shared Filter State
  ↓
Re-Aggregation
  ↓
All Related Components Update
```

The most important acceptance criterion is:

> A user can click a PACK type, date, or area and immediately see all related dashboard components respond consistently.

The second most important criterion is:

> The mock data layer can later be replaced by real backend APIs without rewriting the dashboard UI architecture.

---

# 38. Final Instruction to the Coding Agent

Before coding:

1. Inspect the existing repository if one exists.
2. Reuse existing Vue/Vite conventions where appropriate.
3. Do not unnecessarily rewrite unrelated files.
4. Implement the dashboard in small, verifiable steps.
5. Run build/tests after major milestones.
6. Fix all TypeScript/build/runtime errors.
7. Verify all required interactions manually.
8. Produce the acceptance report only after verification.

When complete, report:

```text
- files created / modified
- architecture summary
- implemented interactions
- generated demo-data scale
- build result
- test result
- known limitations
- exact run command
```

Do not leave placeholder components, fake TODOs, or non-functional interaction stubs.
