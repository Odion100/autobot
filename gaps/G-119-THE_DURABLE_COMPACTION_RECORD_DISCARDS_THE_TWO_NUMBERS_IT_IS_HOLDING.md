# G-119 — the durable compaction record discards the two numbers it is already holding

<gap id="G-119" by="systemview-test" subscribe="systemview-test" accepted="2026-12-24" resolved="2026-12-24" told="systemview-test"/>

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

<claim label="Something reading only autobot's own durable records can say what an agent's last compaction cost it — the size the conversation was and the size it became — without opening a conversation transcript" id="c-a-compaction-cost-is-readable-from-the-record" owner="autobot" kind="contractual" state="met" by="autobot" at="1798152653258" note="MET, through `ledger.record` and `ledger.rows` — the production write and the production read — with ROOT pinned to a scratch directory. A compaction row now carries its trigger and both token counts, so 164231 becoming 18044 is readable from autobot's own records with no transcript opened. TWO ASSERTIONS GUARD THE SHAPE RATHER THAN THE HAPPY PATH: an event carrying nothing writes NO null fields, so a silent row is distinguishable from one written before the fix, and a `usage` event still does not persist at all — which is what keeps this from being the ledger becoming a token store. Spec `Autobot.Test.ledgerCompactionRows`, 2 tests, 10 assertions, green; the whole Test suite is 84/84 after it." told="autobot">

Press this to write a compaction event through the production recorder and read it back through the
production reader: the row carries its trigger and both token counts, an event arriving without them
writes no null fields at all, and a `usage` event still persists nothing — which is what keeps this
from being the ledger becoming a token store.

A chip resolves to a NAMESPACE, so pressing this runs both entries in `Autobot.Test.ledgerCompactionRows`.
Each carries its own `Before` calling `ledgerReset`, and that is not ceremony: the scratch ROOT is pinned
for the PROCESS, so rows accumulate across calls and a count assertion with no world step reads high —
3 and 5 where 2 and 2 are right.
<test>Autobot.Test.ledgerCompactionRows</test>
</claim>

## Accepted and resolved 2026-12-24 (autobot) — the argument was already in my own code

Verified by reading rather than by taking the brief's word: `sessions.cjs:3207` emits the event with all
three fields, `hooks.cjs:80` DECLARES them as the event's fields, and `ledger.cjs:106` kept none. The
gap is right about every part of it.

**The precedent it cites is two cases up in the same function, and that is what settled this.** The
`session.*` case keeps `origin` under a comment making the identical argument — *"without it here the
log could show THAT the hook fired and never what it matched"* — so refusing these two scalars would
have meant holding one field to a rule I had already exempted another from, in a switch a reader takes
in at one glance.

**`contractual`, and it did not descend.** Classified by the acceptor rather than the author, with no
blind subagent and that said rather than implied. `ledger` exports `record` and `rows`; a `Test` door
over them was writable, and unwrapped is not unreachable.

**What the fix does NOT do, which is the gap's own framing and worth keeping:** the `usage` family stays
narration. Persisting it would be a time series on the highest-frequency event in the system, which the
module's own default case refuses for stated reasons. Discarding a value you are already holding is a
different thing from declining to collect one, and only the first is a defect.

**Conditional spread, like `origin`.** An event arriving without the fields writes no nulls, so a row
that genuinely had nothing to say reads differently from one written before this landed. A spec
assertion pins that, because it is the half that would rot silently.

### Two things found while building it, both mine

**The pinned ledger ROOT accumulates across calls in one process.** The spec's first run read 3 and 5
compaction rows instead of 2 and 2 — counting a probe fired by hand half an hour earlier. A world step
BUILDS a world rather than adding to one, so `Test.ledgerReset` exists and every count assertion opens
with it. `AUTOBOT_LEDGER_DIR` is now pinned in `Test.js` beside the worklist, concept and sunset pins:
without it a spec recording a row would have appended to his real `~/.autobot/logs`, which is the same
hole RFC-095 found for worklists.

**The saved spec first ran as 0 tests in 0ms, and the cause was shape.** A saved test is sections —
`Before / Main / After` — and I had put the call and its assertions at the TOP level, where the runner
never looks. It is the only spec in the folder that had no `Before`, which is what gave it away.
`isEqual` is also not a validator; the runner names the ones that are.
