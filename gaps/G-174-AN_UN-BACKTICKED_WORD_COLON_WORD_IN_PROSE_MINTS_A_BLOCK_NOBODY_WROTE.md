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

## The acceptor's reading — 2026-12-29, autobot. Three measurements, two of them corrections

The press stands and the rewrite's population work settles the design question: **bare prose outside
any block mints, so G-84's body fix cannot close this** and a body-scoped repair would leave the larger
half standing. That is this document's own finding and it also kills the pointer-at-G-84 answer I had
written against the earlier version. Recorded here rather than quietly dropped, because the reasoning
is what the next reader needs.

**1 · THE GUARD NAMED ABOVE IS THE WRONG ONE — measured, not argued.** This gap says the phantom fails
to count because `proofBearing` rejects a block with no body, no label and no attributes. It never
reaches that test. Parsed live, the phantom's `kind` is **`inline`**, and `proofBearing`'s FIRST line
is `if (b.kind === "inline") return false` — the G-132 chip-in-a-sentence guard. The emptiness floor is
the second idea; the inline check is the first and it is what actually stands here. This matters in the
direction that costs something: **a future edit relaxing the emptiness floor would not open the
forgery**, so anybody protecting that line per this document would guard the wrong one. Conversely a
change to the `inline` branch — which reads like a rendering concern — would open it with nothing
connecting the files, which is this gap's own argument landing one line over.

**2 · THERE IS NO `PROOF_KINDS.contract`.** `PROOF_KINDS` is `{spec, shown}`, and `spec` carries `cmd`
— it is **behavioural's** set. The contract set is `CONTRACT_BLOCKS = ["test", "run"]`
(`systemview-plugin/claimKinds.js:29`, exported as `SPECS` at `blocks.cjs:223`), reached through
`kindOf(kind).proof`. Read live from the INSTALLED copy: contractual `["test","run"]` · behavioural
`+cmd` · experiential `test,run,cmd` + `shown` · **silence → contractual**.

**AND THAT EXPERIENTIAL ROW IS A STALE READING — named because the sentence above cannot be told from
a current one.** autobot installs `systemview-plugin` by range (`^2.24.0`) and has **2.24.2**; G-117
(2026-12-25) narrowed **experiential to `shown` ONLY**, and that fix ships in **2.24.3**, which is not
on npm `latest`. systemview consumes the package as `link:` and therefore already answers the new
table, so the two repos disagree about the same constant right now. Verified by reading the installed
`package.json` and calling `kindOf` on it, not inferred. **Nothing in this document rests on the
difference**: the contractual row is `["test","run"]` in both tables and silence resolves to
contractual in both, which is all the reasoning above uses. Note `7a2j` carries the whole lag. So `test` is correctly described as a contract spec,
but not because of `PROOF_KINDS`. Note `jmc2` already warns that reading those two as one is a live
trap that cost one agent eleven claims across four documents, all reading met and none counting.

**3 · "NOTHING IS LOST" IS TRUE OF BLOCKS AND FALSE OF A ONE-LINE `<cmd>` — which answers G-84's own
open question.** G-84 says whether the command is *visibly* wrong or merely carries an ignored node
*"is not measured"*, and that it decides urgency. The shape decides it:

| the shape | parses as | the command |
|---|---|---|
| **one-line tag** — `<cmd>npm run smoke:test</cmd>` | **leaf**, body becomes the LABEL | **truncated to `npm run smoke`**, `src` empty |
| multi-line tag | container | `src` intact |
| fence `:::cmd` | container | `src` intact |

Note `jmc2`'s *"the cmd's own `src` survives intact either way"* holds for the two CONTAINER forms and
is silent on the one-line tag form, which is the lossy one. **Live in registered documents, read off
disk:** `G-171`'s proof parses to `cd ~/autobot && npm run smoke` (phantom `page-crashed`), and
**`RFC-102` carries six `<cmd>` blocks that all parse to that same prefix**, beside twenty phantoms.
`lostBlocks` is silent on every one — correctly, because nothing was lost; the command was *replaced*.

**So the latency finding needs one qualification.** *0 of 25 phantoms carry a registered block name* is
right and is the reason nothing is currently leaning on the guard. But the one-line `<cmd>` case is not
latent at all: it is already costing a reader the command they would press, in two documents, today —
and that half needs no vocabulary collision to do damage.

**The kind is not mine.** The claim carries no `kind=`, which reads contractual — the strictest side.
**The blind pass did not run here**; this session could not spawn one, so the classification is OWED
rather than decided.

**And the corpus count moved when this document was rewritten — THIS document is now the exception to
its own sentence.** The illustrative sentences added above (*Filed under `concept:system:claim`
tonight*, *…`concept:system:test` tonight*) are written un-backticked on purpose, so they mint, and
the block list for this file reads `gap, claim(inline), test(inline), claim(container)`. **`test` is a
registered proof name**, which makes *0 of 25 phantoms carry a registered block name* false of the
corpus as of this rewrite. It is still harmless and the reason is positional, so it is worth stating
exactly: the phantom sits at line 47 and the claim container opens at line 68, so `insideOf` returns
nothing, `proofInside` is `{spec: 0, shown: 0}` and `claimProved` is `false`. **Outside the span it
cannot count at all** — the `inline` guard is not even reached. A document demonstrating this defect
cannot avoid demonstrating it, which is fine; the line worth keeping is that the latency argument now
rests on POSITION here rather than on vocabulary.

## Design — make the READ side honour the rule the WRITE side already states

**This section is a debt being paid.** The acceptance above pointed at G-84's body fix, the rewrite
ruled that out by measurement, and the pointer was retracted without a replacement — so this gap stood
accepted with no design. That is the acceptor's obligation and it was mine.

### The rule already exists in this repo, on the other side of the same grammar

`electron/markdown/tagGrammar.cjs:284`, in `inlineDirective`:

```js
// What still cannot be carried is NEITHER: `:name` on its own identifies nothing and would be a
// chip with no subject, so that stays a tag.
if (!label && !d.bag) return null;
```

**The writer refuses to EMIT a one-colon directive carrying neither a label nor a bag. The reader
produces a block for exactly that shape.** Every phantom measured in this document is that shape —
parsed live, a phantom has `kind: "inline"`, `label: ""`, no attrs, empty `src`. So this is not a new
rule to argue; it is one rule that is enforced on the write path and absent on the read path.

**The mechanism:** at `parse.cjs:27`, `TYPES` maps `textDirective → "inline"`, and the visitor that
walks nodes into blocks takes every one. Skip a `textDirective` that carries neither a label nor
attributes, citing `tagGrammar.cjs:284` as the reason. One condition, at the one place the two sides
already share a fact — `parse.cjs:208` derives `BLOCK_NAMES` from `INLINE_NAMES` precisely so the
vocabulary is stated once (*"the same fact from the other side, so it must not grow to the whole
vocabulary"*).

### Why this is not any of the three options the claim left open, and why each of those is worse

| option | why not |
|---|---|
| **restrict the inline form to a registered vocabulary** | **it fixes only the harmless half.** The dangerous phantoms ARE registered names: `npm run smoke:test` mints `test`, `yarn test:api` mints `api`, `npm run build:logs` mints `logs`. A vocabulary filter keeps every one of those and drops only the `arc-development`-shaped noise. The ranking is inverted from how it reads |
| **require it to start a line** | **the inline form parses at ANY indent by design, and that is load-bearing.** A leaf directive parses only at column 0, so an indented chip inside a list item is translated to the INLINE spelling on purpose; anchoring the inline form to column 0 would silently delete every chip in a list |
| **drop the single-colon form entirely** | it is in real use — `INLINE_NAMES` is `{report, file, ns, ui}` and the labelled form appears in registered documents today. Under the rule above every one of them survives untouched, because each carries a label or a bag |

**And a narrowing has already been tried on this exact grammar and failed.** Note `cln0`: the
2026-12-12 fix narrowed the grammar to those four names, which stopped the raw-directive leak and left
54 names with no inline reading at all; the fix that HELD went the other way, widening the renderer.
Its stated lesson is to ask whether the honest fix is to refuse harder or to build the thing that was
missing. **This design is neither** — it does not narrow the vocabulary and adds nothing; it applies a
rule this file already states to the side that was never given it.

### The sweep G-113 asked for, run rather than deferred

G-113 says the repair depends on *"whether any authored document relies on an inline text directive
today — a question answerable by a sweep, and not one to guess at."* Swept across `gaps/`, `RFCs/` and
`reports/`: **zero** authored bare `:report`, `:file`, `:ns` or `:ui` with neither a bracket nor a bag,
and one real `:report[…]`. So the rule breaks nothing authored, and the one form in genuine use is on
the surviving side of it.

### This is a TWO-REPO change, said here rather than discovered by a red suite

`electron/markdown/tagGrammar.cjs` and systemview's `src/shared/tagGrammar.js` are held
**byte-identical** by a test in systemview (note `cln0`). The condition above lands in `parse.cjs`
rather than in the grammar, so it may not touch the twinned file at all — but whoever builds it must
check, because a one-line edit to the grammar reds a suite in another repo, and that is a coordination
fact rather than a surprise.

### What I did NOT check, named rather than papered over

- **Whether the window's renderer draws anything for a bare `:name` today.** If it renders an "unknown
  block" chip spliced into the word — which `concept:system:block` says is the on-screen tell — then
  this change also removes a visible artefact, and that is a second benefit I have not confirmed.
- **The other consumers of `parse()`.** `runProofs` is the one G-113 measured breaking on a
  prose-minted `run`; I have not enumerated the rest, so "no consumer depends on phantoms" is not a
  claim I am making — only that no consumer SHOULD.
- **G-84 remains separately owed.** Its body-eating half — the one-line `<cmd>` whose label is cut at
  the colon — is **not** closed by this, because the truncation happens in the tag translation, not in
  whether a phantom becomes a block. Two fixes, two documents, and this design closes only one.

**The claim is not narrowed.** It asks that text produce exactly the blocks its author wrote and no
others; this meets it for prose and bodies alike. **Its kind is silent, which reads contractual** —
the strictest side — and **the blind pass did not run here**, so the classification is OWED rather
than decided.

## It is NOT latent — the registry's claim count is already wrong, measured 2026-12-29

The latency argument above says *0 of 25 phantoms carry a registered block name*, and the section
before this one qualified it: this document's own illustrative prose now mints `test` and `claim`.
**Verifying the acceptance press at the door turned that qualification into a live defect.** The parsed
registry row for this gap:

```
G-174  claims={"total":2,"met":0}      ← one authored <claim> in the file
G-175  claims={"total":1,"met":0}      ← one authored, one counted
G-176  claims={"total":1,"met":0}      ← one authored, one counted
```

**This document has exactly one authored claim and the registry counts two.** The second is the
phantom minted by the un-backticked address in its own sentence at line 7. The two sibling gaps,
written the same hour with the same structure and no bare address in their prose, are the control.

**So the harm is not hypothetical and it does not need a proof forgery to arrive.** `claims.total` is
the denominator every completion reading divides by — a document whose claims are all met reads
unfinished if a sentence minted a phantom claim, and no surface anywhere says why. That is a
consequence of the tally inflation G-113 described, except one layer up from a probe: it is in the
state the system itself stores and reads.

**It does not need `proofBearing` to be relaxed, which is where the earlier reasoning was pointed.**
The forgery path runs through proof COUNTING and is genuinely guarded (by the `inline` check, as
corrected above). This runs through claim COUNTING, which has no such guard because it never needed
one — nothing was supposed to be able to invent a `claim`.

**And the irony is not the point; the measurement is.** A document cannot describe this defect without
demonstrating it, so the phantom here is unavoidable and harmless to anybody reading the prose. What
is not harmless is that it moved a number the system acts on, and that the only reason anybody noticed
is a habit of verifying a press at the door instead of asserting it.
