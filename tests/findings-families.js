// THE FAMILY READING (RFC-094, 2026-12-26) — a generated id family buries its own signal, and the
// collapse must shrink what a reader meets WITHOUT hiding the pair that mattered.
//
// Measured before any of this was built: `system` answered 162 findings, 134 of them duplicate
// suspects, nearly all one family against itself, with the only real pair — `block-tabs ≈ block-tab`
// at 0.978 — sitting in 133 near-identical lines. The list was already sorted and that pair was
// already first, so ORDERING was never the defect; volume was.
//
// THE FIXTURE IS A SCRATCH STORE, not the live one. Fourteen suites reach the concept module and
// this one builds families on purpose, so it pins its own world (note `u2du`: a suite that writes
// into the real store reports green while corrupting the field the gauge reads).
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// THE MODULE TRAP (CLAUDE.md): package.json is "type": "module", so this file is ESM and the
// harness it tests is all .cjs. Every suite here reaches in the same way.
const require = createRequire(import.meta.url);

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "findings-families-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(SCRATCH, "context");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

const geometry = require("../electron/agents/geometry.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log(`  ok  ${what}`); };

// A STUB STORE, so the reading is tested and not the vector engine. `converging` is handed the pairs
// the real one would have produced; `read` the rows. That is the whole surface `findings` uses.
const member = (id, scope = "system", relations = []) => ({ id, scope, kind: "concept", body: `body of ${id}`, relations });
const stubStore = ({ rows, pairs, memoryPairs = [] }) => ({
  read: () => rows,
  resolveRef: (ref) => {
    const s = String(ref || "").replace(/^concept:/, "");
    const i = s.lastIndexOf(":");
    return i > 0 ? { id: s.slice(i + 1), scope: s.slice(0, i) } : { id: s, scope: "system" };
  },
  converging: ({ kind }) =>
    kind === "memory"
      ? { ok: true, compared: 0, pairs: memoryPairs }
      : { ok: true, compared: rows.length, pairs },
  dials: () => [],
});

// A family of `size` members with a smooth score ramp, plus one deliberate outlier at the top.
const ramp = (prefix, size, top, step) => {
  const rows = Array.from({ length: size }, (_, i) => member(`${prefix}-m${i}`));
  const pairs = [];
  let score = top;
  for (let i = 0; i < size - 1; i += 1) {
    pairs.push({ a: { id: `${prefix}-m${i}`, scope: "system" }, b: { id: `${prefix}-m${i + 1}`, scope: "system" }, score });
    score -= step;
  }
  return { rows, pairs };
};

// ── 1 · the collapse happens, and nothing is deleted to achieve it ─────────────────────────────
{
  const { rows, pairs } = ramp("block", 12, 0.95, 0.002);
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  assert.ok(r.ok, r.why);
  assert.strictEqual(r.families.length, 1, "one family");
  assert.strictEqual(r.families[0].prefix, "block");
  assert.strictEqual(r.families[0].pairs, pairs.length, "the family line counts every pair it holds");
  assert.strictEqual(r.families[0].members, 12, "and the MEMBER count is the SET's, not the sample's");
  assert.strictEqual(r.findings.filter((f) => f.family === "block").length, pairs.length, "every pair is still in findings, tagged — the collapse groups, it never filters");
  ok("a family collapses to one line and every pair it holds is still in the findings, tagged");
}

// ── 2 · THE PIN — an outlier survives the collapse ─────────────────────────────────────────────
// This is the check the whole reading exists for: a naive collapse hides exactly the pair worth
// reading, because that pair is inside the biggest family by definition.
{
  const { rows, pairs } = ramp("block", 12, 0.90, 0.002);
  rows.push(member("block-tabs"), member("block-tab"));
  pairs.unshift({ a: { id: "block-tabs", scope: "system" }, b: { id: "block-tab", scope: "system" }, score: 0.978 });
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  const out = r.findings.filter((f) => f.outlier === true);
  assert.strictEqual(out.length, 1, "exactly the one pair that stands clear");
  assert.deepStrictEqual(out[0].concepts.map((c) => c.id).sort(), ["block-tab", "block-tabs"]);
  assert.strictEqual(r.families[0].outliers, 1, "and the family line SAYS one was lifted out, so the reader knows to look");
  ok("the outlier a naive collapse would bury is surfaced individually, and the family line says so");
}

// ── 3 · the gap is read against the NEXT pair, not against a fixed score ───────────────────────
// A family whose scores are a smooth ramp has no outlier however high it starts — which is the
// difference between "the gap is the finding" and "a high score is the finding".
{
  const { rows, pairs } = ramp("block", 12, 0.99, 0.002);
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  assert.strictEqual(r.findings.filter((f) => f.outlier === true).length, 0, "a smooth ramp has no outlier, even starting at 0.99");
  assert.strictEqual(r.families[0].outliers, 0);
  ok("a smooth family collapses whole — the GAP is the finding, never the absolute score");
}

// ── 4 · FAMILY_GAP is not BOUNDARY_GAP, and the difference is load-bearing ─────────────────────
// Measured live: the `capability` outlier stands 0.030 clear and dies at 0.05. If somebody ever
// "tidies" these two constants into one, this reddens.
{
  assert.ok(geometry.FAMILY_GAP < geometry.BOUNDARY_GAP, "the family gap is the tighter of the two");
  // THE CHECK IS ON THE WINDOW, not on a fixture that happens to pass. These two numbers are read
  // off the live store at full precision (2026-12-26): the narrowest real outlier gap, and the
  // widest step INSIDE a family's body. A constant outside that window either buries a real outlier
  // or promotes ordinary family members into findings, and both failures are silent.
  const NARROWEST_REAL_OUTLIER = 0.03054; // capability-voice ≈ capability-voiceEngines over the next pair
  const WIDEST_BODY_STEP = 0.01684; // the largest step between two consecutive capability-* pairs
  assert.ok(
    geometry.FAMILY_GAP < NARROWEST_REAL_OUTLIER,
    `FAMILY_GAP ${geometry.FAMILY_GAP} must stay under the narrowest MEASURED outlier gap ${NARROWEST_REAL_OUTLIER}, or the collapse buries the pair it exists to preserve`,
  );
  assert.ok(
    geometry.FAMILY_GAP > WIDEST_BODY_STEP,
    `FAMILY_GAP ${geometry.FAMILY_GAP} must stay over the widest MEASURED step inside a family ${WIDEST_BODY_STEP}, or ordinary members get promoted into findings`,
  );
  // And the real case, at the precision it actually has — 0.955 − 0.925 in floating point is
  // 0.029999999999999916, which is how a threshold set to 0.03 lost its own measured outlier.
  const { rows, pairs } = ramp("capability", 10, 0.9249460906442931, 0.002);
  rows.push(member("capability-voice"), member("capability-voiceEngines"));
  pairs.unshift({ a: { id: "capability-voice", scope: "system" }, b: { id: "capability-voiceEngines", scope: "system" }, score: 0.9554838111841261 });
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  assert.strictEqual(r.findings.filter((f) => f.outlier === true).length, 1, "the real measured capability pair survives the collapse");
  ok("FAMILY_GAP sits strictly inside the measured window, and the real 0.0305 outlier survives");
}

// ── 5 · below FAMILY_AT a family is not noise and is left alone ────────────────────────────────
{
  const { rows, pairs } = ramp("leaf", 4, 0.91, 0.01);
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  assert.ok(pairs.length < geometry.FAMILY_AT, "the fixture is genuinely under the line");
  assert.strictEqual(r.families.length, 0, "three findings read perfectly well as three lines");
  assert.strictEqual(r.findings.filter((f) => f.family).length, 0, "and nothing is tagged, so nothing is hidden");
  ok("a family under FAMILY_AT is left alone — collapsing it would cost the pairs and buy nothing");
}

// ── 6 · BOTH readings on the line, because neither rule is the rule ────────────────────────────
// `block-*` is 62 members all declaring one parent; `capability-*` is a real 17-member family with
// no shared edge at all. A parent rule misses capability; a prefix rule groups `the-*`.
{
  const parent = [{ verb: "is-a", to: "concept:block", relationship: "one of the registered block names" }];
  const rows = Array.from({ length: 12 }, (_, i) => member(`block-m${i}`, "system", parent));
  const { pairs } = ramp("block", 12, 0.95, 0.002);
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs }) });
  assert.ok(r.families[0].parent, "a family every member declares the same edge on is STRUCTURAL");
  assert.strictEqual(r.families[0].parent.from, 12);
  assert.strictEqual(r.families[0].prefixOnly, false);

  const bare = ramp("capability", 12, 0.95, 0.002);
  const r2 = geometry.findings({ scope: "system", store: stubStore({ rows: bare.rows, pairs: bare.pairs }) });
  assert.strictEqual(r2.families[0].parent, null, "and one with no shared edge says PREFIX ONLY rather than being dropped");
  assert.strictEqual(r2.families[0].prefixOnly, true);
  ok("the line carries BOTH readings — the shared edge with its fraction, or prefix-only");
}

// ── 7 · `the-*` is why a prefix never upgrades a finding ───────────────────────────────────────
// Five unrelated concepts sharing an English article, measured live in agent:systemview-test. The
// family reading must not invent a finding for them: it only ever GROUPS pairs that converged.
{
  const rows = ["the-window", "the-build", "the-hub", "the-shared-tree", "the-reply"].map((id) => member(id));
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs: [] }) });
  assert.strictEqual(r.count, 0, "no pair converged, so there is nothing to group and nothing is reported");
  assert.strictEqual(r.families.length, 0);
  ok("a prefix group whose bodies never converged produces no finding — a family groups, it never accuses");
}

// ── 8 · the name collision says whether the two are SIBLINGS, because the remedy differs ───────
{
  const rows = [
    member("claim"), member("block-claim"),
    member("capability-context-read"), member("capability-jobs-read"),
  ];
  const r = geometry.findings({ scope: "system", store: stubStore({ rows, pairs: [] }) });
  const byHead = Object.fromEntries(r.findings.filter((f) => f.by === "name").map((f) => [f.head, f]));
  assert.strictEqual(byHead.claim.related, "cross-family", "a bare concept against its rendered face is a MISSING EDGE");
  assert.strictEqual(byHead.read.related, "siblings", "two members of one family colliding on a head is a naming artifact");
  ok("a name collision says siblings or cross-family — one word, and the remedy differs");
}

// ── 9 · the two declared-edge blind spots, both measured 2026-12-26 ────────────────────────────
// `findings` skipped `declaredBetween` on its cross-scope branch via an early `continue`, and
// `boundaryFor` never called it AT ALL though it already received `store`.
{
  const a = member("memory", "system", [{ verb: "mirrors", to: "concept:agent:systemview-test:held-set", relationship: "holding and remembering are different acts" }]);
  const b = member("held-set", "agent:systemview-test");
  const pairs = [{ a: { id: "memory", scope: "system" }, b: { id: "held-set", scope: "agent:systemview-test" }, score: 0.93, crossScope: true }];
  const r = geometry.findings({ scopes: ["system", "agent:systemview-test"], store: stubStore({ rows: [a, b], pairs }) });
  const x = r.findings.find((f) => f.kind === "cross-scope-convergence");
  assert.ok(x, "the cross-scope finding is still emitted under its own kind");
  assert.ok(x.declared, "and it now carries the edge the authors already wrote — it used to `continue` past the read");
  assert.strictEqual(x.declared.verb, "mirrors");
  assert.ok(x.readings, "the three readings are still there; this adds the sentence, it does not decide");
  ok("a cross-scope pair carries the declared edge — the branch used to continue past the read");
}

(async () => {
  const a = member("run", "system", [{ verb: "relates-to", to: "concept:system:correction", relationship: "a correction opens one" }]);
  const b = member("correction", "system");
  const store = {
    ...stubStore({ rows: [a, b], pairs: [] }),
    ask: async () => ({ ok: true, results: [{ id: "run", scope: "system", score: 0.70 }, { id: "correction", scope: "system", score: 0.68 }] }),
  };
  const r = await geometry.boundaryFor({ question: "what holds work in flight", store });
  assert.ok(r.ok, r.why);
  assert.strictEqual(r.findings.length, 1, "a 0.02 delta is under BOUNDARY_GAP, so the boundary reading fires");
  assert.ok(r.findings[0].declared, "and it reads the declared edge, which this function never did at all");
  assert.strictEqual(r.findings[0].declared.verb, "relates-to");
  ok("boundaryFor reads the declared edge — it never called declaredBetween, though it already had the store");

  fs.rmSync(SCRATCH, { recursive: true, force: true });
  console.log(`findings-families: ${n} checks green`);
})().catch((e) => {
  fs.rmSync(SCRATCH, { recursive: true, force: true });
  console.error(e);
  process.exit(1);
});
