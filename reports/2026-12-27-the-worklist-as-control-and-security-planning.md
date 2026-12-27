# The worklist checking an agent — leeway first, security parked

<report id="worklist-as-control-planning" as="planning" retain="permanent" by="systemview-test"/>

<glance>
- **agent** — systemview-test
- **run** — `skill:planning`
- **subject** — when the worklist should check an agent that is working with no open run. The security half is recorded and PARKED
- **outcome** — an RFC. His call at close: it grew while being planned, from one reminder into an adaptive per-agent algorithm, and that is a mechanism argued before the code
- **landed (live)** — REAL RUNS are the free population and the line is derived off their BOTTOM · the threshold is MEASURED rather than chosen · a derived band: silent below, asks inside, nudges above · the line is SUSPICIOUS and per-agent, rising on clean answers and dropping on a drought · a no counts only if a run follows · it fires at idle and asks TWO questions · the answer is recorded with the objective facts beside it, or it is only nagging · the nudge does NOT draft the run
- **landed (parked, security)** — two purposes two mechanisms · the system writes the row on contact · it encumbers rather than authorizes · so admission and tagging must be one act
- **still open** — nothing of his; the remaining calls are the builder's
- **live** — RFC-102 carries the decisions; this report keeps the argument that produced them
</glance>

<decisions/>

Filed into autobot because the worklist lives here.

**THE OUTCOME IS AN RFC — his call, made at close.** It arrived as the simplest possible question —
when should the worklist say something — and converged into a feedback loop with two opposing
pressures, two populations, a per-agent line and a derived band. A thing that grew that much while
being planned is a mechanism, and a mechanism gets argued before the code. The decisions below are
what the RFC is written FROM; this report stays as the argument behind them.

**THE LIVE QUESTION IS LEEWAY, AND THE SECURITY HALF IS PARKED.** His call: the security thinking
was ideas he wanted out of his head, not work being started — *right now we're not doing security*.
It is kept below because it is good and because parking is not deleting, but nothing in it is
being built, and the thing to settle is the simple one: how much work may an agent do before the
worklist says something.

**THIS IS THE ENFORCEMENT HALF OF STELLAR OS'S TWO-CHANNEL FINDING** —
<file project="systemview-test">reports/2026-12-23-nodes-the-connected-harness.md</file>, the
permanent document, §"VISITING IS TWO CHANNELS". That document separates **acting** on another node
from **talking** to it, and reports that the acting seam is already open: a remote node's tools
reach an agent through a definition entry with no harness change. Read as a security statement, no
harness change means no harness check — so the split it names is currently a description and not a
boundary. Everything below is about making it one, and the scope of what gets gated is drawn
straight off that finding: talking is free, acting is credentialed.

## The security half — PARKED, recorded, not being built

### Where this came from

Agents today open their own runs and the system chases them. The idea is that this is not only
bookkeeping — it is a **control surface**, and in some scenarios a **security boundary**: an agent
that cannot act without a legitimate run is an agent whose actions can be reasoned about.

His worked example: a **visitor agent** is allowed to talk to your agent, but your agent must not
act on anything the visitor says. The system already knows who a user is and how much access they
have. So even where the conversation is compromised — the agent talked into something — the ACT is
refused, because no legitimate run authorizes it.

And the explicit limit, in the same breath: **this must not be always-on.** Requiring a run for
every exchange makes the system annoying to talk to. Nobody should open a run because he said go
change a button.

## The leeway question — the one being settled

**What the reminder is for**, in his words: *hey bro, if you're putting in a certain amount of
work, you should do it on a run.* Not a refusal. A nudge, from a system that can see you working.

**And the bound that shapes it:** it must not fire on an errand. Nobody opens a run because he
said go change a button. A reminder that fires on every exchange is a reminder that gets ignored,
which is worse than no reminder at all because it also teaches the agent to ignore the next one.

<decision label="The threshold is MEASURED, not chosen" id="d-the-threshold-is-measured" owner="odion" state="decided" chose="count file changes, ask the agent at idle, and let the collected answers say where the line is" over="pick a default and tune it|turns-that-wrote, default 2">

**His move, and it retires the number I had picked.** I had landed turns-that-wrote with a default
of two, defended from the run's own definition — a principled guess, and still a guess. He does
not pick one: **count the files changed, ask, and collect the answers.** After a while the data
says which counts actually required a run and which were errands, and the threshold stops being
anybody's taste.

**That is this system's own doctrine applied to its own knob** — print the population, source it
from somewhere other than the counter, and never report a number you did not derive. A threshold
chosen at design time is the one measurement nobody ever goes back and takes.

**The cost is real and it is bounded by its own success.** Asking often is what collects the data,
so the early phase is deliberately noisy — and it ends, because the number it produces is what
turns the noise off. A nag with no end is a context leak; a nag that is gathering the evidence to
retire itself is an experiment.

**Files changed is the counter, because it is the cheapest honest signal** — `file.changed` already
fires on every write under the session's cwd. Whether commits are worth counting beside it is open;
his own read was that he was not sure both matter.

</decision>

<decision label="REAL RUNS are the free population, and the line comes from their BOTTOM" id="d-real-runs-are-the-population" owner="odion" state="decided" chose="learn mostly from completed real runs; interrogation becomes the small correction on top" over="learn only from interrogations">

**The data source nobody has to be nagged for.** Every run that actually happens is a sample of
what legitimately run-worthy work looks like — how many files it touched, how long it ran — and it
costs nothing to collect, because nobody was asked anything. The agent just worked.

**And it inverts what I had.** I was treating interrogation as the primary source, with real runs
unconsidered. Interrogation data is EXPENSIVE — a turn spent, and the answer comes from the agent
that skipped the run. Real-run data is FREE and unimpeachable: no question was put, so there was
nothing to shade. The free population should carry the weight; the asking becomes a small
correction on top of it. Which is also his point that the drought prevents nagging — the asking is
rare by construction, not by restraint.

**THE LINE IS THE BOTTOM OF REAL RUNS, NOT THEIR PEAK — his sentence, and it is the whole
calibration.** The peak says how big work gets; it says nothing about where work STARTS deserving a
run. The smallest legitimate runs are what sits against the boundary.

**But not the literal minimum, which is what he meant by "you can't really detect" it.** The low
tail is contaminated: a careful agent opens a run for a one-file change out of discipline, and that
is evidence about the AGENT, not evidence that one file deserves a run. A raw minimum collapses to
one and takes the line with it. So the number is DERIVED off that tail — a low percentile, not a
minimum — which is his *you don't treat the number as a real thing, you derive from it*.

**Each population answers a question the other cannot, which is why both stay.** Real runs show
where run-worthy work starts IN PRACTICE — plentiful, free, and blind to exactly one thing: work
that should have had a run and did not, because by definition it is not in the set. Interrogation
is the only probe into that invisible region. Cheap evidence for the common case, expensive
evidence for the case that matters.

**And the sampling point already exists as an event.** A run's size is only knowable when it
CLOSES, and `run.finished` and `run.abandoned` both fire with the run's identity on them. Nothing
has to be invented to take the measurement.

</decision>

<decision label="The line is SUSPICIOUS and personal — it rises on clean answers and drops on a drought" id="d-suspicious-and-personal" owner="odion" state="decided" chose="a per-agent line that raises when the agent keeps answering clean and lowers when it has not caught anything in a while" over="a fixed band with random sampling inside it">

**He described it in character and it is a complete feedback loop.** *Are you on a run? No. Okay,
cool — fifteen calls was inside a run for him, I am not going to bug him. Unless he passes that
number. He passed it. You on a run? Yes. Okay, I will be at eighteen.* And later: *damn, it has
been a while, I ain't caught him. I know my boy be skipping runs. Let me bring it down.*

**Two opposing pressures, which is what makes it an algorithm and not a threshold.** A clean answer
RAISES the line — I asked and wasted the question, so I will wait longer next time. A DROUGHT lowers
it — I have not caught anything in a long while, and the explanation is either that nothing is
happening or that I have stopped looking where it happens. Suspicion is the thing that goes down.

**And this is a better fix for the censoring than the random probe I had.** A probe fires on a
coin-flip for no reason; the drought fires BECAUSE nothing has been caught, which is exactly the
signal that the line has drifted above the behaviour. The probing is purposeful, and its rate is
governed by catch rate rather than by a constant somebody picks.

**The line is PERSONAL, and that is the part he said almost in passing** — *I know MY BOY be
skipping runs.* It is a per-agent number carrying what amounts to a reputation: an agent repeatedly
caught is watched closer; an agent always on a run is left alone. One system-wide number could
never do this, because the whole point is that agents differ.

**And his own drought rule is what stops the reputation locking in.** A per-agent line creates a
trust spiral — the agent that is never caught gets asked less, so it gets caught less, so it gets
asked even less. The drought breaks it from the other end: a long quiet period is itself the
trigger to go looking again, so trust decays rather than compounding.

**The floor is a real constraint, in his words:** *it is my job to catch you, but it is also my job
not to go down too low.* Annoyance is a budget being spent, and an algorithm allowed to drive its
line to zero in pursuit of a catch has stopped being a reminder.

</decision>

<decision label="Score the follow-through, not the answer" id="d-score-the-follow-through" owner="systemview-test" state="decided" chose="a NO counts as a catch only when the agent then opens a run" over="every no is a catch">

**Otherwise the loop drives the line to zero.** There are two different NOs: *no, and I should have
been* — a catch — and *no, and I did not need to be* — which means the line is too LOW and should
go up, not down. If every no scores as a catch, suspicion only ever increases and the thing nags
constantly.

**And the agent cannot be the judge of which one it is**, for the reason already recorded here: it
is the same agent that skipped the run, and *that was just an errand* is the answer that costs it
nothing.

**So read the ACTION rather than the claim.** Asked, answered no, and then opened a run — the agent
agreed, by doing it, and that is a catch nobody has to adjudicate. Answered no, kept working, and
the work ended with the turn — a clean no, and evidence the line sits too low. The follow-through
is free to observe and is much harder to game than a sentence.

</decision>

<decision label="A threshold censors its own data — so it is a BAND, and the band is where it asks" id="d-the-band-is-the-sampling-region" owner="odion" state="decided" chose="three zones — silent below, ASK inside the band, nudge without asking above — and the band is derived, never stored" over="one threshold that rises as the data comes in">

**His catch, and it would have broken the learning quietly.** A threshold censors its own sampling:
once it only asks at or above N, every observation it ever gets again is at or above N. The number
can ratchet UP and can never come back down, because it has stopped looking at the region that
would tell it to. It would have looked like convergence and been a blind spot widening.

**And he is right that what the data gives is a BOUNDARY with a fuzzy band around it, not an
average.** The answers plot "did this need a run" against how much changed, and somewhere they
flip from mostly-no to mostly-yes. An average over that is meaningless — half the inputs are on
the wrong side of the thing being measured.

**So the band is the SAMPLING REGION, and that solves both problems with one move.** Three zones:

| | what it does | why |
|---|---|---|
| **below the band** | silent | clearly an errand — his change-a-button case, free, by measurement rather than by rule |
| **inside the band** | ASKS | this is where the system genuinely does not know, so it is the only place an answer carries information |
| **above the band** | nudges, does not ask | the answer is known; asking would spend a turn to learn nothing |

**It concentrates the nagging exactly where the information is**, and it self-narrows: as answers
accumulate the band tightens, so the asking reduces on its own with nobody turning it off. Which is
his *maybe it does not need to settle* made precise — **it does not settle, it narrows.**

**And the band is DERIVED, never stored.** The same rule as every other number in this system: the
claims bar recounts, an arc's state folds from its objectives, nothing is typed by hand. A stored
threshold is a number that was true once; a derived one cannot disagree with the answers under it.

</decision>

<decision label="It fires at IDLE, and it asks two questions" id="d-fires-at-idle-asks-two" owner="odion" state="decided" chose="on idle, immediately after the agent quiets down: did you forget to open a run — and did you stop expecting to be woken" over="mid-turn on the write|at session end">

**The moment is the agent going quiet, not the agent writing.** `idle` already exists and is
described as the moment for work that should never compete with the human. A nudge that lands
mid-write interrupts the thing it is asking about; one that lands as the agent hands the turn back
arrives when the errand is over and the question is answerable.

**And there are TWO failures, not one** — his second case is the one nobody is catching today.
The first is the obvious one: you did work and never opened a run. The second is subtler — **you
were on a run, you finished a slice, and you stopped.** Nothing is dead, you are not dead, and you
are expecting to be woken for slice two. Nothing is going to wake you. That is the stop-for-review
failure, and an idle agent with unfinished work is exactly the shape that detects it.

**So the interrogation is two questions:** did you forget to open a run or call a skill — and are
you stopped in the middle of one, waiting for something that is not coming.

</decision>

<decision label="An interrogation whose answer is not recorded is just nagging" id="d-the-answer-is-the-product" owner="systemview-test" state="decided" chose="the answer lands as a record carrying the objective facts beside the agent's claim" over="the nudge asks and the agent simply acts on it">

**The whole value is in the collection, so the answer is the product** — not the agent opening a
run. If the reply evaporates, the threshold above can never be derived and the nag has no end
condition.

**And the agent answering is the agent that skipped the run**, which is the weakest possible
witness: *no, that was just an errand* is the answer that costs it nothing. So the record carries
the OBJECTIVE facts beside the claim — files changed, commits, turns, how long — and whoever reads
it later can see where agents said errand and were wrong. The claim alone would teach the
threshold the agents' own convenience.

</decision>

<decision label="The nudge says what it SAW; it does not draft the run" id="d-the-nudge-shows-its-evidence" owner="odion" state="decided" chose="the nudge names the turns and files it is reacting to, and the agent writes its own run" over="the nudge arrives with a drafted worklist">

**His objection, and it kills the drafted version on a fact rather than on taste:** the system
cannot draft a run. A run's items are INTENT — build the explainer row, fix the claims bar — and
all the system can see is which files moved. A list of touched files is not a worklist, and
dressing one up as a draft would hand the agent something it has to delete before it can write the
real thing. Worse than nothing.

**And the cost it was invented to solve was not real.** The argument was that opening a run is
expensive at the moment the nudge fires. It is one call. That was a cost inflated to justify a
feature.

**What survives, and it is much smaller:** the nudge SHOWS ITS EVIDENCE — you have written across
three turns since your last run closed, these files, these commits. Not a draft, no work handed
over. It is what makes the reminder checkable instead of nagging, and a human reading the row can
see the same thing.

</decision>

### What exists today, measured rather than assumed

**`source` is provenance, `owner` is ownership — orthogonal on purpose** (`worklist.cjs`): whose
plan is this, and where did these steps come from. Two questions, one structure.

**And `source` is free text.** `sourceOf = (v) => String(v || "").trim().slice(0, 60)`. Trimmed,
truncated at 60 characters, and otherwise unexamined. The four prefixes agents write — `job:`,
`skill:`, `lane:`, `assignment:` — are a convention the surfaces read, not a vocabulary anything
enforces.

**One authority check already exists, and it is the right shape.** `assign` is gated on a
`managers` list in the chaser's settings — config, outside the agent, refusing by name to anyone
not on it. `correction:` is the matching half: the one source written BY the system when work is
handed over, never chosen by the agent for a list of its own.

<decision label="Two purposes, two mechanisms" id="d-two-purposes-two-mechanisms" owner="odion" state="decided" chose="build them as separate things with separate triggers" over="one worklist check with a configurable strictness dial">

**He split them himself**: one scenario is security — *you cannot call anything without a legitimate
work run*. The other is hygiene — *hey bro, if you're putting in a certain amount of work, you
should do it on a run*.

**They fail in opposite directions, which is why one dial cannot serve both.** A security gate that
is wrong BLOCKS REAL WORK — the cost of a false positive is the system refusing its own agent. A
hygiene nudge that is wrong is NOISE — the cost is an eye-roll. Tuning a single threshold means
trading an eye-roll against a lockout on the same slider.

**And leeway belongs to exactly one of them.** "How much leeway before the worklist starts
checking" is the right question for hygiene and a vulnerability in security: configurable slack is
the thing an attacker aims at. The security half has no leeway — it has a SCOPE, which is a
different control. Some calls are gated; the gated ones are gated always.

</decision>

<decision label="The system writes the row on contact — the agent never opens it" id="d-written-on-contact-not-by-the-agent" owner="odion" state="decided" chose="the moment someone accesses you, the system puts a row on your worklist naming who" over="the agent opens a run and that run is the credential">

**This is his design and it answers the self-signed problem before it exists.** I had raised it as
the load-bearing hole — the agent opens its own worklist, so a tricked agent just opens a run and
the gate is self-signed. He had already anticipated it, from the other end: the agent does not open
this one. **Access is what writes it.** Somebody reaches you, and a row lands saying who you are
talking to. Nothing the agent does creates or removes it.

**`correction:` is the existing proof of exactly this shape** — the one source written BY the
system when work is handed over, which an agent may not choose for its own list. A visitor row is
the same move on a different trigger: contact rather than assignment.

**It is not work, and the word "worklist" is carrying it rather than describing it** — his own
caveat: *we are only calling it a worklist; it is not the typical worklist*. A run has meant work
in flight. This is a STANDING CONDITION on the session — true for as long as the visitor is there,
tracking no steps and completing nothing.

</decision>

<decision label="It ENCUMBERS, it does not authorize" id="d-encumbrance-not-credential" owner="systemview-test" state="decided" chose="the row restricts what the agent may do; with no row the agent is unrestricted" over="the row is a credential the agent must hold in order to act">

**I had this backwards and his sentence corrects it:** *when you try to act, that worklist is
preventing you.* Preventing. The row is not a permit that grants action — it is a TAG that takes
action away. The default is open; a visitor arriving ADDS a restriction.

**Which dissolves the leeway question for the security half entirely.** The earlier reading made
security a threshold problem — how much work before a run is required — and every threshold is
something an attacker aims at. Under the inversion there is no threshold, because the trigger is
not volume, it is an EVENT: somebody showed up. His constraint that this must not be annoying is
satisfied by construction rather than by tuning — an ordinary session has no visitor, carries no
row, and nothing is ever required of it. Leeway was only ever a hygiene question.

**And the row carries WHO, not what-was-authorized.** The question a gated call asks is not "who
sanctioned this work" but "who is in the room" — the system knows who the user is and how much
access they have, so the row names the counterparty and the rights follow from them.

</decision>

<decision label="An encumbrance fails OPEN, and admission must be the same act as tagging" id="d-fails-open" owner="systemview-test" state="decided" chose="writing the row and admitting the visitor are one operation, not two" over="write the row when a visitor connects">

**The one real cost of the inversion, said plainly because it is the half his design pays for.** A
credential model fails CLOSED — no credential, no action, so a failure to issue one is merely
inconvenient. An encumbrance model fails OPEN — no row, full rights. If the write fails, or a
visitor arrives through a path that does not write one, the agent is unrestricted and does not know
it. Silence looks identical to safety.

**So the write cannot be a step that happens after admission.** It has to be the same operation: a
visitor is not connected until the row exists, and losing the row disconnects them. Two separate
acts can disagree; one cannot. This is cheap to decide now and very hard to retrofit, which is why
it is landed here rather than left to the build.

</decision>

## The work

<tasks label="The work">
<group label="The one missing piece">
<task at="1798392000000">Stamp an ambient field saying whether the session is on a run — `openRun`, absent when there is none. It is the only thing the hook vocabulary lacks, and with it the whole feature is one hook</task>
</group>
<group label="The loop">
<task at="1798392000000" from="d-real-runs-are-the-population">Record every closed run's size off `run.finished` and `run.abandoned` — the free population</task>
<task at="1798392000000" from="d-suspicious-and-personal">Derive the per-agent line off the low tail of that population; raise on a clean answer, drop on a drought, floor it</task>
<task at="1798392000000" from="d-fires-at-idle-asks-two">The hook: on `idle`, inside the band, ask the two questions</task>
<task at="1798392000000" from="d-the-answer-is-the-product">Record the answer, the follow-through, and the objective facts together</task>
</group>
</tasks>

## What is still open

**Nothing of his.** Everything this conversation raised is either decided above, parked with the
security half, or a builder's call that does not need him — the percentile the line is derived at,
and how the band's arithmetic is written. Those get made while building and recorded where they can
be walked back, which is what a decision block is for.

The four things that read as open an hour ago, and why none of them were:

- **Commits counted beside file changes** — decided: record both. They measure different things and
  the band derives either way, so choosing now buys nothing.
- **Whether the nudge escalates** — decided: it does not. A reminder that escalates has become the
  gate, and the gate is the parked security half. Keeping them apart is the first decision in this
  document.
- **What happens on a hit** — already answered for the live half: it asks, and the answer is
  recorded. The other answers belonged to security.
- **The security scope, and the coupling risk** — not open, PARKED. Different word, and the
  difference matters: parked means recorded and not being worked, not awaiting anybody.

<ontology label="The worklist as control and security" scope="project:autobot" at="1798390700000">

<uses ref="concept:system:run" relationship="the thing being asked to carry a second job — today it is provenance and a chase, and the question is whether it can also be a credential without the two corrupting each other"/>
<uses ref="concept:system:report" relationship="what this document is — a planning conversation, 30d, opened mid-thought because the thinking is still moving. It is also the enforcement half of the permanent Stellar OS report's two-channel finding, which is where its scope comes from"/>

</ontology>
