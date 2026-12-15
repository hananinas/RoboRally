# Board rendering performance: trace overview

Reference for how the board performed before the per-plane parallax change. Source: `Trace-20261215T173123.json` in this folder, a Chrome DevTools performance trace (about 17 MB, 11.1 s window, 4x CPU throttling, 1280 px wide viewport). The trace is not tracked in git.

The module URLs in the trace (`react-dom_client.js?v=...`) come from the Vite dev server, so this was recorded against a dev build, not a production build. The cost is almost entirely in the browser, not in our JavaScript, so a production build would change little.

## Result

The board was bound by browser style recalculation and compositing, not by JavaScript.

| Measure | Value |
| --- | --- |
| Main-thread time in our JavaScript (`render`, `setProperty`, `parallaxOffset`) | about 7% of the sampled time |
| Samples in `(program)` (browser internals) | 82% |
| Idle | 10% |
| `UpdateLayoutTree` (style recalculation) | 60 calls, 5.9 s total, median 103 ms, max 202 ms |
| Elements restyled in one recalculation | up to 2,208 |
| Frames drawn (`DrawFrame`) | 57, median gap 154 ms (about 6 fps), p90 260 ms |
| Tasks longer than 50 ms | 40, totalling 8.3 s |
| `Layerize` | 150 calls, 1.0 s |
| `HitTest` | 174 calls, 0.7 s |
| `FireAnimationFrame` (our rAF callback) | median 13 ms, max 34 ms |

Within our own JavaScript, `setProperty` (the per-piece custom-property writes) was 5.1% and `render` 1.5%. The writes were cheap to make, but each one forced the browser to restyle the piece.

## Cause

`useBoardInteraction` wrote `--board-piece-x`, `--board-piece-y` and `--board-piece-scale` on every piece, about 1,340 pieces, on each camera change. Every write invalidated style, so one drag frame restyled up to about 2,200 elements.

## What changed

Parallax is now one transform per depth plane (14 planes), and only the hover and ripple lift is written per piece, while a tile is lifted or settling. Planes have `will-change: transform` so they are rasterised once.

Benchmark with the board test harness (4x throttling, headless Chromium, a scripted drag). This is a different workload from the trace and is not directly comparable to it.

| Measure | Before | After |
| --- | --- | --- |
| Style recalculation, per recalculation | about 55 ms (3.0 s over 55) | about 4 ms (0.6 s over 138) |
| Raster time in the trace | about 5.2 s | about 0.4 s |
| Style recalculation with no parallax at all (lower bound) | 0.24 s | |

The before and after runs used different drag lengths, 40 and 120 mouse moves, so compare per-recalculation figures rather than totals. Total task time stayed at about 10 to 11 s in both, because it is dominated by the benchmark's own frame waits.

## Remaining costs

- Software compositing: without GPU acceleration (Firefox under WSLg) every full-screen animation costs per frame. Idle on the lobby screen, drawing was about 2.2 s per 4 s with a smooth animated background, against about 0.08 s with none.
- Planes now scale slightly with zoom (about 5% on the tallest layer at zoom 1, about 20% at zoom 4).
- Hole-depth layers and height-0 pieces still use the per-piece path.
