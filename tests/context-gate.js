// smoke:context-gate — RFC-092: remember() requires a concept, and every save echoes.
//
// Exercised against the REAL modules through both doors the RFC names: the module (remember,
// listNotes, deleteNote, search) and the MCP handler (toolsFor's remember/context tools), because
// "the door relays the whole result" is a claim about the handler, not the verb.
//
// SANDBOXING, two halves with two different techniques and a reason each:
// - concepts.cjs resolves ROOT() and COLLECTION() lazily from env, so AUTOBOT_CONTEXT_DIR pins the
//   REGISTRY to a temp dir (a fresh, empty concept set) and AUTOBOT_CONCEPTS_COLLECTION pins the
//   vector space to a throwaway collection — his real concepts.json is never read or written.
// - context.cjs resolves its ROOT at load from the real homedir ON PURPOSE here: the vectors
//   module needs the real model on disk, and notes are sandboxed the way tests/context.js does it
//   — THROWAWAY SCOPES ONLY (agent:gate-smoke-*), every file deleted afterwards, both shelves.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "context-gate-"));
process.env.AUTOBOT_CONTEXT_DIR = TMP;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-gatesmoke";
// docs.cjs reads AUTOBOT_CORPORA at module load (a const), so the pin goes on before any require —
// it points the docs half at a fixture corpora file inside TMP, so no test ever reads his corpora.
process.env.AUTOBOT_CORPORA = path.join(TMP, "corpora.json");

const concepts = require("../electron/agents/concepts.cjs");
const ctx = require("../electron/agents/context.cjs");

assert.strictEqual(concepts.ROOT(), TMP, "the env pin must win, or this suite runs against his concept store");

const SLOT = `gate-smoke-${process.pid}`;
const SCOPE = `agent:${SLOT}`;
const scopes = { allowed: ["system", SCOPE], default: SCOPE, by: SLOT, slot: SLOT };
const GATE_CORPUS = "gate-smoke-corpus";

const cleanup = async () => {
  try { await ctx.purgeAgent(SLOT); } catch {}
  try {
    const op = ctx.obsPlace(SCOPE);
    if (op) fs.rmSync(op.dir, { recursive: true, force: true });
  } catch {}
  try {
    const vectors = require("../electron/apps/vectors.cjs");
    await vectors.drop("ctx-concepts-gatesmoke");
    await vectors.drop(`obs-agent-${SLOT}`);
    await vectors.drop(require("../electron/agents/docs.cjs").collectionOf(GATE_CORPUS));
  } catch {}
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  // The forked embedder's IPC pipes keep this event loop alive forever — without this line the
  // suite COMPLETES and then wedges, and node --test (which buffers a file's output until its
  // process exits) reports nothing at all. Same line tests/context.js ends with.
  try { require("../electron/apps/vectors.cjs").stop(); } catch {}
};
process.on("exit", () => {});
test.after(cleanup);

// ── the gate ─────────────────────────────────────────────────────────────────────────────────

test("a save naming no concept is refused — nearest, doctrine, coining path, no drawer minted", async () => {
  const r = await ctx.remember(scopes, { text: "a fact with no home" });
  assert.strictEqual(r.refused, true);
  assert.ok(r.doctrine && /meta-ontology/.test(r.doctrine), "the refusal carries the doctrine's address");
  assert.ok(/coin/.test(r.coin || ""), "the refusal names the coining path");
  const en = concepts.enumerate({ scope: SCOPE });
  assert.strictEqual(en.count, 0, "no drawer was minted by the refusal");
});

test("a save naming a concept that resolves to nothing is refused, never silently coined", async () => {
  const r = await ctx.remember(scopes, { text: "body", concept: "no-such-thing" });
  assert.strictEqual(r.refused, true);
  assert.ok(Array.isArray(r.nearest), "the refusal carries a nearest list (empty set → empty list, still a list)");
  assert.strictEqual(concepts.lookup({ id: "no-such-thing", scope: SCOPE }).found, false);
});

test("one home is structural — a list-shaped concept is refused by shape", async () => {
  const r = await ctx.remember(scopes, { text: "body", concept: ["a", "b"] });
  assert.strictEqual(r.refused, true);
  assert.match(r.why, /one home/i);
});

test("coining is declared — coin:true mints the concept and the observation is its first", async () => {
  // RFC-101 §3.2 — THE ANCHOR THIS FIXTURE USED TO POINT AT ITSELF. It stated
  // `to: "concept:gate-smoke-thing"` — the concept being coined — which satisfied the memory's edge
  // law (that one only COUNTS edges) while saying nothing about what the coin was about, and the
  // coin minted with no reachable anchor. That is the empty-drawer case the plan names, sitting in
  // the suite as a fixture, so the new rule fires here first: a self-edge is not an anchor. The
  // record keeps its tie to its own subject through the `concept:` filing (the `filed-under` edge
  // asserted below), which is what that self-relation was reaching for and the wrong instrument for.
  await concepts.save({ id: "gate-smoke-anchor", scope: SCOPE, body: "a pre-existing fixture concept, so a coin in this suite has something real to be about." });
  const r = await ctx.remember(scopes, { text: "The gate smoke thing is a deliberate fixture.", title: "gate smoke thing", concept: "gate-smoke-thing", coin: true, subscribe: "no", relations: [{ verb: "relates-to", to: `concept:${SCOPE}:gate-smoke-anchor`, relationship: "what this fixture record is about, stated so the coin has an anchor that is not itself" }] });
  assert.ok(!r.refused, `expected a save, got refusal: ${r.why}`);
  assert.strictEqual(r.coined, true);
  const lk = concepts.lookup({ id: "gate-smoke-thing", scope: SCOPE });
  assert.strictEqual(lk.found, true);
  // RFC-099 SLICE 4 — THE FILING IS AN EDGE NOW, not a pointer array. `observations[]` existed because
  // the record lived on another shelf and the concept needed something pointing at it; a memory is a
  // record in the same store, so the tie is an ordinary edge and the walk reaches it from both ends.
  // Asserted from the SUBJECT's side, which is the direction `observations[]` used to serve.
  const inbound = concepts.relations({ id: "gate-smoke-thing", scope: SCOPE }).in;
  assert.ok(
    inbound.some((e) => e.verb === "filed-under" && e.from.id === r.id),
    `the record is filed under the concept by edge: ${JSON.stringify(inbound.map((e) => e.verb + ":" + e.from.id))}`
  );
  assert.ok(inbound.every((e) => e.from.id !== r.id || e.from.kind === "memory"), "and the walk names it a memory");
  assert.match(lk.concept.body, /deliberate fixture/, "the first observation stands as the coined body");
});

test("the fourth observation lands UNDER the concept — appended, its own id kept", async () => {
  const r2 = await ctx.remember(scopes, { text: "a second observation on the same fixture", concept: "gate-smoke-thing", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  assert.ok(!r2.refused);
  assert.strictEqual(r2.coined, false, "naming an existing concept is not a coin");
  // TWO RECORDS, ONE HOME — read off the edges rather than off an array, and off the LIST rather than
  // off the store, because what this case is about is that the filing survives the fold: the object
  // kept its identity, its own id, and its place in a grouped listing.
  const filed = concepts.relations({ id: "gate-smoke-thing", scope: SCOPE }).in.filter((e) => e.verb === "filed-under");
  assert.strictEqual(filed.length, 2, `two records filed under the one concept: ${JSON.stringify(filed.map((e) => e.from.id))}`);
  const rows = ctx.listNotes(SCOPE);
  const mine = rows.filter((n) => n.shelf === "memory" && n.concept && n.concept.id === "gate-smoke-thing");
  assert.strictEqual(mine.length, 2, "list shows both grouped under their concept, on the memory shelf");
  assert.ok(mine.every((n) => n.id && n.by === SLOT), "each keeps its own id and its author");
});

// INVERTED BY RFC-099 §2, AND THE FIXTURES ARE KEPT ON PURPOSE. This asserted the `mentions` scan —
// that a name appearing in a body became an edge — and that scan is DELETED by slice 2, which also
// retired RFC-092's `c-mentions-read-as-edges` (marked unmet, superseded by press rather than broken).
// The honest move is not to delete the case: it is to assert its inverse against the SAME world, so
// the names the scan was tuned to catch are still in the prose. `gate-smoke-neighbour` is named plainly,
// and `part` / `part-two` are the hyphen-prefix pair autobot-92's countersign fixture was built from —
// the exact boundary case the scan existed for. If anything ever starts inferring again, these are the
// words it will infer from, and this is where it shows.
test("a bare mention becomes NO edge — the scan that guessed for an agent is gone", async () => {
  await concepts.save({ id: "gate-smoke-neighbour", scope: SCOPE, body: "a second fixture concept, distinct subject." });
  await concepts.save({ id: "part", scope: SCOPE, body: "the shorter fixture, a prefix of its sibling." });
  await concepts.save({ id: "part-two", scope: SCOPE, body: "the longer fixture, sharing its prefix on purpose." });
  const before = concepts.lookup({ id: "gate-smoke-thing", scope: SCOPE }).concept.relations.length;

  const r = await ctx.remember(scopes, { text: "in passing, this names gate-smoke-neighbour.", concept: "gate-smoke-thing", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  assert.ok(!r.refused);
  const r2 = await ctx.remember(scopes, { text: "the fixture body names only part-two, wearing its hyphen.", concept: "gate-smoke-thing", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  assert.ok(!r2.refused);

  const lk = concepts.lookup({ id: "gate-smoke-thing", scope: SCOPE });
  assert.strictEqual(lk.concept.relations.length, before, "two saves naming three concepts in prose added no edge at all");
  assert.strictEqual(
    lk.concept.relations.filter((rel) => rel.verb === "mentions").length,
    0,
    "and not one `mentions` edge anywhere on it"
  );
});

test("the ladder resolves a bare id upward, and a scope-qualified name pins it", async () => {
  // the registry is pinned to a fresh TMP, so writing a system-scope fixture touches nothing real
  await concepts.save({ id: "gate-smoke-up", scope: "system", body: "a system-scope fixture for the ladder walk." });
  const r = await ctx.remember(scopes, { text: "filed from the agent scope against a system concept", concept: "gate-smoke-up", relations: [{ verb: "relates-to", to: "concept:gate-smoke-up", relationship: "the subject of this fixture record" }] });
  assert.ok(!r.refused, "the bare id walked the ladder up");
  assert.strictEqual(r.concept.scope, "system");
  const r2 = await ctx.remember(scopes, { text: "pinned explicitly", concept: "system:gate-smoke-up", relations: [{ verb: "relates-to", to: "concept:system:gate-smoke-up", relationship: "the subject of this fixture record" }] });
  assert.ok(!r2.refused && r2.concept.scope === "system");
});

// ── the echo ─────────────────────────────────────────────────────────────────────────────────

test("a save near existing concepts echoes what it landed next to; a distant save stays clean", async () => {
  const near = await ctx.remember(scopes, {
    text: "The gate smoke thing is a deliberate fixture used for smoke testing the gate.",
    concept: "gate-smoke-thing",
    relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }],
  });
  assert.ok(!near.refused);
  // the echo excludes the home concept itself; the NEIGHBOUR may or may not clear the floor —
  // what is asserted hard is the CLEAN side, where the floor's whole job is silence:
  const far = await ctx.remember(scopes, {
    text: "zebra quantum harpsichord unrelated to anything in this fixture set whatsoever",
    title: "noise",
    concept: "gate-smoke-thing",
    relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }],
  });
  assert.ok(!far.refused);
  assert.ok(Array.isArray(far.concepts), "the echo field exists");
  for (const e of far.concepts) assert.ok(e.score >= ctx.ECHO_FLOOR, "nothing below the floor is echoed");

  // THE POSITIVE HALF, hard-asserted: a save whose text is a twin of an existing concept's body
  // ECHOES that concept — the floor's other side, not just its silence.
  await concepts.save({ id: "echo-twin", scope: SCOPE, body: "The zylphium reactor coupling is calibrated by torquing the flange bolts in a star pattern." });
  const twin = await ctx.remember(scopes, {
    text: "Calibrate the zylphium reactor coupling by torquing its flange bolts in a star pattern.",
    title: "twin of the echo fixture",
    concept: "gate-smoke-thing",
    relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }],
  });
  assert.ok(!twin.refused);
  assert.ok(twin.concepts.some((e) => e.id === "echo-twin"), "the twin concept echoes back above the floor");
});

test("a typo'd concept name is refused with the real neighbour NAMED in nearest", async () => {
  const r = await ctx.remember(scopes, { text: "a save against a typo", concept: "gate-smoke-thin" });
  assert.strictEqual(r.refused, true);
  assert.ok(r.nearest.some((n) => n.id === "gate-smoke-thing"), "nearest carries the real concept");
  assert.ok(r.nearest.every((n) => n.scope), "…with its scope");
  // the NAMELESS path has no name to be lexically near — its nearest comes off the note's own
  // text, by vector (autobot-92's countersign caveat: the first version answered it empty, always)
  const nameless = await ctx.remember(scopes, { text: "The gate smoke thing is a deliberate fixture used for smoke testing." });
  assert.strictEqual(nameless.refused, true);
  assert.ok(nameless.nearest.some((n) => n.id === "gate-smoke-thing"), "a nameless save's nearest comes off its own text");
});

// ── the behavioural line ─────────────────────────────────────────────────────────────────────

test("a save under a behavioural concept carries one line with the pointer — once, nothing more", async () => {
  await concepts.save({ id: "behavioural", scope: SCOPE, body: "the behavioural class fixture." });
  await concepts.save({
    id: "gate-smoke-habit", scope: SCOPE, body: "a habit-shaped fixture.",
    relations: [{ verb: "is-a", to: `concept:behavioural` }],
  });
  const r = await ctx.remember(scopes, { text: "how one should act in the fixture world", concept: "gate-smoke-habit", relations: [{ verb: "relates-to", to: "concept:gate-smoke-habit", relationship: "the subject of this fixture record" }] });
  assert.ok(!r.refused);
  assert.ok(r.behavioural && r.behavioural.includes("corpus:"), "the line carries a dialable pointer");
  const plain = await ctx.remember(scopes, { text: "a plain observation", concept: "gate-smoke-thing", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  assert.strictEqual(plain.behavioural, null, "a non-behavioural save carries no line");
  // the other branch: the concept IS the behavioural class itself, no is-a hop
  const self = await ctx.remember(scopes, { text: "an observation on the class itself", concept: "behavioural", relations: [{ verb: "relates-to", to: "concept:behavioural", relationship: "the subject of this fixture record" }] });
  assert.ok(!self.refused && self.behavioural && self.behavioural.includes("corpus:"), "the class itself carries the line too");
});

// ── through the MCP handler — the door relays the whole result ───────────────────────────────

const toolNamed = (name) => {
  const tools = ctx.toolsFor({ slot: SLOT, projectCode: null });
  const t = tools.find((x) => (x.name || (x.def && x.def.name)) === name) || tools[ctx.TOOL_NAMES.indexOf(name)];
  return t;
};
const callTool = async (t, args) => {
  const h = t.handler || t.callback || t.run || (t.def && t.def.handler);
  const fn = typeof t === "function" ? t : h;
  assert.ok(typeof fn === "function", "the tool exposes a callable handler");
  return fn(args);
};

test("the door relays a refusal whole — nearest, doctrine, coining path, not an error", async () => {
  const t = toolNamed("remember");
  const out = await callTool(t, { text: "doorway save with no concept", subscribe: "no" });
  const text = out.content[0].text;
  assert.ok(!out.isError, "a refusal is a teaching answer, not an error");
  assert.match(text, /NOT saved/i);
  assert.match(text, /meta-ontology/);
  assert.match(text, /coin/i);
});

test("the door says the filing and the echo on a success", async () => {
  const t = toolNamed("remember");
  const out = await callTool(t, { text: "a doorway observation on the fixture", concept: "gate-smoke-thing", subscribe: "no", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  const text = out.content[0].text;
  assert.match(text, /Filed under agent:gate-smoke-\d+:gate-smoke-thing/);
});

test("context() answers concept-first and names its layer; the empty answer says TRUE MISS", async () => {
  // give the fixture an onward lead, so the leads line is exercised, not just composed
  const lk = concepts.lookup({ id: "gate-smoke-thing", scope: SCOPE });
  await concepts.save({ ...lk.concept, docs: ["corpus:meta-ontology:the-concept-grammar.md#What a concept is"] });
  const t = toolNamed("context");
  const hit = await callTool(t, { question: "what is the gate smoke thing fixture" });
  const htext = hit.content[0].text;
  assert.match(htext, /LAYER: CONCEPT/, "the concept layer answers first and names itself");
  assert.match(htext, /\[concept:agent:gate-smoke-\d+:gate-smoke-thing\]/, "the authored block carries its address");
  assert.match(htext, /today|day(s)? old/, "the block carries its age");
  assert.match(htext, /onward: corpus:meta-ontology/, "…and its onward leads");
  // scoped to the throwaway shelf: unscoped, the REAL system notes answer semantic queries —
  // which is correct behaviour and exactly why a TRUE MISS has to be asked somewhere empty
  const miss = await callTool(t, { question: "quarterly payroll tax depreciation schedule for the brussels office", kind: "notes", scope: SCOPE });
  const mtext = miss.content[0].text;
  assert.match(mtext, /TRUE MISS/, "the empty answer says TRUE MISS, by name");
});

test("list GROUPS observations under their concept, through the door", async () => {
  const t = toolNamed("list");
  const out = await callTool(t, { scope: SCOPE, limit: 50 });
  const text = out.content[0].text;
  assert.match(text, new RegExp(`◆ under ${SCOPE}:gate-smoke-thing`), "a shared home renders as one group heading");
  const section = text.split(`◆ under ${SCOPE}:gate-smoke-thing`)[1].split("◆ under")[0];
  assert.ok((section.match(/^• /gm) || []).length >= 2, "…with the concept's observations grouped beneath it");
});

// ── the chunk layer arrives oriented — RFC-093's span consumed at the answer ─────────────────

test("a chunk from a stanza'd document arrives under the concept that owns its span; an unclaimed section answers as today", async () => {
  const FILES = path.join(TMP, "corpus-files");
  fs.mkdirSync(FILES, { recursive: true });
  fs.writeFileSync(
    path.join(FILES, "api.md"),
    "# Fixture API\n\n## The Gate Door\n\nThe gate door fixture section explains how the smoke gate answers a caller, at length.\n\n## Plain Weather\n\nA plain weather section no stanza claims, written long enough to clear the forty character floor.\n"
  );
  fs.writeFileSync(
    path.join(FILES, "onto.md"),
    `# Fixture ontology\n\n<ontology scope="${SCOPE}" label="Gate">\n\n<concept id="gate-door" label="gate door" docs="corpus:${GATE_CORPUS}:api.md#The Gate Door">\nThe gate door is the fixture concept owning the api section for the orientation proof.\n\n**Why:** because orientation needs an owner.\n</concept>\n\n</ontology>\n`
  );
  fs.writeFileSync(process.env.AUTOBOT_CORPORA, JSON.stringify([{ name: GATE_CORPUS, root: FILES, glob: "**/*.md", kind: "working", agents: [] }]));
  const docs = require("../electron/agents/docs.cjs");
  const idx = await docs.index(GATE_CORPUS);
  assert.ok(idx.indexed > 0, "the fixture corpus indexed");
  const t = toolNamed("context");
  const out = await callTool(t, { question: "how does the gate door answer a caller", corpus: GATE_CORPUS, kind: "docs" });
  const text = out.content[0].text;
  assert.match(text, /under ◆ gate door \[concept:/, "the owned chunk arrives under its concept");
  assert.match(text, /Why: because orientation needs an owner/, "oriented with the concept's why");
  const plain = await callTool(t, { question: "plain weather that nobody's stanza claims", corpus: GATE_CORPUS, kind: "docs" });
  const ptext = plain.content[0].text;
  const entry = ptext.split("▸").find((e) => e.includes("#Plain Weather]"));
  assert.ok(entry, "the unclaimed section still answers");
  assert.ok(!entry.includes("under ◆"), "no orientation is invented for an unclaimed section");

  // and the owner's EDGES arrive with the orientation — an edge written later reads on the next ask
  concepts.mention({ id: "gate-door", scope: SCOPE, to: `concept:${SCOPE}:gate-smoke-thing` });
  const again = await callTool(t, { question: "how does the gate door answer a caller", corpus: GATE_CORPUS, kind: "docs" });
  assert.match(again.content[0].text, /mentions → concept:/, "the oriented chunk carries the owner's edges");
});

// ── a full address handed in verbatim is a DIAL, not a question ───────────────────────────────

test("a complete address handed to context() verbatim returns the content it names, and a stale one is a pointer fault rather than an empty search", async () => {
  // The grammar PUBLISHES this ("every address the grammar writes is dialable verbatim") and it was
  // false until 2026-12-24 — the address went to the embedder and semantic-searched, which answers
  // plausibly and is not resolution. These four cases are the law, pinned.
  const FILES = path.join(TMP, "dial-files");
  fs.mkdirSync(FILES, { recursive: true });
  fs.writeFileSync(
    path.join(FILES, "dialed.md"),
    "# Dial fixture\n\n## The Dialed Section\n\nThe sentence that only this section contains, long enough to be a real chunk under the floor.\n"
  );
  fs.writeFileSync(process.env.AUTOBOT_CORPORA, JSON.stringify([{ name: GATE_CORPUS, root: FILES, glob: "**/*.md", kind: "working", agents: [] }]));
  const t = toolNamed("context");

  const hit = await callTool(t, { question: `corpus:${GATE_CORPUS}:dialed.md#The Dialed Section` });
  assert.ok(!hit.isError, "a live corpus address dials cleanly");
  assert.match(hit.content[0].text, /^DIALED /, "the answer says it dialed rather than searched");
  assert.match(hit.content[0].text, /only this section contains/, "the content it NAMES comes back, verbatim");

  const stale = await callTool(t, { question: `corpus:${GATE_CORPUS}:dialed.md#A Heading Nobody Wrote` });
  assert.ok(stale.isError, "a stale address is an error, never a quiet zero");
  assert.match(stale.content[0].text, /POINTER FAULT/, "and it is named a pointer fault, so a dead pointer cannot pass as 'nothing found'");

  const onConcept = await callTool(t, { question: `concept:${SCOPE}:gate-smoke-thing` });
  assert.ok(!onConcept.isError, "a concept address dials too");
  assert.match(onConcept.content[0].text, /^DIALED concept:/, "the navigating address returns the authored block");

  const missing = await callTool(t, { question: `concept:${SCOPE}:nothing-is-registered-here` });
  assert.ok(missing.isError, "an unregistered concept address is a pointer fault as well");

  // AND AN ORDINARY QUESTION IS UNTOUCHED — the branch is narrow or it has eaten the door.
  const asked = await callTool(t, { question: "how does the gate smoke thing behave when asked about" });
  assert.ok(!/^DIALED /.test(asked.content[0].text), "a question in words still searches");
});

// ── both shelves, by id ──────────────────────────────────────────────────────────────────────

test("deleting a record removes it AND the edge filing it — one write, nothing left pointing", async () => {
  const r = await ctx.remember(scopes, { text: "an observation to delete", concept: "gate-smoke-thing", relations: [{ verb: "relates-to", to: "concept:gate-smoke-thing", relationship: "the subject of this fixture record" }] });
  const inbound = () => concepts.relations({ id: "gate-smoke-thing", scope: SCOPE }).in.filter((e) => e.from.id === r.id);
  assert.strictEqual(inbound().length > 0, true, "precondition: it is filed under the concept");
  // RFC-099 SLICE 4 — ONE REMOVAL, NOT TWO. The edge lives ON the record, so deleting the record takes
  // the filing with it — there is no second write to forget, which is the whole reason the home stopped
  // being a pointer array. The old shape needed `observations[]` cleaned up separately, and G-115 is
  // the gap that got filed when that second write was described and not done.
  await ctx.deleteNote(SCOPE, r.id);
  assert.strictEqual(inbound().length, 0, "nothing points at the concept from the deleted record");
  assert.strictEqual(concepts.lookup({ id: r.id, scope: SCOPE }).found, false, "and the record itself is gone");
  const rows = ctx.listNotes(SCOPE).filter((n) => n.id === r.id);
  assert.strictEqual(rows.length, 0, "the listing no longer offers it");
});

// RFC-099 SLICE 4 — THE SHELF A SAVE LANDS ON MOVED AGAIN, and this case follows it. RFC-092 moved the
// write off the legacy dir onto the observation store; slice 4 moves it off FILES entirely. Both older
// shelves are now asserted to take nothing new — read-only is still structural, never a flag — and the
// records are counted where they actually are. The observation files that already exist are NOT
// asserted to be gone: nothing in this plan deletes them, which is the first half of
// `c-the-old-shelf-is-not-deleted-and-not-carried-forward`.
test("neither file shelf takes a new save — every record lands in the concept layer as a memory", async () => {
  const p = ctx.place(SCOPE);
  const op = ctx.obsPlace(SCOPE);
  const count = (dir) => { try { return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).length; } catch { return 0; } };
  assert.strictEqual(count(p.dir), 0, "read-only is structural: the legacy dir holds nothing new");
  assert.strictEqual(count(op.dir), 0, "and the observation dir took nothing from this suite either");
  const memories = concepts.read().filter((r) => r.scope === SCOPE && r.kind === "memory");
  assert.ok(memories.length > 0, "the records are in the concept layer, as memories");
  assert.ok(memories.every((m) => m.by === SLOT), "each stamped with the writer's identity, which the model never sends");
  assert.ok(
    memories.every((m) => (m.relations || []).some((e) => e.verb === "filed-under")),
    "and each filed under a concept by edge"
  );
});
