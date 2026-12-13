# Performance Report

## Environment

- Windows workstation, local Chromium headless via Playwright 1.62.1.
- Vite dev server for browser scenarios; production build was verified separately.
- Synthetic payloads only. Results are not production hardware acceptance values.

## Baseline versus implementation

| Metric | Baseline | After | Delta |
|---|---:|---:|---:|
| Initial FPS, 1920×1080 | 60 | 60 | stable |
| Production JS minified | 2,188.73 KB | 2,217.64 KB | +28.99 KB |
| Production JS gzip | 671.91 KB | 681.32 KB | +9.45 KB |
| Production CSS gzip | 16.93 KB | 17.96 KB | +1.03 KB |
| New runtime dependencies | 0 | 0 | unchanged |
| API frequency | 60 s | 60 s | unchanged |

Bundle growth includes diff/config/animation modules and the refresh control; no third-party animation library was added.

## Accelerated run

| Measurement | Result |
|---|---:|
| Mock refresh cycles | 1,000 |
| Wall time | 105.394 s |
| Console/page errors | 0 |
| JS heap before / after / final | 31.2 MB / 31.2 MB / 31.2 MB (Chromium rounded value) |
| FPS after batch | 60 |
| Batch payload | 108 events, 100 additions |
| Concurrent radar markers | 10 |
| Markers after cleanup | 0 |

The 31.2 MB values come from `performance.memory.usedJSHeapSize` and are diagnostic only; heap was reported at megabyte granularity.

## Targets

| Target | Observed |
|---|---|
| Near 60 FPS ordinary animation | PASS at test workloads. |
| ≥30 FPS dense map animation | Supported by 60 FPS after 100 additions; this was not a true maximum-load benchmark. |
| KPI 800–1200 ms | PASS, 950 ms. |
| Full visual cycle ≤3 s | PASS: map markers remove at 2.4 s. |
| Backend request increase | PASS: request schedule unchanged. |
| Map/chart reinitialization | PASS by retained component instance/source and 3 chart hosts; no runtime instance-counter assertion. |
| Zero animation on unchanged refresh | PASS in browser. |
| Timer/listener leaks | Explicit cleanup added; runtime leak assertion not run. |

## Real 24-hour acceptance

**NOT_RUN.** Run a production-safe 24-hour session with browser devtools memory sampling, MapLibre/WebGL stability checks and console capture. Do not present the accelerated 1,000-cycle result as a 24-hour run.
