# G-174 — an un-backticked `word:word` in prose mints a block nobody wrote

<gap id="G-174" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29"/>

Any un-backticked `word:word` in PROSE parses as the single-colon inline directive form and mints a
block named after the token to the right of the colon. `npm run smoke:nudge` mints `nudge`;
`yarn test:api` mints `api`; and a plain English sentence reading *Filed under concept:system:claim
tonight* mints a block called `claim`.

Nothing is lost — `lostBlocks` is empty on every document checked — so this is the mirror of the
defect that detector exists for: not a block that stopped being readable, but **a block that was
never written becoming readable**.

**TWO THINGS THAT BOUND IT, both verified in both directions.** INLINE CODE AND FENCES PROTECT:
`` `concept:system:claim` `` is clean and so is a fenced block, so the exposure is un-backticked prose
alone. And it mints the FULL HYPHENATED TOKEN — bare `job:arc-development` mints `arc-development`,
not `arc` — which means a grep anchored on registered block names undercounts the phantoms while
overcounting the dangerous ones.

## Measured over the whole corpus, not sampled

```
G-173  blocks: gap, claim, run, cmd, idle-ask-population, cmd, run-ask-band, run-asks-record, nudge, decision
G-159  blocks: gap, claim, run, cmd, run-positions, cmd, api, decision, ontology, uses, uses
```

Four phantoms in one document and two in the other, and all six INSIDE their claim's span.

**THE POPULATION, counted rather than estimated** (buweb agent, 2026-12-29, after their first sweep
reported a confident `0 of 59` — `parse()` returns an ARRAY and the sweep read `r.blocks`, so
`undefined || []` answered empty 59 times): **59 files in `autobot/gaps`, all parsed, none skipped ·
15 mint at least one · 25 phantoms in total.** The first figure in this gap — *"18 documents carry
`npm run smoke:` inside a cmd"* — was a grep for the wrong thing, which is the same error one layer
up: it counted the shape I had already decided was the cause.

The probe that found the rule rather than the symptom: `npm run test` mints nothing (no colon), while
`npm run smoke:test`, `yarn test:api` and `npm run build:logs` each mint a block named `test`, `api`
and `logs`.

## Why it has not already caused a false proof, which is the part worth keeping

`test` and `logs` are not arbitrary names — they are in `PROOF_KINDS` (`blocks.cjs:207`), `test` as a
CONTRACT spec and `logs` as shown evidence. So a `<cmd>` reading `npm run smoke:test` mints, inside
the claim's own span, a block of exactly the name a contractual claim's proof is counted by.

**And it does not need a `<cmd>` to get there.** A claim whose body is the plain sentence *Filed under
concept:system:test tonight* parses to `claim, test` — a proof-kind block inside the claim's own span,
minted by prose.

**It does not count, and the only reason is the empty-block guard.** `proofBearing` rejects a block
with no body, no label and no attributes, and a phantom has all three empty. Verified: a claim whose
entire body is `<cmd>cd ~/autobot && npm run smoke:test</cmd>` reports `proofInside {spec: 1}` and
`metClaims []` — still unproved, correctly.

**THE PATH IS LATENT, NOT LIVE, and that is a fact about the corpus rather than about the guard:** of
the 25 phantoms counted above, **0 carry a registered block name**. So nothing is currently leaning on
`proofBearing` — but every document that gains a sentence naming `concept:system:test` or a path
containing `:logs` leans on it from that moment, with nothing announcing the change.

**So the system is one guard away from forging proofs, and that guard was written for a different
reason.** Its own comment says three places in that file asked the question by name alone and all
three read an empty block as proof; nothing records that it is also what stands between a shell
command and a fabricated `<test/>`. A future edit relaxing it — to let a `<test>` naming a saved test
by label count, say — would open this without anyone connecting the two files.

## Claim

<claim id="c-a-command-body-is-text-not-markup">
Prose is content, not markup: a sentence, a command or a path containing directive-shaped text
produces exactly the blocks its author wrote and no others — so the block list for a document is
something a reader can count, and no proof can be minted by text that merely happens to name one.
</claim>

**What the claim deliberately leaves open:** whether the fix restricts the single-colon inline form to
a registered vocabulary, requires it to start a line the way the block grammar's own anchoring rule
does elsewhere, or drops the single-colon inline form entirely. **The body-escaping option is now ruled
OUT by the measurement** — bare prose outside any block mints, so a fix scoped to bodies would leave
the larger half standing. It is a parser change in a path every document goes through, which is a
reason to argue it rather than pick it here.

## What is NOT in scope

**`lostBlocks` and the blocks-testify baseline.** Those are red in this repo today for an unrelated
reason — a BUApp claim `note=` carrying a nested `{at=… note="…"}` with unescaped quotes — and that is
a document to fix, not this parser. Confirmed separately: both suites were red at HEAD before any of
tonight's work.
