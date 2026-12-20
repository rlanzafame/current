# Inbox

Every point from our chats, numbered, so nothing is lost. Managed by `/go` (see `~/.claude/skills/go/SKILL.md`).
Letters: F feedback · I idea · T task · Q question for you. The section an item is in is its status.

Tags: `screens` (planner pages) · `network` (routes, reaches, geometry) · `data` (sources, skills) · `review` (review and merge) · `workflow`
Last capture: 2026-12-19T15:14:00Z
Next number: 30

## Needs you

- **Q29** [review] Round 11: check Carquinez (Benicia and Martinez now join the strait route at Off Benicia and Off Martinez), the Carquinez Bridge (straight, south of the main pier), Davis Point and Off Pittsburg. Is Off Benicia in the right place? Trips from Benicia heading east first swing south-west to it. Look: [Berkeley → Benicia at the bridge](https://rlanzafame.github.io/current/preview/round11/mockups/reach-ends.html?a=berkeley&b=benicia&zoom=carquinez) · [Benicia → Pittsburg at Off Benicia](https://rlanzafame.github.io/current/preview/round11/mockups/reach-ends.html?a=benicia&b=pittsburg&zoom=benicia_j) · [Alameda → Pittsburg at Off Pittsburg](https://rlanzafame.github.io/current/preview/round11/mockups/reach-ends.html?a=alameda&b=pittsburg&zoom=pittsburg_j) · `mockups/reach-ends.html` *(12-19)*
- **Q6** [network] Route inspector: when you open a route in the planner, should each reach show its two ends as short bars across its alternatives, and the explorer's reach strip start each reach at its end waypoints? Look: [reach ends page](https://rlanzafame.github.io/current/preview/round11/mockups/reach-ends.html), "For the next review" in the side panel · `mockups/reach-ends.html` *(12-18)*

## Claude can do

- **T8** [screens] Phone pass for the wind page, Compare alternatives and the route access box. *(12-18)*
- **T9** [network] More route access areas, like Carquinez. *(12-18)*
- **T10** [data] Retry the tide stations that returned 502: 9414863, 9415144, 9416841, 9415064. *(12-18)*
- **T11** [data] SFBOFS and the other deferred data ideas in FUTURE_IDEAS.md. *(12-18)*

## Doing

## Parked

- **I12** [network] Route creator with a smoothing and refining stage: compare with shallow areas, other routes, reaches and segments (FUTURE_IDEAS §8). Wait until the app is further along. *(12-18)*
- **I19** [workflow] Other tools for starting projects, besides the `new-pages-repo` skill: a GitHub template repo, one shared publish workflow that every repo calls, a hook that warns when a push leaves "Latest build" unchanged, a plugin to carry the setup to another machine. *(12-18)*

## Done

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
