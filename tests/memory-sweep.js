// smoke:memory-sweep — RFC-099 slice 3. A MEMORY GOES WHEN ITS LAST SUBJECT GOES, AND ONLY THEN.
//
// Four claims land here and three of them are guards rather than features, which decides the shape of
// this suite: every positive assertion is paired with the case that must NOT happen.
//
//   · THE ROT ITSELF — the last edge collects. Proved against its own boundary in one world: a memory
//     about one subject goes, a memory about two subjects loses one of them and STANDS.
//   · THE TELLING — the count rides the removal's own answer, so whoever retired the concept learns
//     what went in the same breath instead of finding a smaller number later.
//   · NO CLOCK — an aged memory nobody ever read is put in front of the sweep and is still there.
//     This is the claim that makes automatic deletion safe to agree to, so it is asserted directly
//     rather than inferred from the absence of a timer in the source.
//   · NO CASCADE — a memory tied to a memory that is collected does NOT go with it. An automatic
//     sweep one hop too long would delete records whose subjects are alive, silently, and every
//     other assertion in this file would still pass.
//
// AND THE SWEEP IS MEASURED THROUGH `replaceFrom`, THE DOOR CONCEPTS ACTUALLY LEAVE BY, not by
// calling collect() with a hand-made list. collect() decides and the caller writes, so a suite that
// only called the decider would prove the rule and say nothing about whether a removal applies it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "memory-sweep-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "memory-sweep-spec";
fs.mkdirSync(scratch, { recursive: true });

const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SCOPE = "project:spec";
const HOME = "swept.md";
const body = (who) =>
  `${who} is a record about how the indexing pass reads a document's stanza, written long enough to ` +
  `clear the floor and to give the embedder something with real shape in it.`;
const tie = (to, verb = "relates-to") => ({ verb, to: `concept:${to}`, relationship: "what this record is about" });
const has = (id) => !!concepts.lookup({ id, scope: SCOPE }).found;

// A memory is declared through the ordinary save door, which is all slice 3 needs: `kind` is a field
// on the record and the sweep reads the record, not the verb that wrote it.
const memory = (id, relations, extra = {}) =>
  concepts.save({ id, scope: SCOPE, kind: "memory", label: id, body: body(id), relations, ...extra });

// THE SUBJECTS ARE HOMED TO A DOCUMENT and the memories are NOT. That asymmetry is the fixture's
// whole point: `replaceFrom` only ever touches rows homed to the source it is called for, so the
// memories can never be removed by the replace directly — if one is gone afterwards, the sweep is
// the only thing that can have taken it.
const subject = (id) =>
  concepts.save({ id, scope: SCOPE, label: id, body: body(id), home: HOME });

// ── THE WORLD ────────────────────────────────────────────────────────────────────────────────────
console.log("  ..  two subjects homed to one document, and four memories that are not");
concepts.write([]);
try { vectors.drop(concepts.COLLECTION()); } catch {}

await subject("stanza-reader");
await subject("chunk-cutter");

// about ONE subject — the one that must go
await memory("about-the-reader", [tie("stanza-reader")]);
// about BOTH — the boundary: it loses one edge and must stand
await memory("about-both", [tie("stanza-reader"), tie("chunk-cutter")]);
// AGED AND NEVER READ, about a subject nothing in this run removes — the no-clock control. Its `at`
// is pushed back two years through the record itself, which is the only timestamp the sweep could
// possibly consult.
await memory("ancient-and-unread", [tie("chunk-cutter")]);
const rows = concepts.readForWrite();
const aged = rows.find((r) => r.id === "ancient-and-unread");
aged.at = Date.now() - 1000 * 60 * 60 * 24 * 730;
concepts.write(rows);
// TIED TO A MEMORY, not to a concept — the cascade control. `about-the-reader` is collected below,
// and this record must survive that, because a second hop is what the design forbids.
await memory("about-a-memory", [tie("about-the-reader")]);

assert.equal(concepts.enumerate({ scope: SCOPE }).count, 2, "precondition: two concepts in the vocabulary");
assert.equal(concepts.enumerate({ scope: SCOPE }).memories, 4, "precondition: four memories beside them");
ok("precondition — two subjects and four memories, so every assertion below starts from a known world");

// ── THE REMOVAL: the document keeps one subject and drops the other ───────────────────────────────
console.log("  ..  re-declaring the document with only chunk-cutter, so stanza-reader leaves");
const w = await concepts.replaceFrom(HOME, [
  { id: "chunk-cutter", scope: SCOPE, label: "chunk-cutter", body: body("chunk-cutter") },
]);
assert.ok(w.ok, `the replace ran: ${JSON.stringify(w).slice(0, 200)}`);
assert.deepEqual(w.retired, [`concept:${SCOPE}:stanza-reader`], "exactly one concept left the store");
ok("the removal happened at the real door — one subject retired by a document that stopped declaring it");

// ── CLAIM · THE LAST EDGE COLLECTS, AND AN EARLIER ONE DOES NOT ──────────────────────────────────
assert.ok(!has("about-the-reader"), "the memory about the departed subject is gone");
ok("A MEMORY GOES WHEN ITS LAST SUBJECT GOES — nothing it was about is left, so neither is it");

assert.ok(has("about-both"), "the memory about two subjects is still there");
const both = concepts.relations({ id: "about-both", scope: SCOPE });
assert.equal(both.out.length, 2, "and it keeps BOTH stated edges — the sweep collects records, never edges");
assert.ok(
  both.out.some((e) => e.to && e.to.id === "chunk-cutter"),
  "the surviving edge still resolves to the subject that stayed",
);
ok("AND AN EARLIER EDGE DOES NOT — two subjects minus one stands, which is the boundary in the same look");

// ── CLAIM · NO CLOCK ─────────────────────────────────────────────────────────────────────────────
assert.ok(has("ancient-and-unread"), "the two-year-old memory nobody ever read is still there");
assert.equal(
  concepts.dials({ id: "ancient-and-unread", scope: SCOPE }).length,
  0,
  "and it is genuinely unread — no dial was ever logged against it, so age is the only thing it has",
);
ok("NO RECORD IS EVER DROPPED BY A CLOCK — two years old, never read, put in front of the sweep, still there");

// ── CLAIM · NO CASCADE ───────────────────────────────────────────────────────────────────────────
assert.ok(has("about-a-memory"), "the memory tied to the collected memory did NOT go with it");
ok("COLLECTING ONE RECORD COLLECTS NOTHING ELSE — the removal stopped at one hop, which is the design's line");

// ── CLAIM · THE REMOVAL TELLS ────────────────────────────────────────────────────────────────────
assert.equal(w.memoriesCollected, 1, `the answer says how many went: ${JSON.stringify(w.memoriesCollected)}`);
assert.deepEqual(w.collected, [`concept:${SCOPE}:about-the-reader`], "and WHICH, so the number can be checked");
ok("NOTHING DISAPPEARS SILENTLY — the count and the addresses ride the removal's own answer");

// ── AND A REMOVAL THAT TAKES NOTHING SAYS SO ─────────────────────────────────────────────────────
// A zero that is ABSENT cannot be read as "nothing went", so the field is asserted present at zero.
const quiet = await concepts.replaceFrom(HOME, [
  { id: "chunk-cutter", scope: SCOPE, label: "chunk-cutter", body: body("chunk-cutter") },
]);
assert.equal(quiet.memoriesCollected, 0, "a replace that retires nothing collects nothing");
assert.ok("memoriesCollected" in quiet, "and the field is PRESENT at zero rather than spread away");
assert.ok(has("about-both") && has("ancient-and-unread") && has("about-a-memory"), "all three survivors stand");
ok("a removal that takes nothing SAYS nothing went — the zero is present, so a reader can tell it from silence");

// ── AN ALIAS IS NOT A DEPARTURE ──────────────────────────────────────────────────────────────────
// merge retires a name onto the survivor's alias list, so a memory tied to the retired name still
// resolves — its subject moved rather than left. Asserted because the design names maintenance as a
// trigger and this is the case that looks like one and is not.
console.log("  ..  retiring chunk-cutter into a survivor by merge, which is a move and not a departure");
await subject("the-cutter");
const m = await concepts.merge({ from: "chunk-cutter", into: "the-cutter", scope: SCOPE });
assert.ok(m.ok, `the merge ran: ${JSON.stringify(m).slice(0, 160)}`);
assert.ok(m.aliases.includes("chunk-cutter"), "the retired name lands on the survivor's alias list");
assert.ok(has("about-both"), "and the memory tied to the retired NAME is still there");
assert.ok(concepts.lookup({ id: "chunk-cutter", scope: SCOPE }).found, "because that name still reaches a concept");
ok("AN ALIAS IS NOT A DEPARTURE — a merged subject still resolves, so nothing about it is collected");

console.log(`\n${n} assertions, all green — RFC-099 slice 3: the last edge collects, a clock never does, and nothing cascades`);
try { vectors.drop(concepts.COLLECTION()); } catch {}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
process.exit(0);
