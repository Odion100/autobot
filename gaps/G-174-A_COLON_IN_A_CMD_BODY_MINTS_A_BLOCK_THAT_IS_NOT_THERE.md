# G-174 — a colon inside a `<cmd>` body mints a block nobody wrote

<gap id="G-174" by="systemview-test" subscribe="systemview-test"/>

Any `word:word` inside a block's BODY parses as the single-colon inline directive form, so a
`<cmd>` whose command contains a colon mints an extra block named after the text to the right of it.
`npm run smoke:nudge` mints a block called `nudge`; `yarn test:api` mints one called `api`.

Nothing is lost — `lostBlocks` is empty on every document checked — so this is the mirror of the
defect that detector exists for: not a block that stopped being readable, but **a block that was
never written becoming readable**.

## Measured, on documents written before this was looked for

```
G-173  blocks: gap, claim, run, cmd, idle-ask-population, cmd, run-ask-band, run-asks-record, nudge, decision
G-159  blocks: gap, claim, run, cmd, run-positions, cmd, api, decision, ontology, uses, uses
```

Four phantoms in one document and two in the other, every one of them at the line of a `<cmd>` body,
and all six INSIDE their claim's span. **18 documents in this repo carry `npm run smoke:` inside a
cmd**, so the population is at least that and was not individually read.

The probe that found the rule, rather than the symptom: `npm run test` mints nothing (no colon), while
`npm run smoke:test`, `yarn test:api` and `npm run build:logs` each mint a block named `test`, `api`
and `logs`.

## Why it has not already caused a false proof, which is the part worth keeping

`test` and `logs` are not arbitrary names — they are in `PROOF_KINDS` (`blocks.cjs:207`), `test` as a
CONTRACT spec and `logs` as shown evidence. So a `<cmd>` reading `npm run smoke:test` mints, inside
the claim's own span, a block of exactly the name a contractual claim's proof is counted by.

**It does not count, and the only reason is the empty-block guard.** `proofBearing` rejects a block
with no body, no label and no attributes, and a phantom has all three empty. Verified: a claim whose
entire body is `<cmd>cd ~/autobot && npm run smoke:test</cmd>` reports `proofInside {spec: 1}` and
`metClaims []` — still unproved, correctly.

**So the system is one guard away from forging proofs, and that guard was written for a different
reason.** Its own comment says three places in that file asked the question by name alone and all
three read an empty block as proof; nothing records that it is also what stands between a shell
command and a fabricated `<test/>`. A future edit relaxing it — to let a `<test>` naming a saved test
by label count, say — would open this without anyone connecting the two files.

## Claim

<claim id="c-a-command-body-is-text-not-markup">
A block's BODY is content, not markup: a command containing a colon, a path, or any other
directive-shaped text produces exactly the blocks its author wrote and no others — so the block list
for a document is something a reader can count, and no proof can be minted by a shell command that
merely happens to name one.
</claim>

**What the claim deliberately leaves open:** whether the fix escapes bodies at the pre-pass
(`quoteAngledBagValues`'s sibling — the same seam already normalises angle brackets for exactly this
class of problem), suppresses inline directives inside the body of a known block, or restricts the
single-colon form. The first looks cheapest and matches a precedent in the same function, but it is a
parser change in a path every document goes through, which is a reason to argue it rather than to pick
it here.

## What is NOT in scope

**`lostBlocks` and the blocks-testify baseline.** Those are red in this repo today for an unrelated
reason — a BUApp claim `note=` carrying a nested `{at=… note="…"}` with unescaped quotes — and that is
a document to fix, not this parser. Confirmed separately: both suites were red at HEAD before any of
tonight's work.
