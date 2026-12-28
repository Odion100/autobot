// WHAT A CLOSING RUN COST — RFC-102 §2, the population a derived line stands on.
//
// THE CLAIM: when an agent closes a run, whether it FINISHED or it was ABANDONED, what the run cost
// is recorded with it — the files it changed, the commits it made, the turns it took and the time it
// ran. Both endings, because the abandoned one is the sample the population most needs: it is where
// work that was never worth a run shows its true size, and dropping it would bias exactly the low
// tail §3 derives the line off.
//
// PROVEN AGAINST THE MODULE'S OWN WRITERS and a REAL throwaway git repo — the discipline
// tests/run-abandoned.js states: the record shape is the thing under test, and a fixture that
// invents it proves only what we already believed. The git half is measured by making real commits
// and real working-tree edits in a scratch repo, because "counts the files" is a claim about git's
// answer and not about my arithmetic.
//
// Run: npm run smoke:closing-run-cost
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-run-cost-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });

// A REAL REPO, and the agent definition that points the run at it — repoOf reads the slot's own
// `cwd`, so pinning the defs dir is what makes this measure a tree nobody is working in.
const repo = path.join(scratch, "repo");
fs.mkdirSync(repo, { recursive: true });
const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
git("init", "-q", "-b", "main");
git("config", "user.email", "t@t");
git("config", "user.name", "t");
fs.writeFileSync(path.join(repo, "seed.txt"), "seed\n");
git("add", "-A");
git("commit", "-q", "-m", "seed");

const defs = path.join(scratch, "agents");
fs.mkdirSync(defs, { recursive: true });
process.env.AUTOBOT_AGENT_DEFS_DIR = defs;
fs.writeFileSync(path.join(defs, "costslot.json"), JSON.stringify({ id: "costslot", cwd: repo }));

const worklist = require("../electron/agents/worklist.cjs");
const SESSION = "session:costslot:run-cost";
const ok = (m) => console.log("  ok ", m);
const rowOf = (id) => worklist.all().find((r) => r.owner === `run:${id}`) || {};
const fileOf = (id) => JSON.parse(fs.readFileSync(path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`), "utf8"));

// ── 1 · THE BASE IS TAKEN AT BIRTH, because by the close there is nothing left to subtract from ──
worklist.writeRun("cost1", SESSION, [{ text: "a", state: "active" }], "skill:x", { turns: 10 });
{
  const r = fileOf("cost1");
  assert.ok(r.costBase, "a run is born carrying the base its cost will be measured against");
  assert.equal(r.costBase.repo, repo, "…which names the tree the work lands in, read off the slot's own definition");
  assert.equal(r.costBase.head, git("rev-parse", "HEAD"), "…and where that tree's history stood");
  assert.equal(r.costBase.turns, 10, "…and what the session had already spent");
  assert.equal(r.cost, undefined, "and NOTHING is costed yet — a run's size is only knowable when it closes");
  ok("the base is stamped at birth: the repo, its head, and the session's spend");
}

// ── 2 · AN UNRELATED WRITE MUST NOT EAT IT — the carry-forward trap this file inherits ──────────
worklist.markStatus("cost1", { text: "waiting on review" });
assert.equal(fileOf("cost1").costBase.head, git("rev-parse", "HEAD"), "a write that knows nothing about the base must not destroy it");
ok("the base survives a write that knows nothing about it");

// ── 3 · THE FINISHED ENDING RECORDS ALL FOUR ────────────────────────────────────────────────────
fs.writeFileSync(path.join(repo, "one.txt"), "one\n");
fs.writeFileSync(path.join(repo, "two.txt"), "two\n");
git("add", "-A");
git("commit", "-q", "-m", "two files");
fs.writeFileSync(path.join(repo, "three.txt"), "uncommitted\n"); // still in the tree at close
worklist.writeRun("cost1", SESSION, [{ text: "a", state: "done" }], "skill:x", { turns: 14 });
{
  const c = fileOf("cost1").cost;
  assert.ok(c, "the close records what it cost");
  assert.equal(c.commits, 1, "the commits it made — somebody decided this was worth keeping");
  assert.equal(c.files, 3, "the files it changed — committed AND still in the tree, which is most runs at their close");
  assert.equal(c.turns, 4, "the turns it took — the run's own share, 14 minus the 10 it was born at");
  assert.ok(c.ms >= 0 && c.ms < 600000, "and the time it ran, off the base stamp");
  ok("a run that FINISHED records files, commits, turns and elapsed");
}

// ── 4 · AND IT IS NOT RE-MEASURED. A second all-done write is not a second close ────────────────
{
  const before = fileOf("cost1").cost.at;
  fs.writeFileSync(path.join(repo, "later.txt"), "after the close\n");
  worklist.writeRun("cost1", SESSION, [{ text: "a", state: "done" }], "skill:x", { turns: 99 });
  const after = fileOf("cost1").cost;
  assert.equal(after.at, before, "the cost belongs to the write that closed the run, not to every write after it");
  assert.equal(after.files, 3, "…so work done AFTER the close cannot be charged to it");
  ok("the cost is taken once — a later write cannot re-measure a closed run");
}

// ── 5 · THE ABANDONED ENDING IS A SAMPLE TOO, and the claim says so in as many words ────────────
worklist.writeRun("cost2", SESSION, [{ text: "a", state: "done" }, { text: "b", state: "active" }], "skill:y", { turns: 20 });
fs.writeFileSync(path.join(repo, "abandoned-work.txt"), "got this far\n");
worklist.markStatus("cost2", { text: "abandoned — blocked on his press" });
{
  const c = fileOf("cost2").cost;
  assert.ok(c, "a run declared abandoned records its cost — the OTHER ending, not a non-ending");
  assert.ok(c.files >= 1, "…including the work that had already landed when it stopped");
  assert.ok(c.ms >= 0, "…and how long it ran before it stopped");
  ok("the abandoned ending records its cost — the sample the low tail is derived off");
}

// A RE-DECLARATION IS NOT A SECOND STOP.
{
  const before = fileOf("cost2").cost.at;
  worklist.markStatus("cost2", { text: "abandoned — still blocked" });
  assert.equal(fileOf("cost2").cost.at, before, "re-declaring an abandonment cannot re-measure it");
  ok("a re-declaration does not re-measure the run");
}

// ── 6 · ABSENCE IS A STATE. A run with no measurable cost must say so, not report zero ──────────
{
  fs.writeFileSync(path.join(defs, "norepo.json"), JSON.stringify({ id: "norepo", cwd: path.join(scratch, "not-a-repo") }));
  fs.mkdirSync(path.join(scratch, "not-a-repo"), { recursive: true });
  const S2 = "session:norepo:run-cost";
  worklist.writeRun("cost3", S2, [{ text: "a", state: "active" }], "skill:z", {});
  worklist.writeRun("cost3", S2, [{ text: "a", state: "done" }], "skill:z", {});
  const c = fileOf("cost3").cost;
  assert.equal(c.files, undefined, "a directory that is not a repo has NO measurable file cost — 0 would be a fabricated sample");
  assert.equal(c.commits, undefined, "…and no commit count");
  assert.equal(c.turns, undefined, "…and a run nobody counted turns for records none, rather than 'it took no turns'");
  assert.ok(c.ms >= 0, "…while elapsed is still honest, because the base stamp is not git's to give");
  ok("absence is a state: each field is independently absent when it could not be measured");
}

// ── 7 · IT REACHES A READER. all() is hand-written, so a field nobody projects does not exist ───
{
  assert.ok(rowOf("cost1").cost, "all() ships the cost a surface would draw");
  assert.equal(rowOf("cost1").cost.commits, 1, "…with its real figures");
  worklist.writeRun("cost4", SESSION, [{ text: "a", state: "active" }], "skill:x", {});
  assert.equal(rowOf("cost4").cost, null, "an OPEN run reads null — never measured is an answer, and every run closed before this says it");
  ok("the cost reaches a reader through all(), and absence reads as null rather than undefined");
}

console.log(`\n${"RFC-102 §2 — what a closing run cost: both endings, stamped once, absent when unmeasurable"}`);
