// smoke:run-config-project-skill — A PROJECT-LOCAL SKILL'S RUN CONFIGURATION IS ACTUALLY READ.
//
// A skill at `<repo>/.claude/skills/<name>/SKILL.md` got NO run configuration: its `milestones:`,
// `## Loop context`, `hooks:`, `subscriptions:` and nudge cadence all resolved as absent, SILENTLY.
//
// THE CHAIN. `runConfig.skillFile(name)` iterated `skillSources.resolved()` with no argument, and
// `resolved(cwd)` deliberately hard-returns `dirs: []` for its `<cwd>` project source when cwd is
// falsy — correctly, because an unexpanded `<cwd>` would glob the filesystem root. So only
// `~/.claude/skills` and the two synced dirs were ever searched when a run's settings were resolved.
//
// WHY IT MATTERED MORE THAN ITS SIZE: the skill still FIRED, because Claude Code discovers project
// skills on its own. So a declaration looked armed and resolved nothing, with no refusal anywhere to
// reveal it — exactly the state `skillSources.cjs`'s own header says `discoverable` exists to
// prevent. Worse, `skill-maintenance` §2f instructs agents to audit these declarations per skill, so
// anyone following the practice on a project-local skill audited settings that were never read.
// Measured 2026-12-14 by BUApp on their `web-from-app`, who declared `milestones: read, build,
// verify` and then CHECKED the declaration rather than trusting it. Three project-local skills exist
// across the system (BUApp, BUStudio, work-manager).
//
// THE AGENT, NOT A SESSION. `runConfig` knows agents and the skills they can load; sessions are the
// worklist's business. A caller holding a session id folds it with `worklist.placeOf` before calling
// in, which keeps the dependency one-way — worklist requires runConfig, never the reverse. Omitting
// the agent is still legal and behaves exactly as before.
//
// THE FIXTURE IS REAL, NOT A MOCK: a skill written into autobot's OWN `.claude/skills` (gitignored,
// so nothing leaks into the tree) and resolved through the real agent definition and the real
// `<cwd>` source pattern. Mocking `resolved()` would have passed against the bug.
//
// Run: npm run smoke:run-config-project-skill
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const runConfig = require("../electron/agents/runConfig.cjs");
const worklist = require("../electron/agents/worklist.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SELF = path.join(os.homedir(), "autobot");
const NAME = "__smoke-project-skill";
const dir = path.join(SELF, ".claude", "skills", NAME);

{
  // THE AGENT → ITS REPO, from the live definition the shell itself reads. Not a constant here: a
  // hardcoded path would pass while the real lookup was broken.
  assert.strictEqual(runConfig.cwdForAgent("autobot"), SELF, "an agent's cwd comes from its own definition");
  ok("an agent slot resolves to the repo its definition names");
}

{
  // A SLOT IS A FILENAME, so it is constrained to one. Traversal and emptiness answer "" rather than
  // reading somewhere else or throwing into a caller's settings resolution.
  for (const bad of ["../../etc", "", "   ", null, undefined, "a/b", "..", "no-such-agent-here"])
    assert.strictEqual(runConfig.cwdForAgent(bad), "", `cwdForAgent(${JSON.stringify(bad)}) must answer ""`);
  ok("a slot that is not a plain name resolves to nothing — never a traversal, never a throw");
}

fs.mkdirSync(dir, { recursive: true });
try {
  fs.writeFileSync(
    path.join(dir, "SKILL.md"),
    [
      "---",
      `name: ${NAME}`,
      "description: a fixture, written and deleted by this suite",
      "milestones: read, build, verify",
      "nudgeIdleMin: 45",
      "nudgeCooldownMin: 90",
      "hooks: a-probe-hook",
      "subscriptions: note:x@system",
      "---",
      "# Fixture",
      "",
      "## Loop context",
      "web",
      "",
    ].join("\n"),
  );

  {
    // THE BUG, PINNED AS BEHAVIOUR. Without the agent, every declaration on a project-local skill
    // reads as absent — and it answers an OBJECT rather than null, which is why nothing ever noticed:
    // the caller gets a well-formed settings bag with every field empty.
    const blind = runConfig.configFor(`skill:${NAME}`, {});
    assert.ok(blind && typeof blind === "object", "it always answers a settings bag, which is how this hid");
    for (const k of ["milestones", "hooks", "subscriptions"])
      assert.ok(!blind[k], `without the agent, ${k} must read as absent — this is the state that was shipping`);
    assert.strictEqual(blind.nudgeIdleMin, null, "and the cadence too");
    ok("without the agent a project skill's declarations read as absent — the bug, kept as a condition");
  }

  {
    // AND WITH IT, EVERY CATEGORY LANDS. All five are asserted together because they share one
    // reader: a fix that resolved the file but dropped a category would pass a narrower test.
    const cfg = runConfig.configFor(`skill:${NAME}`, { agent: "autobot" });
    assert.deepStrictEqual(cfg.milestones, ["read", "build", "verify"], "milestones");
    assert.deepStrictEqual(cfg.hooks, ["a-probe-hook"], "hooks");
    assert.deepStrictEqual(cfg.subscriptions, ["note:x@system"], "subscriptions");
    assert.strictEqual(cfg.nudgeIdleMin, 45, "nudge idle");
    assert.strictEqual(cfg.nudgeCooldownMin, 90, "nudge cooldown");
    assert.strictEqual(cfg.loopNote, "web", "the `## Loop context` section body");
    ok("with the agent, all five declaration categories resolve from the project-local file");
  }

  {
    // THE FILE ITSELF, so a failure says WHICH file was found rather than only that a field was empty.
    assert.strictEqual(runConfig.fileFor(`skill:${NAME}`, "autobot"), path.join(dir, "SKILL.md"), "the project file");
    assert.strictEqual(runConfig.fileFor(`skill:${NAME}`), null, "and nothing at all without the agent");
    ok("fileFor names the project-local file with the agent, and finds nothing without it");
  }

  {
    // A WRONG AGENT MUST NOT READ ANOTHER REPO'S SKILL. The whole point of keying on the agent is
    // that two repos may hold a skill of the same name and a run gets its OWNER's copy.
    const other = runConfig.configFor(`skill:${NAME}`, { agent: "buapp" });
    assert.ok(!other.milestones, "BUApp must not see autobot's project skill");
    ok("a skill in one repo is invisible to another agent — the key is the owner, not the name");
  }

  {
    // THE FOLD THE CALLERS USE. Every call site holds a SESSION id, not a slot, and folds it with
    // this — so the fold is part of the contract and is asserted here rather than assumed.
    assert.strictEqual(worklist.placeOf("session:autobot:12345"), "autobot", "a session id folds to its slot");
    assert.strictEqual(runConfig.cwdForAgent(worklist.placeOf("session:AUTOBOT:9")), SELF, "case-folded, as placeOf promises");
    assert.strictEqual(worklist.placeOf(""), "-", "and an absent session answers the no-place marker");
    assert.strictEqual(runConfig.cwdForAgent("-"), "", "which resolves to no repo rather than to a stray one");
    ok("a session id folds to a slot and through to a repo — and the no-place marker resolves to nothing");
  }

  {
    // HOME STILL WINS NOTHING IT DID NOT WIN BEFORE: a skill that exists in BOTH places is not
    // disturbed by this change, because the source order is skillSources' and was not touched.
    const home = path.join(os.homedir(), ".claude", "skills", "context-maintenance", "SKILL.md");
    if (fs.existsSync(home)) {
      assert.strictEqual(runConfig.fileFor("skill:context-maintenance", "autobot"), home, "a home skill still resolves to home");
      ok("passing an agent does not re-point a skill that lives in the home directory");
    } else {
      console.log("  --  skipped: no home context-maintenance skill on this machine");
    }
  }
} finally {
  // THE FIXTURE IS A REAL SKILL WHILE IT EXISTS, so it is removed even on a failure — a ghost skill
  // left in this repo's `.claude` would show up in every future session's own listing.
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.ok(!fs.existsSync(dir), "the fixture skill must not survive this suite");
ok("the fixture is gone — a real skill is not left behind on a pass or a failure");

console.log(`\nRUN-CONFIG-PROJECT-SKILL: PASS — ${n} checks`);
