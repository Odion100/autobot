// RFC-099 slice 7 — COLLECTION AT A RUN'S BIRTH, at the module level.
//
// The gate's doors prove this through the real worklist and the real attach reply; this suite proves
// the half a door cannot reach in one look — the resolution table itself, every row of it, including
// the three that resolve to NOTHING on purpose. Real files, a real documents registry, the real
// stanza reader, a scratch everything.
//
// WHY A SECOND SUITE AT ALL: the gate presses the verb an agent meets, which is the right place for
// the claims. The §4 table is a mapping with eight kinds and five source prefixes, and asserting all
// of it through attach replies would be thirteen gate entries saying one thing each.

import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "collection-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(ROOT, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = `collection-smoke-${Date.now().toString(36)}`;
process.env.AUTOBOT_DOCUMENTS = path.join(ROOT, "documents.json");
process.env.AUTOBOT_WORKLISTS_DIR = path.join(ROOT, "worklists");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const concepts = require("../electron/agents/concepts.cjs");
const registry = require("../electron/markdown/registry.cjs");
const worklist = require("../electron/agents/worklist.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

const doc = (id, text, kind = "rfc") => {
  const abs = path.join(ROOT, `${id}.md`);
  fs.writeFileSync(abs, text);
  const up = registry.upsert({ id, kind, path: abs });
  assert.ok(up.ok, `could not register ${id}: ${JSON.stringify(up)}`);
  return abs;
};

const stanza = (scope, id, label, body) =>
  `<ontology scope="${scope}" label="${label}">\n<concept id="${id}" label="${label}">\n${body}\n</concept>\n</ontology>\n`;

async function indexOf(abs) {
  const text = fs.readFileSync(abs, "utf8");
  const st = await concepts.stanzaOf(text, { home: abs });
  if (!st.scope) return 0;
  const w = await concepts.replaceFrom(abs, st.concepts);
  return (w.wrote || []).length;
}

// ── THE DOCUMENTS ARE THE PRIMARY SOURCE, AND A PROCEDURE IS A SMALLER, SECOND THING ───────────
{
  const plan = doc("RFC-900", `<rfc>\n\n# RFC-900\n\n${stanza("project:collect", "the-subject", "the subject", "What the work is actually about.")}`);
  assert.strictEqual(await indexOf(plan), 1);

  const r = await concepts.collectFor({
    run: "assignment:slice-seven",
    attachments: [{ kind: "rfc", ref: "RFC-900" }],
    by: "collectsmoke",
  });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepStrictEqual(r.collected.map((c) => c.address), ["concept:project:collect:the-subject"]);
  assert.strictEqual(r.collected[0].via, "rfc:RFC-900", "the row wears what named it");
  assert.deepStrictEqual(r.from, [{ via: "rfc:RFC-900", home: plan, found: 1 }]);
  ok("an attached document's own concepts are collected, each wearing the document that declared it");

  // AND THE JOIN IS THE DOCUMENT'S PATH, which is the one fact this whole mechanism rests on: the
  // registry's `path` and the stanza's `home` are the same string, so nothing re-parses to resolve.
  assert.strictEqual(registry.get("RFC-900").path, plan);
  assert.strictEqual(concepts.read().find((c) => c.id === "the-subject").home, plan);
  ok("the join is the document's own path — the registry's row and the concept's home are one string");
}

// ── NOTHING IS STANDING THAT THE WORK DID NOT NAME ─────────────────────────────────────────────
{
  const bare = await concepts.collectFor({ run: "assignment:named-nothing", by: "collectsmoke" });
  assert.ok(bare.ok);
  assert.strictEqual(bare.collected.length, 0);
  assert.strictEqual(bare.from.length, 0, "nothing was even looked at, which is different from looking and finding none");
  assert.ok(concepts.read().length > 0, "and the concepts exist — the emptiness is about the run, not the store");
  ok("a run naming no document and following no procedure collects nothing, with the store full beside it");

  // THE SOURCE MUST STILL BE A RUN SOMETHING CAN RIDE, and the refusal is the hold's own — one
  // wording for one rule, so a collection cannot teach a second dialect of it.
  const loose = await concepts.collectFor({ run: "notes:whatever", by: "collectsmoke" });
  assert.strictEqual(loose.ok, false);
  assert.strictEqual(loose.refused, true);
  assert.match(loose.why, /a hold rides a worklist/);
  assert.match(loose.why, /RIGHTLY HAS NO RUN AT ALL/);
  ok("a source nothing reads is refused with the hold's own refusal, not a second wording of it");
}

// ── THE §4 TABLE, ROW BY ROW ───────────────────────────────────────────────────────────────────
{
  // THE FOUR KINDS THAT ARE NOT DOCUMENTS ARE REPORTED AS SUCH. A branch, a card and a link declare
  // nothing — and the thing that matters is that "collected nothing" and "could not have collected
  // anything" are different answers, because only one of them is worth investigating.
  const notDocs = await concepts.collectFor({
    run: "assignment:table",
    attachments: [{ kind: "branch", ref: "ElementLocator" }, { kind: "card", ref: "a-fact" }, { kind: "link", ref: "https://x" }],
    by: "collectsmoke",
  });
  assert.deepStrictEqual(notDocs.carriesNoDocument, ["branch:ElementLocator", "card:a-fact", "link:https://x"]);
  assert.strictEqual(notDocs.collected.length, 0);
  assert.strictEqual(notDocs.from.length, 0);
  ok("a branch, a card and a link are reported as carrying no document rather than silently skipped");

  // A REF NAMING NO REGISTERED DOCUMENT SAYS WHICH REF, not that the collection was empty.
  const missing = await concepts.collectFor({
    run: "assignment:table",
    attachments: [{ kind: "rfc", ref: "RFC-99999" }],
    by: "collectsmoke",
  });
  assert.strictEqual(missing.unresolved.length, 1);
  assert.match(missing.unresolved[0].why, /no registered document answers to "RFC-99999"/);
  ok("an attachment naming no registered document is reported by name with the reason");
}

// ── AN ARC ATTACHMENT IS AN OBJECTIVE ADDRESS, AND THE CONCEPTS ARE THE ARC'S ───────────────────
{
  const arc = doc("ARC-900", `<arc>\n\n# ARC-900\n\n${stanza("project:collect", "the-objective", "the objective", "A goal several agents build toward.")}`, "arc");
  assert.strictEqual(await indexOf(arc), 1);
  const r = await concepts.collectFor({
    run: "assignment:on-an-objective",
    // THE SHAPE A RUN ACTUALLY ATTACHES — `attach`'s own description calls an arc ref an objective
    // address, so resolving the literal string would miss the commonest arc row there is.
    attachments: [{ kind: "arc", ref: "ARC-900-O2" }],
    by: "collectsmoke",
  });
  assert.deepStrictEqual(r.collected.map((c) => c.address), ["concept:project:collect:the-objective"]);
  assert.strictEqual(r.collected[0].via, "arc:ARC-900-O2", "the row wears the OBJECTIVE the run was dispatched, not the document it resolved through");
  ok("an arc attached by an objective address resolves to the arc document, and the row keeps the objective's name");
}

// ── A DOCUMENT THAT DECLARES AND WAS NEVER INDEXED IS A REPORTED FACT ───────────────────────────
{
  const stale = doc("RFC-901", `<rfc>\n\n# RFC-901\n\n${stanza("project:collect", "never-indexed", "never indexed", "Declared, and in no store.")}`);
  // deliberately NOT indexed
  const r = await concepts.collectFor({ run: "assignment:stale", attachments: [{ kind: "rfc", ref: "RFC-901" }], by: "collectsmoke" });
  assert.strictEqual(r.collected.length, 0);
  assert.deepStrictEqual(r.from, [{ via: "rfc:RFC-901", home: stale, found: 0 }]);
  assert.deepStrictEqual(r.declaredNotRegistered, [{ via: "rfc:RFC-901", home: stale }]);
  ok("a document whose stanza nobody indexed is named as declaring-not-registered rather than reading as one with no concepts");

  // AND A DOCUMENT WITH GENUINELY NO STANZA DRAWS NOT ONE WORD — the contrast is the whole value of
  // the report above. Same shape as G-123's reading one layer along.
  const plainAbs = doc("RFC-902", "<rfc>\n\n# RFC-902\n\nNo vocabulary here at all.\n");
  const q = await concepts.collectFor({ run: "assignment:stale", attachments: [{ kind: "rfc", ref: "RFC-902" }], by: "collectsmoke" });
  assert.strictEqual(q.collected.length, 0);
  assert.deepStrictEqual(q.from, [{ via: "rfc:RFC-902", home: plainAbs, found: 0 }]);
  assert.strictEqual(q.declaredNotRegistered, undefined, "a document that declares nothing is not a finding");
  ok("and a document carrying no stanza at all draws no report — the two emptinesses are told apart");
}

// ── POSITION INDEPENDENCE, THROUGH THE COLLECTION AND NOT ONLY THE READER ───────────────────────
{
  const body = "The same definition, stated in two different places in two different files.";
  const top = doc("RFC-903", `<rfc>\n\n${stanza("project:collect", "up-front", "up front", body)}\n# RFC-903\n\nthe design comes after.\n`);
  const bottom = doc("RFC-904", `<rfc>\n\n# RFC-904\n\nthe design comes first.\n\n${stanza("project:collect", "at-the-foot", "at the foot", body)}`);
  assert.strictEqual(await indexOf(top), 1);
  assert.strictEqual(await indexOf(bottom), 1);

  const a = await concepts.collectFor({ run: "assignment:top", attachments: [{ kind: "rfc", ref: "RFC-903" }], by: "collectsmoke" });
  const b = await concepts.collectFor({ run: "assignment:bottom", attachments: [{ kind: "rfc", ref: "RFC-904" }], by: "collectsmoke" });
  // IDENTICAL IN EVERY FIELD BUT THE NAMES — asserted as a shape rather than as two counts, because
  // "both collected one" would pass even if one of them arrived differently.
  const shape = (r) => ({ collected: r.collected.length, found: r.from[0].found, unresolved: r.unresolved, declared: r.declaredNotRegistered });
  assert.deepStrictEqual(shape(a), shape(b));
  assert.deepStrictEqual(a.collected.map((c) => c.id), ["up-front"]);
  assert.deepStrictEqual(b.collected.map((c) => c.id), ["at-the-foot"]);
  ok("a document declaring up front and one declaring at the foot collect identically in every field but the name");
}

// ── THE SAME SUBJECT NAMED BY TWO DOCUMENTS IS ONE ROW WEARING BOTH NAMES ───────────────────────
{
  const shared = stanza("project:collect", "shared-subject", "shared subject", "A subject an RFC and the gap it closes both declare.");
  const one = doc("RFC-905", `<rfc>\n\n# RFC-905\n\n${shared}`);
  const two = doc("G-905", `<gap>\n\n# G-905\n\n${shared}`, "gap");
  await indexOf(one);
  await indexOf(two);
  const r = await concepts.collectFor({
    run: "assignment:both",
    attachments: [{ kind: "rfc", ref: "RFC-905" }, { kind: "gap", ref: "G-905" }],
    by: "collectsmoke",
  });
  const set = concepts.heldSets({ by: "collectsmoke", run: "assignment:both" });
  assert.strictEqual(set.runs[0].count, 1, "two documents naming one subject is ONE standing concept");
  assert.deepStrictEqual(set.runs[0].concepts[0].via.sort(), ["gap:G-905", "rfc:RFC-905"]);
  assert.strictEqual(r.collected.length + r.already.length, 2, "both attachments were resolved — the dedupe is on the row, not on the reading");
  ok("one subject declared by two attached documents stands as one row wearing both names");
}

// ── THE PRUNING IS THE JUDGMENT, AND IT SURVIVES A RE-ATTACH; THE RUN CLOSING CLEARS BOTH ───────
{
  const att = [{ kind: "rfc", ref: "RFC-900" }];
  await concepts.collectFor({ run: "assignment:pruning", attachments: att, by: "collectsmoke" });
  assert.strictEqual(concepts.heldSets({ by: "collectsmoke", run: "assignment:pruning" }).total, 1);

  const d = concepts.drop({ id: "the-subject", scope: "project:collect", run: "assignment:pruning", by: "collectsmoke" });
  assert.strictEqual(d.dropped, 1);
  assert.strictEqual(d.remembered, true, "the drop is recorded, not only performed");

  const again = await concepts.collectFor({ run: "assignment:pruning", attachments: att, by: "collectsmoke" });
  assert.strictEqual(again.from[0].found, 1, "the document still resolves and still declares it");
  assert.strictEqual(again.collected.length, 0, "and it is not put back");
  assert.strictEqual(again.honouredDrops, 1);
  ok("a pruned concept is not resurrected by re-attaching the document that declared it, and the re-collection says so");

  // AND THE TOMBSTONE DIES WITH THE RUN. A judgment made about one piece of work must not hold a
  // concept out of the next one — which is the difference between pruning and forgetting.
  const rel = concepts.releaseRun({ run: "assignment:pruning", by: "collectsmoke" });
  assert.ok(rel.ok);
  assert.strictEqual(rel.dropsCleared, 1);
  const after = await concepts.collectFor({ run: "assignment:pruning", attachments: att, by: "collectsmoke" });
  assert.strictEqual(after.collected.length, 1, "a new run over the same documents collects the subject again");
  ok("the run closing clears its pruning along with its set, so the next run over the same documents starts whole");
}

// ── THE AGENT'S OWN HOLD IS TOLD APART FROM WHAT THE WORK COLLECTED ─────────────────────────────
{
  await concepts.save({ id: "coined-mid-work", scope: "project:collect", label: "coined mid-work", body: "A concept minted while the work was happening.", relations: [{ verb: "mentions", to: "concept:project:collect:the-subject" }] });
  await concepts.collectFor({ run: "assignment:mixed", attachments: [{ kind: "rfc", ref: "RFC-900" }], by: "collectsmoke" });
  const h = concepts.hold({ id: "coined-mid-work", scope: "project:collect", run: "assignment:mixed", by: "collectsmoke" });
  assert.ok(h.ok);
  const set = concepts.heldSets({ by: "collectsmoke", run: "assignment:mixed" }).runs[0];
  assert.strictEqual(set.count, 2);
  assert.strictEqual(set.collected, 1);
  assert.strictEqual(set.takenUp, 1);
  const byId = Object.fromEntries(set.concepts.map((c) => [c.id, c]));
  assert.deepStrictEqual(byId["coined-mid-work"].via, [], "a hand-held concept wears nothing — the empty list is the answer");
  assert.strictEqual(byId["coined-mid-work"].named, true);
  assert.strictEqual(byId["the-subject"].named, false);
  ok("a concept the agent took up by hand and one the work collected are told apart on the row, not by a second field");
}

// ── THE WORKLIST CARRIES THE SET, WHICH IS WHY IT SURVIVES A COMPACTION ─────────────────────────
{
  const id = worklist.newRunId();
  worklist.writeRun(id, "session:collectsmoke:one", [{ id: "1", text: "the step", state: "active" }], "assignment:recorded", {
    brief: "the reason this exists",
    relevant: ["concept:project:collect:the-subject"],
  });
  const set = concepts.heldSets({ by: "collectsmoke", run: "assignment:recorded" });
  assert.strictEqual(set.total, 1, "the addresses an agent named on its list are standing");
  assert.strictEqual(set.runs[0].takenUp, 1, "and they read as the agent's own naming, never as a collection");
  ok("`set`'s relevant parameter records the concepts an agent named, as its own naming rather than the work's");

  // AND AN ADDRESS THAT RESOLVES TO NOTHING COSTS THE SET, NEVER THE LIST. A worklist write is the
  // one call built to survive a compaction; a bad address in it must not be able to lose the steps.
  const id2 = worklist.newRunId();
  const items = worklist.writeRun(id2, "session:collectsmoke:two", [{ id: "1", text: "still here", state: "active" }], "assignment:badaddress", {
    relevant: ["concept:project:collect:nothing-by-that-name", "not-an-address-at-all"],
  });
  assert.strictEqual(items.length, 1, "the list was written");
  assert.strictEqual(concepts.heldSets({ by: "collectsmoke", run: "assignment:badaddress" }).total, 0);
  ok("an address that resolves to nothing costs the set and never the list");
}


// ── THE SENTENCE AN AGENT ACTUALLY READS, AND THE ONE WORD THIS WHOLE MECHANISM EXISTS TO MAKE ──
// Found by buapi-3e, 2026-12-25, doing the round trip from their own door: attaching G-139 — whose
// foot is three `<uses ref=>` leaves and ZERO `<concept>` containers — was confirmed as "3 concepts
// this document DECLARES". The collection was right; the sentence taught the distinction backwards,
// to the one reader standing in front of the document titled THE COLLECTION READS WHAT A DOCUMENT
// DECLARES AND NEVER WHAT IT POINTS AT. Asserted HERE because this is where the reply's own words
// are, and the module's `how` would have gone on being correct while the sentence stayed wrong.
{
  const declares = doc("RFC-920", `<rfc>\n\n# RFC-920\n\n${stanza("project:collect", "declared-thing", "declared thing", "A concept this document really declares.")}`);
  assert.strictEqual(await indexOf(declares), 1);
  const points = doc(
    "G-920",
    `<gap/>\n\n# G-920 — a foot of pure references\n\n<ontology scope="project:collect" label="points at">\n` +
      `<uses ref="concept:project:collect:declared-thing" relationship="the thing this document points at without declaring it"/>\n` +
      `</ontology>\n`,
    "gap",
  );
  assert.strictEqual(await indexOf(points), 0, "a references-only foot declares nothing, so indexing writes no record");

  const said = (rid, source) => {
    const tools = worklist.toolsFor(() => {}, () => [], null, () => "", () => ({ id: rid, source }));
    const t = tools.find((x) => x.name === "attach");
    return async (args) => String((((await t.handler(args, {})).content || [])[0] || {}).text || "");
  };

  const rid1 = worklist.newRunId();
  worklist.writeRun(rid1, "session:collect:s1", [{ id: "1", text: "the work", state: "active" }], "assignment:points");
  const t1 = await said(rid1, "assignment:points")({ kind: "gap", ref: "G-920" });
  // THE WORDING MOVED INTO THE RENDERER (RFC-100 §2) AND THE ASSERTION FOLLOWED IT THERE, which is
  // the only honest way to move a sentence that has already been wrong once: both halves are checked
  // where the reader meets them — the HEAD, which counts, and the per-row TAG, which attributes.
  // A negative alone would have passed vacuously the moment the phrasing changed, so the positive
  // match on the tag is what makes "never as declaring" mean anything here.
  // The negative is aimed at the TWO places the claim can be made and nowhere else: the head that
  // counts, and the tag that attributes. A bare /declares/ over the whole reply matches the fixture
  // concept's own body ("A concept this document really declares.") and would red on a correct block.
  assert.ok(!/the document declares/.test(t1), `a references-only foot was confirmed as declaring: ${t1}`);
  assert.ok(!/\[declared by/.test(t1), `the row attributed a reference as a declaration: ${t1}`);
  assert.match(t1, /the document points at 1 concept/);
  assert.match(t1, /- concept:project:collect:declared-thing — .*\[pointed at by gap:G-920\]/);
  ok("A FOOT OF PURE REFERENCES IS CONFIRMED AS POINTING AT, NEVER AS DECLARING — the one word this mechanism exists to distinguish, said in the head that counts them AND on the row that attributes each one");

  const rid2 = worklist.newRunId();
  worklist.writeRun(rid2, "session:collect:s2", [{ id: "1", text: "the work", state: "active" }], "assignment:declares");
  const t2 = await said(rid2, "assignment:declares")({ kind: "rfc", ref: "RFC-920" });
  assert.match(t2, /the document declares 1/);
  assert.match(t2, /- concept:project:collect:declared-thing — .*\[declared by rfc:RFC-920\]/);
  ok("...and a document that really declares one still reads DECLARES — the control, because 'never says declares' is also what deleting the word looks like");

  // REMOVAL DOES NOT UNCOLLECT, AND THE REPLY SAYS SO. Measured by buapi-3e using removal as the
  // tidy-up and reading the count afterwards expecting it to fall: it does not, and the concepts
  // keep naming a document the run no longer carries. Whether that is right is a design question;
  // that the reader is told is not.
  const t3 = await said(rid2, "assignment:declares")({ kind: "rfc", ref: "RFC-920", remove: true });
  assert.match(t3, /^removed rfc RFC-920/);
  assert.match(t3, /its concepts stay standing and keep naming it/);
  assert.match(t3, /concepts\(\{drop\}\)/);
  // ── `run:` TAKES THE ID EVERY REPLY PRINTS, AND AN UNRESOLVABLE ONE IS REFUSED FOR BOTH VERBS ──
  // The defect buapi-3e chased to this door across three documents: `run:` was matched against the
  // run's SOURCE only, while every tool reply names its ID ("attached gap G-93 on run rmy3hmyja01").
  // Passing that id resolved to nothing, and the `run && !chosen` refusal sat BELOW the drop branch —
  // so `hold` was refused by name while `drop` fell through with no run at all, which removes the row
  // from every run and writes NO tombstone. "Put down …", the count falls, and the concept comes back
  // on the next attach carrying every attribution it ever had.
  {
    const ctx = require("../electron/agents/context.cjs");
    const ctool = ctx.toolsFor({ slot: "collect", projectCode: "collect" }).find((x) => x.name === "concepts");
    const say = async (args) => String((((await ctool.handler(args, {})).content || [])[0] || {}).text || "");
    const RUNSRC = "assignment:by-id";
    const rid = worklist.newRunId();
    worklist.writeRun(rid, "session:collect:s9", [{ id: "1", text: "the work", state: "active" }], RUNSRC);

    const bogus = await say({ drop: "concept:project:collect:declared-thing", run: "assignment:not-a-run" });
    assert.match(bogus, /no open run matching "assignment:not-a-run"/);
    assert.match(bogus, /takes a run's SOURCE or its id/);
    assert.match(bogus, new RegExp(rid));
    ok("AN UNRESOLVABLE RUN IS REFUSED FOR A DROP, naming every open run by source AND id — the guard existed and sat below the drop branch, so a typo silently became a judgment nothing remembered");

    const attach1 = { run: RUNSRC, attachments: [{ kind: "rfc", ref: "RFC-920" }], agent: "collect", by: "collect", session: "session:collect:s9" };
    await concepts.collectFor(attach1);
    const standing = () => ((concepts.heldSets({ by: "collect" }).runs || []).find((r) => r.run === RUNSRC) || { concepts: [] }).concepts;
    assert.ok(standing().some((c) => c.id === "declared-thing"), "the fixture has to be standing before a drop means anything");

    const put = await say({ drop: "concept:project:collect:declared-thing", run: rid });
    assert.ok(!/no open run matching/.test(put), `the run ID did not resolve: ${put}`);
    assert.match(put, /Put down concept:project:collect:declared-thing/);
    assert.match(put, /the judgment is remembered for that run/);
    ok("`run:` RESOLVES A RUN BY THE ID EVERY REPLY PRINTS, not only by its source — the id was the one string an agent would naturally pass and the one that could not work, and the reply now says whether the judgment was REMEMBERED or merely taken off the row");

    const after = await concepts.collectFor({ ...attach1, attachments: [{ kind: "rfc", ref: "RFC-920" }, { kind: "gap", ref: "G-920" }] });
    assert.equal(after.honouredDrops, 1, `the tombstone was not consulted: ${JSON.stringify(after.honouredDrops)}`);
    assert.ok(!standing().some((c) => c.id === "declared-thing"), "a second document naming the concept brought it back");
    ok("...AND THE DROP SURVIVES A LATER DOCUMENT THAT ONLY REFERENCES THE SAME CONCEPT — the durable half, which no reply can prove about itself and which is the shape three documents resurrected it in");
  }

  ok("REMOVING AN ATTACHMENT SAYS WHAT IT LEAVES STANDING — the set does not shrink with the list, and an intended behaviour nobody is told about is indistinguishable from a leak");
}


// ── RFC-100 §2 · COLLECTION IS A DELIVERY MOMENT, AND THE PAYLOAD IS ASYMMETRIC ────────────────
// The dead zone this closes is the stretch between attaching a document and the first compaction
// boundary — the hottest part of a run, and the one part that delivered nothing. Proven HERE rather
// than over the renderer alone because the claim is about what an agent is HANDED at a real door.
{
  const BODY_DECLARED = "The body of a concept this document declares in its own foot, which the agent has therefore already read.";
  const WHY_DECLARED = "so the asymmetry has a sentence to carry on the declared side.";
  const both = doc(
    "RFC-921",
    `<rfc>\n\n# RFC-921 — declares one, points at another\n\n` +
      `<ontology scope="project:collect" label="both halves">\n` +
      `<concept id="local-thing" label="local thing">\n${BODY_DECLARED}\n\n**Why:** ${WHY_DECLARED}\n</concept>\n` +
      `<uses ref="concept:project:collect:declared-thing" relationship="the half this document only points at"/>\n` +
      `</ontology>\n`,
  );
  assert.strictEqual(await indexOf(both), 1, "the declared half has to be in the store for the join to find it");

  const RUNSRC = "assignment:asymmetry";
  const rid = worklist.newRunId();
  worklist.writeRun(rid, "session:collect:s21", [{ id: "1", text: "the work", state: "active" }], RUNSRC);
  const tools = worklist.toolsFor(() => {}, () => [], null, () => "", () => ({ id: rid, source: RUNSRC }));
  const attachTool = tools.find((x) => x.name === "attach");
  const say = async (args) => String((((await attachTool.handler(args, {})).content || [])[0] || {}).text || "");

  const first = await say({ kind: "rfc", ref: "RFC-921" });
  assert.match(first, /<relevant-concepts type="collection" run="assignment:asymmetry" collected="2">/);
  // AN INSTRUCTION, NOT A LIST — §2's one wording requirement. It opens with what to DO, because the
  // sentence this replaced was a row of addresses an agent could read as an acknowledgement.
  assert.match(first, /READ what follows/);
  assert.match(first, /DROP the ones it does not need/);
  assert.match(first, /the document declares 1 and points at 1 concept/);
  ok("AN ATTACH DELIVERS RATHER THAN ANNOUNCING — the reply carries a collection block that opens by saying what to do with what the run now stands on, and counts the two halves separately in its head");

  // THE ASYMMETRY, BOTH HALVES IN ONE BLOCK, AND THE WITHHOLDING IS THE HALF WORTH ASSERTING.
  // A block that simply rendered everything would pass "the referenced body is there"; only the
  // absence of the declared one proves the rule, and only the author's sentence being present proves
  // the absence is asymmetry rather than a dropped row.
  assert.ok(first.includes("A concept this document really declares."), `the POINTED-AT concept arrived without its body:\n${first}`);
  assert.ok(!first.includes(BODY_DECLARED), `the DECLARED concept's body was re-sent to an agent that just read it:\n${first}`);
  assert.match(first, new RegExp(`- concept:project:collect:local-thing — local thing\\. ${WHY_DECLARED.replace(/[.]/g, "\\.")}`));
  assert.match(first, /its body is in that document, which you have just read; dial the address for it verbatim/);
  ok("A POINTED-AT CONCEPT ARRIVES WITH ITS BODY AND A DECLARED ONE BY NAME AND THE AUTHOR'S SENTENCE — the withheld body asserted as an absence, which is the only form the asymmetry can be proven in");

  // THE LEDGER STARTS AT THE COLLECTION, which is what makes staleness computable from the run's
  // first minute instead of from its first compaction.
  // THE PLACE THE DOOR WROTE THEM AS, read off the same helper the door uses rather than guessed —
  // the whole reason `collectFor` reports its `by` is that a mismatch here matches nothing and
  // reports zero, which is the silent drop this slice had to close in the first place.
  const PLACE21 = worklist.placeOf("session:collect:s21");
  const standing = () => ((concepts.heldSets({ by: PLACE21 }).runs || []).find((r) => r.run === RUNSRC) || { concepts: [] }).concepts;
  const rows = standing();
  assert.strictEqual(rows.length, 2, `the collection did not stand: ${JSON.stringify(rows)}`);
  for (const c of rows) {
    assert.strictEqual(c.deliveries, 1, `${c.address} was handed over and recorded ${c.deliveries} meetings`);
    assert.strictEqual(c.deliveredAt[0].moment, "collection", `the door did not name itself on ${c.address}`);
    // NULL, NEVER 0 — this door genuinely does not observe the window position unless a session
    // wires its reader in, and slice 3 has to tell "unknown" from "at the start of the window".
    assert.strictEqual(c.deliveredAt[0].p, null, `an unobserved window position became a number on ${c.address}`);
  }
  ok("THE LEDGER'S FIRST ENTRY IS WRITTEN AT THE COLLECTION, naming `collection` as the door and leaving `p` null where the door does not observe it — so a hold is never born looking undelivered");

  // ── c-a-second-meeting-never-erases-the-first, the half slice 1 could not reach ───────────────
  // Slice 1 proved appending over the two delivery doors it had. RE-COLLECTION is the write path the
  // claim is actually about, and it runs through `already` — which pushed a bare address string until
  // this slice, so the recorder had no row to find and the ledger would have stayed at one entry
  // while the reply cheerfully reported a second collection.
  const bornAt = rows.map((c) => c.heldAt);
  const second = await say({ kind: "rfc", ref: "RFC-921" });
  assert.match(second, /collected="2"/, `the re-collection delivered nothing:\n${second}`);
  assert.match(second, /met again/);
  const after = standing();
  assert.strictEqual(after.length, 2, "a re-collection minted a second row for one subject");
  for (const c of after) {
    assert.strictEqual(c.deliveries, 2, `the second meeting was not appended on ${c.address}`);
    assert.strictEqual(c.deliveredAt[0].moment, "collection");
    assert.strictEqual(c.deliveredAt[1].moment, "collection");
  }
  assert.deepStrictEqual(after.map((c) => c.heldAt), bornAt, "the first acquaintance lost its date");
  ok("ATTACHING THE SAME DOCUMENT TWICE IS TWO MEETINGS WITH ONE CONCEPT — the ledger grows by one, the row says MET AGAIN, and heldAt keeps the first acquaintance's date");

  // ── c-overflow-is-named, with the budget DERIVED from the rendered block ──────────────────────
  // A budget picked by hand is how a control proves nothing: 340 characters delivered zero entries
  // on slice 1's first attempt, so "the overflow names what was left out" was asserted against a
  // block that had nothing else in it. Cutting one character below the second entry's start is a
  // budget that provably carries exactly one.
  const loop = require("../electron/agents/loopContext.cjs");
  const rel = await concepts.collectFor({ run: RUNSRC, attachments: [{ kind: "rfc", ref: "RFC-921" }], by: PLACE21 });
  const whole = loop.collectionBlock({ relevant: rel, run: RUNSRC, by: PLACE21 });
  const secondEntry = whole.indexOf("\n- concept:", whole.indexOf("- concept:") + 1);
  assert.ok(secondEntry > 0, "the fixture must render two entries for a split to mean anything");
  // +1 BECAUSE THE RENDERER SPENDS A NEWLINE PER LINE and the index lands ON the newline that
  // precedes the second entry — so the index itself is one character short of what the first entry
  // actually costs, and a budget set to it drops BOTH. Found by running it: the off-by-one reads
  // exactly like a renderer that cannot fit anything, which is the failure a hand-picked budget hides.
  const splitBudget = secondEntry + 1;
  const clipped = loop.collectionBlock({ relevant: rel, run: RUNSRC, by: PLACE21, budget: splitBudget });
  assert.strictEqual((clipped.match(/^- concept:/gm) || []).length, 1, `the derived budget did not carry exactly one entry:\n${clipped}`);
  assert.match(clipped, /…and 1 more now standing under this run/);
  assert.match(clipped, new RegExp(`did not fit this moment's ${splitBudget}-character budget`));
  assert.match(clipped, /shown by address so they stay dialable: concept:project:collect:/);
  ok("AN OVERFLOWED COLLECTION NAMES WHAT IT LEFT OUT, by address and with the budget that dropped it — asserted against a budget derived from the rendered block, because a hand-picked one is how a control ends up proving nothing");

  // AND AN OVERFLOWED ROW IS NOT RECORDED AS DELIVERED. The overflow prints an address; the gauge
  // asks whether the CONTENT was in front of the agent. Counting it would make slice 4's sort
  // bribable by exactly the holds it exists to rescue — slice 1's judgment, re-checked at the one
  // new door, because a renderer can hold that rule at two moments and break it at a third.
  const handed = [];
  loop.collectionBlock({ relevant: rel, run: RUNSRC, by: PLACE21, budget: splitBudget, delivered: handed });
  assert.strictEqual(handed.length, 1, `the overflowed row was reported as delivered: ${JSON.stringify(handed)}`);
  ok("...and the row the budget dropped is NOT reported as delivered — the address is a pointer, and the ledger records only what had its content in front of the agent");

  // A row whose kind inlines its first sentence owes one `as=` per ADDITIONAL route; one that puts
  // the body first owes one per route. Derived from the rendered row rather than hard-coded, so the
  // assertion does not quietly encode which branch the fixture happened to land in.
  const routes_expected = (block) => (/— its body is in that document/.test(block) ? 1 : 2);

  // ── RFC-102 §D — ONE CONCEPT IS ONE ROW, WHATEVER IT WAS REACHED BY ──────────────────────────
  //
  // MEASURED 2026-12-27 on a live `skill:rfc-execution` run: the document pointed at three concepts,
  // the procedure's own foot pointed at the same three, and the block announced TWELVE. The holds
  // file held NINE rows, none duplicated by concept and run — so the STORE's keying was already
  // right and the thing miscounting was the block the agent reads. The overflow line was the same
  // defect in its other half: a concept rendered from via A while its via-B twin sat in the overflow
  // got listed twice, and "…and 4 more" was really 2.
  //
  // THE FIXTURE FEEDS THE COMPOSER TWO PAIRS FOR ONE ADDRESS DIRECTLY, which is what `collectFor`
  // hands it when two sources name one concept. Going through two real attachments would prove the
  // same thing and also drag the store's own keying into an assertion about the RENDERER — and the
  // whole finding here is that those two are different layers and only one of them was broken.
  {
    // A RE-COLLECTION PUTS ITS ROWS IN `already`, NOT `collected` — this point in the suite has
    // attached RFC-921 twice, so reading `collected[0]` finds nothing. Taking whichever half has
    // rows, and asserting the population, because "the fixture is empty" and "the fold is broken"
    // read identically from a failing match.
    const source = (rel.collected || []).length ? rel.collected : rel.already || [];
    assert.ok(source.length, `the fixture needs a concept to duplicate; collected=${(rel.collected || []).length} already=${(rel.already || []).length}`);
    const one = { ...source[0], met: false };
    const addr = one.address;
    assert.ok(addr, "the collected row carries no address");
    const twoRoutes = {
      ok: true,
      collected: [
        { ...one, via: "rfc:RFC-921", relationship: "what the document says it is doing" },
        { ...one, via: RUNSRC, relationship: "what the procedure says it is doing" },
      ],
      already: [],
    };
    const folded = loop.collectionBlock({ relevant: twoRoutes, run: RUNSRC, by: PLACE21 });
    assert.match(folded, /collected="1"/, `two routes to one concept were counted as two:\n${folded}`);
    assert.strictEqual((folded.match(/^- concept:/gm) || []).length, 1, `one concept rendered as two rows:\n${folded}`);
    // THE FOLD LOSES NOTHING — both routes are named on the one row, and both sentences stand,
    // because two authors legitimately say two different things about one concept and that is
    // exactly why the store keeps them per-via.
    assert.match(folded, /rfc:RFC-921 and /, `the folded row does not name both routes:\n${folded}`);
    assert.match(folded, /what the document says it is doing/);
    assert.match(folded, /what the procedure says it is doing/);
    // A DECLARED row keeps its first sentence INLINE — it has no body under it to separate the
    // sentence from — so the count here is the ADDITIONAL routes' lines, not all of them. Asserting
    // "2 as= lines" would be asserting the referenced branch's anatomy against the declared one.
    assert.strictEqual((folded.match(/^  as=/gm) || []).length, routes_expected(folded), `every author's sentence, once each:\n${folded}`);
    ok("ONE CONCEPT REACHED BY TWO ROUTES IS ONE ROW NAMING BOTH — the count, the row and both authors' sentences, which is what makes the fold lose nothing");

    // AND THE SAME SENTENCE TWICE IS SAID ONCE. Two routes that wrote identical prose is emphasis
    // nobody authored, and it would cost the budget twice for one statement.
    const sameWords = {
      ok: true,
      collected: [
        { ...one, via: "rfc:RFC-921", relationship: "the identical sentence" },
        { ...one, via: RUNSRC, relationship: "the identical sentence" },
      ],
      already: [],
    };
    const once = loop.collectionBlock({ relevant: sameWords, run: RUNSRC, by: PLACE21 });
    assert.strictEqual((once.match(/the identical sentence/g) || []).length, 1, `a repeated sentence was printed twice:\n${once}`);
    ok("...and two routes that wrote the same sentence say it once — a duplicate line reads as emphasis and costs the budget twice for one statement");

    // THE OVERFLOW CAN NO LONGER RE-LIST WHAT IT ALREADY SHOWED, because a row cannot be rendered
    // and overflowed at the same time once the pairs are folded. This is the half he actually saw.
    const tight = loop.collectionBlock({ relevant: twoRoutes, run: RUNSRC, by: PLACE21, budget: 400 });
    const shown = tight.match(/^- (concept:\S+)/gm) || [];
    const over = (tight.match(/dialable: (.+)$/m) || [])[1] || "";
    for (const line of shown) {
      const a = line.replace(/^- /, "");
      assert.ok(!over.includes(a), `the overflow re-listed a concept it had already shown: ${a}\n${tight}`);
    }
    ok("...and the overflow line cannot re-list a concept the block already showed — the half he read as '…and 4 more' when it was really 2");
  }

  // ── THE OTHER DOOR: A RUN'S BIRTH HANDS ITS COLLECTION BACK ───────────────────────────────────
  // §2 covers attach AND opening a skill with a foot. The birth collection is deliberately
  // fire-and-forget — a run must never block on a remark parse — so the only way its answer can
  // reach an agent is a callback, and the session injects the block from there. The INJECTION
  // itself rides the shell and is a shell smoke's business; the SEAM it hangs on is provable here,
  // and without this assertion the one new call in sessions.cjs is held by nothing a gate runs.
  {
    const seen = [];
    const BIRTH = "assignment:born-delivering";
    const bid = worklist.newRunId();
    worklist.writeRun(bid, "session:collect:s22", [{ id: "1", text: "one", state: "active" }], BIRTH, {
      onCollected: (rel) => seen.push(rel),
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(seen.length, 1, `the birth collection reached nobody: ${JSON.stringify(seen)}`);
    assert.strictEqual(seen[0] && seen[0].ok, true, `the callback was handed something that is not a collection: ${JSON.stringify(seen[0])}`);
    assert.strictEqual(seen[0].run, BIRTH, "the collection named a different run than the one born");
    // AT BIRTH ONLY, like the cadence stamp beside it — re-collecting on every `set` would re-add
    // concepts the agent has since pruned, and re-deliver a block it has already read.
    worklist.writeRun(bid, "session:collect:s22", [{ id: "1", text: "one", state: "done" }], BIRTH, {
      onCollected: (rel) => seen.push(rel),
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(seen.length, 1, "a later set re-ran the collection, which would re-deliver a block the agent already read");
    ok("A RUN'S BIRTH HANDS ITS COLLECTION BACK TO WHOEVER CAN REACH THE AGENT — once, at birth only, without the birth itself waiting on the parse");
  }
}


// ── THE HAND DOOR FOR PASSAGES (his landing 2026-12-26) ─────────────────────────────────────────
//
// "It's not only concepts… there'll be important chunks that I want to point to" — an agent pins a
// corpus passage to one of its OPEN runs by hand, and the pin lives exactly like a foot-pinned one:
// same ledger row shape, same rendering, same tombstone the collection honours, same release at the
// run's end. The lifecycle is the whole argument — he rejected free injection because an injected
// thing never knows when to go away; a pin riding a run does.
{
  const RUNH = "assignment:chunkhand";
  const WHO = "collectsmoke";
  const ADDR = "corpus:how-we-work:claims.md#What a claim is";

  // the one shared test — the doors and the collection must never disagree about what a passage is
  assert.strictEqual(concepts.chunkAddress(ADDR), ADDR, "the shared address test refused a well-formed corpus address");
  assert.strictEqual(concepts.chunkAddress("concept:system:claim"), null, "a concept address read as a passage");

  // refused without a sourced run — a pin rides a worklist, like every hold
  const noRun = concepts.holdChunk({ chunk: ADDR, relationship: "the chapter this work stands on", by: WHO });
  assert.strictEqual(noRun.ok, false, "a hand pin with no run was accepted — it would be held by nothing");
  assert.strictEqual(noRun.refused, true, "the no-run refusal lost its shape");

  // refused without the sentence — takeChunk's own rule, enforced at the hand too
  const noWhy = concepts.holdChunk({ chunk: ADDR, run: RUNH, by: WHO });
  assert.strictEqual(noWhy.ok, false, "a hand pin with no relationship was accepted — nobody could ever prune it");
  assert.ok(/relationship/.test(noWhy.why), `the refusal does not name what is missing: ${noWhy.why}`);

  // held, rendered, and deduped
  const h = concepts.holdChunk({ chunk: ADDR, relationship: "the chapter this work stands on", run: RUNH, by: WHO });
  assert.strictEqual(h.ok, true, `the pin was refused: ${JSON.stringify(h)}`);
  const again = concepts.holdChunk({ chunk: ADDR, relationship: "a second sentence", run: RUNH, by: WHO });
  assert.strictEqual(again.already, true, "the same passage pinned twice on one run made two rows");
  const sets = concepts.heldSets({ by: WHO, run: RUNH });
  const rows = (sets.runs || []).flatMap((r) => r.held || r.concepts || r.rows || []);
  const mine = rows.find((r) => r.chunk === ADDR);
  assert.ok(mine, `heldSets does not render the hand pin: ${JSON.stringify(sets)}`);
  assert.strictEqual(mine.address, ADDR, "the pin's address is not the corpus address every surface prints");
  assert.strictEqual((mine.as || []).some((a) => a.relationship === "the chapter this work stands on"), true, "the sentence did not survive to the row");
  assert.strictEqual((mine.via || []).length, 0, "a hand pin wears a via — it would render as a document's naming instead of 'pinned'");
  ok("A PASSAGE IS PINNED BY HAND onto an open run — refused without a run, refused without the sentence, deduped, and rendered on the same row shape as a foot-pinned chunk");

  // dropped, remembered — and the COLLECTION honours the hand tombstone
  const d = concepts.dropChunk({ chunk: ADDR, run: RUNH, by: WHO });
  assert.strictEqual(d.dropped, 1, "the drop removed nothing");
  assert.strictEqual(d.remembered, true, "the drop left no tombstone — a re-attach would resurrect the judgment");
  const pinDoc = doc("RFC-905", `<rfc>\n\n# RFC-905\n\n<ontology scope="project:collect" label="pins the same passage">\n<uses ref="${ADDR}" relationship="the same passage, pinned by a foot" />\n</ontology>\n`);
  void pinDoc;
  const re = await concepts.collectFor({ run: RUNH, attachments: [{ kind: "rfc", ref: "RFC-905" }], by: WHO });
  const back = (re.collected || []).concat(re.already || []).filter((c) => c.chunk === ADDR);
  assert.strictEqual(back.length, 0, `the foot resurrected a passage the hand had pruned: ${JSON.stringify(back)}`);
  ok("...and the hand DROP is remembered against the run — a document whose foot pins the same passage does not bring it back");

  // the run's end releases a hand pin like everything else on the ledger
  const h2 = concepts.holdChunk({ chunk: "corpus:how-we-work:code.md#Where code lives", relationship: "kept to the end to watch the release", run: RUNH, by: WHO });
  assert.strictEqual(h2.ok, true);
  concepts.releaseRun({ run: RUNH, by: WHO });
  const after = concepts.heldSets({ by: WHO, run: RUNH });
  const left = (after.runs || []).flatMap((r) => r.held || r.concepts || r.rows || []);
  assert.strictEqual(left.length, 0, `the run's release left hand pins standing: ${JSON.stringify(left)}`);
  ok("...and the run's RELEASE clears a hand pin — the lifecycle that made pinning acceptable where injection was not");
}

console.log(`\n${n} assertions, all green — RFC-099 slice 7 and RFC-100 §2: the run collects its material, nothing arrives that the work did not name, and the collection HANDS IT OVER\n`);
process.exit(0);
