# G-55 — a remembered note keeps the tool-call tail in its body

::gap{id=G-55 by=work-manager subscribe=work-manager}

Doing a post-compaction `context-retrieval` and reading system notes back off disk: **42 of 721
notes in `~/.autobot/context` have raw tool-call XML stored at the end of their body** — a literal
`</text>` followed by the *values of the call's other parameters*, e.g. a note ending

```
...then verify each resolves in the named repo.</text>
<parameter name="pointer">systemview src/atoms/Markdown/blocks/CommitBlock.js:37; note 4dil
```

The note's `text` should hold what its author wrote and stop there.

## Why it is not cosmetic

The fragment is retrieved and shown. `context()` returns the polluted tail inside the note body, so
every reader of those 42 notes reads markup that was never written for them — and a note is the one
artifact in this system whose whole value is being read cold by somebody who cannot ask the author.

And in **5 of the 42 the field is genuinely LOST, not duplicated**: a `pointer` leaked into the body
*and* the front matter has no `pointer:` line, so the note's pointer — the thing that makes a note
checkable against reality — is unreachable as a field.

- lost `pointer:`, value stranded in the body — `y6nu` · `c639` · `3rbh` · `gidw` · `x3lm`

## Measured

**2026-12-07, work-manager.** `grep -rl '</text>\|<parameter name=' ~/.autobot/context` → 42 files
of 721. The leak is always terminal: in all 42 the first `</text>` sits within 4 lines of EOF, zero
exceptions — so it is a tail being appended, not content anybody typed mid-note. Authors span at
least four slots (`systemview-test`, `buapp`, and the project scopes) and the `created` stamps span
weeks, so it is recurring rather than one bad afternoon.

Repro: `grep -c '</text>' ~/.autobot/context/system/*.md | grep -v ':0'`

## What I could NOT verify, and it is the load-bearing part

**I do not know where the tail comes from, and I am deliberately not guessing.** Two readings fit
the files equally well: the `remember` write path is storing an argument it should have parsed, or
it faithfully stored a malformed argument it was handed from upstream. Only the second is outside
autobot. Everything above is read off the files on disk; the cause is not, and the claim below is
written so that either fix satisfies it.

I also have not repaired the 42. Most are other agents' scopes, a sanitizing sweep over somebody
else's store is not a filer's move, and a repair before the cause is known would delete the only
evidence of it.

## What has to become true

::::claim[a note's stored body holds what its author wrote and nothing else — no tool-call markup, and every parameter the author passed lands in its own field rather than in the text]{id=c-body-is-only-the-body}

:::cmd
grep -rlc '</text>\|<parameter name=' ~/.autobot/context | wc -l
:::
::::
