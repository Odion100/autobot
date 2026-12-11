// THE GATE — one command that answers "did the tests pass?" for this repo.
//
// Before this, `npm test` was still npm's own default (`echo "Error: no test specified" && exit 1`),
// so the obvious name answered the obvious question with a deliberate failure, and the real suites
// were ~60 separately-named `smoke:*` scripts that only somebody who had read package.json could
// find. An agent landing work here had no way to know what to run.
//
// IT DERIVES ITS OWN LIST, and that is the point rather than a flourish: a hand-written list of
// suites is a list that drifts the first time somebody registers a new smoke and forgets this
// file. The selection rule is mechanical — every `smoke:*` script plus `test:automation` — so a
// suite joins the gate by being registered, which is the same act that makes it runnable at all.
//
// WHAT IT LEAVES OUT, and why that is not a loophole: the 15 scripts that boot a real Electron
// shell. They are excluded by a RULE (the command mentions electron or launch.js), not by name,
// so nothing can quietly fall out of the gate by being renamed. They are excluded because a second
// shell cannot boot while the user's own shell holds the ports — its renderer never loads and its
// main-process timers stop — so including them would make the gate red for a reason that has
// nothing to do with the code. They stay runnable on their own, and `--all` runs them here too.
//
// THE LINT HALF — MEASURED, THEN DECLINED, and the measurement is why rather than a preference.
// eslint installs here in 2 seconds, so cost was never the objection. Run over both codebases with
// ONE rule (`no-unused-vars`, which would have caught a real defect found 2026-12-06 — a computed
// `elementLimit` that nothing ever read) it reports 2372 warnings. A baseline pinned at 2372 is a
// number nobody reads and nobody can move, and the signal that justified the rule would sit buried
// inside it. The two "errors" it also reported were JSX files needing a parser option — the probe
// config being incomplete, not the code.
//
// So: no lint gate, and this is the one line saying so. What catches breakage in this repo is the
// 61 suites below plus `node --check`, which is free. Worth revisiting the day that 2372 is driven
// down far enough for a new warning to be visible; until then a linter here reports weather.
//
//   npm run gate          the trustworthy suites, serially
//   npm run gate -- --all also the shell smokes (only with no other shell running)
//   npm test              the same thing, under the name everybody reaches for first
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scripts = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts || {};

const ALL = process.argv.includes("--all");
const needsShell = (cmd) => /\belectron\b|launch\.js/.test(cmd);

const chosen = Object.entries(scripts)
  .filter(([name]) => name.startsWith("smoke:") || name === "test:automation")
  // `gate` and `test` themselves would recurse; nothing else names them, so this is the one
  // explicit exclusion and it is about the runner, not about any suite.
  .filter(([name]) => name !== "gate" && name !== "test")
  .filter(([, cmd]) => ALL || !needsShell(cmd));

const skipped = Object.entries(scripts)
  .filter(([name]) => name.startsWith("smoke:"))
  .filter(([, cmd]) => needsShell(cmd))
  .map(([name]) => name);

// SERIALLY, ON PURPOSE. Several suites share one on-disk vector store, which is why
// `test:automation` already runs at concurrency 1; running the gate in parallel would make
// failures depend on interleaving and turn a real red into a flake nobody trusts.
const run = (name) =>
  new Promise((done) => {
    const started = Date.now();
    const child = spawn("npm", ["run", "--silent", name], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => done({ name, code, ms: Date.now() - started, out }));
    child.on("error", (e) => done({ name, code: 1, ms: Date.now() - started, out: String(e.message) }));
  });

const pad = (s, n) => String(s).padEnd(n);
const results = [];

console.log(`gate: ${chosen.length} suites${ALL ? " (including the shell smokes)" : ""}\n`);

for (const [name] of chosen) {
  const r = await run(name);
  results.push(r);
  const mark = r.code === 0 ? "ok  " : "FAIL";
  console.log(`  ${mark} ${pad(name, 26)} ${String(r.ms).padStart(6)}ms`);
}

const failed = results.filter((r) => r.code !== 0);

// A FAILURE PRINTS ITS OWN OUTPUT. A gate that says only "3 failed" sends you to re-run three
// suites by hand to find out what happened, which is the gate making work rather than saving it.
for (const f of failed) {
  console.log(`\n${"-".repeat(70)}\nFAILED: ${f.name}\n${"-".repeat(70)}`);
  console.log(f.out.trim().split("\n").slice(-40).join("\n"));
}

const total = results.reduce((n, r) => n + r.ms, 0);
console.log(
  `\ngate: ${results.length - failed.length}/${results.length} suites green in ${(total / 1000).toFixed(1)}s`
);
if (!ALL && skipped.length) {
  // NEVER A SILENT CAP. A gate that quietly covers less than it appears to is worse than one that
  // covers little and says so.
  console.log(`      ${skipped.length} shell smokes not run (need a free Electron shell): npm run gate -- --all`);
}
if (failed.length) console.log(`      red: ${failed.map((f) => f.name).join(", ")}`);

process.exit(failed.length ? 1 : 0);
