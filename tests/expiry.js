// smoke:expiry — RFC-101. THE STORE EXPIRES WHAT NOTHING REACHES, AND ONLY A DOCUMENT IS SAFE.
//
// Every assertion here is paired with the case that must NOT happen, because all three halves of this
// design are DESTRUCTIVE and a suite that only proves the deletion proves the dangerous half:
//
//   · THE CLOCK READS THE LEDGER, NOT THE BIRTHDAY. A record reached inside the window survives being
//     old; a record nothing has touched goes. Asserted in one world holding both, because either on
//     its own is satisfied by a sweep that takes everything or a sweep that takes nothing.
//   · EVERY DOOR COUNTS — five of them, each in its OWN world with that door as the only reach. One
//     count across all five would go green with four wired and one dead, and `delivered` is the one
//     the plan's approval names as most worth rejecting, so it is asserted by name rather than
//     folded into a total.
//   · THE HORIZON GUARD. A ledger younger than the window means "no evidence", never "nothing was
//     reached" — asserted on an EMPTY ledger and on a short one, because they fail differently and an
//     unguarded first run would take most of the store.
//   · A DOCUMENT'S CONCEPT IS NEVER TOUCHED. The sentence the whole design rests on, and the most
//     expensive one to get wrong: a sweep that reached these would delete the system's vocabulary
//     while every surface still pointed at it.
//   · ZERO MEANS NO CLOCK. His off switch, asserted as a VALUE rather than as a refusal.
//   · AND THE COIN'S ANCHOR — an edgeless mint is refused BEFORE anything is written. The order is the
//     assertion: the old path minted and then refused, so the refusal left a drawer behind.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "expiry-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "expiry-spec";

// THE VECTOR SPACE IS PINNED OFF, and that is a statement about what this suite is FOR rather than a
// shortcut. Nothing here asks a question of the embedding space — the clock reads the dial ledger and
// the `home` field, both plain data — and this suite builds eight separate worlds to keep each door's
// assertion in its own store, so leaving the embedder on costs a model round trip per save and the
// run never finishes (measured: it ran past three minutes and was killed). `save` already has a
// documented skip for an absent model and says so in its own answer, so this takes that path
// deliberately instead of adding a flag: the registry is truth and the space is derived.
const vectors = require("../electron/apps/vectors.cjs");
vectors.modelReady = () => false;

const concepts = require("../electron/agents/concepts.cjs");
const staleness = require("../electron/agents/staleness.cjs");
assert.equal(concepts.ROOT(), scratch, "the env pin must win, or this suite runs against his store");

const SCOPE = "agent:expiry-spec";
const DAY = concepts.DAY_MS;
const NOW = 1798000000000;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

const fresh = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "expiry-w-"));
  process.env.AUTOBOT_CONTEXT_DIR = d;
  delete require.cache[require.resolve("../electron/agents/concepts.cjs")];
  return require("../electron/agents/concepts.cjs");
};

// ── 1 · THE CLOCK READS THE LEDGER, NOT THE BIRTHDAY ──────────────────────────────────────────────
{
  const c = fresh();
  await c.save({ id: "subject", scope: SCOPE, body: "the anchor", home: "RFCs/RFC-000-fixture.md", at: NOW - 200 * DAY });
  for (const id of ["silent", "reached"]) {
    await c.save({ id, scope: SCOPE, kind: "memory", body: "a dated observation", at: NOW - 90 * DAY,
      relations: [{ verb: "relates-to", to: `concept:${SCOPE}:subject` }] });
  }
  // The horizon: something was reached 200 days ago, so the evidence outruns a 30-day question.
  c.logDial({ id: "subject", scope: SCOPE, how: "search", by: "spec", at: NOW - 200 * DAY });
  c.logDial({ id: "reached", scope: SCOPE, how: "lookup", by: "spec", at: NOW - 2 * DAY });

  const v = c.expiring({ windowDays: 30, now: NOW });
  ok(v.ran, `the sweep refused when it should have run: ${v.why || ""}`);
  const took = v.expired.map((e) => e.id).sort();
  eq(took, ["silent"], "the clock did not read the ledger — both records are the same AGE and only one is silent");
  ok(v.expired[0].silentDays >= 90, "the report does not say how long it had been silent");
  ok(/^concept:/.test(v.expired[0].address), "the report names no address, so nothing can be walked back to");

  // AND A DOCUMENT'S CONCEPT IS UNTOUCHABLE — 200 days silent, carrying `home`, and still here.
  ok(v.expired.every((e) => e.id !== "subject"), "THE SWEEP TOOK A DOCUMENT'S CONCEPT — §3.3 is the sentence the design rests on");
}

// ── 2 · EVERY DOOR COUNTS, EACH IN ITS OWN WORLD ──────────────────────────────────────────────────
for (const how of ["lookup", "search", "traverse", "held", "delivered"]) {
  const c = fresh();
  await c.save({ id: "subject", scope: SCOPE, body: "the anchor", home: "doc.md", at: NOW - 200 * DAY });
  await c.save({ id: "by-door", scope: SCOPE, kind: "memory", body: `reached only by ${how}`, at: NOW - 90 * DAY,
    relations: [{ verb: "relates-to", to: `concept:${SCOPE}:subject` }] });
  c.logDial({ id: "subject", scope: SCOPE, how: "search", by: "spec", at: NOW - 200 * DAY });
  c.logDial({ id: "by-door", scope: SCOPE, how, by: "spec", at: NOW - 1 * DAY });
  const v = c.expiring({ windowDays: 30, now: NOW });
  ok(
    v.ran && v.expired.every((e) => e.id !== "by-door"),
    `a record reached ONLY through \`${how}\` was taken — that door does not count as a reach`
  );
}

// ── 3 · THE HORIZON GUARD — TWO WAYS IT MUST REFUSE ───────────────────────────────────────────────
{
  const c = fresh();
  await c.save({ id: "ancient", scope: SCOPE, kind: "memory", body: "nothing has ever reached this", at: NOW - 300 * DAY,
    relations: [{ verb: "relates-to", to: "concept:system:rfc" }] });

  const empty = c.expiring({ windowDays: 30, now: NOW });
  eq([empty.ran, empty.refused, empty.count], [false, "horizon", 0], "an EMPTY ledger did not refuse — a fresh install would sweep the store");
  ok(/stood down/.test(empty.why) && /window/.test(empty.why), "the refusal does not say what it stood down for");

  c.logDial({ id: "ancient", scope: SCOPE, how: "lookup", by: "spec", at: NOW - 2 * DAY });
  const short = c.expiring({ windowDays: 30, now: NOW });
  eq([short.ran, short.refused], [false, "horizon"], "a ledger SHORTER than the window did not refuse");
  eq(short.horizonDays, 2, "the refusal does not say how far the evidence actually goes back");

  // AND IT RUNS once the evidence outruns the question — the control that stops the two above from
  // passing against a sweep that simply never runs.
  c.logDial({ id: "ancient", scope: SCOPE, how: "lookup", by: "spec", at: NOW - 40 * DAY });
  ok(c.expiring({ windowDays: 30, now: NOW }).ran, "the guard never lifts — it refuses on evidence that IS long enough");
}

// ── 4 · ZERO MEANS NO CLOCK, AND IT IS THE SHIPPED DEFAULT ────────────────────────────────────────
{
  const c = fresh();
  await c.save({ id: "ancient", scope: SCOPE, kind: "memory", body: "very old, never reached", at: NOW - 900 * DAY,
    relations: [{ verb: "relates-to", to: "concept:system:rfc" }] });
  c.logDial({ id: "ancient", scope: SCOPE, how: "lookup", by: "spec", at: NOW - 800 * DAY });
  const off = c.expiring({ windowDays: 0, now: NOW });
  eq([off.ran, off.count], [false, 0], "a window of zero still ran a clock — his off switch does nothing");
  eq(staleness.DEFAULTS.window, 0, "the clock ships ON by default — a destructive default nobody chose");
}

// ── 5 · THE COIN'S ANCHOR IS CHECKED BEFORE ANYTHING IS MINTED ────────────────────────────────────
{
  const c = fresh();
  const ctx = (() => { delete require.cache[require.resolve("../electron/agents/context.cjs")]; return require("../electron/agents/context.cjs"); })();
  const scopes = { allowed: [SCOPE], default: SCOPE, by: "expiry-spec", slot: "expiry-spec" };
  await c.save({ id: "real-anchor", scope: SCOPE, body: "something that already exists" });

  const r = await ctx.remember(scopes, { text: "no edges at all", concept: "would-be-drawer", coin: true, subscribe: "no" });
  ok(r.refused, "an edgeless coin was SAVED");
  const minted = c.read().some((x) => x.scope === SCOPE && x.id === "would-be-drawer");
  ok(!minted, "THE REFUSAL LEFT A DRAWER BEHIND — the mint ran before the check, which is the leak this slice closed");

  // A SELF-EDGE IS NOT AN ANCHOR — it satisfies the memory's edge law, which only counts.
  const self = await ctx.remember(scopes, { text: "points at itself", concept: "self-drawer", coin: true, subscribe: "no",
    relations: [{ verb: "relates-to", to: "concept:self-drawer" }] });
  ok(self.refused, "a coin anchored only to ITSELF was accepted");
  ok(!c.read().some((x) => x.scope === SCOPE && x.id === "self-drawer"), "the self-anchored coin was minted anyway");

  // THE CONTROL — the same save with a real anchor is KEPT, so the refusal is a floor and not a wall.
  const good = await ctx.remember(scopes, { text: "about something real", concept: "proper-coin", coin: true, subscribe: "no",
    relations: [{ verb: "relates-to", to: `concept:${SCOPE}:real-anchor` }] });
  ok(!good.refused, `a properly anchored coin was refused: ${good.why || ""}`);
  ok(c.read().some((x) => x.scope === SCOPE && x.id === "proper-coin"), "the anchored coin did not mint");

  // AND THE COIN IS COLLECTED LIKE A MEMORY when its last anchor leaves (§3.2) — which `collect` used
  // to skip entirely, because it returned early on every row whose kind was not "memory".
  const rows = c.read().filter((x) => !(x.scope === SCOPE && x.id === "real-anchor"));
  const swept = c.collect({ gone: [{ id: "real-anchor", scope: SCOPE }], rows });
  ok(swept.collected.some((x) => x.id === "proper-coin"), "a coin whose LAST anchor left was not collected");
}

fs.rmSync(scratch, { recursive: true, force: true });
console.log(`\n  ${checks} checks passed — RFC-101: silence takes a record, every door keeps one, and only a document is safe`);

// AND IT MUST ACTUALLY EXIT. `remember` reaches the vector host for its `nearest`, which leaves a
// worker holding the event loop open, so without this the suite PASSES AND HANGS FOREVER — every
// assertion green, the summary printed, and the gate killing it on a timeout. That state is
// indistinguishable from a failure in CI and worse than one, because the output says it passed.
// Measured here: three runs over the limit before the cause was looked for rather than guessed at.
try { vectors.stop(); } catch {}
process.exit(0);
