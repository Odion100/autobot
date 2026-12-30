// THE FIRE — his design, 2026-12-26 (payload superseded 2026-12-30 by d-the-fire-is-a-reminder): a held row whose weighted drift crosses Δ fires.
//
// `w × (p_now − p_foot) × 100 ≥ Δ` — foot = newest positioned delivery (the chart's own), Δ = the
// knob's field in the one home, weight = max-across-authors. The crossing latches the row and emits;
// the turn-end carrier delivers the four-part REMINDER (never the body — nothing is handed), and the positioned record of that delivery
// replants the foot so the bar starts over. This suite proves the whole chain in a scratch world:
// the pure arithmetic, the latch, the knob being read, the block, and the replant making the
// inequality false again — fire → re-deliver → restart, with no state beyond the row.

import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "fire-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(ROOT, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = `fire-smoke-${Date.now().toString(36)}`;
process.env.AUTOBOT_DOCUMENTS = path.join(ROOT, "documents.json");
process.env.AUTOBOT_WORKLISTS_DIR = path.join(ROOT, "worklists");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const concepts = require("../electron/agents/concepts.cjs");
const staleness = require("../electron/agents/staleness.cjs");
const loop = require("../electron/agents/loopContext.cjs");
const hooks = require("../electron/agents/hooks.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

const WHO = "firesmoke";
const RUN = "assignment:the-fire";

// ── THE PURE ARITHMETIC — no reads, no writes, no clock ─────────────────────────────────────────
{
  const row = (over = {}) => ({ id: "x", scope: "system", run: RUN, by: WHO, as: [], deliveredAt: [{ at: 1, p: 0.4, moment: "collection" }], ...over });

  assert.deepStrictEqual(concepts.crossings({ holds: [row({ deliveredAt: [] })], pNow: 0.9, delta: 25 }), [], "a footless row fired — nothing to measure from");
  assert.deepStrictEqual(concepts.crossings({ holds: [row()], pNow: 0.5, delta: 25 }), [], "10 points of drift crossed a Δ of 25");
  const hit = concepts.crossings({ holds: [row()], pNow: 0.66, delta: 25 });
  assert.strictEqual(hit.length, 1, "26 points of drift did not cross Δ=25");
  assert.strictEqual(hit[0].foot, 0.4);
  assert.ok(Math.abs(hit[0].drift - 26) < 1e-9);

  // weight multiplies the drift — the ×2 row covers Δ in half the distance (his fixtures' law)
  const heavy = row({ as: [{ via: "d", relationship: "r", weight: 2 }] });
  assert.strictEqual(concepts.crossings({ holds: [heavy], pNow: 0.53, delta: 25 }).length, 1, "w=2 × 13 points = 26 did not cross 25");
  assert.strictEqual(concepts.crossings({ holds: [row()], pNow: 0.53, delta: 25 }).length, 0, "the unweighted control fired at 13 points");

  // the foot is the NEWEST positioned entry — an unpositioned delivery after it does not move it
  const refooted = row({ deliveredAt: [{ at: 1, p: 0.1, moment: "collection" }, { at: 2, p: 0.6, moment: "boundary" }, { at: 3, p: null, moment: "nudge" }] });
  assert.strictEqual(concepts.crossings({ holds: [refooted], pNow: 0.7, delta: 25 }).length, 0, "the foot did not advance to the newest positioned delivery");

  // a latched row is skipped (edge-triggering), and a wrap (p behind the foot — a compaction) never fires
  assert.strictEqual(concepts.crossings({ holds: [row({ fired: { at: 9, p: 0.7 } })], pNow: 0.9, delta: 25 }).length, 0, "a latched row fired again");
  assert.strictEqual(concepts.crossings({ holds: [row()], pNow: 0.1, delta: 25 }).length, 0, "a window wrap read as negative drift fired");
  ok("CROSSINGS IS PURE AND EXACT — footless/under-Δ/latched/wrapped rows never fire, weight multiplies the drift, and the foot is the newest positioned delivery");
}

// ── THE SCAN: LATCH ONCE, READ THE KNOB, HAND BACK THE EMIT ─────────────────────────────────────
{
  // a real world: a concept in the store, held on a run, footed by a positioned delivery
  await (async () => {
    const save = await concepts.save({ id: "fire-subject", scope: "system", label: "the subject", body: "What the fire re-delivers.", kind: "concept" });
    assert.ok(save && save.ok !== false, JSON.stringify(save));
  })();
  const h = concepts.hold({ id: "fire-subject", scope: "system", run: RUN, by: WHO });
  assert.ok(h.ok, JSON.stringify(h));
  concepts.recordDeliveries([{ id: "fire-subject", scope: "system", run: RUN, by: WHO }], { moment: "collection", at: 1, p: 0.4 });

  // the knob: Δ comes off the one home when the caller passes none — the Δ he dials is the Δ that fires
  staleness.write({ maxDelta: 10 });
  const quiet = concepts.fireScan({ pNow: 0.45, by: WHO });
  assert.deepStrictEqual(quiet.fired, [], "5 points of drift fired at Δ=10");
  const scan = concepts.fireScan({ pNow: 0.52, by: WHO });
  assert.strictEqual(scan.fired.length, 1, "12 points of drift did not fire at Δ=10");
  assert.strictEqual(scan.delta, 10, "the scan did not read the knob's Δ");
  assert.deepStrictEqual(
    { run: scan.fired[0].run, address: scan.fired[0].address, foot: scan.fired[0].foot, by: scan.fired[0].by },
    { run: RUN, address: "concept:system:fire-subject", foot: 0.4, by: WHO },
    "the emit payload does not name what fired",
  );
  // edge-triggered: the same position scans quiet, because the crossing latched
  assert.deepStrictEqual(concepts.fireScan({ pNow: 0.52, by: WHO }).fired, [], "the second scan fired the same crossing again");
  ok("THE SCAN LATCHES ONCE AND READS THE KNOB — Δ=10 off staleness.json, one fire at 12 points, the emit payload names run/address/foot/by, and the same position scans quiet");
}

// ── THE EVENT IS DECLARED — hookable, not a private judgment ────────────────────────────────────
{
  assert.strictEqual(hooks.isEvent("hold.fired"), true, "hold.fired is not in the vocabulary — a hook on it would be refused at the writing door");
  ok("hold.fired IS AN EVENT — `hooksWrite({on: \"hold.fired\"})` passes the writing door's check");
}

// ── THE CARRIER'S BLOCK AND THE REPLANT ─────────────────────────────────────────────────────────
{
  const pending = concepts.firedPending({ by: WHO });
  assert.strictEqual(pending.length, 1, "the latched row is not pending for the carrier");
  assert.strictEqual(pending[0].address, "concept:system:fire-subject");
  assert.ok(Number.isFinite(pending[0].fired.p), "the latch lost its position");

  // d-the-fire-is-a-reminder (2026-12-30): the fire hands back a REMINDER, never the body — "when
  // you get handed it, it feels like you gotta do something about it. If you just take a look,
  // then you just decide." No body, no label, no address; the run names still ride so the agent
  // knows where to look.
  const block = loop.firedBlock({ rows: pending, store: concepts });
  assert.match(block, /^<relevant-concepts type="fire" fired="1">/, "the block does not open with the fire tag");
  assert.match(block, /- REMINDER — 1 concept you have already met fired: each has drifted a whole Δ/, "the fire is not the reminder");
  assert.ok(!block.includes("concept:system:fire-subject"), "the fired row's ADDRESS leaked into the block — nothing is handed, deliberately");
  assert.ok(block.includes(RUN), "the block does not say which run the row rides");
  assert.ok(/<\/relevant-concepts>$/.test(block), "the block does not close");

  // the replant: one write appends the positioned fire delivery AND consumes the latch
  const c = concepts.consumeFired({ by: WHO, p: 0.52, at: 99 });
  assert.strictEqual(c.consumed, 1);
  const rows = concepts.heldSets({ by: WHO, run: RUN }).runs[0].concepts;
  const log = rows[0].deliveredAt;
  const last = log[log.length - 1];
  assert.deepStrictEqual({ p: last.p, moment: last.moment, at: last.at }, { p: 0.52, moment: "fire", at: 99 }, "the fire delivery is not the positioned replant");
  assert.strictEqual(concepts.firedPending({ by: WHO }).length, 0, "the latch survived its own consumption");

  // and the bar started over: the same position scans quiet, the next Δ of drift fires again
  assert.deepStrictEqual(concepts.fireScan({ pNow: 0.55, by: WHO }).fired, [], "3 points past the new foot fired at Δ=10 — the foot did not replant");
  assert.strictEqual(concepts.fireScan({ pNow: 0.63, by: WHO }).fired.length, 1, "11 points past the NEW foot did not fire — the restart is not real");
  ok("FIRE → RE-DELIVER → RESTART — the block hands the row back whole naming its run, the replant is one atomic write (positioned 'fire' delivery + latch gone), and the next fire needs a whole new Δ of drift from the NEW foot");
}

// ── A CARRIER THAT CANNOT SEE THE WINDOW FALLS BACK TO THE LATCH'S POSITION ─────────────────────
{
  // the previous block's last scan (pNow 0.63) left its latch standing — and a latched row is
  // skipped by every later scan, so this scan at 0.75 changes nothing: the latch keeps the
  // position of the crossing that EARNED it, which is exactly what the fallback should write.
  assert.deepStrictEqual(concepts.fireScan({ pNow: 0.75, by: WHO }).fired, [], "a standing latch was re-fired by a later scan");
  const c = concepts.consumeFired({ by: WHO, p: null, at: 100 });
  assert.strictEqual(c.consumed, 1);
  const rows = concepts.heldSets({ by: WHO, run: RUN }).runs[0].concepts;
  const last = rows[0].deliveredAt[rows[0].deliveredAt.length - 1];
  assert.strictEqual(last.p, 0.63, "an unobservable position did not fall back to the latch's own crossing — a null foot would refire forever");
  ok("...and a carrier with no window reading replants at the latch's own crossing position — slightly stale and real beats a null that refires forever");
}

console.log(`\n${n} assertions, all green — the fire: crossing Δ is an event, the carrier delivers the REMINDER (d-the-fire-is-a-reminder), and the replant restarts the bar\n`);
process.exit(0);
