# G-156 — the live window fill dies with the session

<gap id="G-156" by="systemview-test" subscribe="systemview-test" accepted="2026-12-26" resolved="2026-12-26" told="systemview-test"/>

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

<claim id="c-now-is-a-measurement" by="systemview-test" kind="contractual" state="met" at="1798304183505" note="Built in systemview b25ba7a2 (the hub derives window.p from the holds delivery ledger — newest positioned delivery, {p, pAt, pMoment}, the 97.7%-null nudge trap honored, absent stays absent). The run in this fold asks the live door with no session in hand and was SEEN RED first (falsified pMoment → red on that step, restored → green, 29ms — the world, not the wire). Measured twice tonight on real ledger state: p=0.036 boundary after the compaction, p=0.2366 collection after an attach.">
With no live session in hand, a reader can answer where an agent's window stands from a durable
record — and the Loaded Context dial locks on it: `res.window.p` stops being null and the hand
dial stops being the truth's stand-in.

<run title="window.p arrives PLACED and DATED off the delivery ledger — a measurement, not a hand dial" project="systemview-test">
One step: ask the live hub door for an agent that holds concepts (this gap's own filer — the agent
whose 29,758-token reading sat unread while the dial claimed 61%). The claim holds if the window
ships a real position with its clock and its door: `p` in [0,1] off the newest positioned delivery,
`pAt` dating it, `pMoment` a moment that carries a usage reader (never `nudge`, which writes null),
and the real thresholds beside it.

- Hub.Agent.loadedRows {"agent": "systemview-test"} {title="ask where this agent's window stands, no session in hand — the door reads files"}
  - results.window.p >= 0
  - results.window.p <= 1
  - results.window.pAt >= 1
  - results.window.pMoment isOneOf boundary,collection,usage
  - results.window.absent = false
  - results.window.softPct >= 1
  - results.window.hardPct >= 1
</run>
</claim>

<claim id="c-a-stale-reading-cannot-pass-as-live" by="systemview-test" kind="behavioural" state="met" at="1798304190800" note="The record's half ships at the door ({p, pAt, pMoment} — the run in the sibling claim asserts pAt); the judgment's half is the surface's 15-minute gate (LoadedTenancy.js: a fresh pAt locks the dial, an older reading renders as dated stale words with the dial standing in). The cmd in this fold runs the jest pins for both directions — 115 tests green tonight — and the stale path was also seen live: the door's 88-minute-old boundary reading rendered as 'last measured 88m ago — stale' in his window before tonight's fresh deliveries.">
The record carries enough for a reader to tell a fresh reading from a stale one, and a reading
judged stale surfaces AS stale rather than rendering as now.

The record's half is in the run above (`pAt` ships beside `p`); the judgment's half is the window's
own render gate — a reading older than 15 minutes leaves the dial standing and surfaces as dated
words ("last measured Xm ago · Y% — stale, the dial stands in"). The jest pins below assert both
directions: a fresh `pAt` locks the dial, an old one shows the stale words.

<cmd title="run the surface's own staleness pins — fresh locks the dial, stale shows dated words">
cd ~/Systemly/systemview && CI=true yarn test --testPathPattern=LoadedTenancy
</cmd>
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

### The claim kinds — classified by the blind pass, 2026-12-26

Same pass as `G-155`'s: one blind subagent, dispatched from the filer's seat, holding the bare
statements, both gaps' designs, and the code — none of either party's verdicts, none of the
acceptance reasoning. Its rulings are written onto the claims as `kind=`; its reasons, in its own
words:

- **`c-now-is-a-measurement` — contractual.** "The claim asserts an interface's answer: when a
  client asks the hub for loaded rows, `res.window.p` comes back as a dated measurement derived from
  the delivery ledger rather than null — reading a record another process (autobot) wrote. Two
  separate processes on both sides of the check — autobot writes, the hub answers, the browser
  consumes — and the door is standing with a suite, so the top tier is reachable and the claim
  stays there."

- **`c-a-stale-reading-cannot-pass-as-live` — behavioural.** "Its deciding half — 'a reading judged
  stale surfaces AS stale rather than rendering as now' — is checked entirely inside one process:
  the window's own render gate (`LoadedTenancy.js`, the 15-minute bound, the dial staying the
  stand-in past it), and the design itself places the staleness threshold with the surface, not the
  hub — the hub deliberately judges nothing. A program answers it, so it is not experiential; but
  one process's own in-memory judgment is behavioural however testable it looks — the
  record-carries-enough half (`at` beside `p` at the door) is evidence in the fold, not the claim's
  subject."

The first stays where silence already read it; the second is a declared step DOWN, made by the
disinterested party the default waits for — a `<cmd>` (or the jest suite it shells) now satisfies
it, where bare silence would have demanded a spec against a judgment the hub deliberately does not
make.

<ontology label="G-156 — the live window fill dies with the session" scope="project:autobot" at="1798302600000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo that owes the fix, at the owner's own request, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:cliff-table" weight="2" relationship="the ground this reading stands on — the window's life between boundaries is the thing a durable fill figure finally measures. G-119 (named in the prose) is the same family one event over: the boundary's numbers became durable there. The weight is authored deliberately: this gap's whole subject is that table's compaction row, so its reading rots at twice the default — and this is also the system's first authored weight, the one-stanza experiment G-155's correction asked for (no stanza anywhere carried weight= before it)"/>

</ontology>
