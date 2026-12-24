# RFC-091 — Concepts get their own space, and existence becomes a lookup

<rfc id="RFC-091" arc="ARC-003-O-concept-store"/>

<claims/>

**Terms**

- **`concept`** — a formal statement of what a thing IS: a body, an optional operational why, provenance, aliases, edges, and a scope
- **`scope`** — where a concept sits on the store's existing ladder: `system` · `project:<code>` · `agent:<slot>`
- **`concept address`** — `concept:<id>` within the current scope, `concept:<scope>:<id>` across it (RFC-085)
- **`docs=`** — what DOCUMENTS a concept: a pipe-list of full `corpus:<name>:<source>#<heading>` addresses (G-105)
- **`from=`** — what DECIDED a concept: a pipe-list of registered-document addresses, cross-repo as `<project>:RFC-nnn` (G-105)
- **`collection`** — one vector file under `~/.autobot/vectors/`, searched whole; collections cannot be searched together
- **`dial`** — any reach for a concept: a lookup, a search hit, a traversal
- **`converging pair`** — two concepts whose bodies return near-identical scores against one query

## The objective

From `ARC-003-O-concept-store`:

- A concept the system knows can be found with certainty, rather than guessed at by similarity.
- Navigating the concept set — what exists, in which scope, what connects to what — is available as its
  own operation, beside asking a question.
- Concepts are compared against concepts, so a measurement taken over the set means something.
- Narrowing to a scope changes what a concept is COMPARED AGAINST, not merely what survives the
  comparison.
- The health of the set is readable from ordinary use rather than from a scheduled pass.
- What the system holds about a concept, and who has reached for it, is recoverable.

## The problem, as what it costs now

**There is no door that answers whether something exists.** `search()` returns the top `k` by cosine
above `FLOOR = 0.45` (`electron/agents/context.cjs:62`). Asked whether the system knows a concept, it
answers with a ranked list and a score — a different question, answered confidently. Nothing
distinguishes *nothing matched that phrasing* from *this is unrecorded*, and the gap between them is
where work gets redone.

Measured today, in this repo, by the agent writing this: `context("how are concepts stored and keyed
— the concept store, its rows, scope and provenance")` returned six notes, none of them about
ARC-003's model, and I recorded the area as unrecorded. The same subject came back at **0.81** from
`systemview-doc-registry` the moment that corpus was named — higher than every shelf I carry. One
search, two readings, and the wrong one licensed a derivation.

**The near-duplicate check cannot see across a scope boundary.** `remember()` runs one
`vectors.search(p.collection, …, { k: 1, min: NEAR_DUP })` (`context.cjs:749`) against the collection
for the scope being written to — `ctx-system`, `ctx-project-<code>` or `ctx-agent-<slot>`
(`place()`, `context.cjs:60`). A note restating a system convention inside an agent scope collides
with nothing. Measured in the planning room: `owb8` and `3lal` carried one rule in two wordings for
forty days until a maintenance pass merged them, and `owb8` held the leaf-children rule for those
forty days while the rule was rediscovered the hard way across five block defects on three dates.

**A dead home keeps answering.** A hand-deleted note's vector entry outranked the fresh chapter that
replaced it, 0.84 to 0.77. Nothing ties a record's life to its source's life.

**And curation has no numerator.** `o14` says the embedding space measures the graph, but the space
today holds documentation chunks — long, heterogeneous, cut by a chunker whose cuts are invisible.
Two chunks scoring alike means the chunker cut twice near one subject. The reading only means
*"one concept written twice"* where the things being compared are concepts.

The cost is uniform: every one of these is a confident answer that happens to be wrong, and none of
them is visible at the moment it is given.

## Design

### The record, and what is truth

`~/.autobot/context/concepts.json` — the enumerable registry, keyed `(id, scope)`. One file, read
whole, because enumerable is the load-bearing property: it makes existence a lookup, and it makes a
reverse edge derivable without a second copy.

```js
{ "concepts": [{
  "id": "client", "scope": "project:systemlynx", "label": "Client",
  "body": "Loads a service by name and hands back every module…",
  "why": "so client-to-service communication is the framework's job — never hand-rolled per caller",
  "docs": ["corpus:systemlynx:README#quick-start"],
  "from": ["RFC-078", "buapi:G-91"],
  "aliases": ["service-client"],
  "relations": [{ "verb": "loaded-by", "to": "concept:service", "relationship": "…", "why": null }],
  "uses": [{ "ref": "concept:system:run", "relationship": "…" }],
  "at": 1798080000000,
  "home": "corpus:systemlynx:docs/ontology/services.md"
}] }
```

**The registry is truth and the vector space is derived** — the rule the note store already runs on
(`context.cjs:650`): a store rebuild loses nothing. `home` is the document whose stanza declared the
concept, and it is what makes retirement reach the store (`O-chunk-by-concept`).

**The one file survives being written, or none of this is truth.** `documents.json` lost 114 rows —
every arc in the system and 53 RFCs — to exactly this shape: a read that degraded to `[]` on any
error, read-modify-write on top of it, and `writeFileSync` straight at the real path creating the
unparseable file that started it. `electron/markdown/registry.cjs` carries the cure and
`concepts.json` takes the same three parts: reads may degrade to empty, WRITES go through a read that
THROWS rather than yielding `[]` and preserve bytes they could not parse, and every write is
temp-then-rename, and a store this file cannot read is COPIED aside before anything refuses, because
it is still the only copy of those rows.

A rebuild that re-derives the registry from the documents whose stanzas declared the concepts is the
other half, and it cannot exist until stanzas do (`O-concept-grammar`, RFC-085). Until then `home` is
recorded on every record so the rebuild has something to walk when it arrives, and the copy-aside is
what stands between a corrupt file and a permanent loss.

Neither derivation is in tension with the other: a dropped collection is re-embedded from the
registry, and a dropped registry is re-derived from the documents. One direction, two stages.

<decision label="The concept root is env-pinnable, so a suite cannot write his live store" id="d-concept-root-pin">
`concepts.cjs` resolves its directory as `process.env.AUTOBOT_CONTEXT_DIR || ~/.autobot/context`.

`context.cjs:58` hardcodes that path with no override, and a test requiring a module that writes under
`~/.autobot` writes the real store — measured: a suite put three junk rows into `documents.json` and
overwrote RFC-073's row with a fixture. The precedent is already there in `AUTOBOT_CORPORA`,
`AUTOBOT_PROJECTS_FILE` and `AUTOBOT_WORKLISTS_DIR`.

`context.cjs`'s own ROOT is not touched — that is a second change hiding inside this one.
</decision>

A re-declared `(id, scope)` is an UPDATE: the record is replaced and re-embedded, never appended
beside. `aliases` is how a merge keeps its history — the retired concept's name lands on the
survivor's list rather than dying, and lookup tries `id` first, then any record whose `aliases`
contains the asked name.

AND ALIASES REACH THE SEARCH, NOT ONLY THE LOOKUP — his instruction on the arc (9a2b7f5e), written
into this contract on his directive: *"sometimes you search something and you don't get the right
thing back — adding aliases into the search."* Each alias is embedded as an ENTRY VECTOR mapped to
its concept's id: semantic search runs over concept-body vectors AND alias vectors, answers resolve
to the concept, and the instrument's pairwise readings EXCLUDE alias vectors — a query phrased in a
name's vocabulary lands even where the body never uses that wording, while the geometry (`o14`)
stays a measurement of bodies against bodies.

<claim id="c-an-alias-reaches-the-search" kind="contractual" owner="autobot" reviewers="systemview-test">When an agent searches in an alias's vocabulary — words the concept's body never uses anywhere — the concept still comes back</claim>
<claim id="c-an-alias-is-never-a-concept-to-the-instrument" kind="contractual" owner="autobot" reviewers="systemview-test">While the instrument reads the concept space, an alias vector is never counted as a concept — not even an alias written to sit on top of another concept's body</claim>

<claim id="c-existence-is-a-lookup" kind="contractual" owner="autobot" reviewers="systemview-test">Upon an agent asking whether a concept exists by id and scope, it gets that concept back, or a no that names what nearly matched and in which scopes — never a ranked list with a score and never a bare empty answer</claim>
<claim id="c-the-set-is-enumerable" kind="contractual" owner="autobot">When an agent asks what one scope holds, it gets that scope's concepts complete — not a sample and not a ranked subset</claim>
<claim id="c-redeclaring-updates" kind="contractual" owner="autobot">When an agent saves a concept whose id and scope already exist, that concept is updated and no second one appears beside it</claim>
<claim id="c-a-merged-name-still-reaches" kind="contractual" owner="autobot">When an agent merges one concept into another, somebody searching the retired name still reaches the survivor</claim>
<claim id="c-a-rebuild-loses-nothing" kind="contractual" owner="autobot" reviewers="systemview-test">When the concept vector space is dropped and rebuilt from the registry, every concept an agent could FIND BY SEARCHING before is findable by searching afterwards</claim>

**Do these claims add up to the intent?** The intent of this section is that filing has one cheap,
certain first step and that the set can be walked. `c-existence-is-a-lookup` buys the certainty — a
definite answer rather than a score — and `c-the-set-is-enumerable` buys the enumerability the
certainty rests on, which is also what the cleanup campaign walks. `c-redeclaring-updates` and
`c-a-merged-name-still-reaches` cover the two ways a concept's name changes hands over time: the
same name arriving again, and a name being retired onto a survivor.

`c-an-alias-reaches-the-search` arrived after this set was first written, on his directive — aliases
reach the SEARCH and not only the lookup. It is the design moving with a decision rather than
drifting, which is what a living contract is for.

**It arrived as one sentence carrying two halves and has been split, because a red on it was ambiguous
between two unrelated defects.** `c-an-alias-reaches-the-search` fails when alias text is not in the
space at all; `c-an-alias-is-never-a-concept-to-the-instrument` fails when it IS in the space and the
geometry counts it. Opposite conditions, opposite fixes — one red would have told a reader nothing
about which they were looking at. Split, the first is a capability and the second is its blast radius.

**And splitting is what exposed a contradiction the single sentence hid.** The first half cannot be
satisfied unless alias text is embedded — words a body never uses can only match if something carrying
them is in the space — while §One collection said embedding runs on body and why. Those two sentences
disagreed and nothing reconciled them; §One collection now names both kinds of vector explicitly.

`c-existence-is-a-lookup` carries the MISS as well as the hit, in one sentence, because one call
answers both — a definite no and an informative no are the same look, and the informative half is
what RFC-092's gate turns into its forced-search step.

`c-a-rebuild-loses-nothing` was NOT in the first pass and this evaluation is what found it. The
section's load-bearing sentence is that the registry is truth and the vector space is derived, and
nothing claimed it. It is narrowed to what can actually break: a lookup reads the registry and a
traversal scans it, so neither can be harmed by dropping the vector space — only a SEARCH hit is at
risk, and a sentence covering all three modes would have read bigger than it was with two thirds of
it unfalsifiable.

What is still not here: nothing claims the on-disk shape of the record. That is deliberate — a
reader checking a JSON layout is checking below the level this speaks at, and every consequence of
the shape that anybody experiences is claimed above.

### One collection, not one per scope

`ctx-concepts`, through the existing `electron/apps/vectors.cjs`. Bodies only — no chunk ever enters
it, which is what makes the instrument's reading true.

One collection and not the note store's one-per-scope shape, because `o14`'s cross-scope reading
requires scoring a project concept against a system concept **inside one ranking** to call a
convergence at all, and collections are separate files searched one at a time (`read(collection)`,
`vectors.cjs:140`). Per-scope collections would make the cross-scope half of the reading a merge of
separately-ranked lists, which is a different measurement wearing the same name.

**Two kinds of vector live in this collection, and the distinction is the whole of it.** A concept's
OWN vector is its `body` + `why`, never its `label` or `id` — so homonyms with well-written bodies
separate in the space even where their names collide. Beside those sit ALIAS ENTRY VECTORS, added by
his directive above: they carry alias text, resolve to a concept id, and are EXCLUDED from every
pairwise reading.

So "bodies only" is about what the instrument MEASURES, not about what the collection holds. An alias
vector is a way in; it is never a thing the geometry compares. Stated here because §The record's alias
passage adds something to this space, and a reader meeting only this section would otherwise conclude
nothing but bodies are in it.

<claim id="c-only-concepts-in-the-space" kind="contractual" owner="autobot">While the concept space is searched, an agent never gets a documentation chunk back from it — only authored concept bodies, each carrying its age</claim>
<claim id="c-found-by-the-body-not-the-name" kind="contractual" owner="autobot" reviewers="systemlynx">When an agent searches the concept space, a concept whose BODY answers the question outranks one whose NAME merely contains the words of it</claim>

**Do these claims add up to the intent?** The intent is that concepts are compared against concepts,
so that a measurement taken over the set means something. `c-only-concepts-in-the-space` buys the
first half — nothing from the chunk index pollutes the comparison. `c-found-by-the-body-not-the-name`
buys the second: it is the only claim here that fails if the embedding input ever becomes the name.

It is deliberately NOT written as *"two homonyms with different bodies separate in the space."* That
sentence asserts a property of the embedding model rather than of this code — swap the model and it
reddens with nothing to tell a reader whether the code regressed or the model moved. What this design
decides is which TEXT is handed to the embedder, so the claim is written where the discriminator is:
a body that answers outranking a name that merely matches. `client` / `http-client` from RFC-096 §7
stays the pair worth watching it against.

**And it does not contradict the two alias claims, though a reader will reach for that.** A concept's
OWN vector is its body; an alias is a separately embedded ENTRY vector that resolves to the concept
and is excluded from pairwise readings — which the section above now states rather than leaving to be
inferred. So a name nobody authored as an alias buys nothing, and a name somebody did author buys a
way in: one guards the ranking, the other opens a door to it.

**The claims also constrain the mechanism jointly, which is the useful part.** The cheap way to
implement aliases is to append them to the body before embedding. That breaks all three at once: the
name would then ride the concept's own vector, and the alias would then count in the instrument's
convergence readings. No one of them catches it; together they forbid it.

What is not here: the choice of one collection over one per scope. That is structural and has no
consequence a user meets on its own — what it buys is felt in `c-up-the-ladder-is-one-ask` below and
in RFC-094's cross-scope findings, and it is claimed in both places rather than as an architecture
statement nobody can check.

### Scope as a search constraint, and the one change that makes it hold

`vectors.search()` already filters before it scores (`vectors.cjs:249`):

```js
let rows = data.records;
if (where && typeof where === "object")
  rows = rows.filter((r) => Object.entries(where).every(([key, val]) => r.meta && r.meta[key] === val));
return rows.map((r) => ({ …, score: cos(qv, r.vec) })).filter((r) => r.score >= min).sort(…).slice(0, k);
```

The filter runs on `rows`, ahead of `map`, `sort` and `slice` — so a record excluded by `where` never
occupies a rank slot. Exact-scope narrowing needs no new code: `where: { scope }`.

**What does not hold is the ladder.** `o15` rules that references flow UP: an ask in
`project:systemlynx` must see `system` concepts too. `where` matches one value per key by `===`, so
an up-the-ladder ask can only be two searches merged — 2`k` candidates ranked after the fact, which
is a post-filter wearing a pre-filter's name and fails the requirement it was written to satisfy.

So `where` values gain a list form:

```js
rows = rows.filter((r) => Object.entries(where).every(([key, val]) =>
  r.meta && (Array.isArray(val) ? val.includes(r.meta[key]) : r.meta[key] === val)));
```

`{ scope: ["system", "project:systemlynx"] }` is then one pre-filtered comparison. A string value
behaves exactly as before, so every existing caller is untouched by construction.

**And the denominator is smaller than it looks, which was measured rather than assumed.** Exactly two
places in the tree pass a `where` to `search`: the corpus search (`docs.cjs:629`, `{ source }`) and
the MCP tool search (`discovery.cjs:192`, `{ server }`). The note search (`context.cjs:784`) passes
none at all, and `docs.cjs:499`, `:523` and `:532` — cited here in the first draft as callers — reach
`replaceWhere`, whose own predicate this change does not touch. So the risk is two string-valued
callers and one function that was never edited.

<claim id="c-scope-constrains-the-comparison" kind="contractual" owner="autobot" reviewers="systemview-test">When an agent narrows a concept search to one scope, the answers come back ranked against only that scope's concepts — an out-of-scope near-twin never appears and never displaces anything</claim>
<claim id="c-up-the-ladder-is-one-ask" kind="contractual" owner="autobot" reviewers="systemview-test">When an agent working inside a project asks the concept set a question, it gets that project's concepts and the system's in one ranked answer rather than two lists stitched together</claim>
<claim id="c-named-callers-return-what-they-returned" kind="contractual" owner="autobot" reviewers="systemview-test">When an agent runs the note search, a corpus search or the tool search against a fixed set of records, each returns exactly the results it returned before the list-form `where` landed</claim>

**Do these claims add up to the intent?** The intent is that narrowing changes what is COMPARED
rather than what survives a comparison. `c-scope-constrains-the-comparison` states it from the
asker's side, which is the only side it is observable from, and `c-up-the-ladder-is-one-ask` extends
it to the case the ladder creates — the case that cannot be served by two merged searches without
losing the property.

`c-named-callers-return-what-they-returned` also came out of this evaluation, and it is the claim
standing under the riskiest decision in the plan: the approval block names the list-valued `where` as
the piece most worth rejecting precisely because it moves a primitive every note and corpus search
already runs through. The prose answers that objection "by construction" — a string value behaves
exactly as before — and **a code-reading is the argument, not the evidence; replacing it is what a
claim is for.** The claim names the tool search as well as the note and corpus searches, because
walking the tree for who actually passes a `where` found `discovery.cjs` and found that three of the
four call sites first cited here were never on this code path at all.

So it is bounded to a denominator rather than written as *"nothing changed"*: a universal negative
over the whole system has no finite spec that pays it, and would read met on partial evidence in
exactly the place a reader least wants false comfort. Named callers, a fixed fixture, byte-identical
result sets.

### Concepts are positional; corpora are carried — two audience mechanisms, deliberately

A corpus's audience is an ASSIGNMENT — the `agents` field, `everyone` or named slots, chosen per
corpus, and unscoped chunk search reads only what a session carries. Concept visibility is
POSITIONAL — the scope ladder answers it from where the asker stands: an unscoped concept search
reads `system`, the session's `project:`, and its own `agent:` slot, with nothing assigned and no
carry list, exactly as the note store's scopes work today. Concepts do not piggyback on carriage,
and carriage gains no concept-side twin.

The two compose at one seam and the standing rule already answers it: a `docs=` pointer NAMES its
corpus, and naming a corpus has always read it regardless of carriage — so a concept found by
ladder delivers prose from a corpus the asker does not carry, because the address names it.
Carriage keeps gating what it gates today: the unscoped chunk search, the fallback layer behind
concepts. Same shape as the sibling ruling (RFC-085 `d-sibling-hop`): unasked, you see your ladder;
asked by name — a scope-qualified concept, a named corpus — you reach anything.

### One address grammar, one resolver

`concept:<id>` resolves in the asking scope; `concept:<scope>:<id>` crosses the ladder. `to=` on a
relation and `ref=` on a `<uses>` take the same shape (RFC-085, ruled 2026-12-24). One function,
`resolveRef(ref, fromScope)` → `{ id, scope } | null`, used by traversal, by the write gate's
edge-building, and by the pointer checker.

<claim id="c-one-address-shape" kind="contractual" owner="autobot">Upon an agent handing a concept address to the store — plain inside its own scope, or scope-qualified across the ladder — it resolves the same way whether it came from a relation or from a reference</claim>

**Do these claims add up to the intent?** One claim, because one look answers the whole section: the
same two spellings resolving identically from both slots is all this section decides. Which verbs the
resolver is then wired into belongs to RFC-092 and RFC-093 and is claimed there, where somebody can
see it being used.

### Edges are stored once and traversed from both ends

A relation lives on the source concept's record and nowhere else. The reverse direction is derived by
scanning the registry — affordable precisely because the registry is one enumerable file, and
correct because there is no second copy to drift. A cross-scope edge is stored once, on the source,
and answers from the target's side through the same scan.

<claim id="c-an-edge-reads-from-both-ends" kind="contractual" owner="autobot">When an agent writes an edge from one concept to another, somebody standing at the far concept can read it too, and nobody wrote it twice</claim>

**Do these claims add up to the intent?** The section promises an edge stored once and traversable
from either end, and both halves are one look — read it from the far side, then check there is no
second copy. They are deliberately in one claim rather than two, because a stored-once edge that
cannot be read backwards and a readable edge stored twice are each only half the thing, and nobody
would check one without the other.

What is not here, on purpose: any statement about traversal cost. The design declines adjacency and
hub optimisation on systemlynx's measured fan-out, so there is no performance promise to make, and a
claim inventing one would be a contract nobody designed.

### The dial log

`~/.autobot/context/concept-usage.jsonl`, **append-only**, one line per dial:
`{ id, scope, ts, by, how }` where `how` is `lookup` · `search` · `traverse`. `by` is stamped by the
harness from the session's identity, never sent by the model — the same rule as `by:` on a write.

Append-only for the reason the note usage log already carries (`context.cjs`, `bumpUsage`):
read-modify-write on one JSON file loses concurrent increments, and the loss is not uniform noise —
busy agents collide most, so the most-used records undercount and any decay built on the counts
sinks exactly the wrong ones.

The log is raw material. `HELD` versus `TOUCHED` is `O-loop-context-concepts`; the monitor surface is
room 1's. Neither is here, and the store knows nothing about rendering.

<claim id="c-every-reach-is-in-the-record" kind="contractual" owner="autobot">When two agents reach for concepts at the same moment, both reaches are in the record afterwards and each names the session that made it — neither is lost to the other's write</claim>

**Do these claims add up to the intent?** The intent is that who reached for what is recoverable, and
the claim carries the concurrency case rather than the quiet one — a single dial being logged is
contained in it, and simultaneous dials are where the append-only decision is either honoured or
lost. Writing the easy case instead would have produced a claim that passes while the property it
exists for is broken.

It says TWO agents rather than N on purpose. `by` is stamped by the harness from session identity and
never sent by the model, so dials driven from one identity would assert the field is populated rather
than that it discriminates — two identities is the smallest case that tells those apart, and the
claim is written at that case so its spec cannot pass by filling a column.

What is not here: HELD versus TOUCHED, which is RFC-095's, and anything a monitor surface renders,
which is room 1's. This section produces the raw material for both and promises neither.

### The `concepts` verb

`TOOL_NAMES` (`context.cjs:56`) gains `"concepts"` and `toolsFor` gains the door. One verb, exact in
and structure out — the navigating door beside `context()`'s asking door, never a second way to ask a
question:

| asked with | answers |
|---|---|
| `id` (+ `scope`) | the concept, or a REFUSAL naming the nearest existing concepts and the scopes they sit in |
| `scope` alone | every concept in that scope — ids, labels, edge counts |
| `ref` | the concept at an address, plus every relation into and out of it |
| `question` + `scope` | semantic search over concept bodies: authored blocks, each with its age |
| `converging: true` (+ `scope`) | the converging pairs currently in the set |

The refusal on a miss is the load-bearing half: a lookup that fails says what nearly matched, which
is what the write gate turns into its forced-search step.

`converging` ships the READING — the pairs, with their scores and scopes. Turning a reading into
scope-tagged structured findings with their three cross-scope interpretations is
`O-geometry-instrument`, and the instrument has no write path to the set.

<decision label="The pairwise reading needs the passage vectors, so vectors.cjs grows a read-only accessor" id="d-raw-vectors">
`vectors.raw(collection, where)` returns records with their vectors, and `vectors.similarity(a, b)` is
the same cosine the search uses. Both read-only, no embedding.

`search` cannot serve a reading that compares records against EACH OTHER. bge is trained
asymmetrically — queries carry an instruction prefix and passages do not — so embedding one concept's
body as a QUERY and scoring it against the others measures something else, and it is not even
symmetric: A against B would not equal B against A. The passage vectors are already on disk.

`similarity` is exposed beside it because a caller handed vectors and no way to compare them writes
its own cosine loop, and two cosine implementations is how one of them quietly stops normalising.
`O-geometry-instrument` reads through these same two doors, which is why they are on the store that
owns the file rather than copied into the instrument.
</decision>

<claim id="c-a-duplicate-is-found-by-asking" kind="contractual" owner="autobot">When an agent asks which concepts in a scope have drifted close together, it gets those pairs with their scores — so a concept written twice is found by asking rather than by somebody happening to notice</claim>

**Do these claims add up to the intent?** `c-a-duplicate-is-found-by-asking` claims the reading this
store emits, as distinct from the classified findings RFC-094 builds on top of it. It is written as
the outcome rather than as the door's return shape — a concept written twice being *found* rather
than *noticed* — because the objective it serves is that the health of the set is readable, and a
sentence describing the return value reaches the API instead of the point.

The refusal is claimed in the record group, in `c-existence-is-a-lookup`, because the hit and the
miss are one call and one look.

What is not here: the verb's parameter table, row by row. Browsing is claimed in the record group,
traversal in the edges group, and searching in the two groups above — so the door is claimed through
what somebody gets from it rather than as a list of arguments, which is the level a reader can
actually check.

### The door the claims are checked through

Nothing on the shell's `Plugin` service reaches the context store — its 33 methods cover docs, tests,
actions, files, git and views, and `SystemView` there is the logging namespace. The store is reachable
only through MCP tools, and a spec names a namespace on a running service rather than a tool or a file
path. So a `concepts` facilitator on the shell is a FILE OF THIS DESIGN, not a testing afterthought:
the shell already hosts `context.cjs` in-process and `Plugin` is a module on that same shell, so the
wrap is a thin pass-through — but without it this plan ships a contract with nothing able to discharge
it.

It carries no logic. Every refusal, every threshold and every ordering decision stays in
`concepts.cjs`; the facilitator exists so the claims above have a namespace to address.

### Files

| | |
|---|---|
| `electron/agents/concepts.cjs` | new — the record, the registry, lookup, search, traversal, the dial log |
| `electron/apps/vectors.cjs` | list-valued `where`; a read-only `raw` + `similarity` for the pairwise reading |
| `electron/agents/context.cjs` | `TOOL_NAMES` + the `concepts` door in `toolsFor` |
| `electron/agents/shellService.cjs` | a `Concepts` namespace wrapping the store's read and write surface — the namespace the claims address |
| `tests/concepts.js` | the proofs, through the MCP handler as well as the module |

Every harness file is `.cjs`; the test reaches in through `createRequire`.

## Slices, in order

1. **The record, the registry and exact lookup — with the facilitator** — `concepts.cjs` with no
   vectors at all, and the `Concepts` namespace in front of it. Existence becomes a lookup, provable
   without embedding anything. First because `O-write-gate` needs the exact existence check and
   nothing else from this objective: shipping one slice unblocks a whole objective. The facilitator
   lands in this slice rather than last, because every claim in this document addresses it and a
   contract whose door arrives at the end is a contract nothing can discharge until the end. **It
   exists for the claims, not for the feature** — nothing in the store needs it, and a later reader
   should not mistake it for surface area nobody asked for.
2. **The vector space and the scope constraint** — `ctx-concepts`, the list-valued `where`, body-only
   embedding. Proven by a planted out-of-scope near-twin that a global search ranks and a narrowed
   search never does, with the narrowed scores read off a comparison the twin was absent from.
3. **The `concepts` verb** — after the operations exist, because a door that teaches agents to call
   operations which are not there costs more than a missing door.
4. **The dial log and the converging-pairs reading** — last; both read a set that by then has
   contents.

## What this does NOT add

No write gate, no forced search on `remember()`, no echo (`O-write-gate`). No chunking by span, no
indexing-as-registration, no pointer checker (`O-chunk-by-concept`). No structured findings
(`O-geometry-instrument`). No loop-context tenancy and no held set (`O-loop-context-concepts`). No
blocks, no renderer, no meta-ontology corpus (`O-concept-grammar`, RFC-085). No seed content
(`O-seed-system`). No migration of existing notes and no change to the chunk index, whose end state
is the cleanup campaign's outcome. No reasoner.

<approval ask="Approve RFC-091 — concepts get their own space, and existence becomes a lookup?" verdict="approved">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is the **list-valued `where`** in §Scope as a search constraint. It
changes a shared primitive every corpus and note search already runs through, to serve one
requirement. If an up-the-ladder ask is instead allowed to be two searches merged, this RFC keeps its
shape but loses the requirement that narrowing changes what is COMPARED — and that requirement is the
one the geometry instrument's verdicts rest on, so it would be worth saying out loud that we are
trading it away rather than letting it lapse.
</approval>

## Claims

**Sixteen, placed beneath the sections they check.** The walk, section by section, so the press has
something to be judged on — a section with nothing to check is a stated answer here, not a silence:

| section | claims | |
|---|---|---|
| The objective | — | the aim; nothing to check |
| The problem, as what it costs now | — | measured cost; nothing to check |
| The record, and what is truth | 7 | `c-an-alias-reaches-the-search` · `c-an-alias-is-never-a-concept-to-the-instrument` · `c-existence-is-a-lookup` · `c-the-set-is-enumerable` · `c-redeclaring-updates` · `c-a-merged-name-still-reaches` · `c-a-rebuild-loses-nothing` |
| One collection, not one per scope | 2 | `c-only-concepts-in-the-space` · `c-found-by-the-body-not-the-name` |
| Scope as a search constraint | 3 | `c-scope-constrains-the-comparison` · `c-up-the-ladder-is-one-ask` · `c-named-callers-return-what-they-returned` |
| One address grammar, one resolver | 1 | `c-one-address-shape` |
| Edges stored once, traversed both ends | 1 | `c-an-edge-reads-from-both-ends` |
| The dial log | 1 | `c-every-reach-is-in-the-record` |
| The `concepts` verb | 1 | `c-a-duplicate-is-found-by-asking` |
| The door the claims are checked through | — | the namespace every claim above addresses; claimed through them |
| Files | — | a table of paths |
| Slices, in order | — | landing order; the proofs it names belong to the claims above |
| What this does NOT add | — | non-goals, by definition unclaimed |

**Two came from the per-group evaluations rather than the first walk** — `c-a-rebuild-loses-nothing`
and `c-named-callers-return-what-they-returned`. Both were load-bearing sentences in the prose that
nothing checked: the registry-is-truth rule, and the answer to the approval block's own named
objection. Promoted before this press rather than recorded as remainders.

**The kinds were not declared by the author.** The statements went out bare to a blind pass, because
every step down from contractual exempts the author from writing a spec and that makes it the one
judgment the author has an interest in. The pass returned **contractual on every one**, and that decision is WRITTEN ON each claim rather
than left to silence. The two are not the same thing: a bare claim renders `contractual?` in the
window, where the question mark means nobody chose — so leaving a decided classification bare reads
as the step having been skipped.
`c-an-alias-reaches-the-search` landed after that pass and has been sent to it on the same footing;
until it answers, the claim reads contractual by silence, which is the strict tier and not a
convenience.

**It also returned a finding that changed the design rather than a classification**: every one of
these is contractual on the strength of a facilitator that did not exist and was named nowhere in the
plan — hence §The door the claims are checked through, and the facilitator moving into slice 1. Four
statements were rewritten on its reading: the hit and the miss merged into one call, the name-versus-body
claim moved off the embedding model's behaviour and onto the input this design actually chooses, the
dial-log claim pinned to two identities so its spec cannot pass by filling a column, and the
shared-primitive claim bounded to named callers instead of asserting a universal negative.

<approval ask="Is this the complete list of claims for RFC-091?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.

What no single group buys, and is deliberately absent: nothing claims the LANDING ORDER — that slice
one alone unblocks `O-write-gate` is a fact about sequencing, not a behaviour anybody can walk — and
nothing claims what a monitor surface renders from the dial log, which is room 1's to claim where it
is seen.
</approval>

