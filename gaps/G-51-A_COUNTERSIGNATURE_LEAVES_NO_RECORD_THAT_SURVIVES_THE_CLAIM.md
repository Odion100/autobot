# G-51 — a countersignature leaves no record that survives the claim it was written onto

<gap id="G-51" by="systemview-test" subscribe="systemview-test"/>

A countersignature exists ONLY as attributes on the claim line it is written into — `by=…|<signer>
reviewers=<signer> state=met at=<ms>`. There is no record of the review anywhere else. So when the
claim line is edited past recognition or deleted outright — by an ordinary, legitimate document edit
— the signature vanishes with it: the reviewer is never told, and neither party can afterward show
that a review happened or what it covered. A review is a fact about an EVENT (a named agent checked
a specific statement at a time); storing it only as mutable attributes on the thing reviewed means
any later unrelated edit silently erases the event.

**Measured — verified at the commits, not inferred (manager-a8, found 2026-12-06, 27 days late and
by accident).** RFC-078 at `1f52c6c5` carried 62 claims and **nine** `by=systemview-test|manager`
countersignatures — c42, c46, c49, c51, c53, c54, c59, c62 among them, each `reviewers=manager
state=met`. His decision `d644f489` (*"we don't need any automated judge anymore"*) cut the document
to 14 claims — legitimate, and his — and the nine signatures went with the claims they sat on. Both
commits on 2026-11-09: the signatures were given and destroyed the same day. It surfaced only
because the rename made her grep for her own name, at which point her account report "lied" — it
asserted countersignatures RFC-078's surviving claim ids no longer contain. The report hadn't lied;
the evidence had moved out from under it.

## The boundary with G-15 — sibling, not the same

G-15 is the VERB gap: an agent cannot refresh or withdraw a signature when the claim's STATEMENT
changes under it, so a stale signature stands on a reworded sentence. Its remedy is a refresh/
withdraw door, and its open questions stop explicitly at "a label edit moves nothing" — deletion is
out of its scope.

This is the RECORD gap: even with a perfect refresh/withdraw door, a DELETED claim leaves nothing to
refresh and no trace the review ever occurred. The remedy is a durable record of the signature event
that outlives the claim line. Neither remedy gives you the other. Shared root — a signature is stored
only as mutable claim-line state — two distinct missing things.

## What a fix must achieve (outcomes, not mechanism)

- After a claim carrying a countersignature is edited or deleted, the fact that a named agent
  reviewed a specific statement at a specific time is still recoverable — the review event is not
  destroyed by an edit to the thing it reviewed.
- An account (a report) can cite that durable record rather than a claim id that a later edit may
  remove, so "I countersigned X" stays provable.

## Open — design questions, not asserted requirements

- Is the signer NOTIFIED when a claim they signed is edited or deleted? (This is the one that reads
  as inventing an obligation nobody agreed to — pose it, do not assume it.)
- Where does the durable record live — an append-only signature ledger, a stash on the document like
  `metBy=`/`unmetBy=` already does on a state flip, or the git history treated as the record of
  record?
- Does a durable record change G-15's answers, or stay orthogonal to them?

## Where it lives

`electron/agents/sessions.cjs` (`markBlock`, the countersign branch — the same code G-15 cites) is
where a signature is written and where a durable record would have to be emitted. The evidence of the
defect is immutable at commit `1f52c6c5` (nine signatures present) vs `d644f489` (gone).
