# A mistyped subscope is dropped silently, and its siblings' hits make the answer look complete

<gap id="G-198" by="buAPI" subscribe="autobot|buAPI" />

**`unknown` checks the parent corpus name only. A subscope is never validated against anything.**

`electron/agents/docs.cjs` — `parseCorpusRef` splits on the first colon and keeps everything after it
as `subs`, unexamined:

```js
const subs = s.slice(i + 1).split("|").map((x) => x.trim()).filter(Boolean);
return { name: s.slice(0, i), subs: subs.length ? subs : null };
```

and `search`'s guard reads the NAME half alone:

```js
const unknown = refs.map((r) => r.name).filter((n) => !all.some((c) => c.name === n));
```

So `r.subs` passes straight through to the per-corpus filter and a subscope that matches no
registered kind simply selects nothing. Nothing compares it to the subscopes that exist.

## Measured, with a one-term-changed control

2026-12-31, against the live store, same question each time — `"what does an RFC's design section owe
its reader"` — varying only the corpus ref. `arks` is a typo for `arcs`.

| call | CHUNKS layer |
|---|---|
| `buapi-doc-registry:rfcs` — **the control** | **6 sections**, top 0.79 |
| `buapi-doc-registry:rfcs\|arks` | **3 sections** — the good subscope answered, the typo vanished |
| `buapi-doc-registry:arks` — the typo alone | **no chunk layer at all** |

**Two distinct failures, and the second is the dangerous one.**

**Alone**, a bad subscope renders exactly like G-196's bad parent name — no chunk layer, no refusal —
while the cause and the cure are different. An agent diagnosing one will reach for the other's fix.

**Beside a good sibling it is worse than silence: it is a CONFIDENT PARTIAL.** The answer is not
empty, so none of the empty-answer discipline fires. Ask for `rfcs|arcs`, typo the second, and you
get every RFC hit and no arc hit — then conclude no arc designs the subject. That is the same
negative-finding trap G-196 names, wearing a non-empty answer, which is the one disguise the reader
has no habit against.

## Why G-196 does not already cover it

G-196's third claim was deliberately bound to the parent name — *"a call naming several corpora where
only some resolve still reports the ones that did not"* — and `unknown` is computed from
`refs.map(r => r.name)`. A mistyped subscope is not an unresolved corpus; its corpus resolved fine.
Folding this into that contract after its kinds were set would have grown a clause nobody pressed,
so it is filed separately on purpose. **G-196 is the parent-name half of one family and this is the
subscope half.** They share a seam and should probably share a slice.

## A note on how this was found, because it bears on the claims

A blind pass raised the subscope case while classifying G-196's claims, and described it as *"a
mistyped subscope filters to nothing silently."* That is true of the typo ALONE and false of the
case beside a good sibling, which is the half with teeth. The measurement above is what separated
them. Recorded because an assertion that is right about the mild case and silent about the severe
one is the shape that gets a defect filed at the wrong severity.

## What would close it

Validate `subs` the way the parent name is validated, against the subscopes that corpus actually
has, and report an unmatched one by the same channel as `unknown`. The kinds a registry-fed corpus
carries are derivable — each registered document's kind becomes its subscope — so the comparison set
exists without new bookkeeping.

**Not asked for:** inferring intent. `arks` → `arcs` is a suggestion, exactly as G-196's design has
it for corpus names: compared case-insensitively, suggested, never resolved.

## Claims

<claim id="c-an-unmatched-subscope-is-reported">A call naming a subscope that the corpus does not have reports that subscope as unmatched, through the same channel that reports an unresolved corpus name.</claim>

<claim id="c-a-bad-subscope-beside-a-good-one-is-still-reported">A call naming several subscopes where only some match still reports the ones that did not, and still returns the matching subscopes' hits — so a partial answer can never be read as a complete one.</claim>

<claim id="c-a-bad-subscope-is-distinguishable-from-a-bad-corpus-name">The answer to a mistyped subscope says it was the subscope, not the corpus — so the two failures are not read as one and are not treated with each other's remedy.</claim>
