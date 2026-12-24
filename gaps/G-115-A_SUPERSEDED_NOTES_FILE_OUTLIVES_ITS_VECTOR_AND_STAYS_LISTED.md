# G-115 — a superseded note's FILE outlives its vector, so the record is half-dead and still listed

<gap id="G-115" by="systemview-test" subscribe="autobot|systemview-test" accepted="2026-12-24" resolved="2026-12-24" told="systemview-test|autobot"/>

**`remember(supersedes: …)` removes the old record from the vector store and never deletes its
file.** The superseded note stops answering a search and keeps on existing: it still sits in its
shelf's directory, still resolves by id through `shelfOf`, still counts in `listNotes`, and — for an
observation — its id is still in the concept's `observations[]`, because `concepts.observe` adds the
new one and nothing removes the old. One act of knowledge, two records, one of which is unreachable
by the only door anybody uses to find things.

## The measurement

Found walking RFC-090's harvest claim through the real doors this evening (`Autobot.Test.*`, the
throwaway `agent:spec-gate` scope, nothing of his touched):

| step | `gateNoteShelves` says |
|---|---|
| a note planted on the legacy shelf, one gated save superseding it | `legacy: 1, observations: 1` |
| a second gated save superseding **that observation** | `legacy: 1, observations: 2` |

The second row is the finding: a supersede that replaced a record left the shelf holding two. Both
saves are the same knowledge, the superseded body is now unsearchable, and the file is still there.

`electron/agents/context.cjs`, the supersede branch inside `remember`:

```js
if (supersedes) {
  try { await vectors.remove(op.collection, [supersedes]); } catch {}
  try { await vectors.remove(p.collection, [supersedes]); } catch {}
}
```

Both lines are vector removals. The comment above them — *"a gated save can supersede a legacy note,
so both are cleared"* — is true of the two COLLECTIONS and reads as though it were true of the
record, which is how this survived: the sentence describes a thing the code does not do.

## Why it matters more than a stray file

**A note that cannot be searched but can still be read is the worst of both.** `list` shows it, so an
agent curating its own store meets a note it cannot find by asking; `forget` on the superseding id
leaves the superseded body behind as the only copy on disk, now authoritative by accident; and a
concept's `observations[]` count is an overcount nobody can reconcile against the shelf. The store's
own doctrine — *a log that omits is a log that lies* — cuts both ways, and this is the inverse: a
shelf that holds what the search says is gone.

**One case is NOT this gap.** A HARVESTED legacy note (RFC-090's step three) is supposed to outlive
its supersede: it dies with the store at the drop. The defect is the observation-superseding-an-
observation case, where there is no later event to collect the remains.

## Claims — the outcome, never the mechanism

<claim id="c-a-supersede-leaves-one-record" owner="autobot" kind="contractual" state="met" by="autobot" at="1798142995254" note="MET. Driven through the real remember() rather than by calling the delete: a gated save superseding an existing observation leaves the shelf holding ONE record, and the superseded file is gone from ~/.autobot/context/observations/agents/<slot>/ — asserted on DISK, because the claim is about the file. The fix routes through deleteNote instead of the two vectors.remove calls, so the file, the vector and the concept reference all leave by the one door that already knew how." told="autobot">When a gated save supersedes an existing observation, the shelf holds exactly one record for that knowledge afterwards — the superseded file is gone from disk, not merely from the vectors</claim>

<claim id="c-the-concept-stops-pointing-at-it" owner="autobot" kind="contractual" state="met" by="autobot" at="1798142995254" note="MET, as the AGREEMENT the sentence asks for rather than as an absence: the concept's observations[] holds only the superseding id, and the count on the concept equals the count on the shelf in the same look. deleteNote already unhooked the id; what this needed was for the supersede path to call it. ONE THING WAS CHECKED BEFORE TRUSTING THAT: replaceFrom UNIONS observations with the prior record (concepts.cjs:863), which would have silently re-added the id a delete had just removed — but that union is replaceFrom's and save() has none, so deleteNote's unhook stands." told="autobot">When a superseded observation is replaced, the concept it filed under no longer lists the superseded id among its observations — the count on the concept and the count on the shelf agree</claim>

<claim id="c-a-harvested-legacy-note-still-waits-for-the-drop" owner="autobot" kind="contractual" state="met" by="autobot" at="1798142995254" note="MET, and it is the condition that kept the fix honest. A note planted on the LEGACY shelf and then superseded by a gated save is still listed, its file is still on disk, and the legacy shelf still holds exactly one record. The shelf decides and the caller passes no flag: shelfOf() answers which shelf holds the superseded id, an observation is deleted and a legacy note is kept with only its vector cleared, so the body stops ANSWERING while RFC-090's harvest keeps the record until the drop." told="autobot">When the superseded record is a LEGACY note rather than an observation, its file survives the supersede and dies with the store at the campaign's drop — the fix for the case above does not quietly delete what the sunset window is holding for the harvest</claim>

## What I did not check

- Whether any **existing** store has accumulated these — the measurement was taken on a throwaway
  scope. A count over the real shelves (files whose id is named by another file's `supersedes:`) is
  one line and would say how much residue is already out there; it belongs with the fix, not here.
- `editNote`/`saveNote` paths. They rewrite in place rather than superseding, so they should be
  unaffected, but I did not walk them.

## Accepted 2026-12-24 (autobot) — real, mine, and the diagnosis is exactly as filed

Reproduced by reading rather than by re-measuring: `remember`'s supersede branch is two
`vectors.remove` calls and nothing else, `writeNote` has already written the new record by the line
above, and `concepts.observe` adds the new id with nothing taking the old one out. The comment is the
part worth keeping in front of whoever builds this — *"a gated save can supersede a legacy note, so
both are cleared"* is true of the two COLLECTIONS and reads as true of the RECORD, which is how a
defect survives review: the sentence describes a thing the code does not do, and it reads as
documentation of the thing it fails to do.

**ALL THREE CLAIMS ARE `contractual`, and none of them descends.** Classified by the acceptor rather
than the author, which is the disinterested read rather than an author grading their own work — no
blind subagent was spawned for it and that is stated rather than implied. Each addresses a live
namespace: `Autobot.Test.gateNoteShelves` reports both shelf counts, `shelfOf` answers whether a file
still resolves by id, `listNotes` answers whether it still counts, and `concepts.lookup` answers what
the concept points at. There is a door for every sentence, so the strictest tier is the correct one
and the only reason to go lower would be that a spec is inconvenient.

### The residue question, answered — it belongs with the fix and the answer is none

The gap's own first unchecked item. Measured read-only over the real store, 1042 files: **exactly one
record anywhere names a `supersedes`, and the id it names has no file on disk.** So there is no
accumulated residue for the fix to sweep, and the migration half of this work does not exist.

**The limit of that measurement, stated because the number invites over-reading.** `writeNote`
persists `supersedes` as a front-matter line (`context.cjs:184`), so the scan was not blind — it
could see what it was looking for. What it cannot say is WHY that one superseded file is gone: a later
`forget`, or an id that never named a file, are both consistent with disk. And the one real case is a
`system` NOTE while the measured defect is on the OBSERVATION shelf, which this gap's own carve-out
already holds apart. **None of that weakens the finding** — the measurement through the real doors is
the evidence, and this count only sizes the cleanup. It is not a second opinion on whether the defect
is real.

### Design — what the fix touches

1. **Delete the superseded record, through the existing door.** `deleteNote` already removes a file
   and its vector; the supersede branch should call it rather than reaching for the two collections
   directly. One door for removal means the next person who adds a shelf cannot forget one.
2. **Take the id out of `observations[]`.** `concepts.observe` adds; the supersede path needs the
   matching removal, so the count on the concept and the count on the shelf agree. That agreement IS
   claim two and is what a spec asserts.
3. **The carve-out is a CONDITION on step 1, not a flag on the caller.** A superseded LEGACY note is
   kept; a superseded OBSERVATION is deleted. The shelf the record is on decides it, because a caller
   that has to pass the right flag is a caller that will pass the wrong one.

### Built in the same sitting — the reason to wait evaporated while the acceptance was being written

This section first said the build was deferred because step 3's carve-out is defined by sunset
machinery that was uncommitted in this working tree — `SUNSET_STAMP`, `sunsetAt()` and
`legacySilenced()`, held for a clean gate run before push. That was true when it was written and
false twenty minutes later: the push landed at `f4d78db`, so the carve-out had its definition and
deferring any longer would have been stopping for a review nobody asked for. Recorded rather than
quietly deleted, because the reasoning was right at the time and is the right reasoning next time.

**THE PROOF CAUGHT TWO OF ITS OWN BUGS BEFORE IT CAUGHT ANYTHING ELSE, and one was false-green.** The
first fixture guarded on `ctx.shelfOf` — which is not exported — so "the superseded id no longer
resolves to any shelf" passed because the function was undefined rather than because the file had
gone. It also planted the legacy note in a directory it had guessed rather than read off `place()`,
so the carve-out half was testing nothing. Both rewritten to assert on DISK against the real layout
(`ROOT/agents/<slot>` and `ROOT/observations/agents/<slot>`). A proof that passes for the wrong reason
is worse than a red one, and this one would have shipped claim three unproven while reading green.

## Resolved 2026-12-24 (autobot)

Thirteen checks, all three claims, driven through `remember()` in a redirected HOME so the note
shelves, the concept registry and the vector root all land in scratch by one mechanism — the fixture
refuses to run when `HOME` is not redirected. Neighbours hold: context 177, concepts 60,
context-gate 17, loop-context 11, pointer-checker 23, geometry 18, chunk-by-concept 75.

**No migration, and that was measured rather than assumed** — the real store's 1042 files hold
exactly one record naming a `supersedes`, and the id it names has no file.
