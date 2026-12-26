# For your next visit

Last updated: 2026-12-26, after release v0.1.0 (rounds 15–17). Rewritten by `/go done` at the end of each chat; the full list is [research/INBOX.md](research/INBOX.md).

## For you to do

1. **Merge the wrap-up PR** into `dev` (this file, inbox tidy): see the open PRs at <https://github.com/rlanzafame/current/pulls>.
2. **Answer the route questions in the review tool**, then send Claude the downloaded file (or say where you saved it): <https://rlanzafame.github.io/current/review/mockups/review-lines.html>. Items at the top:
   - **Q51** Port Chicago: redraw the ship channel line down the dredged channel?
   - **Q52a–d** Missing or roundabout lines (South Beach → Berkeley, Antioch → Rio Vista, Vallejo, St. Francis → Sausalito). Draw where a line should go with Draw a line.
   - **Q6** Reach ends shown in the route inspector? Also on the [reach ends page](https://rlanzafame.github.io/current/review/mockups/reach-ends.html).
3. **Optional:** look through the 171 stop-to-stop routes there ("Most roundabout first") and mark anything odd.

## Claude can do next

- **T54** After-trip page: compare a GPX track with the plan. Logic and tests are done on branch `wip-aftertrip`; the page is not built.
- **T53** The rest of the bug list from the review: double-check each one against the code before fixing (two of the reports were already wrong).
- **I58** Review tool map marks, next step: snap drawn lines to the network, show marks from an earlier review file.
- **T48** Chart check of all 95 lines (192 chart pictures were drawn; nobody has read them yet).

## State

- Released: **v0.1.0** on `main` ([release notes](https://github.com/rlanzafame/current/releases/tag/v0.1.0)). Sites: [released](https://rlanzafame.github.io/current/) · [dev](https://rlanzafame.github.io/current/dev/) · [review](https://rlanzafame.github.io/current/review/).
- Live branches: `main`, `dev`, `review` (long-lived, brought up to date when something needs your feedback), `wip-aftertrip` (T54).
- Versioning: see `CHANGELOG.md`; the next feature release is v0.2.0.
