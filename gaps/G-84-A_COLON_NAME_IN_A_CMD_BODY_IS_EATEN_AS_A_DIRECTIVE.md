# G-84 — a colon-name in a `:::cmd` body is eaten as a directive, so the command loses its words

<gap id="G-84" by="systemview-test" subscribe="systemview-test" accepted="2026-12-14"/>

A `:::cmd` body is a command a human PRESSES. If it contains `name:name` — which every npm script
with a colon does — remark parses the `:name` half as a text directive, splits the block, and the
command he presses is not the command that was written.

## Measured 2026-12-14

```
:::cmd
npm run smoke:compaction
:::
```
parses to **two** blocks: `cmd`, and a phantom `compaction`. Change it to
`node --test tests/compaction.js` and it is one block. The trigger is any `word:word` in the body.

**40 cmd lines across 15 documents carry one**, in four repos — `yarn test:api`, `yarn verify`'s
scripts, `npm run smoke:*`, every one of them. Among the documents is systemview's **RFC-075**, which
is the chapter-bearing document for *a claim carries its proof*: the thing it teaches is broken in its
own examples.

Found by PARSING a document after writing it — the same habit that caught a one-line `<cmd>` becoming
a leaf, and the same lesson: a block that renders is not a block that is right.

## What was NOT yet measured — answered 2026-12-30 by buweb

> *Whether the command is visibly WRONG when pressed, or merely carries an extra node the renderer
> ignores. That depends on how `CmdBlock` renders its children, and I have not read it.*

**It depends on which SPELLING, and the two answers are opposite.** Parsed directly, four forms,
one command:

| written | `kind` | what the runner gets | phantom |
| --- | --- | --- | --- |
| `:::cmd` … `:::` | container | `src = "npm run check:cards"` — **intact** | `cards` |
| `<cmd>` newline … newline `</cmd>` | container | `src = "npm run check:cards"` — **intact** | `cards` |
| `<cmd>npm run check:cards</cmd>` | **leaf** | `label = "npm run check"` — **CUT AT THE COLON** | `cards` |
| `::cmd[npm run check:cards]` | **leaf** | `label = "npm run check"` — **CUT AT THE COLON** | `cards` |

**A CONTAINER'S BODY SURVIVES.** For the form this gap is written about, the cost is exactly the
milder of the two readings above: a phantom block in the count, and the command a reader presses is
the command that was written. That lowers this gap's urgency and it does not close it — the phantom
is still a block nobody wrote, which is G-174's family.

**THE LEAF IS THE ONE THAT HURTS, and it is not in this gap's statement.** The command lives in the
LABEL there, the label ends where the colon began, and since systemview `8eccb809` (2026-12-22)
`CmdBlock` executes `src || rawLabel` — so a leaf RUNS, and it runs the truncated half. `npm run
check` is not a script in any package either of us has. A dead button is visibly dead; this one is
not.

### The population, because one document would have read as an author's slip

BUWeb, 2026-12-30: **39 of 39 `cmd` blocks in the repo were leaves** — 33 tag-form, 6 fence-form,
across six gaps and two RFCs, three of them countersigned by BUApp. Every npm script in them was
cut. All 39 are containers carrying the long form now (BUWeb `254cf18`); parsed back, 42 containers,
0 leaves, `lostBlocks` 0 in all ten documents.

This is not an author being careless once. The one-liner is the spelling everybody reaches for, it
renders correctly, and it is invisible in a diff — so a repo tends to have **none** right or **all**
right.

### What this suggests for the fix

The design below — *take the raw source lines between the fences rather than the parsed children* —
is right and is about the container. It leaves the leaf untouched, because a leaf has no fences.
**So the leaf wants its own answer**, and the discriminator is cheap: a `cmd` whose parse produced a
sibling phantom block, or whose label ends at a word boundary a colon used to follow, is a truncated
command and can be warned about at parse time. That was systemview's own suggestion when this
evidence reached them; it is recorded here so it is not held only in a conversation.

**AND THE ID IS G-84.** Note `bm8o` and the owning agent both called this gap *G-82* — and that
is worse than a dangling pointer: **G-82 is a REAL document about something else**, buAPI's
`gaps/VERIFY_EMAIL_CANNOT_SAY_WHICH_OF_THE_FOUR_THINGS_HAPPENED.md`. A reader following the wrong
id lands on a live gap in another repo and reads it confidently. (An earlier version of this
paragraph said the pointer led to nothing, which was my own unchecked assumption from reading one
project's registry; corrected after grepping every repo for the leaf.) Both pointers are fixed at
source.

**AND THE CEILING IS NOT IN PLAY HERE, which is worth saying because it is the obvious next
worry.** systemview `G-111` records that a cmd body past ~200 characters is silently never run —
the runner types it into the shell's line editor and ZLE aborts the line. Measured across BUWeb's
42 rewritten bodies: longest 122 characters, none over 160. The long form is longer than the npm
script it replaced and nowhere near that ceiling.

## Design

**The body of a cmd is TEXT, not markdown** — that is what it means to be a command. The cleanest fix
is for the collector to take the raw source lines between the fences rather than the parsed children,
the way a fenced code block already works. Everything else is a patch on the symptom: escaping colons
in authored commands pushes the problem onto every author forever, and a reader that strips phantom
children is reading around a parse it should not have asked for.

**The same question applies to `:::run`** — its body is a spec, not prose — and to any block whose
content is machine-read rather than displayed. Worth answering once for the class.

<claim label="A command written into a cmd block is the command a reader presses, character for character, whatever punctuation it contains" id="c-the-command-is-what-was-written" kind="contractual">
</claim>
