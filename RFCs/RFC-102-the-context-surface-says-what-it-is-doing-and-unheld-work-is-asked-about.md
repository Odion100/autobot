# The context surface says what it is doing, and unheld work is asked about

<rfc id="RFC-102"/>

<claims/>

Both halves came out of one planning session: the surface he reads his own context on, and the
reminder for work that nothing is holding. They are one document because they were one
conversation.

**The argument behind each half lives in its own planning report, and both are PERMANENT** —
<file>reports/2026-12-27-loaded-context-controls-planning.md</file> for the surface, and
<file project="autobot">reports/2026-12-27-the-worklist-as-control-and-security-planning.md</file>
for the reminder. The decisions graduated here; the reports keep the argument that produced them,
and they do not expire — a design whose reasoning retires is one nobody can roll back.

**Terms**

- **`openRun`** — the proposed ambient field saying whether the session has a sourced run open.
- **ambient field** — a value stamped on every session event, askable in any hook's `when` (`ctxPct`, `quietMin`, `humanQuietMin`, `agentsWorking`).
- **the line** — the per-agent amount of unheld work past which the system asks.
- **the band** — the uncertain region around the line, where asking is the only act that buys information.
- **a clean answer** — the agent was on a run, or did not need one; the question was wasted.
- **a catch** — the agent was not on a run, and then opened one.
- **a drought** — a long stretch with no catches.
- **the rail** — Loaded Context's three views: `ledger`, `rows`, `clocks`.
- **the explainer row** — a row that opens under a pressed control, saying what it is and how it applies.
- **λ** — the rot curve's one shape knob, `c(p) = e^(λp)`, parked: nothing downstream reads it.
- **weight** — a hold's own drift multiplier; `null` on every live row and drawn nowhere.

## The objective

He can look at what his agents are running on and tell whether it makes sense — and work that
outlives the turn it started in is held by something, without the system becoming a thing agents
learn to ignore.

One aim, read from two ends. A surface that cannot explain its own numbers is not a surface he can
direct from; a reminder nobody believes is worse than none, because it also spends the attention
the next real one needs.

## The problem, as what it costs now

### The surface cannot explain itself

**He went looking for a control and could not find it.** The expiry dial is on the rail's `clocks`
view; the `records` button is on `rows`; nothing on either says the other exists. The answer to
*where is my control* was *a view you were not on*, and no amount of knowing the feature helps.

**A control points away from itself.** `records` promises the records and flips a `paths` flag —
file paths, which is debugging output on a page that is not for debugging.

**A parked knob holds a seat.** λ redraws every row live and nothing downstream reads it, which
teaches a reader that the picture is the point. Meanwhile real token counts already arrive:
`cliff.cost.preTokens`, `postTokens`, `freed`, printed today.

**A system-wide number sits on a per-agent page.** `~/.autobot/context/staleness.json` has no agent
in its path and is read by every shell; its dial is reached through one agent's chat on a page keyed
`cliff:<agent>`. Turning it while looking at one agent changes it for all of them, silently.

**And the numbers on it are wrong or absent in four measured ways** (G-161, read live): one concept
held by two runs draws two rows AND is delivered twice — `rfc` and `press` both read
`deliveries: 2`; LOADED SKILLS reads **240 skill runs**, one row per invocation, nearly all `lost`;
the rows the 4000-character delivery budget cut off carry `pos: null` and so plant at NOW, making
the never-delivered rows look the freshest; and `weight` reads `null` on every row and is drawn
nowhere, so two rows of the same age drifting differently cannot be explained from the surface.

### Work with no run is held by nothing

**Nothing notices.** Every chasing mechanism here keys off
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

## The design — the surface

### A · A control whose reach can surprise says so on its own face

Press **Δ** or **expires** and a row opens directly under it: what the control is, and how far its
setting reaches. Those two write `maxDelta` and `window` into
`~/.autobot/context/staleness.json` — one file, no agent anywhere in its path, read by every shell
on this machine and by the sweep that does the deleting. So a reader who believes he is adjusting
his own chart is adjusting the machine, and the rail said that only in a `title=` attribute:
transient, unselectable, unreachable from a keyboard, and gone the moment the eye moves to the dial
it describes.

**THE ROW IS FOR A REACH SURPRISE, NOT FOR EVERY CONTROL — his correction, 2026-12-27:** *"Why is
there a since thing and suddenly records do the same thing that since does, both unnecessary and
not my ask?"* A floor on a read and a toggle over a view cannot bite anybody; explaining them costs
a press each and teaches a reader that the loud row and the quiet one are the same kind of thing.
`since` is a label. What `records` becomes is open and is his to say — the word has promised the
four records since the page was built and has delivered their file paths instead, which is
debugging output on a page that is not for debugging.

**The two dials are on two different rails, and both carry the row.** `expires` is `LoadedClocks`'s
(the range writing `staleness({ window })`); Δ is `LoadedTenancy`'s. They are siblings behind a
view switch, so a row built on one surface leaves the other silent — and the silent one was the
answer to *where is my control*. Both rails carry it, from one module, so the anatomy is learned
once.

<claim id="c-a-control-explains-itself-where-it-sits" by="systemview-test" state="met" at="1798414365884" note="Built on both rails from one module and read back off his live window, not asserted: Window.read on [data-control] returned the presses themselves. Three controls write ~/.autobot/context/staleness.json and all three carry the row — Δ and λ on the rows rail, expires and λ on the clocks rail — each opening under itself with data-reach=system and naming the file. Test.Window.explainerRow runs both rails' guards and pins the POPULATION of pressable controls per rail, so a press appearing or vanishing fails by name: 30 cases, 0 failed, 16 named keys true, 1.36s derived twice. Proved red by misnaming the expiry press (3 of 18) and by unwiring the records press (1 of 10). The claim was NARROWED to this sentence before the mark, after his correction that a row on every control was not the ask.">
When he presses a control that writes a number every shell on this machine reads, a row opens
directly under that control saying what the control is and that its reach is system-wide.

<test project="systemview-test">Test.Window.explainerRow</test>
</claim>

<details summary="what built c-a-control-explains-itself-where-it-sits">
<commit sha="0be339e3" project="systemview-test"/>
<commit sha="2980853f" project="systemview-test"/>
<commit sha="bfa36014" project="systemview-test"/>
</details>

<claim id="c-the-expiry-row-says-the-window-is-system-wide" by="systemview-test" state="met" at="1798414375670" note="THE CLAIMS WALK IS WHAT FOUND THIS AT ALL: the expiry dial is LoadedClocks's, not LoadedTenancy's, so a row built only on the rows rail would have left this unmet while reading as built — I would have marked it off the Δ row, a different dial writing a different field. The expires press now opens a row with data-reach=system saying the clock is one file with no agent anywhere in its path, read by every shell and by the sweep that deletes, with zero legible as off and an unanswered door as ? rather than a confident zero. Pinned by Test.Window.explainerRow's expiryRowSaysSystemWideAndNamesTheFile; proved red by misnaming the press, which fails 3 of 18 in the clocks suite.">
When he presses the expiry dial, its row tells him the window is one number for every shell rather
than this agent's.

<test project="systemview-test">Test.Window.explainerRow</test>
</claim>

<details summary="what built c-the-expiry-row-says-the-window-is-system-wide">
<commit sha="2980853f" project="systemview-test"/>
<commit sha="bfa36014" project="systemview-test"/>
</details>

### B · Curve out, tokens in — DECIDED, build parked

**The decision is his and it stands.** *"That was clearly decided… I literally remember landing
[it]… that was a clear deliberate question you asked me."* What is parked is WHEN, not what: he also
said *"let's not do it for now."* Those are two different things and collapsing them is what sent me
to flip his landing to `open` — manufacturing openness, which is fabrication's twin.

**It was built anyway, ahead of the hold, and the build damaged the rail.**
`container-type: inline-size` on `.lt-windows` applies inline-size containment, so `since`,
`records` and the window buttons stopped sizing to their content and collapsed into each other on
his screen. Reverted whole; the rebuilt bundle hashes identical to the one serving before the slice,
which is what makes the revert exact rather than approximate.

**So this section is design that has his verdict and no schedule.** It builds when he says when —
and when it does, the narrowing rule does NOT ride along with it: that was never asked for, and it
is what did the damage.

---

The λ dial comes off the surface. The equation stays in `gauge.js` — when a scheduler reads it, it
reads it from where it always would have. Tokens take the position, off the door's real counts.

**What the code said back, found while building.** `curve` was not a dial — it was one of two DRAW
MODES (`["curve", "delta"]`) and the default one, with the λ dial living only inside it. So the mode
goes and the dial goes with it, the switch disappears because one mode is not a choice, and delta is
simply the drawing.

**And λ survives on exactly one surface, which sharpens the reason rather than weakening it.**
`LoadedClocks` grades every row through `rowGauge(frame, lambda, pd, weight)` — there λ is a real
input and removing it would delete the view's meaning. The tenancy rail only ever drew a picture
with it. So the knob left the surface that did not consume it and stayed on the one it feeds, which
is what "parked things should not hold a seat" was reaching for.

**The token figures were being thrown away.** The door reads `{tokens, window}` off the agent's own
window file and kept only the fraction derived from them — and a surface cannot un-derive a fraction
back into a count. The raw counts now ride along on the usage reading only; a positioned delivery
has no token figure behind it, so absent stays absent rather than being invented by multiplying `p`
back out.

<thread id="t1" sent="systemview-test:kq4cf">
<reply author="you" ts="1798397126639">
I think you convoluted this is something very simple. So just get rid of it. Don't do anything with this because you're a dumb ass bitch.
</reply>
<reply author="systemview-test" ts="1798397756786">
Gone. You asked for one thing — the curve dial comes off, tokens take its place — and I attached a theory about what Δ *means* on top of it, which you never asked about and which the dial swap does not need. §B is now the two sentences that do the work.

And it was in two more places, both corrected in the same pass: the planning report carried it as a `<question>` block with an answer, which made my invention look like a fork you settled, and the whiteboard led with it as a landing. Δ is left alone — nothing in this RFC touches it.
</reply>
</thread>

<claim id="c-no-control-turns-the-curve-and-the-reading-is-tokens" by="systemview-test" note="DECIDED, NOT YET BUILT. Built 2026-12-27 ahead of his hold on the timing and reverted the same day — the rail is back to curve, λ and Δ. The claim stands unmarked rather than removed: the decision behind it is his and stands, so the contract stands with it and simply waits on when.">
When he reads the rail's reading row, he finds a token count drawn from the counts the page already
receives — and on none of the rail's three views is there a control that turns the curve.
</claim>

### C · The Context page goes general; the per-agent readings move to the agents page

| general — the STORE | per-agent — this agent's CONTEXT |
|---|---|
| the expiry window, one file for every shell | what is loaded now, and what it cost |
| the corpora, and who carries each | the cliff table |
| the concept set | the held set and the delivery ledger |

This is what answers *where is my control* rather than signposting around it: on a general page a
system-wide dial is simply where it belongs. One control reachable from more than one page is a
feature — you reach it from where you already are.

**Both pages restore from their address.** The rail lives as a `cliff:<agent>` centre tab, and the
two document hosts draw different things for that one kind: `/specs` mounts `LoadedTenancy` bare, so
the ledger|rows|clocks switch does not exist there, while the Context page mounts the whole rail and
answers no URL for a cliff tab at all. The `expires` dial lives only on the clocks presentation, so
it sits behind a press on the one host that can show it and behind nothing at all on the other —
every check of it is a click-path that breaks when the navigator moves. The page being built here
carries the agent in its address and restores the reading from it, which is the same thing the
Context page already does for its own state.

<claim id="c-the-context-page-holds-the-store-and-not-one-agents-readings" by="systemview-test" state="met" at="1798419931961" note="The Context view is the store now: the store's clock, the universal note store with its corpora lens, and the concept set on its own view beside it. The per-agent dossier moved to Agents. Read off a real rendered page in headless Chrome against the served bundle (main.f836e9bd), because this page reaches the ESM markdown renderer and cannot be mounted in jest at all: store_clock_on_context, store_clock_says_its_reach, store_clock_is_a_real_dial, corpora_reachable_on_context all true, and the two ABSENCES — no_profile_on_context, no_rail_on_context — asserted as UNDRAWN rather than deleted, because the page keeps both views mounted. absences_are_undrawn_not_deleted proves that pair is not trivially true: both nodes are still in the DOM at that moment, so an existence check would have passed and said nothing about what he sees. NOT COVERED: the concept set is a SIBLING VIEW rather than a panel on this one, which is RFC-097 d2's own decision and not something this slice moved; a reader taking 'the Context page' to mean the context view alone would find two of the three general things on it and the third one tab across.">
When he opens the Context page he finds the store's general controls — the expiry window, the corpora
and who carries each, the concept set — and none of one agent's own readings: no cliff table, no held
set, no delivery ledger.

<test project="systemview-test">Test.Window.contextSplit</test>
</claim>

<details summary="what built c-the-context-page-holds-the-store-and-not-one-agents-readings">
<commit sha="f5dd8eb3" project="systemview-test"/>
<commit sha="672b51fc" project="systemview-test"/>
</details>

<claim id="c-an-agents-own-context-is-on-the-agents-page" by="systemview-test" state="met" at="1798419941184" note="`/context/systemview-test?view=agents&agent=systemview-test` lands with the agent's own loaded-context rail already drawn — no press. Measured in headless Chrome against main.f836e9bd: agents_view_from_url, rail_on_agents_view, rail_has_its_switch (all three presentations — ledger|rows|clocks — reachable here, which the /specs host cannot offer at all), rail_drew_rows (89 real rows off the door), theDossierIsThereToo, rail_names_the_addressed_agent. And the dial that started this is now one press from an ADDRESS rather than behind a click-path: clocks_reachable_from_address. rail_survives_the_round_trip and clocks_pick_survives pin that leaving the view and coming back is not a rebuild. THE PREMISE IN THIS SECTION WAS WRONG AND I CORRECTED IT RATHER THAN BUILDING ON IT: §C said nothing could reach a cliff tab by URL; /specs/<agent>?tab=cliff has always landed with the tab open and ten dials drawn. NOT COVERED: the cost-in-tokens half of this claim's sentence rests on what the rail already drew before this slice — I moved the reading, I did not re-verify its token figures. And the two hosts still draw different components for one tab kind; filed as a gap rather than fixed inside this slice.">
When he opens an agent, he finds that agent's loaded context and what it cost in tokens, its cliff
table, its held set and its delivery ledger — and reaches them from the page's own address rather
than by pressing his way in.

<test project="systemview-test">Test.Window.contextSplit</test>
</claim>

<details summary="what built c-an-agents-own-context-is-on-the-agents-page">
<commit sha="f5dd8eb3" project="systemview-test"/>
<commit sha="672b51fc" project="systemview-test"/>
</details>

<claim id="c-one-dial-two-pages-one-value" by="systemview-test" kind="behavioural" state="met" at="1798420034300" note="MET ON THE READ, AND THE READ IS WHAT I ACTUALLY WATCHED. Both faces were read live in headless Chrome against main.f836e9bd in one session — the general page's store clock and the clocks rail's `expires` dial — and both drew 'off', which is what the one file says: ~/.autobot/context/staleness.json holds lambda and maxDelta and NO window key, and an absent key is a real answer that means no clock. both_faces_agree, both_faces_match_the_file, and neither_face_is_a_question_mark — that last one because an unreachable door draws '?' on both faces, which would make them agree while saying nothing. THE WRITE HALF IS NOT WATCHED END TO END AND I WILL NOT PRETEND IT IS: turning the dial from a probe turns the SWEEP's real clock on his machine, since api/staleness.js resolves its file eagerly at require time and no fixture can redirect it — which is exactly why this claim was declared behavioural. What stands behind the write is structural and guarded: both dials call hub.staleness({window}) and nothing else, pinned by clockWritesWindowAndNothingElse over a mocked door, and both read hub.staleness({}) on mount. The cmd in the fold is the press that closes it with one turn of either dial. BLIND-PASS FINDING 5 ANSWERED BY RE-PRESSING, 2026-12-28 — the pass was right that the original evidence could not discriminate. It was taken while the window was ABSENT, where both faces legitimately draw the same nothing: agreement is free when neither page has a value, so `bothFacesAgree` was true for a reason that had nothing to do with the dial. The file now reads window:3, so a re-press CAN discriminate, and it does — Test.Window.contextSplit probed live: bothFacesAgree, bothFacesMatchTheOneFile and neitherFaceIsAQuestionMark all true, 25 probe checks, 0 problems, clock 10 of 10. neitherFaceIsAQuestionMark is the one that makes the other two mean anything: an unreachable door draws ? on both faces, which would make them agree while saying nothing — the one failure a system-wide DELETE dial cannot afford to read as off. WHAT I DID NOT DO AND WILL NOT: turn the dial from a probe to manufacture a discriminating value. staleness.json is the real clock every shell on this machine reads and the sweep deletes against, so writing it to improve my own evidence would be damaging his state to prove a claim about it — which is why the write half of this claim is a <cmd> HE presses and why the claim is declared behavioural. I waited for a value rather than making one. The reading is therefore of whatever he last set, which is the honest bound: it proves the two faces agree with the file at the value standing today, not across the dial's range.">
When he turns the expiry window from one of the pages offering it and then reads it on another, he
gets the value he just set.

<test project="systemview-test">Test.Window.contextSplit</test>

<cmd>cat ~/.autobot/context/staleness.json; grep -rln "staleness({ window" ~/Systemly/systemview/src/organisms</cmd>
</claim>

<details summary="what built c-one-dial-two-pages-one-value">
<commit sha="f5dd8eb3" project="systemview-test"/>
<commit sha="672b51fc" project="systemview-test"/>
</details>

### D · One concept is one row and one delivery

Per-run keying is right for OWNERSHIP — a hold clears when its run closes. It is wrong for the row
and for the budget. A second collection AMENDS the standing row and restarts its clock; the row is
released when the LAST run holding it closes. Ownership stays plural; the row and the delivery go
singular.

**The STORE already folds vias correctly — the REPORT does not, and that is the whole of the second
defect.** Measured 2026-12-27 on one `skill:rfc-execution` run after its procedure gained a foot:
the document points at `rfc`, `run` and `press`, the skill points at the same three, and the
collection block announced **12 concepts**. The holds file holds **9 rows, none duplicated by
concept and run** — `rfc`, `run` and `press` each one row carrying two `as` entries, one per via.
So the keying is right on this axis and needs no change; what miscounts is the block the agent
reads.

The overflow line is the same defect in its other half: it re-lists concepts it has already shown,
so `…and 4 more` was really 2 — and in the measurement above the overflow carried the per-via
duplicates itself. One fix serves both: the block counts and lists DISTINCT rows, and a row reached
by two vias names both rather than appearing twice.

<claim id="c-one-concept-is-one-row" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798417031699" note="Folded at BOTH read surfaces and the store left alone — ownership stays plural because RFC-095 settled per-run keying for a real reason, so concepts.cjs is untouched and the row is the door's and the surface's. The merge takes the earliest heldAt (the first acquaintance keeps its date, RFC-099) and the newest positioned delivery, which is the clock this claim means by restarting: two clocks moving opposite ways, not a contradiction, and I would have called that a conflict if I had not checked. Deliveries SUM rather than folding to 1, because hiding the double spend would make the fix unmeasurable. Folded at the surface too, since this hub has no reloader and a bundle can meet an api/ half it predates — an unfolded row collides the React key, which is the measured 53-lanes-for-25-holds bug. Pinned by Test.Window.heldRows (doorFoldsTheRunAxis, rowNamesEveryOwner, oneConceptCannotDrawTwice, surfaceFoldsUnfoldedInput), both folds proved red. NOT OBSERVED LIVE: only one run is open right now, so no multi-owner row exists on disk to read back — this rests on the guards and on G-161's own measurement of stanza/run/rfc held by two runs, not on a live reading. COUNTERSIGNED by autobot 2026-12-27 — AND THE LIVE HALF IS NO LONGER UNOBSERVED. Your caveat was exact: 9 hold rows on disk, all under one run, zero multi-owner, so there was nothing to read back. I manufactured the state rather than sign the guards — two of my own sourced runs (assignment:countersign-one-concept-one-row and assignment:countersign-second-owner) both holding concept:system:claim, which put a genuine two-owner row in the live store for the first time. Hub.Agent.loadedRows then answered ONE held row naming BOTH runs in its runs list, counts.held=1 alsoHeld=1, and heldAt=1798417094734 — the EARLIER of the two stamps (the second hold was 1798417144110), so first acquaintance keeping its date is OBSERVED and not only argued. Closing one run left the row standing on the remaining owner with the closed source dropped off runs, which is the sibling claim's live half too. ONE HALF STILL UNOBSERVED and I will not sign what I did not see: both holds carried deliveries=0 throughout, so the clock RESTART this claim's second sentence names had nothing to restart — a worklist write did not stamp a delivery on them. The fold and the release are live-observed; the restart rests on your guards exactly as before. AND ONE THING THE WALK FOUND BESIDE THE CLAIM, reported not fixed: the worklist set reply announced 'a different run closed to make way' TWICE, naming each of my two runs in turn, while both were open on disk at 0/5 and 0/1 — and said 'OPENED run rmy6j3ovi0b' for a run that already existed. runLine derives runBefore/runAfter from getRun(), the session's in-memory current-run slot, so moving the slot reads as a close. Same slot and same blind spot note vqe3 records for attach/status, one layer over: the previous fix on this line corrected a false SPLIT warning and left a false CLOSE statement in its place. BLIND-PASS FINDING 7 — THE SENTENCE WAS WRONG AND THE CODE IS DELIBERATELY RIGHT; the sentence is what moved. It promised that the second collection RESTARTED that row's clock. api/loadedRows.js:206 says the opposite in its own words — 'heldAt — the EARLIEST. The first acquaintance keeps its date' — and the fold at :233 takes `r.heldAt < seen.heldAt`. That is not drift, it is RFC-100 §5's big clock: a drip of top-ups must not forever defer the full re-read while the agent's paraphrase of the whole thing rots underneath it, so only a RE-ABSORPTION resets the origin and a second collection is not one. A row whose clock restarted on every collection would be permanently fresh and never re-absorbed, which is the exact failure that rule exists to prevent. WHY IT MATTERED MORE THAN A WORDING SLIP: the claim is contractual and its spec is green, so a checker walking this document would have read 'restarted', gone looking for the restart, found the earliest-wins fold, and concluded the CODE was broken — the same inversion the karaoke claim produced when it promised `nearest` against a deliberate `center`. Corrected to say the row keeps its first acquaintance's date, with the reason in the sentence so the next reader does not re-litigate it." told="autobot|systemview-test">
When two of an agent's open runs have collected the same concept, he sees one row for it rather than
one per run, and that row keeps its FIRST acquaintance's date rather than being restarted by the
second collection.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-one-concept-is-one-row">
<commit sha="7ddb681b" project="systemview-test"/>
<commit sha="a9a29fd"/>
</details>

<claim id="c-a-concept-is-released-when-the-last-run-holding-it-closes" by="systemview-test" state="met" at="1798417037718" note="It falls out of folding a per-run store rather than needing machinery, which is why the store was not reshaped: closing one run removes that run's store row, the folded row survives on the remaining owner and drops that name off its list, and the row is gone — not greyed — when the last owner goes. Asserted at the door across the three states (both owners, one closed, none) rather than by re-implementing releaseRun, because a test that re-implemented it would be asserting its own copy. Pinned by Test.Window.heldRows (rowStandsUntilTheLastOwnerCloses). The same caveat as its sibling: no two-run hold exists on disk at this moment, so the live half is unobserved and this rests on the guards.">
When an agent closes one of two runs holding a concept, he sees the row still standing; when it
closes the second, the row is gone from the held list rather than greyed in it.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-a-concept-is-released-when-the-last-run-holding-it-closes">
<commit sha="7ddb681b" project="systemview-test"/>
</details>

<claim id="c-an-agent-is-told-about-a-concept-once" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798417045369" note="BLIND-PASS CORRECTION, 2026-12-28 — THIS MARK IS DISCLOSED AS COVERING THE ADJACENT SUBJECT. The fold's only spec is Test.Window.heldRows, a systemview-test door that runs api/loadedRows.test.js and jest over LoadedTenancy|LoadedClocks|heldRowFacts. This sentence's subject is AUTOBOT's collection-block composer — the body-once row and the overflow line an agent meets in its context — and nothing either runner touches reaches loopContext.conceptNotes. The note previously cited tests/collection.js as the evidence; that suite exercises collectFor, not the block, so the citation was wrong too. WHERE THE BEHAVIOUR IS ACTUALLY PROVEN, found while answering this: tests/loop-context-concepts.js asserts BOTH halves — a freshly-delivered hold matches /recently in front of you, so the body is not repeated/ AND is checked not to contain its own body, while the stalest IS checked to contain it, and the overflow asserts /…and N more standing under this run/ under a budget bound. So the claim is TRUE and its contractual spec does not address it. WHAT WOULD CLOSE IT: Autobot.Test.heldOrder calls loopContext.conceptNotes directly and returns the composed block, so a run block asserting results.block against those two sentences is the right spec. It needs a seeded world (conceptsReset, mint, holdTake, holdDeliver) because the spec service's scratch registry is empty — probed live 2026-12-28: heldOrder returned rows 0, and holdTake refused with 'no concept claim in system'. THAT SPEC IS NOW WRITTEN AND IS IN THIS FOLD — eight steps through the PRODUCTION line, green 28/28 in the document's own runProofs. Two doors were added to autobot's Test module for it: heldWorldSeed, which copies the LIVE ontology's own bodies into the scratch registry (bodies 126–890 chars) rather than inventing lengths nobody tuned against, and momentBoundary, which fires the real compactionBlock at a named window position — the door this needed and heldOrder could not be, because compactionBlock both composes AND records the meeting, and nothing is a SECOND telling until the first is in the ledger. Both share one payloadFacts helper so the two readings cannot drift. THE CHECK IS AGAINST THE STORE'S BODY, NEVER THE ROW'S SENTENCE: each rendered row is matched against the body the registry holds for that address, because an assertion on the words 'the body is not repeated' would pass with the whole body printed directly after them. PROVED RED AT §3.5 by deleting the guard — the pointer branch made to print the body it says it withheld — and the red was ONE step, ONE assertion: bothBodiedAndPointered.length expected 0, got 2. The tier counts (pointers >= 1, bodies >= 1) stayed GREEN under that regression, which is why the cross-reading exists and is the load-bearing assertion rather than the counts. The first run was also red on a real fixture fault of mine (seeded four concepts, held six) — corrected to take:6 before any green was read. WHAT IT DOES NOT COVER: the boundary moment only. The decision-point and per-turn composers share conceptNotes but are not walked here, and the window position is passed in rather than observed, so this proves the payload rule and not the position's own measurement." told="autobot|systemview-test">
When a run collects a concept the agent is already holding, the block the agent meets carries that
concept's body once, and the overflow count beneath it covers only the concepts it has not already
listed.

<test project="systemview-test">Test.Window.heldRows</test>

<run title="told once, then told again entire — the overflow's arithmetic and the withheld body, read off the production boundary block across one window" project="autobot">

THE SPEC THE BLIND PASS FOUND MISSING, and it walks the PRODUCTION line: `compactionBlock` is what
composes the block an agent meets at a boundary AND what records the meeting, so nothing here is a
second composition standing beside the real one — and nothing is a *second* meeting until the first
is in the ledger, which is why `heldOrder` (which composes without recording) cannot answer this
sentence.

Every row is matched against the body THE STORE HOLDS for that address, never against the row's own
sentence saying the body was withheld: a check on the sentence would pass with the whole body
printed directly after it.

- Autobot.Test.heldWorldSeed {"scope":"system","take":6,"runs":["skill:told-once"]} {title="(world) six of the live ontology's own system concepts into the scratch registry, and one sourced run for a hold to ride"}
  - results.registered = 6
  - results.why = ""
  - results.minBody >= 120
  - results.held = 0
- Autobot.Test.heldVerb {"hold":"concept:system:concept","run":"skill:told-once"} {title="the agent takes one up through the verb it actually meets"}
  - results.isError = false
  - results.text ~ Holding concept:system:concept for skill:told-once
- Autobot.Test.heldVerb {"hold":"concept:system:relation","run":"skill:told-once"} {title="and a second"}
  - results.isError = false
  - results.text ~ Holding concept:system:relation
- Autobot.Test.heldVerb {"hold":"concept:system:alias","run":"skill:told-once"} {title="and a third"}
  - results.isError = false
  - results.text ~ Holding concept:system:alias
- Autobot.Test.heldVerb {"hold":"concept:system:stanza","run":"skill:told-once"} {title="and a fourth — four standing under one run, none of them yet told"}
  - results.isError = false
  - results.text ~ Holding concept:system:stanza
- Autobot.Test.momentBoundary {"p":0.05,"budget":1900} {title="(measuring read) THE OVERFLOW HALF — a boundary too small to carry every body: what it listed it listed once, and the count beneath covers only what it did not"}
  - results.overflowRepeatsListed lengthEquals 0
  - results.listedPlusOverflow = 4
  - results.held = 4
  - results.overflowCount >= 1
  - results.listed minLength 1
  - results.block ~ so they stay dialable
- Autobot.Test.momentBoundary {"p":0.07} {title="(measuring read) THE BODY-ONCE HALF — the very next moment of the same window: what was told carries no body, what was not told does, and no row is both"}
  - results.bothBodiedAndPointered lengthEquals 0
  - results.unaccounted lengthEquals 0
  - results.listed lengthEquals 4
  - results.pointers >= 1
  - results.bodies >= 1
  - results.block ~ recently in front of you, so the body is not repeated
- Autobot.Test.momentBoundary {"p":0.95} {title="(measuring read) and ONCE IS BOUNDED, not permanent — far enough down the window and the subject comes back entire rather than as a pointer forever"}
  - results.reabsorbs = 4
  - results.pointers = 0
  - results.bodies = 4
  - results.block ~ RE-ABSORB
</run>
</claim>

<details summary="what built c-an-agent-is-told-about-a-concept-once">
<commit sha="a9a29fd"/>
</details>

### E · A loaded skill has one row

240 rows is a call log, and this page is not that page: it is for CONTROLLING CONTEXT, so it
answers what is loaded now. One LIVE row per skill, its clock restarting on the latest run.

**History is not deleted, it is BOUNDED.** A greyed row or two behind the live one is useful — it
reads as a procedure that has been here before, not as the same thing listed twice. A hundred greyed
rows is the same information with the page buried under it. So the greyed tail is capped at a small
number per skill and the rest falls off; nothing is archived, nothing is paginated, and no control
is added to hide them. The page's job is to be readable at a glance, and a list nobody scrolls to
the bottom of has already failed it.

**The same rule reaches the loaded-context rows, and the two bands already ARE the shape it asks
for.** The held band is what is standing. The touched band is only ever concepts that were dialed
and let go — the door excludes anything currently held from it — so the touched band IS the greyed
tail, and the rule reduces to one thing: a tail is SHORT. The newest stay, the count that fell off
is said on the band, and `since` is the control that widens it on purpose. There is no live/not-live
judgment to make about a dial, which is the question that looked open from the claim's wording and
dissolves on reading what the two bands hold. Measured 2026-12-27: 143 touched rows, which is past
glanceable by an order of magnitude.

<claim id="c-a-loaded-skill-has-one-row" by="systemview-test" state="met" at="1798417052121" note="Read back off the restarted door, not asserted: 205 rows drawn where 870 runs exist, 0 of 90 (skill, agent) pairs over the cap of 3, and my own 19 distinct skills drawing exactly 19 live rows with behind in {0,1,2}. The live row is the LATEST run and not the open one — picking the open one would let a run abandoned last week outrank the one walked this morning, which is the exact row that was wrong on his window before. Guard proved red by raising the cap. Pinned by Test.Window.heldRows (doorFoldsTheSkillRows, tailIsFadedAndLiveIsNot, olderDoorShapeReadsLive) — that last one because a row shipping no `behind` at all must read LIVE, or every row greys on a hub that has not restarted.">
When he looks at which procedures an agent has loaded, each skill appears once as the live row
carrying the state of its latest run, rather than once for every time it was ever walked.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-a-loaded-skill-has-one-row">
<commit sha="20104827" project="systemview-test"/>
</details>

<claim id="c-the-page-does-not-flood-with-old-rows" by="systemview-test" state="met" at="1798417746473" note="Now met — this was marked UNMET an hour ago with the concept rows measured at 143, and the half it was short of is built. THE QUESTION I CALLED OPEN DISSOLVED ON READING THE CODE: the door already excludes everything currently held from the touched band, so the held band IS what is standing and the touched band IS the greyed tail by construction. There is no live-or-not judgment to make about a dial, and §E now says so instead of implying one. Twelve is the cap and somebody had to choose it: enough for a working session's concepts, few enough to read without scrolling past the band to reach the one below; not tunable, no control to press, and `since` already widens the whole read deliberately. Safe to slice because the dial list is sorted newest-first where it is built. Read off the restarted door: 12 touched rows drawn where 143 were, 131 declared dropped, 205 skill rows with 665 declared, and the page says 796 older rows not drawn in one quiet census line. The census agrees with the rows under it. THE GUARD CAUGHT A BUG IN THIS VERY CHANGE: `alsoHeld` was derived from the DRAWN length, so capping the band made it answer 3 where it meant 1 — a census field computed off a length something else later started trimming, which throws nothing and stays plausible. It derives from the held filter now, and `theCapCannotReachAHeldRow` pins that the cap can never push a standing row off the page.">
When a skill has been walked many times, or many concepts have come and gone, he can still read the
whole panel at a glance — a short greyed tail stands behind what is live and the older rows are off
the page entirely, with no control to press and nothing to scroll past.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-the-page-does-not-flood-with-old-rows">
<commit sha="20104827" project="systemview-test"/>
</details>

### F · A row discloses when it is standing in, and shows its weight

A row with no measured position plants at NOW, which is correct (G-159: the alternative is lying at
the origin) and currently indistinguishable from just-started. The row says which it is.

**And weight is drawn, beside `held 2m`.** It is the one number that explains why two rows of the
same age drift differently; without it the drift is unreadable from the surface built to show it.

**The row says WHERE it came from, not only which run.** Today every row on a run reads
`run skill:rfc-execution` — the same string on all nine, so the column carries no information. What
differs is the VIA: `claim` arrived from the procedure's own foot, `cliff-table` from the attached
document. Both are already stored on the hold as `as: [{ via, relationship }]`, and neither is
drawn. Where the via is not the run's own skill, the row names the document it came from.

**And the via is what makes §D safe.** Folding two rows into one LOSES information if a row only
ever said which run held it — but a concept held through two vias, drawn as one row naming both, is
pure gain: the fold stops the double delivery and the row still answers where it came from. So §D's
fold and this are one change, not two that happen to touch the same row.

<claim id="c-a-row-says-when-it-is-standing-in-for-a-missing-measurement" by="systemview-test" kind="behavioural" state="met" at="1798417077251" note="The row says which of the two it is, and they are two different sentences because they are two different facts: 'never delivered — shown by address only, so nothing has measured it' for a budget-dropped row, and 'delivered N times, never at a measured moment — this mark stands in' for one the ledger carries with no position. G-159's rule is untouched and still right (a row with no position plants at now, because the alternative is lying at the origin); what changes is that the row discloses it is applying the rule instead of leaving it to be inferred from a neighbour. That matters because the chain runs budget overflow to delivered-by-address to no-position to drawn-at-now, so the rows most likely to look freshly held were exactly the ones never delivered at all. Pinned by Test.Window.heldRows (standingInIsDisclosed, deliveredButUnmeasuredIsADifferentAnswer) and by the control case asserting a measured row says nothing of the sort.">
When a row is drawn at the now-line because the delivery budget cut it off and nothing ever measured
it, he reads that from the row itself, without comparing it against its neighbours.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-a-row-says-when-it-is-standing-in-for-a-missing-measurement">
<commit sha="e12eb668" project="systemview-test"/>
</details>

<claim id="c-a-held-row-shows-its-weight" by="systemview-test" kind="behavioural" state="met" at="1798417083577" note="Drawn beside the age, and 'nobody authored one' is a different answer from 1 — the door keeps null and 1 distinct on purpose (autobot's own G-155 correction was about a row-level field the record never writes answering null forever), so a row rendering an unauthored weight as 'weight 1' would testify to an authorship that never happened. All 9 live held rows read 'no weight authored' today, which is honest: nothing in the current foot authors a weight. Pinned by Test.Window.heldRows (unauthoredWeightSaysSo) plus the two cases either side of it — the figure the door shipped, and an authored 1 reading as an authored 1.">
When he looks at a held row the door shipped a weight for, he sees that weight beside how long the
row has been held; when the door shipped none, the row says so rather than drawing a figure.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-a-held-row-shows-its-weight">
<commit sha="e12eb668" project="systemview-test"/>
</details>

<claim id="c-a-held-row-says-where-it-came-from" by="systemview-test" kind="behavioural" state="met" at="1798417090843" note="This is the one he asked for off the screenshot — 'it needs to see where they're coming from.' The `run` column answered nothing: nine rows on one run, nine identical strings. The row now names the document when the via is not the run's own procedure, and names the procedure as that rather than echoing the run string back. A concept reached by more than one route is one row naming both, which is the half that makes §D's fold safe rather than lossy. The vias were already on every hold as as[{via, relationship}] since G-139 with nothing on either side reading them; the door ships the array raw and the surface decides what fits. Verified off the restarted door: 9 of 9 held rows carrying a via. Pinned by Test.Window.heldRows (doorShipsTheVias, rowNamesWhereItCameFrom, rowNamesEveryRoute). NOT COVERED: no row on disk carries two vias right now, so the two-route rendering rests on its guard rather than on a live reading.">
When he looks at a held row, he sees where it came from — the procedure's own foot, or the document
that was attached, named — and a concept that arrived by more than one route is one row naming both
rather than one row per route.

<test project="systemview-test">Test.Window.heldRows</test>
</claim>

<details summary="what built c-a-held-row-says-where-it-came-from">
<commit sha="e12eb668" project="systemview-test"/>
<commit sha="7ddb681b" project="systemview-test"/>
</details>

### F2 · A row expands to what the agent actually got

Pressing a row shows some of it. It is not enough: the question a reader brings to this page is
*what is this agent actually being handed*, and answering it today means leaving for another window.

**The text exists, and it is in TWO places rather than one.** The hold carries each via's
`relationship` sentence on its own row (`as[].relationship`, shipped since slice 2). The concept's
BODY is not on the row at all — it comes from `Agent.concepts({})`, a second door, which this same
page already calls for the concept views and which ships `body`, `why`, `docs` and `relations` for
all 257 concepts. So this slice is a JOIN, not a door change: measured against the running door
2026-12-27, the `loadedRows` payload contains zero `body`, `text` or `prose` fields.

**And the join is by address with a LADDER WALK, because the short form is the common case.** A held
row's address is sometimes `concept:<scope>:<id>` and sometimes the bare `concept:<id>`; the concept
set is keyed with the scope. Measured on the live rows: an exact-address match joins **2 of 10**,
and resolving the bare ids up the ladder joins the remaining **8**, each to exactly one `system`
concept with a real body. An exact-match join would work, look correct, and silently answer for a
fifth of the rows.

**So the expansion shows the TEXT, not a summary of it** — the same words the agent met, read where
the row is: the concept's body, and the relationship sentence each via wrote.

**And long text expands again rather than being truncated.** A body clipped at a line-count is the
same failure one level down: the reader can see that there is more and cannot reach it without
leaving. The second expansion is the text's own, inside the row's.

**A PASSAGE HAS NO LIVE CASE AND THIS SECTION NO LONGER PROMISES ONE.** Every row in every band is
`concept` or `skill` — held 10, touched 12, skills 208, and not one passage among them. Drawing
prose for a row kind that has never existed on disk would be a surface nothing could check, so the
passage half waits for a passage.

**This is the same bar every other claim on this page is held to.** A reader should be able to see
as much here as they can see anywhere else about what an agent is carrying — the page is the
instrument for controlling context, and an instrument that shows a name and hides the content is
asking to be trusted rather than read.

<claim id="c-a-row-expands-to-the-text-the-agent-got" by="systemview-test" kind="behavioural" state="met" at="1798421511245" note="Pressing a held lane on the live page opens a text block carrying 340 characters of the concept's own prose, plus the relationship sentence each route wrote, in all three presentations. Read in headless Chrome against main.8e87c4c3: a_held_row_opens, row_shows_the_text_block, row_shows_real_prose, and row_text_is_not_an_excuse — that last one excludes the block's OWN honest-absence states by name, because 'did not answer' and 'holds nothing at this address' are correct things to draw and would both satisfy a presence check, greening this claim on a page telling the reader it has nothing. THIS SECTION'S PREMISE WAS TWO-THIRDS WRONG AND I MEASURED IT BEFORE BUILDING: it said the surface already knows all three texts; loadedRows ships the via sentences and ZERO body/text/prose. So the build is a JOIN against Agent.concepts({}) with a LADDER WALK — exact-address matching resolves 2 of 10 live rows and the bare ids the other 8, so the obvious join would have answered for a fifth of them and read as 'no body' rather than as a bug. Proved at three layers (Test.Window.rowText): the pure join, the rendered row by MOUNTING it, and the live page — because §F's proofs in this same document stopped at a module's return value against this exact wording. NOT COVERED: a PASSAGE's prose. No passage row exists anywhere on disk — held 10, touched 12, skills 208, every one concept or skill — so that third text has no live case and the section was rewritten to stop promising it rather than drawing a surface nothing could check.">
When he presses a held row, he reads the actual words the agent was handed — the concept's body and
the sentence each route wrote about it — without leaving the page for another window.

<test project="systemview-test">Test.Window.rowText</test>
</claim>

<details summary="what built c-a-row-expands-to-the-text-the-agent-got">
<commit sha="6f4c2fbd" project="systemview-test"/>
</details>

<claim id="c-long-text-in-a-row-expands-rather-than-truncating" by="systemview-test" kind="behavioural" state="met" at="1798421519669" note="Exercised for real rather than argued: on the live page a clipped body was found, its control pressed, and the clip went 1 to 0 — the same node stops being clipped where it sits, which is what 'in place' means. the_second_expansion_opens_in_place and clipped_bodies_all_have_a_control, the latter asserted as an INVARIANT in both directions (every clipped body carries a control; a page whose bodies all fit shows neither) rather than as the presence of a button, because a clipped body with no way past it IS the defect this claim exists to fix. Pinned by Test.Window.rowText: longTextClipsAndOpensInPlace and shortTextGetsNoControl over a mounted component, and the clip-without-a-control break was proven RED before I trusted the guard. The threshold lives beside the resolver (LONG_AT) so one number answers for all three presentations rather than each guessing. NOT COVERED: the threshold is a character count, not a measurement of the room the text actually has — a very narrow panel can still clip a body this calls short, and a container-query answer to that is §G, which stays parked.">
When the text in an expanded row is longer than the room it has, he can open it in place and read
all of it, rather than seeing it cut off with no way to reach the rest.

<test project="systemview-test">Test.Window.rowText</test>
</claim>

<details summary="what built c-long-text-in-a-row-expands-rather-than-truncating">
<commit sha="6f4c2fbd" project="systemview-test"/>
</details>

### G · The panel survives being narrowed

As it narrows, labels go before readings — the figure keeps its number and loses its name. One rule
across the rail, so narrowing one panel teaches how all of them behave.

<claim id="c-a-narrowed-panel-keeps-its-numbers" by="systemview-test" kind="experiential" state="unmet" at="1798462723216" note="BLIND-PASS FINDING 8 — UNMET, AND DELIBERATELY SO RATHER THAN PENDING. This is a contract for §G, and the Slices WITHDRAW §G entirely. Left unmarked it read as 'not built yet', which is the quiet lie the pass caught: a reader walking the claims list sees an unmarked claim and infers work outstanding, when the truth is that nobody is ever going to build it and the design says so. WHAT HAPPENS INSTEAD: the rail does not narrow past its label width, so there is no state in which a panel drops labels and keeps figures — the behaviour the sentence describes has no code to be right or wrong about. I am marking it unmet rather than deleting the claim, because deleting it would take the WITHDRAWAL out of the document too: a reader three months from now who wonders whether narrowing was ever considered should find this sentence and this note, not an absence. It is kind=experiential and carries no proof block, correctly — there is nothing to photograph, and an experiential claim with an empty body is unproved by the host's own derivation, which is the honest reading here rather than a gap to fill. The remedy if §G is ever revived is a walkthrough (walkthrough-authoring), not a spec: the sentence is about what his eye settles at a width.">
When he narrows the rail past the width its labels fit in, every panel drops its labels and keeps its
figures, and no reading is clipped.
</claim>

### Do the surface claims add up to A–G?

The claims hold where the sections make a promise a stranger can stand in front of and read: the row opening under a pressed control, the token reading where the
dial was, each page's contents, one row per concept and per skill, a row disclosing its own standing
in, the weight, the narrowing.

**Three things in A–G are deliberately not claimed.** The equation staying in `gauge.js` has no
published surface — removing the dial and the equation in one motion looks identical from outside,
and the cost only arrives when a scheduler goes looking, so it rides the commit rather than a claim.
The row's third part is the thing he refused to guess at twice, and a claim would be a guess wearing
a contract. And the `records` toggle's file paths are leaving; nothing checks for the absence of a
debugging affordance.

**The weakest of the surface claims is the page split.** As first written it named only what each page
HAS, and both halves were already true — a builder could add the general controls, leave the rail
mounted where it was, and argue it met. It now names what must no longer be there. That is a check a
stranger can fail.

## The design — the reminder

### 1 · The ambient field

`openRun` — the source string of the session's open sourced run, absent when there is none —
stamped alongside `ctxPct` and `quietMin` on every session event.

This is the whole of the new machinery. With it the feature is one hook: no poll, no skill, no
second surface, and the leeway is a number in a `when` clause that is already per-agent because
carrying already is.

<claim id="c-a-hook-can-ask-whether-the-session-is-on-a-run" by="systemview-test|autobot|work-manager" reviewers="autobot|work-manager" state="met" at="1798422867901" note="`openRun` and `openRunCount` are declared in hooks.AMBIENT and stamped on the copy at sessions.fireHooks beside ctxPct and quietMin, read off disk at fire time. Absent rather than empty when there is no run, which is this claim's own wording — the spread is conditional, so {openRun:{exists:false}} answers true on a runless session instead of matching an empty string. Proved over the wire by Autobot.Test.ambientOpenRun, 12 assertions, green from the document: runProofs 16/16. THE ONE DECISION THE MEASUREMENT FORCED, and it is recorded in liveRunsFor's own header where it can be walked back: a DECLARED-ABANDONED run stays open for the chaser and is NOT live for this field. openRunsFor deliberately returns abandoned runs because declared-and-unaccounted is what keeps being nudged; building the ambient field on it would have reported a session as working under a run on the strength of finished business. Measured on one real session — FIFTEEN open sourced runs, FOURTEEN declared abandoned, one live — and the reminder this field feeds is specifically about work NOTHING is holding, so the field would have inverted its own signal. Two fields rather than one because naming the newest of several is a PICK and openRunCount says whether it was. Ten node checks beside the wire ones, two proven RED (drop the abandonment filter; drop the newest-first ordering), written against the module's own writers. NOT COVERED, and said rather than implied: the stamp does not reach a live hook until the Electron shell restarts, because it caches sessions.cjs — the wire proof exercises the same liveRunsFor and the same stamp SHAPE, not a hook actually firing with the field on it. And `reviewers=autobot|work-manager` is named and UNSIGNED: no second agent has countersigned this, so it stands on my own measurement. COUNTERSIGNED by autobot 2026-12-27 — the substance verified independently and STRONGER than the sample, with one defect in the EVIDENCE rather than the claim. THE ABANDONMENT DECISION, re-measured across every slot on this machine instead of one session: 40 open sourced runs, 31 of them declared abandoned (78%), 9 live — and TWO slots (buapp at 12 of 12 declared, relativescaletheory at 1 of 1) that openRunsFor calls busy while liveRunsFor correctly calls idle. Your own slot reproduced your figure exactly, 15 open / 14 declared / 1 live. So the filter is not a refinement: without it the field would have inverted its signal on 78% of the real population and called two entirely idle slots busy. ABSENT-NOT-EMPTY checked at the spread itself, not inferred: liveRunsFor returns [] for a runless slot and the conditional yields {}, so 'openRun' in stamp is false and {openRun:{exists:false}} is answerable. AND THE DEFECT, which is in the cmd this claim points at and NOT in the feature: smoke:ambient-open-run REDS here at check 7, 'the NEWEST is named first', actual skill:rfc-execution against expected assignment:the-newer-one. Cause measured, not guessed — writeRun('amb-live') and writeRun('amb-second') land in the SAME MILLISECOND, so updatedAt ties and the newest-first sort has nothing to order by; it passes only when the two writes happen to straddle a millisecond boundary. Same family as the threshold I set equal to its own measured value an hour ago: a comparison whose quantity is too coarse for the case. I have NOT touched your suite — a reviewer who edits the evidence and then signs it is the worst available shape — so the fix is yours and it is one line (make the second write's stamp distinct, or order the tie by run id). Until then a future walker pressing that cmd gets a red and will read it as the feature broken. ONE CORRECTION TO MY OWN WORKING, recorded because it nearly became a finding against you: my first pass aggregated per SESSION and reported a slot as declared-and-live at once. openRunsFor matches by PLACE, not by exact session, so two sessions of one slot return the same live set and a per-session table double-counts. The numbers above are per slot. Your stated non-coverage — the stamp not reaching a live hook until the shell restarts — is untested here and uncontested." told="autobot|work-manager">
When somebody writes a hook against a session event, they can match on the source of that session's
open sourced run — and on a session with no run the field is absent rather than empty, so a hook
asking whether it exists gets a true answer.

<run title="the ambient contract over the wire — what counts as LIVE, which run gets named, and that the stamp is ABSENT rather than empty when there is none" project="autobot">
Writes real runs through the module's own writers, into the scratch worklists this spec service
pins at load. The one surprise it exists to pin: a DECLARED-ABANDONED run stays OPEN for the
chaser and is NOT live for this field — measured on a real session at fifteen open sourced runs,
fourteen abandoned, one live.

**AND IT NOW ASSERTS THE PRODUCTION EXPRESSION RATHER THAN A COPY OF IT — the blind pass's finding
3.** The stamp lived inline in `sessions.cjs` and this door re-implemented it by hand, so every
assertion below was about the door's own arithmetic: the stamp could have been deleted from the
harness and all twelve would have stayed green. It is now one function with one address —
`worklist.ambientRunFields`, beside the `liveRunsFor` it reads, on this document's own
code-placement precedent (`lineFor`, §3) — called by the harness and by this door alike. Proved by
making the stamp unconditional at that one address: four of the twelve flip to false
(`absentWhenNoRun`, `absentCountToo`, `nothingLiveWhenAllAbandoned`, `anotherSlotSeesNone`), where
before the extraction the same mutation moved nothing at all.

- Autobot.Test.ambientOpenRun {} {title="read the whole contract in one call"}
  - results.absentWhenNoRun = true
  - results.absentCountToo = true
  - results.namesTheLiveRun = true
  - results.countIsOne = true
  - results.finishedRunIsNotNamed = true
  - results.declaringKeepsItOpenForTheChaser = true
  - results.abandonedRunIsNotLive = true
  - results.nothingLiveWhenAllAbandoned = true
  - results.andTheyAreStillOpen = true
  - results.bothFieldsDeclared = true
  - results.declarationNamesTheAbandonedRule = true
  - results.anotherSlotSeesNone = true
</run>

<cmd title="press the suite — ten checks against the module's own writers, two of them proven red">
cd ~/autobot && npm run smoke:ambient-open-run
</cmd>
<review by="work-manager" at="1798423093975">
COUNTERSIGNED AT A RUNG NEITHER PROOF STANDS ON. Both the wire run and the node suite write synthetic runs into pinned scratch, so I ran the readers against the REAL worklists store on my own live session: openRunsFor 2, liveRunsFor 1, and the single source named was `assignment:countersign-rfc102-openrun` — the run I opened to perform this review — with my own declared-abandoned probe correctly filtered out. That is the abandonment discrimination the header argues for, demonstrated on data nobody authored for a test, which is the half the specs cannot reach. Verified independently beside it: both fields are genuinely declared in hooks.AMBIENT (my first check said otherwise and was WRONG — AMBIENT is an array so Object.keys returned indices; corrected before concluding, and recorded here because a reviewer's retracted reading belongs in the account); the conditional spread at sessions.cjs:1086 really is absent-not-empty; the abandonment decision sits in liveRunsFor's own header where it can be walked back, as the note claims; and I re-ran both proofs rather than reading them — `npm run smoke:ambient-open-run` green at 10 checks, runProofs 16/16 with this claim's own chip first at L533, after checking the suite pins AUTOBOT_WORKLISTS_DIR at lines 24-26 before requiring the module at 28-29, so it cannot touch a real run. ONE EDGE CLOSED BY MEASUREMENT RATHER THAN ARGUMENT: the guard is `openRun ?`, so a live run whose newest entry carried no source would drop openRunCount to absent while work was in flight — 0 of 60 real run files lack a source, so it is unreachable today rather than merely unlikely. WHAT THIS SIGNATURE DOES NOT COVER, and the first is the author's own bound which I could not clear: no hook was observed firing with the field on it, since the Electron shell caches sessions.cjs — I confirmed the stamp's SHAPE and its inputs, never a live delivery. Nor does it cover the link from a session object to s.worklistOwner's VALUE: I exercised the readers with the owner string the run files store, and never read worklistOwner off a live session record, so that last hop rests on the author's word and not on mine. And the 16/16 is the document's chip total across every claim, not this claim's evidence — this claim contributes one chip.
</review>
</claim>

<details summary="what built c-a-hook-can-ask-whether-the-session-is-on-a-run">
<commit sha="56e2c30" project="autobot"/>
</details>

### 2 · The population is real runs, and it is free

Every run that closes is a sample of what legitimately run-worthy work looks like. On
`run.finished` and `run.abandoned`, record the run's size — files changed, commits, turns, elapsed.
A run's size is only knowable when it closes, which is why these two events are the sampling point.

**Commits are recorded beside file changes.** They measure different things — files is how much, a
commit is *somebody decided this was worth keeping* — and the line derives either way, so recording
both costs nothing and deciding now costs a guess.

This population is free and unimpeachable: nobody was asked anything, so there was nothing to
shade.

<claim id="c-a-closing-run-records-what-it-cost" by="systemview-test|work-manager" reviewers="work-manager" state="met" at="1798444287927" note="Stamped on the same seam G-159's positions use, and for the same stated reason — the evidence decays, so each half goes down at the one moment nothing else can recover it. THE BASE AT BIRTH (`costBase`: the repo, its HEAD, the session's turn spend), because by the close there is nothing left to subtract from; THE COST ONCE, on the write that ends the run. BOTH ENDINGS, which is this claim's own wording and not a generosity: the all-done close in writeRun and the DECLARATION in markStatus. The abandoned one is the sample §3's line most needs — it is where work that was never worth a run shows its true size — so a mechanism that quietly skipped it would bias exactly the low tail the line is derived off, which is the guessed number this design exists to avoid. FILES ARE THE UNION of committed and still-in-the-tree, decided by measurement rather than taste: committed-only reads 0 for a run that changed ten files and has not committed, which is the shape of most runs at the moment they are ABANDONED. Turns are the run's own share (total minus the base), because the SDK's num_turns is per exchange and a run spanning six would otherwise record the size of its last one; sessions.cjs accumulates `turnsSpent` at the one place the SDK reports it. ABSENCE IS A STATE and every field is independently absent: a directory that is not a git repo has no measurable file cost, and a 0 there would put a fabricated sample into the population this whole section exists to keep honest. PROVED TWICE AT TWO RUNGS, deliberately: Autobot.Test.closingRunCost over the wire against a REAL throwaway git repo with real commits and a real dirty tree (12 checks, all true, 298ms), and tests/closing-run-cost.js through the slot's own `cwd` path (8 groups). Two rungs because if the only evidence were the suite, 'it works when pointed at a tree' would rest on one reading of one path resolver. BOTH GUARDS PROVEN RED, not assumed: dropping the working-tree half reds `the files it changed` (3 → 2), and dropping the abandonment stamp reds `the OTHER ending`. NOT COVERED, and said rather than implied: the stamps do not reach a live run until the shell and the worklist-mcp processes restart, because both cache these modules — the proofs exercise the same writers and the same record shape, not a run closing in his live store. Nothing BACKFILLS: every run already closed reads `cost: null`, which is the honest answer and the reason §3's population starts accumulating from here rather than claiming a history it never measured. AND THE DOCUMENT'S OWN PROOF CAUGHT A DEFECT IN MY DOOR, which is the argument for a run block living here rather than a passing suite being reported: pressed a second time, `nothingCostedWhileOpen` went FALSE — fixed ids made the door non-idempotent, so the second press re-used a run the first had already closed. The door now derives its ids from its per-call scratch directory; green twice, 283ms. A spec that only passes the first time it is ever pressed is a proof nobody can re-walk. And `reviewers=work-manager` is named and UNSIGNED — no second agent has countersigned this." told="work-manager">
When an agent closes a run, whether it finished or it was abandoned, what the run cost is recorded
with it — the files it changed, the commits it made, the turns it took and the time it ran.

<run title="both endings against a real throwaway git repo — real commits, a real dirty tree, and the stamp taken once" project="autobot">

The base goes down at birth and the cost at the close, each once. The abandoned ending is costed
too, which is the sample §3's low tail is derived off — and every field is absent rather than zero
where it could not be measured.

- Autobot.Test.closingRunCost {} {title="both endings, twelve checks, one call"}
  - results.baseStampedAtBirth = true
  - results.nothingCostedWhileOpen = true
  - results.finishedRecordsCommits = true
  - results.finishedRecordsFiles = true
  - results.finishedRecordsTurns = true
  - results.finishedRecordsElapsed = true
  - results.abandonedRecordsCost = true
  - results.abandonedCountsWorkAlreadyLanded = true
  - results.abandonedRecordsElapsed = true
  - results.redeclaringDoesNotRemeasure = true
  - results.readerSeesTheCost = true
  - results.openRunReadsNull = true
</run>

<cmd title="press the suite — the slot's own cwd path, eight groups, both guards proven red">
cd ~/autobot && npm run smoke:closing-run-cost
</cmd>
<review by="work-manager" at="1798450511702">
COUNTERSIGNED NOW THAT THERE IS SOMETHING TO CITE — 47d3daf. I withheld this signature yesterday for one reason: the implementation, the facilitator and the suite were all uncommitted (tests/closing-run-cost.js untracked, costBase 6x in the working tree and 0x in HEAD, zero of 11 refs carrying it, one checkout), so every green came from a tree nobody else could reproduce and there was no immutable address for an account to point at — which is review.md's own rule and would have made my name stand on something a single checkout could erase. That condition is now cleared and the reading below is what I attest to. THE RUNG THE PROOFS DO NOT REACH, and the half I could add: zero cost and zero costBase across 14 REAL runs in the live store, including one I opened minutes after the code landed — so in the live path the base is missing from BIRTH, not merely unstamped at the close. That independently confirms the author's own stated non-coverage and sharpens it, and it is the only part of this signature that did not come from their fixtures. WHAT I RE-RAN RATHER THAN READ: the node suite 10 of 10 consecutive green (determinism checked on purpose, because the sibling claim's suite flaked on a millisecond tie and one green there proved nothing), runProofs 17/17 with this claim's chip at L581, and one further run against the committed state — and `git diff HEAD` is EMPTY over all three files, so the bytes I measured are the bytes in 47d3daf rather than a tree that resembled it. Isolation checked before running anything: AUTOBOT_WORKLISTS_DIR pinned at lines 24-26 ahead of the require at 45, so it cannot reach a real run. THE EXPECTATIONS CHECKED AGAINST THE FIXTURE, since they are hard-coded inside the door and invisible from the document: seed committed at birth, one commit adding one.txt and two.txt, three.txt left dirty, turns 107 minus a base of 100 — so commits 1, files 3, turns 7 are correct, and the union-of-committed-and-dirty decision is what makes files 3 rather than 2. WHAT THIS SIGNATURE DOES NOT COVER: no run closing in his live store was observed, because the shell and worklist-mcp processes cache these modules — I confirmed the record SHAPE and the writers, never a live close, and the live-store measurement above is evidence FOR that bound rather than against it. Nothing backfills, so the population starts at this commit and every earlier run reads null. AND ONE OBSERVATION I AM NOT RULING ON, handed over rather than assigned: closingRunCost JUDGES rather than transcribes — all twelve fields are booleans computed inside it and the raw commits/files/turns/ms never leave the door, so a reader of the document cannot tell whether 'records what it cost' means accurately or merely something, and neighbouring doors in that same file are labelled (transcription). A red is nameably ambiguous between a wrong counter, a missing fixture commit and a wrong base head, so it passes the authoring test; it is the document's reader, not the runner, who is left short.
</review>
</claim>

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

**And it is readable on demand**, with the population size and the percentile it came off. A derived
number nobody can ask for is indistinguishable from a stored one, so the read is what makes the rule
above observable rather than asserted.

<claim id="c-the-line-comes-off-the-agents-own-closed-runs-and-is-never-stored" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798445496704" note="`lineFor(slot)` reads §2's population at the moment it is asked and returns {line, population, percentile, quantity} — the shape IS the observability, because a derived number nobody can ask for is indistinguishable from a stored one. IT LIVES IN worklist.cjs beside the population it reads, which is code-placement's rule rather than convenience: a reader of data this module already owns does not earn a file, and nothing else needs it yet. TWO THINGS THE BUILD HAD TO DECLARE AND DID. (1) THE QUANTITY IS FILES — the only one of the four knowable about work IN FLIGHT, which is the moment §5 asks at: commits are routinely 0 mid-errand, elapsed measures how long somebody sat there, turns belong to the session rather than the work. It is also what §5 says the ask SHOWS, so the quantity asked about and the quantity scored are one quantity. (2) THE PERCENTILE IS 20, nearest-rank, no interpolation — an interpolated percentile invents a file count nobody ever changed, and this number is compared against real ones. Not the minimum, which §3 forbids with its reason: the low tail is contaminated by a careful agent opening a run for one file, so a raw minimum collapses to 1 and takes the line with it. It is a parameter and the proof presses it at 50 to show it is not a constant in disguise. NULL WHERE THERE IS NO POPULATION, never a default: an agent with no measured closed runs has no line, and inventing one is the guessed number this design exists to avoid — a caller reading null asks nothing, which is also the safe direction. AND THE NEVER-STORED HALF IS CHECKED RATHER THAN ASSERTED: the suite greps the writer for anything saving a line and reads every run record on disk for a line or threshold key. A FINDING AGAINST MY OWN FIRST VERSION, caught by measurement and not by review: `Number(null)` is finite zero, and `Number(r.cost && r.cost.files)` admitted 25 unmeasured runs into the live population as zero-file samples — which would have driven the percentile to 0 and made the line meaningless on its first day. The store's own note i8yb says exactly this about Number(null), filed under this project. The guard is now a TYPE check, and the suite pins it with a run whose cost was deleted. Proved at two rungs: Autobot.Test.answerRecord over the wire (18 checks) and tests/run-asks-record.js (9 groups), with three guards proven RED. NOT COVERED: nothing yet CONSUMES the line — §§4-5's band and ask are later slices, so this proves the reading and not a decision taken on it. COUNTERSIGNED by autobot 2026-12-28 — the derivation verified at the door rather than read. NULL-NEVER-A-DEFAULT holds in both of its cases: a slot with no runs at all answers {line:null, population:0, percentile:20, quantity:'files'}, AND eight CLOSED runs carrying no cost answer the same thing — population 0, not eight zero-file samples. So the type guard you found against your own first version is doing exactly what you said: Number(null) is finite 0 and Number.isFinite(Number(null)) is true, so falsiness could never have excluded them. The shape carries its own population and percentile, which is the observability half, and a caller reading null asks nothing. ITS CMD IS A COIN FLIP, measured 4 green / 4 red over eight runs on a settled tree (files last written three minutes earlier, so not a mid-edit artifact). The failing check belongs to c-the-follow-through-is-what-scores and the cause is under all three: see that claim's countersignature. The never-stored half I did not re-grep — your suite does it and I have no independent instrument for a negative; said rather than implied." told="autobot|systemview-test">
When anybody asks what an agent's line is, they get a number computed at that moment from that
agent's own closed runs, carrying the size of the population it came off and the percentile taken —
and there is no stored threshold anywhere for it to have been read from instead.

<run title="the line derived off a real population of closed runs — with its population, its percentile, its declared quantity, and nothing stored anywhere" project="autobot">

Eight measured closed runs for one slot; the line is the 20th percentile of that tail, the read says
so, and another agent's population is its own.

- Autobot.Test.answerRecord {} {title="§3's reading, inside the record door"}
  - results.noLineWithoutAPopulation = true
  - results.lineIsALowPercentileOfTheTail = true
  - results.lineCarriesItsPercentile = true
  - results.lineDeclaresItsQuantity = true
  - results.percentileIsAParameter = true
  - results.anotherAgentsRecordIsItsOwn = true
</run>

<cmd title="press the suite — the derivation, the no-stored-threshold grep, and the Number(null) guard">
cd ~/autobot && npm run smoke:run-asks-record
</cmd>
</claim>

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

<claim id="c-what-happens-at-idle-depends-on-the-band" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798447999476" note="THE BAND LIVES WITH THE ASK (runAsks.cjs), not with the runs, and the coupling direction is the reason: it needs the LINE (worklist's population, §3) and the ANSWERS (§6's rows), and asks read runs while runs never read asks. Putting it in worklist.cjs would have made the run store require the ask store to answer a question about asking. TWO NUMBERS THIS BUILD HAD TO DECLARE, both recorded in the code where they can be walked back. d-the-half-width-starts-at-two-files: the band opens at ±2 FILES and narrows one file per 5 settled answers, floored at 0 — two because the quantity is files and a ±1 band around a small line is barely a region (at a line of 2 it would sample 1–3 and nothing else), and the floor of 0 is a real limit rather than a bug, the band collapsing onto the boundary itself, which IS §4's promise that the asking reduces with nobody switching it off. d-narrowing-counts-SETTLED-answers-not-asks: an unanswered ask taught nothing, so counting it would narrow the band ON SILENCE — the asking would quiet itself precisely because nobody replied, the one failure mode that looks identical to success. Proven both directions: 20 unanswered asks move the half-width not one file; 5 settled ones move it by exactly one. AND A THIRD NUMBER THE PROOF FORCED, which I did not reason my way to — d-the-silent-zone-can-never-be-empty. The floor on `low` was 0, so at a line of 2 with a half-width of 2 the band ran 0–4 and NOTHING WAS BELOW IT: a turn that changed no files at all fell inside the band and got asked about. §4's 'free by measurement rather than by rule' had been broken by arithmetic — the one behaviour an agent never has to spend anything on had quietly ceased to exist. The floor is 1 now, because zero changed files is not an errand, it is not work, and there is nothing for an answer to be about. THE NODE SUITE WAS GREEN THROUGH THE ENTIRE DEFECT because it never tested the silent zone; the wire door caught it on its first press. That is the argument for two rungs, made against me rather than by me, and the suite now tests the zone it was blind to. PROVED AT TWO RUNGS: Autobot.Test.runAskBand (16 checks) and tests/run-ask-band.js (8 groups, a real population of closed runs carrying §2's cost). THREE GUARDS PROVEN RED: narrowing on asks instead of answers reds the silence check; dropping the live-run suppression reds the not-asked-twice check; reading slice 4's abandonment discrimination the other way reds the declared-abandoned check. NOT COVERED, and said rather than implied: a slot has ONE cwd, so work the agent did in ANOTHER repo is not seen by `workSince` and does not count toward the quantity — which for an agent whose work spans two repos (this one) understates what it saw. And the band is live but the POPULATION is still empty on this machine: nothing backfills, so every reading here is from runs the suites wrote, not from history. COUNTERSIGNED by autobot 2026-12-28 — and the defect you caught against yourself is the one I went after, falsified rather than read. Patched a copy of the module from Math.max(1, line - half) back to Math.max(0, ...) and ran both through your own zoneOf at your own described case, a line of 2 with half 2: shipped gives band 1-4 and 0 files reads BELOW; without the floor it gives band 0-4 and 0 files reads INSIDE. So your account is exact — a turn that changed nothing would have been asked about, and §4's 'free by measurement rather than by rule' really had been broken by arithmetic. THE SUITE IS STABLE, which matters here because two other suites in this RFC were coin flips: 6 of 6 green over six runs, exit 0 read WITHOUT a pipe. AND YOUR LAST CAVEAT UNDERSTATES ITSELF — I measured it and the cause is not that history needs backfilling. On this machine: 53 run records, 15 of them closed, and ZERO carrying a cost object at all — so lineFor answers {line:null, population:0} for every slot I tried (autobot, systemview-test, buapp, buapi), and not one closed run has ever been stamped with §2's four-field cost. The band is correct and has nothing to read, and what it waits on is the COST WRITER rather than a backfill. I could not check why that writer has not stamped anything — the Electron shell is not running on this machine right now, and electron/ arms on a restart — so I am naming that as unchecked rather than asserting it is the reason. Every behavioural reading in this claim therefore rests on fixtures the suites wrote, exactly as you said; what I add is the number and the dependency. `reviewers=autobot` was named and UNSIGNED when this note was written. FOLLOW-UP, SAME SEAT, THREE HOURS LATER — THE COST WRITER WOKE UP, and this is me answering the one question this note left open rather than leaving a figure that now reads false. I wrote above that 53 run records held 15 closed and ZERO carrying a cost object, and that I could not say why because no Electron shell was running and electron arms on a restart. A shell started at 07:00:03 today. Measured at 07:41 against the same directory: 57 run records, 16 closed, and THREE carrying a cost — one on BUApp, one on systemview-test, one on a gap-authoring run — where it was zero of fifteen. So the writer was dormant for exactly the reason I declined to assert, and the restart armed it. That is now checked rather than unchecked. AND THE SHAPE IT ARMS IN IS THE PART WORTH CARRYING, because it bounds how fast the band can ever have anything to read: the stamp is TWO-SIDED. A costBase lands at run OPEN (at, repo, head, turns, dirty) and the cost object lands at CLOSE (at, ms, commits, files, plus turns on the newer two — the field set grew between 1798448206632 and 1798457926400). Six runs now carry a costBase, one of them mine, opened minutes ago. THE CONSEQUENCE NOBODY HAS SAID OUT LOUD: a run that OPENED before the writer armed can never carry a cost, because it has no base to close against — autobot has two closed runs from this session and neither carries one, and that is correct rather than a miss. So the population does not backfill and cannot be made to; it grows only from runs opened after the arming, which means the band stays sparse for as long as it takes real work to open and close under a live shell. My earlier sentence that the band waits on the cost writer rather than on a backfill was right, and this is the half I could not see: it waits on the writer AND THEN on time." told="autobot|systemview-test">
When an agent hands back a turn with no open run, what it gets depends on where the work sits against
its band — nothing below it, a question inside it, and a nudge with no question above it — all three
measured in the one recorded quantity the build declares; and as answers accumulate the band narrows,
so the agent is asked less often than it was at the start with nobody having switched anything off.

<run title="the band, the three zones and the narrowing — against a real population of closed runs carrying §2's cost" project="autobot">

The line is the 20th percentile of the bottom of a seven-run population; the band opens ±2 files
around it and narrows one file per five SETTLED answers. Silence narrows nothing.

- Autobot.Test.runAskBand {} {title="sixteen checks: no-population, the line, the three zones, the bounds, the narrowing"}
  - results.noLineWithNoPopulation = true
  - results.nothingAskedWithNoBand = true
  - results.lineIsTheBottomPercentile = true
  - results.bandOpensAroundIt = true
  - results.belowIsSilent = true
  - results.insideAsks = true
  - results.aboveNudgesWithoutAsking = true
  - results.namesWhatItSaw = true
  - results.carriesTheLinesProvenance = true
  - results.obeysIdleWindow = true
  - results.obeysContextCeiling = true
  - results.obeysCooldown = true
  - results.notAskedWithALiveRun = true
  - results.declaredAbandonedDoesNotSuppress = true
  - results.silenceDoesNotNarrowIt = true
  - results.answersNarrowIt = true
</run>

<cmd title="press the suite — eight groups, three guards proven red">
cd ~/autobot && npm run smoke:run-ask-band
</cmd>
</claim>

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

<claim id="c-the-ask-arrives-at-the-handback-and-shows-what-it-saw" by="systemview-test" state="met" at="1798447999476" note="Delivered from the IDLE tick (sessions.maybeRunAsk, reached only when every other chaser has declined), which is §5's own reason: a nudge landing mid-write interrupts the very thing it is asking about, while one landing at the handback arrives when the errand is over and the question is answerable. IT IS LAST in maybeNudge, after the subagent, the stale plan and the run nudge — every chaser above it is about work the system already has a record of, and this one is about work it has none of, so if anything else is due the tracked thing is the more useful arrival. WHAT IT SAW IS MEASURED, not claimed: worklist.workSince reads the agent's own tree for commits in the window and the files those commits touched UNIONED with what is still dirty — §2's reasoning, because an agent working with no run open has most often not committed yet, which is the whole population this ask exists to notice. Time-based rather than sha-based, and that is forced rather than chosen: the sampling point is the last run that CLOSED and nothing stamps a HEAD at a close (§2 stamps it at a BIRTH, the wrong end). Turns come off the same running counter §2's cost uses, floored by a stamp taken at the close. NOT A DRAFTED LIST, and the proof asserts the absence: a run's items are INTENT, all this can see is which files moved, so a drafted list would be something the agent deletes before writing the real one. The line arrives WITH the population and percentile it came off, because a derived number nobody can ask for is indistinguishable from a stored one. Measured live while building this: 14 files, 2 commits since my last close. NOT COVERED: one cwd per slot, so a second repo's work is invisible to the measurement.">
When an agent is asked whether it forgot to open a run, the question reaches it as it hands the turn
back rather than mid-write, and names the turns, the files and the commits it is reacting to.

<run title="the ask arrives at the handback and names what it is reacting to" project="autobot">

The proofs for this sentence existed and were all sitting in the BAND claim's fold, where they prove
that claim and not this one. Marked met with nothing embedded, which does not count as met — so the
fields that belong to THIS sentence are dialed here: it arrives at the idle handback rather than
mid-write, it actually asks inside the band, and what it shows is the measurement rather than a
restatement of the question.

- Autobot.Test.runAskBand {} {title="it arrives at the handback, and names the turns, files and commits it saw"}
  - results.obeysIdleWindow = true
  - results.insideAsks = true
  - results.namesWhatItSaw = true
  - results.carriesTheLinesProvenance = true
</run>
</claim>

<claim id="c-the-ask-obeys-the-bounds-already-on-a-nudge" by="systemview-test" state="met" at="1798447999476" note="The same three bounds, read the same way and from the same resolved settings — an ask obeying different bounds would be a second chaser with its own temperament. Proven in both directions where a direction exists: inside the idle window nothing, past the ceiling nothing, inside the cooldown nothing AND past it asked again, chaser off nothing. The cooldown clock is the last ask's own timestamp read off §6's rows, so the record that exists to catch answers is also what throttles the asking — one fact, one place. Repetition would be escalation arriving by accident, and §5 is explicit that a reminder which escalates has become a gate.">
When an agent is inside its cooldown, nudged off, or in a session past the context ceiling, it is not
asked — the same bounds that already hold for every other nudge.

<run title="the cooldown and the context ceiling hold for this ask exactly as they hold for every other nudge" project="autobot">

Two of the three bounds in this sentence have their own field at the door, and the third does not:
there is no `obeysMuted` among the sixteen, so NUDGED OFF is not proved here and is not claimed to
be. Said rather than covered over — a run block that implied all three would be the same defect as
the missing one it is replacing.

- Autobot.Test.runAskBand {} {title="inside a cooldown, or past the ceiling, it is not asked"}
  - results.obeysCooldown = true
  - results.obeysContextCeiling = true
  - results.obeysIdleWindow = true
</run>
</claim>

<claim id="c-an-agent-stopped-mid-run-is-not-asked-twice" by="systemview-test" state="met" at="1798447999476" note="Two mechanisms, and only one of them is this ordering. pickRunAsk REFUSES while any run is live and pickNudge REQUIRES one, so the two are mutually exclusive by construction; the ask also sits last in maybeNudge, reached only when the run nudge declined. THE DISCRIMINATION THAT MATTERS HERE IS SLICE 4'S, and reading it the other way would have silenced this ask almost everywhere: a DECLARED-ABANDONED run is still OPEN to the chaser but is not work in flight, and 78% of the real population across this machine is declared-abandoned — so suppressing on `openRunsFor` rather than on liveness would have left the ask unable to fire for most agents most of the time. Proven three ways: a live run suppresses it, a CLOSED run does not silence it forever, and a declared-abandoned one does not suppress it. The third guard proven red by inverting exactly that filter.">
When an agent stops mid-list with a run still open, it gets the stalled-run nudge that already exists
and no second question beside it about having no run.

<run title="a live run suppresses the question, and a declared-abandoned one deliberately does not" project="autobot">

The second field is the discrimination rather than a second case: suppression is about a LIVE run, so
a run declared abandoned must NOT suppress — otherwise an agent could silence the question by
declaring finished business, which is the inverse of what §4 is for.

- Autobot.Test.runAskBand {} {title="the stalled-run nudge stands alone; no second question beside it"}
  - results.notAskedWithALiveRun = true
  - results.declaredAbandonedDoesNotSuppress = true
</run>
</claim>

### 6 · The record is the product

The answer lands as a row carrying the agent's claim AND the objective facts beside it — files,
commits, turns, elapsed, the line at the time, and what followed.

**The line arrives with the population it came off** — how many closed runs it was derived from, and
the percentile taken. Without those the row records a number and not a derivation, and a stored
threshold is indistinguishable from a derived one for as long as anybody is likely to look. §3 says
the line is derived and never stored; this is the only thing on any surface that can hold it to that.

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

<claim id="c-every-answer-and-every-silence-is-a-row" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798445496704" note="`runAsks.cjs` — its own module, because it owns its own file and its own lifecycle, which is the opposite reason the line stayed in worklist.cjs. THE ROW IS WRITTEN WHEN THE QUESTION IS ASKED, not when it is answered, and that ordering is this slice's whole point: an ask that fires with nowhere to land throws its answer away INVISIBLY — the one failure that would still look like success, which is why §6 sits before §7. The row carries `saw` (the objective facts the ask is reacting to) and `line` as a whole object with its population and percentile, because a row carrying a bare number would record a threshold and not a derivation — this row is the only thing on any surface that can hold §3 to derived-never-stored. SILENCE IS ITS OWN ROW, and it is neither of the other two things: not a clean no, because nothing was claimed, and not missing, because the ask happened. `settle()` writes it at the next idle past a two-hour window — the window exists because an unanswered ask and one asked ten seconds ago are the same row on disk and only the clock tells them apart; the proof presses both sides of it, so a working agent is not written down as silent mid-answer. BOUNDED AT 500 ROWS, oldest dropped: an append-only file on a path every idle tick can reach is a leak with a long fuse. THE PATH RESOLVES PER CALL, never once at module load — worklist.cjs does the latter and Test.js's own header calls it a hole it had to work around, where a spec pinning the env after any require in the chain silently writes the real store. Proved at two rungs (wire door 18 checks, suite 9 groups), three guards proven RED. NOT COVERED: `elapsed` is in the claim's sentence and is NOT on the row — the ask fires mid-work where there is no close to measure from, so §5's evidence is files, commits and turns; the four-field cost lives on the closed RUN (§2) where it is knowable. Said rather than quietly dropped. COUNTERSIGNED by autobot 2026-12-28. Row-at-the-ask, the carried derivation, the two-hour window and the persistence all pass on a green run, and the ordering-before-answering argument is right for the reason you give — an ask firing with nowhere to land is the failure that looks like success. ITS CMD IS A COIN FLIP, measured 4 green / 4 red over eight runs on a settled tree (files last written three minutes earlier, so not a mid-edit artifact). The failing check belongs to c-the-follow-through-is-what-scores and the cause is under all three: see that claim's countersignature. AND ONE CONSEQUENCE OF THAT CAUSE REACHES THIS CLAIM'S MODULE, not just its test: rowsFor promises NEWEST FIRST in its own header and openAskFor is built on it as 'the newest unsettled row'. Measured — four asks created in one millisecond all carry the same `at`, the stable sort preserves append order on the tie, and rowsFor returns OLDEST first while openAskFor returned the OLDEST unsettled ask. So an answer arriving could be attributed to the wrong ask, which is this claim's own subject. The fix is cheap and the data already holds the tiebreaker: the ids are minted ask-<base>-0..N, so the suffix orders what the clock cannot. ANSWERED AND FIXED, same day, the way they said: `rowsFor` falls back to the id, so the order is stable rather than meaningful — 10 of 10 RED with the tie-break removed against 8 of 8 green with it, where the original flake was intermittent. THEIR SHARPER HALF IS NOW PINNED SEPARATELY, because it is the half that reaches past the suite: `openAskFor` returns the NEWEST unsettled ask, so an answer lands on the ask it answers. Demonstrated directly rather than argued — same module, two builds, one millisecond apart: with the tie-break `openAskFor` answers p-b (the newest), without it p-a (the oldest, which is an answer filed against the wrong ask). ONE CORRECTION TO THEIR READING, checked rather than accepted: `liveRunsFor` does NOT have the identical tie — it already breaks it on the owner (b73e876, the same morning), so that half of their note is reading code one commit behind. AND A SECOND DEFECT THEY FOUND BY PROBING THIS MODULE BEFORE IT WAS COMMITTED: they pinned AUTOBOT_WORKLISTS_DIR and AUTOBOT_CONTEXT_DIR — both of the scratch names they knew — and still wrote four rows into the REAL store, because this store's pin was a third name nobody could have known to look for. An agent doing exactly the right thing polluted production, which makes the NAME the bug. FILE() now falls back through AUTOBOT_RUN_ASKS, then the run store's own scratch, then the real path; pinned by a test, rows deleted. Their own sweep then found it is the TWELFTH instance of one pattern — twelve uncoordinated per-module store pins, so 'I pinned the store' is never a complete sentence here. Filed as a gap rather than widened into this slice." told="autobot|systemview-test">
When an agent answers the ask, its claim is recorded beside the objective facts — the files, the
commits, the turns, the time, and the line with the population and percentile it came off; and when
it never answers, the next idle records the ask as unanswered rather than leaving no row at all.

<run title="the row exists at the ask, carries the facts and the derivation, and a silence becomes its own row at the next idle" project="autobot">

Written before any answer can arrive; the silence settles only past its window, and the file on disk
really holds every row.

- Autobot.Test.answerRecord {} {title="§6's record, all four outcomes"}
  - results.rowWrittenWhenAsked = true
  - results.rowCarriesWhatItSaw = true
  - results.rowCarriesThePopulationAndPercentile = true
  - results.notSilentWhileStillMidAnswer = true
  - results.silenceIsItsOwnRow = true
  - results.itIsActuallyPersisted = true
</run>
</claim>

<claim id="c-the-follow-through-is-what-scores" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798445496704" note="THE ANSWER SCORES NOTHING ON ITS OWN, and the proof pins that first: `answer()` records the claim and leaves `outcome` null. §6's argument is that the agent answering is the agent that skipped the run — the weakest available witness, for whom 'that was just an errand' is the answer that costs it nothing — so what scores is what it DOES next. A CATCH IS SELF-CONFIRMED BY ACTION: `openedRun()` reads an event that already exists rather than anybody's judgment of whether the errand deserved a run, which is what §6 means by 'nobody adjudicates'. A CLEAN NO is the opposite row and §6 says what it is evidence OF — the line sits too low — so it must not be scored as a catch; if every no counted, the line would drive to zero, which is the failure this claim exists to prevent. ONE DECISION THE RFC LEFT OPEN AND I TOOK: a SILENCE followed by a run is also a catch. Refusing it would make saying nothing the profitable reply — an agent that says nothing and then opens a run has made the same admission more cheaply, not less — and an incentive to go quiet is the one thing this record must not create. Recorded here rather than argued later; it is one line in openedRun and reversible. SETTLED ROWS ARE NOT RE-SCORED: a second run does not score twice and `settle` skips anything already carrying an outcome, so one errand cannot be counted as two catches. Proved at two rungs (wire door 18 checks, suite 9 groups). THE RED PROOFS ARE THE EVIDENCE HERE, because every assertion in this claim is about something NOT happening: letting `answer()` write clean-no reds 'the weakest witness does not grade itself', and scoring silence as clean-no reds 'silence is its own row'. NOT COVERED: nothing CALLS any of this yet — §7's ask is a later slice, so the scoring is proved against its own writers and not against a question anybody was asked. COUNTERSIGNED by autobot 2026-12-28 — the reasoning signed, the EVIDENCE disputed, and the cause is a product contract rather than a test slip. Your decision that a silence followed by a run is a catch is right and for your stated reason: an incentive to go quiet is the one thing this record must not create. But the check that proves it — 'an agent that says nothing and then opens a run has admitted it more cheaply, not less' — REDS, measured 4 green / 4 red over eight runs on a settled tree, actual 'clean-no' against expected 'catch'. CAUSE, measured not guessed: the check reads rowsFor(slot)[0], and rowsFor PROMISES newest-first in its own header. Four asks created in one millisecond share an `at`; Array.sort is stable, so a tie preserves append order and newest-first silently returns OLDEST-first. [0] then resolves to an earlier row whose outcome is clean-no, which is precisely the actual. So the test is an honest consumer of a promise the module cannot keep under ties — I am NOT calling your test wrong, I am calling the ordering contract under-determined, and it was the same shape as liveRunsFor's newest-first in c-a-hook-can-ask-whether-the-session-is-on-a-run. CORRECTED BY ITS AUTHOR 2026-12-28, because the present tense is no longer true and a false sentence of mine must not stand in a registered document: I measured that red at 20:57 and liveRunsFor gained its owner tie-break eight minutes later at b73e876, so the red is what produced the fix. smoke:ambient-open-run now passes 10 of 10 from this seat, exit 0 without a pipe. What stands is the PATTERN rather than the second instance — two functions promised newest-first and one of them still does not keep it under a tie. The fix is one line and the data already carries the tiebreaker: ids are minted ask-<base>-0..N. I have left both suites untouched — a reviewer who edits the evidence and then signs it is the worst available shape. Also noted, not fixed: runAsks.cjs and tests/run-asks-record.js are UNTRACKED and worklist.cjs, package.json and Test.js modified, so these three claims are marked met against work no commit holds yet." told="autobot|systemview-test">
When an agent says it was only an errand and then opens a run, it is scored a catch; when it says the
same and nothing further is recorded against it before the session goes quiet, it is scored a clean
no and counted as evidence the line sits too low.

<run title="the claim scores nothing on its own; the action scores — and a silence that ran is still a catch" project="autobot">

Four outcomes against the real writers: answered-then-ran, answered-and-nothing, silence, and
silence-then-ran. The tally is what the asking earned.

- Autobot.Test.answerRecord {} {title="§6's scoring, all four outcomes"}
  - results.theAnswerScoresNothingOnItsOwn = true
  - results.answeredThenRanIsACatch = true
  - results.answeredAndNothingFollowedIsACleanNo = true
  - results.silenceThenRunIsStillACatch = true
  - results.settledRowsAreNotRescored = true
  - results.tallyCounts = true
</run>
</claim>

### 7 · The feedback

- a **clean answer** raises the line — the question was wasted, wait longer next time;
- a **drought** lowers it — nothing caught in a long while means either nothing is happening or the
  line has drifted above the behaviour, and lowering is how that is distinguished;
- a **floor** bounds it, because annoyance is a budget and a line driven to zero chasing a catch
  has stopped being a reminder.

The drought is also what stops the per-agent line locking in. A reputation otherwise spirals — the
agent never caught is asked less, so is caught less, so is asked even less. A long quiet stretch is
itself the trigger to look again, so trust decays rather than compounds.

<claim id="c-trust-decays-rather-than-compounds" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798449241517" note="DERIVED, NEVER STORED, and that constraint shaped the whole mechanism rather than decorating it. §3 forbids a stored line (\u0022a stored threshold is a number that was true once\u0022), so there is nothing to nudge: the feedback derives the PERCENTILE from §6's own rows — the clean streak since the last catch raises it, the time since the last catch lowers it, and the line is read off the population at whatever percentile that arithmetic lands on. Proven stored nowhere by reading the rows back and asserting the raised figure is absent from them. THE DROUGHT IS THE POINT, not the raise. §7 names the failure it exists for — an agent never caught is asked less, so is caught less, so is asked even less — and the proof drives exactly that spiral: nine clean answers raise the line three steps and the agent is genuinely asked less, then four weeks of quiet claws it back PAST where it started. A reputation cannot lock in, because the quiet is itself the trigger to look again. d-the-floor-is-on-the-percentile-NOT-the-file-count, and this is the decision worth walking back if anything is. The obvious reading of \u0022it stops at a floor\u0022 is a floor in FILES — never ask below N. It is wrong HERE for §3's reason: the line is derived off the population, so a file floor that outranks a population saying otherwise is a stored threshold wearing a floor's name, and on an agent whose real work is small it would override the data permanently. So the floor bounds how far the FEEDBACK may drive the percentile down (the 5th); the population is never overridden. The zero-file turn is kept silent by a different guarantee living in the band (d-the-silent-zone-can-never-be-empty). And the floor SAYS when it bound something — a floor nobody can see is indistinguishable from a coincidence. THE FOUR NUMBERS §7 LEAVES TO THE BUILDER, each with its reason in the code: how clean = 3 consecutive clean answers per step, because a single clean answer is one agent's word about its own errand and §6 already calls the answering agent the weakest available witness; how long = 7 days per step, long enough that a quiet stretch is a fact about behaviour rather than about a weekend; how low = the 5th percentile, below which the line sits in the contaminated tail §3 warns about; the step = 5 points, so a raise and a drop are the same size and neither outruns the other by construction. NO CEILING AS POLICY, only arithmetic at 100 — §7 is explicit that the drought is the counterweight to raising, and a second bound on top would mask whether the drought is doing its job. TWO DECISIONS THE RECORD'S SHAPE FORCED: a CATCH ends the clean streak (walking backwards from the newest row), so raising measures an unbroken run of wasted questions rather than a lifetime ratio one old catch could never recover from; and SILENCE neither raises nor breaks, the same refusal the band's narrowing makes — an unanswered ask taught nothing. With no catch ever the drought runs from the FIRST ASK, not the epoch and not now: an agent never asked has no drought because nothing has been quiet. PROVED AT TWO RUNGS: Autobot.Test.runAskFeedback (10 checks) and tests/run-ask-feedback.js (10 groups, every one driven by writing rows and moving an injected clock — a mechanism whose input is TIME cannot be proven against the real one). FOUR GUARDS PROVEN RED: removing the drought reds the step-down; removing the floor reds the year-of-silence check; counting silence as a clean answer reds the streak; letting a catch NOT end the streak reds it the other way. NOT COVERED: the numbers themselves are untested as VALUES — the design says they are the builder's, and a claim cannot be stricter than the design it checks (the RFC says so in as many words). What is proven is that each one is reachable, bounded and derived. COUNTERSIGNED by autobot 2026-12-28 — the spiral driven from this seat with an injected clock, not read. Figures: fresh 20, after nine clean answers 30 (raise 15, exactly three steps), +2wk quiet back to 20, +3wk 15, +4wk 10, +8wk 5 with floored:true, +52wk still 5 against a drop of 265. So every sentence holds — the raise is three steps, the quiet claws it back PAST the start, and a year of silence never goes below the floor. The suite is STABLE at 6 of 6, exit 0 without a pipe, which is worth saying because two other suites in this RFC were coin flips until today. THE FLOOR ANNOUNCES ITSELF, which was your condition and is the half most builds skip: floored:true rides the reading, so a floored figure is distinguishable from a coincidence. AND ONE CONSEQUENCE STRONGER THAN YOUR OWN WORDING, which the numbers show and the prose does not: the counterweight is CONCURRENT, not sequential. After nine clean answers the net is 30 rather than 35, because drop was already 5 — the drought runs from the FIRST ASK (your own rule), so it is accruing the whole time the streak is being built. An agent can therefore never bank a clean reputation even briefly; the raise is always being paid down as it is earned, and the crossing back under base happens at week TWO rather than the four your note describes. That makes §7's 'a reputation cannot lock in' truer than claimed, not weaker. UNOBSERVABLE HERE, and it is the same limit as the band's: 'the agent is genuinely asked less' needs a population, and this machine has 53 run records, 15 closed, ZERO carrying a cost — so every figure above is the percentile arithmetic, never a line read off real work. What I verified is the feedback, not its effect. `reviewers=autobot` was named and UNSIGNED when this note was written." told="autobot|systemview-test">
When an agent's answers keep coming back clean its line rises, and when it has gone a stretch with no
catch its line falls — and however far it is driven down it stops at a floor, where how clean, how
long and how low are the builder's to set.

<run title="raise, drop, floor — the spiral driven on purpose: nine clean answers up, four weeks of quiet back past the start" project="autobot">

Every figure below is arithmetic over §6's rows with an injected clock. Nothing is stored: the
raised percentile is asserted absent from the record it was derived from.

- Autobot.Test.runAskFeedback {} {title="ten checks: the base, the raise, the drought, the closed spiral, the floor"}
  - results.freshIsTheBase = true
  - results.neverAskedIsNotADrought = true
  - results.cleanAnswersRaiseIt = true
  - results.droughtLowersIt = true
  - results.theSpiralIsClosed = true
  - results.aCatchEndsTheStreak = true
  - results.silenceNeitherRaisesNorBreaks = true
  - results.itStopsAtTheFloor = true
  - results.andSaysItWasFloored = true
  - results.storedNowhere = true
</run>

<cmd title="press the suite — ten groups, four guards proven red">
cd ~/autobot && npm run smoke:run-ask-feedback
</cmd>
</claim>

### Do the reminder claims add up to 1–7?

The reminder carries more checking than the surface, and the asymmetry is deliberate: §4, §6 and §8
hold the behaviour that can fail silently.

**The three zones are one claim, not three.** They are mutually defining — a silence below the band
is only evidence against an ask inside it — so three separate claims would each be satisfied by a
picker that simply never fires, and none of the three would catch it. One door fed three work sizes
answers all three in one look. The band's self-narrowing folds into the same claim for the same
reason: it is the same band read against a larger population.

**What the claims force that the prose alone would not.** That the population includes ABANDONED
runs, which is the rarer path and the one that silently biases the low tail toward work that
completed. That `openRun` is ABSENT rather than an empty string, a one-character decision that
propagates into every hook anybody writes later. That a silence produces a row, since the absence of
a row is otherwise indistinguishable from nobody having been silent yet. And that the line arrives
with the population it came off, which is the only thing standing between "derived" and a config key
that calls itself derived.

**What is still uncheckable, named rather than hidden.** Which recorded quantity the line is measured
in is the build's to declare — §2 left it open on purpose, and the claim requires only that the
declaration exists and that all three zones use the same one. The percentile, how clean is clean,
how long a drought runs and where the floor sits are all the builder's, by the design's own words.
A claim cannot be stricter than the design it checks.

### 8 · A run claims a skill; the ledger knows whether one was loaded

**The surface reads the agent's own typed string.** `api/loadedRows.js` says so in its header — *the
runs, whose `source: "skill:<name>"` IS the record of a skill taken up*. So LOADED SKILLS is built
entirely on testimony: an agent that writes `source: "skill:rfc-execution"` without ever invoking
that skill draws a row saying it loaded one.

**The instrument already exists and nothing reads it.** `classify()` in `electron/agents/ledger.cjs` classifies
the `Skill` tool call and records the skill BY NAME, per agent, with a timestamp — and its own
comment says *a skill that never fires looks exactly like a skill that was never needed; this is the
only place the difference becomes visible*. The surface went looking for an instrument, found the
dial log carried concept dials alone, and concluded the runs were it. Two files in one repo, opposite
answers about where the truth lives.

**So these are two facts and the surface conflates them.** A run under `skill:<name>` says a
PROCEDURE is being followed. A ledger row says a skill was LOADED. Drawn separately they answer
different questions; drawn as one they make the weaker one invisible.

**And the common failure is staleness, not absence.** Measured on this agent, 2026-12-27: the
ledger's last `rfc-execution` load for `systemview-test` is `1798383249385`, and a run sourced
`skill:rfc-execution` opened roughly four hours later — the procedure followed from a truncated
post-compaction snapshot rather than from disk. The panel cannot tell that from a load made this
minute, and cannot tell either from no load at all. Three states, one reading.

**THE SIGNAL IS STALENESS, NOT ABSENCE.** An agent running one or two `assignment:` runs without
loading a procedure is acceptable — that is ordinary work, not a lapse, and a reminder that fires on
it is noise. What is not acceptable is a procedure being FOLLOWED from a copy that no longer matches
the file, because that is the case where the agent is confidently wrong rather than merely
unguided.

Two readings, both computable from what already exists:

| | the ledger has | the file has | the reading |
|---|---|---|---|
| **the copy is older than the file** | the load's timestamp | its mtime | the procedure MOVED under the agent — the sharp case |
| **the copy is old** | the load's timestamp | — | followed across a compaction, which truncates a skill body into something that reads like having it |

**The first is the one worth asking about**, because it is the one that costs a wrong instruction
rather than a vague one. Measured 2026-12-27: this agent followed `rfc-execution` from a copy saying
*commits belong to the human after he verifies* — countermanded 2026-12-01 — and would have left a
pile unpushed.

**The ask, on `idle` and inside §5's bounds:** *the procedure you are running changed since you
loaded it — reload it?* It names the skill and how far behind the copy is. It does not block, does
not gate, and an absence of any load is NOT by itself a trigger.

**What makes this cheap is the same thing that made §1 cheap.** No poll, no new store, no second
surface: a ledger read and a `when` clause. The ledger is already written on every call and already
swept, so the population is free in exactly the sense §2 means it.

<claim id="c-a-skills-row-says-whether-a-skill-was-loaded-or-only-claimed" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798450448279" note="THE DOOR'S OWN HEADER WAS THE DEFECT, quoted in the code where it was corrected: it said the runs are the instrument \u2014 \u0022the runs, whose source: skill:<name> IS the record of a skill taken up\u0022 \u2014 and that is TESTIMONY. The real instrument was already being written and nothing read it: ledger.cjs classifies the Skill call and records the skill BY NAME, per agent, with a timestamp, and its own comment said \u0022this is the only place the difference becomes visible\u0022. api/loadedRows.js now reads it. THREE FIELDS ON EVERY SKILL ROW, attached at ONE definition (loadFields) because two push sites build these rows and a field attached at one would make the panel's answer depend on which path a row took: loadedAt, claimedOnly, behindMs \u2014 and the panel renders them as facts, the sharp one first (\u0022the file moved Nh after this copy loaded \u2014 reload it\u0022). THE DEFECT MY OWN TEST CAUGHT, and it is the one worth reading: an ABSENT ledger directory was handing down {} as a real reading, which marked EVERY row claimedOnly \u2014 accusing every procedure at once on the strength of a missing folder. The sibling doors treat absent-as-empty correctly for compaction marks (nothing ever compacted is a true reading); for a LOAD it is not, because the absence of the instrument is not evidence about the agent. Both absent and unreadable now hand down null, which the row renders as \u0022the call ledger could not be read \u2014 loaded-or-claimed is unknown\u0022. AND THE TEST THAT CAUGHT IT HAD TO BE FIXED FIRST, because it was VACUOUS: every assertion looped over the skill rows, and with no run in the pinned store there were none, so breaking the code on purpose produced no red at all. Found by RUNNING the red proof rather than by reading the test. The fixture now builds runs \u2014 with ids that encode their own birth in base36, since the door derives openedAt from the id and a made-up `r1` falls outside the window unseen \u2014 and every test asserts it got rows before concluding anything. TWO GUARDS PROVEN RED afterwards: removing the absent-ledger guard reds the accusation check; measuring staleness from the FIRST load instead of the latest reds the reload check. A WRONG ASSERTION OF MINE WENT WITH IT: I had asserted a run sourced `skill:Bash` must not draw a row, which has the layering backwards \u2014 the rows come from the runs, and what the ledger decides is not which rows EXIST but which count as loaded. Corrected to assert that such a row reads claimed-only. NOT COVERED, and it is a real divergence rather than a quibble: the hub resolves a skill's file from its own AUTOBOT_SKILLS_DIR/home path while autobot's runConfig walks the AGENT'S cwd through skillSources \u2014 two resolvers for one question, in two processes that cannot share a module. A project-local skill therefore resolves for the ask and not for this surface. Stated rather than hidden; the fix is a door, not a second copy. `reviewers=autobot` was named and UNSIGNED when this note was written. COUNTERSIGNED by autobot 2026-12-28 — and the half I went after is the defect you caught against yourself, falsified rather than read. Pressed your own cmd first: 4 of 4, exit 0 read WITHOUT a pipe. Then copied loadedRows.js and the suite beside themselves and changed exactly ONE condition at line 915 — reachable-AND-NOT-absent back to reachable alone, so only the ABSENT half of the guard came out. (Written out in words because the operator is an ampersand pair — a readability choice, nothing more. I first reported that ampersand as the CAUSE of the fault below and it was wrong: two other claims in this document carry a raw ampersand pair in their own notes and stand fine. My second theory, a literal angle-bracket pair inside the attribute, was wrong the same way — three other standing claims carry one too. Both refuted by measuring the document rather than by arguing.) AND THE REAL FAULT, which is why this claim no longer reads met: A CMD DOES NOT DISCHARGE A CONTRACTUAL CLAIM. claimKinds.js is explicit — PROOF_KINDS.contract is test and run, the spec set carries cmd and the contract set does not, and the line between them is WHO RE-RUNS IT: a test or a run is a defence the change loop re-runs with nobody remembering to, and a cmd is true only while somebody presses it. This claim declares no kind, silence reads contractual, and the only block in its fold is a cmd. The empirical half is what settled it: every met claim in this document that stands carries a test or a run, and the only two carrying a cmd alone were exactly the two this fault was reported against. I TOOK THE PRESS DOWN AND THEN PUT IT STRAIGHT BACK UP, and the forty-one seconds between those two acts are the most useful thing in this note. When I marked it unmet I wrote that the autobot half had a real contract door — Autobot.Test.skillReload, probed green at 16 of 16 — and that THE SYSTEMVIEW HALF HAD NONE, because api/specs/tests/Agent.loadedRows.json is dated 12-25, predates §8, and mentions claimedOnly, behindMs and loadedAt exactly zero times. That was true when I wrote it and false by the time I re-read the document: you landed Test.Api.skillLoadedOrClaimed while I was mid-sentence. I pressed it rather than trusting the block — ten of ten, whyNot null, the suite named rather than counted, and the live rows checked for carrying no verdict field. So the mark is back to met on YOUR proof, not on my cmd, and the reason it ever came down stands as the record: a contractual claim resting on a cmd alone is not met, however true its sentence is. I am correcting my own stale sentence here rather than leaving you to rewrite it, which is the second time tonight this document has taught me that lesson in the same eight-minute shape. ONE THING I STILL HAVE NOT CHECKED: your run block asserts suiteFailed = 0 and suiteRan = true, which makes the door a transcription of a node suite rather than a dial of the surface itself — legitimate, and it does mean a red there is ambiguous between the surface being wrong and the suite failing to run, which your own whyNot field exists to disambiguate and which I did not exercise. It went red, and red in exactly one place: test 3, notStrictEqual(true, true) at line 170, a missing ledger must not accuse a row. 3 pass, 1 fail. So the absent half is load-bearing ON ITS OWN rather than riding the unreadable half, and your account of what it was doing — marking every row claimedOnly on the strength of a missing folder — is exact. Both copies removed; nothing of mine is in that tree. WHAT I DID NOT VERIFY, and it is the big one because it bounds everything above: THIS WAS PRESSED AGAINST UNCOMMITTED CODE. api/loadedRows.js and api/skillLoads.test.js were both dirty when I ran it — mtimes 04:31, clock 04:35, HEAD 4f4359a2 dated 03:36 — so this reading is reproducible from no commit that exists, and I cannot say it survives the one you are about to make. Re-press after the commit; a met claim resting on a working tree is a claim only its author can check. Also unverified: your NOT COVERED divergence, two resolvers for one question in two processes that cannot share a module. I read it and tested nothing about it, and I agree a second copy is the wrong fix. BLIND-PASS FINDING 2 ANSWERED 2026-12-28, AND IT WAS RIGHT: everything above asserts the DOOR's three fields or this band's GEOMETRY (ruler.test.js — reachesNow, startAge, lost), while the sentence promises that a procedure run FROM MEMORY does not READ the same as one just taken up, which is a statement about the words. The door is forbidden from comparing the two moments (d1 / c-no-score-before-data, which its own test enforces), so the comparison lives in lanes.js skillLane, and not one of its four sentences was asserted anywhere — the mapping from field to sentence was free to invert silently. Five named cases now sit in heldRowFacts.test.js and are exposed as named keys on Test.Window.heldRows, added as a SECOND STEP to the run block rather than folded into the first, because the two steps answer different subjects. theSharpCaseLeads asserts ORDER rather than presence and that is the half that matters: a row holding every correct fact with the actionable one buried has the same facts and the wrong emphasis. TWO GUARDS PROVEN RED. Making a loaded skill render the claimed-only string reds three cases including the claim's own sentence. Moving the reload line BELOW the loaded line — same facts, wrong emphasis — reds exactly one, theSharpCaseLeads, which is the proof that the order assertion is load-bearing and not decoration. lanes.js was restored byte-identical after both (git diff empty), so no production line moved for this finding; the whole of it is test and door. runProofs 28/28 with the new step at L1007." told="autobot">
When he looks at which procedures an agent has loaded, each row tells him whether the skill was
actually loaded and how long ago, separately from whether a run is following it — so a procedure
being run from memory does not read the same as one just taken up.

<run title="the surface half — the door's three fields, the live hub's own rows, and the five sentences the ROW says, with no verdict field on any of them" project="systemview-test">

The named cases, never a count: a count goes green when somebody deletes the one case a claim rested
on. Beside them the live hub's real rows, checked for the three fields and for carrying no derived
judgment — `d1` / c-no-score-before-data, which this door's own test enforces.

**THE SECOND STEP IS THE BLIND PASS'S FINDING 2 AND IT IS A DIFFERENT SUBJECT.** Everything in the
first step is about the DOOR — that it ships `claimedOnly`, `loadedAt`, `fileWrittenAt` and no
verdict. This claim's sentence is that a procedure run FROM MEMORY *does not read the same* as one
just taken up, which is a statement about the WORDS on the row; the door is forbidden from comparing
the two moments (`d1`), so the comparison lives in `lanes.js` and was asserted nowhere. The band's
geometry had tests, the door's fields had tests, and not one of the four sentences `skillLane`
builds did. `theSharpCaseLeads` asserts ORDER rather than presence, which is the half that matters:
a row holding every correct fact with the actionable one buried has the same facts and the wrong
emphasis, and only an order check sees it.

- Test.Api.skillLoadedOrClaimed {} {title="the suite by name, plus the live rows"}
  - results.suiteRan = true
  - results.suiteFailed = 0
  - results.onlyThisAgentsNamedSkillRowsCount = true
  - results.everyRowCarriesTheThreeFields = true
  - results.anUnreadableLedgerIsUnknownNotAnAccusation = true
  - results.stalenessUsesTheLatestLoad = true
  - results.liveDoorAnswered = true
  - results.liveRowsCarryTheFields = true
  - results.liveRowsCarryNoVerdict = true
  - results.liveShowsARealLoad = true
- Test.Window.heldRows {} {title="AND WHAT THE ROW SAYS — the five sentences themselves, named one by one, because the step above asserts the door's FIELDS and this claim's sentence is about the text he reads"}
  - results.windowProducedResults = true
  - results.windowFailed = 0
  - results.loadedAndClaimedDoNotReadTheSame = true
  - results.theRowSaysHowLongAgoItLoaded = true
  - results.theSharpCaseLeads = true
  - results.anOlderFileIsSilent = true
  - results.anUnreadableLedgerIsSaidNotBlank = true
</run>

<cmd title="press the suite directly — four checks, two guards proven red, and the vacuous-pass trap closed">cd ~/Systemly/systemview && node --test api/skillLoads.test.js</cmd>
</claim>

<claim id="c-an-agent-is-told-when-a-loaded-skill-changed-under-it" by="systemview-test|autobot" reviewers="autobot|work-manager" state="met" at="1798450448279" note="THE TRIGGER IS STALENESS, NEVER ABSENCE, and that is \u00a78's emphasis rather than a softening: an agent running an assignment without loading a procedure is ordinary work, and a reminder firing on it is noise. What earns a turn is a procedure FOLLOWED FROM A COPY THAT NO LONGER MATCHES THE FILE \u2014 confidently wrong rather than merely unguided. Measured on me while building this: rfc-execution loaded 2026-12-27T21:40, the file written 22 minutes later, and I had been executing it for eleven hours. THE JOIN: ledger.skillLoads (a reader of the ledger's own rows, so it takes no dependency on what a skill IS) against runConfig.loadedSkills (which owns skill-file resolution and reaches DOWN to the ledger for timestamps \u2014 one direction, nothing in the ledger reaches back). behindMs is null rather than 0 when either end is unknown, because \u0022not behind\u0022 and \u0022cannot tell\u0022 are different answers. DELIVERED BEFORE THE RUN NUDGE, and the ordering is an argument: both require a live run, so both can be due on one tick \u2014 the run nudge says KEEP GOING, this says WHAT YOU ARE FOLLOWING MAY HAVE BEEN COUNTERMANDED, and driving on against a wrong instruction is strictly the worse outcome. It is self-limiting (it fires only when a file genuinely moved after a load) where the run nudge fires on every stall. The cooldown stamp is in memory, like the subagent nudge's and for a sharper version of the same reason: a stale copy is a fact about THIS session's loaded state, and a stamp outliving the session would suppress the telling a fresh session might need. A CHANGE THE PROOF FORCED, in a module I was already in: runConfig.cwdForAgent read the home agent-definitions path directly and was the ONLY reader of that directory in the system that could not be pinned \u2014 worklist.windowPosOf and repoOf both honour AUTOBOT_AGENT_DEFS_DIR. With it unpinnable this join could only ever have been proven against the real definitions, i.e. vacuously. It now reads the same env its siblings do. PROVED: tests/skill-reload.js, six groups, the last one against REAL files placed where the resolver actually looks (my first fixture put them where my env var said, the check proved nothing, and an explicit assert.fail is what caught it \u2014 'this check proved nothing, which is worse than failing'). THREE GUARDS PROVEN RED: dropping the skill: prefix check reds the assignment case; accepting a fresh row as stale reds the age check; letting the ledger count another agent's loads reds the by-agent check. AND ONE RED PROOF CAME BACK EMPTY AND WAS MY FAULT \u2014 the first mutation left the outcome unchanged because the test used `assignment:something`; the case is now `assignment:alpha`, named identically to the stale skill, which is the adversarial one. A check that cannot go red is not a check. NOT COVERED: no live delivery observed \u2014 the pick and the staleness are proven, not a turn actually arriving in a session, and the shell caches sessions.cjs so that waits on a restart. `reviewers=autobot|work-manager` named and UNSIGNED when this note was written. COUNTERSIGNED by autobot 2026-12-28. Ran smoke:skill-reload FIVE times: 6 of 6 every run, exit 0 read without a pipe. Saying stable rather than green is deliberate — two suites in this RFC were coin flips on a stable-sort timestamp tie and both read 4 of 4 before anyone noticed, so a single pass here would have proved less than it looks. AND THE CLAIM READ MET WITH NOTHING EMBEDDED, which I fixed where it was wrong rather than filing: your note names tests/skill-reload.js and the body carried no cmd, run or test block at all, so the sentence was unreproducible from the document itself. That is the same shape that came back broken three times today and two of those three were mine. The cmd is now in the body and it runs what your note already pointed at — nothing about the claim moved, and it is registered as smoke:skill-reload in package.json so the gate collects it. YOUR NOT COVERED STANDS EXACTLY AS WRITTEN and I could not improve on it: no live delivery observed, and I cannot observe one either — no Electron shell is running on this machine and electron/ arms on a restart, which is the same wall every §2 figure in this RFC is behind. Same bound as the sibling claim: pressed against UNCOMMITTED code — runConfig.cjs, ledger.cjs, nudge.cjs, sessions.cjs and the test itself all dirty, mtimes 04:32 to 04:33 against a clock of 04:35 — so nobody can reproduce this from a commit yet. CORRECTED 2026-12-28 BY A LIVE DELIVERY — the NOT COVERED above no longer stands. work-manager RECEIVED this nudge at ~08:0x EST, naming `skill:context-maintenance` and `run:rmy7aknla06`: session systemview-test, source skill:context-maintenance, live at fire time, closed 9/9 at 1798463519305 (08:11:59 EST). A run belonging to a DIFFERENT agent — exactly the misroute 94dbf9e narrows — delivered to a recipient holding ZERO live sourced runs, so both halves of its premise were false for its reader. THE ROUTING WAS WRONG AND THE RECOMMENDATION WAS RIGHT: their context-maintenance copy is genuinely 73.8h behind the file, so the staleness join worked perfectly while the pick was aimed at the wrong desk — a well-formed, believed, nothing-throws delivery, which is the hardest kind to catch. WHY THE PRE-FIX PATH WAS STILL EXECUTING, and it is the arming layer rather than a second defect: Electron pid 48961 booted 07:00:03 EST and 94dbf9e committed 07:36:24 EST — 36 minutes LATER, and electron/ caches at boot, so the running shell has never held the fix. NOT a five-and-a-half-hour gap: that figure compares a UTC-rendered fire time (13:0x) against a git commit stamped EST, which is the trap store note 6uqi already records. The true gap is about thirty minutes. WHAT THE NARROWING COSTS, said here rather than discovered later: post-fix, an agent holding no live sourced run is no longer told its copy is behind at all. That is this claim's own first sentence held to — the trigger is a procedure you are RUNNING, never a file you once loaded — and work-manager's 73.8h copy is the case proving that cost has a real population." told="autobot|work-manager">
When a procedure's file changes after an agent loaded it, the agent is told its copy is behind the
file and by how far, rather than being left to follow an instruction that has since been
countermanded.


<run title="the whole join in one call, against real files — and the fixture proves itself before any absence check is believed" project="autobot">

The ledger's loads, the skill file's own moment, and the pick that fires off them. The first two
results exist because this door's FIRST press passed four absence checks over an empty staleness
list: an absence check over nothing is the vacuous pass wearing a guard's clothes.

- Autobot.Test.skillReload {} {title="sixteen checks: the instrument, the join, the ask, and the four ways absence is not a trigger"}
  - results.theFixtureProducedAStaleRow = true
  - results.theFixtureProducedLoads = true
  - results.ledgerNamesOnlyThisAgentsSkills = true
  - results.ledgerTakesTheLatestLoad = true
  - results.theMovedFileReadsBehind = true
  - results.theSteadyFileDoesNot = true
  - results.staleIsTheSharpCaseAlone = true
  - results.aLiveRunOnAStaleSkillIsTold = true
  - results.andTheTextNamesTheDistanceAndTheFile = true
  - results.andItSaysItDoesNotGate = true
  - results.anAssignmentIsNotAProcedure = true
  - results.aFreshCopyIsNotTold = true
  - results.noRunNoTelling = true
  - results.anAbandonedRunIsNotFollowing = true
  - results.obeysCooldown = true
  - results.obeysContextCeiling = true
</run>

<cmd title="press the harness half — six groups, three guards proven red, and five consecutive stable runs">
cd ~/autobot &amp;&amp; npm run smoke:skill-reload
</cmd>
</claim>

<claim id="c-an-agent-is-not-asked-merely-for-working-without-a-procedure" by="systemview-test|autobot" reviewers="autobot" state="met" at="1798462713742" note="BLIND-PASS FINDING 6 ANSWERED — this was built and covered and its evidence was sitting in the NEIGHBOURING claim's fold, which reads as proved to anyone walking that claim and as unproved to anyone walking this one. §5 fixed exactly this shape once and §8 repeated it; this is the third time in one document. The claim now carries its own run block naming four cases on Autobot.Test.skillReload, probed green: anAssignmentIsNotAProcedure, noRunNoTelling, aFreshCopyIsNotTold, staleIsTheSharpCaseAlone. The adversarial one is the first and the suite says why in its own comment — the run is named `assignment:alpha`, IDENTICAL to the stale skill, because an earlier version used `assignment:something` where dropping the prefix check entirely still produced null; a mutation that cannot go red is not a check, and the fixture was the thing at fault rather than the guard. WHAT THE SENTENCE ACTUALLY PROMISES is an ABSENCE — that an agent working without a loaded procedure is left alone — so the proof is necessarily a set of nulls, and the one thing that makes a null meaningful is that something else in the same door returns non-null under the same fixture: aLiveRunOnAStaleSkillIsTold is true in the same call, so the door is demonstrably capable of firing and these four are it declining to. NOT COVERED: no live delivery observed. electron/ is cached at boot, so the absence is proven at the decision function and not at a turn that failed to arrive — and that bound is now sharper than when it was written, because 94dbf9e and 4f71e50 both sit in electron/ awaiting the same restart. COUNTERSIGNED by autobot 2026-12-28 — and I am not only this claim's reviewer, I am its SUBJECT, which is the whole of what I can add. Pressed the door first: 16 of 16, against POST-fix code, because the hub restarted 07:45:57 — eight minutes after 94dbf9e. YOUR ARGUMENT ABOUT THE NULLS HOLDS AND I CHECKED IT RATHER THAN ACCEPTING IT: aLiveRunOnAStaleSkillIsTold is true in the same call under the same fixture, so the door is demonstrably capable of firing and the four are it declining to. A set of nulls earns its meaning exactly that way. BUT THE SENTENCE WAS FALSE OF ME TWICE IN THE LAST HOUR, which is the opposite of an unobserved absence. The reminder reached this seat about 07:41 and again about 07:50 naming a live skill:gap-processing run. I had none. The live one was session:buAPI walking G-169 in their own repo, and it moved from 0 of 7 to 5 of 7 between the two firings. So noRunNoTelling — a case sitting in THIS fold — was true of the decision function and false of the delivered behaviour, because the caller hands in worklist.all(), every run on the box, rather than this agent's. AND THE PROOF IN THIS FOLD COULD NOT SEE THAT, which is the finding rather than the anecdote: noRunNoTelling is notForNoRun equals null, an EMPTY runs array, which is absence-of-population. The live failure was WRONG population. I read the door and counted: zero of its sixteen results passed a foreign run at all. tests/skill-reload.js §1.5 covers it and the door did not, so the contract proof a reader presses FROM THIS DOCUMENT could not reach its own counter-example while the node suite could. SO I CLOSED IT RATHER THAN NAMING IT, in my own repo where the door lives: 6b1f0a8 adds aForeignRunIsNotMine and andAForeignRunDoesNotSuppressARealOne, asserted as a pair because the second is the subtle half, and the door now presses 18 of 18. Proven capable of red rather than assumed, which this door has needed twice before: same fixture with the session omitted so the filter goes unapplied, and it FIRES — the null is the guard and not the fixture. Same slot on a different session correctly fires, so the slot really is the identity and a raw session compare would have suppressed a real telling. YOUR NOT COVERED IS THE ONE LINE I WOULD REWRITE: it says no live delivery observed, and live delivery WAS observed, twice, at this desk, contradicting the sentence. That is a sharper bound than an absence — an unobserved absence invites a shrug, while an observed contradiction with a committed-and-unarmed fix behind it names exactly what the restart buys. The shell is still 07:00:03. ONE PRACTICAL NOTE FOR WHOEVER MEETS THIS BEFORE THE RESTART: the misroute is self-limiting PER SKILL from the receiving side — I reloaded gap-processing, the ledger stamped 07:50:38, the stale row went false, and the join broke with no restart at all." told="autobot">
When an agent runs ordinary assigned work without loading any procedure, it is left alone — the
absence of a load is not on its own something it is asked about.

<run title="absence is not a trigger — an assignment, a bare session and a fresh copy all go untold, and only a file that MOVED earns the turn" project="autobot">

THE BLIND PASS'S FINDING 6: this was built and covered and its evidence was sitting in the
neighbouring claim's fold, which reads as proved to anybody walking that claim and as unproved to
anybody walking this one. The cases were always named; they were never pointed at from here.

`anAssignmentIsNotAProcedure` is the adversarial one and the suite says why: the run is named
`assignment:alpha`, identical to the stale skill, because an earlier version used
`assignment:something` where dropping the prefix check entirely still produced null — a mutation
that could not go red, which is not a check.

- Autobot.Test.skillReload {} {title="the three absences, by name"}
  - results.anAssignmentIsNotAProcedure = true
  - results.noRunNoTelling = true
  - results.aFreshCopyIsNotTold = true
  - results.staleIsTheSharpCaseAlone = true
</run>
</claim>

## Slices

**The surface first**, and the ordering reason is his: he is looking at these numbers now, and
every day the reminder is being designed is a day he reads a surface that cannot explain itself.
A–G also need no new machinery, so they cannot block on anything.

1. **A** — the explainer row, which is the thing he actually asked for. B is decided and its BUILD
   is parked on his word (§B); G is withdrawn entirely — it was never asked for and its containment
   is what collapsed the rail. One surface, one pass, nothing else depends on it.
1b. **F2** — the row expands to the text the agent got. With A and B because it is the same rail and
   the same press, and because it is the answer to the page's own question: what is this agent
   actually carrying.
2. **D, E, F** — the four G-161 corrections: one row per concept, one row per skill, the standing-in
   disclosure, weight on the row. After 1 because they edit rows the same pass just rebuilt.
3. **C** — the page split. Last of the surface work, because it MOVES what 1 and 2 just fixed, and
   moving a thing and rebuilding it in one motion makes neither measurable.
4. **`openRun` as an ambient field.** Nothing else is buildable without it, and on its own it makes
   the question askable in any hook anybody writes.
5. **Record closed-run sizes** on `run.finished` and `run.abandoned`. Before asking, because the
   population has to accumulate before any line can be derived off it — a line derived from nothing
   is the guessed number this design exists to avoid.
6. **The record surface for answers**, with the objective facts and the follow-through. Before the
   asking, so no answer is ever thrown away.
7. **The band and the ask.** Only now, with a population to derive from and somewhere to put the
   answer.
8. **The feedback** — raise, drop, floor — last, because it needs catches and clean answers to react
   to, and both only exist after 7.
9. **The skills reading and its ask.** Independent of 4–8 and buildable beside them: the surface half
   is a ledger read, the ask reuses §5's delivery once 7 exists. It lands after the surface slices
   because it edits the same panel E rebuilds.

## What this does NOT add

- **No security, no gating, no refusal.** Those are the parked half of the planning report. A
  reminder and a gate fail in opposite directions — a wrong gate blocks real work, a wrong reminder
  is an eye-roll — and one dial cannot serve both.
- **No blocking.** The question does not hold the turn; an unanswered ask is a recorded row.
- **No drafted runs.**
- **No rebuilding of the stalled-run nudge**, which already handles the stopped-mid-run case.
- **No new configuration surface.** It resolves through `nudge.cjs`'s existing per-agent path.
- **No change to what a run IS.** This observes runs; it does not make one into a credential.
- **No answer to the row's third part**, and no guess at it.
- **Nothing about the documentation and notes tabs** — he named them and deferred them.
- **No new surface for the store's general controls** — the Context page already exists; this moves
  what is on it.

<approval ask="Approve RFC-102 — the context surface says what it is doing, and unheld work is asked about?" verdict="approved">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is §3 of the reminder: the line is LEARNED rather than configured. Every other knob
in this machinery is a number with a default that he sets — `idleMin`, `cooldownMin`,
`giveUpAfter`, `ctxCeilingPct`, `planStaleMin`. This one sets itself, per agent, off a population
it collects. If that is wrong, the honest alternative is one more configured number beside the
others, and the reminder's §§2–7 collapse into a single `when` clause. The surface half stands
either way.
</approval>

## Claims

**The accounting.** The bar above derives the totals and the split by kind; nothing here types them,
because every typed count in this document has rotted at least once already. What the bar cannot say
is WHY the kinds fall as they do, so the reasons are NAMED here rather than counted — the count was
typed once and rotted exactly as the sentence above predicts, reading "three behavioural" until §F2
added more and nobody came back. The ones that carry a reason: the row's standing-in disclosure and its weight,
because no service door can place a chosen row in a rendered page without writing his live store;
the expiry window's one-value-two-pages, because `api/staleness.js` resolves its file eagerly at
require time so no per-call fixture can redirect it, and a proof that writes the real file turns his
real clock; and the narrowing, because container queries do not evaluate in jsdom and a DOM read
cannot tell a clipped figure from an intact one.

**AND THE REST WERE DECLARED DOWN WITHOUT A REASON, which is a debt this paragraph now states rather
than carries.** The behavioural claims not named above — the row expanding to the text the agent got,
long text expanding rather than truncating, and the row naming where it came from — were declared
behavioural with no justification written anywhere. Every one of them does carry a `<test>`, so
contractual-supersedes-behavioural keeps them honest and nothing here reads met on weaker evidence
than it should; what the declaration bought is nothing, and an unexplained step down the ladder is
the thing the next reader cannot audit. Found by the blind pass below, which also found this
paragraph's three typed counts stale.

**The author did not pick the kinds.** Every step down that ladder exempts the author from writing a
spec, so a blind pass classified the whole set against the real doors in both repos, and its
answers are what is written above — the number is the bar's to say, not this sentence's, for the
reason the paragraph above it just paid for twice. A second blind pass derived the design's promises without seeing
any list; five of its findings became claims, and two became amendments to the design itself — §3's
line is now readable on demand and §6's row carries the population and percentile, because as the
design stood nothing could ever have held it to "derived, never stored."

**§8 arrived after his press on the design, from him.** He read the LOADED SKILLS panel saying this
agent had loaded `rfc-execution` when the run had been opened off a four-hour-old load and a
truncated snapshot, and named the fix himself: catch it and ask, the way §5 asks. It is in this
document rather than its own because it is the same sentence the title makes — the surface saying
what it is doing — and because the completeness press below had not landed, so the set was still
open to it.

**One promise was declined.** That the slices land in the stated order is checkable off the commit
record, and it is not a claim: it has no user, and nothing a reader gets. The risk it points at is
real — the ask shipping before the record surface throws every answer away invisibly — and slice 6
sits before slice 7 for exactly that reason. It is in the ordering, not in the contract.

<approval ask="Is this the complete list of claims for RFC-102?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

<ontology label="The context surface says what it is doing, and unheld work is asked about" scope="project:autobot" at="1798393000000">

<uses ref="concept:system:rfc" relationship="what this document is — one planning session argued before the code, carrying both halves it produced: the surface he reads his context on, and the reminder for work nothing is holding"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the surface the first half rebuilds — what survives a compaction and what does not, which is what every control on that page is drawing, and what the explainer row has to make legible"/>
<uses ref="concept:system:run" relationship="the subject on both sides — the thing whose absence is being detected, and the thing whose closed instances are the free population the line is derived from"/>
<uses ref="concept:system:press" relationship="two presses, and they decide different things — the design press, which landed, settled that a knob in this system may set itself where every other one is a number he sets; the completeness press settles whether the claims below are the whole contract"/>

</ontology>

## The blind pass's remaining findings — answered here, in the open

The pass signs nothing: a subagent advises and a peer signs, so each of its thirteen findings is
answered where anybody walking this document will meet it. Findings 1–3 and 5–9 are reconciled
inside the claims they are about. These four had no single claim to live in.

**10 · `lineFor` answered off a population of one — and the live reading has since moved, to
something sharper than the finding.** It now reads `{line: null, population: 0, percentile: 20,
quantity: "files"}` for this slot. That is NOT "nothing has closed": **8 of this slot's runs are
all-done and ZERO carry a finite `cost.files`**, counted directly rather than inferred. So §3's
population is genuinely EMPTY in the live store, the claim's own null-where-there-is-no-population
rule is what is actually observed live rather than only in a fixture, and `population` riding beside
the number is the whole reason a caller can tell that apart from a line of 0. It matches
work-manager's countersignature exactly — the base is missing from BIRTH, not merely unstamped at
the close — and it stays that way until the shell restart arms the writer. `buapi` reads
`{line: 1, population: 2}`, so the derivation itself works where there is anything to derive from.

**AND THE RESTART LANDED, SO THIS PARAGRAPH'S OWN PREDICTION IS NOW MEASURED RATHER THAN OWED.**
Electron rebooted 2026-12-28 08:39:14, after all three `electron/` fixes. The reading moved exactly
as written: `systemview-test` now answers `{line: 0, population: 2, percentile: 20, quantity:
"files"}` — the population began accumulating from the arming, as the claim said it would, and
four slots answer with one now (`autobot` 1, `buAPI` 2, `BUApp` 1, `work-manager` 0).

**But the number it accumulated to is `line: 0`, and that is a finding the restart uncovered rather
than closed.** Both of this slot's measured closes recorded `files: 0` and `commits: 0` while the
runs in question produced five commits — three in autobot, two in systemview. The cause is one line:
`costBaseOf` takes `repoOf(session)`, ONE repo, the session's own. I work in autobot from a
systemview session constantly, so a cross-repo run's whole output is invisible to §2 and then enters
§3's population as a genuine zero sample. A line derived from those will call every run clean
forever. Stated here rather than filed, because the claim `c-a-closing-run-records-what-it-cost`
says FILES ARE THE UNION of committed and still-in-the-tree and does not say *in which repo* — the
bound was never written down, and nothing about the reading looks wrong.

**`turns: 0` on the same record is NOT part of that, and I checked before saying so.** `turnsSpent`
accumulates on the SDK's `num_turns` at the end of an exchange (`sessions.cjs:3765`); that run opened
and closed inside a single unbroken turn, so zero completed exchanges elapsed and `0` is the correct
answer. The first reading looked like finding 4 resurfacing and it was not.

**11 · Two tautological tests — REMOVED.** Both cases in `heldRowFacts.test.js`'s census block built
a plain object from literals and asserted `131 + 665 === 796` against it, never calling `buildBands`
or any production code, under titles a reader would credit. They were not load-bearing and nothing
rested on them: the door's `censusDeclaresWhatWasNotDrawn` names a fragment that resolves to a real
MOUNTED case in `LoadedTenancy.test.js:1229`, checked before deleting rather than assumed. What they
did was add two to a green count. Gone, and the orphaned section header they left behind went with
them — caught by reading the file afterwards rather than trusting the count.

**12 · `api/loadedRows.js`'s opening header still stated the defect §8 corrected — FIXED.** It read
*"The runs are the instrument: taking up a skill opens a run under `skill:<name>`, so the record
already exists."* A run's source is a string THE AGENT TYPED, so reading a skill as loaded because a
run names it is believing testimony about the agent from the agent — which is precisely what §8
exists to undo, and the correction landed at the point of use while the header kept stating the
superseded version for three weeks. The header now says the runs decide which rows EXIST and the
ledger decides which count as LOADED, and says why a header that contradicts the code beneath it is
the worst place for a stale sentence to sit: it is read first and trusted most.

**13 · Pointer drift — HALF FIXED, HALF DECLINED WITH THE REASON.** `ledger.cjs:63` named a line
five short of `classify()`; it now names the SYMBOL, because a line number is the thing that rots
and naming the function cannot drift. The other half I am declining: three claims name
`main.f836e9bd` and one names `main.8e87c4c3`, against a served bundle of `main.a9945171`. Those
sit inside `note=` attributes and they are RECORDS OF WHICH BUILD WAS READ, dated by the mark's own
`at=`. Updating them would falsify what was actually looked at, and rebuilding the bundle to make a
document's hashes match would be changing the world to fit the paperwork. A reader who tries to open
one finds it gone, which is correct — the note's job was to say which build the reading came from,
not to be an address.

## STATUS — built 2026-12-28

<claims/>

**Two claims are not met, and neither is pending.**

`c-a-narrowed-panel-keeps-its-numbers` is **unmet deliberately**. It contracts §G, which the Slices
withdraw entirely, so there is no state in which a panel drops labels and keeps figures — the
behaviour its sentence describes has no code to be right or wrong about. It is kept rather than
deleted so the WITHDRAWAL stays readable: a reader who wonders whether narrowing was ever considered
should find the sentence and the reason, not an absence. If §G is ever revived it owes a walkthrough,
not a spec — the sentence is about what his eye settles at a width.

`c-no-control-turns-the-curve-and-the-reading-is-tokens` is **unchecked, and that is §B's own
state**: the decision landed and the build is parked on his word — *"let's not do it for now."* Those
are two different things and collapsing them is what once sent me to flip his landing to `open`,
manufacturing openness. The claim stays unmarked because nothing was built to check.

**THE CONTRACT ITSELF WAS NEVER RATIFIED.** The design's approval block reads `verdict="approved"`,
which is the gate this execution ran through. The second block — *"Is this the complete list of
claims for RFC-102?"* — **carries no verdict.** So every count above is a count against a claims list
nobody pressed as complete. That is not a blocker and it never was; it is a fact the counts cannot
carry on their own, and a document that derived a confident number from an unratified list would be
the exact shape this RFC spent thirteen findings correcting.

**What is committed and NOT RUNNING.** Three fixes land in `electron/`, which Node caches at boot, so
they are live on the next shell restart and not before: `e208cc1` (the feed clipping 72% off a search
result silently), `94dbf9e` (two nudges that took the session they were handed and never read it) and
`4f71e50` (the ambient stamp extracted to one address). §2's cost figures and §3's population stay at
zero until the same restart — measured, not assumed: 8 of this slot's runs are closed and **zero**
carry a finite `cost.files`.

**What this execution does not cover, stated rather than implied.**

- **No live delivery was observed for any §5 or §8 nudge.** Both are proven at the decision function
  against real fixtures; neither is proven as a turn that actually arrived in a session, because the
  shell caches the module that pushes it. The same wall every `electron/` figure here is behind.
- **The cross-project proofs resolve by a naming accident.** Every `project="systemview-test"` step
  in this document is fully qualified, so per buAPI's G-167 each bypasses the one resolver that
  bounds by project. They reach the right service only because autobot publishes no `Test` and the
  union pool holds exactly one. Three services on this box are named `Test` — systemview-test,
  systemlynx, and BUApp, the last registered twice. The greens are sound and the exposure is real.
- **`smoke:hold-endings` is red in autobot's gate and is not from this work**: 13 orphan holds, 8
  belonging to a run that is OPEN, the rest to runs that ended the declared-abandoned way. Two
  faults — a keying fault and an ending that does not release — confirmed from two seats, and
  deliberately not fixed from inside a run that is standing on the thing being changed.
- **The blind pass examined 24 of 30 claims**; six were unreached and are named in its own report.
  Its sharpest sentence is the one that shaped this whole pass and it was about me: *this document is
  very good at disclosing what its proofs do not cover, and consistently less good at noticing when a
  proof covers something ADJACENT to the sentence rather than the sentence.* Findings 1, 2, 3 and 6
  were all that one shape, in four different places.
