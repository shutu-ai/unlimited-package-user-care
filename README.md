# Unlimited Package User Care

A runnable Vue 3 + TypeScript NOC dashboard demo for FUP activity. It uses Vite, Pinia and ECharts, and generates deterministic synthetic telecom data in the browser.

## Run locally

```bash
npm install
npm run dev
```

Production build: `npm run build` · Domain checks: `npm test`

## Dashboard interactions

- Select a package type from its KPI or donut to filter the map and area chart.
- Select an area from the map selector or area chart to update the map and package breakdown.
- Select a date from the daily trend to inspect that day; choose **Back to Today** to return.
- Select a map point to inspect its synthetic MSISDN, package, time, cell, area and region.
- Remove individual filter tags or choose **Clear All**.
- Pause live updates, generate sample events, advance the demo clock or reset the dataset from Demo Controls.

## Architecture

- `src/domain/`: production shaped data contracts, aggregations, filtering and date helpers.
- `src/mock/`: seeded generator, weighted package/time/area distributions and geographic clusters.
- `src/stores/`: shared Pinia filters, demo clock, selected map event and refresh simulation.
- `src/components/`: reusable KPI rows, ECharts wrapper, interactive map panel and charts.
- `src/styles.css`: responsive dark operations-center design system.

The generated dataset contains 30 daily summaries, 288 fixed 15-minute summaries, about 6,200 FUP user rows and about 3,300 FUP event rows. MSISDN values are synthetic. The map uses a local Egypt-wide PMTiles vector basemap rendered by MapLibre plus a local Natural Earth country-outline vector layer; it does not request map tiles at runtime. Basemap data is derived from OpenStreetMap and Natural Earth and requires attribution.
