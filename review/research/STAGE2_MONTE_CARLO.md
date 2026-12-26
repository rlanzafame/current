# Stage 2 Monte Carlo: design note for discussion (2026-12-16)

## First draft built (2026-12-25): arrival odds
The planner has a draft, called **Arrival odds** on the page. The code is [src/odds.js](../src/odds.js) (pure functions, tests in `test/odds.test.js`); `transit()` and `uAt()` in `src/model.js` take one run's changes as an optional last argument.

**What it does**
- Each candidate is sailed 1,000 times with small random changes. The chance of arriving by a time is the share of the runs that has arrived.
- **Arrival odds tab:** a sentence and a curve per candidate, with sunset and the chosen time marked, and what drives the spread.
- **Table:** chance before sunset and chance by the chosen time. When planning by arrival, also the time to leave by for the wanted chance.
- **Settings**, in "Prediction uncertainty": minutes early and late, the time to arrive by (16:00), the wanted chance (90%).

**Answers to the questions at the end of this note**
1. ± spread is one standard deviation.
2. Departure slip is triangular: 10 min early to 30 min late, most often on time. Both numbers can be edited.
3. The results that matter: before sunset, and by a chosen time.
4. No probability heatmap; candidates only.
5. A fixed seed and the same draws for every candidate.
6. Boat speed varies mostly for the whole trip.
7. Planning by arrival aims at a probability, 90% by default.

**What is sampled** (one standard deviation)

| Source | Spread | How it is shared |
|---|---|---|
| Boat speed | The vessel's ±; ±10% with a polar | 80% of the variance for the whole trip, the rest changes over about 1 h |
| Departure slip | Triangular, see above | Per run |
| Current timing | The page's "current timing error" (20 min) | 70% of the variance shared by all stations, 30% per station |
| Current strength | ±12%, average 1 | Stations vary together, less with distance (falls off over 10 nm) |
| Wind, only with a polar | ±20°, ±25% | 80% of the variance for the whole trip, 20% per segment |

**Choices made while building**
- Sunset and the chosen time are those of the day the trip leaves. A trip that leaves later than that shows "leaves after" instead of a chance; otherwise an overnight trip would look almost sure to arrive before (the next) sunset.
- What drives the spread: each source is varied alone, and the shares are of the variance. A source that spreads arrivals twice as much gets four times the share.
- Route access stays at its set speed (motoring), without a spread.
- Percentages never show 100%: above 99.5% the page says ">99%".

**Left out**, because the user closed the work on more precise currents (2026-12-22): interpolation error, lateral position, and anything based on measurements. Also not built: worst foul current and stall chances, a quantile strip on the timeline, stops and delays. The sections below are the original note.

## The original note

This is a proposal to react to, not a decision. [DECISIONS.md](DECISIONS.md) says the Monte Carlo design is to be reviewed together before building. Recommended defaults are marked **(rec.)**. The questions at the end are yours to decide.

## What Stage 2 answers
For the few candidates picked in Stage 1, it answers: *how likely am I to arrive by a given time, and what could make it go wrong?*
- **Arrival distribution** per candidate: P10 / P50 / P90 and a small histogram or violin. In arrive-by mode, the **departure** you need for a chosen probability of arriving in time.
- **Probabilities you can act on:**
  - P(arrive before sunset),
  - P(arrive by a target time),
  - P(the worst foul current exceeds a threshold, for example 1.5 kt),
  - P(stall: speed over ground below 1 kt for more than 15 min).
- **What drives the spread:** the same runs repeated with one source switched off at a time, shown as a small bar. For example: "timing error 60%, speed 30%, departure slip 10%".

## Speed budget (measured)
One simulated Alameda → Stockton trip takes about **20 µs** in Node (synthetic currents; NOAA grids are similar). That allows:
- **1,000 runs × 8 candidates ≈ 0.2 s:** instant, on the main thread.
- **A probability heatmap** (14 days × 48 times × 200 runs ≈ 134,000 runs ≈ 3 s): feasible in a Web Worker, filling in as it goes.

## Sources of uncertainty and how to sample them

| Source | Model (rec.) | Default | Correlation | Notes |
|---|---|---|---|---|
| **Boat speed** | Multiplier per run × slow wander along the route (AR(1) with about a 1 h memory) | ± spread from the vessel panel (avg mode); ±10% on efficiency (polar mode) | Most of it is shared by the whole trip (crew, sea state); a little varies by reach | A wind-driven component comes from the wind spread below |
| **Wind** (detailed mode with polars) | Direction ± σ° and speed ± σ% per run, with smaller per-segment variation | σ 20°, 25% | Whole-trip plus per-segment | Defaults only; no forecasts (scope decision) |
| **Current timing** | Time shift per station: shared part + local part | σ = the "current timing error" (20 min) | About 70% shared across stations, 30% local | This is Stage 1's ± timing error, now sampled |
| **Current strength** | Amplitude factor per station (lognormal) | σ 12% | Correlated between neighbours (falls off over about 10 nm) | |
| **Interpolation error** | Extra additive noise where the route is interpolated (between stations, or a station failed to load) | From [BLEND_VALIDATION.md](BLEND_VALIDATION.md): about 0.2–0.5 kt in channels, about 0.6 kt in the Central Bay, more upstream of Sherman Island | Slowly varying in time (about 2 h memory) | Per-reach values, not one global number |
| **Departure slip** | Skewed toward leaving late: triangular −10 / 0 / +30 min **(rec.)** | User-editable | Per run | Arrive-by mode: applies to the computed departure |
| **Lateral position in the corridor** | Folded into current strength for now (an extra ±10% in wide reaches) | Scales with corridor width | Per reach | Becomes real once depth-scaled currents exist (FUTURE_IDEAS §2) |
| **Stops and delays** | Optional fixed events (fuel, bridge opening) with a duration range | Off | | Later |

**Sampling:**
- **Common random numbers (rec.):** every candidate uses the same draws. Differences between candidates then come from the tide, not from sampling noise. A fixed seed keeps the numbers from flickering as you tweak inputs.
- **Quasi-random draws (Sobol or Latin hypercube)** to get stable percentiles with about 500 runs instead of 2,000.

**Implementation sketch:**
- `transit()` gains an optional `perturb` object, holding per-anchor amplitude factors and time shifts, the speed series and the interpolation-noise series.
- `uAt()` applies them: the blend already works per anchor (A/B), so each anchor's factor and shift slot straight in.
- A pure `simulate(M, candidate, settings, seed)` returns the arrays of arrival times and per-run statistics. It is easy to unit-test: zero spreads must reproduce Stage 1 exactly.

## How it would look
- **Table:** add P10 / P50 / P90 arrival and P(before sunset), and replace the ± column with the P10–P90 range.
- **Timeline tab:** replace the hatched arrival box with a small violin or quantile strip.
- **New "Arrival odds" tab:** cumulative curves (P(arrived) against clock time), one per candidate, with sunset and your target time marked.
- **Heatmap option:** colour by P(arrive before sunset), or by P50 travel time, computed in a worker and filling in progressively.

## Calibration (developer mode, later)
- NOAA PORTS current meters (Oakland ×2, Southampton Shoal, Martinez–Amorco) against predictions give amplitude-ratio and timing-offset distributions by station and season. USGS velocity sites do the same in the Delta.
- Store the results as per-reach defaults in the route network file, next to each node's station.
- River outflow makes ebbs stronger and floods weaker upstream. A seasonal "high outflow" option could shift the amplitude factors. That needs data first.

## Questions for you
1. **What does "± spread" mean?** About one standard deviation **(rec.)**, a 90% range, or hard min/max limits?
2. **Departure slip:** late-skewed (−10 / +30 min) **(rec.)**, symmetric, or entered as "I usually leave up to N min late"?
3. **Which outputs matter most to you?** Before sunset, by a target time, worst foul current, or stall risk? That decides which columns appear by default.
4. **Probability heatmap:** worth a background computation, or is Stage 2 per candidate only?
5. **Common random numbers with a fixed seed (rec.)**, or fresh draws each time (shows sampling noise, flickers)?
6. **Speed variation:** mostly whole-trip (rec.), or more per-reach?
7. **Arrive-by mode:** target a probability, e.g. "leave by 08:40 for a 90% chance of arriving by 17:00"?
