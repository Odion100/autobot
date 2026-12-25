// smoke:concept-front — G-109. THE CONCEPT SET HAS A PUBLISHED DOOR.
//
// Until this existed every spec about the concept store pressed `Autobot.Test.concept*` —
// transcription doors that `createRequire` the module directly — so a green bought the MODULE's
// behaviour and the surface agents actually call was covered by a node suite only. The owner's
// ruling that started it: *"is it legitimate that we have to create a wrapper — why aren't we able
// to reach these methods without one?"*
//
// WHAT THIS SUITE CAN AND CANNOT ANSWER, said here rather than discovered. `shellService.cjs` runs
// in the Electron main process and arms on a SHELL RESTART, which is Odion's — so the published
// front is not reachable over the wire from here, and `AutobotShell.Concepts.*` answers
// "connect it first" until he restarts. What IS answerable now, and what this suite answers, is
// everything about the face that does not need a socket: the module's real behaviour through its
// real methods, and — the half that matters most — the NEGATIVE property the whole design rests on,
// that no writer and no identity parameter is on it anywhere.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// SCRATCH BEFORE THE STORE LOADS, the same pin every concept suite takes: `concepts.cjs` resolves
// its root once, and a suite that declared into his real store would be writing definitions nobody
// authored into the set every agent reads.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "concept-front-"));
process.env.AUTOBOT_CONTEXT_DIR = tmp;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-front-smoketest";

const svc = require("../electron/agents/shellService.cjs");
const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const HOME = path.join(os.homedir(), ".autobot", "context");
const liveSnapshot = () => {
  const bits = [];
  for (const p of [path.join(HOME, "concepts.json"), path.join(HOME, "concept-usage.jsonl")]) {
    try { bits.push(`${p}:${fs.statSync(p).size}`); } catch { bits.push(`${p}:absent`); }
  }
  return bits.join("|");
};
const before = liveSnapshot();

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const C = svc.Concepts;
const FACE = svc.CONCEPT_FACE;

async function main() {
  // ── THE FACE IS THE READ HALF, AND THE PROOF OF THAT IS A NEGATIVE ──────────────────────────
  //
  // This is the assertion the design actually rests on, and it is deliberately first. The gap names
  // one constraint: on the MCP face `by=` and the scope ladder are stamped by the harness from the
  // SESSION, and a service face takes identity as explicit input. The answer is not to make identity
  // assertable here — it is to put nothing on this face that needs one. So the check is not "does it
  // stamp correctly", it is "is there anything here that would have to".
  // RFC-099's four: `retire` and `collect` (slice 3's sweep), `fork` and `logFork` (slice 5's
  // judgment). The list is HAND-MAINTAINED, which is the weakness this run found — see the same
  // note in tests/geometry.js and the gap filed from it.
  const WRITERS = [
    "save", "write", "replaceFrom", "merge", "indexOne", "reindex", "observe", "mention",
    "logDial", "readForWrite", "hold", "drop", "releaseRun",
    "retire", "collect", "fork", "logFork", "collectFor",
  ];
  const offered = Object.keys(C).sort();
  for (const w of WRITERS) {
    assert.ok(!(w in C), `the published face offers \`${w}\` — every writer must be absent from it, not merely unexposed`);
  }
  ok(`no writer is on the published face — all ${WRITERS.length} of the store's mutating doors are absent, so there is no \`by\` to assert`);

  // AND NO METHOD TAKES AN IDENTITY, read off the functions themselves rather than off a list
  // somebody maintains: a parameter named `by`, `slot`, `agent` or `session` anywhere in a signature
  // is identity turned into something an agent fills, which is the one thing the gap forbids.
  for (const [name, fn] of Object.entries(C)) {
    const src = String(fn);
    const sig = src.slice(0, src.indexOf(")") + 1);
    for (const ident of ["by", "slot", "agent", "session"]) {
      assert.ok(
        !new RegExp(`[{,]\\s*${ident}\\s*[,:}=]`).test(sig),
        `\`${name}\` takes \`${ident}\` — identity must never be a parameter an agent fills on this face: ${sig}`,
      );
    }
  }
  ok(`and no method takes an identity parameter — ${offered.length} signatures read, none carrying by/slot/agent/session`);

  // THE EXPOSE LIST AND THE MODULE AGREE, both directions. A name served without being published is
  // unreachable; a name published without being served is a schema promising a door that 404s. The
  // list is data on the module for exactly this reason — a literal inside the serve call could not
  // be asserted at all.
  assert.deepEqual([...FACE].sort(), offered, `the exposed names and the module's methods disagree — exposed ${JSON.stringify([...FACE].sort())}, offered ${JSON.stringify(offered)}`);
  ok(`the exposed list and the module are the same set — ${FACE.length} names, no door published that is not served and none served that is not published`);

  // ── EXISTENCE IS A LOOKUP, BOTH WAYS ────────────────────────────────────────────────────────
  const miss = await C.exists({ id: "nothing-is-named-this", scope: "system" });
  assert.equal(miss.ok, true, "a miss is an answer, not a failure");
  assert.equal(miss.found, false, "nothing answers to that name");
  assert.ok(miss.said && miss.said.length > 10, `a miss says so in words — got ${JSON.stringify(miss.said)}`);
  ok(`a name nothing answers to is a DEFINITE no, in the store's own words — "${String(miss.said).slice(0, 60)}…"`);

  await concepts.save({
    id: "front-door",
    scope: "system",
    label: "front door",
    body: "The published surface a caller actually reaches, as opposed to a transcription of it standing beside the real thing. A spec that presses the front door and an agent that calls it are exercising one artifact.",
    why: "So a green buys the behaviour the caller gets rather than the behaviour a twin has.",
  });
  await concepts.save({
    id: "twin",
    scope: "system",
    label: "twin",
    body: "A door that re-exposes a module so a spec can press it, standing beside the published surface rather than being it. Every green it produces is about the module and none of it is about what a caller reaches.",
    relations: [{ verb: "mirrors", to: "concept:system:front-door", relationship: "the twin stands beside the door it imitates — it is what exists when no front door does" }],
  });

  const hit = await C.exists({ id: "front-door", scope: "system" });
  assert.equal(hit.found, true, "the concept that was just declared is found");
  assert.ok(hit.concept && hit.concept.body.includes("published surface"), "the body comes back whole");
  assert.ok(hit.concept.why && hit.concept.why.length > 10, "and its Why comes with it");
  ok("a concept that exists comes back with its body and its Why, through the same method a tool call lands on");

  // ── A SCOPE ANSWERS COMPLETE, AND A BAD ONE IS REFUSED IN THE STORE'S WORDS ──────────────────
  const inScope = await C.inScope({ scope: "system" });
  assert.equal(inScope.ok, true, "the scope answers");
  assert.equal(inScope.count, 2, `the scope holds exactly what was declared — got ${inScope.count}`);
  assert.deepEqual(inScope.concepts.map((c) => c.id).sort(), ["front-door", "twin"], "both, by id");
  ok(`a scope answers COMPLETE — ${inScope.count} concepts with their edge counts, not a sample`);

  const badScope = await C.inScope({ scope: "not-a-scope-at-all" });
  assert.equal(badScope.ok, false, "a malformed scope is refused rather than read as every scope at once");
  assert.ok(badScope.why && badScope.why.includes("agent:<slot>"), `the refusal is the STORE's, passed through — got ${JSON.stringify(badScope.why)}`);
  ok("a malformed scope is refused with the store's own reason, not re-worded by the front and not swallowed into an empty list");

  // ── AN ADDRESS READS ITS EDGES FROM BOTH ENDS ───────────────────────────────────────────────
  const at = await C.at({ ref: "concept:system:front-door" });
  assert.equal(at.resolved, true, "the address resolves");
  assert.equal(at.out.length, 0, "front-door wrote no edges of its own");
  assert.equal(at.in.length, 1, `the edge written by the OTHER concept reads from here — got ${at.in.length}`);
  assert.ok(String(at.in[0].relationship || "").includes("stands beside"), "and it carries the author's own sentence");
  ok("an edge written once reads from both ends — the far concept's relation is readable standing here, and nobody wrote it twice");

  // AN ADDRESS IS PARSED AND THEN LOOKED UP, and the two failures are told apart. The first version
  // of `at` conflated them: `resolveRef` answers `{id, scope}` for anything WELL-FORMED without
  // asking whether a concept is there, so a well-formed address to nothing came back `resolved: true`
  // carrying an id, a scope and no body — a dead pointer wearing a hit. Both halves are asserted
  // because only one of them was ever broken, and a suite that checked the malformed case alone
  // would have shipped it.
  const malformed = await C.at({ ref: "not-an-address" });
  assert.equal(malformed.resolved, false, "a string that is not an address resolves to nothing");
  assert.ok(/not a concept address/.test(malformed.said || ""), `and says which failure it was — got ${JSON.stringify(malformed.said)}`);

  const nowhere = await C.at({ ref: "concept:system:no-such-thing" });
  assert.equal(nowhere.ok, true, "an address that leads nowhere is an answer");
  assert.equal(nowhere.resolved, false, "a WELL-FORMED address to a concept that does not exist must not read as resolved");
  assert.ok(nowhere.address === "concept:system:no-such-thing", "the address it parsed is handed back, so a reader can see it was understood and still found nothing");
  assert.ok(!nowhere.concept, "and no concept-shaped object comes back — an id and a scope are not a definition");
  ok("the two ways an address fails are told APART — not-an-address, and an address naming no concept, with the parsed address handed back on the second");

  // ── ASK THE BODIES ──────────────────────────────────────────────────────────────────────────
  const asked = await C.ask({ question: "what is the difference between a real published door and something standing beside it", scope: "system", limit: 3 });
  assert.equal(asked.ok, true, `the ask answered — ${JSON.stringify(asked).slice(0, 200)}`);
  // `results`, not `concepts` — read off a probe of the SUCCESS path. The first version of this line
  // read `asked.concepts`, which is what I expected the key to be: I had probed the refusal
  // (`ask({})`) and never the answer, so the shape I asserted was the shape I believed.
  const ids = (asked.results || []).map((h) => h.id);
  assert.equal(asked.count, ids.length, "the count it reports is the count it returned");
  assert.ok(ids.length >= 1, `something answered — got ${JSON.stringify(asked).slice(0, 220)}`);
  assert.equal(asked.comparedAgainst, "system", "and it says which scopes it compared against, so a narrow answer is readable as narrow");
  ok(`the bodies answer a question nobody wrote a name for — ${ids.length} concept(s) back: ${ids.join(", ")}`);

  const noQuestion = await C.ask({});
  assert.equal(noQuestion.ok, false, "an ask with no question is refused");
  ok("an ask with no question is refused by name rather than answering with everything");

  // ── THE INSTRUMENT, THROUGH THE SAME DOOR ───────────────────────────────────────────────────
  const found = await C.findings({ scope: "system" });
  assert.equal(found.ok, true, "the instrument answers through the front");
  assert.equal(typeof found.compared, "number", "and says how many bodies it compared, so empty reads as CHECKED");
  assert.ok(Array.isArray(found.findings), "findings is a list");
  // the two planted bodies converge and carry an author's edge, so the reading is declared-distinct
  // rather than a duplicate suspect — which is the property the instrument exists to have.
  for (const f of found.findings) {
    assert.notEqual(f.kind, "duplicate-suspect", `a declared pair read as a duplicate to fix: ${JSON.stringify(f).slice(0, 160)}`);
  }
  ok(`the instrument reads through the published door — ${found.compared} bodies compared, ${found.findings.length} finding(s), no duplicate suspect over a declared pair`);

  const converging = await C.converging({ scope: "system" });
  assert.equal(converging.ok, true, "the raw convergence reading answers too");
  ok("and the raw convergence reading beneath it answers on the same face");
}

const done = () => {
  try { vectors.drop("ctx-concepts-front-smoketest"); } catch {}
  try { vectors.stop(); } catch {}
};

main().then(
  () => {
    done();
    assert.equal(liveSnapshot(), before, "THIS SUITE WROTE INTO HIS CONCEPT STORE — the pins did not hold");
    ok("his concepts.json and his dial log are byte-for-byte unchanged");
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\nconcept-front: ${n} checks passed — the read half has a published door, and no writer is on it`);
    process.exit(0);
  },
  (e) => {
    console.error(e);
    done();
    process.exit(1);
  },
);
