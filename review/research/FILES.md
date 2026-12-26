# App files

Every file the app saves or opens has the same envelope. Every page shows, edits and saves its metadata the same way (`src/appfile.js`).

```json
{
  "format": "bay-delta-<kind>",
  "version": 1,
  "meta": {"name": "", "description": "", "notes": "", "created": "ISO time", "modified": "ISO time"},
  "...": "the body of that kind"
}
```

- **Metadata** is name, description and notes for now. Tags may follow; add them to `meta`, so older files keep working.
- **Editing metadata:** the user edits it in the app when saving ("Save as…") or at any time ("Details…").
- **Files without `meta`:** `withMeta()` fills in a name, and takes the times from the old `saved` field. Round 4 route files have no `meta`.
- **Where files live:**
  - **Your own files** are kept in this browser (localStorage, key `bay-delta-files-<kind>`). Download one to keep a copy, or to move it to another device. "Open…" reads a downloaded file.
  - **Library files** ship with the app in `data/` and are read-only. Saving one makes your own copy. A developer adds one by downloading it from the page, pasting it into the library file, and running the tests.
- **Save status:** each page shows a small badge:
  - ○ not saved yet;
  - ● unsaved changes;
  - ✓ saved.
- **Personal files never go in the repo.**

| Kind | Format | Library | Page | Body |
|---|---|---|---|---|
| Route | `bay-delta-route` | `data/routes.json` (`bay-delta-routes`): named routes through chosen nodes, e.g. the Montezuma Slough loop | Route map | `from`, `to`, `via` (network node ids, in order), `library_route`, `reaches` (line choice per reach), `places_shown`, `view` |
| Wind | `bay-delta-wind` | `data/winds.json` (`bay-delta-winds`) | Wind by segment | `route` {from, to}, `general` {dir, spd}, `follows_general`, `segments` (per segment: `null`, an offset `{dd, k}`, or a fixed wind `{dir, spd}`) |
| Trip | `bay-delta-trip` | — (planned) | Planner | what the user chose, a section per part, and `plan`, the snapshot; see [Trip files](#trip-files) |
| Vessel | planner, localStorage only so far | — | Planner (polar editor) | polar table. A trip file carries the table of a boat the user made. |

## Trip files

A trip is one JSON file (`src/tripfile.js`), downloaded as `<name>.trip.json`. It has two halves:
- **The choices**, a section per part. Opening the file puts them back into the planner.
- **The plan**, a snapshot of what the planner predicted when the file was saved. It is never changed afterwards. It holds everything needed to rebuild the model without the route network or NOAA, for post-trip analysis.

```jsonc
{
  "format": "bay-delta-trip", "version": 1, "meta": {},
  "route": {"from": "alameda", "to": "pittsburg", "lines": {"redrock": "channel"}},   // place ids; the line in each reach on this route
  "access": {},               // route access: speed, and the effects at each end
  "vessel": {"mode": "qtd", "motor": false, "src": "avg", "avg": 5.5, "spr": 0.5, "boat": "disp30", "polar": null,   // polar: the tables, when the user made the boat
             "effUp": 80, "effDn": 90, "tack": 90, "gybe": 60, "spin": true},
  "wind": {"dir": 270, "spd": 15, "segments": null},   // segments: per segment null (the general wind) or {dir, spd}, either one null
  "when": {"from": "2026-12-26", "days": 14, "hours": [6, 18], "plan_by": "dep", "timing_error_min": 20},
  "depth": {}, "odds": null,  // depth settings; arrival odds settings (null without them)
  "candidates": [{"day": "2026-12-27", "hour": 8.25, "shown": true, "ref": false, "slot": 0}],   // hour: local clock; slot: colour
  "plan": {
    "saved": "2026-12-25T16:20:00Z",
    "currents": "noaa",       // or "synthetic" (test mode) or "none" (still water)
    "cfg": {},                // the options of buildModel() in src/model.js, without pts and noaa
    "points": [],             // the route points given to buildModel()
    "stations": {"SFB1215/8": {"name": "Brooklyn Basin", "flood": 110, "ebb": 290, "events": [["2026-12-27T08:12:00Z", 0, "slack"], ["2026-12-27T11:02:00Z", -1.3, "max"]]}},
    "lags": {"SFB1215/8>SFB1213/12": 0.2},   // hours the planner shifted neighbouring stations by; "A>B-" when they point opposite ways
    "trips": [{"candidate": 0, "leave": "2026-12-27T16:15:00Z", "arrive": "2026-12-28T00:40:00Z",
               "spread": {"of": "arrive", "from": "2026-12-28T00:05:00Z", "to": "2026-12-28T01:20:00Z"},   // of "leave" when planned by arrival
               "track": [[0, 0, 0.2], [0.05, 0.28, 0.2]]}]   // hours since leaving, nm along the route, current in kt (+ is with you)
  }
}
```

- **Rebuilding the plan:** `planModel(plan)` gives the planner's model back, and `transit(M, tuOf(trip.leave), 1, 0, true)` sails a trip on it. Use `planStore(plan)` for the currents: it takes the saved `lags`. The planner works a lag out from the first days of the months it loaded, so working it out again from the few days in the file can give another one.
- **Events** cover 24 h either side of the trips, plus 4½ h for the largest lag and timing error.
- **Changes** are found by comparing the choices with the ones in the file, so changing a tab or a measure is not a change.
- **Save** writes new choices with a new plan. With nothing changed it does nothing, and **Details…** changes only the name, description and notes, so looking at a finished trip never replaces its plan. **Save as…** makes a new trip with today's result.
- **Opening** checks every value (`readTrip()`). What cannot be used is replaced by the planner's usual setting, and the trip bar says so. It also says when today's result differs from the plan: another route, other currents, or a trip that moved by 5 minutes or more.
- **Phones** open trips but do not save them.
- The planner keeps which trip is open in `bay-delta-trip-open`, apart from its own state.

## Still open

- **Copy to another route** on the wind page: built in round 3 and on hold. It may change once wind files are tied to network routes rather than the mockup's port-to-port lines.
- Wind files hold one route each, so a wind pattern for a whole area may need its own kind later.
