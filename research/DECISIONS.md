# Design decisions (planning phase, 2026-12-15)

## Scope (v1)
- **Boat:** a sailboat, modeled with an average speed through the water plus a spread, both configurable. The planner does no wind forecasting.
  - Wind, light-air and tacking effects come in only through the probabilistic tools (uncertainty sampling).
  - Later options: min/max speeds, and rest stops at chosen locations.
- **Legs:** single legs only. Multi-leg trips come later, as chains of single legs.
- **Primary trips:** from Alameda (Fortman Marina etc.), Berkeley or Richmond to Pittsburg or Stockton Sailing Club.
- **Not in v1:** bridge clearance and depth checks.

## Two-stage workflow (revised 2026-12-15)
1. **Stage 1, screening (top priority, built and tested first).**
   - Pick the **day and time of day** (early, morning, lunchtime, afternoon, evening) that minimize adverse current.
   - Uses current predictions plus interpolated values, with **no Monte Carlo**, and must be **extremely fast**.
   - **Departure windows are defined relative to sunrise and sunset** by default. They must be very easy to edit in the app: preset drop-downs plus custom time entry.
   - **Each window is evaluated at evenly spaced departure times**, for example every 15 min. The result shows the **optimal departure time** in the window plus a **sensitivity metric**: how much worse leaving 15, 30 or 45 min before or after the optimum would be. A semi-quantitative indicator is fine.
   - **No arrival time-of-day buckets** (dropped). Show arrivals as a **rough distribution visual or table**, with sunrise, sunset and other key times for context. It is computed cheaply, for example a few runs at speed ± spread and departure ± offset, without Monte Carlo.
   - **The workflow is iterative, with visual continuity:**
     - The user first sets a **min–max range of days** and a **min–max range of departure times**. Both are easy to widen or narrow afterwards.
     - The user enters a departure time and immediately sees a rough arrival estimate with an approximate uncertainty band.
     - As the user tweaks values, the **chart axes and extent stay fixed within the chosen ranges as much as possible**, so changes are easy to see. Axes rescale only when values move outside the range or the user changes the range.
     - **Arrive-by mode is the same workflow worked backwards:** set the arrival-time range and see the departure estimates and bands.
2. **Stage 2, detailed analysis.**
   - Runs only on the few day and time-of-day candidates picked in Stage 1.
   - The full Monte Carlo gives the arrival-time distribution, reflecting that the actual departure shifts somewhat within the chosen window.
   - The user will have opinions on the Monte Carlo design, so review it with them before building.

## Trip library (community)
- The main developer occasionally commits trip files into a **library** in the repo. Users on desktop *and* mobile can search and use it, read-only on mobile.
- It can become community-contributed: users submit their own files by **pull request**. That needs a documented file schema plus automatic validation (CI) of submissions.
- Personal trip files still never go into the repo unless they are deliberately submitted to the library.
- **The file structure is modular.** Separate parts can be combined into one trip, as a zip bundle or one JSON with sections (format to be decided):
  - **Route file** (geography): start, end, waypoints, corridor, channel info. **This is the only part needed at first.**
  - **Vessel/captain file**:
    - boat type (sail or motor),
    - average sailing speed vs motoring speed,
    - tacking and downwind jibing angles,
    - rest stops (typical number, duration).

    It is not needed initially. The app ships **default boat types** with default values, and those become the basis of the vessel file format later.
  - Later: plan and snapshot data, actual GPX and times, post-trip analysis.
  - Extra distance comes only from tack and jibe behavior in the vessel file. The route corridor adds none (see Routing).

## Queries and outputs
- **Three query types:**
  1. find good days and departure windows across a date range weeks ahead,
  2. arrival distribution for a given departure,
  3. departure options for a target arrival.
- **Main ranking metric:** net current benefit, meaning the average along-track current over the trip, with + for help.
  - Also computed: median transit time and an adverse-weighted score.
  - Includes a **visualization of the estimated current benefit at each location along the route**.
- **Constraints:** maximize favorable current and minimize adverse current. Daylight, departure-time limits and similar are **summary info**, not constraints.

## Routing and base map
- **Base map:** a liberal navigable-water layer built from NOAA ENC depth areas plus USACE federal channels. It is stored as separate, versioned GeoJSON files.
  - A **viewer/editor/saver** is part of the developer tooling. It is also useful to desktop users.
- **Route editing:** users edit routes on a map, with a **lateral corridor**. The corridor is every place the boat could plausibly be, which covers non-direct sailing and choices made underway.
- **The simulation uses the corridor explicitly**, with extra distance counted **only once** (revised 2026-12-15):
  - **Extra distance and route uncertainty come only from tacks and jibes.** These are vessel/sailing behavior, set by default boat values now and the vessel file later.
  - **The corridor width adds no distance.** It only bounds where the boat can be, so the model can pick up the differences in current across the corridor.
  - **Deferred:** choosing a different path within the corridor to chase favorable or avoid adverse current (current-optimized routing).
- **Tack and jibe model** (2026-12-15, revised):
  - **Wind is set as an angle relative to the direction of travel for each segment**, user-customizable per segment, with a route-wide default. This lets users describe expected conditions without weather data. Actual weather may feed post-trip analysis much later.
  - **No time penalty per tack or jibe.**
  - Each route segment is evaluated on its own, because the angle to the wind changes as the route bends.
  - **Distance factor:** a segment at angle α off the wind that lies inside the no-go zone (half tacking angle β) has distance factor `cos α / cos β`. Dead upwind with a 90° tacking angle (β = 45°) gives 1.414. The same formula applies downwind with the jibing angle.
  - **Geometric caveat:** zig-zag total length does not depend on the number of tacks. **The corridor width therefore changes the number of tacks, not the distance.** Width affects time through a per-tack or per-jibe penalty, plus the bends in the route.
  - This may turn out not to matter much in practice, depending on how routes line up with wind and current.
- **Cross-channel current variation:** deferred, all documented in [FUTURE_IDEAS.md](FUTURE_IDEAS.md).
  - **Depth-based scaling of current speed:** defer, but not for long. Check bathymetry availability during the geodata research ([GEODATA.md](GEODATA.md)).
  - **SFBOFS:** high interest, both for prediction-deviation analysis and as a current-correction overlay layer.
  - **Eddies:** handled as local-knowledge layers.
- **Layers as a general concept:** a base channel-limits layer plus overlays (shallow areas, bathymetry, eddies and local knowledge, current corrections, other info), loaded as **layer sets**. This replaces the idea of a single route or geography file. See [FUTURE_IDEAS.md](FUTURE_IDEAS.md) §1.

## Currents and uncertainty
- **Source:** NOAA CO-OPS current predictions, using the **shallowest depth bin**.
- **Between stations:** a **distance-weighted blend** of nearby stations. The blend runs along the channel and stays within the same basin.
- **Pittsburg → Stockton:** interpolate between the Antioch stations and Vulcan Island, using Delta tide-station timing as a guide. This reach is flagged as low confidence, with wider uncertainty.
- **Monte Carlo uncertainty in v1:**
  - boat speed spread,
  - current prediction error (strength and timing, larger in the Delta),
  - departure slip,
  - lateral route variation.
- **Error magnitudes:** start with user-adjustable defaults. Calibrate later in developer mode with Python, comparing NOAA PORTS and USGS observations against predictions.
- **Later, not prioritized:** real-time, observed and forecast data (USGS, SFBOFS).

## Post-trip analysis
- Compare the plan against what actually happened, from a **GPX upload or manual times**, and explain the deviations.
- Trip files are JSON with a **snapshot of the predictions used at planning time**.

## Architecture
- **Single web page:** plain ES modules with no bundler, and a map library from a CDN. Hosted on **GitHub Pages**.
- **Two modes, same features:**
  - **User mode** (hosted or local): plan, save and load trip files as local files (download/upload, or the File System Access API where supported), and run post-trip analysis. No cloud and no database.
  - **Local developer mode:** a local server plus a conda env for Python/JS analysis. Used to add or edit base maps and data, and to calibrate. Commits happen only in developer work.
- **User trip files never live in the git repo.** The trips folder is gitignored or sits outside the repo.
- Desktop plus a responsive phone layout. Offline use underway is not required.
- **Creating and saving personal trip files, post-trip analysis and the base-map editor are desktop-only.** Mobile users plan, view, and search and use the trip library (read-only). That means desktop Chrome/Edge (File System Access API) and desktop Firefox/Safari (download/upload fallback) are the only file-handling targets.
