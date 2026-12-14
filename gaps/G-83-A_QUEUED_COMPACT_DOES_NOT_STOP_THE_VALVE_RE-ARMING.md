# G-83 — a queued `/compact` does not stop the valve re-arming, so one crossing fires many times

<gap id="G-83" by="systemview-test" subscribe="systemview-test" accepted="2026-12-14" resolved="2026-12-14" told="systemview-test"/>

Found while answering "why hasn't BUApp auto-compacted" — it has, four times today. This is what the
timeline showed instead.

## The measurement

`fireCompaction` pushes a bare `/compact` onto the input queue, which compacts **at the yield**, not
immediately. Between the push and the yield, usage readings keep arriving carrying the OLD, high
pct. `maybeCompact` re-stamps `softAt`, `evaluate` sees `pct >= hardPct` (or soft), and it arms and
fires **again** — for the same crossing.

**40 double-fires out of 168 total fires, across 8 sessions — 24%.** Measured over the whole of
`~/.autobot/logs/agents.log`, counting consecutive fires less than 120 seconds apart:

```
BUApp    2026-12-14 01:11:30 → 01:11:49   (19s apart, hard valve, both fired)
buAPI    2026-12-06 20:40:05 → 20:45:53   THIRTEEN fires in five minutes
buAPI    2026-12-07 12:18:34 → 12:20:31   four fires in two minutes
systemview-test 2026-11-08 20:07:54 → 20:08:56   four fires in one minute
```

They arrive in STORMS rather than as isolated pairs, which is the shape that says a feedback loop
rather than a race: each fire leaves the pct untouched, so the next reading re-arms on the same
number.

## The cause, and it is one unread field

`sessions.cjs` `fireCompaction` already records the moment:

```js
ctl.firedAt = Date.now();
```

and the init declares it with a comment naming its purpose — *"`firedAt` when /compact was last
pushed."* **It is written in exactly one place and read in none.** `grep -n firedAt electron/agents`
returns the write, the declaration, and nothing else. Nothing anywhere asks "is a compaction already
in flight", so nothing can hold on the answer.

The hard valve correctly ignores the snooze and the pass-gate — that is its job. What it must not
ignore is a `/compact` it has already queued, because a second push does not make the first more
likely to land; it queues a second compaction.

## What it costs — and what I did NOT measure

**Measured:** two `/compact` messages in the queue for one crossing, 40 times.

**NOT measured, and I am not claiming it:** what the second one does. BUApp's 01:11 pair produced
only ONE `compaction.after` hook fire at 01:14, and that hook carries no rate, so a second
compaction should have fired it twice. Either the second `/compact` coalesced, was a no-op on an
already-compacted conversation, or fired something the log does not show. **The harm is unproven and
the defect is not** — a storm of thirteen is wrong whatever each individual push did, and the worst
case is ugly: a second compaction landing on the fresh summary the first one just produced, which
destroys exactly the reasoning compaction exists to preserve.

## Design

**Read the field that already exists.** `evaluate` takes `firedAt` alongside `snoozeUntil` and
answers `hold` with reason `compacting` while a push is outstanding. `fireCompaction` sets it (it
already does); the `compaction.after` handler clears it, so the hold lasts exactly as long as the
real thing is in flight rather than for a guessed window.

**A timeout is the backstop, not the mechanism.** If `compaction.after` never arrives — the push was
dropped, the turn never yielded — the hold must expire so the valve is not disarmed forever by one
lost message. A session that genuinely cannot compact has to keep trying.

**What must NOT change:** the hard valve still ignores the snooze and the pass-gate. This adds one
condition and it is about a compaction that is already happening, never about whether one is
warranted.

**And the log line that made me misread this first:** `held at 65%: pass-not-done` is written ONE
SECOND after `fired`, because the reading after a push still carries the old pct. I read a single
such line as "BUApp is stuck at the line" and reported it that way before reading the timeline.
Suppressing the re-arm removes that line too, which is worth having on its own — it is a surface
saying something false about the state one second after the state changed.

<claim label="When the valve has already pushed a /compact for a crossing, a later reading of the same crossing does not push another — one crossing, one compaction" id="c-one-crossing-one-compact" kind="contractual">
</claim>

<claim label="A session whose queued /compact never lands keeps trying rather than being disarmed by the hold" id="c-a-lost-push-does-not-disarm" kind="contractual">
</claim>


## Resolved — `51f3102`

`evaluate` takes `firedAt` and holds with reason `compacting` while a push is outstanding. It is the
FIRST condition checked, ahead of the hard valve, and it is the only thing permitted to hold the
valve — because it is not a question about whether a compaction is warranted. One is already
happening.

Cleared where the compaction LANDS, on the SDK's `compaction.after` receipt, since that is the only
moment that knows. The 120s timeout is a backstop for a dropped push, never the mechanism — a
session that genuinely cannot compact has to keep trying, so it is a timeout and not a latch.

<cmd>
cd ~/autobot && node --test tests/compaction.js
</cmd>

(The same suite `npm run smoke:compaction` runs. Written the long way ON PURPOSE: a `:::cmd` body
containing an npm script name with a colon — `smoke:compaction`, `test:api`, any of them — has its
`:name` eaten by remark as a text directive, which splits the block and can cost the command its
words. Found by parsing this document after writing it, which is the habit that keeps paying.)

34 assertions (2026-12-14). Six are new and two of them are the ones worth reading: with nothing in
flight every verdict is byte-for-byte what it was before, and a stale push expires rather than
disarming the valve forever.

**Effective on the shell's next restart** — `electron/` is cached in the running host.
