// smoke:chunk-by-concept — RFC-093 slices 2 and 4. Indexing IS registering: a stanza published is
// its concepts in the store, with no second door; an unstanza'd corpus cuts exactly as it always
// did; a dropped concept stops answering; and nothing is ever refused for having no stanza.
//
// THE PINS GO ON BEFORE ANY REQUIRE. docs.cjs reads AUTOBOT_CORPORA into a `const` at module load,
// so a pin set afterwards is a pin that does nothing — and the corpus's collection is derived from
// its NAME (docs.cjs: `docs-<name>`), which is how the vector side stays off his collections even
// though vectors.cjs resolves its root from homedir with no env door.
//
// THE FIXTURE IS DELIBERATELY SMALL. Every concept body is embedded for real, and the real ontology
// (19 concepts) takes over half a minute per write — a suite nobody will wait for is a suite nobody
// runs. Bodies are sized just over MIN_CHARS (40), which is its own lesson: a section under that
// floor is cut away entirely and a tiny fixture reads like a broken cutter.
import assert from "node:assert";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-cbc-"));
const FILES = path.join(tmp, "files");
fs.mkdirSync(FILES, { recursive: true });
process.env.AUTOBOT_CONTEXT_DIR = path.join(tmp, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-cbc";
process.env.AUTOBOT_CORPORA = path.join(tmp, "corpora.json");

const docs = require("../electron/agents/docs.cjs");
const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const CORPUS = "cbc-fixture";
const COLLECTION = docs.collectionOf(CORPUS);

let checks = 0;
const ok = (cond, what) => {
  assert.ok(cond, what);
  checks += 1;
};
const eq = (a, b, what) => {
  assert.deepStrictEqual(a, b, what);
  checks += 1;
};

const prose = (n) => `Sentence ${n} of a body written long enough to clear the forty character floor.`;

const write = (rel, text) => {
  const abs = path.join(FILES, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
};

const declare = () => {
  fs.writeFileSync(
    process.env.AUTOBOT_CORPORA,
    // A BARE ARRAY, not { corpora: [...] } — which is the opposite of concepts.json's shape and
    // reads identically until something tries to find a corpus in it.
    JSON.stringify([{ name: CORPUS, root: FILES, glob: "**/*.md", kind: "working", agents: [] }], null, 2),
  );
};

const STANZA = (ids) =>
  `# Fixture ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
  ids
    .map(
      (id) =>
        `<concept id="${id}" label="${id}">\n${prose(id)}\n\n**Why:** because ${id} earns its own name here.\n</concept>\n`,
    )
    .join("\n") +
  `\n</ontology>\n`;

async function main() {
  for (const c of [COLLECTION, concepts.COLLECTION()]) {
    try {
      vectors.drop(c);
    } catch {}
  }

  // ---- c-unstanzad-cuts-are-identical, and the no-refusal guard beside it -------------------
  // Two documents with no stanza anywhere. plan() reports every cut with its heading path and size
  // and embeds nothing, so identical-before-and-after is readable off one call — which is why the
  // claim is written against plan rather than against the index.
  write("plain.md", `# Alpha\n\n${prose("A")}\n\n## Beta\n\n${prose("B")}\n`);
  write("second.md", `# Gamma\n\n${prose("G")}\n`);
  declare();

  const cutsBefore = docs.plan(CORPUS);
  const shape = (p) =>
    p.files.map((f) => ({ source: f.source, chunks: f.chunks.map((c) => [c.headingPath.join(" › "), c.text.length]) }));
  const beforeShape = shape(cutsBefore);
  ok(beforeShape.length === 2, "the unstanza'd fixture plans two files");
  ok(
    beforeShape.some((f) => f.chunks.length === 2),
    "a document with two headings cuts into two chunks",
  );

  const firstIndex = await docs.index(CORPUS);
  ok(firstIndex.indexed > 0, "the unstanza'd corpus indexes its chunks");
  eq(firstIndex.concepts, 0, "and registers no concepts, because no document declared any");
  ok(!firstIndex.conceptFailures, "with no concept failures reported");

  // NOTHING WAS REFUSED — the claim is a guard, so it is asserted as one: every file present is a
  // file the pass counted, and no document was skipped for lacking a stanza.
  eq(firstIndex.files, 2, "every document in an unstanza'd corpus is indexed, none refused");

  // Now add a STANZA'd document beside them and re-plan. The other two files' cuts must be
  // byte-identical — same heading paths, same sizes, same count.
  write("onto.md", STANZA(["alpha-thing", "beta-thing"]));
  const cutsAfter = docs.plan(CORPUS);
  const afterShape = shape(cutsAfter).filter((f) => f.source !== "onto.md");
  eq(afterShape, beforeShape, "adding a stanza'd document leaves every other document's cuts identical");

  // ---- c-publishing-a-stanza-registers-its-concepts ----------------------------------------
  const second = await docs.index(CORPUS);
  eq(second.concepts, 2, "indexing a document carrying a stanza registers its concepts in the same pass");
  const stored = concepts.read();
  eq(
    stored.map((r) => `${r.scope}:${r.id}`).sort(),
    ["project:cbc:alpha-thing", "project:cbc:beta-thing"],
    "both concepts are in the store, at the scope their ontology declared",
  );
  eq(stored[0].home, "onto.md", "each concept's home is the document whose stanza declared it");
  ok(stored.every((r) => r.why && r.why.length), "the Why is read off the body rather than dropped");

  // ---- c-re-indexing-costs-only-what-changed -----------------------------------------------
  const third = await docs.index(CORPUS);
  eq(third.indexed, 0, "a corpus nothing changed in re-indexes nothing");
  eq(third.concepts, 0, "and re-extracts no stanza");
  ok(third.skipped > 0, "every file is reported skipped rather than silently ignored");

  write("onto.md", STANZA(["alpha-thing", "beta-thing", "gamma-thing"]));
  const fourth = await docs.index(CORPUS);
  eq(fourth.changedFiles, 1, "changing one document's stanza re-cuts exactly that document");
  eq(fourth.concepts, 3, "and re-extracts exactly its concepts");

  // ---- c-a-dropped-concept-stops-answering -------------------------------------------------
  // The merge-shaped build passes everything above and fails here, which is why RFC-093 keeps this
  // apart from the retired-document claim.
  write("onto.md", STANZA(["alpha-thing"]));
  await docs.index(CORPUS);
  eq(
    concepts.read().map((r) => r.id).sort(),
    ["alpha-thing"],
    "a concept dropped from a stanza leaves the store rather than surviving a merge",
  );
  const space = vectors.records(concepts.COLLECTION());
  const live = new Set(space.records.map((r) => r.meta && r.meta.concept));
  ok(!live.has("beta-thing"), "and its vector leaves the space with it");
  ok(live.has("alpha-thing"), "while the surviving concept is still in the space");

  // ---- a stanza-only document still registers ----------------------------------------------
  // The shape that would have been missed: a stanza over bodies the cutter drops. The pass must
  // register its concepts even though it writes no chunk for the file.
  write("tiny.md", `# T\n\n<ontology scope="project:cbc" label="T">\n\n<concept id="tiny-thing" label="tiny">\n${prose("T")}\n</concept>\n\n</ontology>\n`);
  const fifth = await docs.index(CORPUS);
  ok(
    concepts.read().some((r) => r.id === "tiny-thing"),
    "a document whose concepts register is registered even when its own cuts are thin",
  );
  ok(fifth.files >= 3, "and the pass still counts it among the files it saw");

  // ---- c-nothing-answers-from-a-retired-home (slice 4) --------------------------------------
  fs.rmSync(path.join(FILES, "onto.md"));
  const sixth = await docs.index(CORPUS);
  eq(
    concepts.read().map((r) => r.id).sort(),
    ["tiny-thing"],
    "a document leaving the corpus takes the concepts it declared with it",
  );
  ok(sixth.removed > 0, "and its chunks go in the same pass");

  for (const c of [COLLECTION, concepts.COLLECTION()]) {
    try {
      vectors.drop(c);
    } catch {}
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${checks} checks held — indexing is registering (RFC-093)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
