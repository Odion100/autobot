// RAISE, DROP, FLOOR — RFC-102 §7, and the one thing it exists to prevent.
//
// A REPUTATION OTHERWISE SPIRALS: the agent never caught is asked less, so is caught less, so is
// asked even less. §7's answer is the DROUGHT — a long quiet stretch is itself the trigger to look
// again, so TRUST DECAYS RATHER THAN COMPOUNDS. That is the assertion this suite is really for; the
// raise and the floor are the two bounds around it.
//
// DERIVED, NEVER STORED. §3's rule forbids keeping a mutable line, so the feedback derives the
// PERCENTILE from §6's own rows — same inputs, same answer, nothing kept between calls. Every check
// below drives it by writing ask rows, never by setting a number.
//
// Run: npm run smoke:run-ask-feedback
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-ask-feedback-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
process.env.AUTOBOT_RUN_ASKS = path.join(scratch, "run-asks.json");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });

const asks = require("../electron/agents/runAsks.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const ok = (m) => console.log("  ok ", m);
const DAY = 24 * 60 * 60 * 1000;
const T0 = 1700000000000;

// Rows written directly through the module's own writers, with explicit clocks — a feedback mechanism
// whose input is TIME cannot be tested against Date.now().
const askAt = (slot, at, id) => asks.ask({ session: `session:${slot}:1`, slot, saw: { files: 3 }, line: { line: 2 }, at, id });
const cleanAt = (slot, at, id) => { askAt(slot, at, id); asks.answer(id, { text: "an errand", at }); asks.settle({ slot, now: at + asks.SILENCE_AFTER_MS + 1 }); };
const catchAt = (slot, at, id) => { askAt(slot, at, id); asks.openedRun(id, { source: "skill:x", at }); };

// ── 1 · NOTHING RECORDED → the base percentile, untouched ───────────────────────────────────────
{
  const f = asks.feedbackOf("fresh", { now: T0 });
  assert.equal(f.percentile, worklist.LINE_PERCENTILE, "an agent never asked sits at the base");
  assert.equal(f.raise, 0);
  assert.equal(f.drop, 0);
  assert.equal(f.droughtMs, 0, "never asked is NOT a drought — nothing has been quiet");
  ok("no record → the base percentile, and no drought from an empty history");
}

// ── 2 · A CLEAN ANSWER RAISES IT — the question was wasted, so wait longer ───────────────────────
{
  const S = "raiser";
  cleanAt(S, T0, "r1");
  cleanAt(S, T0 + 1000, "r2");
  assert.equal(asks.feedbackOf(S, { now: T0 + 2000 }).raise, 0, "two cleans is not yet a step — one agent's word about its own errand is the weakest witness");
  cleanAt(S, T0 + 2000, "r3");
  const f = asks.feedbackOf(S, { now: T0 + 3000 });
  assert.equal(f.cleanStreak, 3, "three consecutive clean answers");
  assert.equal(f.raise, 5, "…raises the line by one step");
  assert.equal(f.percentile, worklist.LINE_PERCENTILE + 5, "…and the percentile moves with it");
  ok("a clean answer raises the line, but only a streak of them moves it");
}

// ── 3 · A CATCH ENDS THE STREAK — raising is about an UNBROKEN run of wasted questions ──────────
{
  const S = "breaker";
  cleanAt(S, T0, "b1"); cleanAt(S, T0 + 1000, "b2"); cleanAt(S, T0 + 2000, "b3");
  assert.equal(asks.feedbackOf(S, { now: T0 + 2500 }).raise, 5, "a streak had accumulated");
  catchAt(S, T0 + 3000, "b4");
  const f = asks.feedbackOf(S, { now: T0 + 4000 });
  assert.equal(f.cleanStreak, 0, "the catch ends the streak");
  assert.equal(f.raise, 0, "…and the raise with it — not a lifetime ratio one old catch could never recover from");
  ok("a catch ends the clean streak, so raising measures an unbroken run of wasted questions");
}

// ── 4 · SILENCE IS NOT AN ANSWER — it neither raises nor breaks ─────────────────────────────────
{
  const S = "silent";
  cleanAt(S, T0, "s1"); cleanAt(S, T0 + 1000, "s2");
  askAt(S, T0 + 2000, "s3");
  asks.settle({ slot: S, now: T0 + 2000 + asks.SILENCE_AFTER_MS + 1 }); // → unanswered
  cleanAt(S, T0 + 3000, "s4");
  const f = asks.feedbackOf(S, { now: T0 + 4000 });
  assert.equal(f.cleanStreak, 3, "the unanswered row counts for nothing and breaks nothing");
  ok("silence is not an answer — the same mistake the band's narrowing refuses to make");
}

// ── 5 · THE DROUGHT LOWERS IT — and this is the anti-spiral, §7's whole reason ──────────────────
{
  const S = "drought";
  catchAt(S, T0, "d1");
  assert.equal(asks.feedbackOf(S, { now: T0 + DAY }).drop, 0, "a day without a catch is not a drought");
  assert.equal(asks.feedbackOf(S, { now: T0 + 7 * DAY }).drop, 5, "a week is one step down");
  assert.equal(asks.feedbackOf(S, { now: T0 + 21 * DAY }).drop, 15, "three weeks is three");
  const f = asks.feedbackOf(S, { now: T0 + 21 * DAY });
  assert.equal(f.percentile, worklist.LINE_PERCENTILE - 15, "…and the line falls, so the agent is looked at again");
  ok("a long quiet stretch lowers the line by itself — trust decays rather than compounds");
}

// ── 6 · WITH NO CATCH EVER, the drought runs from the FIRST ASK ────────────────────────────────
{
  const S = "nevercaught";
  cleanAt(S, T0, "n1");
  const f = asks.feedbackOf(S, { now: T0 + 14 * DAY });
  assert.equal(f.lastCatchAt, null, "never caught");
  assert.equal(f.drop, 10, "…so the drought runs from the first ask, not from the epoch and not from now");
  ok("an agent asked and never caught has been quiet for exactly that long");
}

// ── 7 · THE SPIRAL IS CLOSED — clean answers cannot outrun the drought forever ──────────────────
// The failure §7 names: never caught → asked less → caught less → asked even less. Here an agent
// answers clean nine times (three steps up) and then goes quiet. The drought must claw it back.
{
  const S = "spiral";
  for (let i = 0; i < 9; i++) cleanAt(S, T0 + i * 1000, `sp${i}`);
  const up = asks.feedbackOf(S, { now: T0 + 10000 });
  assert.equal(up.raise, 15, "nine clean answers raise it three steps");
  assert.equal(up.percentile, worklist.LINE_PERCENTILE + 15, "…and it is genuinely asked less");
  const later = asks.feedbackOf(S, { now: T0 + 28 * DAY });
  assert.equal(later.drop, 20, "four weeks quiet is four steps down");
  assert.ok(later.percentile < up.percentile, "…which pulls the line back BELOW where the raising put it");
  assert.ok(later.percentile < worklist.LINE_PERCENTILE, "…and past the base, so the quiet is itself the trigger to look again");
  ok("a reputation cannot lock in: the drought outlasts any streak of clean answers");
}

// ── 8 · THE FLOOR BOUNDS IT, and says so ───────────────────────────────────────────────────────
{
  const S = "floored";
  catchAt(S, T0, "f1");
  const f = asks.feedbackOf(S, { now: T0 + 365 * DAY });
  assert.equal(f.percentile, asks.FLOOR_PCT, "a year of silence stops at the floor");
  assert.equal(f.floored, true, "…and SAYS it was floored — a floor nobody can see is indistinguishable from a coincidence");
  assert.ok(f.drop > worklist.LINE_PERCENTILE, "…the raw arithmetic really did drive it past the floor");
  ok("however far it is driven down it stops at a floor, and the bounding is visible");
}

// ── 9 · DERIVED, NEVER STORED — the same inputs give the same answer, and nothing is kept ───────
{
  const S = "derived";
  cleanAt(S, T0, "dv1"); cleanAt(S, T0 + 1000, "dv2"); cleanAt(S, T0 + 2000, "dv3");
  const a = asks.feedbackOf(S, { now: T0 + 5000 });
  const b = asks.feedbackOf(S, { now: T0 + 5000 });
  assert.deepEqual(a, b, "two reads at the same moment agree");
  const raw = JSON.parse(fs.readFileSync(process.env.AUTOBOT_RUN_ASKS, "utf8"));
  const stored = JSON.stringify(raw);
  assert.ok(!/percentile"\s*:\s*25/.test(stored), "the RAISED percentile is nowhere on disk — it is arithmetic over the rows, not a number that was true once");
  ok("the fed percentile is derived from the record and stored nowhere");
}

// ── 10 · AND IT REACHES THE BAND, which is the only thing that uses it ─────────────────────────
{
  const S = "banded";
  const SESSION = `session:${S}:1`;
  [1, 2, 3, 4, 5, 10, 20].forEach((files, i) => {
    const id = `${S}-${i}`;
    worklist.writeRun(id, SESSION, [{ text: "a", state: "active" }], "skill:x");
    worklist.writeRun(id, SESSION, [{ text: "a", state: "done" }], "skill:x");
    const fp = path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`);
    const j = JSON.parse(fs.readFileSync(fp, "utf8"));
    j.cost = { at: 1, files, commits: 1, turns: 3, ms: 1000 };
    fs.writeFileSync(fp, JSON.stringify(j, null, 2));
  });
  const before = asks.bandOf(S, { now: T0 });
  assert.equal(before.line, 2, "the line at the base percentile");
  assert.ok(before.feedback, "the band carries the feedback's reasoning, so a reader can see WHY the line is where it is");
  // nine clean answers → +15 points → a higher percentile of the same population
  for (let i = 0; i < 9; i++) cleanAt(S, T0 + i * 1000, `${S}-ask-${i}`);
  const after = asks.bandOf(S, { now: T0 + 10000 });
  assert.equal(after.feedback.raise, 15, "the raise reached the band");
  assert.ok(after.line > before.line, "…and the band's line genuinely moved up the same population");
  assert.equal(after.population, before.population, "…without the population changing at all");
  ok("the feedback reaches the band, and moves the line without touching the population");
}

console.log("\nRFC-102 §7 — raise, drop, floor: the drought is what stops a reputation locking in");
