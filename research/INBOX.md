# Inbox

Every point from our chats, numbered, so nothing is lost. Managed by `/go` (see `~/.claude/skills/go/SKILL.md`).
Letters: F feedback · I idea · T task · Q question for you. The section an item is in is its status.

Tags: `screens` (planner pages) · `network` (routes, reaches, geometry) · `data` (sources, skills) · `review` (review and merge) · `workflow`
Last capture: 2026-12-23T14:59:56Z
Next number: 43

## Needs you

- **Q42** [review] Round 14: do the central Bay lines match your drawing, and can it be merged? Look: [Golden Gate to Benicia](https://rlanzafame.github.io/current/preview/round14/mockups/reach-ends.html?a=ggcenter&b=benicia&zoom=raccoon_e), [Berkeley to the Golden Gate](https://rlanzafame.github.io/current/preview/round14/mockups/reach-ends.html?a=berkeley&b=ggcenter&zoom=alcatraz_n), [Richmond to Benicia](https://rlanzafame.github.io/current/preview/round14/mockups/reach-ends.html?a=richmond&b=benicia&zoom=richmond_j) · `mockups/reach-ends.html` *(12-23)*
- **Q6** [network] Route inspector: when you open a route in the planner, should each reach show its two ends as short bars across its alternatives, and the explorer's reach strip start each reach at its end waypoints? Look: [reach ends page](https://rlanzafame.github.io/current/preview/round11/mockups/reach-ends.html), "For the next review" in the side panel · `mockups/reach-ends.html` *(12-18)*

## Claude can do


## Doing

## Parked

- **I12** [network] Route creator with a smoothing and refining stage: compare with shallow areas, other routes, reaches and segments (FUTURE_IDEAS §8). Wait until the app is further along. *(12-18)*
- **I19** [workflow] Other tools for starting projects, besides the `new-pages-repo` skill: a GitHub template repo, one shared publish workflow that every repo calls, a hook that warns when a push leaves "Latest build" unchanged, a plugin to carry the setup to another machine. *(12-18)*

## Done

- **F38** [network] Central Bay lines as you drew them → built, round14. *(12-23)*
- **I37** [network] Richmond doubling back on trips north → each Red Rock line has its own start, reached directly, round14. *(12-23)*
- **Q39** [network] Combine the Berkeley Pier point → "go ahead": trips passing by use the new point, the pier end stays for Berkeley Marina, round14. *(12-23)*
- **Q40** [network] Keep Southampton Shoal to the east side of Angel Island → "go ahead": kept, round14. *(12-23)*
- **T41** [review] PR #3 (round 13) → merged by you. *(12-23)*
- **Q36** [network] New access lines and the east end of Raccoon Strait → "everything else looks ok"; the waypoint moves north, with new lines round it, see F38. *(12-23)*
- **T8** [screens] Phone pass → comparison cards, wind page map text, table and touch targets, route access box, round13. *(12-22)*
- **T9** [network] More route access areas → Raccoon Strait, Sausalito, City front (draft lines, see Q36); Raccoon Strait line moved to the deep middle, round13. *(12-22)*
- **Q32** [data] What data work next → "I don't really see why we need any of this, it's too precise for our purposes." No more data precision work: no SFBOFS overlay, no Stage 2 uncertainty from measurements. *(12-22)*
- **I34** [data] River-flow warning from the NWPS forecast → dropped with Q32. *(12-22)*
- **I35** [data] Live measured currents along the route → dropped with Q32. *(12-22)*
- **T33** [data] Planner's interpolated current at Jersey Point against the USGS gauge → matches well: r 0.96, 0.30 kt RMS, timing within 5 min, peaks within ~10% (`scripts/jersey-check.mjs`, December 1–19). round12. *(12-20)*
- **T11** [data] SFBOFS and the deferred data ideas → [research/SFBOFS_CHECK.md](SFBOFS_CHECK.md), with `scripts/sfbofs-check.mjs` and `scripts/usgs-check.mjs`. Over 28 days, NOAA predictions matched measured currents (about 0.25 kt RMS, ±10 min at slack). SFBOFS was weaker in Carquinez–Suisun and broken at Antioch. USGS, NWPS and PORTS sources work from a browser. round12. *(12-20)*
- **T31** [workflow] "What can we do overnight with little approval?" → T10 and T11 in this session with the PC on; pre-approved pushing round12 and curl to NOAA hosts. *(12-20)*
- **T30** [review] "I updated token permissions, can you try?" → opened PR #1 (round11 → main). Claude Code's own deny rule (`gh pr merge`), not the token, stopped the merge; the user merges, or removes that rule. *(12-20)*
- **T10** [data] Tide stations → all answer now. The draft check uses the nearest of 9 stations by distance (was 3, by longitude): San Francisco, Alameda, Richmond, Mare Island, Martinez, Port Chicago, Antioch, Rio Vista, Stockton. 9416841 is Arena Cove (outer coast), not used. round12. *(12-20)*
- **Q29** [review] Round 11 → "it's all good enough. Give me merge instructions." The user merges round11 into main. *(12-20)*

- **Q7** [network] Access join curves → "depends on how long it is. Do motoring for now, but let me know if these things get long (they should not be)." Today 0.35–0.60 nm (Stockton, Ayala, Rio Vista longest); a test fails above 0.65 nm, round11. *(12-19)*
- **F23** [network] "If Benicia and Martinez join the route at the bridges, we skip the route between the bridges. That is a mistake: this is a key planning area." → they join at Off Benicia and Off Martinez on the strait route, round11. *(12-19)*
- **T28** [network] Set up a route in Carquinez that Benicia and Martinez connect to → the strait reach ends Off Benicia, one shared line past Off Martinez to the Benicia Bridge, round11. *(12-19)*
- **F24** [network] Call the area "Carquinez", drop "bridges" → `areas.carquinez`, round11. *(12-19)*
- **F25** [network] Carquinez Bridge: don't jog around the pier, keep it straighter from further away; we usually go south of the main pier → waypoint under the south span, straight from Davis Point, all alternatives south of the pier, round11. *(12-19)*
- **F26** [network] Davis Point needs straightening → moved onto a straight line to the bridge, round11. *(12-19)*
- **F27** [network] Off Pittsburg is too curvy, should be smoother → the Pittsburg stop was in the channel north of the junction; moved into the West Basin entrance, round11. *(12-19)*
- **Q2** [network] Route end area names → renamed by you in TERMS.md; Carquinez rows now Off Benicia (Benicia) and Off Martinez (Martinez). *(12-19)*
- **T20** [network] Q3–Q5 decisions in DECISIONS.md; reach end override already supported (`reaches.<id>.ends`), round11. *(12-19)*
- **T22** [workflow] CLAUDE.md and NEXT.md: main is the top branch, round11 current; you merge to main, round11. *(12-19)*
- **T21** [workflow] Pre-approvals: added the missing parts of the conda, CI runs, feature-branch git and pull request bundles to settings.local.json, including denies on pushing to main and merging. *(12-19)*
- **Q1** [review] Merge rounds 9, 10 and the reach-ends draft → merged to main as a60a666, branches deleted. *(12-19)*
- **Q3** [screens] 0.3 nm cutoff for current on access segments → keep 0.3 nm. *(12-19)*
- **Q4** [network] Reach end waypoints → 0.3 nm default, can be overridden by hand in the data; see T20. *(12-19)*
- **Q5** [network] Joins at reach ends → curved, as drafted. *(12-19)*
- **F13** [screens] Explorer ranks routes by time with current → Sort by switch and "Fastest with current" tag, 0e236a7. *(12-18)*
- **T14** [network] Joins in the planner behind `?joins=1` → 8624594. *(12-18)*
- **T15** [workflow] Handoff kit: project CLAUDE.md and NEXT.md briefs → 495f63f. *(12-18)*
- **T16** [workflow] `/go` routine: inbox, time-based check-ins, cards, approvals check, hooks. *(12-18)*
- **T17** [workflow] A skill to start a new repo with GitHub Pages and branch previews like this one → `~/.claude/skills/new-pages-repo`. *(12-18)*
- **T18** [workflow] Apply the publish fix to this repo's pages.yml (every run republishes the root from main) → 491b9d6. *(12-18)*
