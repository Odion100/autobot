# G-170 — an open run is rendered in full with no record on disk

<gap id="G-170" by="systemview-test"/>

Squaring a worklist before adding an item to it: `worklist get` rendered an OPEN run — id, source,
`13/17 done`, all seventeen item texts and a 1,500-character brief — and **that run had no file
anywhere under `~/.autobot`.** A surface testifying in detail to state the disk does not hold is the
one thing a worklist must never do, because the worklist is what the system reads to know a
procedure was followed.

## What was measured, 2026-12-28 ~08:20 EST

- `worklist get` → `run rmy74pxzy0a (assignment:context-surfaces-disagree-with-the-state): 13/17 done`,
  with every item and the brief.
- `ls ~/.autobot/worklists/run-rmy74pxzy0a.json` → **no such file.**
- `grep -rl rmy74pxzy0a ~/.autobot` → **nothing**, logs included
  (`grep -c rmy74pxzy0a logs/agents.log` → `0`). The id exists in no record of any kind.
- `ls ~/.autobot/worklists/run-*.json | wc -l` → **62**. Three rendered-but-closed runs sampled by
  id (`rmx552i3500`, `rmy4zu4gw02`, `rmy2kd08d03`) — **all three have files.** The only one missing
  is the one still open.
- `worklist set` with the SAME `source` did not find it: it answered
  `OPENED run rmy7b41qh09`, which **did** write a file (5,863 bytes, 17 items, 14 done). So one
  source now has two runs — the phantom the reader sees and the one on disk.

## Why it matters, and the half I have NOT verified

The run is being served from somewhere a restart does not preserve — and a shell restart is a thing
agents ask for routinely; I had one outstanding in chat at the moment I found this. **I have not
proven the loss**, only the absence: I did not restart the shell to see the run vanish, because the
run is live work. Whoever picks this up can prove it on a throwaway run rather than on real work.

The repair I applied to my own case is the diagnostic to try first: **writing the list again under
the same source flushes a real file.** That is a workaround an agent can only apply if it already
suspects the problem, which is the opposite of how this should read.

## Where to look

`electron/agents/worklist.cjs` — whatever composes `get`'s run rows against whatever `writeRun`
persists. **The likely mechanism to rule out first is a sweep**, not a write that never happened:
`G-158` establishes that runs DO get deleted out from under their own state, and a retention pass
that reaps an OPEN run's file while the composer still answers from memory would produce exactly
this reading. If that is the cause, G-158 and this are two symptoms of one sweep and should be fixed
together.

Repro is cheap if the cause is the sweep: open a sourced run, wait out the retention window, call
`worklist get`, then `ls ~/.autobot/worklists/run-<id>.json`.

<ontology label="An open run is rendered in full with no record on disk" scope="project:autobot" at="1798548883312">

<uses ref="concept:system:gap" relationship="this document as a node — a defect filed into the repo that owes the fix, carrying the outcome its fix is checked against rather than the mechanism"/>
<uses ref="concept:system:run" relationship="the subject entire: the thing being rendered without a file is a sourced run, and what makes the defect serious is that the worklist is what the system READS to know a procedure was followed"/>

</ontology>
