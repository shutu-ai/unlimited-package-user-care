# Architecture

## Flow

```text
fetchDashboard()
  → compareDatasets(previous complete payload, next complete payload)
  → replace Pinia dataset only after classification
  → publish RefreshEvent { id, kind, changes, kpiChanges }
  → KPI / ECharts / Map / RefreshStatus consume the same event id
```

## Modules

- `animation/types.ts`: refresh and change contracts.
- `animation/config.ts`: persisted mode plus reduced-motion level.
- `animation/dataDiff.ts`: stable event diff and KPI delta calculation.
- `animation/useAnimatedNumber.ts`: display interpolation and hidden-page finalization.
- `components/AnimatedNumber.vue`: shared numeric display.
- `components/RefreshStatus.vue`: isolated one-second countdown, avoiding broad dashboard rerenders.
- `stores/dashboard.ts`: authoritative dataset and one lightweight refresh event; not a generic event bus.

## Map data rules

- The main `business-events` source is still the only source of clickable business points.
- `eventId` is retained in feature properties and remains the click/detail identity.
- Radar/fade markers are temporary visual overlays, removed after 2.4 s / 520 ms.
- Filter/top-N changes update the ordinary source and never create a fade alert.
- A full refresh compares unfiltered event arrays, so local filters, camera changes and display caps cannot invent new users.

## Timing

T0 is successful response plus classification. KPI starts immediately; charts use ECharts update animation; map markers appear after the shared event watcher. Markers finish by about 2.4 s and charts by about 1 s. Unchanged refreshes update status only.
