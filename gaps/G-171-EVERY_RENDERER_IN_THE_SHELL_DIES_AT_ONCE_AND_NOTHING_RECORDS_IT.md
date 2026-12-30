# G-171 — every renderer in the shell dies at once, and nothing recorded it — RESOLVED: an agent's `pkill -f "remote-debugging-port=9"`

<gap id="G-171" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29" resolved="2026-12-29" told="systemview-test"/>

**He reported it from the outside, twice in one night, 2026-12-29:** the window went *"completely
blank, black"* — once on waking and once about an hour after a restart — and only a restart brought
it back. Nothing on this machine had recorded either occurrence.

## What was measured, live, while it was happening

The third occurrence was caught in flight at **03:27 EST** rather than described afterwards. From the
BROWSER endpoint, which answers even when no renderer does:

```
SystemInfo.getProcessInfo  →  { browser: 1, GPU: 1, NetworkService: 1, AudioService: 1 }
Target.getTargets          →  7 page targets, EVERY ONE attached: false
```

**Zero renderer processes.** The browser kept all seven target entries; nothing was behind any of
them. Six independent readings agree:

| reading | result | what it rules out |
|---|---|---|
| process census from the browser | **0 renderers** | — this IS the finding |
| every CDP domain on the page target | `Runtime.enable`, `Performance.enable`, `Page.enable`, three `Runtime.evaluate` — all TIMED OUT at 15s, none *errored* | a responsive page; a timeout with no error is nothing-to-answer |
| CPU, all processes | 0.0% except the browser main at ~10% | a main thread pegged in JS — nothing was running |
| GPU process | alive | a GPU crash cascade |
| macOS unified log, 2h, **re-taken 03:50 with a working instrument** | 8,597 `jetsam` lines, and every one naming Electron reads *"is not RunningBoard jetsam managed"* / *"Ignoring jetsam update because this process is not memory-managed"*. No kill line, for Electron or anything else | the OS killing them for memory — ruled out on a POSITIVE reading now, not an absence |
| DiagnosticReports + Crashpad | no report, no dump, **no Crashpad directory has ever existed** | — see the second defect below |

**The chrome's renderer died with them**, which is why his words were *"this ENTIRE window was
black"* rather than one tab: the tab strip and every control are drawn by a renderer too.

## The corpse was read a second time, 03:50 — and the first reading's instrument was DEAD

The shell was still dead twenty minutes later, which made it a specimen a restart would destroy. Two
things came out of reading it again, and the first one is a correction to this document rather than
a finding about the window.

**THE UNIFIED-LOG ROW ABOVE WAS TAKEN WITH A COMMAND THAT NEVER RAN.** In this shell `log` resolves
to a shell function, not `/usr/bin/log`: `log show --last 5m` answers `(eval):log:4: too many
arguments` on **stdout**, so a pipeline into `grep` or `wc` swallows it and the result reads as a
clean empty set. The same query through `/usr/bin/log` returns 87,733 lines for five minutes. So the
original row — *"no jetsam, no memorystatus"* — asserted an ABSENCE produced by a dead instrument,
in a document that had already been accepted. **Re-taken properly, the conclusion survives**, and on
better evidence: Electron appears in 8,597 jetsam lines, every one of them saying it is explicitly
not memory-managed, and there is no kill line anywhere in the window. That is luck, not vindication —
the reading was void when it was written and nobody could have known from reading this file.

**Then the two untested hypotheses, both pursued and both killed by a population check:**

| lead | why it looked live | what killed it |
|---|---|---|
| **a sandbox denial** | the kernel logs `ASP: Unable to apply provenance sandbox` against autobot's Electron binary — **161,779 times in two hours** | the rate is FLAT through 03:27 (≈1,040/min from 03:11 to 03:52), it continues now with zero renderers alive, the process count is pinned at 929 across three samples, and the "PIDs" it names (35681–37082) overlap live unrelated processes *including the shell taking the reading*. Continuous, pre-existing, unlinked to the event |
| **a logout / app-lifecycle teardown** | `loginwindow` ran `saveLogoutPersistentState:finalSnapshot:` and `appShouldBeRelaunched: checking app: Electron` at **03:27:36**, inside the minute the renderers died | `appShouldBeRelaunched` for Electron fires **24 times in two hours**, every few minutes. 03:27:36 is one of a routine series |

**One measurement recorded without a theory attached:** `sysctl vm.swapusage` reads
`total = 0.00M used = 0.00M` — this machine has no swap file at all. Stated because it is true and
cheap to re-check, not because anything here connects it to the deaths.

Nothing in this pass names the cause. What it changed is that one of the six original readings is
now honest, and two of the three untested hypotheses are tested and dead — leaving a crash whose
dump never existed, which is exactly what the reporter commit addresses.

## Two defects, and they answer different questions

**1 · THE EVENT WAS INVISIBLE — fixed.** `main.cjs` listened on a tab's `webContents` for `focus`,
`did-finish-load` and `did-fail-load`, and for neither `render-process-gone` nor `unresponsive`. The
tell that this was an oversight rather than a decision: `split-shots.cjs` and `home-shots.cjs`, two
throwaway probe scripts in this same repo, both listen for `render-process-gone`. The pattern was
known here and never reached the shell. Now wired on both the tab views and the chrome, emitting one
`page.crashed` event carrying Electron's own reason verbatim.

**2 · THE CAUSE LEAVES NO ARTIFACT — fixed, and this is the one that still owes an answer.**
`crashReporter` appeared nowhere in the shell, so a renderer crash wrote no dump by configuration.
That is why the cause is unknown *even with the dead shell in front of me*: the handler reports THAT
a renderer died and names Electron's reason code; only a dump carries the stack. Started now with
`uploadToServer: false` and an empty `submitURL` — dumps stay on this machine.

## THE CAUSE — named 2026-12-29, on the instrumentation's first live catch

**An agent's cleanup command: `pkill -f "remote-debugging-port=9"`.** The buapp session ran it twice
today to kill its own headless Chrome (CDP port 9371), and the pattern also matches **9223** — the
shell's own CDP port. Both occurrences, agent transcript against shell log:

```
14:24:35.274Z  buapp Bash: pkill -f "remote-debugging-port=9"; … check-section-heads
14:24:35.385Z  page.crashed THE SHELL CHROME — renderer killed
14:24:35.466Z  page.crashed tab 5 (his Cloudflare account tab) — renderer killed
14:24:35.505Z  page.crashed tab 3 (SystemView) — renderer killed     ← 4 renderers in 120ms

14:28:10.271Z  buapp Bash: pkill -f "remote-debugging-port=9"; … ab-look.mjs
14:28:10.371Z  page.crashed THE SHELL CHROME — renderer killed
14:28:10.416Z  page.crashed tab 3 (SystemView) — renderer killed     ← 2 renderers in 145ms
```

**The mechanism, verified on the live shell rather than inferred — and it explains every signature
this gap recorded:**

- The shell's MAIN process sets the CDP port via `appendSwitch`, so the flag is **not on main's
  argv** — main never matches the pattern and **survives**. Verified: `ps` on the live main shows 0
  mentions.
- Chromium **propagates the switch to every helper**, so every renderer carries
  `--remote-debugging-port=9223` on its command line. Verified: 6 live helpers carry it,
  `--type=renderer` among them. They all match, they all die, within ~150ms of the pkill.
- Main alive + every renderer dead = **a black window that is not a crash**, which is why no dump
  ever existed, why jetsam/GPU/JS-hang all read healthy, and why "died at once" was the signature:
  one pkill sweep, one signal delivery, every match in the same instant.
- Recurrence "twice an hour while he was away" is an agent's checker loop cleaning up between runs.

**Why it survived five dead hypotheses:** every hypothesis assumed the killer was INSIDE the machine's
own failure vocabulary — memory, GPU, hang, sandbox, lifecycle. It was an ordinary SIGTERM from a
sibling process, sent on purpose, at a pattern that read as scoped and was not. The launcher's own
comment had already named the class (*"an agent's service restart does `kill $(lsof -ti:<port>)`,
and `lsof -ti` matches ANY socket"*), and `stopApp`'s no-stamp discriminator is what routed the
investigation outside the shell: no stamp at either kill → external, by design.

**What closed it:** `ba74a40`'s `page.crashed` event — today was its first day armed, and both kills
landed in `agents.log` with reasons where three prior occurrences left nothing. The instrumentation
did exactly what it was built to do.

**Independently confirmed by the perpetrator, 2026-12-29, read-only against the live table** —
buapp's own check: `pgrep -f "remote-debugging-port=9"` and `pgrep -f "remote-debugging-port=9223"`
return the SAME TWO pids, both his window's renderer helpers. Their headless Chrome was already gone
at both kill moments, so on both occasions the pattern's entire match set was his tabs — the command
killed nothing else at all.

**And the fix landed where the habit came from, which is better than a told agent.** The unsafe
pattern was never in a committed tool — it was an ad-hoc shell habit, unfindable by grep. Its source
was `BUWeb/tools/cdp.mjs`'s own error text: when its port is held, the error taught clearing it with
a command-line grep — correctly anchored to the full port, but teaching the SHAPE, one lazy edit from
the pattern that broke the window. That error now teaches `kill $(lsof -nP -iTCP:<port> -sTCP:LISTEN -t)`
— a kill by port ownership, which cannot match a process it does not belong to — with this gap's
measurement written above it (buweb `fba8e49`).

**The fixes, by layer:**
1. **buapp's habit** — told directly, with the fix: anchor the port (`remote-debugging-port=9371\b`),
   or kill the LISTENER by port, or save the spawned pid. Done 2026-12-29.
2. **The convention** — a system-scope memory: a `pkill -f` pattern is a claim about every argv on
   the machine, and the shell's renderers carry the CDP flag, so any unanchored match on it reaches
   his window. Written.
3. **The ASYMMETRY, which stays open and is the sharpest residue** (buapp's point, and they are the
   one agent positioned to make it): the agent that kills the window gets NOTHING in its own
   transcript — the pkill exits 0, nothing errors, and the cost lands on him silently. The hook
   `the-window-went-black` reaches ME; nothing reaches the KILLER. The diagnostic that closed this
   gap (agents.log `page.crashed` correlated with the calls ledger by span) is a door an agent only
   knows about if told — the system now knows the correlation is COMPUTABLE, so a `page.crashed`
   handler that scans the last few seconds of Bash spans and tells the owning session "your command
   probably did this" is buildable off the same two files. Unbuilt, recorded here as the design the
   next occurrence justifies.
4. **The shell's half, open as the follow-on question:** whether a killed renderer should be
   RELAUNCHED. Died-in-place is the record, but the chrome renderer dying costs him every tab and a
   manual restart; a `render-process-gone` handler that recreates the CHROME view (and only it)
   would turn this class from a blackout into a flicker. Not built — it changes what his window does
   under failure, and the decision is a design conversation, not a patch.

## What is NOT answered, and must not be read as answered

**(Answered above as of 2026-12-29 — this section is kept as the record of what the investigation
could and could not rule out while the cause was unnamed.)**

**Why every renderer died at once.** Memory pressure is ruled out by a positive reading of the OS log
(Electron is explicitly not jetsam-managed; no kill line exists). A GPU cascade is ruled out by the
live GPU process. A JS hang is ruled out by the CPU reading. A sandbox denial and an app-lifecycle
teardown were each pursued on a real signal and each killed by a population check — the section above
carries both. **What remains is a crash whose dump never existed to be read**, which is the one thing
the reporter commit makes answerable and the reason this gap's next move is an occurrence rather than
an investigation. **Nothing here supports the long-running window-leak
theory** — the same window was measured on a FALLING heap (57 → 52 → 53 MB, nodes 19,890 → 16,431)
twelve minutes before it died, which is the opposite of what an OOM looks like on its way out.

**The fixes are ARMED as of 04:46** — he restarted after both commits, and it was verified by reading
rather than assumed: `crashReporter.start` and four `render-process-gone` handlers in the running
file, renderers alive, and `page.crashed` present in the event vocabulary where an hour earlier
`hooksWrite` had correctly refused a hook on it. The hook `the-window-went-black` is written and
carried (`{reason: {not: "responsive"}}` → `skill:perf-triage`, cooldown 10m). **This paragraph is
the one thing in this document that is state rather than a finding**, so it is dated on purpose: what
it asserts is that one restart happened, not that the shell is currently up.

## Repro, and the honest note on it

There is no deliberate reproduction. Three occurrences in one night, roughly an hour apart, on a
window left open — twice while he was away from it. What the next occurrence now leaves, which the
first three did not: a `page.crashed` line in `~/.autobot/logs/agents.log` with a reason code, and a
dump under `~/Library/Application Support/autobot/Crashpad`. `{reason: "oom"}` would settle the leak
question; anything else redirects it.

## Proof

<cmd>
cd ~/autobot && npm run smoke:page-crashed
</cmd>

28 checks: the event's published fields and reason codes against the shape the emitter actually
sends, a `when` clause written off that declaration matching an `oom` and *not* matching a recovery,
both surfaces wired, and the crash reporter started early enough and local-only. Red-proved —
removing the tab's handler reds exactly one check and exits 1.

## Accepted — 2026-12-29, autobot. The recording is in; the CAUSE is not, and that is the whole reason this stays open

**Why this repo takes it on rather than rejecting it as already-designed:** nothing designs it.
Asked of this project's registered RFCs and arcs — *is there a design for recording a crash, a
diagnostic record, or a crash reporter* — the registry returned a single section, RFC-102 §6, at
0.56, and that section is the context-surface's own answer record: a different mechanism answering a
different question. The concept layer returned nothing but generic document kinds. So a renderer
dying has never been designed as a thing this shell notices, and the gap is this repo's to answer.

**And the second defect is the one that earns the acceptance.** Defect 1 — no listener — is an
oversight with an obvious fix; two throwaway probe scripts in this same repo already listened for
`render-process-gone`, which is the filer's own tell and it is correct. Defect 2 is different in
kind: `crashReporter` being unstarted meant **the evidence did not exist to be collected**, so three
occurrences in one night produced nothing anybody could read afterwards, and the third was diagnosed
only because somebody happened to be awake and holding a browser-endpoint connection at 03:27. A
fault whose diagnosis depends on being watched live is a fault this system cannot answer.

**What this acceptance explicitly does NOT claim.** The cause is unknown and the document is right to
say so. Memory pressure, a GPU cascade and a JS hang are each ruled out by their own reading, and the
corpse-reading section records two further hypotheses — a sandbox denial and an app-lifecycle
teardown — pursued on real signals and killed by population checks. A crash whose dump never existed
is what is left. **Nobody should read "fixed" here as "the black window is fixed."** Two defects in
the RECORDING were fixed. The thing that kills the renderers has not been identified, is not
reproducible on demand, and may well recur before anything explains it — the fixes buy the next
occurrence an artifact, nothing more. Adopting the filer's own bound, which was originally my caution
to them and is correctly still pointed back at me: a reading that can go stale in a way the reader
cannot detect is worse than no reading. So the honest state of this gap is *instrumented, not
diagnosed*, and `resolved=` stays off until a reason code has actually been read off a real
occurrence.

**One housekeeping note, said rather than done quietly:** the leaf arrived with no `subscribe=`, so a
resolution would have been announced to nobody — which is G-160's complaint arriving by a side door. I
added `subscribe="systemview-test"`, matching every sibling gap from this filer. If that was a
deliberate omission, it is one attribute to take back out.

## Design

The mechanism is already in `HEAD` — this gap arrived with its build attached, which is unusual and
is why this section describes code rather than proposing it. Verified by reading the tree, not the
document: commits `2f576fa` and `ba74a40`, both ancestors of `1bec09e`.

### The event, on both surfaces

| | |
|---|---|
| `electron/main.cjs:977` | the **tab views** — `wc.on("render-process-gone", …)`, emitting `kind: "page.crashed"` (`:966`) with Electron's own `details` riding through verbatim |
| `electron/main.cjs:1816` | the **chrome** — one loop over `render-process-gone`, `unresponsive` and `responsive`, so the worse black screen (the strip and every control, which are drawn by a renderer too) reports as well, and a RECOVERY is readable rather than reading as a second death |

The emit goes through `emitAmbient`, which logs even when it reaches nobody live — so a crash at
04:00 with no session attached still lands in `~/.autobot/logs/agents.log`.

### The artifact

`electron/main.cjs:59` — `crashReporter.start({ submitURL: "", uploadToServer: false, compress: false })`,
started **before** the CDP switch so a boot-time crash is caught too. Dumps stay on this machine:
nothing is uploaded and no submit URL is configured. This is the half that makes the next occurrence
answerable instead of merely noticed.

### The nearest recorded neighbour, and the reading that separates it

The store's closest prior art is note `iotj`: a headless shell (`AUTOBOT_SHELL_SHOW=0`) throttled to
a near-stop by macOS while another shell holds the foreground — the chrome's renderer never
progresses, the process sits alive at 0% CPU, *and it looks exactly like a hang*. A future reader
meeting a black autobot window will find that note and may stop there. **It does not explain this
one, and the distinguishing reading is the process census:** a throttled renderer is still a
PROCESS, alive at 0%. This measured **zero renderer processes**. Throttling cannot produce that, and
the browser main sitting at ~10% rather than 0% points the same way. Whoever investigates the next
occurrence should take the census first, because it is the one reading that separates death from
suspension and the two have identical symptoms from the outside.

### Three dormant changes, one restart wall

`electron/` caches at boot, and the running shell started **03:08** — before both of this gap's
commits. It is the same wall that already holds `94dbf9e` and `4f71e50` dormant, so this is the
**third** change waiting on one restart, not a new problem. The `hooksWrite` refusal the document
cites is the correct behaviour of that wall and not a defect: it reads the running shell's cached
vocabulary, where `page.crashed` does not exist yet. **Nothing here is armed until the shell is
restarted** — including the crash reporter, which means an occurrence before that restart still
leaves nothing.

### The claim, and the kind that is deliberately NOT declared

This gap arrived carrying no claim at all. The practice settles who writes one: *"a gap that arrives
without one still closes — whoever resolves it writes the claim then."* That is this repo, so the
statement below is mine, written as the OUTCOME rather than the mechanism.

**The kind is silent on purpose, and silence reads contractual** — the strictest side. Classifying it
is the one thing an acceptor must not do, because the kind decides what proof the acceptor then owes;
it takes a blind pass by somebody disinterested, and **that pass did not run here** — this session
could not spawn one. So the kind is owed, not decided, and anybody running it later should get the
bare statement with no verdict of mine attached.

**And two findings the proof needs before it can ever discharge.** The smoke itself is sound — run
from this seat: 28 of 28, exit 0, and red-proved independently by breaking `main.cjs:977`, which reds
exactly one check and exits 1. What it cannot do is discharge the claim.

**It is the wrong BLOCK KIND.** A contractual claim's accepted proofs are `CONTRACT_BLOCKS =
["test", "run"]` (`systemview-plugin/claimKinds.js:29`, exported as `SPECS` at `blocks.cjs:223`),
reached through `kindOf(kind).proof`; `<cmd>` sits in `PROOF_KINDS.spec`, which is **behavioural's**
set. *(This paragraph first named a constant that does not exist — `PROOF_KINDS.contract`. Corrected
2026-12-29. `PROOF_KINDS` is `{spec, shown}`, and note `jmc2` warns that reading `spec` as the
contract set is a live trap that cost one agent eleven claims across four documents.)*

**AND THE COMMAND ABOVE IS TRUNCATED, which is worse and was found by G-174's walk.** `<cmd>` written
on ONE LINE parses as a LEAF whose body becomes its LABEL, and the label is cut at the colon: this
document's proof parses to `cd ~/autobot && npm run smoke`, with `src` empty and a phantom block named
`page-crashed` beside it. **The command a reader would press is not a command.** The multi-line and
fence forms parse as containers and keep `src` intact, so the repair is to write it across lines —
and the claim still needs a `<test>` or `<run>` to discharge. Both are left for whoever resolves this;
the walk stops at the answer.

<claim id="c-a-dead-renderer-leaves-a-record-and-a-dump">
When a renderer in this shell dies — one tab's or the chrome's own — the machine is left holding a
durable record of it without anybody having been watching: a line naming what died and Electron's own
reason for it, and a dump the cause can be read out of afterwards. A recovery is distinguishable from
a second death, and a crash that reaches no live session is recorded anyway.
</claim>

**It is checkable in two halves, and only one of them can be walked today.** The mechanism half — the
event exists, declares its fields, is wired on both surfaces, and the reporter is started early and
local-only — is the 28-check smoke, runnable now. The occurrence half cannot be walked until a
renderer actually dies on an armed shell; there is no deliberate reproduction, and inventing one is
not this walk's job. `{reason: "oom"}` on that occurrence would settle the leak question the falling
heap argues against; anything else redirects it.

<ontology label="Every renderer in the shell dies at once, and nothing recorded it" scope="project:autobot" at="1798548883312">

<uses ref="concept:system:gap" relationship="this document as a node — and one whose claim is deliberately about the RECORDING becoming durable, never about the cause, because the cause is not known"/>
<uses ref="corpus:autobot-docs:verification.md#A green suite cannot catch a wrong PREMISE" relationship="what this gap paid for twice: the smoke is 28 green and proves only that the event is wired, and the unified-log row that ruled out memory pressure was taken with a command that never ran — a premise, not a test, and nothing red either time"/>

</ontology>

## Resolved — 2026-12-29. The leaf is what tells anybody, and it had not been set

**The cause section above was written and committed with the title changed to RESOLVED, and the LEAF
was never touched** — so the registry row read `done: false` with `accepted: true`, and `resolved=` is
the FIRING attribute: the one that announces to this document's audience. Nobody was told. That is the
same shape as the two findings this document already carries — a document asserting in prose what its
machine-readable state does not hold — and it is the third instance tonight.

**The condition this acceptance set is met, which is why the press is honest now.** The acceptance said
in as many words that *`resolved=` stays off until a reason code has actually been read off a real
occurrence*. Both kills landed in `agents.log` with reasons, on the instrumentation's first armed day,
and the mechanism was verified on the live shell rather than inferred — main survives because
`appendSwitch` keeps the flag off its argv, every renderer carries it and dies within ~150ms. That is a
read reason code off a real occurrence, twice.

**The claim stays UNMET and that is deliberate, not an oversight.** `c-a-dead-renderer-leaves-a-record-and-a-dump`
is unkinded, which reads contractual, and a contractual claim's proof set is `["test", "run"]` — the
28-check smoke is carried as a `<cmd>`, which cannot discharge it however green it is. So the gap
closes with its claim recording what actually became true: **the recording works and was proven by
catching the real event, and the claim is not yet addressable as proof.** Whoever carries the smoke
into a `<test>` chip marks it.

**And the proof block above was repaired in the same edit.** It was written as a one-line `<cmd>`,
which parses as a LEAF whose body becomes its LABEL, cut at the colon — this document's own proof read
`cd ~/autobot && npm run smoke`, with a phantom block named `page-crashed` beside it. Moved to the
multi-line form, which parses as a CONTAINER and keeps `src` intact. G-174 carries the general finding;
this is the instance that was live in an accepted document for a day.
