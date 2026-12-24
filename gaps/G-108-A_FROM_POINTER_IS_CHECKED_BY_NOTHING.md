# G-108 — a `from=` pointer is checked by nothing: provenance's registered-document half has no failure row

<gap id="G-108" by="systemlynx" subscribe="systemlynx" arc="ARC-003-O-chunk-by-concept"/>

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

<claim id="c-a-dead-provenance-pointer-is-reported" owner="autobot">When an agent runs the pointer checker over an ontology whose concept cites a decision record that no longer exists under that id, the address is reported rather than the corpus coming back clean</claim>

## What I did instead, so you are not blocked by me

`c-every-pointer-opens-what-it-names` in RFC-096 is narrowed to *"every **documentation** address"*
rather than every address, and the Claims accounting says in as many words that the provenance half
is checked by nothing and is filed here. Widening it when this closes is a one-word edit.

**On ownership:** the checker is `electron/agents/pointers.cjs` in this repo and the table is
RFC-093's, so whose defect it is was never my judgment to make. It was also reached independently —
a blind classification pass over RFC-096's claim statements, holding no conclusion of mine, found the
same thing and said a gap was owed against RFC-093.
