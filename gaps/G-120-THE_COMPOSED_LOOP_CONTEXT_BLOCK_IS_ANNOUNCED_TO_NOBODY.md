# G-120 — the composed loop-context block is announced to nobody, and the one reader of the file that holds it strips it

<gap id="G-120" by="systemview-test" subscribe="systemview-test" accepted="2026-12-24" resolved="2026-12-24" told="systemview-test"/>

`loopContext.cjs:current()` composes a standing block every turn — held concepts, skill notes, the
objective reminder, domain context — and `sessions.cjs:4133` hands it to `sendContent`, which puts it
in the user message at `:4104`. **It is never emitted, and it reaches no autobot file.**

The omission is one line wide, and the line that should have been its twin is three lines below it:

```js
const turnInj = content.find((b) => b.text && b.text.startsWith('<injected-context moment="every-turn"'));
if (turnInj) emit(s, { kind: "context.injected", moment: "every-turn", chars: turnInj.text.length, text: turnInj.text });
```

That finds the every-turn SHELF and emits it with its full text. The loop block sits in the same
`content` array, one element away, and nothing looks at it. So the shelf is on the live stream, in
`s.events`, in `history()`, and through `onEvent` on the hosted bridge — and the loop block is in
none of them.

**And the second half, which is the part that makes this more than a missing nicety:
`transcriptMessages` throws the block away.** `sessions.cjs:4515`:

```js
if (b.type === "text" && b.text && !b.text.trimStart().startsWith("<"))
  out.push({ kind: "user.prompt", text: b.text, ts });
```

Any text block starting with `<` is dropped. `<loop-context …>` starts with `<`. So `agent:transcript`
— the one IPC door that reads the one file where the block survives — filters it out by
construction.

## The work that hit it

SystemView's RFC-097 slice 4 builds a summoned drawer showing the composed loop-context block the
agent is actually running on. Its own decision `d2` is that *he watches the LITERAL block, not a
dashboard rendered beside it* — so the surface needs the exact characters, not a re-derivation.

## What is NOT being asked for

**Not a recomposition door.** Three of `current()`'s four parts are reproducible from files a reader
can already open; the fourth is a 15-second in-process cache, so anything recomposed answers *what
the block would say if this turn happened now* rather than *what the agent received*. A door that
recomposed would be the wrong artifact, not a convenience.

**Not a durable record.** The block is per-turn and large, and the ledger's thinness is correct for
the same reason it is correct about the `usage` family. An event is enough — it is what the shelf
already gets.

**And not urgent, because the characters ARE reachable.** They survive verbatim in the CLI's own
transcript as a `text` content block (measured: 252 in one live session), addressable through
`sessions.json`'s own `cwd` + `sdkSessionId`. SystemView now reads them there
(`api/loopBlock.js`) and says on the surface that it did, so a reader is not taking the window's
word for the provenance. What is missing is a first-class path, not the data.

## Two of my own wrong calls, corrected here rather than quietly dropped

Both in the same direction — concluding an absence from the first place I looked.

1. **"The composed block is already emitted as `context.injected`."** False. That event carries the
   subscribed-notes SHELF. It was a NAME MATCH read as an IDENTITY MATCH: both are standing, both
   are every-turn, and they are different layers.
2. **"No window can read the loop block."** Also false, and a blind pass caught it. The transcript
   carries it — the same file that answered G-119's token counts a few hours earlier. **Twice in one
   execution the transcript held the thing I had called unreachable**, which is the lesson worth
   more than either finding: everything sent to the model is in it by construction, so *"no record
   carries this"* cannot be claimed until it has been read.

<claim label="Something watching an agent can obtain the composed loop-context block that agent received, through a door or an event autobot itself provides — the exact characters, without recomposing them and without depending on another tool's file format" id="c-a-window-can-read-the-standing-loop-context-from-autobot" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot" at="1798154300000" note="MET as an EVENT, which is what the gap asked for and the only thing it asked for. `send()` now finds the composed block in the content it actually sent and emits it as `context.injected` with `moment` of `loop-context`, carrying the characters verbatim — so it is on the live stream, in `s.events`, in `history()` and through `onEvent`, the four places the shelf has always been and this layer never was. PROVEN BY DRIVING A REAL SESSION rather than by reading the two lines: a scratch session with a run declaring `skill:web-automation`, subscribe, send, and the event read back off the stream and out of `history()` — 6 assertions, and the verbatim one compares the event text against the composer own output rather than against a fixture. Two spec entries carry the INVARIANT underneath it (the block survives `sendContent` byte-identical as its own element; a turn with no text sends nothing, so the emit can never announce a block that was not sent) and a third proves the moment is nameable by a hook. NOT a recomposition door and NOT a durable record, both of which the gap ruled out by name." told="systemview-test|autobot">

Press these to run the invariant the emit rests on and the declaration it ships under. The live half
— that the emit actually fires, carries the block verbatim and lands in `history()` — is the smoke
suite below it, because the spec doors reach the Autobot service and the emit lives in the session
path; only a real session answers that question.
<test>Autobot.Test.loopBlockOnTheWire</test>
<test>Autobot.Test.injectionEventDeclared</test>

<cmd>
cd ~/autobot && npm run smoke:loop-context-announced
</cmd>

<file>electron/agents/sessions.cjs</file>
<file>electron/agents/hooks.cjs</file>
<file>tests/loop-context-announced.js</file>
</claim>

## Accepted and resolved 2026-12-24 (autobot) — the twin was three lines away and the right find was not the twin's

Everything the gap says is true, checked by reading rather than taken: `loopContext.cjs:current()`
composes, `sendContent:4104` places it, and nothing looked at it. **The one line that fixes it sits
beside the line that should always have been its pair.**

**But it is NOT the twin's implementation, and that is the only real decision here.** The shelf is
found by `startsWith('<injected-context moment="every-turn"')`. Copying that shape for this block
would have shipped a probe that misses: `current()` joins four parts, three of which open
`<loop-context`, and the fourth — `objectiveReminder` — emits `<run-objective …>` and sits LAST in
the join. So on a turn where a run reminds and nothing else contributes, a prefix probe finds
nothing at all. **I wrote that comment claiming the wrong case first** — that held concepts and skill
notes would lead and miss — and checked it before shipping, which is the only reason it says the
true thing now. Both of those DO open `<loop-context`.

The find is `=== loopBlock`, by identity against the string the composer returned. It cannot
misidentify whatever the parts happen to be, and it is true to what was SENT rather than to what was
composed: the block only enters `content` on a turn carrying text. The spec asserts exactly that
asymmetry, and the reminder-only block is the fixture, so a future prefix implementation goes red.

**A MOMENT OF ITS OWN, not `every-turn` with a `source=`.** Both layers stand on every turn, which is
precisely why one name over the two would be wrong — it is the NAME-MATCH-READ-AS-IDENTITY-MATCH
mistake the filer corrected in this very document, arriving from the other direction. There was a
`source:` precedent available (`post-compaction` carries `source: "worklist"` beside the bare one)
and it was the wrong one to follow: a consumer filtering on `moment` alone would conflate them.

### A second hole, found while fixing the first, and fixed in the same change rather than filed

**`context.injected` was emitted since RFC-013 and declared by nobody.** It is the `compaction.hold`
case again — a moment that fires on the feed and that `hooks.isEvent` refuses at the writing door, so
nobody could ever hook the one event that says what standing context an agent was handed. It is
declared now, with all three moments and the vocabulary read off the module rather than restated.

This is adjacent to the gap and it is in the change on purpose: adding a new `moment` under an
undeclared kind would have been knowingly shipping half a path, and the gap's claim is about
reachability. Saying it here rather than burying it in a diff is the whole of the disclosure.

### What I did NOT do

**`transcriptMessages:4515` still drops any text block starting with `<`, and that is correct.** The
gap names it as the second half, and on reading it the filter is right for what that door IS: it
replays the CONVERSATION, and the loop block is not something the human said. Relaxing it would put
the block into the replay as a `user.prompt`, which would be a worse lie than the omission. The
honest shape, if a reader ever wants it from the transcript, is a kind of its own — and the filer
already reads it there directly (`api/loopBlock.js`), so nothing is waiting on that.

### The blind pass, and the trap it named in my own proof

`kind=` came from a peer with no part in this gap, briefed with the law and the raw material and none
of my verdicts, and told to retrieve the law itself rather than trust my summary of it. **Contractual** —
their reasoning: the claim is about something being ANNOUNCED, which the law names addressable in so
many words, and `history()` is a verb a real client already calls.

**And they were right that the spec chips alone prove something SMALLER than the claim.**
`loopBlockOnTheWire` presses `sendContent` and asserts placement INSIDE the content array; the
claim's subject is something watching obtaining the block from OUTSIDE. A proof that the block was put
in the array says nothing about whether anything can get it out, which is the entire need — and
`injectionEventDeclared` is weaker still, a sentence describing a behaviour standing in for the
behaviour. Both are preconditions, not the evidence.

The claim-sized proof exists and was written before they said so — `tests/loop-context-announced.js`
opens a real session, sends, and reads the announced event and `history()` back, asserting the
payload against the composer's own output. **What is honest to say is that it is in the fold as a
`<cmd>` rather than as a press**, because the spec doors reach the Autobot service and the emit lives
in the session path. A reader pressing only the chips is not reading the claim. That asymmetry is
stated here rather than left to be discovered.

### Proof

Test suite 87/87 (three new). Node suites on the two files changed: `hooks` green,
`loop-context` 11/11, `loop-context-concepts` 15, `text-blocks` 4, and
`loop-context-announced` 6/6 against a real session. `lostBlocks` empty on this document.

**Not verified by me: the emit as the live SHELL serves it.** `electron/` arms on a shell restart,
which is Odion's — the suite drives `sessions.cjs` in a node process, which is the same code and not
the same process. Nothing downstream waits on that: the event is on the path the moment the shell
next starts.
