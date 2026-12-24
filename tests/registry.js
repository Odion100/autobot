// smoke:registry — RFC-073 §1.1, IDENTITY AND A POINTER, NOTHING ELSE.
//
// What this pins is the two rules that keep the registry honest: it never holds content, and the id
// is the identity — a moved document updates its row and is never a second one. And the one that
// makes it safe: delete the file, register again, and it is all back. Everything runs against temp
// files through the env overrides, so nothing here touches ~/.autobot.
import assert from "node:assert";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-registry-"));
process.env.AUTOBOT_DOCUMENTS = path.join(tmp, "documents.json");
process.env.AUTOBOT_PROJECTS = path.join(tmp, "projects.json");

const sv = path.join(tmp, "systemview");
const lanes = path.join(tmp, "systemview", "lanes", "a-lane"); // a project INSIDE another's folder
fs.mkdirSync(path.join(sv, "RFCs", "arcs"), { recursive: true });
fs.mkdirSync(path.join(sv, "docs", "designs"), { recursive: true });
fs.mkdirSync(lanes, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_PROJECTS, JSON.stringify({ systemview: sv, "a-lane": lanes }));

const reg = require("../electron/markdown/registry.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

console.log("upsert — the id is the identity");
{
  const a = reg.upsert({ id: "ARC-004", kind: "arc", path: "RFCs/arcs/ARC-004-x.md", project: "systemview" });
  assert.ok(a.ok && !a.updated);
  const b = reg.upsert({ id: "ARC-004", kind: "arc", path: "docs/ARC-004-renamed.md", project: "systemview" });
  assert.ok(b.ok && b.updated);
  assert.strictEqual(reg.read().length, 1);
  assert.strictEqual(reg.get("ARC-004").path, "docs/ARC-004-renamed.md");
  ok("the same id twice is one row with the newer path — a moved document is not a second document");

  const r = reg.upsert({ id: "RFC-073", kind: "rfc", path: "RFCs/RFC-073.md", project: "systemview", title: "cached title", objectives: 7, text: "prose" });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.dropped.sort(), ["objectives", "text", "title"]);
  assert.deepStrictEqual(Object.keys(reg.get("RFC-073")).sort(), ["at", "id", "kind", "path", "project"]);
  ok("content fields are DROPPED and named — the registry never holds a title, a count or prose");

  const bad = reg.upsert({ id: "X" });
  assert.ok(!bad.ok && /id, a kind and a path/.test(bad.error));
  ok("no kind or path is a refusal, not a half row");
}

console.log("\nlocate — the longest project root wins");
{
  const inner = reg.locate(path.join(lanes, "RFCs", "RFC-001.md"));
  assert.deepStrictEqual(inner, { project: "a-lane", rel: path.join("RFCs", "RFC-001.md") });
  ok("a file under a project nested inside another's folder belongs to the inner one");

  const outer = reg.locate(path.join(sv, "docs", "designs", "RFC-002.md"));
  assert.deepStrictEqual(outer, { project: "systemview", rel: path.join("docs", "designs", "RFC-002.md") });
  ok("…and the outer project keeps everything the inner one does not claim");

  const nowhere = reg.locate("/elsewhere/notes.md");
  assert.deepStrictEqual(nowhere, { project: "", rel: "/elsewhere/notes.md" });
  ok("a file in no project is located, not refused — the path is kept absolute");
}

console.log("\nregister — from the document itself");
{
  const file = path.join(sv, "docs", "designs", "RFC-073-whatever.md");
  fs.writeFileSync(file, "# A design\n\n::rfc{id=RFC-073 arc=ARC-004}\n\nbody\n");
  const r = await reg.register(file);
  assert.ok(r.ok && r.registered);
  const row = reg.get("RFC-073");
  assert.strictEqual(row.kind, "rfc");
  assert.strictEqual(row.project, "systemview");
  assert.strictEqual(row.path, path.join("docs", "designs", "RFC-073-whatever.md"));
  assert.strictEqual(row.arc, "ARC-004");
  ok("an RFC in docs/designs/ — NOT in RFCs/ — registers as an rfc with its arc. Folders do not exist here");

  assert.deepStrictEqual(reg.list({ arc: "ARC-004" }).map((r) => r.id), ["RFC-073"]);
  ok("\"what is being built for this arc\" is a read of the registry");

  // A real plan serves an OBJECTIVE address, never a bare arc — the case the filter shipped broken on.
  const objFile = path.join(sv, "RFCs", "RFC-073b-serves-an-objective.md");
  fs.writeFileSync(objFile, "# Serves an objective\n\n::rfc{id=RFC-073B arc=ARC-004-O2}\n\nbody\n");
  await reg.register(objFile);
  assert.strictEqual(reg.get("RFC-073B").arc, "ARC-004-O2");
  assert.deepStrictEqual(reg.list({ arc: "ARC-004" }).map((r) => r.id).sort(), ["RFC-073", "RFC-073B"]);
  assert.deepStrictEqual(reg.list({ arc: "ARC-004-O2" }).map((r) => r.id), ["RFC-073B"]);
  ok("an arc id finds every plan serving any of its objectives; a full objective address still matches exactly");

  const plain = path.join(sv, "RFCs", "RFC-999-no-leaf.md");
  fs.writeFileSync(plain, "# Looks like an RFC by its path\n\nbut says nothing.\n");
  const p = await reg.register(plain);
  assert.ok(p.ok && !p.registered);
  assert.strictEqual(reg.get("RFC-999"), null);
  ok("a file in RFCs/ with no leaf is NOT an RFC — it is a file");

  assert.strictEqual(reg.byPath(file).id, "RFC-073");
  assert.strictEqual(reg.byPath(plain), null);
  ok("byPath answers whether a changed file is one the registry cares about");

  const again = await reg.register(file);
  assert.ok(again.ok && again.registered && again.updated);
  assert.strictEqual(reg.read().filter((r) => r.id === "RFC-073").length, 1);
  ok("re-registering is a no-op by nature — one row, no error");
}

console.log("\nrebuildable — delete it and nothing is lost");
{
  const before = reg.read().length;
  fs.unlinkSync(process.env.AUTOBOT_DOCUMENTS);
  assert.deepStrictEqual(reg.read(), []);
  const file = path.join(sv, "docs", "designs", "RFC-073-whatever.md");
  await reg.register(file);
  assert.strictEqual(reg.get("RFC-073").arc, "ARC-004");
  ok(`the file was deleted (${before} rows) and one parse put the document back — it is a cache, not an authority`);

  assert.ok(reg.remove("RFC-073"));
  assert.ok(!reg.remove("RFC-073"));
  ok("remove says whether it removed anything");
}

console.log("\nstate — derived by the parse alone, wipeable, never identity");
{
  const file = path.join(sv, "docs", "designs", "RFC-500-stateful.md");
  fs.writeFileSync(file, '::rfc{id=RFC-500}\n\n:::approval{ask="Approve RFC-500?"}\nthe ask\n:::\n');
  await reg.register(file);
  const row = reg.get("RFC-500");
  assert.ok(row.state && row.state.parsed > 0);
  assert.strictEqual(row.state.done, false);
  assert.strictEqual(row.state.approvals, 1);
  ok("registering fills a derived state — not done, one approval waiting, stamped with when it was parsed");

  // RFC-076 §5 ADDED A FLOOR UNDER `built`: a STATUS heading over NO claim blocks is a design
  // claiming it landed without ever having said what landing would mean. So the fixture carries a
  // claim now — which is what a real built RFC carries anyway.
  fs.writeFileSync(
    file,
    '::rfc{id=RFC-500}\n\n:::approval{ask="Approve RFC-500?" verdict=approved}\nthe ask\n:::\n\n' +
      '::claim[do the thing → the thing happens]{id=c1}\n\n## STATUS — built\n'
  );
  await reg.register(file);
  const done = reg.get("RFC-500");
  assert.ok(done.state.done && done.state.verdict === "approved" && done.state.built && done.state.approvals === 0);
  ok("the verdict landing turns the same row done — approvals waiting drops in the same parse, before any window");

  // And the floor itself, from the registry's side: strip the claim and `built` goes with it.
  fs.writeFileSync(file, '::rfc{id=RFC-500}\n\n:::approval{ask="Approve RFC-500?" verdict=approved}\nthe ask\n:::\n\n## STATUS — built\n');
  await reg.register(file);
  assert.strictEqual(reg.get("RFC-500").state.built, undefined);
  assert.strictEqual(reg.get("RFC-500").state.verdict, "approved", "the verdict is untouched — only built fell");
  ok("c12 · a STATUS heading over no claims does not make a row built (§5)");

  reg.setState("RFC-500", null);
  assert.strictEqual(reg.get("RFC-500").state, null);
  assert.strictEqual(reg.get("RFC-500").kind, "rfc");
  await reg.register(file);
  assert.ok(reg.get("RFC-500").state.done);
  ok("state wiped to null breaks nothing and the next parse rebuilds it — identity untouched throughout (§1.4)");

  const sneak = reg.upsert({ id: "RFC-501", kind: "rfc", path: "x.md", project: "systemview", state: { done: true } });
  assert.ok(sneak.ok && sneak.dropped.includes("state"));
  assert.strictEqual(reg.get("RFC-501").state, undefined);
  ok("a caller handing upsert a state is refused by the whitelist — the parse is the only writer of it");
}

console.log("\narc state — the objectives are the progress bar's numbers");
{
  const file = path.join(sv, "RFCs", "arcs", "ARC-010-two-objectives.md");
  fs.writeFileSync(file, "::arc{id=ARC-010 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=done}\na\n:::\n\n:::objective{id=O2 owner=systemview state=open}\nb\n:::\n");
  await reg.register(file);
  const row = reg.get("ARC-010");
  // RFC-076 §4.4 slice 4 added `planned` — how many objectives have a plan pointed at them. With
  // nothing attached it is 0, and nothing else about the row changes because of it.
  // Slice 5 added `complete` beside `planned` — the upward fold's two counts, both 0 here
  // because nothing is attached yet.
  // And `reviewed` — his walk, counted, so losing a stamp moves a number instead of waiting for
  // somebody to read a diff. Zero here: neither objective carries one.
  assert.deepStrictEqual(row.state.objectives, { done: 1, reviewed: 0, total: 2, planned: 0, complete: 0 });
  assert.strictEqual(row.state.done, false);

  // REVIEWED IS ORTHOGONAL TO OPEN/DONE, which is the whole reason it is an attribute here and a
  // state on a task: O2 is reviewed AND still open, and both readings have to survive together.
  fs.writeFileSync(file, "::arc{id=ARC-010 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=done}\na\n:::\n\n:::objective{id=O2 owner=systemview state=open reviewed=2026-12-24}\nb\n:::\n");
  await reg.register(file);
  assert.deepStrictEqual(reg.get("ARC-010").state.objectives, { done: 1, reviewed: 1, total: 2, planned: 0, complete: 0 });
  assert.strictEqual(reg.get("ARC-010").state.done, false, "a reviewed objective is not a done one");
  ok("a reviewed objective is counted while still open — and losing the stamp moves the count");

  // A CLEARED STAMP IS VISIBLE TOO — and clearing is a normal thing for him to do between review
  // rounds, not damage. The count tracks his walk; it never says anybody lost anything.
  fs.writeFileSync(file, "::arc{id=ARC-010 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=done}\na\n:::\n\n:::objective{id=O2 owner=systemview state=open}\nb\n:::\n");
  await reg.register(file);
  assert.strictEqual(reg.get("ARC-010").state.objectives.reviewed, 0, "a stripped stamp drops the count");
  ok("a stripped reviewed stamp is a count going down, not an annotation only git remembers");

  fs.writeFileSync(file, "::arc{id=ARC-010 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=done}\na\n:::\n\n:::objective{id=O2 owner=systemview state=done}\nb\n:::\n");
  await reg.register(file);
  assert.ok(reg.get("ARC-010").state.done);
  ok("an arc is done when every objective is — and the row carries done-over-total for the bar (claim 4)");

  // ─── THE OBJECTIVE'S ADDRESS (§4.4, slice 4) ──────────────────────────────────────────────
  //
  // The attachment is the OBJECTIVE's address, not the arc's. These hold the three answers that
  // make slice 5 possible: a plan pointed at an objective plans it, two plans on one objective
  // still plan ONE, and a plan naming only the arc plans nothing at all.
  const planA = path.join(sv, "RFCs", "RFC-600-serves-o1.md");
  fs.writeFileSync(planA, "::rfc{id=RFC-600 arc=ARC-010-O1}\n\nthe plan for O1\n");
  await reg.register(planA);
  assert.strictEqual(reg.get("RFC-600").arc, "ARC-010-O1", "the address is kept on the row as the one relation");
  // THE ARC'S FILE DID NOT CHANGE, and its row has to move anyway — a plan landing on an objective
  // is the event, so the plan's own parse re-derives the arc it serves.
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(reg.get("ARC-010").state.objectives.planned, 1);
  ok("a plan carrying an objective's address plans it — and the arc re-derives without being touched (§4.4)");

  const planB = path.join(sv, "RFCs", "RFC-601-also-serves-o1.md");
  fs.writeFileSync(planB, "::rfc{id=RFC-601 arc=ARC-010-O1}\n\na second plan for the same objective\n");
  await reg.register(planB);
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(reg.get("ARC-010").state.objectives.planned, 1, "two plans on one objective is ONE planned");
  ok("several plans on one objective count once — planned counts OBJECTIVES, not attachments");

  // c29 — the old way. A plan naming only the arc claims no objective, so nothing reads as planned.
  const planOld = path.join(sv, "RFCs", "RFC-602-old-way.md");
  fs.writeFileSync(planOld, "::rfc{id=RFC-602 arc=ARC-010}\n\nattached the old way, to the arc itself\n");
  await reg.register(planOld);
  await new Promise((r) => setTimeout(r, 30));
  // The address it DID land as, asserted — a blind review pointed out this half was only described.
  assert.strictEqual(reg.get("RFC-602").arc, "ARC-010", "it is kept, as the arc id and nothing finer");
  assert.strictEqual(reg.get("ARC-010").state.objectives.planned, 1, "the arc-only attachment planned nothing");
  ok("c29 · a plan naming only the arc plans no objective — it is not credited to all of them");

  const planC = path.join(sv, "RFCs", "RFC-603-serves-o2.md");
  fs.writeFileSync(planC, "::rfc{id=RFC-603 arc=ARC-010-O2}\n\nthe plan for O2\n");
  await reg.register(planC);
  await new Promise((r) => setTimeout(r, 30));
  const full = reg.get("ARC-010").state;
  assert.strictEqual(full.objectives.planned, 2);
  assert.strictEqual(full.objectives.total, 2);
  // c30 — SLICE 4 CHANGES NO STATE. Every objective is now planned, and the arc's `done` is still
  // exactly what `::objective state=done` said it was. That is what lets this land without a flag
  // day: surfaces can show "unplanned" while the arc still derives the old way.
  assert.strictEqual(full.done, true, "done is still the objectives' own flags, untouched by planned");
  ok("c30 · every objective planned, and the arc's state is exactly what it was — no flag day (§6)");
}

console.log("\ngap — the fourth kind, written into another project's repo");
{
  const file = path.join(sv, "GAPS", "G-12.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "::gap{id=G-12}\n\nthe parse drops karaoke marks on fenced lines\n");
  await reg.register(file);
  const row = reg.get("G-12");
  assert.strictEqual(row.kind, "gap");
  assert.strictEqual(row.state.done, false);
  ok("a one-line body under a ::gap leaf is a registered document — a gap needs only its leaf");

  // A GAP IS DONE BY DECLARATION AND EVIDENCE (RFC-076 §4.5) — `resolved=` on its own does not
  // reach it. Without the second half, the one state in the system that should be hardest to claim
  // is the easiest: a declaration with nothing behind it.
  fs.writeFileSync(file, "::gap{id=G-12 resolved=2026-10-25}\n\nthe parse drops karaoke marks on fenced lines\n");
  await reg.register(file);
  assert.strictEqual(reg.get("G-12").state.done, false);
  assert.strictEqual(reg.get("G-12").state.resolvedDeclared, true);
  assert.strictEqual(reg.get("G-12").state.hasProof, undefined);
  ok("resolved= alone is NOT done for a gap any more — the row says the declaration is there (§4.5)");

  // Add something runnable and change nothing else. The proof block is unrestricted: a test chip
  // counts where the fix landed in the suite, a run block where it did not.
  //
  // THE EVIDENCE IS NOT THE LAST HALF — a gap also carries a CLAIM, the statement its fix is
  // checked against, and evidence with nothing to be evidence OF leaves the resolver's account as
  // prose and a sha. So this step adds the proof and still reads NOT done, which is the assertion
  // that would have caught G-16 resolving on evidence alone.
  const body = "the parse drops karaoke marks on fenced lines";
  const PROOF = ":::cmd\nyarn test --testPathPattern=karaoke\n:::\n";
  fs.writeFileSync(file, `::gap{id=G-12 resolved=2026-10-25}\n\n${body}\n\n${PROOF}`);
  await reg.register(file);
  assert.strictEqual(reg.get("G-12").state.hasProof, true);
  assert.strictEqual(reg.get("G-12").state.claims.total, 0, "the row names the half that is still missing");
  assert.strictEqual(reg.get("G-12").state.done, false, "evidence without a claim is not a closed gap");
  ok("evidence alone does NOT complete a gap — the row says the claim is the half still missing");

  fs.writeFileSync(
    file,
    `::gap{id=G-12 resolved=2026-10-25}\n\n${body}\n\n::claim[karaoke marks survive a fenced line]{id=g1}\n\n${PROOF}`
  );
  await reg.register(file);
  assert.strictEqual(reg.get("G-12").state.claims.total, 1);
  assert.strictEqual(reg.get("G-12").state.done, true);
  ok("declaration, claim and evidence together are what complete it (§4.5, and the claim half 2026-11-13)");

  // The fork: rejected shares no term with resolved, and it carries its reason or it is
  // indistinguishable from a gap nobody looked at.
  fs.writeFileSync(file, "::gap{id=G-12 rejected=2026-10-28 why=wontfix}\n\nthe karaoke thing\n");
  await reg.register(file);
  const no = reg.get("G-12").state;
  assert.strictEqual(no.rejected, true);
  assert.strictEqual(no.rejectedWhy, "wontfix");
  assert.strictEqual(no.done, false);
  ok("rejected= with a reason is the gap's OTHER ending, and it is not resolved (§4.5)");

  // c10 — THE CLAIM NAMES TWO SHAPES and only `:::cmd` was pinned anywhere; the `::test` and
  // `:::run` shapes had been probed and nothing held them. A blind review caught it. One gap whose
  // only evidence is a test chip, another whose only evidence is a command, both resolved.
  const byTest = path.join(sv, "GAPS", "G-20.md");
  fs.writeFileSync(byTest, "::gap{id=G-20 resolved=2026-10-28}\n\nthe fix landed in the suite\n\n::claim[karaoke marks survive]{id=g1}\n\n::test[systemview/karaoke]{ns=Specs.run}\n");
  await reg.register(byTest);
  assert.strictEqual(reg.get("G-20").state.hasProof, true);
  assert.strictEqual(reg.get("G-20").state.done, true);

  const byRun = path.join(sv, "GAPS", "G-21.md");
  fs.writeFileSync(byRun, "::gap{id=G-21 resolved=2026-10-28}\n\nthe suite cannot see this one\n\n::claim[the sum is right]{id=g1}\n\n:::run{ns=Math.add}\nx\n:::\n");
  await reg.register(byRun);
  assert.strictEqual(reg.get("G-21").state.done, true);
  ok("c10 · a test chip and a run block each close a gap on their own — the proof block is unrestricted");
}

console.log("\ngap filer — G-46, the by= sender survives onto the row (was dropped before)");
{
  // THE BUG G-46 NAMED: a gap is a message from outside and `gap-authoring` MANDATES `by=<filer>`,
  // but the row dropped it — parsed off the leaf, rendered once in Gap.js, and invisible to every
  // list, route and audit. These assert the fix through the REAL parse→registerParsed→upsert→FIELDS
  // path: a filed gap's sender is on its row, a senderless one is identifiable by its absence, and a
  // removed filer leaves the row rather than lingering.
  const filed = path.join(sv, "GAPS", "G-46-filer.md");
  fs.writeFileSync(filed, "::gap{id=G-46F by=BUApp}\n\na gap filed by somebody\n");
  await reg.register(filed);
  assert.strictEqual(reg.get("G-46F").by, "BUApp", "the filer is on the row — 'which gaps did BUApp file' is a read");
  ok("a gap's by= filer lands on the registry row (it was parsed and discarded before G-46)");

  // FILED BY NOBODY is answerable the same way `arc=`-less is: the field is simply absent, so a
  // filter for `!row.by` finds exactly the gaps that arrived with no sender named.
  const anon = path.join(sv, "GAPS", "G-46-anon.md");
  fs.writeFileSync(anon, "::gap{id=G-46A}\n\na gap that names no sender\n");
  await reg.register(anon);
  assert.strictEqual(reg.get("G-46A").by, undefined, "no by= means no filer field — absence is the answer");
  ok("a gap with no by= has no filer on the row — 'filed by nobody' is the rows missing the field");

  // THE RELATION-ENDED CONTRACT, for the filer too: a re-parse that no longer sees `by=` clears it
  // (the `|| null` gone-path), so a corrected leaf does not leave a stale sender behind.
  fs.writeFileSync(filed, "::gap{id=G-46F}\n\nthe by= was taken off\n");
  await reg.register(filed);
  assert.strictEqual(reg.get("G-46F").by, undefined, "the filer is GONE from the row, not remembered");
  ok("removing by= from the leaf clears it off the row — no stale sender (the || null path)");

  // THE CARRY IS OPT-IN PER KIND, not a blanket FIELDS leak: only the gap's REGISTRATION carries
  // `by`, so a stray `by=` on an rfc leaf is parsed and never reaches the row even though FIELDS
  // now permits the key. This is what keeps the whitelist-widening from becoming a side door.
  const rfcWithBy = path.join(sv, "RFCs", "RFC-46-stray-by.md");
  fs.writeFileSync(rfcWithBy, "::rfc{id=RFC-46B by=somebody}\n\nan rfc that stuck a by= on itself\n");
  await reg.register(rfcWithBy);
  assert.strictEqual(reg.get("RFC-46B").by, undefined, "an rfc does not carry by= — only kinds whose def opts in do");
  ok("by= is carried only for kinds that declare it — FIELDS permitting the key is not FIELDS leaking it");

  reg.remove("G-46F");
  reg.remove("G-46A");
  reg.remove("RFC-46B");
}

console.log("\nretirement — saved from outside any window, the reason comes with it (§4.2)");
{
  // c31, and it is HERE rather than in markdown-state.js on purpose. A blind review of this RFC's
  // claims caught the gap: the claim's action is *save a registered document* → *its row is
  // re-derived*, and the only retirement evidence that existed was `deriveState` on a string
  // literal — no file written, no register() called, no row produced. This writes a real file into
  // a real temp project and registers it, which is the path the claim names.
  const file = path.join(sv, "docs", "designs", "RFC-700-retired.md");
  fs.writeFileSync(file, "# A design\n\n::rfc{id=RFC-700}\n\nbody\n");
  await reg.register(file);
  assert.strictEqual(reg.get("RFC-700").state.retired, undefined, "live to begin with");

  fs.writeFileSync(file, "# A design\n\n::rfc{id=RFC-700 retired=2026-10-28 retiredAs=shelf}\n\nbody\n");
  await reg.register(file);
  const paused = reg.get("RFC-700").state;
  assert.strictEqual(paused.retired, true);
  assert.strictEqual(paused.retiredAs, "shelf", "the REASON came with it, off a real save");
  ok("c31 · a retirement saved to disk and registered puts its reason on the row");

  fs.writeFileSync(
    file,
    "# A design\n\n::rfc{id=RFC-700 retired=2026-10-28 retiredAs=superseded supersededBy=RFC-701}\n\nbody\n"
  );
  await reg.register(file);
  const sup = reg.get("RFC-700").state;
  assert.strictEqual(sup.retiredAs, "superseded");
  assert.strictEqual(sup.supersededBy, "RFC-701", "and the pointer with it");
  ok("c31 · and superseded carries the document that replaced it, through the same save");

  // Un-retire by editing the file by hand — the row has to let go of the reason too, or a live
  // document keeps saying why it was once put down.
  fs.writeFileSync(file, "# A design\n\n::rfc{id=RFC-700}\n\nbody\n");
  await reg.register(file);
  const back = reg.get("RFC-700").state;
  assert.strictEqual(back.retired, undefined);
  assert.strictEqual(back.retiredAs, undefined, "no residue — the reason left with the retirement");
  assert.strictEqual(back.supersededBy, undefined);
  ok("c31 · un-retiring in the file clears the reason off the row, with no residue");

  // c14's committed guard, which was only ever a probe. An OPEN vocabulary means an unknown
  // subtype must register clean and leave the report readable.
  const rep = path.join(sv, "docs", "designs", "report-odd-subtype.md");
  fs.writeFileSync(rep, "# A view\n\n::report{id=odd-one as=postmortem-haiku retain=99d}\n\nbody\n");
  await reg.register(rep);
  const row = reg.get("odd-one");
  assert.strictEqual(row.kind, "report");
  assert.strictEqual(row.state.retired, undefined, "absent, not false — nothing retired it");
  assert.strictEqual(row.state.done, false, "a report is never done; it is a view");
  ok("c14 · a report subtype nobody has ever used registers clean and stays readable (open vocabulary)");
}


console.log("\na relation that ENDED leaves the row");
{
  // `undefined` means "not saying", explicit `null` means "gone". Without the distinction a merge
  // can only ever ADD: an attribute deleted from a document stays on its row forever, so detaching
  // a plan from an objective is invisible and the arc counts it as planned for good.
  // A FRESH id for this block (RFC-710/ARC-710). It once reused RFC-700 from the retire block
  // above, whose fixture file is still on disk declaring RFC-700 — which is now correctly a
  // COLLISION (G-59), not a silent re-registration. Two scenarios are two documents.
  const arc = path.join(sv, "RFCs", "arcs", "ARC-710-detach.md");
  fs.writeFileSync(arc, "::arc{id=ARC-710 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=open}\na\n:::\n");
  await reg.register(arc);

  const plan = path.join(sv, "RFCs", "RFC-710-serves-it.md");
  fs.writeFileSync(plan, "::rfc{id=RFC-710 arc=ARC-710-O1}\n\nthe plan\n");
  await reg.register(plan);
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(reg.get("RFC-710").arc, "ARC-710-O1");
  assert.strictEqual(reg.get("ARC-710").state.objectives.planned, 1);
  ok("a plan attached by an objective's address is on the row, and the arc counts it");

  // Take the attachment out of the document and change nothing else.
  fs.writeFileSync(plan, "::rfc{id=RFC-710}\n\nthe plan, no longer serving anything\n");
  await reg.register(plan);
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(reg.get("RFC-710").arc, undefined, "the relation is GONE, not remembered");
  assert.strictEqual(reg.get("ARC-710").state.objectives.planned, 0, "and the arc stops counting it");
  ok("detaching it removes the field AND moves the arc — a row cannot outlive the fact behind it");

  // The partial-caller contract still holds: a caller that says nothing about a field keeps it.
  // Same path both calls, so this is an in-place update (a move), never a collision.
  reg.upsert({ id: "RFC-710", kind: "rfc", path: "RFCs/RFC-710-serves-it.md", project: "systemview", arc: "ARC-710-O1" });
  reg.upsert({ id: "RFC-710", kind: "rfc", path: "RFCs/RFC-710-serves-it.md", project: "systemview" });
  assert.strictEqual(reg.get("RFC-710").arc, "ARC-710-O1", "undefined is not a removal");
  assert.strictEqual(reg.get("RFC-710").path, "RFCs/RFC-710-serves-it.md");
  ok("a caller that is silent about a field leaves it alone — only an explicit null removes one");
}

console.log("\nthe arc derives UPWARD — a plan settling moves the arc, and nothing can press it");
{
  // RFC-076 §4.4 slice 5, c24–c28. The arc's completion is read off the PLAN rows' own derived
  // state: an objective is complete when it has at least one plan and every one is settled, and
  // the arc never stores any of it — which is what makes settled the one state nothing can fake.
  const arc = path.join(sv, "RFCs", "arcs", "ARC-800-upward.md");
  fs.writeFileSync(
    arc,
    '::arc{id=ARC-800 owner=systemview}\n\n:::approval{ask="Approve it?" verdict=approved}\nx\n:::\n\n' +
      ":::objective{id=O1 owner=systemview state=open}\na\n:::\n\n:::objective{id=O2 owner=systemview state=open}\nb\n:::\n"
  );
  await reg.register(arc);

  const planFile = (id, addr, settled) =>
    `::rfc{id=${id} arc=${addr}${settled ? ` settled=2026-10-28` : ""}}\n\n:::approval{ask="ok?" verdict=approved}\nx\n:::\n\n` +
    `::::claim[a → b]{id=c1 state=met by=sv note="x"}\n:::cmd\necho proof\n:::\n::::\n\n## STATUS — built 2026-10-28\n`;

  // c24's mechanics — one objective served by a settled plan, the other unplanned.
  const p1 = path.join(sv, "RFCs", "RFC-801-serves-o1.md");
  fs.writeFileSync(p1, planFile("RFC-801", "ARC-800-O1", true));
  await reg.register(p1);
  await new Promise((r) => setTimeout(r, 30));
  let o = reg.get("ARC-800").state.objectives;
  assert.deepStrictEqual(o, { done: 0, reviewed: 0, total: 2, planned: 1, complete: 1 }, "O1 complete, O2 not even planned");
  ok("a settled plan completes its objective — read off the plan's row, with the arc file untouched");

  // c28 — one objective with no plan holds the whole arc short of settled, forever.
  assert.ok(o.complete < o.total, "the unplanned objective is the floor");
  ok("c28 · an objective with no plan keeps the arc incomplete, however done the others are");

  // c27 — two plans on one objective: both must settle before it completes.
  const p2 = path.join(sv, "RFCs", "RFC-802-also-o1.md");
  fs.writeFileSync(p2, planFile("RFC-802", "ARC-800-O1", false));
  await reg.register(p2);
  await new Promise((r) => setTimeout(r, 30));
  o = reg.get("ARC-800").state.objectives;
  assert.deepStrictEqual(o, { done: 0, reviewed: 0, total: 2, planned: 1, complete: 0 }, "the unsettled second plan reopens O1");
  ok("c27 · a second, unsettled plan on a complete objective un-completes it — every plan must settle");

  // c25/c26 — plan every objective, settle everything, and the arc completes with NO edit to it.
  fs.writeFileSync(p2, planFile("RFC-802", "ARC-800-O1", true));
  await reg.register(p2);
  const p3 = path.join(sv, "RFCs", "RFC-803-serves-o2.md");
  fs.writeFileSync(p3, planFile("RFC-803", "ARC-800-O2", false));
  await reg.register(p3);
  await new Promise((r) => setTimeout(r, 30));
  o = reg.get("ARC-800").state.objectives;
  assert.deepStrictEqual(o, { done: 0, reviewed: 0, total: 2, planned: 2, complete: 1 }, "every objective planned, one still moving");
  ok("c26 · every objective planned with a plan unsettled — the in-flight shape, on the row");

  fs.writeFileSync(p3, planFile("RFC-803", "ARC-800-O2", true));
  await reg.register(p3);
  await new Promise((r) => setTimeout(r, 30));
  o = reg.get("ARC-800").state.objectives;
  assert.deepStrictEqual(o, { done: 0, reviewed: 0, total: 2, planned: 2, complete: 2 });
  // The arc's own file never changed through all of this. The `done` flag — the hand-ticked
  // objectives — is still 0, and the completion is carried beside it rather than through it.
  assert.strictEqual(reg.get("ARC-800").state.done, false, "the hand-ticked flags are a separate fact");
  ok("c25 · settle the last plan and the arc completes, with no edit to the arc's own document");
}

console.log("\nthe leaf is the identity — remove it, and the row follows");
{
  // The honest teardown for a mock or any document that stops being one: strip the leaf and the
  // registration ends. Before this the row lived on forever, pointing at a file that no longer
  // claimed to be anything — listed, drawn, and never corrected by any parse.
  const f = path.join(sv, "RFCs", "RFC-901-mock.md");
  fs.writeFileSync(f, "::rfc{id=RFC-901}\n\na mock being torn down\n");
  await reg.register(f);
  assert.ok(reg.get("RFC-901"));

  fs.writeFileSync(f, "# the same file, no leaf\n\nthe registration block is gone\n");
  const r = await reg.register(f);
  assert.strictEqual(r.registered, false);
  assert.strictEqual(r.removed, "RFC-901", "and the answer says what was removed");
  assert.strictEqual(reg.get("RFC-901"), null, "the row followed the fact");
  ok("removing the leaf un-registers the document — the row cannot outlive the identity");

  // Put the leaf back and it is all back — the registry stays a cache, never an authority.
  fs.writeFileSync(f, "::rfc{id=RFC-901}\n\nthe mock returns\n");
  await reg.register(f);
  assert.ok(reg.get("RFC-901"));
  ok("and putting the leaf back re-registers it — teardown is reversible, like everything here");

  // A plain markdown file that never had a leaf stays a non-event — no row to remove, no error.
  const plain = path.join(sv, "RFCs", "never-a-doc.md");
  fs.writeFileSync(plain, "# notes\n");
  const p2 = await reg.register(plain);
  assert.ok(p2.ok && !p2.registered && !p2.removed);
  ok("a file that was never registered is untouched by the same door");
  reg.remove("RFC-901");
}

console.log("\na document may carry several leaves — each one is a row (his design, 2026-10-29)");
{
  // THE FIXTURE CASE: a spec-registered document holding the mock leaf it exercises. The spec leaf
  // is the primary identity; the mock RFC leaf registers too, so its trail has a row to arm. Each
  // row derives state by ITS OWN kind out of the one file.
  const f = path.join(sv, "RFCs", "fixture-rfc-flow.md");
  fs.writeFileSync(
    f,
    '::report{id=FIX-RFC-FLOW as=spec retain=permanent}\n\n' +
      // A valid report now opens with a :::glance (blocks.cjs, the 2026-11-11 nine-field header):
      // without it the row reads invalid="no glance", so a real spec report carries one and so must
      // this fixture, or it is asserting a validity it no longer has.
      ':::glance\n- **agent** — systemview-test\n:::\n\n' +
      'the RFC flow, playable\n\n' +
      '::rfc{id=MOCK-RFC-900}\n\n' +
      ':::approval{ask="approve the mock?" verdict=approved}\nthe mock verdict\n:::\n\n' +
      '::claim[press this mock around]{id=m1}\n' +
      '\n::test{Test.Proofs.claimKind}\n'
  );
  const r = await reg.register(f);
  assert.strictEqual(r.rows, 2, "two leaves, two rows");
  const spec = reg.get("FIX-RFC-FLOW");
  const mock = reg.get("MOCK-RFC-900");
  assert.ok(spec && mock, "both identities stand");
  assert.strictEqual(spec.kind, "report");
  assert.strictEqual(mock.kind, "rfc");
  // each row derived by its own kind: the spec row reads the report leaf (declared, so no
  // invalid), the mock row reads the rfc's verdict off the document
  assert.strictEqual(spec.state.subtype, "spec");
  assert.strictEqual(spec.state.retain, "permanent");
  // DECLARED **AND** CARRYING SOMETHING RUNNABLE. `as=spec` owes a third thing the other subtypes
  // do not (markdown-state.js pins it): the kind is consumed by being RUN, so a spec leaf over
  // prose alone reads `no spec` however well it declares itself. The chip above is what clears it.
  assert.strictEqual(spec.state.invalid, undefined, "a declared spec leaf carrying a spec wears no invalid");
  assert.strictEqual(mock.state.verdict, "approved", "the mock derives like any RFC");
  ok("one file, two rows, each state derived by its own kind");

  // remove ONLY the mock leaf → its row goes, the spec's stays — per-leaf teardown
  fs.writeFileSync(
    f,
    '::report{id=FIX-RFC-FLOW as=spec retain=permanent}\n\nthe mock was torn out\n\n::test{Test.Proofs.claimKind}\n',
  );
  await reg.register(f);
  assert.strictEqual(reg.get("MOCK-RFC-900"), null, "the torn-out leaf took its row");
  assert.ok(reg.get("FIX-RFC-FLOW"), "and the document's own identity stands");
  ok("a leaf removed takes its row and leaves the others — teardown is per-leaf now");
  reg.remove("FIX-RFC-FLOW");
}

console.log("\nthe spec inventory — grabbing run blocks without parsing markdown");
{
  // HIS INSTRUCTION: "make it so that the test blocks and the run blocks can easily be grabbed so
  // you don't have to parse it." The parse already happens here to derive state, so the row records
  // the addresses and every later reader — the hub's collector, the arc diagram, the drawer —
  // grabs them out of JSON.
  const file = path.join(sv, "RFCs", "RFC-720-carries-specs.md");
  fs.writeFileSync(
    file,
    "::rfc{id=RFC-720}\n\n" +
      "::test[Math.add]\n\n" +
      ':::run{title="Seed and chain"}\n- Math.add { "a": 1, "b": 2 }\n:::\n\n' +
      ":::cmd\nyarn test\n:::\n",
  );
  await reg.register(file);
  const row = reg.get("RFC-720");
  assert.strictEqual(row.specs.length, 2, "two runnable specs — the cmd is not one of them");
  assert.deepStrictEqual(
    row.specs.map((s) => s.kind),
    ["test", "run"],
    "in document order, by kind",
  );
  assert.strictEqual(row.specs[0].label, "Math.add", "a ::test keeps its namespace as the label");
  assert.strictEqual(row.specs[1].title, "Seed and chain", "a :::run keeps its title");
  ok("the row carries each spec's kind, label and title — a grab is a JSON read, not a parse");

  // WHICH CLAIM A SPEC DEFENDS — so a failing proof names the claim it breaks, not just a line.
  const claimed = path.join(sv, "RFCs", "RFC-702-claimed-specs.md");
  fs.writeFileSync(
    claimed,
    "::rfc{id=RFC-702}\n\n" +
      ":::claim[the first thing]{id=c1}\n" +
      '::::run{title="defends c1"}\n- Math.add { "a": 1 }\n::::\n' +
      ":::\n\n" +
      ':::run{title="stands alone"}\n- Math.add { "a": 2 }\n:::\n',
  );
  await reg.register(claimed);
  const cs = reg.get("RFC-702").specs;
  assert.strictEqual(cs.length, 2, "both run blocks collected");
  assert.strictEqual(cs[0].claim, "c1", "a spec inside a claim's fold names that claim");
  assert.strictEqual(cs[1].claim, "", "a spec in the document body names none — and says so as empty");
  ok("a spec records the claim it defends, by span containment — so a red proof names what it broke");
  reg.remove("RFC-702");

  // THE SPAN IS THE ADDRESS, and it is what lets a runner slice the body out of the file without
  // its own parser. Checked against the real lines rather than hard-coded numbers.
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const runSpec = row.specs[1];
  assert.ok(/^:::run/.test(lines[runSpec.line - 1]), "line points at the opening fence");
  assert.ok(/^:::$/.test(lines[runSpec.end - 1]), "end points at the closing fence");
  assert.ok(runSpec.end > runSpec.line, "a container spans more than one line");
  ok("line/end is an exact span — the body is sliced at run time, never copied into the registry");

  // HIS RULING, and the reason this is not `PROOF_KINDS.spec`: "the CMDs are not really specs.
  // It's only run blocks and test blocks." A cmd collected into a headless run would execute
  // shell he never pressed and report it as a passing proof.
  assert.ok(!row.specs.some((s) => s.kind === "cmd"), "a cmd is never collected as a runnable spec");
  ok("a cmd stays experiential facilitation — it proves a claim, it never joins the change loop");

  // A DOCUMENT THAT STOPS CARRYING SPECS STOPS CLAIMING THEM. The field goes, rather than sitting
  // there as an empty array that reads like an answer.
  fs.writeFileSync(file, "::rfc{id=RFC-720}\n\nthe specs were taken out\n");
  await reg.register(file);
  assert.strictEqual(reg.get("RFC-720").specs, undefined, "the inventory is gone, not empty");
  ok("losing the last spec removes the field — absence stated, not an empty list shown");
  reg.remove("RFC-720");

  // PER FILE, NOT PER LEAF — both rows of a two-leaf document carry the same inventory, which is
  // why a collector walking rows has to dedupe by path or it runs one document twice.
  const two = path.join(sv, "RFCs", "proofs", "mock-pair.md");
  fs.mkdirSync(path.dirname(two), { recursive: true });
  fs.writeFileSync(
    two,
    "::report{id=FIX-700 as=spec retain=permanent}\n::rfc{id=MOCK-RFC-700}\n\n" +
      ':::run{title="the walk"}\n- Math.add { "a": 1 }\n:::\n',
  );
  await reg.register(two);
  assert.deepStrictEqual(
    reg.get("FIX-700").specs,
    reg.get("MOCK-RFC-700").specs,
    "one file's specs, on every row it registered",
  );
  ok("the inventory belongs to the FILE — a collector dedupes by path, not by row");
  reg.remove("FIX-700");
  reg.remove("MOCK-RFC-700");

  // AND A REPARSE THAT ONLY RE-DERIVES STATE MUST NOT BLANK IT. Registering a plan moves the arc
  // it serves (reparseArcOf), which re-derives state alone — if that wrote an empty inventory the
  // arc's own run blocks would vanish the moment anybody attached a plan to it.
  const arc = path.join(sv, "RFCs", "arcs", "ARC-700-has-a-run.md");
  fs.writeFileSync(
    arc,
    "::arc{id=ARC-700 owner=systemview}\n\n:::objective{id=O1 owner=systemview state=open}\na\n:::\n\n" +
      ':::run{title="the arc\'s own walk"}\n- Math.add { "a": 1 }\n:::\n',
  );
  await reg.register(arc);
  assert.strictEqual(reg.get("ARC-700").specs.length, 1, "the arc carries its run block");
  const plan = path.join(sv, "RFCs", "RFC-701-serves-o1.md");
  fs.writeFileSync(plan, "::rfc{id=RFC-701 arc=ARC-700-O1}\n\nthe plan\n");
  await reg.register(plan);
  await new Promise((r) => setTimeout(r, 50)); // reparseArcOf is fire-and-forget
  assert.strictEqual(reg.get("ARC-700").state.objectives.planned, 1, "the reparse did happen");
  assert.strictEqual(reg.get("ARC-700").specs.length, 1, "and it left the inventory standing");
  ok("a state-only reparse says nothing about specs — undefined is 'not saying', not 'none'");
  reg.remove("ARC-700");
  reg.remove("RFC-701");
}

// ---- A DELETED DOCUMENT TAKES ITS ROWS WITH IT ------------------------------------------------
//
// The one file event the registry had no answer for. A leaf torn down was handled and a leaf
// changed was handled, but a file DELETED returned `cannot read` and left its rows standing with
// their lifecycles still running — four report rows outlived their files on his disk, dropped by
// every reader at read time rather than removed, so nothing retired them and nothing could.
{
  const doomed = path.join(sv, "RFCs", "RFC-800-about-to-be-deleted.md");
  fs.writeFileSync(doomed, "::rfc{id=RFC-800}\n\nhere now\n");
  await reg.register(doomed);
  assert.ok(reg.get("RFC-800"), "registered while the file exists");

  fs.rmSync(doomed);
  const after = await reg.register(doomed);
  assert.deepEqual(after.reaped, ["RFC-800"], "the reap NAMES what it took — a silent sweep is not an account");
  assert.strictEqual(after.registered, false);
  assert.strictEqual(reg.get("RFC-800"), null, "a row is a claim the document exists; the file is gone, so the claim goes");
  ok("a deleted document takes its rows with it, instead of leaving a lifecycle running on nothing");

  // AND SEVERAL LEAVES IN ONE FILE GO TOGETHER. A path is not one row (his design, 2026-10-29 —
  // the spec fixture carrying the mock leaf it exercises), so reaping the first and stopping would
  // leave the rest behind, which is the same bug with a smaller number.
  // Fresh ids (RFC-811/REP-811): RFC-801 is already live from the arc-upward block above, so
  // reusing it here is now a COLLISION (G-59), not a silent re-registration.
  const twin = path.join(sv, "RFCs", "RFC-811-two-leaves.md");
  fs.writeFileSync(twin, "::rfc{id=RFC-811}\n\n::report{id=REP-811}\n\ntwo leaves, one file\n");
  await reg.register(twin);
  assert.strictEqual(reg.rowsAtPath(twin).length, 2, "one file, two rows");
  fs.rmSync(twin);
  const both = await reg.register(twin);
  assert.deepEqual(both.reaped.sort(), ["REP-811", "RFC-811"], "both rows named");
  assert.strictEqual(reg.rowsAtPath(twin).length, 0, "and both gone");
  ok("every row a deleted file owned is reaped, not just the first one found");

  // A PATH THE REGISTRY NEVER KNEW IS NOT AN ERROR. The watcher fires on deletes it does not care
  // about, and a refusal there would make noise out of nothing.
  const stranger = path.join(sv, "RFCs", "never-registered.md");
  const none = await reg.register(stranger);
  assert.deepEqual(none.reaped, [], "nothing to reap, and nothing said about it");
  assert.strictEqual(none.ok, true, "a delete the registry never cared about is not a failure");
  ok("a file the registry never held reaps nothing and refuses nothing");
}

// ---- A MALFORMED LEAF IS A FAULT, NOT AN ABSENCE ---------------------------------------------
//
// His design, 2026-10-30: *"When you write a file, we already pick it up and register it if it has
// the leaf. If you file it incorrectly, the system should be able to pick that up and send a
// message to the agent who wrote it — and that message as a log that I can see, that you can fix."*
// The parse already computed the fault and threw it away, which is why a report filed carrying two
// `::report` leaves registered one, flagged the other on screen as "no subtype, no retention", and
// said nothing to anybody.
{
  const twoLeaves = path.join(sv, "RFCs", "RFC-810-one-good-one-broken.md");
  fs.writeFileSync(twoLeaves, '::rfc{id=RFC-810}\n\n::report{}\n\nthe second leaf claims nothing\n');
  const r = await reg.register(twoLeaves);
  assert.strictEqual(r.registered, true, "the good leaf still registers — one fault does not void the document");
  assert.strictEqual(r.refused.length, 1, "and the broken one is REPORTED rather than skipped");
  assert.match(r.refused[0].why, /carries no id=/, "the refusal says what is wrong, in words");
  assert.strictEqual(r.refused[0].line, 3, "and WHERE — a fault with no line is a fault nobody can fix");
  assert.strictEqual(r.refused[0].name, "report");
  ok("a leaf that cannot register is reported with its line and its reason, not dropped in silence");

  // THE DISTINCTION THAT MAKES IT USEFUL. A document claiming nothing is the normal case and must
  // stay quiet; only a document that TRIED and got it wrong has anything to tell its author.
  const plain = path.join(sv, "RFCs", "RFC-811-just-prose.md");
  fs.writeFileSync(plain, "# no leaf here\n\njust words\n");
  const quiet = await reg.register(plain);
  assert.strictEqual(quiet.registered, false);
  assert.deepEqual(quiet.refused, [], "a document that claims nothing refuses nothing — silence is correct here");
  ok("claiming nothing and getting it wrong are different answers, and only one of them speaks");

  // A CONTAINER WHERE A LEAF BELONGS. `:::report` with a body is the other way to get this wrong,
  // and it is the one that looks most like it worked.
  const fat = path.join(sv, "RFCs", "RFC-812-leaf-with-a-body.md");
  fs.writeFileSync(fat, ':::report{id=REP-812}\na body where a leaf belongs\n:::\n');
  const fatR = await reg.register(fat);
  assert.strictEqual(fatR.registered, false, "a container is not a leaf, so nothing registers");
  assert.strictEqual(fatR.refused.length, 1);
  assert.match(fatR.refused[0].why, /must be a LEAF/);
  ok("a registration block written as a container is refused by name, not quietly ignored");

  reg.remove("RFC-810");
}

{
  // WHO IS ON IT, ON THE ROW — the read that makes "which arcs am I on" answerable without
  // opening every document in every project. Members come off the document's own `::members`
  // line; an arc also counts the owner of every objective, because being handed one objective is
  // the commonest way to be working an arc without being listed on it.
  const arc = path.join(sv, "RFCs", "arcs", "ARC-820-members.md");
  fs.mkdirSync(path.dirname(arc), { recursive: true });
  fs.writeFileSync(
    arc,
    "::arc{id=ARC-820 owner=systemview-test title=\"members land on the row\"}\n\n" +
      "::members{who=systemview-test|bu}\n\n" +
      "::objective{id=O1 owner=agentci state=open title=\"somebody else's objective\"}\n" +
      "::objective{id=O2 owner=systemview-test|buapi state=open title=\"shared — two hands on one objective\"}\n",
  );
  await reg.register(arc);
  const row = reg.get("ARC-820");
  assert.deepEqual(row.members, ["systemview-test", "bu"], "the document's members are on the row");
  // ONE OBJECTIVE, SEVERAL HANDS (2026-11-17): `owner=a|b` is a list, and the row carries every
  // name — a lookup for either member finds the arc, where the unsplit string named an agent
  // nobody is.
  assert.deepEqual(row.owners.sort(), ["agentci", "buapi", "systemview-test"], "every objective owner counts as on it — a shared objective counts both");
  ok("an arc's members and its objective owners are recorded on the registry row, pipe lists split");

  // A RELATION THAT ENDED HAS TO BE SAYABLE. A field merely absent from the next registration is
  // kept by the merge, so somebody removed from `::members` would stay on the row forever — the
  // same bug `arc: null` exists to prevent.
  fs.writeFileSync(arc, "::arc{id=ARC-820 owner=systemview-test title=\"members land on the row\"}\n\nno members now\n");
  await reg.register(arc);
  const after = reg.get("ARC-820");
  assert.ok(!after.members, "removing the members line removes them from the row, not just from the file");
  assert.ok(!after.owners, "and the objectives went with it");
  ok("membership removed from the document is removed from the row");

  // ONLY AN ARC COUNTS OWNERS. An RFC's blocks are not objectives, and a row claiming owners it
  // does not have would answer a membership question with a false yes.
  const plan = path.join(sv, "RFCs", "RFC-820-a-plan.md");
  fs.writeFileSync(plan, "::rfc{id=RFC-820 arc=ARC-820-O1}\n\n::members{who=bu}\n");
  await reg.register(plan);
  assert.deepEqual(reg.get("RFC-820").members, ["bu"]);
  assert.ok(!reg.get("RFC-820").owners, "owners is an arc's field — nothing else claims one");
  ok("owners is derived for arcs only");

  reg.remove("ARC-820");
  reg.remove("RFC-820");
}

console.log("\nreapGone — a document deleted by somebody else still loses its row");
{
  // THE EVENT THAT NEVER ARRIVES. `reapMissing` needs somebody to name the path: a write the
  // harness sees, one parse, an unreadable file, the row goes. The hub's janitor unlinks retired
  // documents in its OWN process, so that write never happens here and nothing ever asks —
  // measured 2026-11-02, eight of thirty-two rows outlived their documents and the drawer counted
  // every one. This is the sweep that stands on the rule instead of on the event.
  //
  // The blocks above left their own rows standing, so every claim here is a DELTA. One settling
  // sweep first, which is itself the claim that follows.
  reg.reapGone();
  const idsNow = () => reg.read().map((r) => r.id).sort();
  const before = idsNow();
  assert.deepStrictEqual(reg.reapGone().reaped, [], "a second sweep over a settled registry takes nothing");
  assert.deepStrictEqual(idsNow(), before, "and leaves every standing row exactly where it was");
  ok("the sweep is idempotent — a registry whose documents all exist is left alone");

  const alive = path.join(sv, "RFCs", "RFC-900-still-here.md");
  const doomed = path.join(sv, "RFCs", "RFC-901-about-to-go.md");
  fs.writeFileSync(alive, "::rfc{id=RFC-900}\n");
  fs.writeFileSync(doomed, "::rfc{id=RFC-901}\n");
  await reg.register(alive);
  await reg.register(doomed);
  assert.ok(reg.get("RFC-900") && reg.get("RFC-901"));

  fs.unlinkSync(doomed); // exactly what the janitor does, and nothing tells us
  const r = reg.reapGone();
  assert.deepStrictEqual(r.reaped.map((x) => x.id), ["RFC-901"]);
  assert.strictEqual(reg.get("RFC-901"), null, "the row is gone, not flagged");
  assert.ok(reg.get("RFC-900"), "and its neighbour is untouched");
  ok("a row whose document was deleted behind our back is reaped, and the reap names it");

  // WHAT WAS REAPED HAS TO BE SAYABLE. A sweep that answers `true` leaves a caller with no way to
  // log what it took, which is how a deletion becomes indistinguishable from a quiet failure.
  assert.deepStrictEqual(Object.keys(r.reaped[0]).sort(), ["id", "kind", "path", "project"]);
  ok("the answer carries the row's identity and pointer, not a count");

  // UNRESOLVABLE IS NOT GONE. A row whose project has no root resolves to no path at all, and that
  // is a row this sweep cannot judge — a document is not missing because its project was renamed.
  reg.upsert({ id: "RFC-902", kind: "rfc", path: "RFCs/RFC-902.md", project: "a-project-that-moved" });
  assert.deepStrictEqual(reg.reapGone().reaped, [], "no root means no verdict");
  assert.ok(reg.get("RFC-902"), "the row stands rather than being deleted on a guess");
  ok("a row whose project root is unknown is left standing, never reaped on a guess");

  // ONE FILE, SEVERAL LEAVES, SEVERAL ROWS — and they go together. Matching by identity rather
  // than by id is what makes this hold: the mock fixture carries its own leaf and the leaf it
  // exercises, so two rows legitimately share one path.
  const two = path.join(sv, "RFCs", "RFC-903-two-leaves.md");
  fs.writeFileSync(two, "::report{id=R-903 as=spec retain=permanent}\n\n::rfc{id=RFC-903}\n");
  await reg.register(two);
  assert.strictEqual(reg.read().filter((x) => String(x.path).endsWith("RFC-903-two-leaves.md")).length, 2);
  fs.unlinkSync(two);
  assert.deepStrictEqual(reg.reapGone().reaped.map((x) => x.id).sort(), ["R-903", "RFC-903"]);
  ok("a deleted document takes EVERY row it registered, not the first one found");

  reg.remove("RFC-900");
  reg.remove("RFC-902");
}

console.log("lifting a leaf takes its row — the teardown has to be REACHABLE");
{
  // THE BUG THIS PINS: `announceDocument` called `registerParsed` only when the parse found a
  // registration, so a file that STOPPED declaring itself never reached the one function that
  // tears its rows down. The teardown was correct and unreachable; nine deregistered fixtures
  // answered registry() as real, flagged STALE, with nothing able to finish the job.
  const { scan } = require("../electron/markdown/fires.cjs");
  const f = path.join(sv, "RFCs", "RFC-903-leaf-lifted.md");

  // WITH a leaf it registers.
  fs.writeFileSync(f, "# RFC-903\n\n::rfc{id=RFC-903}\n\nbody\n");
  const on = await scan(f);
  reg.registerParsed(f, on.registrations || on.registration || [], on.blocks, on.text);
  assert.ok(reg.get("RFC-903"), "a leaf registers the document");

  // LEAF LIFTED — parked off line-start, the way the fixtures park theirs — and the row must GO.
  fs.writeFileSync(f, "# RFC-903\n\n<!-- parked: ::rfc{id=RFC-903} -->\n\nbody\n");
  const off = await scan(f);
  assert.equal(off.registration, null, "the parked leaf is not a leaf — nothing to register");
  // This is the call announceDocument makes now, unconditionally. Before the fix it was skipped
  // precisely here, because `registration` is null.
  const res = reg.registerParsed(f, off.registrations || off.registration || [], off.blocks, off.text);
  assert.equal(res.registered, false, "it answers registered:false rather than throwing");
  assert.equal(reg.get("RFC-903"), undefined, "and the ROW IS GONE — the identity left, so the row did");

  // AND THE GATE THAT CAUSED IT would still pass this file, so assert the gate itself is open:
  // a null registration must not stop the teardown being called.
  fs.writeFileSync(f, "# RFC-903\n\n::rfc{id=RFC-903}\n\nbody\n");
  const again = await scan(f);
  reg.registerParsed(f, again.registrations || again.registration || [], again.blocks, again.text);
  assert.ok(reg.get("RFC-903"), "putting the leaf back re-registers it unchanged");
  reg.remove("RFC-903");
  fs.rmSync(f, { force: true });
  ok("a lifted leaf takes its row with it, and putting it back re-registers — the teardown is reached");
}

console.log("a nested checkout is not this project — a copy must not take the real row");
{
  // WHAT THIS PREVENTS: a delegated agent given an isolated worktree gets it INSIDE the repo, at
  // `.claude/worktrees/agent-<id>/`, holding a full second copy of every document — usually at a
  // different commit. The registry keys on `id`, so a copy does not ADD a row, it takes the real
  // file's row over, path and all. Measured 2026-11-10: fifteen RFC rows re-pointed into one
  // worktree, approved documents read `draft` again, four deleted or retired ones came back.
  const { watched, WATCH_IGNORE } = require("../electron/agents/watchScope.cjs");

  assert.equal(watched("RFCs/RFC-900-real.md"), true, "the project's own document is watched");
  assert.equal(
    watched(".claude/worktrees/agent-abc123/RFCs/RFC-900-real.md"), false,
    "the same document inside an agent's worktree is NOT — it is a copy, and it would take the row",
  );
  assert.equal(watched(".claude/settings.json"), false, "`.claude` is harness-private, whole");
  // The three that were already excluded must stay excluded — this change added to the list, and a
  // regex edit is exactly where a quiet removal hides.
  assert.equal(watched(".git/COMMIT_EDITMSG"), false, ".git stays out");
  assert.equal(watched("node_modules/pkg/README.md"), false, "node_modules stays out");
  assert.equal(watched("build/index.html"), false, "build output stays out — a built copy is the same problem");
  assert.equal(watched("dist/thing.md"), false, "dist too");
  // `.systemview` is DELIBERATELY watched: reports live there and a document's identity is its
  // leaf, never its folder. It is quiet in the FEED and transparent to the PARSE, and conflating
  // those two once cost every report written there its registration.
  assert.equal(watched(".systemview/report.systemview-test.a-thing.md"), true, ".systemview is parsed, not ignored");
  // A path segment that merely CONTAINS a banned name is not banned — the rule is on segments.
  assert.equal(watched("docs/building-things.md"), true, "'building' is not 'build'");
  assert.equal(watched("src/node_modules_shim.js"), true, "'node_modules_shim' is not 'node_modules'");
  assert.equal(watched(""), false, "an empty path is nothing to watch");
  assert.ok(WATCH_IGNORE instanceof RegExp, "the rule is exported as the value the watcher uses, not a copy of it");
  ok("a nested checkout and the build output are out; the project's own documents and .systemview are in");
}

console.log("\nG-59 — an id collision is refused and reported, never a silent eviction");
{
  // Two DIFFERENT live documents claiming one id. The second must be turned away and the FIRST must
  // keep its registration — the old code let the later parse silently take the key and the earlier
  // document vanished from the registry with no warning.
  const held = path.join(sv, "RFCs", "RFC-910-incumbent.md");
  fs.writeFileSync(held, "::rfc{id=RFC-910}\n\nthe first document to claim 910\n");
  await reg.register(held);
  assert.strictEqual(reg.get("RFC-910").path, "RFCs/RFC-910-incumbent.md", "the incumbent holds the id");

  const taker = path.join(sv, "RFCs", "RFC-910-collider.md");
  fs.writeFileSync(taker, "::rfc{id=RFC-910}\n\na different document claiming the same id\n");
  const res = await reg.register(taker);
  assert.ok(res.collisions && res.collisions.length === 1, "the collision is reported, not swallowed");
  assert.strictEqual(res.collisions[0].id, "RFC-910");
  assert.strictEqual(res.collisions[0].held.path, "RFCs/RFC-910-incumbent.md", "it names who holds the id");
  assert.strictEqual(res.collisions[0].taker.path, "RFCs/RFC-910-collider.md", "and who was taking it");
  assert.strictEqual(reg.get("RFC-910").path, "RFCs/RFC-910-incumbent.md", "the incumbent is NOT evicted");
  ok("a second live document claiming a held id is refused and both sides are named — no silent eviction (G-59)");

  // A genuine MOVE still updates in place: with the incumbent file gone, the same id from a new
  // path is a relocation, not a collision.
  fs.rmSync(held);
  const moved = path.join(sv, "RFCs", "RFC-910-moved.md");
  fs.writeFileSync(moved, "::rfc{id=RFC-910}\n\nthe same document, relocated\n");
  const mv = await reg.register(moved);
  assert.ok(!mv.collisions, "a move is not a collision");
  assert.strictEqual(reg.get("RFC-910").path, "RFCs/RFC-910-moved.md", "the row follows the move");
  ok("a move — the old path gone — updates the row in place rather than being refused as a collision");

  // Lifting the holder's leaf FREES the id, and the next document takes it cleanly.
  fs.writeFileSync(moved, "<!-- parked: ::rfc{id=RFC-910} -->\n\nparked\n");
  await reg.register(moved);
  assert.ok(!reg.get("RFC-910"), "the freed id has no holder");
  const other = path.join(sv, "RFCs", "RFC-910-after-lift.md");
  fs.writeFileSync(other, "::rfc{id=RFC-910}\n\nreclaiming a freed id\n");
  const rc = await reg.register(other);
  assert.ok(!rc.collisions, "a freed id is not contested");
  assert.strictEqual(reg.get("RFC-910").path, "RFCs/RFC-910-after-lift.md", "the freed id is reclaimed cleanly");
  ok("when the holder lifts its leaf the id frees and the next document takes it without a collision");

  reg.remove("RFC-910");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${n} assertions held — the registry`);
