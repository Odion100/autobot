// smoke:concepts — RFC-091 slice 1. The record, the durable registry, exact lookup, enumeration,
// re-declaration, merge, the one address resolver, and edges read from both ends.
//
// Everything runs against a temp directory through AUTOBOT_CONTEXT_DIR, and the suite PROVES it
// rather than intending it: three silent writers into his live store were found by measurement, and
// nothing else establishes that a pin held.
//
// WHAT IS MEASURED IS NARROW ON PURPOSE. Hashing all of ~/.autobot is the right MANUAL check and the
// wrong in-suite one: the harness writes worklists, sessions and logs there continuously, so a
// whole-store hash goes red for somebody else's activity and a check that cries wolf gets deleted.
// So this watches exactly what this module could write — the two live files and the two directory
// LISTINGS, where an unexpected file appearing is the defect and usage.jsonl growing is not.
import assert from "node:assert";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

// THE PIN GOES ON BEFORE THE REQUIRE. concepts.cjs resolves its root per call so this would work
// either way — but the modules next door resolve from homedir at load, and copying the safe shape is
// what keeps the next test author out of his store.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-concepts-"));
process.env.AUTOBOT_CONTEXT_DIR = tmp;
// AND THE COLLECTION, or slice 1's writes embed into his real ctx-concepts. The vector store has no
// root override of its own, so a scratch NAME is the pin — the shape tests/context.js already uses.
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-smoketest";

// A TRIP IS NOT A VERDICT — and the snapshot has to carry enough to tell the two apart.
//
// The header above predicted that a whole-store hash would go red for somebody else's activity, and
// then narrowed to "exactly what this module could write" — which MISSED, because `concepts.json` is
// not a file only this suite touches. It is the file every agent's `remember` writes, through this
// very module, from eleven concurrent sessions. Measured 2026-12-26: a 90-suite gate went red here
// with every pin holding, because buapi saved three memories at 05:50:15, 05:53:20 and 05:54:00 —
// inside the 236 seconds the gate was running. A guard that reds for a peer doing its job is the
// cry-wolf the header set out to avoid, arriving by the narrowing rather than by the breadth.
//
// So the snapshot keeps the hashes AS A TRIPWIRE and adds the thing that answers the real question:
// the store PER RECORD. A trip then asks "is any of this MINE", and the pinned tmp store answers it
// exactly — it holds everything this suite wrote and nothing else, so a leak is a record present in
// BOTH stores and no fixture list has to be maintained anywhere.
const liveStore = () => {
  const home = path.join(os.homedir(), ".autobot");
  const md5 = (x) => crypto.createHash("md5").update(x).digest("hex");
  const out = { records: new Map(), by: new Map(), files: {}, dirs: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, "context", "concepts.json"), "utf8"));
    for (const r of raw && Array.isArray(raw.concepts) ? raw.concepts : []) {
      if (!r || !r.id) continue;
      const k = `${r.scope || "?"}:${r.id}`;
      out.records.set(k, md5(JSON.stringify(r)));
      out.by.set(k, r.by || "-");
    }
  } catch {}
  for (const f of [path.join(home, "context", "concepts.json"), path.join(home, "vectors", "ctx-concepts.json")]) {
    try { out.files[f] = md5(fs.readFileSync(f)); } catch { out.files[f] = "absent"; }
  }
  for (const d of [path.join(home, "context"), path.join(home, "vectors")]) {
    try { out.dirs[d] = fs.readdirSync(d).sort(); } catch { out.dirs[d] = []; }
  }
  return out;
};

/** The ids this suite wrote — read off the PINNED store, which is the whole point of pinning it. */
const pinnedIds = (dir) => {
  const ids = new Set();
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, "concepts.json"), "utf8"));
    for (const r of raw && Array.isArray(raw.concepts) ? raw.concepts : []) if (r && r.id) ids.add(`${r.scope || "?"}:${r.id}`);
  } catch {}
  return ids;
};

const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");
const ctx = require("../electron/agents/context.cjs");

// EVERY SCRATCH COLLECTION, CLEARED BEFORE THE SNAPSHOT, not after. An aborted run leaves one on
// disk, and a `before` taken with it still there can never match an `after` taken once it is gone —
// so the guard goes red on the PREVIOUS run's debris and reads as this run writing into his store.
// Named in ONE place for the same reason: the second scratch collection was added without this list
// to add it to, and the guard immediately failed for the wrong reason.
const SCRATCH = [concepts.COLLECTION(), "ctx-concepts-where-smoketest"];
for (const c of SCRATCH) vectors.drop(c);

const before = liveStore();

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

assert.strictEqual(concepts.ROOT(), tmp, "the env pin must win, or this whole suite is running against his store");
assert.strictEqual(concepts.FILE(), path.join(tmp, "concepts.json"));
ok("the store root is env-pinned — the suite is not pointed at ~/.autobot/context");

const declare = (over = {}) =>
  concepts.save({
    id: "client",
    scope: "project:systemlynx",
    label: "Client",
    body: "Loads a service by name and hands back every module it publishes.",
    why: "so client-to-service communication is the framework's job, never hand-rolled per caller",
    docs: ["corpus:systemlynx:README#quick-start"],
    from: ["RFC-078", "buapi:G-91"],
    home: "corpus:systemlynx:docs/ontology/services.md",
    ...over,
  });

console.log("existence is a lookup — a definite yes, or a no that says what nearly matched");
{
  const miss = concepts.lookup({ id: "client", scope: "project:systemlynx" });
  assert.strictEqual(miss.found, false);
  assert.ok(miss.said && /no concept "client"/.test(miss.said), "an empty store still answers in words");
  assert.ok(/were compared/.test(miss.said), "and says what it compared against rather than going bare-empty");
  ok("an empty set answers the ask in words — never a bare empty answer");

  const saved = await declare();
  assert.ok(saved.ok && !saved.updated, saved.why);
  assert.strictEqual(saved.address, "concept:project:systemlynx:client");

  const hit = concepts.lookup({ id: "client", scope: "project:systemlynx" });
  assert.strictEqual(hit.found, true);
  assert.strictEqual(hit.via, "id");
  assert.strictEqual(hit.concept.label, "Client");
  assert.strictEqual(hit.concept.why, "so client-to-service communication is the framework's job, never hand-rolled per caller");
  ok("asked by id and scope, an agent gets that concept back");

  // The miss carries what nearly matched and in which scopes — and NO SCORE ANYWHERE, which is the
  // half of the claim that separates this door from search().
  const typo = concepts.lookup({ id: "cleint", scope: "project:systemlynx" });
  assert.strictEqual(typo.found, false);
  assert.deepStrictEqual(typo.near.map((x) => x.id), ["client"]);
  assert.deepStrictEqual(typo.scopes, ["project:systemlynx"]);
  const serialized = JSON.stringify(typo);
  assert.ok(!/"score"/.test(serialized) && !/"d":/.test(serialized), "a refusal must carry no score: " + serialized);
  ok("a near miss names what nearly matched and its scope, and carries no score");
}

console.log("the same id in ANOTHER scope is the most informative thing a miss can say");
{
  assert.ok((await concepts.save({ id: "client", scope: "system", body: "The asking side of any call." })).ok);
  assert.ok((await concepts.save({ id: "clientele", scope: "system", body: "Who a service answers to." })).ok);

  const miss = concepts.lookup({ id: "client", scope: "agent:autobot" });
  assert.strictEqual(miss.found, false);
  assert.strictEqual(miss.near[0].id, "client", "the exact id elsewhere sorts first, ahead of any closer spelling");
  assert.deepStrictEqual(
    miss.near.filter((x) => x.id === "client").map((x) => x.scope).sort(),
    ["project:systemlynx", "system"],
  );
  ok("asking the wrong scope is answered by naming the scopes that do hold it");
}

console.log("the set is enumerable — complete, never a sample");
{
  const sys = concepts.enumerate({ scope: "system" });
  assert.ok(sys.ok);
  assert.strictEqual(sys.count, 2);
  assert.deepStrictEqual(sys.concepts.map((c) => c.id), ["client", "clientele"]);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 1);
  assert.strictEqual(concepts.enumerate({ scope: "agent:nobody" }).count, 0);
  assert.ok(!concepts.enumerate({ scope: "nonsense" }).ok, "a scope that is not a scope is refused, not treated as empty");
  ok("one scope's concepts come back complete, and an unknown scope is empty rather than wrong");
}

console.log("re-declaring updates — and never appends beside");
{
  const again = await declare({ body: "Loads a service by name. Rewritten.", label: "The Client" });
  assert.ok(again.ok && again.updated);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 1);
  const hit = concepts.lookup({ id: "client", scope: "project:systemlynx" });
  assert.strictEqual(hit.concept.body, "Loads a service by name. Rewritten.");
  assert.strictEqual(hit.concept.label, "The Client");
  ok("saving the same id and scope replaces the record — one row, not two");
}

console.log("a merged name still reaches the survivor");
{
  assert.ok((await concepts.save({ id: "service-client", scope: "project:systemlynx", body: "An older name for the same thing." })).ok);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 2);

  const merged = await concepts.merge({ from: "service-client", into: "client", scope: "project:systemlynx" });
  assert.ok(merged.ok, merged.why);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 1, "the retired record is gone");

  const viaOldName = concepts.lookup({ id: "service-client", scope: "project:systemlynx" });
  assert.strictEqual(viaOldName.found, true);
  assert.strictEqual(viaOldName.via, "alias");
  assert.strictEqual(viaOldName.concept.id, "client");
  ok("the retired name lands on the survivor's alias list and still reaches it");

  // A plain re-declaration that forgets to repeat the alias must not retire a name somebody can
  // still search for — history is carried, not re-supplied.
  assert.ok((await declare({ body: "Rewritten again, with no aliases given." })).ok);
  assert.strictEqual(concepts.lookup({ id: "service-client", scope: "project:systemlynx" }).found, true);
  ok("a later re-declaration that names no aliases does not drop the ones a merge earned");
}

console.log("one address grammar, one resolver — a relation and a reference resolve the same way");
{
  const r = concepts.resolveRef;
  assert.deepStrictEqual(r("concept:client", "project:systemlynx"), { id: "client", scope: "project:systemlynx" });
  assert.deepStrictEqual(r("concept:system:run", "project:systemlynx"), { id: "run", scope: "system" });
  assert.deepStrictEqual(r("concept:project:buapi:mailer", "system"), { id: "mailer", scope: "project:buapi" });
  assert.deepStrictEqual(r("concept:agent:autobot:lane", "system"), { id: "lane", scope: "agent:autobot" });
  assert.strictEqual(r("concept:agent:autobot", "system"), null, "a scope that named no concept is malformed, not a plain id");
  assert.strictEqual(r("client", "system"), null, "an address without the prefix is not an address");
  assert.strictEqual(r("concept:client", "nonsense"), null, "a plain address needs a real asking scope");
  assert.strictEqual(r("concept:", "system"), null);
  ok("both spellings resolve, and a malformed address resolves to nothing rather than to a guess");

  assert.strictEqual(concepts.addressOf({ id: "run", scope: "system" }), "concept:system:run");
  ok("an address round-trips out of a record the same way it goes in");
}

console.log("an edge is written once and read from both ends");
{
  assert.ok(
    (await concepts.save({
      id: "service",
      scope: "project:systemlynx",
      body: "What a client loads — modules and the events they emit.",
      relations: [{ verb: "loaded-by", to: "concept:client", relationship: "a client loads a service by name" }],
      uses: [{ ref: "concept:system:run", relationship: "every call happens inside one" }],
    })).ok,
  );

  const source = concepts.relations({ id: "service", scope: "project:systemlynx" });
  assert.ok(source.ok);
  assert.strictEqual(source.out.length, 2);
  assert.deepStrictEqual(source.out[0].to, { id: "client", scope: "project:systemlynx" });
  assert.deepStrictEqual(source.out[1].to, { id: "run", scope: "system" });

  // THE FAR END. Nobody wrote this direction — it is derived by scanning the one enumerable file.
  const far = concepts.relations({ id: "client", scope: "project:systemlynx" });
  assert.ok(far.ok);
  assert.strictEqual(far.in.length, 1);
  assert.strictEqual(far.in[0].verb, "loaded-by");
  // RFC-099 §1 — THE INBOUND END NAMES ITS KIND, so a reader standing at a concept can tell a
  // definition pointing at it from somebody's dated observation without a second lookup. This
  // assertion was a deepStrictEqual on `{id, scope}` and went red the moment slice 1 landed (671aac1),
  // which I did not notice until slice 3 ran the suite — the kind is the POINT of that slice, so it is
  // asserted here rather than loosened away.
  assert.deepStrictEqual(far.in[0].from, { id: "service", scope: "project:systemlynx", kind: "concept" });
  ok("standing at the target, the edge reads back — naming its kind — and it is stored on the source alone");

  // A CROSS-SCOPE edge answers from the other side of the ladder through the same scan. The far
  // concept has to EXIST to be stood at — an edge pointing at nothing is a dangling pointer, which
  // is the pointer checker's business (RFC-093) and not this door's.
  assert.ok((await concepts.save({ id: "run", scope: "system", body: "Work in flight, held by a worklist." })).ok);
  const crossed = concepts.relations({ id: "run", scope: "system" });
  assert.strictEqual(crossed.in.length, 1);
  // RFC-099 §1 — the kind rides the inbound end on the `uses` branch too, which it did not until slice 4
  // probed a record whose fourth tie was a use: the relations branch named it and its sibling did not,
  // so a memory reachable only by a use read as unattributed at exactly the surface whose claim says a
  // reader is never left to guess.
  assert.deepStrictEqual(crossed.in[0].from, { id: "service", scope: "project:systemlynx", kind: "concept" });
  ok("a cross-scope edge is stored once on the source and answers from the target's scope");

  // No second copy: the far concept's own record carries no relation at all.
  const raw = concepts.read().find((x) => x.id === "client" && x.scope === "project:systemlynx");
  assert.deepStrictEqual(raw.relations, []);
  assert.deepStrictEqual(raw.uses, []);
  ok("the reverse direction exists nowhere on disk — there is no second copy to drift");

  const counts = concepts.enumerate({ scope: "project:systemlynx" }).concepts.find((c) => c.id === "client");
  assert.strictEqual(counts.in, 1);
  assert.strictEqual(counts.out, 0);
  ok("a scope listing carries each concept's edge counts in both directions");
}

console.log("refusals — a record that states nothing is not a concept");
{
  assert.ok(!(await concepts.save({ id: "x", scope: "system" })).ok, "no body");
  assert.ok(/body is required/.test((await concepts.save({ id: "x", scope: "system" })).why));
  assert.ok(!(await concepts.save({ id: "has space", scope: "system", body: "b" })).ok, "ids are plain identifiers");
  assert.ok(!(await concepts.save({ id: "x", scope: "project", body: "b" })).ok, "a bare project is not a scope");
  assert.ok(!concepts.lookup({ id: "x", scope: "whatever" }).found);
  assert.ok(/scope must be/.test(concepts.lookup({ id: "x", scope: "whatever" }).why));
  ok("a malformed id, scope or body is refused by name rather than written");

  const self = await concepts.save({ id: "loop", scope: "system", body: "b", aliases: ["loop", "cycle"] });
  assert.deepStrictEqual(self.concept.aliases, ["cycle"]);
  ok("a concept cannot alias its own id — a self-alias is a path that could never be taken");

  assert.ok(!(await concepts.merge({ from: "client", into: "client", scope: "project:systemlynx" })).ok);
  assert.ok(!(await concepts.merge({ from: "ghost", into: "client", scope: "project:systemlynx" })).ok);
  ok("merging a concept into itself, or out of one that does not exist, is refused");
}

console.log("the one file survives being written — the shape that erased 114 rows");
{
  const file = concepts.FILE();
  const good = fs.readFileSync(file, "utf8");
  const rowsBefore = concepts.read().length;
  assert.ok(rowsBefore >= 4);

  // A WHOLE DOCUMENT, ALWAYS. Rename is atomic, so the real path never holds half a write.
  assert.deepStrictEqual(Object.keys(JSON.parse(good)), ["concepts"]);
  assert.ok(!fs.readdirSync(tmp).some((f) => f.includes(".tmp-")), "no temp file is left behind");
  ok("the store on disk is a whole parseable document and no temp file survives the write");

  fs.writeFileSync(file, "{ this is not json");

  // A READER degrades — a short list is a bad answer, not a destroyed one.
  assert.deepStrictEqual(concepts.read(), []);
  assert.strictEqual(concepts.lookup({ id: "client", scope: "project:systemlynx" }).found, false);
  ok("a reader treats an unreadable store as empty rather than throwing at the surface");

  // A WRITER MAY NOT. This is the whole defect: read-as-empty plus read-modify-write is what wrote
  // a registry of exactly one row over 114 of them.
  await assert.rejects(() => concepts.save({ id: "whatever", scope: "system", body: "b" }), /refusing to write over it/);
  assert.strictEqual(fs.readFileSync(file, "utf8"), "{ this is not json", "the broken file is not replaced");
  const aside = fs.readdirSync(tmp).filter((f) => f.includes(".unreadable-"));
  assert.strictEqual(aside.length, 1, "the bytes nobody could parse are copied aside first");
  assert.strictEqual(fs.readFileSync(path.join(tmp, aside[0]), "utf8"), "{ this is not json");
  ok("a write onto an unreadable store REFUSES and copies the bytes aside — it never replaces them");

  await assert.rejects(() => concepts.merge({ from: "a", into: "b", scope: "system" }), /refusing to write over it/);
  ok("merge refuses on the same condition — every writer reads through the throwing door");

  fs.writeFileSync(file, JSON.stringify({ notConcepts: [] }));
  await assert.rejects(() => concepts.save({ id: "whatever", scope: "system", body: "b" }), /no concepts array/);
  ok("a parseable file of the wrong shape is refused too, not read as an empty set");

  fs.writeFileSync(file, good);
  assert.strictEqual(concepts.read().length, rowsBefore, "and the repaired store is all back");
  ok("repairing the file restores every record — the registry is a file, not a cache");

  fs.rmSync(file);
  assert.deepStrictEqual(concepts.read(), [], "genuinely absent is genuinely empty");
  assert.ok((await concepts.save({ id: "first", scope: "system", body: "A first run has no file." })).ok);
  ok("an absent store is an empty store and a first write creates it — ENOENT is not a fault");
}

console.log("the concept space — bodies compared against bodies, narrowing that constrains the comparison");
{
  // A FRESH, CONTROLLED SET. Real embedding, real cosine, a thrown-away collection — the vector
  // store is not mocked, because what is being checked here IS the ranking.
  fs.writeFileSync(concepts.FILE(), JSON.stringify({ concepts: [] }));
  vectors.drop(concepts.COLLECTION());

  const set = [
    {
      id: "welcome",
      scope: "project:alpha",
      label: "Welcome",
      body: "After somebody signs up, the system sends them a short message confirming their account is ready to use.",
    },
    {
      // THE NAME CARRIES THE QUERY'S WORDS AND THE BODY IS ABOUT SOMETHING ELSE. A concept's own
      // vector is its body and why, never its label or id — so this one cannot rank on its name.
      id: "account-is-ready-confirmation",
      scope: "project:alpha",
      label: "Account is ready confirmation",
      body: "A build artifact is swapped into the window only once the swap costs the reader nothing.",
    },
    {
      id: "cache",
      scope: "project:alpha",
      body: "Values kept near the reader.",
    },
    {
      // THE PLANTED NEAR-TWIN, in another scope, deliberately the BETTER match — so a global search
      // ranks it above the in-scope concept and a narrowed search has to not merely drop it but
      // never let it occupy a rank slot at all.
      id: "cache",
      scope: "project:beta",
      body: "Values kept close to the reader so that asking a second time is cheap and costs nothing.",
    },
    {
      id: "run",
      scope: "system",
      body: "Work in flight, held by a worklist until every item on it is done or it is abandoned with an account.",
    },
    {
      id: "dial",
      scope: "project:alpha",
      body: "Any reach for a concept.",
      aliases: ["telemetry"],
    },
  ];
  for (const rec of set) {
    const r = await concepts.save(rec);
    assert.ok(r.ok, r.why);
    assert.ok(r.indexed.ok, "the vector half must land: " + JSON.stringify(r.indexed));
  }

  // Only authored concepts are in the space, and every answer carries its age.
  const inv = vectors.records(concepts.COLLECTION());
  assert.deepStrictEqual(
    Array.from(new Set(inv.records.map((r) => r.meta.kind))).sort(),
    ["alias", "concept"],
    "nothing but concept bodies and alias entry vectors is in this collection",
  );
  assert.strictEqual(inv.records.filter((r) => r.meta.kind === "concept").length, set.length);
  assert.strictEqual(inv.records.filter((r) => r.meta.kind === "alias").length, 1);
  ok("the collection holds authored bodies and alias entry vectors, and nothing else");

  const asked = await concepts.ask({ question: "how does somebody get told their account is ready", scope: "project:alpha" });
  assert.ok(asked.ok);
  assert.ok(asked.results.length >= 2);
  assert.ok(asked.results.every((r) => typeof r.at === "number"), "each answer carries its age");
  ok("an agent gets authored concept bodies back, each carrying its age");

  // THE BODY OUTRANKS THE NAME. The second concept's id and label are the question's own words.
  const byBody = asked.results.findIndex((r) => r.id === "welcome");
  const byName = asked.results.findIndex((r) => r.id === "account-is-ready-confirmation");
  assert.ok(byBody >= 0 && byName >= 0, JSON.stringify(asked.results.map((r) => r.id)));
  assert.ok(byBody < byName, `the body-answering concept must outrank the name-matching one — got ${JSON.stringify(asked.results.map((r) => [r.id, Number(r.score.toFixed(3))]))}`);
  ok("a concept whose BODY answers the question outranks one whose NAME merely contains its words");

  // AN ALIAS REACHES THE SEARCH — a word the body never uses anywhere.
  assert.ok(!/telemetry/i.test(set.find((r) => r.id === "dial").body));
  const viaAlias = await concepts.ask({ question: "telemetry", scope: "project:alpha", k: 3 });
  const dial = viaAlias.results.find((r) => r.id === "dial");
  assert.ok(dial, "the alias did not reach the search: " + JSON.stringify(viaAlias.results.map((r) => r.id)));
  assert.strictEqual(dial.via, "alias");
  assert.strictEqual(dial.matched, "telemetry");
  ok("searching in an alias's vocabulary still reaches the concept, and says it came in by the alias");

  // SCOPE CONSTRAINS THE COMPARISON. Globally the out-of-scope twin WINS; narrowed it is not merely
  // dropped from the answer — it never occupied a slot, so it displaced nothing.
  const q = "where are values kept so that asking a second time is cheap";
  const global1 = await concepts.ask({ question: q, k: 1 });
  assert.strictEqual(global1.results[0].id, "cache");
  assert.strictEqual(global1.results[0].scope, "project:beta", "the planted twin is the better match globally");

  const narrow1 = await concepts.ask({ question: q, scope: "project:alpha", k: 1 });
  assert.strictEqual(narrow1.results[0].scope, "project:alpha");
  assert.deepStrictEqual(narrow1.comparedAgainst, "project:alpha");
  const anyBeta = (await concepts.ask({ question: q, scope: "project:alpha", k: 10 })).results.filter((r) => r.scope === "project:beta");
  assert.deepStrictEqual(anyBeta, [], "an out-of-scope near-twin never appears in a narrowed answer");
  ok("narrowing to a scope ranks against only that scope — the better-matching out-of-scope twin never displaces anything");

  // UP THE LADDER IS ONE ASK — one ranking carrying both scopes, not two lists stitched together.
  const flat = await concepts.ask({ question: "how is work in flight held", scope: "project:alpha", k: 10 });
  assert.deepStrictEqual(Array.from(new Set(flat.results.map((r) => r.scope))), ["project:alpha"], "without the ladder, only the asked scope answers");

  const up = await concepts.ask({ question: "how is work in flight held", scope: "project:alpha", ladder: true, k: 10 });
  assert.deepStrictEqual(up.comparedAgainst, ["project:alpha", "system"]);
  const scopes = new Set(up.results.map((r) => r.scope));
  assert.ok(scopes.has("system") && scopes.has("project:alpha"), "both scopes answer: " + JSON.stringify([...scopes]));
  assert.strictEqual(up.results[0].id, "run", "and the system concept that answers best is ranked first, in the same list");
  const descending = up.results.every((r, i, a) => i === 0 || a[i - 1].score >= r.score);
  assert.ok(descending, "one ranking, not two merged — scores descend across scope boundaries");
  assert.deepStrictEqual(concepts.ladderFor("system"), ["system"], "the system scope has nothing above it");
  ok("an ask inside a project gets that project's concepts and the system's in ONE ranked answer");

  // A REBUILD LOSES NOTHING — the registry is truth and this space is derived from it.
  // WHAT IS COMPARED IS FINDABILITY, NOT RANK ORDER AND NOT AN EXACT SCORE — and both of those were
  // measured, not assumed. A first pass asserted the ordered list and went red on two adjacent
  // swaps: near-tied scores re-sort when the record order in the file changes. A second pass
  // asserted the scores to six places and went red too, which is the more interesting measurement:
  // THE LOCAL QUANTIZED EMBEDDER IS NOT BIT-DETERMINISTIC ACROSS BATCH SIZES. Saving concepts one
  // at a time embeds batches of one or two; reindex() embeds all seven in one call, and the same
  // text comes back measurably different. MEASURED over four repeated rebuilds: the key set was
  // identical every round (20/20), and the drift was 0.008 after the first rebuild and then did not
  // move again — so it is a deterministic batch-size effect, not random noise, and the largest seen
  // on this fixture is 0.0136. The bound below is set to separate that from a real loss (a rebuild
  // producing genuinely different vectors moves scores by tenths), NOT tuned until it went green.
  const queries = [q, "how is work in flight held", "telemetry", "how does somebody get told their account is ready"];
  const scoresFor = async () => {
    const out = [];
    for (const query of queries) {
      const r = await concepts.ask({ question: query, k: 10 });
      out.push(Object.fromEntries(r.results.map((x) => [`${x.scope}|${x.id}|${x.via}`, x.score.toFixed(6)])));
    }
    return out;
  };
  const before2 = await scoresFor();

  vectors.drop(concepts.COLLECTION());
  assert.deepStrictEqual((await concepts.ask({ question: q, k: 5 })).results, [], "dropped is dropped — nothing is answering from memory");

  const rebuilt = await concepts.reindex();
  assert.strictEqual(rebuilt.concepts, set.length);
  assert.strictEqual(rebuilt.vectors, set.length + 1, "every body and every alias entry vector is back");

  const after2 = await scoresFor();
  for (let i = 0; i < queries.length; i++) {
    assert.deepStrictEqual(
      Object.keys(after2[i]).sort(),
      Object.keys(before2[i]).sort(),
      `"${queries[i]}" finds a different set of concepts after the rebuild`,
    );
    for (const key of Object.keys(before2[i])) {
      const drift = Math.abs(Number(after2[i][key]) - Number(before2[i][key]));
      assert.ok(drift < 0.05, `"${queries[i]}" moved ${key} by ${drift.toFixed(4)} — far past a batching difference, so these are not the same vectors`);
    }
  }
  ok("dropping the vector space and rebuilding from the registry loses nothing — the same concepts come back, within embedder noise");

  // And the lookup never depended on the space at all — which is why the claim is narrowed to search.
  vectors.drop(concepts.COLLECTION());
  assert.strictEqual(concepts.lookup({ id: "run", scope: "system" }).found, true);
  assert.strictEqual(concepts.relations({ id: "run", scope: "system" }).ok, true);
  ok("with no vector space at all, lookup and traversal still answer — they read the registry");

  await concepts.reindex();
}

console.log("a re-declared body stops answering, and a retired name keeps reaching");
{
  const stale = await concepts.ask({ question: "a short message confirming an account is ready", k: 3 });
  assert.strictEqual(stale.results[0].id, "welcome");

  assert.ok((await concepts.save({ id: "welcome", scope: "project:alpha", body: "Nothing to do with accounts: the gutter between two tab rails, measured at six pixels." })).ok);
  const inv = vectors.records(concepts.COLLECTION()).records.filter((r) => r.meta.concept === "welcome");
  assert.strictEqual(inv.length, 1, "the old body vector is replaced, not left beside the new one");
  assert.ok(/gutter/.test(inv[0].text));
  ok("a re-declared concept's old body leaves the space — it cannot keep answering");

  assert.ok((await concepts.save({ id: "greeting", scope: "project:alpha", body: "An older name for the same thing." })).ok);
  const merged = await concepts.merge({ from: "greeting", into: "welcome", scope: "project:alpha" });
  assert.ok(merged.ok, merged.why);
  assert.ok(merged.indexed.ok);

  const vecs = vectors.records(concepts.COLLECTION()).records;
  assert.strictEqual(vecs.filter((r) => r.meta.concept === "greeting").length, 0, "the retired concept leaves the space entirely");
  const alias = vecs.find((r) => r.meta.concept === "welcome" && r.meta.kind === "alias");
  assert.ok(alias && alias.text === "greeting", "the retired NAME is back as an alias entry vector on the survivor");
  ok("a merge takes the retired body out of the space and puts its name back in as a way in");
}

console.log("the named callers return what they returned — the list-valued where, pressed");
{
  // THE RISKIEST DECISION IN THE PLAN gets evidence instead of a code-reading: `where` is a shared
  // primitive the corpus search and the tool search already run through. The old predicate is three
  // lines, so it is written out HERE and run beside the live one over the same fixture — equivalence
  // demonstrated, not argued.
  const OLD = (r, where) => Object.entries(where).every(([key, val]) => r.meta && r.meta[key] === val);

  const FIX = SCRATCH[1];
  vectors.drop(FIX);
  const fixture = [
    { id: "f1", text: "The corpus chunker cuts on headings.", meta: { source: "a.md", kind: "chunk", n: 1 } },
    { id: "f2", text: "A second section of the same document.", meta: { source: "a.md", kind: "chunk", n: 2 } },
    { id: "f3", text: "Another document entirely.", meta: { source: "b.md", kind: "chunk", n: 3 } },
    { id: "f4", text: "A tool published on a server.", meta: { server: "systemlynx", kind: "tool" } },
    { id: "f5", text: "A tool on a different server.", meta: { server: "autobotshell", kind: "tool" } },
    { id: "f6", text: "A record whose meta has no source at all.", meta: { kind: "orphan" } },
    { id: "f7", text: "A record whose source is explicitly null.", meta: { source: null, kind: "chunk" } },
    { id: "f8", text: "A record whose meta value is itself a list.", meta: { source: ["a.md", "b.md"], kind: "chunk" } },
  ];
  await vectors.index(FIX, fixture);
  const all = vectors.records(FIX).records;
  assert.strictEqual(all.length, fixture.length);

  // Every STRING-valued shape, including the awkward ones: a key that is missing, a value that is
  // null, a number, two keys at once, and a record whose own meta value is an array.
  const cases = [
    { source: "a.md" },                  // the corpus search's shape (docs.cjs:629)
    { server: "systemlynx" },            // the tool search's shape (discovery.cjs:192)
    { source: "missing.md" },
    { source: "a.md", kind: "chunk" },
    { source: "a.md", kind: "tool" },
    { kind: "orphan" },
    { source: null },
    { n: 3 },
    { n: "3" },
  ];
  // NOTE WHAT IS NOT IN THAT LIST: `{ source: ["a.md","b.md"] }`. It is an ARRAY value, so it is the
  // added capability rather than a shape the old predicate handled — asserted below as a difference.
  // Record f8, whose own meta.source IS a list, is covered by case one: a string never equals it.

  for (const where of cases) {
    const expected = all.filter((r) => OLD(r, where)).map((r) => r.id).sort();
    const got = (await vectors.search(FIX, "a document", { k: 50, min: 0, where })).map((r) => r.id).sort();
    assert.deepStrictEqual(got, expected, `the live filter disagrees with the old one on ${JSON.stringify(where)}`);
  }
  ok("every string-valued where selects exactly what the old predicate selected — ten shapes, including null, numbers, a missing key and a list-valued meta");

  // And no `where` at all — the note search's shape (context.cjs:784) — returns the whole set.
  const none = (await vectors.search(FIX, "a document", { k: 50, min: 0 })).map((r) => r.id).sort();
  assert.deepStrictEqual(none, fixture.map((r) => r.id).sort());
  ok("a search with no where returns every record, which is the note search's shape and the one most callers use");

  // THE ONE INTENDED DIFFERENCE, stated as a difference: a list VALUE is a union where the old
  // predicate matched nothing. That is the whole of what changed.
  const union = (await vectors.search(FIX, "a document", { k: 50, min: 0, where: { kind: ["tool", "orphan"] } })).map((r) => r.id).sort();
  assert.deepStrictEqual(union, ["f4", "f5", "f6"]);
  assert.deepStrictEqual(all.filter((r) => OLD(r, { kind: ["tool", "orphan"] })).map((r) => r.id), [], "the old predicate matched nothing here — this is the added capability, not a changed one");
  ok("a list value is a union the old predicate could not express — the only behaviour that changed");

  // AND IT STILL FILTERS BEFORE IT SCORES, which is the property the whole plan rests on: a record
  // `where` excludes cannot occupy a rank slot, so k is spent on the narrowed set.
  const k1 = await vectors.search(FIX, "a tool published on a server", { k: 1, min: 0 });
  assert.strictEqual(k1[0].id, "f4", "globally the best match for this query is the tool record");
  const k1Narrowed = await vectors.search(FIX, "a tool published on a server", { k: 1, min: 0, where: { source: "a.md" } });
  assert.ok(["f1", "f2"].includes(k1Narrowed[0].id), "narrowed, the one slot goes to the best of the NARROWED set, not to nothing");
  ok("the filter runs ahead of the ranking — k is spent on the narrowed set, never consumed by excluded records");

  vectors.drop(FIX);
}

console.log("the concepts verb — exercised through the REAL MCP handler, not the module");
{
  // THROUGH THE DOOR. The refusal wording, the ladder, and what an unscoped ask is compared against
  // all live in the handler — a test calling the module directly would pass on the day any of them
  // broke. Identity: slot `smoketest`, project `alpha`, so the ladder is system + alpha + smoketest.
  const tools = ctx.serverFor({ slot: "smoketest", projectCode: "alpha" }).instance._registeredTools;
  const concepts_ = (args) => tools.concepts.handler(args, {});
  const said = (r) => (r.content || []).map((c) => c.text).join("");

  fs.writeFileSync(concepts.FILE(), JSON.stringify({ concepts: [] }));
  for (const c of SCRATCH) vectors.drop(c);

  const fixture = [
    { id: "run", scope: "system", label: "Run", body: "Work in flight, held by a worklist until every item is done or it is abandoned with an account.", why: "so a task outlives the sentence that started it", from: ["RFC-073"] },
    { id: "lane", scope: "project:alpha", label: "Lane", body: "A branch a subagent works on, brought back in by whoever sent it out.", aliases: ["worktree"], relations: [{ verb: "held-by", to: "concept:system:run", relationship: "a lane's work is a run" }] },
    { id: "hunch", scope: "agent:smoketest", body: "A thing this slot believes and has not checked." },
    // IN ANOTHER PROJECT — off this session's ladder entirely, and deliberately the BEST answer to
    // the question below. Unasked it must not appear; asked by name it must.
    { id: "lane", scope: "project:beta", body: "A branch a subagent works on, which is brought back in by whoever sent it out, and is the unit of isolated parallel work." },
  ];
  for (const rec of fixture) assert.ok((await concepts.save(rec)).ok);

  // `id` — a definite yes.
  const yes = said(await concepts_({ id: "run", scope: "system" }));
  assert.ok(/^EXISTS/.test(yes), yes);
  assert.ok(/concept:system:run/.test(yes) && /WHY: so a task outlives/.test(yes) && /decided in: RFC-073/.test(yes));
  ok("asked by id, the verb answers EXISTS and hands back the whole record");

  // `id` — a definite NO that says what nearly matched, in words, with no score.
  const no = said(await concepts_({ id: "runs", scope: "system" }));
  assert.ok(/DOES NOT EXIST/.test(no), no);
  assert.ok(/Nearest existing concepts/.test(no) && /concept:system:run/.test(no));
  assert.ok(/definite answer, not an empty search result/.test(no));
  assert.ok(!/0\.\d/.test(no), "a refusal shows no score: " + no);
  ok("asked by an id that does not exist, the verb REFUSES by name and says what nearly matched");

  // An alias reaches the lookup and the verb says so.
  const viaAlias = said(await concepts_({ id: "worktree", scope: "project:alpha" }));
  assert.ok(/EXISTS — "worktree" is an alias of lane/.test(viaAlias), viaAlias);
  ok("an alias answers the existence question and the verb names which concept it is an alias of");

  // `scope` alone — the complete set with edge counts.
  const listed = said(await concepts_({ scope: "project:alpha" }));
  assert.ok(/1 concept\(s\) in project:alpha — the complete set, not a sample/.test(listed), listed);
  assert.ok(/lane — Lane {2}\[1 out, 0 in, aka worktree\]/.test(listed), listed);
  assert.ok(/holds no concepts yet/.test(said(await concepts_({ scope: "project:nobody" }))));
  ok("asked for a scope, the verb lists it complete — and an empty scope says so rather than erroring");

  // `ref` — the address, with BOTH directions.
  const at = said(await concepts_({ ref: "concept:system:run" }));
  assert.ok(/IN:\n {2}concept:project:alpha:lane held-by → here — a lane's work is a run/.test(at), at);
  assert.ok(/OUT: nothing/.test(at), at);
  const far = said(await concepts_({ ref: "concept:lane", scope: "project:alpha" }));
  assert.ok(/OUT:\n {2}held-by → concept:system:run/.test(far), far);
  ok("asked by address, the verb reads every relation into and out of the concept");

  assert.ok(/is not a concept address/.test(said(await concepts_({ ref: "lane" }))));
  ok("a malformed address is refused in words, with the two spellings named");

  // THE LADDER IS POSITIONAL. An unscoped question reads system + this project + this slot, and the
  // better-answering concept in ANOTHER project is not in the comparison at all.
  const q = "a branch a subagent works on, brought back in by whoever sent it out";
  const unscoped = said(await concepts_({ question: q, limit: 10 }));
  assert.ok(/compared against system, project:alpha, agent:smoketest/.test(unscoped), unscoped);
  assert.ok(/concept:project:alpha:lane/.test(unscoped));
  assert.ok(!/project:beta/.test(unscoped), "another project's concept must not arrive unasked: " + unscoped);
  ok("an unscoped question is compared against the asker's own ladder — system, its project, its slot");

  // ASKED BY NAME, YOU REACH ANYTHING. project:beta is off the ladder and is still answerable, which
  // is the sibling-hop rule — and it is why the `allowed` guard list() applies is absent here.
  const sibling = said(await concepts_({ question: q, scope: "project:beta", limit: 5 }));
  assert.ok(/concept:project:beta:lane/.test(sibling), sibling);
  assert.ok(/compared against project:beta/.test(sibling));
  ok("a scope-qualified question reaches a scope off this session's ladder — unasked you see yours, asked by name you reach anything");

  // `ladder` widens a project ask to take the system in, in ONE ranking.
  const widened = said(await concepts_({ question: "how is work in flight held", scope: "project:alpha", ladder: true, limit: 5 }));
  assert.ok(/compared against project:alpha, system/.test(widened), widened);
  assert.ok(/concept:system:run/.test(widened) && /concept:project:alpha:lane/.test(widened), widened);
  ok("ladder widens a project question to the system's concepts in the same ranking");

  // Each answer carries its age, and an unanswerable question says so as a finding.
  assert.ok(/\[0\.\d\d, today\]/.test(unscoped), "each answer carries a score and an age: " + unscoped);
  const nothing = said(await concepts_({ question: "the thermal expansion coefficient of borosilicate glass", scope: "agent:smoketest" }));
  assert.ok(/Nothing is filed on it yet — which is a finding, not a failed search/.test(nothing), nothing);
  ok("every answer carries its age, and a question nothing answers is reported as a finding");

  const empty = await concepts_({});
  assert.ok(empty.isError && /Send one of: `id`/.test(said(empty)));
  ok("called with nothing, the verb says which five shapes it takes");

  // AND IT IS ON THE TOOL LIST — a door nothing advertises reaches nobody.
  assert.ok(ctx.TOOL_NAMES.includes("mcp__context__concepts"), "the verb must be on TOOL_NAMES or no session is given it");
  ok("the verb is named on TOOL_NAMES, so a session is actually handed it");
}

console.log("the dial log — append-only, and two agents cannot lose each other's line");
{
  const tools = ctx.serverFor({ slot: "smoketest", projectCode: "alpha" }).instance._registeredTools;
  const concepts_ = (args) => tools.concepts.handler(args, {});
  const said = (r) => (r.content || []).map((c) => c.text).join("");

  try { fs.rmSync(concepts.USAGE()); } catch {}
  assert.deepStrictEqual(concepts.dials(), [], "no file is no dials, not an error");

  // EVERY REACH, AND WHICH KIND IT WAS. A lookup, a search hit and a traversal are three kinds of
  // dial and the record says which.
  await concepts_({ id: "run", scope: "system" });
  await concepts_({ ref: "concept:system:run" });
  await concepts_({ question: "how is work in flight held", scope: "project:alpha", ladder: true, limit: 5 });

  const log = concepts.dials();
  assert.ok(log.length >= 3, JSON.stringify(log));
  assert.deepStrictEqual(Array.from(new Set(log.map((d) => d.how))).sort(), ["lookup", "search", "traverse"]);
  assert.ok(log.every((d) => d.by === "smoketest"), "every line names the session that made it");
  assert.ok(log.every((d) => typeof d.ts === "number" && d.ts > 0));
  assert.deepStrictEqual(concepts.dials({ id: "run", scope: "system" }).length, log.filter((d) => d.id === "run" && d.scope === "system").length);
  ok("a lookup, a search hit and a traversal each land in the record, naming the session and the kind of reach");

  // A MISS IS NOT A DIAL. There is no concept to have reached for.
  const beforeMiss = concepts.dials().length;
  await concepts_({ id: "no-such-thing", scope: "system" });
  assert.strictEqual(concepts.dials().length, beforeMiss, "a refusal reaches no concept, so it logs none");
  ok("a refusal logs nothing — a dial is a reach for a concept that exists");

  // `by` IS NEVER THE MODEL'S. The schema has no such parameter, so there is nothing to send.
  assert.ok(!("by" in tools.concepts.inputSchema.shape), "the verb must not accept `by` — it is stamped from identity");
  ok("the verb takes no `by` parameter at all — the session's identity is the only source");

  // THE CONCURRENCY CASE, WITH TWO IDENTITIES AND TWO REAL PROCESSES. This is where the append-only
  // decision is honoured or lost: read-modify-write on one file loses the slower writer, and the
  // loss is worst for the busiest records. Two identities rather than N, because one identity
  // would assert the column is POPULATED rather than that it DISCRIMINATES.
  try { fs.rmSync(concepts.USAGE()); } catch {}
  const EACH = 200;
  const child = `
    const c = require(${JSON.stringify(path.resolve("electron/agents/concepts.cjs"))});
    // node -e leaves no script path in argv, so the argument is argv[1] and not argv[2].\n    const by = process.argv[process.argv.length - 1];
    for (let i = 0; i < ${EACH}; i++) {
      const r = c.logDial({ id: "run", scope: "system", how: "lookup", by });
      if (!r.ok) { console.error(r.why); process.exit(1); }
    }
  `;
  const spawn = (by) =>
    new Promise((res, rej) => {
      require("node:child_process").execFile(
        process.execPath,
        ["-e", child, by],
        { env: { ...process.env, AUTOBOT_CONTEXT_DIR: tmp } },
        (err) => (err ? rej(err) : res()),
      );
    });
  await Promise.all([spawn("agent-one"), spawn("agent-two")]);

  const both = concepts.dials();
  assert.strictEqual(both.length, EACH * 2, `every line must survive — got ${both.length} of ${EACH * 2}`);
  assert.strictEqual(both.filter((d) => d.by === "agent-one").length, EACH);
  assert.strictEqual(both.filter((d) => d.by === "agent-two").length, EACH);
  // And every line is whole — an interleaved write would leave unparseable JSON, which `dials`
  // skips, so the count above is only honest because nothing was skipped.
  const lines = fs.readFileSync(concepts.USAGE(), "utf8").split("\n").filter((l) => l.trim());
  assert.strictEqual(lines.length, EACH * 2, "no line was torn by the other writer");
  for (const l of lines) JSON.parse(l);
  ok(`two sessions writing ${EACH} dials each at the same moment: all ${EACH * 2} lines present, whole, and correctly attributed`);

  try { fs.rmSync(concepts.USAGE()); } catch {}
}

console.log("the converging reading — bodies against bodies, with aliases excluded");
{
  const tools = ctx.serverFor({ slot: "smoketest", projectCode: "alpha" }).instance._registeredTools;
  const concepts_ = (args) => tools.concepts.handler(args, {});
  const said = (r) => (r.content || []).map((c) => c.text).join("");

  fs.writeFileSync(concepts.FILE(), JSON.stringify({ concepts: [] }));
  for (const c of SCRATCH) vectors.drop(c);

  const TWIN = "A lane is a branch a subagent works on, brought back in by whoever sent it out.";
  for (const rec of [
    { id: "lane", scope: "project:alpha", body: TWIN },
    // THE SAME THING WRITTEN TWICE, which is what this reading exists to find.
    { id: "worktree-branch", scope: "project:alpha", body: "A lane is a branch that a subagent works on, and it is brought back in by whoever sent it out." },
    { id: "divider", scope: "project:alpha", body: "The gutter between two tab rails, measured at six pixels." },
    // AN ALIAS WRITTEN TO SIT ON TOP OF ANOTHER CONCEPT'S BODY. Its vector is near-identical to
    // lane's, so if aliases were in the reading this would read as a convergence — and it is one
    // concept and a name, not two concepts.
    { id: "unrelated", scope: "system", body: "Something else entirely: the order in which bundles are swapped.", aliases: [TWIN] },
  ])
    assert.ok((await concepts.save(rec)).ok);

  const read = concepts.converging({ scope: "project:alpha" });
  assert.ok(read.ok);
  assert.strictEqual(read.compared, 3, "three concept bodies in that scope — aliases are not compared");
  assert.strictEqual(read.count, 1, JSON.stringify(read.pairs));
  const pair = read.pairs[0];
  assert.deepStrictEqual([pair.a.id, pair.b.id].sort(), ["lane", "worktree-branch"]);
  assert.ok(pair.score >= 0.8 && pair.score <= 1.0);
  assert.strictEqual(pair.crossScope, false);
  ok("a concept written twice is found by asking — the pair comes back with its score");

  // THE ALIAS IS NEVER A CONCEPT TO THE INSTRUMENT, even sitting on another concept's body.
  const everywhere = concepts.converging({ scopes: ["project:alpha", "system"] });
  const touchesUnrelated = everywhere.pairs.filter((pr) => pr.a.id === "unrelated" || pr.b.id === "unrelated");
  assert.deepStrictEqual(touchesUnrelated, [], "an alias copied from another concept's body must not read as a convergence: " + JSON.stringify(everywhere.pairs));
  assert.strictEqual(everywhere.compared, 4, "four bodies across both scopes — the alias vector is not one of them");
  ok("an alias written on top of another concept's body is never counted as a concept by the reading");

  // Cross-scope pairs are flagged and not interpreted.
  assert.ok((await concepts.save({ id: "lane", scope: "system", body: TWIN })).ok);
  const crossed = concepts.converging({ scopes: ["project:alpha", "system"] });
  const across = crossed.pairs.filter((pr) => pr.crossScope);
  assert.ok(across.length >= 1, JSON.stringify(crossed.pairs));
  ok("a pair that spans two scopes is flagged as crossing them, and the reading does not decide what it means");

  // Through the door.
  const text = said(await concepts_({ converging: true, scope: "project:alpha" }));
  assert.ok(/3 concept bodies compared in project:alpha, at 0\.8 — 1 converging pair/.test(text), text);
  assert.ok(/concept:project:alpha:lane ≈ concept:project:alpha:worktree-branch|concept:project:alpha:worktree-branch ≈ concept:project:alpha:lane/.test(text), text);
  assert.ok(/does not decide which/.test(text));
  const quiet = said(await concepts_({ converging: true, scope: "agent:smoketest" }));
  assert.ok(/no pair has drifted that close/.test(quiet) && /Aliases are excluded/.test(quiet), quiet);
  ok("asked through the verb, the reading names what it compared, at what threshold, and says when nothing converged");
}

// The scratch collection is itself a write into ~/.autobot/vectors, so it goes before the hash —
// the same drop-before-and-after shape tests/context.js uses for its smoketest collections.
for (const c of SCRATCH) vectors.drop(c);
vectors.stop();

const after = liveStore();

// THE DELTA, BY RECORD — arrived, changed in place, or vanished. All three are ways a pin can fail,
// and a hash reports the union of them as one opaque difference.
const moved = [];
for (const [k, h] of after.records) if (before.records.get(k) !== h) moved.push(k);
for (const k of before.records.keys()) if (!after.records.has(k)) moved.push(k);

// MINE, OR SOMEBODY ELSE AT WORK. A record this suite wrote is in the tmp store by definition, so
// the intersection IS the leak and the remainder is a peer saving a memory while the gate ran.
const mine = pinnedIds(tmp);
const leaked = moved.filter((k) => mine.has(k)).sort();
const foreign = moved.filter((k) => !mine.has(k)).sort();

// A FILE APPEARING IS JUDGED THE SAME WAY. Only names this suite could have produced are its own —
// another agent's scratch collection landing in ~/.autobot/vectors mid-run is not this suite's leak,
// and the old listing compare could not tell those apart either.
const couldBeMine = (n) => SCRATCH.includes(n.replace(/\.json$/, "")) || /smoketest/.test(n);
const arrived = [];
for (const d of Object.keys(after.dirs)) for (const n of after.dirs[d]) if (!before.dirs[d].includes(n)) arrived.push({ d, n });
const myFiles = arrived.filter((f) => couldBeMine(f.n)).map((f) => path.join(f.d, f.n)).sort();

assert.deepStrictEqual(leaked, [], `THIS SUITE WROTE INTO HIS CONCEPT STORE — the pins did not hold: ${leaked.join(", ")}`);
assert.deepStrictEqual(myFiles, [], `THIS SUITE LEFT A FILE IN HIS STORE: ${myFiles.join(", ")}`);
ok("NOTHING THIS SUITE WROTE REACHED HIS STORE — every record it created is in the pinned store and in no other, and it left no file behind");

// SAID OUT LOUD RATHER THAN SWALLOWED. A silent filter is how a guard stops being evidence: the next
// reader needs to see that the store DID move and why that was not this suite's doing.
if (foreign.length || arrived.length) {
  const who = [...new Set(foreign.map((k) => after.by.get(k) || "-"))].join(", ");
  console.log(
    `      (his store moved under the suite while it ran — ${foreign.length} record(s)` +
      `${who ? ` by ${who}` : ""}${arrived.length ? ` and ${arrived.length} new file(s)` : ""}, none of them this suite's: ` +
      `${foreign.slice(0, 4).join(" · ") || "—"}${foreign.length > 4 ? " · …" : ""})`
  );
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nconcepts: ${n} checks passed`);
