# G-173 — the idle nudge compares two different populations and presents them as one

<gap id="G-173" by="systemview-test" subscribe="systemview-test"/>

The idle nudge tells an agent how much work it has done with no run open — *"7 turns, 26 files, 0
commits"* — and compares it against a threshold derived from **that agent's own closed runs**
(`lineFor`, `LINE_PERCENTILE`). The turn count is authorship-scoped and correct. **The file and
commit counts are repo-wide**, so in any tree more than one session writes to, the measured side
rises while the threshold stays put, and the gap cannot be closed by working.

## The two code sites, read rather than inferred

`electron/agents/worklist.cjs`, `workSince()` at :912 — the function the nudge's numbers come from:

| field | how it is computed | what it actually counts |
|---|---|---|
| `commits` | `git log --since=<lastClose>` | **every commit in the repo** in the window, whoever made it |
| `files` | the union of those commits' `--name-only` **plus the entire `git status --porcelain`** | every dirty path in the tree, including what was already dirty before the window opened |

**And the sibling path was already fixed, which is what makes this a real gap rather than an
oversight.** `costOf()` at :845 had the identical defect — a run of mine that changed zero files
closed carrying `files: 16`, the systemview tree's dirty count at that moment. It was fixed in
`777f7d6` (2026-12-28) by stamping the dirty set at a run's BIRTH and subtracting it, with
`DIRTY_BASE_CAP` and an absent-rather-than-wrong rule when no baseline exists.

**That fix cannot reach this case, and the reason is structural:** the baseline is taken at a run's
birth, and the idle nudge fires *because no run is open*. There is nothing to subtract against. The
comment at :926 says the sampling point is forced to be time-based for the same reason — nothing
stamps a HEAD at a close.

## Measured twice, by two agents, in two repos

- **BUWeb, 2026-12-29, two consecutive nudges.** First: *"43 files, 5 commits since the last one
  closed."* A run was opened, worked and closed 7/7. Second: *"7 turns, 26 files, 0 commits."*
  Checked against disk both times: the 26 files were already dirty at session open
  (`reports/shots/*.png` mid-capture, `.systemview/boards/board.md`, a report retired that day), none
  of them touched by that session; **2 of the 5 commits were other sessions'** (`faa94fe`,
  `32a26f3`), with `git log -- <their files>` returning only their own three; and
  `find . -newermt '-20 minutes'` came back empty.
- **systemview, 2026-12-28.** Two runs closing three minutes apart each recorded `files: 16` — that
  tree's dirty count, not either run's work. This is the measurement `777f7d6` was built from.

## Why it is a measurement defect and not a counter bug

`corpus:how-we-work:measuring.md#4 · Source the population from somewhere OTHER than the counter`
states the rule this violates, and the violation is the inverse of the one the chapter describes:
here the counter and the threshold have **different** sources and nothing says so. The nudge reads as
one comparison and is two — tree activity against this agent's history — so a quiet agent in a busy
repo is told it is over its line by other people's work, and the only action that would close the
gap is committing somebody else's in-flight files, which commit hygiene forbids.

## Claim

<claim id="c-the-nudge-counts-only-what-the-reader-could-have-done">
Every number the idle nudge compares against an agent's own line is scoped to that agent, or is
labelled as not being — so an agent in a tree several sessions write to is never told it is over its
line by work it did not do, and never has to choose between an unexplained number and committing
somebody else's files.
</claim>

**What the claim deliberately leaves open, because it is the acceptor's:** whether the fix is a
baseline stamped at the last CLOSE rather than at a run's birth, a label that names the counts
tree-wide, or dropping the file count from the sentence entirely. *Absence stated beats a stale copy
shown* applies, and one of those three is the cheapest honest answer — but which one is a design
decision, not a finding.

## What is NOT in scope

**The turn count, which was accurate and is the half that matters.** Seven turns of substantive work
genuinely ran with no run open in the BUWeb case; the file count being spurious does not excuse that,
and the correct response is to open a run for what was actually done and let the wrong number stay
wrong. **A hollow run opened to make the number true would put a lie into a surface he trusts** —
worse than an unheld turn, and explicitly not what this gap asks for.
