# RFC-093 — Indexing cuts by concept, and registering is the same motion

<rfc id="RFC-093" arc="ARC-003-O-chunk-by-concept" settled="2026-12-24"/>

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

<claim label="When an agent retrieves through a concept, it gets the whole span back — the subject does not end mid-sentence, even where that span was stored in several parts" id="c-a-concept-delivers-its-whole-span" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798125503654" note="Asked through a concept whose span is 3,197 characters over a section far longer than MAX_CHARS, so it is genuinely stored in two parts: the answer comes back as both, ordered 1 then 2, at exactly 3,197 characters — a length only reachable if every part is present and joined in order. The second concept SHARES that heading and delivers the same span at the same length while no chunk anywhere carries its tag, which is the address path doing the work rather than the cutter's first-match tag (d-delivery-resolves-by-address). Measured against SystemLynx's real corpus first, and it CORRECTED the implementation: matching only the last heading-path element delivered `client` as 184 characters where its span is 5,914, because a span contains every subsection nested under the heading it names and in a heading-cut corpus those are chunks of their own. Eight parts after the fix. Green through Autobot.Test.corpusProse and in tests/chunk-by-concept.js." told="systemview-test|autobot">
Press this to ask for a concept whose span is far longer than `MAX_CHARS`, so it is genuinely stored
in parts: the assembled answer comes back as both parts, in order, at its exact full length — which
can only be right if every part is present and joined. The second step asks through a concept that
SHARES that heading with another and gets the same span, which is the half `d-delivery-resolves-by-address`
exists for: the cutter tags a shared region with the first claim, so a specialisation would deliver
nothing at all if the tag were the truth. Without this the design's trade — completeness at delivery
rather than in storage — is asserted and unpaid.
<test>Autobot.Test.corpusProse</test>
<review by="systemview-test" at="1798126693562">
Countersigned on an independent fixture at the shared-heading case the owner named: alpha-span claims "#Shared Part|#Alpha Only", beta-span claims "#Shared Part" alone — the cutter tags the shared region with the first claimant only, and BOTH deliver whole through their own docs= addresses (corpusWrite/corpusDeclare/corpusIndex into the scratch corpus; corpusProse on each). The asymmetry I went looking for — delivery keyed on the chunk's tag, starving the second claimant — does not exist. ONE MEASURED EDGE, recorded rather than smoothed: at a shared boundary the first claimant's MERGED region is the delivery unit, so beta's answer includes Alpha Only's section, which it never claimed. The claim promises wholeness, never minimality, so this does not touch the mark — but a retrieval procedure counting on span-SCOPED delivery should know a shared heading can bring a neighbour's prose along.
</review>
</claim>
<claim label="When an author removes a document's stanza, the next index pass cuts that file by headings again" id="c-removing-the-stanza-reverts-the-cuts" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125518366" note="Watched a span cut as one region of 176 characters carrying its concept, then deleted the stanza and watched the next pass put the cuts back: the concept left the store, the dependent file was re-cut in the SAME pass (changedFiles 2), and the subsection that had been merged is a chunk of its own again at a three-deep heading path — api.md back from 3 chunks to 4. THIS CLAIM FOUND A REAL DEFECT rather than confirming a build: a document whose whole stanza was DELETED retired nothing, because stanzaOf answers with no scope for a document carrying no ontology block and the registry write was guarded on that answer. The failure was in three places at once, each hiding the next — the concepts stayed, so their spans stayed live, so the dependent file's span hash never moved, so the cuts never reverted. Fixed in a06673a. Worth recording that a weaker proof would have gone green: the chunk COUNT alone passes, and what caught it was asserting the concept tag and the subsection's own heading path. Green through Autobot.Test.corpusPlan." told="autobot">
Press this to watch a span cut as one region, then watch the author delete the stanza and the next
pass put the cuts back: the concept leaves the store, the dependent file is re-cut in the SAME pass,
and the subsection that had been merged is a chunk of its own again. It asserts the concept TAG and
the subsection's heading path rather than the chunk count, and that is not fussiness — the count
alone passes against the broken build. This claim is what caught the real defect: a document whose
whole stanza was deleted retired nothing, because `stanzaOf` answers with no scope for a document
with no ontology block and the registry write was guarded on that answer.

A chip resolves to a NAMESPACE, so pressing this runs all 2 entries in `Autobot.Test.corpusPlan`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusPlan</test>
</claim>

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

<claim label="When an author indexes a document carrying a stanza, its concepts are in the store afterwards, with no second step taken" id="c-publishing-a-stanza-registers-its-concepts" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798125525472" note="Indexed a corpus once — the only call in the sequence — and both of the stanza's concepts were in the store afterwards, each confirmed by lookup on id and scope rather than by a count, at the scope the ontology block declared. The report says concepts 2 and the store says 2. The guarantee is the ABSENCE of a second step, so the shape of the sequence is as much the proof as the assertions are: there is no registration call anywhere in it, and none to leave out. Green through Autobot.Test.corpusIndex, and measured on the real ontology too — stanzaOf against SystemLynx's docs/ONTOLOGY.md returns scope project:systemlynx with all 20 concepts, needing nothing added to that file. Carries reviewers=systemview-test, so this mark awaits their countersignature." told="systemview-test|autobot">
Press this to index a corpus once — the only call in the sequence — and find both of the stanza's
concepts in the store afterwards, each looked up by id and scope rather than counted. The guarantee
is the absence of a second step, so the proof is the shape of the sequence as much as its
assertions.

A chip resolves to a NAMESPACE, so pressing this runs all 4 entries in `Autobot.Test.corpusIndex`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusIndex</test>
<review by="systemview-test" at="1798126732383">
Countersigned on an independent fixture with the ABSENCE half asserted first: after corpusReset, a stanza WRITTEN and DECLARED but not yet indexed answers found:false with the full refusal (0 concepts compared) — writing the file is demonstrably not the registering act. One corpusIndex call later the report itself says concepts:2 and both resolve by id and scope (corpusProse, a lookup, not a count). No second step existed anywhere in my sequence to take — the sequence is the proof, which is the claim's own framing.
</review>
</claim>
<claim label="While an agent reads the context module's exports and the list of context tools it is offered, it finds no verb that registers a concept on its own — so there is no step anybody could forget" id="c-no-separate-registration-door" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125531289" note="Read the surface an agent actually meets, through a door that counts rather than judges: 21 context tool names offered and 32 context-module exports, with the ones whose name would register a concept counted out by a stated rule (register/declare/define/addConcept/saveConcept). Both lists come back EMPTY. A grep for a registration verb finds nothing because there is nothing to find — registering rides the index pass, so there is no step anybody could skip. The rule lives in the door and the judgment in the spec, deliberately: a door that decided whether its own answer was good would be the thing being judged. Green through Autobot.Test.contextSurface." told="autobot">
Press this to read the surface an agent actually meets: the twenty-one context tool names it is
offered and the context module's own exports, with the ones whose name would register a concept
counted out. Both counts are zero. The door states the rule and the spec does the judging, because a
door that decided whether the answer was good would be the thing being judged.
<test>Autobot.Test.contextSurface</test>
</claim>
<claim label="When an author re-indexes after changing one document's stanza, only that document is re-cut and re-extracted; a corpus nothing changed in costs nothing at all" id="c-re-indexing-costs-only-what-changed" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125541385" note="Second pass over a corpus nothing changed in: indexed 0, concepts 0, changedFiles 0, and all three files reported SKIPPED rather than silently ignored. Then one document's stanza changed and exactly that document was re-cut and re-extracted — changedFiles 1, concepts 3. Both halves fail under the same build (the hash comparison being wrong), which is why they stayed one claim. The build this discharges is not the one the design described: a file hash alone cannot see a span move, because docs= is a corpus address and the stanza deciding how a file is cut routinely lives in another file. So each chunk carries spanHash beside hash and either one moving re-cuts (d-the-cut-hash-folds-the-spans). Null where nothing claims the file, which is what keeps this claim true across the migration — 512 real documents in 31 corpora re-planned byte-identical with no churn. Green through Autobot.Test.corpusIndex." told="autobot">
Press this to run a second pass over a corpus nothing changed in: no chunk written, no stanza
re-extracted, and every file reported skipped rather than silently ignored. Then one document's
stanza changes and exactly that document is re-cut. Both halves fail under the same build — the hash
comparison being wrong — which is why they are one claim rather than two.

A chip resolves to a NAMESPACE, so pressing this runs all 4 entries in `Autobot.Test.corpusIndex`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusIndex</test>
</claim>

**Do these claims add up to the intent?** The intent is that publishing a concept is the same act as
publishing the document defining it — no second step to forget.
`c-publishing-a-stanza-registers-its-concepts` is the behaviour; `c-no-separate-registration-door` is
the guard beside it, and they are **separate** because only the first is behaviour at all — the second
is an absence, and an absence needs a denominator or no finite check pays it. It names two surfaces:
the context module's exports and the list of context tools an agent is offered. Bounded that way it
is assertable; written as *"no separate door exists"* it would have been unfalsifiable in the same way
a universal negative was on RFC-091.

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

<claim label="When a document leaves the registry, nobody searching reaches the concepts it declared afterwards" id="c-nothing-answers-from-a-retired-home" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|you" at="1798125547101" note="Removed the ontology document from the corpus and ran the pass: both concepts it declared were retired in the same motion that dropped its chunks, and a lookup afterwards finds neither. The part worth the assertion is the neighbour — the plain document beside it is untouched, still cut into its two chunks and still counted, because a retirement that took a neighbour with it would satisfy the sentence and be a worse bug than the one it fixes. Retiring also had to move AHEAD of the cuts in the pass: the document that vanished is the one holding the span, so its dependents must be re-cut in the pass that removed it rather than in some later one that happened to touch them (d-the-pass-registers-before-it-cuts). Green through Autobot.Test.corpusRetire." told="systemview-test|autobot">
Press this to remove the ontology document from the corpus and watch its concepts stop answering in
the same pass that drops its chunks, while the plain document beside it is left exactly as it was —
still cut, still counted. The last part matters: a retirement that took a neighbour with it would
satisfy the sentence and be a worse bug than the one it fixed.
<test>Autobot.Test.corpusRetire</test>
</claim>
<claim label="When an author drops a concept from a document's stanza and re-indexes, that concept stops answering too" id="c-a-dropped-concept-stops-answering" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125552716" note="Dropped ONE concept from an ontology that still declares another, and re-indexed: the dropped concept stops answering, the one that stayed still answers, and the derived space is down to a single concept vector — so the embedding left with the record rather than outliving it. That last half is what separates this from the retired-home claim it reads like: a MERGING write passes every other claim in this document and fails here, because a concept dropped from a stanza would survive as an orphan wearing a concept's authority. replaceFrom mirrors vectors.replaceWhere for exactly that reason — what a source declared is replaced wholesale, never merged. Green through Autobot.Test.corpusIndex." told="autobot">
Press this to drop ONE concept from an ontology that still has others: the dropped one stops
answering, the one that stayed still answers, and the dropped one's vector has left the derived space
with it. A merging write passes every other claim in this document and fails here, which is why this
is kept apart from the retired-home claim it reads like.

A chip resolves to a NAMESPACE, so pressing this runs all 4 entries in `Autobot.Test.corpusIndex`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusIndex</test>
</claim>
<claim label="When a concept's home retires while another concept still points at it, an agent reading that concept afterwards still finds the edge there — and the checker names it" id="c-an-orphaned-edge-survives-and-is-reported" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125557961" note="Pointed a live concept at one whose declaring document is gone, and the edge came back as home-retired, named with the address and the line it was read from. The assertion that matters is the one after it: the orphan is STILL IN THE STORE once it has been reported. That is what makes this claim the opposite shape from the two either side of it — deleting the edge would satisfy a tidier-sounding sentence and destroy the only evidence that anything ever pointed there. Measured on the real tree too: 45 such findings against an empty store, 0 once the stanza registers. Green through Autobot.Test.corpusCheck and planted in tests/pointer-checker.js." told="autobot">
Press this to point a live concept at one whose declaring document is gone. The edge is REPORTED —
and the last step asserts the orphan is still in the store afterwards, which is the half that makes
this the opposite shape from the two claims either side of it. Deleting the edge would satisfy a
tidier-sounding sentence and destroy the only evidence that anything ever pointed there.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>

**Do these claims add up to the intent?** The intent is that nothing answers from a home that no
longer exists, and the three claims cover the three ways a home can go: the document retires, the
stanza drops the concept, or the target of somebody else's edge goes while the edge remains.

The first two look like one claim and are not — they fail under different builds. A `replaceFrom`
that MERGES instead of replacing satisfies `c-nothing-answers-from-a-retired-home` (the retired
document's whole set goes) while failing `c-a-dropped-concept-stops-answering` (the dropped one
survives the merge). That is the measured failure this section exists for — a hand-deleted note's
vector entry outranking the fresh chapter 0.84 to 0.77 — and it is the merge-shaped build that
reproduces it.

`c-an-orphaned-edge-survives-and-is-reported` is deliberately the opposite shape from the other two:
everywhere else a dead reference is removed, and here it must survive, because deleting the edge
destroys the evidence that anything ever pointed there. **The survival leads the sentence on purpose.**
Written as *"the checker tells you about it rather than finding it quietly removed"* the telling came
first and the survival was the clause a reader skips — and a checker that reported an edge it had also
deleted would have satisfied that wording completely.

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

<claim label="When an agent runs the pointer checker over a corpus, every address that leads nowhere is named — none of the failure kinds goes unreported" id="c-the-checker-names-every-unresolvable-address" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125567078" note="Planted one breakage of each kind in a single corpus and every one came back, each carrying the document and line it was read from — then removed the broken document and the corpus went quiet again, which is what makes the empty answer mean anything. Twelve of the checker's thirteen kinds are planted in tests/pointer-checker.js and all twelve fire; the set difference against the checker's own declared kinds leaves exactly one, from-wrong-project, which cannot be planted without registering a document into another project's real registry and was measured against the real tree instead. Said in the suite header rather than left to be inferred from a shorter list. The count is itself the assertion — a checker finding five of seven reads exactly like one finding seven. Seven through Autobot.Test.corpusCheck, twelve in the local suite. Measured against the real documents before the checker existed: 26 of 26 addresses resolving after four were repaired by RFC-085's owner." told="autobot">
Press this to plant one breakage of each kind in a single corpus and watch every one of them come
back, each carrying the document and line it was read from — then remove the broken document and
watch the corpus go quiet again. The count is itself the assertion: a checker that finds five of
seven reads exactly like one that finds seven.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>
<claim label="When an agent runs the checker over a corpus with nothing wrong, it gets an empty result rather than an error — so a caller cannot read a crash as nothing to report" id="c-a-clean-corpus-comes-back-empty" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|you" at="1798125573232" note="Walked a corpus whose addresses all resolve: ok true, zero findings, no error — and the files and addresses it walked reported beside them, which is the half that makes empty readable as CHECKED rather than as skipped. Without that second number a checker that silently walked nothing would discharge this claim. Asserted in both directions and in both harnesses: clean before a prose edit, clean after it, clean again after the broken document is removed, and the local suite asserts the clean state FIRST on the principle that a checker reporting nothing is indistinguishable from a clean corpus until you have watched it report something. Green through Autobot.Test.corpusCheck." told="systemview-test|autobot">
Press this to walk a corpus whose addresses all resolve: zero findings, and the files and addresses
it walked reported beside them, so empty is readable as CHECKED rather than as skipped. Without that
second half a checker that silently walked nothing would discharge this claim.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>
<claim label="When an agent runs the checker over a file naming the same heading twice, that address is reported even though it resolves — because the reader cannot see which of the two sections they were handed" id="c-a-duplicated-heading-is-reported" kind="contractual" owner="autobot" reviewers="systemlynx" state="met" by="autobot|you" at="1798125578137" note="Pointed an address at a heading a document carries twice. It RESOLVES — to the first of them — and is reported anyway, with the lines it is torn between named in the detail ('Twice' appears 2 times in dupe.md). That is the whole point of the kind: what is wrong is not that the pointer leads nowhere but that the reader cannot see which of two sections they were handed, and the resolver's own findIndex picks the first silently. Asserted through the corpus walk and through the single address on its own, both green, plus planted in tests/pointer-checker.js. Green through Autobot.Test.corpusCheck." told="systemlynx|autobot">
Press this on a file naming the same heading twice. The address RESOLVES — to the first of them —
and is reported anyway, with the lines it is torn between, because what is wrong is not that the
pointer leads nowhere but that the reader cannot see which of two sections they were handed.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>
<claim label="When an agent runs the checker over an address naming a line that only looks like a heading because it sits inside a code fence, that address is reported rather than called clean" id="c-fence-content-is-not-a-heading" kind="contractual" owner="autobot" reviewers="systemlynx" state="met" by="autobot|you" at="1798125584776" note="Pointed an address at a line whose only match in the document sits inside a fenced code block. It resolves, the cutter never made a chunk there, and the checker names it as fence content rather than as a missing heading — the detail says it resolves and was never cut. Told apart from its closing-hash twin on purpose, because a reader fixes the two differently, and both are planted from the same document in tests/pointer-checker.js from both sides. CAVEAT THIS MARK DOES NOT COVER, and it is in the gap rather than left to be assumed: the checker works AROUND the resolver's blindness by asking the cutter instead. G-107 is the resolver itself and this does not close it — a fenced heading still resolves for injected context and for subscriptions. Green through Autobot.Test.corpusCheck." told="systemlynx|autobot">
Press this on an address whose only match in the document is inside a fenced code block. It resolves,
the cutter never made a chunk there, and the checker says so by name rather than letting it pass as a
resolving pointer. The checker works AROUND the resolver's blindness here by asking the cutter
instead; G-107 is the resolver itself and this does not close it.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>
<claim label="When an author edits the prose under a heading somebody's pointer names, that pointer still resolves afterwards" id="c-editing-prose-leaves-the-pointer-resolving" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125594401" note="Rewrote the prose under a named heading wholesale — new sentences, an added paragraph, the heading untouched — and every pointer into it still resolved, checked both through the corpus walk (zero findings, one address walked) and through the single address on its own (clean, kind null). An address that had quietly become a line number would break here and nowhere else, which is why the edit is a replacement rather than an append. The same property is why spans are keyed on heading titles rather than on line ranges, and why the span rule ends at the next heading of same-or-higher depth rather than at a counted offset. Green through Autobot.Test.corpusCheck." told="autobot">
Press this to rewrite the prose under a named heading wholesale — new sentences, a new paragraph,
the heading untouched — and find every pointer into it still resolving, checked both through the
corpus walk and through the single address on its own. An address that had quietly become a line
number would break here and nowhere else.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.corpusCheck`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusCheck</test>
</claim>

**Do these claims add up to the intent?** The intent is that an address leading nowhere is found by
something that runs rather than by the reader who followed it.

`c-the-checker-names-every-unresolvable-address` is detection completeness; `c-a-clean-corpus-comes-back-empty`
is a promise to the CONSUMER and not about pointers at all. They were one sentence and should not have
been: a red on the first means a failure class goes unreported, a red on the second means the script
throws on a clean corpus, and nothing connects those. The second is the more valuable half, because
conflating an empty result with a crash is precisely how a false clean propagates to the pass that
trusts it.

`c-a-duplicated-heading-is-reported` and `c-fence-content-is-not-a-heading` are the two that RESOLVE
and are reported anyway — adjacent here because that theme is real, and **separate claims because the
mechanisms are unrelated**. The duplicate case is `findIndex` taking the first match with nothing
counting occurrences. The fence case is the checker having asked the resolver instead of the cutter —
this document's own design sentence, and the false clean G-107 records. A red on either says nothing
about the other.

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

<claim label="When an author indexes a corpus whose documents carry no stanza, every cut comes out exactly where it came out before — same heading paths, same sizes, same count" id="c-unstanzad-cuts-are-identical" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125601077" note="Planned two documents nobody points at, added a stanza'd document beside them, planned again: same chunk count, same heading paths, same sizes to the character (85, 85, 85), and no concept on any chunk. Asserted through the dry run rather than the index because identical-before-and-after is then readable off one call. The unstanza'd path is identical by CONSTRUCTION rather than by a test that has to notice — regionsOf with no spans returns one region per section, so it is the same walk over the same units — and this is the test that would catch the construction being broken. The broadest measurement behind it: 512 real documents across 31 corpora, 6,701 chunks, re-planned before and after every change in this slice with zero corpora differing. Green through Autobot.Test.corpusPlan." told="autobot">
Press this to plan two documents nobody points at, add a stanza'd document beside them, and plan
again: same chunk count, same heading paths, same sizes, no concept on any chunk. It is asserted
through the dry run rather than the index because identical-before-and-after is then readable off one
call. The unstanza'd path is identical by CONSTRUCTION — `regionsOf` with no spans returns one region
per section — so this is the test that would catch the construction being broken.

A chip resolves to a NAMESPACE, so pressing this runs all 2 entries in `Autobot.Test.corpusPlan`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusPlan</test>
</claim>
<claim label="While an author indexes any corpus, no document is ever refused or skipped for carrying no stanza" id="c-no-document-is-refused-for-lacking-a-stanza" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798125607358" note="Indexed a corpus in which not one document declares a concept: both files counted, three chunks written, no concept registered and no concept failure reported. It is a guard, so it is asserted as one — the files the pass SAW, not the files it liked. The shape that would have broken it is in the build and was caught while writing slice 2b: a document can declare concepts and chunk to NOTHING (a stanza over sections under MIN_CHARS is exactly that), so the stanza is read BEFORE the no-chunks branch; registering only alongside a chunk write would have left those concepts unregistered with nobody told. Asserted from that side too — tests/chunk-by-concept.js indexes a stanza-only document whose own cuts are thin and finds its concept registered. Green through Autobot.Test.corpusIndex." told="autobot">
Press this to index a corpus in which not one document declares a concept: every file counted,
chunks written, no concept registered and no concept failure reported. It is a guard, so it is
asserted as one — the files the pass SAW, not the files it liked.

A chip resolves to a NAMESPACE, so pressing this runs all 4 entries in `Autobot.Test.corpusIndex`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.corpusIndex</test>
</claim>

**Do these claims add up to the intent?** The intent is that no pipeline ever refuses a document for
lacking a stanza, and that the world converges anyway.

`c-unstanzad-cuts-are-identical` is the real claim and `plan()` pays it directly — every cut with its
heading path and size, no embedding, so identical-before-and-after is readable in one command.
`c-no-document-is-refused-for-lacking-a-stanza` is **visibly a guard rather than a behaviour**, and it
is split out so it reads as one: nothing today refuses an unstanza'd document, so it can only break if
somebody adds a refusal. Merged into the sentence above, a nearly-unfalsifiable half would have been
carrying the same weight as the half that does the work.

The convergence half is deliberately unclaimed, and this is the remainder worth naming: new documents
being born stanza'd belongs to `O-stanza-practice`, and old ones converging by touch is the cleanup
campaign's. Nothing here can promise a quality gradient; what it can promise is that the gradient is
never enforced by a refusal.

### The door these claims are checked through

**This plan's door is NOT RFC-091's.** That facilitator is `Concepts`, and its surface is concept
lookups — id, scope, ref, question, converging. Nothing in it indexes, cuts, or checks a pointer.
These claims are about `plan()`, the index pass's incremental scope, `replaceFrom` on retire, and a
checker that is a script with no namespace at all — so without a wrap of their own they are answerable
only by a command somebody runs, and the resemblance to 091's door is exactly what would hide that.

So a second thin set of doors, `plan`, `index`, `retire` and `check` as pass-throughs — **and they go
on `Autobot.Test`, not on the shell service.** The sentence this paragraph used to carry said *"a
second thin namespace, `Corpus`"* on `electron/agents/shellService.cjs`, citing *"same rule as
091's"*, and it was written against RFC-091 as APPROVED rather than as BUILT: 091 put a `Concepts`
namespace there, discovered during its build that this was wrong, and withdrew it. See
`d-the-facilitator-is-test` on that document.

The reason transfers exactly, because this paragraph already states the condition that triggers it:
*it exists for the claims, not for the feature.* Every module on the shell service is an agent-facing
PUBLISHED surface — `Window` and `Docs` are both in its `expose` list and are MCP tools. A namespace
that exists for the claims is transcription, and transcription is `Autobot.Test`'s job in this repo.

And it decides who can press these fifteen claims. A namespace on the shell arms only when the SHELL
restarts, which is his; `Autobot.Test` arms by starting a dev service, which is mine. Putting the
door on the shell would leave every claim in this document unpressable by its own author until he
restarted — the "a proof nobody but the human can press is not evidence yet" failure, named on 091
and avoided there.

What does NOT move: `plan`, `index` and `retire` already have real published doors — the context
module's `docsPlan`, `docsIndex` and `docsDrop` verbs, which agents use today. This plan adds no
second published copy of them. `check` is genuinely new and reaches agents through the same context
module, not through the shell.

<decision label="The doors for these claims are Autobot.Test's, not a Corpus namespace on the shell" id="d-the-corpus-door-is-test">
This design said `Corpus` on `electron/agents/shellService.cjs`, citing *"same rule as 091's"*. It was
written against RFC-091 as approved, not as built — 091 put a `Concepts` namespace in that same file,
found during the build that the shell service holds only PUBLISHED surfaces, and withdrew it
(`d-the-facilitator-is-test`). This document's own paragraph supplies the trigger in its own words:
*it exists for the claims, not for the feature.*

So the doors are `Autobot.Test` methods, and two things follow that the original placement would have
cost. The claims become pressable by whoever wrote them — a shell namespace arms on a shell restart,
which is his, and `Autobot.Test` arms on a dev service, which is mine. And no second published copy of
`plan`/`index`/`retire` is created beside the `docsPlan`/`docsIndex`/`docsDrop` verbs that already
publish them.

Corrected at execution rather than re-argued: the approval stands, the mechanism it named for this one
paragraph does not, and the chapter plus 091's own recorded decision are the stronger voices.
</decision>

<decision label="The grammar's own documentation is not a pointer, and liveness is decided by position" id="d-documentation-is-not-a-pointer">
This design does not say how the checker tells a live `docs=` from the grammar's own documentation of
`docs=`, and it has to, because a checker that reports its own documentation is one nobody runs twice.

Measured rather than guessed. Every non-address in the tree when the checker landed — 5 of 5 — was an
EXAMPLE: four inside a code fence and one inside inline backticks, all prose ABOUT the field. And
every live stanza is unfenced: SystemLynx's `docs/ONTOLOGY.md` carries `<ontology>`, `<concept>` and
`<relation>` as ordinary markup, while RFC-085's `docs=` sits inside a fenced block showing the form.
So the rule is: a fenced line contributes nothing, and an attribute inside an inline-code span is
skipped. No character is special-cased, and the fence half is the same awareness the heading rule
already needs — one notion of live-or-illustrative, used twice.

**Liveness is decided by POSITION, never by rewriting the line**, and that half was bought the hard
way. The first version stripped inline-code spans out of a line and read attributes from what was
left, which corrupted every address whose heading legitimately contains backticks —
`…LOADBALANCER.md#Joining the cluster — the ` + "`clone`" + ` plugin` arrived as "the  plugin" and was reported
`heading-missing`. A rule meant to prevent false positives manufactured one, and a checker that
edits what it is checking is measuring its own edit.

The same pass settled where a bare `concept:<id>` gets its scope: the `<ontology scope=…>` leaf of
the document declaring it, read by the checker rather than supplied by the caller. Asked of the
caller it was omitted, and forty-one correct references in one corpus were reported malformed.
</decision>

<decision label="Slice 4's retire half landed with slice 2, ahead of slice 3" id="d-retire-landed-early">
The approved order is checker, indexing-as-registering, span-aligned cuts, retiring. The retire half —
`concepts.replaceFrom(source, [])` in the pass's vanished-source loop, three lines — landed with
slice 2 instead, before slice 3.

The ordering reason this document gives for putting it last is *"there have to be registered concepts
before removing them means anything"*, and after slice 2 there are: nineteen of them, from the real
ontology. So the reason is satisfied rather than overridden. What forced the call was the regression
suite: `tests/chunk-by-concept.js` was written across slices 2 and 4 together because they are the
same loop running forwards and backwards, and it asserted the retirement before the code existed. The
choice was three lines now or a red assertion carried through slice 3, and a written assertion nobody
has satisfied is worse than a slice landing early.

Slice 3 is untouched by this — it changes what is STORED, and nothing in the retire loop reads a cut.

Recorded because re-ordering slices is re-arguing an approved design, and doing it silently is how a
plan stops describing what was built.
</decision>

<decision label="The pass registers every stanza before it cuts anything, and retires before that" id="d-the-pass-registers-before-it-cuts">
The design's own sketch of the pass reads register-then-cut inside one loop, file by file. That is
wrong for the case this design is built on, and the file names it two sections earlier: `docs=` is a
corpus address, so the stanza deciding how a file is cut routinely lives in a DIFFERENT file — and
the corpus is walked in sorted order, which hands over `docs/API.md` well before `docs/ONTOLOGY.md`.
One loop cuts API.md against a store that does not yet know about the span claiming it, and then the
hash skip means the pass never comes back.

So `index` is three phases: register every changed document's stanza, retire every vanished
document's concepts, and only then cut. Retiring moves up for the same reason read backwards — the
document that vanished is the one holding the span, and its dependents have to be re-cut in the pass
that removed it, not in some later pass that happens to touch them for another reason.

The cost is that each file's text is held between phase 1 and phase 3 rather than used and dropped.
Bounded by the corpus being indexed, which is read one file at a time either way; 512 documents
across every real corpus here is a few megabytes.
</decision>

<decision label="A file's chunks carry a second hash, over the spans that claimed them" id="d-the-cut-hash-folds-the-spans">
§"Indexing IS registering" argues hash-incrementality survives "because a stanza is also in the file."
That holds only where the stanza and the prose share a file. Where they do not — the ordinary case —
a stanza edit changes how another file must be cut while leaving that file's bytes untouched, so the
file hash says "skip" and the cuts stay wrong until something else in it happens to change. The same
sentence in §"Cuts align to spans" has the same hole: *"the hash changes, so the file re-cuts"* is
true for a document whose own stanza was removed and false for a dependent of one.

So every chunk carries `spanHash` beside `hash` — a sorted signature of the spans that claimed the
file, computed after phase 1 — and either hash moving re-cuts. `hash` stays the TEXT hash, because
`staleness()` recomputes it off disk and compares; folding the spans into it would make every file in
every corpus read stale.

Null when nothing claims the file, which is what makes the migration cheap: a corpus indexed before
`spanHash` existed compares equal and does not churn, and only the spanned files are ever re-cut.

This corrects two sentences of an approved design rather than reinterpreting them, which is why it is
written here instead of quietly built.
</decision>

<decision label="Several concepts may name one heading; delivery resolves by address, not by the winning tag" id="d-delivery-resolves-by-address">
`regionsOf` is first-match on a heading title — first claim wins — and the comment beside it called an
overlap a document defect. Measured against SystemLynx's real ontology, it is not: twelve spans over
nine distinct headings, because `client`, `node-client` and `browser-client` all point at `#Client`
and `service` and `namespace-addressing` both point at `#Service`. Those are specialisations whose
prose genuinely lives in a shared section. Three of twenty concepts get no chunk tagged with them.

Tagging the region with all of them is not available: `meta.concept` is a scalar the vector store
filters by strict equality, which is the door delivery comes through. So the tag stays first-match,
and slice 3c resolves a concept's span through its own `docs=` addresses — selecting chunks by
heading path — with `meta.concept` as the fast path rather than the truth. A concept sharing a
section with another still delivers that section.

Without this, `c-a-concept-delivers-its-whole-span` is false for exactly the concepts an author took
the trouble to distinguish, and nothing would report it.

**AMENDED after the claim was marked, on a reviewer's edge** (systemview-test, countersigning). Two
concepts naming the SAME heading was only half the shape. The other half is one concept's span
ABSORBING another's claimed heading: where `alpha` names two adjacent headings they merge into one
region pathed by the shallower, so `Alpha Two` — which `beta` claims — appears in no chunk's heading
path at all. Measured: **beta delivered ZERO**. Reported to me as "brings a neighbour along", which
is the state AFTER a fix; before one it was nothing. Both descriptions are true of different
arrangements, because non-adjacent claimed headings never merge.

So a claimed region now carries `covers` — the headings it merged, pipe-joined, scalar because a
vector-store meta value is filtered by strict equality — and delivery consults it after the tag and
before the heading path. **The consequence is WHOLENESS, NEVER MINIMALITY, and it is the right trade
rather than a residue:** the absorbed claimant gets the whole region it was merged into, so it
receives the heading it claimed plus the neighbour it shares a region with, and never a section
outside that region. A concept gets more than it asked for or exactly what it asked for — never
less, which is the only direction `c-a-concept-delivers-its-whole-span` cares about.
</decision>

### Files

| | |
|---|---|
| `electron/agents/docs.cjs` | stanza-aware `chunkMarkdown`, the concept write in the same pass, `replaceFrom` on retire |
| `electron/agents/concepts.cjs` | `replaceFrom(source, concepts)`, span-ordered delivery (RFC-091) |
| `electron/agents/pointers.cjs` | new — the checker |
| `systemview/modules/Test.js` | the transcription doors — `plan`, `index`, `retire`, `check` — the namespace these claims address (`d-the-facilitator-is-test`, RFC-091) |
| `tests/chunk-by-concept.js` | the regression suite and the planted breakages |

## Slices, in order

1. **The pointer checker, with its namespace** — first, and it needs nothing else from this RFC. It
   runs against the planning artifacts' existing `docs=` values today, so the outer ring is
   measurable before a single cut moves, and slice 3 has an instrument pointed at it from the start.
   The transcription doors land here for the same reason 091's did: every claim in this document
   addresses them, and a contract whose door arrives last is one nothing can discharge until last.
   On `Autobot.Test`, per the correction in the design above.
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

**Fifteen, placed beneath the sections they check.** The walk, section by section — a section with
nothing to check is a stated answer here, not a silence:

| section | claims | |
|---|---|---|
| The objective | — | the aim; nothing to check |
| The problem, as what it costs now | — | measured cost; nothing to check |
| Cuts align to spans | 2 | `c-a-concept-delivers-its-whole-span` · `c-removing-the-stanza-reverts-the-cuts` |
| Indexing IS registering | 3 | `c-publishing-a-stanza-registers-its-concepts` · `c-no-separate-registration-door` · `c-re-indexing-costs-only-what-changed` |
| Retiring is de-registering | 3 | `c-nothing-answers-from-a-retired-home` · `c-a-dropped-concept-stops-answering` · `c-an-orphaned-edge-survives-and-is-reported` |
| Pointers survive prose edits, and the checker | 5 | `c-the-checker-names-every-unresolvable-address` · `c-a-clean-corpus-comes-back-empty` · `c-a-duplicated-heading-is-reported` · `c-fence-content-is-not-a-heading` · `c-editing-prose-leaves-the-pointer-resolving` |
| No document is ever refused | 2 | `c-unstanzad-cuts-are-identical` · `c-no-document-is-refused-for-lacking-a-stanza` |
| The door these claims are checked through | — | the `Autobot.Test` doors every claim above addresses; claimed through them (`d-the-corpus-door-is-test`) |
| Files | — | a table of paths |
| Slices, in order | — | landing order; the planted breakages it names belong to the checker claims above |
| What this does NOT add | — | non-goals, by definition unclaimed |

**Four sentences that carried two assertions each have been split, and one merge survived.** I wrote
five and claimed each was a single guarantee asked twice; a blind pass applying the same test
disagreed on four of them, and was right every time — publishing-registers hid an absence claim with
no denominator, names-what-leads-nowhere hid a promise to the consumer, the duplicate and fence
headings share a theme and no mechanism, and never-refused hid a nearly-unfalsifiable guard behind
the half that does the work.

**`c-re-indexing-costs-only-what-changed` stayed merged**, because both its halves fail under the same
build: the hash comparison being wrong. That is the test passing rather than the merge being lucky,
and it is the difference between the five I asserted and the one that held.

**The kinds are not declared by the author.** The statements went out bare to a blind pass, because
every step down from contractual exempts the author from writing a spec and that makes it the one
judgment the author has an interest in. The pass returned **contractual on all fifteen**, written on each
claim rather than left bare — a bare claim renders `contractual?`, where the question mark means
nobody chose. Three of the fifteen are contractual only because the `Autobot.Test` doors above exist;
without it they would have been behavioural, answerable by a command somebody runs.

<approval ask="Is this the complete list of claims for RFC-093?" verdict="approved">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.

What no single group buys, deliberately: nothing claims the CONVERGENCE — that new documents are born
stanza'd and old ones converge by touch — because that is `O-stanza-practice`'s and the cleanup
campaign's, and nothing here could promise a quality gradient. And nothing claims whether what an
address resolves TO is still true; that is the inner ring, which this checker was built not to reach.
</approval>


## STATUS — built 2026-12-24

<claims/>

Four slices, in the design's order with one reordering already recorded. The pointer checker and its
thirteen kinds, with the eight corpus doors on `Autobot.Test`; indexing-as-registering, which also
carried slice 4's retire half; span-aligned cuts and span-ordered delivery. All fifteen claims are
marked and every one carries a pressable spec in its own fold — `runProofs({projectCode: "autobot",
document: "RFC-093"})` runs the lot, and `npm run hub` has to be up because the doors are
`Autobot.Test.corpus*` and `Autobot.Test.contextSurface`.

Nothing is unmet and nothing is unchecked. Two claims carry `reviewers=systemview-test` and await a
countersignature: `c-a-concept-delivers-its-whole-span` and
`c-publishing-a-stanza-registers-its-concepts`.

**Seven things the building found that the design had not**, each corrected here rather than worked
around — three as decisions above, four in the code:

1. **The pass had to become three phases.** The design's own sketch registers and cuts in one loop,
   file by file, which cuts `docs/API.md` against a store that does not yet know about the span
   claiming it — and the hash skip then means the pass never comes back
   (`d-the-pass-registers-before-it-cuts`).
2. **The file hash cannot see a span move**, so §"Indexing IS registering" asserted an
   incrementality it did not have. Chunks carry `spanHash` beside `hash`
   (`d-the-cut-hash-folds-the-spans`).
3. **Several concepts naming one heading is ordinary, not a defect** — measured on SystemLynx's real
   ontology, twelve spans over nine distinct headings. Delivery resolves by address
   (`d-delivery-resolves-by-address`).
4. **Deleting a document's whole stanza retired nothing**, which made
   `c-removing-the-stanza-reverts-the-cuts` false in three places at once. Found by writing the
   proof, not by reading the code.
5. **Delivery had to match anywhere in the heading path**, not at its end — a span contains every
   subsection nested under the heading it names, and in a heading-cut corpus those are chunks of
   their own. Measured: `client` came back as 184 characters where its span is 5,914.
6. **`files` is a reserved SystemLynx argument name** — a door taking `{ files }` dies in the
   transport before the method is reached. The corpus door takes `sources`.
7. **A suite that requires `vectors.cjs` never exits.** The embedder is a forked child and its IPC
   channel holds the event loop open, so a suite prints its green summary and hangs — which is how a
   backgrounded `suite && git commit` passed and never committed.

**It is live on a SHELL restart, which is his** — `electron/` changes reach a running shell only when
the shell restarts, so the index pass in his session is still the one that cannot register. The hub
restart that arms the doors is mine and is done.

**CORRECTED THE SAME DAY — the store is no longer empty.** This section first read *"the live concept
store holds zero concepts, so no corpus on this machine is span-cut yet"*, measured and true when it
was written. RFC-089's seed then registered **19 concepts** through this pass — 14 at `system` from
the `how-we-work` chapters, 5 at `agent:systemview-test` — and eight files of `how-we-work` are now
span-cut. So the restart arms a gate with an audience rather than an empty one. Left visible rather
than overwritten, because the first number reached him and two other agents before it went stale.

**And the seed found two things this design had not met before, because it was the first ontology
here that somebody else wrote.** Three of the nineteen concepts name a DOCUMENT'S ROOT heading, whose
span runs to the end of the file — so `work-in-flight.md` went from 10 heading cuts to 5 and
`proseOf(system:run)` returns the whole 9,213-character chapter as one span. That is the cutter
obeying the design and the ADDRESSES being too wide; reported to the seed's owner with the
measurement. What was this plan's to fix was the overlap: where a precise `##` claim sat inside one of
those root claims, ownership was decided by the concept store's row order. Spans are now assigned
narrowest-first (`81bffd0`), and the wide claimant still delivers its whole span because delivery
resolves by address rather than by the regions it owns.

**What this plan does not close.** G-107 — the resolver still reads a heading inside a code fence as a
heading; the checker works around that by asking the cutter instead, and injected context and
subscriptions still go through the resolver. G-106 — a registration refusal still reaches nobody when
the writer is a file write. Both are filed and open.
