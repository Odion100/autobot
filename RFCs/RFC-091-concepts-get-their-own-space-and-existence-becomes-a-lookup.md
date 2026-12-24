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

A re-declared `(id, scope)` is an UPDATE: the record is replaced and re-embedded, never appended
beside. `aliases` is how a merge keeps its history — the retired concept's name lands on the
survivor's list rather than dying, and lookup tries `id` first, then any record whose `aliases`
contains the asked name.

### One collection, not one per scope

`ctx-concepts`, through the existing `electron/apps/vectors.cjs`. Bodies only — no chunk ever enters
it, which is what makes the instrument's reading true.

One collection and not the note store's one-per-scope shape, because `o14`'s cross-scope reading
requires scoring a project concept against a system concept **inside one ranking** to call a
convergence at all, and collections are separate files searched one at a time (`read(collection)`,
`vectors.cjs:140`). Per-scope collections would make the cross-scope half of the reading a merge of
separately-ranked lists, which is a different measurement wearing the same name.

Embedding runs on `body` + `why`, never on `label` or `id` — so homonyms with well-written bodies
separate in the space even where their names collide.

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
behaves exactly as before, so every existing caller — `docs.cjs:499`, `:523`, `:532`, the note
search — is untouched by construction.

### One address grammar, one resolver

`concept:<id>` resolves in the asking scope; `concept:<scope>:<id>` crosses the ladder. `to=` on a
relation and `ref=` on a `<uses>` take the same shape (RFC-085, ruled 2026-12-24). One function,
`resolveRef(ref, fromScope)` → `{ id, scope } | null`, used by traversal, by the write gate's
edge-building, and by the pointer checker.

### Edges are stored once and traversed from both ends

A relation lives on the source concept's record and nowhere else. The reverse direction is derived by
scanning the registry — affordable precisely because the registry is one enumerable file, and
correct because there is no second copy to drift. A cross-scope edge is stored once, on the source,
and answers from the target's side through the same scan.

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

### Files

| | |
|---|---|
| `electron/agents/concepts.cjs` | new — the record, the registry, lookup, search, traversal, the dial log |
| `electron/apps/vectors.cjs` | list-valued `where` |
| `electron/agents/context.cjs` | `TOOL_NAMES` + the `concepts` door in `toolsFor` |
| `tests/concepts.js` | the proofs, through the MCP handler as well as the module |

Every harness file is `.cjs`; the test reaches in through `createRequire`.

## Slices, in order

1. **The record, the registry and exact lookup** — `concepts.cjs` with no vectors at all. Existence
   becomes a lookup, provable without embedding anything. First because `O-write-gate` needs the
   exact existence check and nothing else from this objective: shipping one slice unblocks a whole
   objective.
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

<approval ask="Approve RFC-091 — concepts get their own space, and existence becomes a lookup?">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is the **list-valued `where`** in §Scope as a search constraint. It
changes a shared primitive every corpus and note search already runs through, to serve one
requirement. If an up-the-ladder ask is instead allowed to be two searches merged, this RFC keeps its
shape but loses the requirement that narrowing changes what is COMPARED — and that requirement is the
one the geometry instrument's verdicts rest on, so it would be worth saying out loud that we are
trading it away rather than letting it lapse.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-091?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

<approval ask="Is RFC-091 in shape to be read — the document, not the design?">
The work manager's press, and it is on the DOCUMENT: the leaf and its attributes, the glance, the
Terms block, and the ABSENCES — no provenance stamps, no narration, no change log.

Nothing here is a judgement about the design or about the claims; those are the two blocks above.
Pressable from the moment this file exists, so it never sits in series behind either of them.
</approval>
