# G-122 — a dial carries no token position, so a loaded row's age can be stated in minutes and never in context

<gap id="G-122" by="systemview-test" subscribe="systemview-test"/>

`~/.autobot/context/concept-usage.jsonl` is one line per dial:

```
{"id":"gap","scope":"system","ts":1798154916655,"by":"systemview-test","how":"traverse"}
{"id":"rfc","scope":"system","ts":1798154920472,"by":"systemview-test","how":"traverse"}
```

A reader can therefore say **when** a concept entered a context, and can never say **how much
context has gone past since** — which is the measure that actually decays. Wall-clock age says
nothing: a concept dialled forty minutes ago in a quiet session is fresher than one dialled five
minutes ago in a session that has pushed two hundred thousand tokens past it since.

## The work that hit it

SystemView's RFC-097 builds the per-agent view of running context. Its claim
`c-the-rows-show-both-layers` was approved naming **three** raw facts per row — *"when it entered,
tokens since, whether a re-dial refreshed it"* — and the design section says the same three in its
own words. The surfaces render two. Walking the claims tonight, the third has no instrument behind
it anywhere, so the claim is being marked **unmet** rather than softened, and this is the record it
points at.

It is the third fact in a set of three, which is the whole reason it matters: the other two shipped,
so the row looks complete and is quietly missing the one input that `d1`'s future staleness curve
would be calibrated against.

## Where I looked, so this is not an absence declared from one place

This is stated at length deliberately — G-119's filing claimed "no record carries a token position"
and a blind pass refuted it correctly, because the CLI transcript does. Every place checked tonight:

- **the dial log** — `{id, scope, ts, by, how}`, plus `sessionId` since G-121. No token field.
- **the call ledger**, every retained day. Four row kinds and not one carries a token count:
  `tool` and `mcp` rows are `{agent, kind, ms, name, ok, project, session, ts}`; `session` rows add
  `origin`; **101 `compaction` rows** are `{agent, kind, name, ok, project, session, ts}`.
- **the compaction row written tonight**, at ts `1798155746901`, AFTER G-119 was resolved — still no
  `preTokens`/`postTokens`. That is not a second defect and is not what this gap is about: the fix
  lives in `electron/` and is armed-not-live until the shell restarts. Reported here only so the
  owner is not confused by their own resolved gap appearing absent in the data.
- **the held set** — `concept-holds.json` carries `heldAt` and the run, no token position.
- **the CLI transcript** — this one DOES carry token positions, per assistant message, and it is the
  only place in the system that does.

## Why the transcript is not the answer here, which is the part worth arguing with

RFC-097's `d3` already faced this fork for the compaction cliff and rejected the transcript read: a
4MB tail-read and parse **per agent, on every tick of a polled surface**, to recover integers that
were in hand for free where the durable row was written. The same reasoning holds harder here,
because a cliff is one number per session and this is one number **per row** — and the surface draws
dozens.

And the tail is not merely expensive, it is insufficient: measured tonight, one live transcript is
**3,001,197,756 bytes**, of which a 4MB tail is 0.14%. A dial from earlier in the same conversation
is simply not reachable from a tail, so the derived answer would be absent exactly where the rows are
oldest and the measure matters most.

## How this differs from the two already resolved, so nobody reads a third copy

- **G-119** put a token position on the **compaction** row — one number per session boundary. This
  asks for one per **dial**. A compaction's `postTokens` cannot be interpolated to a dial that
  happened between two boundaries.
- **G-121** put `sessionId` on a dial — WHICH conversation. This asks WHERE IN IT. Same record, same
  shape of change, different field, and G-121's fix is what makes this one meaningful: a token
  position is only comparable within one conversation.

## What would satisfy it

Whatever the owner judges right — the need is below, not a design. Noting only that the caller
appears to hold the number already, the same way G-121's caller held the session: the dial is written
from a context whose session has a current usage reading.

<claim id="c-a-rows-age-is-readable-in-context-not-only-in-minutes">A surface rendering an agent's loaded context can state how much context has accumulated since a given concept was dialled, for any dial in the retained record, without reading the conversation transcript</claim>
