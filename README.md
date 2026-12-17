# current

A browser-based planner for boat trips on San Francisco Bay and the Sacramento–San Joaquin Delta. It uses NOAA tidal current predictions to find good travel days and departure times, then estimates the likely spread of arrival times.

Status: planning and design. See [research/](research/).

## Code layout

- `src/model.js`: the planner's model as an ES module. It holds pure functions with no DOM: NOAA event curves and blending, routes, polars, transit time, sun and moon, and formatting.
- `mockups/planner-v2.html`: the clickable mockup. It is a single file so it works from disk and on GitHub Pages. Its `<script id="model">` block is a generated copy of `src/model.js`: edit `src/model.js`, then run `npm run build`.
- `src/network.js`: route network (shortest path, reach line choices, validation); `src/wind.js`: wind-by-segment math.
- `data/network.draft.json` and `data/places.json`: the route network and the places library. How to add places and routes: [research/PLACES.md](research/PLACES.md).
- `mockups/map.html`: route map on NOAA charts and other layers, with route files and a network editor. `mockups/wind-segments.html`: wind-by-segment sketch.
- `scripts/`: data helpers (`snap-network.mjs`, `route-options.mjs`).
- `vendor/leaflet-1.9.4/`: Leaflet map library (BSD-2-Clause), copied in so the pages need no CDN.
- `index.html`: the site's landing page. Its "Latest build" section is updated with every build.
- `test/`: unit tests (`node --test`, no dependencies), with small NOAA fixtures in `test/fixtures/`.

## Commands

Node 20 or newer is required. On this machine Node comes from the conda env `current-dev`.

```
npm test          # unit tests
npm run build     # copy src/model.js into the mockup
npm run check     # fail if the mockup is out of date (CI runs this)
```
