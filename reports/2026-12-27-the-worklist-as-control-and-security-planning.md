# The worklist as a method of control — and as security

<report id="worklist-as-control-planning" as="planning" retain="30d" by="systemview-test"/>

<glance>
- **agent** — systemview-test
- **run** — `skill:planning`
- **subject** — requiring agents to run on the worklist: as a control surface, and as a security boundary
- **outcome** — NOT KNOWN YET. It commits to mechanism, so it is probably an RFC; too early to declare
- **landed** — the two purposes are separate mechanisms, not one feature with a dial
- **still open** — what the threshold is · what carries authority · what happens on a hit
- **live** — nothing built; this is the conversation
</glance>

<decisions/>

Filed into autobot because the worklist lives here. Opened mid-conversation, early on purpose: the
thinking is his and it is still moving.

**THIS IS THE ENFORCEMENT HALF OF STELLAR OS'S TWO-CHANNEL FINDING** —
<file project="systemview-test">reports/2026-12-23-nodes-the-connected-harness.md</file>, the
permanent document, §"VISITING IS TWO CHANNELS". That document separates **acting** on another node
from **talking** to it, and reports that the acting seam is already open: a remote node's tools
reach an agent through a definition entry with no harness change. Read as a security statement, no
harness change means no harness check — so the split it names is currently a description and not a
boundary. Everything below is about making it one, and the scope of what gets gated is drawn
straight off that finding: talking is free, acting is credentialed.

## Where this came from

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

## What exists today, measured rather than assumed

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

<decision label="A self-signed run is not a gate" id="d-a-self-signed-run-is-not-a-gate" owner="systemview-test" state="decided" chose="authority must come from outside the agent, as `managers` already does" over="let the run itself be the credential">

**The load-bearing constraint, and it is easy to miss**: the agent is the thing that opens the
worklist. If a tricked agent can open its own run and that run authorizes the act, the gate is
self-signed and the security half buys nothing — it just adds a step to the trick.

**So the credential cannot be "a run exists."** It has to be something the agent cannot write about
itself. `managers` is the existing proof that this shape works here: a list in settings, read by
the verb, refusing by name. `correction:` is the matching precedent on the source side — a value
written by the system when work is handed over, which an agent may not choose for itself.

**What follows, concretely:** a security-bearing run needs its AUTHORIZER on it, not only its kind.
`assignment:` says what kind of work this is. It does not say who authorized it, and today nothing
does.

</decision>

## What is still open

**What the hygiene threshold actually measures.** It should be principled rather than a number
pulled out of the air, and the run's own definition offers one: a run exists so work survives past
the sentence that started it. By that reading, work that **outlives the turn it started in** is
work that owes a run — and a one-turn button change owes nothing, which is exactly the case he said
must stay free. Other candidates worth weighing: writes since the last run closed, a second commit
with no run open, edits touching more than N files.

**What the security scope is** — which calls are gated. Not a threshold; a list.

**What happens on a hit, and who it reaches.** Detection is not the hard part: the system can
already see a session working and already knows whether a sourced run is open. Refuse? Nudge? Tell
a manager? Different answers for the two mechanisms.

**The coupling risk, named so it is not discovered later:** if the run becomes a security token,
the chase machinery and the authorization machinery share a structure, and a bug in the nudge
becomes a vulnerability. Worth deciding whether the credential rides the run or sits beside it.

<ontology label="The worklist as control and security" scope="project:autobot" at="1798390700000">

<uses ref="concept:system:run" relationship="the thing being asked to carry a second job — today it is provenance and a chase, and the question is whether it can also be a credential without the two corrupting each other"/>
<uses ref="concept:system:report" relationship="what this document is — a planning conversation, 30d, opened mid-thought because the thinking is still moving. It is also the enforcement half of the permanent Stellar OS report's two-channel finding, which is where its scope comes from"/>

</ontology>
