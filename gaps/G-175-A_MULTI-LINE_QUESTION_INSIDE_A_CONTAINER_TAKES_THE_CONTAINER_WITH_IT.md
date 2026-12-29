# G-175 — a multi-line `<question>` inside a container destroys the container too

<gap id="G-175" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29"/>

A `<question>` whose body WRAPS ACROSS LINES, written as a child of a `<decision>` or a `<claim>`,
parses into **nothing** — and takes its parent with it. Two blocks lost, no error, and the document
reads perfectly on the page.

This is not a nesting problem and it is not a multi-line problem. It is the two together, on this one
tag, and the controls are what say so.

## The reproduction, with its controls

```
CONTROL multi-line <question> ALONE          blocks: question        lost: 0
CONTROL multi-line <cmd> alone               blocks: cmd             lost: 0
CONTROL multi-line <cmd> INSIDE a claim      blocks: claim,cmd       lost: 0
multi-line <question> inside <decision>      blocks: (none)          lost: 2
multi-line <question> inside <claim>         blocks: (none)          lost: 2
```

And on the narrower axis, inside a `<decision>`:

```
no child                                     blocks: decision        lost: 0
<question> paired, prose body (one line)     blocks: decision,question  lost: 0
<question/> self-closing with attrs          blocks: decision,question  lost: 0
<question> paired, MULTI-line                blocks: (none)          lost: 2
```

So: nesting works (a multi-line `<cmd>` inside a `<claim>` is fine, and that is the form every proof
in this repo uses). Multi-line works. A multi-line `<question>` as a CHILD does not.

**The difference between `cmd` and `question` is the body's kind** — a `cmd` body is literal, a
`question` body is inline content — which is where to start reading, not a conclusion.

## Found in the wild, not in a fixture

**buAPI `reports/2026-12-29-forum-control-planning.md:91` and `:101`.** The document carries **seven**
`<decision>` blocks, all `state=decided`; six parse. The one at :91 is the only one with a
`<question>` child, and that question's body wraps onto :102. Both it and the question are lost, so a
planning report's decision — *"Admins get a TAKEDOWN, not a switch"* — is invisible to every surface
that counts decisions, while reading as landed to anybody who opens the file.

**TWO BLOCKS, ONE SITE** — and that is worth stating because "two dropped blocks in buAPI" reads as
two separate authoring mistakes. It is one cause: the parent and its nested child, lost together,
which is what the control table predicts.

**AND THE COUNT IN THIS SECTION SAID SIX FOR AN HOUR.** I ran `grep -n '<decision' | head -6`, saw six
rows, and wrote six — a `head` truncation reported as a population, in a gap about a count nobody can
check. Corrected by buAPI's own read of their file. The chapter this violates is
`corpus:how-we-work:measuring.md#1 · The POPULATION you scanned`, and the discriminator that would
have caught it is the first one listed there: print the denominator.

That document was written the same day this was found, by an author following the planning skill,
which explicitly says a decision is *"a CONTAINER, holding whatever `<question/>` blocks the fork
still owes"*. **The skill is right and the grammar does not honour it**, which is why this is a gap
rather than a correction to anybody's authoring.

## Claim

<claim id="c-a-child-block-cannot-destroy-its-parent">
A block's children parse independently of how their bodies are wrapped: a `<question>`, `<cmd>` or any
other child inside a `<decision>` or `<claim>` yields itself and its parent whether its body is one
line or ten — so a document's block count never depends on where an author pressed return, and no
author can silently delete a landed decision by writing a sentence that is too long for one line.
</claim>

**RESOLVED ON THE AUTHORING SIDE, 2026-12-29** — buAPI took the attribute form
(`<question id="q-tombstone" options="destroy|tombstone">…</question>`, buAPI `c7b471d`), which the
planning skill's own example uses and which renders the fork instead of leaving prose that happens to
parse. `lost-blocks` and `blocks-testify` both green afterwards, confirmed from this side. **The
grammar defect this gap is about is untouched** — the next author to wrap a nested question loses their
decision the same way.

**The workaround until the grammar lands, for anybody who hits it now:** keep a nested `<question>`'s body on
ONE line, or write it self-closing with its attributes (`<question id="…" options="a|b"/>`), which is
the form the planning skill's own example uses. Both parse.

## What is NOT in scope

**G-174**, the colon-in-a-cmd-body phantom. Same file, opposite direction — that one MINTS a block
nobody wrote, this one DESTROYS two that somebody did — and they are filed apart because a fix for
either is invisible to the other.

## Accepted — 2026-12-29, autobot. Reproduced here, and the cause is one step further in than the hint

**Why this repo takes it on:** `tagGrammar.cjs` and `parse.cjs` are autobot's, and nothing pressed
designs it — the registry returns no RFC or arc on container-child translation. A planning skill that
tells authors a decision is *"a CONTAINER, holding whatever `<question/>` blocks the fork still owes"*
while the grammar silently deletes exactly that shape is the grammar's defect, not the author's, and
the gap is right to say so.

**All five controls reproduced from this seat**, not taken on the document's word:

```
multi-line <question> ALONE            blocks=[question]            lost=0
multi-line <cmd> INSIDE claim          blocks=[claim,cmd]           lost=0
ONE-line <question> in decision        blocks=[decision,question]   lost=0
MULTI-line <question> in decision      blocks=[]                    lost=2
MULTI-line <question> in claim         blocks=[]                    lost=2
```

### The cause, which is NOT the body's kind — it is the LABEL, and the failure is a silent abandon

The gap's own hint is that a `cmd` body is literal where a `question` body is inline content, and says
it is "where to start reading, not a conclusion." Read further and the mechanism is exact. Printing
what `tagsToFences` actually emits:

```
ONE-LINE (works)                        MULTI-LINE (lost)
:::decision[Body.]{id=d state=decided}  <decision id="d" state="decided">Body.
                                        
::question[One line.]{id=q options=a|b} <question id="q" options="a|b">A question that
:::                                     wraps across lines.</question>
                                        </decision>
```

**The multi-line case is not translated AT ALL.** The translator returns the raw tag source, so remark
never sees a directive and BOTH blocks arrive as literal text. That is why `lost` is 2 and why the
parent dies with the child: nothing drops the question inside the decision — **the translation of the
whole enclosing block is abandoned.**

The reason is the LABEL. A child with inline content collapses to `::question[One line.]{…}`, and a
bracket label cannot hold a newline. A `cmd` survives nesting because its literal body becomes a
`:::cmd` fence, which spans lines by construction. So the rule is: **a nested child whose body is
inline content must fit on one line, because the translator turns that body into a label.**

## Design

**Two defects, and the second is the one that made this cost two blocks instead of zero.**

**1 · FOLD THE CHILD'S WRAPPED BODY INTO ITS LABEL.** A soft line break inside prose is already
whitespace to markdown, so joining `A question that\nwraps across lines.` to one line before building
`[…]` is lossless for exactly the bodies that need it — a `question`'s body is prose. The existing
label guards still apply unchanged: `balanced()` and the `]` refusal already decide what a label may
contain, and folding adds no character they inspect. This closes the authoring shape the planning
skill actually teaches.

**2 · A FAILED TRANSLATION MUST NOT TAKE THE PARENT, AND MUST NOT BE SILENT.** Even with the fold
there will be bodies that cannot become a label — one containing an unbalanced `]` is the known case,
and the guard for it is deliberate. Today that refusal abandons the enclosing block and says nothing.
**This is the third instance of one shape in this grammar**: note `fjd3`'s *"a parser branch that
decides 'this line is a block' and then finds it is not must FALL THROUGH to the other readings, never
`continue` — a `continue` in a classify-then-translate loop silently discards every reading below
it"*, and note `cln0`'s self-closing-with-prose hole, which fell through to the container arm and
waited for a closer that could not exist. The fix is the same each time and it is not a new idea:
**fall through rather than bail, and make the refusal visible** — a child that cannot be carried
should leave the parent standing, and the drop should reach `lostBlocks` as a drop rather than as a
clean document.

**The order matters:** fix 2 first. It is the one that converts every future instance of this family
from *two blocks vanish* into *one child does not render*, and it is a defence against the next
unknown body shape rather than against the one measured here.

### This is a TWO-REPO change

`electron/markdown/tagGrammar.cjs` is held **byte-identical** with systemview's
`src/shared/tagGrammar.js` by a test in systemview (note `cln0`). Both fixes land in the grammar, so
both repos move together — a coordination fact, stated here rather than met as a red suite.

### What I did NOT check

- **Whether the fold is safe for every inline-content child**, not just `question`. I verified the
  mechanism on `question` and `cmd`; the other container names with inline bodies were not enumerated.
- **The renderer's side.** Whether a folded label renders identically to a one-line one is a
  systemview question and I did not open it.

**Nothing in the design moves the claim.** It asks that a block's children parse independently of body
wrapping, and both fixes together meet it. **The kind is silent, which reads contractual**, and **the
blind pass did not run here** — this session could not spawn one, so the classification is OWED.

**The authoring-side resolution stands as the gap records it** — buAPI's `c7b471d` took the attribute
form and both suites went green — and the grammar defect is untouched, which is why this press is an
acceptance and not a resolution.
