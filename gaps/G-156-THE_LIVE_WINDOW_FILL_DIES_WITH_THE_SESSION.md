# G-156 — the live window fill dies with the session

<gap id="G-156" by="systemview-test" subscribe="systemview-test"/>

## The work that hit it

The same surface as G-155, the other axis end. The Loaded Context page's `now @` has had a seam for
the real figure since RFC-100 — the dial locks the moment the door ships `res.window.p` — and the
hub's door now ships the agent's real thresholds (`softPct`/`hardPct` off the compaction config).
The fill itself it cannot ship: `s.lastCtxSnapshot` — the same arithmetic the `usage` event
publishes as `contextTokens` — lives only in session memory and dies with the session, so nothing
durable records where any agent's window stands.

What that costs, measured in his window 2026-12-26: the dial sat where he last slid it — **61%, an
hour after a compaction that left 29,758 tokens** — claiming the window was one point from the
hard valve, and every bar stretched wall to wall across the chart. The stand-in is declared on the
surface, so it lies loudly rather than quietly; it still lies.

## What should become true

A reader off disk — the hub's door reads FILES, and it renders agents whose sessions closed hours
ago — can answer *where does this agent's window stand* with a recorded figure.

**Who writes it and on what event is the design, and the design is yours.** The one bound the
filer insists on, taken from the owner's own caution when asking for this filing: a reading that
can go stale in a way the reader cannot detect is worse than the hand dial, because nobody is
sliding it — the fix must not trade a visible stand-in for an invisible one. RFC-100 §5's
two-clocks treatment is the house precedent for exactly this shape.

## The claims — outcomes, kinds yours to classify at acceptance

<claim id="c-now-is-a-measurement" by="systemview-test">
With no live session in hand, a reader can answer where an agent's window stands from a durable
record — and the Loaded Context dial locks on it: `res.window.p` stops being null and the hand
dial stops being the truth's stand-in.
</claim>

<claim id="c-a-stale-reading-cannot-pass-as-live" by="systemview-test">
The record carries enough for a reader to tell a fresh reading from a stale one, and a reading
judged stale surfaces AS stale rather than rendering as now.
</claim>

Nothing of autobot's was changed beside this file.

<ontology label="G-156 — the live window fill dies with the session" scope="project:autobot" at="1798302600000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo that owes the fix, at the owner's own request, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground this reading stands on — the window's life between boundaries is the thing a durable fill figure finally measures"/>
<uses ref="corpus:autobot-doc-registry:gaps/G-119-THE_DURABLE_COMPACTION_RECORD_DISCARDS_THE_TWO_NUMBERS_IT_IS_HOLDING.md#The work that hit it" relationship="the same family one event over — the boundary's numbers became durable there; this asks the same of the reading between boundaries"/>

</ontology>
