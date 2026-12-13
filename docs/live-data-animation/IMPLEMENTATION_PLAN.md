# Implementation Plan

## Principles

1. Real API payloads are the only trigger for business animation.
2. The complete unfiltered payload—not a filtered map slice—is diffed by stable `eventId`.
3. Pinia remains authoritative; animated values are display-only.
4. Reuse Vue, ECharts, MapLibre, CSS and `requestAnimationFrame` before adding dependencies.
5. No new production npm dependency.

## Delivered

| Area | Implementation |
|---|---|
| Data diff | `src/animation/dataDiff.ts` classifies initialize, add, remove, in-place update, unchanged, rolling window and historical backfill. |
| Coordination | One immutable Pinia `animationEvent` carries refresh id, kind, complete event changes and signed KPI deltas. |
| KPI | `AnimatedNumber.vue` / `useAnimatedNumber.ts` provide 950 ms exact-value interpolation, tabular numerals and neutral delta chips. |
| Charts | `ChartView.vue` uses merge + lazy update. ECharts update duration is 800 ms in Enhanced/Presentation and 400 ms in Standard. Trend, donut and area charts retain click/filter behavior. |
| Map | Stable main event source remains authoritative. New events use temporary DOM radar markers; removed events use temporary fade markers; filters never create business alerts. |
| Refresh status | `RefreshStatus.vue` distinguishes API sync time, data-as-of time and next-refresh countdown. |
| Modes | Standard / Enhanced / Presentation persist in `localStorage`; reduced-motion selects level 0. |
| Protection | Hidden-page cleanup, component cleanup, bounded radar/fade marker counts, capped animation time, immediate catch-up after visibility recovery. |

## Explicit non-goals

No fake data generation, no global animation engine, no backend contract change, no ETL/database change, no production deployment, no master merge.
