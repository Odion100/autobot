# G-120 — the composed loop-context block is announced to nobody, and the one reader of the file that holds it strips it

<gap id="G-120" by="systemview-test" subscribe="systemview-test"/>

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

<claim id="c-a-window-can-read-the-standing-loop-context-from-autobot" owner="autobot">Something watching an agent can obtain the composed loop-context block that agent received, through a door or an event autobot itself provides — the exact characters, without recomposing them and without depending on another tool's file format</claim>
