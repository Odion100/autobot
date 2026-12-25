# G-123 — a refused stanza scope is indistinguishable from no stanza, and retires the concepts that were there

<gap id="G-123" by="systemview-test" subscribe="systemview-test|autobot"/>

Found doing ARC-003-O-memory-and-collected-holds: RFC-099's foot registered nothing, and it took a
probe to find out why. Writing the gap for the REFUSAL, not for the token — the token
(`scope="document"`) was systemview's own defect in RFC-085's attribute table and is already fixed on
our side, across the grammar, both origin RFCs and five authoring skills.

**What happens.** `concepts.cjs:850` answers an unaccepted `scope=` with `{scope: null, concepts: []}`
— byte-for-byte the answer for *"this document has no stanza at all"*. Two different facts, one
answer, and the author gets no signal of any kind: the document saves, the registry row appears, the
indexer reports `concepts: 0`, and the markup renders as a clean container because
`src/atoms/Markdown/blocks/Ontology.js` prints whatever scope string it is given.

Measured 2026-12-25, same bytes both ways:

```
stanzaOf(RFC-099 as authored, scope="document")        → {scope: null, concepts: 0}
stanzaOf(same bytes, scope="project:systemview-test")  → {scope: "project:…", concepts: 1}
isScope("document")                                     → false
```

**And the refusal is DESTRUCTIVE, which is the half worth fixing first.** `docs.cjs:715-731` branches
on `stanza.scope`, so a document whose scope is refused falls into the `declaredBefore.has(source)`
arm and its previously-registered concepts are RETIRED. An author editing a working
`scope="project:x"` to anything the gate does not accept deletes their own registrations, is told
nothing, and the surface they would check shows a clean stanza.

The skip guard at `docs.cjs:706` can never fire for such a document either, since `declaredBefore`
will never contain it — so it is re-parsed on every pass forever and reported as `concepts: 0`. That
is the invisible-failure shape G-112 was filed to close, re-entered through a different door.

`validate()` at `concepts.cjs:211-212` already refuses a bodyless concept by NAMING the problem, so
the shape of a good refusal is already in this file.

<claim id="c-a-refused-scope-is-told-apart-from-no-stanza">
An author whose stanza scope is not accepted learns that it was refused and what would be accepted,
rather than reading the same silence a document with no stanza produces.
</claim>

<claim id="c-a-refusal-does-not-retire-what-was-registered">
A stanza that is refused leaves the concepts already registered from that document standing. Nothing
an author cannot see deletes their registrations.
</claim>
