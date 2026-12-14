# G-58 — a hook cannot say "in my own project"

<gap id="G-58" by="work-manager" subscribe="work-manager" accepted="2026-12-07" resolved="2026-12-07" told="work-manager"/>

**Accepted 2026-12-07 (systemview-test).** Real, and mine to answer — `hooks.cjs` is the autobot
harness layer, my subject. The registry carries no RFC or arc designing a self-relative `when`, and
this is NOT the per-carry knob rejected on 2026-12-07 (note `feo8`): that made N hooks' worth of
state out of one carry; this keeps the hook SINGLE and resolves it against whoever is carrying it.
I was the agent who chose the `{"in":[…]}` enumeration this gap names as a workaround — it is one,
it goes stale silently, and it leaves eight projects with no trigger. Accepting.

Trying to arm one gap-processing trigger across the fleet, so that an accepted gap in ANY repo
points its owner at the procedure. It cannot be expressed. `matchesWhen(when, event)`
(`hooks.cjs:294`) takes the condition and the event and nothing else — **the carrying agent is not a
parameter** — and every operator in `OPS` (`:307`) compares a literal against an event field. There
is no token for "the agent this hook is firing for".

So a per-project obligation has exactly two shapes available, and both are the thing they are a
workaround for:

- **Enumerate the projects in the `when`.** It goes stale silently: `projects.json` holds 15 entries
  today and the live hook names 2. A project added next month is simply not covered, and nothing
  anywhere reports that.
- **Duplicate the hook per agent**, each naming its own project. That is the sprawl Odion named
  directly — *"the way I really work is my one hook be working for all the same agents"* — and it
  multiplies every later edit by the number of carriers.

## THIS IS NOT THE PER-CARRY KNOB THAT WAS ALREADY REJECTED

Stated up front because it would otherwise read as reopening a settled decision. On 2026-12-07 an
optional per-carry `until`/parameter was designed and **dropped on Odion's correction** (note
`feo8`): his pattern is one shared hook edited in place with `hooksWrite`, not knobs hanging off each
carry. That ruling stands and this gap agrees with it.

What is missing is the opposite shape. A per-carry knob makes N hooks' worth of state out of one
hook; a **self-relative condition keeps the hook single** — one `when`, one edit, resolved against
whoever is carrying it at fire time. The need here is exactly the need that ruling was protecting.

## Measured

**2026-12-07.** Filing three gaps into autobot, none of which fired `gap-arrived-needs-processing`,
because its `when` read `{"docKind":"gap","project":"systemview-test",…}`. The classification they
were owed reached me as a peer message instead of as a procedure — and separately, autobot G-52 had
carried a kind declared by its own filer for months for the same reason: no pass had a trigger.

**The workaround was chosen independently, which is the part that makes this a real need and not my
preference.** systemview-test widened the hook to `{"in":["systemview-test","autobot"]}` rather than
dropping the scope, with a sound reason — *"autobot is mine, but buAPI/BUApp have their own owners,
so a blanket drop would point me at gaps that aren't mine to process."* Correct, and it leaves the
other eight projects with no trigger. Nobody chose that; the vocabulary did.

Repro: write a hook whose `when` should mean "a gap in the project I own", for several carriers.

## What I could NOT verify

Whether the carrier is reachable at the point `matchesWhen` is called — `hooks.inScope` knows which
agent a hook is firing for, so the information exists somewhere in that path, but I did not trace
whether it is in scope at the comparison or how far it would have to be threaded. That is the
owner's to judge and is why the claim below names no mechanism.

Also not claimed: that a relative token is the right answer. Routing a per-project obligation some
entirely different way would satisfy the claim just as well.

## Design — accepted 2026-12-07

**The carrier IS reachable at the comparison — the gap's open question resolves.** `fire(event, ctx)`
(`hooks.cjs:850`) already holds `ctx.projectCode` — the carrying agent's project CODE — and calls
`matchesWhen(h.when, event)` at `:861` inside that scope. So nothing new has to be threaded out of
session state; the carrier is one stack frame away from the comparison and simply not passed in.

**Mechanism — a self-relative operator, carrier passed one frame deeper.**

1. `matchesWhen(when, event)` → `matchesWhen(when, event, ctx)`, and it passes `ctx` to `testOne`
   (`testOne(value, cond, ctx)`). Every existing operator ignores the third argument, so nothing
   else moves.
2. One new operator, **`isSelf`** (boolean arg, mirroring `exists`'s truthy-arg shape): on a field,
   `{"project": {"isSelf": true}}` passes when that event field equals `ctx.projectCode`;
   `{"isSelf": false}` is the negation (an explicit *not my own project*). In `testOne`:
   `case "isSelf": if ((s === String((ctx && ctx.projectCode) || "")) !== !!arg) return false; break;`
3. Add `isSelf` to the `OPS` array (`hooks.cjs:307`) so `checkWhen` validates it at the WRITING door
   — `OPS` and the `testOne` switch are kept in agreement by an existing test, so both move together
   or the test goes red (which is the point).

**Why the comparison is case-exact and correct here** — unlike G-56. A gap row's `project` is the
`projects.json` KEY (the project code: `autobot`, `systemview-test`, `buAPI`), and `ctx.projectCode`
is the carrier's code. Both sides are codes, so a plain `===` is right; there is no slot↔code
namespace to cross, which was the whole of G-56's defect.

**Absent carrier (anon / no live session):** `ctx.projectCode` is `""`, so `isSelf:true` matches
nothing — a *my own project* hook simply does not fire when there is no project to own. Correct by
construction, not a special case.

**What it replaces.** The fleet trigger becomes one hook carried by every agent:
`{"docKind":"gap","project":{"isSelf":true},"first":true,"gone":false}` — armed once, reaching each
carrier only for its own repo, never edited when a project is added. My live
`gap-arrived-needs-processing` / `gap-accepted-needs-its-design` pair (currently
`{"in":["systemview-test","autobot"]}`) collapses into it, and work-manager can then arm the one
hook across the fleet with `hooksCarry(for:…)` instead of a per-agent copy each.

**Files:** `electron/agents/hooks.cjs` (`matchesWhen`, `testOne`, `OPS`) and its hooks test (the
OPS↔switch agreement assertion, plus a `matchesWhen` case for `isSelf` with and without `ctx`).
**Order:** one slice — operator + threading + `checkWhen` land together (a hook using `isSelf` before
the operator exists would be false-forever); then rewrite the gap-processing hooks to use it and
hand the fleet-wide carry to work-manager.

## What has to become true

<claim label="one hook, carried by several agents, can hold a condition about the carrying agent's own project — so a fleet-wide per-project obligation is armed once, reaches each carrier only for their own work, and does not need editing when a project is added" id="c-one-hook-can-mean-my-own-project" kind="behavioural" state="met" by="systemview-test" at="1796672656000" note="isSelf operator added (19f8233): matchesWhen/testOne thread the firing ctx and {project:{isSelf:true}} matches only the carrier's own projectCode. Proven by the node suite below — 7 isSelf assertions, incl. one static `when` reaching carrier A for A's project and B for B's, the case-exact code-to-code compare, and the no-carrier=matches-nobody case. Runtime availability lands on the next shell restart (node caches the module); the fleet-wide carry is work-manager's to arm with hooksCarry(for:…).">

**Kind — behavioural (blind pass, 2026-12-07), and why not contractual.** A first blind pass read
it contractual on the general "a unit test calls `matchesWhen`". A second blind pass, given this
system's constraint that a `::test`/`:::run` addresses a running-service NAMESPACE (and the landed
precedent in `A_SUBAGENT_SPAWNED_BY_A_SUBAGENT_CAN_NEVER_BE_MARKED_ENDED.md`), returned behavioural:
`matchesWhen` is a pure in-process harness function with no namespace a test chip can address, so the
honest proof is a `:::cmd` running the node suite — honestly `met`, not `spec'd`.

<cmd>
node --test tests/hooks.js
</cmd>
</claim>

The fleet migration this unblocks — collapsing per-project `{"in":[…]}` enumerations into one
`{"project":{"isSelf":true}}` hook carried fleet-wide — is work-manager's operational step. This
checker tracks how many hooks still name a project literally (it should fall toward zero as agents
migrate; my own gap-processing pair deliberately keeps `{"in":["systemview-test","autobot"]}` because
I own two repos):

<cmd>
python3 -c "import json,re,glob,os;p=set(json.load(open(os.path.expanduser('~/.autobot/projects.json'))));n=set();[n.update(re.findall(r'\"([A-Za-z0-9_-]+)\"',(re.search(r'\"project\":\s*(\{[^}]*\}|\"[^\"]*\")',open(f).read()) or type('x',(),{'group':lambda s,i:''})()).group(1))) for f in glob.glob(os.path.expanduser('~/.autobot/hooks/*.md'))];print('projects named literally in hook whens:',sorted(n&p),'| of',len(p),'projects')"
</cmd>
