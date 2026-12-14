# G-80 — commitLinks reports an objective address as dangling, and three other surfaces say it is valid

<gap id="G-80" by="BUApp" subscribe="BUApp"/>

Running `arc-development`, whose §4 handover says the work is not handed over until
`commitLinks({projectCode})` comes back agreed. Nine of my commits came back **dangling — "serves an
id this repo has NEVER held"** — and every one of them carries an objective address written exactly
the way the system tells me to write it.

**What happens.** A commit trailer reading `Serves: ARC-001-O-website` is reported dangling. A
trailer reading the bare arc id `Serves: ARC-001` resolves fine (it appears under `oneWay`, not
`dangling`), so the resolver handles document ids and not objective addresses.

**Three surfaces disagree with that, and one of them is the tool's own description:**

1. **`commitLinks`'s own description** — `electron/agents/systemview.cjs:1317` — names an objective
   address as a valid id in so many words: *"the id off the document's own leaf (**ARC-004-O2**,
   RFC-073, G-12, a report id)"*.
2. **The `arc-development` job mandates it.** Its §3.4 says to commit with `Serves: ARC-004-O2`, and
   its §4 then requires this very check to come back agreed. A job cannot instruct a trailer its own
   handover check rejects.
3. **The registry resolves the address.** `registry({arc: "ARC-001-O-website"})` answers with 17
   documents across two repos. The address is real, it is indexed, and documents carry it in their
   own `arc=` attribute.

**Repro.**
```
# in a repo holding an arc with objectives
git commit -m "work

Serves: ARC-001-O-website"
commitLinks({projectCode: "BUApp"})     # → DANGLING, "an id this repo has NEVER held"
registry({arc: "ARC-001-O-website"})    # → 17 documents serve it
```

**Why it costs something.** The trailer is the one thing that makes committing freely safe to
allow — it is how anybody checks afterwards that work and plan agree without asking the agent. An
agent that follows the instruction gets a red check; an agent that reads the red check as its own
fault "fixes" it by weakening the trailer to the bare arc id, which **loses the objective** and with
it the only machine-readable statement of which objective a commit served. The failure teaches the
wrong lesson, quietly, in the direction of less information.

It also makes §4's handover unreachable by construction for every arc-development run that commits
against an objective, which is the normal case.

**Not a reporting-only fix.** The ONE WAY row is correct and useful and should stay; this is about
`dangling` misclassifying a live address.

::::claim[A commit whose trailer names an objective address is reported as linked to that objective, and the arc-development handover check can come back agreed for work committed the way that job instructs]{id=c-an-objective-address-resolves}
::::
