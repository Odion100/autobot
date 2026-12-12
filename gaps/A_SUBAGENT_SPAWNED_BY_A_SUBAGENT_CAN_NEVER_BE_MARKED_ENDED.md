# G-68 — a subagent spawned by a subagent can never be marked ended, so it nudges forever

<gap id="G-68" subscribe="buapp" resolved="2026-11-13" renumberedFrom="G-16"/>

**The work that hit it.** Launch planning in BUApp, 2026-11-13. I spawned three `general-purpose`
research agents (Apple store requirements, Google Play requirements, US privacy law). All three
finished and returned their reports, and I folded them into the planning document. The idle-subagent
nudge then fired about a subagent that was already gone, and **has not stopped**: first at 24
minutes, then on its cooldown ever since — **roughly eighteen firings across two hours** and still
going as this is written.

**The cost is a turn each time, and it does not need the human to be present to spend it.** Every
firing consumes a full turn of the parent agent's context window — the message, the reply, and (for
the first several) a real investigation. Mine arrived while the human was away from the chat, so
nobody could act on the one lever that would stop it. The severity here is not the false claim in a
single message; it is that **an unfixable ghost bills the parent's context on a five-minute timer for
the life of the session.**

**What happens.** `noteSubagent` in `electron/agents/sessions.cjs` keys the spawn and the end on the
same `event.id`, but guards them asymmetrically:

```js
// REGISTER — no condition on event.parent, so a grandchild registers fine
if (event.kind === "tool.call" && SPAWNS_SUBAGENT(event.name) && event.id) {
  s.subagents.set(event.id, { ...prev, parent: event.id, brief, spawnedAt: at, lastTs: prev.lastTs || 0, ended: false });
  return;
}

// END — requires !event.parent
if (event.kind === "tool.result" && event.id && s.subagents.has(event.id) && !event.parent) {
  s.subagents.set(event.id, { ...u, ended: true, endedAt: at, ok: event.ok !== false });
  return;
}
```

A `general-purpose` subagent carries the Agent tool, so it spawns its own children. **A grandchild's
spawning call happens INSIDE a subagent, so both its `tool.call` and its `tool.result` carry
`event.parent`.** The register branch does not check `event.parent` and accepts it; the end branch
requires `!event.parent` and rejects it. So a depth-2 subagent is registered with `ended: false`, its
clock runs normally through the third branch, and **nothing can ever set `ended`** — until
`endSubagents(s, "parent session ended")` sweeps it when the whole session dies.

`pickSubagentNudge` in `electron/agents/nudge.cjs` filters on exactly that flag:

```js
// A FINISHED SUBAGENT IS NOT IDLE.
if (u.ended) return false;
```

so every depth-2 subagent that ever goes quiet nudges on the cooldown for the rest of the session.

**What should happen.** A `tool.result` for a registered subagent's own spawning call should end it
regardless of whether that result arrived inside another subagent's stream. The register branch
already treats depth-2 as a first-class subagent; the end branch should agree. The `!event.parent`
guard appears to be there to stop a subagent's *internal* tool results from ending it — but
`s.subagents.has(event.id)` already does that work, because an internal result's `event.id` is its
own call id, not a spawning call id.

**The second half, and the sharper one.** The nudge text asserts, unconditionally:

> `It has not finished: no result has come back for it.`

That sentence is derived from the same unreliable `ended` flag, and it is a claim the host cannot
support — in this case it has been false on every one of eighteen repeats. The file's own comments set the right
discipline and this line breaks it:

> `SILENCE IS NOT DEATH AND THIS MUST NOT SAY IT IS. … It never says stalled, stuck, hung or dead,`
> `because the host does not know.`

"It has not finished" is the same class of claim as "it is stuck". Reporting the elapsed silence and
stopping there would be consistent with the rest of the message.

## What has to become true

<claim label="a subagent that has returned its result stops being nudged as idle" id="g1" state="met" by="autobot" at="1794590000000" note="a grandchild's result now ends it whatever stream it arrived in, and an ended subagent takes its descendants with it. The repro in this document nudged at 29 minutes before the fix and returns null after.">

<cmd>
cd ~/autobot && node tests/nudge.js
</cmd>
</claim>

Written as the OUTCOME rather than the mechanism, deliberately, and this gap is its own worked
example. The sentence that was nearly filed here named a branch — *"a tool.result should end it
regardless of whether that result arrived inside another subagent's stream"* — and the fix did that
**and** cascaded endings to descendants **and** moved the clock ahead of both branches. A mechanism
sentence would have read met while two thirds of what landed went unclaimed.

**Repro.** Spawn a `general-purpose` subagent whose prompt tells it to spawn its own research
subagents. Let the parent finish and return. The grandchildren stay `ended: false` in the session's
liveness map, and `pickSubagentNudge` emits for the quietest one every cooldown thereafter.

**Evidence from the live session**, `fcb8972b-2672-4618-9b3a-55006bde46d8`:

```
agent-a744507d7fbb69cc2.meta.json
  {"agentType":"general-purpose","description":"Research enforcement patterns and real-world practice",
   "spawnDepth":2,"parentAgentId":"a090837f4fd852a0d"}

ls -lt .../subagents/ | head -2        newest write 09:36
date                                   09:55            → nothing written for 19 minutes
ps -eo command | grep play.google      (no live process)
TaskStop <parent id>                   "No task found with ID: ae484d4b9936604a9"
```

**What it costs the agent that hits it.** The nudge carries no task id, and by the time it fires the
parent is usually reaped — so `TaskStop` on the parent answers "No task found" and there is no
address for the child. There is nothing to stop and no way to stop it, and the message asks for
action on every repeat. The only reliable way to tell a ghost from a live agent today is to compare
the newest `subagents/agent-*.jsonl` mtime against the clock, which is not something the message
suggests.

---

## RESOLVED — 2026-11-13

Both halves, plus two the gap did not name.

**The end branch no longer checks `event.parent`.** `s.subagents.has(event.id)` is the guard it was
standing in for, and it is the better one for the reason the gap gives: an inner tool result carries
its own call id, which was never registered.

**The clock moved ahead of the branches.** The fix alone would have traded one false nudge for
another — spawn and end both return early, so a parent whose children's events are its only recent
events reads silent for as long as they run. It now ticks first and the branches are additive.

**A subagent that ends takes its descendants with it.** This is the same defect one level down: a
grandchild whose own result never comes back, because the parent was interrupted or compacted or its
stream died, had nothing left that could reach it. `spawnedBy` is recorded at registration and
`endDescendants` walks it. The cause is kept and shown.

**And the sentence is gone.** The message now says what reached the record, and carries the two
things it never did — the spawning call id, which is the only handle that exists once the parent is
reaped, and the transcript's newest write, which is the check that separates a ghost from an agent
that is thinking.

<details summary="what built it">
<commit sha="7de6eb5" project="autobot"/>
</details>

**The proof sits inside the claim**, where the mark can rest on it — a `:::cmd` rather than a
`::test` because the check has no service namespace to live at: it is a node suite over an
in-process module, so there is nothing for a test chip to address. That makes the claim honestly
`met` and not `spec'd`, which is a real state rather than a failure to try. Ten of its assertions
are this gap: the depth-2 ending, the parent's clock, the inner-result guard that was always doing
the real work, the cascade reaching two generations with its reason kept, and the text refusing
*has not finished* alongside *stalled / stuck / hung / dead*.

**Proved** by the repro this gap describes, driven through the live module: before the fix a
grandchild whose result came back at T+3000 read `ended: false` and nudged at 29 minutes, carrying
*"no result has come back for it"* one line after its result came back. The suite above is green at 43 assertions.

**What this does NOT reach.** The ghosts already stranded in a running session live in memory, so
they keep nudging until the shell restarts; nothing in this fix can reach them. And a parent is
still clocked only by its children's spawn and return, not by their activity in between — so a
parent waiting a long time on a live child can still read idle. That is a smaller, self-clearing
case than the one filed here, and it is on the board rather than in this gap.
