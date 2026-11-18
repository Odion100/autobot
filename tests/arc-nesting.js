// smoke:arcnest — AN ARC CAN SERVE AN OBJECTIVE (2026-11-16): a child arc carrying
// `arc=<PARENT>-O-<name>` on its own leaf attaches as a PLAN, the way an rfc does, and the parent
// derives over it in the child's own vocabulary. Four facts, each one a gate the feature was
// behind when this landed:
//
//   1. the registry KEEPS the attachment — `::arc{… arc=…}` rides the row (REGISTRATION.arc had
//      no relation, so the attr was parsed and thrown away)
//   2. `arcOfAddress` reads NAMED objective ids — the third parser still holding the digits-only
//      shape after the window and the hub widened
//   3. `deriveArc` reads a child arc's settled in the ARC vocabulary — derived from its own
//      counts under a granted verdict, never a flag the row does not carry — and never counts a
//      document as its own plan
//   4. the claims ROLL UP — the sum over every serving plan rides the arc's row, so a parent's
//      bar does not read 0/0 over a child full of met claims
//
// Through the real parse, like markdown-state.js: hand-built blocks cannot catch a grammar that
// stopped producing them.
import assert from "node:assert";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parse } = require("../electron/markdown/parse.cjs");
const { registrationsOf, deriveArc, arcOfAddress } = require("../electron/markdown/blocks.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

// ── 1 · the attachment reaches the row ─────────────────────────────────────────────────────────
{
  const child = `# child\n\n::arc{id=ARC-CHILD owner=sv title="a piece" arc=ARC-PARENT-O-feed-rows}\n`;
  const regs = registrationsOf(await parse(child));
  assert.strictEqual(regs.length, 1);
  assert.strictEqual(regs[0].kind, "arc");
  assert.strictEqual(regs[0].arc, "ARC-PARENT-O-feed-rows", "the arc= relation is KEPT on an arc leaf, as it always was on an rfc's");
  ok("a child arc's `arc=` attachment registers — the leaf is the whole write");
}

// ── 2 · named objective ids resolve ────────────────────────────────────────────────────────────
{
  assert.strictEqual(arcOfAddress("ARC-004-O2"), "ARC-004", "digits stay legal — every existing address keeps resolving");
  assert.strictEqual(arcOfAddress("MOCK-ARC-O-feed-rows"), "MOCK-ARC", "a named objective id strips to its arc");
  assert.strictEqual(arcOfAddress("auto-O-bot-O-last"), "AUTO-O-BOT", "greedy — the LAST -O suffix is the objective, the same rule as the window and the hub");
  assert.strictEqual(arcOfAddress("ARC-004"), "", "an address with no objective suffix names the arc at large and claims no objective");
  ok("arcOfAddress reads named ids — the third parser matches the other two");
}

// ── 3 · the fold derives a child arc in its own vocabulary ─────────────────────────────────────
{
  const parentSrc = `# parent\n\n::arc{id=ARC-P owner=sv}\n\n:::objective{id=O-one owner=sv state=open}\nthe piece\n:::\n`;
  const blocks = await parse(parentSrc);

  // a child arc row as the registry writes one: NO state.settled flag, ever — its settled is counts.
  const childRow = (objectives, verdict) => ({
    id: "ARC-C",
    kind: "arc",
    arc: "ARC-P-O-one",
    state: { ...(verdict ? { verdict } : {}), objectives, claims: { met: 3, total: 4 } },
  });

  const doneChild = deriveArc(blocks, "ARC-P", [childRow({ total: 2, planned: 2, complete: 2 }, "approved")]);
  assert.strictEqual(doneChild.planned, 1, "a child arc PLANS the objective it serves");
  assert.strictEqual(doneChild.complete, 1, "…and completes it when its own counts say settled — derived, never a flag");

  const movingChild = deriveArc(blocks, "ARC-P", [childRow({ total: 2, planned: 2, complete: 1 }, "approved")]);
  assert.strictEqual(movingChild.planned, 1);
  assert.strictEqual(movingChild.complete, 0, "a child still moving holds its parent objective open");

  const unapproved = deriveArc(blocks, "ARC-P", [childRow({ total: 2, planned: 2, complete: 2 }, null)]);
  assert.strictEqual(unapproved.complete, 0, "full counts under NO granted verdict settle nothing — an unapproved arc cannot finish work");

  // an rfc beside it still reads the flag — the two vocabularies in one fold
  const rfcRow = { id: "RFC-9", kind: "rfc", arc: "ARC-P-O-one", state: { settled: true, claims: { met: 2, total: 2 } } };
  const mixed = deriveArc(blocks, "ARC-P", [childRow({ total: 1, planned: 1, complete: 1 }, "approved"), rfcRow]);
  assert.strictEqual(mixed.complete, 1, "an rfc's settled flag and a child arc's derived settled complete one objective together");

  // the self guard: a document is never its own plan
  const selfRow = { id: "ARC-P", kind: "arc", arc: "ARC-P-O-one", state: { verdict: "approved", objectives: { total: 1, planned: 1, complete: 1 } } };
  const selfServed = deriveArc(blocks, "ARC-P", [selfRow]);
  assert.strictEqual(selfServed.planned, 0, "an arc pointing arc= at its own objective plans nothing — the smallest cycle, refused");
  ok("deriveArc reads each plan in its kind's vocabulary, and a document is never its own plan");

  // ── 4 · the claims roll up ──────────────────────────────────────────────────────────────────
  assert.deepStrictEqual(mixed.claims, { met: 5, total: 6 }, "the parent's sum is the child's 3/4 plus the rfc's 2/2 — the bar cannot read 0/0 over met work");
  const empty = deriveArc(blocks, "ARC-P", []);
  assert.deepStrictEqual(empty.claims, { met: 0, total: 0 }, "no plans, no claims — zero is stated, not absent");
  ok("a serving plan's claims ride the parent arc's row, whichever kind the plan is");
}


// ── 5 · a GAP serves an objective too (2026-11-17) — the third kind through the same door ──────
{
  const leaf = `# g\n\n::gap{id=G-9 title="a bug that must die" arc=ARC-P-O-one}\n\nwhat broke\n`;
  const regs = registrationsOf(await parse(leaf));
  assert.strictEqual(regs[0].arc, "ARC-P-O-one", "a gap's arc= relation is KEPT on its row");

  const parentSrc = `# parent\n\n::arc{id=ARC-P owner=sv}\n\n:::objective{id=O-one owner=sv state=open}\nthe piece\n:::\n`;
  const blocks = await parse(parentSrc);
  const gapRow = (state) => ({ id: "G-9", kind: "gap", arc: "ARC-P-O-one", state: { claims: { met: 1, total: 1 }, ...state } });

  const open = deriveArc(blocks, "ARC-P", [gapRow({ done: false })]);
  assert.strictEqual(open.planned, 1, "an open gap PLANS the objective");
  assert.strictEqual(open.complete, 0, "…and completes nothing — filing a problem is not fixing it");

  const resolved = deriveArc(blocks, "ARC-P", [gapRow({ done: true })]);
  assert.strictEqual(resolved.complete, 1, "a RESOLVED gap completes it — done already gates on declaration, proof and claim");

  const rejected = deriveArc(blocks, "ARC-P", [gapRow({ done: false, rejected: true })]);
  assert.strictEqual(rejected.complete, 0, "a rejected gap is an ending, never a completion");

  assert.deepStrictEqual(resolved.claims, { met: 1, total: 1 }, "a gap's claims roll up like any plan's");
  ok("a gap attaches as a plan — resolved is its settled, and its claims count");
}

console.log(`\n${n} assertions held — a child arc or a gap is a plan, derived in its own vocabulary, claims rolled up`);
