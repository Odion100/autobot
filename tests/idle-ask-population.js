// WHAT THE IDLE ASK'S `files` ACTUALLY MEASURES — autobot G-173.
//
// THE DEFECT, MEASURED SIX TIMES ACROSS TWO REPOS. The ask compares a file count against a line
// derived from `cost.files` — and `777f7d6` taught the COST side to subtract a dirty baseline while
// the ASK side went on counting the whole tree. One quantity, corrected on the threshold's side and
// raw on the measured side, compared by `zoneOf` as though they were the same number. Live evidence
// 2026-12-29: five consecutive asks fired immediately after legitimate closes, and the count rose
// 26 → 44 while that agent committed nothing to any of those paths — the union growing as a DIFFERENT
// session worked. Its own 20th percentile sat at 0–1 files, so the floor came from its authorship and
// the measurement did not, and the gap could not be closed by working.
//
// THE SECOND DEFECT, FOUND BY TESTING THE FIX RATHER THAN BY READING IT. `pickRunAsk` guarded with
// `Number.isFinite(Number(saw.files))`, and `Number(null)` IS FINITE ZERO — so an absent measurement
// became a measurement of zero. It LOOKED harmless because 0 lands `below` for most agents and
// `below` is silent, but a band whose floor is 0 — a documentation agent's, which is the very
// population this gap was measured on — zones 0 as INSIDE and fires an ask asserting "0 files" about
// a window nobody could measure. `lineFor` already carries a type-check guard with a comment about
// this exact arithmetic; this one did not.
//
// A REAL GIT REPO, not a mock: the subject is a working tree against a stamped set, and a mock of the
// file layer could not show a baseline being subtracted from one.
//
// Run: node tests/idle-ask-population.js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const W = require(path.join(here, "..", "electron", "agents", "worklist.cjs"));
const nudge = require(path.join(here, "..", "electron", "agents", "nudge.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond, saw) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}${cond ? "" : `   (saw: ${JSON.stringify(saw)})`}`);
};

const repo = fs.mkdtempSync(path.join(os.tmpdir(), "idle-ask-repo-"));
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
const write = (n, body) => fs.writeFileSync(path.join(repo, n), body);

git("init", "-q");
git("config", "user.email", "t@t");
git("config", "user.name", "t");
write("seed.txt", "seed\n");
git("add", "-A");
git("commit", "-q", "-m", "seed");

// `git log --since` HAS SECOND GRANULARITY, so a window opened in the same second as the seed commit
// contains it. Not a defect in the subject — a real property of the boundary — but it would make every
// count below one too high and read as the baseline failing. Waited past the second instead.
execFileSync("sleep", ["1.1"]);

console.log("\n── THE SCENE: a run closes in a tree another session left dirty ──────────────────────");

// Another session's three uncommitted files are sitting there when this agent's run closes.
write("not-mine-a.txt", "left dirty by another session\n");
write("not-mine-b.txt", "and a second\n");
write("not-mine-c.txt", "and a third\n");

let closedAt = Date.now();
const base = { at: closedAt, repo, dirty: ["not-mine-a.txt", "not-mine-b.txt", "not-mine-c.txt"] };

// THE POPULATION FIRST — if the tree is not actually dirty, everything below measures a clean repo
// and proves nothing. This is the discriminator the gap's own chapter rule asks for.
t(
  "the tree really does carry three foreign dirty paths",
  git("status", "--porcelain").split("\n").filter(Boolean).length === 3,
  git("status", "--porcelain"),
);

console.log("\n── THE AGENT THEN DOES NOTHING AT ALL ───────────────────────────────────────────────");

const idle = W.workSince(`session:gaptest:s1`, closedAt, { base });
t("nothing was committed, so commits is 0", idle.commits === 0, idle);
t(
  "files is 0 — the three foreign paths are subtracted, not credited to this agent",
  idle.files === 0,
  idle,
);

console.log("\n── AND WITHOUT THE BASELINE, THE SAME MOMENT READS AS THREE FILES OF WORK ────────────");

const unbased = W.workSince(`session:gaptest:s1`, closedAt, { base: null, repo });
t(
  "files is ABSENT rather than 3 — no baseline means no number",
  unbased.files === null,
  unbased,
);
t(
  "and it says WHICH absence, so the silence is readable",
  typeof unbased.filesBasis === "string" && unbased.filesBasis.startsWith("no-baseline"),
  unbased,
);
t(
  "what CAN be attributed is named separately, never as `files`",
  unbased.committedFiles === 0,
  unbased,
);

// THE OTHER ABSENCE, which is a different sentence: a tree too dirty to baseline at all.
const tooDirty = W.workSince(`session:gaptest:s1`, closedAt, { base: { at: closedAt, repo, dirtyOver: 900 } });
t(
  "a tree too dirty to baseline is absent too, and says so in its own words",
  tooDirty.files === null && tooDirty.filesBasis === "no-baseline-tree-too-dirty",
  tooDirty,
);

console.log("\n── A DOTFILE THAT SORTS FIRST, UNSTAGED-MODIFIED — the column the trim used to eat ───");

// `git status --porcelain` writes an unstaged modification as " M path" — a LEADING SPACE — and a
// whole-output trim eats it on the first line only, so slice(3) ate the path's first character.
// Measured in the wild: `.systemview/boards/board.md` baselined as `systemview/boards/board.md`,
// un-matchable forever, a permanent nudge against a zero-floor band. The fixture must be MODIFIED
// (not untracked — `??` has no leading space) and must SORT FIRST, or this asserts nothing.
write(".aaa-dotfile.md", "committed\n");
git("add", ".aaa-dotfile.md");
git("commit", "-q", "-m", "a dotfile to modify");
write(".aaa-dotfile.md", "modified, unstaged — porcelain says ' M .aaa-dotfile.md'\n");

// Its OWN close moment, taken after its own setup commit (and past git's 1-second --since
// granularity), so the setup is outside the window and the only thing measured is the subtraction.
execFileSync("sleep", ["1.1"]);
const dotAt = Date.now();
const dottyBase = { at: dotAt, repo, dirty: W.costBaseOf("session:gaptest:s1", { repo }, 0).dirty };
t(
  "the baseline captures the dotfile WITH its dot — the first porcelain column survived",
  Array.isArray(dottyBase.dirty) && dottyBase.dirty.includes(".aaa-dotfile.md"),
  dottyBase.dirty,
);
const dotty = W.workSince(`session:gaptest:s1`, dotAt, { base: dottyBase });
t(
  "and the pre-existing dotfile subtracts — 0 files, not a permanent phantom",
  dotty.files === 0,
  dotty,
);
git("checkout", "-q", "--", ".aaa-dotfile.md"); // restore the tree; the sections below use their own window
execFileSync("sleep", ["1.1"]);
closedAt = Date.now(); // re-open the main window PAST the dotfile commit, so it stays outside every later count
base.at = closedAt;

console.log("\n── THE AGENT'S OWN WORK IS STILL COUNTED — the union is not the bug ──────────────────");

write("mine-committed.txt", "this agent's commit\n");
git("add", "mine-committed.txt");
git("commit", "-q", "-m", "this agent's work");
write("mine-dirty.txt", "this agent's uncommitted change\n");

const worked = W.workSince(`session:gaptest:s1`, closedAt, { base });
t("its own commit is counted", worked.commits === 1, worked);
t(
  "files counts ONLY its own two — 1 committed + 1 of its own dirty, not the 3 it inherited",
  worked.files === 2,
  worked,
);

console.log("\n── THE DECISION: an absent count must not zone as zero ───────────────────────────────");

const settings = { on: true, idleMin: 0, ctxCeilingPct: 100, cooldownMin: 0 };
const askWith = (files, low) =>
  nudge.pickRunAsk({
    runs: [],
    session: "session:gaptest:s1",
    slot: "gaptest",
    band: { low, high: low + 4, line: low, population: 6, percentile: 20, quantity: "files" },
    saw: { files, commits: 0, turns: 7 },
    lastAskAt: 0,
    quietMin: 99,
    ctxPct: 10,
    settings,
  });

// THE REGRESSION THIS FILE EXISTS FOR. A zero-floor band is a real agent's band, not a contrived one.
t(
  "an ABSENT count asks nothing, even against a band whose floor is 0",
  askWith(null, 0) === null,
  askWith(null, 0),
);
t("and the same for undefined", askWith(undefined, 0) === null, askWith(undefined, 0));
t(
  "a MEASURED zero is still zoned honestly — it is a real reading, not a missing one",
  askWith(0, 0) !== null && askWith(0, 0).zone === "inside",
  askWith(0, 0),
);
t("a measured zero below a floor of 1 stays silent as an errand", askWith(0, 1) === null, askWith(0, 1));
t("and real work inside the band still asks", askWith(3, 1) !== null, askWith(3, 1));

console.log("\n── AND EVERY NUMBER IN THE SENTENCE IS SCOPED OR LABELLED ────────────────────────────");

const said = (saw, low = 1) => {
  const r = nudge.pickRunAsk({
    runs: [],
    session: "session:gaptest:s1",
    slot: "gaptest",
    band: { low, high: low + 8, line: low + 1, population: 6, percentile: 20, quantity: "files" },
    saw,
    lastAskAt: 0,
    quietMin: 99,
    ctxPct: 10,
    settings,
  });
  return r ? r.text.split("open: ")[1].split(" since")[0] : null;
};

// THE ONE NUMBER THAT CANNOT BE AGENT-SCOPED SAYS SO. Every session here commits as the same person,
// so nothing in git separates them — the claim's second branch (labelled as not being) is the only
// one available for commits, and it is the branch this asserts.
t(
  "a non-zero commit count names its population in the sentence",
  said({ files: 3, commits: 5, turns: 7 }) === "7 turns, 3 files touched in the repo this window, 5 commits in the repo (any session)",
  said({ files: 3, commits: 5, turns: 7 }),
);
// FILES CARRIES THE RESIDUAL'S LABEL AT THE CONDITION THE RESIDUAL EXISTS. With commits in the
// window the union includes their --name-only and those may be any session's; with a measured zero
// nothing but this agent's own new dirt can be in the count, so no hedge is owed.
t(
  "files is labelled when commits in the window could have contributed to it",
  said({ files: 3, commits: 5, turns: 7 }).includes("3 files touched in the repo this window"),
  said({ files: 3, commits: 5, turns: 7 }),
);
t(
  "files is plain when the commit count is a MEASURED zero — nothing else moved",
  said({ files: 3, commits: 0, turns: 7 }).includes("3 files,"),
  said({ files: 3, commits: 0, turns: 7 }),
);
// UNKNOWN IS NOT ZERO, and the conservative branch is the labelled one.
t(
  "an UNKNOWN commit count still labels files — nobody counted, so nothing is ruled out",
  said({ files: 3, commits: null, turns: 7 }) === "7 turns, 3 files touched in the repo this window",
  said({ files: 3, commits: null, turns: 7 }),
);
t(
  "zero commits needs no label — there is nothing to misattribute",
  said({ files: 3, commits: 0, turns: 7 }) === "7 turns, 3 files, 0 commits",
  said({ files: 3, commits: 0, turns: 7 }),
);
// THE `Number(null)` TRAP AGAIN, third instance in this one function: workSince hands null when it
// cannot measure, and the coercing form rendered that as "0 commits" about a window nobody counted.
t(
  "an UNMEASURED commit count is absent from the sentence, never rendered as 0",
  !said({ files: 3, commits: null, turns: 7 }).includes("commit"),
  said({ files: 3, commits: null, turns: 7 }),
);
t(
  "an uncounted turn count is absent too",
  said({ files: 3, commits: 0, turns: undefined }) === "3 files, 0 commits",
  said({ files: 3, commits: 0, turns: undefined }),
);
t(
  "and a real zero on a zero-floor band reads honestly rather than vacantly",
  said({ files: 0, commits: 0, turns: 2 }, 0) === "2 turns, 0 files, 0 commits",
  said({ files: 0, commits: 0, turns: 2 }, 0),
);

try {
  fs.rmSync(repo, { recursive: true, force: true });
} catch {}

console.log(`\nidle-ask-population: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
