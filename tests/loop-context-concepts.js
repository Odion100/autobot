// smoke:loop-context-concepts — RFC-095. The concepts an agent HOLDS stand in its loop context:
// the held set as state, the composed block, the budget, and the run that clears it.
//
// THE BODIES ARE REAL. The fixture concepts are copied from the live system ontology at run time
// rather than invented, because every number in this design was set against those lengths — a
// suite asserting a per-entry ceiling against 40-character bodies would go green on a ceiling that
// clips every real concept, which is exactly the defect the measurement caught.
//
// d-the-fire-is-a-reminder (2026-12-30, supersedes RFC-100 §4's met-row tiers and §5's
// reabsorb-entire payload) reshaped the composed block: only FIRST MEETINGS (rows with an empty
// ledger) render bodies, with the same sort, budget, overflow and clip machinery as before. A row
// the agent has ALREADY MET earns total silence while fresh (pointer tier — no line, no ledger
// record) and folds into ONE shared REMINDER past that — no body, no label, no address, ever. The
// sections below assert that contract where they used to assert the met-row payload tiers; the
// acquaintance path (`only: "unmet"`) is unchanged.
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

// THE LIVE-STORE GUARD — `tests/live-store-guard.cjs`. This suite watches `~/.autobot/worklists`
// too, which is the most contended directory in the store: every session writes a run file on every
// worklist call, so the old listing compare went red for another agent opening a run mid-suite.
const guard = require("./live-store-guard.cjs");
const WATCH = {
  files: ["context/concepts.json", "context/concept-holds.json", "vectors/ctx-concepts.json"],
  dirs: ["context", "vectors", "worklists"],
};

const concepts = require("../electron/agents/concepts.cjs");
const loop = require("../electron/agents/loopContext.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const SCRATCH = [concepts.COLLECTION()];
for (const c of SCRATCH) vectors.drop(c);
const before = guard.snapshot(WATCH);
const liveHoldsBefore = guard.liveHolds();

let n = 0;
const ok = (what) => { n += 1; console.log(`  ok  ${what}`); };

const SESSION = "session:held/:1".replace("/", "");
const PLACE = worklist.placeOf(SESSION);
const RUN_A = "skill:alpha";
const RUN_B = "skill:beta";
const runs = (...sources) => sources.map((source) => ({ source, items: [{ text: "x", state: "active" }] }));
// THE RUN AS THE HARNESS ACTUALLY READS IT, off disk, for the assertions about what it CARRIES. The
// hand-built shape above is fine for a composer that only needs a source, but the zeroth row reads
// the attachment list — and a fixture that hand-wrote that list would be asserting against my idea
// of the record rather than against the record. `openRunsFor` is the same reader the moment doors use.
const runs2 = (source) => {
  const hit = (worklist.openRunsFor(SESSION) || []).find((r) => r.source === source);
  assert.ok(hit, `no open run on disk for ${source}`);
  return [hit];
};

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
  //
  // THE ASSERTION MOVED FROM "THE BLOCK IS EMPTY" TO "NO CONCEPT IS IN IT" (RFC-100 §4). A sourced
  // run standing on nothing now composes the ZEROTH ROW — it reads S=1 from birth and the moments
  // that already fire tell it so — which means an empty string is no longer the right measure of
  // "nothing loaded itself". The property this claim is actually about survives unchanged and is
  // now checked directly: not one concept ADDRESS appears, however much the block says.
  const addressesIn = (t) => [...String(t).matchAll(/concept:[a-z]+(?::[^\s)\]]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
  const idle = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.deepStrictEqual(addressesIn(idle), [], `a fresh run put a concept in front of the agent: ${idle.slice(0, 200)}`);
  assert.match(idle, /standing on NOTHING/);
  // READ, SEARCH AND LOOK UP — the three ways a concept gets NEAR an agent without being chosen.
  concepts.lookup({ id: live[0].id, scope: "system" });
  concepts.enumerate({ scope: "system" });
  await concepts.ask({ question: "what is a claim", scope: "system" });
  const stillIdle = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.deepStrictEqual(addressesIn(stillIdle), [], "looking a concept up put it in front of the agent");
  assert.strictEqual(concepts.heldSets({ by: PLACE }).total, 0);
  ok("the set starts EMPTY and a lookup, an enumeration and a search leave it empty — nothing loads itself, asserted on the ADDRESSES because an empty run now speaks");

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
  assert.ok(/<relevant-concepts run="skill:alpha" relevant="1">/.test(oneBlock), oneBlock.slice(0, 200));
  assert.ok(oneBlock.includes(concepts.addressOf({ id: first.id, scope: "system" })), "the held concept is in it");
  // EXACTLY the set that was held: every address in the block is one that was held, and every held
  // address is in the block. That is what makes the emptiness above a real assertion and not a
  // tautology — the same look has to show one standing while another run's block is empty.
  const printed = [...oneBlock.matchAll(/concept:[a-z]+(?::[^\s]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
  assert.deepStrictEqual([...new Set(printed)], [concepts.addressOf({ id: first.id, scope: "system" })], `the block printed ${printed.length} addresses`);
  // THE OTHER RUN'S BLOCK CARRIES NO CONCEPT — it now carries the zeroth row instead of nothing at
  // all, and that is the distinction this assertion was always making: one run standing on one
  // concept, the other standing on none, told apart by the addresses and not by the character count.
  const otherBlock = loop.conceptNotes(runs(RUN_B), { by: PLACE });
  assert.deepStrictEqual(addressesIn(otherBlock), [], `the other run's block carries a concept: ${otherBlock.slice(0, 200)}`);
  assert.match(otherBlock, /run="skill:beta"/);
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
  assert.strictEqual((both.match(/<relevant-concepts/g) || []).length, 2, "two open runs did not produce two blocks");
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
  // Under d-the-fire-is-a-reminder the SECOND meeting is the shared REMINDER (these rows are met,
  // and drifted at p=.77 off an absorption at .42), and the replant writes the same append-only
  // ledger entry the body write did — which is why these assertions survive the design change.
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
  // REBUILT UNDER d-the-fire-is-a-reminder (2026-12-30): it used to budget-walk `compactionBlock`
  // over RUN_A's rows, and both halves of that died with the met-row tiers. RUN_A's rows were MET
  // by the ledger section above, and a met row renders no body at any budget — the walk would
  // count zero entries forever. And `compactionBlock` RECORDS, so the first unbudgeted probe would
  // itself meet every row and turn the control into its own fixture. So: FRESH never-delivered
  // holds under their own run (the overflow machinery now operates on unmet rows only, and these
  // are unmet), the split budget found through `conceptNotes` — which composes and writes nothing —
  // and ONE `compactionBlock` call at that budget, the real boundary door, judged on the store.
  //
  // THE BUDGET IS STILL DERIVED RATHER THAN GUESSED: the bodies are real system concepts and a
  // hand-picked number either carries all of them or none, which makes the control prove nothing
  // in both directions. Walking down from the unbudgeted render is self-adjusting against any
  // future wording change in the block's preamble.
  const RUN_OV = "skill:overflowing";
  worklist.writeRun(worklist.newRunId(), SESSION, [{ text: "one", state: "active" }], RUN_OV);
  const ovPool = live.slice(1).filter((c) => {
    const len = String(c.body || "").replace(/\s+/g, " ").trim().length;
    return len >= 200 && len <= 2000;
  });
  assert.ok(ovPool.length >= 2, "no two mid-sized system concepts to build the overflow control from");
  const ovPair = ovPool.slice(0, 2);
  for (const c of ovPair) assert.ok(concepts.hold({ id: c.id, scope: "system", run: RUN_OV, by: PLACE }).ok);
  const splitOf = (b) => {
    const txt = String(loop.conceptNotes(runs(RUN_OV), { by: PLACE, p: 0.5, budget: b }) || "");
    return (txt.match(/^- concept:/gm) || []).length;
  };
  assert.strictEqual(splitOf(null), 2, "both fresh holds must render unbudgeted, or there is no set to split");
  let splitBudget = null;
  for (let b = 1200; b >= 100; b -= 10) if (splitOf(b) === 1) { splitBudget = b; break; }
  // NOT A SILENT SKIP. If no budget splits the set the control is unbuildable and that is a finding,
  // never a reason to pass: a search that found nothing must fail here rather than assert on null.
  assert.ok(
    splitBudget !== null,
    "no budget between 100 and 1200 renders exactly one of the held concepts in full — the overflow control cannot be built, which is itself a change in the composer worth looking at",
  );
  const ovLedger = () => concepts.heldSets({ by: PLACE, run: RUN_OV }).runs[0].concepts;
  const tinyBefore = ovLedger().map((c) => [c.address, c.deliveries]);
  loop.compactionBlock({ runs: runs(RUN_OV), by: PLACE, now: T2 + 2, p: 0.5, budget: splitBudget });
  const tinyAfter = new Map(ovLedger().map((c) => [c.address, c.deliveries]));
  const grew = tinyBefore.filter(([a, d]) => tinyAfter.get(a) > d);
  const stood = tinyBefore.filter(([a, d]) => tinyAfter.get(a) === d);
  assert.ok(grew.length >= 1, "a tiny budget recorded nothing at all — the composition delivered no body");
  assert.ok(stood.length >= 1, `nothing overflowed at a ${splitBudget}-character budget, so this control proves nothing: ${JSON.stringify(tinyBefore)}`);
  ok(`an OVERFLOWED hold is named by address and NOT recorded as met — ${grew.length} delivered, ${stood.length} left standing at their old count, which is what keeps the re-injection sort unbribable`);

  // ── d-the-fire-is-a-reminder (2026-12-30, supersedes RFC-100 §4's met-row tiers) ─────────────
  //
  // "When you get handed it, it feels like you gotta do something about it. If you just take a
  // look, then you just decide." Injected content reads as a task, so a row the agent has ALREADY
  // MET is never re-enumerated: the gauge now decides SILENCE vs ONE SHARED REMINDER, never a
  // payload. A fresh met row (pointer tier) earns nothing at all — no line, no ledger record — and
  // every met row past that tier folds into one reminder with no body, no label, no address. The
  // positions are the measured ones from the superseded tier fixture: absorbed at .88/.7/.1 and
  // read at .9, the readings are .14/.56/.72 — one row under the pointer bar, two past it.
  {
    const RUN_S = "skill:sorted";
    const idS = worklist.newRunId();
    worklist.writeRun(idS, SESSION, [{ text: "one", state: "active" }], RUN_S);
    const three = live.slice(0, 3);
    for (const c of three) assert.ok(concepts.hold({ id: c.id, scope: "system", run: RUN_S, by: PLACE }).ok);
    const addr = (c) => concepts.addressOf({ id: c.id, scope: "system" });
    // THE STORE'S BODY, not the fixture's — an earlier section rewrites one of these on purpose.
    const bodyBit = (c) => String(concepts.lookup({ id: c.id, scope: "system" }).concept.body || "").replace(/\s+/g, " ").trim().slice(0, 40);
    // THE LEDGER, WRITTEN BY HAND THROUGH THE REAL RECORDER so the fixture cannot drift from the
    // field the composer reads.
    const T = 1798400000000;
    concepts.recordDeliveries([{ id: three[0].id, scope: "system", run: RUN_S, by: PLACE }], { moment: "boundary", at: T, p: 0.88 });
    concepts.recordDeliveries([{ id: three[1].id, scope: "system", run: RUN_S, by: PLACE }], { moment: "boundary", at: T + 50000, p: 0.7 });
    concepts.recordDeliveries([{ id: three[2].id, scope: "system", run: RUN_S, by: PLACE }], { moment: "boundary", at: T + 90000, p: 0.1 });

    const d1 = [];
    const block = loop.conceptNotes(runs(RUN_S), { by: PLACE, now: T + 100000, p: 0.9, delivered: d1 });
    assert.match(block, /^- REMINDER — \d+ concept/m, `no reminder line at all: ${block.slice(0, 300)}`);
    assert.match(block, /^- REMINDER — 2 concepts you have already met may have drifted/m, `the reminder does not count exactly the two drifted rows: ${block}`);
    assert.strictEqual((block.match(/^- REMINDER/gm) || []).length, 1, "the drifted rows got a reminder EACH instead of one shared line");
    assert.ok(!/These are the first meetings/.test(block), "a block with no unmet rows printed the first-meetings header");
    // NO body, NO label, NO address of any met row — fresh or drifted — appears anywhere, ever.
    assert.deepStrictEqual(addressesIn(block), [], `a met row's address leaked into the block: ${block}`);
    for (const c of three) {
      assert.ok(!block.includes(addr(c)), `a met row's address was re-enumerated: ${addr(c)}`);
      assert.ok(!block.includes(bodyBit(c)), `a met row's body was re-delivered: ${addr(c)}`);
    }
    // The reminder's two continuation lines: the dial syntax, and the curation invitation.
    assert.match(block, /concepts\(\{held:true\}\)/, "the reminder does not say how to look");
    assert.match(block, /dial any address verbatim/, "the reminder does not carry the dial syntax");
    assert.match(block, /moment to CURATE/, "the reminder does not invite curation");
    // THE LEDGER: the reminder IS the meeting for the drifted rows (the replant = "reminded"), and
    // a fresh row's silence writes NOTHING — recording one would move its clock for a payload it
    // never got.
    assert.deepStrictEqual(
      d1.map((d) => d.id).sort(),
      [three[1].id, three[2].id].sort(),
      `delivered records belong to the drifted rows and ONLY them — got ${JSON.stringify(d1)}`,
    );
    ok("FRESH MET ROWS ARE SILENT AND DRIFTED ONES SHARE ONE REMINDER — no body, label or address of any met row, the dial and curation lines ride it, and the ledger records exactly the drifted rows");

    // A RUN WHOSE UNMET SET IS EMPTY AND WHOSE MET ROWS ARE ALL FRESH IS SKIPPED ENTIRELY — no
    // empty block stands in the loop, and total silence writes no ledger record.
    concepts.recordDeliveries([{ id: three[1].id, scope: "system", run: RUN_S, by: PLACE }], { moment: "boundary", at: T + 95000, p: 0.88 });
    concepts.recordDeliveries([{ id: three[2].id, scope: "system", run: RUN_S, by: PLACE }], { moment: "boundary", at: T + 96000, p: 0.88 });
    const d2 = [];
    const silent = loop.conceptNotes(runs(RUN_S), { by: PLACE, now: T + 100000, p: 0.9, delivered: d2 });
    assert.strictEqual(silent, "", `an all-fresh met set still composed a block: ${silent.slice(0, 200)}`);
    assert.deepStrictEqual(d2, [], "total silence wrote a ledger record");
    ok("A RUN WITH NOTHING UNMET AND EVERY MET ROW FRESH IS SKIPPED ENTIRELY — no block, no record");

    // THE NEGATIVE CONTROL: unmet and drifted-met rows in ONE block. The first meeting renders in
    // full; the met rows' bodies and addresses appear NOWHERE in it. Doc-less on purpose, so the
    // address census below can be exact.
    const fourth = live.slice(3).find(
      (c) =>
        String(c.body || "").replace(/\s+/g, " ").trim().length >= 60 &&
        !(c.docs && [].concat(c.docs).filter(Boolean).length) &&
        !three.some((t) => t.id === c.id),
    );
    assert.ok(fourth, "no doc-less system concept to stand in as the unmet row");
    assert.ok(concepts.hold({ id: fourth.id, scope: "system", run: RUN_S, by: PLACE }).ok);
    const d3 = [];
    // No `p`: an unknown absorption point grades as the full drift, so all three met rows are in
    // the reminder while the fourth is a first meeting — both kinds in one composition.
    const mixed = loop.conceptNotes(runs(RUN_S), { by: PLACE, delivered: d3 });
    assert.match(mixed, /<relevant-concepts run="skill:sorted" relevant="4">/);
    assert.match(mixed, /These are the first meetings/, "the header must print when unmet rows exist");
    const a4 = concepts.addressOf({ id: fourth.id, scope: "system" });
    assert.ok(mixed.includes(a4), "the unmet row's address is not in the block");
    assert.ok(mixed.includes(bodyBit(fourth)), "the unmet row's body is not in the block");
    assert.deepStrictEqual(addressesIn(mixed), [a4], `an address other than the unmet row's appears: ${JSON.stringify(addressesIn(mixed))}`);
    for (const c of three) {
      assert.ok(!mixed.includes(addr(c)), `a met row's address appears beside the first meeting: ${addr(c)}`);
      assert.ok(!mixed.includes(bodyBit(c)), `a met row's body appears beside the first meeting: ${addr(c)}`);
    }
    assert.match(mixed, /^- REMINDER — 3 concepts you have already met may have drifted/m);
    const entryLines = mixed.split("\n").filter((l) => l.startsWith("- ") && !l.startsWith("- REMINDER"));
    assert.strictEqual(entryLines.length, 1, `a met row got an entry line of its own: ${JSON.stringify(entryLines)}`);
    // And both kinds of meeting are recorded: the body for the unmet row, the replant for the met.
    assert.deepStrictEqual(
      d3.map((d) => d.id).sort(),
      [fourth.id, ...three.map((t) => t.id)].sort(),
      `the mixed block must record the first meeting AND the three replants: ${JSON.stringify(d3)}`,
    );
    ok("UNMET AND DRIFTED-MET IN ONE BLOCK — the first meeting renders whole, the met rows appear NOWHERE except as the reminder's count, and both kinds of meeting reach the ledger");
  }

  // ── RFC-100 §3 · WEIGHT, under d-the-fire-is-a-reminder (2026-12-30) ─────────────────────────
  //
  // The weight half that SURVIVES is the store's: how an authored weight reaches the row (the
  // both-lists trap, the sub-unit band, max-across-authors). What died with §4's met-row tiers is
  // weight grading a met row's PAYLOAD — a met row now earns silence or the shared reminder, so
  // the one thing weight decides at composition is WHEN a row crosses from one to the other: a
  // heavier met row crosses into the reminder sooner than a weight-1 peer at the same window
  // distance. Asserted on one set with identical ledgers and clocks, one row weighted, so the only
  // variable is the weight.
  {
    const stal = require("../electron/agents/staleness.cjs");
    const RUN_W = "skill:weighted";
    const idW = worklist.newRunId();
    worklist.writeRun(idW, SESSION, [{ text: "one", state: "active" }], RUN_W);
    const pair = live.slice(0, 2);
    const addrW = (c) => concepts.addressOf({ id: c.id, scope: "system" });
    // COLLECTED THROUGH THE REAL PATH so the weight arrives the way an author writes it — on the row's
    // `as` entry, per via, which is where `heldSets` reads it from.
    for (const c of pair) assert.ok(concepts.hold({ id: c.id, scope: "system", run: RUN_W, by: PLACE }).ok);
    const holdsFile = JSON.parse(fs.readFileSync(path.join(tmp, "concept-holds.json"), "utf8"));
    const rowsW = Array.isArray(holdsFile) ? holdsFile : holdsFile.holds;
    for (const r of rowsW) if (r.run === RUN_W && r.id === pair[1].id) r.as = [{ via: "rfc:RFC-W", relationship: "the heavy one", weight: 3 }];
    fs.writeFileSync(path.join(tmp, "concept-holds.json"), JSON.stringify(Array.isArray(holdsFile) ? rowsW : { ...holdsFile, holds: rowsW }, null, 2));
    const seen = concepts.heldSets({ by: PLACE, run: RUN_W }).runs[0].concepts;
    assert.strictEqual(seen.find((c) => c.id === pair[1].id).weight, 3, "the authored weight did not survive the row shape — the both-lists trap");
    assert.strictEqual(seen.find((c) => c.id === pair[0].id).weight, 1, "an unweighted row did not default to 1");

    // THE SUB-UNIT HALF, AND IT IS HERE BECAUSE ITS ABSENCE HID A REAL DEFECT UNDER A GREEN SUITE.
    // Every weight this file asserted was ABOVE 1 (3, and absent-defaults-to-1), so a `Math.max(1, …)`
    // seed in the derivation floored every sub-unit weight to 1 and nothing went red for days. §3's own
    // pressed claim proves `weight 0.5 reads .2816 and earns a pointer` and the parse admits [0.1, 10],
    // so a sole author writing 0.5 must REACH the row — the band is the contract, not a floor at 1.
    // Found by the first authored weight in the system, 2026-12-26.
    for (const r of rowsW) if (r.run === RUN_W && r.id === pair[0].id) r.as = [{ via: "rfc:RFC-L", relationship: "the light one", weight: 0.5 }];
    fs.writeFileSync(path.join(tmp, "concept-holds.json"), JSON.stringify(Array.isArray(holdsFile) ? rowsW : { ...holdsFile, holds: rowsW }, null, 2));
    const subUnit = concepts.heldSets({ by: PLACE, run: RUN_W }).runs[0].concepts;
    assert.strictEqual(
      subUnit.find((c) => c.id === pair[0].id).weight,
      0.5,
      "a sole author's sub-unit weight was floored — the Math.max(1, …) seed is back, and it makes §3's proven 0.5 case unreachable from any real row",
    );
    // AND THE MAX SEMANTICS MUST SURVIVE THE FIX: a weightless author beside a 0.5 one is ASSERTING the
    // default, so the row is 1. This is the case a naive `Math.min` or a plain average would get wrong,
    // and it is why dropping the seed is the whole change rather than replacing the comparison.
    for (const r of rowsW)
      if (r.run === RUN_W && r.id === pair[0].id)
        r.as = [{ via: "rfc:RFC-L", relationship: "the light one", weight: 0.5 }, { via: "rfc:RFC-D", relationship: "a second author, no weight" }];
    fs.writeFileSync(path.join(tmp, "concept-holds.json"), JSON.stringify(Array.isArray(holdsFile) ? rowsW : { ...holdsFile, holds: rowsW }, null, 2));
    assert.strictEqual(
      concepts.heldSets({ by: PLACE, run: RUN_W }).runs[0].concepts.find((c) => c.id === pair[0].id).weight,
      1,
      "a weightless author beside a sub-unit one did not read 1 — writing no weight IS asserting the default, and max across authors is the pressed decision",
    );
    // Restore the light row to unweighted for the ripening assertions below, which need it bare.
    for (const r of rowsW) if (r.run === RUN_W && r.id === pair[0].id) delete r.as;
    fs.writeFileSync(path.join(tmp, "concept-holds.json"), JSON.stringify(Array.isArray(holdsFile) ? rowsW : { ...holdsFile, holds: rowsW }, null, 2));

    // IDENTICAL LEDGERS, so the clocks cannot explain any difference between the two rows.
    const TW = 1798600000000;
    for (const c of pair)
      concepts.recordDeliveries([{ id: c.id, scope: "system", run: RUN_W, by: PLACE }], { moment: "boundary", at: TW, p: 0.5 });
    // NEAR: off an absorption at .5 the base reading at p=.65 is ~.16 — pointer for the weight-1
    // row, which is SILENCE now, and ~.49 for the ×3 row — past the pointer bar, so it is the
    // reminder's whole count. Neither compose below records, so both reads are off one ledger.
    const dNear = [];
    const near = loop.conceptNotes(runs(RUN_W), { by: PLACE, now: TW + 1000, p: 0.65, delivered: dNear });
    assert.match(near, /^- REMINDER — 1 concept you have already met may have drifted/m, `at the near distance only the heavy row should have crossed: ${near.slice(0, 300)}`);
    assert.deepStrictEqual(addressesIn(near), [], `the reminder named an address: ${near}`);
    assert.deepStrictEqual(dNear.map((d) => d.id), [pair[1].id], `the replant must record the heavy row and ONLY it: ${JSON.stringify(dNear)}`);
    // FAR: at p=.78 the base reading is ~.38, past the pointer bar unweighted — both have crossed.
    const dFar = [];
    const far = loop.conceptNotes(runs(RUN_W), { by: PLACE, now: TW + 2000, p: 0.78, delivered: dFar });
    assert.match(far, /^- REMINDER — 2 concepts you have already met may have drifted/m, `at the far distance both rows should have crossed: ${far.slice(0, 300)}`);
    assert.deepStrictEqual(dFar.map((d) => d.id).sort(), pair.map((c) => c.id).sort());
    assert.strictEqual(stal.weigh(0.2, 3), 0.6000000000000001, "the multiplier itself moved");
    ok("A HEAVIER MET ROW CROSSES FROM SILENCE INTO THE REMINDER SOONER — at the same window distance the ×3 row is the reminder's whole count while the weight-1 peer is still silent, further out both have crossed, and no body, label or address rides either read");
  }

  // ── d-the-fire-is-a-reminder (2026-12-30, supersedes RFC-100 §5's reabsorb-entire payload) ───
  //
  // §5's two clocks drove a payload ramp that ended in the subject handed back ENTIRE past the bar.
  // His ruling supersedes the payload: a row the agent has already met NEVER gets its body
  // re-delivered — at any drift, including a whole Δ — because anything handed reads as a task.
  // What a drifted met row earns is the shared reminder; the look and the deciding are the agent's.
  // The replant (recording the reminder) is what stops it recomposing forever, and the FIRE — the
  // turn-end carrier for rows past Δ — is the same reminder with the fired wording, no store read,
  // no bodies, no addresses.
  {
    const RUN_R = "skill:reabsorbing";
    const idR = worklist.newRunId();
    worklist.writeRun(idR, SESSION, [{ text: "one", state: "active" }], RUN_R);
    // THE LONGEST BODY IN THE STORE — the row the superseded design would have handed back entire,
    // so it is the strongest subject for "the body appears nowhere": if any payload re-delivered,
    // this one would. Read off the STORE because an earlier section rewrites a body on purpose.
    const subject = [...concepts.read().filter((r) => r.scope === "system")]
      .sort((a, b) => String(b.body || "").length - String(a.body || "").length)[0];
    const subjBody = String(subject.body || "").replace(/\s+/g, " ").trim();
    assert.ok(subjBody.length > loop.HELD_BODY, `no stored concept is longer than the ${loop.HELD_BODY}-character clip, so a re-delivery would be invisible (longest is ${subjBody.length})`);
    assert.ok(concepts.hold({ id: subject.id, scope: "system", run: RUN_R, by: PLACE }).ok);
    const subjAddr = concepts.addressOf({ id: subject.id, scope: "system" });
    const subjBit = subjBody.slice(0, 40);
    const T = 1798500000000;

    // FIRST ACQUAINTANCE deep in the window, then a DRIP OF TOUCHES — the exact ledger the
    // superseded reabsorb payload used to fire from, written through the real recorder.
    concepts.recordDeliveries([{ id: subject.id, scope: "system", run: RUN_R, by: PLACE }], { moment: "collection", at: T, p: 0.1 });
    for (let i = 1; i <= 4; i += 1)
      concepts.recordDeliveries([{ id: subject.id, scope: "system", run: RUN_R, by: PLACE }], { moment: "nudge", at: T + i * 1000, p: 0.2 + i * 0.01 });

    // FRESH DISTANCES: total silence — the run's block is SKIPPED, not emptied (contract 4).
    for (const pos of [0.3, 0.6]) {
      assert.strictEqual(
        loop.conceptNotes(runs(RUN_R), { by: PLACE, now: T + 9000, p: pos }),
        "",
        `a fresh met row composed a block at p=${pos}`,
      );
    }
    // DRIFTED — including the unknown-absorption read, which grades as the full drift: the reminder
    // and NEVER the body, whatever the old ramp would have paid at this distance.
    for (const pos of [0.9, null]) {
      const b = loop.conceptNotes(runs(RUN_R), { by: PLACE, now: T + 10000, p: pos });
      assert.match(b, /^- REMINDER — 1 concept you have already met may have drifted/m, `no reminder at drift p=${pos}: ${b.slice(0, 200)}`);
      assert.ok(!/RE-ABSORB/.test(b) && !/here it is entire/.test(b), `the superseded reabsorb payload is back at p=${pos}`);
      assert.ok(!b.includes(subjBit), `a met row's body was re-delivered at p=${pos}`);
      assert.ok(!b.includes(subjAddr), `a met row's address was printed at p=${pos}`);
      assert.deepStrictEqual(addressesIn(b), [], `an address rode the reminder at p=${pos}: ${b}`);
    }
    ok("A MET ROW NEVER GETS ITS BODY RE-DELIVERED AT ANY DRIFT — fresh it is silence, drifted it is the one reminder, and the entire-body ramp §5 built is gone: no body, no label, no address, whatever the clocks read");

    // THE REPLANT: the reminder IS the meeting. Recording it moves the row's clock, so the next
    // read at a fresh distance is silence again — without the record it would recompose at every
    // moment forever, which is the trade the decision wrote down.
    const dR = [];
    loop.conceptNotes(runs(RUN_R), { by: PLACE, now: T + 10000, p: 0.9, delivered: dR });
    assert.strictEqual(dR.length, 1, `the reminder reported ${dR.length} deliveries for one drifted row`);
    assert.ok(!dR[0].moment, "a reminder replant stamped its own moment — the recording door names it");
    loop.recordMeeting(concepts, dR, { moment: "boundary", at: T + 11000, p: 0.9 });
    const rowR = concepts.heldSets({ by: PLACE, run: RUN_R }).runs[0].concepts[0];
    assert.strictEqual(rowR.deliveredAt.at(-1).p, 0.9, "the replant did not reach the ledger");
    assert.strictEqual(
      loop.conceptNotes(runs(RUN_R), { by: PLACE, now: T + 12000, p: 0.92 }),
      "",
      "a replanted row kept recomposing the reminder from the old clock",
    );
    ok("THE REMINDER IS THE MEETING — recorded as reminded, it moves the clock and the row goes silent again instead of recomposing forever");

    // THE FIRE (contract 3): the same four-part reminder with the fired wording, the runs the rows
    // stand under, and NOTHING of the rows themselves — no body, no address, no store lookup.
    const firedRows = [
      { id: subject.id, scope: "system", run: RUN_R },
      { chunk: "corpus:handbook:claims.md#the-drift-section", run: "skill:other" },
    ];
    const fire = loop.firedBlock({ rows: firedRows });
    assert.match(fire, /^<relevant-concepts type="fire" fired="2">/);
    assert.match(fire, /^- REMINDER — 2 concepts you have already met fired: each has drifted a whole Δ/m);
    assert.match(fire, /\(standing under: skill:reabsorbing, skill:other\)/);
    assert.ok(fire.trimEnd().endsWith("</relevant-concepts>"), `the fire's block is unclosed: ${fire}`);
    assert.match(fire, /concepts\(\{held:true\}\)/, "the fired reminder lost the dial line");
    assert.match(fire, /moment to CURATE/, "the fired reminder lost the curation invitation");
    assert.ok(!fire.includes(subjAddr) && !fire.includes(subjBit), "the fire re-handed a body or an address");
    assert.ok(!fire.includes("corpus:handbook"), "the fire printed a pinned passage's address");
    assert.deepStrictEqual(addressesIn(fire), []);
    // The `store` arg is DEAD by contract — a store that explodes on any read must change nothing.
    const poison = new Proxy({}, { get() { throw new Error("firedBlock read the store it was told to ignore"); } });
    assert.strictEqual(loop.firedBlock({ rows: firedRows, store: poison }), fire, "the store arg is not ignored");
    assert.strictEqual(loop.firedBlock({ rows: [] }), "", "an empty fire composed a block");
    assert.strictEqual(loop.firedBlock(), "", "no args must compose nothing");
    ok("THE FIRE IS A REMINDER — the fired wording, the latch count, the runs it stands under, and not one body, label, address or store read");
  }

  // ── RFC-100 §4 · c-standing-on-nothing-is-said — THE ZEROTH ROW ──────────────────────────────
  //
  // No second watcher: a sourced run with no holds reads S=1 from birth and the moments that already
  // fire deliver it. The claim is that bare emptiness is never the answer — the agent is told WHICH
  // empty it is and what to do about it.
  {
    const RUN_0 = "skill:empty";
    const id0 = worklist.newRunId();
    worklist.writeRun(id0, SESSION, [{ text: "one", state: "active" }], RUN_0);
    const bare = loop.conceptNotes(runs(RUN_0), { by: PLACE, p: 0.3 });
    assert.match(bare, /<relevant-concepts run="skill:empty" relevant="0">/);
    assert.match(bare, /standing on NOTHING/);
    assert.match(bare, /No document is attached to it at all/);
    // THE MOVE, not just the diagnosis. A status line with no move is what teaches an agent to skip
    // the block, and all three doors are named because they are three different acts.
    assert.match(bare, /attach\(\{kind, ref\}\)/);
    assert.match(bare, /concepts\(\{hold\}\)/);
    assert.match(bare, /`relevant`/);
    assert.deepStrictEqual(addressesIn(bare), [], "the zeroth row put a concept in front of the agent");
    ok("A SOURCED RUN STANDING ON NOTHING IS TOLD SO AT THE MOMENTS THAT ALREADY FIRE — which empty it is, and the three moves, with no concept smuggled in to fill the space");

    // A REPORT IS NOT MATERIAL, and this is the half that would read as a false positive: a run that
    // attached its own account would otherwise be told "nothing is attached", which is wrong, or be
    // counted as standing on something, which is worse.
    worklist.attach(id0, { kind: "report", ref: "some-account.md", by: RUN_0 });
    const accounted = loop.conceptNotes(runs2(RUN_0), { by: PLACE, p: 0.3 });
    assert.match(accounted, /Nothing it carries is material/);
    assert.match(accounted, /report some-account\.md/);
    assert.match(accounted, /what a run PRODUCED, never what it stands on/);
    ok("...and a run carrying only its own ACCOUNT is told that is not material — a report is the commonest attachment there is, so counting one would turn 'I filed my account' into 'I have attached my material'");

    // THE OTHER EMPTY: it carries real material and still stands on nothing, which is a fact about
    // those documents rather than about the run — and the honest answer names them and the door.
    worklist.attach(id0, { kind: "rfc", ref: "RFC-000", by: RUN_0 });
    const attached = loop.conceptNotes(runs2(RUN_0), { by: PLACE, p: 0.3 });
    assert.match(attached, /carries rfc RFC-000 and collected nothing from them/);
    assert.match(attached, /declare no concepts|refused stanza|nobody has indexed/);
    ok("ATTACHED AND STILL EMPTY IS THE HARDER EMPTY — the documents are named, the four readings are named as the possibilities, and the door that says which is named rather than guessed at on the hot path");

    // AND COLLECTING REAL HOLDS IS WHAT ENDS THE TELLING — the claim's own last clause, which is the
    // one an implementation can satisfy by never stopping.
    assert.ok(concepts.hold({ id: live[0].id, scope: "system", run: RUN_0, by: PLACE }).ok);
    const filled = loop.conceptNotes(runs(RUN_0), { by: PLACE, p: 0.3 });
    assert.ok(!/standing on NOTHING/.test(filled), `the telling did not stop once a hold arrived: ${filled.slice(0, 200)}`);
    assert.ok(filled.includes(concepts.addressOf({ id: live[0].id, scope: "system" })));
    ok("...and ONE real hold ends the telling — the clause an implementation satisfies by never stopping, so it is the one worth checking");
  }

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
  assert.ok(/<relevant-concepts/.test(composed), "the held block did not stand beside it");
  assert.ok(composed.indexOf(NOTE) < composed.indexOf("<relevant-concepts"), "the new block displaced the written one rather than standing beside it");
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
  // THE ADDRESSES AGAIN, for the same reason as above — and worth saying what this call is: a run
  // that has CLOSED never reaches this composer in production (both moment doors filter through
  // `partitionEnded`, and `openRunsFor` excludes it), so passing one here is the test reaching past
  // the gate on purpose to check the store half. What it proves is that the set went, not that the
  // composer refuses a closed run — which is the caller's job and is asserted where the callers are.
  const afterClose = loop.conceptNotes(runs(RUN_A), { by: PLACE });
  assert.deepStrictEqual(addressesIn(afterClose), [], `the closed run still composes a concept: ${afterClose.slice(0, 200)}`);
  assert.ok(loop.conceptNotes(runs(RUN_B), { by: PLACE }).includes("skill:beta"), "the open run stopped composing");
  ok("and the agent's side agrees: nothing stands for the closed run, everything still stands for the open one");

  // ── THE ACQUAINTANCE DEBT — held and never delivered is a DEBT, and the drain is finite ──────
  //
  // His ruling, 2026-12-29: "they add the concepts themselves, but they never get them delivered.
  // I don't like that." Measured the same day: a collection of 13 was cut at 3 by the collection
  // budget and no later moment fired for the session in over an hour — ten rows standing at
  // "never delivered" with nothing owing them anything. The drain pays that debt at the turn
  // boundary in installments and goes SILENT at zero, which is what keeps it from being the
  // per-turn channel RFC-099 §5 retired.
  const RUN_C = "skill:acq";
  const idC = worklist.newRunId();
  worklist.writeRun(idC, SESSION, [{ text: "one", state: "active" }], RUN_C);
  const four = live.slice(0, 4);
  for (const c of four) {
    const h = concepts.hold({ id: c.id, scope: "system", run: RUN_C, by: PLACE });
    assert.ok(!h.refused, `the fixture hold was refused: ${h.why}`);
  }
  const acqD1 = [];
  const acqB1 = loop.acquaintanceBlock({ runs: runs(RUN_C), by: PLACE, delivered: acqD1 });
  assert.ok(/type="acquaintance"/.test(acqB1), `the drain's block does not say what it is: ${acqB1.slice(0, 160)}`);
  assert.ok(/never been delivered/.test(acqB1), "the preamble does not say why these rows are here");
  assert.ok(acqD1.length >= 1, "the drain composed a block and reported delivering nothing");
  let rounds = 0;
  let block = acqB1;
  let dd = acqD1;
  while (block) {
    loop.recordMeeting(concepts, dd, { moment: "acquaintance", at: Date.now(), p: 0.5 });
    rounds += 1;
    assert.ok(rounds <= 10, "the drain never converges — the debt is not being paid down");
    dd = [];
    block = loop.acquaintanceBlock({ runs: runs(RUN_C), by: PLACE, delivered: dd });
  }
  const setC = concepts.heldSets({ by: PLACE, run: RUN_C }).runs.find((r) => r.run === RUN_C);
  assert.ok(setC.concepts.every((c) => c.deliveries >= 1), "the drain went silent while a row was still unmet");
  assert.strictEqual(loop.acquaintanceBlock({ runs: runs(RUN_C), by: PLACE }), "", "a met row rode the acquaintance channel");
  // d-the-fire-is-a-reminder: paying the debt must not DROP the holds — the store still says all
  // four stand — but the moments channel no longer re-enumerates met rows, so what it owes them now
  // is at most the shared reminder (these rows read without a position, which grades as drifted),
  // never an address.
  assert.strictEqual(setC.concepts.length, 4, "paying the debt dropped holds from the store");
  const stillStanding = loop.conceptNotes(runs(RUN_C), { by: PLACE });
  assert.deepStrictEqual(addressesIn(stillStanding), [], "a met row was re-enumerated by the moments channel");
  assert.match(stillStanding, /^- REMINDER — 4 concepts you have already met may have drifted/m, `four met rows read without a position must fold into one reminder: ${stillStanding.slice(0, 300)}`);
  ok(`the acquaintance drain delivered every unmet row whole in ${rounds} installment(s), went silent at zero, and the holds still stand — behind the reminder now, never re-enumerated`);

  // A NEW HAND-HOLD REOPENS THE DEBT BY EXACTLY ONE — the case his ruling was about: an agent that
  // looked something up cold and took it up itself is OWED the body at the next boundary.
  const fifth = live[4];
  const h5 = concepts.hold({ id: fifth.id, scope: "system", run: RUN_C, by: PLACE });
  assert.ok(!h5.refused, h5.why);
  const acqD2 = [];
  const acqB2 = loop.acquaintanceBlock({ runs: runs(RUN_C), by: PLACE, delivered: acqD2 });
  assert.strictEqual(acqD2.length, 1, `a fresh hand-hold should be the whole debt — delivered ${acqD2.length}`);
  assert.ok(acqB2.includes(fifth.id), "the drain delivered a different row than the one just held");
  loop.recordMeeting(concepts, acqD2, { moment: "acquaintance", at: Date.now(), p: 0.6 });
  assert.strictEqual(loop.acquaintanceBlock({ runs: runs(RUN_C), by: PLACE }), "", "the paid debt did not go silent");
  ok("a hand-hold taken mid-run reopens the debt by exactly one and is met at the next boundary — held now means it WILL be delivered");

  // AND THE INSTALLMENT EDGE ITSELF — the exact place the live bug lived: a budget that cuts the
  // block must leave the remainder UNMET (owed next round), never silently met. Forced with a
  // budget sized for roughly one body.
  const RUN_D = "skill:acq-edge";
  worklist.writeRun(worklist.newRunId(), SESSION, [{ text: "one", state: "active" }], RUN_D);
  for (const c of live.slice(0, 4)) assert.ok(!concepts.hold({ id: c.id, scope: "system", run: RUN_D, by: PLACE }).refused);
  // One round per TURN in production — no loop saves a round that delivers nothing. So the two
  // properties are: every round delivers AT LEAST ONE body however small the budget (the progress
  // guarantee), and a round's cut rows stay owed, paid by LATER rounds without re-delivering met
  // ones. Driven to empty exactly as the boundary would, one round at a time.
  const metIds = new Set();
  let edgeRounds = 0;
  for (;;) {
    const edgeD = [];
    const edgeB = loop.conceptNotes(runs(RUN_D), { by: PLACE, only: "unmet", budget: 900, delivered: edgeD });
    if (!edgeB) break;
    edgeRounds += 1;
    assert.ok(edgeRounds <= 8, "the 900-char drain never converges");
    assert.ok(edgeD.length >= 1, `a round delivered NOTHING under a tight budget — the progress guarantee is gone and this row would starve forever`);
    assert.ok(edgeD.length < 4, `a 900-char budget delivered all 4 bodies at once — the budget is not cutting`);
    assert.ok(edgeD.every((e) => !metIds.has(e.id)), "an installment re-delivered a met row instead of the remainder");
    for (const e of edgeD) metIds.add(e.id);
    loop.recordMeeting(concepts, edgeD, { moment: "acquaintance", at: Date.now(), p: 0.5 });
  }
  assert.strictEqual(metIds.size, 4, `the drain went silent with ${4 - metIds.size} row(s) never met`);
  ok(`a tight budget paid the debt in ${edgeRounds} installments — at least one body per round, never a re-delivery, silent only when all 4 were met`);
}

const done = () => {
  for (const c of SCRATCH) vectors.drop(c);
  vectors.stop();
};

main().then(
  () => {
    done();
    const after = guard.snapshot(WATCH);
    const verdict = guard.compare(before, after, tmp);
    assert.deepStrictEqual(verdict.leaked, [], `THIS SUITE WROTE INTO HIS STORE — the pins did not hold: ${verdict.leaked.join(", ")}`);
    assert.deepStrictEqual(verdict.myFiles, [], `THIS SUITE LEFT A FILE IN HIS STORE: ${verdict.myFiles.join(", ")}`);
    if (verdict.report) console.log(verdict.report);
    // AND THE HOLDS FILE, WHICH THIS LINE USED TO CLAIM AND NEVER CHECKED. `concept-holds.json` was
    // named in WATCH.files — and `compare` reads `records` and `dirs` and never `files` at all, so
    // the most contended file in the store was listed, snapshotted, and asked nothing. The message
    // said it was unchanged. Attributed now, by the `by` on each row, the same way the concept half
    // is attributed: this suite's rows are a leak, anybody else's are somebody working.
    const holdsVerdict = guard.holdsCompare(liveHoldsBefore, guard.liveHolds(), { mine: PLACE });
    assert.deepStrictEqual(holdsVerdict.leaked, [], `THIS SUITE WROTE INTO HIS HOLDS FILE — rows under \`by: ${PLACE}\` appeared there: ${holdsVerdict.leaked.join(", ")}`);
    if (holdsVerdict.report) console.log(holdsVerdict.report);
    ok(`his concepts.json, his collection and all three directory listings are unchanged, and no row in his holds file is attributable to this suite (${holdsVerdict.foreign.length} foreign row(s) moved while it ran)`);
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
