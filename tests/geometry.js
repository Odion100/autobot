// smoke:geometry — RFC-094 slice 1. The concept space read as FINDINGS: duplicate-suspect,
// declared-distinct, cross-scope-convergence, and the shared-name reading G-110 asked for.
//
// THE FIXTURES ARE REAL AND NOT PLANTED. SystemLynx's `docs/ONTOLOGY.md` declares four
// deliberately-close pairs (RFC-096 §7), each carrying an explicit relation that says the closeness
// is intended, and those four between them exercise more of this instrument than anything invented
// here would: `node-client` / `browser-client` is the base case, `server-module` / `client-module`
// is the hardest one (bodies near-identical BY DESIGN, which is what bounds how high DUPLICATE_AT
// can usefully sit), and `client` / `http-client` tests the opposite direction — a shared stem over
// two unrelated jobs must NOT converge at any threshold, because the space reads bodies and never
// names. They are read through the real stanza reader rather than copied in, so this suite cannot
// quietly drift from the ontology it claims to be reading.
//
// Everything runs against a temp directory through AUTOBOT_CONTEXT_DIR and a scratch vector
// collection, and the suite PROVES the pins held rather than intending it.
import assert from "node:assert";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

// THE PIN GOES ON BEFORE THE REQUIRE — the shape tests/concepts.js established.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-geometry-"));
process.env.AUTOBOT_CONTEXT_DIR = tmp;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-geometry-smoketest";

const liveSnapshot = () => {
  const home = path.join(os.homedir(), ".autobot");
  const watched = [path.join(home, "context", "concepts.json"), path.join(home, "vectors", "ctx-concepts.json")];
  const parts = [];
  for (const f of watched) {
    try { parts.push(f + ":" + crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex")); }
    catch { parts.push(f + ":absent"); }
  }
  for (const d of [path.join(home, "context"), path.join(home, "vectors")]) {
    let names = [];
    try { names = fs.readdirSync(d).sort(); } catch {}
    parts.push(d + "/[" + names.join(",") + "]");
  }
  return parts.join("\n");
};

const concepts = require("../electron/agents/concepts.cjs");
const geometry = require("../electron/agents/geometry.cjs");
const vectors = require("../electron/apps/vectors.cjs");

const SCRATCH = [concepts.COLLECTION()];
for (const c of SCRATCH) vectors.drop(c);
const before = liveSnapshot();

let n = 0;
const ok = (what) => { n += 1; console.log(`  ok  ${what}`); };

const ONTOLOGY = "/Users/odionedwards/Systemly/SystemLynx/docs/ONTOLOGY.md";
const find = (res, kind, a, b) =>
  res.findings.find(
    (f) => f.kind === kind && f.concepts.some((c) => c.id === a) && f.concepts.some((c) => c.id === b),
  );
const anyPair = (res, a, b) => res.findings.find((f) => f.concepts.some((c) => c.id === a) && f.concepts.some((c) => c.id === b));

async function main() {
  // ── the real reference ontology, through the real stanza reader ─────────────────────────────
  //
  // Registering it here is what makes the §7 pairs REAL fixtures. Their live registration in his own
  // store is blocked on a shell restart that is not mine; the BODIES are what the space is made of,
  // and those are authored on disk, so the geometry is measurable today.
  assert.ok(fs.existsSync(ONTOLOGY), `the reference ontology is missing at ${ONTOLOGY} — this suite reads it rather than copying it`);
  const stanza = await concepts.stanzaOf(fs.readFileSync(ONTOLOGY, "utf8"), { home: "fixture:ontology" });
  assert.strictEqual(stanza.scope, "project:systemlynx", `the stanza's scope — got ${stanza.scope}`);
  assert.ok(stanza.concepts.length >= 20, `the stanza read ${stanza.concepts.length} concepts — a split opener would make this 3`);
  const wrote = await concepts.replaceFrom("fixture:ontology", stanza.concepts);
  assert.ok(wrote.ok && wrote.wrote.length === stanza.concepts.length, JSON.stringify(wrote).slice(0, 200));
  ok(`the reference ontology registered from its own markup — ${stanza.concepts.length} concepts at project:systemlynx, every opener parsed`);

  // A PLANTED pair in a scope of its own: two bodies saying the same thing, with no edge between
  // them. This is the positive control the real ontology deliberately does not contain.
  await concepts.save({
    id: "retry-budget",
    scope: "agent:geometrytest",
    label: "retry budget",
    body: "A caller gets a fixed number of attempts against a failing door before it stops asking, so a dead service is not hammered by every client at once.",
  });
  await concepts.save({
    id: "attempt-allowance",
    scope: "agent:geometrytest",
    label: "attempt allowance",
    body: "A caller is allowed a fixed count of tries against a door that is failing before it gives up, so one dead service is not hammered by all its clients together.",
  });
  // And a pair sharing a HEAD with genuinely unlike bodies and no edge — the G-110 case, planted so
  // the reading is proven on a case nobody can argue was declared.
  await concepts.save({
    id: "audit-log",
    scope: "agent:geometrytest",
    label: "audit log",
    body: "An append-only record of who did what, kept so an action can be attributed long after the session that performed it has gone.",
  });
  await concepts.save({
    id: "usage-log",
    scope: "agent:geometrytest",
    label: "usage log",
    body: "Counts of how often each stored thing was read, used to decide what has gone quiet enough to retire.",
  });
  // AND THE SAME CLOSENESS WITH AN EDGE ON IT. At the measured line the reference ontology's own top
  // pair sits below the convergence threshold, so the downgrade has to be proven on the CONVERGENCE
  // path here or it is only ever exercised by the name reading. Two bodies as close as the twins
  // above, held apart by an author who said what the distinction is.
  await concepts.save({
    id: "cooldown-window",
    scope: "agent:geometrytest",
    label: "cooldown window",
    body: "A caller waits a growing interval between attempts against a failing door, so a service recovering under load is not knocked over again by the retry storm.",
  });
  await concepts.save({
    id: "backoff-interval",
    scope: "agent:geometrytest",
    label: "backoff interval",
    body: "A caller pauses for a lengthening period between tries against a door that is failing, so a service coming back under load is not knocked down again by the retries themselves.",
    relations: [
      {
        verb: "mirrors",
        to: "concept:agent:geometrytest:cooldown-window",
        relationship: "the window is what the caller waits; the interval is how that wait grows — changing one is not changing the other",
      },
    ],
  });
  ok("a planted twin pair and a planted head-sharing pair, both undeclared, plus a declared twin pair, in a scope of their own");

  // ── c-an-undeclared-close-pair-is-a-duplicate-suspect ───────────────────────────────────────
  const planted = geometry.findings({ scope: "agent:geometrytest" });
  assert.ok(planted.ok, JSON.stringify(planted).slice(0, 200));
  const dup = find(planted, "duplicate-suspect", "retry-budget", "attempt-allowance");
  assert.ok(dup, `no duplicate-suspect for the planted twins — got ${JSON.stringify(planted.counts)}`);
  assert.strictEqual(dup.scope, "agent:geometrytest");
  assert.ok(dup.score >= geometry.DUPLICATE_AT, `scored ${dup.score}, under the ${geometry.DUPLICATE_AT} line`);
  ok(`two bodies saying one thing with no edge between them come back as a duplicate suspect at ${dup.score.toFixed(3)}`);

  // ── c-a-declared-relation-reads-declared-distinct, on the CONVERGENCE path ──────────────────
  //
  // The same closeness, with an edge. A red here means the downgrade is not being applied; a red on
  // the check above means detection is failing outright. Opposite failures, different code — which is
  // why the plan keeps them as two claims rather than one about classification.
  const held = find(planted, "declared-distinct", "cooldown-window", "backoff-interval");
  assert.ok(held, `the declared twins read ${JSON.stringify(anyPair(planted, "cooldown-window", "backoff-interval"))}`);
  assert.ok(held.score >= geometry.DUPLICATE_AT, `they have to CONVERGE for this to be the downgrade — scored ${held.score}`);
  assert.strictEqual(held.declared.verb, "mirrors");
  assert.ok(/changing one is not changing the other/.test(String(held.declared.relationship)));
  assert.ok(!find(planted, "duplicate-suspect", "cooldown-window", "backoff-interval"), "a declared pair must not ALSO arrive as a duplicate to fix");
  ok(`two bodies just as close, with an edge saying why both are there, read declared-distinct at ${held.score.toFixed(3)} — reported, never flagged`);

  // ── c-findings-are-named-not-ranked ─────────────────────────────────────────────────────────
  //
  // Asserted over EVERY finding rather than the first one, because the shape is the claim: a build
  // that names the first and ranks the rest satisfies a spot check.
  for (const f of planted.findings) {
    assert.ok(typeof f.kind === "string" && f.kind, `a finding with no kind: ${JSON.stringify(f)}`);
    assert.ok(Array.isArray(f.scopes) && f.scopes.length >= 1 && f.scopes.every((s) => concepts.isScope(s)), `a finding whose scopes cannot be read: ${JSON.stringify(f)}`);
    assert.strictEqual(f.concepts.length, 2);
    for (const c of f.concepts) {
      assert.ok(concepts.isId(c.id) && concepts.isScope(c.scope), `a finding end with no address: ${JSON.stringify(c)}`);
      assert.ok(typeof c.label === "string" && c.label, `a finding end with no label: ${JSON.stringify(c)}`);
    }
  }
  assert.ok(planted.counts && typeof planted.counts === "object", "the answer counts its findings by kind");
  assert.strictEqual(planted.thresholds.duplicateAt, geometry.DUPLICATE_AT, "the answer reports the line that produced it");
  ok(`all ${planted.findings.length} findings carry kind, both addressed ends with labels, and their scope — and the answer reports its own threshold`);

  // ── G-110 · c-a-shared-name-is-reported ─────────────────────────────────────────────────────
  const names = find(planted, "name-collision", "audit-log", "usage-log");
  assert.ok(names, `no name-collision for audit-log / usage-log — got ${JSON.stringify(planted.counts)}`);
  assert.strictEqual(names.head, "log");
  assert.strictEqual(names.by, "name");
  assert.ok(!("score" in names), "a name collision carries no convergence score, because the bodies did not converge");
  // THE OTHER HALF, AND IT IS WHAT MAKES THIS A SEPARATE DEFECT: the pair is reported ONCE, under
  // the reading that describes what is actually wrong with it. The planted twins share no head, so
  // the inverse case is the one to assert — a converging pair never also arrives as a collision.
  assert.ok(!find(planted, "name-collision", "retry-budget", "attempt-allowance"), "a converging pair must not also be reported as a name collision");
  ok("two concepts sharing a head with genuinely unlike bodies are reported as a name collision — the defect the convergence reading cannot see");

  // ── c-a-declared-relation-reads-declared-distinct ───────────────────────────────────────────
  const sl = geometry.findings({ scope: "project:systemlynx" });
  assert.ok(sl.ok, JSON.stringify(sl).slice(0, 200));
  console.log(`       project:systemlynx — ${sl.compared} bodies compared, ${sl.count} findings: ${JSON.stringify(sl.counts)}`);
  for (const f of sl.findings)
    console.log(`         ${f.kind.padEnd(24)} ${f.concepts.map((c) => c.id).join(" ≈ ")}${f.score ? " @" + f.score.toFixed(3) : ""}${f.declared ? "  [" + f.declared.verb + "]" : ""}`);

  const mirror = anyPair(sl, "node-client", "browser-client");
  assert.ok(mirror, "the mirror pair produced no finding at all");
  assert.strictEqual(mirror.kind, "declared-distinct", `the mirror pair read ${mirror.kind} — the downgrade is not being applied`);
  assert.ok(mirror.declared && mirror.declared.verb === "mirrors", `the edge that downgraded it: ${JSON.stringify(mirror.declared)}`);
  assert.ok(/a fix in one is not a fix/.test(String(mirror.declared.relationship)), `the edge carries its substance: ${mirror.declared.relationship}`);
  ok(`the mirror pair reads declared-distinct, carrying the author's own sentence — "${String(mirror.declared.relationship).slice(0, 48)}…"`);

  // THE CEILING. server-module / client-module are near-identical by design and correctly two
  // concepts — so whatever they score bounds how high DUPLICATE_AT can usefully sit, and they must
  // never read as a duplicate to fix.
  const ceiling = anyPair(sl, "server-module", "client-module");
  if (ceiling) {
    assert.notStrictEqual(ceiling.kind, "duplicate-suspect", "the hardest declared pair read as a duplicate to fix");
    console.log(`       the ceiling pair: ${ceiling.kind}${ceiling.score ? " @" + ceiling.score.toFixed(3) : " (below the line)"}`);
  }
  ok(`the hardest declared pair never reads as a duplicate to fix — ${ceiling ? ceiling.kind : "it does not converge at all at this line"}`);

  // THE NEGATIVE CONTROL. client / http-client share a stem and do two unrelated jobs. If that pair
  // ever converges, the space is reading names and the threshold is measuring the wrong thing.
  const stem = anyPair(sl, "client", "http-client");
  assert.ok(stem, "client / http-client produced no finding — the shared-name reading should still see it");
  assert.notStrictEqual(stem.kind, "duplicate-suspect", "a shared stem over two unrelated jobs converged — the space is reading names");
  assert.strictEqual(stem.by, "name", `client / http-client arrived by ${stem.by || "convergence"} — their bodies must NOT converge`);
  ok(`client / http-client is seen by the NAME reading and not by the body one — ${stem.kind}, which is the whole point of the two being different defects`);

  // ── c-a-cross-scope-pair-carries-readings-not-a-verdict ─────────────────────────────────────
  //
  // Planted deliberately: the same subject written at two scopes, which is the case the reading
  // table exists for.
  // THE TWIN IS DERIVED FROM THE LOADED CONCEPT, NEVER COPIED FROM IT. This block held a
  // hand-transcribed copy of systemlynx's `dispatcher` body, and it went RED on 2026-12-24 when its
  // author front-loaded that concept's distinguishing sentence (systemlynx 30f894d, fixing a clip
  // that kept the alarm and lost the answer). Nothing about this suite was wrong and nothing about
  // their edit was wrong: the fixture was asserting cross-scope convergence against a snapshot of
  // somebody else's prose, so it was measuring whether they had rewritten it.
  //
  // Reading the body out of the store makes the pair identical BY CONSTRUCTION, which is what this
  // case is actually about — the same subject written at two scopes. Same disease as the counts
  // lesson one objective over: a spec that pins another author's artifact goes red on their ordinary
  // Tuesday, and the red says nothing about the thing under test.
  const theirs = concepts.lookup({ id: "dispatcher", scope: "project:systemlynx" });
  assert.ok(theirs.found && theirs.concept && theirs.concept.body, "the reference ontology declares `dispatcher` — the twin is derived from it, not transcribed");
  await concepts.save({
    id: "dispatcher",
    scope: "agent:geometrytest",
    label: "dispatcher",
    body: theirs.concept.body,
  });
  const crossed = geometry.findings({ scopes: ["project:systemlynx", "agent:geometrytest"] });
  const cross = crossed.findings.filter((f) => f.kind === "cross-scope-convergence");
  assert.ok(cross.length >= 1, `no cross-scope convergence from a concept written twice at two scopes — got ${JSON.stringify(crossed.counts)}`);
  const x = cross[0];
  assert.strictEqual(x.scope, null, "a finding spanning two scopes names neither as THE scope");
  assert.strictEqual(x.scopes.length, 2, "it names both");
  assert.strictEqual(x.readings.length, 3, "the three ways of reading it");
  assert.deepStrictEqual(x.readings.map((r) => r.reading).sort(), ["edge-wanted", "homonym", "misfiled"]);
  assert.ok(x.readings.every((r) => typeof r.says === "string" && r.says.length > 20), "each reading says what it means, not just its name");
  // THE LOAD-BEARING HALF IS THE NEGATIVE ONE. A build that attaches the three readings AND a
  // suggestion satisfies every positive reading of the section while being the tool that gets
  // ignored after its first wrong merge. So: no verdict key anywhere in the whole answer.
  const blob = JSON.stringify(crossed);
  for (const forbidden of ["suggested", "suggestion", "recommend", "shouldMerge", "action", "verdict", "fix"])
    assert.ok(!new RegExp(`"${forbidden}"`, "i").test(blob), `the answer carries a "${forbidden}" key — a finding never instructs`);
  ok("a cross-scope convergence carries all three readings with their meanings, names both scopes, and nothing in the entire answer tells the reader which");

  // ── c-the-instrument-cannot-write ───────────────────────────────────────────────────────────
  //
  // A store double whose every mutating method throws. Reads delegate to the real module, so the
  // instrument does the whole of its real work — a write path cannot hide from this, and no later
  // edit can add one quietly without turning this red.
  // RFC-099 added four more mutating doors — `retire` and `collect` with the sweep (slice 3),
  // `fork` and `logFork` with the judgment (slice 5) — and this list is HAND-MAINTAINED, so the
  // comment above overstates itself: a new writer does not turn this red by existing, it turns it
  // red only once somebody adds it here. Both of RFC-099's additions were found by reading the
  // list rather than by it failing. Filed as a gap; kept complete in the meantime.
  const WRITERS = ["save", "write", "replaceFrom", "merge", "indexOne", "reindex", "observe", "mention", "logDial", "readForWrite",
    "retire", "collect", "fork", "logFork", "collectFor"];
  const attempted = [];
  const double = { ...concepts };
  for (const w of WRITERS)
    double[w] = (...args) => {
      attempted.push(w);
      throw new Error(`THE INSTRUMENT WROTE: it called ${w}(${args.length} args)`);
    };
  const readOnly = geometry.findings({ scope: "project:systemlynx", store: double });
  assert.ok(readOnly.ok, `the instrument did not complete against a read-only store: ${JSON.stringify(readOnly).slice(0, 200)}`);
  assert.ok(readOnly.count > 0, "it completed but emitted nothing, so completing proves little");
  assert.strictEqual(attempted.length, 0, `it reached for ${attempted.join(", ")}`);
  ok(`handed a store whose ${WRITERS.length} mutating doors all throw, the instrument finished and emitted ${readOnly.count} findings — none of them touched`);

  // And the registry itself, byte for byte, across every call above. The double proves the code
  // path; this proves the whole run, which is the other valid proof the claim's fold names.
  const digest = crypto.createHash("md5").update(fs.readFileSync(concepts.FILE())).digest("hex");
  geometry.findings({ scope: "project:systemlynx" });
  geometry.findings({ scopes: ["project:systemlynx", "agent:geometrytest"] });
  geometry.findings({});
  assert.strictEqual(crypto.createHash("md5").update(fs.readFileSync(concepts.FILE())).digest("hex"), digest, "the registry changed while the instrument ran");
  ok("and the registry is byte-identical after three more full runs, including one over every scope");

  // ── c-a-soft-boundary-is-named (slice 3) ────────────────────────────────────────────────────
  //
  // The two held-apart twins answer one question almost equally, which is what a badly drawn boundary
  // IS: not two bad answers, two answers that failed to divide a subject between them.
  const soft = await geometry.boundaryFor({ question: "how long should a caller wait before trying a failing service again", scope: "agent:geometrytest" });
  assert.ok(soft.ok, JSON.stringify(soft).slice(0, 200));
  console.log(`       the boundary read: top ${soft.topScore && soft.topScore.toFixed(3)}, ${soft.count} finding(s), gap line ${soft.gap}, floor ${soft.floor}`);
  assert.strictEqual(soft.count, 1, `expected the twins to land between each other — ${JSON.stringify(soft.findings)}`);
  const b = soft.findings[0];
  assert.strictEqual(b.kind, "converging-boundary");
  assert.ok(b.delta < geometry.BOUNDARY_GAP, `delta ${b.delta} is not under ${geometry.BOUNDARY_GAP}`);
  assert.strictEqual(b.scopes.length, 1);
  assert.strictEqual(b.concepts.length, 2);
  assert.strictEqual(b.question, "how long should a caller wait before trying a failing service again");
  ok(`a question landing between two concepts ${b.delta.toFixed(4)} apart is named as a badly drawn boundary, not handed back as two hits`);

  // AND THE FLOOR UNDER IT, which measuring put there: a question NEITHER concept answers must not
  // report a boundary. Two concepts failing equally is the coverage finding's business.
  const nothing = await geometry.boundaryFor({ question: "what colour is the divider in the gutter between two tab rails", scope: "agent:geometrytest" });
  assert.ok(nothing.ok);
  console.log(`       off-subject question: top ${nothing.topScore === null ? "none" : nothing.topScore.toFixed(3)}, ${nothing.count} finding(s)`);
  assert.strictEqual(nothing.count, 0, "a question nothing answers reported a boundary — the answering floor is not holding");
  ok("a question neither concept answers reports NO boundary — two concepts failing equally is not a boundary badly drawn");

  // ── c-prose-no-concept-claims-is-reported (slice 3) ─────────────────────────────────────────
  //
  // A pure classification over hits the caller already holds, which is what makes it free: the miss
  // is known the moment the chunk answers. The cutter stamps `concept` on a claimed region (RFC-093);
  // no stamp is the finding.
  const cover = geometry.coverageOf(
    [
      { corpus: "how-we-work", source: "work-in-flight.md", headingPath: ["Runs", "A source opens a run"], score: 0.72, concept: "concept:system:run" },
      { corpus: "how-we-work", source: "deciding.md", headingPath: ["Deciding", "What a press means"], score: 0.68 },
      { corpus: "autobot-docs", source: "automation.md", headingPath: ["The automation half", "Element resolution"], score: 0.61 },
    ],
    { question: "how does a press settle an argument" },
  );
  assert.strictEqual(cover.answered, 3);
  assert.strictEqual(cover.claimed, 1);
  assert.strictEqual(cover.count, 2, `expected the two unstamped chunks — ${JSON.stringify(cover.findings)}`);
  assert.ok(cover.findings.every((fnd) => fnd.kind === "coverage-miss"), "every one is named as a coverage miss");
  assert.ok(cover.findings.every((fnd) => fnd.corpus && fnd.source && fnd.heading), `each names where the unclaimed prose is: ${JSON.stringify(cover.findings)}`);
  assert.ok(!cover.findings.some((fnd) => /work-in-flight/.test(String(fnd.source))), "the CLAIMED chunk must not be reported");
  ok("prose that answered while no concept claims its span is reported by corpus, document and heading — and the claimed section beside it is not");

  // Nothing unclaimed is reported as nothing, rather than as an empty list nobody can tell from a
  // reading that never ran: the answered and claimed counts are both on the answer.
  const allClaimed = geometry.coverageOf([{ corpus: "c", source: "a.md", headingPath: ["A"], concept: "concept:system:run" }]);
  assert.strictEqual(allClaimed.count, 0);
  assert.strictEqual(allClaimed.answered, 1);
  assert.strictEqual(allClaimed.claimed, 1);
  ok("and a question whose prose is all claimed reports zero misses beside the count it walked, so empty reads as CHECKED");

  // ── the refusals come from the store, unchanged ─────────────────────────────────────────────
  const bad = geometry.findings({ scope: "Project:Systemlynx" });
  assert.strictEqual(bad.ok, false);
  assert.ok(/scope must be/.test(String(bad.why)), bad.why);
  ok("a malformed scope is refused with the store's own reason, not swallowed into an empty finding list");
}

const done = () => {
  for (const c of SCRATCH) vectors.drop(c);
  vectors.stop();
};

main().then(
  () => {
    done();
    const after = liveSnapshot();
    assert.strictEqual(after, before, "THIS SUITE WROTE INTO HIS CONCEPT STORE — the pins did not hold");
    ok("his concepts.json, his ctx-concepts collection and both directory listings are unchanged");
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\ngeometry: ${n} checks passed`);
  },
  (e) => {
    console.error(e);
    done();
    process.exit(1);
  },
);
