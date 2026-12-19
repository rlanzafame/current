# Inbox

Every point from our chats, numbered, so nothing is lost. Managed by `/go` (see `~/.claude/skills/go/SKILL.md`).
Letters: F feedback · I idea · T task · Q question for you. The section an item is in is its status.

Tags: `screens` (planner pages) · `network` (routes, reaches, geometry) · `data` (sources, skills) · `review` (review and merge) · `workflow`
Last capture: 2026-12-19T06:30:00Z
Next number: 20

## Needs you

- **Q2** [network] Route end area names in TERMS.md: keep or rename? *(12-18)*
- **Q6** [network] How to show reaches and reach ends in the route inspector. *(12-18)*
- **Q7** [network] With `?joins=1`, access segments include their join curve (start 1.01 → 1.25 nm), so more distance is motored. OK? *(12-18)*

## Claude can do

- **T8** [screens] Phone pass for the wind page, Compare alternatives and the route access box. *(12-18)*
- **T9** [network] More route access areas, like `carquinez_bridges`. *(12-18)*
- **T10** [data] Retry the tide stations that returned 502: 9414863, 9415144, 9416841, 9415064. *(12-18)*
- **T11** [data] SFBOFS and the other deferred data ideas in FUTURE_IDEAS.md. *(12-18)*
- **T20** [network] Write the Q3–Q5 decisions into DECISIONS.md and make Q4 real: reach end waypoints computed at 0.3 nm, with an optional per-waypoint override in network.draft.json. *(12-19)*

## Doing

## Parked

- **I12** [network] Route creator with a smoothing and refining stage: compare with shallow areas, other routes, reaches and segments (FUTURE_IDEAS §8). Wait until the app is further along. *(12-18)*
- **I19** [workflow] Other tools for starting projects, besides the `new-pages-repo` skill: a GitHub template repo, one shared publish workflow that every repo calls, a hook that warns when a push leaves "Latest build" unchanged, a plugin to carry the setup to another machine. *(12-18)*

## Done

- **Q1** [review] Merge rounds 9, 10 and the reach-ends draft → yes, all to main (12-19).
- **Q3** [screens] 0.3 nm cutoff for current on access segments → keep 0.3 nm (12-19).
- **Q4** [network] Reach end waypoints → 0.3 nm default, can be overridden by hand in the data (12-19); see T20.
- **Q5** [network] Joins at reach ends → curved, as drafted (12-19).

- **F13** [screens] Explorer ranks routes by time with current → Sort by switch and "Fastest with current" tag, 0e236a7. *(12-18)*
- **T14** [network] Joins in the planner behind `?joins=1` → 8624594. *(12-18)*
- **T15** [workflow] Handoff kit: project CLAUDE.md and NEXT.md briefs → 495f63f. *(12-18)*
- **T16** [workflow] `/go` routine: inbox, time-based check-ins, cards, approvals check, hooks. *(12-18)*
- **T17** [workflow] A skill to start a new repo with GitHub Pages and branch previews like this one → `~/.claude/skills/new-pages-repo`. *(12-18)*
- **T18** [workflow] Apply the publish fix to this repo's pages.yml (every run republishes the root from main) → 491b9d6 on round10-reach-ends; covers branch deletes once on main. *(12-18)*
