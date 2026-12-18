# Starter briefs for new chats (one workstream each)

Paste one into a new chat in this folder. Use one chat at a time, unless each has its own git worktree. Each brief says where to start; CLAUDE.md and DECISIONS.md carry the rest.

## 1. Planner screens
> Planner screens. Read CLAUDE.md and DECISIONS.md ("Round 9 built", "Round 10 built"). Check out the top branch (`round10-reach-ends` unless told otherwise). Open items: whether the explorer ranks by time with current, the 0.3 nm cutoff for current on access segments, and the phone pass for the wind page, Compare alternatives and the route access box. Start a new round branch from the top branch.

## 2. Route network and geometry
> Route network. Read CLAUDE.md, TERMS.md and DECISIONS.md ("Reach ends draft", "Line editing tool"). Branch `round10-reach-ends`: reach ends and curved joins (`src/network.js`), review page `mockups/reach-ends.html`, planner switch `?joins=1`. Open items: default or hand-placed reach end waypoints, curved or straight joins, how to show reach ends in the route inspector, more route access areas, route-end area names (TERMS.md), the line editor with its smoothing stage (FUTURE_IDEAS §8).

## 3. Data sources and skills
> Data and skills. Read CLAUDE.md and research/GEODATA.md. Skills live in `~/.claude/skills/` (`marine-data-probe`, `map-dashboard-ui`). Open items: SFBOFS and the other deferred data ideas in FUTURE_IDEAS.md; tide stations that returned 502 (9414863, 9415144, 9416841, 9415064) to retry.

## 4. Review and merge
> Review and merge. List the open branches and their preview links from index.html, walk me through what each changed, and merge to main only what I approve (fast-forward, wait for Publish, then delete merged branches).
