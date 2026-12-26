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
  assert.ok(!/this document declares/.test(t1), `a references-only foot was confirmed as declaring: ${t1}`);
  assert.match(t1, /this document points at: concept:project:collect:declared-thing/);
  ok("A FOOT OF PURE REFERENCES IS CONFIRMED AS POINTING AT, NEVER AS DECLARING — the one word this mechanism exists to distinguish, in the sentence the reader meets rather than only in the row underneath");

  const rid2 = worklist.newRunId();
  worklist.writeRun(rid2, "session:collect:s2", [{ id: "1", text: "the work", state: "active" }], "assignment:declares");
  const t2 = await said(rid2, "assignment:declares")({ kind: "rfc", ref: "RFC-920" });
  assert.match(t2, /this document declares: concept:project:collect:declared-thing/);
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


console.log(`\n${n} assertions, all green — RFC-099 slice 7: the run collects its material, and nothing arrives that the work did not name\n`);
process.exit(0);
