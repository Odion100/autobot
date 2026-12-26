// smoke:dialmoment — RFC-100 §1, the DIAL delta (systemview 9056f3af).
//
// His ruling, pressed into the moment vocabulary: an agent dialing a concept it ALREADY HOLDS has
// just had the content in front of it, so the dial writes the hold's ledger like any other door and
// the bar goes back to fresh. The usage log already recorded the reach; this is the same event
// landing where the gauge can read it.
//
// WHAT THIS SUITE IS REALLY FOR IS THE TWO REFUSALS AND THE ONE NON-RESET, because those are the
// places the delta can look implemented and be wrong:
//   · `held` is a release — recording a delivery onto a row that is about to vanish makes the
//     ledger's LAST entry a phantom, at the one place somebody reads it for a post-mortem.
//   · `delivered` belongs to the delivery sites; a second entry here double-counts one meeting.
//   · a dial is NOT a reabsorb — the small clock resets, the big clock does not, because
//     `context(question)` hands back a CLIPPED body and resetting a big clock on a clip is the
//     drip-replaces-the-whole failure §5 exists to forbid.
import assert from "node:assert";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

// THE PIN GOES ON BEFORE THE REQUIRE — the shape tests/concepts.js established after three silent
// writers into his live store were found by measurement.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-dial-"));
process.env.AUTOBOT_CONTEXT_DIR = tmp;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-dial-smoketest";

const concepts = require("../electron/agents/concepts.cjs");
const ctx = require("../electron/agents/context.cjs");
const vectors = require("../electron/apps/vectors.cjs");

// HIS HOLDS FILE IS WATCHED BY THE ATTRIBUTING GUARD, NOT BY A HASH. This suite used to md5 the file
// and compare — which asks *did his holds file change*, when the question is *did I change it*. It
// went red on 2026-12-26 reporting "the pin did not hold" about rows another of my own sessions had
// legitimately collected one directory away; the pin had held perfectly. `concept-holds.json` is the
// most contended file in the store after the worklists, and a hold row carries `by`, so the leak is
// attributable by construction.
const guard = require("./live-store-guard.cjs");
vectors.drop(concepts.COLLECTION());
const liveBefore = guard.liveHolds();

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };
const section = (m) => console.log(`${m}`);

// The holds file is `{holds, drops}` — read BOTH halves the way the store does, because the
// chunk-hold delta proved that a reader which knows only one of them silently drops whole rows.
const fileOf = () => JSON.parse(fs.readFileSync(concepts.HOLDS(), "utf8"));
const rowsOf = () => fileOf().holds || [];
const ledgerOf = (id, scope, by, run) => {
  const r = rowsOf().find((x) => x.id === id && x.scope === scope && (x.by || null) === (by || null) && (!run || x.run === run));
  return r ? r.deliveredAt || [] : null;
};

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────
await concepts.save({ id: "ripens", scope: "system", body: "A concept an agent holds and then dials.", by: "dialsmoke" });
await concepts.save({ id: "unheld", scope: "system", body: "A concept nobody holds.", by: "dialsmoke" });

const RUN_A = "assignment:dial-a";
const RUN_B = "skill:dial-b";
const ME = "dialsmoke";
const THEM = "someone-else";

assert.strictEqual(concepts.hold({ id: "ripens", scope: "system", run: RUN_A, by: ME }).ok, true);
assert.strictEqual(concepts.hold({ id: "ripens", scope: "system", run: RUN_B, by: ME }).ok, true);
assert.strictEqual(concepts.hold({ id: "ripens", scope: "system", run: RUN_A, by: THEM }).ok, true);

section("a dial of what you hold is a delivery");
{
  // Born with no ledger — a hold taken by hand has never been delivered, which is the state the
  // scheduler's clock sort puts FIRST. Asserted so the append below is unambiguous.
  assert.deepStrictEqual(ledgerOf("ripens", "system", ME, RUN_A), []);
  const heldAtBefore = rowsOf().find((r) => r.run === RUN_A && (r.by || null) === ME).heldAt;

  const r = concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "lookup", at: 1000, p: 0.42 });
  assert.strictEqual(r.ok, true);
  const led = ledgerOf("ripens", "system", ME, RUN_A);
  assert.deepStrictEqual(led, [{ at: 1000, p: 0.42, moment: "dial" }]);
  ok("a lookup of a held concept appends {at, p, moment:'dial'} to that hold's ledger");

  assert.strictEqual(rowsOf().find((x) => x.run === RUN_A && (x.by || null) === ME).heldAt, heldAtBefore);
  ok("`heldAt` is untouched — the dial is a meeting, never a re-birth");

  // EVERY RUN THAT HOLDS IT, not one. A dial puts the content in front of the AGENT, so asking the
  // caller which worklist it was thinking about would make the answer depend on the wrong thing.
  assert.strictEqual(r.recorded, 2);
  assert.deepStrictEqual(ledgerOf("ripens", "system", ME, RUN_B), [{ at: 1000, p: 0.42, moment: "dial" }]);
  ok("BOTH of the agent's runs holding it are credited, from one dial and one write");

  // AND NOBODY ELSE'S. The same concept held by another agent is a different hold entirely.
  assert.deepStrictEqual(ledgerOf("ripens", "system", THEM, RUN_A), []);
  ok("another agent's hold of the same concept is untouched — `by` scopes the meeting");
}

section("the ledger grows, and `p` stays a third answer");
{
  concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "search", at: 2000, p: 0.9 });
  const led = ledgerOf("ripens", "system", ME, RUN_A);
  assert.strictEqual(led.length, 2);
  assert.deepStrictEqual(led[0], { at: 1000, p: 0.42, moment: "dial" });
  assert.deepStrictEqual(led[1], { at: 2000, p: 0.9, moment: "dial" });
  ok("a second dial APPENDS — the first meeting keeps its date and its position");

  // `p` IS NULL, NEVER 0, where the door does not know it. A zero standing in for an absence makes a
  // hold look maximally stale forever, which is the one reading slice 3 cannot recover from.
  concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "traverse", at: 3000 });
  const last = ledgerOf("ripens", "system", ME, RUN_A).at(-1);
  assert.strictEqual(last.p, null);
  assert.notStrictEqual(last.p, 0);
  ok("a dial from a door with no window reader writes `p: null` — distinct from position zero");

  assert.strictEqual(ledgerOf("ripens", "system", ME, RUN_A).length, 3);
  ok("all three ripening doors — lookup, search, traverse — put the content in front of the agent");
}

section("the two refusals, by name");
{
  const before = ledgerOf("ripens", "system", ME, RUN_A).length;

  const rel = concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "held", at: 4000, p: 0.5 });
  assert.strictEqual(rel.ok, true);
  assert.strictEqual(rel.recorded, 0);
  assert.match(rel.why, /held does not ripen a hold/);
  assert.strictEqual(ledgerOf("ripens", "system", ME, RUN_A).length, before);
  ok("`held` is a RELEASE and writes nothing — a phantom delivery as the ledger's last entry would lie");

  const dlv = concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "delivered", at: 5000, p: 0.5 });
  assert.strictEqual(dlv.recorded, 0);
  assert.match(dlv.why, /delivered does not ripen a hold/);
  assert.strictEqual(ledgerOf("ripens", "system", ME, RUN_A).length, before);
  ok("`delivered` writes nothing — the delivery sites own their own entries, and a second is a double count");

  // THE REFUSAL IS NOT AN ERROR. `ok:false` here would read as "the dial failed" to a caller that
  // logs the answer; `ok:true, recorded:0, why` says the true thing — nothing to ripen, and why.
  assert.strictEqual(rel.ok && dlv.ok, true);
  ok("neither refusal is an error — `ok:true, recorded:0` with the reason, so a caller can tell the two apart");
}

section("a dial is not a reabsorb, and does not reach what it does not hold");
{
  const led = ledgerOf("ripens", "system", ME, RUN_A);
  assert.strictEqual(led.some((d) => d.moment === "reabsorb"), false);
  assert.strictEqual(led.every((d) => d.moment === "dial"), true);
  ok("no dial ever writes `reabsorb` — the big clock's only reset stays the big clock's own door");

  // THE BIG CLOCK'S ORIGIN IS THE FIRST LEDGER ENTRY, so three dials must leave it where it was.
  assert.strictEqual(led[0].p, 0.42);
  ok("the big clock still runs from first acquaintance — three dials later its origin is unmoved");

  const none = concepts.recordDial({ id: "unheld", scope: "system", by: ME, how: "lookup", at: 6000, p: 0.3 });
  assert.strictEqual(none.recorded, 0);
  assert.strictEqual(rowsOf().some((r) => r.id === "unheld"), false);
  ok("dialing a concept you do not hold records nothing and invents no row — a dial is not a hold");
}

section("a chunk hold is not a concept");
{
  // A foot can pin a passage and a concept in the same breath (the chunk-hold delta), so the guard
  // that a chunk row has no id and no scope is what keeps a concept dial out of it.
  const rows = rowsOf();
  rows.push({ chunk: "corpus:how-we-work:claims.md#What a claim is", run: RUN_A, by: ME, heldAt: 1, relationship: "pinned" });
  fs.writeFileSync(concepts.HOLDS(), JSON.stringify({ ...fileOf(), holds: rows }, null, 2));
  concepts.recordDial({ id: "ripens", scope: "system", by: ME, how: "lookup", at: 7000, p: 0.6 });
  const chunkRow = rowsOf().find((r) => r.chunk);
  assert.deepStrictEqual(chunkRow.deliveredAt, undefined);
  ok("a concept dial never touches a pinned PASSAGE on the same run — a chunk row has no id to match");
}

section("THROUGH THE DOOR — the funnel, not the function");
{
  // THE LOAD-BEARING HALF. Everything above proves the writer; none of it proves that an agent
  // dialing anything ever reaches it. That gap has a measured shape in this system — a spec asserting
  // the EMIT while the claim promised the REPORT reads identically to a working mechanism — so the
  // verb is exercised through the real MCP handler, with a window reader wired the way a session
  // wires one.
  const tools = ctx.serverFor({ slot: ME, projectCode: "alpha", windowPos: () => 0.77 }).instance._registeredTools;
  const concepts_ = (args) => tools.concepts.handler(args, {});
  const said = (r) => (r.content || []).map((c) => c.text).join("");

  const before = ledgerOf("ripens", "system", ME, RUN_A).length;
  const answer = said(await concepts_({ ref: "concept:system:ripens" }));
  assert.match(answer, /A concept an agent holds and then dials/);
  const led = ledgerOf("ripens", "system", ME, RUN_A);
  assert.strictEqual(led.length, before + 1, `${before} → ${led.length}`);
  assert.strictEqual(led.at(-1).moment, "dial");
  ok("dialing an address through the real verb ripens the hold — the funnel reaches the ledger, not just the writer");

  // AND THE POSITION COMES OFF THE SESSION, as a fraction. A dial stamped `null` here would mean the
  // getter never arrived, which is the silent half of this wiring — the ledger would still grow and
  // the gauge would read every dial as position-unknown forever.
  assert.strictEqual(led.at(-1).p, 0.77);
  ok("the window position rides the dial as a 0..1 fraction read off the session, not as null");

  // A SEARCH IS A DIAL TOO — AND AFTER RFC-100 §8 THE SEARCH IS `context()`. `how: "search"` is one of
  // the three ripening doors, so a hold met that way must ripen as well; §8 retired the question half
  // of `concepts`, and this assertion is what proves the ledger write MOVED with the search instead of
  // being left behind on a door nobody can open any more.
  const n2 = ledgerOf("ripens", "system", ME, RUN_A).length;
  await tools.context.handler({ question: "a concept an agent holds and then dials", kind: "notes" }, {});
  assert.ok(ledgerOf("ripens", "system", ME, RUN_A).length > n2, "the definitions slot must ripen what it surfaces");
  ok("a question that surfaces a held concept ripens it too — through context(), which is now the search door");

  // AND THE RETIRED DOOR REFUSES RATHER THAN RIPENING NOTHING QUIETLY. A parameter dropped from a
  // schema comes back as an unexpected-argument error or is accepted and ignored; either way an agent
  // reads it as the store being broken rather than as a door that moved.
  const n2b = ledgerOf("ripens", "system", ME, RUN_A).length;
  const gone = await concepts_({ question: "a concept an agent holds and then dials" });
  assert.ok(gone.isError && /RETIRED/.test((gone.content || []).map((c) => c.text).join("")), JSON.stringify(gone));
  assert.strictEqual(ledgerOf("ripens", "system", ME, RUN_A).length, n2b, "a refusal reaches no concept, so it ripens none");
  ok("the retired question search refuses by name and ripens nothing — a refusal is not a meeting");

  // AND A SESSION WITH NO WINDOW READER STILL DIALS. `serverFor` is called by callers that have no
  // usage reader at all, and the honest record there is a position of null rather than a refusal.
  const bare = ctx.serverFor({ slot: ME, projectCode: "alpha" }).instance._registeredTools;
  const n3 = ledgerOf("ripens", "system", ME, RUN_A).length;
  await bare.concepts.handler({ ref: "concept:system:ripens" }, {});
  const after = ledgerOf("ripens", "system", ME, RUN_A);
  assert.strictEqual(after.length, n3 + 1);
  assert.strictEqual(after.at(-1).p, null);
  ok("a caller with no window reader still ripens the hold, at `p: null` — the absence is recorded, not guessed");
}

section("his store");
{
  vectors.drop(concepts.COLLECTION());
  vectors.stop();
  const moved = guard.holdsCompare(liveBefore, guard.liveHolds(), { mine: ME });
  assert.deepStrictEqual(moved.leaked, [], `THIS SUITE WROTE INTO HIS LIVE HOLDS FILE — rows under \`by: ${ME}\` appeared there: ${moved.leaked.join(", ")}`);
  if (moved.report) console.log(moved.report);
  ok(`no row in his concept-holds.json is attributable to this suite (${moved.foreign.length} foreign row(s) moved while it ran, reported above rather than swallowed)`);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\ndial-moment: ${n} checks passed`);
// The embedding client holds a handle open, so a suite that touches it runs green and never exits —
// which reads exactly like a stall. Measured, twice.
process.exit(0);
