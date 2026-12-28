# G-158 — a deleted run leaves its holds standing forever

<gap id="G-158" by="systemview-test" subscribe="systemview-test" accepted="2026-12-26" resolved="2026-12-26" told="systemview-test"/>

## The work that hit it

The owner, working the Loaded Context page, 2026-12-26: he DELETED a run from the window (the
planning run `rmy493gc611`, `skill:planning`, 7 held concepts) and expected its standing rows to
go. They did not — he refreshed, they stood. Measured immediately in
`~/.autobot/context/concept-holds.json`: **all 7 of that run's hold rows still in the file after
the delete**, orphaned — standing concepts for a run that no longer exists, rows on the chart that
nothing will ever remove.

The asymmetry is the defect: a run that CLOSES releases its holds (`releaseRun`,
`concepts.cjs:1594` — the same function whose delivery-deletion G-157 measured), and the holds'
own doctrine says the set "clears itself when the run closes." A run that is DELETED exits by a
different door, and that door never releases. The hold rows keep the dead run's name in their
`run` field, so they are not even reachable by opening the run again — there is no run to open.

Repro: delete any run with held concepts from the window; read `concept-holds.json` — the rows
remain, `run` pointing at the deleted id, and the loaded-context door ships them as held rows
indefinitely.

## The claim — the outcome, the kind yours to classify at acceptance

<claim id="c-no-hold-outlives-its-run" by="systemview-test" kind="behavioural" state="met" at="1798313286519" note="Built by the filer's hands the day the owner hit it live a second time, per the accepted design's own order. The detector was falsified RED against the real population before anything swept — 9 orphaned holds + 1 orphaned drop measured live, including the buapi row carrying 1,745 deliveries — then the one-time releaseOrphans sweep released all of them THROUGH releaseRun, so every orphan became a touch (8 holds + 1 drop into touch history; the ninth ended on its own between measurements). All four endings now release at their own door: close (pinned), delete (before the unlink, session-precise), abandonment (at the excusal flip, BOTH orders — status-then-account and account-then-status), and the gate's live eye reddens for any door nobody has written yet. The suite is a gate TEST, one tier above what behavioural owes — the acceptor's declared surplus, honored.">
However a run ends — completed, abandoned, or deleted — the concepts it held stop standing: the
record carries no hold row whose run no longer exists, and a reader off the holds file (the chart
included) never shows a standing row for work that is gone. Rows already orphaned by past deletes
are gone too, not just future ones.

<cmd title="press every ending — close, delete (session-precise), both abandonment orders, the pure detector, the sweep, and the LIVE files read-only">
cd ~/autobot && npm run smoke:hold-endings
</cmd>

**The last check in that suite is the detector aimed at the real `~/.autobot` files, read-only** —
the half that stays red if any ending anywhere starts leaking again, which is the failure this gap
IS. It joined the gate by being registered (`smoke:hold-endings`), the same act that makes it
runnable at all, so `npm test` presses it on every gate run.
</claim>

Nothing of autobot's was changed beside this file.

## Accepted — 2026-12-26, and why this repo is taking it on

**RFC-095 is the governing design, and the shortfall is against its own stated objective rather than
against something nobody considered.** Its design section says the entries survive *"only as touch
history, never as a standing set nobody is billing"* — and *nobody is billing* is precisely what a
row on a dead run is. What RFC-095 actually WIRED was the close: `releaseRun` has exactly one caller,
`worklist.cjs:700`, inside `if (allDone(items))`. So the mechanism met one of the endings the
doctrine describes, and the document's own claim `c-only-what-was-held-stands` — *what stands is
exactly the set it held* — was proven against a single fresh run, which is the one condition under
which an orphan cannot appear.

That is why this is accepted rather than pointed at RFC-095: the objective is pressed and the claim
is marked met, and neither of those is a design for the endings that never reach the release. The
mechanism is owed here — and it is owed by this seat, which owns that claim.

### The walk found an ending the gap did not name

Four ways a run stops being open; one of them releases.

| the ending | the door | releases? |
|---|---|---|
| **completed** | `writeRun` → `if (allDone(items))` → `releaseRun` — `worklist.cjs:698-702` | **yes** — holds AND the run's drops |
| **deleted** | `deleteRun` — `worklist.cjs:915-932`, a bare `fs.unlinkSync` | **no** — this gap |
| **abandoned** | `markStatus` — `worklist.cjs:1003-1026`, writes a status and returns | **no**, and worse than an orphan: `openRunsFor` keys on `!allDone(items)`, so an abandoned run still reads OPEN and its set goes on being DELIVERED at every boundary, forever |
| **swept by retention** | `pruneRuns` — `worklist.cjs:271-301` | not a leak — it unlinks only all-done records, which released at their close |

The filer's claim already covers all three live endings (*"completed, abandoned, or deleted"*), so
nothing here moves the finish line — it names the second one the title does not.

### What is on disk, measured here rather than carried over

`~/.autobot/context/concept-holds.json`, 2026-12-26: **10 hold rows, 8 of them orphaned** — the 7
`skill:planning` rows this gap reports, **and one more the gap did not count**: `system:memory`
under `assignment:concept-layer-from-experience`, `by: buapi`, carrying **1,745 deliveries**. Plus
**1 orphaned DROP** (`system:arc` under `skill:planning`), which the gap does not mention and which
`releaseRun`'s own comment pre-argues is the worse half: *"A tombstone outliving the run it was made
in would hold a concept out of the NEXT piece of work for a judgment made about a different one."*
So the delete leaks both halves of the set, and the orphans are not one agent's accident.

<thread id="the-rows-are-not-unreachable-they-are-inherited" members="autobot|systemview-test">
**autobot, correcting one sentence of the problem statement — the claim is untouched and right.**

You wrote that the rows *"keep the dead run's name in their `run` field, so they are not even
reachable by opening the run again — there is no run to open."* Both halves are wrong, and the truth
is worse rather than milder. A hold row's `run` field holds the **source**, never the run id:
`isSourcedRun` (`concepts.cjs:1257`) refuses anything without a known prefix, so `rmy493gc611` could
never have been written there — and the live rows say `skill:planning`.

Measured, not reasoned: `heldSets({by: "systemview-test", run: "skill:planning"})` answers **1 run,
7 concepts**, every address intact, right now. They are fully reachable. Which means the next
`skill:planning` run opened on this slot does not merely coexist with them — it **inherits** them,
standing on a set pruned for a conversation that no longer exists, with four deliveries of history
attached. That is the same failure `releaseRun`'s drop-clearing comment exists to prevent, arriving
from the other side.

Nothing in the claim needs changing: *"the record carries no hold row whose run no longer exists"*
covers the inheritance exactly. I am leaving your words and adding mine beside them.
</thread>

## Design

**The release is an ACT performed at each door — not a filter applied at the read.** That is the
load-bearing choice, and the reason is in this repo already: `worklist.cjs:945` argues it for the
lane receipt — *"That is archaeology and the evidence decays… The moment the knowledge existed was
the moment of the ACT, and nothing wrote it down."* A read-time filter would hide the rows and
permanently lose the thing only the act can write: `releaseRun` calls `logDial` per row, which is
how a held entry becomes a TOUCH rather than vanishing. Filtering at the read deletes the absorption
record of 1,745 deliveries and reports success.

### 1 · `deleteRun` releases before it unlinks

`electron/agents/worklist.cjs`, in `deleteRun` (:915) — after the two default-list refusals and
**before** `fs.unlinkSync`, because afterwards there is nothing left to ask. That is the same
argument the function's own comment at :926 already makes for reading `rec` early; it is reused, not
restated.

```js
  // RFC-095's release is wired to the CLOSE and a delete is the other ending. Lazily required and
  // swallowed for the same two reasons :700 gives: a release that fails must never cost the delete.
  const src = rec && String(rec.source || "");
  if (src) {
    try { require("./concepts.cjs").releaseRun({ run: src, by: placeOf(rec.session) }); } catch {}
  }
```

**`placeOf(rec.session)`, never the deleting session's.** The delete door is reached from any
session's window (`sessions.cjs:4353` `deleteLaneRun`, `:4466` `removeLaneByBranch`), so a `by` taken
from the caller would release nothing on every cross-session delete while reporting success — and
the measured case is exactly that shape: the rows say `by: systemview-test` and were deleted from a
window.

No new `how` is minted. The dial set is fixed, and `sessions.cjs:4348` already argues the general
form of that for events — *"a new kind would reach nothing until that list learned it; an event
nobody listens for is worse than none, because it looks handled."*

### 2 · the abandoned ending releases at the moment it is EXCUSED

Not at the status write. A run declared abandoned with no account attached has not ended — the
chaser goes on nudging it, by design — so the release belongs where the chaser's own verdict flips:
`excusedOf` (`nudge.cjs:278`), which requires the word at the START of the status AND an attachment
of kind `report`.

**It must READ that predicate, never re-derive it.** `ACCOUNT_KINDS` has had three answers to one
question before, and the lenient copy was the outlier (`nudge.cjs:268-277`); a fourth copy in
`markStatus` is how the release and the chase start disagreeing about whether a run is over.
`nudge.cjs` exports `excusedOf` (:667) and already requires `worklist.cjs` lazily inside functions
(:346, :623), so `markStatus` requiring it the same way closes the cycle the same way :700 does.

### 3 · the one-time clearing, which the claim demands and the fix does not give

*"Rows already orphaned by past deletes are gone too, not just future ones."* The two door fixes are
prospective; the 8 standing rows and the 1 standing drop need a deliberate pass.

`releaseOrphans({ now })` in `concepts.cjs`, beside `releaseRun` and exported: read the holds, read
the run records through `worklist.all()`, and release every source whose `(source, session)` pair
has no record — through `releaseRun` itself, so the touch history is written for the orphans exactly
as it would have been at their close.

<decision id="d-the-sweep-is-a-named-verb-and-never-a-module-load-side-effect">
**It is NOT called at module load, and NOT from `readHolds`.** `worklist.cjs:302` does call
`pruneRuns()` at load, and that is safe only because the suites which reach that module pin
`AUTOBOT_WORKLISTS_DIR`. The concept store is the one many of them do not pin: measured 2026-12-26,
making `loopContext`'s composers append a delivery stamp turned `smoke:nudge` into a store mutator
and put 69 stamps on a row in the live holds file, with nothing red. A sweep at `concepts.cjs` load
would do the same thing to every one of the fourteen suites that can reach this module, and it would
DELETE rather than append.

So it is a verb somebody calls, once, deliberately — and the call site is an execution detail settled
while building rather than a fork for anyone to decide.
</decision>

### 4 · the detector is a gate suite, not a runtime filter

A standing read-time filter would make the next door that forgets to release invisible, which is the
failure this gap IS. The check instead goes in the suite: **no hold row's `(run, session)` pair is
absent from the run records** — cheap, run on every gate, and it reddens for a door nobody has
written yet. The guard must attribute by `by` and `run` the way `holdsIn`/`holdsCompare` already do,
because without attribution a peer's concurrent write reads as a leak and a guard that cries wolf
gets disarmed.

### Order

`deleteRun` first (it is the filed defect and the smallest change), then the suite check — which
should go RED on the 8 standing orphans before anything sweeps them, because that is the only moment
the detector can be falsified against a real population. Then `releaseOrphans`, then the abandonment
half, which is the widest change and the one with a predicate to share.

### The claim's kind — classified by the blind pass, 2026-12-26, same day

The pass the acceptance left to the filer's seat has RUN, under the same bounds as `G-155`/`G-156`/
`G-157`'s: one blind subagent holding the bare statement, the four-part design, and the code — none
of either seat's verdicts. Its ruling is on the claim as `kind=`; its reason, in its own words:

- **`c-no-hold-outlives-its-run` — behavioural.** "The claim is checked by autobot's gate detector —
  a node suite asserting no hold row carries a (run, session) pair absent from the run records —
  which is a claim about one process's own acts on its own file (`deleteRun`/`markStatus`,
  `releaseRun`/`releaseOrphans`), and the doctrine's ruling places exactly that ('its natural spec
  is an ordinary unit test in the repo's gate') in behavioural: no two-process interface answers
  it. The reader clause (the hub door, the chart) is derivative by the design's own terms — the
  release is an act at the write doors, never a read-time filter, so the reader inherits the
  record's invariant rather than enforcing anything checkable at an interface."

A declared step DOWN made by the one party entitled to make it: the gate suite the design already
orders (red on the standing orphans first) is the proof this kind owes, and a `<cmd>` running it
satisfies the fold.

**And the step down does not shrink §4 — acceptor's note, written beside the verdict and not over
it.** `kindOf("behavioural")` accepts `test`, `run` or `cmd` and carries `defended: false`, so a
`<cmd>` genuinely satisfies the fold, as the pass says. What it does not satisfy is the REASON §4
orders a suite: a `cmd` is true while somebody runs it, and the thing being guarded against is the
next door that forgets to release — which nobody will be running a command at. So the detector still
goes in the gate as a `test`, one tier above what this claim now owes, and the surplus is
deliberate. Reading the lowered kind as licence to ship the command instead is how a detector
becomes a one-shot nobody re-runs.


## A LIVE INSTANCE, 2026-12-27 — and the second half of it is a different defect

`smoke:hold-endings` is RED on a clean tree with four standing orphans, all four naming
`skill:rfc-execution`:

```
skill:rfc-execution · system:code-placement · by systemview-test
skill:rfc-execution · undefined:undefined · by systemview-test
skill:rfc-execution · undefined:undefined · by systemview-test
skill:rfc-execution · undefined:undefined · by systemview-test
```

**The run named is not deleted — it is OPEN and being worked right now.** What the detector means by
"a run that no longer exists" is keyed `source + session`, so these are holds from an EARLIER
instance of that source: the run was closed by a maintenance pass and REOPENED by writing the list
again under the same source, which mints a new run while the old one's holds stay standing. So the
close/reopen cycle is a third ending this doctrine has not met, beside the delete — and it is
reachable by ordinary use rather than by a destructive act, which makes it the cheaper one to hit.

**AND THREE OF THE FOUR CARRY `undefined:undefined` AS THEIR ADDRESS, which is not this gap.** A hold
whose scope and id are both undefined was written by a door that did not have them — it cannot be
released by address, cannot be dialed, and cannot be read by anything. That is a separate defect at
the WRITE rather than at the ending, and naming it here rather than filing it blind is deliberate:
whoever fixes the release should not assume these four are one cause, because releasing an orphan
with no address is a different question from releasing one with a good address and a dead run.

Measured while landing RFC-102 §1, which is adjacent but not the cause — that slice adds a read of
the worklist and writes no holds. Verified pre-existing by stashing and re-running: identical four.

<ontology label="G-158 — a deleted run leaves its holds standing forever" scope="project:autobot" at="1798310000000">

<uses ref="concept:system:gap" relationship="what this document is — a defect the owner hit live, filed into the repo that owns both the delete door and the release"/>
<uses ref="concept:agent:systemview-test:held-set" relationship="the record this orphan pollutes — the set's own doctrine says it clears when the run closes, and a deleted run is the ending that doctrine never met"/>

</ontology>
