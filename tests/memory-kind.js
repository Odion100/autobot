// smoke:memory-kind — RFC-099 slice 1. THE KIND SPLITS THE INSTRUMENTS, AND THE FILTER IS ON THE
// LISTING RATHER THAN ON THE WALK.
//
// Slice 1 lands before anything writes a memory, deliberately: a memory written before the filter
// exists is a memory in the vocabulary, and no later filter puts that back. So this suite declares
// memory records through the ordinary `save` door — which is all slice 1 needs, because `kind` is a
// field on the concept record and not a second block shape — and reads every instrument the design's
// table names.
//
// THE WORLD IS BUILT SO EVERY FILTER HAS SOMETHING TO FIND, which is the only way these assertions
// are worth running. `headOf` takes the LAST token of an id, so all four records here end in
// `-thing` and therefore share one head: without the filter, the two memories would be reported as
// name collisions against both concepts AND against each other, and `converging` would compare four
// bodies instead of two. The two concepts colliding on that same head is the CONTROL — a finding
// that must still be reported, or "no findings about memories" would be indistinguishable from an
// instrument that stopped finding anything at all.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// The root and the collection are both read PER CALL in concepts.cjs (RFC-091's d-concept-root-pin),
// so pinning them here reaches the module however it was loaded. Pinned before the require anyway,
// because that is the rule that cannot be got wrong by accident.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "memory-kind-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "memory-kind-spec";
fs.mkdirSync(scratch, { recursive: true });

const concepts = require("../electron/agents/concepts.cjs");
const geometry = require("../electron/agents/geometry.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SCOPE = "project:spec";
const body = (who) =>
  `${who} is a record about how the indexing pass reads a document's stanza, written long enough to ` +
  `clear the floor and to give the embedder something with real shape in it.`;

// ── THE WORLD ────────────────────────────────────────────────────────────────────────────────────
console.log("  ..  declaring two concepts and two memories, all four sharing one head");
concepts.write([]);
try { vectors.drop(concepts.COLLECTION()); } catch {}

const declared = [];
for (const [id, kind, rel] of [
  ["subject-thing", undefined, null],
  ["sibling-thing", undefined, null],
  ["remembered-thing", "memory", "concept:subject-thing"],
  ["corroborating-thing", "memory", "concept:subject-thing"],
]) {
  declared.push(
    await concepts.save({
      id,
      scope: SCOPE,
      label: id,
      body: body(id),
      ...(kind ? { kind } : {}),
      ...(rel ? { relations: [{ verb: "relates-to", to: rel, relationship: "what this record is about" }] } : {}),
    }),
  );
}

// SILENCE IS "concept", WHICH IS WHAT MAKES THIS LAND WITHOUT A MIGRATION. The first two records
// named no kind at all — exactly the shape of every row already in the live store.
assert.equal(declared[0].concept.kind, "concept", "a record naming no kind is vocabulary");
assert.equal(declared[2].concept.kind, "memory", "a record naming kind=memory keeps it through normalize");
ok("the kind survives normalize, and SILENCE reads concept — no migration over rows written before this");

// A PRECONDITION, RETURNED AS A FIELD AND ASSERTED. The space is what `converging` and `ask` read,
// so if the embedding model is not on disk every assertion below about them would pass or fail for a
// reason that has nothing to do with the filter.
assert.ok(
  declared.every((d) => d.indexed && d.indexed.ok),
  `the embedding model is on disk and all four records are in the space: ${JSON.stringify(declared.map((d) => d.indexed))}`,
);
ok("precondition — all four bodies are genuinely embedded, so the space reads below are not vacuous");

// ── THE LISTING IS FILTERED, AND SAYS SO ─────────────────────────────────────────────────────────
const listed = concepts.enumerate({ scope: SCOPE });
assert.deepEqual(
  listed.concepts.map((c) => c.id).sort(),
  ["sibling-thing", "subject-thing"],
  `a scope listing is the curated vocabulary: ${JSON.stringify(listed.concepts.map((c) => c.id))}`,
);
assert.equal(listed.count, 2, "and the count counts the vocabulary");
ok("A VOCABULARY READ STAYS A VOCABULARY — the memories are not in the listing however many there are");

assert.equal(listed.memories, 2, "the listing says how many memories it held back");
ok("and it SAYS the filter ran — a small vocabulary and a filtered one read identically otherwise");

// ── THE WALK IS NOT FILTERED, IN EITHER DIRECTION ────────────────────────────────────────────────
const atSubject = concepts.relations({ id: "subject-thing", scope: SCOPE });
const incomingIds = atSubject.in.map((e) => e.from.id).sort();
assert.deepEqual(
  incomingIds,
  ["corroborating-thing", "remembered-thing"],
  `walking to the subject shows the memories tied to it: ${JSON.stringify(incomingIds)}`,
);
assert.ok(
  atSubject.in.every((e) => e.from.kind === "memory"),
  "and names each one a memory rather than leaving a reader to guess",
);
ok("REACHABLE FROM ITS SUBJECT — the walk reaches memories and says which of the inbound edges they are");

const atMemory = concepts.relations({ id: "remembered-thing", scope: SCOPE });
assert.equal(atMemory.concept.kind, "memory", "the walk to a memory says what it is");
assert.deepEqual(
  atMemory.out.map((e) => e.to && e.to.id),
  ["subject-thing"],
  "and from the memory the concept it named is reachable",
);
ok("and reachable IN THE OTHER DIRECTION — from the memory to the concept it named");

assert.ok(concepts.lookup({ id: "remembered-thing", scope: SCOPE }).found, "an address naming a memory resolves");
ok("an ADDRESS is not a listing — lookup answers for a memory, which is the door the walk goes through");

// ── THE SPACE COMPARES THE VOCABULARY AND NOTHING ELSE ───────────────────────────────────────────
const conv = concepts.converging({ scope: SCOPE, min: 0.99 });
assert.equal(
  conv.compared,
  2,
  `the duplicate engine compared the two concept bodies and not the four: compared=${conv.compared}`,
);
ok("THE DUPLICATE ENGINE EXCLUDES MEMORIES — two bodies compared, not four, through a filter that already existed");

// ── THE FINDINGS PASS, BOTH HALVES ───────────────────────────────────────────────────────────────
const found = geometry.findings({ scope: SCOPE, min: 0.99 });
const collisions = (found.findings || []).filter((f) => f.kind === "name-collision");
assert.equal(collisions.length, 1, `exactly one collision, between the two concepts: ${JSON.stringify(found.findings)}`);
assert.deepEqual(
  collisions[0].concepts.map((c) => c.id).sort(),
  ["sibling-thing", "subject-thing"],
  "and it is the two concepts, which is the control",
);
ok("the CONTROL fires — two concepts sharing a head are still reported, so silence about memories means something");

const mentionsAMemory = (found.findings || []).some((f) =>
  (f.concepts || []).some((c) => c.id === "remembered-thing" || c.id === "corroborating-thing"),
);
assert.ok(!mentionsAMemory, `no finding is about a memory: ${JSON.stringify(found.findings)}`);
ok("and the NAME-COLLISION half is filtered too — it reads the rows directly, so converging's filter never covered it");

// ── A QUESTION ANSWERS OUT OF THEM, AND SAYS WHICH ───────────────────────────────────────────────
const asked = await concepts.ask({ question: "how does the indexing pass read a document's stanza", scope: SCOPE, k: 10 });
const byId = new Map(asked.results.map((r) => [r.id, r]));
assert.ok(byId.has("remembered-thing"), `a question reaches what was remembered: ${JSON.stringify([...byId.keys()])}`);
assert.equal(byId.get("remembered-thing").kind, "memory", "and says it is a memory");
assert.equal(byId.get("subject-thing").kind, "concept", "while a definition still reads as one");
ok("ASKING STILL ANSWERS OUT OF THEM — and the answer tells a definition from somebody's dated observation");

// ── NEAREST IS A VOCABULARY SUGGESTION ───────────────────────────────────────────────────────────
// The miss text and §2's constructive refusal both say "did you mean" — offering a memory there
// would propose filing a definition under an observation.
const missNearMemory = concepts.lookup({ id: "remembered-thinX", scope: SCOPE });
assert.equal(missNearMemory.found, false, "precondition: that id is a miss");
assert.ok(
  !missNearMemory.near.some((x) => x.id === "remembered-thing"),
  `a miss one character from a MEMORY does not offer it: ${JSON.stringify(missNearMemory.near)}`,
);
const missNearConcept = concepts.lookup({ id: "subject-thinX", scope: SCOPE });
assert.ok(
  missNearConcept.near.some((x) => x.id === "subject-thing"),
  `the CONTROL — a miss one character from a CONCEPT does offer it: ${JSON.stringify(missNearConcept.near)}`,
);
ok("nearest suggests the vocabulary only — proved against a control, so the filter is not just an empty list");

console.log(`\n${n} assertions, all green — RFC-099 slice 1: the kind splits the instruments, and the filter is on the listing`);
try { vectors.drop(concepts.COLLECTION()); } catch {}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
process.exit(0);
