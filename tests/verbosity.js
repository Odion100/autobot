// Run: node --test tests/verbosity.js
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

// HOW MUCH THE AGENT SAYS — `def.verbosity`, his ask 2026-12-17.
//
// The clause rides `stamped`, which is appended to a custom `def.prompt` AND to the claude_code
// preset, so a verbosity set on either shape of agent reaches the model. These read the source
// because sdkOptionsOf is not exported and mounting sessions.cjs pulls the whole shell in.
const SRC = fs.readFileSync(
  path.join(path.dirname(new URL(import.meta.url).pathname), "..", "electron", "agents", "sessions.cjs"),
  "utf8",
);

test("the three levels each carry an instruction a model can act on", () => {
  for (const level of ["terse:", "brief:", "full:"]) {
    assert.match(SRC, new RegExp(`\\n  ${level}`), `VERBOSITY should define ${level}`);
  }
  // each one says LENGTH out loud, so the model knows what the clause governs
  assert.strictEqual((SRC.match(/"LENGTH: /g) || []).length, 3);
});

// THE LOAD-BEARING ONE. An unset verbosity must inject NOTHING — every agent defined before this
// existed keeps its old behaviour, instead of silently acquiring a default nobody chose.
test("an unset, empty or unknown verbosity injects nothing", () => {
  const m = SRC.match(/const verbosityClause = \(def = \{\}\) => \{[\s\S]*?\n\};/);
  assert.ok(m, "verbosityClause should be findable");
  // eslint-disable-next-line no-new-func
  const clause = new Function(`${SRC.match(/const VERBOSITY = \{[\s\S]*?\n\};/)[0]}\n${m[0]}\nreturn verbosityClause;`)();
  assert.strictEqual(clause({}), "");
  assert.strictEqual(clause({ verbosity: "" }), "");
  assert.strictEqual(clause({ verbosity: "   " }), "");
  assert.strictEqual(clause({ verbosity: "chatty" }), "");
  assert.strictEqual(clause(), "");
});

test("a known level is injected, and the name is case and space tolerant", () => {
  const m = SRC.match(/const verbosityClause = \(def = \{\}\) => \{[\s\S]*?\n\};/);
  // eslint-disable-next-line no-new-func
  const clause = new Function(`${SRC.match(/const VERBOSITY = \{[\s\S]*?\n\};/)[0]}\n${m[0]}\nreturn verbosityClause;`)();
  assert.match(clause({ verbosity: "terse" }), /as few words as carry the answer/);
  assert.match(clause({ verbosity: "  TERSE  " }), /as few words as carry the answer/);
  assert.match(clause({ verbosity: "brief" }), /lead with the answer/);
  assert.match(clause({ verbosity: "full" }), /explain your reasoning/);
});

test("the clause rides the stamp, so it reaches a preset agent and a prompted one alike", () => {
  assert.match(SRC, /const stamped = presence\(\) \+ systemContext\(\) \+ verbosityClause\(def\)/);
});

// A SETTING THAT MOVES NO FINGERPRINT READS AS A SETTING THAT DOES NOTHING. verbosity composes into
// the system prompt through `stamped`, so it has to be in COMPOSED_FIELDS — otherwise changing it
// offers no re-init and the old length instruction keeps running. Caught by a maintenance pass two
// hours after shipping it, not by the build.
test("verbosity is in the composition fingerprint, so changing it offers a re-init", () => {
  const fields = SRC.match(/const COMPOSED_FIELDS = \[[\s\S]*?\n\];/)[0];
  assert.match(fields, /"verbosity"/);
});
