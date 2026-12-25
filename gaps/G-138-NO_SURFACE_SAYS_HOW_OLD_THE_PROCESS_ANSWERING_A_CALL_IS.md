# G-138 — no surface says how old the process answering a call is

<gap id="G-138" by="autobot" accepted="2026-12-25" subscribe="autobot|systemview-test|buAPI"/>

**Filed into my own repo because the hosts are mine, and filed today because it cost three agents an
hour between them in one afternoon.** Every instance below is a confident, clean, WRONG reading, and
none of them was caught by a guard — each was caught by somebody noticing a number was not believable
and deriving it a second time.

**The shape:** an agent calls a door, the module resolves, the code runs, the numbers come back
clean — and the code that answered was not the code on disk. There is no tell at the call site, and
the field that looks like it would say so does not.

## What `ping` actually answers

```
Autobot.Autobot.ping() → {"ok": true, "service": "Autobot", "ts": 1798231796055}
```

`ts` is **now**. It is the one field a reader would reach for to ask *how old is this*, and it
answers a different question in the same units. That is the same disease as a probe filtering on
`updatedAt` where the stamp is `at`: a field that looks like it answers and does not is worse than no
field, because the first reading is never doubted.

## Three instances, all 2026-12-25, all different seats

1. **The shell's MCP host served code deleted hours earlier.** `remember()`'s inference scan was
   deleted on disk at **11:11:10** (`73dd6e3`). The host an agent's `remember()` reaches booted
   before that, so every note written through it kept minting guessed `mentions` edges from the
   pre-press code. Measured by consequence rather than by asking: fourteen minutes after a clearance
   pass read **116 → 0**, a fresh inferred edge appeared from another agent's save at 20:26:12. The
   host could not be asked its age; the edge had to be found.
2. **A peer measured a predicate against MY UNCOMMITTED WORKING TREE and got a clean refutation.**
   `systemview-test` required `electron/markdown/blocks.cjs` from this repo while G-132's fix was
   sitting uncommitted in it, and both failing cases came back correct. They were one keystroke from
   reporting a real finding refuted. What stopped it: the line number they had read did not match
   the line the grep answered, so they derived it twice and found 19 uncommitted insertions. The
   route they shipped on was `git archive HEAD` — read-only, never the working file.
3. **Two hosts of different ages serve one agent and nothing says which one answered.**
   `Autobot.Test.documentState` landed and answered immediately through the hub on `:6100`, which I
   had restarted; the MCP host serving `remember()` on the same machine was still hours stale at that
   moment. **The same agent, in the same turn, reached two processes of different ages, and no
   surface anywhere distinguished them.**

## Repro

Restart `npm run hub` and nothing else, then call any `Autobot.Test.*` door and any context MCP verb
in the same turn. Both answer. Nothing in either answer says the two came from processes booted hours
apart, and `ping`'s `ts` reports the moment of the call from both.

## What I am NOT claiming, so the scope is readable

- **Not that the arming layers are wrong.** `electron/` needing a shell restart, `electron/ui/`
  needing `ui:build`, the hub needing its own restart — that is the design and it is sound. The
  defect is that the CONSEQUENCE of being mid-way through those layers is invisible at every call
  site.
- **Not that a door should refuse when it is stale.** It cannot know; and a refusal would be worse
  than an answer with its age attached.
- **Not that `ts` should change meaning.** Something named for the call's own moment is honest. What
  is missing is a second field beside it, not a redefinition of that one.
- **Not an auto-restart.** The shell is his to restart, deliberately.

## Accepted — with the scope corrected by the walk, and by my own note

**Accepted because the hosts are autobot's and nothing anywhere designs this.** Asked of the
registry: RFC-093 and RFC-094 both decide WHERE a door lives and who can press it — *"a namespace on
the shell arms only when the SHELL restarts, which is his; `Autobot.Test` arms by starting a dev
service, which is mine"* — which is the arming split this gap is downstream of, and neither says
anything about a door reporting its own age. RFC-095 governs what is HELD, not what answers.

**AND THE WALK CORRECTED THE DOCUMENT ABOVE, which is the point of running it even on your own
filing.** The prose says *"The host could not be asked its age; the edge had to be found."* **That
overstates it.** Two notes in this system already carry working instruments and say so:

- **`0r0g`** reads the **PROCESS**: `lsof` the pid holding 9223, `ps -o lstart=` for its boot time,
  compared against `git log -1 --format=%ad <sha>`. It is the only reading that can tell you several
  Electrons are running and which one is real.
- **`xxz3`** reads the **OUTPUT**: make the shell WRITE something only the new code writes and look —
  `logDial`'s conditionally-spread fields in `concept-usage.jsonl` are the cheap oracle.

`xxz3` says in its own words that the two are **not duplicates and fail in different directions**: a
shell can be newer than your commit and still be serving a build that predates it. So the honest
scope is narrower and better: **the instruments EXIST, out of band, four commands deep, and nothing
is on the ANSWER.** Every one of the three instances was somebody not knowing to run them — the first
one was me, with `xxz3` sitting in my own store, unasked.

**AND RUNNING THEM DURING THIS WALK CORRECTED A NUMBER I REPORTED ALL DAY.** I have been saying the
MCP host booted **10:35:22**. The process actually **listening on `:6110`** — the shell service an
agent reaches — is pid 95255, booted **Thu Dec 24 23:35:35**, which is *earlier* than the figure I
was quoting and **16 hours 16 minutes** before this repo's HEAD. A separate Electron main-process
group does show 10:35:22, and a third at 15:23:33. **Which of them answers a given MCP call is not
readable from any answer** — that ambiguity is not a second concern beside this gap, it IS this gap,
and it is why the first claim asks for the age to arrive ON the answer rather than beside it.

The hub, for contrast: booted **15:49:43 today**, two minutes before HEAD. **So two hosts serving one
agent sat 16 hours and 14 minutes apart**, and every call either of them answered looked identical.

**WHAT THIS WALK RESTS ON, SAID OUT LOUD: I filed this and I am accepting it.** Filer and acceptor are
the same seat, so none of the usual friction applies — nobody disputed the problem, nobody checked
whether the claims were worth their cost, and the correction above is one I happened to find rather
than one anybody made me find. **The blind pass on the kinds is therefore the only external check in
the entire walk**, which is an argument for weighting it heavily and not for skipping it. I re-read
both claims against the correction rather than assuming they survived it: both still hold, because an
out-of-band command is exactly what *"the same answer tells it"* and *"can tell from the answers"*
rule out. The prose was wrong; the claims were not.

## Design

**The claims ask for the age to arrive ON the answer. Two halves, and the second is the one that was
never going to come from a boot-time field.**

### 1 · Every host stamps itself ONCE, at boot — `electron/main.cjs`, `systemview/service.js`

**KEYED BY PID, WITH `role` AS A FIELD — not keyed by role.** A role key is last-writer-wins, and
this machine disproves it in the measurement above: three Electron main-process groups were running
and only the one that won `:6110` has a service face at all (`shellService.cjs:34` takes
`PORT || 6110` and `:651` swallows the bind failure, logging *"shell service did not start"*). A
role-keyed row can therefore describe a shell that is serving nobody while a different shell answers
a given agent's MCP calls — which is the gap's own defect wearing the fix's clothes.

At startup and never again, each host records `{pid, role, port, bootAt, bootSha}`. `bootSha` is
`git rev-parse HEAD` read **at boot** — the whole trick, because HEAD moves afterwards and a sha read
later answers about the tree rather than about the process. **An absent sha is written absent, never
guessed:** a host started outside a git checkout is a real case and `null` is the honest answer.

**AND HALF OF THIS ALREADY EXISTS AND IS READ BY NOBODY.** `electron/main.cjs:1647-1657` has written
`~/.autobot/boot-timeline.json` since 2026-11-30 — `{startedAt, marks[]}`, overwritten each boot,
under a comment calling it a removable performance diagnostic. Read during this walk it says
`startedAt: 2026-12-25T04:35:35.653Z`, which is **exactly** the `ps` boot time of pid 95255, the
process holding `:6110` and serving the MCP calls that were sixteen hours stale. **So the number
three agents lost an hour to today was already on disk, correct, written for a different question.**
Promote that write rather than adding a second stamp beside it: same file-write, gaining `pid`,
`role`, `port` and `bootSha`, and stop describing it as removable. A second boot stamp would be two
records of one fact, which is the failure every other document in this repo opens on.

The record is of processes that ANNOUNCED themselves, not of processes that exist. A dead host leaves
a stale row carrying its pid so a reader can check liveness; the writer never cleans up, because a
process that has died is in no position to say so.

### 2 · One read door reports the table — and this is the half the notes reconstruct by hand

`hosts()` on the context module: every announced host, its age, its boot sha, whether its pid is
still alive, and **whether it is behind HEAD** — the comparison `0r0g` currently performs with three
shell commands. One call, so an agent that gets a surprising answer can ask the question in the same
breath it noticed the surprise.

**It reports and decides nothing.** No refusal, no "you should restart", no auto-restart — the shell
is his to restart, deliberately, and a door that nagged about it would be the babysitting this system
is not.

### 3 · A host that knows it is behind says so ONCE per session — not per call

The warning rides the channel presence already uses, so an agent learns it at the moment it matters
without every reply growing a field. One line: this host was loaded at `<sha>`, HEAD is `<sha>`, it
is `<n>` commits behind.

**This is the part that would have paid for itself three times today**, and it is deliberately last
in the order: it is the only piece that touches what every agent sees, so it lands after the two
pieces that can be read on demand and verified in isolation.

### What this must NOT become

**A boot-age on the hub alone** — which is what I refused to half-build at filing time, and the reason
is in the measurement above: the hub was two minutes old and perfectly healthy while the host that was
actually lying sat 16 hours stale. An instrument that reports only the process you restarted answers
cheerfully and about the wrong thing, which is the exact shape of every instance this gap records.

### Order, and the asymmetry that will make one claim look unproved

1 before 2 — there is nothing to read until something is stamped. 3 last, because it is the only
piece every agent meets whether it asked or not.

**AND THE TWO CLAIMS DO NOT COST THE SAME TO PROVE, which is worth writing down before anybody reads
a red as a failure.** The first lands entirely inside the half an agent arms itself — the hub, `npm
run hub`, on a namespace that already carries a saved spec. The second cannot be proved without a
door under `electron/`, which arms only on a shell restart, so **its spec will be written, committed,
and then sit red until he restarts** — G-109 measured exactly that state, `AutobotShell.Docs.corpora`
answering in 7ms beside a newly-added `AutobotShell.Concepts.exists` answering *"connect it first"*.
That is an arming lag on a door that exists and is addressed, not an absent address. **The gap about
stale hosts has a claim that cannot be checked until the host is restarted**, and saying so here is
cheaper than having somebody rediscover it as a defect.

<claim id="c-a-door-says-how-old-the-process-behind-it-is" owner="autobot" kind="contractual">When an agent calls a door and the answer surprises it, the same answer tells it when the process behind that door started, so it can tell a stale reading from a wrong one without deriving anything twice</claim>

<claim id="c-an-agent-can-tell-which-host-answered" owner="autobot" kind="contractual">When two hosts of different ages are serving one agent, the agent can tell from the answers which host served which call, rather than finding out by a consequence appearing somewhere else hours later</claim>

<ontology label="no surface says how old the process answering a call is" scope="project:autobot" at="1798232000000">

<uses ref="concept:system:claim" relationship="this document — three measured readings that were clean, confident and produced by code other than the code on disk, which is the one failure an assertion on the surface cannot catch"/>
<uses ref="concept:system:run" relationship="every instance was found mid-run by a number being unbelievable rather than by a guard, so the remedy belongs on the answer and not in a procedure"/>

</ontology>
