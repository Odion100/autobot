// smoke:registry-durability — A BROKEN REGISTRY IS NOT AN EMPTY REGISTRY.
//
// His arc vanished from the dashboard on 2026-12-13. The file was perfect — 150 KB, a well-formed
// `::arc{id=ARC-001 …}` leaf, 27 objectives, parsing identically before and after every recent
// change. What was gone was the ROW: the one line in `~/.autobot/documents.json` saying the document
// exists. 114 rows were missing, across nine projects — 53 RFCs, 25 gaps, 16 reports and EVERY arc
// in the system — and 100 of their files were still sitting on disk untouched.
//
// Three defects, each one sufficient on its own, and together a loop that eats the store:
//
//   1. `read()` answered `[]` for every failure, so "the registry is empty" and "the registry could
//      not be read" were the same answer. Every mutator here is read-modify-write, so ONE
//      unparseable moment turned the next ordinary registration into a registry of exactly one row.
//   2. `write()` wrote straight at the real path, so a crash or a kill mid-save left it
//      half-written — which is precisely the input defect 1 then finishes off.
//   3. Nothing rebuilt rows from disk. The file's own header promised "delete the file and nothing
//      is lost — it rebuilds on the next parse", and that was false: registration happens on SAVE,
//      so a lost row stayed lost until somebody happened to edit that exact document.
//
// These pin all three against a temp store, because the fault is pure file arithmetic and needs no
// shell. Run: npm run smoke:registry-durability
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "registry-durability-"));
const STORE = path.join(DIR, "documents.json");
const PROJECTS = path.join(DIR, "projects.json");
const ROOT = path.join(DIR, "proj");
fs.mkdirSync(path.join(ROOT, "arcs"), { recursive: true });
fs.writeFileSync(PROJECTS, JSON.stringify({ proj: ROOT }));
process.env.AUTOBOT_DOCUMENTS = STORE;
process.env.AUTOBOT_PROJECTS = PROJECTS;

const reg = require("../electron/markdown/registry.cjs");

const seed = (count) => {
  const rows = Array.from({ length: count }, (_, k) => ({
    id: `RFC-${100 + k}`, kind: "rfc", path: `RFCs/r${k}.md`, project: "proj", at: Date.now(),
  }));
  fs.writeFileSync(STORE, JSON.stringify(rows, null, 2) + "\n");
  return rows;
};
const tear = () => {
  const whole = fs.readFileSync(STORE, "utf8");
  fs.writeFileSync(STORE, whole.slice(0, Math.floor(whole.length * 0.6))); // the torn write
};
const rowCount = () => JSON.parse(fs.readFileSync(STORE, "utf8")).length;

// ── 1 · A WRITE NEVER PROCEEDS ON A STORE IT COULD NOT READ ────────────────────────────────────
// This is the exact sequence that cost 114 rows, and the assertion is that the store SURVIVES it.
seed(5);
tear();
const brokenText = fs.readFileSync(STORE, "utf8");
let refused = null;
try {
  reg.upsert({ id: "RFC-999", kind: "rfc", path: "RFCs/new.md", project: "proj" });
} catch (e) {
  refused = e.message;
}
assert.ok(refused, "upsert must REFUSE on an unreadable store — this is where the registry was lost");
assert.match(refused, /could not be read as rows/, "and the refusal says why, so it is not a mystery");
assert.strictEqual(fs.readFileSync(STORE, "utf8"), brokenText, "the broken file is left EXACTLY as found — never overwritten with one row");
ok("a torn store refuses the write instead of becoming a registry of one row");

// The unreadable bytes are kept. They were the only copy of those rows, and overwriting them is how
// the loss became permanent the first time.
assert.strictEqual(
  fs.readdirSync(DIR).filter((f) => f.includes("unreadable-")).length, 1,
  "the unparseable store is copied aside before anything else happens",
);
ok("the bytes it could not parse are preserved rather than discarded");

// Reads still degrade gracefully — a surface asking for a list gets a short answer, not an exception.
assert.deepStrictEqual(reg.read(), [], "read() answers empty so a LIST is merely wrong, never thrown");
assert.strictEqual(reg.get("RFC-100"), null, "and a lookup answers absent rather than exploding");
ok("reads degrade to empty while writes refuse — the split that makes both honest");

// ── 2 · THE WRITE IS ATOMIC, so it cannot create the file defect 1 refuses ─────────────────────
seed(5);
const added = reg.upsert({ id: "RFC-200", kind: "rfc", path: "RFCs/r200.md", project: "proj" });
assert.ok(added && added.ok !== false, "a healthy upsert still works");
assert.strictEqual(rowCount(), 6, "five kept, one added — a merge, not a replacement");
assert.strictEqual(fs.readdirSync(DIR).filter((f) => f.includes(".tmp-")).length, 0, "no temp file is left behind");
ok("a healthy write merges and leaves no temp behind — rename, not write-in-place");

// An ABSENT store is genuinely empty and must not be confused with a broken one, or a first run
// could never write its first row.
fs.rmSync(STORE);
const first = reg.upsert({ id: "RFC-300", kind: "rfc", path: "RFCs/r300.md", project: "proj" });
assert.ok(first && first.ok !== false, "a missing file is a first run, not a fault");
assert.strictEqual(rowCount(), 1, "and it writes its first row");
ok("absent is empty, unparseable is a fault — the two are no longer one answer");

// An EMPTY file is also honestly empty — a zero-byte store is not unparseable.
fs.writeFileSync(STORE, "");
assert.deepStrictEqual(reg.read(), [], "a zero-byte store reads empty without warning");
ok("a zero-byte store is empty, not broken");

// ── 3 · THE ROWS COME BACK FROM THE DOCUMENTS ─────────────────────────────────────────────────
// The header's promise, made true: the leaf in the file is the authority, so a lost row is
// recoverable from the document itself without any backup.
fs.writeFileSync(
  path.join(ROOT, "arcs", "ARC-900-the-thing.md"),
  '# ARC-900\n\n::arc{id=ARC-900 owner=proj title="The thing"}\n\nbody\n',
);
fs.writeFileSync(STORE, "[]\n"); // the store is wiped, the document is not
assert.strictEqual(reg.read().length, 0, "starting from nothing, the way the real loss left it");

const rebuilt = await reg.rebuild();
assert.ok(rebuilt.ok, "rebuild answers");
assert.ok(rebuilt.registered >= 1, "and it registered what it found on disk");
const back = reg.get("ARC-900");
assert.ok(back, "the arc is in the registry again");
assert.strictEqual(back.kind, "arc", "with its kind read off its own leaf");
assert.strictEqual(back.path, path.join("arcs", "ARC-900-the-thing.md"), "and its path relative to the project root");
ok("a wiped registry rebuilds from the documents themselves — no backup involved");

// Idempotent: the leaf is the authority, so running it twice cannot duplicate or corrupt.
const twice = await reg.rebuild();
assert.strictEqual(reg.read().filter((r) => r.id === "ARC-900").length, 1, "one row, however many times it runs");
assert.ok(twice.ok, "and a second run is just as clean");
ok("rebuild is idempotent — safe to run at any time, including on a healthy store");

// ── THE COLLISION GUARD WAS DEAD FOR EVERY TAG-AUTHORED DOCUMENT ───────────────────────────────
// `incumbentStillLive` answers "does a live document still claim this id", and on FALSE the caller
// treats the incumbent as stale and overwrites its row. So a false negative here does not weaken
// the G-59 guard — it inverts it. The test was `::\w+\{…id=…`, colon only; tags became canonical on
// 2026-12-12 and the watcher settles every saved document into them, so from that day it answered
// false for essentially every incumbent.
//
// Measured 2026-12-13: autobot's G-78 was filed and silently evicted systemview-test's G-78, whose
// file was intact on disk carrying `<gap id="G-78" …/>`. Gap ids are PER-REPO by convention — every
// repo numbers from G-1 — so cross-repo collisions are guaranteed, not an edge case.
const PROJ2 = path.join(DIR, "proj2");
fs.mkdirSync(path.join(PROJ2, "gaps"), { recursive: true });
fs.writeFileSync(PROJECTS, JSON.stringify({ proj: ROOT, proj2: PROJ2 }));
fs.writeFileSync(STORE, "[]\n");

const TAG_GAP = path.join(ROOT, "gaps", "G-5-first.md");
const OTHER_GAP = path.join(PROJ2, "gaps", "G-5-second.md");
fs.mkdirSync(path.join(ROOT, "gaps"), { recursive: true });
fs.writeFileSync(TAG_GAP, '# G-5 — the incumbent\n\n<gap id="G-5" by="proj"/>\n\nbody\n');       // TAG form
fs.writeFileSync(OTHER_GAP, '# G-5 — a different repo\n\n::gap{id=G-5 by="proj2"}\n\nbody\n');    // colon form

await reg.register(TAG_GAP);
const held = reg.get("G-5");
assert.ok(held, "the tag-form gap registers at all");
assert.strictEqual(held.project, "proj", "and it is the incumbent");
ok("a gap whose leaf is written as a TAG registers like any other");

const taker = await reg.register(OTHER_GAP);
assert.ok(
  taker && Array.isArray(taker.collisions) && taker.collisions.length === 1,
  "a second document claiming a live id is REFUSED with the collision reported, not swallowed",
);
assert.strictEqual(taker.collisions[0].held.project, "proj", "the refusal names who holds it");
assert.strictEqual(taker.collisions[0].taker.project, "proj2", "and who was asking");
ok("a second document claiming a TAG-form incumbent's id is refused, not silently granted");

const after = reg.get("G-5");
assert.strictEqual(after.project, "proj", "the incumbent still holds its row");
assert.strictEqual(after.path, path.join("gaps", "G-5-first.md"), "pointing at its own file");
ok("...and the incumbent's registration survives the attempt — this is the eviction that happened");

fs.rmSync(DIR, { recursive: true, force: true });

console.log(`\n  ${n} checks passed — an unreadable registry refuses the write, the write is atomic, the rows come back from the documents, and a tag-form incumbent is never silently evicted.\n`);
