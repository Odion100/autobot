// THE RECORD IS THE PRODUCT — RFC-102 §6.
//
// This is the store the ask writes into, and it is built BEFORE anything asks, which is the RFC's
// own ordering and its stated reason: "the record surface for answers, before the asking, so no
// answer is ever thrown away". An ask that fires with nowhere to land throws its answer away
// INVISIBLY — the one failure nobody would ever see, since the asking would look like it worked.
//
// WHY THE RECORD MATTERS MORE THAN THE QUESTION. The line in §3 is derived off closed runs, but
// whether the asking is EARNING anything is only knowable from answers. If the answer evaporates the
// line can never be tuned and the asking has no end condition — it just nags forever.
//
// AND THE AGENT ANSWERING IS THE WEAKEST AVAILABLE WITNESS: it is the agent that skipped the run,
// and "that was just an errand" is the answer that costs it nothing. So the CLAIM is recorded and
// the FOLLOW-THROUGH is what scores — §6 is explicit that if every no counted as a catch, the line
// would drive to zero.
//
// WHERE IT LIVES. Its own file, because it owns its own persistence and its own lifecycle — a reader
// of data worklist.cjs already holds (the line) stayed in worklist.cjs for the opposite reason.
//
// THE STORE PATH IS RESOLVED PER CALL, never once at load. worklist.cjs reads its DIR at module load
// and Test.js's own header calls that a hole it had to work around — a spec that pins the env after
// requiring anything in the chain silently writes the real store. Per-call costs one join.
const fs = require("fs");
const os = require("os");
const path = require("path");

// A CALLER THAT PINNED THE RUN STORE HAS PINNED THIS ONE TOO — and this is not a convenience, it is
// a defect fixed by measurement. A peer session probing this module an hour after it was written
// pinned `AUTOBOT_WORKLISTS_DIR` and `AUTOBOT_CONTEXT_DIR` — carefully, deliberately, both of the
// scratch names this system has — and still wrote four rows into the REAL store, because the pin for
// THIS store was a third name nobody could have known to look for. An agent doing exactly the right
// thing polluted production, which makes the name the bug and not the agent.
//
// So the fallback chain is: the explicit pin, then the RUN store's own scratch (these rows are about
// runs, so a scratch run store that still reaches the real ask store is incoherent anyway), then the
// real path. Resolved per call, never once at module load — worklist.cjs does the latter and Test.js's
// header calls it a hole it had to work around.
const FILE = () => {
  if (process.env.AUTOBOT_RUN_ASKS) return process.env.AUTOBOT_RUN_ASKS;
  if (process.env.AUTOBOT_WORKLISTS_DIR) return path.join(process.env.AUTOBOT_WORKLISTS_DIR, "run-asks.json");
  return path.join(os.homedir(), ".autobot", "run-asks.json");
};

// HOW LONG AN ASK WAITS BEFORE SILENCE IS RECORDED AS SILENCE. §6: "an answer that never arrives is
// recorded as unanswered, not as missing — silence is its own row." The window exists because an
// unanswered ask and an ask asked ten seconds ago are the same row on disk, and only the clock tells
// them apart; two hours is long enough that a working agent is not written down as silent while it
// is still mid-answer, short enough that the row settles the same day it was asked.
const SILENCE_AFTER_MS = 2 * 60 * 60 * 1000;

const read = () => {
  try {
    const j = JSON.parse(fs.readFileSync(FILE(), "utf8"));
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
};

const save = (rows) => {
  try {
    fs.mkdirSync(path.dirname(FILE()), { recursive: true });
    // BOUNDED, and the CAP DROPS THE OLDEST. The population this feeds is the answers, and an
    // unbounded append-only file on a path every idle tick can reach is a leak with a long fuse.
    // 500 rows is far more than any line needs and small enough to read whole.
    fs.writeFileSync(FILE(), JSON.stringify(rows.slice(-500), null, 2));
  } catch {}
};

const slotOf = (session) => {
  const m = /^session:([^:]+):/.exec(String(session || ""));
  return m ? m[1].toLowerCase() : String(session || "").toLowerCase();
};

// THE ROW IS WRITTEN WHEN THE QUESTION IS ASKED, not when it is answered — that is the whole point of
// this slice landing first. `saw` is the evidence the ask shows (§5: "it shows what it saw"), and
// `line` is §3's reading AT THE TIME, carried with the population and percentile it came off, because
// §3 says the line is derived and never stored and this row is the only thing on any surface that can
// hold it to that. A row carrying a bare number would record a threshold and not a derivation.
function ask({ session = "", slot = "", saw = null, line = null, at = 0, id = "" } = {}) {
  const rows = read();
  const row = {
    id: String(id || `ask-${Date.now().toString(36)}-${rows.length}`),
    at: Number(at) > 0 ? Number(at) : Date.now(),
    slot: String(slot || slotOf(session)),
    session: String(session || ""),
    saw: saw && typeof saw === "object" ? { ...saw } : null,
    line: line && typeof line === "object" ? { ...line } : null,
    answer: null,
    outcome: null,
  };
  rows.push(row);
  save(rows);
  return row;
}

const withRow = (id, fn) => {
  const rows = read();
  const i = rows.findIndex((r) => r && String(r.id) === String(id));
  if (i < 0) return null;
  const next = fn(rows[i]);
  if (!next) return null;
  rows[i] = next;
  save(rows);
  return next;
};

// THE AGENT'S CLAIM, recorded as a claim and nothing more. It is not scored here and must not be:
// §6's whole argument is that the answer is testimony from the party with an interest, and the
// scoring waits for what the agent DOES next.
function answer(id, { text = "", at = 0 } = {}) {
  return withRow(id, (r) => ({
    ...r,
    answer: { text: String(text || "").slice(0, 400), at: Number(at) > 0 ? Number(at) : Date.now() },
  }));
}

// A CATCH, SELF-CONFIRMED BY ACTION — §6: "asked, answered no, and then opened a run → a catch,
// self-confirmed by action, nobody adjudicates." Nobody adjudicates is the load-bearing half: the
// scoring reads an event that already exists (a run opened) rather than anybody's judgment of
// whether the errand deserved one.
//
// IT DOES NOT REQUIRE AN ANSWER. An agent that says nothing and then opens a run has made the same
// admission more cheaply, and refusing to score that would make silence the profitable reply.
function openedRun(id, { source = "", at = 0 } = {}) {
  return withRow(id, (r) =>
    r.outcome && r.outcome !== "unanswered"
      ? r // already settled: a second run does not score twice
      : {
          ...r,
          outcome: "catch",
          outcomeAt: Number(at) > 0 ? Number(at) : Date.now(),
          followedWith: String(source || "") || undefined,
        },
  );
}

// SETTLING, AT THE NEXT IDLE. Two different rows settle here and they mean opposite things:
//
//   answered, nothing opened, the session went quiet  → a CLEAN NO, and §6 says what it is evidence
//     of: the line sits too low. The agent was right and the question was wasted.
//   never answered at all                             → UNANSWERED. Silence is its own row; it is
//     not a clean no, because nothing was claimed, and it is not missing, because the ask happened.
//
// Returns the rows it changed, so a caller can say what it settled rather than asserting it did.
function settle({ slot = "", now = 0, silenceAfterMs = SILENCE_AFTER_MS } = {}) {
  const want = String(slot || "").toLowerCase();
  const at = Number(now) > 0 ? Number(now) : Date.now();
  const rows = read();
  const changed = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.outcome) continue;
    if (want && String(r.slot || "").toLowerCase() !== want) continue;
    if (r.answer) {
      rows[i] = { ...r, outcome: "clean-no", outcomeAt: at };
      changed.push(rows[i]);
    } else if (at - Number(r.at) >= Number(silenceAfterMs)) {
      rows[i] = { ...r, outcome: "unanswered", outcomeAt: at };
      changed.push(rows[i]);
    }
  }
  if (changed.length) save(rows);
  return changed;
}

// THE ROWS A SURFACE DRAWS. Newest first, because a reader asking what happened wants the last ask
// before the first one.
//
// THE TIE IS BROKEN, AND IT HAD TO BE — THIRD INSTANCE OF THIS DEFECT IN ONE DAY. Two asks written
// in the SAME MILLISECOND leave `at` tied, and a newest-first sort then has nothing to order by: the
// gate caught this suite reading a settled row where it meant the newest one, and it passed on every
// standalone run because the two writes happened to straddle a millisecond. The same bug was fixed in
// `liveRunsFor` this morning and found by a reviewer in `ambient-open-run` the day before — a
// comparison whose quantity is too coarse for the case. The id carries its own base36 stamp AND the
// row index it was written at, so descending id is insertion order descending: not MEANINGFUL
// ordering, but STABLE ordering, which is the whole requirement — the same set must answer the same
// way across processes.
function rowsFor(slot = "") {
  const want = String(slot || "").toLowerCase();
  return read()
    .filter((r) => r && (!want || String(r.slot || "").toLowerCase() === want))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0) || String(b.id).localeCompare(String(a.id)));
}

// THE ASK STILL IN FLIGHT for this agent, if any — what an answer arriving now belongs to, and what
// the scorer has to settle before asking again. Newest unsettled row.
function openAskFor(slot = "") {
  return rowsFor(slot).find((r) => !r.outcome) || null;
}

// WHAT THE ASKING HAS EARNED, derived and never stored, like the line it tunes. A caller showing
// these beside the line is showing whether the question is worth asking at all.
function tallyFor(slot = "") {
  const rows = rowsFor(slot);
  const count = (o) => rows.filter((r) => r.outcome === o).length;
  return {
    asked: rows.length,
    catches: count("catch"),
    cleanNos: count("clean-no"),
    unanswered: count("unanswered"),
    openAsks: rows.filter((r) => !r.outcome).length,
  };
}

// ── RFC-102 §4 · THE BAND, AND THE THREE ZONES ────────────────────────────────────────────────────
//
// A THRESHOLD CENSORS ITS OWN SAMPLING — §4's whole argument. Ask only at or above N and every later
// observation is at or above N, so the number can ratchet up and never come back down. What answers
// give is a BOUNDARY WITH A FUZZY REGION around it, never an average: an average over answers
// sitting on both sides of the thing being measured means nothing.
//
// So the band IS the sampling region, and the three zones follow from that rather than from taste:
//   below  — silent, an errand, free BY MEASUREMENT rather than by rule
//   inside — asks; the only place an answer carries information
//   above  — nudges without asking; the answer is known, so asking spends a turn to learn nothing
//
// WHERE IT LIVES, and the coupling is deliberate: the band needs the LINE (worklist's population,
// §3) and the ANSWERS (this module's rows, §6). It sits with the ask because it is the asking's own
// parameter — runs do not read asks, asks read runs, and putting it in worklist.cjs would make the
// run store require the ask store to answer a question about asking. One direction, kept.
//
// ── THE TWO NUMBERS THIS BUILD HAD TO DECLARE, recorded here where they can be walked back ──
//
// d-the-half-width-starts-at-two-files: the band opens at ±2 FILES around the line and narrows by
// one file every 5 settled answers, floored at 0. Two because the quantity is files (§6's declared
// one) and a one-file band around a small line is barely a region at all — at a line of 2 it would
// sample 1–3 and nothing else. Narrowing to 0 is a real limit and not a bug: the band collapses onto
// the boundary itself, which is §4's own promise that "the asking reduces with nobody switching it
// off".
//
// d-narrowing-counts-SETTLED-answers-not-asks: an UNANSWERED ask taught nothing, and counting it
// would narrow the band on silence — the asking would quiet itself down precisely because nobody
// replied, which is the one failure mode that looks identical to success. So `asked` is not the
// clock; catches + clean-nos are.
const BAND_HALF_START = 2;      // files, each side of the line
const BAND_NARROW_EVERY = 5;    // settled answers per file of narrowing

// ── RFC-102 §7 · THE FEEDBACK — raise, drop, floor ────────────────────────────────────────────────
//
// A clean answer RAISES the line: the question was wasted, so wait longer next time. A DROUGHT lowers
// it: nothing caught in a long while means either nothing is happening or the line has drifted above
// the behaviour, and lowering is how those two are told apart. A FLOOR bounds it, because annoyance
// is a budget and a line driven to zero chasing a catch has stopped being a reminder.
//
// THE DROUGHT IS WHAT STOPS A REPUTATION LOCKING IN, which is §7's own reasoning and the thing this
// would get wrong by omission: an agent never caught is asked less, so is caught less, so is asked
// even less. A long quiet stretch is itself the trigger to look again, so TRUST DECAYS RATHER THAN
// COMPOUNDS. Without the drought this is a spiral with a one-way valve.
//
// ── DERIVED, NEVER STORED, and that constraint is what shapes the whole mechanism ──
//
// §3 says the line is derived and names the reason: "a stored threshold is a number that was true
// once." So the feedback cannot keep a mutable line and nudge it — there is nothing to nudge. What it
// does instead is derive the PERCENTILE from the ask record itself: the clean streak since the last
// catch raises it, the time since the last catch lowers it, and the line is read off the population at
// whatever percentile that arithmetic lands on. Same inputs, same answer, every time, with nothing
// kept between calls.
//
// ── d-the-floor-is-on-the-percentile-NOT-the-file-count ──
//
// The obvious reading of "it stops at a floor" is a floor in FILES — never ask about work smaller
// than N. It is wrong here, and the reason is §3: the line is derived OFF THE POPULATION. A file
// floor that outranks a population saying otherwise is a stored threshold wearing a floor's name —
// exactly the thing §3 refuses — and on an agent whose real work is small it would override the data
// permanently. So the floor bounds HOW FAR THE FEEDBACK MAY DRIVE THE PERCENTILE DOWN. The driving
// stops; the population is never overridden. (The zero-file turn is already silent by
// d-the-silent-zone-can-never-be-empty, which is a different guarantee and lives in the band.)
//
// ── THE FOUR NUMBERS §7 LEAVES TO THE BUILDER, each named by the design ──
//
// "how clean"  — RAISE_EVERY: 3 consecutive clean answers per step. Three rather than one because a
//                single clean answer is one agent's word about its own errand, and §6 already calls
//                the agent answering the weakest available witness.
// "how long"   — DROUGHT_MS: 7 days without a catch per step. A week is long enough that a quiet
//                stretch is a fact about behaviour rather than about a weekend.
// "how low"    — FLOOR_PCT: the 5th percentile. Below that the line sits in the contaminated tail §3
//                warns about, where a careful agent's one-file run collapses it toward zero.
// the step     — STEP_PCT: 5 points, so a raise and a drop are the same size and neither outruns the
//                other by construction.
//
// THERE IS NO CEILING AS POLICY, only arithmetic (100). §7 is explicit that the drought is the
// counterweight to raising — adding a second bound on top would be a knob the design did not ask for,
// and it would mask whether the drought is doing its job.
const RAISE_EVERY = 3;                       // consecutive clean answers per step up
const DROUGHT_MS = 7 * 24 * 60 * 60 * 1000;  // without a catch, per step down
const FLOOR_PCT = 5;                         // how low the feedback may drive it
const STEP_PCT = 5;                          // points per step, same size both ways

// WHAT THE RECORD SAYS THE PERCENTILE SHOULD BE — pure arithmetic over §6's rows, so a reader can
// check it by hand and a caller can ask for the reasoning rather than being handed a number.
function feedbackOf(slot = "", { now = 0, base } = {}) {
  const rows = rowsFor(slot).slice().sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
  const at = Number(now) > 0 ? Number(now) : Date.now();
  const start = base === undefined ? require("./worklist.cjs").LINE_PERCENTILE : Number(base);

  // THE CLEAN STREAK IS SINCE THE LAST CATCH, walking backwards: a catch ENDS a streak, which is the
  // whole point of counting it this way — the raising is a statement about an unbroken run of wasted
  // questions, not about a lifetime ratio that one old catch could never recover from.
  let cleanStreak = 0;
  let lastCatchAt = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const o = rows[i] && rows[i].outcome;
    if (o === "catch") { lastCatchAt = Number(rows[i].outcomeAt || rows[i].at) || 0; break; }
    if (o === "clean-no") cleanStreak++;
    // `unanswered` breaks nothing and counts for nothing: silence is not an answer, and treating it
    // as one is the same mistake the band's narrowing refuses to make.
  }

  // THE DROUGHT RUNS FROM THE LAST CATCH — or, with no catch ever, from the FIRST ASK. Not from the
  // epoch and not from now: an agent that has never been asked has no drought, because nothing has
  // been quiet; an agent asked ten times and never caught has been quiet for exactly that long.
  const firstAskAt = rows.length ? Number(rows[0].at) || 0 : 0;
  const droughtFrom = lastCatchAt || firstAskAt;
  const droughtMs = droughtFrom ? Math.max(0, at - droughtFrom) : 0;

  const raise = Math.floor(cleanStreak / RAISE_EVERY) * STEP_PCT;
  const drop = Math.floor(droughtMs / DROUGHT_MS) * STEP_PCT;
  const raw = start + raise - drop;
  const percentile = Math.min(100, Math.max(FLOOR_PCT, raw));
  return {
    base: start,
    percentile,
    raise,
    drop,
    cleanStreak,
    droughtMs,
    lastCatchAt: lastCatchAt || null,
    // SAID OUT LOUD, so a reader can tell a line that was bounded from one that landed there. A floor
    // nobody can see is indistinguishable from a coincidence.
    floored: raw < FLOOR_PCT,
    floor: FLOOR_PCT,
  };
}

function bandOf(slot = "", { percentile, now = 0 } = {}) {
  const who = String(slot || "");
  // §7 — THE PERCENTILE IS THE FEEDBACK'S, unless a caller forces one. Forcing is for proofs and for
  // asking "what would the line be at X"; nothing in the live path passes it, so the live band always
  // reflects the record. The feedback rides the band rather than sitting beside it because every
  // reader of the band needs the fed number, and two doors would be two answers.
  const fb = feedbackOf(who, { now, ...(percentile === undefined ? {} : { base: percentile }) });
  const base = require("./worklist.cjs").lineFor(who, { percentile: fb.percentile });
  const t = tallyFor(who);
  const settled = (Number(t.catches) || 0) + (Number(t.cleanNos) || 0);
  const half = Math.max(0, BAND_HALF_START - Math.floor(settled / BAND_NARROW_EVERY));
  // NO POPULATION, NO BAND. §3's line is null until closed runs carrying a cost accumulate, and a
  // caller reading null must ask NOTHING — which is also the safe direction, and the reason this
  // returns the nulls rather than substituting a default nobody chose.
  if (base.line === null || base.line === undefined) {
    return { ...base, low: null, high: null, half, settled, feedback: fb };
  }
  return {
    ...base,
    // d-the-silent-zone-can-never-be-empty — CAUGHT BY THE WIRE DOOR, not reasoned about. The floor
    // was 0, so at a line of 2 with a half-width of 2 the band ran 0–4 and NOTHING was below it: a
    // turn that changed no files at all fell INSIDE the band and got asked about. That is §4's
    // "free by measurement rather than by rule" broken by arithmetic — the silent zone, the one
    // behaviour the agent never has to spend anything on, had quietly ceased to exist.
    //
    // The floor is 1 because zero changed files is not an errand, it is not work: there is nothing
    // for an answer to be about. So the silent zone always contains at least 0, whatever the line.
    low: Math.max(1, base.line - half),
    high: base.line + half,
    half,
    settled,
    feedback: fb,
  };
}

// WHICH ZONE A PIECE OF WORK FALLS IN — the one function the asking consults, so the three
// behaviours cannot drift apart across call sites. null when there is no band or no measurement:
// "nothing is known" is an answer, and it is not the same as "below".
function zoneOf(size, band) {
  const n = Number(size);
  if (!band || band.low === null || band.low === undefined) return null;
  if (!Number.isFinite(n) || n < 0) return null;
  if (n < band.low) return "below";
  if (n > band.high) return "above";
  return "inside";
}

module.exports = { FILE, SILENCE_AFTER_MS, ask, answer, openedRun, settle, rowsFor, openAskFor, tallyFor, slotOf, bandOf, zoneOf, feedbackOf, BAND_HALF_START, BAND_NARROW_EVERY, RAISE_EVERY, DROUGHT_MS, FLOOR_PCT, STEP_PCT };
