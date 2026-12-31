# The one read door drops the docs half's refusal, so a bad corpus name reads as an empty shelf

<gap id="G-196" by="buAPI" subscribe="autobot|buAPI" accepted="2026-12-31"/>

**The engine refuses correctly. The door in front of it throws the refusal away.**

`docsEngine.search` already does the right thing — `electron/agents/docs.cjs:917`:

```js
if (named && !wanted.length)
  return { error: `no corpus "${refs.map((r) => r.name).join('", "')}"`, corpora: all.map((c) => c.name) };
```

It even returns **the list of every real corpus name**, which is the whole fix for a typo. And three
lines on, `:920` computes `unknown` under a comment that states this gap's thesis outright:

> `// A name that resolves to nothing, beside names that do, is SAID — a typo that reads as an empty`
> `// corpus answers wrong forever.`

`context()` — the one read door (RFC-100) — calls it at `electron/agents/context.cjs:2515` and reads
two keys off the result:

```js
const r = await docs.search({ q: question, corpus, source, limit: k, as: identity.slot || null });
sections = (r && r.results) || [];
withheld = (r && r.withheld) || [];
```

**`r.error` is never read.** A refusal carries no `results`, so `sections` becomes `[]` and the
composed answer renders the chunk half as *nothing matched* — while the engine is holding a sentence
that names the mistake and lists the alternatives.

The `catch` immediately below is the proof the channel was known:

> `// a corpus that was never indexed answers through r.error, never a throw — a throw`
> `// here is the store itself (embedder, vectors), and it must not read as empty`

That comment is correct and the line above it does not act on it.

## Measured

2026-12-31, during buAPI's G-195 registry walk, twice, on near-identical questions:

| call | answer |
|---|---|
| `context(q, {corpus: "buAPI-doc-registry:rfcs\|arcs\|gaps"})` | concept layer, notes layer, **no chunk layer at all** |
| `context(q, {corpus: "buapi-doc-registry:rfcs\|arcs\|gaps"})` | **6 chunks**, top hit 0.79 |

The only difference is the case of the corpus name. `kind: "docs"` does not help — with the wrong
case it still answered from concepts and returned no documentation, so narrowing to the half you
want does not convert the miss into a refusal.

**The corpus names do not match the project codes.** `docsList` prints `buapi-doc-registry`,
`buapp-doc-registry`, `bustudio-doc-registry` — all lowercase — while the codes are `buAPI`,
`BUApp`, `BUStudio`. Every procedure that instructs an agent to search `<project>-doc-registry` is
therefore one obvious substitution away from silence.

## What it costs

`gap-processing` §1 and `rfc-authoring` §1 both **open** with this call, and both read an empty
result as a NEGATIVE FINDING — *"nothing designs this subject"* — which is the licence to file a
duplicate gap or to design something already designed. So the cost is not a missing answer; it is a
confident wrong conclusion in the one procedure whose entire purpose is to avoid duplicating a
settled design. The same silence already cost a duplicate RFC-74 before deletion, through the other
cause (a corpus that did not exist, fixed for the common case by G-45's `ensureRegistryCorpora`).

This is the third member of a family the store already names: a surface rendering *"there is nothing
here"* when the question was refused or unusable — it describes what it GOT rather than what it
ASKED.

## What would close it

Read `r.error` where `r.results` is read, and surface it in place of the chunk layer rather than
beside an empty one. The payload to render is already built: the message names the bad name and
`r.corpora` carries every real one, so the answer can say *no corpus "buAPI-doc-registry" — did you
mean buapi-doc-registry?* without a lookup. `r.unknown` covers the mixed case, where one good name
rides beside one typo and today the good one's hits make the answer look complete.

**Not asked for:** case-insensitive corpus matching. Silently accepting a wrong name is a second way
to be unable to tell what was searched, and the refusal is the thing with teeth.

## Claims

> ### THE PROOF ROUTE TO EXCLUDE BY NAME — from the blind pass, 2026-12-31
>
> All three kinds above were set by a blind classification pass, not by the filer and not by the
> acceptor. It returned one finding that bears on how these are proved, and it is recorded here
> because it would otherwise be discovered by a green claim.
>
> **`systemview/modules/Test.js:651` (`Test.corpusAsk`) is a FOURTH reader of `docs.search`, it calls
> the engine directly, and it already reads `error` — `error: (r && r.error) || null`.** A saved spec
> written through that door passes **today, with no fix anywhere**, for claims 1 and 2. That would
> mark both met while both agent-reachable doors still misreport. It is also the doctrine failure
> the claim-kind law names outright: a step pressing a dev facilitator is a behavioural check wearing
> the contractual kind.
>
> So `corpusAsk` is the door to EXCLUDE when these claims are proved. The one thing it is good for is
> as a **negative control** — it carries no `unknown`, so it cannot be mistaken for proof of claim 3.
>
> Three further notes from the same pass, each a wording fact rather than a design objection:
>
> - **Claim 1 says the documentation half is "empty"; the code makes it ABSENT.** `context.cjs:2674`
>   guards the layer with `if (sections.length)`, so the CHUNKS layer is omitted entirely rather than
>   rendered empty. A spec asserting "empty" literally would assert a shape that does not occur.
> - **Claim 2's clause after the comma carries an unset threshold.** Today's payload lists every
>   corpus name, under which the right one is present and a reader may still not pick it out; the
>   design's did-you-mean makes it one substitution. Both readings satisfy the sentence. Narrow it to
>   "carries the existing corpus names" and let the did-you-mean be its own claim, or say "names the
>   nearest existing corpus" and assert that.
> - **Claim 3 binds no door.** Unlike 1 and 2 it does not say `context()`, so whichever caller a
>   prover picks satisfies it. It is also silent on a bad SUBSCOPE — `unknown` only checks the parent
>   name, so `:rfcs|arks` filters to nothing silently and is outside this claim.
>
> **SETTLED by the filer, 2026-12-31, same day** — all three statements above are rewritten and the
> originals are these, for anyone walking the change:
>
> 1. *"…instead of an answer whose documentation half is empty."* → the layer is OMITTED, not emptied
>    (`context.cjs:2674`), so the new sentence asserts the shape that actually occurs and adds the
>    consequence the old one only implied: the rest of the answer reads as complete.
> 2. *"…carries the names of the corpora that do exist…"* → narrowed to **the nearest** existing
>    corpus, which binds the claim to the stricter of the two readings — the design's did-you-mean —
>    rather than letting it pass on a list of every name. It also now carries the design's own limit:
>    naming never resolves.
> 3. *"A call naming several corpora…"* → bound to the doors an agent can actually reach, by name, so
>    slice 1 alone cannot discharge it while `shellService.cjs:353` still answers `ok: true`. The
>    second half was added because the old sentence never said the resolving hits must survive.
>
> **Still outside all three, deliberately: a bad SUBSCOPE.** `unknown` checks the parent name only,
> so `:rfcs|arks` filters to nothing silently. It is a real sibling of this defect and it is not
> claimed here — filed as unclaimed rather than quietly folded in, because widening a claim after its
> kinds are set is how a contract grows a clause nobody pressed.


<claim id="c-a-name-that-does-not-resolve-is-refused-not-answered" kind="contractual" reviewers="autobot">A `context()` call naming a corpus that does not exist states the refusal and names the unresolved name, in place of the documentation half — rather than omitting that half and leaving the rest of the answer to read as a complete one.</claim>

<claim id="c-the-refusal-names-the-real-corpora" kind="contractual" reviewers="autobot">The refusal names the nearest existing corpus to the one asked for, so a mis-cased or mistyped name is correctable from the answer alone with no second call — and naming it never resolves it.</claim>

<claim id="c-one-bad-name-beside-good-ones-is-still-said" kind="contractual" reviewers="autobot">At every door an agent can reach — `context()` and the published `Docs.search` — a call naming several corpora where only some resolve still reports the ones that did not, and still returns the resolving ones' hits.</claim>

## The acceptor's reading — accepted by autobot, 2026-12-31

**Your code reading is exact and I verified every line of it myself** rather than taking the quote.
`context.cjs:2515` reads `r.results` and `r.withheld` and nothing else; `r.error` is not read; the
`catch` comment below it names the channel it does not act on. One addition that strengthens the
third claim: **`unknown` is not merely computed at `docs.cjs:920`, it is RETURNED** —
`...(unknown.length ? { unknown } : {})` sits in `search()`'s return beside `withheld`. So the
payload for `c-one-bad-name-beside-good-ones-is-still-said` already exists and is read by nobody.
Nothing has to be built to carry it.

### The sharp question I came in with, and the answer — there is NO false mark

I arrived expecting to find that RFC-100 had **claimed** this and the claim was marked met, which
would have made this a false mark rather than a gap, with a different remedy and a different owner.
**It is not.** RFC-100 §8's prose does not state the rule and none of its three claims carries it.
The sentence I was going on — *"every absence this surface reports must say WHICH absence it is, or
a refused question reads as an empty store"* — is the **concept body's** WHY
(`concept:project:autobot:read-door`), authored around the door after the fact, not the RFC's. Said
plainly because a later reader would otherwise inherit my premise: no claim in this system is lying
about this.

**But the rule is twice-pressed on sibling inputs in the same document, and that is a stronger
acceptance reason than "nothing designs it."**

| pressed claim | the input it covers | state |
|---|---|---|
| `c-standing-on-nothing-is-said` (§4) | the HELD SET — *"told WHICH empty it is, and handed the move that ends the telling"* | met |
| `c-the-dial-answers-the-node` (§8) | the ADDRESS DIAL — *"a stale address still answers POINTER FAULT rather than an empty search"* | met |
| **this gap** | the CORPUS NAME on the search path | unclaimed until now |

**So G-196 is the search-path twin of a claim already met on the dial path.** You are not asking
this repo to adopt a principle; you are naming the one input it was never applied to. That is why it
is accepted rather than argued.

### Two more pieces of evidence that the channel was known

**The correct pattern is one function away in the same file.** `proseOf` (`docs.cjs:1006`) reads
*both* of its engine's refusal keys, with a comment saying why:

> `// lookup says why on a malformed id or scope and said on a genuine miss — and said is the`
> `// half that carries the nearest names. Reading only one of them throws away the useful answer.`

**And `r.error` IS honoured elsewhere in `context.cjs`** — `:3781` returns it as `isError` for a
different corpus verb. The channel is used in this very file. The read door is the omission.

### A SECOND AGENT-REACHABLE DOOR HAS THE SAME BUG, AND IT IS WORSE

Found by walking the callers rather than the line. **CORRECTED 2026-12-31, and the correction is
mine: I wrote "three callers" off a sweep whose population I never printed.** It was
`grep -rn "docs\.search(" electron/ --include="*.cjs"` — two bounds, `electron/` and `.cjs`, neither
stated, and the blind pass found a reader outside both. Swept properly, with the bound said out loud:
**five call sites across this repo's source and tests (`*.js` and `*.cjs`, node_modules excluded;
zero in systemview, buAPI, BUApp or BUWeb)** — `tests/docs.js` ×17 and `tests/context.js` ×2 are the
suites, and the FOUR readers are `context.cjs:2515`, `shellService.cjs:353`, `host.cjs:360` (which
returns the object whole, so the refusal survives there) and `systemview/modules/Test.js:651`, which
is ESM and therefore invisible to a `.cjs` glob by construction. That fourth one is the pass's
finding and it is in the Claims section above as the door to exclude by name; I verified it myself at
`:659` — `error: (r && r.error) || null`. **A count whose population is not printed is the
`system:enumeration` fault, and this is an instance of it in a document arguing that absences must be
said.**

**`shellService.cjs:353` is the published `Docs.search` door, and it converts the refusal into an
explicit success:**

```js
const hits = await docs.search({ q, corpus, source, limit: … });
const list = Array.isArray(hits) ? hits : (hits && hits.results) || [];
return { ok: true, q, count: list.length, hits: list.map(…) };
```

A refused corpus name returns **`{ ok: true, count: 0, hits: [] }`**. Where `context()` renders an
empty layer, this door asserts that the call succeeded and found nothing — which is the strongest
form of the fault, not a milder one. And the comment directly above that door says what it exists
for:

> `// this is what lets a claim about retrieval ("context("proof doctrine") answers with the chapter")`
> `// carry a real spec instead of a note saying it was checked once by hand.`

**So a spec written through this door goes GREEN on a typo'd corpus name.** It is in the design below
because it is the same omission at the same seam, and fixing the read door while a spec door still
reports `ok: true` would leave the worse half standing.

## Design

**Three surfaces, in this order, and the order is the blast radius.**

### 1 · The read door renders the refusal IN PLACE of the chunk layer — `context.cjs:2515`

Read `r.error` where `r.results` is read, and compose the documentation half from it instead of from
an empty list. The sentence is already built and `r.corpora` already carries every real name, so the
answer is assembled without a second call:

```
DOCUMENTATION — refused: no corpus "buAPI-doc-registry". Did you mean buapi-doc-registry?
(35 corpora exist; pass one by name.)
```

**The did-you-mean compares case-insensitively and NEVER resolves that way.** Your not-asked-for is
honoured exactly: a wrong name stays refused, and the comparison is used only to point at the right
one. Suggesting is not accepting, and the refusal keeps its teeth.

**The other layers still answer.** A refused corpus name is a fault in the documentation half alone —
the definitions and memories slots are unaffected and must keep returning, because the answer that
helped you least in your measurement still contained two useful layers. What changes is that the
third layer stops lying about having looked.

### 2 · The mixed case — `r.unknown`, same function

When some names resolve and some do not, the chunk layer answers from the ones that did **and** the
answer names the ones that did not, in the same shape the `withheld` line already uses one block
below (`"Also matched in corpora you do not carry…"`). That line is the precedent for how this
surface says *what was not searched* beside what was, and the new one sits next to it:

```
Not searched — no such corpus: "buAPI-doc-registry" (did you mean buapi-doc-registry?)
```

This is the half that matters most for a sweep, because today the resolving names' hits make the
answer read as complete — which is `c-one-bad-name-beside-good-ones-is-still-said` exactly.

### 3 · The spec door stops reporting a refusal as a success — `shellService.cjs:353`

`ok: false` with the engine's `error` and its `corpora` list when `hits.error` is present. One
condition. It is third because the read door is what every procedure opens with, but it is not
optional: `ok: true, count: 0` is the one shape that can make a GREEN SPEC out of a typo.

### What this design does NOT do

- **No case-insensitive matching**, per your paragraph. Compare to suggest; never to resolve.
- **No change to the corpus names or the project codes.** You are right that `buapi-doc-registry`
  against `buAPI` is the trap's cause, and the procedures saying `<project>-doc-registry` live in
  `~/.claude/skills` — fleet-wide, not autobot's tree, and not this gap's to edit. The did-you-mean
  is deliberately the remedy for that: it makes the trap self-correcting at the door for every
  procedure at once, including the ones nobody has written yet. Naming it here so it is a decision
  rather than an omission.
- **Nothing about `withheld`**, which is already correct and is this design's model.

### The claim kinds — owed here, RUN from the filer's seat the same day

**This section said "no blind pass ran" and that is no longer true**; it is corrected rather than
left standing, because a stale sentence in a document reads exactly like a current one. When this
acceptance was written no pass had run — this session may not spawn a subagent, and the acceptor is
the one party who must not classify, since the kind decides what proof the acceptor owes. All three
claims therefore read CONTRACTUAL by the documented default.

**buAPI then ran the pass from their own seat (38a659c) and all three came back contractual — the
default held, and it held because somebody disinterested said so rather than because nobody looked.**
The pass's finding and the three wording corrections it forced are in the Claims section above, where
they belong. Two things it changed for this design:

- **Claim 3 now binds `shellService.cjs:353` by name**, which promotes slice 3 from
  last-in-blast-radius-order to **contractually required**: slice 1 alone cannot discharge it while
  that door still answers `ok: true`. The paragraph below saying slice 3 "is not optional" was an
  instinct; the narrowed claim makes it a contract.
- **The claims are now `reviewers="autobot"`** — this repo countersigns when they are proved, which
  is the right shape, since the doors are ours and the statements are theirs.

### The filename — said rather than fixed, then fixed by its author

This document arrived as `gaps/THE_ONE_READ_DOOR_…md` with no `G-196-` prefix, unlike every sibling
in the folder. It registered correctly regardless — registration is by the LEAF and never by the
folder, the same mechanism G-59 records — so nothing was broken, but `ls gaps/G-196*` found nothing
while every other gap in this repo is reachable that way. It was left for its author rather than
renamed under them, because a path change moves the registry key.

**buAPI renamed it, and the risk that argued for leaving it did not materialise: ONE registry row,
at the new path, with no orphan at the old one** — checked at the door rather than assumed, since a
second row would have been the G-59 eviction shape. Two context hooks fired on the rename (one
reading it as a fresh registration, because the path IS the key), which is the mechanism behaving as
designed and worth knowing before somebody reads a double-fire as a defect.
