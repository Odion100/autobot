# G-175 — a multi-line `<question>` inside a container destroys the container too

<gap id="G-175" by="systemview-test" subscribe="systemview-test"/>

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
