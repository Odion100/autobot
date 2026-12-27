// smoke:staleness — RFC-100 §3. ONE EQUATION, ONE KNOB, ONE HOME.
//
// THE PINNED VALUES ARE THE CLAIM, not an illustration of it. `c-one-equation-two-surfaces` says the
// gauge lives once per side and both sides answer the same numbers at λ=3 — absorbed at .2 and read
// at .9 reads about .71, absorbed at .7 reads about .56 — so the curve the user sees and the grading
// the scheduler does cannot disagree. This file is autobot's half of that pin; systemview's slice 7
// pins the same two points on the drawing side, and the two halves agreeing IS the claim.
//
// THE KNOB'S FILE IS SHARED WITH ANOTHER OWNER, which is why the merge is asserted rather than
// assumed: the λ dial is systemview's and `reabsorbBar` is the scheduler's, so a write that replaced
// the object would let whichever side wrote last erase the other's setting — silently, and looking
// exactly like "the dial didn't save".
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// SCRATCH, AND PINNED BEFORE THE REQUIRE — this suite WRITES the knob file, and the live one is the
// user's. Measured the hard way tonight: two suites that pinned only the store they named were
// writing his concept holds through a module three calls down.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-staleness-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(scratch, "context");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

const LIVE = path.join(os.homedir(), ".autobot", "context", "staleness.json");
const liveBefore = fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent";

const st = require("../electron/agents/staleness.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log(`  ok  ${what}`); };
const near = (got, want, tol = 0.005) => Math.abs(got - want) <= tol;

// ── 1 · THE TWO PINNED POINTS ──────────────────────────────────────────────────────────────────
{
  const a = st.staleness({ now: 0.9, since: 0.2, lambda: 3 });
  const b = st.staleness({ now: 0.9, since: 0.7, lambda: 3 });
  assert.ok(near(a, 0.71), `λ=3, absorbed at .2, read at .9 → ${a}, the claim says ≈ .71`);
  assert.ok(near(b, 0.56), `λ=3, absorbed at .7, read at .9 → ${b}, the claim says ≈ .56`);
  // AND THE TWO POINTS MUST DISAGREE WITH EACH OTHER, or a function returning one constant passes
  // both. The later absorption is the fresher hold — that direction is the whole point of
  // normalizing per hold rather than reading one curve at p_now.
  assert.ok(b < a, "a hold absorbed later read as staler than one absorbed earlier — the curve is inverted");
  ok("THE TWO PINNED POINTS, to two decimal places and in the right order — .71 absorbed at .2, .56 absorbed at .7, both read at .9");
}

// ── 2 · NORMALIZED PER HOLD — THE ORDERING SURVIVES THE CLIFF, AND THE FLOOR RISES ────────────
// WRITTEN WRONG FIRST, AND THE WRONG VERSION IS THE FINDING. The assertion here was "a hold
// absorbed two points before the cliff is still fresh (< .2)". It reads .657. That is not a bug in
// the equation — it is the equation's premise: S is the spent fraction of a hold's OWN remaining
// life, and a hold absorbed at 97% of the window has 3% of a life, of which two points are gone.
//
// So what "nearing the cliff never inflates every hold together" actually buys is the ORDERING and
// the SPREAD, not a low floor — and the floor genuinely rises for everyone, which is measured below
// rather than hidden. The no-burst guarantee therefore rests on §4's sort and budget (which is what
// §4 itself says: "the sort and the budget are the whole scheduler"), NOT on S staying low.
//
// Raised with the RFC's author as a thread, because `c-the-cliff-never-bursts` says in words that a
// recently-delivered hold "earns nothing even at the cliff's edge" and this equation cannot deliver
// that clause: at p=.99 the whole set grades in the top two tiers.
{
  const at = (d) => st.staleness({ now: 0.99, since: d, lambda: 3 });
  const ladder = [0.05, 0.3, 0.6, 0.8, 0.9, 0.95, 0.97, 0.98].map(at);
  // THE ORDERING, walked rather than spot-checked: a later absorption always reads fresher.
  for (let i = 1; i < ladder.length; i += 1)
    assert.ok(ladder[i] < ladder[i - 1], `the ladder is not monotonic at index ${i}: ${JSON.stringify(ladder)}`);
  // THE SPREAD SURVIVES — this is what "never inflates every hold together" means. Half the range
  // separates the oldest hold from the newest even at 99% of the window.
  assert.ok(ladder[0] - ladder[ladder.length - 1] > 0.4, `the set flattened at the cliff: ${JSON.stringify(ladder)}`);
  // AND THE FLOOR RISES, STATED AS A FACT RATHER THAN LEFT AS A SURPRISE. At the cliff's edge every
  // hold grades in the top two tiers; mid-window almost none does. A suite that asserted only the
  // ordering would read as though the cliff were uneventful.
  assert.ok(Math.min(...ladder) > 0.45, `the floor at the cliff is lower than measured: ${Math.min(...ladder)}`);
  assert.ok(st.staleness({ now: 0.5, since: 0.05, lambda: 3 }) < 0.2, "mid-window should still be cheap");
  assert.strictEqual(st.earns(st.staleness({ now: 0.5, since: 0.05, lambda: 3 })), st.POINTER);
  // A FIXED GAP IS NOT A FIXED READING — the same two points of window cost fifty times more at the
  // cliff than at the start. That is the exponential doing its job, and it is the sentence to read if
  // the tier distribution ever looks surprising.
  const gap = (d) => st.staleness({ now: d + 0.02, since: d, lambda: 3 });
  assert.ok(gap(0.97) > gap(0.1) * 50, `a two-point gap did not steepen toward the cliff: ${gap(0.1)} → ${gap(0.97)}`);
  ok("AT THE CLIFF THE ORDERING AND THE SPREAD SURVIVE AND THE FLOOR RISES — the oldest and newest holds stay half a range apart at 99%, but every one of them grades in the top two tiers, so the no-burst guarantee is the SORT and the BUDGET and never a low reading");
}

// ── 3 · λ→0 DEGRADES TO THE PLAIN RELATIVE DELTA ───────────────────────────────────────────────
// Asserted because at λ exactly 0 the expression is 0/0 and the arithmetic cannot answer it. The
// limit is the linear reading, which doubles as the sanity check on the whole curve.
{
  assert.ok(near(st.staleness({ now: 0.9, since: 0.2, lambda: 0 }), (0.9 - 0.2) / (1 - 0.2)), "λ=0 is not the linear reading");
  assert.ok(Number.isFinite(st.staleness({ now: 0.5, since: 0.5, lambda: 0 })), "λ=0 at the absorption point is NaN");
  assert.strictEqual(st.staleness({ now: 0.5, since: 0.5, lambda: 3 }), 0, "read at the moment of delivery, nothing has been spent");
  // AND A TINY λ APPROACHES IT RATHER THAN JUMPING TO IT — a special case that does not meet the
  // curve is a discontinuity the dial would walk straight through.
  assert.ok(near(st.staleness({ now: 0.9, since: 0.2, lambda: 0.001 }), 0.875, 0.001), "the curve does not approach its own limit");
  ok("λ→0 IS THE PLAIN RELATIVE DELTA, special-cased because the expression is 0/0 there — and a λ of one thousandth lands within a thousandth of it, so the dial crosses no discontinuity");
}

// ── 4 · UNKNOWN IS A THIRD ANSWER, AND IT IS NOT ZERO AND NOT ONE ──────────────────────────────
// Slice 1 writes `p: null` wherever a door did not observe the window position, for exactly this
// reader. Collapsing it to a number here is what that field exists to prevent.
{
  assert.strictEqual(st.staleness({ now: 0.9, since: null, lambda: 3 }), null, "an unknown absorption point became a number");
  assert.strictEqual(st.staleness({ now: null, since: 0.2, lambda: 3 }), null, "an unknown read position became a number");
  assert.strictEqual(st.staleness({ now: 0.9, since: 0, lambda: 3 }), st.staleness({ now: 0.9, since: 0, lambda: 3 }));
  // THE DISTINCTION THE FIELD IS FOR: absorbed at the very start of the window is a real, high
  // reading; absorbed at an unknown point is not a reading at all. One is .9+, the other is null.
  // Absorbed at position zero, read at .9, is .727 — measured, not guessed. The ASSERTION is that it
  // is a real number in the upper range and therefore a different fact from `null`; writing ">.9"
  // here first was the same mistake as §2's, reading the curve from intuition instead of from it.
  const fromZero = st.staleness({ now: 0.9, since: 0, lambda: 3 });
  assert.ok(fromZero > 0.7 && fromZero < 1, `absorbed at position zero read ${fromZero}`);
  // AND THE GRADER READS UNKNOWN AS THE FULL PAYLOAD — conservative in the direction that cannot
  // cause a mistake: over-sending costs tokens, under-sending leaves an agent on a paraphrase.
  assert.strictEqual(st.earns(null), st.CLIP, "an unknown reading was graded down rather than up");
  ok("UNKNOWN IS NULL, NOT 0 AND NOT 1 — absorbed-at-the-start reads .73 at nine tenths of the window while absorbed-at-an-unknown-point is no reading at all, and the grader hands an unknown the WHOLE thing");
}

// ── 5 · A BOUNDARY CROSSING WRAPS TO 1 ────────────────────────────────────────────────────────
// Without this the subtraction goes negative and a clamp reports a freshly-compacted hold as the
// freshest thing in the set — the exact inversion of what happened.
{
  assert.strictEqual(st.staleness({ now: 0.1, since: 0.8, lambda: 3 }), 1, "a window that restarted read as fresh");
  assert.strictEqual(st.staleness({ now: 0.9, since: 1, lambda: 3 }), 1, "absorbed at the cliff has no life left to spend");
  ok("A WINDOW THAT RESTARTED WRAPS TO 1 — a compaction between the delivery and the read spent the hold's whole life, and reading it as a negative delta would have made it the freshest row in the set");
}

// ── 6 · THE THREE TIERS, AND NO TIER IS A GATE ────────────────────────────────────────────────
{
  assert.strictEqual(st.earns(0), st.POINTER);
  assert.strictEqual(st.earns(0.5), st.SENTENCE);
  assert.strictEqual(st.earns(1), st.CLIP);
  // MONOTONIC, or the grading says a staler hold earns less. Walked rather than spot-checked.
  const order = { [st.POINTER]: 0, [st.SENTENCE]: 1, [st.CLIP]: 2 };
  let last = -1;
  for (let s = 0; s <= 1.0001; s += 0.01) {
    const tier = order[st.earns(Math.min(1, s))];
    assert.ok(tier >= last, `grading fell at S=${s.toFixed(2)}`);
    last = tier;
  }
  assert.strictEqual(last, order[st.CLIP], "the walk never reached the top tier");
  ok("THE GRADING IS MONOTONIC ACROSS THE WHOLE RANGE — walked at one-hundredth steps, never falling, ending at the clip; a spot check of three points cannot see a dip between them");
}

// ── 7 · ONE HOME, AND A WRITE MERGES RATHER THAN REPLACING ────────────────────────────────────
// The two fields have two owners. This is the assertion that stops one side's save erasing the
// other's setting — which is silent, and reads exactly like a dial that did not persist.
{
  assert.deepStrictEqual(
    { lambda: st.read().lambda, bar: st.read().reabsorbBar },
    { lambda: st.DEFAULTS.lambda, bar: st.DEFAULTS.reabsorbBar },
    "a missing file is not the defaults",
  );
  const w = st.write({ lambda: 5 });
  assert.ok(w.ok, JSON.stringify(w));
  assert.strictEqual(st.read().lambda, 5, "λ did not land in the file");
  assert.strictEqual(st.read().reabsorbBar, st.DEFAULTS.reabsorbBar, "writing λ erased the other owner's field");
  st.write({ reabsorbBar: 0.4 });
  assert.strictEqual(st.read().lambda, 5, "writing the bar erased λ");
  assert.strictEqual(st.read().reabsorbBar, 0.4);
  // AND THE FILE IS THE ONE THE OTHER SIDE WILL OPEN — asserted by path, because "one home" is a
  // claim about an address and a module agreeing with itself proves nothing about that.
  assert.strictEqual(st.FILE(), path.join(process.env.AUTOBOT_CONTEXT_DIR, "staleness.json"));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(st.FILE(), "utf8")), { lambda: 5, reabsorbBar: 0.4, maxDelta: st.DEFAULTS.maxDelta, window: st.DEFAULTS.window });

  // ── Δ IS THE THIRD FIELD, AND THE MERGE CARRIES ALL THREE (his fire distance, 2026-12-26) ──────
  // "I should be able to control what the delta is" — the dial's write must reach the file the
  // scheduler grades from, and no owner's save may erase another's. Three owners now; every pair
  // of writes is checked because the erasure is silent and reads as "the dial didn't save".
  assert.strictEqual(st.read().maxDelta, st.DEFAULTS.maxDelta, "a file with no maxDelta is not the default");
  st.write({ maxDelta: 6 });
  assert.strictEqual(st.read().maxDelta, 6, "Δ did not land in the file");
  assert.strictEqual(st.read().lambda, 5, "writing Δ erased λ");
  assert.strictEqual(st.read().reabsorbBar, 0.4, "writing Δ erased the bar");
  st.write({ lambda: 2 });
  assert.strictEqual(st.read().maxDelta, 6, "writing λ erased Δ — the merge literal dropped the third field");
  st.write({ lambda: 5 }); // restore — the gauge check below pins against λ=5
  // the band is the dial's own (1..50), clamped on read like every hand-editable field
  st.write({ maxDelta: 500 });
  assert.strictEqual(st.read().maxDelta, st.DELTA_MAX, "an absurd Δ was not clamped to the band");
  st.write({ maxDelta: 0.2 });
  assert.strictEqual(st.read().maxDelta, st.DELTA_MIN, "a sub-1 Δ was not clamped up");
  st.write({ maxDelta: 25 });
  // THE EQUATION READS THE FILE WHEN NO λ IS PASSED, which is what makes it one knob rather than a
  // default repeated at every call site.
  assert.ok(near(st.staleness({ now: 0.9, since: 0.2 }), st.staleness({ now: 0.9, since: 0.2, lambda: 5 })), "the gauge ignored the knob's file");
  ok("ONE HOME AT ONE ADDRESS, AND EACH WRITE MERGES — λ and reabsorbBar have different owners, so a replace would let either side erase the other's setting silently; and the equation with no λ reads that file");
}

// ── 8 · THE RANGE IS THE DIAL'S, AND HALF OF IT IS NEGATIVE ────────────────────────────────────
// THIS SECTION USED TO ASSERT THE OPPOSITE, on a premise slice 7 made false. It read "a dial can
// only send what its range allows", clamped to [0, 20], and pinned `read().lambda === 0` for a
// hand-written -4. systemview's door declares λ ∈ [-6, 6] (`api/staleness.js`, LAMBDA_MIN/MAX) and
// its own pin certifies ±6 as VALUES rather than refusals — so a negative λ is not a hand-edit to be
// defended against, it is a legitimate thing the dial writes. The clamp therefore produced exactly
// the split the module's header forbids: at λ=-6, absorbed .2 and read .9, the window draws .99318
// and this side graded .87500. Found countersigning `c-the-knob-turns-the-system` as the named
// reviewer, 2026-12-26 — the measurement is in the claim's review block.
//
// AND THE OLD COMMENT'S FEAR WAS ARITHMETIC NOBODY CHECKED: a negative λ does not invert the curve.
// Both the numerator and the denominator go negative, the ratio stays positive, and the cost still
// RISES in p — it front-loads rather than back-loads. That is asserted below, because it is the
// reason the range can be widened at all.
{
  fs.writeFileSync(st.FILE(), JSON.stringify({ lambda: -4, reabsorbBar: 9 }));
  assert.strictEqual(st.read().lambda, -4, "a legitimate negative λ was clamped away by the reader");
  assert.strictEqual(st.read().reabsorbBar, 1, "an out-of-range bar survived the read");

  // BOTH ENDS, BY NAME — the bounds are retyped on this side of the repo line because the door
  // reaches here as prose rather than as a package, so widening one side alone re-opens the drift.
  assert.strictEqual(st.LAMBDA_MIN, -6, "autobot's λ floor is no longer the door's");
  assert.strictEqual(st.LAMBDA_MAX, 6, "autobot's λ ceiling is no longer the door's");
  fs.writeFileSync(st.FILE(), JSON.stringify({ lambda: -40 }));
  assert.strictEqual(st.read().lambda, -6, "a value below the dial's floor was not brought to it");
  fs.writeFileSync(st.FILE(), JSON.stringify({ lambda: 40 }));
  assert.strictEqual(st.read().lambda, 6, "a value above the dial's ceiling was not brought to it");

  // ── THE WINDOW IS THE FOURTH FIELD (RFC-101 §3.5) — ITS BOUNDS PINNED AT THIS END TOO ─────────
  //
  // Same reason, stated once by λ above and true of every field on this file: the bounds are retyped
  // on this side because the door reaches here as prose rather than as a package, so widening one
  // side alone re-opens the drift that drew λ at −6 while the scheduler graded it at 0 for a day.
  //
  // AND ZERO IS A VALUE, NOT A REFUSAL. "I can stop this" is half of what the control is for, so a
  // floor of 1 would make the off position unreachable from the dial that owns it — this asserts the
  // floor IS zero rather than merely that zero survives.
  assert.strictEqual(st.WINDOW_MIN, 0, "the window's floor is no longer zero — his off switch has gone");
  assert.strictEqual(st.WINDOW_MAX, 365, "autobot's window ceiling is no longer the door's");
  fs.writeFileSync(st.FILE(), JSON.stringify({ window: -5 }));
  assert.strictEqual(st.read().window, 0, "a negative window was not brought to the floor");
  fs.writeFileSync(st.FILE(), JSON.stringify({ window: 9999 }));
  assert.strictEqual(st.read().window, 365, "a window above the ceiling was not brought to it");
  fs.writeFileSync(st.FILE(), JSON.stringify({ window: 30.6 }));
  assert.strictEqual(st.read().window, 31, "the window is in whole days and was not rounded");
  fs.writeFileSync(st.FILE(), JSON.stringify({ lambda: 5, window: 30 }));
  st.write({ lambda: 2 });
  assert.strictEqual(st.read().window, 30, "writing λ erased the window — the merge is missing the fourth owner");
  st.write({ window: 0 });
  assert.strictEqual(st.read().window, 0, "zero did not land — the off position must be writable through the merge");

  // THE GUARD WAS ON SIGN AND HAD TO BE ON ZERO — `!(den > 0)` returned 1 for EVERY negative-λ
  // reading, which the old clamp hid completely. This is the assertion that would have caught it.
  for (const lambda of [-6, -3, -1]) {
    const r = [0.3, 0.5, 0.7, 0.9].map((now) => st.staleness({ now, since: 0.2, lambda }));
    assert.ok(r.every((v) => v > 0 && v < 1), `λ=${lambda} graded flat at a boundary value — the denominator guard is testing sign, not zero`);
    for (let i = 1; i < r.length; i++)
      assert.ok(r[i] > r[i - 1], `λ=${lambda} is not monotone rising: a hold read FRESHER the longer it sat (${r.join(" ")})`);
  }
  // …and the case the guard actually exists for still answers: absorbed AT the cliff has no life left.
  assert.strictEqual(st.staleness({ now: 1, since: 1, lambda: -3 }), 1, "absorbed at the cliff did not read as spent");

  fs.writeFileSync(st.FILE(), "{ not json");
  assert.strictEqual(st.read().lambda, st.DEFAULTS.lambda, "a corrupt file is not the defaults");
  ok("THE READER'S RANGE IS THE DIAL'S RANGE, NEGATIVE HALF INCLUDED — ±6 survive the read, ±40 are brought to the bounds, every negative λ grades monotone rising rather than flat at 1, absorbed-at-the-cliff still reads spent, and a corrupt file falls back to the defaults rather than to NaN");
}

// ── 9 · RFC-100 §3 · WEIGHT IS ROT SPEED, λ IS SHAPE — AND THE SPLIT IS THE POINT ─────────────
// The design's first pass fused them as `λ_row = w·λ` and his correction separated them an hour
// later. Fusing is not a smaller version of the same thing: it changes the CURVE'S PROFILE per row,
// which makes the dial mean something different for every hold and makes the one curve drawn on the
// Loaded Context page a lie about all but one of them. So the assertion is not "weight raises the
// reading" — it is "weight raises the reading AND leaves the shape alone", and the second half is
// what the fused version would fail.
{
  const S = (opts) => st.staleness({ now: 0.6, since: 0.2, lambda: 3, ...opts });
  const plain = S({});
  assert.ok(near(S({ weight: 1 }), plain), "weight 1 is not the unweighted reading");
  assert.ok(near(S({ weight: 2 }), Math.min(1, plain * 2)), `weight did not multiply the reading: ${S({ weight: 2 })} vs ${plain * 2}`);
  assert.strictEqual(S({ weight: 9 }), 1, "a heavy reading did not clamp at 1");
  // THE SHAPE IS UNTOUCHED — the falsifier for the fused formula, and it needs two points to see.
  // Under `λ_row = w·λ` the RATIO between two positions changes with the weight; under `min(1, w·S)`
  // it is exactly the weight, at every position, until the clamp. One point cannot tell them apart.
  const at = (p, weight) => st.staleness({ now: p, since: 0.1, lambda: 3, weight });
  const r1 = at(0.4, 2) / at(0.4, 1);
  const r2 = at(0.55, 2) / at(0.55, 1);
  assert.ok(near(r1, 2, 0.001) && near(r2, 2, 0.001), `the weight bent the curve instead of scaling it: ${r1} vs ${r2}`);
  // AND THE PINNED POINTS ARE UNAFFECTED, because they are all w=1 — the claim's own note.
  assert.ok(near(st.staleness({ now: 0.9, since: 0.2, lambda: 3 }), 0.71));
  // A HAND-WRITTEN FOOT IS CLAMPED: the weight comes out of markdown an author typed, and a weight of
  // 500 would park a row permanently at the re-absorb bar.
  assert.strictEqual(st.weigh(0.1, 500), st.weigh(0.1, 10), "an absurd weight was not clamped to the band");
  assert.strictEqual(st.weigh(0.1, -3), 0.1, "a negative weight was not treated as 1");
  assert.strictEqual(st.weigh(0.1, 0), 0.1, "a zero weight was not treated as 1");
  ok("WEIGHT MULTIPLIES THE READING AND LEAVES THE SHAPE ALONE — the ratio between two weighted and unweighted positions is exactly the weight at both, which is the one check that tells `min(1, w·S)` apart from the fused `λ_row = w·λ` it replaced");
}

assert.strictEqual(
  fs.existsSync(LIVE) ? fs.readFileSync(LIVE, "utf8") : "absent",
  liveBefore,
  "this suite wrote the USER'S knob file",
);
ok("his own staleness.json is untouched — the suite that writes a knob must never hold the keys to the real one");

console.log(`\n${n} checks passed — RFC-100 §3: one equation, one knob, one home\n`);
