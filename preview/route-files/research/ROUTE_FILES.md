# Quick-mode route files: draft for review (2026-12-16)

Quick mode needs a stored route between any two places. Each route is the line a boat follows along the navigable channels, plus the NOAA station and corridor width at each waypoint. This document proposes:
- a file format,
- a first draft built from the mockup's tables and USACE channel centerlines,
- a list of things to decide together.

**Map of the draft:** [mockups/network-review.html](../mockups/network-review.html) (preview: https://rlanzafame.github.io/current/preview/route-files/mockups/network-review.html). Channel lines are solid and straight guesses dashed. Tap a line or point for details.

## Proposal: one network, not one file per route

Store a **network**: places, waypoints and the channel lines between them. Routes are found by shortest path, so 7 places give 21 routes from one file, and adding a place adds its routes for free. Detailed-mode route files, with alternatives and corridors, can still be separate files that reuse the same waypoints.

```jsonc
{
  "format": "bay-delta-network", "version": 0,
  "places": { "alameda": {"name": "Fortman Marina, Alameda", "short": "Alameda", "node": "fortman"} },
  "nodes": {
    "fortman": {"name": "Fortman Marina", "lat": 37.779, "lon": -122.247, "kind": "marina",
                "station": "SFB1215/8", "confidence": "h", "corridor_nm": 0.08}
  },
  "edges": [
    {"from": "fortman", "to": "brooklyn", "via": [[37.781, -122.251]], "via_source": "USACE NCF centerline"}
  ]
}
```

- **Distances are never typed in.** They are measured along `from → via… → to`. The mockup's typed-in chain distances turned out to be inconsistent with its own coordinates. For example, Pt San Pablo → Pinole Shoal was listed as 4.5 nm, shorter than the 6.0 nm straight line between the two points.
- **Each node carries its current source:** the NOAA station (`id/bin`) and a confidence code. The codes are `h` harmonic station nearby, `s` subordinate, `i` interpolated, `n` nearest only. It also carries the corridor width used for current sampling in detailed mode.
- **`via` lines** come from channel centerlines where possible, and are drawn by hand elsewhere. `via_source` records which.
- **Code:** [src/network.js](../src/network.js) holds the validation, shortest path and a `routeFromNetwork()`. That function returns points in the same shape the model uses now, so it can replace the mockup's hard-coded chain once the data is reviewed. Tests are in `test/network.test.js`.
- **Tools:**
  - [scripts/snap-network.mjs](../scripts/snap-network.mjs) fills `via` lines from USACE National Channel Framework centerlines. It downloads them, or reads a saved file.
  - The review page above.

## Draft results

Route lengths, mockup table against the draft network, measured along channel lines where they exist and straight elsewhere:

| Route | Mockup table (nm) | Draft network (nm) | Difference |
|---|---|---|---|
| Alameda → Berkeley | 9.0 | 11.0 | +2.0 (22%) |
| Alameda → Richmond | 12.5 | 16.3 | +3.8 (30%) |
| Alameda → Benicia | 34.0 | 34.7 | +0.7 (2%) |
| Alameda → Pittsburg | 48.5 | 48.8 | +0.3 (1%) |
| Alameda → Antioch | 52.0 | 52.4 | +0.4 (1%) |
| Alameda → Stockton | 79.0 | 81.4 | +2.4 (3%) |
| Berkeley → Benicia | 25.0 | 26.8 | +1.8 (7%) |
| Richmond → Pittsburg | 36.0 | 40.0 | +4.0 (11%) |
| Benicia → Stockton | 45.0 | 46.7 | +1.7 (4%) |

The long routes agree to within a few percent. Richmond and Berkeley do not: their spurs join the main line at a waypoint past where a boat would turn (see below).

Edge by edge:

| Edge | Straight (nm) | Along line (nm) | Line |
|---|---|---|---|
| Fortman Marina → Brooklyn Basin | 0.8 | 1.0 | USACE centerline (Oakland Inner Harbor) |
| Brooklyn Basin → Estuary entrance | 3.1 | 3.7 | USACE centerline |
| Estuary entrance → Treasure Is. (east) | 1.7 | 2.0 | USACE centerline (Oakland Outer Harbor) |
| Treasure Is. (east) → Berkeley flats | 2.7 | 2.7 | straight: open water, no federal channel |
| Berkeley flats → Southampton Shoal | 3.1 | 3.1 | straight: open water |
| Southampton Shoal → Pt San Pablo | 5.0 | 5.0 | straight: open water |
| Pt San Pablo → Pinole Shoal | 6.0 | 6.0 | straight: the Pinole Shoal waypoint is more than 1.2 nm from the channel |
| Pinole Shoal → Davis Point | 4.1 | 4.1 | straight: as above |
| Davis Point → Carquinez Bridge | 1.8 | 2.2 | USACE centerline |
| Carquinez Bridge → Benicia Bridge | 5.0 | 5.0 | straight: the centerlines do not join through Carquinez Strait |
| Benicia Bridge → Roe Island | 4.7 | 5.8 | USACE centerline (Suisun Bay Channel) |
| Roe Island → Middle Point | 3.4 | 4.0 | USACE centerline |
| Middle Point → Simmons Point | 1.4 | 1.7 | USACE centerline |
| Simmons Point → Pittsburg | 2.2 | 2.5 | USACE centerline (New York Slough) |
| Pittsburg → Antioch Point | 3.2 | 3.6 | USACE centerline |
| Antioch Point → Sherman Is. east | 3.4 | 4.7 | USACE centerline |
| Sherman Is. east → Jersey Point | 2.6 | 3.8 | USACE centerline (Stockton Deep Water Ship Channel) |
| Jersey Point → Prisoners Point | 6.4 | 6.4 | straight: **the only connecting centerline path (11.2 nm) loops north through another channel**, so it was rejected. Needs a drawn line along the San Joaquin. |
| Prisoners Point → Vulcan Island | 8.7 | 9.3 | USACE centerline |
| Vulcan Island → Stockton Sailing Club | 3.3 | 4.7 | USACE centerline: **check the end**. It runs past the club and hooks back, so the club's position or its attachment point is off. |
| Berkeley Marina → Berkeley flats | 1.3 | 1.5 | USACE centerline (Berkeley Marina channel) |
| Richmond (Marina Bay) → Southampton Shoal | 2.6 | 3.8 | USACE centerline (Richmond channels) |

## To review together
1. **Waypoint positions.** The coordinates were typed in for the mockup and are approximate. In particular:
   - **Pinole Shoal** sits more than 1.2 nm from the Pinole Shoal Channel.
   - **Stockton Sailing Club**'s position looks off.
   - **Fortman Marina** needs checking.
2. **Lines through open water** (Treasure Island → Berkeley flats → Southampton Shoal → Pt San Pablo, Carquinez Strait, Jersey Point → Prisoners Point): draw them by hand, or derive them from ENC fairways and recommended tracks? The ENC "Recommended route centerline" and "Fairway" layers are listed in [GEODATA.md](GEODATA.md).
3. **Ship channel or small-boat line?** A sailboat usually stays out of the ship channel; the shoal-route idea in detailed mode is one example. Centerlines are good for distance and current sampling, but the stored line should be the one a small boat actually follows.
4. **Spur junctions.** Berkeley joins at Berkeley flats and Richmond at Southampton Shoal. A boat from Alameda to Richmond would not go out to Southampton Shoal first. Add junction nodes on the main line, or allow edges between any nodes and let the shortest path choose?
5. **Central Bay waypoints.** [BLEND_VALIDATION.md](BLEND_VALIDATION.md) found that currents around Treasure Island, Emeryville and the estuary don't interpolate well. Each waypoint there should keep its own station, and more station-backed waypoints may be needed (for example near Alameda Point and the Bay Bridge east span).
6. **More places.** Which marinas next? Candidates: Emeryville, Oakland Jack London Square, Sausalito, Vallejo/Mare Island, Rio Vista (Sacramento River branch), Bethel Island.

## Next steps once reviewed
- Fix the waypoints and draw the missing lines, using the review page as the viewer. A simple editor that drags points and draws via lines would be the desktop "route editor" from the earlier plan.
- Switch the mockup's quick mode from the hard-coded chain to `routeFromNetwork()`, and drop the hand distances.
- Keep `scripts/snap-network.mjs` as a helper for new edges. It is not a source of truth.
