// THE RECORD IS THE PRODUCT — RFC-102 §6, and §3's line that every row carries.
//
// TWO CLAIMS UNDER TEST:
//   c-every-answer-and-every-silence-is-a-row — the claim is recorded beside the objective facts and
//     the line with its population and percentile; a silence gets a row rather than no row.
//   c-the-follow-through-is-what-scores — answered-no-then-opened-a-run is a CATCH; answered-no with
//     nothing further is a CLEAN NO and evidence the line sits too low.
//
// AND §3's: the line is derived off the agent's own closed runs, carries its population and
// percentile, and there is no stored threshold anywhere for it to have been read from instead.
//
// THE ORDER THIS SLICE EXISTS FOR: the record lands BEFORE the asking. An ask with nowhere to land
// throws its answer away invisibly, which is the one failure that would look like success.
//
// Run: npm run smoke:run-asks-record
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-run-asks-"));
process.env.AUTOBOT_RUN_ASKS = path.join(scratch, "run-asks.json");
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });

const asks = require("../electron/agents/runAsks.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const ok = (m) => console.log("  ok ", m);
const SESSION = "session:askslot:asks";

// ── 1 · THE LINE IS DERIVED, AND SAYS WHAT IT WAS DERIVED FROM (§3) ─────────────────────────────
{
  const none = worklist.lineFor("askslot");
  assert.equal(none.line, null, "an agent with no measured closed runs has NO line — inventing one is the guessed number this design exists to avoid");
  assert.equal(none.population, 0, "…and says the population was empty rather than hiding it");

  // A population of real closed runs, each carrying a measured cost. Written through the module's own
  // writer so the record shape under test is the real one.
  const sizes = [1, 1, 2, 3, 5, 8, 13, 21];
  sizes.forEach((files, i) => {
    const id = `line-${i}`;
    worklist.writeRun(id, SESSION, [{ text: "a", state: "active" }], "skill:x");
    const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`);
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    j.cost = { at: Date.now(), files, commits: 1, turns: 2, ms: 1000 };
    fs.writeFileSync(f, JSON.stringify(j));
  });

  const l = worklist.lineFor("askslot");
  assert.equal(l.population, 8, "the population is the agent's own measured closed runs");
  assert.equal(l.percentile, 20, "…and the row says which percentile was taken");
  assert.equal(l.quantity, "files", "…and which quantity, because §4's claim turns on the build declaring one");
  // nearest-rank: ceil(0.2 * 8) = 2 → the 2nd smallest of [1,1,2,3,5,8,13,21]
  assert.equal(l.line, 1, "the line is a LOW PERCENTILE of the tail, not the peak");
  assert.equal(worklist.lineFor("askslot", { percentile: 50 }).line, 3, "…and the percentile is a parameter, not a constant in disguise");

  // ANOTHER AGENT'S LINE IS ITS OWN — §3 requires per-agent, because the line carries a reputation.
  assert.equal(worklist.lineFor("someoneelse").population, 0, "one agent's closed runs are not another's population");
  ok("the line is derived off the agent's own closed runs, with its population, percentile and quantity");
}

// ── 2 · NO STORED THRESHOLD EXISTS — the half of §3 a reader can actually check ─────────────────
{
  const src = fs.readFileSync(new URL("../electron/agents/worklist.cjs", import.meta.url), "utf8");
  assert.ok(!/save\([^)]*line\s*:/.test(src), "nothing writes a line to disk");
  const onDisk = fs.readdirSync(process.env.AUTOBOT_WORKLISTS_DIR).map((f) => JSON.parse(fs.readFileSync(path.join(process.env.AUTOBOT_WORKLISTS_DIR, f), "utf8")));
  assert.ok(onDisk.every((r) => r.line === undefined && r.threshold === undefined), "and no run record carries one to be read from instead");
  ok("there is no stored threshold anywhere — the number can only have been derived");
}

// ── 3 · UNMEASURED RUNS MUST NOT ENTER THE POPULATION AS ZEROS ──────────────────────────────────
// `Number(null)` is finite zero, and this arithmetic was wrong here for one reading: all() projects
// cost:null for every run closed before §2 existed, so 25 unmeasured runs walked in as zero-file
// samples and would have driven the percentile to 0 on the line's first day.
{
  worklist.writeRun("unmeasured", SESSION, [{ text: "a", state: "done" }], "skill:x");
  const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, "run-unmeasured.json");
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  delete j.cost;
  fs.writeFileSync(f, JSON.stringify(j));
  const l = worklist.lineFor("askslot");
  assert.equal(l.population, 8, "a run that was never measured is NOT a zero-file sample — never measured and measured as zero are different facts");
  assert.equal(l.line, 1, "…so it cannot drag the line down to nothing");
  ok("unmeasured runs stay out of the population instead of entering it as zeros");
}

// ── 4 · THE ROW IS WRITTEN WHEN THE QUESTION IS ASKED (§6's ordering) ───────────────────────────
const saw = { files: 4, commits: 0, turns: 3 };
const line = worklist.lineFor("askslot");
const a1 = asks.ask({ session: SESSION, saw, line });
{
  const r = asks.rowsFor("askslot")[0];
  assert.equal(r.id, a1.id, "the ask is on disk the moment it is asked, not when it is answered");
  assert.deepEqual(r.saw, saw, "…carrying the objective facts it is reacting to");
  assert.equal(r.line.population, 8, "…and the line WITH the population it came off");
  assert.equal(r.line.percentile, 20, "…and the percentile taken, which is what separates a derivation from a stored threshold");
  assert.equal(r.answer, null, "…and no answer yet");
  assert.equal(r.outcome, null, "…and no verdict yet, because nothing has happened");
  assert.ok(asks.openAskFor("askslot"), "an unsettled ask is findable, so an answer arriving now has somewhere to land");
  ok("the record exists BEFORE the asking — no answer can be thrown away");
}

// ── 5 · ANSWERED, THEN A RUN OPENED → A CATCH, self-confirmed by action ─────────────────────────
{
  asks.answer(a1.id, { text: "that was just an errand" });
  const answered = asks.rowsFor("askslot")[0];
  assert.equal(answered.answer.text, "that was just an errand", "the agent's claim is recorded as a claim");
  assert.equal(answered.outcome, null, "…and scored NOTHING on its own — the weakest witness does not grade itself");

  asks.openedRun(a1.id, { source: "assignment:the-errand-that-was-not" });
  const caught = asks.rowsFor("askslot")[0];
  assert.equal(caught.outcome, "catch", "opening a run after saying it was an errand IS the admission — nobody adjudicates");
  assert.equal(caught.followedWith, "assignment:the-errand-that-was-not", "…and the row says which run confirmed it");
  ok("answered no, then opened a run → a catch, confirmed by action rather than by judgment");
}

// ── 6 · ANSWERED, NOTHING OPENED, THE SESSION WENT QUIET → A CLEAN NO ───────────────────────────
{
  const a2 = asks.ask({ session: SESSION, saw: { files: 2, commits: 0, turns: 1 }, line });
  asks.answer(a2.id, { text: "genuinely an errand" });
  const settled = asks.settle({ slot: "askslot" });
  assert.equal(settled.length, 1, "the next idle settles the open ask and nothing else");
  assert.equal(settled[0].outcome, "clean-no", "answered, nothing opened → a clean no");
  assert.equal(asks.rowsFor("askslot").find((r) => r.id === a1.id).outcome, "catch", "…and a row already settled is not re-scored");
  ok("answered no with nothing following → a clean no, which §6 calls evidence the line sits too low");
}

// ── 7 · SILENCE IS ITS OWN ROW — not a clean no, and not missing ────────────────────────────────
{
  const a3 = asks.ask({ session: SESSION, saw: { files: 9, commits: 1, turns: 4 }, line, at: Date.now() - 10 * 60 * 1000 });
  assert.equal(asks.settle({ slot: "askslot" }).length, 0, "an ask asked ten minutes ago is NOT silence yet — a working agent must not be written down as silent mid-answer");
  const late = asks.settle({ slot: "askslot", now: Date.now() + 3 * 60 * 60 * 1000 });
  assert.equal(late.length, 1, "past the window it settles");
  assert.equal(late[0].outcome, "unanswered", "…as UNANSWERED — nothing was claimed, so it is not a clean no, and the ask happened, so it is not missing");
  assert.equal(late[0].id, a3.id, "…on the row that was actually silent");
  ok("a silence is recorded as its own row rather than leaving no row at all");
}

// ── 8 · AND A SILENCE FOLLOWED BY A RUN IS STILL A CATCH ────────────────────────────────────────
// Refusing this would make saying nothing the profitable reply — the one incentive this record must
// not create.
{
  const a4 = asks.ask({ session: SESSION, saw: { files: 6, commits: 2, turns: 2 }, line });
  asks.openedRun(a4.id, { source: "skill:the-thing-it-should-have-opened" });
  // ADDRESSED BY ID, not by position. Reading row [0] made this assertion depend on the ORDERING as
  // well as on the scoring — and the gate caught it doing exactly that (actual "clean-no"): two asks
  // written in the same millisecond left `at` tied, so the newest-first sort returned an earlier,
  // already-settled row. A claim about scoring must not be able to fail for a reason about sorting.
  const byId = (id) => asks.rowsFor("askslot").find((r) => r.id === id);
  assert.equal(byId(a4.id).outcome, "catch", "an agent that says nothing and then opens a run has admitted it more cheaply, not less");
  ok("silence followed by a run scores a catch — saying nothing must not pay better than answering");

  // AND THE ORDERING ITSELF IS DETERMINISTIC UNDER A TIE, which is what the gate's red was really
  // about — third instance of this defect in one day (liveRunsFor this morning, ambient-open-run the
  // day before). Two asks stamped at the SAME millisecond must come back the same way every time.
  const t = Date.now();
  const tie1 = asks.ask({ session: SESSION, saw: { files: 1 }, line, at: t, id: "tie-a" });
  const tie2 = asks.ask({ session: SESSION, saw: { files: 1 }, line, at: t, id: "tie-b" });
  const order = () => asks.rowsFor("askslot").filter((r) => r.id.startsWith("tie-")).map((r) => r.id);
  assert.deepEqual(order(), ["tie-b", "tie-a"], "a tie on `at` is broken by the id, so the order is stable");
  assert.deepEqual(order(), order(), "…and answers the same way on every read");
  // THE CONSEQUENCE THAT REACHES PAST THIS SUITE, named by the peer who countersigned §§3/6:
  // `openAskFor` is documented as the NEWEST unsettled row, and under the tie it returned the
  // OLDEST — so an answer arriving now would have been attributed to the wrong ask. A flaky test is
  // the symptom; mis-filed evidence is the defect.
  assert.equal(asks.openAskFor("askslot").id, "tie-b", "the newest unsettled ask is the NEWEST one, so an answer lands on the ask it answers");
  asks.settle({ slot: "askslot", now: t + 3 * 60 * 60 * 1000 }); // clear them so the tally below is about the four real asks
  void tie1; void tie2;
}

// ── 9 · WHAT THE ASKING EARNED, derived like the line it tunes ──────────────────────────────────
{
  const t = asks.tallyFor("askslot");
  assert.equal(t.asked, 6, "every ask is counted, the two tie-breaker rows included");
  assert.equal(t.catches, 2, "two catches");
  assert.equal(t.cleanNos, 1, "one clean no");
  assert.equal(t.unanswered, 3, "one real silence, plus the two tie-breaker rows settled the same way");
  assert.equal(t.openAsks, 0, "nothing left in flight");
  assert.equal(asks.tallyFor("someoneelse").asked, 0, "and another agent's record is its own");
  ok("the tally says whether the asking is earning anything — derived, never stored");
}

// ── 10 · PINNING THE RUN STORE PINS THIS ONE — measured, not designed ───────────────────────────
// A peer session probing this module pinned AUTOBOT_WORKLISTS_DIR and AUTOBOT_CONTEXT_DIR — both of
// the scratch names this system has — and still wrote four rows into the REAL store, because the pin
// for THIS store was a third name nobody could have known to look for. An agent doing exactly the
// right thing polluted production, which makes the NAME the bug.
{
  const was = process.env.AUTOBOT_RUN_ASKS;
  try {
    delete process.env.AUTOBOT_RUN_ASKS;
    const derived = asks.FILE();
    assert.equal(derived, path.join(process.env.AUTOBOT_WORKLISTS_DIR, "run-asks.json"), "with only the RUN store pinned, the ask store follows it there rather than reaching the real one");
    assert.ok(!derived.startsWith(path.join(os.homedir(), ".autobot")), "…so a caller who pinned what it knew about cannot write production data");
    process.env.AUTOBOT_RUN_ASKS = path.join(scratch, "explicit.json");
    assert.equal(asks.FILE(), path.join(scratch, "explicit.json"), "and an explicit pin still wins");
  } finally {
    if (was === undefined) delete process.env.AUTOBOT_RUN_ASKS;
    else process.env.AUTOBOT_RUN_ASKS = was;
  }
  ok("pinning the run store pins the ask store with it — the scratch name nobody could guess is no longer load-bearing");
}

console.log("\nRFC-102 §6 — every answer and every silence is a row, and the follow-through is what scores");
