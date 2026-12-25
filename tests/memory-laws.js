// smoke:memory-laws — RFC-099 slice 2. THE GATE'S SECOND AND THIRD LAWS, AND THE SCAN THAT IS GONE.
//
// Three things land in this slice and each one fails differently, so each gets its own fixture:
//
//   · THE EDGE LAW — a memory states one or more edges, refused constructively when it states none.
//   · THE CAP — a bound on how much is tied to one subject, which BRANCHES on whether that subject
//     has been written up: no document and the record is the trigger, a document and the record was
//     never a memory at all but an update to the chapter.
//   · THE `mentions` SCAN, DELETED — and this is the one worth the most care, because its absence is
//     invisible from outside. A save whose body names three other concepts must come back with the
//     ties it DECLARED and no others, and the only way that assertion means anything is if the body
//     genuinely names concepts the old scan would have matched. So the fixture plants them.
//
// WHAT THIS SLICE DOES NOT PROVE, stated rather than left to be noticed: that four stated ties are
// KEPT. Slice 2 is the gate; the write still lands in the observation store and slice 4 is what makes
// the memory shape the default and persists its edges. What is provable here is that the law does not
// collapse a floor into a cap — four edges satisfy it, and the cap checks all four targets rather than
// the first — and that is asserted below.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// THE CAP IS PINNED TO THREE BEFORE THE MODULE LOADS, which is two facts in one line: the suite stays
// fast (three embeddings instead of thirteen), and the env door his approval needs is exercised rather
// than asserted. A bound nobody can move cannot be measured against, and the first week's refusals are
// the evidence deciding whether these laws are law or default.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "memory-laws-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "memory-laws-spec";
process.env.AUTOBOT_MEMORY_CAP = "3";
fs.mkdirSync(scratch, { recursive: true });

const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SCOPE = "project:spec";
const body = (who) =>
  `${who} is a record about how the indexing pass reads a document's stanza, written long enough to ` +
  `clear the floor and to give the embedder something with real shape in it.`;

assert.equal(concepts.MEMORY_CAP, 3, "the cap is read from the environment, so the week-one bound is movable");
ok("the cap comes from the environment — his approval's evidence needs a bound somebody can move");

// ── THE WORLD ────────────────────────────────────────────────────────────────────────────────────
console.log("  ..  planting four concepts and nothing else");
concepts.write([]);
try { vectors.drop(concepts.COLLECTION()); } catch {}

const save = (id, extra = {}) =>
  concepts.save({ id, scope: SCOPE, label: id, body: body(id), ...extra });

for (const id of ["stanza-reader", "chunk-cutter", "span-aligner", "written-up-thing"]) await save(id);
// One of them has a HOME — its docs= resolves — which is what makes the cap's second branch reachable.
await save("written-up-thing", { docs: ["corpus:how-we-work:registration.md#A gap is written into the OTHER project's repo"] });
assert.equal(concepts.enumerate({ scope: SCOPE }).count, 4, "precondition: four concepts, no memories");
ok("precondition — four concepts and not one memory, so every count below starts from a known world");

// ── THE EDGE LAW ─────────────────────────────────────────────────────────────────────────────────
const edgeless = concepts.edgeLaw({ scope: SCOPE });
assert.ok(edgeless, "a memory stating no edge is refused");
assert.equal(edgeless.law, "edge", "and the refusal names which law it broke");
assert.match(edgeless.why, /ONE OR MORE/, "the sentence says one or more and not 'the required edge'");
assert.match(edgeless.accepts, /relates-to/, "and names the permitted weak verb, so the bar is reachable");
assert.match(edgeless.accepts, /already exists/, "an edge to something that already exists is enough");
ok("AN EDGELESS MEMORY IS REFUSED WITH A WAY FORWARD — the law, the sentence, and what would satisfy it");

assert.equal(concepts.edgeLaw({ scope: SCOPE, relations: [{ verb: "relates-to", to: "concept:stanza-reader" }] }), null);
ok("and the CONTROL — one edge satisfies it, so the refusal above is a law and not a wall");

// ONE OR MORE, NEVER EXACTLY ONE. A floor read as a cap is how a record tying three subjects together
// arrives naming one of them, so the four-edge case is asserted rather than assumed.
const four = {
  scope: SCOPE,
  relations: ["stanza-reader", "chunk-cutter", "span-aligner"].map((t) => ({ verb: "relates-to", to: `concept:${t}` })),
  uses: [{ ref: "concept:written-up-thing" }],
};
assert.equal(concepts.edgeLaw(four), null, "four stated ties satisfy the law");
assert.equal(concepts.capLaw(four), null, "and none of the four is over the bound in an empty world");
ok("FOUR TIES SATISFY IT AND NOTHING PREFERS THE SINGLE — the law is a floor, asserted as one");

// ── THE CAP, FIRST BRANCH: NO DOCUMENT, SO THE RECORD IS THE TRIGGER ─────────────────────────────
console.log("  ..  tying three memories to one subject, which is the pinned bound");
for (const i of [1, 2, 3])
  await save(`memory-${i}`, { kind: "memory", relations: [{ verb: "relates-to", to: "concept:stanza-reader" }] });

assert.equal(concepts.memoryEdgesOn({ id: "stanza-reader", scope: SCOPE }), 3, "counted BY EDGE, not by filing home");
ok("the count is of the memories whose stated edges POINT AT the subject — the tie is what is measured");

const capped = concepts.capLaw({ scope: SCOPE, relations: [{ verb: "relates-to", to: "concept:stanza-reader" }] });
assert.ok(capped, "the next one is refused");
assert.equal(capped.law, "cap");
assert.equal(capped.subject, "concept:project:spec:stanza-reader", "the refusal names WHICH subject");
assert.equal(capped.tied, 3, "and how much is tied to it");
assert.equal(capped.cap, 3, "and the bound it crossed, so the number is not a mystery");
assert.match(capped.why, /nothing has been written up/, "no document yet — so the next thing owed is the write-up");
assert.match(capped.accepts, /write the chapter/, "and the refusal says so in those words");
assert.ok(!capped.document, "with no document there is no address to hand back");
ok("TOO MUCH ABOUT ONE SUBJECT IS REFUSED WITH THE REASON — the subject, the count, and the write-up owed");

// ── THE CAP, SECOND BRANCH: THE SUBJECT HAS A HOME, SO THIS WAS NEVER A MEMORY ───────────────────
// The branch a bare cap would miss, and most of the traffic once a subject has been written up.
console.log("  ..  the same bound reached on a subject whose docs= resolves");
for (const i of [4, 5, 6])
  await save(`memory-${i}`, { kind: "memory", relations: [{ verb: "relates-to", to: "concept:written-up-thing" }] });

const amend = concepts.capLaw({ scope: SCOPE, relations: [{ verb: "relates-to", to: "concept:written-up-thing" }] });
assert.ok(amend, "refused on the same count");
assert.match(amend.why, /WRITTEN UP/, "but for a different reason — the subject already has a chapter");
assert.match(amend.why, /never a memory, it is an update/, "so what the agent holds is an update, not a record");
assert.equal(
  amend.document,
  "corpus:how-we-work:registration.md#A gap is written into the OTHER project's repo",
  "and the refusal HANDS BACK the address rather than telling the agent no",
);
assert.match(amend.accepts, /amend corpus:how-we-work/, "named in the sentence too, so a reader does not have to find the field");
ok("A WRITTEN-UP SUBJECT HANDS BACK ITS DOCUMENT — the branch a rate limit cannot have");

// ── BOTH LAWS, IN THE ORDER A READER WOULD ASK THEM ──────────────────────────────────────────────
const both = concepts.memoryLaws({ scope: SCOPE });
assert.equal(both.law, "edge", "nothing is asked about the cap until the record is about something at all");
ok("the edge question comes first — a record about nothing cannot be too much about one thing");

// ── THE REFUSAL IS RECORDED, AND THE BODY IS NOT IN IT ────────────────────────────────────────────
concepts.logRefusal({ law: "edge", scope: SCOPE, concept: "stanza-reader", title: "a title", why: edgeless.why });
const logged = concepts.refusals({ law: "edge" });
assert.equal(logged.length, 1, "one refusal, recorded");
assert.equal(logged[0].concept, "stanza-reader", "carrying the concept the save was filing under");
assert.ok(logged[0].ts > 0, "and when");
assert.ok(!("body" in logged[0]) && !("text" in logged[0]), "and NOT the refused text — the question is about the law");
ok("REFUSALS ARE RECORDED — his approval makes the first week of them the evidence, and a title is enough to go back on");

// ── AND THE SCAN IS GONE, WHICH IS THE ASSERTION THAT NEEDS THE MOST CARE ────────────────────────
// Its absence is invisible from outside, so the body below genuinely names two other concepts by id,
// boundary-matched the way the old scan matched them — "chunk-cutter." wearing a full stop was exactly
// the case that scan was written to catch. If anything still infers, this is where it shows.
const ctx = require("../electron/agents/context.cjs");
const scopes = { default: SCOPE, allowed: [SCOPE], by: "memory-laws" };
const before = concepts.relations({ id: "stanza-reader", scope: SCOPE }).out.length;
const saved = await ctx.remember(scopes, {
  concept: "stanza-reader",
  title: "a note naming other concepts in its prose",
  text: "This mentions chunk-cutter. It also mentions span-aligner, and written-up-thing besides.",
  scope: SCOPE,
});
assert.ok(saved && saved.id, `the save succeeded: ${JSON.stringify(saved).slice(0, 200)}`);
const after = concepts.relations({ id: "stanza-reader", scope: SCOPE }).out;
assert.equal(
  after.length,
  before,
  `NO TIE WAS GUESSED — the body names three concepts and the record gained none: ${JSON.stringify(after.map((e) => e.ref))}`,
);
assert.ok(!after.some((e) => e.verb === "mentions"), "and not one `mentions` edge anywhere on it");
ok("NO TIE IS EVER GUESSED FOR AN AGENT — three names in the prose, zero inferred edges, measured through the real verb");

console.log(`\n${n} assertions, all green — RFC-099 slice 2: the gate's two laws, and the scan that no longer guesses`);
try { vectors.drop(concepts.COLLECTION()); } catch {}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
process.exit(0);
