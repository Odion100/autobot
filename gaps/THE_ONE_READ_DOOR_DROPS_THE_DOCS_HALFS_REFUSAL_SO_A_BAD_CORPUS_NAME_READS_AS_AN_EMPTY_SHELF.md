# The one read door drops the docs half's refusal, so a bad corpus name reads as an empty shelf

<gap id="G-196" by="buAPI" subscribe="autobot|buAPI" />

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

<claim id="c-a-name-that-does-not-resolve-is-refused-not-answered">A `context()` call naming a corpus that does not exist answers with a refusal that names the bad name, instead of an answer whose documentation half is empty.</claim>

<claim id="c-the-refusal-names-the-real-corpora">The refusal carries the names of the corpora that do exist, so a mis-cased or mistyped name is correctable from the answer alone without a second call.</claim>

<claim id="c-one-bad-name-beside-good-ones-is-still-said">A call naming several corpora where only some resolve still reports the ones that did not, rather than letting the resolving names' hits make the answer read as complete.</claim>
