# Inbox

Every point from our chats, numbered, so nothing is lost. Managed by `/go` (see `~/.claude/skills/go/SKILL.md`).
Letters: F feedback · I idea · T task · Q question for you. The section an item is in is its status.

Tags: `screens` (planner pages) · `network` (routes, reaches, geometry) · `data` (sources, skills) · `review` (review and merge) · `workflow`
Last capture: 2026-12-26T20:30:00Z
Next number: 63

## Needs you

- **Q51** [network] Port Chicago reach: its "ship channel" line (default, on Alameda → Pittsburg) cuts the bend with 0.54 nm charted under 6 ft, while the "Shallow cut-off" alternative has none under 12 ft. Redraw it down the dredged channel (about 5.5 nm, 30 ft)? Look: [review tool, first item](https://rlanzafame.github.io/current/review/mockups/review-lines.html) · `data/network.draft.json` edge `benicia_bridge>roe` *(12-26)*
- **Q52** [network] Missing or detour lines found in the review (each would add or move a line, your call): South Beach → Berkeley via the Estuary (9.9 nm, about 7.5 direct west of Treasure Island); Antioch → Rio Vista round by Pittsburg (no `antioch_j`–`sac_mouth` line, about 3 nm extra); Vallejo trips out to Davis Point and back (no `carquinez`–`mare_strait`, 1.2 nm); the Vallejo access line runs 0.2 nm past the club and back; St. Francis → Sausalito, SFYC, Ayala detours of 1.1–1.7 nm. Look: [review tool, items Q52a–d](https://rlanzafame.github.io/current/review/mockups/review-lines.html); draw the missing lines with Draw a line. *(12-26)*

- **Q6** [network] Route inspector: when you open a route in the planner, should each reach show its two ends as short bars across its alternatives, and the explorer's reach strip start each reach at its end waypoints? Look: [review tool, item Q6](https://rlanzafame.github.io/current/review/mockups/review-lines.html) or the [reach ends page](https://rlanzafame.github.io/current/review/mockups/reach-ends.html), "For the next review" in the side panel · `mockups/reach-ends.html` *(12-18)*

## Claude can do

- **T53** [review] Rest of the review findings, confirmed by reading the code but not yet fixed: current understated where a trip starts or ends at a route end (station projection includes the access leg; up to 25% of time on short trips; the best rule is a judgement call); daylight-saving nights an hour off; user minutes counting on an end with no access segment; still-water time in the popup ignoring access settings; trips over 48 h shown as arrivals; Route box draft warning not refreshed after candidates change; boat list not loading the boat's draft; ~95 s "Loading" when offline; wind and polar tables losing the next entry; "Clear all" on Detailed wind; Timeline bar jumps on click; popup closes on a drag that ends outside; vessel name not escaped. Candidates vanishing on "Use this route" or a changed date may be a design choice. Details: the round 15 PR. *(12-26)*
- **T54** [screens] After-trip page: logic, tests and a made-up example are on branch `wip-aftertrip` (108 tests pass); the page itself is not built. *(12-26)*

- **I58** [review] Place points or draw lines on the map in the review tool: first version in round16 (points and lines with labels, saved in the review file). Later: drag to edit, snap to the network. *(12-26)*

## Doing



## Parked

- **T48** [network] Chart check of all 95 lines: pictures drawn (192, NOAA chart with each line), the readers stopped at the token limit before reporting. One early note: lines 52 and 53 may pass obstruction symbols and cut drying banks inside bends. *(12-25)*
- **T47** [screens] After-trip page → see T54. *(12-25)*

- **I12** [network] Route creator with a smoothing and refining stage: compare with shallow areas, other routes, reaches and segments (FUTURE_IDEAS §8). Wait until the app is further along. *(12-18)*
- **I19** [workflow] Other tools for starting projects, besides the `new-pages-repo` skill: a GitHub template repo, one shared publish workflow that every repo calls, a hook that warns when a push leaves "Latest build" unchanged, a plugin to carry the setup to another machine. *(12-18)*

## Done

- **T61** [workflow] End-of-chat routine: /go done (in the go skill) writes REVIEW.md, the user's short to-do list, tidies the inbox and project notes, commits, cleans up, then says ready to archive → first run 12-26. *(12-26)*
- **I62** [workflow] Versioning and v0.1.0 tag → package.json, CHANGELOG.md, tag and GitHub release v0.1.0. *(12-26)*

- **T59** [review] Line editing in the review tool → round17: right-click takes back the last point while drawing; drag any point (also on saved marks); right-click a point to remove it; click a half-way dot to add one. *(12-26)*
- **F60** [workflow] Review page lost after the merges: merging #5 ran the old workflow on dev, and deleting branches runs main's old workflow; both wiped /dev/ and /review/. Republished both. Safe once main has the new workflow (next release). *(12-26)*

- **F55** [workflow] Routes buried in many preview pages → round16: one review site and the review tool. *(12-26)*
- **T56** [workflow] Only `/current/dev/` and `/current/review/` besides main, each landing page listing the questions waiting on you → round16 (takes effect once the publish workflow reaches `dev`; see the PR). *(12-26)*
- **T57** [review] Review tool → round16: [review routes and lines](https://rlanzafame.github.io/current/review/mockups/review-lines.html), with questions, 171 stop-to-stop routes, every line, notes and a download. *(12-26)*

- **T45** [screens] Arrival odds (Stage 2) first draft → round15: Arrival odds tab, chance before sunset and by a chosen time, leave-by time for 90%, what drives the spread. *(12-26)*
- **T46** [screens] Save and open a whole trip → round15: trip bar, `src/tripfile.js`, research/FILES.md. *(12-26)*
- **T44** [review] Whole-app review → model, network and planner reports in; fixed in round15: date typing lock-up, made-up tide in route comparisons, 6 ft draft warnings, "no station" message. The rest is T53, Q51, Q52; the phone review stopped before reporting. *(12-26)*
- **T49** [workflow] Use the remaining token budget → agents ran until the 5-hour limit; the PC crashed once at 8 GB with seven browsers. *(12-26)*
- **T50** [workflow] Look at the stoppage → finished T45, T46 and four fixes alone, without agents. *(12-26)*

- **F43** [workflow] "Update strategy to always build new features from dev, not main" → `dev` branch made from main; rounds branch from it and merge into it, and `dev` goes to `main` for a release (CLAUDE.md). *(12-23)*
- **Q42** [review] Round 14 lines and merge → PR #4 merged by you, branches deleted. *(12-23)*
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
