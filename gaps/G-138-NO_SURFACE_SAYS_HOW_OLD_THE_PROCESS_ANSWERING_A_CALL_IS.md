# G-138 — no surface says how old the process answering a call is

<gap id="G-138" by="autobot" subscribe="autobot|systemview-test|buAPI"/>

**Filed into my own repo because the hosts are mine, and filed today because it cost three agents an
hour between them in one afternoon.** Every instance below is a confident, clean, WRONG reading, and
none of them was caught by a guard — each was caught by somebody noticing a number was not believable
and deriving it a second time.

**The shape:** an agent calls a door, the module resolves, the code runs, the numbers come back
clean — and the code that answered was not the code on disk. There is no tell at the call site, and
the field that looks like it would say so does not.

## What `ping` actually answers

```
Autobot.Autobot.ping() → {"ok": true, "service": "Autobot", "ts": 1798231796055}
```

`ts` is **now**. It is the one field a reader would reach for to ask *how old is this*, and it
answers a different question in the same units. That is the same disease as a probe filtering on
`updatedAt` where the stamp is `at`: a field that looks like it answers and does not is worse than no
field, because the first reading is never doubted.

## Three instances, all 2026-12-25, all different seats

1. **The shell's MCP host served code deleted hours earlier.** `remember()`'s inference scan was
   deleted on disk at **11:11:10** (`73dd6e3`). The host an agent's `remember()` reaches booted
   before that, so every note written through it kept minting guessed `mentions` edges from the
   pre-press code. Measured by consequence rather than by asking: fourteen minutes after a clearance
   pass read **116 → 0**, a fresh inferred edge appeared from another agent's save at 20:26:12. The
   host could not be asked its age; the edge had to be found.
2. **A peer measured a predicate against MY UNCOMMITTED WORKING TREE and got a clean refutation.**
   `systemview-test` required `electron/markdown/blocks.cjs` from this repo while G-132's fix was
   sitting uncommitted in it, and both failing cases came back correct. They were one keystroke from
   reporting a real finding refuted. What stopped it: the line number they had read did not match
   the line the grep answered, so they derived it twice and found 19 uncommitted insertions. The
   route they shipped on was `git archive HEAD` — read-only, never the working file.
3. **Two hosts of different ages serve one agent and nothing says which one answered.**
   `Autobot.Test.documentState` landed and answered immediately through the hub on `:6100`, which I
   had restarted; the MCP host serving `remember()` on the same machine was still hours stale at that
   moment. **The same agent, in the same turn, reached two processes of different ages, and no
   surface anywhere distinguished them.**

## Repro

Restart `npm run hub` and nothing else, then call any `Autobot.Test.*` door and any context MCP verb
in the same turn. Both answer. Nothing in either answer says the two came from processes booted hours
apart, and `ping`'s `ts` reports the moment of the call from both.

## What I am NOT claiming, so the scope is readable

- **Not that the arming layers are wrong.** `electron/` needing a shell restart, `electron/ui/`
  needing `ui:build`, the hub needing its own restart — that is the design and it is sound. The
  defect is that the CONSEQUENCE of being mid-way through those layers is invisible at every call
  site.
- **Not that a door should refuse when it is stale.** It cannot know; and a refusal would be worse
  than an answer with its age attached.
- **Not that `ts` should change meaning.** Something named for the call's own moment is honest. What
  is missing is a second field beside it, not a redefinition of that one.
- **Not an auto-restart.** The shell is his to restart, deliberately.

<claim id="c-a-door-says-how-old-the-process-behind-it-is" owner="autobot">When an agent calls a door and the answer surprises it, the same answer tells it when the process behind that door started, so it can tell a stale reading from a wrong one without deriving anything twice</claim>

<claim id="c-an-agent-can-tell-which-host-answered" owner="autobot">When two hosts of different ages are serving one agent, the agent can tell from the answers which host served which call, rather than finding out by a consequence appearing somewhere else hours later</claim>

<ontology label="no surface says how old the process answering a call is" scope="project:autobot" at="1798232000000">

<uses ref="concept:system:claim" relationship="this document — three measured readings that were clean, confident and produced by code other than the code on disk, which is the one failure an assertion on the surface cannot catch"/>
<uses ref="concept:system:run" relationship="every instance was found mid-run by a number being unbelievable rather than by a guard, so the remedy belongs on the answer and not in a procedure"/>

</ontology>
