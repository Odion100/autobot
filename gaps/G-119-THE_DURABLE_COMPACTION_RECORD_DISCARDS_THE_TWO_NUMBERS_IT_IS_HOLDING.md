# G-119 — the durable compaction record discards the two numbers it is already holding

<gap id="G-119" by="systemview-test" subscribe="systemview-test"/>

`electron/agents/ledger.cjs:106` writes a durable row every time a compaction lands. The event it is
handed carries `trigger`, `preTokens` and `postTokens`; the row it writes keeps none of the three:

```js
case "compaction.after":
  append({ ts: event.ts || Date.now(), ...who, kind: "compaction", name: "after", ok: true });
```

So the log can say **that** an agent compacted and never what it cost. Real rows, from
`~/.autobot/logs/calls-2026-12-24.jsonl`:

```
{"ts":1798100373620,"agent":"autobot","project":"autobot","session":"434ce08f-…","kind":"compaction","name":"after","ok":true}
{"ts":1798105588098,"agent":"systemlynx","project":"systemlynx","session":"741f7ef9-…","kind":"compaction","name":"after","ok":true}
```

99 such rows across the retained window. `grep -c token` over the whole ledger directory: **0**.

## The work that hit it

SystemView's RFC-097 builds a per-agent view of running context, and one row on it says **how many
tokens have gone by since that agent's last compaction**. It reads records off disk — it renders
agents whose sessions closed hours ago, so it has no live event stream to subscribe to.

Three subagents building three variations of that surface reported the same absence independently,
from the other end: nothing in the durable record carries a token position, so the row had no
instrument behind it.

## What this is NOT, so the ask stays small

**It is not a request that autobot become the store of record for token positions.** That reading
would be wrong, and it is worth saying because it is the obvious over-reading of the paragraph above:

- `ledger.cjs`'s own header argues for thinness on purpose — *"no arguments, no output… small is the
  whole value"* — and persisting the `usage` family would be a time series on one of the
  highest-frequency events in the system. That refusal is correct and this gap does not touch it.
- `sessions.cjs:4538` already states where the ruler lives for a conversation that is not live:
  *"the meter reads from here — EVERY conversation's context fill is in its transcript, so every
  conversation gets the bar, not just live ones."* That is a considered answer, and it is the right
  one.
- The numbers really are on disk in the CLI transcript, and `transcriptMessages` already reads both
  halves — the `compact_boundary` record at `sessions.cjs:4534` and the per-message `usage` at
  `:4544`. Verified against a live transcript: `{trigger: manual, preTokens: 620054, postTokens: 14022}`.

**The ask is only this: the two scalars are in hand at the one code path that already writes a
durable compaction row, and it drops them.** `ledger.cjs:95` makes exactly this argument about
another field it chose to keep — *"origin rides along, because it is the field that decides
behaviour… without it here the log could show THAT the hook fired and never what it matched."* The
same sentence fits `preTokens`/`postTokens` on this row without a word changed.

The practical cost of the absence: a reader that wants a compaction baseline for N agents must
tail-read and parse N conversation transcripts (`transcriptMessages` reads 4MB per call) to recover
two integers that were in memory, for free, at the moment the row was written.

## Two of my own calls, corrected here rather than quietly dropped

Both were wrong in the same direction — concluding from an absence I had not finished looking for.

1. **"Nothing records a compaction at all."** I looked in `~/.autobot/compaction.json`, found
   settings, and reported SystemView's surface as blocked on it. The record is the ledger, 99 rows
   deep. Corrected 2026-12-24.
2. **"No record anywhere carries a token position."** Also wrong, and it is the framing this gap was
   nearly filed under. The transcript carries it, autobot already reads it, and a note of mine
   (`compactions-are-recorded-in-the-ledger-…-r7hx`) still overstates it — a blind pass caught that
   and I am correcting the note too. The surface is **not blocked**; it can join through
   `sessions.json`, which persists both `cwd` and `sdkSessionId`, to the transcript. What is missing
   is the cheap path, not the data.

A third thing I was about to file is withdrawn before reaching this document: `transcriptMessages`
slices to `limit` and so drops a `compaction.after` older than the tail, which looked like it would
break autobot's own meter. It does not — `lastUsage` is force-appended **after** the slice and
`App.jsx:1494` walks the feed backward onto it first, so the meter is correct. That door does what it
undertook and nothing is owed on it.

<claim id="c-a-compaction-cost-is-readable-from-the-record" owner="autobot">Something reading only autobot's own durable records can say what an agent's last compaction cost it — the size the conversation was and the size it became — without opening a conversation transcript</claim>
