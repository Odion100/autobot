# RFC-093 — Indexing cuts by concept, and registering is the same motion

<rfc id="RFC-093" arc="ARC-003-O-chunk-by-concept"/>

<claims/>

**Terms**

- **`stanza`** — an `<ontology>` block at the foot of an ordinary document, naming what it is about
- **`span`** — the prose a concept owns: the UNION of the heading sections its `docs=` names, each ending at the next heading of same-or-higher depth (G-105)
- **`cut`** — where the indexer ends one chunk and starts the next
- **`part`** — one piece of a section too long to index whole, split at a paragraph edge
- **`concept-complete`** — delivered as the whole span, with no subject ending mid-sentence
- **`de-registering`** — a document leaving the registry taking its concepts out of the store with it
- **`the pointer checker`** — a script, no intelligence, reporting every address that fails to resolve
- **`the outer ring`** — whether a pointer RESOLVES. **The inner ring** — whether what it resolves to is still TRUE

## The objective

From `ARC-003-O-chunk-by-concept`:

- Prose retrieved through a concept arrives as the whole subject, not as a slice of one.
- Publishing a concept is the same act as publishing the document that defines it — there is no
  second step to forget.
- Nothing answers from a home that no longer exists.
- Editing prose under a pointed heading does not break the pointer.
- An address that leads nowhere is found by something that runs, rather than by the reader who
  followed it.
- No document is ever refused for lacking a stanza, and the world converges anyway.

## The problem, as what it costs now

**A dead home keeps answering, and it answers first.** A hand-deleted note's vector entry outranked
the fresh chapter that replaced it, **0.84 to 0.77**. The doctrine against this already exists one
layer over, in the corpus indexer: `replaceWhere` is used instead of `upsert` because *"a file that
LOST a section leaves orphan chunks behind otherwise, and an orphan chunk is the worst kind — it
reads as current and describes something deleted"* (`docs.cjs:522`). Files are covered. Nothing ties
a CONCEPT's life to its source's life, because concepts have had no life to tie.

**Chunks are cut where a chunker guessed, not where a subject ends.** `chunkMarkdown` cuts on
headings and splits anything over `MAX_CHARS = 2200` at paragraph edges (`docs.cjs:35`, `:96`). The
cuts are invisible — which is the only reason `docsPlan` exists — and a reader asking about a subject
that spans two sibling sections gets whichever half ranked, with no signal that the other half
existed. G-105 recorded the same shape from the authoring side: one `docs=` named one sibling section
and *"the other half is silently outside the span."*

**Nothing checks that an address still leads anywhere.** The grammar's whole contract is that a
`docs=` or `from=` value handed to `context()` verbatim returns what it names. Today every such
address in the planning artifacts is unverified prose. A `corpus:` address can fail three ways — the
file is gone, the file resolves and the heading does not, the heading was renamed by the edit that
improved it — and all three fail the same way: silently, at the moment a reader needs it, to the
reader rather than to the author.

## Design

### Cuts align to spans; `MAX_CHARS` still applies inside one

Where a document carries a stanza, the cutter reads it first and aligns chunk boundaries to span
boundaries: no chunk straddles two concepts, and a span that unions two sibling sections is cut as one
region rather than as two independent ones.

**Inside a span, splitting is unchanged.** `MAX_CHARS` is an embedding-grain constraint, not a
cosmetic one — a 9,000-character chunk embeds to a blur and ranks for nothing. So a long span still
splits at paragraph edges, and every part carries its concept:

```js
meta: { …, concept: "concept:<scope>:<id>", span: { part: n, of: m } }
```

**Concept-completeness is therefore a DELIVERY property, not a storage one.** Retrieval through a
concept selects every chunk carrying that concept, orders them by `span.part`, and returns them
joined — the whole subject, assembled at read time from parts sized for the index. This is `o13`'s
inversion doing exactly what it promised: the concept body is what embeds and is searched (RFC-091);
the chunks are POINTED AT, so their individual rank quality is not what this path rests on.

Removing the stanza reverts the file to heading cuts, because the cutter has nothing to align to —
and the hash changes, so the file re-cuts on the next pass.

<claim id="c-a-concept-delivers-its-whole-span" owner="autobot" reviewers="systemview-test">When an agent retrieves through a concept, it gets the whole span back — the subject does not end mid-sentence, even where that span was stored in several parts</claim>
<claim id="c-removing-the-stanza-reverts-the-cuts" owner="autobot">When an author removes a document's stanza, the next index pass cuts that file by headings again</claim>

**Do these claims add up to the intent?** The intent is that prose retrieved through a concept
arrives as the whole subject rather than a slice of one.
`c-a-concept-delivers-its-whole-span` states it where it is observable — from the asker's side — and
its load-bearing clause is *"even where that span was stored in several parts"*, because that is the
case the design chose: concept-completeness as a delivery property, assembled at read time. A claim
without that clause would pass trivially on any span under `MAX_CHARS`, which is most of them, and
would say nothing about the decision the approval block named as most worth rejecting.

`c-removing-the-stanza-reverts-the-cuts` is the reverse direction, and it matters because a cutter
that cannot go back is a one-way migration dressed as a feature.

What is not here: the part-numbering or any statement about how many parts a span is stored in. That
is below the level this speaks at, and a reader checking it would be checking the chunker rather than
what anybody gets back.

### Indexing IS registering

The index pass parses the stanza and writes its concepts to the concept store in the same motion that
writes the chunks — the stanza is to the concept store what the leaf is to the documents registry.
There is no `conceptRegister` verb, and a grep for one finds nothing, which is the requirement: no
separate step exists for an agent to forget.

The existing pass already has the right shape to carry it (`docs.cjs:485`):

```js
const hash = hashOf(text);
if (known && known.hash === hash) { skipped += known.ids.length; continue; }   // unchanged: costs nothing
const chunks = chunkMarkdown(text, { maxChars });
await vectors.replaceWhere(collection, { source }, docs);                       // chunks
await concepts.replaceFrom(source, parsedStanza);                              // concepts, same motion
```

**Hash-incremental survives by construction**, for the reason already written beside the `sub` field:
*"the kind is declared by a leaf IN the file, so a kind that changes changes the hash too."* A stanza
is also in the file. An unchanged document costs nothing; a document whose stanza changed re-extracts
only itself.

`concepts.replaceFrom(source, …)` mirrors `replaceWhere`: the concepts a source declared are replaced
wholesale, never merged — a concept dropped from a stanza leaves the store, or it becomes the orphan
the comment above warns about, wearing a concept's authority.

<claim id="c-publishing-a-stanza-registers-its-concepts" owner="autobot" reviewers="systemview-test">When an author indexes a document carrying a stanza, its concepts are in the store afterwards, and there is no second step they could have forgotten because no separate registration door exists</claim>
<claim id="c-re-indexing-costs-only-what-changed" owner="autobot">When an author re-indexes after changing one document's stanza, only that document is re-cut and re-extracted; a corpus nothing changed in costs nothing at all</claim>

**Do these claims add up to the intent?** The intent is that publishing a concept is the same act as
publishing the document defining it — no second step to forget.
`c-publishing-a-stanza-registers-its-concepts` carries both halves on purpose: that indexing writes
the concepts, and that there is no other door. They are one guarantee asked twice, and separating
them would let a build satisfy the first while quietly adding a `conceptRegister` verb that
`O-stanza-practice`'s authors would then be expected to remember.

`c-re-indexing-costs-only-what-changed` protects the property that makes the whole thing affordable.
It names both the nothing-changed case and the one-file-changed case because the plausible wrong
build passes the first and fails the second — re-extracting every stanza on every pass while the
hash-skip still reports files skipped.

What is not here: the order of the two writes within the pass. Chunks before concepts or after is
not something anybody can observe, and a claim about it would be a claim about the code.

### Retiring is de-registering

Running backwards is the same loop. The pass already removes a vanished source's chunks:

```js
for (const [source, known] of before) {
  if (present.has(source)) continue;
  await vectors.replaceWhere(collection, { source }, []);
}
```

For a **registry-fed** corpus the file set IS the project's registry rows (`docs.cjs:254`), so a
document that retires leaves `present` and its chunks are already removed by this loop today. The
concept half joins it: `concepts.replaceFrom(source, [])`. One motion out, matching the one motion in.

An edge whose target concept's home has retired is not deleted — it becomes a **pointer-checker
finding**, because silently dropping an edge destroys the evidence that something pointed there.

<claim id="c-nothing-answers-from-a-retired-home" owner="autobot" reviewers="systemview-test">When a document leaves the registry, nobody searching reaches the concepts it declared afterwards</claim>
<claim id="c-a-dropped-concept-stops-answering" owner="autobot">When an author drops a concept from a document's stanza and re-indexes, that concept stops answering too</claim>
<claim id="c-an-orphaned-edge-is-reported-not-deleted" owner="autobot">When a concept's home retires while another concept still points at it, the agent running the checker is told about that edge rather than finding it quietly removed</claim>

**Do these claims add up to the intent?** The intent is that nothing answers from a home that no
longer exists, and the three claims cover the three ways a home can go: the document retires, the
stanza drops the concept, or the target of somebody else's edge goes while the edge remains.

The first two look like one claim and are not — they fail under different builds. A `replaceFrom`
that MERGES instead of replacing satisfies `c-nothing-answers-from-a-retired-home` (the retired
document's whole set goes) while failing `c-a-dropped-concept-stops-answering` (the dropped one
survives the merge). That is the measured failure this section exists for — a hand-deleted note's
vector entry outranking the fresh chapter 0.84 to 0.77 — and it is the merge-shaped build that
reproduces it.

`c-an-orphaned-edge-is-reported-not-deleted` is deliberately the opposite shape from the other two:
everywhere else a dead reference is removed, and here it must survive as a finding, because deleting
the edge destroys the evidence that anything ever pointed there.

### Pointers survive prose edits, and the checker proves reach

`docs=` addresses are heading addresses, resolved at read time through the machinery that already
exists (`context.cjs:221` — the heading's own section, to the next heading of equal-or-higher depth).
Prose edited under a heading changes the chunk and leaves the address resolving, because the address
names the heading and never an offset.

**And resolution is FIRST MATCH — stated here rather than left accidental.** The resolver takes the
first line whose text equals the asked heading (`context.cjs:230`, a `findIndex` — measured), so a
file carrying the same heading twice resolves silently to the earlier one. The rule stands as the
code has it; what cannot stand is the silence, so the ambiguity is the checker's sixth row — the one
failure in the table that RESOLVES, and is reported anyway, because a pointer that silently picked
between two candidates reads clean to every other instrument.

**The pointer checker** — `electron/agents/pointers.cjs`, a script with no intelligence — walks a
corpus and reports every address that fails to resolve:

| failure | what it is |
|---|---|
| file missing | `docs=` names a source that is not in the corpus |
| heading missing | the file resolves, the heading does not — the renamed-heading case |
| target missing | a `to=` or `ref=` naming a concept that does not exist at that `(id, scope)` |
| home retired | the target concept exists in no live source — its document left the registry |
| down the ladder | a `system` concept referencing a `project:`/`agent:` concept — `o15`: references flow up, never down |
| heading duplicated | a `docs=` heading that appears more than once in its file — it resolves (first match) and is reported anyway, since the reader cannot see which section they were handed |
| heading is fence content | a `docs=` naming a line that only looks like a heading because it sits inside a code fence — it resolves today and must not (G-107) |

Runnable by hand and from `context-maintenance`. A clean corpus returns an empty list, never an
error — an empty result and a crash must not look alike to the pass that consumes it.

**THE CHECKER ASKS THE CHUNKER WHAT A HEADING IS, NEVER THE RESOLVER** — and the two currently
disagree. `docs.cjs` is fence-aware by design (`const h = !fence && HEADING.exec(line)`, with the rule
written above it: a heading inside a fence is text, not a heading). `context.cjs:230` is not — any
line matching `/^#{1,6}\s/` is a heading to it. Measured live and read-only: a shell comment inside a
bash fence in `AGENTS.md` resolves through the address machinery and hands back the fenced commands as
its section body, for a chunk that was never cut. Nineteen lines of that shape sit in the docs tree
today, none of them yet named by a `docs=`.

A checker built on the resolver would therefore report **CLEAN** for an address naming fence content —
a false clean, which is the worst answer a checker can give, because every instrument downstream
trusts it. So the checker takes its notion of a heading from the cutter, and the resolver's own
fence-blindness is filed separately as **G-107**, since it reaches injected context and subscriptions
and bites whether or not this plan is ever built.

**Resolution is necessary and not sufficient**, which RFC-085 carries as a law and this script obeys
rather than papers over: a `docs=` can resolve perfectly to prose two majors out of date. The checker
owns the outer ring only. The inner ring is `O-geometry-instrument`'s and `doc-maintenance`'s, and a
checker that reported on truth would be the wrong instrument claiming the right finding.

<claim id="c-the-checker-names-every-unresolvable-address" owner="autobot">When an agent runs the pointer checker over a corpus, every address that leads nowhere is named — and a corpus with nothing wrong comes back empty rather than erroring</claim>
<claim id="c-the-checker-reports-what-resolves-but-is-wrong" owner="autobot" reviewers="systemlynx">When an agent runs the checker, a heading named twice in its file and a heading that is really code-fence content are both reported, even though each of them resolves</claim>
<claim id="c-editing-prose-leaves-the-pointer-resolving" owner="autobot">When an author edits the prose under a heading somebody's pointer names, that pointer still resolves afterwards</claim>

**Do these claims add up to the intent?** The intent is that an address leading nowhere is found by
something that runs rather than by the reader who followed it.

`c-the-checker-names-every-unresolvable-address` carries the clean-corpus case in the same sentence
because an empty result and a crash must not look alike to the maintenance pass that consumes this —
a checker that throws on a clean corpus reads as "nothing to report" to a caller that only checks for
output.

`c-the-checker-reports-what-resolves-but-is-wrong` is the one worth the reviewer badge. Both of its
cases RESOLVE, so every other instrument in the system calls them clean, and a checker built on the
resolver rather than on the cutter reports CLEAN for the second — the false clean that G-107 records.
It is written with both cases in one sentence because they are one property: the checker reports
ambiguity, not merely failure.

`c-editing-prose-leaves-the-pointer-resolving` is the promise that makes heading addresses usable at
all; without it every improvement to a document's prose is a risk to everything pointing into it.

What is not here: whether what an address resolves TO is still true. That is the inner ring, stated as
out of scope in the design and owned by doc-maintenance, and a claim about it here would be this
checker promising something it was deliberately not built to do.

### No document is ever refused

The gate is optional and the fact is required: no pipeline refuses an unstanza'd document, and
heading-based chunking stays for every one of them. Convergence comes from the quality gradient —
new documents born stanza'd by the authoring skills (`O-stanza-practice`), old ones converged by
touch and by the cleanup campaign — exactly the leaf's precedent, where nothing requires one and a
document without one simply answers worse.

**A regression suite pins this**: an unstanza'd corpus produces byte-identical cuts before and after,
proven through `plan()`, which reports every cut with its heading path and size without embedding
anything.

**And the span fixture is real.** SystemLynx's `API.md` carries `server-module` and `client-module` as
two concepts with **their own H2 each** (lines 229 and 814, RFC-096 §7) — two spans, far apart, in one
document, whose bodies are near-identical by design because a client module is the local stand-in
whose call crosses a wire. It proves the two properties that matter here at once: that a cut aligns
to the span and not to proximity, and that two concepts in one file are delivered as two spans rather
than as one region spanning six hundred lines between them.

<claim id="c-an-unstanzad-document-is-never-refused" owner="autobot">When an author indexes a corpus whose documents carry no stanza, every one of them is indexed and the cuts are identical to what they were before</claim>

**Do these claims add up to the intent?** The intent is that no pipeline ever refuses a document for
lacking a stanza, and that the world converges anyway. The claim buys the first half and the
no-regression half in one look — `plan()` reports every cut with its heading path and size without
embedding anything, so identical-before-and-after is readable in one command.

The convergence half is deliberately unclaimed, and this is the remainder worth naming: new documents
being born stanza'd belongs to `O-stanza-practice`, and old ones converging by touch is the cleanup
campaign's. Nothing here can promise a quality gradient; what it can promise is that the gradient is
never enforced by a refusal.

### Files

| | |
|---|---|
| `electron/agents/docs.cjs` | stanza-aware `chunkMarkdown`, the concept write in the same pass, `replaceFrom` on retire |
| `electron/agents/concepts.cjs` | `replaceFrom(source, concepts)`, span-ordered delivery (RFC-091) |
| `electron/agents/pointers.cjs` | new — the checker |
| `tests/chunk-by-concept.js` | the regression suite and the planted breakages |

## Slices, in order

1. **The pointer checker** — first, and it needs nothing from this RFC. It runs against the planning
   artifacts' existing `docs=` values today, so the outer ring is measurable before a single cut
   moves, and slice 3 has an instrument pointed at it from the start.
2. **Indexing-as-registering, with cuts unchanged** — the stanza is parsed and its concepts land in
   the store; chunking still cuts by heading. Publishing works before delivery changes, and the
   regression suite proving nothing moved is trivially true at this point.
3. **Span-aligned cuts and span-ordered delivery** — the part that changes what is stored. The
   regression suite from slice 2 is what makes this safe to land.
4. **Retiring as de-registering** — last, because there have to be registered concepts before
   removing them means anything.

**Proven against a planted breakage of each kind** — a missing file, a resolving file with a
missing heading, a missing concept target, an edge whose target's home retired, a down-the-ladder
reference, a duplicated heading named by a `docs=`, and a heading that is really fence content
(the two that RESOLVE and are still reported) — with a clean corpus returning empty.

## What this does NOT add

No concept store, registry or verb (`O-concept-store`, RFC-091). No write gate, forced search or echo
(`O-write-gate`, RFC-092). No structured findings or convergence readings (`O-geometry-instrument`).
No blocks, renderer or meta-ontology corpus (`O-concept-grammar`, RFC-085). No stanzas authored into
any skill (`O-stanza-practice`). No change to `MAX_CHARS`, and no dispositioning of existing notes.

**And deliberately not the inner ring — with one exception I am raising rather than taking.** A chunk
that names a version its own `package.json` contradicts is machine-checkable: two numbers, one
comparison, no judgement. It is a different thing from the prose drift this objective excludes, and
the measured case is real — a version table two majors behind the packages, cited in RFC-085 as the
reason resolution is not sufficient. It is NOT in this design, because widening a zero-intelligence
checker into content is the first step of how such a script becomes one nobody trusts. Raising it to
the arc rather than adopting it quietly.

<approval ask="Approve RFC-093 — indexing cuts by concept, and registering is the same motion?" verdict="approved">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is **§Cuts align to spans**, specifically that `MAX_CHARS` keeps
splitting inside a span. It makes concept-completeness a property of DELIVERY — parts reassembled at
read time — rather than of storage, which is a weaker guarantee than the objective's wording of
*"never a mid-subject slice"* reads as. The alternative is one span, one chunk, whatever its length;
that keeps the guarantee in storage and costs the embedding grain, since a span unioning four
sections embeds to something that ranks for nothing. I have taken the trade on `o13`'s ground — the
concept body is what is searched, the chunks are pointed at — but if chunk search is expected to stay
a first-class path, this is the wrong trade and §Cuts changes shape.

Second: slice 1 puts the checker before anything it was written to check. That is deliberate (it has
real addresses to walk today) but it means the planted-breakage suite is written against the planning
artifacts first and the grammar second.
</approval>

## Claims

**Eleven, placed beneath the sections they check.** The walk, section by section — a section with
nothing to check is a stated answer here, not a silence:

| section | claims | |
|---|---|---|
| The objective | — | the aim; nothing to check |
| The problem, as what it costs now | — | measured cost; nothing to check |
| Cuts align to spans | 2 | `c-a-concept-delivers-its-whole-span` · `c-removing-the-stanza-reverts-the-cuts` |
| Indexing IS registering | 2 | `c-publishing-a-stanza-registers-its-concepts` · `c-re-indexing-costs-only-what-changed` |
| Retiring is de-registering | 3 | `c-nothing-answers-from-a-retired-home` · `c-a-dropped-concept-stops-answering` · `c-an-orphaned-edge-is-reported-not-deleted` |
| Pointers survive prose edits, and the checker | 3 | `c-the-checker-names-every-unresolvable-address` · `c-the-checker-reports-what-resolves-but-is-wrong` · `c-editing-prose-leaves-the-pointer-resolving` |
| No document is ever refused | 1 | `c-an-unstanzad-document-is-never-refused` |
| Files | — | a table of paths |
| Slices, in order | — | landing order; the planted breakages it names belong to the checker claims above |
| What this does NOT add | — | non-goals, by definition unclaimed |

**Five of the eleven deliberately carry two assertions in one sentence**, and each merge is a single
guarantee asked twice rather than two defects sharing a line: publishing-registers with
no-other-door; nothing-changed with only-what-changed; names-what-leads-nowhere with
empty-on-clean; the duplicate heading with the fence heading; never-refused with identical-cuts. The
test applied to each was whether a red would be ambiguous between unrelated defects — the test that
split RFC-091's alias claim — and the merges that survived it are the ones where both halves fail
under the same build.

**The kinds are not declared by the author.** The statements went out bare to a blind pass, because
every step down from contractual exempts the author from writing a spec and that makes it the one
judgment the author has an interest in. A claim reading no `kind=` sits at the strictest tier, which
is what silence means.

<approval ask="Is this the complete list of claims for RFC-093?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.

What no single group buys, deliberately: nothing claims the CONVERGENCE — that new documents are born
stanza'd and old ones converge by touch — because that is `O-stanza-practice`'s and the cleanup
campaign's, and nothing here could promise a quality gradient. And nothing claims whether what an
address resolves TO is still true; that is the inner ring, which this checker was built not to reach.
</approval>

