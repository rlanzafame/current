# Stage 2 Monte Carlo: design note for discussion (2026-12-16)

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
