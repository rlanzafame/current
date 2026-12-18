# current

A browser-based planner for boat trips on San Francisco Bay and the Sacramento–San Joaquin Delta. It uses NOAA tidal current predictions to find good travel days and departure times, then estimates the likely spread of arrival times.

Status: planning and design. See [research/](research/).

## Code layout

- `src/model.js`: the planner's model as an ES module. It holds pure functions with no DOM: NOAA event curves and blending, routes, polars, transit time, sun and moon, and formatting.
- `mockups/planner-v2.html`: the clickable mockup. It is a single file so it works from disk and on GitHub Pages. Its `<script id="model">` block is a generated copy of `src/model.js`: edit `src/model.js`, then run `npm run build`.
- `src/network.js`: route network (shortest path, routes through chosen nodes, reach line choices, validation); `src/wind.js`: wind-by-segment math; `src/appfile.js`: the shared file envelope, metadata dialog and save status for every kind of app file ([research/FILES.md](research/FILES.md)).
- `data/network.draft.json`, `data/places.json` and `data/routes.json`: the route network, the places library and named routes such as the Montezuma Slough loop. How to add places and routes: [research/PLACES.md](research/PLACES.md).
- `data/winds.json`: wind files that ship with the app.
- `data/shoreline.json` (detailed) and `data/shoreline-coarse.json` (outline for drawings): shoreline, piers and breakwaters from NOAA ENC, built by `scripts/build-shoreline.mjs`. The tests check that no route line crosses them.
- `mockups/map.html`: route map on NOAA charts and other layers, with route files and a network editor. `mockups/wind-segments.html`: wind-by-segment sketch. `mockups/review-lines.html`: step through every route line on the chart and mark it OK or needs work.
- `src/shorecheck.js`: distance from a route line to the NOAA shoreline (review page and tests).
- `scripts/`: data helpers. `fetch-enc.mjs` → `build-shoreline.mjs` builds the shoreline. `snap-network.mjs` and `route-options.mjs` draw lines. `check-land.mjs` finds lines over land and, with `--fix`, moves them onto water.
- `vendor/leaflet-1.9.4/`: Leaflet map library (BSD-2-Clause), copied in so the pages need no CDN.
- `index.html`: the site's landing page. Its "Latest build" section is updated with every build.
- `test/`: unit tests (`node --test`, no dependencies), with small NOAA fixtures in `test/fixtures/`.

## Commands

Node 20 or newer is required. On this machine Node comes from the conda env `current-dev`.

```
npm test          # unit tests
npm run build     # copy src/model.js into the mockup
npm run check     # fail if the mockup is out of date (CI runs this)
npm run smoke     # browser smoke tests in headless Edge or Chrome (local only; set BROWSER if needed)
```
