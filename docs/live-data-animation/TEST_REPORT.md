# Test Report

## Automated unit tests

```text
npm test
Test Files 2 passed (2)
Tests      10 passed (10)
```

New coverage validates initialization, repeated identical payload, stable eventId add/update semantics, historical backfill classification, rolling-window-only change and exact signed KPI deltas.

## Browser regression matrix

All browser rows use synthetic Playwright fixtures; no production customer data was displayed or captured.

| ID | Scenario | Result | Evidence / note |
|---|---|---|---|
| T01 | Initial load | PASS | No initial business alert; map source populated. |
| T02 | Identical refresh | PASS | `DATA_UNCHANGED`, 0 KPI deltas, 0 delta chips. |
| T03 | KPI increase | PASS | Today total +5; Recent total +4; chips rendered. |
| T04 | KPI decrease | PASS | Recent total 16→8, chip `-8`; `evidence/kpi-decrease-results.json`. |
| T05 | Single/bounded new event | PASS | 4 new events produced 4 radar markers; `evidence/radar-rendered-detail.png`. |
| T06 | Batch protection | PASS | 108 event dataset, 100 additions, 10 concurrent radars; dataset retained 108. |
| T07 | Event removal | PASS | Two removed IDs, two fade markers, zero after cleanup. |
| T08 | 15-minute window only | PARTIAL | Unit-classified `WINDOW_CHANGED`; browser only covered ordinary add/remove refresh. |
| T09 | Area/map filter | PASS | Oromia filter showed no delta chips and did not move camera. |
| T10 | Area chart interaction | PARTIAL | Existing click contract unchanged and production build passes; no scripted canvas-coordinate click. |
| T11 | Historical event | PARTIAL | Unit proves historical backfill does not alert; no dedicated browser row. |
| T12 | API failure | PASS | 503 preserved prior total and showed `SYNC FAILED`. |
| T13 | API recovery | PASS | Next successful payload restored 320 and KPI reached exact value. |
| T14 | Fast repeated refresh | PASS | 1,000 mocked refreshes; no marker accumulation or console error. |
| T15 | Area ranking change | PARTIAL | Chart merge/update verified, but fixture rankings remained tied and did not exercise an actual rank swap. |
| T16 | Donut exact final value | PASS | Center and legend reached fixture totals; 16 total visible. |
| T17 | Hidden page cleanup | PASS | Document visibility event removed all four radar markers. |
| T18 | Visible recovery | PARTIAL | Store refresh is invoked when API data is stale; integration was not tested by real OS tab switch. |
| T19 | Animation modes | PASS | Standard/Presentation controls update and persist; Enhanced remains default. |
| T20 | Component cleanup | PARTIAL | Timers/listeners and markers have explicit cleanup; no runtime leak assertion. |
| T21 | Existing event position completion | PASS | Same `eventId` is classified update, not add. |
| T22 | Historical backfill | PASS at unit level | `HISTORICAL_UPDATE` instead of `DATA_CHANGED`. |
| T23 | Display count change | PASS | Map display cap/filter change does not produce business alerts; dataset count remains authoritative. |
| T24 | Filter during/after change | PASS | Area filter after change retained camera and produced no alert. |
| T25 | Reduced motion | PASS | Four additions produced zero radar markers and exact final total. |

## Long-run accelerated check

```text
1,000 unchanged mock refreshes, followed by 100-event batch:
duration=105.394s, consoleErrors=0, radar after cleanup=0
dataset events=108, concurrent radars=10
```

This is **not** a real 24-hour run. See `PERFORMANCE_REPORT.md`.

## Console and recovery

Browser failures intentionally logged the expected mocked 503 resource error. No page/runtime exception occurred in any browser run.
