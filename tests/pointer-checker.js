// smoke:pointer-checker — RFC-093 slice 1. Every address that leads nowhere is NAMED, a clean corpus
// comes back empty, and the two breakages that RESOLVE are reported anyway.
//
// A PLANTED BREAKAGE OF EACH KIND, which is what the RFC asks for. Eleven of the checker's thirteen
// are planted here. The two that are not, said rather than left to be inferred:
//
//   `from-wrong-project` cannot be planted without registering a document into another project's real
//   registry, which a fixture has no business doing. It was measured against the real tree instead,
//   when G-108's row landed — and `from-unregistered` below covers the same code path's other branch.
//
//   `corpus-unknown` IS planted, and it is the one kind that needs no file at all.
//
// THE PINS GO ON BEFORE ANY REQUIRE, for the reason chunk-by-concept's header gives at length:
// docs.cjs reads AUTOBOT_CORPORA into a `const` at module load, so a pin set afterwards does nothing.
import assert from "node:assert";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-ptr-"));
const FILES = path.join(tmp, "files");
fs.mkdirSync(FILES, { recursive: true });
process.env.AUTOBOT_CONTEXT_DIR = path.join(tmp, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-ptr";
process.env.AUTOBOT_CORPORA = path.join(tmp, "corpora.json");

const docs = require("../electron/agents/docs.cjs");
const concepts = require("../electron/agents/concepts.cjs");
const pointers = require("../electron/agents/pointers.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const CORPUS = "ptr-fixture";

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
const unlink = (rel) => fs.rmSync(path.join(FILES, rel), { force: true });

fs.writeFileSync(
  process.env.AUTOBOT_CORPORA,
  // A BARE ARRAY — the opposite of concepts.json's shape, and it reads identically until something
  // tries to find a corpus in it.
  JSON.stringify([{ name: CORPUS, root: FILES, glob: "**/*.md", kind: "working", agents: [] }], null, 2),
);

// One concept block, with whatever pointers this planting needs on it.
const concept = (id, { docsAttr = null, uses = [], relations = [], from = null } = {}) =>
  `<concept id="${id}" label="${id}"${docsAttr ? ` docs="${docsAttr}"` : ""}${from ? ` from="${from}"` : ""}>\n` +
  `${prose(id)}\n\n` +
  uses.map((r) => `<uses ref="${r}" relationship="leans on"/>\n`).join("") +
  relations.map((r) => `<relation verb="refines" to="${r}" relationship="refines"/>\n`).join("") +
  `</concept>\n`;

const ontology = (scope, body) => `# Ontology\n\n<ontology scope="${scope}" label="Fixture">\n\n${body}\n</ontology>\n`;

const kindsOf = (r) => r.findings.map((f) => f.kind).sort();
const countBy = (r) =>
  r.findings.reduce((acc, f) => {
    acc[f.kind] = (acc[f.kind] || 0) + 1;
    return acc;
  }, {});

async function main() {
  try {
    vectors.drop(concepts.COLLECTION());
  } catch {}

  // ---- c-a-clean-corpus-comes-back-empty ----------------------------------------------------
  // The guard half, and it has to be asserted first: a checker that reports nothing is
  // indistinguishable from a clean corpus until you have seen it report something.
  write("real.md", `# Real\n\n${prose("R")}\n\n## Good Heading\n\n${prose("G")}\n\n### Under It\n\n${prose("U")}\n`);
  write(
    "onto.md",
    ontology(
      "project:cbc",
      concept("good-thing", { docsAttr: `corpus:${CORPUS}:real.md#Good Heading` }) +
        concept("other-thing", { uses: ["concept:project:cbc:good-thing"] }),
    ),
  );
  await docs.index(CORPUS);
  eq(concepts.read().length, 2, "the fixture ontology registered both of its concepts");

  const clean = pointers.check({ corpus: CORPUS });
  ok(clean.ok, "a corpus that resolves is answered, not refused");
  eq(clean.findings, [], "a clean corpus comes back EMPTY — no findings at all");
  ok(clean.checked.addresses >= 2, "and it says how many addresses it actually walked");
  ok(clean.checked.files >= 2, "and how many files");

  // ---- c-editing-prose-leaves-the-pointer-resolving -----------------------------------------
  // The prose under the heading is rewritten wholesale; the heading is untouched. An address that
  // pointed into a line number rather than a heading would break here.
  write(
    "real.md",
    `# Real\n\n${prose("R2")}\n\n## Good Heading\n\n${prose("REWRITTEN")} ${prose("AGAIN")}\n\nA whole new paragraph that was not there before.\n\n### Under It\n\n${prose("U2")}\n`,
  );
  const afterEdit = pointers.check({ corpus: CORPUS });
  eq(afterEdit.findings, [], "rewriting the prose under a heading leaves every pointer into it resolving");

  // ---- c-the-checker-names-every-unresolvable-address ---------------------------------------
  // Now plant one of each. Every file these point at exists except where the breakage IS the file.
  write("dupe.md", `# D\n\n${prose("D")}\n\n## Twice\n\n${prose("T1")}\n\n## Twice\n\n${prose("T2")}\n`);
  write("fenced.md", `# F\n\n${prose("F")}\n\n\`\`\`md\n## Inside A Fence\n\n${prose("IF")}\n\`\`\`\n`);
  write("hashes.md", `# H\n\n${prose("H")}\n\n## Closing Hash ##\n\n${prose("CH")}\n`);

  // A concept whose declaring document is NOT a live source — registered directly, which is the state
  // an orphan is really in: still in the store, its home gone.
  await concepts.replaceFrom("vanished.md", [
    { id: "orphan-thing", scope: "project:cbc", label: "orphan", body: prose("orphan"), docs: [] },
  ]);

  write(
    "broken.md",
    ontology(
      "project:cbc",
      concept("missing-file", { docsAttr: `corpus:${CORPUS}:gone.md#Anything` }) +
        concept("missing-heading", { docsAttr: `corpus:${CORPUS}:real.md#No Such Heading` }) +
        concept("duplicated", { docsAttr: `corpus:${CORPUS}:dupe.md#Twice` }) +
        concept("fence-content", { docsAttr: `corpus:${CORPUS}:fenced.md#Inside A Fence` }) +
        // The SAME divergence from both sides, off one planted document: the cutter strips a closing
        // run of hashes and the resolver does not.
        concept("resolver-cannot-see-it", { docsAttr: `corpus:${CORPUS}:hashes.md#Closing Hash` }) +
        concept("cutter-never-cut-it", { docsAttr: `corpus:${CORPUS}:hashes.md#Closing Hash ##` }) +
        concept("bad-address", { docsAttr: `this is not an address` }) +
        concept("unknown-corpus", { docsAttr: `corpus:no-such-corpus-anywhere:a.md#B` }) +
        concept("points-at-nothing", { uses: ["concept:project:cbc:never-registered"] }) +
        concept("points-at-an-orphan", { relations: ["concept:project:cbc:orphan-thing"] }) +
        concept("bad-provenance", { from: "ZZZ-99999" }),
    ),
  );
  // `system` referencing a project concept is the only direction that is down the ladder.
  write("sysonto.md", ontology("system", concept("from-above", { uses: ["concept:project:cbc:good-thing"] })));
  await docs.index(CORPUS);

  const found = pointers.check({ corpus: CORPUS });
  ok(found.ok, "the corpus is still answered with breakages in it");
  const by = countBy(found);

  eq(by["file-missing"], 1, "a docs= naming a file the corpus does not hold is named: file-missing");
  // G-107 CLOSED 2026-12-24 AND THIS NUMBER IS THE CLOSURE. It was 1 while the resolver was
  // fence-blind; it is 3 because two addresses that used to RESOLVE now correctly resolve to
  // nothing — the fenced line, and the one naming a closing run of hashes the cutter strips.
  eq(by["heading-missing"], 3, "a file with no such heading is named: heading-missing — and a fenced line is now one of those");
  eq(by["malformed"], 1, "an address that is not an address at all is named: malformed");
  eq(by["corpus-unknown"], 1, "an address naming a corpus nobody declared is named: corpus-unknown");
  eq(by["target-missing"], 1, "an edge pointing at a concept nobody registered is named: target-missing");
  eq(by["home-retired"], 1, "an edge whose target's home is gone SURVIVES and is named: home-retired");
  eq(by["down-the-ladder"], 1, "a system document reaching down to a project concept is named: down-the-ladder");
  eq(by["from-unregistered"], 1, "a from= naming no registered document is named: from-unregistered");
  // THE THREE DIVERGENCE ROWS ARE NOW DORMANT GUARDS, and asserting ZERO is what says so. They
  // reported the resolver and the cutter disagreeing about what a heading is; G-107's fix was to
  // stop them disagreeing, so there is nothing left for them to report. They stay in the code
  // because they are what fires if anybody changes one module's notion and not the other's — which
  // is the drift the gap was actually about. A red here means the two have come apart again.
  eq(by["resolver-blind"] || 0, 0, "the cutter and the resolver no longer disagree, so: no resolver-blind");

  // THE TWO THAT RESOLVE AND ARE REPORTED ANYWAY — the whole reason the checker is not just a
  // dead-link scan. Both hand back prose; what is wrong is WHICH prose.
  eq(by["heading-duplicated"], 1, "a heading named twice RESOLVES, to the first, and is reported: heading-duplicated");
  eq(
    by["heading-is-fence-content"] || 0,
    0,
    "a heading inside a code fence NO LONGER RESOLVES, so it is not a resolves-and-must-not: no heading-is-fence-content",
  );
  eq(by["heading-closing-hash"] || 0, 0, "and the closing-hash twin is gone the same way: no heading-closing-hash");

  // EVERY planted address, and nothing else. The count is the claim — a checker that finds ten of
  // eleven reads exactly like one that finds eleven. IT WAS TWELVE UNTIL G-107 CLOSED: the fixture
  // named `resolver-cannot-see-it` addresses a heading the cutter always saw and the resolver could
  // not, and the resolver can see it now, so that address is no longer broken. One planted
  // breakage became a planted PASS, which is the fix rather than a loss of coverage.
  eq(
    kindsOf(found).length,
    11,
    "eleven planted breakages still standing, eleven findings — no address led nowhere quietly",
  );
  ok(
    found.findings.every((f) => f.from && f.line > 0 && (f.address || f.kind === "from-unregistered")),
    "and every finding says which document and which line it was read from",
  );
  const kinds = new Set(kindsOf(found));
  eq(
    pointers.KINDS.filter((k) => !kinds.has(k)).sort(),
    ["from-wrong-project", "heading-closing-hash", "heading-is-fence-content", "resolver-blind"],
    "every kind is exercised except the one a fixture may not plant and the three G-107 made dormant",
  );

  // ---- and the clean half again, after a repair ----------------------------------------------
  // The reverse direction, which is what makes the empty answer mean anything: remove the planted
  // document and the corpus goes quiet again.
  unlink("broken.md");
  unlink("sysonto.md");
  await docs.index(CORPUS);
  const repaired = pointers.check({ corpus: CORPUS });
  eq(repaired.findings, [], "removing the broken document returns the corpus to empty");

  try {
    vectors.drop(concepts.COLLECTION());
  } catch {}
  for (const c of [docs.collectionOf(CORPUS)]) {
    try {
      vectors.drop(c);
    } catch {}
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${checks} checks held — every address that leads nowhere is named (RFC-093)`);
}

// The embedder is a forked child and its IPC channel holds the event loop open. Without this the
// suite prints its green summary and then hangs forever.
const done = () => vectors.stop();
main().then(done, (e) => {
  console.error(e);
  done();
  process.exit(1);
});
