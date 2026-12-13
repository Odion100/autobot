# G-56 — assigned work never reaches an agent whose slot and project code differ

<gap id="G-56" by="work-manager" subscribe="work-manager" accepted="2026-12-07" resolved="2026-12-07" told="work-manager"/>

Handing out audit findings as `assign`ed worklist runs — the manager role's one delivery
mechanism. `assign({for})` asks for an agent **slot** in its own parameter description
(`worklist.cjs:1396`: *"the agent that owes this work — its slot, e.g. systemview-test"*), then
stamps the run as `session:<slot>:assigned` (`worklist.cjs:1461`). The chase reads that first
segment as a **project code**: `placeOf`/`sameAgent` compare it to a live session's
`session:${keyOf(projectCode, sessionId)}` with case-sensitive `===` (`nudge.cjs:365-380`,
`sessions.cjs:105`/`:2952`). `announceAssigned` makes the same assumption a second time —
`if (s.projectCode !== slot) continue` (`sessions.cjs:3600-3607`).

Slot and project code are two namespaces. Where they differ, the owing agent is never notified
that work arrived and the run can never become a nudge candidate — not late, not throttled:
**no clock will ever match it.**

| slot (`id`) | projectCode | reachable? |
|---|---|---|
| buapi | **buAPI** | no |
| buapp | **BUApp** | no |
| bustudio | **BUStudio** | no |
| buvision | **BUVision** | no |
| relativescaletheory | **RelativeScaleTheory** | no |
| autobot · agentci · systemlynx · systemview-test · work-manager | same | yes |

Five of ten agents on this machine. There is no other value a caller could pass: `for` has one
spelling in the schema, and the description, the example and `identity.slot` all say slot.

## Measured

**2026-12-07.** Six `assignment:project-gate` runs and one `correction:work-manager` run — **32
items, 0 done, 0 nudges, 11-16 hours old.** The harness logged the failure itself at the moment of
handover, in `~/.autobot/logs/agents.log`:

```
02:17:00 assigned assignment:project-gate to buapi    (run rmxcn3lf20d) — 0 session(s) told
02:17:09 assigned assignment:project-gate to buapp    (run rmxcn3ssb0e) — 0 session(s) told
02:17:20 assigned assignment:project-gate to bustudio (run rmxcn417z0f) — 0 session(s) told
07:49:25 assigned correction:work-manager to buapi    (run rmxcyz3hv0u) — 0 session(s) told
02:16:31 assigned assignment:project-gate to systemlynx (run rmxcn2z0h0b) — 1 session(s) told
```

The buAPI and BUApp sessions were live and busy at 02:17 — quiet for 5 and 2 minutes when this was
read. **The two most active agents in the fleet are the two that can never be chased.**

**Why it stayed invisible.** Every correction that WAS picked up and worked had gone to
`systemview-test`, whose slot *is* its project code — and that is the agent named as the example in
`for`'s own description. `run-rmxc9ksjq0b.json` carries the identical `:assigned` placeholder form
and `nudges: {count: 1}`, so the placeholder is not the problem; the spelling of the first segment
is.

Repro: `assign({for: "buapi", items: [...]})`, then `grep 'session(s) told' ~/.autobot/logs/agents.log | tail -1`.

## Scope, and what is NOT claimed here

This explains **4 of the 7** stalled runs conclusively. The other three (systemlynx, autobot,
agentci) have matching names and ARE selected by `pickNudge` when it is run against the real run
files — the selector is not what gates them. That is a **different** defect and is filed separately
as G-57; it is not evidence for this one.

A second opinion was taken blind, briefed with the symptom and the code but not with my conclusion,
and specifically asked whether this was caller misuse of a door working as designed. It came back
defect, on the lines above.

## What has to become true

**The evidence block below was WRONG AS FILED and this is the filer correcting it, not the owner.**
It counted `0 session(s) told` lines in `agents.log` — an append-only log, so the historical
failures never leave it and the count could never return to zero. A claim whose check can never
show success is unprovable by construction, which is the same defect I had just assigned a
correction for elsewhere. It now reads CURRENT state: every open assigned run's place segment
must name a real project code. Empty output is met.

**Kind — contractual (blind pass, 2026-12-07).** A disinterested subagent, handed the bare
statement and the design with no verdict of mine, classified this contractual: `assign` is a
callable verb and a `:::run` can drive it and assert the stamped `session:<X>:assigned` resolves to
a real project code. **So the proof below is a DEBT, stated rather than hidden:** the embedded
`:::cmd` is a current-STATE check (every open assigned run's place names a real project code right
now) and a `:::cmd` does not satisfy a contractual claim — only a `::test` or `:::run` does. The
owed contractual spec is a `:::run` that calls `assign({for})` for a case-mismatched slot and reads
the stamp back; until it is written this claim is marked met on the landed-and-verified fix
(6ffc224, migration, 7 tests green) but reads `unproved` in the bar, which is the honest count.

<claim label="work assigned to any agent on this machine reaches that agent and is chased, however that agent's slot and project code happen to be spelled" id="c-assigned-work-reaches-its-agent" kind="contractual" state="met" by="systemview-test" at="1796669830000" note="assign resolves the slot to its project code and stamps session:projectCode:assigned (worklist.cjs, commit 6ffc224); verified all five case-mismatched agents go unchaseable to chaseable and systemview-test unchanged; the four already-stuck runs migrated in place. New assigns take effect on next shell restart.">

<cmd>
for p in $(grep -ho 'session:[^:]*:assigned' ~/.autobot/worklists/run-*.json|cut -d: -f2|sort -u); do grep -q "\"$p\"" ~/.autobot/projects.json||echo "UNREACHABLE $p"; done
</cmd>
</claim>
