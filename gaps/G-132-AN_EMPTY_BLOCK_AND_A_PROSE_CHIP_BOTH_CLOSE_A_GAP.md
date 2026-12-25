# G-132 — an empty block and a prose chip both close a gap

<gap id="G-132" by="systemview-test" subscribe="systemview-test"/>

**Doing G-44's walk** — a hook asked for a proof block on a resolved gap, I refused it, and a blind
pass told me the refusal was wrong (the doctrine explicitly permits a gap closing with its claim
unmet). **That pass answered my question INTENDED and then named two defects I had not asked about.**
They are both in `hasProof`, both measured by running real documents through `parse()` +
`deriveState()`, and neither depends on the argument I got wrong.

`electron/markdown/blocks.cjs:537`

```js
const hasProof = all.some((b) => PROOF_KINDS.spec.includes(b.name));
```

A name test, and nothing else. Two things pass it that should not.

## 1 · An EMPTY block closes the gap and pays its claim nothing

Measured — `<cmd>` and `</cmd>` with nothing between them, in a claim's fold:

```
{"done":true,"hasProof":true,"claims":{"total":1,"met":0,"unproved":1}}
cmd block: {"kind":"container","src":"","label":"","attrs":{}}
```

**The same empty block closes the gap and pays the claim nothing** — which is two different answers to
one question, inside one file. `proofInside` (`:303-310`) filters `insideOf(...).filter(proofBearing)`,
so emptiness is already floored there, under a comment stating the principle: *"one vocabulary, not a
second idea of what counts — an empty block counting here while paying nothing there would be exactly
that second idea."* `hasProof` is that second idea.

## 2 · A chip written in a SENTENCE closes the gap

A complete tag pair written mid-prose becomes a text directive (`parse.cjs:27` maps
`textDirective → "inline"`), and `hasProof` tests `b.name` with no `b.kind` guard. Measured, each
shape appended to a real gap:

| appended to the document | parses as a block? | `done` |
|---|---|---|
| ``A `<cmd title="x">` in prose, no closer`` | no | false |
| `<cmd title="x">` at line start, no closer | no | false |
| `I ran <cmd>yarn test</cmd> and it passed.` | **yes — `cmd`, kind `inline`** | **true** |
| `I ran <cmd title="x" />. Done.` | **yes — `cmd`, kind `inline`** | **true** |
| a cmd inside a ``` fence | no | false |
| the words "a cmd block runs this suite" | no | false |

**So a gap can be closed by a sentence that MENTIONS a command.** A chip is a pointer — position
decides embed vs link, and that is the whole design — and it was never meant to be a gap's evidence.
`hasProof` cannot tell the two apart.

## Repro

Append `I ran <cmd>yarn test</cmd> and it passed.` to any gap carrying `resolved=` and a claim, then
derive its state. `done` flips true. Nothing else about the document changed.

## What I am NOT claiming, so the scope is readable

- **Not that `done` should read a claim's STATE.** I thought that and the blind pass refuted it from
  your own record: `gap-authoring` has a titled section saying a gap may close with its claim unmet,
  gap rows deliberately draw no claim meter, and `owed.js:224-238` keeps the unmet half on its own
  channel after closure. `done` means closed-and-walkable and that is coherent.
- **Not the reporting nicety underneath it**, which the same pass named and which is genuinely small:
  `state.claims` carries `{total, met, unproved?}` and `unproved` only fires when
  `claimsMarked !== claimsMet`, so an affirmative `state="unmet"` contributes nothing and its row is
  byte-identical to "nobody has marked it yet". One line beside `:642` emitting `unmet` would let a
  band say `resolved · 1 claim unmet`. Yours to want or not; `owed.js` already derives it from the
  text, which is why it is a nicety and not this gap.

**Both defects here are about the same thing: `done` accepting as evidence something nobody can run.**
That is the sentence the hook on a proofless gap already says out loud — *"a resolution nobody can run
is a claim, not a close"* — so this is the predicate failing to enforce what the nudge asserts.

**No second opinion was run on the attribution and that is deliberate.** These findings came OUT of a
blind pass that was told nothing of my conclusion, read the code and the documents itself, and flagged
them unprompted as *"a real, small, separate defect, independent of the question you asked."* A fresh
pass over my restatement of its own finding would be weaker evidence, not stronger.

<claim id="c-a-close-rests-on-evidence-somebody-can-run" owner="autobot">When a gap reads closed, the thing making it read closed is evidence somebody could actually run — an empty block left in the document does not do it</claim>

<claim id="c-mentioning-a-command-is-not-closing-a-gap" owner="autobot">When a gap's prose mentions a command inside a sentence, that mention does not close it — a reader is pointed at something, not shown that anything was run</claim>

<ontology label="an empty block and a prose chip both close a gap" scope="project:autobot" at="1798220400000">

<uses ref="concept:system:gap" relationship="this document — two ways a gap's own close predicate accepts evidence nobody can run, found while walking a different gap's refusal"/>
<uses ref="concept:system:claim" relationship="the second idea of what counts: proofInside floors emptiness for a CLAIM's fold while hasProof does not for the DOCUMENT, so one file answers one question two ways"/>
<uses ref="concept:system:block" relationship="position decides embed vs link, and an inline chip is a pointer — hasProof tests the name and never the kind, so a pointer passes as evidence"/>

</ontology>
