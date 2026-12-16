# current

A browser-based planner for boat trips on San Francisco Bay and the Sacramento–San Joaquin Delta. It uses NOAA tidal current predictions to find good travel days and departure times, then estimates the likely spread of arrival times.

Status: planning and design. See [research/](research/).

## Code layout

- `src/model.js`: the planner's model as an ES module. It holds pure functions with no DOM: NOAA event curves and blending, routes, polars, transit time, sun and moon, and formatting.
- `mockups/planner-v2.html`: the clickable mockup. It is a single file so it works from disk and on GitHub Pages. Its `<script id="model">` block is a generated copy of `src/model.js`: edit `src/model.js`, then run `npm run build`.
- `test/`: unit tests (`node --test`, no dependencies), with small NOAA fixtures in `test/fixtures/`.

## Commands

Node 20 or newer is required. On this machine Node comes from the conda env `current-dev`.

```
npm test          # unit tests
npm run build     # copy src/model.js into the mockup
npm run check     # fail if the mockup is out of date (CI runs this)
```
