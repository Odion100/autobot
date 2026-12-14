# G-86 — a pointer held for the turn boundary is delivered after the compaction that made it moot

<gap id="G-86" by="systemview-test" subscribe="systemview-test"/>

Found from his observation: *"context maintenance and context retrieval just fired for a BU app. He
was at 19%."* Both pointers arrived together, and one of them was asking for room the session had
just been given.

## The measurement

BUApp's session `fcb8972b`, 2026-12-14, the last two hook lines in `agents.log`:

```
14:41:59.762Z  hook fired: context-maintenance on usage           -> skill:context-maintenance
14:41:59.766Z  hook fired: context-retrieval   on compaction.after -> skill:context-retrieval
```

Four milliseconds apart. `context-retrieval` is correct — a compaction had just landed. The other
one is not: `context-maintenance` matches on `{"pctToAutoCompact": {"lte": "0"}}`, and after that
compaction the session was at **19%**, which is 41 points clear of its soft line.

**It was not an auto fire.** The last `compaction fired` for this session was 11:36:12; nothing
armed at 14:41. So the compaction was manual, and the whole sequence is:

| | |
|---|---|
| 14:08:37 | held at 60% on `pass-not-done` |
| 14:22:29 | still held at 60% |
| ~14:41 | he compacts by hand |
| 14:41:59.762 | the maintenance pointer is DELIVERED — at 19% |

The hook matched correctly, at 60%, while the hold was live. The pointer is session-level, so
`deliverAt` held it for the turn boundary — and the compaction landed at that same boundary.

## The cause

`flushTurnEndHooks` (`electron/agents/sessions.cjs`) does three things in one pass, in this order:

1. `if (s.compactionCtl && s.compactionCtl.pendingPush) pushCompact(s);`
2. held deliveries
3. `for (const { hook, event } of held) deliverHook(s, hook, event);`

A pointer whose `when` was true at MATCH time is delivered at FLUSH time with no re-check, and step
1 can invalidate step 3's premise inside the same flush. The manual case is worse still: the harness
has no `pendingPush` to look at, so it cannot even know a compaction is about to happen.

**This is general, not specific to this hook.** Any `when` that describes a condition a compaction
resolves — fill, distance-to-compaction, a hold reason — can be matched while true and delivered
after it stopped being true. The pointer arrives pointing at a problem that was just solved, and
the hook's rate budget is spent on an arrival that helped nobody.

## What this is NOT

Not the deadlock. That was a separate defect in the same mechanism — the hold and the ask sharing no
condition, with `3-per-rise` starved by its own effect — fixed in `1ec6b55`. Moving the maintenance
hook onto `compaction.hold` makes the match honest at match time; it does **not** make the DELIVERY
honest, because a `compaction.hold` pointer is session-level too and is held for the same boundary.

Not `G-85` either. There the pointer never reached a `user` turn at all. Here it arrives — it is
simply no longer about anything.

## Claims

<claim id="c1">When a session's fill crosses its compaction line and a pointer is matched on that fill, then compaction happens before the pointer is handed over, the agent is not asked to make room it already has</claim>

<claim id="c2">When a held pointer's condition has been resolved by the time the turn boundary arrives, the agent is told the moment passed rather than handed a pointer about a state that is over</claim>

<claim id="c3">Upon a hook's pointer being dropped because its moment went stale, the rate budget it would have spent is not spent, so the next genuine crossing can still ask</claim>
