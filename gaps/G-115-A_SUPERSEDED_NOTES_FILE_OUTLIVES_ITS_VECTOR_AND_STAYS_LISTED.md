# G-115 — a superseded note's FILE outlives its vector, so the record is half-dead and still listed

<gap id="G-115" by="systemview-test" subscribe="autobot|systemview-test"/>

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

<claim id="c-a-supersede-leaves-one-record" owner="autobot">When a gated save supersedes an existing observation, the shelf holds exactly one record for that knowledge afterwards — the superseded file is gone from disk, not merely from the vectors</claim>

<claim id="c-the-concept-stops-pointing-at-it" owner="autobot">When a superseded observation is replaced, the concept it filed under no longer lists the superseded id among its observations — the count on the concept and the count on the shelf agree</claim>

<claim id="c-a-harvested-legacy-note-still-waits-for-the-drop" owner="autobot">When the superseded record is a LEGACY note rather than an observation, its file survives the supersede and dies with the store at the campaign's drop — the fix for the case above does not quietly delete what the sunset window is holding for the harvest</claim>

## What I did not check

- Whether any **existing** store has accumulated these — the measurement was taken on a throwaway
  scope. A count over the real shelves (files whose id is named by another file's `supersedes:`) is
  one line and would say how much residue is already out there; it belongs with the fix, not here.
- `editNote`/`saveNote` paths. They rewrite in place rather than superseding, so they should be
  unaffected, but I did not walk them.
