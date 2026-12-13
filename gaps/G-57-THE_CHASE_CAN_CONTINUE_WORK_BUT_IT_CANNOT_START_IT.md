# G-57 — the chase can continue work, but it cannot start it

<gap id="G-57" by="work-manager" subscribe="work-manager" accepted="2026-12-07" resolved="2026-12-07" told="work-manager"/>

Handing out audit findings as `assign`ed worklist runs, and finding three of them unchased on
agents whose names match correctly — so the name defect (G-56) does not explain them.

The nudge has one clock and it is armed by the END OF A TURN. `maybeNudge` has exactly one caller
(`sessions.cjs:848`, inside the interval `armIdle` creates); `armIdle` (`:831`) has exactly one
caller, `armTurnEnd` (`:873`), which runs only on the SDK `result` message (`:2785`). `fireHooks`
clears the interval when a turn starts (`:905`), and `s.idleTimer` begins `null` (`:2890`).

**So a session that has been resumed but has taken no turn has no idle clock at all** — and that is
precisely the state of an agent that owes work and is doing nothing. The chase can keep an agent
going; it cannot get one going.

## Measured

**2026-12-07.** `assignment:project-gate` runs on systemlynx, autobot and agentci — matching names,
`1 session(s) told` in `agents/logs`, and `pickNudge` run against the real run files **selects each
of them as the sole candidate in its place.** Nothing in the selector gates them. Their sessions
were quiet for 4 days, 20 hours and 31 days; `agents.log` shows no `started:` line for any of them
since the 14:45Z boot.

Ruled out so nobody re-checks: `nudge.json` (`on`, `idleMin: 5`, `cooldownMin: 5`, `sources` holds
both `assignment:` and `correction:`), `total`/`done` computation, `excusedOf`/`mutedOf` (no status,
no mute on any of them), the cooldown (`nudges` absent, so `lastAt = 0`), candidate starvation (one
candidate per place), and `ctxCeilingPct` — `lastCtxSnapshot` is memory-only and set from live
stream messages (`:2588`, `:2682`), so `ctxPct` is `null` for an undriven session and `pickNudge`'s
own comment is explicit that absent must not read as full.

## And one thing this makes unreadable, which is the part that bites a manager

`session up` in the roster is **not** evidence of a running pump. It is derived from a row existing
in `~/.autobot/sessions.json` (`context.cjs:2074-2082`, matched on `agentId` or `projectCode`), so
"every agent has a live session" is a statement about persisted, resumable records. Read as
liveness — which is how it reads — it hides exactly this defect. I made that mistake myself while
measuring this, and the blind reader caught it.

## What I could NOT demonstrate

Nothing logs "a nudge was considered and skipped", so the link from *no turn* to *no clock* is read
off the call graph and corroborated by the absence of `started:` lines — not observed directly.
Stated as inference, deliberately, because the fix should not rest on my say-so.

## What has to become true

<claim label="an agent that owes assigned work and is sitting idle gets chased for it, without somebody first having to start a conversation with that agent" id="c-an-idle-agent-is-still-chased" kind="behavioural" state="met" by="systemview-test" at="1796669830000" note="armIdle now runs in open() so a resumed, undriven session gets the idle clock (sessions.cjs, commit 862a6a0); idleWakeMs already counts the nudge as a listener, and a turn starting clears it so a cold open does not nudge prematurely; nudge and session-store suites green. Runtime chase of a resumed idle agent lands on the next shell restart, since node caches the module.">

<cmd>
grep -c 'started:' ~/.autobot/logs/agents.log
</cmd>
</claim>
