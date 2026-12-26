// smoke:instances — RFC-100 §6. A STANZA MINTS A NODE, AND THE NODE RESOLVES.
//
// Three claims, three separate looks: existence with its type and its edges, the graph answering the
// question that had no record behind it, and the adopted key doing the one job a document id could
// not. The third is the whole reason the key was argued before the press — a document's number is a
// contested global namespace with an open gap against it, and the largest population of stanzas
// (fifteen SKILL.md feet) has no number at all.
//
// REAL DOCUMENTS, REAL REGISTRY, REAL PARSE — the minting rides `replaceFrom`, which is where a
// stanza's registration actually lands, so a suite that called `mint` directly would prove the
// writer and not the mechanism.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "instances-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(ROOT, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = `instances-smoke-${Date.now().toString(36)}`;
process.env.AUTOBOT_DOCUMENTS = path.join(ROOT, "documents.json");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const LIVE = path.join(os.homedir(), ".autobot", "context", "instances.json");
const liveBefore = fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent";

const concepts = require("../electron/agents/concepts.cjs");
const instances = require("../electron/agents/instances.cjs");
const registry = require("../electron/markdown/registry.cjs");
const ctx = require("../electron/agents/context.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

const doc = (id, text, kind = "rfc") => {
  const abs = path.join(ROOT, `${id}.md`);
  fs.writeFileSync(abs, text);
  const up = registry.upsert({ id, kind, path: abs });
  assert.ok(up.ok, `could not register ${id}: ${JSON.stringify(up)}`);
  return abs;
};

// THE REGISTRATION MOTION, exactly as the indexer performs it — stanza, then replaceFrom WITH the
// stanza. A caller that passes no stanza retires, which is its own assertion below.
const index = async (abs) => {
  const st = await concepts.stanzaOf(fs.readFileSync(abs, "utf8"), { home: abs });
  return { st, w: await concepts.replaceFrom(abs, st.concepts, st) };
};

const tool = ctx.toolsFor({ slot: "inst", projectCode: "inst" }).find((t) => t.name === "concepts");
const say = async (args) => String((((await tool.handler(args, {})).content || [])[0] || {}).text || "");

async function main() {
  // ── 1 · c-a-stanza-is-a-node-you-can-dial ────────────────────────────────────────────────────
  const planBody = "The subject this plan is actually about, written out at length so the node has something to be typed by.";
  const plan = doc(
    "RFC-930",
    `<rfc>\n\n# RFC-930 — declares and points\n\n<ontology scope="project:inst" label="the plan">\n` +
      `<concept id="the-plan-subject" label="the plan subject">\n${planBody}\n</concept>\n` +
      `<uses ref="concept:project:inst:the-plan-subject" relationship="its own subject, named twice on purpose"/>\n` +
      `</ontology>\n`,
  );
  const { st, w } = await index(plan);
  assert.strictEqual(st.scope, "project:inst");
  assert.strictEqual((w.wrote || []).length, 1, "the fixture must register one concept");

  const addr = instances.addressOf(instances.resolve(`instance:${instances.keyFor(plan).key}`).instance || {});
  assert.ok(addr, `no instance was minted for ${plan}`);
  const dialled = await say({ ref: addr });
  assert.match(dialled, /IS A: concept:project:inst:the-plan-subject/);
  assert.match(dialled, /POINTS AT:/);
  assert.match(dialled, /its own subject, named twice on purpose/);
  assert.match(dialled, /registered as RFC-930/);
  ok("A REGISTERED STANZA MINTS A NODE AND THE NODE DIALS — typed by the self-concept its foot opens with, carrying its references as edges with the author's sentence, through the same `ref` parameter a concept uses");

  // A SKILL'S FOOT ANSWERS THE SAME WAY DESPITE HAVING NO REGISTRY ROW — the clause the whole key
  // argument turns on. Its home is the path-shaped `<name>/SKILL.md` that `homeOf` synthesises
  // because there is no row to look one up in, and that is all the identity it needs.
  const SKILL_HOME = "concept-building/SKILL.md";
  await concepts.replaceFrom(
    SKILL_HOME,
    [{ id: "a-skill-concept", scope: "agent:inst", label: "a skill concept", body: "What the procedure is about." }],
    { scope: "agent:inst", references: [{ ref: "concept:project:inst:the-plan-subject", relationship: "the plan this procedure executes" }] },
  );
  const skillAddr = `instance:${instances.NO_PROJECT}:${SKILL_HOME}`;
  const skillDial = await say({ ref: skillAddr });
  assert.match(skillDial, /IS A: concept:agent:inst:a-skill-concept/);
  assert.match(skillDial, /with no registry row — its path is its whole identity/);
  assert.match(skillDial, /the plan this procedure executes/);
  // AND THE ADDRESS HAS NO HOLE IN IT. An empty middle segment reads as a bug at every surface that
  // prints one, which is why "outside every project" is a character rather than an absence.
  assert.ok(!/instance::/.test(skillDial), `the address has an empty project segment: ${skillDial}`);
  ok("...AND A SKILL'S FOOT MINTS ONE TOO, with no registry row anywhere — the clause the path key exists for, since fifteen SKILL.md feet carry a stanza and not one carries a registration leaf");

  // A FOOT OF PURE REFERENCES STILL MINTS, which is the commonest gap shape in this repo. Refusing to
  // would leave exactly the documents whose EDGES matter most unwalkable.
  const pointer = doc(
    "G-930",
    `<gap/>\n\n# G-930 — points only\n\n<ontology scope="project:inst" label="points">\n` +
      `<uses ref="concept:project:inst:the-plan-subject" relationship="the subject this gap is filed against"/>\n` +
      `</ontology>\n`,
    "gap",
  );
  await index(pointer);
  const gapDial = await say({ ref: `instance:${instances.keyFor(pointer).key}` });
  assert.match(gapDial, /IS A: nothing — its foot declares no concept of its own, only references/);
  assert.match(gapDial, /the subject this gap is filed against/);
  ok("A FOOT OF PURE REFERENCES MINTS A NODE WITH NO TYPE — `of` is null and says so, because the commonest gap shape declares nothing and is exactly the document whose edges matter");

  // ── 2 · c-references-become-walkable ─────────────────────────────────────────────────────────
  //
  // The question that had no record behind it: the concepts a stanza DECLARES are durable through the
  // `home=` join, but what a stanza POINTS AT was persisted only as per-run hold rows that clear when
  // the run closes. This is the walk that could not be taken.
  {
    const onConcept = await say({ ref: "concept:project:inst:the-plan-subject" });
    assert.match(onConcept, /INSTANCES \(documents this concept TYPES\):/);
    assert.match(onConcept, /REFERENCED BY:/);
    // BOTH documents that point at it, and the SKILL as well — three different homes, one of them
    // with no registry row at all.
    assert.match(onConcept, new RegExp(`instance:${instances.keyFor(plan).key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    assert.match(onConcept, new RegExp(`instance:${instances.keyFor(pointer).key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    assert.ok(onConcept.includes(SKILL_HOME), `the skill does not appear in the concept's documents: ${onConcept}`);
    // THE TWO RELATIONS ARE NAMED SEPARATELY — a document this concept TYPES and one that merely
    // points at it are different facts, and a reader who cannot tell them apart cannot ask "what is
    // this" differently from "who cites this".
    const typesAt = onConcept.indexOf("INSTANCES (documents this concept TYPES)");
    const citesAt = onConcept.indexOf("REFERENCED BY");
    assert.ok(typesAt >= 0 && citesAt > typesAt, "the two relations are not told apart");
    assert.ok(
      onConcept.slice(typesAt, citesAt).includes(instances.keyFor(plan).key),
      "the document whose self-concept this is was not listed as typing it",
    );
    ok("DIALING A DEFINITION LISTS THE DOCUMENTS THAT STAND IN ITS GRAPH — the ones it types and the ones that merely point at it, named separately, including a skill with no registry row");

    // AND THE WALK CONTINUES. From the gap to its reference to the OTHER documents that reference the
    // same thing — "who else references what this gap references", without opening a file.
    const fromGap = await say({ ref: `instance:${instances.keyFor(pointer).key}` });
    const refd = [...fromGap.matchAll(/concept:[a-z]+(?::[^\s)\]]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
    assert.ok(refd.length >= 1, `the gap's node named no references to walk to: ${fromGap}`);
    const back = await say({ ref: refd[0] });
    const siblings = [...back.matchAll(/instance:\S+/g)].map((m) => m[0]);
    assert.ok(siblings.length >= 2, `the walk back from the reference found ${siblings.length} documents, so it is not a walk`);
    ok("...AND THE WALK CONTINUES THROUGH IT — gap → what it references → every other document that references the same thing, in two dials and no file opened");

    // THE ABSENCE IS STATED. A concept nothing registers says so, rather than printing two empty
    // headings a reader has to interpret as "nothing" instead of "not asked".
    await concepts.save({ id: "unnamed-by-any-document", scope: "project:inst", label: "unnamed", body: "Nothing's stanza names this." });
    const lonely = await say({ ref: "concept:project:inst:unnamed-by-any-document" });
    assert.match(lonely, /DOCUMENTS: no registered stanza names this concept\./);
    ok("...and a concept no stanza names SAYS SO rather than printing empty headings, because an absent list and an unasked question read identically otherwise");
  }

  // ── 3 · c-a-renumber-orphans-nothing ─────────────────────────────────────────────────────────
  //
  // THE CLAIM THE KEY WAS ARGUED FOR. A document id is a contested global namespace with an open gap
  // against it — eleven ids contested across five repos when this was measured — so an instance
  // addressed by id would fork the one thing the registry refuses to let split.
  {
    const before = instances.resolve(`instance:${instances.keyFor(plan).key}`);
    assert.ok(before.found && before.instance.docId === "RFC-930");
    // THE ID RESOLVES TOO, as a SECONDARY lookup, and the answer says which door answered so a caller
    // can tell a stable address from a number that may move under it.
    const byId = instances.resolve("instance:RFC-930");
    assert.ok(byId.found, "the registry id did not resolve at all");
    assert.strictEqual(byId.by, "docId");
    assert.strictEqual(byId.instance.key, before.instance.key, "the id resolved to a different node than the path");
    assert.strictEqual(instances.resolve(`instance:${before.instance.key}`).by, "key", "the path did not answer as the key");

    // RENUMBER IT — the same file, a new id, re-indexed exactly as the indexer would.
    registry.remove("RFC-930");
    const up = registry.upsert({ id: "RFC-931", kind: "rfc", path: plan });
    assert.ok(up.ok, JSON.stringify(up));
    fs.writeFileSync(plan, fs.readFileSync(plan, "utf8").replace("RFC-930 —", "RFC-931 —"));
    await index(plan);

    const after = instances.resolve(`instance:${instances.keyFor(plan).key}`);
    assert.ok(after.found, "the instance address broke when the document was renumbered");
    assert.strictEqual(after.instance.key, before.instance.key, "the key moved with the number");
    assert.strictEqual(after.instance.docId, "RFC-931", "the riding attribute did not follow the renumber");
    // AND THE OLD NUMBER NO LONGER ANSWERS, which is the honest half: the id is an attribute, so it
    // goes where the registry says it went. Nothing pointing at the ADDRESS broke.
    assert.strictEqual(instances.resolve("instance:RFC-930").found, false, "the retired number still answers");
    const stillDials = await say({ ref: `instance:${before.instance.key}` });
    assert.match(stillDials, /IS A: concept:project:inst:the-plan-subject/);
    assert.match(stillDials, /registered as RFC-931/);
    ok("A RENUMBER ORPHANS NOTHING — the path is the key so the address survives the document's number changing, the id follows the registry as the attribute it is, and a dial on the old address still answers");

    // ONE NODE PER PATH, NOT ONE PER INDEX. A re-index is one node whose edges changed, and a second
    // row for one path would fork the identity the key exists to keep singular.
    const rows = instances.all().filter((r) => r.path === instances.keyFor(plan).path);
    assert.strictEqual(rows.length, 1, `re-indexing minted ${rows.length} nodes for one document`);
    ok("...and re-indexing REPLACES rather than appending — one node per path however many times it is indexed");

    // A CONTESTED ID IS ANSWERED AS THE AMBIGUITY IT IS, never resolved to the first. This is the
    // failure the path key exists to make impossible, reproduced through the attribute to prove the
    // fallback does not quietly reintroduce it.
    const twin = doc("RFC-931", `<rfc>\n\n# RFC-931 — the twin\n\n<ontology scope="project:inst" label="twin">\n<uses ref="concept:project:inst:the-plan-subject" relationship="the same subject from a second file"/>\n</ontology>\n`);
    await index(twin);
    const contested = instances.resolve("instance:RFC-931");
    if (contested.found) {
      // The registry refused the second claimant, which is its own correct behaviour — then only one
      // node carries the id and the fallback is unambiguous. Say which happened rather than assuming.
      assert.strictEqual(instances.all().filter((r) => r.docId === "RFC-931").length, 1);
      ok("a contested id never reached two nodes because the REGISTRY refused the second claimant — the fallback was never asked an ambiguous question");
    } else {
      assert.match(contested.why, /names 2 documents/);
      assert.match(contested.why, /not the key/);
      assert.ok((contested.matches || []).length === 2, "the ambiguity did not name both addresses");
      ok("A CONTESTED ID IS ANSWERED AS AN AMBIGUITY WITH BOTH ADDRESSES NAMED — the secondary lookup does not quietly reintroduce the fork the path key exists to prevent");
    }
  }

  // ── THE DOCUMENT LEAVING RETIRES ITS NODE ────────────────────────────────────────────────────
  // `replaceFrom(source, [])` with no stanza is the indexer's retire arm, and a node that outlived
  // its document would be a dead address answering confidently.
  {
    const key = instances.keyFor(pointer).key;
    assert.ok(instances.resolve(`instance:${key}`).found, "the fixture must be minted before a retirement means anything");
    await concepts.replaceFrom(pointer, []);
    assert.strictEqual(instances.resolve(`instance:${key}`).found, false, "the node outlived the stanza that minted it");
    const gone = await say({ ref: `instance:${key}` });
    assert.match(gone, /no instance answers to/);
    ok("THE STANZA LEAVING RETIRES THE NODE — the indexer's own retire arm takes it, and a dial on the dead address says nothing answers rather than answering confidently");
  }

  assert.strictEqual(
    fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent",
    liveBefore,
    "this suite wrote the USER'S instance store",
  );
  ok("his own instances.json is untouched");

  console.log(`\n${n} checks passed — RFC-100 §6: a stanza mints a node, the node resolves, and the path is the key\n`);
  // EXPLICIT, like every suite here that touches the vector store: the embedding client keeps a
  // handle open, so a suite that merely falls off the end of main() runs green and never exits — the
  // gate then waits on it forever, which reads exactly like a stall in the code under test. Cost
  // twenty minutes of bisecting a registration path that was fine the whole time.
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
