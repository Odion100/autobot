# G-171 — every renderer in the shell dies at once, and nothing recorded it

<gap id="G-171" by="systemview-test"/>

**He reported it from the outside, twice in one night, 2026-12-29:** the window went *"completely
blank, black"* — once on waking and once about an hour after a restart — and only a restart brought
it back. Nothing on this machine had recorded either occurrence.

## What was measured, live, while it was happening

The third occurrence was caught in flight at **03:27 EST** rather than described afterwards. From the
BROWSER endpoint, which answers even when no renderer does:

```
SystemInfo.getProcessInfo  →  { browser: 1, GPU: 1, NetworkService: 1, AudioService: 1 }
Target.getTargets          →  7 page targets, EVERY ONE attached: false
```

**Zero renderer processes.** The browser kept all seven target entries; nothing was behind any of
them. Six independent readings agree:

| reading | result | what it rules out |
|---|---|---|
| process census from the browser | **0 renderers** | — this IS the finding |
| every CDP domain on the page target | `Runtime.enable`, `Performance.enable`, `Page.enable`, three `Runtime.evaluate` — all TIMED OUT at 15s, none *errored* | a responsive page; a timeout with no error is nothing-to-answer |
| CPU, all processes | 0.0% except the browser main at ~10% | a main thread pegged in JS — nothing was running |
| GPU process | alive | a GPU crash cascade |
| macOS unified log, 40 min | no `jetsam`, no `memorystatus`; 62% of 36GB free | the OS killing them for memory |
| DiagnosticReports + Crashpad | no report, no dump, **no Crashpad directory has ever existed** | — see the second defect below |

**The chrome's renderer died with them**, which is why his words were *"this ENTIRE window was
black"* rather than one tab: the tab strip and every control are drawn by a renderer too.

## Two defects, and they answer different questions

**1 · THE EVENT WAS INVISIBLE — fixed.** `main.cjs` listened on a tab's `webContents` for `focus`,
`did-finish-load` and `did-fail-load`, and for neither `render-process-gone` nor `unresponsive`. The
tell that this was an oversight rather than a decision: `split-shots.cjs` and `home-shots.cjs`, two
throwaway probe scripts in this same repo, both listen for `render-process-gone`. The pattern was
known here and never reached the shell. Now wired on both the tab views and the chrome, emitting one
`page.crashed` event carrying Electron's own reason verbatim.

**2 · THE CAUSE LEAVES NO ARTIFACT — fixed, and this is the one that still owes an answer.**
`crashReporter` appeared nowhere in the shell, so a renderer crash wrote no dump by configuration.
That is why the cause is unknown *even with the dead shell in front of me*: the handler reports THAT
a renderer died and names Electron's reason code; only a dump carries the stack. Started now with
`uploadToServer: false` and an empty `submitURL` — dumps stay on this machine.

## What is NOT answered, and must not be read as answered

**Why every renderer died at once.** Memory pressure is ruled out by the OS log and the free-memory
figure. A GPU cascade is ruled out by the live GPU process. A JS hang is ruled out by the CPU
reading. What remains is untested: a sandbox or zygote failure, an Electron-internal teardown, or a
crash whose dump never existed to be read. **Nothing here supports the long-running window-leak
theory** — the same window was measured on a FALLING heap (57 → 52 → 53 MB, nodes 19,890 → 16,431)
twelve minutes before it died, which is the opposite of what an OOM looks like on its way out.

**And the fixes are not armed.** `electron/` caches at boot; the shell booted 03:08 and both landed
after. The `hooksWrite` verb proved it by refusing a hook on `page.crashed` — it reads the running
shell's cached vocabulary, where the event does not exist yet. That refusal is correct behaviour.

## Repro, and the honest note on it

There is no deliberate reproduction. Three occurrences in one night, roughly an hour apart, on a
window left open — twice while he was away from it. What the next occurrence now leaves, which the
first three did not: a `page.crashed` line in `~/.autobot/logs/agents.log` with a reason code, and a
dump under `~/Library/Application Support/autobot/Crashpad`. `{reason: "oom"}` would settle the leak
question; anything else redirects it.

## Proof

<cmd>cd ~/autobot && npm run smoke:page-crashed</cmd>

28 checks: the event's published fields and reason codes against the shape the emitter actually
sends, a `when` clause written off that declaration matching an `oom` and *not* matching a recovery,
both surfaces wired, and the crash reporter started early enough and local-only. Red-proved —
removing the tab's handler reds exactly one check and exits 1.
