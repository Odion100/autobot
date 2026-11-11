// smoke:scripts — EVERY SCRIPT POINTS AT SOMETHING THAT EXISTS.
//
// WHY THIS FILE EXISTS. `a4c981e` reverted the judges automation and deleted `tests/judges.js` and
// `tests/nudges.js`. It did not take their entries out of `package.json`, so for weeks
// `yarn smoke:judges` and `yarn smoke:nudges` exited 1 with MODULE_NOT_FOUND — two reds that meant
// nothing, sitting in a list of fifty-one that are supposed to mean something.
//
// THAT IS WORSE THAN TWO MISSING SCRIPTS, and the reason is the only one that matters here: a red
// that is noise trains you to skim reds. The first thing a dead entry costs is the next real
// failure, which now has to compete for attention with two it has nothing to do with.
//
// WHAT THIS CANNOT CLAIM. It does not run anything and says nothing about whether a suite passes —
// only that every file a script names is on disk. A script that runs and fails is this repo working
// as intended; a script that cannot start is a hole in the list of things anyone believes is being
// checked.
//
// It also reads only `node <file>` invocations. A script that reaches its target some other way
// (an env var, a shell expansion) is not checked, which is said here rather than implied by a
// green line.
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const scripts = pkg.scripts || {};

// `node path/to/file.js`, anywhere in the command — so `AUTOBOT_X=1 node electron/launch.js` and a
// plain `node tests/board.js` are both read, and a flag between them does not hide the target.
const TARGET = /\bnode\s+(?:--[^\s]+\s+)*([A-Za-z0-9_\-./]+\.(?:js|cjs|mjs))/g;

{
  const named = [];
  for (const [name, cmd] of Object.entries(scripts)) {
    for (const m of String(cmd).matchAll(TARGET)) named.push({ name, file: m[1] });
  }
  assert.ok(named.length > 20, `only ${named.length} scripts name a file — the pattern has stopped matching, which would make this suite green by seeing nothing`);
  ok(`${named.length} script targets found across ${Object.keys(scripts).length} scripts`);

  const missing = named.filter(({ file }) => !fs.existsSync(path.join(root, file)));
  assert.deepStrictEqual(
    missing.map(({ name, file }) => `${name} -> ${file}`),
    [],
    "a script that cannot start is a red that means nothing, and it trains you to skim reds",
  );
  ok("every script's file is on disk");
}

// AND THE REVERSE, because the pair is what makes the list trustworthy: a test file nobody can run
// is a suite that exists and is never green or red. This one REPORTS rather than fails — a helper
// or a fixture under tests/ is a legitimate thing to have, and failing on it would make this suite
// the thing that trains you to skim.
{
  const wired = new Set();
  for (const cmd of Object.values(scripts)) {
    for (const m of String(cmd).matchAll(TARGET)) wired.add(path.basename(m[1]));
  }
  const onDisk = fs
    .readdirSync(path.join(root, "tests"))
    .filter((f) => /\.m?js$/.test(f));
  const unwired = onDisk.filter((f) => !wired.has(f));
  if (unwired.length) console.log(`  --  ${unwired.length} file(s) under tests/ that no script runs: ${unwired.join(", ")}`);
  ok(`${onDisk.length} files under tests/, ${onDisk.length - unwired.length} of them wired to a script`);
}

console.log(`\n  ${n} assertions, all green — every script points at something that exists\n`);
