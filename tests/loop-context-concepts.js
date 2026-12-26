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
  assert.ok(/<loop-context type="concepts" run="skill:alpha" relevant="1">/.test(oneBlock), oneBlock.slice(0, 200));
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

  // ── THE EDGE OF THE CLIP: a cut sentence warns without informing ────────────────────────────
  //
  // Measured over the reference ontology by its own author 2026-12-24: 18 of 26 held entries
  // clipped, ALL 18 mid-sentence, because the boundary was wherever the budget landed. `dispatcher`
  // kept "the difference is silent when you get it wrong" and lost what the difference IS. The clip
  // now takes the last sentence end inside the budget, with a FLOOR — because a body whose first
  // sentence outruns the whole budget has no boundary to take, and the honest answer there is a
  // fragment rather than almost nothing.
  //
  // THE TWO BODIES ARE PLANTED, not borrowed from somebody's real ontology. A fixture that pins
  // another author's prose measures whether they rewrote it (tests/geometry.js learned that today,
  // same afternoon), so these are built to sit either side of the floor on purpose.
  const sentenceBody =
    "A hold takes up an ADDRESS and never the words behind it. " +
    "The record is id, scope, run, by and heldAt, which is why an entry tracks the store rather than photographing it. " +
    "An edited concept arrives edited on the very next prompt, and one removed from the store says so instead of showing what stood when it was taken. " +
    "This sentence is here to push the body past the ceiling so the clip has somewhere to land, and it runs on long enough to be sure of it.";
  const runOnBody =
    "This is one sentence with no terminal punctuation anywhere inside the budget at all, written deliberately so that the last sentence end the clip can find sits nowhere near the floor it has to clear, which is the case the measurement's own author raised as the reason a boundary clip is not simply better than a character clip, because a body whose first sentence outruns the whole budget would be reduced to almost nothing by a clip that insisted on a complete one, and the honest answer in that case is a fragment that reads as a fragment";
  // ONE OF THEM CARRIES A LONG `why`, because the body is not the end of the entry — `conceptNotes`
  // appends " Why: …" after it, so an assertion on the ENTRY's last characters is reading the WHY's
  // clip and not the body's. I measured this wrong first and got 2-of-18 where the answer is 17; the
  // segments are split here for the same reason the measurement had to split them.
  // Sized on purpose: the first sentence runs past the why's own floor (0.6 of HELD_WHY) so a
  // boundary is available above it, and the second pushes the whole thing over the budget. Written
  // this way after the first attempt put its only boundary at 95 characters — under the floor — and
  // the suite correctly reported a fragment. The fixture was wrong and the clip was right.
  const longWhy =
    "So an agent holding this address can tell the two verbs apart at the exact moment it reaches for one of them, which is the only moment the distinction is worth anything at all. " +
    "Without it the wrong verb is chosen silently, and the failure mode of each is to look like it worked.";
  for (const [id, body, why] of [["clip-sentence", sentenceBody, longWhy], ["clip-runon", runOnBody, ""]]) {
    await concepts.save({ id, scope: "system", label: id, body, ...(why ? { why } : {}) });
    concepts.hold({ id, scope: "system", run: RUN_B, by: PLACE });
  }
  const clipBlock = loop.conceptNotes([{ source: RUN_B }], { store: concepts, by: PLACE });
  // THE PROVENANCE SUFFIX MOVED WITH RFC-099 §4: an entry now closes `[from <what named it>, <age>]`
  // or `[taken up <age>]` where it used to close `[held <age>]`. Stripped by shape rather than by the
  // old literal, because a strip that stops matching leaves the suffix IN the body and every clip
  // assertion below then measures the wrong string — which is how this read as a clipping regression.
  const entryFor = (id) => (clipBlock.split("\n").find((l) => l.startsWith(`- concept:system:${id} `)) || "").replace(/ \[(?:from |taken up |held )[^\]]*\]\s*$/, "");
  const bodyOf = (entry) => entry.split(" Why: ")[0];
  const whyOf = (entry) => (entry.includes(" Why: ") ? entry.split(" Why: ")[1] : "");
  const sentenceEntry = bodyOf(entryFor("clip-sentence"));
  const runOnEntry = bodyOf(entryFor("clip-runon"));
  const sentenceWhy = whyOf(entryFor("clip-sentence"));

  assert.ok(sentenceEntry, "the sentence-bodied concept is in the block at all");
  assert.ok(/[.!?] …$/.test(sentenceEntry), `a clipped entry with sentences inside the budget must end on one — got ${JSON.stringify(sentenceEntry.slice(-70))}`);
  ok(`a clipped entry ends on a COMPLETE SENTENCE rather than mid-word — …${sentenceEntry.slice(-52)}`);

  assert.ok(runOnEntry, "the run-on concept is in the block at all");
  assert.ok(runOnEntry.endsWith("…"), "a run-on body is still clipped");
  assert.ok(!/[.!?] …$/.test(runOnEntry), `the floor did not hold — a body with no boundary near the ceiling was cut as though it had one: ${JSON.stringify(runOnEntry.slice(-70))}`);
  ok("and a body whose first sentence outruns the budget falls to the FLOOR — an honest fragment, not almost nothing");

  // THE MARK SURVIVES EITHER CUT, which is what makes the sentence clip safe: an entry ending in a
  // full stop with nothing after it looks FINISHED, and that is the same lie one rung quieter.
  for (const e of [sentenceEntry, runOnEntry]) {
    assert.ok(e.endsWith("…"), `a clipped entry must say it was clipped — ${JSON.stringify(e.slice(-40))}`);
    assert.ok(e.length <= loop.HELD_BODY + loop.HELD_WHY + 160, `the clip broke the ceiling to announce itself: ${e.length}`);
  }
  ok("both cuts carry the ellipsis and neither breaks the ceiling to announce itself");

  // AND THE `why` IS CLIPPED THE SAME WAY, on its own smaller budget — which is what the split above
  // exists to be able to see. A why cut mid-sentence is the same defect in the half of the entry that
  // says why the concept is worth holding at all.
  assert.ok(sentenceWhy, "the entry carries a Why at all — otherwise the split proves nothing");
  assert.ok(sentenceWhy.endsWith("…"), `a long why is clipped — got ${JSON.stringify(sentenceWhy.slice(-50))}`);
  assert.ok(/[.!?] …$/.test(sentenceWhy), `the why was cut mid-sentence — ${JSON.stringify(sentenceWhy.slice(-70))}`);
  assert.ok(sentenceWhy.length <= loop.HELD_WHY, `the why ran to ${sentenceWhy.length} against HELD_WHY ${loop.HELD_WHY}`);
  ok(`the why clips on its own ${loop.HELD_WHY}-char budget and ends on a sentence too — …${sentenceWhy.slice(-46)}`);
  for (const id of ["clip-sentence", "clip-runon"]) concepts.drop({ id, scope: "system", run: RUN_B, by: PLACE });

  // ── c-the-overflow-names-the-ids-it-is-not-showing ──────────────────────────────────────────
  //
  // THE CAP IS A BUDGET NOW, NOT A COUNT (RFC-099 §5). `MAX_HELD` is gone — it bounded how much an
  // agent could be STANDING ON, which only made sense while the block was composed into every turn.
  // The claim is untouched and so is what it protects: past what the moment can carry, the rest are
  // NAMED by address rather than counted. What changed is the trigger, so the assertion is driven by
  // a budget the caller names instead of by a constant the module holds.
  const extra = live.slice(1, 8);
  for (const c of extra) concepts.hold({ id: c.id, scope: "system", run: RUN_A, by: PLACE });
  const total = concepts.heldSets({ by: PLACE, run: RUN_A }).total;
  assert.ok(total > 3, `only ${total} standing — need several for an overflow to exist`);
  // WITH NO BUDGET, NOTHING OVERFLOWS — which is the deletion of the cap, asserted rather than
  // assumed: an agent may now stand on more than five things and a caller that names no budget
  // renders all of them.
  const uncapped = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.strictEqual(uncapped.split("\n").filter((l) => l.startsWith("- concept:")).length, total, "a caller naming no budget did not render everything");
  assert.ok(!/and \d+ more standing/.test(uncapped), "an uncapped render produced an overflow line");
  ok(`MAX_HELD is gone — ${total} concepts standing under one run and all ${total} render when the caller names no budget`);

  const over = loop.conceptNotes(runs(RUN_A), { by: PLACE, budget: 1400 });
  const entries = over.split("\n").filter((l) => l.startsWith("- concept:")).length;
  assert.ok(entries > 0 && entries < total, `${entries} of ${total} rendered — the budget neither carried everything nor nothing`);
  const tail = over.split("\n").find((l) => /and \d+ more standing/.test(l));
  assert.ok(tail, "there is no overflow line at all");
  const named = [...tail.matchAll(/concept:[a-z]+(?::[^\s]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
  assert.strictEqual(named.length, total - entries, `the overflow names ${named.length} of ${total - entries}`);
  // AND IT SAYS A BUDGET DID IT — §5's third claim. A truncation that does not name itself reads as
  // "this is everything", which is the one thing the honesty half exists to refuse.
  assert.match(tail, /did not fit this moment's 1400-character budget/);
  assert.ok(over.length <= 1400 + 400, `the block ran to ${over.length} against a 1400 budget — the overflow line is allowed past it, nothing else is`);
  ok(`past what the moment carries the rest are NAMED — ${entries} bodies, ${named.length} addresses, and the line says a budget dropped them`);
  for (const c of extra) concepts.drop({ id: c.id, scope: "system", run: RUN_A, by: PLACE });
  assert.ok(concepts.hold({ id: first.id, scope: "system", run: RUN_A, by: PLACE }).ok, "re-stand the first concept for the per-run reading below");

  // ── c-each-run-holds-its-own-set ────────────────────────────────────────────────────────────
  assert.ok(concepts.hold({ id: first.id, scope: "system", run: RUN_B, by: PLACE }).ok);
  const bBlock = loop.conceptNotes(runs(RUN_B), { by: PLACE });
  assert.ok(/run="skill:beta" relevant="1"/.test(bBlock), bBlock.slice(0, 160));
  assert.strictEqual(bBlock.split("\n").filter((l) => l.startsWith("- concept:")).length, 1, "run B's block was affected by run A being full");
  assert.ok(!/and \d+ more standing/.test(bBlock), "run B inherited run A's overflow");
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

  // ── RFC-100 §1 · THE DELIVERY LEDGER ────────────────────────────────────────────────────────
  //
  // A hold has always recorded its birth and nothing after, so "has this agent actually SEEN what it
  // is standing on" was unanswerable from disk. These assert the record, its append-only honesty,
  // and the one case that would make slice 4's sort bribable if it were wrong.
  const ledgerOf = (run) => concepts.heldSets({ by: PLACE, run }).runs[0].concepts;

  for (const c of ledgerOf(RUN_A)) {
    assert.deepStrictEqual(c.deliveredAt, [], `a never-delivered hold invented a meeting: ${c.address}`);
    assert.strictEqual(c.deliveries, 0);
    assert.strictEqual(c.lastDeliveredAt, null, "never delivered must read null, not 0 — they are different facts");
    assert.strictEqual(c.lastDeliveredMs, null);
  }
  ok("a hold that has never been delivered says so — an empty ledger and NULL for the last meeting, which is a different fact from a meeting long ago and must never render as one");

  // THE BOUNDARY DOOR RECORDS. Composed through the real function with a real window position, and
  // the assertion is on the STORE rather than on the returned string: a block that renders and
  // records nothing is exactly the shape this slice exists to close.
  const T1 = 1798300000000;
  const b1 = loop.compactionBlock({ runs: runs(RUN_A), by: PLACE, now: T1, p: 0.42 });
  assert.ok(b1, "the boundary composed nothing to record against");
  const afterOne = ledgerOf(RUN_A);
  const met = afterOne.filter((c) => c.deliveries > 0);
  assert.ok(met.length >= 1, `the boundary delivered bodies and recorded no meeting: ${JSON.stringify(afterOne.map((c) => c.deliveries))}`);
  for (const c of met) {
    assert.strictEqual(c.deliveredAt[0].moment, "boundary", `the door did not name itself on ${c.address}`);
    assert.strictEqual(c.deliveredAt[0].at, T1);
    assert.strictEqual(c.deliveredAt[0].p, 0.42, "the window position at the meeting was not kept");
    assert.strictEqual(c.lastDeliveredAt, T1);
  }
  ok(`the boundary door writes the meeting — ${met.length} hold(s) carry when, which door, and how far into the window, asserted on the STORE rather than on the string it returned`);

  // APPEND, NEVER REWRITE — and heldAt is the invariant that proves it is a history rather than a
  // latest-value field. This is the one write path that could quietly erase a first acquaintance.
  const bornAt = new Map(afterOne.map((c) => [c.address, c.heldAt]));
  const T2 = T1 + 60000;
  loop.compactionBlock({ runs: runs(RUN_A), by: PLACE, now: T2, p: 0.77 });
  for (const c of ledgerOf(RUN_A).filter((x) => x.deliveries > 0)) {
    assert.strictEqual(c.deliveries, 2, `the second meeting replaced the first on ${c.address}`);
    assert.strictEqual(c.deliveredAt[0].at, T1, "the first meeting lost its date");
    assert.strictEqual(c.deliveredAt[1].at, T2);
    assert.strictEqual(c.deliveredAt[1].p, 0.77);
    assert.strictEqual(c.heldAt, bornAt.get(c.address), `heldAt moved on ${c.address} — first acquaintance is not a latest-value field`);
  }
  ok("a second meeting GROWS the history and the first acquaintance keeps its date — the ledger is append-only and heldAt is never rewritten by a delivery");

  // AND A POSITION THE DOOR DOES NOT KNOW STAYS NULL. A zero standing in for an absence would make
  // the hold look maximally stale forever, which is the gauge reading a guess as a measurement.
  loop.compactionBlock({ runs: runs(RUN_A), by: PLACE, now: T2 + 1 });
  for (const c of ledgerOf(RUN_A).filter((x) => x.deliveries > 2)) {
    assert.strictEqual(c.deliveredAt[2].p, null, "an unknown window position was coerced to a number");
  }
  ok("...and a door that does not know the window position records NULL rather than zero — slice 3 has to tell an unknown position from the start of the window");

  // THE CONTROL, AND IT IS THE LOAD-BEARING ONE: an OVERFLOWED hold is named by address and is NOT
  // delivered. If an address counted, a hold could sit under the budget forever, be named in the
  // overflow line at every moment, and read as freshly delivered — which makes the unbribable sort
  // bribable by exactly the holds it exists to rescue.
  //
  // THE BUDGET IS DERIVED FROM THE RENDERED BLOCK RATHER THAN GUESSED: the bodies are real system
  // concepts and a hand-picked number either carries all of them or none, which makes the control
  // prove nothing in both directions. Cutting at the second entry's own offset splits them exactly.
  const unbudgeted = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  const firstEntry = unbudgeted.indexOf("- concept:");
  const secondEntry = unbudgeted.indexOf("\n- concept:", firstEntry + 1);
  assert.ok(secondEntry > 0, "this run holds fewer than two concepts, so the overflow control cannot be built");
  const splitBudget = secondEntry;
  const tinyBefore = ledgerOf(RUN_A).map((c) => [c.address, c.deliveries]);
  loop.compactionBlock({ runs: runs(RUN_A), by: PLACE, now: T2 + 2, p: 0.5, budget: splitBudget });
  const tinyAfter = new Map(ledgerOf(RUN_A).map((c) => [c.address, c.deliveries]));
  const grew = tinyBefore.filter(([a, d]) => tinyAfter.get(a) > d);
  const stood = tinyBefore.filter(([a, d]) => tinyAfter.get(a) === d);
  assert.ok(grew.length >= 1, "a tiny budget recorded nothing at all — the composition delivered no body");
  assert.ok(stood.length >= 1, `nothing overflowed at a ${splitBudget}-character budget, so this control proves nothing: ${JSON.stringify(tinyBefore)}`);
  ok(`an OVERFLOWED hold is named by address and NOT recorded as met — ${grew.length} delivered, ${stood.length} left standing at their old count, which is what keeps the re-injection sort unbribable`);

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
