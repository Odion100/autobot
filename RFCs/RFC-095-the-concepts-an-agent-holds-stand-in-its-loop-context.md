# RFC-095 — The concepts an agent holds stand in its loop context

<rfc id="RFC-095" arc="ARC-003-O-loop-context-concepts"/>

<claims/>

**Terms**

- **`loop context`** — a block composed into every turn while a run is open (RFC-084)
- **`the held set`** — the concepts an agent has deliberately taken up for the run it is in
- **`HELD`** — standing until dropped. **`TOUCHED`** — passed through once, decaying
- **`the reading list`** — the ontology at the foot of a skill: what the concept-building step WALKS, never what the run starts holding
- **`MAX_HELD`** — the declared cap on how many held concepts render in full
- **`dialable`** — an address that, handed to `context()` verbatim, returns the thing it names

## The objective

From `ARC-003-O-loop-context-concepts`:

- The concepts an agent took up are in front of it for as long as it is doing the work it took them
  up for.
- Nothing arrives unasked: what an agent holds is what the agent chose to hold.
- The standing cost of holding them is bounded and declared, and what does not fit is visibly
  absent rather than quietly gone.
- What is held, and for how long, is readable state.

## The problem, as what it costs now

**A concept an agent looked up is gone by the next turn.** Retrieval answers once; nothing carries
the answer forward. So the agent either re-asks — paying the dial again, on every turn it matters —
or works from memory of what the answer said, which is the state a compaction turns into confident
paraphrase. Measured on this very arc: a summary rendered a ruled seam as *"my decision, to record
walkably"* when it had been ruled in an accepted gap by somebody else, and the only thing that caught
it was re-reading the file.

**The channel exists and is unoccupied.** `loopContext.cjs` already composes per-run blocks every
turn — `type="domain"`, `type="skill"` carrying a skill's own `## Loop context` section
(`loopContext.cjs:166`), and the objective reminder. Nothing holds subject knowledge. The worklist is
the precedent that proves the shape works: *"if you register ontologies, then they could become a
part of the loop context… just like the worklist is implemented during the skill."*

**And the surface it rides has a measured appetite for ruin.** The first time standing context was
switched on against a real page it injected **50KB of product titles** in one turn (amazon.com,
2026-12-06) — because a search grid has a hundred listing cards and the block stands on EVERY turn.
A single learned record carried ~900 characters in one entry. The rules written in response — cap
hard, clip every entry, name the ratio honestly, prefer the durable over the ephemeral — are the
budget this feature has to be designed inside, not a style to echo.

## Design

### A fourth block type, on the path that already runs

`conceptNotes(runs, …)` beside `skillNotes`, composed in `current()`:

```
<loop-context type="concepts" run="skill:rfc-authoring" held="4">
You are holding these concepts for this run. Dial any address here verbatim for the full body.
- concept:system:claim — a statement somebody can walk afterwards to find out whether the thing does
  what was agreed. Why: so an approved design can be checked rather than remembered. [held 40m]
  docs=corpus:how-we-work:claims.md#what-a-claim-is
…
</loop-context>
```

No new hook type, no slot machinery, no change to how loop context is assembled or when. The block
is run-scoped, exactly as the skill note is, and it disappears when the run closes.

### Nothing loads itself

The held set starts **empty**. A skill's bottom-of-file ontology is the reading list — what the
concept-building step walks — and walking it is not holding it. `hold(address)` and `drop(address)`
are what change the set, called by the agent, which is the whole of *"if they get a default, then
they won't build their own."*

### A hold rides a run — so the set dies on its own

His rule, 2026-12-24: *"loop context should be tied to the worklist… context retrieval, if it's not
going onto a worklist, then it's not building the loop context. That way the loop context can die on
its own, instead of sitting and running all the time."* The block was already run-scoped; this pins
the SET to the same life:

- a held entry carries the run it rides (`run:` beside `heldAt`) — by default the open sourced run
  the step serves, which is also where the standalone concept-building case resolves: a cold start's
  reading list is the open run's subjects, so its holds ride THAT run, not the build's own
- the run closing drops its held set on its own — the entries survive only as touch history, never
  as a standing set nobody is billing
- `hold()` with no open run to ride is REFUSED, and the refusal says the rule: retrieval outside a
  worklist builds no loop context

### The budget, taken from the measurement rather than invented

Three limits, each with its reason already proven on this surface:

- **`MAX_HELD = 5`, PER RUN** — his ruling: the budget is per skill, five is right, and runs stack —
  *"usually one, sometimes two, rarely three"* running at once, so the realistic worst case is
  fifteen clipped blocks, bounded without any cross-run arbitration. No global cap and no priority
  machinery between concurrent runs is DELIBERATE: the agents load them, so the agent is the
  arbiter — *"it's up to the agents anyway."* Declared beside `MAX_CONTAINERS = 6` and
  `MAX_AFFORDANCES = 12` (`loopContext.cjs:94`). Lower than containers because a concept body is
  denser than a container label and this block is additive to blocks already standing.
- **Per-entry clipping**, the existing `clip()`: no single concept can blow the budget however long
  its body, because one record carrying 900 characters is a measured event and not a hypothetical.
  The full body is one dial away, which the dialable-verbatim rule guarantees.
- **An overflow line**, the existing honest-ratio pattern — but **naming the overflow by id, not by
  count**. The container precedent prints *"…and 94 more content groups here"* because containers
  are interchangeable discoveries and a count is the honest summary. Held concepts are the agent's
  deliberate choices, so a bare count renders a decision as a number. Ids cost about twenty
  characters each, stay dialable, and keep the sixth concept reachable instead of merely tallied.

Ordering is by most recently held, so the thing just taken up for the step in hand is at the top.

**Proven by holding `MAX_HELD + 3` and reading the composed block** — five in full, three named in the
overflow, nothing silently absent.

### HELD and TOUCHED are distinct in the record

- **HELD** — in the set, standing, until dropped **or until the run it rides closes**. Carries
  `heldAt` and `run:`, so hold age is queryable and the entry's life is bounded by something other
  than an agent remembering to drop it.
- **TOUCHED** — dialed, resolved, or returned as a hit, and not held. Carries the dial, decaying.

**The two are one path, not two stores:** a run closing moves its held entries into touch history, so
HELD is where an entry lives and TOUCHED is what it becomes. That is what makes the set self-clearing
rather than self-reporting — nobody has to notice a stale hold, because nothing outlives the run that
justified it.

TOUCHED comes from the dial log `concepts.cjs` already writes (RFC-091); HELD is the set this RFC
composes. Only HELD renders. Collapsing them would make *"what is this agent working from"*
unanswerable, because everything a search ever brushed would read as something the agent is working
from.

Both are readable state — `concepts({ held: true })` answers with the set and each entry's hold
age. What renders that is room 1's monitor surface and the fuller slot design is room 1's slice; this
RFC exposes the state and draws nothing.

### Hand-written loop context still works

`cfg.loopNote` is untouched. A skill with a `## Loop context` section and no ontology behaves exactly
as it does today, and the two blocks coexist on the same turn.

### Files

| | |
|---|---|
| `electron/agents/loopContext.cjs` | `conceptNotes`, `MAX_HELD`, composition in `current()` |
| `electron/agents/concepts.cjs` | `hold`, `drop`, the held set with hold ages (RFC-091) |
| `electron/agents/context.cjs` | `hold`/`drop` reachable on the `concepts` verb |
| `tests/loop-context-concepts.js` | the N+3 proof, the empty-by-default proof, the coexistence proof |

## Slices, in order

1. **`hold` / `drop` and the held set as state** — queryable, with hold ages, rendering nothing. The
   monitor surface and this composition both read it, so it lands before either.
2. **The block, composed and budgeted** — `conceptNotes`, `MAX_HELD`, clipping, the id-naming
   overflow line. The N+3 read-back is the proof.
3. **TOUCHED separated in the record** — after HELD works, because the distinction only means
   something once one of the two is doing a job.

Slice 1 before slice 2 because a set that renders before it can be inspected can only be debugged by
reading injected context, which is the hardest surface in the system to look at.

## What this does NOT add

No injection of any kind: nothing here makes a concept arrive unasked, and the held set cannot
populate itself — the arc's stated limit, and the reason the `tool.call` hook is named as a separate
piece rather than smuggled in here. No concept store or verb (`O-concept-store`, RFC-091). No write
gate (`O-write-gate`, RFC-092). No cutting or pointer checking (`O-chunk-by-concept`, RFC-093). No
findings (`O-geometry-instrument`, RFC-094). No concept-building step in any skill — that is
`O-stanza-practice`'s, and this RFC only provides the surface it holds into. No monitor rendering, no
face-composing-from-position, no new hook type, no change to `MAX_CONTAINERS` or to hand-written
loop context.

<approval ask="Approve RFC-095 — the concepts an agent holds stand in its loop context?" verdict="approved">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is **`MAX_HELD = 5` with silent overflow**, which the objective asks
for and which I have built to while thinking it is the wrong default for this one tenant. Every other
capped list on this surface caps DISCOVERIES — containers nobody chose, where picking the best six
and counting the rest is the honest summary. The held set is the opposite: every entry is a
deliberate act, and an agent that holds eight is told it holds eight while being shown five. Naming
the overflow by id is the mitigation and it does not remove the trade. The alternative is refusing a
hold past the cap and making the agent drop something — which keeps the set honest and costs a
refusal in the middle of work.

Second: `MAX_HELD = 5` has no measurement behind it. `MAX_CONTAINERS = 6` was set after 50KB arrived
in one turn. Five is an argument from density, and slice 2 is where it should meet a real composed
block.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-095?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

