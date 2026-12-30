// smoke:chunk-instances — RFC-100 §7. THE CHUNK IS AN INSTANCE TOO — NAMELESS, AND AUTHORED EDGES
// ARE WHY IT EXISTS.
//
// A search returns chunks and a chunk is a dead end: an address, a vector, and nothing to walk. The
// three claims are three separate looks — walk-from-derived, write-and-keep, and never-crowd — and
// the second one carries the storage rule from BOTH sides, which is the half a suite usually skips:
// written-on passages have a row, and passages nobody wrote on store nothing.
//
// THE PINS GO ON BEFORE ANY REQUIRE. docs.cjs reads AUTOBOT_CORPORA into a const at module load.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-inst-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(tmp, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-chunk-inst";
process.env.AUTOBOT_CORPORA = path.join(tmp, "corpora.json");
process.env.AUTOBOT_DOCUMENTS = path.join(tmp, "documents.json");
// BEFORE THE REQUIRE, like every other pin here — worklist.cjs reads its directory into a const at
// module load, so a pin set inside main() lands after the module has already decided where to write.
process.env.AUTOBOT_WORKLISTS_DIR = path.join(tmp, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const CORPUS_ROOT = path.join(tmp, "book");
fs.mkdirSync(CORPUS_ROOT, { recursive: true });
fs.writeFileSync(
  path.join(CORPUS_ROOT, "method.md"),
  [
    "# The method",
    "",
    "Opening prose that belongs to no section of its own.",
    "",
    "## What a claim is",
    "",
    "A statement somebody can check, written so the check is obvious.",
    "",
    "## Why the word is ordinary",
    "",
    "Because a word of art needs a glossary and a glossary is a second document.",
    "",
    "## How a claim is walked",
    "",
    "You read the statement, then you go and look.",
    "",
  ].join("\n"),
);
fs.writeFileSync(process.env.AUTOBOT_CORPORA, JSON.stringify([{ name: "book", root: CORPUS_ROOT, glob: "**/*.md" }], null, 2));

const LIVE = path.join(os.homedir(), ".autobot", "context", "instances.json");
const liveBefore = fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent";

const concepts = require("../electron/agents/concepts.cjs");
const instances = require("../electron/agents/instances.cjs");
const ctx = require("../electron/agents/context.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

const tool = ctx.toolsFor({ slot: "chunker", projectCode: "book" }).find((t) => t.name === "concepts");
const say = async (args) => String((((await tool.handler(args, {})).content || [])[0] || {}).text || "");

const A = "corpus:book:method.md#What a claim is";
const B = "corpus:book:method.md#Why the word is ordinary";
const C = "corpus:book:method.md#How a claim is walked";
const TOP = "corpus:book:method.md#The method";

async function main() {
  // ── 1 · c-a-search-hit-can-be-walked-from ────────────────────────────────────────────────────
  //
  // Where it sits, and NOTHING stored for it. The second half is the one worth asserting on disk:
  // the whole design turns on 600 chunks not becoming 600 records.
  await concepts.save({
    id: "claim",
    scope: "project:book",
    label: "claim",
    body: "A statement somebody can check.",
    docs: [A],
  });
  const dialled = await say({ ref: A });
  assert.match(dialled, /a passage, 2 of 4 in method\.md, at heading depth 2/);
  assert.match(dialled, /PART OF: corpus:book:method\.md#The method/);
  assert.match(dialled, /AFTER: corpus:book:method\.md#The method/);
  assert.match(dialled, /BEFORE: corpus:book:method\.md#Why the word is ordinary/);
  // THE TYPE IS THE `docs=` JOIN REVERSED — the chunk is an instance OF the concept whose docs=
  // names it, which is a join that already existed and had never been read in this direction.
  assert.match(dialled, /DOCUMENTS: concept:project:book:claim/);
  assert.match(dialled, /NOTHING IS STORED FOR IT/);
  // ON DISK, not in the sentence: the store must be empty of chunk rows after a dial.
  assert.strictEqual(instances.all().filter((r) => r.kind === "chunk").length, 0, "the dial minted a record");
  ok("DIALING A PASSAGE SAYS WHERE IT SITS WITH NOTHING STORED — its parent heading, the passage before and after, its position in the document, and the concept whose docs= names it, with the store still holding zero chunk rows");

  // THE ENDS OF THE DOCUMENT ARE STATED, not left as absent fields a reader has to interpret.
  const first = await say({ ref: TOP });
  assert.match(first, /PART OF: nothing — it is a top-level heading/);
  assert.match(first, /AFTER: nothing — it is the first passage in the document/);
  const last = await say({ ref: C });
  assert.match(last, /BEFORE: nothing — it is the last passage in the document/);
  assert.match(last, /DOCUMENTS: no concept's docs= names this passage/);
  ok("...and the ENDS of the document say so in words — first, last, top-level, and untyped are each stated rather than left as an absent field a reader has to read as nothing");

  // A RENAMED HEADING IS A POINTER FAULT, never an empty answer. The position is derived from the
  // file, so the file is the thing that can make the address stale.
  const missed = await say({ ref: "corpus:book:method.md#A heading nobody wrote" });
  assert.match(missed, /DIAL MISSED/);
  assert.match(missed, /renamed or re-cut away/);
  assert.match(missed, /POINTER FAULT, not an empty search/);
  ok("A PASSAGE THAT IS NOT THERE IS A POINTER FAULT — renamed or re-cut away, said as a stale address rather than as nothing found, which is how a dead pointer survives a search");

  // ── 2 · c-an-edge-written-on-a-passage-keeps ─────────────────────────────────────────────────
  {
    const w = await say({ ref: B, uses: "concept:project:book:claim", relationship: "the argument for the word this concept uses" });
    assert.match(w, /FIRST EDGE on this passage, which is what created its record/);
    assert.strictEqual(instances.all().filter((r) => r.kind === "chunk").length, 1, "the write did not create exactly one record");
    // THE NEXT READER MEETS IT, with its sentence and whose reading it is.
    const read = await say({ ref: B });
    assert.match(read, /POINTS AT:/);
    assert.match(read, /concept:project:book:claim — the argument for the word this concept uses \(chunker\)/);
    assert.match(read, /except the 1 edge\(s\) somebody authored on it/);
    ok("AN EDGE WRITTEN ON A PASSAGE IS MET BY THE NEXT READER — with the author's sentence and whose reading it is, and the first write is what created the record at that identity");

    // THE FREE REVERSE READ — stored once, read both ways, which is why the reciprocal is refused.
    const onConcept = await say({ ref: "concept:project:book:claim" });
    assert.match(onConcept, /PASSAGES POINTING HERE:/);
    assert.match(onConcept, new RegExp(B.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    const back = instances.writeChunkEdge(A, { ref: B, relationship: "trying to say it twice" });
    assert.ok(back.ok, "a chunk→chunk edge in a fresh direction was refused");
    const refused = instances.writeChunkEdge(B, { ref: A, relationship: "the reciprocal" });
    assert.strictEqual(refused.ok, false, "the reciprocal was accepted as a second copy of one fact");
    assert.match(refused.why, /stored once and read both ways/);
    assert.match(refused.why, /second copy of one fact/);
    ok("...AND THE REVERSE IS FREE, SO WRITING IT IS REFUSED BY NAME — the dial prints both directions off the single stored edge, and the refusal says why rather than silently doing nothing");

    // CHUNK → CHUNK WALKS, which is what makes authoring worth having beyond a note: a passage that
    // continues an argument elsewhere is reachable from both ends.
    const fromA = await say({ ref: A });
    assert.match(fromA, /POINTS AT:/);
    assert.match(fromA, /trying to say it twice/);
    const atB = await say({ ref: B });
    assert.match(atB, /POINTED AT BY:/);
    assert.ok(atB.includes("What a claim is"), `the inbound passage is not named: ${atB}`);
    ok("A PASSAGE CAN POINT AT ANOTHER PASSAGE AND BOTH ENDS KNOW — which is the thing a note ABOUT a passage could never do, and the reason the write door exists where it does");

    // AND THE OTHER SIDE OF THE STORAGE RULE: passages nobody wrote on still store nothing. Asserted
    // by COUNT over the whole document rather than by looking at one, because "nothing is stored"
    // is a claim about the population.
    for (const addr of [TOP, C]) await say({ ref: addr });
    const rows = instances.all().filter((r) => r.kind === "chunk");
    assert.strictEqual(rows.length, 2, `${rows.length} chunk rows exist for 2 written-on passages out of 4 dialed`);
    assert.deepStrictEqual(rows.map((r) => r.key).sort(), [A, B].sort(), "a record exists for a passage nobody wrote on");
    ok("...and PASSAGES NOBODY WROTE ON STORE NOTHING — four dialed, two written on, exactly two rows, which is the storage rule read as a population rather than as one record");

    // A SELF-EDGE IS REFUSED, because it is the one write that would look like a position and is not.
    assert.strictEqual(instances.writeChunkEdge(A, { ref: A }).ok, false);
    assert.strictEqual(instances.writeChunkEdge("not an address", { ref: "concept:project:book:claim" }).ok, false);
    assert.match(instances.writeChunkEdge("not an address", { ref: "x" }).why, /corpus:<name>:<source>#<heading>/);
    ok("a self-edge and a malformed address are refused by name, and the refusal shows the address shape rather than describing it");
  }

  // ── 3 · c-chunks-never-crowd-the-charts ──────────────────────────────────────────────────────
  //
  // STRUCTURAL RATHER THAN POLICED: the chunk rows live in instances.json, so the concept surfaces
  // cannot meet one however they are written. Asserted anyway — "it cannot happen by construction"
  // is exactly the claim that goes unchecked until it stops being true.
  {
    const rows = concepts.read();
    assert.strictEqual(rows.filter((r) => r && r.kind === "chunk").length, 0, "a chunk row is in the concept registry");
    assert.ok(!rows.some((r) => r && String(r.id || "").includes("#")), "something chunk-shaped is in the concept rows");
    const en = concepts.enumerate({ scope: "project:book" });
    const names = JSON.stringify(en);
    assert.ok(!names.includes("#"), `the enumeration names a passage: ${names.slice(0, 300)}`);
    assert.ok(!names.includes("corpus:"), "the enumeration carries a corpus address");
    // THE PAIRWISE PASS — `converging`, which is what the findings surface is built on, and the one
    // that compares BODIES. That is where a body-less record does its most confusing damage: it
    // compares as empty against every real body and reports a convergence that is an absence.
    const findings = await concepts.converging({ scope: "project:book" });
    const said = JSON.stringify(findings);
    assert.ok(!said.includes("corpus:book:"), `the findings pass met a passage: ${said.slice(0, 300)}`);
    ok("A CHUNK NEVER REACHES THE CONCEPT CHARTS OR THE FINDINGS PASS — not in the registry rows, not in the enumeration, not in the pairwise comparison that would have read a body-less record as empty against every real body");

    // AND IT ANSWERS ONLY BY ADDRESS OR BY A WALK — never by the concept search, which is the other
    // half of "never crowds": a reader asking the concept layer a question must not get a passage.
    const asked = await concepts.ask({ question: "what is a claim", scope: "project:book" });
    assert.ok(!JSON.stringify(asked).includes("corpus:book:"), "the concept search returned a passage");
    ok("...and the concept SEARCH never returns one either — a passage answers by address or by walking from something that names it, which is the other half of not crowding");
  }

  // ── 4 · RFC-100 §2 · c-a-pinned-passage-comes-back — THE RAMP, END TO END ─────────────────────
  //
  // His landing, reopening the room: point at the actual DOCTRINE, not only the definition, because
  // the rule broken at 3am is prose and a docs= pointer is only dialed by an agent that already knows
  // it needs to. A chunk-hold rides the same ledger, gauge and clocks as a concept-hold — so the
  // claim is one walk over three tiers, and the tier boundaries come from the gauge rather than from
  // anything this suite decides.
  {
    const worklist = require("../electron/agents/worklist.cjs");
    const loop = require("../electron/agents/loopContext.cjs");
    const stal = require("../electron/agents/staleness.cjs");

    // A FOOT THAT PINS A PASSAGE, collected through the real door — the whole point is that an
    // author writes this in markdown and the collection reads it.
    const reg = require("../electron/markdown/registry.cjs");
    const planPath = path.join(tmp, "RFC-940.md");
    fs.writeFileSync(
      planPath,
      `<rfc>\n\n# RFC-940\n\n<ontology scope="project:book" label="pins a passage">\n` +
        `<uses ref="${B}" relationship="the argument this plan must not break"/>\n` +
        `<uses ref="corpus:book:method.md#How a claim is walked" />\n` +
        `</ontology>\n`,
    );
    assert.ok(reg.upsert({ id: "RFC-940", kind: "rfc", path: planPath }).ok);
    const RUN_P = "assignment:pinning";
    const rid = worklist.newRunId();
    worklist.writeRun(rid, "session:book:s1", [{ id: "1", text: "the work", state: "active" }], RUN_P);
    const PLACE = worklist.placeOf("session:book:s1");
    const rel = await concepts.collectFor({ run: RUN_P, attachments: [{ kind: "rfc", ref: "RFC-940" }], agent: PLACE, by: PLACE, session: "session:book:s1" });
    assert.ok(rel.ok, JSON.stringify(rel));

    // A CHUNK REF WITH NO SENTENCE IS REFUSED AND REPORTED — `relationship=` is mandatory on a pinned
    // passage, because the sentence is what lets the next agent prune it, and a silent drop would
    // leave the author believing the pin landed.
    const nagged = (rel.unresolvedReferences || []).find((u) => u.ref.includes("How a claim is walked"));
    assert.ok(nagged, `a sentence-less pin was accepted silently: ${JSON.stringify(rel.unresolvedReferences)}`);
    assert.match(nagged.why, /needs relationship=/);
    assert.match(nagged.why, /prune it/);
    ok("A PINNED PASSAGE WITH NO SENTENCE IS REFUSED AND THE AUTHOR IS TOLD — the sentence is what lets the next agent prune it, so a silent drop would leave the foot believing its pin landed");

    // THE PIN IS A HOLD, on the same row shape, answering on the same surface.
    const standing = () => (concepts.heldSets({ by: PLACE, run: RUN_P }).runs[0] || { concepts: [] }).concepts;
    const pinned = standing().find((c) => c.chunk === B);
    assert.ok(pinned, `the passage did not become a hold: ${JSON.stringify(standing())}`);
    assert.strictEqual(pinned.address, B, "a passage hold does not answer on the address field every surface prints");
    assert.strictEqual(pinned.deliveries, 0, "a fresh pin claims a meeting");
    ok("A FOOT'S PASSAGE REFERENCE BECOMES A HOLD ON THE SAME ROW SHAPE — it answers on the same `address` field every surface already prints, so nothing had to learn a second field to show it");

    // THE MET/UNMET SPLIT (d-the-fire-is-a-reminder, 2026-12-30 — supersedes the met-row ramp this
    // section used to assert): a pinned passage's PROSE is handed over exactly once, at the first
    // meeting; after that a fresh row earns silence and a drifted one earns the shared REMINDER,
    // never the passage again. Each delivery is written through the real recorder so the fixture is
    // the field the composer reads.
    const T = 1798700000000;
    const at = (p, now) => loop.conceptNotes([{ source: RUN_P, items: [{ text: "x", state: "active" }] }], { by: PLACE, now, p });
    const rowOf = (t) => (t.match(new RegExp(`^- ${B.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*$`, "m")) || [""])[0];

    // FIRST MEETING — never delivered, so the passage renders, prose read from the FILE.
    const first = rowOf(at(0.5, T + 500));
    assert.match(first, /a PASSAGE: “Why the word is ordinary” in method\.md/);
    assert.ok(first.includes("word of art") || at(0.5, T + 500).includes("word of art"), `the first meeting did not hand over the prose`);
    ok("A PINNED PASSAGE'S FIRST MEETING HANDS OVER THE PROSE — read from the document, never from a copy on the row");

    // A PASSAGE THE DOCUMENT NO LONGER HAS SAYS SO AT THE FIRST MEETING rather than quietly
    // degrading to its heading, which would read exactly like a thinner payload.
    const methodPath = path.join(CORPUS_ROOT, "method.md");
    const keep = fs.readFileSync(methodPath, "utf8");
    fs.writeFileSync(methodPath, keep.replace("## Why the word is ordinary", "## Why the word is plain"));
    const broken = rowOf(at(0.5, T + 800));
    assert.match(broken, /NO LONGER IN THE DOCUMENT/);
    assert.match(broken, /the foot that names it needs fixing/);
    fs.writeFileSync(methodPath, keep);
    ok("A PINNED PASSAGE WHOSE HEADING WAS RENAMED SAYS SO at the first meeting — a row that quietly fell back to its heading would read as the composer working, which is the one thing it must not look like");

    // MET AND FRESH — silence. Not a heading, not a line, and (with nothing unmet and nothing
    // drifted) no block at all: nothing handed is the design, not a thinner payload.
    concepts.recordDeliveries([{ chunk: B, run: RUN_P, by: PLACE }], { moment: "collection", at: T, p: 0.5 });
    const fresh = at(0.52, T + 1000);
    assert.strictEqual(rowOf(fresh), "", `a fresh met passage still rendered a row: ${rowOf(fresh)}`);
    assert.ok(!/- REMINDER —/.test(fresh), `a fresh met passage earned a reminder: ${fresh}`);
    ok("MET AND FRESH IS SILENT — recently in front of the agent earns nothing, not even a heading");

    // MET AND DRIFTED — the shared REMINDER, carrying no heading, no prose, no address.
    const driftedBlock = at(0.85, T + 2000);
    assert.match(driftedBlock, /- REMINDER — 1 concept you have already met may have drifted/);
    assert.ok(!driftedBlock.includes("word of art"), `the reminder handed back the prose: ${driftedBlock}`);
    assert.ok(!driftedBlock.includes(B), `the reminder named the passage's address — nothing is handed, deliberately`);
    ok("MET AND DRIFTED EARNS THE REMINDER — look and decide; the prose, the heading and the address all stay the agent's dial");

    // AND PAST THE OLD RE-ABSORB BAR IT IS STILL THE REMINDER — the entire-passage payload is the
    // superseded design, and its return would be the handing the ruling removed.
    stal.write({ reabsorbBar: 0.6 });
    const far = at(0.95, T + 3000);
    assert.ok(!/RE-ABSORB, so here is the passage entire/.test(far), "the re-absorb payload came back from the dead");
    assert.ok(!far.includes("word of art"), `past the bar the prose was re-handed: ${far}`);
    assert.match(far, /- REMINDER — 1 concept/);
    stal.write({ reabsorbBar: stal.DEFAULTS.reabsorbBar });
    ok("...AND PAST THE OLD BAR IT IS STILL THE REMINDER — no drift distance re-hands a met passage");

    // THE PROSE IS NEVER STORED ON THE ROW — the same discipline §7 keeps for a chunk's position. A
    // cached passage would be a second copy drifting against a file somebody edits.
    const holdsRaw = fs.readFileSync(path.join(tmp, "context", "concept-holds.json"), "utf8");
    assert.ok(!holdsRaw.includes("word of art"), "the passage's prose was cached on the hold row");
    ok("...and the prose is NEVER on the row — the document is the copy, and a cached passage would be a second one drifting against a file somebody edits");
  }

  assert.strictEqual(
    fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent",
    liveBefore,
    "this suite wrote the USER'S instance store",
  );
  ok("his own instances.json is untouched");

  console.log(`\n${n} checks passed — RFC-100 §7: a passage is walkable, an authored edge keeps, and nothing crowds the charts\n`);
  // Explicit, like every suite here that touches the vector store — the embedding client holds a
  // handle open and a suite that falls off the end of main() runs green and never exits.
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
