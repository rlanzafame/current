# Starter briefs for new chats (one workstream each)

The quickest start: open a new chat in this folder and type `/go <time> <tag>`, e.g. `/go 1h network`. The routine reads `research/INBOX.md` and picks that workstream's items. The briefs below give more context when a chat needs it; paste one after the `/go` line.

Use one chat at a time, unless each has its own git worktree. CLAUDE.md and DECISIONS.md carry the rest.

## 1. Planner screens (`screens`)
> Planner screens. Read CLAUDE.md and DECISIONS.md ("Round 9 built", "Round 10 built"). Check out the top branch (`round10-reach-ends` unless told otherwise). Open items are the `[screens]` lines in research/INBOX.md (the phone pass for the wind page, Compare alternatives and the route access box; the 0.3 nm access-current cutoff). The explorer already sorts by distance, still water or with current. Start a new round branch from the top branch.

## 2. Route network and geometry (`network`)
> Route network. Read CLAUDE.md, TERMS.md and DECISIONS.md ("Reach ends draft", "Line editing tool"). Branch `round10-reach-ends`: reach ends and curved joins (`src/network.js`), review page `mockups/reach-ends.html`, planner switch `?joins=1`. Open items are the `[network]` lines in research/INBOX.md.

## 3. Data sources and skills (`data`)
> Data and skills. Read CLAUDE.md and research/GEODATA.md. Skills live in `~/.claude/skills/` (`marine-data-probe`, `map-dashboard-ui`). Open items are the `[data]` lines in research/INBOX.md.

## 4. Review and merge (`review`)
> Review and merge. List the open branches and their preview links from index.html, walk me through what each changed, and merge to main only what I approve (fast-forward, wait for Publish, then delete merged branches).
