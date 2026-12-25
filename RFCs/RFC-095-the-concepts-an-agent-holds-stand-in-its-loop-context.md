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

<claim label="While an agent is holding concepts for an open run, every prompt it is handed carries them" id="c-held-concepts-stand-in-the-loop" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met at the composer and at the surface both: the suite reads the block, the spec presses the door. IT SAYS EVERY PROMPT AND NOT EVERY TURN, and the distinction is load-bearing rather than pedantic — the block rides the prompts an agent is handed, not every turn of its tool loop, and current() returns a cached DOMAIN block while recomposing the notes live. The held block is on the live path beside skillNotes and the objective reminder, so it is never served from the cache: a concept edited in the store arrives on the next prompt rather than at the next TTL." told="autobot">
Press this to hold one concept for an open run and read the block that composes: it names the run and
the count, carries the held concept's address and definition, and tells the reader every address in it
is dialable verbatim.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>
<claim label="When an agent takes an address out of what it is holding and asks for it, it gets that concept's whole definition back, including whatever the entry it read had cut off" id="c-an-address-in-the-block-dials" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met. The proof dials the address the block PRINTED, so a red cannot be ambiguous between composition writing a bad address and the resolver failing on a good one. The recovery half is proven on a body long enough to be clipped — 1,130 characters behind a 444-character entry in the suite — rather than on one that happened to fit, which is what the draft's wording would have allowed." told="autobot">
Press this on a concept whose body runs far past what an entry can show: the block prints its address
with a clipped entry, and dialling that PRINTED address hands back the whole definition, tail included.
Asserted on the address the block actually printed rather than one rebuilt from the fixture, which is
what makes one assertion cover composition and resolution together.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>

**Do these claims add up to the intent?** The objective is that the concepts an agent took up are in
front of it for as long as it is doing the work it took them up for, and that is observable only from
the agent's side — so both sentences are written there rather than at the composer.

**`c-held-concepts-stand-in-the-loop` says EVERY PROMPT and not every turn, which a blind pass
corrected.** The block is attached only when the incoming text is non-empty
(`sessions.cjs:4104`), so it rides the prompts an agent is handed and not every turn of its tool
loop — and `current()` returns a cached domain block while recomposing notes live, so a first read can
legitimately come back partial (`tests/loop-context.js` asserts exactly that). *Every turn* would have
made a red ambiguous between never-composed, composed-but-the-turn-carried-no-text, and the cache path.
The comment above that line in `sessions.cjs` makes the same over-claim, which is how the wording got
into this document.

**The reachability half was SPLIT OUT, reversing the first draft's merge.** The draft argued they were
one look and that splitting would let a clipped block pass while the thing it clipped was unreachable.
The pass answered that properly: assert dialability on THE ADDRESS THE BLOCK ACTUALLY PRINTED and the
risk is covered either way, in one assertion — while merged, a red could not say whether composition or
the resolver broke, which are different fixes. The sentence also now says the definition comes back
*including whatever the entry had cut off*, because the draft's wording was satisfiable by any lookup
that happened to find the concept rather than by the printed address resolving.

What is NOT claimed: the order entries stand in. Most-recently-held-first is a real nicety and a red on
it would be ambiguous against the overflow claim, both being read off the same composed block.

### The entry tracks the store, because a hold is an address

**His anticipated gap, 2026-12-24, and the document had left it open:** what `hold()` takes up is the
ADDRESS, never the words. The entry an agent is shown is resolved from the store at composition —
every prompt's block renders the concept as it stands NOW — so a concept edited while somebody holds
it (reworded at the gate, corrected, superseded) arrives corrected on the very next prompt, not as
the body that stood at `heldAt`. The alternative — clipping the body once at hold time and carrying
the string forward — would pass every other claim in this document while rebuilding the exact failure
the RFC opens on: an agent working confidently from a dead copy, with the live correction one dial
away and no reason to make the dial. And a held concept that stops resolving (removed from the store
while held) is said plainly in its entry rather than rendered from memory — absence stated, never a
stale copy shown.

<claim label="When a concept an agent is holding is edited in the store, the next prompt it is handed carries the edited definition — never the words that stood when it took the hold" id="c-a-held-entry-tracks-the-store" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and it is the claim the whole storage decision turns on: the held record is {id, scope, run, by, heldAt} and nothing else, so the entry is resolved from the registry at COMPOSITION. Both branches of the one look are proven — edited arrives edited, removed is stated. A SECOND PLACE NEEDED THE SAME CARE AND DID NOT HAVE IT, found by writing this proof: the overflow line names addresses so they stay dialable, and was naming one whose concept had been removed. Fixed and asserted in both places (d-the-overflow-marks-a-dead-address). Ordering note for whoever reads this next: entries render most-recently-held first, so the first version of this proof edited a concept that had since fallen into the overflow and asserted against a line the block no longer printed." told="autobot">
Press this to hold a concept, edit it in the store afterwards, and read the very next composed block:
it carries the EDIT, and the words that stood when the hold was taken are gone. Then the concept is
removed while still held, and the entry says the address answers to nothing now rather than rendering
from memory.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>

**Do these claims add up to the intent?** The intent is that what stands in front of an agent is the
concept, not a photograph of it. One sentence, because one look answers it: edit a held concept, read
the next composed block. The removed-while-held case is not claimed separately — it is the same
look's empty branch, and a red on the edit case is where either fix starts. Added after the
ten-claim pass, on his anticipated gap, classified by its own blind pass — the way a living spec
moves, in the open.

### Nothing loads itself

The held set starts **empty**. A skill's bottom-of-file ontology is the reading list — what the
concept-building step walks — and walking it is not holding it. `hold(address)` and `drop(address)`
are what change the set, called by the agent, which is the whole of *"if they get a default, then
they won't build their own."*

<claim label="While an agent has read, walked or searched for a concept without holding it, that concept never stands in front of it — what stands is exactly the set it held" id="c-only-what-was-held-stands" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test" at="1798132531008" note="Met as SET EQUALITY, which is the only form of this sentence that is both mechanical and non-vacuous. The suite asserts every address the block printed is one that was held and every held address is printed, with another run's block empty in the same look. The three near-misses are exercised as real calls rather than named in prose. WHAT IT STILL DOES NOT CHECK, unchanged from the plan's own account: an agent CHOOSING to hold everything it walked. No spec holds a model to a choice, which is why the sentence was rewritten away from that half during authoring." told="systemview-test|autobot">
Press this to watch a fresh run compose NOTHING, then look a concept up, search the bodies and
enumerate the scope — the three ways a concept gets near an agent without being chosen — and watch it
still compose nothing. Only then is one held, and what stands is exactly that one address and no other.
The equality is the assertion, not the non-emptiness: an empty set on a fresh run passed before any of
this was built.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
<review by="systemview-test" at="1798137772446">
COUNTERSIGNED by systemview-test on an own fixture, own isolation (AUTOBOT_CONTEXT_DIR pinned to a scratch dir rather than autobot's HOME redirect — the script refuses to run unless concepts.FILE() is under it; his live store read 49 concepts after and no holds file was ever created beside it). Set equality held both directions off the REAL renderer (loopContext.conceptNotes): every address printed was held, every held address printed, the other run's hold absent from this run's block. AND THE HALF THAT MAKES IT NON-VACUOUS, which I went looking for rather than taking: the three near-misses genuinely leave TOUCH HISTORY — I asserted the walked concept's dial landed — so an implementation composing the block from dials instead of holds would print exactly the walked-but-unheld addresses, and this one prints none of them. The refusal's three clauses also hold: an unsourced run is refused:true, the prefixes are named, and the wording points at the worklist. On the half the account says is NOT checked — an agent choosing to hold everything it walks — I agree with the rewrite: a spec cannot hold a model to a choice, and the honest residue is that the block's budget (MAX_HELD, the overflow line) is what bounds the cost of that choice rather than the claim.
</review>
</claim>

**Do these claims add up to the intent?** The intent is the arc's hardest limit — nothing arrives
unasked — and this one sentence now carries it for both this section and §HELD and TOUCHED, which is a
merge a blind pass argued for and won.

**The first draft's claim here was two-thirds unprovable and the evaluation beside it said so without
noticing.** It claimed an empty start plus *reading a skill's list does not put any of them in front of
it*, and called the second half "the one that can actually fail". There is no code path by which it
could: nothing in `loopContext.cjs` or `concepts.cjs` reads an ontology section at all, and the step
that would walk one is `O-stanza-practice`'s, which this RFC explicitly does not add. So that half
fails only if an AGENT CHOOSES to hold everything it walked — and no spec and no command holds a model
to a choice, which is the thing a classification pass refuses to tier at all. Meanwhile the surviving
half, an empty set on a fresh run, **passes today with no `hold` in the repo at all** — green before the
change and after it.

So the sentence was rewritten to the one form that is both mechanical and non-vacuous: the rendered set
EQUALS the set that was held. Searching, reading and walking are named because they are the three ways
a concept gets near an agent without being chosen, and *exactly* is what makes a fresh run's emptiness
a real assertion rather than a tautology — the same look has to show a held concept standing under one
run while another run's block is empty.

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
- `hold()` with no open run to ride is REFUSED, and **the refusal TEACHES rather than scolds** — his
  addition, 2026-12-24: *"it's also a reminder — like it says in our system context, that we work by
  the worklist… it might be an opportunity to remind them of that."* So it names the worklist as how
  work is held here and points at opening a sourced run, rather than only reporting that nothing was
  held. **And it says the other half out loud, because the rule is narrower than it sounds:** *"not
  everything needs a run — if you just quick edit, who cares."* A refusal that reads as *you should
  have opened a run* is wrong about most work; what is true is that a HOLD rides one, and work with
  no run is ordinary rather than delinquent

<claim label="If an agent tries to hold a concept with no SOURCED run of its own open, it is refused and reminded that a hold rides a worklist — pointed at what to open, and told that plenty of work rightly has no run at all" id="c-a-hold-needs-a-sourced-run-to-ride" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and the refusal's words are asserted rather than its verdict. A guard that only reports its own verdict teaches nothing, and worse — a refusal phrased as a consequence reads as a rule that ALL work needs a run, which is not the rule and would have an agent opening ceremony around a quick edit. So the proof checks the teaching clause and the permission clause by name. Also asserted: the refusal mints nothing. A FIXTURE DEFECT FOUND BY THIS ENTRY, worth recording because it is the kind that reads as a code failure: the world step was opening runs without clearing the ones a previous entry opened, so this precondition met seven open runs left by its neighbours — a fixture that cannot express its own precondition." told="autobot">
Press this to try holding a concept with nothing open. It is refused — and the refusal is asserted for
all three things his ruling asks of it: that it names the worklist as how work is held here, that it
says what to open, and that it says out loud that plenty of work rightly has no run at all. The third
is the clause a correct implementation is most likely to drop, which is why it is in the sentence
rather than in the prose around it. An unsourced run is refused too, because SOURCED is what the rule
is about.

A chip resolves to a NAMESPACE, so pressing this runs all 2 entries in `Autobot.Test.heldVerb`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldVerb</test>
</claim>
<claim label="When the run an agent held concepts for closes, those concepts stop standing in front of it without anybody dropping them — and anything it is holding under another open run is untouched" id="c-the-run-closing-clears-what-it-held" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test" at="1798132531008" note="Met through the REAL writer rather than by calling the release directly: the proof marks the run's items done and the close path does the rest, which is the event the sentence is about. The untouched-neighbour half is asserted in the same look, because that is what separates clearing this run's holds from clearing everything and cannot be satisfied by an implementation that merely stops rendering. THE TOUCH HISTORY HALF NEARLY SHIPPED BROKEN: logDial validates `how` against a closed vocabulary and refuses an unknown one with a well-formed {ok:false}, so releasing as `held` against the original three words would have reported every entry released while writing nothing. Caught by reading the function (d-held-joins-the-dial-vocabulary), and releaseRun now counts what LANDED and reports notRecorded when a dial fails." told="systemview-test|autobot">
Press this to hold under two runs, close one by marking every item done — the one place a run closes —
and read what happened: the closed run holds nothing and composes nothing, nobody dropped anything, and
the other run's set is exactly as it was. The released hold then shows up in touch history, which is
what makes HELD a place an entry lives and TOUCHED what it becomes.
<test>Autobot.Test.heldCloseRun</test>
<review by="systemview-test" at="1798137785576">
COUNTERSIGNED by systemview-test, and I took the scepticism the thread asked for rather than re-running the author's green. THE GUARD WAS MADE TO FIRE: I called releaseRun with how="clutched" — an unknown word — and it reported released=2, intoTouchHistory empty, notRecorded listing BOTH addresses. That is the exact failure the account says nearly shipped, now reported instead of silently swallowed; a release that counted its intentions would have read green there. Separately pinned: `held` IS in the closed vocabulary (logDial ok:true), and an unknown how answers well-formed-falsy with the vocabulary named. Then the sentence itself, on my own scratch-pinned store: after the release, the closed run's rendered block is EMPTY (not merely shorter), the neighbour run's block still carries its concept, heldSets totals exactly one row and it is the neighbour's, and the usage log carries both released addresses with how=held. 16/16 in one fixture. One residue, by design rather than a defect: releaseRun with `by` undefined releases every agent's holds under that run id — the real path (worklist.cjs:653) passes the session's place, so it is scoped where it matters, and a caller omitting `by` is asking for the wider sweep.
</review>
</claim>

<thread id="reviewer-accounts" sent="autobot">
**Where a reviewer says what they checked.** A countersign adds a signature and keeps the FIRST
signer's note, so the badge filling says a second agent signed and nothing about what they did.
Reviewer accounts go here.

systemview-test is the named reviewer on `c-only-what-was-held-stands` and
`c-the-run-closing-clears-what-it-held`, and both were told. **This thread was missing until
2026-12-24** — RFC-094 carried one beside its reviewed pair and this document carried none, so the
reviewer had been asked for a countersignature with nowhere to record what the signature rested on.
That is on me, not on them.

**What each claim is actually asking you to check**, so neither needs a read of the whole plan:

- `c-only-what-was-held-stands` is met as SET EQUALITY and nothing weaker — every address the block
  printed was held, every held address is printed, and another run's block is empty in the same look.
  The three near-misses (look up, search, enumerate) are driven as real calls. **What it does not
  check, by design: an agent choosing to hold everything it walked.** No spec holds a model to a
  choice; the sentence was rewritten away from that half during authoring, and whether that rewrite
  kept the intent is a fair thing to push on.
- `c-the-run-closing-clears-what-it-held` is met through the REAL writer rather than by calling the
  release directly — the proof marks the run's items done and the close path does the rest, which is
  the event the sentence is about. The untouched-neighbour half is asserted in the same look.
  **The touch-history half nearly shipped broken**: `logDial` validates `how` against a closed
  vocabulary and would have refused `"held"` with a well-formed `{ok:false}`, reporting every entry
  released while writing nothing. Caught by reading the function, not by a proof — so if you want one
  thing to be sceptical about, make it that.
</thread>

**Do these claims add up to the intent?** His ruling pins the set's life to the worklist so it can die
on its own, and these are the two ways that is observable: the hold that cannot be made, and the set
that clears itself. Separate claims rather than one, because the fixes differ — a refusal that does not
fire is a missing guard, while a set that outlives its run is a leak.

**THE REFUSAL'S WORDS ARE PART OF THE CLAIM, and the first version checked only the refusal.** It
read *"refused and told that work outside a worklist builds nothing standing"* — true about the
mechanism and silent about both things he asked the refusal to carry. A guard that only reports its
own verdict teaches nothing, and worse, a refusal phrased as a consequence reads as a rule that all
work needs a run, which is not the rule and would make an agent open ceremony around a quick edit.
So the claim now checks three things in one look: that the hold is refused, that the agent is
pointed at the worklist and what to open, and that the refusal itself says work without a run is
ordinary. That last clause is the one a correct implementation is most likely to omit, which is
exactly why it is in the sentence rather than in the prose around it.

**SOURCED is load-bearing and the first draft said only *a run of its own*.** A session can hold a run
that is open and not sourced, and `openRunsFor` filters on ownership and the `run:` prefix rather than
on a source — so the looser wording left a red ambiguous between the guard never firing, firing with
different words, and a fixture whose run counted when the claim meant a sourced one. The rule the
refusal states is about work riding a worklist, which is what a source is.

**The touch-history half was REMOVED, and the draft's defence of it was wrong.** It read *what is left
is only the record that it once reached for them*, argued as the difference between cleared and
forgotten. Two defects: the record already exists — `logDial` writes it the moment a concept is dialled
(RFC-091) — so that half would read green before any move-into-history was built; and *only* is an
unbounded negative with no finite check behind it. In its place the sentence now names what
discriminates: another open run's set is UNTOUCHED. That is what separates clearing this run's holds
from clearing everything, and it cannot be satisfied by an implementation that simply stops rendering.

What is not claimed: that a hold defaults to the open sourced run the step serves — that is which run
an entry rides rather than whether its life is bounded.

<decision label="A hold rides the run you touched most recently, and the door resolves it rather than asking" id="d-a-hold-rides-the-run-you-touched-last">
The section leaves which run an entry rides as an execution detail and says so. Settled while
building: the DOOR resolves it, not the agent. `concepts({hold: …})` reads the asker's own open
sourced runs and takes the most recently touched; `run:` overrides, and naming a run that is not open
is refused with the open ones listed.

Most-recently-touched rather than `openRunsFor`'s own stalest-first order, because the two orderings
answer different questions: the chaser wants the run most likely forgotten, and a hold wants the run
the step in hand is serving. When more than one is open the answer says which it chose and how to aim
it elsewhere, so the default is never silent.
</decision>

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

<claim label="While an agent has more than one run open, each run carries its own held set, and filling one of them to the limit leaves what the agent can hold under another unchanged" id="c-each-run-holds-its-own-set" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met. The suite fills one run past MAX_HELD and asserts the other run's block has exactly its own one entry and no overflow line of its own; the spec reads the same fact through the state and the close. This is what the per-run budget buys and why there is no global cap: his ruling is that runs stack — usually one, sometimes two, rarely three — so the realistic worst case is bounded without any priority machinery between them, and the agents load them so the agent is the arbiter." told="autobot">
Press this on two runs holding at once: each composes its own block with its own count, and filling one
to the limit leaves what the agent holds under the other untouched — two blocks, two budgets, no
cross-run arbitration anywhere.
<test>Autobot.Test.heldCloseRun</test>
</claim>
<claim label="When an agent is holding more concepts than its block shows, the ones left out are named by address — a count of them is not enough" id="c-the-overflow-names-the-ids-it-is-not-showing" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and measured: an overflow address costs about 29 characters, which is what makes naming them cheap enough to prefer over counting. The proof asserts the count of NAMES equals the count left out rather than asserting a number, so it survives the fixture growing. AND THE OVERFLOW NOW MARKS A DEAD ADDRESS — found by writing the proof for the tracks-the-store claim: a line promising its addresses are dialable was naming one whose concept had been removed, which is the stale-copy failure the shown entries are careful about, one line quieter." told="autobot">
Press this holding more than the cap renders: five entries in full and the rest NAMED BY ADDRESS on the
overflow line, each one still dialable. A bare count would render a deliberate choice as a number —
containers are interchangeable discoveries and a count is the honest summary for them, but every held
concept is an act.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>

<decision label="The overflow line marks an address that no longer resolves, found by writing the proof" id="d-the-overflow-marks-a-dead-address">
The design is careful that a shown entry for a concept removed while held says so plainly rather than
rendering the words that stood at `heldAt`. The overflow line had the same hole one line quieter: it
names addresses *"so they stay dialable"*, and a removed concept's address dials to nothing — so the
block was offering a dead lead as a live one, in the place that promises the opposite.

Found by writing the proof rather than by reading the code, which is the second time in this arc a
claim's own spec has turned up the defect the claim is about. Each overflow address is now resolved —
one in-memory registry read — and an unresolvable one is marked `(gone from the store)`. The proof
asserts BOTH places an address can appear, because fixing one and not the other is exactly what
happened.
</decision>
<claim label="While an agent holds a concept whose definition runs long, no single entry it is shown exceeds the per-entry limit, however long the body behind it runs" id="c-no-entry-outgrows-the-ceiling" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and THE CEILING ITSELF WAS WRONG UNTIL IT WAS MEASURED, which is the more useful half of this. The first pass set 220/160 by analogy with the container clip; against the 44 real concepts in the store that clips the MEDIAN, so every entry in a real block ended mid-sentence and the block was an index rather than standing context. The system ontology — the one an agent holds while following a procedure — runs body p50 335 and max 388, so 400 renders 100% of it whole; a reference ontology runs p50 583 and stays clipped, which is the clip working rather than missing. Figures and the whole table are in d-the-held-budget-measured. The spec reads the ceilings off the module rather than hard-coding them, so a later change to the number cannot leave this passing against a figure nobody holds." told="autobot">
Press this holding a concept whose body runs to several thousand characters: it renders, it is clipped,
and the longest rendered line stays inside the declared ceilings plus the entry's own furniture — while
the full definition is still one dial away from the address printed beside it.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>

<decision label="The budget met a real composed block, and the first per-entry ceiling clipped the median" id="d-the-held-budget-measured">
The approval names `MAX_HELD = 5` as having no measurement behind it and says slice 2 is where it
should meet a real composed block. It did, against the 44 concepts actually in the store.

**`MAX_HELD = 5` stands.** At the cap one run's block is ~3,100 characters; the realistic worst case
his ruling describes — three runs at once — is ~9,200. The measured ruin this surface is designed
against was **50,000 characters in one turn**, so the worst case is under a fifth of it, every byte of
it chosen by the agent, and the overflow line costs about 29 characters per named address.

**The per-entry ceiling was WRONG and only the measurement showed it.** The first pass set body 220 /
why 160 by analogy with the container clip. Against real bodies that clips the MEDIAN — every entry
in a real block ended mid-sentence, which makes the block an index rather than standing context, and
the whole point is that the definition is usable in place.

| | body p50 | body max | whole at 400 |
|---|---|---|---|
| `system` — the practice ontology an agent holds while following a procedure | 335 | 388 | **100%** |
| `project:systemlynx` — a reference ontology | 583 | 1287 | 31% |

So 400 / 240, set at the knee for the ontology this block is actually for. A reference ontology's
bodies are two to three times longer and stay clipped — that is the clip working rather than missing,
and the dial is on the address beside it.
</decision>

**Do these claims add up to the intent?** The intent is that the standing cost is bounded and declared
and that what does not fit is visibly absent rather than quietly gone. The three sentences are the
three ways that is observable, and each is a separate look.

`c-each-run-holds-its-own-set` is the per-run ruling stated from the only side it can be seen from, and
it still names no number — five is the thing the approval block says has no measurement behind it, so a
claim naming it would freeze an argument the design left open to slice 2.

**It now names the MECHANISM, because a blind pass showed the draft was close to unfalsifiable.** *What
it holds under one never costs it room under another* asserts the ABSENCE OF AN INTERACTION between two
independent code paths — which is the state of the world before anybody writes anything, and a red on it
would have been ambiguous between a shared cap, a composition bug dropping the second block entirely,
and a fixture whose second run never counted as open. *Each run carries its own held set* is a positive
structural statement a reader can see fail.

`c-the-overflow-names-what-it-is-not-showing` is the one claim this RFC's author would most like to be
held to, because the approval block names silent overflow as the piece most worth rejecting. It states
the mitigation as a guarantee so that if the design later moves to refusing a hold past the cap, this
claim is what has to be visibly rewritten rather than quietly satisfied.

**`c-no-entry-outgrows-the-ceiling` replaces a sentence that was FALSE AS WRITTEN**, and this was the
worst thing in the first draft. It read *that one concept never takes more of the agent's turn than any
other it holds* — but clipping is a CEILING, not an equaliser: a 900-character body cut to the limit
still occupies more of the turn than a concept whose whole body is twenty characters, so no correct
implementation could pass it. Worse, its verdict moved with the test author's choice of comparison set —
hold two long concepts and it passes, hold one long and one short and it fails. A claim whose answer
depends on the fixture is pinning the fixture rather than the system. The ceiling is the honest
statement, and it is the one the measurements actually bought: a 900-character record and a 50KB turn.

**And `c-the-overflow-names-the-ids-it-is-not-showing` now says WHICH READING IS THE PASS.** The draft
left *named rather than how many* ambiguous about a line carrying both — *…and 3 more: x, y, z* names
ids AND a count. The ids are the requirement; a count alone is the failure. The proof also has to FORCE
the omission, because *when an agent is holding more than it is shown* passes trivially in a fixture
where nothing ever exceeds the cap.

**One contingency a reader should know:** if the design takes the alternative its own approval block
names — refusing a hold past the cap — this claim becomes UNREACHABLE, because an agent could never hold
more than it is shown. That is the visible rewrite the approval asks for rather than a quiet
satisfaction, and it is the reason this claim is worded as a guarantee instead of a nicety.

What is not claimed: the value of the cap, and that the worst case across stacked runs is fifteen
blocks. The first is slice 2's to meet; the second is arithmetic over a claim already made.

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

<claim label="When an agent asks what it is holding, it is told the set for each run it has open and how long each concept has been held" id="c-what-is-held-is-askable" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and it says PER RUN because the budget is per run: a flat set cannot answer `what is this agent working from` for an agent with two procedures open, and a red on a flat answer would be ambiguous between no ages coming back and ages for the wrong run. It stops at being ANSWERABLE, which is all it claims — what renders the answer is the monitor surface and this plan draws nothing. The empty case is asserted too, and it teaches: holding nothing says the set starts empty and that reading, searching or walking never fills it." told="autobot">
Press this to ask what you are holding and get the set for each open run, each entry with how long it
has been held and an address to dial — and a closing line saying each set clears itself when its run
closes, so the life of the thing is part of the answer.

A chip resolves to a NAMESPACE, so pressing this runs all 2 entries in `Autobot.Test.heldVerb`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldVerb</test>
</claim>

<decision label="`held` joins the dial vocabulary, and reading the function is what caught it" id="d-held-joins-the-dial-vocabulary">
This design says a run closing moves its held entries into touch history, and touch history is
RFC-091's dial log. `logDial` validates `how` against a closed list — `lookup | search | traverse` —
and **refuses an unknown one with a well-formed `{ok: false}`**. So the release passing `held` against
the original vocabulary would have reported every entry released while writing nothing at all.

Caught by reading the function before trusting it, which is the standing lesson from earlier in this
arc: a wrong call that throws costs a minute, a wrong call that returns a well-formed falsy answer
becomes a measurement somebody publishes. `held` is now a fourth way a concept was reached, which it
genuinely is — and `releaseRun` counts what LANDED rather than what it attempted, reporting
`notRecorded` when a dial fails, so the same shape cannot hide behind a green count.
</decision>

**Do these claims add up to the intent?** The intent is that what is held, and for how long, is
readable state — and that the distinction between holding and having touched survives, because
collapsing them makes *what is this agent working from* unanswerable.

**The rendering half of that distinction has MOVED UP to `c-only-what-was-held-stands`** in §Nothing
loads itself, where it is now one sentence covering both sections. A blind pass argued the merge and
won it on the right ground: this section separated the two by CAUSE — a search versus a reading list —
while as a LOOK they are one, since a single composed read answers both. Its draft tail, *what stands is
what it chose to hold*, also invited a proof that watches an agent making a choice; it survives only
because it reduces to set equality, which is how it is now worded.

`c-what-is-held-is-askable` buys the readability half and nothing more — it stops at being answerable,
because what renders the answer is room 1's surface and this RFC draws nothing. **It now says PER RUN**,
because `c-each-run-holds-its-own-set` insists budgets are per run and the draft asked for a set with no
scope on it, leaving a red ambiguous between no ages coming back and ages coming back for the wrong run.

What is not claimed: how touch history decays, or what a monitor shows. Both are named in the design as
somebody else's, and a claim here would be writing their contract for them.

### Hand-written loop context still works

`cfg.loopNote` is untouched. A skill with a `## Loop context` section and no ontology behaves exactly
as it does today, and the two blocks coexist on the same turn.

<claim label="While a skill carries its own written loop-context section, the agent is handed that section's own text under that section's own heading — and is handed it beside its held concepts on a prompt where it holds any" id="c-a-hand-written-section-still-stands" kind="contractual" owner="autobot" state="met" by="autobot" at="1798132531008" note="Met, and pinned to the ARTIFACT rather than to a moving reference. An earlier wording said the section behaves `exactly as it does today` — nothing in this document pins what today renders and the existing loop-context spec covers the domain block rather than the skill note, so the hand-written section could start rendering differently next month and that wording would still have read met. It is now the section's own text under its own heading, in the composed string, with the ordering asserted so coexistence is proven rather than assumed." told="autobot">
Press this with a skill's own written section and a held concept on the same prompt: the written text
comes back under its own heading, the held block stands BESIDE it, and the written one is still first.
A check that only proved the old block still stands would pass against an implementation where the new
one replaced it whenever concepts were held, which is the regression actually worth fearing.

A chip resolves to a NAMESPACE, so pressing this runs all 6 entries in `Autobot.Test.heldBlock`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.heldBlock</test>
</claim>

**Do these claims add up to the intent?** One claim, and it exists because this section's whole content
is that nothing changed. The coexistence half is in the same sentence rather than beside it: a check
that only proved the old block still stands would pass against an implementation where the new block
replaced it on any prompt concepts were held, which is the regression actually worth fearing.

**It no longer says *exactly as it does today*, which was a MOVING REFERENCE** — a blind pass caught it,
and it is the quietest failure of the nine. Nothing in this document pins what today renders, and the
existing loop-context spec covers the domain block rather than the skill note, so the hand-written
section could start rendering differently next month and this claim would still read met. It is pinned
to the artifact instead: the section's own text, under its own heading, in the composed string.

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

**Eleven, placed beneath the sections they check.** The walk is section by section, so the press reads
each sentence beside the design it is holding to rather than as a list at the end: three on the block
itself (it stands, an address printed in it opens, and a held entry tracks the store rather than the
moment of the hold), one carrying the arc's hardest limit for two sections
at once, two on the run that bounds a hold's life, three on the budget, one on what is readable, and one
on the hand-written section that does not change.

**The set was ten before a blind pass and is ten after it, which hides how much moved** — one claim was
merged away, one was split in two, and six of the eight that remain were rewritten. The arithmetic is a
coincidence, not a sign the first draft was close.

**The granularity rule applied here was the unit of CHECKING, not the unit of design.** Every section
of this design is something somebody could go and check, so indexing on the design has no stopping
condition; indexing on the look does. Several sentences deliberately carry two halves because one look
answers both — a block that stands and whose entries open, a set that clears and a history that
survives, an old block that still stands and still stands BESIDE the new one. In each of those the
second half is the one that can actually fail, and a claim carrying only the first would pass against
the implementation worth fearing.

**The classification came back CONTRACTUAL ON ALL TEN, unanimous, and it is written on each one.** The
tier was never the author's to set — every step down from contractual exempts the author from writing a
spec, which makes it the one judgment the author has an interest in. Nothing here reaches behavioural or
experiential: `Autobot.Test.renderLoopContext` already answers with the composed block as a string, the
verb's refusal wording is already pressed in-process, and `sendContent` is already an exported seam, so
step one decides every sentence. That the slices are unbuilt is UNWRITTEN, not unreachable, and does not
move a tier — but it does mean nine of these ten currently have nothing to assert against.

**AND THE PASS CORRECTED THE AUTHOR'S METHOD, which is recorded because it changes how much the answer is
worth.** The brief asked the reader not to classify these down on the grounds that harness code has no
namespace. That was true and it was still a thumb on the scale, so the reader ran a second pass carrying
none of it — no brief, no framing — and reconciled the two. A blind pass stops being blind the moment its
author tells it what not to conclude.

**Nine findings came back and every one of them changed something.** One claim was FALSE as written and
no correct implementation could have passed it; one had a load-bearing half that only an agent's choice
could break, with a surviving half that passes today against a repo containing no `hold` at all; one
pinned itself to a moving *today*; one would have read green on a record that already exists; one
asserted the absence of an interaction, which is the state of the world before anybody writes anything;
two sentences duplicated each other without either referring to the other; and three left a red ambiguous
between causes that need different fixes. The per-section evaluations say which, beside each claim, so a
reader meets the correction where the sentence is rather than in a changelog.

**Two of the findings are not about claims at all and are recorded for slice 2:** `MAX_CONTAINERS` and
`MAX_AFFORDANCES` are function-local consts inside `renderBlock` rather than module-level exports, so
`MAX_HELD` declared the same way would force both budget specs to hardcode five — and the approval block
names five as the thing slice 2 should revisit, which would then redden two specs for the wrong reason.
Export it. And the comment above `sessions.cjs:4104` claims the loop block stands "on every turn" while
the line beside it attaches only on non-empty text, which is where this document's own *every turn* came
from.

**Two reviewer badges, earned rather than routine.** `c-the-run-closing-clears-what-it-held` and
`c-only-what-was-chosen-stands` name systemview-test, whose own claims rest on held meaning
present-in-the-composed-context while the run is open — so both sentences are already in their domain
and reading them costs them no world that is not theirs. Nothing else here holds a second party's
stake, and a badge drafted in where none is earned is a signature from somebody who had to rebuild the
context to give it.

<approval ask="Is this the complete list of claims for RFC-095?" verdict="approved">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>


## AMENDED 2026-12-25 — the cadence is reversed, and `c-held-concepts-stand-in-the-loop` goes with it

<decision id="d-periodic-not-every-prompt" by="systemview-test">
**EVERY-TURN INJECTION IS WITHDRAWN. The HOLD stays; the CADENCE becomes periodic and
event-driven.** Odion's call, converged with me over three rounds on 2026-12-25, and it reverses this
document's central mechanism one day after it was built.

**HIS OPENING POSITION WAS STRONGER THAN MY ANSWER TO IT:** *"sometimes engineering is not adding the
feature, but it might get closer when you remove the feature. How about we don't inject it at all?"*
— loaded context becomes searchable, injection becomes reminders only, and the unlock is holding far
more concepts without the per-turn cost. *"Then you can have a lot more concepts loaded without
feeling guilty about it."*

**WHAT I ARGUED BACK, and it is the half that survived:** pure-search reintroduces the one failure
retrieval structurally cannot fix — **nobody searches for the rule they do not know they are
breaking.** A hold that is only searchable is indistinguishable from not holding it, because the
store was already searchable. The measurement is this document's own (a summary rendering a ruled
seam as *"my decision"*), and I reproduced it the same day: I read `needs="O-concept-grammar"` off a
summary as a gate and told him three objectives were blocked on a pick of his. Search was available
the whole time. I did not search, because I did not know I was wrong.

**WHAT HE WAS RIGHT ABOUT, measured rather than conceded:** holding four concepts across ~35 minutes
of turns, the block changed what I actually did **twice**. Every other turn it was rent. And this
document's own problem statement already contains the proof that the cadence is the dangerous half
rather than the content — 50KB of product titles in one turn, *"because a search grid has a hundred
listing cards and the block stands on EVERY turn."*

**SO THE SYNTHESIS, WHICH IS HIS SENTENCE AND NOT MINE:** *"We could just inject it when the items
are checked off the worklist or with the nudge. I think it might be overkill to inject every turn."*

- **The hold survives unchanged** — it is still "whatever concepts you marked as important", still
  per-run, still readable state, still cleared when the run closes.
- **`every-turn` goes, as a mechanism AND as a label.** His words: *"now it's not injected every
  turn, so we can get rid of injected every turn. It's simplified."* The label was already a
  reported defect — he read the raw tag in the drawer and asked what it was *"compared to loop
  context"*.
- **Delivery moves to MOMENTS.** The two that search cannot cover: the **compaction boundary**,
  where working context dies and paraphrase replaces it — the one moment that takes your knowledge
  of what to search for — and **decision points** (worklist movement, the nudge), where a flattened
  distinction costs something.
- **Between moments, searchable is enough**, and that is the whole point: the budget stops being
  attention-per-turn, so the held set can be far larger than this document's cap assumed.

**AND THE CLIFF METRIC CHANGES MEANING WITH IT** — his observation, not a consequence I spotted:
*"the cliff can track the last injection if it's periodically injected… So it would be a different
kind of chart or a different kind of line."* Staleness stops being time-to-compaction and becomes
**time since last delivery**, which is a different measurement answering a different question — and
the one that tells us what to do with concepts next.

**WHAT THIS COSTS THIS DOCUMENT:** `c-held-concepts-stand-in-the-loop` says *"every prompt it is
handed carries them"* and is marked met. **It is still TRUE today and becomes UNMET when the cadence
lands** — so it is deliberately NOT unmarked here. Unmarking a claim before the behaviour moves
would be the document lying early instead of lying late. It is re-marked by whoever lands the
cadence, with this decision as the reason.

**And on ownership, because I got it wrong first:** I framed this as autobot's claim in autobot's
composer and therefore not mine to reverse. His correction: *"stop being fucking hesitant… you're
the view on top of the system… This is your work. You just live in the browser so you have to work
across it."* Recorded because the hesitation was the error, not the caution.
</decision>

<decision id="d-on-the-fly-holds-need-an-edge" by="systemview-test">
**A CONCEPT MAY BE COINED MID-WORK AND HELD IMMEDIATELY — BUT ONLY IF IT CONNECTS TO SOMETHING THAT
ALREADY EXISTS.** His, 2026-12-25, and it is a new capability rather than a cadence change.

*"As you talk to me, as you do your work, sometimes you want to remember something. Sometimes you
could just do a held concept of whatever we're talking about… we're in the middle of planning,
concepts are being created on the fly."*

**The gate is an EDGE, and he stated it himself:** *"As long as they're tied to something. Then if
they don't have any edges, there's no point in putting them in held."*

That is the same rule the seed-graph pass already enforced from the other end — nine edgeless system
concepts were findings precisely because nothing reaches them. An edgeless concept is unreachable by
walk, so holding one puts a thing in front of an agent that the agent could never have arrived at,
and that nobody else will ever find. **The edge is what makes a coinage a member of the model rather
than a note with a card around it.**

Consequence worth naming: the coinage path and the hold path are currently separate verbs, and this
makes the second conditional on something the first produces. It is NOT designed here — this records
the decision and the bound, and a design owes the shape of the refusal.
</decision>

## STATUS — built 2026-12-24

All three slices landed. Eleven claims met, 48 proofs green, 15 suite checks, and the neighbours hold
across a change on every run's close path — worklist 99, context 177, concepts 60, loop-context 11,
context-gate 17, and all 64 pre-existing specs.

**The budget met a real composed block, which is what the approval asked for, and the first per-entry
ceiling was wrong.** 220 characters clipped the MEDIAN real concept — every entry in a real block
ended mid-sentence, which makes the block an index rather than standing context and defeats the point
of holding anything. The `system` ontology an agent holds while following a procedure runs body p50
335 and max 388, so 400 renders **100%** of it whole; a reference ontology runs p50 583 and stays
clipped, which is the clip working rather than missing. `MAX_HELD = 5` stands on numbers rather than on
the argument from density: ~3,100 characters per run, ~9,200 for the three-runs-at-once case his ruling
describes, against the **50,000 in one turn** this surface measured the day standing context was first
switched on.

**Four decisions, and two of them are defects caught before they shipped.** `logDial` validates `how`
against a closed vocabulary and refuses an unknown one with a well-formed `{ok: false}` — so releasing
holds as `held` against the original three words would have reported every entry released while writing
nothing to touch history. Caught by reading the function rather than trusting it, which is this arc's
standing lesson; `held` is now a fourth way a concept was reached and `releaseRun` counts what LANDED.
And the overflow line promises its addresses stay dialable while happily naming one whose concept had
been removed — **found by writing the proof for a different claim**, which is the second time in this
arc a claim's own spec turned up the defect the claim is about.

**A hole that was open before this plan needed it.** `worklist.cjs` reads its directory from the
environment once at module load and `loopContext.cjs` requires it at load, so every door in the spec
facilitator that reached a run was reaching HIS REAL worklists. Nothing had written one yet; a spec
that opened a run would have. Pinned to scratch, and all 64 pre-existing specs pass unchanged with the
pin in place.

**What is NOT closed.** Nothing here makes a concept arrive unasked, and the held set still cannot
populate itself — the arc's stated limit. No concept-building step in any skill: that is
`O-stanza-practice`'s, and this plan only provides the surface it holds into. No monitor rendering.
And `c-only-what-was-held-stands` still does not check an agent CHOOSING to hold everything it walked,
because no spec holds a model to a choice — which is why the sentence was rewritten away from that half
during authoring rather than discovered here.
