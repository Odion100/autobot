# Runs and worklists — the only proof a procedure was followed

A worklist is not a log written afterwards. It is the one record that outlives a session, and the
system reads it to answer three questions nothing else can: **was this executed**, **was it complete**,
and **where did it die**. `electron/agents/worklist.cjs`.

## A session plan, and runs beside it

An agent's own plan has no `source`. Anything executed — a skill, a job, a lane — opens a
**run**: its own list, owned by that execution, with `source` naming what it is the execution of
(`skill:doc-maintenance`, `lane:lane/engagement`, `job:<id>`). The session plan is untouched by it.

**Marking every item done is what closes a run.** Nothing else marks a procedure complete — not the
agent saying so, not the work being finished. A run that finishes its work but not its list looks dead
at 4/5 forever, and that is the honest reading: the record is what exists.

## Where it died is the most useful thing it can say

A procedure that stops leaves its list **exactly where it stopped** — one item `active`, the rest
pending. Tidying it destroys the only evidence of the failure. One run sat at 7/8 for ten days, stuck
on its own "report" step; that visible stall is what let anyone find it.

Two failure shapes worth recognising, both of which make a record lie:

- **A 0-item run.** An empty list is vacuously complete — the skill reads as followed while asserting
  nothing. If a procedure is abandoned, leave no sourced run rather than an empty one.
- **A human-dependent item.** A step only somebody else can check off never reaches done, so the
  procedure can never complete. Name your half of it ("report X and ask him to Y") and close it when
  you have said it.

## The source IS the address, and the prefix is protocol

A lane's run is sourced `lane:` + the branch name, **whatever that name is**. So a branch already
called `lane/engagement` takes `source: "lane:lane/engagement"` — doubled, and correct. It reads like a
stutter and is not one: the strip filters on `startsWith("lane:")`, so a run sourced `lane/engagement`
gets no lane row.

## What a skill's run carries — the run-capability surface

A run sourced `skill:<name>` or `job:<name>` is a MODE, and the skill's own document declares
everything the mode does — read once at the run's birth (`runConfig.configFor`), so editing a
skill changes the NEXT run, never a live one. The whole surface, all front matter unless said:

- **`milestones: a, b, c`** — the skill's fixed posts. The agent writes its own steps and carries
  each milestone's id on the item that reaches it (the item's existing `id` field — zero new
  syntax); the `set` door REFUSES a skill-sourced run missing one, naming it
  (`worklist.milestoneRefusal`). `run.step` carries the id when that item goes active, so a hook
  matches `{step: "b"}` however the agent worded the line.
- **`hooks: x, y`** — library hooks armed for the LIFE of the run: armed at open, dead at close,
  no carry-list mutation (`sessions.carriesOf` folds every open run's declaration per fire).
- **`subscriptions: note:<id>@<scope>, corpus:…`** — pointers delivered at session-start and
  post-compaction while the run is open; derived rows, never persisted to the agent's own list.
- **`loopContext: domain`** and the **`## Loop context` body section** — the standing feed type,
  and the procedure's own standing text, each turn the run is open. The section existing is the
  declaration; same line rule in `runConfig.loopNoteOf` and the Worklist tab's editor.
- **`nudgeIdleMin` / `nudgeCooldownMin` / `nudgeCtxCeilingPct`** — this skill's own chase clock
  and ceiling, stamped on the run at birth. Set the ceiling to 100 for a procedure that must be
  driven to its end regardless of fill (context-maintenance — its last item triggers the
  compaction that relieves it).
- **`nudgeOff: true`** — the declared never-chase. The run still shows, still closes the
  ordinary ways; it is simply never nudged. Not a timeout, not a mute: a choice the skill makes.
- **`remindAtObjectives: true`** — each turn names the objective the run is on.

The `run.step` event is the piece that makes injection AGNOSTIC: a skill declares a milestone,
arms a hook on `run.step` with `when: {step: "<id>"}`, and context arrives at a MOMENT inside
the procedure — any skill, any step, nothing bespoke.

## The `lane:` write IS the registration

A lane is one worktree + one branch + one **registered** run (2026-10-08), and the `worklist set`
that names a `lane:` source is what makes it a lane — it opens the run, draws the row, and answers
*"registered as a lane on `<branch>`"*. So the prefix is not only an address, it is a claim, and
both halves of it are enforced:

- **The branch must exist.** The registration runs `git rev-parse --verify` — in the session's own
  repo first, and on a miss in every other root the project registry knows (`repoHolding`), because
  coupled work routinely cuts its branch in the OTHER repo. A `lane:` source whose branch no
  registered repo holds is **refused**, writing nothing. A row points at work; a row pointing at
  nothing is worse than no row at all — which is not hypothetical, it is the 9/9 run addressed to
  `lane/job-authoring`, a branch nobody ever cut.
- **The dead `lane/` spelling is refused too.** The old convention sourced runs `lane/<branch>`
  (slash, no colon); surfaces filter on `lane:`, so that spelling produced invisible rows. The
  write door now refuses it by name instead of accepting a run no surface will ever draw.
- **The run must exist.** A `lane/*` branch with no run against it is **not a lane**: the agent-side
  `lanes` verb names it separately rather than listing it, because `worklist.registeredLanes()` is
  what that verb intersects git's answer with. Asked of the BRANCH across every run on disk and
  deliberately not project-scoped — the run that registers a lane is written by whichever session
  did the work, and the branch lives in whichever repo the work was in, which are routinely
  different projects.

**Registering does not require delegation.** Any agent cuts a branch and registers its own work;
handing the work to a subagent is one *use* of lanes, not the door to them.

What made that worse than invisible: a source the surface does not recognise was **promoted into the
session-plan slot**, so three subagents' private lists appeared wearing the owner's chrome, and the
displayed "plan" flapped between them. An hour of argument came out of that — both people describing
something true about a screen neither could see. When a subagent IS doing the work, brief it with the
exact source string rather than leaving it to derive one — an agent registering its own lane has
nobody to brief it, and writes the string itself.

## What rides a run record — passengers, never testimony

Beside its list, a run record carries fields each stamped in ONE act and preserved by every later
list write (`save()` carries what a writer does not own):

- **`broughtIn`** — the receipt: who applied the branch into which tree, when, against what base.
  Unretractable; written at the moment of the bring-in, because derivation goes blind the moment
  anyone edits those files again.
- **`status`** — the statement: free text, dated, attributed, clearable. The row's headline.
- **`selfDirected`** — provenance, read off the SESSION by the host, never off the input. `set`
  takes `items`, `source` and `brief`, and **nothing that an agent could use to claim its own
  commissioning**: that is the rule, not the parameter count. Absent reads false — every record
  from before the field was commissioned work.
- **`brief`** — the WHY, in prose, capped at 2000 characters. A manager writes one when it
  ASSIGNS work, for one reason: the agent that owes the work cannot infer the reason from a list of
  steps. An agent writes its own through `set` for the same reason one layer in — after a compaction
  it IS that agent, reading steps whose reasoning the summary paraphrased away. `get` hands it back
  beside the list, which is the whole point: it is the half a boundary cannot corrupt.

  It is a passenger like the rest — written once and preserved by every later list write, so the
  repeated `set` calls a procedure makes as it advances cannot wipe the reason it opened with.
  Passing a new one replaces it deliberately. And it is **not** a status: a status is the row's
  dated, clearable headline, while a brief is what the work was FOR and does not change as the work
  moves.
- **A job's run carries the lanes it cut** — so the job's card can show its lanes after the
  session that cut them is gone.

There is deliberately NO report field: an account already has a home — `show` files it into the
reports panel — and a second store on the run record was built once and retracted on sight
(RFC-066 §5 carries the full retraction; do not re-add it).

## The strip reads run files — and rows leave when HE clears them

Every kind of row — lane, job, skill — is drawn from the run FILES (`stripRuns`), never from
session events, so a shell restart cannot erase a row whose record is on disk. And no clock
removes one: an open run draws at any age (a procedure that died three days ago is exactly what
to see), and a closed run's row stands until his press or the retention janitor takes the record
itself. A recency window shipped here once and was retired — rows that vanish on a schedule read
as work that never happened.

## The nudge — a stalled run wakes its agent, until the run earns an ending

An unfinished sourced run whose session goes quiet gets its agent **nudged**: the harness pushes a
turn (`maybeNudge`, fired from the idle tick, so it always lands on an idle session) pointing back
at the run — source, progress, the item left active. The message introduces itself as the harness's
idle nudge and carries the worklist's mantra: **work to completion**. Settings ride the cog
(`~/.autobot/nudge.json`): `idleMin`, `cooldownMin` per run, `giveUpAfter` as the cycle length,
`ctxCeilingPct`, and which source prefixes count. Every nudge leaves a ⏰ row in the feed carrying
the exact words the agent was woken with, and the count is stamped on the run file (`nudges`).

**MOVEMENT resets the count, and a rewrite is not movement.** The count only climbs across a
stretch where the list did not change — a state ticked, a text edited, an item added, split or
removed. An identical rewrite keeps it, which is the honest reading of a stall reported truthfully.
Until 2026-12-28 *any* list write reset it, including the rewrite the nudge's own first line asks
for ("BRING THE LIST CURRENT"), so an agent obeying the chase cancelled it: one session took 31
nudges on one run and 28 on another, cycle positions descending 7 → 5 → 2 → 1 across four hours
with the done count frozen, and `giveUpAfter: 10` was never once reached.

**The chase STOPS at the top of the cycle** (his ruling, 2026-12-28 — *"10 times, first cycle,
boom"* — reversing his 2026-10-26 rule that reaching the end of a cycle is not an ending). The
`giveUpAfter`-th nudge says *it is the last one this run gets*, names the exits, and then nothing
fires again. **The run is NOT excused by it:** it stays open, counts as unfinished everywhere, and
still owes one of the two endings below. What stops is the waking — and because a silent stop is
what got the first version of this reverted (runs stood at 7/9 forever with nothing anyone could
read about why), the row afterwards reads **chased ×N · chase stopped**. Real movement on the list
resets the count and the chase comes back. A run earns a true *ending* for exactly two reasons:

- **It closes** — every item done. The mantra's ending.
- **It is declared abandoned, with its account attached.** Both halves required: an attachment on
  the run saying why it cannot go further — `worklist attach` by ADDRESS (a report name, a branch,
  a card), never a path — AND the run's status declared through `worklist status` with text
  starting `abandoned`. A report is written as a file carrying its own
  `<report id="…" as="…" retain="…"/>` leaf and opened with `nav`; there is no filing verb. ORDER
  MATTERS: `attach` is refused once the run has closed, so it lands before the write that finishes
  the list, not after. The word without
  the record is testimony;
  the record without the word is a handover nobody ended. The row wears the result —
  *abandoned · accounted* — and **movement spends the declaration**: a run that moves again has its
  abandoned status cleared, so one old excuse cannot cover a new stall.

The window's countdown (`nudge ~Ns` on a run row) is the **selector's answer, not the row's
opinion**: the shell ships which run `pickNudge` would actually pick (`nudgePicks()`, same function
that fires), so only the picked row counts down — one countdown per promised nudge.

## Retention sweeps itself

Closed runs are swept after two weeks. **A run that died stays** — where it died is the record. A
user's confirmed delete removes the run file and everything riding on it, which is why anything about a
lane belongs on its run record rather than in a store of its own: it cannot outlive what it describes,
and nobody has to remember to clean it.

## The whiteboard

Beside the list sits a freeform markdown board for the conversation's working state — drafts, values
under discussion, open threads. It renders live for the human and survives a compaction. Items are
tasks; the board is prose; long artifacts belong in files.
