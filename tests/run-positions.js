// G-159 — A RUN IS BORN AND CLOSED AT A POSITION.
//
// The owner read his chart and found a one-minute-old skill run drawn as a 25-point bar footed at
// the empty window, for an agent standing at 55%. The measurement existed (G-157's per-message
// window file) and the run record kept it at neither of the two moments the bar's geometry needs:
// the OPEN ("you're lined up with now when you first start") and the CLOSE ("the bar was supposed
// to be the length when the run was closed"). This suite presses the stamps through writeRun —
// raw tokens/window, derived by the reader, absent when nothing was measured, written once.

import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "run-positions-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(SCRATCH, "context");
process.env.AUTOBOT_WORKLISTS_DIR = path.join(SCRATCH, "worklists");
process.env.AUTOBOT_DOCUMENTS = path.join(SCRATCH, "documents.json");
process.env.AUTOBOT_AGENT_DEFS_DIR = path.join(SCRATCH, "agents");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_AGENT_DEFS_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const worklist = require("../electron/agents/worklist.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

const SESSION = "session:scratch:aaaa";
const windowFile = path.join(process.env.AUTOBOT_AGENT_DEFS_DIR, "scratch.window.json");
const setWindow = (tokens, window, at = Date.now()) =>
  fs.writeFileSync(windowFile, JSON.stringify({ tokens, window, at, pct: Math.round((tokens / window) * 100) }));
const rowOf = (id) => worklist.all().find((r) => r.owner === `run:${id}`);

// ── the OPEN is stamped at birth, raw, once ─────────────────────────────────────────────────────
{
  setWindow(110_000, 200_000);
  worklist.writeRun("r-born", SESSION, [{ text: "step", state: "active" }], "skill:born-mid-window");
  const row = rowOf("r-born");
  assert.ok(row.openPos, "the birth carries its position");
  assert.strictEqual(row.openPos.tokens, 110_000, "RAW tokens — the reader derives the fraction");
  assert.strictEqual(row.openPos.window, 200_000);
  assert.strictEqual(row.closePos, null, "an open run has no close position — null, never a guess");
  ok("a run is born at the window position of that moment, stored raw");

  // The window moves; the run is written again — the foot must NOT drift.
  setWindow(150_000, 200_000);
  worklist.writeRun("r-born", SESSION, [{ text: "step", state: "active" }, { text: "more", state: "pending" }], "skill:born-mid-window");
  assert.strictEqual(rowOf("r-born").openPos.tokens, 110_000, "the open stamp is written ONCE — a re-set never replants the foot");
  ok("the open stamp never drifts — later writes leave it alone");
}

// ── the CLOSE is stamped at the allDone flip, once ──────────────────────────────────────────────
{
  setWindow(160_000, 200_000);
  worklist.writeRun("r-born", SESSION, [{ text: "step", state: "done" }, { text: "more", state: "done" }], "skill:born-mid-window");
  const row = rowOf("r-born");
  assert.ok(row.closePos, "the close carries its position");
  assert.strictEqual(row.closePos.tokens, 160_000, "the length at the close is the close's own measurement");
  // A later write (reopening would reset items, but even a redundant all-done write) keeps the first close.
  setWindow(190_000, 200_000);
  worklist.writeRun("r-born", SESSION, [{ text: "step", state: "done" }, { text: "more", state: "done" }], "skill:born-mid-window");
  assert.strictEqual(rowOf("r-born").closePos.tokens, 160_000, "the close stamp is written once — the bar keeps the length it had when it closed");
  ok("a closed run keeps the position it closed at");
}

// ── ABSENT IS NOT ZERO — no file, no stamp ──────────────────────────────────────────────────────
{
  fs.rmSync(windowFile, { force: true });
  worklist.writeRun("r-unmeasured", SESSION, [{ text: "step", state: "active" }], "skill:nobody-measures-me");
  const row = rowOf("r-unmeasured");
  assert.strictEqual(row.openPos, null, "no measurement, no stamp — a reader draws UNPLACED, never a birth at the empty window");
  ok("absent is not zero — an unmeasured agent's run carries no stamp");
}

// ── a torn or windowless file stamps nothing ────────────────────────────────────────────────────
{
  fs.writeFileSync(windowFile, "{\"tokens\": 5");
  worklist.writeRun("r-torn", SESSION, [{ text: "step", state: "active" }], "skill:torn-file");
  assert.strictEqual(rowOf("r-torn").openPos, null, "a torn file is an absence, not a reading");
  fs.writeFileSync(windowFile, JSON.stringify({ tokens: 50_000, window: 0, at: Date.now() }));
  worklist.writeRun("r-nowin", SESSION, [{ text: "step", state: "active" }], "skill:windowless");
  assert.strictEqual(rowOf("r-nowin").openPos, null, "a windowless reading cannot place a fraction");
  ok("torn and windowless readings stamp nothing");
}

// ── zero tokens is a REAL reading — the very start of the window ────────────────────────────────
{
  setWindow(0, 200_000);
  worklist.writeRun("r-fresh", SESSION, [{ text: "step", state: "active" }], "skill:born-at-zero");
  const row = rowOf("r-fresh");
  assert.ok(row.openPos, "zero tokens is a measurement, not an absence");
  assert.strictEqual(row.openPos.tokens, 0, "nobody's bar starts at zero unless it was born there — this one was");
  ok("a run born at the empty window says so with a real zero, not a null");
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log(`run-positions: ${n} checks green`);
process.exit(0);
