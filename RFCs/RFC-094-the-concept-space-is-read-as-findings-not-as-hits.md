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

<claim id="c-findings-are-named-not-ranked" kind="contractual" owner="autobot">When an agent asks the instrument about a scope, it gets back named findings — each saying which kind it is, which concepts it concerns and which scope it came from — rather than a list of hits with scores to interpret</claim>
<claim id="c-a-soft-boundary-is-named" kind="contractual" owner="autobot">When an agent's question lands between two concepts with closing scores, it is told the boundary there is badly drawn rather than simply getting both back</claim>
<claim id="c-prose-no-concept-claims-is-reported" kind="contractual" owner="autobot">When an agent gets prose back for a question no concept claims, it is told that nothing covers that subject rather than only receiving the prose</claim>

**Do these claims add up to the intent?** The intent is that the state of the set is something a
program can act on rather than something a person notices.
`c-findings-are-named-not-ranked` is the whole of that. Its right-hand half — *not a list of hits with
scores* — reads as a second assertion and is not one: given findings that carry kind, concepts and
scope, it is true by construction. It stays because it names what a build would do wrong, which is
rename a search result and call it a finding.

**The scope tag is IN that claim rather than beside it, and the reason is an axis worth naming:** kind,
concepts and scope are all field invariants of one finding, so splitting scope out privileged it
without a stated reason. It was going to be its own claim because the reading table is scope-relative
and an unscoped finding cannot be read at all — but a kind-less finding cannot be read either, and
that argument applies to all three equally. One claim about the finding's shape, or three; not one and
a half.

`c-a-soft-boundary-is-named` and `c-prose-no-concept-claims-is-reported` are the other two finding
kinds, and both are claimed from the ASKER's side rather than as rows in a table — what an agent is
told, not what the instrument emits. `c-prose-no-concept-claims-is-reported` is the coverage finding
the design calls free: it costs nothing because the miss is already known at the moment the chunk
answers, and claiming it is what stops it being dropped as an extra.

What is not here: the thresholds. `DUPLICATE_AT` and `BOUNDARY_GAP` existing as declared constants is
below the level this speaks at, and whether they are set WELL is bought by the two claims below
landing on opposite sides of a real pair rather than by a claim about a number.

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

<claim id="c-a-declared-relation-reads-declared-distinct" kind="contractual" owner="autobot" reviewers="systemlynx">When two concepts whose bodies converge in one scope carry an explicit relation between them, an agent reading the findings sees them reported as declared distinct rather than as a duplicate to fix</claim>
<claim id="c-an-undeclared-close-pair-is-a-duplicate-suspect" kind="contractual" owner="autobot" reviewers="systemlynx">When two concepts whose bodies converge in one scope carry no relation declared between them, an agent reading the findings is told they are a duplicate suspect</claim>

**Do these claims add up to the intent?** These two are the section, and they are deliberately a
PAIR rather than one claim about classification: a red on the first means the downgrade is not
being applied, a red on the second means detection is failing outright. Opposite failures, different
code — the downgrade rule versus the threshold — so one red would say nothing about the other.

**THE CLOSENESS THESE TWO MEASURE IS IN THE BODIES, AND THAT IS THE HALF THEY DO NOT PROMISE.** Both
sentences said "sitting close together", which reads as covering two concepts whose NAMES collide.
They never did. Embedding runs on the body and never the name, so `client` / `http-client` is this
document's negative control — if that pair ever returns as a convergence the threshold is measuring
the wrong thing — and the same property means a shared stem over two genuinely unlike bodies draws no
finding from anything here. That is correct for the convergence reading and it leaves a real hole
beside it: RFC-096 §7 names four deliberately-close pairs and TWO of them are name-only, so the
discipline that section asks for has no instrument behind it. The claims above are narrowed to say
bodies, which is what they always meant; whether a name-collision reading is owed at all is
**G-110**, filed against this objective, and it is deliberately not answered here — *nowhere, the
author is the guard* is a legitimate answer to it.

**And the pair is where this design's named weakness lives, which is why it is stated here and not
only in the approval block.** The rule makes a finding's severity depend on AUTHORING. A legitimate
near-twin pair whose author never wrote the edge is reported as a duplicate suspect indefinitely,
and an author who learns that writing any relation quiets the instrument has learned something true
and unhelpful. What makes it survivable is that the edge carries its substance — *"a fix in one is not
a fix"* is a sentence a duplicate could not produce — but **that is a judgement about prose quality,
and prose quality is the one thing this instrument cannot check.** A reader walking these two claims
should know the hole is there rather than discover it from a false negative.

The fixtures are real and not planted: RFC-096 §7 declares four same-scope converging pairs that are
each correctly two concepts, and `server-module` / `client-module` is the one that sets the ceiling —
bodies near-identical by design, so it bounds how high `DUPLICATE_AT` can usefully sit rather than
merely passing.

<decision label="A shared name IS owed a reading — as its own finding kind, firing only where the bodies do not converge" id="d-a-shared-name-is-its-own-finding">
G-110 was left open against the narrowing above, with *nowhere, the author is the guard* named as a
legitimate answer. It is not the answer I am taking.

**The reason is arithmetic rather than principle.** RFC-096 §7 imposes a discipline — every close pair
carries its declared distinction — and names four pairs. **Two of the four are name-only**, so half of
the standard's own examples have nothing behind them, and §7 says so in its own words: *a fifth close
pair added here without its edge draws no finding from anything.* An instrument whose first stated
purpose is that the state of the set is something a program can act on, which cannot act on half the
cases its reference ontology was written to demonstrate, has not met the objective.

**And it costs nearly nothing, which is why "the author is the guard" is not buying anything here.**
The registry is one file and ids are kebab strings, so the comparison is a token-set intersection
over rows already in memory: no vectors, no threshold, no second search path. Declining a reading
that cheap leaves the hole in exchange for nothing.

**What makes it a separate KIND rather than a wider duplicate-suspect: a name collision is a
different defect from a definition collision, and conflating them would report one thing twice.** So
`name-collision` fires only where the pair does NOT converge — where the bodies are genuinely unlike
and the convergence reading has therefore said nothing. A pair whose bodies converge AND whose names
collide is already `duplicate-suspect` or `declared-distinct`, and arrives once, under the kind that
describes what is actually wrong with it.

**The declared-relation downgrade reaches it too**, for the same reason it exists above: an author who
wrote the edge has held the two apart on purpose. Without that, this reading would report every pair
in SystemLynx's ontology sharing the stem `client` — five concepts, ten pairs — and the instrument's
first emission would again be a false positive against the standard.

**What it does NOT do is embed the name.** RFC-091 decided against that with a claim and a proof
behind it; this reads the id as a string and never asks the space about it. The convergence reading
is untouched.

G-110's own claim — `c-a-shared-name-is-reported` — is what this decision makes answerable, and it is
marked in the gap rather than here.
</decision>

### Cross-scope stays a reading, never a verdict

A cross-scope convergence is emitted with the three interpretations attached — homonym (leave both),
edge wanted (one concept defined twice, which is where `o13`'s reference-don't-redefine rule gets
enforced), misfiled (a project concept that was always a system concept) — and no `suggested` field.
A merge instruction is what makes an instrument into a tool that eventually gets ignored.

Embedding runs on the body and never the name (RFC-091), so homonyms with well-written bodies
separate in the space even where their names collide. A scope whose concepts keep colliding with
other scopes' is a scope whose definitions are not earning their names, and that is a reading about
the scope rather than about either concept.

<claim id="c-a-cross-scope-pair-carries-readings-not-a-verdict" kind="contractual" owner="autobot">When an agent reads a cross-scope convergence, it gets the three ways of reading it and nothing telling it which — no finding ever instructs a merge</claim>

**Do these claims add up to the intent?** One claim, because one look answers the section: read a
cross-scope finding and see whether a verdict is in it. The negative half is the load-bearing one —
*nothing telling it which* — because a build that attaches the three readings AND a suggested action
satisfies every positive reading of this section while being exactly the tool that gets ignored after
its first wrong merge.

What is not here: which of the three readings is correct in any given case. That is a judgement the
instrument is built not to make, and claiming it would be claiming the opposite of the section.

### No write path, proven by execution

`geometry.cjs` imports the store's read surface and nothing else. The proof is not a grep: the test
constructs a store double whose every mutating method throws, runs the whole instrument across a
populated fixture, and asserts it completes and emits findings. A write path cannot hide from that,
and no future edit can quietly add one without turning the suite red.

<claim id="c-the-instrument-cannot-write" kind="contractual" owner="autobot" reviewers="systemview-test">While the instrument runs, it never changes the concept set</claim>

**Do these claims add up to the intent?** The intent is that finding is free and deciding stays owned,
and the claim states the INVARIANT rather than the way it is shown. An earlier wording named the
mechanism — *handed a store whose every writing door refuses, it still finishes and reports* — which
made one construction the only thing that could satisfy the sentence, so a different valid proof
(asserting the registry is byte-identical after a full run) would have failed a claim it actually
establishes. The mechanism belongs in the fold as evidence; the sentence is the promise.

**And the evidence is the double, not the namespace.** A read-only `Geometry` surface is good boundary
hygiene and nothing more: an agent can call a read door and a writing door in the same breath, so the
absence of writing doors on one namespace establishes nothing about whether the instrument writes.
What pays this claim is a store whose every mutating method throws, which cannot be satisfied by an
instrument that writes and which no later edit can get around quietly.

### `context-maintenance` consumes it rather than re-deriving it

The pass reads findings instead of reading notes for similarity — `duplicate-suspect` becomes its
reconcile candidates, `cross-scope-convergence` becomes the reading table it walks, `coverage-miss`
becomes the coverage question it currently has no way to ask. The pass keeps the deciding; it stops
doing the measuring.

<claim id="c-the-pass-points-at-the-instrument" kind="contractual" owner="autobot" reviewers="systemview-test">When an agent opens the maintenance pass looking for duplicates, the pass points it at the instrument rather than at a similarity read of its own</claim>

**Do these claims add up to the intent?** The intent is that curation emerges from use rather than
from a scheduled librarian's pass, and this is the claim that cashes it: the pass stops doing the
measuring and keeps the deciding.

**This is a WIRING claim and the document should say so rather than let it read as a behavioural
one.** An earlier wording promised that an agent *gets findings rather than having to read notes and
judge similarity itself* — a statement about how an agent works, which no spec reaches. Its two
checkable residues were each something else: the door returning duplicate findings is already
`c-an-undeclared-close-pair-is-a-duplicate-suspect`, and the skill naming the door is a grep. A claim
whose only honest proof is weaker than its sentence reads met and means something smaller than every
reader takes it for.

So the sentence now claims the wiring, which is what a grep actually pays: the pass points at the
instrument. **What it does NOT claim is that anybody follows the pointer.** It earns its place by
naming the consumer — an instrument with no consumer is a feature nobody asked for, and three
consecutive maintenance passes finding not one status note to prune is the measured evidence that the
pass has no numerator today.

### The door these claims are checked through — and why it is a THIRD one

Neither of this arc's existing facilitators reaches here. `Concepts` (RFC-091) is concept lookups;
`Corpus` (RFC-093) is indexing, cutting and pointer checking. `geometry.cjs` is a module behind
neither, so without a wrap these claims are answerable only by a command somebody runs.

So a third thin namespace, `Geometry`, carrying the findings read and nothing else. Findings are
deliberately not hung off `Concepts`, which would have been the smaller change — a read surface kept
read-only by construction is better boundary hygiene, and it keeps the two kinds of door honestly
apart.

**It is not evidence for anything, and the plan should not pretend otherwise.** An agent can call a
read door and a writing door in the same breath, so a namespace carrying no writing methods says
nothing about whether `geometry.cjs` writes. `c-the-instrument-cannot-write` is paid by the throwing
store double and by nothing else. Same rule as the other two namespaces: it exists for the claims, not
for the feature, and every decision stays in `geometry.cjs`.

### Files

| | |
|---|---|
| `electron/agents/geometry.cjs` | new — the findings, read-only |
| `electron/agents/concepts.cjs` | unchanged — `converging` already emits the pairs; the classification is the instrument's, not the store's |
| `systemview/modules/Test.js` | the `geometry*` doors — the findings read, no writing doors |
| `tests/geometry.js` | the no-write proof, the mirror-pair case, the planted duplicate |
| `specs/tests/Test.geometry*.json` | one entry per claim |

<decision label="The doors are Autobot.Test's, and concepts.cjs is left alone" id="d-the-geometry-door-is-test">
Two corrections to the table above, both found by reading the tree rather than the plan.

**`electron/apps/shellService.cjs` does not exist.** The same sentence was written into RFC-093 and
withdrawn there for the same reason (`d-the-corpus-door-is-test`): RFC-091 put a namespace in that
file, found during the build that the shell service holds only PUBLISHED surfaces, and took it out.
This plan's own paragraph supplies the trigger in its own words — *it exists for the claims, not for
the feature* — so the doors land where the other two namespaces' did, as `geometry*` methods on
`Autobot.Test`. The reasoning about a read-only surface being boundary hygiene and evidence for
nothing survives the move unchanged, because the plan already says the namespace proves nothing; the
throwing double is what pays `c-the-instrument-cannot-write`.

**And `concepts.cjs` is not touched.** The table said the `converging` reading *"grows the
relation-aware classification"*. It does not need to: `converging()` already returns each pair with
both ends, both scopes and a `crossScope` flag, and the relation lookup is a read over rows the
instrument holds anyway. Putting the classification in the store would put a judgement inside the
thing being read — the same error as a door that decides whether its own answer is good. Every
decision stays in `geometry.cjs`, which is what the door section asks for.
</decision>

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

<decision label="The pair this plan calls the ceiling is not the ceiling — measured, and the threshold comes from an empty band instead" id="d-the-ceiling-pair-is-not-the-ceiling">
Slice 2 says `DUPLICATE_AT` is set from the real set rather than guessed, so it was. All 26 of
SystemLynx's concepts, registered from their own markup through the real stanza reader into a scratch
store, all 325 pairs scored:

| | |
|---|---|
| 0.4672 | the floor |
| 0.6534 | the median |
| **0.6947** | **`server-module` / `client-module` — rank 83 of 325** |
| 0.7013 | `client` / `http-client` |
| 0.7133 | `dispatcher` / `socket-dispatcher` |
| 0.8215 | `server-manager` / `express-server` — the highest UNDECLARED pair |
| **0.8374** | **`node-client` / `browser-client` — rank 1 of 325** |
| 0.9430 | two deliberate paraphrases of one sentence, planted |

**Two sentences of this design are wrong.** `server-module` / `client-module` is named twice above as
the pair that *"sets the ceiling — bodies near-identical by design, so it bounds how high
`DUPLICATE_AT` can usefully sit"*. It bounds nothing: it is rank 83, below the top quarter, because
near-identical METHOD SURFACES are not near-identical BODIES — each concept's prose describes its own
half of the proxying, and the space reads prose. The actual top of the ontology is
`node-client` / `browser-client`, the pair this document calls the base case.

**So the constraint is the opposite one from the one the plan expected, and it is tighter.** What
bounds the threshold from below is not a declared pair at all — it is the highest UNDECLARED pair,
`server-manager` / `express-server` at 0.8215, with five more between 0.805 and 0.814. Set the line
against the declared pairs and the instrument reports six false positives over a carefully authored
ontology on its first run, which is the failure the problem section opens with.

**The line therefore goes in the empty band, not against an edge.** Nothing in the real ontology
scores between 0.8374 and 0.9430; a planted true twin sits at 0.9430 and a planted declared twin at
0.8980. `DUPLICATE_AT = 0.88` is 0.04 clear of the closest merely-RELATED pair and 0.06 clear of a
real one, and at it the reference ontology yields **zero** duplicate suspects — six declared-distinct
and five name collisions, every one of the six carrying its author's own sentence.

**What this costs, said out loud: at 0.88 the reference ontology's own top pair no longer converges**,
so the downgrade rule has no fixture in the real set and is proven on a planted declared twin instead.
That is the honest trade — a threshold tuned to make the real pair converge is a threshold tuned to
one pair in one ontology, and it would be 0.016 from reporting six false positives.

**And a finding handed back to RFC-096's author rather than kept.** The five name collisions are real
and two of them are not in §7's four: `mcp-server`, `express-server` and `web-socket-server` all end
in `-server` with no declared edge between any of them, and `http-client` shares its head with both
`node-client` and `browser-client` while §7 declares only `client` ↔ `http-client`. The instrument's
first emission over the standard found three same-head pairs the standard's own guard did not name,
which is what the guard being an author was always going to miss.
</decision>

## What this does NOT add

No concept store, vector space or `concepts` verb (`O-concept-store`, RFC-091). No write gate or echo
(`O-write-gate`, RFC-092) — though the echo is this same reading at save grain, and nothing here
duplicates it. No cutting, indexing or pointer checking (`O-chunk-by-concept`, RFC-093); the checker
owns whether an address RESOLVES and this owns nothing about resolution. No judgement of whether
prose is still TRUE — that is `doc-maintenance`'s, and an instrument reading the space cannot see
content age. No merging, no auto-scoping, no write of any kind. No rewrite of `context-maintenance`
beyond consuming findings.

<approval ask="Approve RFC-094 — the concept space is read as findings, not as hits?" verdict="approved">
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

**Eight, placed beneath the sections they check.** The walk, section by section — a section with
nothing to check is a stated answer, not a silence:

| section | claims | |
|---|---|---|
| The objective | — | the aim; nothing to check |
| The problem, as what it costs now | — | measured cost; nothing to check |
| Findings, not hits | 3 | `c-findings-are-named-not-ranked` · `c-a-soft-boundary-is-named` · `c-prose-no-concept-claims-is-reported` |
| An explicit relation is the author's statement | 2 | `c-a-declared-relation-reads-declared-distinct` · `c-an-undeclared-close-pair-is-a-duplicate-suspect` |
| Cross-scope stays a reading, never a verdict | 1 | `c-a-cross-scope-pair-carries-readings-not-a-verdict` |
| No write path, proven by execution | 1 | `c-the-instrument-cannot-write` |
| `context-maintenance` consumes it | 1 | `c-the-pass-points-at-the-instrument` |
| The door these claims are checked through | — | the `Geometry` namespace; boundary hygiene, and evidence for nothing |
| Files | — | a table of paths |
| Slices, in order | — | landing order; its fixtures belong to the relation claims above |
| What this does NOT add | — | non-goals, by definition unclaimed |

**Two things were applied before the blind pass rather than after it**, because the same two findings
came back on both previous plans in this arc. The door: `geometry.cjs` sits behind neither `Concepts`
nor `Corpus`, so a third namespace lands with the plan instead of being discovered missing. And the
ambiguity test on every merged sentence — which is why the relation rule is **two** claims rather than
one about classification.

**Three things changed after the blind pass, and none was a classification.** The no-write claim
stated its mechanism, so only one construction could satisfy a sentence that several proofs
establish — the invariant is the claim, the throwing double is the evidence. The scope tag was its own
claim while `kind` and `concepts` sat in another, privileging one field invariant over two identical
ones with no reason given. And the maintenance claim promised agent behaviour, which no spec reaches;
it now claims the wiring and says that is what it claims.

**The named weakness is stated in the claims, not only in the approval.** An author's edge downgrades
a finding, so severity depends on authoring; a reader walking those two claims meets the hole there,
where it matters, rather than discovering it from a false negative.

**The kinds are not declared by the author.** The statements went out bare to a blind pass, since
every step down from contractual exempts the author from a spec and that makes it the one judgment
the author has an interest in. The pass returned **contractual on all eight**, written on each claim
rather than left bare, because a bare claim renders `contractual?` — the question mark meaning nobody
chose. It also declined to classify a ninth statement at any tier at all, since as written it promised
agent behaviour; that one became the wiring claim above.

<approval ask="Is this the complete list of claims for RFC-094?" verdict="approved">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.

What no single group buys, deliberately: nothing claims that the findings are CORRECT in the sense of
matching a human's judgement about which concepts are really duplicates. The instrument reports what
the geometry says; whether a reported pair should be merged is the deciding this design keeps owned,
and a claim about it would be claiming the opposite of §Cross-scope.
</approval>

