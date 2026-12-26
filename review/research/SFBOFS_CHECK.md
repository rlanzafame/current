# SFBOFS, measured currents and river flow: first check (2026-12-20)

## Question
FUTURE_IDEAS §3 proposes using NOAA's SFBOFS hydrodynamic model to correct the tidal current predictions the planner uses, or to calibrate their uncertainty. Before building anything: how far apart are the model and the predictions on our route, and which one is closer to measured currents?

## Data (all public, no keys)
- **NOAA current predictions:** 6-minute series at the planner's stations, same bins as the planner (`STATIONS` in the planner).
- **SFBOFS nowcast:** model stations file, read as text through NOAA's OPeNDAP server, so no NetCDF library is needed. About a month is kept online. The sigma layer nearest the NOAA bin depth is used, projected on the model's own main flow axis.
- **Measured currents:** NOAA PORTS current meters at Martinez-Amorco Pier (s06010), Southampton Shoal (s08010) and Oakland Outer Harbor (s09010), plus USGS velocity gauges at Jersey Point (11337190) and Rio Vista (11455420).
- **River flow:** NWPS (National Water Prediction Service). Sacramento River at Freeport `FPOC1`, with 30 days observed plus a 5-day forecast.

**Period:** 2026-11-22 to 2026-12-19 (28 days). Sacramento flow fell from 18 to 8 kcfs, which is low.

**To rerun:**
- `node scripts/sfbofs-check.mjs 28 20261219` writes `data/sfbofs-check.json`.
- `node scripts/usgs-check.mjs 28 11337190 SFB1329 8` writes `data/usgs-check-<id>.json`.

Raw downloads stay in `.cache/` (not committed).

## Results

How the columns are read:
- **gain:** the size of the tidal swing relative to the reference (1 = same).
- **flood** and **ebb:** peak strength relative to the reference.
- **bias:** the mean difference in kt, where + means toward flood.
- **lag:** + means later than the reference.
- **slack:** median minutes from the reference's slack to its own, for slack before flood and slack before ebb.

### 1. Against measured currents
This is the deciding check: which source matches what the current meters measured?

| Current meter | Compared | RMS kt | bias | gain | flood | ebb | slack → flood | slack → ebb |
|---|---|---|---|---|---|---|---|---|
| Martinez-Amorco (s06010, the planner's Benicia Bridge station) | **NOAA prediction** | **0.25** | -0.08 | **0.96** | 0.95 | 1.08 | -2 | -8 |
| | SFBOFS model | 0.66 | 0.02 | 0.54 | 0.54 | 0.51 | -46 | -19 |
| Southampton Shoal (s08010) | **NOAA prediction** | 0.24 | -0.09 | 0.97 | 0.87 | 1.20 | -3 | -3 |
| | SFBOFS model | 0.24 | -0.15 | 0.96 | 0.75 | 1.12 | 5 | -6 |
| Oakland Outer Harbor (s09010; only 39 h measured) | NOAA prediction | 0.17 | -0.03 | 0.88 | 1.04 | 0.88 | 10 | -23 |
| | SFBOFS model | 0.27 | 0.17 | 0.79 | 1.14 | 0.57 | 2 | 48 |

**Takeaway:** in these four weeks, NOAA's predictions matched the measured current well, to about 0.25 kt RMS and within about 10 minutes at slack. The model was as good at Southampton Shoal but much weaker at Martinez, where its swing was about half of what was measured.

### 2. SFBOFS model against NOAA predictions, along the route

| Station | Where | RMS kt | bias | gain | flood | ebb | slack → flood | slack → ebb |
|---|---|---|---|---|---|---|---|---|
| SFB1215 | Brooklyn Basin | 0.10 | -0.05 | 0.85 | 0.82 | 0.91 | 56 | -28 |
| SFB1213 | Oakland Inner Harbor | 0.32 | 0.05 | 1.29 | 1.37 | 1.23 | -63 | 27 |
| SFB1218 | Emeryville | 0.06 | 0.00 | 0.98 | 0.98 | 0.98 | 40 | 32 |
| SFB1309 | Pt Chauncey | 0.22 | 0.06 | 0.89 | 0.91 | 0.80 | -7 | 8 |
| SFB1312 | Pt San Pablo | 0.35 | 0.21 | 0.93 | 0.94 | 0.86 | -18 | 14 |
| SFB1315 | Pinole Shoal | 0.41 | 0.26 | 0.89 | 0.93 | 0.83 | -40 | 14 |
| SFB1316 | Davis Point | 0.52 | 0.37 | 0.81 | 0.89 | 0.68 | -46 | 17 |
| SFB1318 | Carquinez Bridge | 0.57 | 0.45 | 0.92 | 1.01 | 0.74 | -47 | 18 |
| s06010 | Benicia Bridge (Martinez-Amorco) | 0.62 | 0.11 | 0.56 | 0.57 | 0.47 | -40 | -5 |
| SFB1323 | Roe Island | 0.49 | 0.33 | 1.00 | 1.08 | 0.84 | -31 | 22 |
| SFB1324 | Middle Point | 0.50 | 0.30 | 1.04 | 1.01 | 0.88 | -28 | 15 |
| SFB1325 | Simmons Point | 0.45 | 0.17 | 1.06 | 1.02 | 0.94 | -15 | 15 |
| SFB1326 | New York Slough | 0.71 | 0.51 | 0.64 | 0.84 | 0.39 | -22 | 60 |
| SFB1327 | Antioch Point | 2.43 | 2.23 | 1.57 | 2.45 | 0.71 | -59 | 87 |
| SFB1329 | Antioch, Route 160 | — | — | — | — | — | — | — |

**Pattern:** from Pinole Shoal to Pittsburg, the model's ebbs are 15–60% weaker than predicted while its floods are about the same. Its flood starts 15–50 minutes earlier and its ebb 15–60 minutes later. On average it runs 0.2–0.5 kt toward flood.

**This pattern follows river flow:** the daily bias correlates with Freeport flow at r = -0.4 to -0.56, so more river flow means less bias. That is the expected direction. But at the one current meter in this stretch (Martinez, section 1), the measurement sides with the predictions, not the model.

**Model problems found:**
- **Antioch Point (SFB1327):** the model runs about 2 kt toward flood almost all the time, which is not physical.
- **Antioch Route 160 (SFB1329):** the model station has no flow at all (dry or switched off).

### 3. The stretch with no NOAA station: USGS gauges
USGS measures the cross-section mean current, which peaks lower than the mid-channel surface current.

| USGS gauge | Compared with | r | gain | lag | flood peak, predicted → measured | ebb peak, predicted → measured |
|---|---|---|---|---|---|---|
| Jersey Point (11337190) | SFB1329, Antioch Route 160 | 0.96 | 0.99 | +18 min | 1.51 → 1.42 kt | 2.01 → 1.56 kt |
| Rio Vista (11455420) | SFB1329 | 0.96 | 0.67 | +12 min | 1.52 → 0.87 kt | 2.01 → 1.10 kt |

At Jersey Point, where the planner interpolates between Antioch Route 160 and Vulcan Island, the measured current is close to Antioch Route 160 delayed by about 18 minutes. Its ebb peaks are about 20% lower, partly because a cross-section mean runs lower than the channel.

**The planner's own blend at Jersey Point** (the same code as the app, December 1–19, `node scripts/jersey-check.mjs 202612`) matches the gauge well:
- r = 0.96, RMS 0.30 kt.
- Timing is within 5 minutes.
- Peaks: blend +1.29 / -1.63 kt, measured +1.40 / -1.49 kt.

The interpolated stretch is better than its "low confidence" label suggests, at least in low river flow.

## What this means
1. **Keep NOAA's predictions as the base.** With measurements to check against, the predictions beat SFBOFS in the Carquinez–Suisun stretch, and matched them elsewhere.
2. **Don't build the SFBOFS correction overlay yet** (FUTURE_IDEAS §3, use 2). The model's differences from the predictions are large where the one measurement says the predictions are right. The overlay would need to be checked against PORTS meters region by region first, and the Antioch stations would need to be excluded.
3. **Uncertainty (Stage 2):** measured-versus-predicted gives a first error size of about **0.25 kt RMS** and **about ±10 minutes at slack**, in low river flow. High-flow winter weeks are likely worse; rerun this after a storm.
4. **Usable now, all browser-callable:**
   - USGS live velocities: Jersey Point and Rio Vista cover the planner's weakest stretch.
   - NWPS river flow with a 5-day forecast: a "high river flow, ebbs stronger than predicted" warning is possible.
   - NOAA PORTS measured currents at Martinez, Southampton Shoal and Oakland.

## Limits
- One period (four weeks, low flow) only.
- Three current meters, one of them with 39 hours of data.
- The model is compared at its station points, not along the route lines.
- USGS gauges measure section means.
- PORTS meters sit near piers and channel edges, so they are not mid-channel.
