# RFC-092 — remember() requires a concept, and every save echoes where it landed

<rfc id="RFC-092" arc="ARC-003-O-write-gate"/>

<claims/>

**Terms**

- **`the gate`** — the required concept step inside `remember()`: an exact existence check before the write
- **`the echo`** — the verb's return value carrying the nearest concepts to what was just saved
- **`observation`** — a note filed under a concept, rather than beside it in a flat scope
- **`coining`** — creating a concept that did not exist, as an act distinct from naming one that does
- **`behavioural concept`** — a concept about how to work, whose material is reviewed by its own standards
- **`ECHO_FLOOR`** — the declared score below which the echo stays silent
- **`layer`** — which shelf answered a question: the concept set, the chunk index, or neither

## The objective

From `ARC-003-O-write-gate`:

- Filing something has one cheap, certain first step, so the store converges instead of growing.
- A writer sees what their save landed next to, at the moment it lands, while they can still act on it.
- Naming a concept that exists and coining one that does not are distinguishable acts.
- A question is answered from what the system knows a thing IS before it is answered from prose
  about it, and the answer says which of those happened.
- An answer that comes back empty says which kind of empty it is.
- Correcting a near-duplicate stays the writer's decision.

## The problem, as what it costs now

**The store grows and does not converge.** `remember()` does run a near-duplicate check — one
`vectors.search(p.collection, …, { k: 1, min: NEAR_DUP })` at `context.cjs:749` — and the door does
relay it (`context.cjs:1019`, `var r` deliberately outliving its branch, so the advisory survives the
destructure). The mechanism works. What bounds it is reach: `NEAR_DUP` is `0.8`, `k` is `1`, and the
search runs against **one collection — the scope being written to** (`place()`, `context.cjs:60`). A
note restating a system convention inside `agent:<slot>` is compared against that slot's notes and
nothing else, so it collides with nothing and lands clean.

Measured: `owb8` and `3lal` carried one rule in two wordings for forty days, converging only when a
maintenance pass merged them by hand. Three consecutive maintenance passes over this store found not
one status note to prune — the store is not full of rot, it is full of near-neighbours nobody was
shown.

**And nothing makes a concept's existence visible at the moment it matters.** `owb8` held the
leaf-children rule for forty days and was read once, while that rule was rediscovered the hard way
across five block defects on three dates. The answer was written down the whole time. Asking was the
step nobody took, because nothing required it.

**An empty answer has four meanings and one wording.** `context()` returns *"Nothing recorded scores
above 0.45 for that"* (`context.cjs:1099`) whether the subject is unrecorded, recorded under other
words, or covered by prose no concept claims. The fourth meaning — the embedder is down — is already
separated, and correctly: the code throws rather than returning `[]`, because *"a confident zero
instructing the model to re-derive things we already know"* was a measured failure. Three of the four
remain collapsed.

Measured in this session: asked about the concept model, the store returned six unrelated notes, and
I recorded the area as unrecorded. The same subject returned at **0.81** from a corpus I had not
named. The wording told me *nothing matched that phrasing*; what it could not tell me was that a
shelf existed which had not been asked.

## Design

### The gate, inside the verb

`remember()` gains a required `concept` parameter. The motion becomes: resolve the concept, then
write — the write never begins against an unresolved name.

```js
async function remember(scopes, { text, title, scope, pointer, supersedes, concept, coin }) {
  …
  const hit = concepts.lookup(concept, p.scope);          // exact, (id, scope), aliases included
  if (!hit && !coin) return refusal(concept, p.scope);    // nearest concepts + the doctrine pointer
  if (!hit && coin)  await concepts.coin(concept, p.scope, { by: scopes.by });
```

**The lookup is exact and costs no embedding** — a read of `concepts.json` (RFC-091), matching `id`
first and then any record whose `aliases` contains the asked name. Forgiving where the home stays
one.

**Coining is its own visible path.** A `concept` that resolves to nothing is REFUSED, not created.
`coin: true` is the separate act, and the refusal names it — so a typo produces a refusal listing the
near names, never a silent new drawer. This is the whole of requirement *"a typo'd concept name does
not silently coin a new drawer"*: the only path that mints one is the one that says it is minting one.

**The refusal carries three things**: the nearest existing concepts with their scopes, the dialable
address of the meta-ontology's doctrine on what earns a concept, and the `coin` parameter. A refusal
naming only a missing parameter teaches the parameter; this one teaches the model.

**`concept` is scalar, never a list.** `o16`'s one-home rule is structural here — there is no
list-valued form to pass, so an observation cannot have two homes by construction rather than by
convention.

### The echo

The return gains `concepts`: the nearest concepts to the saved text, by vector, out of `ctx-concepts`
(RFC-091) — across every scope the session can see, which is where the current near-dup check stops
short.

```js
return { id, scope: p.scope, near: near[0] || null, concept: hit, concepts: echo };
```

`echo` is silent below **`ECHO_FLOOR = 0.62`** — declared beside `FLOOR = 0.45` and `NEAR_DUP = 0.8`
(`context.cjs:62`), between them because the echo is neither a search result nor a block: it is worth
showing when a writer would want to look, and worth hiding when a clean save would be made noisier by
it. A clean save reads exactly as it reads today.

**The door relays the whole result.** The echo is composed in the verb and passed through by the
handler, the way `r.near` already is — a handler that hand-picks fields off a verb's answer while its
success string stays unconditional is the measured way an advisory disappears without a trace.

The echo is also the geometry instrument at save grain: a concept that comes back hot save after save
is the fold signal, fired for free at the moment of writing, with nobody scheduled to look.

**The verb never blocks on similarity.** A near-duplicate is undone by the writer, with `supersedes`
or `forget` — refusal is for structure the machine can verify, judgement stays with the person who
can make it.

### Observations land under the concept — and the note stays the unit

A save is no longer "store this text" — it is "file this knowledge into the model," and every save
is one of four writes: ON a concept (an observation — the common case), IN a concept (a correction —
the echo surfaces that the new thing amends the body rather than adding beside it, and the writer
edits the body through the concept's own update path), BETWEEN concepts (an edge — the purely
relational fact, written as a relation instead of buried as prose), or AS a concept (coinage, the
true miss). There is no fifth case where text floats free: the free-standing note ends, which is
what "the store converges instead of growing" means at write time.

Observations live STORE-SIDE, beside the concept — his ruling: *"store side beside the concept"* —
never as edits to the authored ontology document, whose body stays what a person wrote. And the
two-shelf pipeline recurs one level down: observations are the raw material, the concept BODY is the
crystal — context-maintenance's pass (RFC-088) folds load-bearing observations into the body and
retires the folded, exactly the notes-into-corpora motion at the new grain, rendered under the
concept with ages until then.

The requirement reads *"the fourth observation lands on the concept, not beside it as a fourth note."*
Taken literally — the text becoming a field on the concept record — it breaks four verbs and a human
surface: `list`, `forget(id)`, `remember(id=)`, the decay in `search()` and the usage log all address
NOTES by id, and *"his surface edits NOTES, never vectors"* (`context.cjs:10`).

So the filing changes, not the object:

- the note record gains `concept: { id, scope }`, written at save;
- the concept record gains `observations: [<note id>]`, appended at save;
- `list` and `context()` group a concept's observations under it instead of listing them flat.

The fourth observation lands **under** the concept — one home, one addressable note, nothing in the
note store losing its identity.

### Bare mentions become edges

After the write, the body is scanned for the ids and aliases of concepts in the scopes the session
can see; each match becomes a relation on the saved concept, stored once on the source (RFC-091). No
second parameter, and no new authored form — `<uses>` stays the authored way to say it, this is the
inferred one.

### `context()` answers concept-first, and says which layer

```
subject → concept set (ctx-concepts, scope-constrained)
        → hit:  the authored block, with its age, its why, its docs=/from= as onward leads
        → miss: chunk search, as today
```

A chunk that comes back from a stanza'd document arrives **under the concept owning its span**, with
that concept's why and edges as onward leads — so an answer arrives oriented rather than as a naked
excerpt. The span is `O-chunk-by-concept`'s; this consumes it and degrades to today's behaviour for
any document without one.

**The answer names its layer, and the empty answer splits four ways, not three:**

| | |
|---|---|
| concept hit | the set knew what this IS |
| chunk hit, no concept covers the span | a coverage finding, fired for free |
| true miss | nothing in either shelf |
| store unavailable | already distinct, already a throw — not an empty answer and never collapsed into one |

The arc asks for three. The fourth is in the code, load-bearing, and keeping it separate is the point
of its comment.

### The behavioural line

When the resolved concept is behavioural — itself, or by an `is-a` edge to a behavioural concept —
the save's return carries one line: that behavioural material is reviewed by these standards, with
the dialable pointer. Once per save, no scale, no evaluator.

### Files

| | |
|---|---|
| `electron/agents/context.cjs` | `remember()` gains the gate and the echo; `search()` goes concept-first; the empty answer splits; `ECHO_FLOOR` |
| `electron/agents/concepts.cjs` | `lookup`, `coin`, `nearest`, `observations` (RFC-091) |
| `tests/context-gate.js` | the proofs, through the MCP handler as well as the module |

### What the gate costs

`o12`'s constraint is that the gate must cost what `remember()` costs today, because a heavy gate gets
routed around. Measured against the existing code: the exact lookup is a JSON read and embeds
nothing. The echo adds one `vectors.search`, which embeds the query once — exactly what `context()`
already pays per scope, since it embeds the same question once for every target
(`context.cjs:784`). One additional embed per save, against a verb that already performs two.

## Slices, in order

1. **`concept` required, the refusal, the visible coining path** — needs only RFC-091's slice 1, the
   exact lookup. The whole convergence argument rests on this one step, and it ships without any
   vector work at all.
2. **The echo** — needs RFC-091's slice 2. Proven with a case on each side of `ECHO_FLOOR`, and with a
   clean save read back to show it costs nothing.
3. **Observations under the concept, and bare-mention edges** — after the gate, because there is no
   concept to file under until naming one is required.
4. **`context()` concept-first and the four-way answer** — the read path, last among the write
   changes, because the set has to have contents before answering from it first is an improvement.
5. **The behavioural line** — smallest, and independent.

## What this does NOT add

No concept store, registry, vector space or `concepts` verb (`O-concept-store`, RFC-091). No span
cutting, no indexing-as-registration, no pointer checker (`O-chunk-by-concept`). No structured
findings (`O-geometry-instrument`). No loop-context tenancy (`O-loop-context-concepts`). No blocks or
renderer (`O-concept-grammar`, RFC-085). No injection: nothing here makes a concept arrive unasked —
the echo reaches the write path and nothing else, which is the arc's stated limit. No migration:
existing notes keep answering, and dispositioning them is the cleanup campaign's.

<approval ask="Approve RFC-092 — remember() requires a concept, and every save echoes where it landed?">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is **§Observations land under the concept**. The objective's wording
is that the fourth observation lands ON the concept, and I have read that as filing rather than as
absorption — the note keeps its id, its file and its place in `list`, `forget` and his editing
surface, and the concept gains a reference to it. If the intent was genuinely that a concept absorbs
its observations, then the note stops being the addressable unit, four verbs and a human surface move
with it, and this RFC is the wrong shape rather than a slice short.

Second, smaller: `ECHO_FLOOR = 0.62` is a judgement with no measurement behind it yet. It sits where
it does by argument, not by data, and slice 2 is where it should be set from what the set actually
looks like.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-092?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

