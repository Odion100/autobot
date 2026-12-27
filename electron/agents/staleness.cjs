// RFC-100 §3 — ATTENTION STALENESS: ONE EQUATION, ONE KNOB, ONE HOME.
//
// A held concept is delivered at some point in the window and decays from there. Attention-cost
// density rises toward the cliff — `c(p) = e^(λp)` — so a hold's staleness is the fraction of its
// OWN possible remaining life that has been spent:
//
//     S = (e^(λ·p_now) − e^(λ·p_d)) / (e^λ − e^(λ·p_d))        p_d = window position at last delivery
//
// NORMALIZED PER HOLD, which is the whole reason it is not a plain curve read at p_now: every hold
// is measured against its own absorption point, so approaching the cliff cannot inflate the entire
// set together. That is what makes an injection storm before a boundary structurally impossible —
// and the boundary re-delivers anyway, so a storm would be paying twice for one thing.
//
// WHAT λ DOES AND DOES NOT DO. It shapes the GAUGE: what a row displays, and how MUCH a moment
// sends for a given hold. It never shapes the ORDER — §4's sort is least-recently-delivered, read
// off the ledger's clock, which is why no constant can make the delivery order storm. An
// implementation that sorts by S has broken `c-the-cliff-never-bursts` while looking like it
// implements this file.
//
// ONE HOME, because the user's dial and the scheduler's grading must be one number: the Loaded
// Context surface draws this curve and carries the knob (systemview, RFC-100 slice 7, through a hub
// door onto this same file), and the scheduler reads the file. Two copies of λ is two curves, and
// the disagreement would be invisible — the drawing would be right and the grading would be wrong.
const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = () => process.env.AUTOBOT_CONTEXT_DIR || path.join(os.homedir(), ".autobot", "context");
const FILE = () => path.join(DIR(), "staleness.json");

// λ = 3 IS THE DEFAULT AND IT EXISTS TO BE TURNED — the RFC declines to claim the value on purpose.
// It is the value the pinned test points were computed at, so changing it here changes what the
// proof asserts, which is the right coupling: the pins ARE the equation's contract.
//
// `reabsorbBar` lives in this file and belongs to slice 4 (the big clock). It is declared here
// because the FILE is the shared surface — systemview's dial writes `{lambda, reabsorbBar}` as one
// object — and a reader that dropped the field it does not use would erase the other side's setting
// on its next write.
const DEFAULTS = { lambda: 3, reabsorbBar: 0.75, maxDelta: 25, window: 0 };

// λ'S RANGE IS THE DIAL'S, AND IT IS HALF NEGATIVE — which this side got wrong until 2026-12-26.
// systemview's door declares `LAMBDA_MIN = -6` / `LAMBDA_MAX = 6` (`api/staleness.js`) and its own
// pin certifies ±6 as VALUES rather than refusals, so a negative λ is a legitimate thing for the
// file to hold. This file used to clamp to [0, 20] on the premise — written in a comment here — that
// "a dial can only send what its range allows". Slice 7 made that premise false, and the clamp then
// did the exact harm the module's header warns about: the window drew the row at λ=-6 and the
// scheduler graded it at λ=0 (measured on one ledger entry absorbed at .2 and read at .9 — the
// window draws .99318, this side graded .87500). The whole negative half of the knob disagreed
// across the repo line, silently, which is what `c-one-equation-two-surfaces` says cannot happen.
//
// The bounds are RETYPED rather than imported because the door is in another repo and reaches this
// one as prose, not as a package — so they are pinned at both ends by `tests/staleness.js`, and the
// comment naming the door is the only thing tying them together. Widening one side alone re-opens
// the drift.
//
// AND NEGATIVE λ DOES NOT INVERT THE CURVE, which is what the old comment feared: at λ<0 both the
// numerator and the denominator of the gauge go negative, the ratio stays positive, and the cost
// still RISES monotonically in p — it front-loads instead of back-loading (fast-early-then-flat).
// Measured across [-6, 6]: every reading is monotone in p. The fear was arithmetic that was never
// checked.
const LAMBDA_MIN = -6;
const LAMBDA_MAX = 6;
const dialRange = (v) => Math.max(LAMBDA_MIN, Math.min(LAMBDA_MAX, Number(v)));

// Δ — HIS FIRE DISTANCE, the third field (his design, 2026-12-26: "I should be able to control
// what the delta is"). Window-percent points a held row may drift past its foot before it fires:
// `w × (now − foot) × 100 ≥ maxDelta`. The band is the dial's own (systemview `clampBaseDelta`,
// delta.js — 1..50, junk → 25), retyped here exactly as λ's bounds are retyped, pinned both ends.
const DELTA_MIN = 1;
const DELTA_MAX = 50;
const deltaRange = (v) => Math.max(DELTA_MIN, Math.min(DELTA_MAX, Number(v)));

// THE WINDOW — RFC-101 §3.5, the fourth field, in DAYS. How long a store record may go unreached
// before the sweep takes it. His words when he set the design: "I can speed up how quick they get
// deleted… turn it off, turn it on, change how many days" — so the unit is the one he said, and the
// dial reads in the same unit it is stored in rather than converting at one end.
//
// ZERO IS A REAL POSITION AND IT MEANS NO CLOCK (§3.5), which is why the range starts there rather
// than at one: "I can stop this" is half of what the control is for, and a floor of 1 would make the
// off position unreachable from the dial that is supposed to own it.
//
// AND IT DEFAULTS TO OFF — my call, recorded here rather than escalated, because the plan says what
// the field IS and not what it starts at. The clock DELETES, and a destructive default that nobody
// chose is the one kind of default worth refusing to write: this ships the mechanism inert, and the
// store starts expiring on the turn he makes, not on the release. The horizon guard below is the
// second belt and not a substitute for this one — it protects the first runs after he turns it on,
// which is a different failure from shipping it already running.
const WINDOW_MIN = 0;
const WINDOW_MAX = 365;
const windowRange = (v) => Math.max(WINDOW_MIN, Math.min(WINDOW_MAX, Math.round(Number(v))));

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The knob, with every missing or malformed field falling back to the default rather than to NaN. */
function read() {
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { raw = null; }
  const o = raw && typeof raw === "object" ? raw : {};
  const lambda = num(o.lambda);
  const bar = num(o.reabsorbBar);
  const delta = num(o.maxDelta);
  const win = num(o.window);
  return {
    // CLAMPED, NOT REFUSED — the door refuses loudly and this side is the reader of a file a human
    // can edit by hand, so an out-of-range value here is brought into range rather than thrown.
    lambda: lambda === null ? DEFAULTS.lambda : dialRange(lambda),
    reabsorbBar: bar === null ? DEFAULTS.reabsorbBar : Math.max(0, Math.min(1, bar)),
    maxDelta: delta === null ? DEFAULTS.maxDelta : deltaRange(delta),
    window: win === null ? DEFAULTS.window : windowRange(win),
  };
}

/**
 * Set the knob — a MERGE over the file, never a replace.
 *
 * The two fields have two owners (the λ dial is systemview's, the bar is the scheduler's), so a
 * write that replaced the object would let whichever side wrote last erase the other's setting. That
 * failure is silent and looks exactly like "the dial didn't save".
 */
function write(patch = {}) {
  const cur = read();
  // EVERY FIELD IS CARRIED OR IT IS ERASED — this literal is the merge contract, and a field added
  // to `read()` but not here would be deleted by the next write of any OTHER field, silently. Four
  // owners now: λ is the dial's, the bar is the scheduler's, Δ is his fire distance, and the window is
  // the store's own clock (RFC-101 §3.5) — added to both halves in one edit, because this comment is
  // the warning and writing the reader alone is the failure it describes.
  const next = {
    lambda: num(patch.lambda) === null ? cur.lambda : dialRange(patch.lambda),
    reabsorbBar: num(patch.reabsorbBar) === null ? cur.reabsorbBar : Math.max(0, Math.min(1, Number(patch.reabsorbBar))),
    maxDelta: num(patch.maxDelta) === null ? cur.maxDelta : deltaRange(patch.maxDelta),
    window: num(patch.window) === null ? cur.window : windowRange(patch.window),
  };
  try {
    fs.mkdirSync(DIR(), { recursive: true });
    fs.writeFileSync(FILE(), JSON.stringify(next, null, 2));
  } catch (e) {
    return { ok: false, why: String((e && e.message) || e) };
  }
  return { ok: true, ...next, file: FILE() };
}

/**
 * S for one hold — 0 to 1, or NULL when the absorption point is not known.
 *
 * `null` IS A THIRD ANSWER AND IT IS NOT 1. Slice 1 writes `p: null` on every delivery whose door
 * did not observe the window position, precisely so that unknown and start-of-window stay different
 * facts; collapsing unknown to 1 here would undo that at the one place it was for. The grader above
 * reads null as "send the whole thing", which is conservative in the direction that cannot cause a
 * mistake — the cost of over-sending is tokens, and the cost of under-sending is an agent acting on
 * a paraphrase of a rule it was never re-handed.
 *
 * A BOUNDARY CROSSING WRAPS TO 1. When `now` is behind `since`, the window restarted — a compaction
 * happened between the delivery and this read — and the honest reading is that the hold's whole life
 * was spent, not that it went backwards. Without this the subtraction goes negative and the clamp
 * below would report a freshly-compacted hold as the freshest thing in the set.
 */
function staleness({ now, since, lambda, weight = 1 } = {}) {
  const p = num(now);
  const d = num(since);
  if (p === null || d === null) return null;
  const L = num(lambda) === null ? read().lambda : dialRange(lambda);
  const a = Math.max(0, Math.min(1, p));
  const b = Math.max(0, Math.min(1, d));
  if (a < b) return 1; // already maximal; a weight cannot make it more than spent
  // λ→0 DEGRADES TO THE PLAIN RELATIVE DELTA, and it has to be special-cased rather than left to the
  // arithmetic: at λ exactly 0 every exponential is 1 and the expression is 0/0. The limit is the
  // linear reading, which is also the sanity check on the whole curve — a flat cost density means
  // staleness is simply how far through the remaining window you are.
  if (L === 0) return weigh(b >= 1 ? 1 : Math.max(0, Math.min(1, (a - b) / (1 - b))), weight);
  const eb = Math.exp(L * b);
  const den = Math.exp(L) - eb;
  // THE GUARD IS ON ZERO, NOT ON SIGN — and `!(den > 0)` was the defect the [0, 20] clamp hid. The
  // case this catches is `b >= 1`: absorbed AT the cliff, where `eb === Math.exp(L)` and there is no
  // life left to spend a fraction of. At λ<0 the denominator is legitimately NEGATIVE (so is the
  // numerator, and the ratio comes out right), so a sign test reported every negative-λ reading as
  // 1 — maximal staleness for every hold, the moment the knob went left of zero. systemview's gauge
  // already guards `den === 0`; this is that same guard, which is the point of one equation per side.
  if (den === 0 || !Number.isFinite(den)) return 1;
  return weigh(Math.max(0, Math.min(1, (Math.exp(L * a) - eb) / den)), weight);
}

/**
 * RFC-100 §3 — WEIGHT IS ROT SPEED, λ IS SHAPE, AND THEY STAY SEPARATE.
 *
 * `S_row = min(1, w·S)` — the weight multiplies the READING, never the exponent. That split is the
 * design's, corrected after a first pass fused them as `λ_row = w·λ`: fusing changes the CURVE'S
 * PROFILE per row, which makes the dial mean something different for every hold and makes the one
 * drawn curve on the Loaded Context page a lie about all but one of them.
 *
 * TWO KNOBS, TWO HOMES, TWO MOMENTS: weight is authored in a document's foot at planning time (a
 * decision about the work — how fast THIS rots), λ is operated from the page at run time (a tuning of
 * the system — how cost distributes across the window, one shape for every row).
 *
 * AND IT NEVER TOUCHES THE SORT OR THE BUDGET. Those are the no-burst guarantee, and a weight that
 * jumped the queue is how storms return. It bends the clock, never the queue.
 */
const weigh = (S, weight) => {
  const w = Number.isFinite(weight) && weight > 0 ? Math.min(10, Math.max(0.1, weight)) : 1;
  return w === 1 ? S : Math.min(1, S * w);
};

/**
 * HOW MUCH A HOLD EARNS AT THIS MOMENT — the grading half of §4, and the only thing λ decides.
 *
 * Three tiers, and the RFC leaves their boundaries to the builder ("no threshold that triggers
 * injection — the sort and the budget are the whole scheduler"): thirds, because the three payloads
 * are nothing / the author's sentence / the clipped body, and an even split is the reading that
 * needs no further justification. They are not a gate — a `pointer` row still prints its ADDRESS, so
 * no tier can cost an agent the knowledge that it holds something.
 */
const POINTER = "pointer", SENTENCE = "sentence", CLIP = "clip";
function earns(S) {
  if (S === null) return CLIP; // unknown absorption → the whole thing; see `staleness`
  if (S < 1 / 3) return POINTER;
  if (S < 2 / 3) return SENTENCE;
  return CLIP;
}

module.exports = { read, write, staleness, weigh, earns, DEFAULTS, LAMBDA_MIN, LAMBDA_MAX, DELTA_MIN, DELTA_MAX, WINDOW_MIN, WINDOW_MAX, FILE, POINTER, SENTENCE, CLIP };
