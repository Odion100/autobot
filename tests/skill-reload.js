// THE PROCEDURE MOVED UNDER YOU — RFC-102 §8's autobot half.
//
// TWO FACTS THE SURFACE USED TO CONFLATE: a run under `skill:<name>` says a PROCEDURE IS BEING
// FOLLOWED (the agent's own typed string); a ledger row says a skill was LOADED. The instrument was
// already being written — `ledger.cjs` classifies the `Skill` call and records the skill BY NAME —
// and its own comment said "this is the only place the difference becomes visible". Nothing read it.
//
// THE TRIGGER IS STALENESS, NEVER ABSENCE, which is §8's emphasis and the thing this suite holds
// hardest: an agent running an `assignment:` without loading a procedure is ordinary work, and a
// reminder that fires on it is noise. What earns a turn is a procedure FOLLOWED FROM A COPY THAT NO
// LONGER MATCHES THE FILE — the case where the agent is confidently wrong rather than merely
// unguided. Measured 2026-12-27: this agent followed `rfc-execution` from a copy saying commits
// belong to the human after he verifies, countermanded 2026-12-01.
//
// Run: npm run smoke:skill-reload
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-skill-reload-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
process.env.AUTOBOT_LEDGER_DIR = path.join(scratch, "logs");
process.env.AUTOBOT_SKILLS_DIR = path.join(scratch, "skills");
process.env.AUTOBOT_AGENT_DEFS_DIR = path.join(scratch, "agents");
for (const d of ["worklists", "logs", "skills", "agents"]) fs.mkdirSync(path.join(scratch, d), { recursive: true });

const nudge = require("../electron/agents/nudge.cjs");
const ok = (m) => console.log("  ok ", m);

const CFG = { on: true, idleMin: 20, cooldownMin: 30, giveUpAfter: 3, ctxCeilingPct: 65, sources: ["skill:", "assignment:"], keepHours: 12 };
const SESSION = "session:reloadslot:1";
const liveRun = (source) => ({ source, session: SESSION, done: 1, total: 3 });

// The staleness rows are handed IN — `pickSkillReload` is pure, the same discipline pickNudge and
// pickRunAsk follow, because the caller owns the disk and the rules are the part that goes wrong.
const staleRow = (name, behindMs = 3600000) => ({
  name,
  stale: true,
  behindMs,
  ageMs: behindMs + 3600000,
  loadedAt: 1000,
  mtime: 1000 + behindMs,
  file: `/skills/${name}/SKILL.md`,
});
const freshRow = (name) => ({ name, stale: false, behindMs: 0, ageMs: 5000, loadedAt: 1000, mtime: 500, file: `/skills/${name}/SKILL.md` });

// ── 1 · IT FIRES ONLY ABOUT A PROCEDURE ACTUALLY BEING FOLLOWED ─────────────────────────────────
{
  const base = { stale: [staleRow("alpha")], quietMin: 99, settings: CFG, session: SESSION };
  assert.equal(nudge.pickSkillReload({ ...base, runs: [] }), null, "no live run: a stale copy nobody is running is the surface's business, not a turn");
  // NAMED IDENTICALLY TO THE STALE SKILL, on purpose: an `assignment:alpha` is the adversarial case
  // for the prefix check, and the first version of this used `assignment:something`, where dropping
  // the check entirely still produced null and the red proof came back empty. The mutation was bad,
  // not the guard — but a check that cannot go red is not a check.
  assert.equal(nudge.pickSkillReload({ ...base, runs: [liveRun("assignment:alpha")] }), null, "an assignment is not a procedure, even one named like the skill — §8: absence of a load is NOT a trigger");
  assert.equal(nudge.pickSkillReload({ ...base, runs: [liveRun("skill:beta")] }), null, "a live run under a DIFFERENT skill does not make this fire");
  const hit = nudge.pickSkillReload({ ...base, runs: [liveRun("skill:alpha")] });
  assert.ok(hit, "a live run under the stale skill fires it");
  assert.equal(hit.skill, "alpha");
  ok("it fires only about the procedure being followed, and never on absence");
}

// ── 1.5 · WHOSE RUN IT IS — the misroute, measured from another agent's seat ────────────────────
//
// `~/.autobot/worklists/` is shared by every agent on this box and the caller hands in
// `worklist.all()`, so before this filter a stale copy HERE plus anybody's live run under the same
// skill ANYWHERE fired the nudge at the wrong desk — naming a run its reader has no action for.
// Reported by buAPI 2026-12-28, twice, against a live `skill:rfc-execution` run owned by
// systemview-test. The second firing is what made it severe: a misdirected signal that re-fires and
// cannot be satisfied by the agent receiving it is permanent, not noise.
{
  const base = { stale: [staleRow("alpha")], quietMin: 99, settings: CFG, session: SESSION };
  const foreign = { source: "skill:alpha", session: "session:otherslot:1", done: 1, total: 3 };
  assert.equal(
    nudge.pickSkillReload({ ...base, runs: [foreign] }),
    null,
    "ANOTHER AGENT'S live run under the stale skill must not fire this — the run named would be one the reader cannot act on",
  );
  // AND THE MIXED CASE, which is the one a naive filter gets wrong: the foreign run must not
  // SUPPRESS a real one either, so the two are handed in together.
  const both = nudge.pickSkillReload({ ...base, runs: [foreign, liveRun("skill:alpha")] });
  assert.ok(both, "my own live run still fires with a foreign one sitting beside it");
  assert.equal(both.skill, "alpha");
  // THE SLOT IS THE IDENTITY, not the session string — `sameAgent` compares places, because a run's
  // session and the asker's legitimately differ in shape for one agent.
  const sameSlotOtherSession = { source: "skill:alpha", session: "session:reloadslot:7", done: 1, total: 3 };
  assert.ok(
    nudge.pickSkillReload({ ...base, runs: [sameSlotOtherSession] }),
    "the same agent on a different session is still this agent — matching the raw session string would have missed it",
  );
  ok("it fires on THIS agent's run only — a foreign run neither fires it nor suppresses a real one, and the slot is the identity");
}

// ── 2 · STALENESS IS THE TRIGGER, NOT AGE ──────────────────────────────────────────────────────
{
  const base = { runs: [liveRun("skill:alpha")], quietMin: 99, settings: CFG, session: SESSION };
  assert.equal(nudge.pickSkillReload({ ...base, stale: [freshRow("alpha")] }), null, "a copy loaded before the file was last written is not stale, however old");
  assert.equal(nudge.pickSkillReload({ ...base, stale: [] }), null, "nothing stale, nothing said");
  ok("only a file that moved AFTER the load earns the turn");
}

// ── 3 · IT NAMES THE SKILL, THE DISTANCE AND THE FILE ──────────────────────────────────────────
{
  const hit = nudge.pickSkillReload({ runs: [liveRun("skill:alpha")], stale: [staleRow("alpha", 9000000)], quietMin: 99, settings: CFG, session: SESSION });
  assert.ok(/skill:alpha/.test(hit.text), "the skill is named");
  assert.ok(/2\.5h AFTER/.test(hit.text), "how far behind the copy is, in the text the agent reads");
  assert.ok(/SKILL\.md/.test(hit.text), "and the file it read to decide that");
  assert.ok(/countermanded/.test(hit.text), "it says what the cost IS — a wrong instruction, not a vague one");
  assert.ok(/Nothing is blocked and nothing is gated/.test(hit.text), "and that it does not gate, which §8 requires");
  assert.ok(!/abandon/i.test(hit.text), "it does not advertise the exit from work — that is the final notice's job alone");
  ok("the ask names the skill, the distance, the file, and what the cost is");
}

// ── 4 · THE BOUNDS ALREADY ON A NUDGE ──────────────────────────────────────────────────────────
{
  const base = { runs: [liveRun("skill:alpha")], stale: [staleRow("alpha")], settings: CFG, session: SESSION };
  assert.equal(nudge.pickSkillReload({ ...base, quietMin: 5 }), null, "inside the idle window: not told");
  assert.equal(nudge.pickSkillReload({ ...base, quietMin: 99, ctxPct: 90 }), null, "past the context ceiling: not told");
  assert.equal(nudge.pickSkillReload({ ...base, quietMin: 99, now: 100000, lastToldAt: 100000 - 60000 }), null, "inside the cooldown: not told");
  assert.ok(nudge.pickSkillReload({ ...base, quietMin: 99, now: 100000, lastToldAt: 100000 - 40 * 60000 }), "…and past it, told again");
  assert.equal(nudge.pickSkillReload({ ...base, quietMin: 99, settings: { ...CFG, on: false } }), null, "chaser off: not told");
  ok("the same idle window, ceiling and cooldown every other nudge obeys");
}

// ── 5 · A DECLARED-ABANDONED RUN IS NOT A PROCEDURE BEING FOLLOWED ─────────────────────────────
// Slice 4's discrimination again: such a run stays OPEN to the chaser, and 78% of the real
// population is in that state — so reading it as "following" would fire this about procedures
// nobody is on.
{
  const dead = { source: "skill:alpha", session: SESSION, done: 1, total: 3, status: { text: "abandoned — blocked" }, attachments: [{ kind: "report", ref: "why" }] };
  assert.equal(nudge.pickSkillReload({ runs: [dead], stale: [staleRow("alpha")], quietMin: 99, settings: CFG, session: SESSION }), null,
    "a declared-abandoned run is not a procedure being followed");
  ok("an abandoned run cannot make this fire about a procedure nobody is on");
}

// ── 6 · THE LEDGER READER AND THE FILE JOIN, against real files ────────────────────────────────
{
  const ledger = require("../electron/agents/ledger.cjs");
  const day = new Date().toISOString().slice(0, 10);
  const rows = [
    { ts: 4000, agent: "reloadslot", kind: "skill", name: "moved", ok: true },
    { ts: 4500, agent: "reloadslot", kind: "skill", name: "moved", ok: true },
    { ts: 5000, agent: "reloadslot", kind: "skill", name: "steady", ok: true },
    { ts: 5000, agent: "someone-else", kind: "skill", name: "theirs", ok: true },
    { ts: 5000, agent: "reloadslot", kind: "tool", name: "Bash", ok: true },
  ];
  fs.writeFileSync(path.join(scratch, "logs", `calls-${day}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const loads = ledger.skillLoads({ agent: "reloadslot" });
  assert.deepEqual(Object.keys(loads).sort(), ["moved", "steady"], "only this agent's SKILL rows, by name");
  assert.equal(loads.moved.at, 4500, "the LATEST load is the one that counts — a reload clears staleness");
  assert.equal(loads.moved.calls, 2, "…and both are counted");

  // the join against real skill files
  fs.writeFileSync(path.join(scratch, "agents", "reloadslot.json"), JSON.stringify({ id: "reloadslot", cwd: scratch }));
  // THE REAL RESOLUTION PATH, not a convenient one. `runConfig.skillFile` walks `skillSources` from
  // the AGENT'S OWN cwd — `<cwd>/.claude/skills/<name>/SKILL.md` — and falls back to the home dir;
  // it does not read AUTOBOT_SKILLS_DIR, which is the hub's own door's env. Placing the files where
  // the env said rather than where the resolver looks is how the first run of this check proved
  // nothing, and the explicit assert.fail below is what caught it.
  for (const [name, mt] of Object.entries({ moved: 9000, steady: 500 })) {
    fs.mkdirSync(path.join(scratch, ".claude", "skills", name), { recursive: true });
    const f = path.join(scratch, ".claude", "skills", name, "SKILL.md");
    fs.writeFileSync(f, "body");
    fs.utimesSync(f, new Date(mt), new Date(mt));
  }
  const rc = require("../electron/agents/runConfig.cjs");
  const read = rc.loadedSkills("reloadslot", { now: 20000 });
  const moved = read.find((r) => r.name === "moved");
  const steady = read.find((r) => r.name === "steady");
  if (moved && moved.mtime) {
    assert.equal(moved.stale, true, "the file written after the load reads stale");
    assert.equal(moved.behindMs, 9000 - 4500, "…measured from the latest load");
    assert.equal(steady.stale, false, "and the one written before it does not");
    assert.deepEqual(rc.staleSkills("reloadslot", { now: 20000 }).map((r) => r.name), ["moved"], "staleSkills is the sharp case alone");
  } else {
    assert.fail("the skill files were not resolved — this check proved nothing, which is worse than failing");
  }
  ok("the ledger names the loads, and the join against the real files finds the one that moved");
}

console.log("\nRFC-102 §8 — a run claims a skill; the ledger knows whether one was loaded");
