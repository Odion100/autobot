# RFC-094 — The concept space is read as findings, not as hits

<rfc id="RFC-094" arc="ARC-003-O-geometry-instrument"/>

<claims/>

**Terms**

- **`finding`** — a structured statement about the concept SET, as opposed to an answer to a question
- **`convergence`** — two concepts returning near-identical scores against one query
- **`duplicate suspect`** — a same-scope convergence with nothing declaring it intentional
- **`declared distinct`** — a convergence whose two concepts carry an explicit relation between them
- **`converging boundary`** — a query landing between concepts with closing scores: a boundary badly drawn
- **`coverage miss`** — prose answering a question while no concept claims its span
- **`the reading table`** — the three interpretations of a cross-scope convergence: homonym · edge wanted · misfiled

## The objective

From `ARC-003-O-geometry-instrument`:

- The state of the concept set is something a program can act on, rather than something a person
  notices.
- A convergence is reported with enough context to be read correctly, and never as an instruction.
- Finding is free; deciding stays owned.
- Curation emerges from ordinary use rather than from a scheduled pass.

## The problem, as what it costs now

**Curation is a pass somebody has to remember to run, and the passes do not find it.** Three
consecutive `context-maintenance` runs over this store found **not one** status note to prune — so
the thing the pass is best at is finding nothing, while `owb8` and `3lal` carried one rule in two
wordings for forty days and were merged only when a human-run pass happened to notice. The pass has
no numerator: it re-derives similarity by reading notes, which is the one job the embedding space is
already better at.

**And the space it would read is measuring the wrong thing.** Similarity today runs over
documentation chunks — long, heterogeneous, cut at `MAX_CHARS = 2200` or at a heading, by cuts
nobody sees. Two chunks scoring alike means the chunker cut twice near one subject. The reading
*"this concept is written twice"* requires that the things compared ARE concepts, which is why this
objective waits on the store rather than on better arithmetic.

**The sharp diagnosis is not as sharp as the reading table says.** `o14` rules that same-scope
convergence is the sharp case — duplicate suspect or bad boundary — and cross-scope convergence is
the ambiguous one. The proving ground has already produced a counterexample, in the reference
ontology being authored right now: `concept:node-client` and `concept:browser-client` are **same
scope**, share a name stem and an entire API surface, and are genuinely two concepts — *"parallel
files, not a shared core — a fix in one is not a fix"* (RFC-096 §6). A detector built to the table as
written reports the single most carefully-drawn pair in the reference ontology as a duplicate. The
first finding the instrument ever emits would be a false positive against the standard.

## Design

### Findings, not hits

`electron/agents/geometry.cjs` — a read-only module over the concept store (RFC-091), emitting
structured findings:

```js
{ kind: "duplicate-suspect", scope: "project:systemlynx",
  concepts: [{ id, scope, label }, { id, scope, label }], score: 0.91 }
```

Every finding carries its `scope`, because the reading is scope-relative and a finding that does not
say where it lives cannot be read at all.

| kind | what produced it |
|---|---|
| `duplicate-suspect` | same-scope convergence above `DUPLICATE_AT`, with no relation declared between the two |
| `declared-distinct` | the same convergence, WITH a relation between them — reported, never flagged |
| `converging-boundary` | a query whose top two concepts sit within `BOUNDARY_GAP` of each other |
| `cross-scope-convergence` | two scopes, carrying the reading table and no verdict |
| `coverage-miss` | a chunk answered and no concept claims its span |

`DUPLICATE_AT` and `BOUNDARY_GAP` are declared constants, set from the set's real shape in slice 2 and
not guessed at here.

### An explicit relation is the author's statement that a convergence is intentional

This is the answer to the mirror-pair problem, and it uses data already in the store rather than new
authoring: two concepts that converge AND carry a relation between them have been held apart on
purpose by somebody who knew they were close. `node-client` and `browser-client` carry
`mirrors` with *"a fix in one is not a fix"* — which is precisely the sentence a duplicate would not
have.

So the rule: **a declared relation between converging concepts downgrades the finding from
`duplicate-suspect` to `declared-distinct`.** The pair is still reported — a reader who wants to see
what sits close together still sees it — but it does not arrive as a thing to fix.

This also gives the author a way to answer the instrument that is not a suppression flag: the
remedy for a false positive is to write the edge that says what the distinction IS, which is work the
ontology wanted anyway.

### Cross-scope stays a reading, never a verdict

A cross-scope convergence is emitted with the three interpretations attached — homonym (leave both),
edge wanted (one concept defined twice, which is where `o13`'s reference-don't-redefine rule gets
enforced), misfiled (a project concept that was always a system concept) — and no `suggested` field.
A merge instruction is what makes an instrument into a tool that eventually gets ignored.

Embedding runs on the body and never the name (RFC-091), so homonyms with well-written bodies
separate in the space even where their names collide. A scope whose concepts keep colliding with
other scopes' is a scope whose definitions are not earning their names, and that is a reading about
the scope rather than about either concept.

### No write path, proven by execution

`geometry.cjs` imports the store's read surface and nothing else. The proof is not a grep: the test
constructs a store double whose every mutating method throws, runs the whole instrument across a
populated fixture, and asserts it completes and emits findings. A write path cannot hide from that,
and no future edit can quietly add one without turning the suite red.

### `context-maintenance` consumes it rather than re-deriving it

The pass reads findings instead of reading notes for similarity — `duplicate-suspect` becomes its
reconcile candidates, `cross-scope-convergence` becomes the reading table it walks, `coverage-miss`
becomes the coverage question it currently has no way to ask. The pass keeps the deciding; it stops
doing the measuring.

### Files

| | |
|---|---|
| `electron/agents/geometry.cjs` | new — the findings, read-only |
| `electron/agents/concepts.cjs` | the `converging` reading grows the relation-aware classification (RFC-091) |
| `tests/geometry.js` | the no-write proof, the mirror-pair case, the planted duplicate |

## Slices, in order

1. **Findings from a search already being run** — `duplicate-suspect`, `declared-distinct` and
   `cross-scope-convergence` off the `converging` reading RFC-091 already emits. No new search path;
   the instrument is the classification.
2. **The thresholds, set from the real set** — once the system tier of the reference ontology exists
   (RFC-096 slice 1, ~7 concepts), `DUPLICATE_AT` and `BOUNDARY_GAP` are set from what the space
   actually looks like, with the four declared pairs below and a planted duplicate on opposite sides
   of the line. `server-module` / `client-module` is what sets the ceiling: bodies that converge
   almost perfectly and are correctly distinct put a hard upper bound on how high `DUPLICATE_AT` can
   usefully sit.
3. **`converging-boundary` and `coverage-miss`** — both need a query stream to read, so they come
   after the read path answers concept-first (RFC-092 slice 4).
4. **`context-maintenance` consumes the output** — last, because a pass rewritten to read findings
   before findings exist is a pass that reads nothing.

**The proof fixtures are real, not planted — FOUR declared pairs, from RFC-096 §7.** The reference
ontology's own pass turned up four same-scope converging pairs that are each correctly two concepts,
and between them they exercise more of this instrument than a planted set would:

| pair | declared edge | what it proves |
|---|---|---|
| `node-client` / `browser-client` | `mirrors` | the base case — `declared-distinct`, never `duplicate-suspect` |
| `server-module` / `client-module` | `proxied-by` | the hardest case: near-identical method names BY DESIGN, so the bodies converge almost perfectly and the distinction lives in one clause |
| `client` / `http-client` | `uses` | that embedding runs on the BODY and not the name — a shared stem over two unrelated jobs must NOT converge at all |
| `dispatcher` / `socket-dispatcher` | `has-part` | a shared stem across two layers, both real files |

`client` / `http-client` is the sharpest of the four and it tests the opposite direction from the
others: if that pair ever returns as a convergence, the embedding is reading names, and
`DUPLICATE_AT` is measuring the wrong thing entirely. Beside these, a planted same-scope pair with no
relation between them must come back `duplicate-suspect`, and a cross-scope homonym with distinct
bodies must carry the reading table and no verdict.

## What this does NOT add

No concept store, vector space or `concepts` verb (`O-concept-store`, RFC-091). No write gate or echo
(`O-write-gate`, RFC-092) — though the echo is this same reading at save grain, and nothing here
duplicates it. No cutting, indexing or pointer checking (`O-chunk-by-concept`, RFC-093); the checker
owns whether an address RESOLVES and this owns nothing about resolution. No judgement of whether
prose is still TRUE — that is `doc-maintenance`'s, and an instrument reading the space cannot see
content age. No merging, no auto-scoping, no write of any kind. No rewrite of `context-maintenance`
beyond consuming findings.

<approval ask="Approve RFC-094 — the concept space is read as findings, not as hits?">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is **§An explicit relation is the author's statement**. It makes a
finding's severity depend on authoring, which means a legitimate near-twin pair whose author never
wrote the edge is reported as a duplicate suspect indefinitely, and a reader who learns that writing
any relation quiets the instrument has learned something true and unhelpful. The alternative is to
report every same-scope convergence identically and let the consumer decide — which keeps the
instrument dumber and puts the mirror-pair false positive in front of a human every pass.

I have taken the first because the remedy it rewards is the edge the ontology wanted anyway. But it
is a rule about authors rather than about geometry, inside an instrument whose whole claim is that it
measures.

Second, and it reaches the arc rather than this RFC: `o14`'s reading table says same-scope
convergence is the SHARP diagnosis, and RFC-096 §6 is a same-scope converging pair that is correctly
two concepts. The table needs the qualification or the first finding ever emitted is a false positive
against the reference ontology. I am raising that to the carrier rather than quietly building around
it.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-094?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

<approval ask="Is RFC-094 in shape to be read — the document, not the design?">
The work manager's press, and it is on the DOCUMENT: the leaf and its attributes, the glance, the
Terms block, and the ABSENCES — no provenance stamps, no narration, no change log.

Nothing here is a judgement about the design or about the claims; those are the two blocks above.
Pressable from the moment this file exists, so it never sits in series behind either of them.
</approval>
