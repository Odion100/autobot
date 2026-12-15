// smoke:compaction — THE RELEASE VALVE.
//
// Auto-compaction proceeds on its own once the maintenance pass is done: a stoppable soft countdown,
// and a hard ceiling that forces it. This proves the decision core, the settings floor that keeps
// hard from sitting under soft, the agnostic pass-gate, and the live flow — a soft countdown that
// pushes /compact at zero, a hard one that refuses to be stopped.
//
// THE CLAIMS:
//   1. evaluate() — below soft nothing; soft holds until the pass is done; soft+ready starts the
//      stoppable countdown; hard ignores the gate AND a snooze and forces; hard replaces a running
//      soft; a fill that fell back under soft clears a stale countdown.
//   2. settings — hard can never normalize below soft; the countdown can never be zero seconds.
//   3. passReady() — no source bound is open; a bound source needs its run finished AFTER soft; a
//      run from the previous cycle (before soft) does not clear this one.
//   4. the live flow — a soft countdown emits `compaction.pending` and pushes a bare `/compact` at
//      zero; a hard countdown refuses `stopCountdown`; a soft one cancels and sets the snooze.
//   5. the push watchdog — a /compact that is never answered re-arms the valve on a TIMER instead of
//      latching "compacting" forever, because an idle session produces no usage reading to re-evaluate
//      on. Measured: 22.5 hours latched before this existed.

import assert from "node:assert";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// A temp settings file so the live-flow test runs a 1-second countdown without touching his real
// ~/.autobot/compaction.json. Set BEFORE requiring, since FILE() reads the env each call.
const TMP = path.join(os.tmpdir(), `compaction-test-${process.pid}.json`);
process.env.AUTOBOT_COMPACTION_FILE = TMP;
// A 600ms WATCHDOG window so claim 5 is provable in a smoke test rather than in two minutes. This
// is the watchdog's knob only — shortening evaluate's IN_FLIGHT_MS instead makes claim 1's
// in-flight assertion go stale by the time it runs, which is exactly what happened first try.
process.env.AUTOBOT_COMPACTION_WATCHDOG_MS = "600";
fs.writeFileSync(TMP, JSON.stringify({ on: true, softPct: 60, hardPct: 85, countdownSec: 1, snoozeSec: 70 }));

// AND A TEMP LOG DIR, for the same reason and one more: `ledger.cjs` resolves ROOT once at require
// time, so this has to be set before the require below — and without it every line this suite
// writes lands in the file an investigation reads, which is the failure logLife's own comment
// records from 2026-10-19.
const LOGS = fs.mkdtempSync(path.join(os.tmpdir(), "compaction-logs-"));
process.env.AUTOBOT_LEDGER_DIR = LOGS;
const lifeLog = () => {
  try { return fs.readFileSync(path.join(LOGS, "agents.log"), "utf8"); } catch { return ""; }
};

const compaction = require("../electron/agents/compaction.cjs");
const sessions = require("../electron/agents/sessions.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };
const S = compaction.normalizeSettings({ softPct: 60, hardPct: 85, countdownSec: 15, snoozeSec: 70 });

// 1 · THE DECISION CORE
assert.equal(compaction.evaluate({ pct: 40, settings: S, passReady: true }).kind, "none");
ok("below soft: nothing is owed");
assert.equal(compaction.evaluate({ pct: 65, settings: S, passReady: false }).kind, "hold");
ok("soft but the pass is not done: hold");
assert.equal(compaction.evaluate({ pct: 65, settings: S, passReady: true }).kind, "start-soft");
ok("soft and the pass is done: the stoppable countdown arms");
assert.equal(compaction.evaluate({ pct: 65, now: 1000, snoozeUntil: 5000, settings: S, passReady: true }).kind, "hold");
ok("soft but snoozed: hold until the snooze lapses");
assert.equal(compaction.evaluate({ pct: 90, now: 1000, snoozeUntil: 9e9, settings: S, passReady: false }).kind, "start-hard");
ok("hard ignores the gate AND the snooze — it is the valve");
assert.equal(compaction.evaluate({ pct: 90, settings: S, countdown: { hard: false }, passReady: true }).kind, "start-hard");
ok("hard replaces a running soft countdown");
assert.equal(compaction.evaluate({ pct: 90, settings: S, countdown: { hard: true }, passReady: true }).kind, "none");
ok("a hard countdown already running is left alone");
assert.equal(compaction.evaluate({ pct: 30, settings: S, countdown: { hard: false }, passReady: true }).kind, "clear");
ok("fill fell back under soft: a stale countdown is cleared");

// 2 · THE SETTINGS FLOOR
assert.equal(compaction.normalizeSettings({ softPct: 70, hardPct: 50 }).hardPct, 70, "hard floored at soft");
ok("the hard ceiling can never normalize below soft");
assert.equal(compaction.normalizeSettings({ countdownSec: 0 }).countdownSec, 1, "countdown floored at 1s");
ok("the countdown can never be zero seconds — that would be the valve wearing the soft path's clothes");

// 3 · THE AGNOSTIC GATE MATH
assert.equal(compaction.passReady({ src: "", doneAt: 0, softAt: 0 }), true);
ok("no source bound: the gate is open — the pass is a courtesy, not a block");
assert.equal(compaction.passReady({ src: "skill:x", doneAt: 0, softAt: 1000 }), false);
ok("a bound source with no finished run: closed");
assert.equal(compaction.passReady({ src: "skill:x", doneAt: 2000, softAt: 1000 }), true);
ok("a bound run finished AFTER soft was crossed: open");
assert.equal(compaction.passReady({ src: "skill:x", doneAt: 500, softAt: 1000 }), false);
ok("a run finished on the PREVIOUS cycle (before soft) does not clear this one");

// 4 · THE LIVE FLOW — a hand-built session, exactly the fields the controller reads, an input queue
// and an event sink that record. Survives emit()'s ledger + fireHooks because those guard themselves
// and this session carries no hooks.
const fakeSession = (over = {}) => {
  const pushed = [];
  const emitted = [];
  return {
    pushed, emitted,
    events: [], subs: [(e) => emitted.push(e)],
    hooksFired: new Map(), runsDone: new Map(), turnSeq: 0,
    agentId: undefined, projectCode: "compaction-test", sessionId: "t", cwd: process.cwd(),
    compactionCtl: { softAt: 0, snoozeUntil: 0, countdown: null, timer: null, firedAt: 0 },
    input: { push: (m) => pushed.push(m) },
    ...over,
  };
};

// A hard countdown forces: it pushes /compact at zero and refuses to be stopped.
const hard = fakeSession();
sessions.maybeCompact(hard, 90);
assert.ok(hard.compactionCtl.countdown && hard.compactionCtl.countdown.hard, "a hard countdown armed");
ok("fill past the ceiling arms the forced countdown");
assert.equal(sessions.stopCountdown(hard, "you").ok, false);
ok("the hard ceiling refuses to be stopped — the valve is the valve");
assert.ok(hard.emitted.some((e) => e.kind === "compaction.pending" && e.hard && e.cancellable === false), "pending event is hard + not cancellable");
ok("its pending event says hard, not cancellable");

// A soft countdown: pending emitted, then /compact pushed at zero (countdownSec=1 from the temp file).
const soft = fakeSession();
sessions.maybeCompact(soft, 65);
assert.ok(soft.compactionCtl.countdown && !soft.compactionCtl.countdown.hard, "a soft countdown armed");
assert.ok(soft.emitted.some((e) => e.kind === "compaction.pending" && e.cancellable === true), "soft pending is cancellable");
ok("fill past soft, pass unbound (gate open), arms the stoppable countdown");

await new Promise((r) => setTimeout(r, 1300));
assert.ok(soft.pushed.some((m) => m.message && m.message.content && m.message.content[0] && m.message.content[0].text === "/compact"), "pushed a bare /compact at zero");
ok("at zero it pushes a bare /compact into the input queue");
assert.ok(soft.emitted.some((e) => e.kind === "compaction.fired"), "emitted compaction.fired");
ok("and emits compaction.fired");

// ── 4c · A BUSY SESSION'S QUEUE DISCARDS A PUSH, SO THE VALVE HOLDS IT (G-85) ──────────────────
// Measured on BUApp 2026-12-14 from his own transcript: armed at 77%, fired at 11:36:12.728, the
// /compact enqueued as a `queued_command` at .729 and REMOVED at 11:36:15.099 without ever being
// dequeued into a turn. He sat watching a session at 77% that had already "fired", gave up and
// pressed /compact himself. A hook pointer delivered fine 48s later at a boundary. Busy is the
// difference, and the comment in fireCompaction used to claim the opposite.
{
  const busy = fakeSession({ turnActive: true });
  sessions.fireCompaction(busy);
  assert.equal(busy.pushed.length, 0, "mid-turn, nothing is pushed — a discarded push is worse than no push");
  assert.equal(busy.compactionCtl.pendingPush, true, "it is HELD, and the session knows it owes one");
  assert.ok(busy.compactionCtl.firedAt > 0, "and the valve is held off re-arming in a storm meanwhile");
  ok("the valve does not push onto a mid-turn queue");

  const working = fakeSession({ turnActive: false, toolsInFlight: 2 });
  sessions.fireCompaction(working);
  assert.equal(working.pushed.length, 0, "tools still outstanding is still busy");
  assert.equal(working.compactionCtl.pendingPush, true);
  ok("...nor while its tools are still in flight");

  // AND THE BOUNDARY IS WHAT ACTUALLY SENDS IT — the half that makes the hold a deferral rather
  // than a drop. Without it this fix would be a quieter version of the same bug.
  busy.turnActive = false;
  busy.pendingDeliveries = new Map();
  busy.pendingHooks = new Map();
  sessions.flushTurnEndHooks(busy);
  assert.ok(
    busy.pushed.some((m) => m.message && m.message.content && m.message.content[0].text === "/compact"),
    "the held /compact is pushed at the turn boundary",
  );
  assert.equal(busy.compactionCtl.pendingPush, false, "and the debt is cleared once it is really on the queue");
  ok("the turn boundary sends the held /compact — a deferral, not a drop");

  const idle = fakeSession();
  sessions.fireCompaction(idle);
  assert.equal(idle.pushed.length, 1, "an idle session pushes straight away, exactly as before");
  assert.equal(idle.compactionCtl.pendingPush, false);
  ok("and an idle session is byte-for-byte what it was");
}

// A soft countdown can be stopped, which cancels it and sets the snooze window.
const stoppable = fakeSession();
sessions.maybeCompact(stoppable, 65);
const r = sessions.stopCountdown(stoppable, "buAPI");
assert.ok(r.ok && r.snoozedSec === 70, "stop returns ok with the snooze window");
assert.equal(stoppable.compactionCtl.countdown, null, "countdown cleared");
assert.ok(stoppable.compactionCtl.snoozeUntil > Date.now(), "snooze window set");
assert.ok(stoppable.emitted.some((e) => e.kind === "compaction.cancelled" && e.by === "buAPI"), "cancelled, attributed to who pressed");
ok("a soft countdown stops: cleared, snoozed, and the cancel is attributed");

// 5 · THE VALVE LEAVES A RECORD — the chip is in a window nobody is watching at 3am, so every
// transition says so on disk. Twice "did it ever arm?" had no answer but his eyes.
const life = lifeLog();
assert.match(life, /compaction armed: hard, cannot be stopped at 90% · 1s/);
ok("arming writes which path, the reading that caused it, and the window");
assert.match(life, /compaction armed: soft at 65% · 1s/);
assert.match(life, /compaction fired — \/compact pushed to the input queue/);
ok("the fire is on disk, so a compaction nobody saw is still answerable");
assert.match(life, /compaction stopped by buAPI — snoozed 70s toward the hard line/);
ok("a stop says who stopped it and how long it bought");

// THE HOLD — over soft with nothing counting down, because the pass has not closed since the
// crossing. The state that reads as a broken valve, now the state that says why.
const held = fakeSession({ runsDone: new Map() });
held.compactionCtl.snoozeUntil = Date.now() + 60000;
sessions.maybeCompact(held, 65);
sessions.maybeCompact(held, 65);
const holds = lifeLog().split("\n").filter((l) => l.includes("compaction held at 65%: snoozed"));
assert.equal(held.compactionCtl.countdown, null, "a hold arms nothing");
assert.equal(holds.length, 1, "the hold is logged once per reason, not once per reading");
ok("a hold says why, once — the reading repeats every usage event and the log must not");

console.log("\nper-agent override — the def's partial compaction object on the global default");
{
  const base = compaction.readSettings();
  assert.deepEqual(compaction.resolveFor(null), base, "no override = the global default, untouched");
  const o = compaction.resolveFor({ softPct: 70 });
  assert.equal(o.softPct, 70, "a partial override moves only what it names");
  assert.equal(o.hardPct, base.hardPct, "unnamed fields keep the default");
  const bad = compaction.resolveFor({ softPct: 90, hardPct: 40 });
  assert.ok(bad.hardPct >= bad.softPct, "the clamps hold against a def too — hard can never sit below soft");
  const off = compaction.resolveFor({ on: false });
  assert.equal(off.on, false, "an agent can turn the valve off for itself");
  ok("resolveFor: partial, clamped, default-preserving");
}

console.log("\nauto-compaction on the usage event — distances only, and the omission rule");
{
  // ONE CONCEPT, ONE FIELD (his correction 2026-12-12: "near auto compact MEANS points to auto
  // compact") — there is no boolean beside the distance, and this block pins that too.
  const cst = { on: true, softPct: 60, hardPct: 85 };
  const f = sessions.autoCompactionFields(55, cst);
  assert.equal(f.pctToAutoCompact, 5, "the distance is points LEFT to the soft line");
  assert.equal(f.pctToForcedCompact, 30, "and to the valve");
  assert.ok(!("nearAutoCompaction" in f) && !("nearCompaction" in f), "no near boolean — the distance IS near, said precisely");
  const past = sessions.autoCompactionFields(72, cst);
  assert.equal(past.pctToAutoCompact, -12, "the distance goes negative past the line — lte 0 is the old boolean");
  // THE OMISSION RULE: the matcher's Number(null) is 0, so a null distance would satisfy any lte
  // and fire hooks on a dead state. Off or unknown, the fields must be ABSENT.
  const off = sessions.autoCompactionFields(72, { on: false, softPct: 60, hardPct: 85 });
  assert.ok(!("pctToAutoCompact" in off), "auto-compaction off: no distance field at all, not null");
  const unknown = sessions.autoCompactionFields(null, cst);
  assert.ok(!("pctToAutoCompact" in unknown), "pct unknown: no distance field either");
  assert.equal(unknown.autoCompactSoftPct, 60, "the resolved thresholds still ride for display");

  // AND OFF MUST BE TELLABLE FROM UNKNOWN, which the two cases above are NOT by themselves — both
  // omit every distance, so a reader of the omission cannot tell "nothing to report yet" from "this
  // will never fire". That is not a theoretical gap: `~/.autobot/compaction.json` was written with
  // `on: false` on 2026-12-14 at 01:29:56 and every agent but work-manager (whose def override
  // carries `on: true`) silently stopped compacting for five hours. BUApp sat at 72% and the line
  // above his input said NOTHING, because nothing is what the window had to go on. He had to ask.
  //
  // `autoCompactOn` is not the `nearAutoCompaction` boolean this block refuses above — that one was
  // the distance said vaguely. This is the one fact the distance cannot carry, precisely because its
  // absence is overloaded.
  assert.strictEqual(off.autoCompactOn, false, "off says so, rather than only going quiet");
  assert.strictEqual(unknown.autoCompactOn, true, "and a session with no reading yet is NOT reported as off");
  assert.strictEqual(f.autoCompactOn, true, "a live reading carries it too, so the window never has to infer");
  ok("autoCompactionFields: distances for the when-clause, no vague boolean, absent when dead — and OFF is tellable from UNKNOWN");
}

// ── 4b · ONE CROSSING, ONE /compact (G-81) ─────────────────────────────────────────────────────
// `fireCompaction` pushes a bare `/compact` onto the input queue, which compacts AT THE YIELD. Every
// usage reading between the push and the yield still carries the OLD high pct — so `softAt` was
// re-stamped, `evaluate` saw hard again, and it armed and fired for the SAME crossing. Measured
// 2026-12-14 over the whole of agents.log: 40 double-fires out of 168 (24%), arriving in STORMS
// rather than pairs — buAPI fired thirteen times in five minutes on 2026-12-06.
console.log("\none crossing, one /compact — the valve does not re-arm on a push already in flight");
{
  const s = compaction.normalizeSettings({ on: true, softPct: 60, hardPct: 70, countdownSec: 10, snoozeSec: 10 });
  const now = 1000000;

  // THE EXACT SEQUENCE THAT FIRED TWICE: over the hard line, a push 19 seconds ago, pct unmoved
  // because the turn has not yielded yet.
  const held = compaction.evaluate({ pct: 72, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: now - 19000 });
  assert.equal(held.kind, "hold", "a second push for one crossing is held, not fired");
  assert.equal(held.reason, "compacting", "and the reason says what it is waiting for");
  ok("the hard valve holds while its own /compact is still in flight");

  // AND IT HOLDS THE SOFT PATH TOO, for the same reason and with the same word.
  assert.equal(
    compaction.evaluate({ pct: 64, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: now - 5000 }).reason,
    "compacting",
  );
  ok("...and so does the soft path");

  // THE BACKSTOP. A push that never landed must not disarm the valve forever — a session that
  // genuinely cannot compact has to keep trying, which is why this is a timeout and not a latch.
  assert.equal(
    compaction.evaluate({ pct: 72, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: now - 121000 }).kind,
    "start-hard",
    "a stale push expires and the valve comes back",
  );
  ok("a lost push expires rather than disarming the valve");

  // AND THE TWO OUTSTANDING STATES ARE TOLD APART. `compacting` = a /compact is on the queue.
  // `queued` = the valve fired mid-turn, so the push is HELD for the turn boundary. He watched a
  // window say "compacting..." for three minutes about a push that had been thrown away.
  assert.equal(
    compaction.evaluate({ pct: 72, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: now - 5000, pendingPush: true }).reason,
    "queued",
    "a push held for the boundary says so, instead of claiming a compaction is happening",
  );
  ok("queued and compacting are different sentences, because they are different states");

  // NOTHING IN FLIGHT CHANGES NOTHING — the whole point is that the ordinary path is untouched.
  assert.equal(compaction.evaluate({ pct: 72, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: 0 }).kind, "start-hard");
  assert.equal(compaction.evaluate({ pct: 64, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: 0 }).kind, "start-soft");
  assert.equal(compaction.evaluate({ pct: 50, now, settings: s, countdown: null, snoozeUntil: 0, passReady: true, firedAt: 0 }).kind, "none");
  ok("with nothing in flight every verdict is exactly what it was");

  // A countdown left ticking when a push goes out is stale — clear it rather than letting it fire
  // a second time at zero.
  assert.equal(
    compaction.evaluate({ pct: 72, now, settings: s, countdown: { hard: true }, snoozeUntil: 0, passReady: true, firedAt: now - 1000 }).kind,
    "clear",
  );
  ok("a countdown still running when a push is in flight is cleared, not fired again");
}

// ── 5 · THE POINTER LANDS AT EACH AGENT'S OWN LINE, END TO END ────────────────────────────────
// `resolveFor` being right is not the claim he asked about — the claim is that an agent on a LOWER
// setting meets the maintenance pointer EARLIER than everyone else, which only holds if the hook's
// `when` does its arithmetic on the DISTANCE and the distance is derived per agent. This drives the
// real hook engine with the real event shape rather than asserting on the settings object, because
// a copied threshold in a `when` clause would pass every test above this one and still fire the
// whole fleet at the same fill. Settings here are local to the test; no definition is read.
{
  const hooks = require("../electron/agents/hooks.cjs");
  const HOOK = "context-maintenance";
  const carried = hooks.list().some((h) => h.name === HOOK);
  if (!carried) {
    console.log(`  --  skipped: no "${HOOK}" hook on this machine (nothing to drive end to end)`);
  } else {
    // The usage event exactly as sessions.cjs builds it (autoCompactionFields): distances only.
    const reading = (settings, pct) => {
      const ev = { kind: "usage", pct, ctxPct: pct, snapshot: true,
        autoCompactSoftPct: settings.softPct, autoCompactHardPct: settings.hardPct };
      if (pct != null && settings.on) {
        ev.pctToAutoCompact = settings.softPct - pct;
        ev.pctToForcedCompact = settings.hardPct - pct;
      }
      return ev;
    };
    const fires = (settings, pct) =>
      hooks
        .fire(reading(settings, pct), {
          agentId: "smoke-compaction", projectCode: "smoke-compaction",
          carries: [HOOK], fired: new Map(), cleared: new Map(), turn: 1,
        })
        .some((h) => h.name === HOOK);

    const lower = compaction.resolveFor({ softPct: 50, hardPct: 60 });  // a work-manager-shaped agent
    const base = compaction.resolveFor({ softPct: 60, hardPct: 70 });   // everyone else

    assert.equal(fires(lower, 45), false, "below its own line, the agent on the lower setting is left alone");
    assert.equal(fires(lower, 50), true, "AT its own line it gets the pointer");
    assert.equal(fires(base, 50), false, "...and at that same fill, an agent on the default does NOT");
    assert.equal(fires(base, 60), true, "the default agent gets it at its own line, ten points later");
    ok("the maintenance pointer lands at each agent's OWN compaction line, not at one shared number");

    // AND IT CANNOT BE SATISFIED BY A DEAD STATE. The distances are OMITTED when auto-compaction is
    // off, because the matcher coerces null to 0 and a null distance would satisfy any `lte` —
    // firing the whole fleet's maintenance pass on a session that will never compact at all.
    const off = compaction.resolveFor({ on: false });
    assert.equal(reading(off, 95).pctToAutoCompact, undefined, "the distance is absent, never null");
    assert.equal(fires(off, 95), false, "so a session with auto-compaction off never gets the pointer");
    ok("auto-compaction off omits the distance, and an absent field matches nothing");
  }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 5 · THE GATE MUST BE ABLE TO FIRE THE PASS IT HOLDS FOR
//
// His directive 2026-12-14: *"if that showing context maintenance is needed, then that event should
// be able to be fired… they should be getting the event."* Two things were wrong and they are
// different bugs.
//
// (a) THE DEADLOCK. The hold held in `maybeCompact` and a SEPARATE hook on `usage` did the asking,
//     and the two shared no condition. `3-per-rise` is rate family `edge`; `rateAllows` lets through
//     `count < n`; `fire()` re-arms only on the FALLING edge. So the hook spent three fires on three
//     consecutive readings of ONE crossing, the pass never closed, the gate held, fill never fell,
//     nothing re-armed, and the gate waited forever for a pass nothing could ask for. The fix is to
//     keep EMITTING the hold — once per reason in the LOG, every reading on the WIRE — so the rate
//     decision lives on the hook, where `cooldown:` is a clock and cannot be starved by its effect.
//
// (b) THE EVENT WAS UNWRITABLE. `compaction.hold` was emitted and reached `hooks.fire` from the day
//     it existed, and was never DECLARED — so `hooks.isEvent` refused it at the writing door. A
//     moment that fires and that nobody can write a hook against.
{
  const hooks = require("../electron/agents/hooks.cjs");

  // (b) first, because it is the cheap one and it is the half he named explicitly.
  assert.equal(hooks.isEvent("compaction.hold"), true, "the hold is a writable event now");
  const decl = hooks.EVENTS.find((e) => e.name === "compaction.hold");
  assert.ok(decl, "and it is in the catalog, so hooksList prints it");
  for (const f of ["reason", "pct", "softPct", "hardPct"])
    assert.ok(decl.fields.includes(f), `the declaration names \`${f}\`, so a \`when\` can match on it`);
  assert.ok(decl.values.reason.includes("pass-not-started"), "and the reasons are enumerated for the form");
  ok("compaction.hold is DECLARED — the event that was always firing can finally be written against");

  // (a) THE REGRESSION ITSELF. Three readings of one hold: the log says it once, the wire says it
  // three times. If a future change collapses the emit back onto the log's once-per-reason latch,
  // this fails — and the deadlock is back, because a hook cannot meet a state nobody is asserting.
  const before = (lifeLog().match(/compaction held at 65%: snoozed/g) || []).length;
  // A snooze is the cheapest hold to stand up — it needs no carried hook, and the thing under test is
  // the EMIT cadence, which is the same for every reason. The window must be in the real future:
  // `maybeCompact` reads Date.now(), so a literal like 9e9 is 1970 and snoozes nothing.
  const held = fakeSession({ compactionCtl: { softAt: 0, snoozeUntil: Date.now() + 600000, countdown: null, timer: null, firedAt: 0 } });
  sessions.maybeCompact(held, 65);
  sessions.maybeCompact(held, 65);
  sessions.maybeCompact(held, 65);
  const holds = held.emitted.filter((e) => e.kind === "compaction.hold" && e.reason === "snoozed");
  assert.equal(holds.length, 3, "the hold is emitted on EVERY reading — the ask and the hold are one act");
  const after = (lifeLog().match(/compaction held at 65%: snoozed/g) || []).length;
  assert.equal(after - before, 1, "...while the LOG still says it once, because a narration repeats nothing");
  assert.equal(holds[0].pct, 65, "and each one carries the reading it was decided on");
  ok("the hold emits every reading and logs once — the rate decision moved onto the hook");
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 6 · NEVER-STARTED IS NOT IN-PROGRESS
//
// Both are `doneAt < softAt`, so for a long time both rendered as "waiting on context maintenance" —
// a session HALFWAY THROUGH the pass looked identical to one that had never been asked, and they
// want opposite actions. `passState` is the word behind `passReady`'s boolean; `open` is the caller's
// answer to "is a run with this source open right now", which is the fact the gate never had.
{
  assert.equal(compaction.passState({ src: "", doneAt: 0, softAt: 0 }), "", "no source bound — nothing is being waited on");
  assert.equal(compaction.passState({ src: "skill:x", doneAt: 2000, softAt: 1000 }), "done", "closed after the crossing");
  assert.equal(compaction.passState({ src: "skill:x", doneAt: 500, softAt: 1000 }), "never", "closed BEFORE the crossing is not this cycle's pass");
  assert.equal(compaction.passState({ src: "skill:x", doneAt: 0, softAt: 1000, open: true }), "running", "a run is open and unfinished — leave it alone");
  assert.equal(compaction.passState({ src: "skill:x", doneAt: 0, softAt: 1000, open: false }), "never", "nothing open and nothing closed — ASK");
  // `done` wins over `open`: a pass that closed since the crossing clears the gate even if the agent
  // has since reopened a run under the same source. The gate asks "was it done", not "is it busy".
  assert.equal(compaction.passState({ src: "skill:x", doneAt: 2000, softAt: 1000, open: true }), "done", "closed-since-crossing beats a reopened run");
  ok("passState names WHICH hold — open, done, running, never");

  const S5 = compaction.normalizeSettings({ on: true, softPct: 60, hardPct: 85, countdownSec: 10, snoozeSec: 60 });
  assert.equal(compaction.evaluate({ pct: 65, settings: S5, passReady: false, passState: "never" }).reason, "pass-not-started");
  assert.equal(compaction.evaluate({ pct: 65, settings: S5, passReady: false, passState: "running" }).reason, "pass-running");
  // THE LEGACY WORD SURVIVES UNTOUCHED, which is what makes this additive: a caller that supplies no
  // `passState` gets exactly the reason it got before, byte for byte.
  assert.equal(compaction.evaluate({ pct: 65, settings: S5, passReady: false }).reason, "pass-not-done");
  // And the parameter cannot invent a hold — ready is ready, whatever the word says.
  assert.equal(compaction.evaluate({ pct: 65, settings: S5, passReady: true, passState: "never" }).kind, "start-soft");
  ok("the two maintenance holds carry different reasons, and the old one is unchanged");
}

try { fs.unlinkSync(TMP); } catch {}
try { fs.rmSync(LOGS, { recursive: true, force: true }); } catch {}
console.log(`\n${n} assertions, all green — auto-compaction, the release valve`);


// ── 5 · A PUSH NOBODY ANSWERS RE-ARMS THE VALVE, ON A TIMER ────────────────────────────────────
// THE BUG THIS PINS: evaluate()'s IN_FLIGHT_MS check only runs from maybeCompact, and maybeCompact
// only runs on a `usage` reading. A swallowed push starts no turn, so no reading ever arrives, so
// the backstop written for a push-that-never-lands could not execute in the one case it existed
// for. systemview-test, 2026-12-15: fired 20:19:50, "compacting" 20:19:51, then 22.5 HOURS of log
// silence until he compacted by hand. Nothing in the process could unlatch it.
{
  const quiet = fakeSession();
  sessions.fireCompaction(quiet);
  assert.equal(quiet.pushed.length, 1, "idle: the first /compact goes out");
  assert.ok(quiet.compactionCtl.firedAt > 0, "and the valve is held while it is outstanding");
  ok("a push goes out and the valve holds while it is in flight");

  // Nobody answers — no compaction.after, so firedAt is never cleared. Before the watchdog this is
  // where the session stayed until a human typed.
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(quiet.pushed.length, 2, "the unanswered push is retried rather than latching");
  ok("an unanswered /compact is retried on the timer, not left latched");

  await new Promise((r) => setTimeout(r, 900));
  assert.equal(quiet.pushed.length, 3, "a second retry, and that is the budget");
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(quiet.pushed.length, 3, "it stands down rather than spinning on a broken queue");
  assert.equal(quiet.compactionCtl.firedAt, 0, "and the valve is left ARMABLE, never latched");
  ok("it retries twice, then stands down leaving the valve armable — never a spin, never a latch");

  // The receipt stops it dead: compaction.after clears the debt, so no retry is owed.
  const answered = fakeSession();
  sessions.fireCompaction(answered);
  assert.equal(answered.pushed.length, 1);
  answered.compactionCtl.firedAt = 0; // what the compaction.after branch does
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(answered.pushed.length, 1, "a push that landed is never retried");
  ok("a push the SDK confirmed is never retried — the receipt wins over the timer");
}
