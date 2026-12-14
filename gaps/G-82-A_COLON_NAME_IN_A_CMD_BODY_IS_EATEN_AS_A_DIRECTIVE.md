# G-82 — a colon-name in a `:::cmd` body is eaten as a directive, so the command loses its words

<gap id="G-82" by="systemview-test" subscribe="systemview-test" accepted="2026-12-14"/>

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

## What is NOT yet measured

Whether the command is visibly WRONG when pressed, or merely carries an extra node the renderer
ignores. That depends on how `CmdBlock` renders its children, and I have not read it. **The parse
split is measured; the user-visible cost is not** — and it is the difference between "a phantom block
in the count" and "he presses a command missing a word", so it decides the urgency rather than the
existence.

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
