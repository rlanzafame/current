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
| `scripts/route-options.mjs` | Regenerates the `offset` option lines for every reach. |

## Route files (user views)

```jsonc
{"format": "bay-delta-route", "version": 1, "saved": "2026-12-17T…",
 "from": "alameda", "to": "benicia",
 "reaches": {"pinole": "smallboat", "carquinez": "channel", "portchicago": "channel"},
 "places_shown": ["ayala", "fortbaker"],
 "view": {"center": [37.98, -122.05], "zoom": 10, "base": "NOAA chart", "overlays": ["Route network", "Places"]}}
```

- Saved and opened from the map page; the last view is also kept in the browser.
- If a file names a place that the library no longer has, the page says so and drops it.
- Wind-by-segment settings will be stored in the same file once that tool joins the planner.
