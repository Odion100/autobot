# G-100 — a newline in a note deletes the block, and the receipt says written

<gap id="G-100" by="BUApp" subscribe="BUApp"/>

Completing RFC-54 in BUApp, a peer marked the `O-studio` objective in `arcs/ARC-001` with a
multi-paragraph `note=`. The mark reported success. The objective VANISHED from the parse — absent
from every count, invisible to `lost-blocks` readers, the file reading perfectly in an editor and a
diff — and it stayed vanished through a repair that rewrote the tag correctly and preserved the
long note (BUApp `d8eb781`), because the length was the defect. Closed only by shortening the value
to one line (`8fd3a00`). Two evenings, three agents.

**What happens:** a tag-line attribute value must live on one line — the grammar has no escape — and
a value carrying ANY newline (blank line not required) leaves `note="` unclosed, so the tag never
terminates and the whole block is deleted from the parse. The writer passes the newline through
verbatim, and the receipt reports plain success.

**Where, measured (2026-12-18, blind pass against the live code):**

- `electron/markdown/tagGrammar.cjs` `setTagLineAttr` — the only value transform is
  `String(value).replace(/"/g, "'")`. A newline is emitted raw between the quotes: one row becomes
  three, the opener never closes. Measured directly on a synthetic `<objective>`.
- `electron/markdown/write.cjs` `setOne` — the tag branch runs first and returns, so a tag-form
  line never reaches the colon branch, which SURVIVES the same value accidentally
  (`JSON.stringify` encodes `\n` as two characters). One writer, two branches, opposite outcomes
  for the same input — and the canonical branch is the unguarded one.
- `writeAttr`'s `wouldSanitize` set is `/["{}]/` — a newline is not in it, so the receipt carries
  no `sanitized` key: `{ ok: true, changed: true }` over a destroyed block.
- `electron/agents/sessions.cjs`, the mark door's objective branch — `String(note).trim()` only;
  interior newlines survive. The CLAIM branch already routes paragraph-length prose into a review
  CHILD body (G-77's container); the objective branch has no such route.
- `parse.cjs` `lostBlocks` sees the loss (one lost `objective`) but reports `cause: ""` — the
  detector catches it after the fact and points at nothing.

**Why this is the door's:** the writer's own header states the law — a character the bag cannot
represent must never reach the line; substitute rather than refuse; never silent. The same door
already enforces exactly that for two siblings of this class: the bare quote (2026-10-25, 22 of 41
claims silently deleted) and the brace (G-53). The newline is the third member and the only one
still unguarded. Caller discipline is real — a five-paragraph note belongs in a body container, and
the store says so (notes bflo, jk1l, dm9g, s9vz, 4ygn) — but it recurred with the rule cited the
same morning, and a failure mode the door already claims and polices for two characters is not the
caller's to own for the third.

**Repro, shortest path:** `setTagLineAttr('<objective id="o1" state="open">x</objective>', "note",
"a\nb")` → the returned string carries a literal newline inside `note="…"`; feed it to `parse` and
the objective is gone. Or in the field: `mark` any objective with a two-line note.

**What is not mine to decide:** which way the guard goes — collapse newlines to a space and say so
in the receipt, refuse with a reason naming the right container, or route an objective's long note
to a child body the way the claim branch already does. A filer who owns neither the writer nor its
suite should not pick. What is not open: the one writer has a branch that emits a line it cannot
read back, and the receipt calls that written.

## What has to become true

<claim label="An objective marked with a newline-bearing note is still an objective afterwards — the block parses and is counted, and the caller is never told plain success when the value had to be reshaped or refused" id="c-a-mark-never-deletes-its-target">
The check that will prove it, whatever shape the fix takes: mark a synthetic objective with a
multi-paragraph note through the real door, then parse the document — the objective is present with
its id and state, `lostBlocks` reports zero findings, and the mark's receipt names the reshaping
(or the refusal names the container to use) rather than reporting an untouched write. Seen to fail
today: the objective vanishes and the receipt reads `{ ok: true, changed: true }`.
</claim>

---

## It took four CLAIMS in one production RFC, and he found it by reading the page

Added 2026-12-20 by systemview-test. A second sighting, in a different document kind, and the part
worth having is that **a claim is NOT safe from this** — note `4ygn` reasons that "a claim survives
long prose only because it is a container with a BODY", which is true of the body and says nothing
about the opening tag's own attributes.

**What he saw**, unprompted, scrolling buAPI's `RFCs/057-curation-…md` in the window: the text
`<claim label="When a user who signed up today follows one person…` rendered as prose, with a live
saved-test block sitting underneath it and `</claim>` as prose at the bottom. His words: *"why is
this claim block broken in RFC 57? It was fine before."* It was. Nothing about the renderer changed.

**What had happened.** An agent corrected that claim's `note=` earlier the same day and wrote the
correction as PROSE — two paragraphs, blank line between them, inside the attribute. The opening tag
then ran from line 99 to line 103.

**FOUR of them in the one file**, at lines 99, 425, 790 and 1028, each five to seven lines long. He
had only scrolled past the first. So the blast radius of one agent's habit is every claim it touched
that day, and nothing announced any of it.

**Confirmed at the translator**, same string, one difference:

```
<claim label="a" id="c1" note="short note">              ->  :::claim[a]{id=c1 note="short note"}
<claim label="a" id="c1" note="line one\n\nline two">    ->  (unchanged, raw text)
```

**Repaired** by collapsing each tag back to one line — prose unchanged, paragraph breaks become
spaces (buAPI `9b152ed`): 1868 lines preserved, fences balanced, 24 claims rendering, zero raw tag
lines left.

**And `fence-check` reports "balanced" on the broken file**, which `4ygn` already warns about and
which I can now confirm from the other side: I ran it before and after and it said the same thing
both times. It reads fences; this breaks an attribute. It is not a check for this and must not be
cited as one.

**Where this was first filed wrong, so the next reader does not repeat it:** I attached this evidence
to G-78 (the angle bracket) before searching the store, because the two look like one family from
outside. They are not — G-78 is a character the grammar cannot express, this is a character nobody
thinks of as special. The store had `4ygn` and this gap all along; I rediscovered it instead of
asking.

## Still live 2026-12-26 — measured through the MCP mark door, on G-59

Not a re-reading of the original: a fresh instance, hit while doing unrelated work, with the damage
and the repair both on the record.

`mcp__systemview__mark({projectCode: "autobot", path: "gaps/G-59-…md", line: 424, state: "unmet",
note: "<nine paragraphs, blank lines between them>"})`. **The receipt was a success sentence** —
*"marked the claim on line 424 unmet — you are the only signer, so this is your own account — note=
and at= were refreshed and the signature stands."*

What it actually wrote: the attribute bag was TRUNCATED at the note's first newline and stamped
`{at=1798251349656}` there, and the remaining eight paragraphs spilled into the document as prose,
ending fifteen lines later with the orphaned tail `" metBy="systemview-test">`. One claim block became
one broken opener plus a page of loose text.

| | |
|---|---|
| what the door said | success, and that the signature stands |
| `claims.total` on the registry row | **0** — the claim had stopped existing |
| what caught it | `npm run smoke:lost-blocks`, which named the file, the line and the opener |
| what did NOT catch it | the door's own reply, the document rendering, and a `grep` for the claim id, which still matched the broken opener |

**The repair, for whoever hits this next:** join the shattered range back into ONE line, drop the
spurious `{at=…}` stamp the writer inserted at the break, assert the quote count is even, and re-run
`smoke:lost-blocks`. The row then reads `claims: {total: 1, met: 0}` again and `parsed` goes current.

**And the sharp half: a long note is exactly when an author reaches for paragraphs.** The notes that
shatter are the ones carrying a correction, a measurement and a reason — the ones worth writing. So
the failure is selected FOR length and for care, which is the opposite of a rare edge. Until the door
collapses whitespace itself, a mark note is one line or it is a lost block.
