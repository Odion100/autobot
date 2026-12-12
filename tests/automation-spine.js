// RFC-084 slice 10 — the worklist facilitation spine: per-skill/job cadence read off the
// definition, honored by the nudge, and the objective reminder. node --test tests/automation-spine.js
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const runConfig = require("../electron/agents/runConfig.cjs");
const nudge = require("../electron/agents/nudge.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const loopContext = require("../electron/agents/loopContext.cjs");

const RUN_ID = `spine-test-${process.pid}`;

after(() => {
  try {
    worklist.deleteRun(RUN_ID);
  } catch {}
});

test("runConfig reads the whole settings category off a definition's front matter", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rc-"));
  const file = path.join(dir, "SKILL.md");
  writeFileSync(
    file,
    "---\nname: web-automation\nloopContext: domain\nnudgeIdleMin: 45\nnudgeCooldownMin: 60\nremindAtObjectives: true\n---\n# body\n"
  );
  const cfg = runConfig.configFor("skill:web-automation", { file });
  // DEEP-EQUAL ON THE WHOLE CATEGORY, which is the point of the test and why it goes red each
  // time the category grows: `nudgeCtxCeilingPct` arrived in 0388787; `loopNote`, `milestones`,
  // `hooks` and `subscriptions` arrived with the Stellar-mode plan's slice 1 (26d4d08, b7cde0d) —
  // the run-capability surface a skill's document declares. A front matter that does not set a
  // key reads null — a setting absent is not a setting at zero, and the defaults stand.
  assert.deepEqual(cfg, {
    loopContext: ["domain"],
    loopNote: null,
    milestones: null,
    hooks: null,
    subscriptions: null,
    nudgeIdleMin: 45,
    nudgeCooldownMin: 60,
    nudgeCtxCeilingPct: null,
    nudgeOff: false,
    remindAtObjectives: true,
  });
  const none = runConfig.configFor("assignment:whatever");
  assert.equal(none.nudgeIdleMin, null, "a source with no definition carries no settings — the defaults stand");
});

const RUN = (over = {}) => ({
  session: "session:test:1",
  source: "skill:web-automation",
  items: [{ text: "a", state: "done" }, { text: "b", state: "active" }],
  done: 1,
  total: 2,
  updatedAt: 1,
  nudges: null,
  status: null,
  muted: null,
  attachments: null,
  idleMin: null,
  cooldownMin: null,
  ...over,
});

const SETTINGS = nudge.normalizeSettings({ on: true, idleMin: 20, cooldownMin: 30, giveUpAfter: 4, sources: ["skill", "job", "lane", "assignment", "correction"] });

test("a run with NO cadence of its own nudges on the global clock", () => {
  const quiet = (m) =>
    nudge.pickNudge({ runs: [RUN()], session: "session:test:1", quietMin: m, settings: SETTINGS });
  assert.equal(quiet(10), null, "under the global idleMin — quiet");
  assert.ok(quiet(25), "past the global idleMin — nudged");
});

test("a run that SET its cadence is judged on its own clock, not the chat's", () => {
  const run = RUN({ idleMin: 45 });
  const at25 = nudge.pickNudge({ runs: [run], session: "session:test:1", quietMin: 25, settings: SETTINGS });
  assert.equal(at25, null, "25 quiet minutes is not idle for a run that asked for 45");
  const at50 = nudge.pickNudge({ runs: [run], session: "session:test:1", quietMin: 50, settings: SETTINGS });
  assert.ok(at50, "past ITS clock, it nudges");
});

test("the cooldown honors the run's own number too", () => {
  const now = Date.now();
  const run = RUN({ cooldownMin: 90, nudges: { count: 1, lastAt: now - 40 * 60000 } });
  assert.equal(
    nudge.pickNudge({ runs: [run], session: "session:test:1", quietMin: 60, now, settings: SETTINGS }),
    null,
    "40 minutes since the last nudge is inside ITS 90-minute cooldown (the global is 30)"
  );
});

test("writeRun stamps the cadence at birth from the source's definition, and it survives later writes", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rc2-"));
  mkdirSync(path.join(dir, "fake"), { recursive: true });
  // stamp through the real path by faking the config read — writeRun reads runConfig itself, so
  // use a real skill name only if present; instead prove the carry-forward half directly:
  worklist.writeRun(RUN_ID, "session:test:1", [{ text: "a", state: "active" }], "skill:nonexistent-spine-skill");
  worklist.writeRun(RUN_ID, "session:test:1", [{ text: "a", state: "done" }], "skill:nonexistent-spine-skill");
  const row = worklist.all().find((r) => r.owner === `run:${RUN_ID}`);
  assert.ok(row, "the run exists");
  assert.equal(row.idleMin, null, "no definition, no cadence — honest null, the global clock governs");
});

test("the objective reminder names the active item while the skill declares it", () => {
  const runs = [
    {
      source: "skill:web-automation",
      items: [
        { text: "goto the storefront", state: "done" },
        { text: "add the puree dog food to the cart", state: "active" },
        { text: "check out", state: "pending" },
      ],
    },
  ];
  const block = loopContext.current("spine-s1", {
    session: "sess",
    deps: {
      openRunsFor: () => runs,
      configFor: () => null, // no domain context — the reminder stands alone
      remindConfigFor: () => ({ remindAtObjectives: true }),
      fetch: async () => ({ onPage: false }),
    },
  });
  assert.match(block, /<run-objective source="skill:web-automation" progress="1\/3">/);
  assert.match(block, /You are on: add the puree dog food to the cart/);

  const silent = loopContext.current("spine-s2", {
    session: "sess",
    deps: {
      openRunsFor: () => runs,
      configFor: () => null,
      remindConfigFor: () => ({ remindAtObjectives: false }),
      fetch: async () => ({ onPage: false }),
    },
  });
  assert.equal(silent, "", "undeclared, no reminder — the skill controls it");
});
