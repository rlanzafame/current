# Validation of the along-route current blend (2026-12-16)

## Question
Between two NOAA current stations, the planner estimates the current on the route by blending them. The blend is described in [DECISIONS.md](DECISIONS.md) under "How NOAA data is used":
- weight each station by distance,
- shift each in time by the lag between them,
- project each onto the route direction.

How good is that estimate?

## Method
This is a hold-out test, run with [scripts/validate-blend.mjs](../scripts/validate-blend.mjs).
- **Route and period:** Alameda → Stockton, NOAA predictions for January 2027 (29 days, sampled every 5 min). The test uses the same model code as the app, `src/model.js`.
- **Procedure:** for each station inside the route, leave it out. Predict the current at its waypoint from the remaining stations. Compare with that station's own NOAA prediction, projected onto the route the same way.
- **Baselines:**
  - the same blend with **no time shift**,
  - the **nearest remaining station alone**.
- **Metrics:**
  - RMS error in kt,
  - correlation *r*,
  - ratio of predicted to true peak flood and ebb,
  - the time offset that best aligns the prediction with the truth.
- **Caveat:** leaving a station out roughly doubles the gap the blend has to bridge. Errors in normal use, with every station present, will be smaller than these. Read the numbers as a pessimistic bound.

To rerun: `node scripts/validate-blend.mjs 202701 alameda stockton`.

## Results

Current is the along-route component (kt, + toward Stockton).

| Station left out | nm | RMS of true current | Blend RMS error | r | No-lag RMS error | Nearest-only RMS error (station) | Peak ratio flood / ebb | Timing offset (min) |
|---|---|---|---|---|---|---|---|---|
| Estuary entrance (SFB1213/12) | 4.5 | 0.38 | **0.42** | 0.69 | 0.42 | 0.25 (Brooklyn Basin) | 108% / 178% | -30 |
| Treasure Is. (east) (PCT0336/1) | 7.0 | 0.98 | **0.79** | 0.81 | 0.79 | 0.79 (Estuary entrance) | 36% / 25% | 5 |
| Berkeley flats (SFB1218/1) | 10.5 | 0.17 | **0.36** | 0.52 | 0.36 | 0.83 (Treasure Is. (east)) | 241% / 235% | -105 |
| Southampton Shoal (SFB1309/11) | 14.0 | 1.03 | **0.39** | 0.96 | 0.39 | 1.12 (Berkeley flats) | 65% / 63% | 30 |
| Pt San Pablo (SFB1312/16) | 18.0 | 1.62 | **0.65** | 0.97 | 0.71 | 0.65 (Southampton Shoal) | 61% / 71% | 25 |
| Pinole Shoal (SFB1315/6) | 22.5 | 1.10 | **0.47** | 0.97 | 0.44 | 0.94 (Pt San Pablo) | 126% / 128% | -30 |
| Davis Point (SFB1316/9) | 27.0 | 1.28 | **0.17** | 0.99 | 0.18 | 0.31 (Carquinez Bridge) | 111% / 103% | 10 |
| Carquinez Bridge (SFB1318/9) | 29.0 | 1.48 | **0.32** | 0.99 | 0.33 | 0.31 (Davis Point) | 84% / 83% | -15 |
| Benicia Bridge (s06010/16) | 34.0 | 1.10 | **0.47** | 0.94 | 0.45 | 0.54 (Carquinez Bridge) | 96% / 132% | 20 |
| Roe Island (SFB1323/8) | 39.0 | 1.17 | **0.30** | 0.97 | 0.30 | 0.27 (Middle Point) | 117% / 81% | -10 |
| Middle Point (SFB1324/8) | 43.0 | 1.14 | **0.25** | 0.99 | 0.24 | 0.37 (Simmons Point) | 106% / 120% | 5 |
| Simmons Point (SFB1325/9) | 46.0 | 1.44 | **0.33** | 0.99 | 0.33 | 0.32 (Pittsburg) | 79% / 79% | -10 |
| Pittsburg (SFB1326/9) | 48.5 | 1.14 | **0.16** | 0.99 | 0.13 | 0.32 (Simmons Point) | 101% / 100% | 15 |
| Antioch Point (SFB1327/13) | 52.0 | 0.81 | **0.25** | 1.00 | 0.25 | 0.41 (Pittsburg) | 130% / 127% | -10 |
| Sherman Is. east (SFB1329/8) | 55.5 | 0.95 | **0.21** | 1.00 | 0.23 | 0.17 (Antioch Point) | 78% / 80% | 5 |

Mean over 15 stations: the blend's RMS error is 0.37 kt, against a true RMS of 1.05 kt. The no-lag blend also gives 0.37 kt; the nearest station alone gives 0.51 kt.

## Findings
1. **From Southampton Shoal up through the Delta, the blend works.** Correlation is 0.94–1.00 and the RMS error is 0.16–0.47 kt, a fraction of currents of 1–1.6 kt. Timing is within about ±30 min. This is the part of the route where the planner's day-to-day choices matter most (Pinole Shoal, Carquinez Strait, Suisun Bay).
2. **The Central Bay stretch (Estuary entrance → Treasure Island → Berkeley flats) is not well served by blending.**
   - Neighbouring stations there have very different currents. Treasure Island east has strong currents (RMS 1 kt), but the blend from its neighbours gives only 25–36% of its peaks.
   - Off Emeryville (Berkeley flats) the current is weak (RMS 0.17 kt), but the blend more than doubles it and is 1¾ h out of phase.
   - The cause is geography, not the blending method. The flood splits around Yerba Buena and Treasure Islands, and the estuary is a side channel.
   - **Implication:** this stretch needs well-chosen stations right on the route, and no reliance on interpolation between them. Each of these waypoints already has its own station, which is the right setup. If a route crosses this area between stations, it should be flagged as lower confidence, or more waypoints with stations should be added.
3. **Pt San Pablo is under-predicted by about 35%.** The strait between San Pablo Bay and the Central Bay is narrower than either neighbour, so it runs faster. Blending averages it down. The route already has a station there, so this only matters if that station fails to load, which is the new per-station fallback case. Then the reach is marked "interpolated".
4. **The time shift adds almost nothing** (mean RMS 0.37 kt with and without it). Most station pairs are either close in phase or fall back to zero lag because the correlation test is not clear-cut. It does no harm, so keep it, but don't expect much from it.
5. **The blend beats the nearest station alone** on average (0.37 vs 0.51 kt), most clearly in long reaches such as Southampton Shoal, Pinole Shoal and Middle Point. In a few places the nearest station is slightly better: Brooklyn Basin for the estuary entrance, Middle Point for Roe Island, Antioch Point for Sherman Island. Those are pairs in the same channel with nearly identical currents.

## Follow-ups
- Mark the Central Bay crossing (Estuary → Treasure Island → Berkeley flats) as lower confidence whenever any of its stations is missing. Consider extra route waypoints tied to stations near Alameda Point and the Bay Bridge east span. That belongs in the quick-mode route files task.
- For the Stage 2 uncertainty model, use per-reach errors like these (about 0.2–0.5 kt in the channels, more in the Central Bay) rather than one global value.
- Rerun this check for other routes as they are added (Berkeley, Richmond), and for a summer month when river flow is lower.

## Side finding: NOAA API flakiness
While running this test, NOAA answered "no predictions" for Point Chauncey (SFB1309) for January 2027. A minute later the same request returned data. The same error appeared once in the page during screenshot runs. The app now retries 4 times, pausing 1.5, 4 and 10 s. If a station still fails, only that station is dropped: its reach is interpolated and a Retry button is shown.
