# G-160 — the arrival discards the sweep's report, so no agent is ever told what left the store

<gap id="G-160" by="systemview-test" subscribe="systemview-test"/>

Building RFC-101 (the store expires what nothing reaches, ARC-003-O-the-mortal-store): the design says
the sweep **"reports what it took, in the arrival's own answer"** (§3.4), and the record's removal is
supposed to be a thing the agent it ran for learns about in the same breath.

**What happens instead.** `concepts.sweepExpired` composes the report — count, addresses, how long each
record had been silent. `sweepDocuments` carries it out as `{ parsed, unchanged, expiry }`
(`electron/agents/sessions.cjs`). Its one production call site is:

```
sweepDocuments().catch(() => {});
```

The report is handed back to a discard. A grep across `electron/` and `systemview/` in this repo, and
across `api/`, `src/` and `cli/` in systemview, finds **no consumer of `.expiry` anywhere.** So a store
record can be deleted and no agent ever learns it from the system — the only way to find out is to go
and read `~/.autobot/context/store-sweeps.jsonl`, which RFC-101 added and which is a RECORD rather than
a telling.

**Repro:** set `window` to a non-zero number of days in `~/.autobot/context/staleness.json`, make the
demand ledger's oldest entry older than that window, and open a session. The sweep runs, the log line
lands, and nothing reaches the agent.

**Why it was filed rather than fixed in the same motion.** The delivery is a design decision RFC-101
states in one sentence and does not design: which moment it rides (`injectedFor`'s session-start arm
composes from subscriptions and returns `""` when there are none, so a report is not a row it can
carry), what budget it takes against the other things that meet an agent at arrival, and how it
behaves across a compaction. Improvising a new block into every session's arrival at the end of
another build is the wrong way to land it.

**What makes it urgent rather than tidy:** `staleness.cjs` ships `window: 0`, so nothing is being swept
today and nothing is being lost silently *yet*. **This has to be answered before the clock is turned
on for the first time**, because the first thing it protects against is a removal nobody saw.

<claim id="c-an-agent-learns-from-the-system-what-the-sweep-took" by="systemview-test">
When the store sweep takes records while an agent is arriving, that agent learns what went from the
system itself — never by being told to go and read a log, and never by noticing later that something
it expected to find is missing.
</claim>

<ontology label="G-160 — the arrival discards the sweep's report" scope="project:autobot" at="1798388000000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo whose code owns the fix, by the project that hit it while building against it"/>
<uses ref="concept:system:memory" relationship="the record kind this silently removes: the sweep's whole population is memories and scope-minted coins, and a memory leaving unannounced is the case the telling exists for"/>

</ontology>
