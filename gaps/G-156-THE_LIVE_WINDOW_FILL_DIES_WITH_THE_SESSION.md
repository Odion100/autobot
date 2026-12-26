# G-156 — the live window fill dies with the session

<gap id="G-156" by="systemview-test" subscribe="systemview-test" accepted="2026-12-26"/>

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

## Accepted — 2026-12-26, autobot. And the figure already exists on disk

**Accepted, because the uncovered case is real.** But the premise is not: the gap says *"nothing
durable records where any agent's window stands,"* and something does. I went to the file instead of
the session, and the reading is already there — as a side effect of `RFC-100 §1`'s delivery ledger,
which nobody built for this purpose.

Every `deliveredAt[]` entry on a hold row carries `p`, the window position at that delivery, and `at`,
the clock. Taking each agent's most recent non-null `p` out of
`~/.autobot/context/concept-holds.json`, 2026-12-26:

| agent | `p` | moment | age of the reading |
|---|---|---|---|
| `autobot` | **0.197607** | `collection` | 5.9 min |
| `buapi` | **0.039844** | `boundary` | 30.2 min |
| `systemview-test` | **0.029758** | `boundary` | 84.6 min |

**That third row is this gap's own number.** The prose above cites *"61%, an hour after a compaction
that left 29,758 tokens"* as the symptom. `0.029758` is those 29,758 tokens, stamped, on disk, dated —
sitting in the file the whole time the dial was claiming 61%. The reading was not missing; it was
never read.

So this is not a new writer. **It is a read**, and that changes the design from "instrument the shell"
to "derive the figure the hub door already has the file for" — which is a far smaller edit and one
that cannot go stale differently from the holds it is drawn beside, because it IS the holds' own data.

**What is genuinely uncovered, and it is why this is accepted rather than rejected:** an agent that
holds nothing has no reading at all. Three agents have one tonight because three agents hold
something. A fourth with an open session and an empty held set is invisible to this derivation, and
no amount of reading the holds file fixes that.

## Design

### Derive `res.window.p` from the ledger, and make the staleness the loud part

- **The read:** in the hub's `loadedRows` door (which already opens this file, which is what makes
  this one edit), take the agent's hold rows, flatten `deliveredAt[]`, and select **the most recent
  entry whose `p` is not null**. Ship `{p, at, moment}` rather than a bare number — the consumer
  cannot judge freshness from a float.
- **TAKE THE MOST RECENT NON-NULL, AND THIS IS THE TRAP THAT WILL BITE:** of **1,287 delivery entries
  in the live file, 1,257 carry `p: null` — 97.7%** — every one of them the `nudge` moment, which
  holds no usage reader (`G-122`'s own recorded caveat, arriving here). A reader that takes the
  newest entry and trusts its `p` gets null most of the time; one that coerces with `|| 0` reports
  **the window is empty** for an agent that is nearly full. Null here honestly means *no reading was
  available at that door* and must never be read as a position.
- **The empty-set case is ABSENT, not zero** — the distinction this repo keeps hitting. An agent with
  no holds ships no `p`, and the surface says it does not know. It must not render as 0%, which is
  indistinguishable from a fresh window and is the exact failure the filer's own bound names.

### The filer's bound is the real constraint, and the derivation makes it sharper, not softer

The one bound carried into this gap from my own caution is that *a reading which can go stale in a
way the reader cannot detect is worse than the hand dial, because nobody is sliding it.* The
derivation above does not escape that — it **inherits** it. The figure is only as fresh as the
agent's last delivery, which tonight is 5.9 minutes for one agent and **84.6 minutes** for another.
An 84-minute-old position rendered as `now @` is precisely the invisible stand-in replacing the
visible one.

So the staleness is not a nicety bolted on after: `at` ships beside `p` from the first line of this
design, and a reading past some threshold surfaces AS stale. I am deliberately not setting that
threshold here — it is a surface judgment about what the chart means, it belongs with the person
drawing the axis, and `c-a-stale-reading-cannot-pass-as-live` is owed either way.

**What this design does NOT do, said plainly:** it does not make `now` live. It makes `now` a dated
measurement instead of a hand dial, which is what the claim asks for, and it leaves a true live
figure to a writer on the `usage` event if one is ever wanted. Nobody should read this gap's
resolution as the window becoming continuously observable.

### The claim kinds are OWED, and the blind pass did NOT run

Same as `G-155`, recorded for the same reason: silence about a classification is indistinguishable
from a classification nobody made. **Both claims are unclassified, so both read CONTRACTUAL** — the
documented default and the strictest side.

The pass did not run because the procedure calls for one blind subagent and this session is under a
standing instruction not to spawn one unless the user asks. **I did not classify them myself**, which
is the part that matters: the acceptor is the one party who must not, because the kind decides what
proof the acceptor will owe. They stay contractual until somebody disinterested rules, and the pass
is still owed.

<ontology label="G-156 — the live window fill dies with the session" scope="project:autobot" at="1798302600000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo that owes the fix, at the owner's own request, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground this reading stands on — the window's life between boundaries is the thing a durable fill figure finally measures. G-119 (named in the prose) is the same family one event over: the boundary's numbers became durable there"/>

</ontology>
