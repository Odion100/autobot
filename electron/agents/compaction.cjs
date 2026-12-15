"use strict";

// AUTO-COMPACTION — the release valve.
//
// HOW IT USED TO WORK, and why that was not enough: the usage hook fired the maintenance pass at a
// threshold, and the agent then OFFERED a compaction and waited for a press. Right when the human
// is here, wrong when he is not — an unattended session stalls at the offer forever.
//
// SO IT NO LONGER WAITS: compaction proceeds on its own once the pass is done — a visible
// countdown the human (or the agent) can stop, and a hard ceiling that forces it no matter
// what. It is an emergency release valve: it accepts losing the conversation tail because the
// durable state — worklist, whiteboard, store, documents — survives a compaction by construction.
//
// Two thresholds. SOFT: the maintenance pass fires (it already does), and when its run finishes the
// countdown arms, stoppable. HARD: the valve — the countdown still shows but cannot be stopped.
// Stopping defers TOWARD the hard line, never past it, which is what makes "force at some point"
// true instead of hopeful.
//
// THE PASS-GATE IS AGNOSTIC. This module never learns the word "context-maintenance". The hook on
// the `usage` event already points at a procedure (`do: skill:…`); that pointer opens a run; the
// gate is "did the run that hook asked for go all-done". The caller resolves the hook's `do` and
// hands us `passReady` — repoint the hook and the gate follows it, no code here changes. With no
// usage hook carried, nothing is bound and the soft countdown arms immediately; the hard valve
// never consults the gate at all.
//
// This half is PURE and settings. The timer and the `/compact` push live in sessions.cjs, because
// the clock and the input queue are the session's — the same split nudge.cjs keeps.

const fs = require("fs");
const os = require("os");
const path = require("path");

const FILE = () =>
  process.env.AUTOBOT_COMPACTION_FILE || path.join(os.homedir(), ".autobot", "compaction.json");

// DEFAULTS THAT WORK WITH NO FILE. The numbers are his and arbitrary — the point is they live in
// settings, not baked in. soft 60 · hard 85 · countdown 15s · snooze 70s ("D4 = 70").
const DEFAULTS = Object.freeze({
  on: true,
  softPct: 60,
  hardPct: 85,
  countdownSec: 15,
  snoozeSec: 70,
  // HOW EARLY THE NOTICE SHOWS, in points before the soft line. His ask 2026-12-14: *"maybe I can
  // control when it shows."* It was a literal `10` in the window — my policy wearing a setting's
  // clothes, in the one surface whose whole job is to tell him the truth about this.
  //
  // ONE NUMBER COVERS THE WHOLE RANGE, including both ends: 0 shows the bar only once compaction is
  // actually due, and a number at or past the soft line shows it from the moment there is a reading.
  // So "different options for when it pops up" is this, rather than a list of named modes nobody can
  // compose.
  noticeFromPct: 10,
});

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};

// JUNK IS IGNORED FIELD BY FIELD, never by throwing the file away — the same rule nudge.cjs keeps.
function normalizeSettings(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const softPct = clampInt(r.softPct, 1, 100, DEFAULTS.softPct);
  // THE HARD CEILING CAN NEVER SIT BELOW SOFT — a hard under soft would fire the uncancellable valve
  // before the stoppable countdown ever armed, which is the one configuration that defeats the whole
  // design. So it is floored at soft rather than at 1.
  const hardPct = clampInt(r.hardPct, softPct, 100, Math.max(softPct, DEFAULTS.hardPct));
  return {
    on: typeof r.on === "boolean" ? r.on : DEFAULTS.on,
    softPct,
    hardPct,
    // A floor of 1s, not 0: a zero-second countdown is a compaction with no chance to stop it, which
    // is the hard valve wearing the soft path's clothes.
    countdownSec: clampInt(r.countdownSec, 1, 600, DEFAULTS.countdownSec),
    // 0 is legitimate and means "stop does not defer, it just cancels this one countdown".
    snoozeSec: clampInt(r.snoozeSec, 0, 24 * 3600, DEFAULTS.snoozeSec),
    // 0 IS LEGITIMATE HERE TOO and means "only tell me when it is actually due". Capped at 100 so
    // "always show it" is sayable rather than needing a magic flag.
    noticeFromPct: clampInt(r.noticeFromPct, 0, 100, DEFAULTS.noticeFromPct),
  };
}

function readSettings() {
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(FILE(), "utf8")));
  } catch {
    return normalizeSettings(null);
  }
}

function writeSettings(patch = {}) {
  const next = normalizeSettings({ ...readSettings(), ...(patch && typeof patch === "object" ? patch : {}) });
  const f = FILE();
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `${JSON.stringify(next, null, 2)}\n`);
  } catch (e) {
    return { ok: false, error: (e && e.message) || "could not write the compaction settings", settings: next };
  }
  return { ok: true, settings: next };
}

// THE PURE DECISION. Given the fill, the clock, and the three facts the session tracks, say what the
// controller should do — never touch state, never emit. The caller owns the timer this returns a
// verdict about.
//
//   pct         — context fill %, or null when unknown (no reading yet)
//   now         — ms
//   settings    — a normalized settings object
//   countdown   — the live countdown {hard} or null
//   snoozeUntil — ms a stop deferred to, or 0
//   passReady   — is the maintenance pass's run done since soft was crossed (caller resolves it)
//
// Verdicts: "start-soft" (arm a stoppable countdown) · "start-hard" (arm the forced valve) ·
// "hold" (conditions not yet met — snoozed, or pass not done) · "clear" (drop a countdown that no
// longer applies, e.g. fill fell back under soft) · "none" (leave everything as it is).
// HOW LONG A PUSHED `/compact` IS ALLOWED TO BE IN FLIGHT before the valve stops waiting on it. A
// BACKSTOP, never the mechanism: `compaction.after` clears the flag the moment the real thing lands,
// so this only matters when the push was dropped or the turn never yielded — and then the valve must
// come back rather than stay disarmed forever by one lost message.
const IN_FLIGHT_MS = 120000;

function evaluate({ pct, now = 0, settings, countdown = null, snoozeUntil = 0, passReady = false, passState = "", firedAt = 0, pendingPush = false } = {}) {
  const s = normalizeSettings(settings);
  if (!s.on || pct == null) return { kind: countdown ? "clear" : "none", reason: pct == null ? "no-reading" : "off" };

  // A COMPACTION ALREADY IN FLIGHT HOLDS EVERYTHING, THE VALVE INCLUDED — and this is the one
  // condition the valve may be held by, because it is not a question about whether a compaction is
  // WARRANTED. It is already happening.
  //
  // `fireCompaction` pushes a bare `/compact` onto the input queue, which compacts AT THE YIELD. Every
  // usage reading between the push and the yield still carries the OLD, high pct — so `softAt` was
  // re-stamped, this function saw `pct >= hardPct` again, and it armed and fired for the SAME
  // crossing. A second push does not make the first more likely to land; it queues a second
  // compaction, and the worst case is one landing on the fresh summary the first just produced,
  // destroying the reasoning compaction exists to preserve.
  //
  // MEASURED 2026-12-14 over the whole of agents.log: 40 double-fires out of 168 fires — 24% — and
  // they arrive in STORMS rather than pairs, which is what says feedback loop rather than race.
  // buAPI fired THIRTEEN times in five minutes on 2026-12-06; BUApp's pair today was the hard valve
  // firing twice 19 seconds apart. `ctl.firedAt` already recorded the moment and was declared with a
  // comment naming this exact purpose — written in one place, read in none. This reads it.
  // AND THE TWO OUTSTANDING STATES ARE NOT THE SAME SENTENCE. `compacting` means a `/compact` is on
  // the queue and about to be taken. `queued` means the session was MID-TURN when the valve fired, so
  // the push is being held for the turn boundary — because a push onto a busy queue is discarded, not
  // deferred (sessions.cjs fireCompaction, measured on BUApp 2026-12-14). Both hold the valve for the
  // same reason and for the same 120s backstop; they are told apart because he watched a window say
  // "compacting…" for three minutes about a compaction that had been thrown away, and the only honest
  // thing it could have said was that it was waiting for the turn to end.
  if (firedAt && now - firedAt < IN_FLIGHT_MS)
    return { kind: countdown ? "clear" : "hold", reason: pendingPush ? "queued" : "compacting" };

  // HARD FIRST, and it ignores snooze and the gate entirely — that is what makes it the valve. If a
  // soft countdown is already ticking when fill reaches hard, it is replaced by the forced one so
  // its stop button disappears mid-count; a hard countdown already running is left alone.
  if (pct >= s.hardPct) {
    if (countdown && countdown.hard) return { kind: "none", reason: "hard-running" };
    return { kind: "start-hard", reason: "ceiling" };
  }

  if (pct >= s.softPct) {
    if (countdown) return { kind: "none", reason: "running" };
    if (snoozeUntil && now < snoozeUntil) return { kind: "hold", reason: "snoozed" };
    // NEVER-STARTED AND IN-PROGRESS ARE NOT THE SAME HOLD, and they want opposite actions. Both are
    // `doneAt < softAt`, so for a long time both rendered as "waiting on context maintenance" — a
    // session that had never been asked looked identical to one halfway through the pass. The first
    // needs the pointer; the second needs to be left alone to finish.
    //
    // `passState` is the CALLER'S reading, because only the caller can see whether a run is open.
    // Absent, the reason stays `pass-not-done` byte-for-byte — this is additive, so nothing that
    // already evaluates to a verdict changes its wording by this parameter existing.
    if (!passReady)
      return {
        kind: "hold",
        reason: passState === "running" ? "pass-running" : passState === "never" ? "pass-not-started" : "pass-not-done",
      };
    return { kind: "start-soft", reason: "pass-done" };
  }

  // Below soft — nothing is owed, and any countdown left from a higher reading is stale.
  return { kind: countdown ? "clear" : "none", reason: "below-soft" };
}

// THE GATE MATH, pure and on its own so it can be checked without a session. No source bound →
// open, because the pass is a courtesy of the soft path and never a block. Otherwise the pass's run
// must have finished AFTER fill crossed soft — a run that finished on the PREVIOUS cycle does not
// clear this one. The caller resolves `src` from the usage hook's `do`; this never names a skill.
function passReady({ src = "", doneAt = 0, softAt = 0 } = {}) {
  if (!src) return true;
  return !!(doneAt && softAt && doneAt >= softAt);
}

// PER-AGENT RESOLUTION (his ask 2026-12-12: "auto-compaction as a per-agent setting with a
// default"). The global file stays the default; an agent definition's `compaction` object is a
// PARTIAL override — any subset of {on, softPct, hardPct, countdownSec, snoozeSec} — merged on
// top and re-clamped, so a def can never express hard<soft or a zero-second valve either.
function resolveFor(override) {
  const base = readSettings();
  if (!override || typeof override !== "object") return base;
  return normalizeSettings({ ...base, ...override });
}

// WHICH HOLD IS IT — the word behind passReady's boolean, pure and separate so it can be checked
// without a session. `open` is the caller's answer to "is a run with this source open right now",
// which is the one fact passReady never had and the reason the two states were indistinguishable.
//
//   ""        — no source bound; the gate is open and nothing is being waited on
//   "done"    — the pass closed since fill crossed soft
//   "running" — a run with this source is OPEN and unfinished: leave it alone, do not re-ask
//   "never"   — nothing has ever opened it, or the last one closed BEFORE the crossing: ask
function passState({ src = "", doneAt = 0, softAt = 0, open = false } = {}) {
  if (!src) return "";
  if (doneAt && softAt && doneAt >= softAt) return "done";
  return open ? "running" : "never";
}

module.exports = { DEFAULTS, FILE, IN_FLIGHT_MS, normalizeSettings, readSettings, writeSettings, resolveFor, evaluate, passReady, passState };
