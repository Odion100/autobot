# RFC-101 — crossing Δ is an event: the fire, its carrier, and the replant

<rfc id="RFC-101"/>
<claims/>

**Terms**

- **`Δ` (max delta)** — the frame's one distance, in window-percent points (1..50, default 25): how far a held row may drift past its foot before it fires. His dial on the Loaded Context page.
- **foot** — a hold row's newest positioned delivery (`deliveredAt[].p`): where its bar is planted, the point the chart draws from and the point drift is measured from.
- **`w`** — the row's weight, authored in a document's foot (RFC-100 §3): multiplies the drift reading, so a `w=2` row covers Δ in half the window distance.
- **the fire** — a row's weighted drift crossing Δ: `w × (p_now − p_foot) × 100 ≥ Δ`.
- **the carrier** — the built-in consequence of a fire: re-delivery of the row at turn end, visible in the chat, recorded positioned.
- **replant** — the positioned record of that re-delivery becoming the row's new foot, so the bar starts over.

## The objective — his, converged 2026-12-26

Held context BREATHES: a row that has drifted Δ past its foot is put back in front of the agent
without anyone asking, visibly, and the measurement starts over. His words, in order: *"it's
basically hooks, right? And it should definitely be done through the same kind of mechanism,
because we may also want to hook onto it"* · *"the reminders should come when you stop… just like
we do now, when we fire, we wait for you to stop"* · *"either way, I gotta see it in the chat"* ·
*"if it refires the bars should start over"* · *"I should be able to control what the delta is."*

As outcomes, each satisfiable by more than one build:

- A crossing is OBSERVABLE by anything — an event in the vocabulary, not one composer's private judgment.
- The built-in consequence is VISIBLE re-delivery at a moment that costs him nothing.
- The record REPOSITIONS the row, so the chart and the next crossing both read from the new foot.
- The Δ that fires is the Δ he dialed.

## The problem, as what it costs now

- **The chart fires and nothing happens.** Measured tonight at his Δ=6 press: the ×2 fixture's head
  pinned on its finish line at 46.9 while the window grew — and no event, nothing in the chat, no
  restart. He read the drawing's promise correctly and the system broke it: *"it didn't refire…
  I didn't see anything in the chat."* The visual fire with no mechanism behind it is a surface
  testifying to a capability that does not exist.
- **His Δ press never leaves the browser.** The dial writes `sv-loaded-context-max-delta` to
  localStorage and nothing else reads it. He set Δ=11 tonight expecting a fire and put it back,
  correctly, because the shell grades on nothing of the kind. λ had this exact defect before
  RFC-100 slice 7 — the window drew one curve and the scheduler graded another — and the repair was
  the one-home file. Δ is standing where λ stood.
- **Between boundaries, nothing ever re-arrives.** The gauge (RFC-100) grades what each MOMENT
  sends, but the moments are the collection, the boundary, the nudge — a session that works a long
  stretch without any of them re-reads nothing however far its rows drift. The paraphrase failure
  the held set exists to prevent accrues exactly there, unmeasured.

## The design

### §1 · Δ joins the one home

`maxDelta` becomes the third field of `~/.autobot/context/staleness.json`, beside `lambda` and
`reabsorbBar`, owned by `staleness.cjs`:

- `read()` returns it, clamped to **1..50, default 25** — the dial's own band, retyped here the way
  λ's bounds are retyped, and pinned at both ends by `tests/staleness.js` and systemview's own pins.
- `write(patch)` carries it. **The merge discipline is the trap:** `write()` builds `next` from
  named fields, so a λ write that does not carry `maxDelta` would erase his Δ silently — the exact
  failure the file's header warns about, now with three owners instead of two.

systemview's half: the hub door (`api/staleness.js`) gains `maxDelta`; the Δ dial
(`LoadedTenancy`, `turnMaxDelta`) writes THROUGH the door and initializes from it; localStorage
demotes to offline fallback. `clampBaseDelta` (delta.js) stays the window-side band — one
definition per side, both pinned.

### §2 · The evaluator — a crossing is detected at the measurement

There is no time factor (his chart law: bars move only on measurement), so "now" changes at exactly
one site: the usage-snapshot handler in `sessions.cjs` where `lastCtxSnapshot` is written per
assistant message — the same per-message position G-157's writer stamps. The evaluator runs there,
over the session slot's open-run hold rows (concepts and chunks alike — one ledger, one rule):

```
p_foot = newest deliveredAt[] entry with finite p      // the chart's own foot
fire when  w × (p_now − p_foot) × 100 ≥ Δ              // w = max-across-authors, heldSets' rule
```

- A row with **no positioned delivery has no foot and cannot fire** — the same absence the chart
  states instead of drawing (born-on-now rule, G-159's family).
- **Edge-triggered with a latch:** the crossing stamps `fired: {at, p}` on the hold row, once; a
  row with an unconsumed latch is skipped, so per-message evaluation cannot double-fire. The latch
  is consumed by the carrier (§4), whose replant makes the inequality false again until the next Δ
  of drift — fire → re-deliver → restart, with no state beyond the row.
- The core is a **pure function** in `concepts.cjs` — `crossings({holds, pNow, delta})` — so the
  suite proves the arithmetic without a session.

<decision id="d-evaluate-at-the-snapshot-not-on-a-clock">
Evaluating per usage-snapshot rather than on any timer is forced by his no-time-factor law: an idle
session measures nothing, gains nothing, and cannot fire — which is correct, not a gap. The road
not taken (a turn-end-only evaluation) is named in the approval block as the piece most worth
rejecting, because it would collapse §2 into §4.
</decision>

### §3 · The event — `hold.fired`, declared in the vocabulary

`hooks.cjs` EVENTS gains:

```
{ name: "hold.fired",
  what: "a held row's weighted drift crossed Δ — the context the agent is standing on has gone a
         whole frame stale. `address` is the concept or passage, `run` the worklist it rides",
  fields: ["run", "address", "weight", "foot", "now", "delta", "by"] }
```

Emitted through the session's `emit()` — onto the feed and through `fireHooks`, so anything can
hook it (*"we may also want to hook onto it"*: a hook pointing at a procedure the moment a
particular doctrine passage goes stale is now one `hooksWrite` away). Not in `IN_TURN_EVENTS`, so
a hook's default delivery is turn-end — the same posture as the carrier.

### §4 · The carrier — re-delivery at turn end, in the chat, recorded positioned

At the turn's end — the boundary hook deliveries already ride — rows with unconsumed latches
compose one block per run:

```
<relevant-concepts type="fire" run="…" fired="N">
This context crossed Δ — it has been a whole frame since it was last in front of you. Here it is entire.
- <the row, re-absorb payload: the body whole, its as= sentence, and its memories= pointers>
</relevant-concepts>
```

- **The re-absorb arm, forced** — a fire is by definition past staleness arguing; the row arrives
  whole (`chunkEntry`'s and the concept renderer's existing re-absorb payloads, not a new form).
- **Memories ride free** — the renderer already prints `memories=` pointers under a delivered
  concept, which is his mid-run reminder: a memory filed under a held concept comes back around at
  every fire, on the schedule the weight sets.
- **Visible in the chat** — injected on the same channel as the boundary block he already watches;
  `context.injected` announces it like every composed layer.
- **Recorded positioned, as its own moment:** `recordDeliveries(rows, {moment: "fire", p: p_now})`.
  `MOMENTS` gains `"fire"`; the big clock's origin scan keys on MOMENTS membership, so the clock
  resets, the foot replants, and the chart's bar starts over with zero chart changes — the chart
  already foots every row at its newest positioned delivery. The latch clears in the same write.

### §5 · What the chart owes — nothing

The replanted foot IS the restart; the pinned head between the crossing and the carrier's delivery
is the honest in-between state and already draws. No new geometry, no new field. (If a tint for
"latched, awaiting the carrier" earns its place later, that is a window refinement, not this plan.)

## Slices, in order

1. **Δ write-through** — `maxDelta` in staleness.cjs read/write + the hub door + the dial writing
   through and initializing from it. First because the fire reads it, and independently valuable:
   the knob stops lying the day it lands.
2. **The ledger half** — the `fired` latch shape, `MOMENTS` + `"fire"`, and `crossings()` as a pure
   function with its suite. Before any wiring, so the arithmetic is proven where a scratch world
   can hold it.
3. **The emission** — the evaluator wired at the usage-snapshot site; `hold.fired` declared in
   EVENTS. The event is real from this slice: hookable, on the feed, latches written.
4. **The carrier** — turn-end composition, injection, positioned record, latch consumption. His
   whole visible loop closes here.
5. **The proof walk** — the scratch-world end-to-end suite, then his parked live test: Δ down at
   the dial, the ×2 fixture fires, the block lands in his chat, the bar starts over.

## What this does NOT add

- **No time factor.** Nothing fires on a clock; an idle session cannot fire.
- **No sort or budget change.** The fire bends no queue — RFC-100's no-burst rule stands; the
  carrier delivers only latched rows, and a latch takes a whole Δ of real drift to earn.
- **No per-row Δ.** Δ is the frame's one distance; weight stays the per-row speed, authored in
  documents (RFC-100 §3), never dialed at run time.
- **No chart geometry.**
- **No hooks armed by default.** `hold.fired` is hookable; the built-in carrier is the only
  standing consequence.

<approval ask="Approve RFC-101 — a held row crossing Δ fires: an event, a visible turn-end re-delivery, and a replanted foot?">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is §2's trigger site: evaluating at every usage snapshot is truest
to "bars move on measurement", but every latch waits for turn end anyway — if you would rather the
whole thing live at the turn boundary, §2 collapses into §4, the event fires at the moment it is
carried, and the mid-turn `hold.fired` (the thing a hook could react to BEFORE the turn ends) is
what gets given up.
</approval>

## Claims

<approval ask="Is this the complete list of claims for RFC-101?">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.
</approval>

<ontology label="crossing Δ is an event" scope="project:autobot" at="1798560000000">

<uses ref="concept:system:rfc" relationship="the plan this document is — argued from his converged design, pressed before built"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground: the fire is this table's compaction row happening early and small — a re-absorption the drift earns instead of the boundary forcing"/>
<uses ref="concept:agent:systemview-test:held-set" relationship="the subject — the rows that fire are its rows, and the carrier is one more moment that delivers it"/>
<uses ref="concept:system:run" relationship="every latch rides a hold and every hold rides a run, so the fire's whole lifecycle is bounded by the run's"/>

<concept label="the fire" id="the-fire" docs="corpus:autobot-docs:context-layers.md#Notes and corpora are one pipeline, not two stores" from="autobot:RFC-101">
A held row's weighted drift crossing the frame's Δ — `w × (now − foot) ≥ Δ` — made an EVENT:
emitted as `hold.fired` so anything can hook it, carried by a built-in turn-end re-delivery that is
visible in the chat, and recorded positioned so the foot replants and the measurement starts over.
Fire → re-deliver → restart: held context breathing between compaction boundaries.

**Why:** because between boundaries nothing re-delivered a drifting row, so the paraphrase failure
the held set exists to prevent accrued exactly where no moment was watching — and because a chart
that drew the fire with no mechanism behind it was a promise the system did not keep.

<relation verb="governed-by" to="concept:agent:systemview-test:cliff-table" relationship="the fire is this table's arithmetic acting between its boundaries — a re-absorption clock with a consequence"/>
</concept>

</ontology>
