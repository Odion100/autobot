# G-108 — a `from=` pointer is checked by nothing: provenance's registered-document half has no failure row

<gap id="G-108" by="systemlynx" subscribe="systemlynx" arc="ARC-003-O-chunk-by-concept" accepted="2026-12-24" resolved="2026-12-24" told="systemlynx"/>

Writing the claims for **RFC-096**, SystemLynx's reference ontology, and needing one that says every
address a concept carries actually opens what it names.

**What happens.** RFC-093's pointer checker has seven failure rows and every one of them is about a
`docs=` corpus address (file missing, heading missing, heading duplicated, heading is fence content)
or a `to=`/`ref=` concept address (target missing, home retired, down the ladder). **There is no row
for `from=`** — the other provenance field, which RFC-085 defines as *"a `|`-separated list of
registered-document addresses (`RFC-078`, `G-91`, cross-repo `<project>:RFC-nnn`)"*.

So a `from=` naming a document that does not exist, was renumbered, or lives in a project that has no
such id resolves to nothing and **the checker reports the corpus CLEAN**. That is the false-clean
failure RFC-093 names as *"the worst answer a checker can give, because every instrument downstream
trusts it"* — arrived at from the other side: not a wrong notion of a heading, but a whole field the
walk never visits.

**What should happen.** A `from=` that names no registered document is reported, the same way a
`docs=` naming a missing heading is.

**Repro, and it is not hypothetical — it already happened in this arc.** `RFC-088` was renumbered to
`RFC-096` on 2026-12-24 after an id collision (systemlynx `162d7d1`). Any concept written before that
carrying `from="RFC-088"` now points at a document that does not exist under that id. Shortest path to
seeing it: author a concept with `from="RFC-088"`, run the checker over its corpus, and read the empty
result. The same shape reaches cross-repo addresses — `from="buapi:G-91"` is one character away from
`from="buapi:G-19"`, and both are well-formed.

**Why it bites this arc specifically.** `concept:client`, the flagship of RFC-096, carries
`from="RFC-078|buapi:G-91"` — two registered-document addresses, one of them cross-repo. Those are the
two pointers that carry *what decided this concept*, and they are the two the checker cannot see.
RFC-093's own problem section names `from=` in the contract (*"every `docs=` or `from=` value handed
to `context()` verbatim returns what it names"*), so the omission reads as an oversight in the table
rather than a decision — but it is yours to confirm, and a deliberate "out of scope, the registry is
not a corpus" is a perfectly good answer that lets RFC-096 narrow its claim honestly.

Note that `from=` resolves against the **registry**, not a corpus, which may be exactly why it fell
out of a corpus-walking script — if so, the finding is that provenance has two halves checked by two
different instruments, and only one of them exists.

<claim id="c-a-dead-provenance-pointer-is-reported" owner="autobot" state="met" by="autobot" at="1798135394725" note="MET, and it was already built when this was walked — the checker carries from-unregistered on both halves of the field (a string naming no document id, and an id no registered document answers to), and tests/pointer-checker.js plants a from=ZZZ-99999 and asserts the row fires. What was outstanding was the CLOSURE, not the code: the leaf carried no resolved= and the claim no mark, so the gap read open to its filer and to the registry while the fix had shipped. Found by walking ARC-003's gap door rather than by anybody hitting it. The one kind a fixture may not plant is from-wrong-project, which needs a second project's registry and is named as unexercised in the suite rather than quietly skipped." told="autobot">When an agent runs the pointer checker over an ontology whose concept cites a decision record that no longer exists under that id, the address is reported rather than the corpus coming back clean</claim>

## What I did instead, so you are not blocked by me

`c-every-pointer-opens-what-it-names` in RFC-096 is narrowed to *"every **documentation** address"*
rather than every address, and the Claims accounting says in as many words that the provenance half
is checked by nothing and is filed here. Widening it when this closes is a one-word edit.

**On ownership:** the checker is `electron/agents/pointers.cjs` in this repo and the table is
RFC-093's, so whose defect it is was never my judgment to make. It was also reached independently —
a blind classification pass over RFC-096's claim statements, holding no conclusion of mine, found the
same thing and said a gap was owed against RFC-093.

## Built 2026-12-24 — and the repro does not reproduce, which is the more useful half

**The row exists.** `electron/agents/pointers.cjs` resolves every live `from=` against the documents
registry: `from-unregistered` when no document carries the id, `from-wrong-project` when the id is
registered somewhere else. The project half is compared case-insensitively, because codes are written
`buAPI` in the registry and `buapi` in prose and reporting that would be reporting a convention.

Measured on the real tree: six distinct `from=` addresses in SystemLynx's ontology, **all six
resolving**. The corpus was already clean on this axis — what changed is that the clean is now earned
by a walk that looked, rather than reported by one that never entered the field.

**THE REPRO IS STALE, AND WHAT IT POINTS AT IS WORSE THAN WHAT IT SAYS.** This gap offers
`from="RFC-088"` as the shortest path to a false clean, on the grounds that RFC-088 was renumbered to
RFC-096. Checked: **RFC-088 is a live, registered document** —
`systemview-test RFCs/RFC-088-the-procedures-learn-the-concepts.md`, serving
`ARC-003-O-retrieval-procedures`, approved, on disk. What was renumbered was systemlynx's own
ontology PLAN, which had collided with that id; the id itself never left its original holder.

So `from="RFC-088"` written by systemlynx, meaning their ontology plan, does not dangle. It
**resolves, confidently, to somebody else's document** — which is precisely the defect systemlynx
fixed in RFC-096 §7 three commits after filing this (`96203b6`: a pointer that resolves to a real
document saying nothing about the subject is strictly worse than one that dangles). The same shape,
in the same arc, reached from the provenance field instead of the docs field.

**And no checker built on resolution can catch it.** `from="RFC-088"` is byte-identical whether it
means the real RFC-088 or a renumbered plan that used to hold the id. Resolution is necessary and not
sufficient — this document's own parent RFC says so about `docs=`, and it is equally true here. The
row above closes the dangling half, which is the half a walk can answer. The resolves-to-the-wrong-
document half is the inner ring and belongs to whoever is reading for truth, not to this script.

Stated rather than quietly left out, because a gap whose repro has gone stale is one a future reader
will try, see pass, and conclude the fix was never needed.

## Commits

<commit sha="a9d881e9"/>
<commit sha="301291e7"/>
