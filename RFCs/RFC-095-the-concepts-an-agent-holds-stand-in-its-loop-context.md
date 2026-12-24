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

<claim id="c-held-concepts-stand-in-the-loop" owner="autobot">While an agent is holding concepts for an open run, it meets them on every turn it takes, and can reach the whole of any one of them by asking for it by name</claim>

**Do these claims add up to the intent?** One claim, because one look answers the section: take up a
concept, take a turn, and read what came with it. The objective this serves is that the concepts an
agent took up are in front of it for as long as it is doing the work it took them up for, and that is
observable only from the agent's side — so the sentence is written there rather than at the composer.

The reachability half rides in the same sentence on purpose. A block that stands but whose entries
cannot be opened is a summary, and the clipping below is only honest because the full body is one ask
away; splitting them would let a clipped block pass a standing-block check while the thing it clipped
was unreachable.

What is NOT claimed here: the order entries stand in. Most-recently-held-first is in the design and is
a real nicety, but a red on it would be ambiguous against the overflow claim below — both are read off
the same composed block — and at this grain it is below what a contract should speak at.

### Nothing loads itself

The held set starts **empty**. A skill's bottom-of-file ontology is the reading list — what the
concept-building step walks — and walking it is not holding it. `hold(address)` and `drop(address)`
are what change the set, called by the agent, which is the whole of *"if they get a default, then
they won't build their own."*

<claim id="c-nothing-is-held-until-the-agent-says-so" owner="autobot">When an agent begins a run, it is holding nothing — and reading a skill's own list of concepts does not put any of them in front of it</claim>

**Do these claims add up to the intent?** The intent is the arc's hardest limit: nothing arrives
unasked. The claim carries the empty start AND the reading list in one sentence because they are one
look — begin a run against a skill that HAS an ontology and read the composed turn — and because the
second half is the one that can actually fail. An empty set with no reading list present proves
nothing; the failure mode worth checking is a reading list quietly becoming a default, which is
exactly what *"if they get a default, then they won't build their own"* is about.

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

<claim id="c-a-hold-needs-a-run-to-ride" owner="autobot">If an agent tries to hold a concept while no run of its own is open, it is refused and told that work outside a worklist builds nothing standing</claim>
<claim id="c-the-run-closing-clears-what-it-held" owner="autobot" reviewers="systemview-test">When the run an agent held concepts for closes, those concepts stop standing in front of it without anybody dropping them, and what is left is only the record that it once reached for them</claim>

**Do these claims add up to the intent?** His ruling pins the set's life to the worklist so it can die
on its own, and these are the two ways that is observable: the hold that cannot be made, and the set
that clears itself.

They are separate claims rather than one because a red on each means something different and needs a
different fix — a refusal that does not fire is a missing guard, while a set that outlives its run is
a leak. Nobody would check one by checking the other.

`c-the-run-closing-clears-what-it-held` carries the touch-history half in the same sentence, because
*cleared* and *forgotten* are not the same outcome and a claim that only said the set empties would be
satisfied by an implementation that threw the history away. The reviewer badge is earned rather than
routine: systemview-test's own claims rest on held meaning present-in-the-composed-context while the
run is open, so this sentence is already in their domain and reading it costs them no new world.

What is not claimed: that a hold defaults to the open sourced run the step serves. That is which run
an entry rides rather than whether the life is bounded, it is settled by the design, and a sentence
about it would read as a second lifetime rule.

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

<claim id="c-each-run-is-budgeted-on-its-own" owner="autobot">While an agent has more than one run open, what it holds under one never costs it room under another</claim>
<claim id="c-the-overflow-names-what-it-is-not-showing" owner="autobot">When an agent holds more concepts than it is being shown, it is told which ones are missing by name rather than how many</claim>
<claim id="c-a-long-concept-costs-no-more-than-a-short-one" owner="autobot">While an agent holds a concept whose definition runs long, that one concept never takes more of the agent's turn than any other it holds, and the whole of it is still there to ask for</claim>

**Do these claims add up to the intent?** The intent is that the standing cost is bounded and declared
and that what does not fit is visibly absent rather than quietly gone. The three sentences are the
three ways that is observable, and each is a separate look.

`c-each-run-is-budgeted-on-its-own` is the per-run ruling stated from the only side it can be seen
from. It is written as *never costs it room* rather than as a number, because the number is the thing
the approval block says has no measurement behind it yet — so a claim naming five would freeze an
argument the design deliberately left open to slice 2, and the guarantee an agent actually depends on
is that its runs do not compete. It is also what says there is no cross-run arbitration, without
claiming the absence of machinery, which nothing finite could pay.

`c-the-overflow-names-what-it-is-not-showing` is the one claim this RFC's author would most like to be
held to, because the approval block names silent overflow as the piece most worth rejecting. It states
the mitigation as a guarantee so that if the design later moves to refusing a hold past the cap, this
claim is what has to be visibly rewritten rather than quietly satisfied.

`c-a-long-concept-costs-no-more-than-a-short-one` is clipping written as what it buys the agent rather
than as a function being called. The 900-character record and the 50KB turn are the measurements
behind it; the claim is the promise they bought.

What is not claimed: the value of the cap, and that the realistic worst case across stacked runs is
fifteen blocks. The first is slice 2's to meet; the second is arithmetic over a claim already made.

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

<claim id="c-only-what-was-chosen-stands" owner="autobot" reviewers="systemview-test">While an agent has only searched for a concept, it never finds that concept standing in front of it — what stands is what it chose to hold</claim>
<claim id="c-what-is-held-is-askable" owner="autobot">When an agent asks what it is holding, it is told the set and how long it has held each one</claim>

**Do these claims add up to the intent?** The intent is that what is held, and for how long, is
readable state — and that the distinction between holding and having touched survives, because
collapsing them makes *what is this agent working from* unanswerable.

`c-only-what-was-chosen-stands` states the distinction where it bites: not as two stores existing, but
as a search never putting anything in front of anybody. A claim that said the records are distinct
could be satisfied by two fields on one row while every brushed concept still rendered.

`c-what-is-held-is-askable` buys the readability half and nothing more — it stops at being answerable,
because what renders the answer is room 1's surface and this RFC draws nothing.

What is not claimed: anything about how touch history decays, or what a monitor shows. Both are named
in the design as somebody else's, and a claim here would be writing their contract for them.

### Hand-written loop context still works

`cfg.loopNote` is untouched. A skill with a `## Loop context` section and no ontology behaves exactly
as it does today, and the two blocks coexist on the same turn.

<claim id="c-a-hand-written-section-still-stands" owner="autobot">While a skill carries its own written loop-context section, an agent meets it exactly as it does today — and meets it alongside its held concepts on a turn when it holds any</claim>

**Do these claims add up to the intent?** One claim, and it exists because this section's whole content
is that nothing changed. The coexistence half is in the same sentence rather than beside it: a check
that only proved the old block still stands would pass against an implementation where the new block
replaced it on any turn concepts were held, which is the regression actually worth fearing.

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

**Ten, placed beneath the sections they check.** The walk is section by section, so the press reads
each sentence beside the design it is holding to rather than as a list at the end: one on the block
itself, one on the empty start, two on the run that bounds a hold's life, three on the budget, two on
the distinction between holding and having touched, and one on the hand-written section that does not
change.

**The granularity rule applied here was the unit of CHECKING, not the unit of design.** Every section
of this design is something somebody could go and check, so indexing on the design has no stopping
condition; indexing on the look does. Several sentences deliberately carry two halves because one look
answers both — a block that stands and whose entries open, a set that clears and a history that
survives, an old block that still stands and still stands BESIDE the new one. In each of those the
second half is the one that can actually fail, and a claim carrying only the first would pass against
the implementation worth fearing.

**The classification is not the author's and is not written yet.** `kind=` is off all ten on purpose:
every step down from contractual exempts the author from writing a spec, which makes the tier the one
judgment the author has an interest in, so it has gone to a blind pass that was told nothing about
what any of them is. A bare claim renders `contractual?` in the window — the question mark meaning
nobody chose — so these ten are visibly undeclared rather than quietly defaulted, and the answer gets
written ON each one when it comes back.

**Two reviewer badges, earned rather than routine.** `c-the-run-closing-clears-what-it-held` and
`c-only-what-was-chosen-stands` name systemview-test, whose own claims rest on held meaning
present-in-the-composed-context while the run is open — so both sentences are already in their domain
and reading them costs them no world that is not theirs. Nothing else here holds a second party's
stake, and a badge drafted in where none is earned is a signature from somebody who had to rebuild the
context to give it.

<approval ask="Is this the complete list of claims for RFC-095?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

