// smoke:concepts — RFC-091 slice 1. The record, the durable registry, exact lookup, enumeration,
// re-declaration, merge, the one address resolver, and edges read from both ends.
//
// Everything runs against a temp directory through AUTOBOT_CONTEXT_DIR, and the suite HASHES
// ~/.autobot before and after to prove it: three silent writers into his live store were found that
// way, and a test that merely intends not to touch it has demonstrated nothing.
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

const liveHash = () => {
  const root = path.join(os.homedir(), ".autobot");
  const files = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory() && depth > 0) walk(abs, depth - 1);
      else if (e.isFile()) {
        try { files.push(abs + ":" + crypto.createHash("md5").update(fs.readFileSync(abs)).digest("hex")); } catch {}
      }
    }
  };
  walk(root, 2);
  return crypto.createHash("md5").update(files.sort().join("\n")).digest("hex");
};

const before = liveHash();

const concepts = require("../electron/agents/concepts.cjs");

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

  const saved = declare();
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
  assert.ok(concepts.save({ id: "client", scope: "system", body: "The asking side of any call." }).ok);
  assert.ok(concepts.save({ id: "clientele", scope: "system", body: "Who a service answers to." }).ok);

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
  const again = declare({ body: "Loads a service by name. Rewritten.", label: "The Client" });
  assert.ok(again.ok && again.updated);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 1);
  const hit = concepts.lookup({ id: "client", scope: "project:systemlynx" });
  assert.strictEqual(hit.concept.body, "Loads a service by name. Rewritten.");
  assert.strictEqual(hit.concept.label, "The Client");
  ok("saving the same id and scope replaces the record — one row, not two");
}

console.log("a merged name still reaches the survivor");
{
  assert.ok(concepts.save({ id: "service-client", scope: "project:systemlynx", body: "An older name for the same thing." }).ok);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 2);

  const merged = concepts.merge({ from: "service-client", into: "client", scope: "project:systemlynx" });
  assert.ok(merged.ok, merged.why);
  assert.strictEqual(concepts.enumerate({ scope: "project:systemlynx" }).count, 1, "the retired record is gone");

  const viaOldName = concepts.lookup({ id: "service-client", scope: "project:systemlynx" });
  assert.strictEqual(viaOldName.found, true);
  assert.strictEqual(viaOldName.via, "alias");
  assert.strictEqual(viaOldName.concept.id, "client");
  ok("the retired name lands on the survivor's alias list and still reaches it");

  // A plain re-declaration that forgets to repeat the alias must not retire a name somebody can
  // still search for — history is carried, not re-supplied.
  assert.ok(declare({ body: "Rewritten again, with no aliases given." }).ok);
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
    concepts.save({
      id: "service",
      scope: "project:systemlynx",
      body: "What a client loads — modules and the events they emit.",
      relations: [{ verb: "loaded-by", to: "concept:client", relationship: "a client loads a service by name" }],
      uses: [{ ref: "concept:system:run", relationship: "every call happens inside one" }],
    }).ok,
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
  assert.deepStrictEqual(far.in[0].from, { id: "service", scope: "project:systemlynx" });
  ok("standing at the target, the edge reads back — and it is stored on the source alone");

  // A CROSS-SCOPE edge answers from the other side of the ladder through the same scan. The far
  // concept has to EXIST to be stood at — an edge pointing at nothing is a dangling pointer, which
  // is the pointer checker's business (RFC-093) and not this door's.
  assert.ok(concepts.save({ id: "run", scope: "system", body: "Work in flight, held by a worklist." }).ok);
  const crossed = concepts.relations({ id: "run", scope: "system" });
  assert.strictEqual(crossed.in.length, 1);
  assert.deepStrictEqual(crossed.in[0].from, { id: "service", scope: "project:systemlynx" });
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
  assert.ok(!concepts.save({ id: "x", scope: "system" }).ok, "no body");
  assert.ok(/body is required/.test(concepts.save({ id: "x", scope: "system" }).why));
  assert.ok(!concepts.save({ id: "has space", scope: "system", body: "b" }).ok, "ids are plain identifiers");
  assert.ok(!concepts.save({ id: "x", scope: "project", body: "b" }).ok, "a bare project is not a scope");
  assert.ok(!concepts.lookup({ id: "x", scope: "whatever" }).found);
  assert.ok(/scope must be/.test(concepts.lookup({ id: "x", scope: "whatever" }).why));
  ok("a malformed id, scope or body is refused by name rather than written");

  const self = concepts.save({ id: "loop", scope: "system", body: "b", aliases: ["loop", "cycle"] });
  assert.deepStrictEqual(self.concept.aliases, ["cycle"]);
  ok("a concept cannot alias its own id — a self-alias is a path that could never be taken");

  assert.ok(!concepts.merge({ from: "client", into: "client", scope: "project:systemlynx" }).ok);
  assert.ok(!concepts.merge({ from: "ghost", into: "client", scope: "project:systemlynx" }).ok);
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
  assert.throws(() => concepts.save({ id: "whatever", scope: "system", body: "b" }), /refusing to write over it/);
  assert.strictEqual(fs.readFileSync(file, "utf8"), "{ this is not json", "the broken file is not replaced");
  const aside = fs.readdirSync(tmp).filter((f) => f.includes(".unreadable-"));
  assert.strictEqual(aside.length, 1, "the bytes nobody could parse are copied aside first");
  assert.strictEqual(fs.readFileSync(path.join(tmp, aside[0]), "utf8"), "{ this is not json");
  ok("a write onto an unreadable store REFUSES and copies the bytes aside — it never replaces them");

  assert.throws(() => concepts.merge({ from: "a", into: "b", scope: "system" }), /refusing to write over it/);
  ok("merge refuses on the same condition — every writer reads through the throwing door");

  fs.writeFileSync(file, JSON.stringify({ notConcepts: [] }));
  assert.throws(() => concepts.save({ id: "whatever", scope: "system", body: "b" }), /no concepts array/);
  ok("a parseable file of the wrong shape is refused too, not read as an empty set");

  fs.writeFileSync(file, good);
  assert.strictEqual(concepts.read().length, rowsBefore, "and the repaired store is all back");
  ok("repairing the file restores every record — the registry is a file, not a cache");

  fs.rmSync(file);
  assert.deepStrictEqual(concepts.read(), [], "genuinely absent is genuinely empty");
  assert.ok(concepts.save({ id: "first", scope: "system", body: "A first run has no file." }).ok);
  ok("an absent store is an empty store and a first write creates it — ENOENT is not a fault");
}

const after = liveHash();
assert.strictEqual(after, before, "THIS SUITE WROTE INTO ~/.autobot — the env pin did not hold");
ok("~/.autobot is byte-identical before and after — his live store was never touched");

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nconcepts: ${n} checks passed`);
