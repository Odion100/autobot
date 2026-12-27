# G-159 — a run record cannot say where the window stood at its open or close

<gap id="G-159" by="systemview-test" accepted="2026-12-26" resolved="2026-12-27"/>

## The work that hit it

The owner, reading BUApp's Loaded Context page live, 2026-12-26: an agent at **55% of its window**
invoked `context-maintenance`, and the new run's bar appeared **footed at 0% — the empty window —
and drawn 25 points long**, a full rot history for a procedure one minute old. His rule, stated at
the window: *"the way the scale starts is at zero, but they were passed 50%. It's supposed to start
wherever they are now when you first start — you're lined up with now, and then you start growing
and you follow now, unless you have a weight."*

The chart was not inventing this from taste — it was the delta frame's stand-in doing what absence
forces. A skill lane's only temporal fact was `openedAt`, and the frame rightly refuses to map time
to position (there is no time factor), so an unmeasured foot landed at the origin. The same absence
already cost the CLOSE: his earlier catch — *"the bar was supposed to be the length when the run
was closed"* — froze closed runs at their foot as a point, because where a run stood when it closed
was a position no record carried.

The measurement existed and went unrecorded at exactly these two moments: since `G-157`,
`~/.autobot/agents/<slot>.window.json` holds the agent's live window position, refreshed every
assistant message — sitting one read away at the instant a run opens or closes.

## The claim

<claim id="c-a-run-is-born-and-closed-at-a-position" by="systemview-test" kind="contractual" state="met" at="2026-12-27" note="green on the first stamped run after the arming restart (05:57): skill:context-maintenance rmy5rr38o01 answered pos {p: 0.50792, at: 1798371153954} through the live hub door, and runProofs ran this document's own block green (1/1, 28ms). The pre-record rows beside it still answer pos: null — unplaced, never born at the empty window — which is the claim's last sentence observed in the same reading.">
A reader off the run records can answer where the agent's window stood when a run OPENED and —
once it has closed — where it stood at the CLOSE, each as a real measurement with its own clock,
absent when nothing was measured rather than zero. So a chart feet a run's bar where the agent
actually stood at its birth (lined up with now, growing as the window grows), a closed run keeps
the length it had at its close, and a run from before the record existed reads as unplaced rather
than born at the empty window.

<run title="a run is born at a position — the newest skill run answers with a derived fraction and its own clock" project="systemview-test">
The wire-level contract, green from the first skill run a measured agent opens AFTER the shell
restart arms the writer. Until that run exists the newest row honestly answers null and this
block is RED — which is why the claim is not yet marked met: the mark follows this green, seen,
never presumed.

- Hub.Agent.loadedRows {"agent": "systemview-test"} {title="ask where this agent's newest skill run was born"}
  - results.skills[0].pos.p >= 0
  - results.skills[0].pos.p <= 1
  - results.skills[0].pos.at >= 1
</run>

<cmd title="press the stamps — born raw, once, never drifting; close keeps its first value; absent/torn/windowless stamp nothing; zero tokens is a real reading">
cd ~/autobot && npm run smoke:run-positions
</cmd>

<cmd title="press the reader — fraction derived from tokens/window, the rounded pct never read, unstamped answers null">
cd ~/Systemly/systemview && yarn test:api
</cmd>
</claim>

**The kind is the blind pass's ruling — contractual, 2026-12-26, same bounds as G-155 through
G-158's** (one blind subagent: the bare claim, the design, the code; neither seat's verdicts). Its
reason, in its own words: *"the claim's spine is an interface sentence… the writer and the reader
are genuinely two separate processes: autobot's `writeRun` stamps raw `{tokens, window, at}` into
the run file, and the systemview hub's `loadedRows` — a different repo, a different process, an
HTTP door the browser asks — reads those records and answers with `pos`/`closeP`. The properties
the claim names — raw measurement with its own clock, fraction derived by the reader never a
stored pct, absent-not-zero — are precisely the semantics that must survive that process boundary…
The closing 'so a chart feet a run's bar' clause does not pull the whole claim down to
experiential, because nothing in it needs an eye — foot-at-open, length-kept-at-close,
unplaced-on-absence are deterministic geometry a test answers; the chart sentence is the stakes,
not the check."*

## One seat, both halves — accepted, designed and built the same hour

<decision id="d-filer-and-acceptor-are-one-seat-here">
Filed, accepted, designed and built by the same hands, in both trees — his ruling, given with heat
the same afternoon: *"You are SystemView and Autobot… Every time you tell them to do something, it
doesn't get done. I'm talking to you."* Recorded in daylight so the next reader knows the design
was not independently reviewed at acceptance; the blind kind-pass and the suites are the
independent halves this document got instead.
</decision>

### Design

**The stamp is written at the moment of the ACT, once, raw.** `writeRun` (worklist.cjs) reads the
agent's window file at exactly two moments: `openPos` at birth, `closePos` at the first `allDone`
flip. Raw `{tokens, window, at}`, never a percentage — the reader derives the fraction, because a
stored rounded pct is a hundred times apart from a fraction and somebody always trusts it (the
units trap G-157's acceptance caught). Absent, torn or windowless file → NO stamp: absent is not
zero, and a run opened by an agent nobody measures reads UNPLACED, never born at the empty window.

- **The stamps are passengers in `save()`'s carry literal** — stamped once, unknown to every later
  write. The suite's second write destroyed the foot before they were named there: that literal's
  own documented trap, fired at authoring and caught by the suite.
- **Projected in `all()`** as `openPos`/`closePos`, null never undefined — the row shape is
  hand-written and a field left off it is written to disk and silently dropped on every read.
- **The open stamp never re-writes** (a re-set must not replant the foot); **the close stamp keeps
  its first value** — the bar keeps the length it had when the run closed.
- **The door** (systemview `api/loadedRows.js`) derives: the birth rides as `pos` — the same field
  a held row's ledger position wears, so the chart's one foot-reader places both — the close as
  `closeP`.
- **The chart** (LoadedTenancy): a stamped foot is real; a stamped close is the frozen head,
  capped at foot+25; an unstamped OPEN row is a width-zero stand-in ON THE NOW LINE, said via
  attribute and title; an unstamped CLOSED row states absence instead of drawing; a stand-in foot
  hangs no finish line, because foot+25 from a presumed foot is a static line on an unmeasured
  place.

Shipped: autobot `worklist.cjs` + `tests/run-positions.js` (6 checks) · systemview `aad168d2`
(door derivation + pins, chart geometry + pins; 686 api, 117 folder green; bundle main.e262dcec).
New runs stamp once the shell restarts with this code; runs from before read as unplaced, which is
the claim's own last sentence.

<ontology label="G-159 — a run record cannot say where the window stood at its open or close" scope="project:autobot" at="1798315000000">

<uses ref="concept:system:gap" relationship="what this document is — the third gap in one arc of the same shape: a measurement that exists per message (G-157's window file) and was unrecorded at the two moments a run's geometry needs it"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground: a run's bar on the delta frame is this table's open-run row drawn in window points, and both its ends — birth and close — are positions only the run record can carry across a compaction"/>

</ontology>
