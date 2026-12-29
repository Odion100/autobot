# The black window — account of the run, closed one press short

<report id="black-window-account" as="account" retain="14d" by="systemview-test"/>

<glance>
- **agent** — systemview-test
- **run** — `assignment:black-window`, 11 of 12
- **subject** — his window went completely black three times in one night; nothing on the machine recorded any of them
- **what shipped** — the event (`2f576fa`), the crash reporter (`ba74a40`), a 28-check red-proved smoke, G-171, and a second corpse reading that corrected one of the gap's own six readings (`c5afb9c`)
- **what it waits on** — ONE shell restart, from him and nobody else. `electron/` caches at boot, so neither fix is armed and `hooksWrite` correctly refuses a hook on an event the running vocabulary does not carry
- **the cause** — UNNAMED, and not claimed. Five hypotheses are dead on their own readings; what is left needs an occurrence, not an investigation
- **reopens** — one `worklist set` under the same source, the moment the shell restarts
</glance>

## What this run actually answered

It was given as a crash to diagnose and what it found was a **recording** defect, twice over. A
renderer dying was invisible to the whole system — `main.cjs` listened for `focus`,
`did-finish-load` and `did-fail-load` and for neither `render-process-gone` nor `unresponsive`,
while two throwaway probe scripts in the same repo did listen — and `crashReporter` was never
started, so a crash wrote no artifact **by configuration**. He was the only instrument either
occurrence had.

Both are fixed and neither is armed. The third occurrence was caught in flight at 03:27 rather than
described afterwards: zero renderer processes against seven still-listed page targets, every CDP
domain timing out instead of erroring, 0.0% CPU, GPU alive.

## The part worth keeping — how four readings nearly went out wrong

Four clean readings today pointed one field left of the thing they appeared to answer, and the only
thing that caught any of them was deriving the number a second way.

| the reading | what it looked like | what it was |
|---|---|---|
| a single `Performance.getMetrics` timeout | the window is black | he was NAVIGATING; heap falling, every process alive |
| 96 renderer processes | the window recovered | every Electron app on the machine; **autobot's own count was 0** |
| `log show \| grep jetsam` → empty | the OS did not kill them | `log` is a shell function, not `/usr/bin/log` — the command never ran, and wrote its complaint to stdout where the pipe swallowed it |
| `loginwindow` saving logout state at 03:27:36 | a teardown killed them | that line fires 24 times in two hours |

The third is the one that matters, because it had already been laundered into an ACCEPTED document:
G-171 cited it as ruling out memory pressure. Re-taken through `/usr/bin/log` the conclusion
survived — Electron appears in 8,597 jetsam lines, all saying it is explicitly not memory-managed,
with no kill line — which is luck rather than vindication. **An absence produced by a dead instrument
reads exactly like an absence produced by the world.**

## Where to pick it up

`gaps/G-171` carries the measurement, every reading and what each one rules out, and says in its own
words that *instrumented* is not *diagnosed*. On the restart: arm `the-window-went-black` on
`page.crashed` with `{reason: {not: "responsive"}}` pointing at `skill:perf-triage`, and the next
occurrence reports its own reason code and leaves a dump. `{reason: "oom"}` would settle the leak
question the falling heap argues against; anything else redirects it.

**What must not be done to close this faster:** hand-writing the hook file to get past the refusal.
The verb is reading the running shell's vocabulary and refusing correctly — forcing it would be
routing past a refusal in a system whose whole point is that a refusal is surfaced, never forced.
