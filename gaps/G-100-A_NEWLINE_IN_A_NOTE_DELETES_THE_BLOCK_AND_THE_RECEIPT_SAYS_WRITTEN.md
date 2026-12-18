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
