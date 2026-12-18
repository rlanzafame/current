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
| Trip | planned | — | Planner | see ROUTE_FILES.md |
| Vessel | planner, localStorage only so far | — | Planner (polar editor) | polar table |

## Still open

- **Copy to another route** on the wind page: built in round 3 and on hold. It may change once wind files are tied to network routes rather than the mockup's port-to-port lines.
- Wind files hold one route each, so a wind pattern for a whole area may need its own kind later.
