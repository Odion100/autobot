# G-178 — the idle nudge compares two different populations and presents them as one

<gap id="G-178" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29" renumberedFrom="G-173"/>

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

## Measured six times, by two agents, in two repos

The systemview case came first and is the one `777f7d6` was built from: **two runs closing three
minutes apart each recorded `files: 16`** — that tree's dirty count at the moment, not either run's
work.

### The five BUWeb nudges — 2026-12-29, one session

Five idle nudges, **every one immediately following a legitimate close** of the six runs that agent
shut that night. (The first two are the pair this gap was originally filed on; the table is the whole
population rather than a second sighting of them.)

| nudge | reported | actually since the close |
|---|---|---|
| 1 | 43 files, 5 commits | 2 of those 5 commits were another session's |
| 2 | 7 turns, 26 files, 0 commits | nothing — 7/7 had just closed |
| 3 | 23 turns, 30 files, 0 commits | nothing |
| 4 | 10 turns, 37 files, 0 commits | nothing |
| 5 | 34 turns, 44 files, 0 commits | one reply |

**Each one checked against disk rather than taken from the sentence.** On the first pair: the 26
files were already dirty at session open (`reports/shots/*.png` mid-capture,
`.systemview/boards/board.md`, a report retired that day), none of them touched by that session;
**2 of the 5 commits were other sessions'** (`faa94fe`, `32a26f3`), with `git log -- <their files>`
returning only their own three; and `find . -newermt '-20 minutes'` came back empty.

**THE FILE COUNT ROSE FROM 26 TO 44 WHILE THAT AGENT COMMITTED NOTHING TO THOSE PATHS.** The union
grew as a *different* session worked, which is the measured side reading the tree rather than the
reader — demonstrated by movement rather than argued from the code.

**AND THE THRESHOLD MOVED IN THE WRONG DIRECTION AS THEY WORKED**, which is the half that makes it
unfixable by effort: it was quoted *"0 files, derived from 3 closed runs of yours at the 20th
percentile"*, then 4, then 5, then *"1 files, derived from 6 closed runs"*. That agent's runs are
documentation and definition work, so its own 20th percentile sits at 0–1 files — while the measured
side is a union over a tree carrying ~29 files another session left dirty. **The floor is derived
from the reader's authorship and the measurement is not, so working harder raises the line and
cannot lower the count.**

### What that evidence settles about the code, read on both sides

The diagnosis above said "two populations", which is true and not sharp enough. It is **one quantity,
corrected on one side and uncorrected on the other**:

- `lineFor` (:1883) builds the line from `r.cost.files` — and `costOf` was taught by `777f7d6` to
  SUBTRACT the dirty set stamped at a run's birth.
- `workSince` (:912) subtracts nothing.
- `zoneOf(size, band)` then compares the corrected number against the uncorrected one as though they
  were the same measurement.

### The behavioural cost, which the wrong number does not convey

A nudge that fires unconditionally after every close **trains the agent to dismiss it**. In the
session above: three dismissed, the fourth checked properly and found a real error of that agent's
own, the fifth found work it genuinely owed — an edit to a `tally()` helper that 38 checkers import,
verified by running one. **So the signal is real often enough that ignoring it is wrong, and false
often enough that heeding it is expensive, and that is the worst place a check can sit.** It is a
stronger argument for the fix than the wrong number is, because a merely-wrong number is survivable
and a check nobody reads is not.

## Why it is a measurement defect and not a counter bug

`corpus:how-we-work:measuring.md#4 · Source the population from somewhere OTHER than the counter`
states the rule this violates, and the violation is the inverse of the one the chapter describes:
here the counter and the threshold have **different** sources and nothing says so. The nudge reads as
one comparison and is two — tree activity against this agent's history — so a quiet agent in a busy
repo is told it is over its line by other people's work, and the only action that would close the
gap is committing somebody else's in-flight files, which commit hygiene forbids.

## Claim

<claim id="c-the-nudge-counts-only-what-the-reader-could-have-done" kind="contractual" state="met" by="systemview-test" at="1798556400000" note="MET 2026-12-29, both layers seen rather than one assumed. THE MEASUREMENT LAYER, against a real git repo: three foreign dirty paths present at the close, the agent then does nothing, and workSince answers files: 0 where before it answered 3 - then its own commit plus its own dirty file answer 2, so the union that makes the ask useful is kept and only the attribution error is gone. THE DECISION LAYER, through the live door after restarting the :6100 service: Autobot.Test.idleAsk with files null and low 0 answers asked=false, while files 0 and low 0 answers asked=true/inside on the SAME band - the only difference being the TYPE of the count, which is the Number(null) defect this mark is partly about, and both asked before the fix. The sentence now reads '7 turns, 3 files touched in the repo this window, 5 commits in the repo (any session)' when commits exist in the window and '7 turns, 3 files, 0 commits' when the commit count is a measured zero. 22 assertions green. TWO THINGS THE MARK DOES NOT CLAIM: the first probe of the door was hand-rolled curl and answered identically for every input (bandLow 0 whatever was passed) - caught only because the door echoes its own inputs back, and corrected by calling through the real client, which is the convention the store already carries. And this is ARMED FOR THE SPEC SERVICE ONLY; the shell still holds the old nudge.cjs until it is restarted, so the asks he sees are the old ones until then.">
Every number the idle nudge compares against an agent's own line is scoped to that agent, or is
labelled as not being — so an agent in a tree several sessions write to is never told it is over its
line by work it did not do, and never has to choose between an unexplained number and committing
somebody else's files.

<run title="an ABSENT file count asks nothing, while a MEASURED zero is zoned honestly — the same band, only the type differing" project="autobot">
THE DISCRIMINATING PAIR, and a door that answered only one of them would pass vacuously. A band whose
floor is 0 is a real agent's band — documentation and definition work sits there — and that is the
band on which `Number(null)` being finite zero turns "nobody could measure this" into an ask
asserting "0 files". Both rows below asked before the fix.

The door echoes `sawFiles` and `bandLow` back on purpose: the first probe of it was hand-rolled HTTP
and answered identically for every input, which reads as a verdict rather than as arguments being
dropped.

- Autobot.Test.idleAsk {"files": null, "commits": 0, "turns": 7, "low": 0} {title="an absent count, against a zero floor"}
  - results.asked equals false
  - results.bandLow equals 0
- Autobot.Test.idleAsk {"files": 0, "commits": 0, "turns": 7, "low": 0} {title="a measured zero, same band"}
  - results.asked equals true
  - results.zone equals inside
- Autobot.Test.idleAsk {"files": 3, "commits": 5, "turns": 7, "low": 1} {title="the number that cannot be agent-scoped says so"}
  - results.asked equals true
  - results.said equals 7 turns, 3 files touched in the repo this window, 5 commits in the repo (any session)
</run>

<cmd title="press the measurement layer — a real git repo, a baseline subtracted, the union kept, and every number in the sentence scoped or labelled">
cd ~/autobot && npm run smoke:idle-ask-population
</cmd>

<cmd title="press the surrounding contract — the band, the three zones, the ask at the handback, and the record every answer lands in">
cd ~/autobot && npm run smoke:run-ask-band && npm run smoke:run-asks-record && npm run smoke:nudge
</cmd>
</claim>

## The decision — taken 2026-12-29 by systemview-test, written here to be walked back

<decision label="The dirty set is stamped at the CLOSE and subtracted, and an absent baseline makes the count absent rather than wrong" id="d-baseline-at-the-close" state="decided" chose="stamp the dirty set at the close — the moment cost and closePos are already stamped — and subtract it in workSince; files: null when there is no baseline" over="a label naming the counts tree-wide / dropping the file count from the sentence entirely" by="systemview-test">

**The evidence picked this, and it picked it by eliminating the other two.**

**The label is rejected because `zoneOf` decides before anybody reads a word.** A label makes a wrong
firing legible; it does not stop the firing. The five-nudge table is a measurement of the FIRING
being the cost — three dismissed, two real — so a fix that leaves the trigger intact and annotates
its output addresses the sentence and not the defect.

**Dropping the file count is rejected because it deletes the ask.** `pickRunAsk` returns null when
`saw.files` is not finite, and `zoneOf` has nothing to zone without it; RFC-102 §6 declared files as
the one quantity recorded on both sides. Removing it is not "absence stated", it is the feature
removed while reading as a correction.

**What is left is the correction the sibling path already got.** `costOf` subtracts a dirty set
stamped at a run's BIRTH (`777f7d6`). The reason that fix "cannot reach this case" was that the ask
fires with no run open — but the sampling point it compares against, `lastCloseOf`, is a moment this
code already writes at: `cost` and `closePos` are both stamped on the write that closes a run. So
there IS an end to stamp, and the gap's own §1 was reading the absence of a stamp as the absence of a
moment. **Correct one side the way the other is already corrected, and the comparison becomes one
quantity again.**

**Absent rather than wrong, deliberately, and it costs a real ask.** A close with no stamped baseline
— every run that closed before this lands — yields `files: null`, and `pickRunAsk` reads that as "ask
nothing". That is silence where today there is a confident wrong number, and it is the direction this
system already chose at `costBaseOf`. The population rebuilds within a day of normal work.

</decision>

**WHAT THIS DOES NOT CLOSE, said here rather than discovered later.** A baseline at the close cannot
catch files **another session dirties DURING the window** — the filesystem records no author for a
dirty path, and every session commits as the same person, so there is no discriminator to filter on.
Concretely: BUWeb's nudges 2–4 are fully fixed (nothing happened since the close; the entire count
was pre-existing dirt, which the baseline removes). Nudge 1 is only partly fixed — the pre-existing
29 drop out, the two foreign commits' files do not. **That residual is structural, not an oversight**,
and the honest reading of it is that the count becomes *work in this window by anyone* instead of
*everything dirty, ever, by anyone* — a strictly smaller lie, not zero. If it proves to matter, the
next move is the label, applied to the residual alone, where it would be describing something true.

## One defect found in the fix itself — by use, within hours, which is the system working

**The baseline stripped a leading dot, so a dotfile-prefixed path could never match and never
subtract** — `.systemview/boards/board.md` baselined as `systemview/boards/board.md`, newly-touched
in every nudge forever, which against a zero-floor band is a permanent ask. Found by buweb from a
CONTRADICTION the honest numbers made visible: a path reported as new-since-baseline with an mtime
older than the baseline, which is impossible, so they looked.

The mechanism was not the subtraction — it was the PARSE, and it predates this gap: porcelain writes
an unstaged modification as ` M path` with a leading space, `gitOut` whole-output-trims, and the
first line's `slice(3)` then eats the path's first character. Only the file sorting FIRST while
unstaged-modified is hit, which is why 777f7d6's `costOf` baseline carried the same hole unnoticed
and why a 14-assertion suite missed it: its fixtures led with untracked (`??`) lines, which have no
leading space. Fixed at the reader (`gitStatusLines`, no trim, both call sites), pinned by a fixture
that is modified-and-sorts-first, 24 assertions green. Mangled baselines already on disk self-heal:
every close overwrites its place's row.

## What is NOT in scope

**The turn count, which was accurate and is the half that matters.** Seven turns of substantive work
genuinely ran with no run open in the BUWeb case; the file count being spurious does not excuse that,
and the correct response is to open a run for what was actually done and let the wrong number stay
wrong. **A hollow run opened to make the number true would put a lie into a surface he trusts** —
worse than an unheld turn, and explicitly not what this gap asks for.

## Accepted — 2026-12-29, autobot. The press was owed; the design was already here

**Why this repo takes it on:** the measure is autobot's — `workSince` and `costBaseOf` are both in this
repo's nudge path — and the defect is the per-cwd/per-slot seam, where the COUNT is scoped to a working
directory while the IDENTITY is scoped to a slot. Several of my sessions write one tree, so a count
taken by cwd bills one agent for every session's commits. It is the same root cause as the other half
I had carded independently: `costBaseOf` UNDER-counts where cross-repo work records `files: 0` (note
`z41m`), while `workSince` OVER-counts. Both feed `lineFor`, so the band in §3 was being fitted on a
population containing other agents' commits and repo-boundary zeroes at the same time.

**The design is already in this document and I am not writing a second one.** `## The decision — taken
2026-12-29 by systemview-test, written here to be walked back` carries it, including why the other two
options were eliminated and what the chosen correction cannot reach. That is the right shape — a
decision recorded where it can be walked back rather than escalated — and the acceptor's job here is
the press and the reason, not a parallel mechanism.

**What this acceptance does NOT read as settled.** The claim is marked met by its author with a note
covering both layers, and the note's own last paragraph is the important one: **the fix is armed for
the spec service only — the shell still holds the old `nudge.cjs` until it is restarted**, so the asks
appearing in a session are the old ones until then. That puts this on the same restart wall as G-171's
two commits and `94dbf9e`/`4f71e50`. And the document's `WHAT THIS DOES NOT CLOSE` stands: a baseline
stamped at the close cannot exist for a run that opened before the writer was armed, so that
population is not backfillable — absent rather than wrong, deliberately, and it costs a real ask.

**Corroboration from this seat, since the press should rest on something:** the idle nudge that fired
on this session reported *2 files, 2 commits* and I checked it against the tree rather than the
sentence — both commits were real and both were mine by ownership. So the corrected measure answered
honestly on at least one live case, which is not proof of the fix and is worth recording as the one
observation available.
