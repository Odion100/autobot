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

:::gap-claim[A note that mentions a comparison, a path template or an address survives being written in the tag spelling — the block still renders, still counts, and still runs its proofs — and the author is never silently left with a document whose claim is gone]{id=c-angles-survive-a-tag-attribute}
:::

:::gap-claim[When a value genuinely cannot be carried, the writer says so instead of emitting a block that will not parse — nothing reaches disk that the same process cannot read back]{id=c-the-emitter-never-writes-unparseable}
:::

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
