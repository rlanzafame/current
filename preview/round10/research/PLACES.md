# Places, routes and views: how to add and change them

Three kinds of file, each with one job:

| File | Who edits it | What it holds |
|---|---|---|
| `data/places.json` | developer | **Places library**: every place a trip can start or end at (marinas, clubs, anchorages, gates such as the Golden Gate center span). |
| `data/network.draft.json` | developer | **Route network**: waypoints (nodes) on the water, the lines between them (edges), and the reaches where there is a choice of line. |
| route file (`route-*.json`) | user | **A saved view**: route, line choices, extra places shown, map layers and position. Stays on the user's device; never committed. |

## Places library (`data/places.json`)

```jsonc
"sausalito": {
  "name": "Sausalito",              // full name, in popups
  "short": "Sausalito",             // lists and map labels
  "kind": "marina",                 // marina | club | anchorage | gate | town
  "region": "Richardson Bay",       // groups places in lists
  "node": "sausalito",              // the network node where routes start and end (on the water)
  "landmark": [37.8591, -122.4811], // optional: the building or feature on land
  "default": true,                  // shown in every place list; false = in the library, the user adds it
  "checked": false,                 // node position confirmed on the chart
  "source": "OSM (Sausalito Yacht Harbor)",
  "notes": ""
}
```

- **Id:** lowercase, no spaces, never renamed once released. Route files refer to places by id; renaming breaks saved files.
- **Node vs landmark:** the node is where the boat is: mid-channel off a club, the harbor entrance, the bridge span. The landmark is what people know on shore. The tests check the two are within 1.5 nm.
- **Defaults:** `default: true` places appear in every list. Keep that set short: the places most trips use. All other places are in the library. The user can list them all, or add single ones to their own list from the map. That list is saved in their route file.

## Route network (`data/network.draft.json`)

- **Node:** `{name, lat, lon, kind, station, confidence, corridor_nm, checked}`. `station` is the NOAA current station (`id/bin`) used there. `confidence` is `h` harmonic station nearby, `s` subordinate, `i` interpolated, `n` nearest only.
- **Edge:** `{from, to, via, via_source, via_note}`. `via` is the line between the two nodes, as `[lat, lon]` points. `via_source` says where it came from:
  - `USACE NCF centerline`: filled by `scripts/snap-network.mjs`.
  - `drawn`: drawn by hand (map editor or chart); the scripts never overwrite it.
  - `offset`: generated reach option, by `scripts/route-options.mjs`.
  - `straight`: a guess to be drawn properly. Shown dashed on the map.
- **Reach:** a stretch with a choice of line, for example Pinole Shoal:
  ```jsonc
  "pinole": {"name": "Pinole Shoal", "from": "sanpablo", "to": "davis", "default": "channel",
             "options": {"smallboat": {"label": "Small-boat line, south of the ship channel", "side": "right", "offset_nm": 0.3},
                         "shore": {"label": "Near the south shore (Pt Pinole, Rodeo)", "side": "right", "offset_nm": 0.9}}}
  ```
  - Edges in a reach carry `reach` and `line` (`channel`, `smallboat` or `shore`).
  - `side` is left or right when travelling from `from` to `to`.
  - The user's choice per reach is saved in their route file. Shortest-path routing uses only the chosen line in each reach.

Distances are always measured along the lines, never typed in.

## Adding a place: the steps

1. **Find it.** Look up the landmark (OpenStreetMap search or the chart), and decide where the boat actually is (the node).
2. **Place it.** Open [mockups/map.html](../mockups/map.html), press **Edit network**, then **Add a place**, and click the water at the node position. This adds:
   - the node,
   - a straight edge to the nearest waypoint,
   - a library entry with `default: false`.
3. **Draw the line in.** Click the new edge to show its points, click again to add points, and drag them so the line follows the water. Move waypoints by dragging if needed.
4. **Download** both files from the editor panel, and copy them over `data/network.draft.json` and `data/places.json`.
5. **Finish the entry** in `places.json`: `kind`, `region`, `landmark`, `source`. Set `default` if it should always be listed, and `checked: true` once the position is confirmed on the chart.
6. **Run the tests** (`npm test`) and commit on a branch. The tests check that every place connects to every other with every line choice, and that nodes sit near their landmarks.

Claude can do steps 1–6 from a list of names, as it did for the 13 places in round 4. Give the names and anything special: "mid-channel off the club", "inside the breakwater". Then review the result on the map.

## Adding or changing a reach option

1. Add the reach to `reaches` with its `from`/`to` nodes, and tag the channel edges between them with `reach` and `line: "channel"`.
2. Add `options` with a side and an offset, then run `node scripts/route-options.mjs`. It draws each option as a smooth offset of the channel line, joining it at both ends.
3. Check the result against the NOAA chart layer and fix it in the editor. Edited lines become `drawn` and are kept on later runs.

## Scripts

| Script | Does |
|---|---|
| `scripts/snap-network.mjs` | Fills `via` from USACE channel centerlines for edges that are not drawn or offset. Prints a length table. |
| `scripts/route-options.mjs` | Regenerates the `offset` option lines for every reach that has an `offset_nm`. |
| `scripts/fetch-enc.mjs <cache>` | Downloads the NOAA ENC layers (land, coastline, shoreline constructions, aids, lights) into a cache folder outside the repo. |
| `scripts/build-shoreline.mjs <cache>` | Writes `data/shoreline.json` and `data/shoreline-coarse.json`. |
| `scripts/check-land.mjs <cache> [--hazards] [--fix [--only a>b,…]]` | Lists nodes on land and lines that touch land, on a ~25 m grid where piers, breakwaters and submerged ruins count as land. `--fix` routes each dry stretch round through the water, and keeps drawn bends. `--hazards` also counts charted rocks and obstructions (about 50 m round each, those charted deeper than 3 m left out); needs `harbour/34 harbour/33 harbour/156`. A line marked `"narrow": true` (a marina entrance narrower than the grid) is left to the exact shoreline test. |
| `scripts/deepen.mjs <cache> --min-ft 6 --only a>b,…` | Redraws chosen lines through water charted at least that deep (ENC depth areas), where such water connects their ends. Use `--min-ft 0` to keep out of drying areas only. Needs `harbour/227` and `approach/232` fetched. |
| `scripts/route-facts.mjs <cache> [route-id]` | For each library route: bridges crossed with their charted vertical clearance, and the route length in each charted depth band. Needs the bridge layers `harbour/87 harbour/141 approach/91 approach/146` and the depth layers. |
| `scripts/fix-spurs.mjs [--apply] [--detach id,…]` | Finds waypoints that sit off the shared line (routes run out to them and back) and moves them onto it; a marina or other stop on a shared line gets a junction node and an access line. `--detach` does that for a stop with no spur. |
| `scripts/center.mjs <cache> --only a>b,… [--deep-ft 12] [--hazards] [--nodes id,…] [--through lat,lon]` | Redraws chosen lines down the middle of the channel (between the shores, or of the water charted at least that deep). `--nodes` moves nodes to the middle of the water nearby; `--through` makes one line pass a point (e.g. one side of an island); `--hazards` keeps clear of rocks and obstructions. |
| `scripts/depth-profiles.mjs <cache>` | Writes `data/depths.json`: the charted depth band every 50 m along every network line, which the map, the review page and the planner use for the shallowest stretch and the depth chart. Needs the depth layers `harbour/227 approach/232` and the dredged channels `harbour/228 approach/233`. Run it after any line change. |
| `scripts/audit-nodes.mjs <cache> [--apply]` | Checks every node against the chart (in water, distance to shore, nearest named aid, charted area, landmark) and writes [NODE_AUDIT.md](NODE_AUDIT.md). `--apply` marks clear cases checked. |

**Order after changing lines:** `route-options` → `fix-spurs --apply` → `check-land --fix` → (`center` for channel lines, `deepen` for shallow routes) → `check-land --fix` → `depth-profiles` → `npm test`. Then step through the changed lines in `mockups/review-lines.html`.

**Library route fields beyond from/via/to:** `limits` ({`air_draft_ft`, `shallowest_band_ft`}) and `sources` (strings, URLs allowed). The map shows both.

The test `no route line crosses the NOAA shoreline…` checks every line against `data/shoreline.json` exactly. It catches small features below the grid size, such as slough banks and pilings. Fix those by hand in the map editor.

## Route library (`data/routes.json`)

Named routes that are not just the shortest way between two places. Each one lists `from`, `via` (network node ids, passed in order) and `to`, with a description and notes the map shows as warnings. The first one is the Pittsburg round trip through Montezuma Slough. Pick one from "Library route" on the map, or link to `map.html?libroute=<id>`.

## Route files (user views)

All app files share one envelope with name, description and notes: see [FILES.md](FILES.md). A route file:

```jsonc
{"format": "bay-delta-route", "version": 1,
 "meta": {"name": "Alameda to Benicia, small-boat line", "description": "", "notes": "", "created": "…", "modified": "…"},
 "from": "alameda", "to": "benicia", "via": [], "library_route": null,
 "reaches": {"pinole": "smallboat", "carquinez": "channel", "portchicago": "channel"},
 "places_shown": ["ayala", "fortbaker"],
 "view": {"center": [37.98, -122.05], "zoom": 10, "base": "NOAA chart", "overlays": ["Route network", "Places"]}}
```

- **Saving and opening:** use Save, Save as… and Details… on the map page. Files are kept in this browser; Download and Open… move them in and out. The last view is also kept in the browser.
- **Older files:** round 4 files have no `meta`. They open with a generated name.
- If a file names a place that the library no longer has, the page says so and drops it.
- Wind-by-segment settings are their own file kind (`bay-delta-wind`, see [FILES.md](FILES.md)). How a trip combines a route file and a wind file is decided when both join the planner.
