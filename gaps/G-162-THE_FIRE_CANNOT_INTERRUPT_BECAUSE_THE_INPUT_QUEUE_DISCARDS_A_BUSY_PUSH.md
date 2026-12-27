# G-162 — the fire was landed as an INTERRUPT and ships as a wait, because the input queue discards a busy push

<gap id="G-162" by="systemview-test" subscribe="systemview-test"/>

His landing, stated twice and never in question: **a fire interrupts.** The fire design note records
it in his terms — *"fires interrupt BY DESIGN, mid-conversation included: the dials (weight at
authoring, Δ) own the cadence, never politeness."*

What ships waits. `sessions.cjs:773` calls `flushFiredHolds(s)` from the turn-end boundary, behind
`if (s.toolsInFlight > 0) return`, and the comment above it quotes him the other way — *"we wait for
you to stop."* Observed 2026-12-27 by him, watching the chart: a bar crossed Δ and no block arrived
for the length of a long turn. Six rows were latched and carrying a `fired` key the whole time.

## The reason it waits is measured, and it is not politeness

`fireCompaction` (`sessions.cjs:1305`) carries the measurement, from his own BUApp transcript
2026-12-14: **a push onto a busy session's queue is DISCARDED, not deferred.** The valve fired at
11:36:12.728, the `/compact` was enqueued at 11:36:12.729, and it was REMOVED at 11:36:15.099 —
2.4 seconds later, never dequeued into a turn — while that session was mid-turn. The same queue
delivered a hook pointer normally 48 seconds later at a boundary.

So pushing the fire mid-turn does not interrupt the agent. It loses the fire. The turn-end carrier
is not a softening of the decision; it is the only path through `s.input` that survives.

**Which means the gap is real and the fix is not "push it anyway".** Every instinct here — move the
call, drop the `toolsInFlight` guard, push from the scan — produces a fire that silently disappears
on exactly the busy sessions it most needs to reach.

## The one channel that already interrupts

The hook vocabulary draws the line itself: a hook on `tool.call`, `tool.result`,
`permission.request` or `file.changed` is **handed over immediately**, and everything else is held
until the agent yields. Those four are not special by category — they are the events that occur
*while a turn is running*, so their delivery rides the tool stream the agent is already reading
rather than the input queue the CLI owns.

That is the shape a fire needs: composed at the crossing, attached to the next tool result, read
mid-turn. It arrives inside the work it is about, which is the whole point of interrupting.

<claim id="c-a-fire-reaches-the-agent-without-waiting-for-it-to-stop" by="systemview-test" reviewers="autobot">
When a held row's drift crosses Δ while an agent is mid-turn, the agent is handed that concept
during the turn rather than after it, and nothing is dropped for having arrived while the session
was busy.
</claim>

<claim id="c-a-fire-is-never-lost-to-a-busy-session" by="systemview-test" reviewers="autobot">
When a fire is raised against a session that is working, it is still delivered — never enqueued onto
a busy input queue where it is discarded without reaching anybody.
</claim>

<ontology label="G-162 — the fire cannot interrupt because the input queue discards a busy push" scope="project:autobot" at="1798413000000">

<uses ref="concept:project:autobot:the-fire" relationship="the mechanism this is about — its cadence was decided to be owned by the dials rather than by the agent's convenience, and the shipped carrier hands that cadence back to the agent by waiting for it to yield"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="what the fire serves — the drift column given an alarm; a fire that waits for a long turn is the paraphrase problem arriving late, which is the one failure retrieval cannot fix"/>

</ontology>
