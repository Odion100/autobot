// THE BAND AND THE ASK AT THE HANDBACK — RFC-102 §§4-5.
//
// §4's argument is the one thing this suite exists to hold: A THRESHOLD CENSORS ITS OWN SAMPLING.
// Ask only at or above N and every later observation is at or above N, so the number ratchets up and
// never comes back. The band is the sampling region, and the three zones follow from that — silent
// below (an errand, free by MEASUREMENT rather than by rule), asking inside (the only place an answer
// carries information), nudging without asking above (the answer is known).
//
// Run: npm run smoke:run-ask-band
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-run-ask-band-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
process.env.AUTOBOT_RUN_ASKS = path.join(scratch, "run-asks.json");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });

const asks = require("../electron/agents/runAsks.cjs");
const nudge = require("../electron/agents/nudge.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const ok = (m) => console.log("  ok ", m);

const CFG = { on: true, idleMin: 20, cooldownMin: 30, giveUpAfter: 3, ctxCeilingPct: 65, sources: ["skill:", "assignment:"], keepHours: 12 };
const SESSION = "session:bandslot:1";

// ── 1 · NO POPULATION, NO BAND — and the safe direction is to ask NOTHING ───────────────────────
{
  const b = asks.bandOf("bandslot");
  assert.equal(b.line, null, "an agent with no closed costed runs has no line");
  assert.equal(b.low, null, "…and therefore no band");
  assert.equal(asks.zoneOf(7, b), null, "…and no zone — 'nothing is known' is not the same as 'below'");
  assert.equal(nudge.pickRunAsk({ slot: "bandslot", band: b, saw: { files: 7 }, quietMin: 99, settings: CFG }), null,
    "so nothing is asked: §3's population has to accumulate before anything is derived off it");
  ok("no population → no band → no ask, which is the safe direction and not a bug");
}

// ── 2 · THE POPULATION IS REAL CLOSED RUNS, and the line is read off their recorded cost ────────
// Sizes 1,2,3,4,5,10,20 → 20th percentile nearest-rank = the 2nd of 7 = 2.
const sizes = [1, 2, 3, 4, 5, 10, 20];
sizes.forEach((files, i) => {
  const id = `band-${i}`;
  worklist.writeRun(id, SESSION, [{ text: "a", state: "active" }], "skill:x");
  worklist.writeRun(id, SESSION, [{ text: "a", state: "done" }], "skill:x");
  // the cost §2 stamps — written here through a direct patch so this suite tests the BAND, not git
  const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`);
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  j.cost = { at: Date.now(), files, commits: 1, turns: 3, ms: 1000 };
  fs.writeFileSync(f, JSON.stringify(j, null, 2));
});
{
  const b = asks.bandOf("bandslot");
  assert.equal(b.population, 7, "every closed run carrying a cost is in the population");
  assert.equal(b.line, 2, "the line is the 20th percentile of the BOTTOM of it, nearest-rank");
  assert.equal(b.half, 2, "the band opens at ±2 files with no answers in yet");
  assert.deepEqual([b.low, b.high], [1, 4], "…so the sampling region is 1–4 files, never reaching down to 0");
  ok("the line is derived off the population's bottom, and the band opens around it");
}

// ── 2.5 · WHOSE RUN SUPPRESSES IT — and the consequence here is a SILENCE, not a misfire ───────
//
// The sibling defect to `pickSkillReload`'s, with the polarity reversed: a live run turns this ask
// OFF, so an unfiltered `worklist.all()` on a shared box meant any other agent's single open sourced
// run silenced this question for everybody. No symptom to report — the ask names no run in its text,
// so there was never anything on screen to notice. Found 2026-12-28 while fixing the misroute buAPI
// reported, by reading the suppression line rather than the parameter list.
{
  const band = asks.bandOf("bandslot");
  const ask = (runs) => nudge.pickRunAsk({ slot: "bandslot", session: SESSION, runs, band, saw: { files: 7, commits: 1, turns: 4 }, quietMin: 99, settings: CFG });
  const foreign = { source: "assignment:theirs", session: "session:otherslot:1", done: 1, total: 4 };
  const mine = { source: "assignment:mine", session: SESSION, done: 1, total: 4 };
  assert.ok(ask([foreign]), "ANOTHER AGENT'S open run must not silence this agent's ask — the suppression is about work THIS agent has in flight");
  assert.equal(ask([mine]), null, "…and this agent's own open run still suppresses it, which is the rule the filter must not break");
  assert.equal(ask([foreign, mine]), null, "a foreign run beside a real one does not rescue the ask — mine is what decides");
  ok("the suppression reads THIS agent's runs only — a foreign run neither silences the ask nor stops a real run from silencing it");
}

// ── 3 · THE THREE ZONES, and each one's behaviour ──────────────────────────────────────────────
{
  const band = asks.bandOf("bandslot"); // line 2, band 0–4
  const pick = (files, extra = {}) => nudge.pickRunAsk({ slot: "bandslot", band, saw: { files, commits: 1, turns: 4 }, quietMin: 99, settings: CFG, ...extra });
  assert.equal(asks.zoneOf(9, band), "above");
  assert.equal(asks.zoneOf(3, band), "inside");
  // THE SILENT ZONE, which this suite did not test and the WIRE DOOR caught: the floor was 0, so at
  // a line of 2 with a half-width of 2 nothing was below the band and a turn that changed NO files
  // was asked about. Two rungs is why it was found — this suite was green through the whole defect.
  assert.equal(asks.zoneOf(0, band), "below", "a turn that changed no files is BELOW the band — not work, so nothing to ask about");
  assert.equal(pick(0), null, "…and is silent, which is §4's 'free by measurement rather than by rule'");

  const above = pick(9);
  assert.equal(above.kind, "nudge", "ABOVE the band: nudged, and NOT asked — the answer is already known");
  assert.ok(!/DID YOU FORGET/.test(above.text), "…so it carries no question to spend a turn on");
  assert.ok(/not a question/.test(above.text), "…and says why it is not asking");

  const inside = pick(3);
  assert.equal(inside.kind, "ask", "INSIDE the band: asked — the only place an answer carries information");
  assert.ok(/DID YOU FORGET/.test(inside.text), "…and it is a real question");
  assert.ok(/neither is a telling-off/.test(inside.text), "…which says both answers are useful, because the weakest witness is the one answering");
  ok("the three zones behave as §4's table says, and only the middle one asks");
}

// ── 4 · IT SHOWS WHAT IT SAW — turns, files, commits; never a drafted list ──────────────────────
{
  const band = asks.bandOf("bandslot");
  const a = nudge.pickRunAsk({ slot: "bandslot", band, saw: { files: 3, commits: 2, turns: 6 }, quietMin: 99, settings: CFG });
  assert.ok(/6 turns/.test(a.text) && /3 files/.test(a.text) && /2 commits/.test(a.text), "the evidence it is reacting to is named");
  assert.ok(/2 files/.test(nudge.pickRunAsk({ slot: "bandslot", band, saw: { files: 2, commits: 1, turns: 1 }, quietMin: 99, settings: CFG }).text), "…pluralised honestly");
  assert.ok(/1 commit[^s]/.test(nudge.pickRunAsk({ slot: "bandslot", band, saw: { files: 2, commits: 1, turns: 1 }, quietMin: 99, settings: CFG }).text), "…including the singular");
  assert.ok(!/- \[ \]|worklist set.*step one/.test(a.text), "and it does NOT draft the list: items are INTENT and all this can see is which files moved");
  assert.ok(/derived from 7 closed runs/.test(a.text) && /20th/.test(a.text), "the line arrives WITH the population and percentile it came off — a derived number nobody can ask for is indistinguishable from a stored one");
  ok("the ask names the turns, files and commits it saw, and carries the line's provenance");
}

// ── 5 · THE BOUNDS ALREADY ON A NUDGE — the same three, not a second temperament ────────────────
{
  const band = asks.bandOf("bandslot");
  const base = { slot: "bandslot", band, saw: { files: 3, commits: 1, turns: 4 }, settings: CFG };
  assert.equal(nudge.pickRunAsk({ ...base, quietMin: 5 }), null, "inside the idle window: not asked");
  assert.equal(nudge.pickRunAsk({ ...base, quietMin: 99, ctxPct: 90 }), null, "past the context ceiling: not asked");
  assert.equal(nudge.pickRunAsk({ ...base, quietMin: 99, now: 100000, lastAskAt: 100000 - 60000 }), null, "inside the cooldown: not asked");
  assert.ok(nudge.pickRunAsk({ ...base, quietMin: 99, now: 100000, lastAskAt: 100000 - 40 * 60000 }), "…and past it, asked again");
  assert.equal(nudge.pickRunAsk({ ...base, quietMin: 99, settings: { ...CFG, on: false } }), null, "chaser off: not asked");
  ok("the ask obeys the idle window, the ceiling and the cooldown — the bounds every other nudge obeys");
}

// ── 6 · NOT ASKED TWICE — an agent stopped mid-list already has its nudge ───────────────────────
{
  const band = asks.bandOf("bandslot");
  const base = { slot: "bandslot", band, saw: { files: 3, commits: 1, turns: 4 }, quietMin: 99, settings: CFG, session: SESSION };
  const openRun = { source: "skill:something", session: SESSION, done: 1, total: 3 };
  assert.equal(nudge.pickRunAsk({ ...base, runs: [openRun] }), null, "a live run suppresses the ask — the stalled-run nudge covers that silence");
  const finished = { source: "skill:done", session: SESSION, done: 3, total: 3 };
  assert.ok(nudge.pickRunAsk({ ...base, runs: [finished] }), "a CLOSED run does not suppress it");
  // THE SLICE-4 DISCRIMINATION, and reading it the other way would silence this ask almost everywhere:
  // 78% of the real population is declared-abandoned, and those runs are still OPEN to the chaser.
  const declared = { source: "skill:dead", session: SESSION, done: 1, total: 3, status: { text: "abandoned — blocked" }, attachments: [{ kind: "report", ref: "why" }] };
  assert.ok(nudge.pickRunAsk({ ...base, runs: [declared] }), "a DECLARED-ABANDONED run is not work in flight, so it must not suppress the ask");
  ok("an agent stopped mid-run is not asked twice — and an ended one does not silence it forever");
}

// ── 7 · THE BAND SELF-NARROWS AS ANSWERS ACCUMULATE, with nobody switching anything off ─────────
{
  const before = asks.bandOf("bandslot");
  assert.equal(before.half, 2, "it opens at ±2");
  // five SETTLED answers — the narrowing clock
  for (let i = 0; i < 5; i++) {
    const row = asks.ask({ session: SESSION, slot: "bandslot", saw: { files: 3 }, line: { line: 2 }, id: `narrow-${i}` });
    asks.answer(row.id || `narrow-${i}`, { text: "it was an errand" });
    asks.settle({ slot: "bandslot", now: Date.now() + asks.SILENCE_AFTER_MS + 1000 });
  }
  const after = asks.bandOf("bandslot");
  assert.ok(after.settled >= 5, "five answers are settled");
  assert.equal(after.half, 1, "…and the band has narrowed by one file, nobody having switched anything off");
  assert.deepEqual([after.low, after.high], [1, 3], "…so it samples a smaller region than it did at the start");
  assert.equal(asks.zoneOf(0, after), "below", "and the silent zone survives every narrowing");
  assert.equal(asks.zoneOf(4, after), "above", "work that was INSIDE the opening band is now above the narrowed one — the asking concentrates");
  ok("the band narrows as answers accumulate, so the asking reduces on its own");
}

// ── 8 · AND THE NARROWING COUNTS ANSWERS, NOT ASKS — silence must not quiet the asking ──────────
{
  const q = asks.bandOf("bandslot").half;
  for (let i = 0; i < 20; i++) asks.ask({ session: SESSION, slot: "bandslot", saw: { files: 3 }, line: { line: 2 }, id: `silent-${i}` });
  assert.equal(asks.bandOf("bandslot").half, q, "twenty UNANSWERED asks do not narrow it by a single file");
  ok("an unanswered ask teaches nothing — counting it would quiet the asking precisely because nobody replied");
}

console.log("\nRFC-102 §§4-5 — the band, the three zones, the ask at the handback, and the narrowing that counts answers");
