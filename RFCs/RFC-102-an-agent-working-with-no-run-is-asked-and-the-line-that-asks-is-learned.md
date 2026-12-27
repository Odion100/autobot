# An agent working with no run is asked, and the line that asks is learned

<rfc id="RFC-102"/>

<claims/>

**Terms**

- **`openRun`** — the proposed ambient field saying whether the session has a sourced run open.
- **ambient field** — a value stamped on every session event, askable in any hook's `when` (`ctxPct`, `quietMin`, `humanQuietMin`, `agentsWorking`).
- **the line** — the per-agent amount of unheld work past which the system asks.
- **the band** — the uncertain region around the line, where asking is the only act that buys information.
- **a clean answer** — the agent was on a run, or did not need one; the question was wasted.
- **a catch** — the agent was not on a run, and then opened one.
- **a drought** — a long stretch with no catches.

## The objective

Work that outlives the turn it started in is held by something, without the system becoming a thing
agents learn to ignore.

Both halves are the objective. A reminder nobody can switch off and nobody believes is worse than
no reminder, because it also spends the attention the next real one needs.

## The problem, as what it costs now

**Work with no run is held by nothing, and nothing notices.** Every chasing mechanism here keys off
a run that already exists: `pickNudge` walks `runs`, `cycleOf` counts against a run's own nudge
count, `planStaleMin` watches the default list's timestamp. An agent that simply never opens one is
outside all of it — there is no row to chase, no count to increment, no clock to go stale.

**Measured, and the shape is instructive:** a run whose source was spelled outside the four
prefixes the surfaces read sat at four-of-thirteen, un-nudged, for eleven days. That run EXISTED.
Work with no run at all leaves even less behind — no row, no steps, nothing anybody can later point
at to say it was dropped. The eleven days is the visible floor of a failure whose invisible version
has no floor at all.

**And the cost is paid twice**, because the same session carries work that is held and work that is
not. This agent's own list today: a dozen runs declared and accounted, against stretches of real
work — a parser fixed across three files, a bundle rebuilt and swapped — that rode no run and were
recoverable only because the conversation happened to survive.

**The reason agents skip it is not forgetfulness, it is judgment.** `RFC-095` already refuses a
hold with no sourced run and teaches, in the refusal, that *plenty of work rightly has no run at
all*. That rule is correct and it is exactly what makes a fixed threshold wrong: the boundary
between an errand and work is real, it differs per agent, and nobody has ever measured where it
sits.

## What already exists, so the new work is visible against it

Half of what this design needs is built. Naming it is what keeps the RFC small.

- **The stalled-run nudge.** An open sourced run whose agent stopped mid-list is already chased on
  idle — `pickNudge`, with `cycleOf` wrapping and `excusedOf` honouring an abandonment that carries
  its account. **This is the second of the two questions the planning report landed** — *you
  finished a slice and stopped, expecting to be woken.* It does not need building; it needs to not
  be rebuilt.
- **Per-agent settings.** `resolveFor(override)` already resolves the global file against an agent
  definition's `nudge` object, with the cadence subset whitelisted and authority kept global.
- **The default list's own clock.** `planStaleMin` watches the session's own plan going unchanged,
  and being complete is explicitly not an exemption.
- **The bounds that stop a nudge doing harm.** `ctxCeilingPct` refuses to nudge a session fuller
  than 70%, `cooldownMin` spaces repeats, `on` switches it off.
- **The event vocabulary.** `idle` carries `quietMin`, `run.finished` and `run.abandoned` announce a
  run closing, `file.changed` fires on every write under the session's cwd.

**What does not exist is a single thing: nothing can ask whether a session is on a run.**

## The design

### 1 · The ambient field

`openRun` — the source string of the session's open sourced run, absent when there is none —
stamped alongside `ctxPct` and `quietMin` on every session event.

This is the whole of the new machinery. With it the feature is one hook: no poll, no skill, no
second surface, and the leeway is a number in a `when` clause that is already per-agent because
carrying already is.

### 2 · The population is real runs, and it is free

Every run that closes is a sample of what legitimately run-worthy work looks like. On
`run.finished` and `run.abandoned`, record the run's size — files changed, commits, turns, elapsed.
A run's size is only knowable when it closes, which is why these two events are the sampling point.

**Commits are recorded beside file changes.** They measure different things — files is how much, a
commit is *somebody decided this was worth keeping* — and the line derives either way, so recording
both costs nothing and deciding now costs a guess.

This population is free and unimpeachable: nobody was asked anything, so there was nothing to
shade.

### 3 · The line is derived off the BOTTOM of that population

The peak says how big work gets and nothing about where work starts deserving a run. The smallest
legitimate runs sit against the boundary.

**Not the literal minimum.** The low tail is contaminated — a careful agent opens a run for a
one-file change out of discipline, which is evidence about the agent rather than about the file. A
raw minimum collapses to one and takes the line with it. The line is a low percentile of that tail;
which percentile is the builder's call.

**The line is per-agent.** It carries what amounts to a reputation: an agent repeatedly caught is
watched closer, an agent always on a run is left alone. One system-wide number cannot do this,
because the premise is that agents differ.

**It is derived, never stored.** Every other derived number here follows the same rule — the claims
bar recounts, an arc folds from its objectives. A stored threshold is a number that was true once.

### 4 · The band, and the three zones

A threshold censors its own sampling: once it only asks at or above N, every observation it gets
again is at or above N, so it can ratchet up and never come back down. What the answers give is a
boundary with a fuzzy band around it, not an average — an average over answers sitting on both
sides of the thing being measured is meaningless.

So the band is the sampling region:

| zone | behaviour | why |
|---|---|---|
| below the band | silent | an errand — free, by measurement rather than by rule |
| inside the band | **asks** | the only place an answer carries information |
| above the band | nudges without asking | the answer is known; asking spends a turn to learn nothing |

The asking concentrates where the information is, and the band self-narrows as answers accumulate,
so the asking reduces with nobody switching it off.

### 5 · The ask, at idle

On `idle`, inside the band, with `openRun` absent: *you have been doing work — did you forget to
open a run or call a skill?*

**It fires at idle rather than at the write.** A nudge landing mid-write interrupts the thing it is
asking about; one landing as the agent hands the turn back arrives when the errand is over and the
question is answerable. `idle` is already described as the moment for work that must not compete
with the human, and `ctxCeilingPct` already refuses a nudge that would cost more than it buys.

**It shows what it saw** — the turns, the files, the commits it is reacting to. Not a draft: a
run's items are INTENT, and all the system can see is which files moved, so a drafted list would be
something the agent deletes before writing the real one. Showing the evidence is what makes the
reminder checkable instead of nagging.

**It does not escalate.** A reminder that escalates has become a gate, and the gate is the parked
security half.

### 6 · The record is the product

The answer lands as a row carrying the agent's claim AND the objective facts beside it — files,
commits, turns, elapsed, the line at the time, and what followed.

If the answer evaporates the line can never be derived and the asking has no end condition. And the
agent answering is the agent that skipped the run, which is the weakest available witness: *that
was just an errand* is the answer that costs it nothing.

**So the FOLLOW-THROUGH is what scores, not the claim.** Two different NOs exist, and if every no
counted as a catch the line would drive to zero:

- asked, answered no, **and then opened a run** → a catch, self-confirmed by action, nobody
  adjudicates;
- answered no, kept working, the work ended with the turn → a clean no, and evidence the line sits
  too low.

An answer that never arrives is recorded as unanswered, not as missing — silence is its own row.
Nothing blocks waiting for a reply.

### 7 · The feedback

- a **clean answer** raises the line — the question was wasted, wait longer next time;
- a **drought** lowers it — nothing caught in a long while means either nothing is happening or the
  line has drifted above the behaviour, and lowering is how that is distinguished;
- a **floor** bounds it, because annoyance is a budget and a line driven to zero chasing a catch
  has stopped being a reminder.

The drought is also what stops the per-agent line locking in. A reputation otherwise spirals — the
agent never caught is asked less, so is caught less, so is asked even less. A long quiet stretch is
itself the trigger to look again, so trust decays rather than compounds.

## Slices

1. **`openRun` as an ambient field.** Nothing else is buildable without it, and on its own it makes
   the question askable in any hook anybody writes.
2. **Record closed-run sizes** on `run.finished` and `run.abandoned`. Before asking, because the
   population has to accumulate before any line can be derived off it — a line derived from nothing
   is the guessed number this design exists to avoid.
3. **The record surface for answers**, with the objective facts and the follow-through. Before the
   asking, so no answer is ever thrown away.
4. **The band and the ask.** Only now, with a population to derive from and somewhere to put the
   answer.
5. **The feedback** — raise, drop, floor — last, because it needs catches and clean answers to react
   to, and both only exist after 4.

## What this does NOT add

- **No security, no gating, no refusal.** Those are the parked half of the planning report. A
  reminder and a gate fail in opposite directions — a wrong gate blocks real work, a wrong reminder
  is an eye-roll — and one dial cannot serve both.
- **No blocking.** The question does not hold the turn; an unanswered ask is a recorded row.
- **No drafted runs.**
- **No rebuilding of the stalled-run nudge**, which already handles the stopped-mid-run case.
- **No new configuration surface.** It resolves through `nudge.cjs`'s existing per-agent path.
- **No change to what a run IS.** This observes runs; it does not make one into a credential.

<approval ask="Approve RFC-102 — an agent working with no run is asked, and the line that asks is learned?">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is §3: the line is LEARNED rather than configured. Every other knob
in this machinery is a number with a default that he sets — `idleMin`, `cooldownMin`,
`giveUpAfter`, `ctxCeilingPct`, `planStaleMin`. This one sets itself, per agent, off a population
it collects. If that is wrong, the honest alternative is one more configured number beside the
others, and §§2–7 collapse into a single `when` clause.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-102?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

<ontology label="An agent working with no run is asked, and the line that asks is learned" scope="project:autobot" at="1798393000000">

<uses ref="concept:system:rfc" relationship="what this document is — a mechanism argued before the code, which is why it exists at all: the thing arrived as one reminder and converged into an adaptive per-agent loop while being planned"/>
<uses ref="concept:system:run" relationship="the subject on both sides — the thing whose absence is being detected, and the thing whose closed instances are the free population the line is derived from"/>
<uses ref="concept:system:press" relationship="the verdict here decides one question the body cannot: whether a knob in this system may set itself, when every other one is a number he sets"/>

</ontology>
