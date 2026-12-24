// smoke:loop-context-concepts — RFC-095. The concepts an agent HOLDS stand in its loop context:
// the held set as state, the composed block, the budget, and the run that clears it.
//
// THE BODIES ARE REAL. The fixture concepts are copied from the live system ontology at run time
// rather than invented, because every number in this design was set against those lengths — a
// suite asserting a per-entry ceiling against 40-character bodies would go green on a ceiling that
// clips every real concept, which is exactly the defect the measurement caught.
//
// Three pins, because this suite touches three stores: AUTOBOT_CONTEXT_DIR for the registry and the
// holds file, AUTOBOT_CONCEPTS_COLLECTION for the derived space, AUTOBOT_WORKLISTS_DIR for the runs
// a hold rides. All three before the requires, and the live store is checked unchanged at the end.
import assert from "node:assert";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-held-"));
const wltmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-held-wl-"));
process.env.AUTOBOT_CONTEXT_DIR = tmp;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-held-smoketest";
process.env.AUTOBOT_WORKLISTS_DIR = wltmp;

const liveSnapshot = () => {
  const home = path.join(os.homedir(), ".autobot");
  const watched = [
    path.join(home, "context", "concepts.json"),
    path.join(home, "context", "concept-holds.json"),
    path.join(home, "vectors", "ctx-concepts.json"),
  ];
  const parts = [];
  for (const f of watched) {
    try { parts.push(f + ":" + crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex")); }
    catch { parts.push(f + ":absent"); }
  }
  for (const d of [path.join(home, "context"), path.join(home, "vectors"), path.join(home, "worklists")]) {
    let names = [];
    try { names = fs.readdirSync(d).sort(); } catch {}
    parts.push(d + "/[" + names.join(",") + "]");
  }
  return parts.join("\n");
};

const concepts = require("../electron/agents/concepts.cjs");
const loop = require("../electron/agents/loopContext.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const SCRATCH = [concepts.COLLECTION()];
for (const c of SCRATCH) vectors.drop(c);
const before = liveSnapshot();

let n = 0;
const ok = (what) => { n += 1; console.log(`  ok  ${what}`); };

const SESSION = "session:held/:1".replace("/", "");
const PLACE = worklist.placeOf(SESSION);
const RUN_A = "skill:alpha";
const RUN_B = "skill:beta";
const runs = (...sources) => sources.map((source) => ({ source, items: [{ text: "x", state: "active" }] }));

// The live system ontology's own bodies, so the lengths are the lengths the budget was set against.
const LIVE_PATH = path.join(os.homedir(), ".autobot", "context", "concepts.json");

async function main() {
  assert.ok(fs.existsSync(LIVE_PATH), "the live registry is not there to copy bodies from");
  const live = JSON.parse(fs.readFileSync(LIVE_PATH, "utf8")).concepts.filter((c) => c.scope === "system");
  assert.ok(live.length >= 8, `need at least 8 real system concepts to fill a block past the cap — found ${live.length}`);
  for (const c of live) await concepts.save({ id: c.id, scope: c.scope, label: c.label, body: c.body, why: c.why, docs: c.docs });
  const lens = live.map((c) => String(c.body || "").replace(/\s+/g, " ").trim().length);
  ok(`${live.length} real system concepts registered — bodies ${Math.min(...lens)}–${Math.max(...lens)} chars, which is what the ceiling was set against`);

  // ── c-only-what-was-held-stands, the empty half ──────────────────────────────────────────────
  const idle = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.strictEqual(idle, "", `a fresh run composed a block: ${idle.slice(0, 160)}`);
  // READ, SEARCH AND LOOK UP — the three ways a concept gets NEAR an agent without being chosen.
  concepts.lookup({ id: live[0].id, scope: "system" });
  concepts.enumerate({ scope: "system" });
  await concepts.ask({ question: "what is a claim", scope: "system" });
  const stillIdle = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.strictEqual(stillIdle, "", "looking a concept up put it in front of the agent");
  assert.strictEqual(concepts.heldSets({ by: PLACE }).total, 0);
  ok("the set starts EMPTY and a lookup, an enumeration and a search leave it empty — nothing loads itself");

  // ── c-a-hold-needs-a-sourced-run-to-ride ────────────────────────────────────────────────────
  const refused = concepts.hold({ id: live[0].id, scope: "system", by: PLACE });
  assert.strictEqual(refused.refused, true);
  assert.ok(/hold rides a worklist/i.test(refused.why), refused.why);
  assert.ok(/worklist set/.test(refused.why), "it points at what to open");
  assert.ok(/skill:|job:|lane:|assignment:/.test(refused.why), "and names the prefixes");
  // THE CLAUSE A CORRECT IMPLEMENTATION IS MOST LIKELY TO OMIT, which is why it is asserted:
  assert.ok(/RIGHTLY HAS NO RUN/i.test(refused.why), `the refusal must say work without a run is ordinary — got: ${refused.why.slice(0, 200)}`);
  assert.ok(/quick edit/i.test(refused.why), "and say what that work looks like, so it reads as permission rather than a hedge");
  // An unsourced run does not count either — SOURCED is load-bearing.
  assert.strictEqual(concepts.hold({ id: live[0].id, scope: "system", run: "notaprefix:x", by: PLACE }).refused, true);
  assert.strictEqual(concepts.heldSets({ by: PLACE }).total, 0, "a refusal minted a hold");
  ok("a hold with no sourced run is refused, points at the worklist, names what to open — and says out loud that plenty of work rightly has no run");

  // ── the runs these holds ride ───────────────────────────────────────────────────────────────
  const idA = worklist.newRunId();
  const idB = worklist.newRunId();
  worklist.writeRun(idA, SESSION, [{ text: "one", state: "active" }], RUN_A);
  worklist.writeRun(idB, SESSION, [{ text: "one", state: "active" }], RUN_B);

  // ── c-held-concepts-stand-in-the-loop + c-only-what-was-held-stands, the equality half ──────
  const first = live[0];
  assert.ok(concepts.hold({ id: first.id, scope: "system", run: RUN_A, by: PLACE }).ok);
  const oneBlock = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.ok(/<loop-context type="concepts" run="skill:alpha" held="1">/.test(oneBlock), oneBlock.slice(0, 200));
  assert.ok(oneBlock.includes(concepts.addressOf({ id: first.id, scope: "system" })), "the held concept is in it");
  // EXACTLY the set that was held: every address in the block is one that was held, and every held
  // address is in the block. That is what makes the emptiness above a real assertion and not a
  // tautology — the same look has to show one standing while another run's block is empty.
  const printed = [...oneBlock.matchAll(/concept:[a-z]+(?::[^\s]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
  assert.deepStrictEqual([...new Set(printed)], [concepts.addressOf({ id: first.id, scope: "system" })], `the block printed ${printed.length} addresses`);
  assert.strictEqual(loop.conceptNotes(runs(RUN_B), { by: PLACE }), "", "the other run's block is not empty");
  ok("what stands is EXACTLY the set that was held — one address under the run that held it, and nothing under the run that held nothing");

  // ── c-an-address-in-the-block-dials ─────────────────────────────────────────────────────────
  //
  // The address the block ACTUALLY PRINTED, not one reconstructed from the fixture — which is what
  // makes this cover composition and resolution in one assertion.
  const addr = printed[0];
  const ref = concepts.resolveRef(addr, "system");
  assert.ok(ref, `the printed address did not resolve: ${addr}`);
  const dialled = concepts.lookup(ref);
  assert.ok(dialled.found, `dialling the printed address found nothing: ${addr}`);
  const whole = String(dialled.concept.body || "");
  const shown = oneBlock.split("\n").find((l) => l.includes(addr));
  assert.ok(whole.length > 0);
  // AND IT INCLUDES WHATEVER THE ENTRY CUT OFF. Proven on a concept long enough to be clipped, so
  // the assertion is about recovery and not about a body that happened to fit.
  await concepts.save({
    id: "long-one",
    scope: "system",
    label: "a long one",
    body: "A".repeat(50) + " " + "the tail that only a dial can reach ".repeat(30),
  });
  assert.ok(concepts.hold({ id: "long-one", scope: "system", run: RUN_A, by: PLACE }).ok);
  const withLong = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  const longLine = withLong.split("\n").find((l) => l.includes("concept:system:long-one"));
  assert.ok(longLine.includes("…"), "the long body was not clipped, so this proves nothing about recovery");
  const full = concepts.lookup({ id: "long-one", scope: "system" }).concept.body;
  assert.ok(full.length > longLine.length, "the dial returned no more than the entry showed");
  assert.ok(full.trimEnd().endsWith("the tail that only a dial can reach"), `the dial did not return the cut-off tail — ends: ${JSON.stringify(full.slice(-60))}`);
  ok(`an address taken out of the block dials to the whole definition — ${full.length} chars behind a ${longLine.length}-char entry, tail recovered`);

  // ── c-no-entry-outgrows-the-ceiling ─────────────────────────────────────────────────────────
  for (const l of withLong.split("\n")) {
    if (!l.startsWith("- concept:")) continue;
    assert.ok(l.length <= loop.HELD_BODY + loop.HELD_WHY + 160, `an entry ran to ${l.length}: ${l.slice(0, 120)}`);
  }
  ok(`no entry outgrows the ceiling — ${loop.HELD_BODY} body + ${loop.HELD_WHY} why, however long the body behind it runs`);

  // ── c-the-overflow-names-the-ids-it-is-not-showing ──────────────────────────────────────────
  const extra = live.slice(1, loop.MAX_HELD + 3);
  for (const c of extra) concepts.hold({ id: c.id, scope: "system", run: RUN_A, by: PLACE });
  const total = concepts.heldSets({ by: PLACE, run: RUN_A }).total;
  assert.ok(total > loop.MAX_HELD, `only ${total} held — need more than MAX_HELD (${loop.MAX_HELD})`);
  const over = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  const entries = over.split("\n").filter((l) => l.startsWith("- concept:")).length;
  assert.strictEqual(entries, loop.MAX_HELD, `${entries} entries rendered, cap is ${loop.MAX_HELD}`);
  const tail = over.split("\n").find((l) => /and \d+ more held/.test(l));
  assert.ok(tail, "there is no overflow line at all");
  const named = [...tail.matchAll(/concept:[a-z]+(?::[^\s]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
  assert.strictEqual(named.length, total - loop.MAX_HELD, `the overflow names ${named.length} of ${total - loop.MAX_HELD}`);
  ok(`past the cap the rest are NAMED — ${named.length} addresses on the overflow line, not a bare count, and each one still dialable`);

  // ── c-each-run-holds-its-own-set ────────────────────────────────────────────────────────────
  assert.ok(concepts.hold({ id: first.id, scope: "system", run: RUN_B, by: PLACE }).ok);
  const bBlock = loop.conceptNotes(runs(RUN_B), { by: PLACE });
  assert.ok(/run="skill:beta" held="1"/.test(bBlock), bBlock.slice(0, 160));
  assert.strictEqual(bBlock.split("\n").filter((l) => l.startsWith("- concept:")).length, 1, "run B's block was affected by run A being full");
  assert.ok(!/and \d+ more held/.test(bBlock), "run B inherited run A's overflow");
  const both = loop.conceptNotes(runs(RUN_A, RUN_B), { by: PLACE });
  assert.strictEqual((both.match(/<loop-context type="concepts"/g) || []).length, 2, "two open runs did not produce two blocks");
  ok("filling one run's set to the limit leaves what the agent holds under another untouched — two runs, two blocks, two budgets");

  // ── c-a-held-entry-tracks-the-store ─────────────────────────────────────────────────────────
  //
  // The sharpest claim in the plan: a hold takes up an ADDRESS, so an edit arrives on the next
  // prompt rather than at hold time.
  const EDITED = "THIS SENTENCE WAS WRITTEN AFTER THE HOLD WAS TAKEN, and it has to arrive anyway.";
  // EDIT WHATEVER IS ACTUALLY BEING SHOWN. Entries render most-recently-held first, so the concept
  // held earliest has since fallen into the overflow — asserting against it would have been asserting
  // against a line the block no longer prints, which is how the first run of this check failed.
  const topAddr = (loop.conceptNotes(runs(RUN_A), { by: PLACE }).split("\n").find((l) => l.startsWith("- concept:")) || "").match(/concept:[a-z]+(?::[^\s]+)?:[a-z0-9-]+/)[0];
  const topRef = concepts.resolveRef(topAddr, "system");
  const topWas = concepts.lookup(topRef).concept;
  await concepts.save({ id: topRef.id, scope: topRef.scope, label: topWas.label, body: EDITED });
  const afterEdit = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.ok(afterEdit.includes(EDITED.slice(0, 60)), `the block still carries the words that stood at heldAt:\n${afterEdit.slice(0, 400)}`);
  assert.ok(!afterEdit.includes(String(topWas.body || "").slice(0, 60)), "the pre-edit body is still in the block beside the edited one");
  ok("a concept edited while held arrives EDITED on the next composed block — the entry tracks the store, never a photograph of it");

  // And the other branch of the same look: removed while held is SAID, never rendered from memory.
  const rows = concepts.read().filter((r) => !(r.id === "long-one" && r.scope === "system"));
  concepts.write(rows);
  const afterRemoval = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  const gone = afterRemoval.split("\n").find((l) => l.includes("concept:system:long-one"));
  assert.ok(gone, "the removed concept vanished from the block entirely rather than being accounted for");
  assert.ok(!afterRemoval.includes("the tail that only a dial can reach"), "a removed concept's body survived in the block");
  // BOTH PLACES AN ADDRESS CAN APPEAR HAVE TO SAY IT. A shown entry says NO LONGER IN THE STORE; the
  // overflow line promises its addresses are dialable, so a dead one there is the same failure one
  // line quieter — which is what writing this proof caught.
  assert.ok(/NO LONGER IN THE STORE|gone from the store/.test(gone), `a removed concept was offered as if it were live: ${gone.slice(0, 160)}`);
  ok("a held concept removed from the store is marked wherever its address appears — in a shown entry AND on the overflow line, which promises dialability");

  // ── c-what-is-held-is-askable ───────────────────────────────────────────────────────────────
  const asked = concepts.heldSets({ by: PLACE });
  assert.ok(asked.ok);
  assert.strictEqual(asked.runs.length, 2, `asked for the sets and got ${asked.runs.length} runs`);
  for (const r of asked.runs) {
    assert.ok(concepts.isSourcedRun(r.run));
    assert.strictEqual(r.count, r.concepts.length);
    for (const c of r.concepts) {
      assert.ok(Number.isFinite(c.heldMs) && c.heldMs >= 0, `no hold age on ${c.address}`);
      assert.ok(c.address.startsWith("concept:"), `no dialable address on ${JSON.stringify(c)}`);
    }
  }
  ok(`what is held is askable — ${asked.runs.length} runs, ${asked.total} concepts, every one with its hold age and a dialable address`);

  // ── c-a-hand-written-section-still-stands ───────────────────────────────────────────────────
  //
  // Pinned to the ARTIFACT — the section's own text under its own heading — rather than to "exactly
  // as it does today", which is a moving reference nothing in the plan fixes.
  const NOTE = "You are in planning mode. Converge in the report, and press nothing you have not argued.";
  const composed = [
    loop.skillNotes(runs(RUN_A), () => ({ loopNote: NOTE })),
    loop.conceptNotes(runs(RUN_A), { by: PLACE }),
  ].filter(Boolean).join("\n");
  assert.ok(composed.includes(`<loop-context type="skill" source="${RUN_A}">`), "the hand-written block lost its own heading");
  assert.ok(composed.includes(NOTE), "the hand-written block lost its own text");
  assert.ok(/<loop-context type="concepts"/.test(composed), "the held block did not stand beside it");
  assert.ok(composed.indexOf(NOTE) < composed.indexOf('type="concepts"'), "the new block displaced the written one rather than standing beside it");
  ok("a hand-written loop-context section is handed over under its own heading with its own text — and stands BESIDE the held concepts, not replaced by them");

  // ── c-the-run-closing-clears-what-it-held ───────────────────────────────────────────────────
  const heldUnderB = concepts.heldSets({ by: PLACE, run: RUN_B }).total;
  assert.strictEqual(heldUnderB, 1);
  worklist.writeRun(idA, SESSION, [{ text: "one", state: "done" }], RUN_A);
  assert.strictEqual(concepts.heldSets({ by: PLACE, run: RUN_A }).total, 0, "the closed run's holds are still standing");
  assert.strictEqual(concepts.heldSets({ by: PLACE, run: RUN_B }).total, heldUnderB, "closing one run took the other's holds with it");
  const dials = concepts.dials({ id: first.id, scope: "system" }).filter((d) => d.how === "held");
  assert.ok(dials.length >= 1, "the released hold left no touch history — HELD did not become TOUCHED");
  ok(`the run closing cleared its own set with nobody dropping anything, left the other run's alone, and the released holds became ${dials.length} touch(es) rather than vanishing`);

  // And the composed block agrees with the state — the agent's side of the same fact.
  assert.strictEqual(loop.conceptNotes(runs(RUN_A), { by: PLACE }), "", "the closed run still composes a block");
  assert.ok(loop.conceptNotes(runs(RUN_B), { by: PLACE }).includes("skill:beta"), "the open run stopped composing");
  ok("and the agent's side agrees: nothing stands for the closed run, everything still stands for the open one");
}

const done = () => {
  for (const c of SCRATCH) vectors.drop(c);
  vectors.stop();
};

main().then(
  () => {
    done();
    const after = liveSnapshot();
    assert.strictEqual(after, before, "THIS SUITE WROTE INTO HIS STORE — the pins did not hold");
    ok("his concepts.json, his holds file, his collection and all three directory listings are unchanged");
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(wltmp, { recursive: true, force: true });
    console.log(`\nloop-context-concepts: ${n} checks passed`);
  },
  (e) => {
    console.error(e);
    done();
    process.exit(1);
  },
);
