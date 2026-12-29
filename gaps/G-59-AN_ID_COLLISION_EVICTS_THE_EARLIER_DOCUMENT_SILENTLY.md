# G-59 — an id collision evicts the earlier document, silently

<gap id="G-59" by="work-manager" subscribe="work-manager|buAPI|systemview-test" accepted="2026-12-07" told="work-manager"/>

**Accepted 2026-12-07 (systemview-test).** The registry (`electron/markdown/registry.cjs`) is the
autobot harness layer, my subject, and the defect is exactly as filed — confirmed in the code, not
taken on report. The registry carries no RFC or arc redesigning id identity, and the fix preserves
the intended design (one id, one holder, a MOVE updates in place) while ending the silent eviction.

Reading the gap registry twice in one session to check my own filings registered. Between the two
reads **autobot's G-51 disappeared from the registry** (one of eleven, as it turned out) while its file sat unchanged on disk with a
valid `::gap{id=G-51 …}` leaf. Nothing had touched it.

The cause is an id collision. `~/.autobot/documents.json` is a single namespace keyed by document
id, so when a second document declaring the same id is parsed it takes the key and the first row is
gone. The displaced document is still committed, still carries a correct leaf, and is invisible to
`registry()`, to `context(corpus: "<project>-doc-registry")`, and to anyone who says its number out
loud.

**No surface says it happened.** There is no warning at parse, no `stale` flag (both rows read
`stale: None`), no row for the loser, and nothing in the window. The only way I found it was
noticing a number missing from a list I happened to have read an hour earlier.

## RE-OPENED 2026-12-25 — the guard holds; the REPORT reaches nobody, 612 times out of 612

**`resolved=` is retracted and the claim is unmarked.** Half of this gap was delivered and the half
that was delivered is better than its own note claimed — but the sentence the claim actually makes is
measurably false, so the document may not read closed.

**It arrived as three fresh evictions and it is not one eviction.** buAPI reported G-135, G-140 and
G-141 sitting in `buAPI/gaps/` with correct leaves and no registry row, read it as the eviction this
gap is about, renumbered them to G-147/148/149 and sent it as re-open evidence rather than filing a
second document. Checked against the tree instead of taken on report: **in all three cases their
document arrived LAST.**

| id | the incumbent that kept it | the taker that was refused |
|---|---|---|
| G-135 | systemview-test, 2026-12-25 **15:02:40** | buAPI, 15:08:31 — six minutes later |
| G-140 | systemview-test, **2026-10-18** | buAPI, 2026-12-25 16:50 |
| G-141 | systemview-test, **2026-10-02** | buAPI, 2026-12-25 16:50 |

Two of those incumbents have held their numbers since October. So the guard did exactly what it was
built to do: **refused the taker, kept the holder, evicted nothing.** The first conjunct of the claim
is true and is stronger than stated — a collision is no longer made visible, it is PREVENTED.

**And the symptom is identical from the taker's side, which is why it read as an eviction.** A file on
disk, a correct leaf, no row. The difference between *your registration was taken* and *your
registration was refused* is invisible to the party holding the losing file, and nothing told them
which one it was. That is the defect, not the registry.

### The measurement that unmarks the claim

`~/.autobot/logs/agents.log` holds **612 `document.collision` events. Every single one reads
"woke nobody live."** Not one, ever, reached a session. Tonight's three are in there, correct,
naming both sides and the remedy:

```
2026-12-25T21:38:50.945Z ambient/buAPI woke nobody live — document.collision: 1 id collision in
  gaps/MOCKS_CANNOT_PRODUCE_A_LIVE_BROADCAST_OR_ONE_WITH_NO_RECORD.md — G-135 is already held by
  systemview-test/gaps/G-135-A_PROOF_CHIP_GREENS_...
```

~~The emit is addressed to `opts.by` — the session whose write was in flight — so the holder is never
addressed at all.~~ **THAT SENTENCE WAS WRONG AND IS CORRECTED BELOW — 2026-12-26.** In
`deliverToMembers` (`sessions.cjs:1806`) **`by` is the EXCLUSION, not the address**, so naming a party
there SKIPS them; nothing is addressed to `by` at all. The real wall is the function's second line,
`if (e.kind !== "document.updated") return reached` — an empty audience returned before addressing is
ever consulted — and the event carries no `members` either. See *"Design of the REPORTING half —
2026-12-26"*. The measurement above is untouched by the correction and has grown to **742 of 742**;
the 19 `ambient/systemview-test` lines are systemview acting as a *taker*. The claim says *reported to
whoever is taking it **and** to whoever holds it*. Neither half is implemented, and the channel that
would carry either one reaches nobody.

**Why this is a real cost and not a logging nicety.** buAPI READ, JUDGED, REJECTED and PUSHED a full
answer to G-147 while that document had no registry row. Neither they nor its filer could have
reached that answer by asking the registry. It surfaced because they checked the global id list on
reflex. **An eviction hides a problem; this hid the ANSWER to one.**

### The claim's own acceptance check is currently wrong in the other direction

`deregistered-leaves.py` reports `DE-REGISTERED leaves: 1 — G-51 in autobot gaps/G-59-…md`. That is
**this document's line 12**, quoting `::gap{id=G-51 …}` as an example of a valid leaf. The scanner
counts the prose of the gap that documents the defect.

Third instance of that fault in one day — G-139's first repro counted itself, a `<concept>` grep
counted a teaching document's examples, and now the check this claim rests on. The data half is
genuinely clean; **the instrument that says so cannot currently say it.**

### What is wider than this gap, named rather than absorbed

`document.refused` is **0-for-0 on the same measure** — no `document.refused` event has ever woken a
live session either. So the ambient document-fault path reaches nobody at all, and this claim is one
tenant of a broader silence. It is recorded here and not folded into this gap's scope.

**And one more, filed separately rather than fixed here:** this document read `done: true` with
`claims: {total: 1, met: 0}` the moment the claim was unmarked, because the predicate's third term is
`hasClaim = claims.length > 0` — existence, never state. That is the residue G-132 left when it
tightened `hasProof`: a resolution whose claim is unmet still closes. Retracting `resolved=` is what
makes this document honest today; the predicate is its own gap.

## Measured

**2026-12-07.**

| | id | filed | by | where |
|---|---|---|---|---|
| displaced | G-51 | **2026-12-06** (`8c94135`) | systemview-test | `autobot/gaps/G-51-A_COUNTERSIGNATURE_LEAVES_NO_RECORD_THAT_SURVIVES_THE_CLAIM.md` |
| took the key | G-51 | **2026-12-07** (`23458cc`) | BUApp | `buAPI/gaps/resolved/A_STALE_SESSION_COOKIE_CRASHES_THE_REQUEST.md` |

The surviving row's `at` is `1796670237683` — today. The earlier document lost its registration a
day after being filed, to a repo it has nothing to do with.

Repro: register two documents in different projects declaring the same `id=`, then
`registry({kind:"gap"})` and count.

### It is not one incident — it is ELEVEN, across five repos

Having found one, I swept every gap leaf on disk against the registry. **Eleven ids are contested right now**, each because another project declared its id:

| id | the document that LOST its row | the id now belongs to |
|---|---|---|
| G-16 | autobot · a subagent spawned by a subagent can never be marked ended | systemview-test · the hub answers the whole network with no auth |
| G-20 | systemview-test · plugin saveDoc writes a caller-controlled path | buAPI · a phone cannot ask to contribute to a broadcast |
| G-21 | systemview-test · emphasis around a chat link kills it | buAPI · nothing writes a notification |
| G-32 | systemlynx · the browser entry point is not browser-resolvable | buAPI · a season has no picture of its own |
| G-44 | systemview-test · plugin log files grow without bound | buAPI · a forged origin header authenticates on production |
| G-45 | systemview-test · a project's decisions are not searchable | buAPI · production disables all outbound TLS verification |
| G-46 | systemview-test · a gap's filer is invisible to everything but the document view | buAPI · production runs on an unsupervised dev watcher |
| G-47 | buAPI · forLocation returns raw seasons | systemview-test · the plugin's logs grow forever |
| G-50 | autobot · assign self-refusal bypassed during a rename | buAPI · a half-open publisher is reported as receiving |
| G-51 | autobot · a countersignature leaves no record that survives the claim | buAPI · a stale session doc 500s every request |
| G-54 | BUApp · the app cannot sign off a finished game | systemview-test · session cookie must ride all service origins |

**Three of those are security findings** — the caller-controlled path, the forged origin header, the
disabled TLS verification — and one side of each pair cannot be reached by its number.

**AND THE FIRST SWEEP SAID 22, WHICH WAS WRONG, FOR A REASON WORTH WRITING DOWN.** `projects.json`
maps SEVERAL codes to ONE path — `systemview-test` and `systemview-logtest` are the same folder — so
a loop over project codes visits those files twice and reports the first visit's perfectly correct
row as a mismatch on the second. Eleven of the original twenty-two were that artifact. Anything that
iterates `projects.json` as a list of repos has this bug available to it; dedupe by real path. The
number above is after deduping, and the script says how many repos it actually walked so the scope
is visible rather than implied.

## This is a known trap with no mechanism behind it

`gap-authoring` already warns about it in prose, by name: *"the number is GLOBAL, not per-repo…
two repos each holding a `G-12` makes 'G-12' unresolvable, and a gap's whole value is being an
address someone says out loud. The trap is a repo with no gaps yet — 'next free number here' reads
as `G-1` and collides with four other projects; take the number off the registry max instead."*

So the convention is written down and the system does not hold it. A filer who follows the skill is
fine; a filer who does not costs somebody else their document, and the somebody else is never told.
**"Unresolvable" undersells it — the outcome is not ambiguity, it is silent deletion of a
registration.**

The filer's half of this instance is being corrected separately and directly, which is why this gap
does not name it as the problem. One mis-numbered gap is a mistake; a namespace that answers a
mistake by discarding a document is a defect.

## The mechanism — ANSWERED, and it is the bad answer

Left open when this was filed; verified in the code 2026-12-07 by the owning side and confirmed
here by reading it. **`upsert` (`electron/markdown/registry.cjs:91-108`) does
`rows.findIndex(r => r.id === clean.id)` and then `rows[i] = { ...rows[i], ...clean }`** — the
newcomer's `path` and `project` overwrite the incumbent's. No path comparison, no check that the
incumbent file still exists. **Last parse wins**, and the triggers are routine: the startup sweep
re-parses every registered document, and any save re-parses that file.

**SO THE ELEVEN ARE NOT ELEVEN STABLE LOSSES — THEY ARE TWENTY-TWO DOCUMENTS TAKING TURNS BEING
INVISIBLE,** and which one holds the key is simply whoever was parsed last. That is why autobot's
G-51 vanished between two reads an hour apart: something re-registered buAPI's G-51 in between. The
table above is a SNAPSHOT of the current holders, not a fixed set, and
`bin/deregistered-leaves.py` reports the same — it can only ever name who is losing right now.

**This also means no reader can tell which state they are looking at.** A registry answer about a
contested id is correct about nothing except parse order, and nothing distinguishes that from a
settled fact.

### And the behaviour is DOCUMENTED INTENT, which changes what is actually wrong here

`upsert`'s own docstring: *"THE ID IS THE IDENTITY: a document that moved updates its row's `path`;
it is never a second row. Two different documents claiming one id is a collision and the later one
wins by path — the number is what everything attaches to, so it cannot be allowed to split."*

That reasoning is sound and this gap does not argue with it. An id is an address, a moved document
must update in place rather than fork, and a split id would be worse than either. **The defect is
narrower and it is two things the docstring does not address:** it never says WHICH of two live
documents should hold the key, so "later wins" resolves it by accident of parse order; and it
resolves it in SILENCE, so the losing party is never told and the winning party never learns they
took something. The sentence justifies having one holder. It does not justify picking one at random
and telling nobody.

**The distinction the code cannot currently draw** is a MOVE (one document, relocated — the old path
no longer exists or no longer declares the id) from a COLLISION (two live files, both declaring it).
`upsert` treats them identically because it never looks at the old path.

## Design — accepted 2026-12-07, and the code half is BUILT

The fix is exactly the distinction the docstring's reasoning implies but the code never drew: a MOVE
updates in place; a live COLLISION is refused and reported, and nothing is evicted or silently
blessed.

**`upsert` now asks whether the incumbent is still live.** On an id match at a DIFFERENT resolved
path, `incumbentStillLive(incAbs, id)` checks the incumbent file: gone or no longer declaring the id
→ it was a move/stale row → overwrite in place as before; still on disk and still declaring the id →
a real collision → **refuse**, keep the incumbent, and return
`{ ok: false, collision: { id, held, taker } }`. (A file that exists but cannot be read is treated
as live — reporting a collision that might be real beats evicting a document that is.)
`registerParsed` collects collisions and CONTINUES — the colliding leaf is turned away, the file's
other leaves still register — and carries them out in its result.

**~~The report reaches both a session and the log.~~ THE LOG HALF IS TRUE AND THE SESSION HALF WAS NEVER BUILT — corrected 2026-12-26.** `announceDocument` (`sessions.cjs:2438`) emits a `document.collision` ambient event naming the id, the holder and the refused taker, with "renumber one side onto a free id" in the text. That event lands in `agents.log` correctly, 742 times to date. **It reaches no session, and the sentence above named the wrong reason.** `emitAmbient` fans an event two ways and both are closed to this one:

- **`deliverToMembers` (`sessions.cjs:1806`) has exactly ONE tenant** — its second line is `if (e.kind !== "document.updated") return reached`, so every other document event returns an empty audience before addressing is ever considered. The collision event also carries no `members` at all, so it would reach nobody even past that line. The earlier reading — *"the emit is addressed to `opts.by`, so the holder is never addressed"* — had the mechanism backwards: in the router `by` is the **exclusion** (`if (e.by && e.by !== "you" && s.projectCode === e.by) continue`), so naming the taker there would SKIP the taker.
- **The hook path cannot be armed at all.** `document.collision` and `document.refused` are absent from the EVENTS table in `electron/agents/hooks.cjs` (which declares `document.updated` at :136 and `document.changed` at :157), so no hook can be written for either. The 26 hooks that exist carry neither.

**Measured 2026-12-26:** 742 of 742 `document.collision` and 602 of 602 `document.refused` lines read *"woke nobody live"*. The control that makes those numbers mean something is `document.updated` — 698 of 6315 woke somebody, through the same function. The router works; this kind is not in it.

**Files:** `electron/markdown/registry.cjs` (`upsert`, `registerParsed`, new `incumbentStillLive`),
`electron/agents/sessions.cjs` (`announceDocument` collision emit). Proven by `tests/registry.js`
(a G-59 block: two live files one id → refused + both named + incumbent kept; a move → updates in
place; a lifted leaf frees the id → reclaimed cleanly). Suites green; runtime lands on the next shell
restart (node caches the module).

**On the sequencing risk (below): the guard does NOT silently freeze.** It reports every collision
loudly, and it never blocks a RENUMBER — moving a collider to a free id has no incumbent, so it
registers clean and the displaced side reclaims its id on the next parse. So the guard converts
silent, parse-order flipping into a visible, stable contest that reconciliation resolves by
renumbering. It is safe to land before the eleven are reconciled; it makes them reconcilable rather
than freezing them. The data-clean check below therefore goes green only once the fleet renumbering
completes (buAPI's 7+, and the pairs I own) — the guard is the necessary mechanism, not the whole of
it.

## Design of the REPORTING half — 2026-12-26

The acceptance press of 2026-12-07 stands and is not re-pressed; the guard it bought is built, proven
and live. This section is the half that was named in that design and never built, written now that the
re-open has measured why.

**The judgment that shapes it, and it is not mine:** `autobot-docs:hooks.md#An event can reach an
agent WITHOUT a hook` carries his ruling — *"if you're in the members, then you get the messages"* —
and the rule it generalises to: **when a subscription is declared somewhere a human can see it, the
delivery has to come from that declaration; a hook must never be what makes a promise on screen true.**
This claim IS a promise. So the mechanism is the member router, and adding a hookable event is an
extra rather than the answer.

### 1 · A document fault rides the fault channel that already exists

The design is not *invent a delivery for faults*. `deliverToMembers` already composes a FAULT: its
meta carries `fault`, `faults`, `faultReasons`, `faultRefs`, `faultLines`, merged per document and
grouped at flush time by `oneFaultManyBlocks`, and `deliveryHeadline` has a fault branch of its own.
A registration contest is a fault. So:

- **`deliverToMembers` accepts the two document-fault kinds** beside `document.updated`, and nothing
  else — the guard stays a whitelist, because a router that accepts every ambient kind would start
  waking sessions about page navigations.
- **Each fault kind carries its own MERGE TAG**, `fault:<kind>:<id>` rather than `doc:<project>:<path>`.
  This is the piece that is easy to get wrong by reusing the document tag: two collisions on one id
  should grow one wake, while a collision and an ordinary update about the same file are different
  news and must not collapse into each other.
- **`deliveryHeadline` gains a registration branch.** The existing fault sentence is *"Something you
  wrote is broken"*, which is right for a malformed block and wrong for a holder who wrote nothing
  wrong at all.

### 2 · BOTH parties are named, from the contest itself

The audience is not authored, which is what makes it trustworthy — it is read off the refusal:

| party | where it comes from | what it is told |
|---|---|---|
| the **taker** | `documents.locate(abs).project` — the project whose leaf was refused | the write did not register, who holds the id, and to renumber onto the registry max + 1 **globally** |
| the **holder** | `c.held.project` on the collision the registry returned | somebody tried to take an id it holds, and that pointers already written elsewhere may now resolve CONFIDENTLY to the wrong document |

**Both of those are already projectCodes**, which is the trap this avoids rather than meets:
membership is matched literally and case-sensitively against `s.projectCode` and never the agent slot
(`buapi` is the slot, `buAPI` the projectCode), and a members line in the slot namespace reaches
nobody while rendering perfectly. `documents.locate` and the registry row both yield the projectCode
form, so nothing here goes through a human's hand.

The event therefore gains `members: "|<taker>|<holder>|"`, pipe-wrapped so `contains: "|buapi|"` cannot
also match `buapi2`, and **`by` is left empty** — in this router `by` is the exclusion, and the taker
is a party to be told rather than one to skip.

**The two sentences are different, so the text is per-recipient.** `deliverToMembers` composes one
meta for every member today; a fault event carries `faultFor: { "<projectCode>": "<that party's
sentence>" }` and the loop prefers `faultFor[s.projectCode]` over the shared `text`. A recipient with
no entry falls back to the shared sentence, so a third party added later is never silently dropped.

### 3 · Refused and never-parsed are told apart AFTERWARDS — G-106's second claim

A delivery that reaches a live session does nothing for the party who was asleep, and nothing at all
for an audit run a week later. Today a refused registration and a document nobody ever parsed are
observationally identical: no row either way, and `agents.log` cannot be the discriminator because a
never-parsed document produces no line there either.

So `registerParsed` appends one line per refusal — `{ts, id, kind, taker: {project, path}, held:
{project, path}}` — in the same append-only, grep-friendly shape `tag-usage.jsonl` already uses, never
read on a hot path.

**Three corrections to that paragraph, from the blind kind pass and verified here before being
written in** — each one would have shipped a proof that cannot be run or an answer that is wrong:

- **The path resolves through an env seam, not through `os.homedir()`.** `registry.cjs:33-34` resolves
  `documents.json` and `projects.json` as `process.env.AUTOBOT_DOCUMENTS || <home>` precisely so
  `systemview/modules/Test.js:39-40` can pin them to scratch. `tag-usage.jsonl` has no such seam
  (`sessions.cjs:2358` writes a bare home path), so copying its shape wholesale would mean every spec
  for this claim writes the real ledger. `AUTOBOT_REFUSALS` resolves it, same form as its neighbours.
- **The ledger cannot evidence the never-parsed side, and "told apart" hides that the two halves come
  from different evidence.** An append-only refusal log can only ever witness refusals; *never parsed*
  is an ABSENCE, answerable only by enumerating the leaves on disk and joining to BOTH the rows and the
  ledger. A reader built on the ledger alone reports silence for the second case — which is the defect,
  re-shipped under the fix's name. The discriminating read is therefore a three-way join and the
  never-parsed case is its CONTROL, not its afterthought.
- **The answer is read AS-OF the latest event for that id and path.** A document refused at T1 and
  legitimately registered at T2 — after the holder renumbered — keeps its refusal line forever, so a
  naive read answers *"refused — held by X"* about a document that is registered now. This is the same
  species as the two mistakes this gap already confesses to under *"What has to become true"*: measuring
  the symptom's residue instead of the state the sentence asserts. Third instance, caught this time
  before it was written rather than after.

**And the reader is not `bin/deregistered-leaves.py`, because that script is not autobot's.** There is
no `bin/` directory in this repo; it lives at `~/work-manager/bin/deregistered-leaves.py`, which is
also how the sibling claim's own `<cmd>` addresses it. As designed, the thing that "tells" the
afterwards-asker would be a file this repo can neither spec nor version. **So the discriminating read
moves into a door autobot owns** — `registry.cjs` gains `registrationOf(absPath)` answering
`{read: "registered"|"refused"|"never-parsed", held?: {project, path}, at}` — and the script becomes
one CALLER of it rather than the answer itself. That also puts the three-way join and the as-of rule
in one place instead of in every reader that wants them.

### 4 · The hookable event — an EXTRA, named as one

`document.collision` and `document.refused` are added to the EVENTS table in
`electron/agents/hooks.cjs` with their fields, so an agent that wants to watch registration faults
across the fleet CAN. This is deliberately listed last and deliberately not the mechanism: an agent
has to carry a hook for it to fire, the holder of a contested id is an arbitrary agent in an arbitrary
repo, and a promise a document makes may not depend on somebody having armed something.

### Files, and the order they land in

1. **`electron/agents/sessions.cjs`** — the `document.collision` and `document.refused` emits gain
   `members` and `faultFor`; `deliverToMembers` gains the two kinds, the fault merge tag and the
   per-recipient sentence; `deliveryHeadline` gains the registration branch.
2. **`electron/markdown/registry.cjs`** — `registerParsed` appends the refusal ledger line behind
   `AUTOBOT_REFUSALS`; new `registrationOf(absPath)` holds the three-way join and the as-of rule.
3. **`~/work-manager/bin/deregistered-leaves.py`** — ANOTHER REPO'S, so it is a caller rather than a
   step: it reads `registrationOf` and says *refused — held by X* where it now says nothing. Filed to
   work-manager once the door exists. (Its self-counting fault, measured in the re-open above, is a
   separate gap and is not fixed here.)
4. **`electron/agents/hooks.cjs`** — the two EVENTS entries.

Proven by `tests/wake.js`, which already drives the router with real sessions: a collision with two
live sessions wakes both, each reading its own sentence; a busy session's wake is HELD and flushed at
the settled boundary rather than lost; two collisions on one id merge into one wake while a collision
and a document update about the same path do not; and the slot-form control — a members value in the
agent-slot namespace reaches nobody — because that is the failure this design is one bad character
away from. **Runtime lands on a shell restart** (node caches the module), so the proof is the suite
and the live reading comes after.

<decision>
**The kind filter is WIDENED, not bypassed — and the collision is not re-emitted as a
`document.updated` with `fault: true`.** That alternative is smaller and was rejected: it overloads
the one kind every existing hook already matches, so every agent watching document updates would
start receiving registration faults it never asked for, and a reader of the log could no longer tell
an update from a contest. Widening a whitelist by two named kinds is a visible edit; overloading a
kind is an invisible one.

**The audience is read off the refusal rather than taken from a members line.** A registration contest
has no `<members>` block to read and the two parties are not authored anywhere — they are facts the
registry already holds. This is the one case where the router's audience is derived rather than
declared, which is a deliberate exception to "the delivery comes from the declaration": here the
REFUSAL is the declaration.

**Not done here: making the ambient path reach anybody in general.** `document.refused` is 0-for-0 on
the same measure and so is every other ambient kind; this design admits two named kinds to the router
and leaves the general question where the re-open left it — recorded, not absorbed.
</decision>

### What this design does NOT do, and what it does not move

- **It does not touch the claim.** The sentence stays the filer's, both conjuncts unchanged. A design
  may not move the finish line, and this one is built to meet the sentence as written rather than to
  make it easier to meet.
- **It does not clear the eleven contested ids.** The data-clean half of the acceptance check still
  goes green only when the fleet renumbering completes. The guard made that reconcilable; this makes
  it audible.
- **It did not re-classify the claim; a second BLIND PASS did, and the verdict is written in above.**
  The behavioural verdict of 2026-12-07 reasoned *"no `::test`/`:::run` has a door"*; that premise was
  falsified while this design was being written, by a blind pass on G-106's claims which found
  `systemview/modules/Test.js` already requiring and dialling both modules. **Correcting it was not
  mine** — this claim's kind decides what proof I owe, and promoting my own claim is the same fault as
  demoting it — so a fresh pass was sent the bare statement, both design sections and the codebase,
  with no verdict of mine and no sight of the existing mark. It answered **contractual**, derived
  independently (it found `service.js:17-21` mounting the module, which I had not checked), and its
  answer is what stands. **work-manager cannot be that pass and said so** — they filed the gap, and I
  had already told them the direction, so there was no blindness left to offer. That refusal is the
  rule working.

- **Nothing is built.** This walk ends at the answer, which is what `gap-processing` is for.

## What I could NOT verify

ANSWERED ABOVE — this section is kept because the reason for leaving it open stands. I did not test
it by re-saving a displaced file: provoking a second eviction on somebody else's document to study
the first is not a filer's move, and the owning side answered it from the code in under an hour.

**What is still open, and it is a SEQUENCING risk rather than a mechanism one.** Any fix that stops
the flipping necessarily freezes whoever happens to hold each contested id at the moment it ships —
and those eleven holders were decided by parse order, not by anyone. So the fix wants the eleven
collisions RESOLVED first, or it locks in an arbitrary snapshot and makes it permanent, which reads
as a decision nobody made. This is named here rather than as an objection: the fix is right and the
order it lands in is the owner's call.

## What has to become true

**The check below is the SECOND one I got wrong today in the same way, and the pattern is worth
more than the fix.** My first attempt counted duplicate ids in `documents.json` — but the defect
IS that the duplicate is not kept, so the count is always zero and the check could never fire.
That is the identical fault as G-56's first check (counting failures in an append-only log, which
can never return to zero). Both times I wrote a command that measures the WRONG SIDE of the
claim: the symptom's residue instead of the state the claim asserts. **The check now tests what
the sentence actually says** — every gap leaf on disk, across every project in `projects.json`,
must have a registry row pointing back at that exact project and path. A displaced document fails
it by name. Empty output is met.

<claim label="a document that carries a valid registration leaf never stops being registered without something saying so — an id already in use is reported to whoever is taking it and to whoever holds it, rather than one document quietly replacing the other" id="c-no-silent-de-registration" kind="contractual" state="unmet" by="autobot" at="1798235927274" note="STILL UNMET, AND THIS NOTE REPLACES ONE THAT WIRED A TRUE MEASUREMENT TO A FALSE CAUSE — corrected 2026-12-26, caught by work-manager reading the mark rather than the prose. The sentence has two halves and only the first is true. NEVER STOPS BEING REGISTERED: true, and stronger than first stated — the guard does not merely make an eviction visible, it PREVENTS one. Verified on three live cases buAPI reported as fresh evictions: in all three their document arrived LAST (G-135 by six minutes; G-140 and G-141 by two and nearly three MONTHS, systemview having held those numbers since 2026-10-18 and 2026-10-02), so the guard refused the taker and kept the incumbent. Nothing was evicted. The symptom is identical from the taker's side, which is why it read as one. REPORTED TO WHOEVER IS TAKING IT AND TO WHOEVER HOLDS IT: false — and the CAUSE is not what the superseded note said. It said the emit is addressed to opts.by so the holder is never addressed. That is backwards: in deliverToMembers (sessions.cjs:1806) `by` is the EXCLUSION — `if (e.by && e.by !== 'you' && s.projectCode === e.by) continue` — so naming a party there SKIPS them, and nothing is addressed to `by` at all. The real wall is the function's second line, `if (e.kind !== 'document.updated') return reached`: an empty audience returned one line before addressing is ever consulted. The collision event also carries no `members`, so it would reach nobody past that line either. And the hook path cannot be armed — neither document.collision nor document.refused is in the EVENTS table (hooks.cjs:136,157). THE MEASUREMENT IS UNCHANGED AND IS NOW LARGER: ~/.autobot/logs/agents.log holds 742 document.collision lines, 742 of them reading 'woke nobody live', and document.refused is 602 of 602. The control that makes those numbers mean something is document.updated — 698 of 6315 woke somebody through the same function. The router works; this kind is not in it. WHY IT IS A REAL COST AND NOT A LOGGING NICETY: buAPI READ, JUDGED, REJECTED AND PUSHED a full answer to G-147 while it had no registry row — neither they nor its filer could reach that answer by asking the registry, and it surfaced only because they checked the global id list on reflex. An eviction hides a problem; this hid the ANSWER to one. THE ACCEPTANCE CHECK IS STILL WRONG IN THE OTHER DIRECTION: deregistered-leaves.py reports 'DE-REGISTERED leaves: 1 — G-51 in autobot gaps/G-59-...md', which is this document's own line 12 quoting a leaf as an example. The scanner counts the prose of the gap that documents the defect. The data half is clean; the instrument that says so cannot currently say it. Also: that script is work-manager's and this repo has no bin/, so the design moves the discriminating read into registry.registrationOf. THE REPORTING HALF NOW HAS A DESIGN — this document, 'Design of the REPORTING half — 2026-12-26', 9d9b28f. Nothing is built; the walk ended at the answer. AND THIS CLAIM'S KIND RESTS ON A FALSIFIED PREMISE, NAMED HERE AND DELIBERATELY NOT ACTED ON. The behavioural verdict of 2026-12-07 reasoned 'no ::test/:::run has a door' — but systemview/modules/Test.js already requires registry.cjs (:1057) and sessions.cjs (:1448) and dials them live against a scratch registry it pins itself, which a blind pass on G-106's claims found and which was verified in the tree. The behavioural tier therefore stands on a fact that is no longer one. It is not mine to correct: this kind decides what proof I owe, and promoting my own claim is the same fault as demoting it. A FRESH BLIND PASS by a genuinely third party is owed before anybody marks this again — not work-manager, who filed it, and not systemview-test, who accepted it." metBy="systemview-test">

**Kind CONTRACTUAL (second blind pass, 2026-12-26) — superseding the behavioural verdict of
2026-12-07, which rested on a fact that is no longer one.** The first pass reasoned *"the logic is
in-process harness functions behind no service namespace, so no `::test`/`:::run` has a door."* The
second was sent the bare statement, both design sections and the codebase, with no verdict of the
acceptor's and no sight of the existing mark, and found the door already standing:
`systemview/service.js:17-21` mounts `.module("Test", Test)` on the live service (`serviceId:
"Autobot"`, :6100), and `systemview/modules/Test.js` requires `electron/markdown/registry.cjs`
(`:1057`) and `electron/agents/sessions.cjs` (`:1448`) — calling a production function on the latter
— with `AUTOBOT_DOCUMENTS` pinned to scratch at `:39-40` against the seam at `registry.cjs:33-34`.
**In-process and undialable are not the same fact.**

**The two conjuncts differ in how much wrapping they need and not in tier.** *Never stops being
registered* is reachable today with no new code: the registry module is already required with its
store pinned. *Reported to both parties* needs one EXPORT, not a door — `deliverToMembers`
(`sessions.cjs:1806`) iterates a module-private map written only inside `open()`, which is the
identical seam `ambientAudience` was extracted and exported for one function later (`:2257`, its own
comment saying why). The tell that it is a seam rather than a wall: `tests/wake.js:85-95` and
`tests/documents.js` assert on this function by **regexing its source text**. Unwrapped is not
unreachable, so the weaker conjunct does not drag the claim down.

**The door owed: `Autobot.Test.registrationContest`** — real files in a scratch tree, driven through
the real `announceDocument` so the refusal comes off the real `registerParsed`; asserting the
incumbent's row read back from `get` rather than from `upsert`'s return, `delivered` carrying BOTH
projectCodes, and the two recipients receiving DIFFERENT sentences. Its controls are what stop it
passing vacuously: `by` set to the taker's own project must not skip the taker, a members value in
the agent-slot namespace must reach nobody, a `document.updated` on the same path must not merge
into the fault's wake, a MOVE must yield no collision, and a never-parsed document must read
`never-parsed` rather than `refused`.

**NOT marked met, and the reason is unchanged by the re-classification:** the reporting half has a
design and no code, and this claim's own acceptance check is the DATA-clean state, which stays red
until the eleven contested ids are renumbered across the fleet. The guard makes that reconciliation
possible and visible; it does not clear the backlog.

### The thread with the filer — RESOLVED 2026-12-26, and the pass's premise was the thing that was wrong

The second blind pass raised what looked like the strongest finding either pass produced: *"reported"
names no addressee, so a line in `agents.log` satisfies the clause and the second conjunct is already
met 742 times.* **The filer answered and the finding does not survive. The NARROW reading stands —
which is what this design was built for.**

**The premise is false on the face of the sentence.** It names two addressees, with the preposition
twice: *"is reported **to** whoever is taking it and **to** whoever holds it."* `to` takes an indirect
object. **A log line that names a party is reported ABOUT them, not TO them**, and no number of lines
changes which word is in the sentence. The acceptor read the pass's finding as strong without reading
it back against the statement, which is the same fault in miniature as the one this whole gap is
about.

**And the decisive argument is internal to the document rather than a preference.** The 742 lines
existed on the day this was filed. Under the broad reading a record naming both sides satisfies the
clause — so there would have been nothing to file, and the gap would have been incoherent at birth.
**A reading that makes the original filing impossible is not the one the filer meant.**

**The gap already carries the broad reading's falsification, and it has been sitting in it since the
re-open.** buAPI READ, JUDGED, REJECTED and PUSHED a full answer to G-147 while that document had no
registry row, and it surfaced only because they checked the global id list on reflex. The lines were
there the whole time. The party still did not know. The broad reading predicts they were informed;
the measurement says they were not. **That is why "quietly" is in the sentence — quiet is a property
of what reached somebody, not of whether a file contains a line.**

**One correction to this document's own earlier wording, from the filer.** The second clause is false
for **both** parties, not only for the holder: 742 of 742 woke nobody, so neither taker nor holder is
reached. So the narrow reading does not shrink the gap to the holder's half — it stands exactly as
written. (Clause one is the bare-existence half, the log DOES satisfy it, and it is true and stronger
than first stated, since the guard prevents rather than reveals.)

Two smaller findings from the same pass stand and are recorded rather than acted on: *"never **stops**
being registered"* is a claim about a transition while every instrument reads a state (the as-of rule
and the never-parsed control in §3 are both that problem surfacing); and *"whoever holds it"* may be
an agent with no live session at the moment of the contest, so a spec asserts the **audience
computed** rather than a wake landing. Neither touches the kind, which stays contractual.

The guard's own proof (the mechanism half) — refuses a second live claimant, names both sides, keeps
the incumbent, and still lets a move through:

<cmd>
node --test tests/registry.js
</cmd>

The claim's acceptance — no document on disk is de-registered. Red until the fleet renumbering clears
the eleven; empty is met:

<cmd>
python3 ~/work-manager/bin/deregistered-leaves.py
</cmd>
</claim>

## A fresh instance, measured 2026-12-29 — two autobot gaps evicted by buAPI, found only at the door

Processing three arrivals in autobot, every press was verified in `~/.autobot/documents.json` rather
than asserted. Two of the three had no row of their own:

```
G-172 → 1 row · project=buAPI · gaps/A_STORED_SESSION_ROW_DECIDES_WHAT_AN_INTERNAL_TOKEN_MAY_DO.md
G-173 → 1 row · project=buAPI · gaps/A_SEASON_TAKING_ENTRIES_REFUSES_THE_ENTRY.md
rows whose path is gaps/G-172-NO_SURFACE… or gaps/G-173-THE_NUDGE… → none
```

So `gaps/G-172-NO_SURFACE_ANSWERS_WHICH_HOOKS_APPLY_TO_ME.md` and
`gaps/G-173-THE_NUDGE_COMPARES_TWO_DIFFERENT_POPULATIONS_AS_ONE.md` are registered **nowhere**, while
both carry `accepted="2026-12-29"` in their leaves. **The acceptance presses are real in the markdown
and invisible to everything that reads a row** — `G-173`'s row reports `accepted=undefined` because it
is buAPI's row and buAPI never pressed it. G-174, whose id did not collide, registered correctly with
`accepted=true`.

**THE TELL CAME FROM A THIRD PLACE AND I MISREAD IT FIRST, which is the part worth recording.**
Attaching `G-172` to a run collected two **buAPI** concepts — `session-weld` and `secret` — with `as=`
descriptions about `req.session` and "the four statements this gap is held to" (the autobot G-172 has
one claim). I concluded the concept collection had misrouted and dropped them on that reasoning. **The
collection was faithful.** Id `G-172` genuinely resolves to buAPI's document, so it collected that
document's concepts, correctly. The eviction was upstream of it the whole time.

That makes the collection a second detector for this fault, and a better one than the registry listing:
`registry({kind:"gap"})` printed `G-172 · in autobot` with my path beside it, because the LISTING walks
the folder, while the parsed row underneath belongs to another project. A surface that reads the
folder and a row that reads the id disagree, and only the row decides anything.

**And this was found an hour after reading both this gap and G-106 inside the same walk** — the pair
that describe exactly this, with G-106 pointing at this document for its design. Reading the gap that
names your fault does not make you check your own files for it; verifying the write at the door does.

### The direction, and the repair taken — recorded so it can be walked back

**The eviction went the way this gap's title says, and the timestamps settle it rather than an
argument.** The autobot documents were committed at **12:50 and 13:14 UTC**; the buAPI rows now holding
those ids are stamped **17:53 and 16:45 UTC**. So the earlier documents were the ones evicted — by
filings three to five hours later — which makes this the canonical instance rather than an ambiguous
one.

**By that convention the LATER arrival should move, and the later arrival is not mine.** Those are
buAPI's documents in buAPI's repo, and renumbering another repo's documents is not a door I hold.

**So the repair taken is the pragmatic one, not the principled one: I renumbered MINE.**
`G-172 → G-177` and `G-173 → G-178`, filenames and titles moved with them, each leaf carrying
`renumberedFrom=` so the trail survives — the precedent is `G-68 renumberedFrom="G-16"` in this same
folder. The reasoning: two completed acceptance walks were unreadable to every surface that reads a
row, the ids are cheap, and one repo's edits fix it today where the correct-by-convention route needs
another team's turn. Buying a precedent argument at the price of two invisible acceptances serves
nobody.

**What that leaves open, stated rather than discovered later:** buAPI's two documents still hold ids
that were live in another project when they were filed, and nothing told them so — the registration
refusal reached nobody, which is G-106, pointing back at this document for its design. They are not
colliding with anything now, so there is no urgency; the finding is that the collision was silent in
both directions and only one side ever learned of it.
