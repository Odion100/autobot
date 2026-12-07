# G-58 — a hook cannot say "in my own project"

::gap{id=G-58 by=work-manager subscribe=work-manager}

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

## What has to become true

::::claim[one hook, carried by several agents, can hold a condition about the carrying agent's own project — so a fleet-wide per-project obligation is armed once, reaches each carrier only for their own work, and does not need editing when a project is added]{id=c-one-hook-can-mean-my-own-project}

:::cmd
python3 -c "import json,re,glob,os;p=set(json.load(open(os.path.expanduser('~/.autobot/projects.json'))));n=set();[n.update(re.findall(r'\"([A-Za-z0-9_-]+)\"',(re.search(r'\"project\":\s*(\{[^}]*\}|\"[^\"]*\")',open(f).read()) or type('x',(),{'group':lambda s,i:''})()).group(1))) for f in glob.glob(os.path.expanduser('~/.autobot/hooks/*.md'))];print('projects named literally in hook whens:',sorted(n&p),'| of',len(p),'projects')"
:::
::::
