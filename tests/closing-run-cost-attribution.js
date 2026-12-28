// WHAT A CLOSING RUN'S `files` ACTUALLY MEASURES.
//
// FOUND BY A BLIND PASS ON RFC-102, THEN MEASURED. `cost.files` was the union of the run's diff with
// the WHOLE dirty tree, so a run was credited with every file anybody had left lying around. Live
// evidence, 2026-12-28: a `skill:context-retrieval` run that changed zero files of its own closed
// carrying `files: 16` — exactly the systemview tree's dirty count at that moment, which was the
// PREVIOUS run's uncommitted work plus the human's. Two runs closing three minutes apart in one repo
// both recorded 16. §3 derives its line off this population, which is the one number the design
// exists to avoid guessing, so a mis-attributed sample is not cosmetic.
//
// THE UNION IS NOT THE BUG AND IS KEPT. Committed-only reads 0 for a run that changed ten files and
// has not committed, which is the shape of most runs at the moment they are abandoned — exactly the
// samples this population most needs. What was missing is a BASELINE to subtract.
//
// AND NO BASELINE MEANS NO NUMBER: a run predating the stamp gets `files` ABSENT with `filesBasis`
// saying why, because a sample measuring the wrong thing is worse than a missing one.
//
// A REAL GIT REPO, not a mock: the subject is git state, and a mock of the file layer could not show
// a baseline being subtracted from a working tree.
//
// Run: node tests/closing-run-cost-attribution.js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const W = require(path.join(here, "..", "electron", "agents", "worklist.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond, saw) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}${cond ? "" : `   (saw: ${JSON.stringify(saw)})`}`);
};

const repo = fs.mkdtempSync(path.join(os.tmpdir(), "cost-repo-"));
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
const write = (n, body) => fs.writeFileSync(path.join(repo, n), body);

git("init", "-q");
git("config", "user.email", "t@t");
git("config", "user.name", "t");
write("seed.txt", "seed\n");
git("add", "-A");
git("commit", "-q", "-m", "seed");

// ── THE SCENE: somebody else's mess is already in the tree when this run opens ────────────────
write("not-mine-a.txt", "left dirty by another run\n");
write("not-mine-b.txt", "left dirty by the human\n");
write("not-mine-c.txt", "and a third\n");

const prior = { owner: "run:rtest", session: "session:test:s1", repo };
const base = W.costBaseOf("session:test:s1", prior, 0);

// THE POPULATION FIRST — the baseline really did see three dirty files, or everything below is
// measuring a clean tree and proves nothing.
t("the baseline captured the pre-existing mess", Array.isArray(base.dirty) && base.dirty.length === 3, base.dirty);

// ── THE RUN DOES ITS OWN WORK: one commit of one file, one uncommitted file of its own ────────
write("mine-committed.txt", "the run's own commit\n");
git("add", "mine-committed.txt");
git("commit", "-q", "-m", "the run's work");
write("mine-dirty.txt", "the run's own uncommitted change\n");

const cost = W.costOf({ ...prior, costBase: base }, "session:test:s1", 0);

t("commits are counted", cost.commits === 1, cost.commits);
t(
  "files counts ONLY this run's work — 1 committed + 1 of its own dirty, not the 3 it inherited",
  cost.files === 2,
  cost,
);
t("and the inherited mess is not credited to it (the old code would have said 5)", cost.files !== 5, cost.files);

// ── NO BASELINE: absence, with a reason, never a wrong number ─────────────────────────────────
const noBase = W.costOf({ ...prior, costBase: { at: Date.now(), repo, head: git("rev-parse", "HEAD") } }, "session:test:s1", 0);
t("a run predating the stamp gets NO files number", !("files" in noBase), noBase);
t("…and says why rather than going quiet", String(noBase.filesBasis || "").startsWith("no-baseline"), noBase.filesBasis);
t("…while still reporting what CAN be attributed, under a different name", typeof noBase.commitsOnlyFiles === "number", noBase);

// ── A CLEAN TREE AT OPEN STILL WORKS (the ordinary case) ──────────────────────────────────────
const repo2 = fs.mkdtempSync(path.join(os.tmpdir(), "cost-clean-"));
const git2 = (...a) => execFileSync("git", ["-C", repo2, ...a], { encoding: "utf8" }).trim();
fs.writeFileSync(path.join(repo2, "a.txt"), "a\n");
git2("init", "-q");
git2("config", "user.email", "t@t");
git2("config", "user.name", "t");
git2("add", "-A");
git2("commit", "-q", "-m", "seed");
const prior2 = { owner: "run:rtest2", session: "session:test:s2", repo: repo2 };
const base2 = W.costBaseOf("session:test:s2", prior2, 0);
t("a clean tree baselines as an empty list, not as absent", Array.isArray(base2.dirty) && base2.dirty.length === 0, base2.dirty);
fs.writeFileSync(path.join(repo2, "b.txt"), "b\n");
const cost2 = W.costOf({ ...prior2, costBase: base2 }, "session:test:s2", 0);
t("and one new dirty file counts as one", cost2.files === 1, cost2);

// ── TURNS: 0 IS HONEST WHEN BOTH ENDS ARE KNOWN AND EQUAL ─────────────────────────────────────
// The blind pass read `turns: 0` as violating the comment beside it. The comment forbids 0 when an
// end is UNKNOWN; here both ends are known, and a run that opened and closed inside one turn really
// did spend none. Pinned so the distinction is not re-litigated from the comment alone.
const sameTurn = W.costOf({ ...prior, costBase: { ...base, turns: 7 } }, "session:test:s1", 7);
t("turns is 0 when both ends are known and equal", sameTurn.turns === 0, sameTurn.turns);
const unknownEnd = W.costOf({ ...prior, costBase: { ...base, turns: undefined } }, "session:test:s1", 7);
t("turns is ABSENT when an end is unknown — the thing the comment actually forbids", !("turns" in unknownEnd), unknownEnd);

fs.rmSync(repo, { recursive: true, force: true });
fs.rmSync(repo2, { recursive: true, force: true });
console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
