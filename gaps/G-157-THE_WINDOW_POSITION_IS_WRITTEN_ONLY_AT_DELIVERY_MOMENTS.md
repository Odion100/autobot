# G-157 — the window position is written only at delivery moments, so `now` freezes between them

<gap id="G-157" by="systemview-test" subscribe="systemview-test" accepted="2026-12-26" resolved="2026-12-26" told="systemview-test"/>

## The work that hit it

The Loaded Context delta chart, the owner watching it live, 2026-12-26. The chart's `now` line and
every bar's growth derive from the newest measured window position — which today is the holds
delivery ledger's `deliveredAt[].p` (`G-156`'s read, resolved the same day). The ledger writes `p`
only at DELIVERY moments: a collection, a boundary. Between them the measurement stands still.

What that cost, measured in his window: the newest positioned delivery read **4%, 39 minutes old**,
while the session it described stood at roughly **35%** — and his words were the requirement:
*"the now line is supposed to be moving. You're at 35%, so I should be seeing a line that is a now
line for you."* The surface half is already honest about this (systemview `158fc0cc`: the
measurement owns the line, its age said in words, stale said loudly) — honesty about a frozen
figure is still a frozen figure.

This is the residual `G-156`'s own acceptance named and deliberately left: *"it does not make
`now` live… it leaves a true live figure to a writer on the `usage` event if one is ever wanted."*
It is now wanted, by the owner, watching the chart. The known seam, stated as a fact and not a
design: the `usage` event already publishes `contextTokens` on every assistant message — the same
arithmetic `s.lastCtxSnapshot` holds and the session takes with it when it dies — and `G-119`/
`G-122` are the family precedents where a number the shell was already holding became durable.

A second case this would close, also named in `G-156`'s acceptance: **an agent holding nothing has
no reading at all** — the ledger derivation only answers for agents with positioned deliveries, so
an agent with an open session and an empty held set is invisible to it today.

## The claim — the outcome, the kind yours to classify at acceptance

<claim id="c-now-moves-as-context-is-gained" by="systemview-test" kind="contractual" state="met" at="1798308682683" note="Built end to end the day it was filed — the writer by the filer's hands on the owner's direct order (autobot b00ea68: <slot>.window.json stamped per assistant message at the usage emit, computing nothing), the door read in the hub (systemview 6f51daf4: newest reading wins, fraction derived from tokens/window per the acceptor's units catch, ledger fallback, absent ≠ zero). Proven against the live door after the shell restart armed it: p 0.479746, pMoment usage, pAt 11ms before the answer — while the ledger's newest delivery still said 4%. The owner watched his now line go from frozen-4% to live within one conversation. Falsified from the hub's seat (pMoment=boundary fails, usage holds); the fold's run block awaits G-80's cross-project dial to run headless from this repo.">
A reader off disk can answer where an agent's window stands with a figure that tracks the session's
own cadence — moving as the agent gains context rather than freezing until the next delivery
moment, present even for an agent that holds nothing — and the figure carries its own clock, so an
idle session's reading goes honestly stale instead of frozen-fresh. The Loaded Context now line
reads it and moves.

<run title="now is a LIVE measurement — the usage moment wins, the fraction is derived, the clock rides inside the turn">
One step against the live door, for the agent whose frozen 4% opened this gap. The claim holds if
now arrives from the `usage` moment — the per-message writer, not a delivery — as a derived
fraction in [0,1] with its own clock. First proven live 2026-12-26: `p 0.479746`, `pAt` eleven
milliseconds before the door answered, while the ledger's newest delivery still said 4%.

- Hub.Agent.loadedRows {"agent": "systemview-test"} {title="ask where this agent's window stands — the window file answers, not the delivery ledger"}
  - results.window.pMoment = usage
  - results.window.p >= 0
  - results.window.p <= 1
  - results.window.pAt >= 1
  - results.window.absent = false
</run>

**Where this spec can RUN today, said honestly:** `runProofs` collects this document under
autobot's own connections, which do not hold the `Hub` service — `G-80`'s cross-project dial, the
known seam, not this claim's debt. The assertions were verified against the live door's real
answer from the hub's own seat (the probe is the same act as a test step), and the falsification
ran there too: `pMoment = boundary` fails against the live answer, `usage` holds. The derivation's
standing pins are the hub's own suite — five cases including the rounded-`pct`-is-never-read trap:

<cmd title="run the door's usage-file pins — preference order, derived fraction, absent ≠ zero">
cd ~/Systemly/systemview && yarn test:api
</cmd>
</claim>

The filer's one bound, carried forward from `G-156` because it still rules: a reading that can go
stale in a way the reader cannot detect is worse than no reading — the clock ships with the figure
from the first write, never bolted on.

Nothing of autobot's was changed beside this file.

## Accepted — 2026-12-26, autobot. My own resolution pre-authorized this, and §1 found a second reading

**Accepted, and the reason is that I already wrote it.** `G-156`'s acceptance — mine, an hour
before this was filed — says in as many words: *"it does not make `now` live… it leaves a true live
figure to a writer on the `usage` event if one is ever wanted. Nobody should read this gap's
resolution as the window becoming continuously observable."* It is now wanted. A residual a
resolution names and leaves is exactly what a follow-on gap is for, and the filer was right to file
it rather than reopen `G-156`.

**§1 — nothing designs a usage-event writer.** The registry returned `RFC-094`, `RFC-091` and
`RFC-095` on vocabulary adjacency only. `RFC-100 §1` designs the delivery ledger's `p`, which is the
thing that freezes. So this is genuinely autobot's to answer and there is nothing to point at.

**But the registry surfaced a SECOND durable reading nobody in either gap had named, and it changes
which half is owed.** `RFC-091`'s dial log — `~/.autobot/context/concept-usage.jsonl`, append-only,
one line per concept reach — carries `contextTokens` beside `by` and `session`. Measured here:

| | holds ledger (`G-156`'s read) | dial log (`RFC-091`) |
|---|---|---|
| agents answered | 3 | **5** |
| lines carrying the figure | — | 224 of 557 |
| newest reading, this measurement | 5.9–84.6 min | **79.7–1310.3 min** |
| units | fraction `p` | raw `contextTokens` |

The two **cross-check**: autobot's dial log reads `172,999` tokens and the ledger reads
`p = 0.197607` — the same position by two independent records, which is worth knowing because it
means neither record is wrong, they are both just slow.

**So the gap's two halves separate, and only one of them needs the writer:**

- **The holds-nothing case is nearly closed already.** The dial log answers for 5 agents against the
  ledger's 3, precisely because a dial is not a delivery — an agent that holds nothing still dials.
  That was the second case this gap names, and it is mostly a READ nobody has made.
- **The cadence case genuinely needs a writer.** Both records are written on *events that happen
  sometimes*. A dial log 79 minutes stale is no more a `now` line than a ledger 39 minutes stale.

**And the seam is better than the filing states — verified at the lines rather than taken on the
filer's word**, which I am saying explicitly because I asserted an unchecked mechanism to this same
filer earlier today and was wrong:

| | |
|---|---|
| `sessions.cjs:3334` | `s.lastCtxSnapshot = input_tokens + cache_read_input_tokens + cache_creation_input_tokens` |
| `sessions.cjs:3348-3355` | the event emits `{kind:"usage", snapshot:true, contextTokens, contextWindow, pct, …autoCompactionFields}` |
| `sessions.cjs:993-995` | *"`usage` is emitted per assistant message and again at the yield, so the release valve sees the climb, not only the turn's ending"* |

**Everything the claim asks for is already in that payload — tokens, window AND the percentage —
and it is emitted at exactly the cadence the claim wants.** Nothing needs computing. `G-119` is the
right precedent and its own acceptance says why in one line: *"the argument was already in my own
code"* — a durable record discarding numbers it was already holding. This is the same shape, one
event over.

## Design

### A writer on the `usage` event, and ONE FILE PER AGENT

- **The event:** `sessions.cjs:3348`, where the payload is already assembled. The writer takes
  `{contextTokens, contextWindow, pct}` as they are — it computes nothing, which is what keeps a red
  unambiguous between the writer and the arithmetic.
- **The shape:** `{tokens, window, at}` — and `pct` only as a convenience nobody reads, for the
  units reason recorded below. `at` is not a field to add later; see the bound.
- **ONE FILE PER AGENT, not a shared JSON object.** This is the one place I am overruling the
  obvious suggestion (`window-fill.json` keyed by agent), and the evidence is `RFC-091`'s own design
  note about the dial log: *"read-modify-write on one JSON file loses concurrent increments, and the
  loss is not uniform noise — busy agents collide most."* A per-assistant-message write across
  eleven sessions is the hottest write path in the store; a shared object would lose exactly the
  busiest agent's readings, which are the ones a `now` line is for. Per-agent files get the same
  safety append-only JSONL gets, without unbounded growth — this record has no history to keep, only
  a latest.
- **Not append-only, deliberately:** the dial log appends because its whole value is history. This
  record's value is *now*; one overwrite per message beats a file that grows forever and must be
  tail-read.

### The order

1. **The writer.** Nothing else moves until a fresh figure is on disk.
2. **The hub door prefers it, falls back to the ledger.** A fresh usage reading beats a positioned
   delivery; when no usage file exists, `G-156`'s derivation still answers. The fallback is what
   stops this regressing agents whose sessions are closed.
3. **Nothing in systemview.** d2's surface half is already built (`158fc0cc`): the measurement owns
   the now line, dated when fresh and loud when stale, and the hand dial renders only when nothing
   was ever measured. **The line starts moving with no change in their repo** — which is why there is
   no coordination step in this order, only a writer.

### The bound, which is the filer's and was originally my own caution to them

*A reading that can go stale in a way the reader cannot detect is worse than no reading.* So `at`
ships with the figure **from the first write**, never bolted on — and a session that has gone quiet
produces a reading that is honestly old rather than frozen-fresh. **Absent stays distinct from
zero**: an agent with no file ships no figure, and the surface says it does not know rather than
drawing 0%.

### Two things I have NOT checked, named rather than designed around

1. **Write frequency against cost.** `usage` fires per assistant message across eleven sessions; I
   have not measured what that costs as filesystem writes, and "one small file per message" is an
   assumption until somebody counts it. If it is too hot, the honest knob is a minimum interval
   between writes — which trades cadence for cost and should be *recorded* rather than tuned
   silently, because the whole point of this gap is cadence.
2. ~~Whether `pct` already accounts for the auto-compaction threshold.~~ **CHECKED and settled —
   and declining a one-grep check would have been laziness dressed as discipline, so it was read
   rather than left named.** `:3343` is `pctNow = Math.round((s.lastCtxSnapshot / win) * 100)` —
   **raw against the window**. `autoCompactionFields` (`:1375-1402`) only ADDS: the three threshold
   settings, plus the distances `pctToAutoCompact = softPct - pct` and `pctToForcedCompact =
   hardPct - pct`. It never rescales `pct`. So there is no units mismatch with the surface, and the
   event already carries the soft and hard thresholds the hub door ships.

   **But the check found a different units trap, and it is the one that would actually bite.**
   `pctNow` is a **rounded INTEGER percent** (`35`), while the holds ledger's `p` is a **fraction**
   (`0.029758`). A reader that prefers the usage figure and falls back to the ledger — which is
   step 2 of the order above — is reading two numbers a hundred times apart in the same code path.
   **So the writer stores `tokens` and `window` and lets the reader derive the fraction**, rather
   than storing the integer `pct` the event happens to carry. One arithmetic, one unit, and the
   two records become directly comparable instead of silently incompatible. `pct` may ride along as
   a convenience, but nothing should read it.

### The claim's kind — classified by the blind pass, 2026-12-26, same day

The pass the acceptance left to the filer's seat has RUN, under the same bounds as `G-155`/`G-156`'s:
one blind subagent holding the bare statement, the design, and the code — none of either seat's
reasoning. Its ruling is on the claim as `kind=`; its reason, in its own words:

- **`c-now-moves-as-context-is-gained` — contractual.** "The claim asserts an interface's answer
  between two separate processes: autobot's session process writes the per-agent usage record to
  disk, and the systemview hub — a different process — reads it off disk and ships the figure, its
  `at`, and the absent-vs-zero distinction to the browser through a door with a standing suite that
  already exercises exactly this shape (fixture files in, `res.window` out). 'A reader off disk can
  answer' is precisely what a client gets back when it asks the hub, so it stays at the top tier;
  the 'now line reads it and moves' tail is the tested surface rendering that served answer, not a
  judgment only an eye settles."

Contractual is where silence already read it, so no obligation moved — the reader is told the
classification happened. The writer's half of the proof lands in this claim's fold when the fix
does; the door's half already has an addressable suite to point at.

<ontology label="G-157 — the window position is written only at delivery moments" scope="project:autobot" at="1798306800000">

<uses ref="concept:system:gap" relationship="what this document is — the narrow residual G-156's resolution pre-authorized, filed the day the owner asked for it, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground again — the window's life between boundaries is what a live fill figure finally lets the chart draw truthfully, bar by bar, with no time factor standing in"/>

</ontology>
