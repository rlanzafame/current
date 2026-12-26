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

## App modes and layout (2026-12-15, after mobile review of mockup v1)
Prototype: [mockups/planner-v2.html](../mockups/planner-v2.html). It supersedes the v1 controls where they differ.
- **Two planning modes, chosen with a selector at the top:**
  - **Quick Time and Distance (QTD):** the user picks only a start and a finish. The app uses a stored **minimum-distance route** along the navigable channels, from route files we create together, and interpolates the current along it. It uses average speed ± spread only. All inputs that are not needed (wind, polar, tack and gybe angles, motor) are **greyed out**. This keeps the extremely simple use case.
  - **Detailed Route Data (DRD):** a route file with a corridor, plus wind and vessel.
- **Route selector button**, with a different popup per mode:
  - QTD popup: a **network diagram** of all the places and channels the app knows; tap a start, then a finish, or use drop-downs; a swap-direction button.
  - DRD popup: the same picker plus the **list of route files** for that pair (centreline plus alternatives), with the corridor previewed.
- **Small inline map on the main page:** shows the line in QTD, and the line plus corridor width in DRD. The shore is a simple line in both.
- **A reusable popup viewer** is needed in many places. It is one component with configurable options: size, full screen, tabs, footer actions, Escape and backdrop to close, and full screen on phones.
- **No departure/arrival window selector** (revised 2026-12-15, second review). Picking good times by eye on the plot is easy, so a search window is not needed:
  - The day × time plot has **two drop-downs for the hours shown**: start and end, in 3-hour steps from 00:00 to 24:00. The default is 06–18, shared by departure and arrival planning (revised in the third review).
  - "Best" means the best time within the hours shown.
  - **Night is clearly marked:** darkened and hatched cells, dashed sunrise and sunset lines, and a light line every hour.
  - The legend shows values only (kt or durations), with no "with you / against" or "faster / slower" words.
  - When the **maximum of 8 candidates** is reached, a warning sits in the bottom-right corner and further adds are refused. It used to replace the oldest candidate silently.
- **Moon phase** (task, 2026-12-15): include moon phase data in the application.
  - In the mockup, a small moon icon next to each day label shows the phase.
  - A new or full moon symbol is drawn in the row and at the hour it happens.
  - A line above the plot lists new and full moons in the range. If one falls outside the range, it says how many days before the first day or after the last day.
  - Hovering a day label shows the phase name, % lit, and the days to the next new or full moon.
  - Day-level accuracy is enough. The mockup uses Meeus' mean lunation plus the main correction terms, which is accurate to about 1 h.
  - The moon matters here because spring tides (stronger currents) follow new and full moon by 1–2 days.
- **"Current timing error"** means the uncertainty in when NOAA's predicted slack and peak currents actually happen. It moves out of the vessel section into a separate **Prediction uncertainty** group.
- **Wind is a true compass direction and speed** (default **from 270° at 15 kt**), not an angle relative to the boat. The app converts it to an angle off the course on each segment. A **"Define by segment…"** button opens a popup table for per-segment direction and speed.
- **Vessel section** (renamed from "Boat"):
  - **Motor boat** checkbox: greys out polar, wind and tack inputs, and uses average speed ± spread.
  - **Generic boat types** with placeholder polars: 25 ft sport boat (planing), 30 ft displacement, 36 ft cruising, 40 ft performance. A **spinnaker checkbox** selects the downwind table.
  - The **polar popup** shows the diagram and an editable table. Changes are saved as a new vessel in the browser for now, and later in the vessel file.
  - **Speed from "Average speed"** (revised): only the average speed ± spread and the tack and gybe angles. There is **no polar**: the boat picker and the polar viewer are disabled.
  - **Speed from "Polar"**: polar speed × efficiency. Efficiency is entered as **upwind** (at the tacking angle) and **downwind** (at the gybing angle), interpolated for reaching angles. There is no ± spread, because probabilistic speed variation belongs to Stage 2. Tack and gybe angles come from the polar's best VMG; they are shown dimmed.
  - In the polar viewer, the speed scale stays the same when the spinnaker is toggled.
- **Wind by segment table** columns: course, wind from and speed, point of sail (description only), **TWA** (the angle actually sailed), and **AWA**. AWA is greyed out unless boat speed comes from a polar.
- **Wind by segment, planned features** (noted 2026-12-15; not needed in the mockup yet):
  - **Several wind-by-segment settings per route**, saved and named (for example "summer afternoon westerly", "morning calm, building"). The user picks one for a plan and can compare plans that use different settings.
  - **Re-use wind settings from one route on another.** The app maps the source route's per-segment wind onto the new route by interpolating along position (nearest segments, distance-weighted). The direction stays a true compass bearing, so it carries over correctly even where the new route runs a different way.
  - **A tool for making wind by segment.** Start from one general wind direction and speed, then adjust per segment with graphical tools: drag arrows on the map to change direction, and drag handles or use a slider for speed. Smooth or copy a change along neighbouring segments.
- **Uniform box sizes:** greying out an input that is not needed must not change the size of its box. Explanatory notes keep their space when hidden.
- **Comparison of days and times** (this replaces the separate "selected days" and "current along route" sections):
  - **Candidates** are any (day, time) pairs, including several on the same day. Each gets a fixed colour, with a maximum of 8. Rings on the heatmap show where they are.
  - A **tray table** with show/hide tickboxes lists, per candidate:
    - leave and arrive times, with the arrival spread,
    - travel time,
    - **Δ vs the best time that day** and **Δ vs the best shown candidate**,
    - net and worst current,
    - the ±45 min sensitivity,
    - a reference picker.
  - **Tabs, in this order:**
    1. **Table:** the tray described above.
    2. **Timeline:** the trip bars, which can be dragged.
    3. **Gain along route:** cumulative minutes ahead or behind the reference, plotted against distance.
    4. **Current along route:** an overlay of the current met by each candidate.
    5. **Time–distance:** clock time against route distance, with a current-field background for a chosen day.
  - The chart tabs have **chips** to show or hide each candidate.
- **Third review (2026-12-15, NOAA branch):**
  - **Plot metrics:** net current (average current met over the trip), travel time, **worst current** (the most adverse current met at any moment of the trip) and **best current** (the strongest favourable current met). A one-line explanation under the selector changes with the metric. The hover names where and when the worst and best current happen.
  - **One set of plot hours** is used for both departure and arrival planning. Switching between Departure and Arrival keeps the candidates as the same trips: each marker moves to that trip's arrival (or departure) time.
  - Clicking a candidate's ring on the heatmap removes it.
  - Show and hide uses only the chips, which now appear on every tab; the table's "Show" column is gone.
  - **Table notation:** *t* is the travel time with ± the spread. **Δt<sub>b,i</sub>** is the difference from the fastest time on that candidate's day *i*. **Δt<sub>b</sub>** is the difference from *t<sub>b</sub>*, the fastest of the shown candidates. Both are ±H:MM, and "—" where the candidate is the fastest. The value of *t<sub>b</sub>* is stated above the table.
  - **Highlight colours** (the same in the table and on the heatmap): magenta for *t<sub>b</sub>*; gold for the fastest time on any day shown (each day's best cell, whatever the candidates); a thicker two-tone line where one cell is both.
  - **Light symbols** next to leave and arrive times: sunrise or sunset when the time is within one nautical-twilight length of it, and a crescent moon at night.
  - The time–distance tab can show **clock time** or **time from each departure (start = 0)**. It has distance labels (nm) on the right axis.
  - The gain chart's axis is in H:MM with 15/30/60-minute style steps.
  - A **Legend** button on the plots opens an explanation popup (with tabs per plot) that works the same on desktop and mobile. Hover tooltips are not relied on.
  - The max-candidates warning can be dismissed by clicking it. The in-plot full-moon symbol is removed; the per-day phase icons remain.
- Feedback noted: the current mockup shows little variation between days. That is partly the synthetic tide. Revisit once real NOAA predictions are in.

- **Round 5 (2026-12-17):**
  - **Every app file carries metadata** that the user edits in the app when saving: name, description and notes for now, tags later. One envelope for all kinds (route, wind, later trip and vessel), with a save-status badge on each page. See [FILES.md](FILES.md).
  - **Library files ship with the app** in `data/` (`routes.json`, `winds.json`) and are read-only. Saving one makes your own copy. Your own files are kept in the browser, and can be downloaded and opened again.
  - **Mobile pages default to the simple version** of a big table, with a toggle for the full one. The first case is the wind page's segment table: on a phone it shows only the segment data.
  - **Wind in the planner:** when the wind page is wired in, it becomes another tab, **"Detailed wind"**.
  - **Planner map:** it stays as it is for now. `planner-v2.html?map=noaa` is a trial that draws the NOAA shoreline outline instead, for comparison.
  - **Next round:** one more round of revisions for the route map and wind pages, then a quick review, then wiring both into the planner.
- **Line review (2026-12-17):**
  - **Stops and shared lines.** Marinas, clubs, anchorages and towns are *stops*: a trip starts or ends there, and no route passes through one. Every other node lies on the shared lines. The line from a stop to the shared lines is an **access line**, drawn as purple dots on the maps (`isStop` and `isAccess` in `src/network.js`).
  - **Current stations are references, not waypoints.** A node keeps its station for the current, but it sits on the line the boat sails. Waypoints that sat off the line (Middle Point, Simmons, Sherman, Davis, Mare Island Strait and others), with routes running out to them and back, were moved onto the line (`scripts/fix-spurs.mjs`; a test keeps it so). Pittsburg, Antioch and Fort Baker got a junction on the line and an access line.
  - **Channel lines follow the middle** of the channel: between the shores, or with `--deep-ft 12` the middle of the water charted 12 ft or deeper, roughly the white part of the chart (`scripts/center.mjs`).
  - **Montezuma Slough** branches southwest of Chain Island and uses the channel west of it. Rio Vista lines keep to the Collinsville shore. The loop leaves the slough heading south along the edge of Grizzly Bay to Suisun Slough Light 9, instead of crossing the bay.
  - **Richmond** starts off the Richmond Yacht Club (Brickyard Cove) instead of Marina Bay.
  - **Still to do from the review:** alternate lines Southampton → Pt San Pablo (inside: near the piers and inside East Brother; outside: outside Red Rock in the deepest channel); a deep-water option through Carquinez Strait and staying outside the rocks off Benicia (needs the ENC rock layer); the Benicia Marina access line from inside the basin.
  - **Montezuma loop:** the bridge limit stays a note: the route's limits and notes on the map say sailboats with masts over 21 ft cannot go this way. No special handling in the app.
  - **Depth as the guide for line options (design rule for later):** a reach's lines are bounded by depth. One bound is the deepest water (the middle of the deepest charted water). The other is a shallow line about 5–10 ft deep at MLLW, the low-water datum. Other options sit between them. Tools: `center.mjs --deep-ft` for the deep bound, `deepen.mjs --min-ft` for the shallow one. Every line should carry its depth profile (see the next point).
  - **Depth along every line is feasible** from the ENC depth areas, which give a band per area (e.g. 6–12 ft at MLLW), not soundings. `route-facts.mjs` already samples library routes every ~50 m. The next step is a profile per network line in a data file, so the map, the review page and the planner can show the shallowest stretch and a depth profile for any route. Later, adding predicted tide height gives the depth at the time of passage.
  - **Answers of 2026-12-17 (evening):**
    - Merge round 5 and its extras to main.
    - Build the per-line depth profiles now, on their own.
    - Do all three leftover line jobs: the Southampton–San Pablo inside/outside pair, the Carquinez deep-water option staying outside the Benicia rocks, and the Benicia Marina access line.
    - Claude checks the 38 "look" waypoints against the chart and lists only the doubtful ones.
    - The default line where a stretch has options stays the ship channel (deepest water).
    - Add a direct line between Benicia and Martinez.
    - No new places for now.
    - "Copy to another route" stays on hold.
    - A trip is stored as one JSON with a section per part.
    - Monte Carlo uses a fixed seed (common random numbers).
    - **Deferred:** the next round's focus (to be answered shortly); the planner map (current vs NOAA outline); the Richmond Yacht Club position; the Monte Carlo questions on spread meaning, departure slip, default outputs, heatmap, speed variation and arrive-by probability.
  - **Round 6 lines (branch `round6-lines`), done from the evening answers:**
    - Depth profiles for every network line in `data/depths.json`, shown on the map (shallowest charted stretch, a depth chart, length by depth band) and on the review page. Dredged channels count as their maintained depth.
    - Red Rock reach (Southampton Shoal → Pt San Pablo): ship channel (default), the Southampton Shoal Channel west of Castro Rocks, and an inside line past the piers between East Brother Island and Pt San Pablo.
    - Carquinez: the ship channel line runs down the middle of water charted 30 ft or deeper; every Carquinez line keeps clear of charted rocks and obstructions (the ENC rock layers), including the rocks off the Benicia waterfront.
    - Benicia Marina: the stop sits inside the basin, and its lines leave through the entrance channel between the entrance lights. A direct Benicia–Martinez line was added.
    - Waypoint audit: all 38 "look" nodes are in charted water at least 6 ft deep, except Berkeley Marina (inside the marina) and the point southwest of Chain Island (6–12 ft, in the slough). One clear error was fixed: St. Francis Yacht Club was 1 km out in the bay and now sits just outside the yacht harbor entrance.
  - **Review of the round 6 lines (Benicia, Red Rock, Carquinez, St. Francis YC):** fine for now. They will need changes, but that waits until the app is further along and it is clear the effort is worth it.
  - **Next round (answered 2026-12-17, late):** one more revision round on the route map and wind-by-segment pages before they are wired into the planner. When they are wired in, the planner uses the NOAA shoreline outline as its map.
  - **Round 7 feedback (route map, wind page), answered 2026-12-17 night:** route map is good to go once the OpenSeaMap base map is removed (it duplicates Streets + the sea marks layer). Wind page: every box folds to its title (desktop and phone); a button insets the map into the side panel so the table takes the main column; on phones in portrait a slightly narrower map; a zoom-to-segment view with side arrows to the adjacent segments, a zoom-out to the whole route, and a simple editor; a small, visible "Unsaved" tag when there are unsaved changes.
  - **Wiring into the planner (overnight plan, approved):** on its own branch after round 7. Wind segments in the planner are the legs between network waypoints (about 10–25 per trip); boat speed still uses every bend of the line, each with its leg's wind. The planner's start and end lists come from the places library (defaults, with "list every place"), as on the route map.
  - **Wiring done (branch `round8-wiring`, 2026-12-18):**
    - The planner loads the network, places and depth profiles (`src/network.js`, `src/depths.js`) and builds each route from them; each route point is a node carrying its leg's line. Without them (file://) it keeps the old chain.
    - The synthetic tide at network points comes from the old chain: amplitude, lag and river flow at the nearest chain position, signed by direction of travel (`withSynth` in `src/model.js`).
    - Boat speed on a leg with bends: each straight piece sailed in the leg's wind (`legState`): distance-weighted extra distance, and the leg's average speed made good.
    - Detailed-mode route files (the old "San Pablo Bay shoal edge" alternative) are replaced by the reach line choices when the network is loaded.
    - Wind by segment is stored per route and line choices (`net:a>b|reach=line,…`), because the legs differ between choices.
    - "Detailed wind" is a tab of the planner's wind-by-segment popup that hosts `wind-segments.html?embed=1` (no route picker, files or copy box there). The planner hands over the legs, general wind and segment winds and reads them back; Apply keeps them, Cancel drops them. The wind page draws the NOAA shoreline too.
  - **Round 8 review and round 9 plan (answered 2026-12-18):**
    - Round 8 merged to main. The wind page looks good (phone too). The planner drops the old sketch map and the synthetic currents: no button and no silent fallback; when NOAA can't be reached it says so, with Retry. The synthetic tide stays only behind `?src=synth`, which the offline browser tests use.
    - **Terms (see [TERMS.md](TERMS.md)):** a **stop** is a marina, club, anchorage or town where a trip starts or ends. A **route waypoint** is any point on the shared lines; a **route end** is a named route waypoint that routes go between, and it names the route (e.g. "Berkeley → Pittsburg"). A **reach** is a stretch with more than one **alternative**. A **segment** is the piece between consecutive route waypoints (the wind page's segments; the planner's "legs" are renamed). A **route access segment** joins a stop to its route end. A **route access area** (later) is the cluster of **route access waypoints** where access segments curve into the route.
    - **Routes are named by their route ends.** Under each end the user picks a stop (default: the area's usual one); changing the stop never changes the route. Access segments are fixed by the stop (no choices) and drawn dashed or dotted.
    - **Depth stats cover the route only.** Each access segment gets its own short depth note, and the draft check warns on both.
    - **Depth preferences rank and flag.** Per depth band (dries, 0–6, 6–12, 12–18, 18–30, 30+ ft) the user says avoid, prefer or no preference, plus boat draft and a planning depth ("what depth would I enter blind"). They pick each reach's default alternative, flag conflicts and show in the comparisons. Lines that follow a band's edge are drawn later as new alternatives; no automatic routing.
    - **Route access time** is a list of effects per end: the default travel time over the access segment (from the stop's point, roughly the middle of the marina, at a motoring speed); "current" (greyed out where no current applies to that access segment); "user-defined" extra minutes (not negative), added on top; and "ignore the default for this access segment".
    - **Choose a route:** each reach gets a dropdown (not radio buttons) and a "Compare alternatives" button. The comparison and the whole-route view look the same: % of distance per depth band, % inside the charted channel, min and max depth profiles, and time and distance differences. A mock-up shows how a new alternative would be made and saved (not built).
    - **Route explorer:** buttons on the main window for the shallowest, deepest, shortest and longest routes. It compares every combination of alternatives between the current route ends. It is the same component as Compare alternatives, for the whole route instead of one reach. Phones toggle between table and map.
    - **Reach ends (proposed 2026-12-18, for the next network round):** a reach is formally a part of the route network with alternative paths. Its ends are not single points: each end is a **reach end**, a small set of route waypoints (one per alternative, or shared), so the alternatives don't all funnel into one point where a boat wouldn't sail. This is the same idea as the route access waypoints where a stop's access segment joins the route. A route is defined by its route waypoints and the reaches it passes through. Routes are compared at route level (the explorer), carrying each reach's choice; alternatives are compared only within their reach (Compare alternatives). Still to decide: how the explorer shows and describes the reaches in a route (proposal: a strip along the route, split into reaches, each labeled with its alternative, and the reaches shaded on the map).
    - **This session's restructure:** classify the points in the data (route end, route waypoint, stop, access) and name the route ends. Lines don't move (the round 6 deferral stands). Access areas with curved joins are a design mock-up only.
  - **Round 9 built (branch `round9`, 2026-12-18):** depth profiles carry a dredged-channel flag; depth bands and stats (`BINS`, `depthStats`, `binBarSVG` in `src/depths.js`); the route picker, route explorer and Compare alternatives (one component); Depth information; route access effects in the model (`access` in `buildModel`, used by `transit`); the wind table's All columns; `classify()` for point types; [TERMS.md](TERMS.md). Times in the explorer are in still water (no current), with the trip's general wind. Access current applies only to access segments of 0.3 nm or more (a developer rule for now).
  - **Round 10 built (18 Dec 2026, for review):** the explorer and Compare alternatives add a "With current" time (sailed from the reference departure with the NOAA predictions); with a draft set, the shallow stretches are checked against NOAA high/low tide predictions at three stations (San Francisco 9414290, Alameda 9414750, Martinez-Amorco 9415102; nearest by longitude, cosine between high and low); a reach strip shows how a route splits into reaches. Open: whether the explorer should rank by the time with current, and the 0.3 nm cutoff below which an access segment ignores current.
  - **Reach ends draft (branch `round10-reach-ends`, 18 Dec 2026, for review):** `reachEnds`, `joinedLine` and `areaOf` in `src/network.js`, shown on `mockups/reach-ends.html`. A reach end waypoint sits 0.3 nm (`JOIN_NM`) along each alternative from today's node unless the data places it (`reaches.<id>.ends.from|to.<line>: [lat, lon]`). Joins are cubic curves that leave along one line and arrive along the next; they happen at reach ends and where an access segment meets the route, never inside a reach or at a plain route waypoint. Lines in the data are unchanged. The joined line is never longer, and all 54 Alameda→Pittsburg combinations stay off the shoreline (test). The first route access area is `areas.carquinez_bridges` (Benicia Marina and Martinez; Carquinez and Benicia bridge waypoints). Not done: the planner, depth profiles and model still use today's lines; joined geometry would need the depth runs trimmed at each cut.
  - **Rounds 9, 10 and the reach-ends draft merged to main (2026-12-19).** Answers given then:
    - Access current: keep 0.3 nm as the length below which an access segment ignores current.
    - Reach end waypoints: computed 0.3 nm along each alternative by default; the data can place any one by hand (`reaches.<id>.ends.from|to.<line>`, already supported by `reachEnds()`).
    - Joins at reach ends and access junctions: curved, as drafted.
  - **Round 11 (branch `round11`, 2026-12-19): Carquinez, Davis Point, Off Pittsburg** (review of the reach-ends page):
    - **Carquinez is a key planning area: trips to Benicia and Martinez sail the strait.** Before, both marinas joined the route at the two bridges, so a route to Benicia skipped the strait between them. Now the Carquinez Strait reach runs from the Carquinez Bridge to a new route waypoint **Off Benicia** (by Carquinez Strait Lighted Buoy 25); one shared line goes on past **Off Martinez** to the Benicia Bridge. Benicia Marina joins at Off Benicia and Martinez Marina at Off Martinez, each by a short access segment. The five old access lines (from each bridge to each marina, and Benicia–Martinez direct) are gone.
    - The route access area is renamed **Carquinez** (was "Carquinez bridges", `areas.carquinez`). An area is now a planning area with its stops and the route ends where they join; each stop needs an access line to at least one of the area's ends (`validate()`).
    - **Carquinez Bridge:** the waypoint moved under the south span, south of the main pier (boats usually pass south of it; ENC bridge areas and the shoreline's pier outline). The line from Davis Point is straight and all three strait alternatives start together under the south span, then fan out. The south-side alternative is offset 0.12 nm (0.2 nm ran onto the Port Costa shore and drying flats).
    - **Davis Point** moved 0.06 nm north onto a straight line from the Pinole Shoal Channel to the bridge (the shared line used to step north just after it).
    - **Pittsburg:** the stop was in the channel 0.05 nm north of Off Pittsburg, so routes turned back on themselves at the end. It is now in the Pittsburg Marina West Basin entrance (between West Basin Lights 1 and 2), 0.15 nm south of Off Pittsburg, and the route turns smoothly into it.
    - **Access join curves count as motoring** (part of the access segment) for now; they should stay short. Today they are 0.35–0.60 nm (up to about 0.3 nm more motoring than without joins); a test fails above 0.65 nm so a long one gets raised with the user.
    - Every changed line was checked against the NOAA ENC data (`.cache/enc`): 100 m or more from land and 12 ft or deeper, except inside the marina entrances. `data/depths.json` regenerated. The reach-ends page takes `?a=<place>&b=<place>&zoom=<node>` for review links.
  - **Data precision (answered 2026-12-22):** no more work on current precision (no SFBOFS overlay, no uncertainty from measurements, no river-flow warning or live measured currents): "it's too precise for our purposes".
  - **Round 13 (branch `round13`, 2026-12-22, draft lines for review): phone pass and more route access areas.**
    - Every stop was checked for the Carquinez problem: trips that sail past the stop and double back at its route end. Three had it by 1 nm or more.
    - **Raccoon Strait** (`areas.raccoon`): Ayala Cove joins at a new route waypoint, **Off Ayala Cove**, in the middle of the strait (was: the strait's east end). San Francisco Yacht Club still joins at the west end. The shared line through the strait moved to the deep middle (30 ft or deeper, 175 m or more from land); the old one passed within about 25 m of Angel Island over a spot that dries. Trips through the strait are about 0.3 nm longer.
    - **Sausalito** (`areas.sausalito`): Sausalito joins at Yellow Bluff from the Golden Gate and, new, at the west end of Raccoon Strait from the east (12 ft or deeper, round the south end of Belvedere). Trips from Alameda to Sausalito now go through Raccoon Strait; before, they went by the Golden Gate Bridge.
    - **City front** (`areas.cityfront`): St. Francis Yacht Club joins south of Alcatraz from the east and, new, inside the Golden Gate from the west.
    - A stop can have more than one route end; the shorter trip decides which is used.
    - Not changed: Richmond Yacht Club, where trips north on the "Inside" line double back by about 1 nm. Its natural join is inside the Red Rock reach, and a stop can't join inside a reach yet.
    - Phones: comparison tables become cards, the wind page's map text and touch targets are larger, and inputs are 16 px so iOS doesn't zoom in.
    - `scripts/smoke.mjs --only map|wind|review|planner` runs one page's checks, so the pages can run side by side.
  - **Round 14 (branch `round14`, 2026-12-23): central Bay lines as the user drew them on a screenshot (Q36, F38).** Positions are approximate.
    - **Raccoon Strait, east** moved north to the middle of the strait's east entrance. A turning point off the north-east corner of Angel Island takes trips to and from the south and east.
    - **Between Alcatraz and Angel Island** (new) joins the Golden Gate, Sausalito, the east side of Angel Island, Treasure Island, Berkeley and the City front.
    - **Red Rock lines:** each alternative has its own starting waypoint, reached directly from Raccoon Strait, Richmond or Southampton Shoal. All three approaches belong to the `redrock` reach, so the route code did not change. This also fixed Richmond Yacht Club doubling back (I37).
    - **Off Berkeley Pier** (new) is for trips passing by. The pier end stays as Berkeley Marina's route end, so Alameda to Berkeley doesn't grow by about 1 nm.
    - **Richmond and Sausalito** join at new route ends close in (Off Richmond entrance, Off Belvedere). Access segments are timed as motoring without current, so a long one would hide open-water sailing.
    - Kept although not drawn: Southampton Shoal to the east side of Angel Island (Richmond to the City front), and the old point north of Treasure Island.
    - Southampton Shoal moved about 0.15 nm south-west onto the drawn line.
  - **Round 16 (branch `round16`, 2026-12-26): publishing and feedback, the user's request.**
    - Only `main` (root), `dev` (`/dev/`) and a long-lived `review` (`/review/`) are published; round branches are not. "Preview" is renamed "review". The old `/preview/` folder becomes one page pointing to the new places.
    - Each landing page reads the inbox's Needs you section and lists it at the top, so it never goes stale.
    - The review tool (`mockups/review-lines.html`, file name kept so old links work) covers both whole routes and lines, as the user chose: open questions (`data/review-questions.json`), all 171 stop-to-stop routes by the default lines with a "most roundabout first" order, every network line and the library routes. Statuses OK / Needs work / Question; points and lines placed on the map with labels are saved in the review file (I58, first version).
  - **Round 15 (branch `round15`, 2026-12-26): arrival odds, trip files, review fixes.**
    - **Arrival odds (Stage 2 first draft)** on the design note's recommended answers, approved with "go!": ± spread is one standard deviation; leaving is late-skewed (10 min early to 30 min late); the chances shown are before sunset and by a chosen time; no probability heatmap; a fixed seed with the same draws for every candidate; speed varies mostly per trip; planning by arrival aims at 90%. Only boat speed, departure slip, current timing (the page's timing error), current strength (12%) and, with a polar, wind are sampled: no interpolation or measurement terms (data precision answer, 12-22). See [STAGE2_MONTE_CARLO.md](STAGE2_MONTE_CARLO.md).
    - **A trip is one file** (`bay-delta-trip`, [FILES.md](FILES.md)): the user's choices plus a snapshot of the plan (model options, route points, station events, trips), enough to rebuild the model later for the after-trip comparison. Saving is desktop-only, as decided; phones open.
    - **Never a made-up tide with NOAA on:** a model given NOAA data with none of its stations runs in still water; route comparisons show "—" until a route's stations are loaded.
    - **Depth warnings** allow 0.1 ft for charted contours stored in metres, so a 6 ft contour counts as 6 ft.
  - **Line editing tool, when it becomes one:** review a whole area at once, with each line switched on or off and every option of a reach visible together. Show summary facts (length, depth profile along the line from the ENC depth areas). Drag points to move them, and add or remove points on a line. Comments and edits still apply to one line at a time. Not now: other parts of the app come first.
    - **Two stages (idea, 18 Dec 2026):** the developer first sketches the general route, then a **smoothing / refining tool** works on it:
      - smooths the line, with the developer steering it to the actual path, while showing shallow areas, depth areas and obstructions;
      - checks and compares the new line against the routes already defined;
      - checks and compares it against the existing reaches and segments (overlaps, near-duplicates, where it should share a line or a reach end).
      The curved joins in the reach-ends draft (`joinedLine`) and the shoreline and depth checks in the tests are possible building blocks.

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
  - ~~Wind is set as an angle relative to the direction of travel for each segment.~~ **Superseded (2026-12-15):** wind is a true compass direction and speed, route-wide with optional per-segment overrides. The angle off the course is computed per segment (see "App modes and layout"). Still no weather data; actual weather may feed post-trip analysis much later.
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

- **How NOAA data is used (prototype on the `noaa-data` branch, 2026-12-15):**
  - **Fetching:** the app fetches **max/slack events** (`interval=MAX_SLACK`) for every station, harmonic and subordinate alike. Subordinate stations only offer events anyway. Events are about 5× smaller than 30-minute series. Requests go per station per calendar month (the API caps a request at 31 days), five at a time, with a 20 s timeout and 3 tries. Results are cached in localStorage under `noaa1:<id/bin>:<yyyymm>`.
  - **Curve rebuild:** the curve between events uses a quarter sine (slack→max), a quarter cosine (max→slack) or a half cosine (max→max). Checked against NOAA's 30-minute predictions at 5 harmonic stations: RMS error 0.01–0.07 kt (2–3% of peak), worst case 0.27 kt.
  - **Along the route:** each 0.25 nm cell blends the station behind and the station ahead, weighted by distance. Each station's velocity is projected onto the route direction at its waypoint, using its flood and ebb direction. The blend is time-shifted by the lag between the two stations, found by cross-correlation within ±3 h. The shift is 0 when no clear match is found.
  - Reversed routes need no special handling, because the projection flips the sign.
  - **Waypoint stations:** each waypoint is assigned a NOAA station, listed in the mockup's `WP` and `STATIONS` tables. The low-confidence stretches are Jersey Point and Prisoners Point (no station; interpolated between Antioch Route 160 and Vulcan Island) and Stockton Sailing Club (nearest station Vulcan Island, 2.8 nm away).
  - **Rejected station:** Fleming Point (PCT0596) was rejected for the Berkeley flats. Its axis runs across the route, so it misrepresents the current along it.
- **Tide height for the draft check (round 12, 2026-12-20):** high/low predictions (MLLW, ft) from the nearest of nine water-level stations by distance: San Francisco 9414290, Alameda 9414750, Richmond 9414863, Mare Island 9415218, Martinez-Amorco 9415102, Port Chicago 9415144, Antioch 9415064, Rio Vista 9415316, Stockton 9414883 (subordinate). Round 10 used three stations by longitude only, which put the whole Delta on Martinez. If a station fails to load, the next nearest loaded one is used. The four stations that returned 502 on 12-18 all answer now; 9416841 turned out to be Arena Cove on the outer coast and is not used.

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
