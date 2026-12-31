// THE WORKLIST, PROVEN AGAINST A REAL SESSION — not a mock, because the assertion is
// about what the MODEL does with a tool we hand it, and a mock can only prove
// what we already believe.
//
// THE CLAIMS:
//   1. The tool actually reaches the model (alwaysLoad — it is not stuck behind
//      ToolSearch, which is where a todo tool went to die when we measured).
//   2. Calling it emits `todo.updated` carrying the WHOLE list.
//   3. The event RIDES HISTORY — a subscriber attaching afterwards renders the
//      current list from one event, having seen none of the traffic before it.
//   4. Exactly one item is active, enforced by the tool, not by the model's manners.
//
// Run: npm run smoke:worklist   (costs one small subscription call)
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// HOME IS NOT REDIRECTED HERE, and that is deliberate — the first version of this
// test did redirect it and the session silently failed to authenticate: the SDK
// spawns the real `claude` binary, which reads ~/.claude.json for the login, so a
// scratch HOME means no login and no tool call, which looks exactly like "the
// model ignored our tool". Cost an hour of suspecting the wiring that was fine.
// Only the WORKING DIRECTORY is scratch; kill() forgets the run record at the end.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-worklist-"));
fs.mkdirSync(path.join(scratch, "work"), { recursive: true });
// THE CONCEPT STORE IS PINNED EVEN THOUGH THIS FILE NEVER NAMES IT, because `writeRun` collects a
// run's procedure concepts at birth and the real session this suite drives writes real runs — so the
// store was reached three calls down from a tool call. Env vars ride into the spawned session, which
// is what makes one line here enough. Measured against the live holds file, 2026-12-26: this suite
// and smoke:nudge were the two of fourteen candidates that actually mutated it.
process.env.AUTOBOT_CONTEXT_DIR = path.join(scratch, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-worklist-smoketest";
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

// THE STORE IS SCRATCH TOO — set before the require, because DIR is read at module load. The
// retention claim runs pruneRuns(now + 15 days); against the real store that swept every closed
// run on the machine — the user's live lane rows vanished mid-demo (2026-09-17). A test that
// exercises a janitor never gets the keys to the real house.
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
// AND THE SETTINGS STORE, for the same reason one step further out: the retention window is now a
// SETTING (`nudge.json keepHours`), so without this override the janitor assertions below would read
// whatever he has configured on this machine and pass or fail for a reason that has nothing to do
// with the code. A scratch path that does not exist reads as the defaults, which is what an assertion
// about the default window needs.
process.env.AUTOBOT_NUDGE_FILE = path.join(scratch, "nudge.json");

const worklist = require("../electron/agents/worklist.cjs");
const sessions = require("../electron/agents/sessions.cjs");

let pass = 0;
const ok = (n) => { pass++; console.log(`  ok  ${n}`); };
// AND ITS OPPOSITE, WHICH DID NOT EXIST. Twenty assertions in this file are written
// `cond ? ok(...) : bad(...)` and `bad` was never defined — so every one of them had a
// ReferenceError on its failure path instead of a readable failure. Latent for as long as they
// all passed, and discovered 2026-11-09 the first time one went false: the output was
// "bad is not defined" at a line number, which says nothing about what broke. A guard whose
// failure mode is a crash in the guard is a guard you cannot read.
const bad = (n) => { console.error(`\n  FAILED  ${n}\n`); process.exitCode = 1; throw new Error(n); };

// ---- 6. OWNERSHIP (RFC-005 §3, pure) -------------------------------------------
// One concept, two lifetimes: the same structure, keyed by who it belongs to. The assertion that
// matters for jobs is separation — a job's list and a session's list must not be the same file,
// because `job:x` and `session:x` are different things that happen to share a name.
{
  worklist.write("job:t-probe", [{ id: "1", text: "job step", state: "active" }]);
  worklist.write("session:t-probe", [{ id: "1", text: "session step", state: "pending" }]);
  assert.equal(worklist.read("job:t-probe")[0].text, "job step");
  assert.equal(worklist.read("session:t-probe")[0].text, "session step");
  ok("job:x and session:x are different worklists, not one file two names");

  assert.deepEqual(worklist.read("job:never-written"), [], "an unknown owner is empty, not a throw");
  ok("reading a worklist nobody wrote is empty, not an error");

  // ---- THE WHITEBOARD — same file, its own half ----------------------------------
  // The one assertion that makes the two features friends instead of enemies: each write
  // patches its own half and preserves the other.
  worklist.writeBoard("session:t-probe", "## held\n- the *draft* under discussion");
  assert.equal(worklist.readBoard("session:t-probe"), "## held\n- the *draft* under discussion");
  ok("the whiteboard writes and reads back, markdown intact");

  worklist.write("session:t-probe", [{ id: "1", text: "changed step", state: "active" }]);
  assert.equal(worklist.readBoard("session:t-probe"), "## held\n- the *draft* under discussion",
    "a list write must not clobber the board");
  ok("writing the list preserves the whiteboard");

  worklist.writeBoard("session:t-probe", "replaced wholesale");
  assert.equal(worklist.readBoard("session:t-probe"), "replaced wholesale");
  assert.equal(worklist.read("session:t-probe")[0].text, "changed step",
    "a board write must not clobber the list");
  ok("writing the board preserves the list, and replaces — never appends");

  worklist.writeBoard("session:t-probe", "");
  assert.equal(worklist.readBoard("session:t-probe"), "");
  ok("an empty write is the wipe");

  assert.equal(worklist.readBoard("job:never-written"), "", "an unknown owner's board is empty, not a throw");
  ok("reading a board nobody wrote is empty, not an error");

  // ---- RUNS — an execution owns its list --------------------------------------
  // The assertion that motivated the whole feature: a skill firing mid-skill must not
  // destroy the outer skill's half-done list.
  const rid = worklist.newRunId();
  worklist.writeRun(rid, "session:t-probe", [{ id: "1", text: "step one", state: "active" }], "skill:study");
  assert.equal(worklist.read(worklist.runOwner(rid))[0].text, "step one");
  assert.equal(worklist.read("session:t-probe")[0].text, "changed step",
    "a run's write must not touch the session's own plan");
  ok("a run owns its list — the session plan is untouched by it");

  const found = worklist.openRunFor("session:t-probe", "skill:study");
  assert.equal(found, rid, "the unfinished run is found by source+session");
  ok("an unfinished run is resumable — same source, same session, same id");

  worklist.writeRun(rid, "session:t-probe", [{ id: "1", text: "step one", state: "done" }], "skill:study");
  assert.equal(worklist.openRunFor("session:t-probe", "skill:study"), null,
    "an all-done run is finished, not resumable");
  ok("completion is observed — every item done closes the run, no flag to lie with");

  // RESUMED BY THE AGENT, NOT BY THE SESSION. With the match on the whole session key, tomorrow's
  // session writing the same source minted a SECOND run and left the first open forever — the work
  // done under a fresh id while the original sat unfinished and nudging, with no way to tell a
  // resumed procedure from an abandoned one.
  const rid2 = worklist.newRunId();
  worklist.writeRun(rid2, "session:sv:morning", [{ id: "1", text: "step one", state: "active" }], "skill:assignment");
  assert.equal(worklist.openRunFor("session:sv:afternoon", "skill:assignment"), rid2,
    "another session of the SAME agent resumes the run rather than minting a second");
  ok("an open run is the agent's — it is resumed from whichever of its sessions is standing");

  assert.equal(worklist.openRunFor("session:buapi:1", "skill:assignment"), null,
    "another agent's run is not resumable from here");
  ok("...and another agent's run is not");

  // The write re-stamps where it ran, so "died in place" keeps meaning something: the record says
  // the LAST session that touched it, which is also the one it died in if nobody touches it again.
  worklist.writeRun(rid2, "session:sv:afternoon", [{ id: "1", text: "step one", state: "active" }], "skill:assignment");
  assert.equal(worklist.all().find((r) => r.owner === worklist.runOwner(rid2)).session, "session:sv:afternoon",
    "the place follows the last session to touch it");
  ok("the session field becomes a stamp — where it last ran, not who may hear about it");

  const rec = worklist.all().find((r) => r.owner === worklist.runOwner(rid));
  assert.equal(rec.source, "skill:study");
  assert.equal(rec.session, "session:t-probe");
  ok("the run persists after the fact — source and session on the record");

  // ---- STANDING LANES (RFC-059 slice 2) — rows read run files, scoped by project --
  // A lane row is born from a spawn and dies at cleanup; a refresh must not kill it.
  // That only holds if the query is by PROJECT, not by the session that spawned it.
  {
    const lane = worklist.newRunId();
    worklist.writeRun(lane, "session:proj-a:old-session-id", [{ id: "1", text: "build", state: "done" }], "lane:test/a");
    const mine = worklist.laneRuns("proj-a");
    assert.equal(mine.length, 1, "the lane run is found by project alone");
    assert.equal(mine[0].source, "lane:test/a");
    assert.deepEqual(worklist.laneRuns("proj-b"), [], "another project sees none of it");
    // the skill run written above is proj-agnostic noise: never a lane
    assert.ok(!worklist.laneRuns("t-probe").some((r) => !r.source.startsWith("lane:")),
      "only lane: sources are lanes — a skill run never becomes a row");
    ok("laneRuns: project-scoped, source-gated — a refresh (new session id) cannot hide a lane");

    // ---- THE RECEIPT (RFC-063) — a record of an ACT, on the record it describes -----------
    // Derivation decays: a lane brought in and then built on top of matches neither by blob nor by
    // patch, and the row said "not brought in" about work already in. The receipt is the moment of
    // the bring-in, written down. These assertions are about the FIELD and its lifetime; the ordering
    // rule (a receipt never outranks a derived `out`) is derived in systemview and proven there, in
    // src/organisms/AgentChat/laneVerdict.test.js.
    assert.equal(mine[0].broughtIn, null, "a lane nobody brought in reads null, not undefined");
    ok("broughtIn is on every lane row — absent reads as null, which the row can render");

    const stamped = worklist.markBroughtIn(lane, { base: "6dd6cc9", repo: "autobot", by: "agent:systemview-test" });
    assert.ok(stamped && stamped.ts > 0, "markBroughtIn answers with the receipt it wrote");
    const withR = worklist.laneRuns("proj-a")[0];
    assert.ok(withR, "the lane row is still there after the stamp");
    assert.equal(withR.broughtIn.base, "6dd6cc9");
    assert.equal(withR.broughtIn.repo, "autobot");
    assert.equal(withR.broughtIn.by, "agent:systemview-test");
    assert.equal(withR.broughtIn.ts, stamped.ts, "dated, and the date is the one it reported");
    ok("markBroughtIn stamps the receipt on the lane's own run record — ts, base, repo, by");

    // save() carries every key a writer does not own; forgetting one destroys it silently. The
    // lane's own last list write must not be what erases the receipt.
    worklist.writeRun(lane, "session:proj-a:old-session-id", [{ id: "1", text: "build", state: "done" }], "lane:test/a");
    assert.equal(worklist.laneRuns("proj-a")[0].broughtIn.base, "6dd6cc9",
      "a later list write must not clobber the receipt");
    ok("a list write preserves the receipt — the same carry-forward the whiteboard needed");

    // the repo stamp rides the same carry — set once, survives later writes, "" when never set
    assert.equal(worklist.markLaneRepo(lane, "autobot"), "autobot", "markLaneRepo answers with what it stamped");
    worklist.writeRun(lane, "session:proj-a:old-session-id", [{ id: "1", text: "build", state: "done" }], "lane:test/a");
    assert.equal(worklist.laneRuns("proj-a")[0].repo, "autobot", "a later list write keeps the repo stamp");
    assert.equal(worklist.markLaneRepo("no-such-run", "x"), null, "a repo stamp never mints a run");
    ok("a lane's repo is a passenger like the receipt — stamped once, carried forever");

    // IT CANNOT MINT A LANE. save() would create the file, and a receipt for a run nobody ran is
    // exactly the thing that accumulates in the background.
    const ghost = worklist.newRunId();
    assert.equal(worklist.markBroughtIn(ghost, { base: "deadbee" }), null,
      "stamping a run that does not exist is refused, not invented");
    assert.equal(fs.existsSync(path.join(worklist.DIR, `run-${ghost}.json`)), false,
      "and it wrote no file doing it");
    ok("markBroughtIn on a run that does not exist writes nothing — a receipt cannot mint a lane");

    // save() carries every key a writer does not own — the assertion the receipt needs: a lane's own
    // next list write must not wipe the stamp the owner just put on it.
    worklist.writeRun(lane, "session:proj-a:old-session-id", [{ id: "1", text: "build", state: "done" }], "lane:test/a");
    assert.equal(worklist.laneRuns("proj-a")[0].broughtIn.base, "6dd6cc9",
      "a later list write must not clobber the receipt");
    ok("a list write preserves the receipt — the same carry-forward the whiteboard needed");

    // ---- selfDirected (RFC-066 §3) — written at birth, by the HOST, never by the agent ---------
    assert.equal(worklist.laneRuns("proj-a")[0].selfDirected, false,
      "a record written before this field existed reads false, not undefined — no migration");
    ok("selfDirected defaults false — every run already on disk is commissioned work");

    {
      const own = worklist.newRunId();
      worklist.writeRun(own, "session:proj-a:s1", [{ id: "1", text: "unbidden", state: "active" }], "lane:test/self", { selfDirected: true });
      const seenSelf = () => worklist.laneRuns("proj-a").find((r) => r.source === "lane:test/self");
      assert.equal(seenSelf().selfDirected, true, "a run born in a hook's turn says so");
      // PROVENANCE IS A FACT ABOUT THE BIRTH. A backgrounded lane's fifth list write may land in a
      // turn the human DID start; relabelling the run there would make the field a rolling guess.
      worklist.writeRun(own, "session:proj-a:s1", [{ id: "1", text: "unbidden", state: "done" }], "lane:test/self", { selfDirected: false });
      assert.equal(seenSelf().selfDirected, true,
        "a later write cannot relabel it — the flag is stamped at birth and carried forward");
      ok("selfDirected is written once, at the run's birth, and no later write can flip it");
      worklist.deleteRun(own);
    }

    // ---- FINDING A LANE'S RUN BY BRANCH (the clear-a-lane door, 2026-10-02) ----------------
    // An agent can now clear a lane (mcp__systemview__lanes remove=...), and the record half of that
    // starts here: turn a BRANCH into the run id, because the branch is the only name a lane carries
    // in the git verbs, the row, and the tool. Claimed here rather than in sessions.cjs because this
    // is the part with failure modes, and the part nothing else can reach once it is inlined.
    assert.equal(worklist.runIdForLane("proj-a", "test/a"), lane,
      "a lane's run is found by its branch, not by an id the caller had to already know");
    ok("runIdForLane turns a branch into its run id");

    assert.equal(worklist.runIdForLane("proj-a", "lane:test/a"), null,
      "the branch is the branch — the `lane:` prefix belongs to the source, not the name");
    assert.equal(worklist.runIdForLane("proj-a", "test/nope"), null, "a branch with no run answers null");
    assert.equal(worklist.runIdForLane("proj-a", ""), null, "and so does no branch at all");
    assert.equal(worklist.runIdForLane("proj-b", "test/a"), null,
      "scoped to the project — another project's lane of the same name is not this one");
    ok("runIdForLane answers null for absent, misprefixed, empty and wrong-project — never a guess");

    // NULL IS A REAL STATE, NOT AN ERROR. Closed runs are swept after two weeks while the worktree,
    // the branch and the ROW survive — so a lane can outlive its record, and that is precisely the
    // lane nobody can clear if a null makes the remove refuse. The caller must be free to go on.
    const orphan = worklist.newRunId();
    assert.equal(worklist.runIdForLane("proj-a", "test/orphan"), null,
      "a lane whose record was already swept answers null and the caller clears git anyway");
    assert.equal(fs.existsSync(path.join(worklist.DIR, `run-${orphan}.json`)), false,
      "and asking never created a file");
    ok("a swept record reads null without inventing one — the lane is still clearable");

    // THE RETENTION IS INHERITED, NOT INVENTED — the whole reason the receipt lives here. No extra
    // code deletes it: the run file IS the receipt's home, so the user's 🗑 takes it along.
    assert.equal(worklist.deleteRun(lane), true, "the user's confirmed delete removes the record");
    assert.deepEqual(worklist.laneRuns("proj-a"), [], "and the row's source of truth is gone");
    assert.equal(worklist.deleteRun(lane), false, "deleting what is already gone says so");
    assert.equal(fs.existsSync(path.join(worklist.DIR, `run-${lane}.json`)), false,
      "the file the receipt lived in is gone from disk");
    assert.ok(!worklist.all().some((r) => r.broughtIn && r.broughtIn.base === "6dd6cc9"),
      "and nothing anywhere on this machine still holds that receipt");
    ok("deleteRun: the record dies once, honestly — the receipt cannot outlive the lane");
  }

  // ---- RETENTION — closed runs age out, died runs never do -----------------------
  {
    const oldRun = worklist.newRunId();
    const deadRun = worklist.newRunId();
    worklist.writeRun(oldRun, "session:t-probe", [{ id: "1", text: "done long ago", state: "done" }], "skill:old");
    worklist.writeRun(deadRun, "session:t-probe", [{ id: "1", text: "died here", state: "active" }], "skill:dead");
    // THE WINDOW IS PINNED FROM BOTH SIDES, not merely exceeded: a sweep at three hours must
    // leave the closed run standing, and one at five must take it. A single far-future call
    // passed just as happily when the window was fourteen days, so it asserted nothing about it.
    // FOUR HOURS, his number (2026-12-13): "completed, they're supposed to go away over time and
    // they take too long… it probably should just be four."
    const fresh = worklist.pruneRuns(Date.now() + 3 * 60 * 60 * 1000);
    assert.equal(worklist.read(worklist.runOwner(oldRun))[0].text, "done long ago",
      "three hours on, a closed run is still there — the window is four");
    assert.equal(fresh, 0, "nothing is swept before the window");
    const swept = worklist.pruneRuns(Date.now() + 5 * 60 * 60 * 1000);
    assert.ok(swept >= 1, "five hours on, the closed run is swept");
    assert.deepEqual(worklist.read(worklist.runOwner(oldRun)), [], "closed + past the window = gone");
    assert.equal(worklist.read(worklist.runOwner(deadRun))[0].text, "died here",
      "a run that died mid-list is NEVER swept — where it died is the record");
    ok("retention: closed runs age out after four hours; died runs stay until someone acts");

    // AND THE WINDOW IS HIS TO SET — "how quickly the worklist gets deleted should be added to the
    // worklist settings." Four is the default, not the rule, so the assertion has to be that the
    // SETTING decides: the same run that survived three hours above is swept at two when the
    // setting says one.
    const settable = worklist.newRunId();
    worklist.writeRun(settable, "session:t-probe", [{ id: "1", text: "closed", state: "done" }], "skill:settable");
    require("../electron/agents/nudge.cjs").writeSettings({ keepHours: 1 });
    assert.equal(worklist.pruneRuns(Date.now() + 30 * 60 * 1000), 0, "half an hour in, a one-hour window keeps it");
    assert.ok(worklist.pruneRuns(Date.now() + 2 * 60 * 60 * 1000) >= 1, "two hours in, a one-hour window takes it");
    assert.deepEqual(worklist.read(worklist.runOwner(settable)), []);
    // A FLOOR OF ONE HOUR, because "delete instantly" reads like tidiness and is really a way to
    // lose the record of work that just finished, unrecoverably.
    assert.equal(require("../electron/agents/nudge.cjs").writeSettings({ keepHours: 0 }).settings.keepHours, 1,
      "zero is clamped to an hour — the one destructive knob has a floor");
    fs.rmSync(process.env.AUTOBOT_NUDGE_FILE, { force: true });
    ok("retention: the window is the worklist SETTING, floored at an hour, not a constant");

    // WORK IS NOT A RECEIPT, AND ONE WINDOW FOR BOTH EMPTIED HIS JOBS AND LANES TABS. A `skill:`
    // list is a procedure's own bookkeeping; a `lane:` run IS the lane's registration, so sweeping
    // it does not lose a receipt, it unregisters the branch and puts it beyond the only verb
    // allowed to clear it. The split landed with the suite count unchanged, which is exactly how a
    // later tidy-up collapses it back to one number — so both families are pinned here, together.
    {
      const listRun = worklist.newRunId();
      const laneRun = worklist.newRunId();
      const jobRun = worklist.newRunId();
      const closed = [{ id: "1", text: "closed", state: "done" }];
      worklist.writeRun(listRun, "session:t-probe", closed, "skill:a-receipt");
      worklist.writeRun(laneRun, "session:t-probe", closed, "lane:lane/t-probe-branch");
      worklist.writeRun(jobRun, "session:t-probe", closed, "job:t-probe-job");
      require("../electron/agents/nudge.cjs").writeSettings({ keepHours: 1, keepWorkHours: 24 });
      worklist.pruneRuns(Date.now() + 2 * 60 * 60 * 1000);
      assert.deepEqual(worklist.read(worklist.runOwner(listRun)), [],
        "two hours past a one-hour list window, the receipt is gone");
      assert.equal(worklist.read(worklist.runOwner(laneRun))[0].text, "closed",
        "the SAME sweep leaves the lane run standing — its window is the work one, not the list one");
      assert.equal(worklist.read(worklist.runOwner(jobRun))[0].text, "closed",
        "and the job run with it");
      worklist.pruneRuns(Date.now() + 25 * 60 * 60 * 1000);
      assert.deepEqual(worklist.read(worklist.runOwner(laneRun)), [],
        "past the WORK window the lane run does age out — a longer window, not an exemption");
      assert.deepEqual(worklist.read(worklist.runOwner(jobRun)), []);
      // A FLOOR OF A DAY on the work window, and it is a different floor for a different reason:
      // an hour is survivable for a receipt and is not survivable for the only record tying a
      // branch to the work it came from.
      assert.equal(require("../electron/agents/nudge.cjs").writeSettings({ keepWorkHours: 1 }).settings.keepWorkHours, 24,
        "an hour is clamped up to a day — a lane's record is not an hour's worth of tidiness");
      fs.rmSync(process.env.AUTOBOT_NUDGE_FILE, { force: true });
      ok("retention: a lane or job run gets the WORK window, so a sweep of the lists never unregisters a branch");
    }

    fs.unlinkSync(worklist.DIR + "/run-" + deadRun + ".json");
  }

  const withBoard = worklist.all().find((r) => r.owner === "job:t-probe");
  worklist.writeBoard("job:t-probe", "survives the after-the-fact read");
  const rowsAfter = worklist.all().find((r) => r.owner === "job:t-probe");
  assert.equal(rowsAfter.whiteboard, "survives the after-the-fact read");
  worklist.writeBoard("job:t-probe", "");
  ok("all() carries the board — readable after the fact, like the list");

  const rows = worklist.all();
  const row = rows.find((r) => r.owner === "job:t-probe");
  assert.ok(row && row.active === "job step" && row.updatedAt > 0, "all() reports progress and freshness");
  ok("all() answers what moved, and when — the only account a 3am run leaves behind");

  for (const o of ["job:t-probe", "session:t-probe"]) {
    try { fs.unlinkSync(path.join(worklist.DIR, `${o.replace(/[^a-zA-Z0-9]+/g, "-")}.json`)); } catch {}
  }
}

// ---- 4. one active, enforced at the tool (pure, no session needed) -------------
{
  const out = worklist.normalize([
    { text: "a", state: "active" },
    { text: "b", state: "active" },
    { text: "c", state: "done" },
    { text: "", state: "pending" },          // empty text is not an item
  ]);
  assert.equal(out.filter((i) => i.state === "active").length, 1, "exactly one active survives");
  assert.equal(out[0].state, "active", "the FIRST active wins — we do not reorder the model's plan");
  assert.equal(out[1].state, "pending", "the second is demoted, not dropped");
  assert.equal(out.length, 3, "empty text is dropped");
  assert.ok(out.every((i) => i.id), "every item gets a stable id");
  ok("one active item is enforced by the tool, not requested of the model");
}

// ---- THE DOOR'S SHAPE — and no way to testify (RFC-066 §3) ---------------------------------
// `markBroughtIn` shipped defined, exported and tested with NO caller but its own test: no tool, no
// IPC, so no agent could write a receipt and zero receipts ever existed. These assertions are about the
// door itself — that `set` is the two-parameter verb it has always been, and that there is nothing
// beside those two an agent could use to claim its own provenance.
{
  const calls = [];
  const tools = worklist.toolsFor((items, source) => calls.push({ items, source }));
  const setTool = tools.find((t) => t.name === worklist.TOOL);
  assert.ok(setTool, "the worklist still has a `set` tool");
  const keys = Object.keys(setTool.inputSchema || {});
  assert.ok(!keys.includes("selfDirected"),
    "there is NO selfDirected parameter — a field an agent sets about its own provenance is testimony");
  // THE ALLOWLIST IS NAMED, AND `brief` IS ON IT BY ARGUMENT RATHER THAN BY WIDENING. The guard
  // above is the real one and it is untouched: `selfDirected` is a claim about WHO STARTED the
  // work, a fact the harness observes, and an agent that could assert it would be testifying about
  // its own provenance.
  //
  // A BRIEF IS NOT THAT. It is what the agent understood it was asked for — intent, which is the one
  // thing only the agent can supply, and which a manager already supplies from the other side when
  // it assigns work. Nothing reads it as evidence of anything; it is prose handed to whoever opens
  // the run next, including the agent itself on the far side of a compaction.
  //
  // So the list is an allowlist with a reason per entry, not a count. A fourth key still needs an
  // argument made for it here before it can exist.
  //
  // THE FOURTH KEY IS `relevant`, AND HERE IS ITS ARGUMENT (RFC-099 §4). A run's relevant concepts
  // are collected from the documents it attaches and from the procedure it follows — so the ordinary
  // way to stand on a design's vocabulary is `attach`, and this parameter is NOT how the set is
  // normally built. It exists for the one case collection cannot reach: a concept the agent COINED
  // mid-work, whose subject is in no document yet. That is the same kind of thing a `brief` is —
  // something only the agent can supply — and it is the opposite of `selfDirected`, which the guard
  // above refuses because it is a claim about who started the work that the harness observes for
  // itself. Nothing reads `relevant` as evidence of anything: it is a list of ADDRESSES, every one
  // of which must resolve to a concept that already exists, and an agent naming its own concepts
  // testifies to nothing it could be believed about wrongly.
  //
  // AND IT IS RECORDED RATHER THAN DERIVED FOR THE REASON THE BRIEF IS: a set assembled from a tree
  // the agent can no longer see is a set that has to be re-derived after a compaction, which is the
  // one moment it is most needed and least recoverable.
  assert.deepEqual(keys.sort(), ["brief", "items", "relevant", "source"], "items, source, brief, relevant — and no fifth door");
  ok("`set` takes items, source, the agent's own brief and the concepts it named — provenance is still not settable at all");

  // AN EXTRA KEY REACHES NOTHING. A handler that forwards whatever it was handed is the same
  // failure as a parameter, one layer deeper.
  const r1 = await setTool.handler(
    { items: [{ id: "1", text: "done it", state: "done" }], source: "lane:test/door", selfDirected: true },
    {}
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].source, "lane:test/door");
  assert.equal(calls[0].selfDirected, undefined,
    "an extra `selfDirected` in the input reaches NOTHING — the host has no argument for it");
  assert.ok(/worklist: 1\/1 done/.test(r1.content[0].text), "and the ordinary reply is unchanged");
  ok("an agent cannot smuggle its own provenance through `set` — the host reads it off the session");
}

// ---- THE STATUS DOOR (2026-10-26) ----------------------------------------------------------
// markStatus existed, tested, with NO caller an agent could reach except the lane-shaped hub path
// (resolves by branch — a skill or job run was unreachable). The nudge's declared ending made that
// a live failure: the final notice says "declare it abandoned", and a named exit that cannot be
// taken is a verb with no door.
{
  const rid = worklist.newRunId();
  worklist.writeRun(rid, "session:p-status:s1", [{ id: "1", text: "half", state: "active" }], "skill:door-test");
  const tools = worklist.toolsFor(() => {}, () => [], null, () => "", () => ({ id: rid, source: "skill:door-test" }));
  const statusTool = tools.find((t) => t.name === worklist.TOOL_STATUS);
  assert.ok(statusTool, "the worklist carries a `status` tool — the abandoned declaration has a door");
  const r = await statusTool.handler({ text: "abandoned — blocked on his word" }, {});
  assert.ok(/abandoned/.test(r.content[0].text));
  const row = worklist.all().find((x) => x.owner === worklist.runOwner(rid));
  assert.ok(row.status && /abandoned/.test(row.status.text), "the declaration landed on the run record");
  assert.equal(row.status.by, "skill:door-test", "attributed to the run's own source, never self-claimed");
  const cleared = await statusTool.handler({ text: "" }, {});
  assert.ok(/cleared/.test(cleared.content[0].text), "an empty text retracts — a statement nobody can take back is worse than none");
  const bare = worklist.toolsFor(() => {}, () => [], null, () => "", () => null);
  const r2 = await bare.find((t) => t.name === worklist.TOOL_STATUS).handler({ text: "abandoned" }, {});
  assert.ok(/no run is open/.test(r2.content[0].text), "no open run is a refusal, not a guess");
  ok("`status` writes the dated, attributed headline on the OPEN run, clears on empty, refuses with none open");
}

// ---- THE WRITE ANNOUNCES ITSELF (2026-10-26) -------------------------------------------------
// His catch, watching live: a run declared abandoned showed nothing in his strip. The strip reads
// run FILES but re-reads only on a run event — and status/attach wrote silently. `onTouch` is the
// announce seam; sessions.cjs wires it to emit `run.updated`, which the window counts as a tick.
{
  const rid = worklist.newRunId();
  worklist.writeRun(rid, "session:p-touch:s1", [{ id: "1", text: "half", state: "active" }], "skill:touch-test");
  const touched = [];
  const tools = worklist.toolsFor(
    () => {}, () => [], null, () => "",
    () => ({ id: rid, source: "skill:touch-test" }), null,
    (id, source, what) => touched.push({ id, source, what })
  );
  await tools.find((t) => t.name === worklist.TOOL_STATUS).handler({ text: "abandoned — testing the announce" }, {});
  assert.deepEqual(touched.pop(), { id: rid, source: "skill:touch-test", what: "status" }, "a status write announces itself");
  await tools.find((t) => t.name === worklist.TOOL_ATTACH).handler({ kind: "report", ref: "the-account" }, {});
  assert.deepEqual(touched.pop(), { id: rid, source: "skill:touch-test", what: "attachment" }, "an attachment announces itself");
  await tools.find((t) => t.name === worklist.TOOL_ATTACH).handler({ kind: "report", ref: "the-account", remove: true }, {});
  assert.equal(touched.pop().what, "attachment-removed", "and a removal says it was one");
  const bad = await tools.find((t) => t.name === worklist.TOOL_ATTACH).handler({ kind: "nonsense", ref: "x" }, {});
  assert.ok(/unknown attachment kind/.test(bad.content[0].text) && touched.length === 0, "a refused write announces NOTHING — no tick for a write that did not land");
  assert.ok(/run\.updated/.test(fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8")), "sessions wires the seam to a run.updated emit");
  ok("status and attachment writes announce themselves — the strip's re-read has a tick to ride");
}

// ---- CHORES: THE RESIDUE A SWEPT RUN LEAVES (RFC-067 §4) -----------------------------------
// The board asks "did a run with this line's source close inside the current period", and
// pruneRuns deletes closed runs after fourteen days — so a MONTHLY line would have no run left to
// find and would read "never" when the truth is "42 days ago", wrong in exactly the case the board
// exists for. The answer built is one integer per (procedure, place), written at the close.
//
// These assertions are about that integer. The period arithmetic and the join to an agent's chore
// lines are proven where they live, in tests/agent-definitions.js.
//
// SCRATCH STORE, AND IT IS NOT OPTIONAL: pruneRuns(now + 15 days) below is the call that, run
// against the real store, swept every closed run on this machine and deleted the user's live lane
// records (2026-09-17). AUTOBOT_WORKLISTS_DIR is set at the top of this file for exactly that.
{
  const DAY = 24 * 60 * 60 * 1000;
  const sess = "session:p-chore:s1";

  const closed = worklist.newRunId();
  worklist.writeRun(closed, sess, [{ id: "1", text: "tidied", state: "done" }], "skill:chore-closed");
  assert.ok(worklist.lastClosed("skill:chore-closed", "p-chore") > 0, "a closed run answers with a time");

  const died = worklist.newRunId();
  worklist.writeRun(died, sess, [{ id: "1", text: "got this far", state: "active" }], "skill:chore-died");
  assert.equal(worklist.lastClosed("skill:chore-died", "p-chore"), 0,
    "a run that died mid-list never closed, so it has no last-done at all");
  assert.equal(worklist.lastClosed("skill:never-run", "p-chore"), 0, "and a source nobody ran is 0");
  ok("lastClosed answers from CLOSES only — a died run and a source nobody ran are both 0");

  // THE WHOLE POINT. The janitor takes the record; the answer has to survive it.
  const was = worklist.lastClosed("skill:chore-closed", "p-chore");
  assert.ok(worklist.pruneRuns(Date.now() + 15 * DAY) >= 1, "the closed run aged out after two weeks");

  // THE DEAD `lane/` CONVENTION IS RETIRED ON SIGHT, at any age, done or not (2026-10-14). Three
  // 2026-09-28 records spelled their source "lane/<branch>" — pre-`lane:` — and were invisible AND
  // immortal: no reader keys on that spelling, and never-all-done meant the age rule never touched
  // them. The janitor is the only door that can honestly end them.
  {
    worklist.writeRun("legacy1", "session:sweepproj:abc", [{ id: "1", text: "x", state: "active" }], "lane/old-way");
    assert.ok(worklist.misspelledLane("lane/old-way"), "the predicate knows the dead spelling");
    assert.ok(!worklist.misspelledLane("lane:lane/new-way"), "...and does not eat the real one");
    const swept = worklist.pruneRuns(Date.now());
    assert.ok(swept >= 1, "a legacy-spelled record is retired immediately, not aged");
    assert.ok(!worklist.all().some((r) => r.source === "lane/old-way"), "and it is gone from the store");
    ok("a pre-`lane:` record is retired by the janitor — it was invisible to every reader and too undone to ever age out");
  }
  assert.deepEqual(worklist.read(worklist.runOwner(closed)), [], "its record is gone from disk");
  assert.equal(worklist.lastClosed("skill:chore-closed", "p-chore"), was,
    "and the answer is unchanged — the janitor cannot blind the board");
  assert.equal(worklist.read(worklist.runOwner(died))[0].text, "got this far",
    "while the run that DIED is still there, untouched by any of this");
  ok("a close outlives its run record — the stamp is what the sweep leaves behind");

  const longAgo = Date.now() - 42 * DAY;
  assert.equal(worklist.stampClosed("skill:chore-long-ago", sess, longAgo), longAgo,
    "a stamp can be written for a close that already happened");
  assert.equal(worklist.lastClosed("skill:chore-long-ago", "p-chore"), longAgo,
    "so a line whose run is long gone reads 42 days ago");
  ok("the difference the stamp buys: `42 days ago` instead of `never`, which was the wrong answer");

  assert.equal(worklist.stampClosed("skill:chore-long-ago", sess, longAgo - DAY), longAgo,
    "an older close does not move the stamp backwards");
  assert.equal(worklist.lastClosed("skill:chore-long-ago", "p-chore"), longAgo, "...so the answer holds");
  ok("a stamp only ever moves forward — an out-of-order write cannot age a line");

  worklist.writeRun(worklist.newRunId(), sess, [{ id: "1", text: "again", state: "done" }], "skill:chore-long-ago");
  assert.ok(worklist.lastClosed("skill:chore-long-ago", "p-chore") > longAgo,
    "a close today beats a stamp from six weeks ago");
  ok("record and stamp are one truth at two resolutions — both are read and the NEWEST close wins");

  worklist.writeRun(worklist.newRunId(), "session:p-other:s1", [{ id: "1", text: "elsewhere", state: "done" }], "skill:chore-elsewhere");
  assert.equal(worklist.lastClosed("skill:chore-elsewhere", "p-chore"), 0,
    "another project's close is not this place's");
  assert.ok(worklist.lastClosed("skill:chore-elsewhere", "p-other") > 0, "it belongs to the place it ran in");
  assert.ok(worklist.lastClosed("skill:chore-elsewhere") > 0, "and no place at all counts every place");
  ok("a close is scoped to the project it ran in — one agent's board is not checked off by another's");

  assert.ok(fs.existsSync(worklist.STAMPS), "the stamps live in one sidecar file");
  assert.ok(!worklist.all().some((r) => /chore-stamps/.test(r.owner)),
    "and all() never draws it as a worklist — a sidecar is excluded by SHAPE, not by name");
  ok("the stamp sidecar is not a worklist — the `<id>.subs.json` bug does not recur here");

  const before = fs.readdirSync(worklist.DIR).sort();
  const stampsBefore = fs.readFileSync(worklist.STAMPS, "utf8");
  worklist.lastClosedBySource("p-chore");
  assert.deepEqual(fs.readdirSync(worklist.DIR).sort(), before, "reading the board creates no file");
  assert.equal(fs.readFileSync(worklist.STAMPS, "utf8"), stampsBefore, "and changes no byte of the store");
  ok("the board's read half writes NOTHING — so nothing it says can disagree with what happened");
}

// ---- 1-3. against a live session -----------------------------------------------
const key = "worklist-test:t1";
const s = await sessions.open({
  projectCode: "worklist-test",
  sessionId: "t1",
  cwd: path.join(scratch, "work"),
  permissionMode: "bypassPermissions",
});

const seen = [];
sessions.subscribe(s.key, (e) => { if (e.kind === "todo.updated") seen.push(e); });

sessions.send(s.key, "Use your worklist tool to record exactly three steps for tidying a README — mark the first active, the others pending. Then stop; do not do the work.");

// wait for the event, with a ceiling so a failure is a failure and not a hang
const deadline = Date.now() + 120000;
while (!seen.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));

if (!seen.length) {
  const kinds = sessions.history(s.key).map((e) => e.kind);
  console.error("no todo.updated. event kinds seen:", JSON.stringify(kinds));
  const err = sessions.history(s.key).find((e) => e.kind === "session.ended" || e.error);
  if (err) console.error("session trouble:", JSON.stringify(err).slice(0, 400));
}
assert.ok(seen.length, "the model reached the worklist tool and it emitted todo.updated");
ok("the tool reaches the model — it is loaded, not hidden behind ToolSearch");

const ev = seen[seen.length - 1];
assert.equal(ev.kind, "todo.updated");
assert.ok(Array.isArray(ev.items) && ev.items.length >= 2, "the event carries the whole list");
assert.ok(ev.items.every((i) => i.id && i.text && i.state), "every item has id, text, state");
assert.ok(ev.items.every((i) => ["pending", "active", "done"].includes(i.state)), "states are the agreed three");
assert.equal(ev.items.filter((i) => i.state === "active").length, 1, "one active in the emitted event");
ok(`todo.updated carries the whole list (${ev.items.length} items), one active`);

// the rule-3 envelope, stamped centrally — a subscriber must know whose list this is
assert.equal(ev.sessionId, "t1");
assert.equal(ev.projectCode, "worklist-test");
assert.ok(ev.cwd && ev.ts, "cwd and ts are stamped");
ok("the event carries the RFC-048 envelope like every other kind");

// ---- 3. IT RIDES HISTORY — the whole point of full-list-every-time -------------
// A subscriber that attaches NOW has seen none of the traffic above. It must be
// able to render the current list from history alone.
const history = sessions.history(s.key);
const fromHistory = history.filter((e) => e.kind === "todo.updated");
assert.ok(fromHistory.length, "todo.updated is in history, not only on the live wire");
const latest = fromHistory[fromHistory.length - 1];
assert.deepEqual(latest.items, ev.items, "the last history copy IS the current list");
ok("a late subscriber renders the current list from history, from ONE event");

// ---- 5. THE PLAN SURVIVES A RESTART ---------------------------------------------
// systemview-test renders the worklist un-gated on `working` because "the plan
// outlives the turn that wrote it". That is only true if it also outlives a
// RESTART — sessions here outlive views and restarts by design, and the worklist
// must not be the one piece of session state that quietly doesn't.
// RFC-005 §3 moved this OUT of the session store and into an owner-keyed file, so the assertion
// moved with it — and the reason is the point of the change: the store copy was readable only by
// the session that wrote it, and a job's list has to be readable by whatever reads it afterwards.
{
  const owner = `session:${s.key}`;
  const items = worklist.read(owner);
  assert.ok(items.length, "the list is persisted under its own owner");
  assert.deepEqual(items, ev.items, "what is persisted IS the current list");
  ok("the worklist is written to its owner's file, not only held in memory");

  const seen = worklist.all().find((w) => w.owner === owner);
  assert.ok(seen, "and something that is not this session can find it");
  assert.equal(seen.total, ev.items.length, "with its counts readable from outside");
  ok("a worklist is readable AFTER the fact, by an owner it does not belong to");

  const store = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "sessions.json"), "utf8"));
  assert.ok(!(store[s.key] || {}).worklist, "and the old second copy in the run store is gone");
  ok("one copy of one fact — the run store no longer holds a worklist that can disagree");
}

// ---- PROVENANCE, READ OFF A REAL SESSION (RFC-066 §3) ---------------------------
// The assertion a unit test cannot make: a model calls the tool it was given, a run is born, and the
// HOST — not the input — is what answered "did anyone send me here".
{
  // A `lane:` SOURCE NEEDS ITS BRANCH TO EXIST (2026-10-08). Registering is what makes a lane a
  // lane — his ruling — so the write is the registration door and it refuses a branch nobody cut.
  // This session's cwd has to be a real repo holding `test/live-run`, or the assertion below would be
  // testing the refusal while reading like it tests the write.
  const repo = path.join(scratch, "work");
  const sh = (...args) => require("child_process").spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  fs.mkdirSync(repo, { recursive: true });
  sh("init", "-q");
  fs.writeFileSync(path.join(repo, "README.md"), "# scratch\n");
  sh("add", "-A");
  sh("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
  sh("branch", "test/live-run");
  assert.equal(sh("rev-parse", "--verify", "--quiet", "refs/heads/test/live-run").status, 0,
    "the branch the lane is about to be registered against really exists");

  const seen = [];
  sessions.subscribe(s.key, (e) => { if (e.kind === "run.started") seen.push(e); });
  sessions.send(
    s.key,
    "Call your worklist tool ONCE with source \"lane:test/live-run\", one item " +
      "{id:\"1\",text:\"tidy the readme\",state:\"done\"}. Then stop and say nothing else."
  );
  const dl = Date.now() + 120000;
  while (!seen.some((e) => e.source === "lane:test/live-run") && Date.now() < dl) {
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!seen.length) {
    console.error("no run.started. kinds seen:", JSON.stringify(sessions.history(s.key).map((e) => e.kind)));
  }
  const row = worklist.laneRuns("worklist-test").find((r) => r.source === "lane:test/live-run");
  assert.ok(row, "the run record exists, found the way a lane row finds it");
  ok("a live agent opened a sourced run through `set` and it is on disk");
  // WHICH REPO, on the record — stamped at registration from the repo that held the branch. The
  // scratch repo is registered with no project code, so the folder's own name is the answer.
  await new Promise((r) => setTimeout(r, 300)); // the stamp rides a microtask behind the write
  const stamped = worklist.laneRuns("worklist-test").find((r) => r.source === "lane:test/live-run");
  assert.equal(stamped.repo, "work", "the lane row says which repo holds its branch");
  ok("a lane row names its repo — the strip can answer 'is this repo clean'");

  // THE TURN WAS STARTED BY THE HUMAN — sessions.send() above is the user's message, so the host's
  // own answer to "did anyone send me here" must be no-this-was-asked-for.
  assert.equal(row.selfDirected, false,
    "a run born in a turn the user started is commissioned work, and the HOST is what says so");
  ok("selfDirected reads false for a user-started turn — read off the session, never off the input");

  // AND THE OTHER HALF OF THE RULE: a lane whose branch does not exist is REFUSED, so a row can
  // never point at work that is not there. 2026-10-04 this happened for real — a lane briefed
  // `lane:lane/job-authoring` drove a complete 9/9 run and left a record addressed to a branch
  // nobody ever cut.
  const before = worklist.laneRuns("worklist-test").length;
  sessions.send(
    s.key,
    "Call your worklist tool ONCE with source \"lane:test/never-cut\", one item " +
      "{id:\"1\",text:\"anything\",state:\"active\"}. Then stop and say nothing else."
  );
  const dl2 = Date.now() + 120000;
  while (Date.now() < dl2) {
    const txt = JSON.stringify(sessions.history(s.key));
    if (/No branch "test\/never-cut" exists/.test(txt)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const hist = JSON.stringify(sessions.history(s.key));
  if (!/never-cut/.test(hist)) console.error("HISTORY TAIL:", hist.slice(-1200));
  assert.ok(/never-cut/.test(hist), "the refusal reached the agent, naming the branch");
  assert.equal(worklist.laneRuns("worklist-test").length, before,
    "and NO run record was written — a refused registration leaves nothing behind");
  ok("a lane whose branch was never cut is refused BY NAME, and leaves no row pointing at nothing");
}

// simulate the restart: drop the in-memory session, reopen the same key, and
// assert a subscriber that has seen NOTHING still gets the plan.
await sessions.kill(s.key, { forget: false }).catch(() => sessions.kill(s.key));

// THE STRIP READS RUN FILES FOR EVERY KIND OF ROW, not only lanes (2026-10-14). His report: "the
// job rows disappeared, I didn't delete them" — they came from in-memory session events, so a shell
// restart erased them while lane rows, which are read off disk, stood. The ages below are still
// faked on disk deliberately: they are what proves age no longer decides anything.
{
  const now = Date.now();
  const sess = "session:stripproj:abc";
  // writeRun stamps its own `updatedAt`, so the record is aged on disk afterwards — the point of
  // these assertions is the age test, and faking the clock would test the fake.
  const mk = (id, source, items, updatedAt) => {
    worklist.writeRun(id, sess, items, source);
    const f = path.join(worklist.DIR, `run-${id}.json`);
    const rec = JSON.parse(fs.readFileSync(f, "utf8"));
    rec.updatedAt = updatedAt;
    fs.writeFileSync(f, JSON.stringify(rec, null, 2));
  };
  const DONE = [{ id: "1", text: "a", state: "done" }];
  const OPEN = [{ id: "1", text: "a", state: "done" }, { id: "2", text: "b", state: "active" }];

  mk("s1", "lane:lane/ancient", DONE, now - 400 * 24 * 3600 * 1000);
  mk("s2", "job:fresh", DONE, now - 60 * 1000);
  mk("s3", "job:ancient", DONE, now - 400 * 24 * 3600 * 1000);
  mk("s4", "skill:died-long-ago", OPEN, now - 400 * 24 * 3600 * 1000);
  mk("s5", "something-else:x", DONE, now - 60 * 1000);

  const got = worklist.stripRuns("stripproj").map((r) => r.source);

  got.includes("lane:lane/ancient")
    ? ok("a LANE row is unbounded — it stands at any age, because it dies at cleanup and nothing else")
    : bad("an old lane row was dropped");
  got.includes("job:fresh")
    ? ok("a job that closed recently still draws its row, which is the whole report: a 3am run leaves a trace")
    : bad("a recently closed job row was dropped");
  // AND SO DOES ONE THAT CLOSED A YEAR AGO. The 24h window this replaces (2026-10-14) was the
  // file's own rule, not his: *"a row that vanishes because its run finished is a row he cannot
  // find again, and watching them is what the strip is FOR."* Age is no longer a reason a row is
  // missing — `pruneRuns` deleting the record at fourteen days is, and the ✕ he presses is.
  got.includes("job:ancient")
    ? ok("a job closed LONG ago still draws — nothing but his press and the janitor takes a row away")
    : bad("an old closed job row was hidden by age");
  got.includes("skill:died-long-ago")
    ? ok("an OPEN run draws at any age — a procedure that died three days ago is exactly what to see")
    : bad("a dead run was hidden because it was old");
  !got.includes("something-else:x")
    ? ok("a source that is neither lane, job nor skill draws nothing")
    : bad("an unknown source drew a row");
  worklist.stripRuns("otherproj").length === 0
    ? ok("and it is project-scoped, like laneRuns — another project's runs are not this chat's rows")
    : bad("stripRuns leaked another project's runs");

  // ── THE SESSION'S OWN PLAN IS A ROW ──────────────────────────────────────────────────────────
  // His ruling, 2026-11-07: *"default list always… I don't know why the default list is ever
  // disappearing."* It disappeared from the DISK half only: the window learns the plan from a live
  // `todo` event too, which is why writing one makes the row appear that second, and this read is
  // what rebuilds it after a reload. The filter wanted `owner: "run:…"` and a sourced prefix —
  // exactly what a plan is not — so the row lived only while the session kept re-writing it.
  //
  // AND IT IS MATCHED ON THE OWNER. A session file carries no `session` field (it IS the session),
  // so the run-shaped test can never see it: the first fix reused that test and still returned
  // every run and no plan.
  worklist.write(sess, [{ id: "p1", text: "the session's own plan", state: "active" }]);
  const withPlan = worklist.stripRuns("stripproj");
  const plans = withPlan.filter((r) => r.owner.startsWith("session:"));
  plans.length === 1
    ? ok("the session's own plan draws a row — it is what the drawer is for, and it has no source to qualify on")
    : bad(`the default list is missing from the strip (${plans.length} plan rows)`);
  plans.length === 1 && !plans[0].source
    ? ok("...and it still carries NO source, because it is not a run: no nudge, no record of a procedure followed")
    : bad("the plan row arrived with a source on it");
  worklist.write(sess, []);
  worklist.stripRuns("stripproj").some((r) => r.owner.startsWith("session:"))
    ? ok("an EMPTY plan still draws — a surface that vanishes when there is nothing on it is one you cannot put the first thing on")
    : bad("the plan row disappeared once it was emptied");
  worklist.stripRuns("otherproj").some((r) => r.owner.startsWith("session:"))
    ? bad("another project's plan leaked into this chat's rows")
    : ok("and the plan is project-scoped like everything else here");
}

// ─── WHAT THE WRITE SAYS BACK ABOUT ITS OWN SOURCE ────────────────────────────────────────────
// The row above is ABSENT for an unknown source, which is correct and was also silent: nothing
// told the agent that the list it just wrote is held by nothing. `made-up-kind:run-the-proofs` sat
// four-of-thirteen and un-nudged from 29 Oct because of exactly that, so the reminder is pinned
// here beside the assertion about the missing row — the two halves of one honest answer.
{
  const sessions = require("../electron/agents/sessions.cjs");
  const SKILLS = [{ name: "assignment" }];
  // THE UNKNOWN-PREFIX FIXTURE IS NOT `assignment:` ANY MORE. It was, because that was the real
  // 29-Oct incident — a run sourced `assignment:run-the-proofs` that nothing held. His ask made
  // `assignment:` a KIND, so the fixture became a known prefix and this assertion started proving
  // the opposite of what it says. The incident is still the reason the sentence exists; the example
  // has to be a prefix nothing reads, or the guard is testing the registry rather than the door.
  const JOBS = [{ id: "proactive-development", name: "Proactive development" }];
  const note = (src) => sessions.sourceNote(src, { skills: SKILLS, jobs: JOBS });

  /not a prefix this system reads/.test(note("made-up-kind:run-the-proofs"))
    ? ok("an unknown PREFIX is named as unreadable, rather than passing in silence")
    : bad("an unknown prefix still writes a run with nothing said about it");
  /never nudged/.test(note("made-up-kind:run-the-proofs"))
    ? ok("...and it says what that costs: no row, never nudged")
    : bad("the reminder does not say what an unreadable source costs");
  !/not a prefix this system reads/.test(note("skill:assignment")) && note("skill:assignment") === ""
    ? ok("a known skill source says nothing — silence is the right answer when the record is readable")
    : bad("a legitimate skill source was warned about");
  /no skill named/.test(note("skill:made-up-thing"))
    ? ok("an unknown skill NAME is a mild reminder, never a refusal — a scratch namespace is legitimate")
    : bad("an unknown skill name is not reminded about");
  note("job:proactive-development") === "" && /no job/.test(note("job:nope"))
    ? ok("the same asymmetry for jobs: known is silent, unknown is a note")
    : bad("the job branch does not match the skill branch");
  /registered as a lane/.test(note("lane:lane/x"))
    ? ok("a lane says so POSITIVELY — registering is the whole act, so the call that does it confirms it")
    : bad("a lane source does not confirm its registration");

  // A CORRECTION IS HELD, AND THE DOOR HAS TO SAY SO. This sentence was false for the whole of the
  // day §2.8 landed: `correction:` joined the chaser's sources, the strip's filter and the work
  // retention window, and this door went on telling the agent working one that anything outside
  // skill/job/lane "draws no row and is never nudged". Measured 2026-11-09 on a real correction
  // from the manager — drawing its own tab, actively being chased, reported as unheld.
  const withSources = (src, sources) => sessions.sourceNote(src, { skills: SKILLS, jobs: JOBS, sources });
  const held = withSources("correction:manager", ["job:", "skill:", "correction:"]);
  /row in the corrections tab/.test(held) && /is chased like a job or a skill/.test(held) && !/never nudged/.test(held)
    ? ok("a correction says so POSITIVELY — its own tab, chased, and how it closes")
    : bad("a correction is not told it is held: " + held);
  /sent by manager/.test(held)
    ? ok("…and it names who sent it, which is the one thing the source carries that the items do not")
    : bad("the note does not say who sent the correction");

  // AND THE CLAIM IS DERIVED FROM HIS SWITCH, not written beside it — which is the whole fix. Take
  // corrections out of the chaser's sources and the sentence has to change with them, or the door
  // is back to asserting something it cannot see.
  const off = withSources("correction:manager", ["job:", "skill:"]);
  /NOT chased/.test(off) && /switched off in his worklist settings/.test(off)
    ? ok("with corrections switched off, the door says the row exists and the chase does not")
    : bad("the note claims chasing regardless of the setting: " + off);

  // THE SILENT CASE STILL SPEAKS, and it now names four prefixes rather than three.
  const unknown = withSources("made-up-kind:run-the-proofs", ["job:", "skill:", "correction:"]);
  /not a prefix this system reads/.test(unknown) && /correction:/.test(unknown)
    ? ok("an unknown prefix is still named, and the sentence lists every prefix that IS read")
    : bad("the unknown-prefix note is stale: " + unknown);
}

// ---- THE 50-ITEM CAP SAYS WHAT IT DROPPED ---------------------------------------------------
// Measured by buapi-3e, 2026-12-25: a standing assignment sent 51 items, 50 were stored, and the one
// dropped was the ANCHOR — the item designed to stay `active` because only he closes it. Every stored
// item was therefore `done`, so the run read complete and CLOSED. A standing run ended by arithmetic.
// The cap stays; what it owed was the sentence. Asserted at the door, because the silence was there
// and the truncation itself has been correct in `normalize` all along.
{
  const calls = [];
  const tools = worklist.toolsFor((items, source) => calls.push({ items, source }));
  const setTool = tools.find((t) => t.name === worklist.TOOL);
  const text = (r) => String(((r.content || [])[0] || {}).text || "");
  const items = (n, lastActive) =>
    Array.from({ length: n }, (_, i) => ({
      id: String(i + 1),
      text: `item ${i + 1}`,
      state: lastActive && i === n - 1 ? "active" : "done",
    }));

  const fifty = text(await setTool.handler({ items: items(50, true), source: "assignment:cap" }, {}));
  assert.ok(!/NOT stored/.test(fifty), `a list exactly at the cap talked about dropping: ${fifty}`);
  assert.match(fifty, /49\/50 done/);
  ok("A LIST EXACTLY AT THE CAP SAYS NOTHING ABOUT DROPPING — the sentence appears only when something really went");

  const overBy = text(await setTool.handler({ items: items(51, true), source: "assignment:cap" }, {}));
  assert.match(overBy, /1 item of the 51 you sent was NOT stored/);
  assert.match(overBy, /the list holds 50/);
  assert.match(overBy, /if the item you lost was the one keeping this run open, the run just read complete/);
  assert.equal(calls[calls.length - 1].items.length, 50, "the cap itself is unchanged — 50 stored");
  assert.ok(calls[calls.length - 1].items.every((i) => i.state === "done"), "…and the anchor really is gone, which is the whole consequence");
  ok("...and ONE OVER THE CAP NAMES WHAT WENT, the number sent, and the consequence a standing run actually suffers — the item dropped is the LAST one, which is where an anchor sits");

  const wayOver = text(await setTool.handler({ items: items(58, true), source: "assignment:cap" }, {}));
  assert.match(wayOver, /8 items of the 58 you sent were NOT stored/);
  assert.match(wayOver, /Re-send with 8 fewer/);
  ok("...plural reads as plural and the remedy carries the arithmetic, so nobody has to work out how many to cut");

  const blank = text(await setTool.handler({ items: [{ id: "1", text: "real", state: "active" }, { id: "2", text: "", state: "pending" }], source: "assignment:cap" }, {}));
  assert.ok(!/NOT stored/.test(blank), `an empty-text item was reported as a cap casualty: ${blank}`);
  ok("...and an item dropped for having NO TEXT is never reported as a cap casualty — two different losses, and conflating them sends a reader to cut a list that was never too long");
}

// ---- AND THE TRUNCATION IS ON THE RECORD, FOR WHOEVER ARRIVES LATER -------------------------
// buapi-3e's residue after the cap was made loud, and they were right that the announcement cannot
// reach it: a run reads complete because every STORED item is done, so completeness is derived from a
// set the write may have reshaped — and nothing on the record said the list it closed on is not the
// list that was sent. The reply fixes the writer's blindness at the moment of the write; this fixes
// the reader's, forever.
{
  const rid = worklist.newRunId();
  worklist.writeRun(rid, "session:trunc:s1", [{ id: "1", text: "only item", state: "active" }], "assignment:trunc");

  assert.equal(worklist.markTruncated(rid, { sent: 50, stored: 50 }), null, "nothing lost is nothing to stamp");
  const row0 = worklist.all().find((x) => x.owner === worklist.runOwner(rid));
  assert.ok(!row0.truncated, "…and no key is written on a clean write");
  ok("A WRITE THAT LOST NOTHING STAMPS NOTHING — the record stays silent where there is nothing to say");

  const st = worklist.markTruncated(rid, { sent: 58, stored: 50 });
  assert.equal(st.sent, 58);
  assert.equal(st.stored, 50);
  const row = worklist.all().find((x) => x.owner === worklist.runOwner(rid));
  assert.equal(row.truncated.sent, 58, "the count the write was GIVEN is on the run record");
  assert.equal(row.truncated.stored, 50, "…beside the count it KEPT");
  ok("WHAT A WRITE WAS GIVEN IS RECORDED BESIDE WHAT IT KEPT — a run that closed by arithmetic is legible to somebody who was not watching the reply");

  const tools = worklist.toolsFor(() => {}, () => [], null, () => "", () => ({ id: rid, source: "assignment:trunc" }), null, null, {}, () => "session:trunc:s1");
  const readTool = tools.find((t) => t.name === worklist.TOOL_READ);
  const said = String((((await readTool.handler({}, {})).content || [])[0] || {}).text || "");
  assert.match(said, /a write to this run sent 58 items and 50 were stored/);
  assert.match(said, /derived from the stored set rather than from what was sent/);
  ok("...and the READ surfaces it, because a stamp nobody reads is the same defect in a new costume");

  // AND THE BANNER CARRIES ITS DATE, because the stamp PERSISTS and a tenseless sentence about a
  // persisting stamp is in the wrong tense. buapi-6b measured it from their own seat: "a write sent
  // 51 items and 50 were stored" is indistinguishable from "the write you just made was truncated",
  // and they nearly re-sent a list that had dropped nothing — only the `at` field told them
  // otherwise. The persistence is RIGHT (the caveat stays true for the run's life); the wording was
  // not. So this asserts the two tenses are DISTINGUISHABLE, which is the whole of the fix.
  const bannerFor = async (at) => {
    worklist.markTruncated(rid, { sent: 58, stored: 50, at });
    const t = worklist.toolsFor(() => {}, () => [], null, () => "", () => ({ id: rid, source: "assignment:trunc" }), null, null, {}, () => "session:trunc:s1");
    const r = t.find((x) => x.name === worklist.TOOL_READ);
    return String((((await r.handler({}, {})).content || [])[0] || {}).text || "");
  };
  const fresh = await bannerFor(Date.now());
  const stale = await bannerFor(Date.now() - 3 * 24 * 3600 * 1000);
  assert.match(fresh, /TRUNCATED moments ago/, fresh);
  assert.match(stale, /TRUNCATED 3d ago/, stale);
  assert.notStrictEqual(
    (fresh.match(/TRUNCATED [^—]+—/) || [""])[0],
    (stale.match(/TRUNCATED [^—]+—/) || [""])[0],
    "a truncation three days old reads exactly like one that just happened — which is the defect"
  );
  // AND IT SAYS WHICH KIND OF STATEMENT IT IS, so a reader does not have to infer it from a date.
  assert.match(stale, /STANDING CAVEAT ON THE RUN, NOT A REPORT ON YOUR LAST WRITE/);
  assert.match(stale, /Re-send the list only if the date above is the write you just made/);
  // The absolute time rides it too — a relative age alone cannot be checked against anything.
  assert.match(stale, /\(\d{4}-\d{2}-\d{2} \d{2}:\d{2}Z\)/, stale);
  ok("...and the banner CARRIES ITS DATE and names itself a standing caveat — a three-day-old truncation no longer reads as the write you just made");
  worklist.markTruncated(rid, { sent: 58, stored: 50 });

  // AND IT SURVIVES THE NEXT UNRELATED WRITE, which is the passenger problem this file's own comment
  // warns about: every key a writer does not own is carried forward BY HAND, and one forgotten there
  // is destroyed by the next tick — precisely when a truncated run is still being worked. Both halves
  // of this field were initially wrong (the carry list and `all()`'s projection) and its own test is
  // what caught them, which is the argument for asserting a stamp rather than trusting the writer.
  worklist.writeRun(rid, "session:trunc:s1", [{ id: "1", text: "only item", state: "done" }], "assignment:trunc");
  const afterTick = worklist.all().find((x) => x.owner === worklist.runOwner(rid));
  assert.ok(afterTick.truncated, "a later list write destroyed the stamp");
  assert.equal(afterTick.truncated.sent, 58);
  ok("...and it SURVIVES the next unrelated write — a passenger not named in the carry list is destroyed by the very next tick, which is when a truncated run is still being worked");
}

// ---- A SOURCED WRITE SAYS WHICH RUN IT OPENED -----------------------------------------------
// Second half of buapi-3e's report: a sourced `set` after a run has closed opens a NEW run — correct
// and documented — and the reply said nothing, so one standing assignment's record split across two
// run ids under one source and they found it by `ls -lt` on the worklists directory.
{
  const text = (r) => String(((r.content || [])[0] || {}).text || "");
  const one = [{ id: "1", text: "the work", state: "active" }];
  // THE FIXTURE NOW CARRIES A SOURCE, which is the whole reason the defect below could live here:
  // `getRun()` answers `{id, source, items}` in life and this returned an id alone, so a test could
  // not tell "this source's run reopened" from "some other procedure's run closed to make way" —
  // and neither could the reply. buapi-6b measured the consequence 2026-12-26, twice in one hour.
  let current = null;
  const tools = worklist.toolsFor(
    (items, src) => { current = current ? { id: "run-second", source: src } : { id: "run-first", source: src }; },
    () => [], null, () => "", () => current,
  );
  const setTool = tools.find((t) => t.name === worklist.TOOL);

  const first = text(await setTool.handler({ items: one, source: "assignment:split" }, {}));
  assert.match(first, /OPENED run run-first under assignment:split\./);
  assert.ok(!/split across two/.test(first), "the first run is not a split");
  ok("A SOURCED WRITE NAMES THE RUN IT OPENED — the id was nowhere in the reply, and it is the handle every other verb reports back");

  const second = text(await setTool.handler({ items: one, source: "assignment:split" }, {}));
  assert.match(second, /OPENED run run-second under assignment:split/);
  assert.match(second, /the previous one \(run-first\) is no longer open/);
  assert.match(second, /split across two run ids/);
  ok("...and when a write REOPENS a source whose run had closed, it says so and names both — the split is visible at the moment it happens instead of by `ls -lt` days later");

  // A DIFFERENT PROCEDURE'S RUN BEING DISPLACED IS THE ORDINARY CASE, AND THE REPLY MUST NOT CALL
  // IT A CLOSE. The old sentence said "closed to make way" about a run that stays OPEN on disk —
  // `currentRun` is a single in-memory live slot; the chaser and openRunsFor read disk — and buapi-c6
  // measured the cost 2026-12-31: told their run had closed mid-walk at 1/6, they recovered only by
  // discovering empirically that a set under the same source resumes the same id. The reply now says
  // the slot moved, says the run is NOT closed, and says the resume move.
  current = { id: "run-elsewhere", source: "assignment:some-other-work" };
  const other = text(await setTool.handler({ items: one, source: "skill:a-procedure" }, {}));
  assert.match(other, /OPENED run run-second under skill:a-procedure/);
  assert.match(other, /the live slot moved off run-elsewhere \(under assignment:some-other-work\)/);
  assert.match(other, /NOT closed: it stands open and chased/);
  assert.match(other, /a set under its source resumes it by the same id/);
  assert.ok(!/closed to make way/.test(other), `the displaced run was reported closed: ${other}`);
  assert.ok(!/split across two run ids/.test(other), `a benign displacement was reported as a split: ${other}`);
  assert.match(other, /Nothing of either source's record is split/);
  ok("...and a DIFFERENT source's run being displaced is said as a SLOT MOVE naming whose it was — not a close, because the run stays open on disk, chased, and resumable by the same id");

  // AND WHERE THE SOURCE CANNOT BE READ, THE ANSWER IS "UNKNOWN" — not the reassurance and not the
  // alarm. A reply that guessed either way would be the same defect with a different default.
  current = { id: "run-nameless" };
  const unknown = text(await setTool.handler({ items: one, source: "skill:a-procedure" }, {}));
  assert.match(unknown, /the live slot moved off run-nameless/);
  assert.match(unknown, /source could not be read here/);
  assert.match(unknown, /not closed by this write/);
  assert.ok(!/split across two run ids/.test(unknown) && !/nothing of this source's record is split/.test(unknown), unknown);
  ok("...and an unreadable source answers UNKNOWN rather than defaulting to either story");

  const same = text(await setTool.handler({ items: one, source: "" }, {}));
  assert.ok(!/OPENED run/.test(same), `an unsourced session plan announced a run: ${same}`);
  ok("...and an UNSOURCED session plan announces no run at all, because it is not one");
}

// ---- ASSIGN — writing ANOTHER agent's list, the verb behind a correction -------------------
// ASSERTED THROUGH THE DOOR, NOT THE MODULE, and that is the whole lesson of 2026-11-09: three
// sentences were false at the MCP door while their module assertion was green, because the door
// composed a narrower answer than the verb returned. So these hold the real handler out of
// `toolsFor` and read what an agent would actually be told.
{
  const nudge = require("../electron/agents/nudge.cjs");
  const doorFor = (slot) => {
    const said = [];
    // AND WHAT IT ANNOUNCED. The write is not the arrival: the owing agent's window re-reads the
    // run files on a tick from its own session's events, so an assign that announces nothing
    // leaves the row waiting for something unrelated to happen. Collected here so the handler's
    // half of that is asserted rather than assumed from the shell's side.
    const told = [];
    const tools = worklist.toolsFor(
      () => {}, () => [], null, () => "", null, null, null,
      {
        slot,
        onRefused: ({ verb, reason }) => said.push(`${verb}: ${reason}`),
        onAssigned: (a) => told.push(a),
      }
    );
    const t = tools.find((x) => x.name === worklist.TOOL_ASSIGN);
    return { said, told, call: (a) => t.handler(a, {}) };
  };
  const text = (r) => String(((r.content || [])[0] || {}).text || "");
  const runsFor = (slot) => worklist.all().filter((r) => worklist.placeOf(r.session) === slot);

  // EMPTY AUTHORITY MEANS REFUSED, never "anyone" — the one outcome the field exists to prevent.
  nudge.writeSettings({ managers: [] });
  let d = doorFor("manager");
  let r = await d.call({ for: "bu", items: [{ text: "fix it", state: "pending" }] });
  assert.match(text(r), /no agent is named among the managers/, "with nobody named, even a would-be manager is refused");
  assert.equal(runsFor("bu").length, 0, "…and nothing was written");
  assert.equal(d.said.length, 1, "…and the refusal was SAID, not only returned");
  ok("an empty managers list refuses everybody — a blank authority is not a permissive one");

  // THE OLD SPELLING STILL WORKS. Every settings file on this machine holds `"manager": "manager"`,
  // and refusing it would silently un-manager the one agent that had the ability.
  nudge.writeSettings({ managers: undefined, manager: "manager" });
  assert.deepEqual(nudge.readSettings().managers, ["manager"], "a bare string is read as a list of one");
  d = doorFor("manager");
  r = await d.call({ for: "bu", items: [{ text: "from the old spelling", state: "pending" }] });
  assert.match(text(r), /assigned to bu/, "an agent named by the old singular field can still assign");
  for (const x of runsFor("bu")) worklist.deleteRun(x.owner.replace(/^run:/, ""));
  ok("the old `manager: \"name\"` spelling is read as a list of one — nothing he has set breaks");

  // SEVERAL MANAGERS, AND EVERY ONE OF THEM CAN ASSIGN. His ask: the ability is not a role, so one
  // agent reading work against the doctrine and another sitting above an arc both hold the verb.
  nudge.writeSettings({ managers: ["manager", "systemview-test"] });
  for (const who of ["manager", "systemview-test"]) {
    const dd = doorFor(who);
    const rr = await dd.call({ for: "bu", items: [{ text: `from ${who}`, state: "pending" }] });
    assert.match(text(rr), /assigned to bu/, `${who} is on the list, so ${who} can assign`);
  }
  assert.equal(runsFor("bu").length, 2, "two managers, two runs in the owing agent's place");
  for (const x of runsFor("bu")) worklist.deleteRun(x.owner.replace(/^run:/, ""));
  ok("more than one agent holds the ability, and each one's assign lands");

  // AND AN AGENT OFF THE LIST IS STILL REFUSED — the point of a whitelist.
  d = doorFor("buapi");
  r = await d.call({ for: "bu", items: [{ text: "fix it", state: "pending" }] });
  assert.equal(runsFor("bu").length, 0, "an agent off the list wrote nothing");
  // THE REFUSAL NAMES WHO CAN, not who it is not. With one manager the old sentence happened to do
  // both; with several, naming one of them would read as though the others did not exist.
  assert.match(text(r), /the managers are/, "the refusal speaks in the plural when there are several");
  assert.match(text(r), /manager, systemview-test/, "…and names all of them");
  assert.match(text(r), /not buapi/, "…and names who was refused");
  ok("an agent off the list is refused, and the refusal names every agent that CAN");

  // ONE NAME READS IN THE SINGULAR, because "the managers are manager" is a sentence nobody wrote.
  nudge.writeSettings({ managers: ["manager"] });
  d = doorFor("systemview-test");
  r = await d.call({ for: "bu", items: [{ text: "fix it", state: "pending" }] });
  assert.match(text(r), /that is manager/, "with exactly one, the refusal reads as it always did");
  assert.equal(runsFor("bu").length, 0, "…and wrote nothing");
  ok("assigning is a manager's, and the refusal says whose it is — singular when there is one");

  // isManager IS THE ONE DEFINITION, so the gate and anything explaining the gate agree.
  assert.equal(nudge.isManager("manager"), true, "a named agent is a manager");
  assert.equal(nudge.isManager("buapi"), false, "an unnamed one is not");
  assert.equal(nudge.isManager(""), false, "and an unnamed SESSION is never one");
  assert.equal(nudge.isManager("manager", { managers: [] }), false, "an empty list is nobody, whoever asks");
  ok("`isManager` answers membership in one place — no second copy to drift");

  // THE MANAGER'S OWN CALL LANDS, and the run belongs to the agent that OWES it.
  d = doorFor("manager");
  r = await d.call({ for: "bu", items: [{ text: "add the missing spec", state: "pending" }] });
  assert.match(text(r), /assigned to bu/, "the answer says who it went to");
  const mine = runsFor("bu");
  assert.equal(mine.length, 1, "one run, owned by the agent that owes it");
  assert.equal(mine[0].items[0].text, "add the missing spec");
  assert.equal(mine[0].source, "correction:manager", "the source names the kind of work and who sent it");
  assert.equal(d.said.length, 0, "a call that lands says no refusal");
  ok("the manager's assign opens a run owned by the agent that owes it, sourced correction:<manager>");

  // IT SURVIVES THE SESSION IT WAS SUBMITTED FROM, which is what makes it a correction rather
  // than a message: the chase matches the SLOT, so any later session of that agent is chased.
  assert.equal(worklist.placeOf(mine[0].session), "bu", "the run's place is the owing agent");
  assert.equal(nudge.sameAgent(mine[0].session, "session:bu:some-later-session"), true,
    "a different session of the same agent is the same agent to the chase");
  assert.equal(nudge.sameAgent(mine[0].session, "session:manager:1"), false, "and another agent is not");
  ok("an assigned run is chased in the owing agent's NEXT session, not lost with the one that sent it");

  // THE CHASER COUNTS IT — the whole of his control over how it nudges.
  assert.equal(nudge.sourceCounts("correction:manager", nudge.DEFAULTS.sources), true,
    "correction: is in the sources the chaser counts");
  assert.equal(nudge.sourceCounts("correction:manager", ["job:", "skill:"]), false,
    "…and taking it out of that list is how he switches it off");
  ok("the chaser counts a correction because `correction:` is in its sources, and nothing else was needed");

  // RETENTION: work, not a receipt — and it only bites on a CLOSED run, which is why the run is
  // finished first. The first version of this check pruned an OPEN run and could never fail: a run
  // that still has pending items is never swept at either window, so the assertion passed with
  // `correction:` taken straight out of WORK_SOURCE. A guard that cannot fail reads as coverage.
  const assigned = runsFor("bu")[0];
  worklist.writeRun(
    assigned.owner.replace(/^run:/, ""),
    assigned.session,
    assigned.items.map((i) => ({ ...i, state: "done" })),
    assigned.source
  );
  assert.equal(runsFor("bu").length, 1, "still one run, now closed");
  worklist.pruneRuns(Date.now() + 13 * 3600000);
  assert.equal(runsFor("bu").length, 1, "thirteen hours past closing — beyond the 12h list window — a correction is still there");
  worklist.pruneRuns(Date.now() + 15 * 24 * 3600000);
  assert.equal(runsFor("bu").length, 0, "…and fifteen days on it is gone, like any other work run");
  ok("a CLOSED correction is kept the work window, not the list window — one submitted in the evening survives the night");

  // THE REFUSALS THAT ARE NOT ABOUT AUTHORITY.
  r = await d.call({ for: "", items: [{ text: "x", state: "pending" }] });
  assert.match(text(r), /name the agent that owes it/, "a run nobody owns is refused");
  r = await d.call({ for: "manager", items: [{ text: "x", state: "pending" }] });
  assert.match(text(r), /assigning to yourself is `set`/, "assigning to yourself is refused, and told which verb to use");
  r = await d.call({ for: "bu", items: [] });
  assert.match(text(r), /no steps is nothing to act on/, "an empty list is refused");
  assert.equal(runsFor("bu").length, 0, "none of the three wrote anything — the only run there was swept above, by design");
  ok("no owner, yourself, and an empty list are each refused with the reason — and none of them writes");

  // THE BRIEF — his design, 2026-11-09: a correction has to be able to carry "more words than" a
  // list of steps. Asserted on the RECORD, because that is where it has to survive: a brief that
  // lives only in the answer the manager got is a brief the owing agent never sees.
  r = await d.call({
    for: "bu",
    items: [{ text: "embed the spec", state: "pending" }],
    brief: "c16 reads met and its fold is empty — the mark cites a run that was never saved.",
  });
  // THE SIZE, NOT A BOOLEAN. "and a brief" reads the same whether the prose landed whole or was
  // capped at the write — so the caller could not see the one failure the cap can cause.
  assert.match(text(r), /and a brief \(80c\)/, "the answer says how much prose landed, so a capped one is visible at the door");
  let withBrief = runsFor("bu")[0];
  assert.match(withBrief.brief, /^c16 reads met/, "the brief is ON the record, beside the items");
  assert.equal(withBrief.items.length, 1, "…and it did not become an item — an item is work, a brief is not");
  ok("a brief rides the record beside the steps, and the door confirms one arrived");

  // AND IT IS THE SENDER'S VOICE, NOT THE OWNER'S — so the owing agent moving the list cannot
  // edit it away. Without this, writeRun's save would drop the field on the first item ticked.
  worklist.writeRun(
    withBrief.owner.replace(/^run:/, ""),
    withBrief.session,
    withBrief.items.map((i) => ({ ...i, state: "done" })),
    withBrief.source
  );
  assert.match((runsFor("bu")[0] || {}).brief || "", /^c16 reads met/,
    "the owing agent finishing every step leaves the brief exactly where the sender put it");
  ok("working the list never rewrites the brief — it is the sender's statement, not a status");

  // NO BRIEF IS AN ABSENT FIELD, never an empty string: the row's tell is "is there one", and ""
  // would draw a quote mark over nothing.
  worklist.pruneRuns(Date.now() + 15 * 24 * 3600000);
  r = await d.call({ for: "bu", items: [{ text: "no prose needed", state: "pending" }] });
  assert.match(text(r), /and no brief/, "the answer says so when none came");
  // TWO SHAPES, ON PURPOSE, and the test has to know which it is reading. On DISK the key is
  // absent — nothing writes a field it has no value for. On the ROW the window reads it is "",
  // because the renderer tests a value and a missing key would make every row's tell undefined.
  const noneRow = runsFor("bu")[0];
  assert.equal("brief" in JSON.parse(fs.readFileSync(noneRow.file, "utf8")), false,
    "the record carries no brief key at all");
  assert.equal(noneRow.brief, "", "…and the row the band draws from says so with a value, not a hole");
  ok("a correction with no brief leaves the key off the record and an empty string on the row");

  // CAPPED, and the cap is on the RECORD rather than trusted to the caller. A report is the right
  // home for anything longer; this just refuses to become one.
  r = await d.call({ for: "bu", items: [{ text: "x", state: "pending" }], brief: "z".repeat(5000) });
  // BY RUN ID, NOT BY INDEX. The earlier run in this block is still OPEN and an open run is never
  // swept at any window — which is the whole point of that rule — so pruning cannot clear the way
  // for an index to mean "the one I just wrote". Reading [0] passed by luck until the order moved.
  const capId = (text(r).match(/run (\S+?)\./) || [])[1];
  const capped = runsFor("bu").find((x) => x.owner === `run:${capId}`);
  assert.ok(capped, "found the run the answer named");
  assert.equal(capped.brief.length, 2000, "two thousand characters and no more");
  assert.match(text(r), /and a brief \(2000c\)/,
    "…and the answer says 2000, not 5000 — the caller sees the truncation at the call site");
  ok("the brief is capped where it is written — prose that wants a document has to be one");

  // THE STRIP IS A MEMBERSHIP LIST, and a run kind missing from it draws a tab that can only ever
  // be empty. Found 2026-11-09 while wiring the brief: stripRuns filtered to lane/job/skill, so an
  // assigned run never reached the window from disk at all — it would have lived only as long as
  // the owing session kept re-writing it from a live event.
  const strip = worklist.stripRuns("bu").filter((x) => String(x.source || "").startsWith("correction:"));
  assert.equal(strip.length, runsFor("bu").length, "the owing agent's strip returns EVERY correction run on disk, not a subset");
  assert.ok(strip.length > 0, "…and there is at least one to return, or this proves nothing");
  assert.equal(worklist.stripRuns("manager").filter((x) => String(x.source || "").startsWith("correction:")).length, 0,
    "…and it is NOT in the sender's strip — the row belongs to whoever owes the work");
  ok("an assigned run reaches the owing agent's band from disk, and only the owing agent's");

  // AND IT IS ANNOUNCED INTO THE PLACE IT LANDED. Measured 2026-11-09 with a real assign from the
  // manager: both runs on disk, stripRuns returning them FIRST, and the owing agent's band reading
  // "0 corrections" — because every other thing that re-reads the run files rides an event the
  // session itself caused, and this one comes from outside it.
  const announced = d.told[d.told.length - 1];
  assert.ok(announced, "the handler announced the write");
  assert.equal(announced.slot, "bu", "…to the OWING agent, not the sender");
  assert.equal(announced.source, "correction:manager", "…carrying the source, so the band knows which tab moved");
  assert.match(String(announced.runId || ""), /^r/, "…and the run it opened");
  ok("an assign announces itself into the owing agent's sessions — the write is not the arrival");

  // A REFUSAL ANNOUNCES NOTHING. Nothing landed, so telling a drawer to re-read would be a tick
  // about work that does not exist.
  const before = d.told.length;
  await d.call({ for: "", items: [{ text: "x", state: "pending" }] });
  await d.call({ for: "bu", items: [] });
  assert.equal(d.told.length, before, "two refusals, no announcements");
  ok("a refused assign announces nothing — only a write that happened is told");
}

// ---- `get` ANSWERS WITH EVERY OPEN RUN, OFF DISK (2026-11-09) ---------------------------------
// The door that is supposed to survive a compaction rendered `currentRun` — ONE in-memory slot,
// taken by whichever sourced write happened last. A session holding two open runs could only see
// the newer one, so the older stood open on disk, nudged by the chaser, and invisible to the one
// call an agent makes to find out where it left off. Measured live: a run at 9/11 unseen while the
// chaser was nudging about it, and the agent told the human "nothing open" in writing.
{
  const owner = "session:p-twoopen:s1";
  const a = worklist.newRunId();
  const b = worklist.newRunId();
  worklist.writeRun(a, owner, [{ id: "1", text: "the older half", state: "done" }, { id: "2", text: "never started", state: "pending" }], "skill:older");
  worklist.writeRun(b, owner, [{ id: "1", text: "the newer one", state: "active" }], "skill:newer");

  // THE PURE HALF FIRST — two open runs for this agent, stalest first.
  const open = worklist.openRunsFor(owner);
  assert.equal(open.length, 2, "both open runs come back, not just the session's current slot");
  assert.deepEqual(open.map((r) => r.source), ["skill:older", "skill:newer"], "stalest first — the chaser's own ordering, so the forgotten one reads first");

  // ALL-DONE IS NOT OPEN, and that is what keeps this from being a list of everything.
  const shut = worklist.newRunId();
  worklist.writeRun(shut, owner, [{ id: "1", text: "finished", state: "done" }], "skill:closed");
  assert.equal(worklist.openRunsFor(owner).some((r) => r.source === "skill:closed"), false, "an all-done run is closed and does not come back");

  // AND IT MATCHES BY AGENT, NOT BY SESSION STRING — the same rule openRunFor follows, so the door
  // and the chaser cannot disagree about whose run it is. A new session of the same agent sees it.
  assert.equal(worklist.openRunsFor("session:p-twoopen:a-different-session").length, 2, "a later session of the same agent still sees its own open runs");
  assert.equal(worklist.openRunsFor("session:somebody-else:s1").length, 0, "and never another agent's");

  // THEN THE DOOR, which is what the agent actually reads.
  const tools = worklist.toolsFor(
    () => {}, () => [{ id: "p", text: "the session plan", state: "done" }], null, () => "",
    () => ({ id: b, source: "skill:newer", items: [{ id: "1", text: "the newer one", state: "active" }] }),
    null, null, {}, () => owner
  );
  const read = await tools.find((t) => t.name === worklist.TOOL_READ).handler({}, {});
  const text = read.content[0].text;
  assert.match(text, /skill:older/, "the run the in-memory slot does NOT hold is in the answer");
  assert.match(text, /skill:newer/, "…and so is the one it does");
  assert.match(text, /1\/2 done/, "with its real count off disk");
  assert.match(text, /never started/, "and its items, so the agent can see where it stopped");

  // A DECLARATION RIDES THE HEADING. An abandoned-but-open run is a different thing from a merely
  // unfinished one, and reading the list without that word invites re-driving accounted-for work.
  worklist.markStatus(a, { text: "abandoned — blocked on his word", by: "skill:older" });
  const again = await tools.find((t) => t.name === worklist.TOOL_READ).handler({}, {});
  assert.match(again.content[0].text, /abandoned — blocked on his word/, "the declaration is said in the heading, not left to be inferred");

  // NO WIRING, OLD SHAPE. A caller holding the tools bare still gets the current run.
  const bare = worklist.toolsFor(
    () => {}, () => [], null, () => "",
    () => ({ id: b, source: "skill:newer", items: [{ id: "1", text: "the newer one", state: "active" }] })
  );
  const bareRead = await bare.find((t) => t.name === worklist.TOOL_READ).handler({}, {});
  assert.match(bareRead.content[0].text, /skill:newer/, "with no owner wired it falls back to the slot — the old shape still answers");
  ok("`get` answers with EVERY open run this agent owns, read off disk, stalest first, declarations said");
}

// ─── A RESTART MUST NOT MAKE A RUN UNCLOSEABLE ────────────────────────────────────────────────
// `get` was taught to read disk; `attach` and `status` were not, and they are the two verbs that
// are the ONLY honest way to close a run the doctrine cannot finish — attach the account, then say
// "abandoned". A harness restart empties the in-memory slot, so after one the run file survives,
// the chaser goes on nudging it, and both verbs answered "no run is open" about a run `get`
// rendered one line above. Measured 2026-11-10 on a live orphaned run.
{
  const owner = "session:p-restart:s1";
  const r1 = worklist.newRunId();
  worklist.writeRun(r1, owner, [{ id: "1", text: "opened before the restart", state: "active" }], "skill:orphaned");

  // THE SLOT IS EMPTY — exactly the post-restart state — and the run is still reachable.
  const picked = worklist.runToActOn(() => null, () => owner);
  assert.equal(picked.run && picked.run.id, r1, "with the slot empty the run is recovered off disk");
  assert.equal(picked.named, true, "and the recovery is declared rather than silent");
  assert.match(worklist.recoveredNote(picked), /recovered off disk \(skill:orphaned\)/, "the note names the source it landed on");
  // AND IT NAMES THE OTHER READING, because the benign one and the bad one arrive by the same path:
  // a restart emptying the slot, or the caller's own run having CLOSED so the pick lands on another
  // agent's open procedure. Nothing refuses in the second case, so the sentence is the only warning
  // there is. BUApp read the old wording as reassurance in exactly that case.
  assert.match(
    worklist.recoveredNote(picked),
    /IF THAT IS NOT THE RUN YOU WERE ON/,
    "the note says out loud that the pick may not be the caller's run at all",
  );
  assert.match(
    worklist.recoveredNote(picked),
    /nothing refuses here/,
    "and that nothing is going to stop it — which is why the caller has to check",
  );

  // THE LIVE SLOT STILL WINS when there is one, so nothing changes in the ordinary case.
  const live = worklist.runToActOn(() => ({ id: "in-memory", source: "skill:live" }), () => owner);
  assert.equal(live.run.id, "in-memory", "a live slot is still authoritative");
  assert.equal(worklist.recoveredNote(live), "", "and says nothing about recovery, because none happened");

  // MOST-RECENTLY-TOUCHED, not the chaser's stalest-first: these verbs act on the run you are
  // standing on — and when several are open the pick is SAID, because a silent one-of-three is how
  // an account lands on the wrong procedure.
  const r2 = worklist.newRunId();
  worklist.writeRun(r2, owner, [{ id: "1", text: "opened after", state: "active" }], "skill:newest");
  // AGE THE FIRST ONE ON DISK. writeRun stamps its own `updatedAt`, so two writes in the same
  // millisecond TIE — and a tie tests the tiebreak, not the ordering rule this assertion is about.
  // The suite already ages records this way for exactly this reason.
  {
    const f1 = path.join(worklist.DIR, `run-${r1}.json`);
    const j = JSON.parse(fs.readFileSync(f1, "utf8"));
    j.updatedAt = Date.now() - 60000;
    fs.writeFileSync(f1, JSON.stringify(j));
  }
  const many = worklist.runToActOn(() => null, () => owner);
  assert.equal(many.run.id, r2, "the most recently touched run is the one acted on");
  assert.match(worklist.recoveredNote(many), /2 runs were open/, "and the caller is told it was one of several");

  // AND THE DOOR ITSELF — attach, with no slot, must land and name the run.
  const tools = worklist.toolsFor(() => {}, () => [], null, () => "", () => null, null, null, {}, () => owner);
  const res = await tools.find((t) => t.name === worklist.TOOL_ATTACH).handler({ kind: "report", ref: "an account" }, {});
  assert.match(res.content[0].text, /attached report an account on run/, "attach lands after a restart instead of refusing");
  assert.match(res.content[0].text, /recovered off disk/, "and says the run came off disk");
  const rec = worklist.all().find((x) => x.owner === `run:${r2}`);
  assert.equal(worklist.attachmentsOf(rec).some((a) => a.ref === "an account"), true, "the attachment is really on the run record");

  // NO OPEN RUN AT ALL is still a refusal — the fix must not invent one.
  const none = worklist.runToActOn(() => null, () => "session:p-nothing-open:s1");
  assert.equal(none.run, null, "an agent with no open run still gets nothing to act on");
  ok("a restart-orphaned run is still attachable and declarable — and the recovery is declared");
}

// ─── THE DEFAULT LIST IS THE TOP-LEVEL ONE ─────────────────────────────────────────────────────
//
// His ruling, 2026-11-10: *"the default worklist shouldn't be deleteable. It should always show
// right there and runs at the top."* A run record is a procedure's remains and clearing one is
// housekeeping; the session's own list is the spine the runs hang off.
{
  // ONE DEFINITION, TWO FORMS. Nothing else may phrase this — a second wording is a second claim.
  assert.match(worklist.DEFAULT_LIST.LONG, /top-level list/, "the long form names what it is");
  assert.match(worklist.DEFAULT_LIST.SHORT, /top-level list/, "and so does the short");
  // THE LOAD-BEARING CLAUSE, in both. Without it a complete list reads as done and the stale nudge
  // sounds wrong when it fires; with it, complete-but-still is obviously the failure it is.
  assert.match(worklist.DEFAULT_LIST.LONG, /nothing finishes it/i, "the long form says nothing finishes it");
  assert.match(worklist.DEFAULT_LIST.SHORT, /nothing finishes it/i, "and the short form keeps that clause");

  // THE REFUSAL IS AT THE HOST, not in the button. A UI that hides the delete leaves every other
  // caller able to do it, and the refusal says WHY rather than returning a bare false — `false`
  // here already means "no such record", and a refusal that reads as an absence misleads.
  const no = worklist.deleteRun("default");
  assert.ok(no && no.error, "deleting the default list is refused, not silently ignored");
  assert.match(no.error, /not deletable/, "and the refusal says so");
  assert.match(no.error, /runs hang off it/, "with the reason, so a caller learns the shape");

  // A SOURCED RUN STILL DELETES. The guard must not have widened into "nothing deletes".
  const owner = "session:p-default:s1";
  const r = worklist.newRunId();
  worklist.writeRun(r, owner, [{ id: "1", text: "a step", state: "done" }], "skill:x");
  assert.equal(worklist.deleteRun(r), true, "a sourced run is still a record anybody can clear");
  assert.equal(worklist.deleteRun(r), false, "and deleting it twice is an absence, not a refusal");

  // WHAT MEETS THE AGENT AFTER A COMPACTION: the claim AND the list. A sentence beside a list the
  // agent cannot see is half a reorientation.
  worklist.write(owner, [
    { id: "1", text: "the first thing", state: "done" },
    { id: "2", text: "what I am on", state: "active" },
  ]);
  const ON = { ...require("../electron/agents/nudge.cjs").readSettings(), planAfterCompaction: true };
  const block = worklist.compactionBlock(owner, { settings: ON });
  assert.match(block, /top-level list/, "the block carries the claim");
  assert.match(block, /nothing finishes it/i, "including the clause that makes a complete list legible");
  assert.match(block, /what I am on/, "and the list itself, so the agent can see where it stands");
  assert.equal(worklist.compactionBlock("", { settings: ON }), "", "no owner, nothing to say");
  // THE KNOB IS REAL, and off is the default — his caution: an injection arrives as a turn nobody
  // asked for, mid-way through whatever the agent was doing, so it is switched ON deliberately.
  assert.equal(
    worklist.compactionBlock(owner, { settings: { ...ON, planAfterCompaction: false } }),
    "",
    "switched off, it says nothing at all",
  );

  // AN EMPTY LIST STILL GETS IT, and says it is empty — a session through a compaction with no
  // top-level list has no record of itself, which is the state most worth naming here.
  const bare = "session:p-default-bare:s1";
  worklist.write(bare, []);
  const empty = worklist.compactionBlock(bare, { settings: ON });
  assert.match(empty, /top-level list/, "an empty list is still told what it is");
  assert.match(empty, /nothing on it/, "and told that it is empty");
  // THREE ANSWERS, AND THE REFUSAL IS AN OBJECT — which is TRUTHY. The delete path announces a
  // removal to every session in the project and tested its result loosely, so refusing to delete
  // the default list would have announced its removal and dropped a row that is still there.
  // Caught in maintenance the same day it was written; the caller now tests `=== true`.
  assert.equal(typeof worklist.deleteRun("default"), "object", "a refusal is an object");
  assert.equal(worklist.deleteRun("default") === true, false, "and must never pass a === true gate");
  assert.equal(worklist.deleteRun("no-such-run-anywhere"), false, "an absence is false, not an object");
  ok("the default list is undeletable by name, carries one claim in two forms, and says what it is after a compaction");
}


// ═══════════════════════════════════════════════════════════════════════════════════════════════
// AN AGENT'S OWN BRIEF — the WHY on a run it opened itself.
//
// A manager has always been able to attach one when ASSIGNING work, for exactly one reason: the
// agent that owes the work cannot infer the reason from a list of steps. After a compaction YOU are
// that agent reading somebody else's list — the steps survive and the reasoning does not.
//
// MEASURED 2026-12-14 across every run on disk: 76 carried a source, 16 carried a brief, and all 16
// were written by `assign`. Zero self-written runs had one, because the door would not take it. And
// the worse half: `get` rendered the id, source, counts, status and steps and DROPPED the prose, so
// even a manager's brief reached nobody but the window — one of those 16 (`rmxc9ksjq0b`,
// correction:manager, 2000c) was read back through that call after a compaction and showed its six
// steps with none of its reason.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wl-brief-"));
  const prev = process.env.AUTOBOT_WORKLISTS_DIR;
  process.env.AUTOBOT_WORKLISTS_DIR = dir;
  delete require.cache[require.resolve("../electron/agents/worklist.cjs")];
  const w = require("../electron/agents/worklist.cjs");
  const steps = (d) => [{ text: "one", state: d ? "done" : "active" }, { text: "two", state: "pending" }];
  // SELECT THE RUN BY ITS OWN OWNER. `openRunsFor` answers for a PLACE (`session:<place>:…`), so
  // two runs sharing a place both come back and `[0]` is whichever is stalest — which is how the
  // first draft of this test read r1's brief while asserting about r2 and failed honestly.
  const rowOf = (id) => (w.openRunsFor("session:p:r1").find((r) => r.owner.endsWith(id)) || {});
  const read = () => rowOf("r1");

  w.writeRun("r1", "session:p:r1", steps(false), "assignment:thing", { brief: "why this run exists" });
  assert.equal(read().brief, "why this run exists", "an agent's own run carries a brief, same storage a manager's uses");

  // WRITE-ONCE-AND-PRESERVED, and this is the one that would have broken it in practice: a
  // procedure calls `set` on every step it advances, and if an omitted brief wiped the stored one
  // the reason would survive exactly until the first checkbox moved.
  w.writeRun("r1", "session:p:r1", steps(true), "assignment:thing", {});
  assert.equal(read().brief, "why this run exists", "a later set with NO brief does not wipe it");

  w.writeRun("r1", "session:p:r1", steps(true), "assignment:thing", { brief: "replaced deliberately" });
  assert.equal(read().brief, "replaced deliberately", "and passing a new one replaces it on purpose");

  // A brief is never invented: a run opened without one has no key at all, so "no brief" stays a
  // thing the reader can test rather than an empty quote it has to render.
  w.writeRun("r2", "session:p:r2", steps(false), "assignment:other", {});
  assert.equal(rowOf("r2").brief, "", "a run opened with no brief reads as an empty string on the row, never another run's prose");
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, "run-r2.json"), "utf8"));
  assert.ok(!("brief" in onDisk), "and the key is absent on DISK — \"no brief\" is a value the renderer tests, not one it invents");

  if (prev === undefined) delete process.env.AUTOBOT_WORKLISTS_DIR; else process.env.AUTOBOT_WORKLISTS_DIR = prev;
  delete require.cache[require.resolve("../electron/agents/worklist.cjs")];
  ok("a run's brief: the agent's own door writes it, repeated sets preserve it, a new one replaces it");
}

fs.rmSync(scratch, { recursive: true, force: true });
console.log(`\n${pass} assertions held — the agent worklist\n`);
process.exit(0);
