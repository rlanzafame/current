# Changelog

Versions follow [semantic versioning](https://semver.org/) loosely while everything is a mockup: `0.x.0` for a release of `dev` to `main` with new features, `0.x.y` for a fix-only release. Each release is a git tag (`v0.1.0`) on the `main` merge commit, with a GitHub release that copies its section here. Round-by-round detail is in `research/DECISIONS.md`.

## v0.1.0 (2026-12-26)

First tagged release. Everything up to round 17; new on `main` since round 14:

- **Arrival odds** in the planner: each candidate's chance of arriving before sunset and by a chosen time, the latest time to leave for a 90% chance, and what spreads the arrival most.
- **Save and open a trip** as one file, with what the planner predicted at the time.
- **Publishing:** only the released site, `/current/dev/` and `/current/review/` are published; each landing page lists the questions waiting on the user.
- **Review tool:** open questions, all 171 stop-to-stop routes (most roundabout first), every network line; mark OK / Needs work / Question with notes; place points and draw lines on the map (drag, insert, remove, right-click undo); download one review file.
- **Fixes:** typing a date no longer locks up the planner; route comparisons never use the made-up tide; 6 ft water is not counted as shallower than 6 ft; routes with no NOAA station say so; the forgiving / sensitive word matches its ±45 min bars.

Earlier rounds (9–14: route network, depths, route access, tide stations, phone layouts, central Bay lines) are described in `research/DECISIONS.md`.
