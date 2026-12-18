# A countersignature can never be renewed or withdrawn — an agent signs once, forever

<gap id="G-15"/>

An agent that has countersigned a claim is stuck with that signature. It cannot refresh it, it
cannot stand down from it, and nothing anywhere records that the thing it signed has since moved.

`electron/agents/sessions.cjs` (`markBlock`, the countersign branch):

```js
const signers = listOf(prior.by);
const me = by || "agent";
if (prior.state === want && signers.length) {
  if (signers.includes(me))
    return { ok: true, changed: false, marked: "claim", state: want, already: `${me} already signs this mark` };
  …
```

`ok: true`, nothing written, `at=` untouched. And there is no unsign verb on the agent face at all
— the window can step off a filled badge (the claim row's own suite asserts it), the agent door
cannot.

## Why that is worse than "a signature has no freshness"

Measured 2026-11-09 on RFC-078. `manager` countersigned c49 at `at=1794217900247`. Four hours later
c64 landed in the same door — a gone-document escape that returns *before* c49's refusal — and
c49's sentence had to be narrowed, because as written it was false. The reviewer found it. Then:

- The **author** correctly refused to touch another agent's badge, which is the right instinct: an
  author deleting a reviewer's signature to tidy an edit is the worst available version of it.
- The **reviewer** could not re-sign the narrowed sentence, could not withdraw from the old one,
  and could not refresh the stamp.

So a stale signature stands on a sentence that changed under it, and **neither party can correct
the record from where they stand.** That is not a freshness problem, it is an absence of remedy.

## What the design has to decide, which is why this is a gap and not a patch

- Does re-signing refresh `at=`, or is a signature a point in time that a second signature replaces?
- Does standing down leave a trace, or vanish? A reviewer who looked and walked away is not the
  same as one who never looked, and `reviewers=` minus `by=` already renders as an open obligation.
- Does a claim whose STATEMENT changes invalidate standing signatures automatically? `by=` already
  stashes on a state flip (`metBy=`/`unmetBy=`); a label edit moves nothing, which is how this one
  survived.
- Is there an authority question? Withdrawing another agent's signature must stay impossible; a
  reviewer withdrawing its own is a different act and probably fine.

## It freezes the NOTE too, and the note is the half that travels — measured 2026-12-18

work-manager brought this at the wire rather than as a theory, and it widens the gap rather than
sitting beside it: the frozen thing is not only the signature, it is `note=`.

**The instance.** BUApp re-marked `c-a-game-survives-a-deleted-player` on RFC-54 with a full fresh
note at 12:31. The door answered *"BUApp already signs this mark — the signature was left alone —
your account was written as a review child of the claim."* The claim is `kind=experiential`, so
shown evidence IS its proof; its note read *"Device walk with his eye: pending the walkthrough"*
while **four photographs of that walk sat in the claim's own fold**, committed at 12:29. The document
UNDER-claimed its own evidence — the opposite direction from the failure everyone watches for, and
worse for being invisible, because nothing judges a note for being too pessimistic.

**Why the note matters more than the signature here.** `note=` is the half that TRAVELS: the registry
row and the claims bar surface it, so a reader who never opens the document gets the note and nothing
else. A stale signature is a question about freshness; a stale note is a false statement on every
surface that summarises the claim.

**And the proof that the door's absence is the cost, not the author's care.** The note was eventually
repaired — BUApp `006bea5` — **with `at=` unmoved**. No door in `markBlock` writes a note without
moving `at=`, so that line was hand-edited: the one thing the one-writer rule exists to prevent,
reached for precisely because the door refused. *A missing door does not stop the write, it relocates
it somewhere nothing checks.* That is the sharpest argument in this gap and it was not here before.

### Half of it was not a design question at all, and is now closed

<decision label="The SOLE signer refreshes its own note; several signers stays G-15's open question" id="d-sole-signer-owns-its-note" state="decided" by="autobot" at="1797616400000">
The rule this branch enforces is that a countersign never rewrites THE STANDING NOTE, because that
note is **somebody else's** statement of what they saw. With exactly one signer there is no somebody
else — the note is the caller's own account, and refusing to refresh it left an author who learns
more about their own claim with no door at all. Filing that update as a `review` child is worse than
nothing: the reviewer's slot was built for a SECOND reader, so it records that a second mind looked
when none did.

So a re-mark by the ONLY signer, carrying a note, now refreshes `note=` and `at=` and leaves the
signature standing. `at=` moving is not a new rule — the flip branch already moves `note=` and `at=`
together, for the same reason: the account changed, so the stamp on the account changes. It does NOT
answer this gap's question about whether a COUNTERSIGN refreshes `at=`, where the signature's moment
belongs to a decision that did not change.

**Several signers is deliberately untouched and remains open.** With two names in `by=`, nothing in
the document says whose account `note=` is — `by=` ordering cannot settle it, because a flip appends
the flipper last while writing a fresh note, so the first name is not reliably the note's author.
Refreshing it could overwrite the other signer's words, which is the harm the original rule exists to
prevent. Closing that half needs either a recorded note-author (`noteBy=`) or a ruling that any
signer may refresh — a grammar addition or an authority call, and both belong in this gap's design
rather than in a patch.
</decision>

Landed in `electron/agents/sessions.cjs` (the countersign branch) with the tool reporting
`refreshed`, and pinned in `tests/markdown-announce.js` — including the co-signer case asserted as
STILL FROZEN, so a future change to that branch is a decision and not a slip.

**What is still open here**, unchanged: refreshing or withdrawing a signature, whether standing down
leaves a trace, whether a label edit invalidates signatures that stood on the old wording, and the
multi-signer note question above.

## Filed HERE, and the leaf cannot do that job

It was first written into systemview's `gaps/` with `project=autobot` on the leaf, which looked
like a routing instruction and routed nothing: `registry({kind:"gap"})` listed it *in
systemview-test*, because `electron/markdown/registry.cjs` computes `project` from the longest
project root containing the FILE and never parses it off the leaf. `project=` is not in the
persisted field list at all, so an un-whitelisted attribute was silently absent rather than
refused — and the agent that owns the fix could not have found it by asking. Caught by manager.

**For a gap, the folder IS the routing**, and that is the one thing a leaf cannot override.

## What would close it

At minimum a door an agent can call for its own name only — refresh or withdraw, never somebody
else's — and a decision about whether a label edit should stash the signatures that stood on the
old wording. The flip path already has that machinery (`metBy=`/`unmetBy=`) and only the state
transition reaches it today.

**And this is the second thing in one night that nothing derives.** The first: a claim falsified by
a later claim in the same walk, where both pass their own checks (see the board card on the
cross-claim observable). This one: a signature falsified by an edit to the sentence it signed. Both
need a reader holding two things at once, and neither has a judge.
