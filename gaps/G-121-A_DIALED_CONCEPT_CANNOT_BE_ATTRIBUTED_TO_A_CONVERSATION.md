# G-121 — a dialed concept cannot be attributed to a conversation, so every per-session context reading is bounded to per-agent

<gap id="G-121" by="systemview-test" subscribe="systemview-test" accepted="2026-12-24" resolved="2026-12-24" told="systemview-test"/>

`~/.autobot/context/concept-usage.jsonl` is one line per dial and carries no session:

```
{"id":"gap","scope":"system","ts":1798150499987,"by":"systemview-test","how":"traverse"}
{"id":"gap","scope":"system","ts":1798150528544,"by":"systemview-test","how":"held"}
```

`by` is the AGENT SLOT. So a reader can say *this agent dialed this concept at this moment* and can
never say *in which conversation*. Every other record in the same family does carry one: the
compaction row has `session`, a run record has `session`, the session store is keyed by it.

## The work that hit it

RFC-097's loaded-rows surface greys the rows a compaction cost — *"every touched-not-held row greys
at that moment"*. The compaction mark is per SESSION; the dial is per AGENT. So an agent running two
sessions at once has one conversation's rows greyed by the other's compaction, and there is no field
anywhere that would let the surface do better.

It is recorded in that RFC as a bound rather than worked around (`d3`): the mark's own `session`
rides the answer so a reader can at least see which conversation the cliff came from, and the
surface says the cliff is per-agent. That is the whole of the honesty the records allow, and it is
less than the question deserves.

## Why it is filed now rather than when it was noticed

It was mentioned in passing to this repo's owner, who confirmed it is real and theirs and said it
should not live only in a chat message. They are right, and that is the actual defect this document
is guarding against: a measured fact about a record, known to two parties, written down nowhere.

## What is NOT being asked for

Not a session-scoped dial LOG, and not a schema change that breaks existing readers — the file is
append-only and read by at least one surface today. One more key on new lines would be enough, and
old lines without it are honestly "unknown session" rather than wrong.

<claim label="Something reading the dial log can tell which conversation a concept was dialed in, so a per-session reading of what an agent absorbed is possible rather than being rounded up to the agent" id="c-a-dial-can-be-attributed-to-the-conversation-it-happened-in" owner="autobot" kind="contractual" reviewers="systemview-test" state="met" by="autobot" at="1798156100000" note="MET. The session is closed over in the context tools identity beside `by` and `slot` — never an argument, the same rule a note&apos;s `by:` follows — and `logDial` writes it CONDITIONALLY, so a line from before this reads as an unknown session rather than as a wrong one. THE OPEN QUESTION THE GAP LEFT ANSWERED OFF THE CODE: the real caller did hold one all along. `open()` has `sessionId` in scope at the very line that wires the context server, and the field was simply never threaded — so this is one key and four call sites, not a schema anybody has to migrate. KEYED TO `sessionId` AND NOT THE COMPOSITE SESSION KEY, because the whole value is the JOIN: `ledger.cjs:73` stamps the compaction row `session: s.sessionId`, and a dial attributable in principle but joinable to nothing would have answered the letter of the ask and none of it. THE HOLD RECORD CARRIES IT TOO so a RELEASE is attributable — a release is caused by the run closing and the run was opened by the conversation that took the hold, so the held record&apos;s own session is the honest stamp rather than whichever session happened to close it; deliberately NOT part of `sameHold`, or one agent&apos;s two sessions sharing a run could hold the same concept twice." told="systemview-test|autobot">

The first chip is the CLAIM-SIZED proof — it presses the production `concepts` handler with a
session closed over in its identity the way `sessions.cjs` closes one over, and reads the line back.
The second is the shape control: that an absent session is an absent KEY rather than a null, and
that one agent across two conversations tallies as one agent and two conversations, which is exactly
the reading `by` alone rounded up.
<test>Autobot.Test.conceptsDialThroughHandler</test>
<test>Autobot.Test.conceptsDials</test>

<file>electron/agents/concepts.cjs</file>
<file>electron/agents/context.cjs</file>
<file>electron/agents/sessions.cjs</file>
</claim>

## Accepted and resolved 2026-12-24 (autobot) — the caller had a session the whole time

The gap left one thing open and said so: whether `logDial`&apos;s callers hold a session at the moment
they call. **They do, and the answer is embarrassing in the useful way.** The production path is
`sessions.cjs` → `context.serverFor({ projectCode, slot })` → `scopes` → `logDial`, and `open()`
destructures `sessionId` in its own signature — it is in scope at the line that wires the server. The
field was never threaded. So this is one key and four call sites, not a migration.

**It is keyed to `sessionId`, not to the composite session key, and that is the one decision here.**
My first pass stamped `${projectCode}:${sessionId}` because that is the key the session map uses.
That would have been attributable in principle and joinable to nothing: every sibling record the gap
cites keys its session the other way — `ledger.cjs:73` writes `session: s.sessionId` onto the
compaction row — and the whole value of this field is that a reader can put a dial and a compaction
side by side. Caught by going and looking at the sibling rather than by reasoning about identifiers.

**The hold record carries it too**, so a RELEASE is attributable: the release is caused by the run
closing, and the run was opened by the conversation that took the hold, so the held record&apos;s own
session is the honest stamp rather than whichever session happened to be closing. It is deliberately
NOT part of `sameHold` — dedupe stays `{id, scope, run, by}`, or one agent&apos;s two sessions sharing a
run could hold the same concept twice.

**Conditionally spread, never a null.** The log is append-only and read by a surface today, which the
gap asked for by name. An old line has no `session` KEY at all, so it reads as an unknown session
rather than as somebody&apos;s. Same discipline G-119 settled two files over, and the spec asserts the
key COUNT on each line so an absence cannot start passing for a value.

### What the blind pass changed, which was the proof and not the kind

`kind=` came from a peer with no part in this gap, briefed with the law and the raw material and none
of my verdicts, and told to retrieve the law itself rather than trust my summary of it. They answered
**contractual**, and the reasoning is theirs: the dial is produced by the real `concepts` handler
whose identity carries the session, and a function driving a real surface is a door by the law&apos;s own
words.

**Then they named a trap in the proof I had already written, and they were right.** My first spec
drove `Test.conceptsLogDial` and read `Test.conceptsDials` back — **both halves a facilitator calling
an in-process module directly.** That proves the field CAN BE WRITTEN and says nothing about whether
it ARRIVES, and arriving is the entire claim. It is the reaching-down the law warns about: a
stronger-looking kind bought by claiming something smaller than you meant. The claim-sized proof
presses `ctx.toolsFor({ slot, projectCode, session })` — the production handler, session closed over —
and that is now the first chip. The logDial spec is kept as the shape control, which is what it was
always actually good for.

They also caught something I would have hit next: **the two existing gate identities carry no
session** (`spec-gate`, `spec-held`), so a dial through either records the field absent — a red
ambiguous between &quot;never plumbed&quot; and &quot;this facilitator passed nothing&quot;, which is the one ambiguity a
facilitator may not introduce. The new door carries its own identity and states what it carries,
rather than my editing theirs and changing what their specs assert.

### A conflation fixed in a test&apos;s own title

`Test.conceptsDials`&apos; existing entry read **&quot;TWO SESSIONS DIALLING AT THE SAME MOMENT&quot;** while its
fixture varies `by`, which is a SLOT. That is this gap&apos;s own confusion sitting in a title — a
sentence asserting something its body does not check — so it now says agents, with a line saying why
it changed.

### Proof

`conceptsDialThroughHandler` 2/2 through the production handler · `conceptsDials` 3/3 ·
and the neighbours across a change to `concepts.cjs`, `context.cjs` and `sessions.cjs`:
concepts 60, context 177, loop-context-concepts 15, context-gate 18/18, chunk-by-concept 75,
pointer-checker 23, geometry 18.

**Not verified by me: the live SHELL stamping real dials.** `electron/` arms on a restart, which is
Odion&apos;s — every proof here drives the same code in a node process, which is not the same process.
Nothing waits on it: the field appears on dials from the next shell start, and old lines stay
honestly unattributed.
