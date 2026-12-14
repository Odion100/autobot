# G-85 — a context pointer can leave the input queue undelivered, and the receipt already says it arrived

<gap id="G-85" by="systemview-test" subscribe="systemview-test"/>

Found answering his question: *"context retrieval did not fire for BU app when he came back. But it
did for you."* He is right, and the records say the opposite.

## The measurement

BUApp's session `fcb8972b`, after its compaction on 2026-12-14:

```
06:28:33.419Z  agents.log   BUApp … hook fired: context-retrieval on compaction.after -> skill:context-retrieval
06:28:33.420Z  transcript   queue-operation  enqueue
06:28:33.420Z  transcript   attachment  queued_command  <context-hook name="context-retrieval" on="compaction.after"> …
06:28:44.962Z  transcript   queue-operation  remove
06:28:44.962Z  transcript   queue-operation  remove
```

The pointer's text exists in the transcript **only** as that `queued_command` attachment. It never
appears in a `user`-role turn, so nothing ever read it. The receipt was written one millisecond
**before** the enqueue.

**And the control is what makes this a defect rather than a theory.** My own session `7225a2d7` was
handed the identical pointer:

| | enqueued | `remove`d | reached a `user` turn |
|---|---|---|---|
| BUApp `fcb8972b` | 06:28:33.420 | 06:28:44.962 | **never** |
| systemview-test `7225a2d7` | 06:34:03.944 | 06:34:07.628 | **yes — 06:40:53.453** |

So `remove` is the ordinary consumption path for a pointer delivered mid-turn; it is not by itself
the fault, and reading it as one was my first wrong answer. One mechanism, two outcomes, and **no
record the system keeps distinguishes them.**

## The cause — one layer short of a fix that was already made

`deliverHook` in `electron/agents/sessions.cjs` carries this, immediately above the receipt:

> *"THE RECEIPT, AND IT IS WRITTEN AT DELIVERY, NOT AT MATCH. A pointer held for the turn boundary
> has not reached anyone yet; a receipt at match time would put a row in the feed for something that
> had not happened."*

The reasoning is right and it stopped one step early. The receipt moved from MATCH to PUSH, and a
push is not a delivery either — the same sentence applies verbatim one layer out: *a pointer on the
queue has not reached anyone yet.*

```js
try {
  s.input.push({ type: "user", message: { role: "user", content: [{ type: "text", text: pointer }] }, … });
} catch {}
s.nextTurnFromHook = true;
emit(s, { kind: "hook.fired", … });
logLife(s, `hook fired: …`);
try { hooks.recordFired(h, { agentId: s.agentId, projectCode: s.projectCode }); } catch {}
```

The push sits in a bare `catch {}`, so a push that **throws** also writes the receipt and spends the
cadence.

**The seam that already knows is three lines up.** `s.nextTurnFromHook = true` is commented
*"committed when that turn actually begins"* — there is already a later moment that knows a
hook-started turn really started. The receipt wants to be there, not here.

## What it costs

- **The rate is spent on a delivery that did not happen.** `recordFired` stamps `lastFired`, so a
  `once-per-day` pointer nobody received does not come back that day.
- **`until: run` cannot rescue it** — that clears on a run whose source is the hook's `do`, and no
  run is ever opened by a pointer nobody read.
- **The feed and the log both assert the delivery.** A log that omits is a log that lies; this one
  *asserts*, which is worse — it is the surface testifying instead of reading state.
- **The human is the only detector.** This one was found because he noticed an agent behaving as
  though it had not been told, and said so.

## What I did NOT measure, and am not claiming

**Why BUApp's was removed and mine was not.** Two pointers were in flight for BUApp — the
`context-maintenance` one enqueued at 06:28:31.907 and this one at 06:28:33.420 — and both were
removed in the same millisecond; mine was alone. Concurrency is the condition worth suspecting, not
a cause I have shown.

The defect stands either way, and is independent of it: **the receipt is written by the sender at
hand-off, and nothing downstream is ever consulted.** Whatever removes a queued pointer, no record
can currently tell an arrival from a discard.

## Reproduction

Read any session's transcript and compare the two sides of the same pointer — the enqueue receipt
against whether its text ever became a turn:

<cmd>
node -e 'const fs=require("fs"),rl=require("readline");const f=process.argv[1];const r=rl.createInterface({input:fs.createReadStream(f)});r.on("line",l=>{if(!l.includes("A compaction just finished"))return;const j=JSON.parse(l);console.log(j.timestamp,"type="+j.type,"role="+((j.message||{}).role||"-"),"att="+((j.attachment||{}).type||"-"))})' ~/.claude/projects/-Users-odionedwards-BUApp/fcb8972b-2672-4618-9b3a-55006bde46d8.jsonl
</cmd>

A pointer that arrived shows both an `attachment queued_command` row and a later `user` row. BUApp's
shows only the first.

<claim label="When a hook's pointer is recorded as fired, an agent really received it — a pointer the session never read leaves no receipt saying otherwise" id="c-a-receipt-means-it-arrived">
</claim>

<claim label="When a pointer does not reach the agent, the hook's cadence is not spent on it — the moment it was written for still meets somebody, or the record says plainly that it never did" id="c-an-undelivered-pointer-is-not-counted-as-sent">
</claim>

## It eats the valve's own `/compact` — and that is the instance that matters

I filed this for hook pointers and did not think to ask whether it reached the other writer into
`s.input`. It does, and there the cost is not a missed procedure — it is a session that never
compacts.

**Measured the same day, hours later, on BUApp, from his transcript:**

```
11:36:02.712  agents.log   compaction armed: hard, cannot be stopped at 77% · 10s
11:36:12.728  transcript   attachment  queued_command   [{"text":"/compact"}]
11:36:12.729  transcript   queue-operation  enqueue
11:36:15.099  transcript   queue-operation  remove        ← 2.4s later, never dequeued
```

The `/compact` never became a turn. BUApp was mid-turn grinding through a maintenance pass — an
unbroken run of `tool_result` messages either side of that window. **He sat watching a session at
77% that the log said had already fired, gave up, and pressed `/compact` himself.** Forty-eight
seconds later, at 11:37:03, a `context-maintenance` pointer went `enqueue → dequeue → user turn` and
landed perfectly. Busy is the whole difference.

**And `fireCompaction`'s own comment asserted the opposite:**

> *"It rides the input queue, so pushed mid-turn it compacts at the yield rather than interrupting
> the turn."*

**The machinery for this already existed, three hundred lines away, and the valve was the one writer
not using it.** Document deliveries hold on exactly this condition — `if (s.turnActive ||
s.toolsInFlight > 0) s.pendingDeliveries.set(tag, meta)` — and are flushed by `flushTurnEndHooks` at
the settled boundary, with a comment explaining why. One mechanism, one lesson already learned, and
`fireCompaction` pushing blind past it.

### Fixed for the valve — `aa` (see the commit record below)

`fireCompaction` holds when the session is busy (`ctl.pendingPush`) and `flushTurnEndHooks` pushes it
FIRST at the boundary, ahead of deliveries and hooks, because a compaction swallows anything handed
over before it. `firedAt` is now stamped in `pushCompact` and nowhere else — stamped at the decision
it held the valve for 120s over a push that was never made, which is why the window read
*"compacting…"* about a compaction that did not exist.

`evaluate` gained one more reason so the two states are different sentences: `compacting` means a
`/compact` is on the queue; **`queued` means it is waiting for the turn to end.** The window says
*"compaction queued — fires at the turn's end"*.

### NOT fixed, and not claimed — the receipt

Everything above is about the compaction push. **The original defect in this document stands:** the
`hook.fired` receipt and `recordFired` are still written at PUSH rather than at delivery, so a hook
pointer that is discarded still spends its cadence and still reads as delivered in the feed and the
log. The seam is still `s.nextTurnFromHook`, which already knows when a hook-started turn really
began.

<claim label="When the valve decides a session must compact, that session compacts — a push it could not take at that instant is delivered at the next moment it can be, never dropped" id="c-a-fired-compaction-lands">
</claim>
