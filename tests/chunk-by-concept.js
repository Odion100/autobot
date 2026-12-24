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

// A STANZA WHOSE CONCEPTS POINT AT ANOTHER DOCUMENT. `docs=` is a corpus address, so this is the
// ordinary shape rather than an exotic one — SystemLynx's twenty concepts all live in ONTOLOGY.md
// and point at headings in API.md, README.md and LOADBALANCER.md.
const SPANNING = (pairs) =>
  `# Spanning ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
  pairs
    .map(
      ({ id, heading }) =>
        `<concept id="${id}" label="${id}" docs="corpus:${CORPUS}:api.md#${heading}">\n${prose(id)}\n\n**Why:** because ${id} owns that section.\n</concept>\n`,
    )
    .join("\n") +
  `\n</ontology>\n`;

const SPANNING2 = (rows) =>
  `# Spanning ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
  rows
    .map(
      ({ id, heading, file }) =>
        `<concept id="${id}" label="${id}" docs="corpus:${CORPUS}:${file}#${heading}">\n${prose(id)}\n</concept>\n`,
    )
    .join("\n") +
  `\n</ontology>\n`;

const chunksOf = (source) =>
  vectors
    .records(COLLECTION)
    .records.filter((r) => r.meta && r.meta.source === source)
    .map((r) => ({ path: (r.meta.headingPath || []).join(" › "), concept: r.meta.concept || null, span: r.meta.span || null }));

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

  // ---- slice 3b: A SPAN CROSSES DOCUMENTS, AND THE PASS REGISTERS BEFORE IT CUTS ------------
  // `api.md` sorts BEFORE `spanning.md`, which is the whole test: a pass that registers and cuts in
  // one loop reaches api.md while the store still knows nothing about the span claiming it, cuts it
  // by heading, and then the hash skip means it never comes back. Both files are new here, so this
  // is a FIRST pass — the case where there is no previous state to be rescued by.
  write(
    "api.md",
    `# Service\n\n${prose("S1")}\n\n## Client\n\n${prose("C1")}\n\n### Deep\n\n${prose("D1")}\n\n## Elsewhere\n\n${prose("E1")}\n`,
  );
  write("spanning.md", SPANNING([{ id: "client-thing", heading: "Client" }]));
  const seventh = await docs.index(CORPUS);
  eq(seventh.spanned, 1, "exactly one file was cut against a span");
  const spanCuts = chunksOf("api.md");
  const claimed = spanCuts.filter((c) => c.concept === "concept:project:cbc:client-thing");
  eq(claimed.length, 1, "the spanned heading's chunk carries the concept, on the pass that first saw both files");
  eq(claimed[0].path, "Service › Client", "and it is pathed by the heading the concept was named by");
  ok(
    !spanCuts.some((c) => c.path.endsWith("Deep")),
    "the subsection inside the span is merged into it rather than cut as a chunk of its own",
  );
  ok(
    spanCuts.some((c) => c.path.endsWith("Elsewhere") && !c.concept),
    "while the next section at the same depth ends the span and carries no concept",
  );

  // THE SPAN HASH HAS TO SURVIVE THE ROUND TRIP, or the file re-cuts on every pass forever — which
  // is `c-re-indexing-costs-only-what-changed` failing in the one direction nothing else checks.
  const eighth = await docs.index(CORPUS);
  eq(eighth.indexed, 0, "a corpus with spans and nothing changed re-indexes nothing");
  eq(eighth.concepts, 0, "and re-extracts no stanza");

  // A STANZA EDIT IN ANOTHER FILE RE-CUTS THIS ONE. api.md's bytes do not move, so the file hash
  // alone says "skip" — only the span signature can know the cuts are now wrong.
  write("spanning.md", SPANNING([{ id: "client-thing", heading: "Service" }]));
  const ninth = await docs.index(CORPUS);
  eq(ninth.changedFiles, 2, "repointing a docs= address re-cuts the file it names as well as the file it is in");
  const moved = chunksOf("api.md");
  ok(
    moved.some((c) => c.path === "Service" && c.concept === "concept:project:cbc:client-thing"),
    "the span moves to the heading the stanza now names",
  );
  // AND IT SWALLOWS THE WHOLE DOCUMENT, because the span rule ends at the next heading of
  // same-or-higher DEPTH and `# Service` is depth 1 — there is no such heading after it. So a
  // `docs=` pointed at a document's single top heading claims every section in the file as one
  // span. That is the rule behaving, not a defect; it is also the reason a one-`#` document gains
  // nothing from span alignment until its concepts have real subheadings to name.
  eq(moved.length, 1, "a span on a depth-1 heading runs to the end of the document — one region, one chunk");
  eq(moved[0].span, { part: 1, of: 1 }, "and that one chunk declares itself the whole of its span");

  // ---- c-removing-the-stanza-reverts-the-cuts, in the cross-document direction --------------
  // Retiring has to happen BEFORE the cuts for the same reason registering does: the document that
  // vanished is the one holding the span, and its dependents have to be re-cut in the same pass.
  fs.rmSync(path.join(FILES, "spanning.md"));
  const tenth = await docs.index(CORPUS);
  eq(tenth.conceptsRetired, 1, "the vanished document's concept leaves the store");
  eq(tenth.spanned, 0, "and no file is cut against a span any more");
  const reverted = chunksOf("api.md");
  ok(reverted.every((c) => !c.concept), "every chunk of the dependent file is back to carrying no concept");
  ok(
    reverted.some((c) => c.path.endsWith("Deep")),
    "and the merged subsection is a chunk of its own again — the cuts reverted in the same pass that retired the span",
  );

  // ---- c-removing-the-stanza-reverts-the-cuts, the OTHER removal -----------------------------
  // The document stays and its STANZA goes, which is a different event from the document vanishing —
  // and it was the hole. stanzaOf answers {scope:null} for a document with no ontology block, so a
  // write guarded on that answer retired nothing: the concepts stayed, their spans stayed live, the
  // dependent file's span hash never moved, and the cuts never reverted.
  write("api4.md", `# Top\n\n${prose("T1")}\n\n## Claimed\n\n${prose("C1")}\n\n### Within\n\n${prose("W1")}\n\n## Beyond\n\n${prose("B1")}\n`);
  write("stanza4.md", SPANNING2([{ id: "claimer", heading: "Claimed", file: "api4.md" }]));
  await docs.index(CORPUS);
  const beforeStrip = chunksOf("api4.md");
  ok(
    beforeStrip.some((c) => c.concept === "concept:project:cbc:claimer"),
    "with the stanza in place the claimed region carries its concept",
  );
  ok(!beforeStrip.some((c) => c.path.endsWith("Within")), "and the subsection is merged into it");

  // The stanza removed, the file kept — prose where an ontology block used to be.
  write("stanza4.md", `# Was an ontology\n\n${prose("NOW-PLAIN")}\n`);
  const stripped = await docs.index(CORPUS);
  ok(stripped.conceptsRetired >= 1, "removing a document's whole stanza retires the concepts it declared");
  ok(
    !concepts.read().some((r) => r.id === "claimer"),
    "the concept leaves the store even though its document is still in the corpus",
  );
  eq(stripped.changedFiles >= 2, true, "and the dependent file is re-cut in the SAME pass, not left for a later one");
  const afterStrip = chunksOf("api4.md");
  ok(afterStrip.every((c) => !c.concept), "no chunk of the dependent file carries a concept any more");
  ok(
    afterStrip.some((c) => c.path.endsWith("Within")),
    "and the merged subsection is a chunk of its own again — the cuts reverted to headings",
  );

  // ---- slice 3c: c-a-concept-delivers-its-whole-span ---------------------------------------
  // The span is stored in PARTS sized for the index and assembled at read time — that is the trade
  // the approval block named as most worth rejecting, so this is where it has to be shown paid.
  const long = Array.from({ length: 60 }, (_, i) => prose(`L${i}`)).join("\n\n");
  write("api2.md", `# Root\n\n${prose("R")}\n\n## Shared\n\n${long}\n\n## Other\n\n${prose("O")}\n`);
  write(
    "ontology2.md",
    `# Second ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
      [
        ["owner-thing", `corpus:${CORPUS}:api2.md#Shared`],
        // THE SHARING CASE, and it is the one the real ontology forced: `client`, `node-client` and
        // `browser-client` all name `#Client`. regionsOf tags the region with the FIRST claim, so this
        // concept's prose is only reachable if delivery resolves by its own address too.
        ["sharer-thing", `corpus:${CORPUS}:api2.md#Shared`],
        ["pair-thing", `corpus:${CORPUS}:api2.md#Other|corpus:${CORPUS}:second.md#Gamma`],
        ["absent-thing", `corpus:${CORPUS}:nowhere.md#Gone`],
      ]
        .map(([id, docs]) => `<concept id="${id}" label="${id}" docs="${docs}">\n${prose(id)}\n</concept>\n`)
        .join("\n") +
      `\n</ontology>\n`,
  );
  await docs.index(CORPUS);

  const owned = docs.proseOf({ id: "owner-thing", scope: "project:cbc" });
  ok(owned.found, "a registered concept is found by the delivery door");
  ok(owned.parts.length > 1, "a span longer than MAX_CHARS is stored in several parts");
  eq(owned.parts[0].part, 1, "and the parts come back in order, starting at the first");
  eq(owned.parts[owned.parts.length - 1].of, owned.parts.length, "with the last part declaring the total");
  ok(
    owned.text.indexOf("Sentence L0") < owned.text.indexOf("Sentence L59"),
    "the assembled text runs from the start of the span to its end, not in storage order",
  );
  ok(owned.text.includes("Sentence L30"), "and nothing in the middle is dropped on the way");

  // THE WHOLE POINT OF d-delivery-resolves-by-address: the sharing concept is not the tag on any
  // chunk, and it must still deliver the section it named.
  const shared = docs.proseOf({ id: "sharer-thing", scope: "project:cbc" });
  ok(shared.found, "a concept sharing another's heading is found");
  eq(shared.text, owned.text, "and it delivers the same span, resolved by its own address rather than by the tag");
  ok(
    !docs.plan(CORPUS).files.some((f) => f.chunks.some((c) => c.concept === "concept:project:cbc:sharer-thing")),
    "even though no chunk anywhere is tagged with it",
  );

  // A span across two documents reads in the order the stanza declared them.
  const paired = docs.proseOf({ id: "pair-thing", scope: "project:cbc" });
  eq(
    [...new Set(paired.parts.map((x) => x.source))],
    ["api2.md", "second.md"],
    "a concept spanning two documents delivers both, in the order its docs= named them",
  );

  // SAID, NOT SWALLOWED — a concept pointing at prose nothing indexed must not read like a concept
  // with no prose.
  const absent = docs.proseOf({ id: "absent-thing", scope: "project:cbc" });
  ok(absent.found, "a concept whose prose is missing is still found");
  eq(absent.text, "", "it delivers nothing");
  ok(
    absent.unreachable && absent.unreachable.some((u) => u.source === "nowhere.md"),
    "and it SAYS which address reached nothing, rather than answering with silence",
  );

  // ---- delivery on a corpus indexed BEFORE spans existed ------------------------------------
  // The case the fixture could not reach until it was built deliberately, and the one real data
  // caught: where a file was heading-cut, the subsections nested under the named heading are chunks
  // of their own, pathed by their OWN titles. A span ends at the next heading of same-or-higher
  // depth, so it CONTAINS them — and matching only the last path element delivered the preamble and
  // stopped. Measured on SystemLynx's real corpus: `client` came back as 184 characters where its
  // span is 5,914.
  write("api3.md", `# Legacy\n\n${prose("Z")}\n\n## Owned\n\n${prose("Y")}\n\n### Nested\n\n${prose("X")}\n\n## After\n\n${prose("W")}\n`);
  await docs.index(CORPUS); // heading cuts — nothing claims api3.md yet
  const legacyCuts = docs.plan(CORPUS).files.find((f) => f.source === "api3.md").chunks;
  ok(
    legacyCuts.some((c) => c.headingPath[c.headingPath.length - 1] === "Nested"),
    "a corpus with no span over this file cuts its subsection as a chunk of its own",
  );
  // Registered WITHOUT re-indexing, which is exactly the state a corpus embedded before span
  // alignment is in: the concept exists, the chunks predate it.
  await concepts.replaceFrom("legacy-stanza.md", [
    {
      id: "legacy-thing",
      scope: "project:cbc",
      label: "legacy",
      body: prose("legacy"),
      docs: [`corpus:${CORPUS}:api3.md#Owned`],
    },
  ]);
  const legacy = docs.proseOf({ id: "legacy-thing", scope: "project:cbc" });
  ok(legacy.found, "a concept registered against an already-indexed corpus is found");
  ok(legacy.text.includes("Sentence Y"), "delivery reaches the section the concept named");
  ok(
    legacy.text.includes("Sentence X"),
    "AND the subsection nested under it, because the span contains everything down to the next heading of same-or-higher depth",
  );
  ok(!legacy.text.includes("Sentence W"), "while the next section at the same depth is not delivered with it");
  ok(!legacy.text.includes("Sentence Z"), "and neither is the heading above it");

  // ---- OVERLAPPING CLAIMS: the narrowest wins, and the wide one still delivers whole -----------
  // Found on the real seeded how-we-work corpus, where three concepts name a document's ROOT heading
  // and a depth-1 span runs to the end of the file — so a precise `##` claim inside one was owned or
  // not owned depending on the concept store's ROW ORDER, which is not a promise about anything.
  // Spans are now assigned narrowest-first. The wide claimant still gets its whole span, because
  // delivery resolves by address across every chunk its headings name.
  write(
    "wide2.md",
    `# Guide\n\n${prose("top")}\n\n## Alpha One\n\n${prose("a1")}\n\n## Alpha Two\n\n${prose("a2")}\n\n## Outside\n\n${prose("out")}\n`,
  );
  write(
    "onto3.md",
    `# Third ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
      `<concept id="alpha-claim" label="alpha" docs="corpus:${CORPUS}:wide2.md#Alpha One|corpus:${CORPUS}:wide2.md#Alpha Two">\n${prose("alphaclaim")}\n</concept>\n\n` +
      `<concept id="beta-claim" label="beta" docs="corpus:${CORPUS}:wide2.md#Alpha Two">\n${prose("betaclaim")}\n</concept>\n\n</ontology>\n`,
  );
  await docs.index(CORPUS);
  const overlap = chunksOf("wide2.md");
  ok(
    overlap.some((c) => c.path === "Guide › Alpha One" && c.concept === "concept:project:cbc:alpha-claim"),
    "the wide claimant owns the section only it claims",
  );
  ok(
    overlap.some((c) => c.path === "Guide › Alpha Two" && c.concept === "concept:project:cbc:beta-claim"),
    "AND THE NARROW CLAIM TAKES THE SECTION IT NAMED — not whoever the store happened to list first",
  );
  const alphaGot = docs.proseOf({ id: "alpha-claim", scope: "project:cbc" });
  const betaGot = docs.proseOf({ id: "beta-claim", scope: "project:cbc" });
  eq(alphaGot.parts.length, 2, "the wide claimant still delivers its WHOLE span, across a region it does not own");
  ok(
    alphaGot.text.includes("Sentence a1") && alphaGot.text.includes("Sentence a2"),
    "both sections it named arrive",
  );
  eq(betaGot.parts.length, 1, "and the narrow claimant delivers exactly what it claimed");
  ok(betaGot.text.includes("Sentence a2") && !betaGot.text.includes("Sentence a1"), "no neighbour attached");
  ok(!alphaGot.text.includes("Sentence out") && !betaGot.text.includes("Sentence out"), "and neither reaches outside");

  // ---- the TIE, which is what `covers` is still for -------------------------------------------
  // Two claims of EQUAL reach over the same headings: one is assigned, the other's heading is
  // absorbed into a merged region pathed by the shallower section and appears in no heading path at
  // all. Before `covers` existed the loser delivered ZERO.
  write(
    "wide3.md",
    `# Manual\n\n${prose("m")}\n\n## Pair One\n\n${prose("p1")}\n\n## Pair Two\n\n${prose("p2")}\n\n## Apart\n\n${prose("ap")}\n`,
  );
  write(
    "onto4.md",
    `# Fourth ontology\n\n<ontology scope="project:cbc" label="CBC">\n\n` +
      `<concept id="tie-one" label="tie one" docs="corpus:${CORPUS}:wide3.md#Pair One|corpus:${CORPUS}:wide3.md#Pair Two">\n${prose("tieone")}\n</concept>\n\n` +
      `<concept id="tie-two" label="tie two" docs="corpus:${CORPUS}:wide3.md#Pair One|corpus:${CORPUS}:wide3.md#Pair Two">\n${prose("tietwo")}\n</concept>\n\n</ontology>\n`,
  );
  await docs.index(CORPUS);
  const tied = chunksOf("wide3.md");
  ok(
    !tied.some((c) => c.path.endsWith("Pair Two")),
    "equal claims merge into one region, so the second heading is in no chunk's heading path",
  );
  const t1 = docs.proseOf({ id: "tie-one", scope: "project:cbc" });
  const t2 = docs.proseOf({ id: "tie-two", scope: "project:cbc" });
  ok(t1.parts.length === 1 && t2.parts.length === 1, "BOTH still deliver — which is `covers` and nothing else");
  eq(t2.text, t1.text, "the one that lost the tie gets the whole region it was merged into");
  ok(!t1.text.includes("Sentence ap"), "and never the section outside it");

  for (const c of [COLLECTION, concepts.COLLECTION()]) {
    try {
      vectors.drop(c);
    } catch {}
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${checks} checks held — indexing registers, cuts align to spans, and a concept delivers its whole span (RFC-093)`);
}

// THE EMBEDDER IS A FORKED CHILD AND ITS IPC CHANNEL HOLDS THE EVENT LOOP OPEN. Without this the
// suite prints its green summary and then HANGS FOREVER — which looks nothing like a failure and is
// worse than one: measured 2026-12-24, three stale processes at 40 minutes, and a backgrounded
// `suite && git commit` that never reached the commit because node never exited. Every other suite
// that touches vectors.cjs calls this; mine was the one that did not.
const done = () => vectors.stop();

main().then(done, (e) => {
  console.error(e);
  done();
  process.exit(1);
});
