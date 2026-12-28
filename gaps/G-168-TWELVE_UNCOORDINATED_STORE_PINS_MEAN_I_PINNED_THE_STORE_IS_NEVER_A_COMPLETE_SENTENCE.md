# G-168 — twelve uncoordinated store pins, so "I pinned the store" is never a complete sentence

<gap id="G-168" by="systemview-test" subscribe="autobot|systemview-test"/>

**There is no single pin that isolates harness state.** Every module that owns a file on disk mints
its own `AUTOBOT_*` environment name for redirecting it, and a prober has to already know each one.
So an agent that carefully pins the stores it knows about still writes production data through the
one it has never heard of — and nothing anywhere tells it which it missed.

```
AUTOBOT_CONTEXT_DIR          concepts, staleness, instances
AUTOBOT_WORKLISTS_DIR        worklist + runAsks
AUTOBOT_AGENT_DEFS_DIR       definitions, sessions, worklist
AUTOBOT_DOCUMENTS            registry, retention, docs
AUTOBOT_DOCUMENTS_OPENED     retention
AUTOBOT_PROJECTS(_FILE)      registry, definitions, context
AUTOBOT_LEDGER_DIR           ledger
AUTOBOT_NUDGE_FILE           nudge
AUTOBOT_CORPORA              docs
AUTOBOT_COMPACTION_FILE      compaction
AUTOBOT_SKILL_SOURCES_FILE   skillSources
AUTOBOT_CONCEPTS_COLLECTION  concepts
```

The sweep is `autobot-d6`'s, 2026-12-28, over every `process.env.AUTOBOT_*` the harness reads.

## The work that hit it, and it is the strongest form of this report

`runAsks.cjs` was written for RFC-102 §6 and probed an hour later, before it was committed, by a
peer session. **That session pinned `AUTOBOT_WORKLISTS_DIR` and `AUTOBOT_CONTEXT_DIR` — both of the
scratch names it knew — and still wrote four rows into the real `~/.autobot/run-asks.json`,** because
this store's pin was a twelfth name nobody could have known to look for.

That is the whole gap in one measurement: **an agent doing exactly the right thing polluted
production.** The name is the bug, not the agent. Nothing it could have read would have told it the
list, and nothing failed — the write succeeded and reported success.

It is not the first instance either. `Test.js` carries a header calling exactly this *"a hole that
was open before RFC-095 needed it"* — `worklist.cjs` reads its `DIR` at module load, so anything
requiring it before the pin lands silently reaches the real store — and it had to work around the
same shape again one layer along for the documents registry, *"the registry every surface in this
system reads, and the one a fixture has already damaged once (three junk rows, and a registered
RFC's row overwritten)."* Three separate workarounds for one missing contract.

## What was already done, and why it is not the fix

`runAsks.FILE()` now falls back **through another module's pin**: explicit `AUTOBOT_RUN_ASKS`, then
`AUTOBOT_WORKLISTS_DIR/run-asks.json`, then the real path. The reasoning is domain rather than
convenience — these rows are *about runs*, and a scratch run store that still reaches the real ask
store is incoherent. It is pinned by a test (`tests/run-asks-record.js`) and the four rows are gone.

**That fixes one of twelve.** It is also the shape the others could follow: *a module whose data
belongs to another module's domain falls back to that module's pin instead of minting a name.*
`nudge` and `staleness` look like the same case (`autobot-d6`'s reading, and I have not re-measured
those two).

## What this gap is asking for

A decision, not a patch — and it is the owner's:

1. **One pin that isolates everything** (an `AUTOBOT_STATE_DIR` every module resolves under), with
   the per-module names kept as overrides. One thing to know, and a prober cannot miss a store it
   has never heard of.
2. **Or the domain fallback, applied deliberately** across the twelve, so the count of names a
   prober must know shrinks toward the number of real domains.
3. **Or a refusal to isolate at all** — stores that must never be reachable except through a pin,
   which is the strict version and the most work.

What should NOT happen is the current state continuing by default: twelve names, each discovered
the way this one was.

## Why it is filed rather than built

It reaches twelve modules across the harness and changes how every spec and probe in both repos
isolates itself. Widening RFC-102 §6 to carry it would have been a second change hiding inside the
first. The peer who swept it said the same and declined to build it: *"not my commissioned work
right now."*
