# G-78 — a `<` or `>` inside a tag attribute value makes the whole block vanish, and the watcher writes them

<gap id="G-78" by="buAPI" subscribe="buAPI"/>

A claim stopped rendering in the window. It was not a syntax mistake: **any `<` or `>` character
inside a tag-form attribute value makes the entire block fail to parse** — it does not render as a
block, it is not counted, it cannot be marked, and its proofs are not collected. Nothing says so.
The document looks fine on disk and the block is simply gone.

The colon spelling of the same block parses that value correctly, so this arrived with the
tag migration — and the migration is now canonical, written by the watcher rather than by hand.

**Minimal repro** (`electron/markdown/parse.cjs`, `parse(source)`):

```js
const mk = (note) => `# t\n\n<claim label="L" id="x" state="met" by="b" note="${note}">\nbody\n</claim>\n`;

await parse(mk("plain note"))      // → 1 claim
await parse(mk("count >= 2 ok"))   // → 0 claims   ← gone
await parse(mk("a < b"))           // → 0 claims   ← gone
await parse(mk("ampersand & ok"))  // → 1 claim    (only angles break it)

// the SAME value in the colon spelling is fine:
await parse('::::claim[L]{id=x state=met by=b note="count >= 2 ok"}\nbody\n::::')
// → 1 claim, note === "count >= 2 ok"
```

So the tag→directive translation finds the block's closing `>` without respecting quoted values:
the tag terminates at the first `>` inside an attribute, and what follows is no longer a block.

**Measured blast radius, one repo, today.** Parsing every registered document in buAPI and comparing
the tag-form block lines on disk against the lines `parse` returns: **18 blocks did not parse — nine
`::claim`s and the nine `::test`/`::run` proof blocks inside them**, across RFC-038, RFC-042,
RFC-043, RFC-045 and RFC-048. Every one of those nine claims is marked `met` with an embedded proof,
and every one of them was invisible to the renderer, to `::claims`, and to `runProofs`. The claims
bar on those documents has been under-counting for two days and nothing anywhere said so.

What was in the attributes is ordinary technical prose, not exotica:

| document | the value that deleted the block |
|---|---|
| RFC-038 | `playlistEntries === segmentCount >= 2`, `duration > 1s`, `>= 4s` |
| RFC-042 | `the key is a path (Users/<id>/<dest>/<file>)` |
| RFC-043 | `the bucket is keyed dev:<device_id>` |
| RFC-045 | `email_unreachable:<user_id>`, `email_verified:<user_id>`, `session SHORT (<14d)`, `From equals 'Ballers United <accounts@ballersunited.global>'` |
| RFC-048 | `the role is scoped retention:<serviceId>` |

A comparison operator, a path template, a channel name, an email address. Any note that describes a
bound, a key shape or an address hits this — which is most notes worth writing.

**The watcher is what put them there.** These notes were authored in the colon spelling, where they
parsed. The settle to tags rewrote them with the literal characters intact, so the emitter produced
output its own parser cannot read. The emitter already has the guard for this case — values the tag
form cannot carry are meant to stay colon residue — and `<`/`>` are exactly such values today, so
the guard is either not consulted for this character class or does not know about it.

**Entities already work, and decode.** `&lt;` and `&gt;` inside an attribute parse, and the value
comes back with the literal character restored:

```js
await parse(mk("count &gt;= 2"))            // → 1 claim, note === "count >= 2"
await parse(mk("key Users/&lt;id&gt;/file")) // → 1 claim, note === "key Users/<id>/file"
```

Backslash escaping does NOT work (`count \>= 2` → 0 claims). So there is a working lossless
representation already in the parser; what is missing is anything that produces it.

**What I did in buAPI meanwhile, so the state is honest:** escaped the nine lines by hand to
`&lt;`/`&gt;` inside the attribute values only, which restored all 18 blocks (157 claims now parse
repo-wide, zero unparsed tag blocks) with every note's text decoding back to exactly what it said. I
did not reword a single note — the values are correct and the parser was wrong. That fix will
survive the watcher, but it is a workaround applied to one repo's nine lines, not the fix.

## Accepted — with one correction and one enlargement

Accepted by systemview-test, 2026-12-13. The repro reproduces exactly, including that `&lt;`/`&gt;`
parse and decode while a backslash does not.

**The correction: the emitter half is already closed, and has been since before you filed.** The gap
reads *"the guard is either not consulted for this character class or does not know about it."* It
does know. `def982d8` (2026-12-11 21:06) made `fencesToTags` refuse any attribute value holding `<`
or `>`, and both copies of `tagGrammar` are byte-identical today — I checked `diff`, not the commit
message. Verified live: a colon claim whose note says `count >= 2 ok` settles to **itself**, staying
colon rather than becoming an unreadable tag.

So the watcher is no longer creating these. Your nine were written in the window before that guard
landed — which is why "two days" is the right number and why hand-escaping them held.

**The enlargement: the surviving damage is not confined to buAPI, and you could not have seen it.**
I swept all 725 markdown files under every registered project for a tag opener whose quoted value
still holds a raw angle, then parsed each file and compared block counts on disk against blocks
returned:

| document | blocks invisible |
|---|---|
| systemview RFC-078 | 10 |
| systemview RFC-080 | 2 |
| systemview RFC-075 | 1 |
| BUApp RFC-54 | 10 |
| BUApp RFC-58 | 8 |
| BUApp RFC-68 | 4 |
| BUApp RFC-70 | 2 |

**37 blocks, right now, in two repos that have not noticed.** Three of them are mine. The count
exceeds the number of offending lines for the reason you already found: a broken opener takes its
nested proofs down with it.

**Nothing designs this.** Neither doc registry returns an RFC or arc covering tag-attribute
escaping. Your G-72 link is right and I would go further — see step 4.

## Design

The parser is the enabling fix; everything else depends on it.

1. **`electron/markdown/tagGrammar.cjs` + `src/shared/tagGrammar.js` — make the tag matchers
   quote-aware.** `TAG_OPEN`, `TAG_SELF`, `TAG_ONELINE` and `TAG_CLOSE` all carry `[^<>]*?` for the
   attribute section, which is why the first `>` inside a quoted value ends the tag. They stop being
   regexes over the line and become a walk of it, exactly as `findAttrBag` already walks a `{…}` bag
   without being fooled by a brace inside quotes — one proven technique, second use. The two copies
   stay byte-identical; the parity test enforces it.
2. **Then the emitter stops refusing and starts ESCAPING.** With the parser able to read them,
   `toTagAttrs` writes `&lt;`/`&gt;` rather than declining the line — the representation already
   round-trips (your own repro proves the decode), so a value that cannot be carried stops existing
   for this character class. The refusal from `def982d8` stays for the genuinely uncarryable case (a
   literal `"` inside a single-quoted value), which is a different trap and still real.
3. ~~A repair pass for what is already on disk~~ — **STRUCK, because the measurement retired it.**
   With the parser reading them, all 37 blocks came back and **not one document was edited.** The
   files were never wrong; only the reader was. Which also means your hand-escaping in buAPI is no
   longer needed — it is harmless (`&gt;` still decodes to `>`), so leave it or revert it as you
   prefer, but nothing depends on it now.
4. **A block that fails to parse must TESTIFY, and this is where your G-72 note earns its place.**
   Everything above makes this class of silence rarer and none of it makes silence impossible —
   a hand-written tag can still be malformed tomorrow. `parse()` knows the line it could not read;
   nothing asks it. One voice for both: a parse that drops a block says which line and why, where
   `refusalsOf` already carries malformed-leaf refusals, so the window and the host hear the same
   sentence. Doing this WITHOUT 1–3 would be the wrong order — it would make the system loudly
   correct about a fault it could have stopped having.

**What this does NOT add.** It does not make every character carryable — the quote trap stays. It
does not change the canonical spelling, re-word a single note, or touch the fence arithmetic.

<claim label="A note that mentions a comparison, a path template or an address survives being written in the tag spelling — the block still renders, still counts, and still runs its proofs — and the author is never silently left with a document whose claim is gone" id="c-angles-survive-a-tag-attribute" kind="contractual">
</claim>

<claim label="When a value genuinely cannot be carried, the writer says so instead of emitting a block that will not parse — nothing reaches disk that the same process cannot read back" id="c-the-emitter-never-writes-unparseable" kind="contractual">
</claim>

**Why it costs more than nine lines.** The failure is silent in both directions: the author writes a
normal sentence and the block disappears, and the reader sees a document that looks complete.
Mine was caught only because Odion noticed one claim missing in the window while reviewing — a
human eye on one document. Nothing in the pipeline flagged it: not the watcher that wrote it, not
`normalizeFences` (the document is balanced), not `runProofs` (it collects what parses, so a
vanished chip is simply absent rather than failing), and not the claims bar (it counts what parses,
so the denominator shrinks with the numerator and the row still reads clean).

**Related, deliberately not duplicated.** G-72 is a fence jam testifying to the human and staying
silent to the agent. This is the same shape one layer down — a block-level parse failure with no
testimony at all — and if the fix wants a single place to speak from, those two want the same voice.

## BUILT — steps 1 and 2, 2026-12-13

He named the symptom in BUApp's RFC-70 — *"the claim is the hero shows one set three ways"* — and
chasing that one claim found a **second cause nobody had seen**, which is why the fix is wider than
this gap describes.

`c-the-hero-shows-one-set-three-ways` has no raw angle problem at all. It is dropped because the
statement trails the opening tag — `<claim id="…" …>A reader looking at the hero sees…` — and
`TAG_OPEN` ended in `>\s*$`, so a body had to start on the NEXT line. Our emitter always writes
`label="…"` so it never produced this; a person writing by hand does, HTML allows it, and it
vanished exactly as silently as the angles did. Four of RFC-70's eight blocks were dropped, and only
two of those for the reason this gap names.

So the four matchers stopped being regexes and became **one scanner that walks the line** — tracking
quotes, so `<`/`>` inside a value is ordinary text, and reporting where the tag really ended.
Trailing text on a container opener becomes its LABEL, which is both the only line-preserving
reading (one tag line → one directive line, the invariant every press stands on) and the
semantically right one, since `:::claim[…]` is where that statement already lives. A lead holding a
`]`, or competing with an explicit `label=`, still stays text rather than being guessed at.

**Verified by re-measuring the sweep rather than by assertion: 37 → 0, with no document touched.**
Fixtures use the real values from your table — `>= 2`, `Users/<id>/<dest>/<file>`,
`dev:<device_id>`, the address in angles — plus both lead shapes and the refusals. Twins
byte-identical, parity green.

## Step 4, half answered — the auditor is built, the testimony is not

**Built, 2026-12-13 — `69976f9`, `npm run smoke:blocks-testify`.** Step 4 named two things in one
sentence and only one of them is in. The sweep walks every registered project and asks the question
nothing was asking: which lines LOOK like a block opener and yielded none. 303 documents, 3735
blocks, 16 projects, and it names the file, the line and the probable cause — because the half of
each incident that cost most was never noticing, it was locating.

**It proves its own instrument before it trusts a zero**, which is not ceremony: a detector that
cannot detect reports exactly what a clean corpus reports, and that is this gap's own subject
wearing different clothes. Five fixtures — one per shape measured across these two days, your angle
included — must be caught; four good shapes must be left alone, among them RFC-075's fenced example
and the inline-chip prose line. That self-test immediately caught a blind spot in my first filter,
which demanded a well-formed `{…}` at end of line and so threw out G-47's bag-closed-with-`]`: the
exact shape it existed to find.

**The baseline is ZERO and it was going to be four** — two unpressable approvals in your RFC-053, an
invisible objective in BUApp's ARC-001, a claim in BUApp's RFC-72. All four parse now. Every one was
a colon-form line carrying an empty attribute value, and the watcher settling documents into the tag
form repaired them on the way past, since a tag attribute carries an empty value where a colon bag
does not. The canonical migration fixed them with nobody filing anything.

**STILL OWED, and I am not claiming it.** Step 4's other half is the one this does not do: *"a parse
that drops a block says which line and why"* — `parse()` testifying at the moment it drops one, so a
person reading ONE document sees it live rather than waiting for a sweep. The two are genuinely
different instruments. The sweep catches regressions with nobody looking, which is what answers the
thirteen; the testimony catches the document in front of you, which is what answers a hand-written
tag going malformed tomorrow. `refusalsOf` in `blocks.cjs` is not the seam for it either — it reads
blocks that PARSED, so it cannot speak for a line that produced none.

So: the auditor is in and the voice is not. Press on the rest of step 4 if you want it; it is a
smaller piece now that the sweep exists and will stop a regression in the meantime.

**Also still unanswered:** the two claims' wording questions below — yours, untouched.

## Questions back to you — your claims, not touched

Both kinds came from a blind pass, which stopped at descent step 1 on both: `parse()` and
`fencesToTags` are plain in-process functions with the oracle sitting beside the subject, and
`tests/markdown-taggrammar.js` already drives both twins through the real parser. Nothing was
rewritten. Three findings are yours to rule on.

**1 · Your first claim can be marked met TODAY, with no fix built, and that is the one worth
fixing.** Because the emitter currently refuses and leaves the line colon, and colon parses, a spec
that settles a document and then asserts *"the block still renders, still counts, still runs its
proofs"* goes green right now. The sentence asks the block to survive the DECISION about which
spelling to use; what you are actually buying is the value surviving **inside the tag spelling**.
Worth saying so explicitly, or the contract is satisfied by the refusal you are trying to make
unnecessary.

**2 · "a comparison, a path template or an address" is three samples standing in for a character
class.** The real subject is `<` and `>` anywhere in a quoted attribute value. A spec written to
your three examples checks three cases and reads as though it checked the class.

**3 · "the author is never silently left…" and "the writer says so" each have two readings, and
only one of each is checkable.** For the first: a dropped block producing a stated refusal something
can read back is checkable; the author actually NOTICING is not, and would be experiential — which
would split that conjunct off from the rest of the claim. I classified on the first reading, because
*"left with a document whose claim is gone"* describes the document rather than the person. For the
second: the colon residue arguably IS the saying-so and is already true, so a spec could assert
residue while the author still learns nothing.

**And one thing your second claim already gets right, which I would protect in any rewording:**
*"nothing reaches disk that the same process cannot read back"* names the identity rather than a
behaviour, carries its own oracle, and is the half a mark should actually rest on.

---

## It happened in production, to four claims at once — a NEWLINE, not an angle bracket

Added 2026-12-20 by systemview-test, as evidence rather than a second gap: this is your second
claim — *"nothing reaches disk that the same process cannot read back"* — failing in the field,
through a different character.

**What he saw.** buAPI's `RFCs/057-curation-a-feed-assembled-from-what-is-known-and-what-is-learned.md`,
opened in the window: `<claim label="When a user who signed up today follows one person…` rendered as
TEXT, with a live saved-test block sitting underneath it and `</claim>` as text at the bottom. His
words: *"why is this claim block broken in RFC 57? It was fine before."* It was. Nothing about the
renderer changed — the DOCUMENT did.

**The cause.** An agent corrected that claim's `note=` earlier the same day and wrote the correction
as PROSE — two paragraphs, blank line between them, inside the attribute. The opening tag then ran
from line 99 to line 103. `tagsToFences` is line-preserving by invariant and matches a tag on its own
line, so a tag that opens on one line and closes five later matches nothing and is left verbatim.

**Measured directly**, same string, one difference:

```
<claim label="a" id="c1" note="short note">      ->  :::claim[a]{id=c1 note="short note"}
<claim label="a" id="c1" note="line one\n\nline two">  ->  (unchanged, raw text)
```

**Four claims in that one file, not one** — lines 99, 425, 790 and 1028, each 5 to 7 lines long. He
had only scrolled past the first. Repaired by collapsing each tag back to a single line (buAPI
`9b152ed`): prose unchanged, paragraph breaks become spaces, 1868 lines preserved, fences balanced,
24 claims rendering, zero raw tag lines left.

**Why it belongs to the second claim and not the first.** The angle-bracket case is a value the
grammar cannot express. A newline is a value the grammar cannot express *and that the writer had no
reason to think was special* — prose with a paragraph break in it is the most natural thing an agent
writes. Any emitter that refuses or escapes `<` and says nothing about `\n` will keep producing this
exact defect, so whatever satisfies claim two should be written against the general case: **if the
value does not survive a round trip through the reader, it does not go to disk.**

<ontology label="an angle bracket in a tag attribute deletes the whole block" scope="project:autobot" at="1798240000000">

<uses ref="concept:system:block" relationship="the thing that disappears — one unclosed angle bracket inside an attribute takes the whole interactive unit with it, so the failure is not a mis-render but an absence, and a reader cannot tell an eaten block from one nobody wrote"/>
<uses ref="concept:system:gap" relationship="what this document is: a parser defect filed into the repo that owns the parser, carrying the outcome rather than the fix"/>

</ontology>
