// RFC-084 slice 10 — PER-JOB/SKILL RUN SETTINGS, read off the definition itself.
//
// A skill or job carries its own worklist settings in its document's front matter — the config
// lives where the procedure lives, with the config layer's defaults underneath:
//
//   ---
//   name: web-automation
//   loopContext: domain          # standing context types this run carries (RFC-084 slice 9)
//   nudgeIdleMin: 45             # this run's own idle clock — a long automation run is not
//   nudgeCooldownMin: 60         #   nagged on the chat's default cadence
//   nudgeCtxCeilingPct: 100      # this run's own context ceiling — context-maintenance must be
//                                #   nudged to its last item PAST the default fill ceiling, because
//                                #   finishing it is what triggers the compaction that relieves fill
//   remindAtObjectives: true     # each turn names the objective the run is on
//   ---
//
// One reader for every key, so loop context, the nudge and the reminders cannot drift apart on
// what a source's front matter says.
const fs = require("fs");
const os = require("os");
const path = require("path");

const frontMatterOf = (file) => {
  try {
    const text = fs.readFileSync(file, "utf8");
    const m = /^---\n([\s\S]*?)\n---/.exec(text);
    return m ? m[1] : "";
  } catch {
    return "";
  }
};

// THE STANDING TEXT a procedure carries in its loop (his design 2026-12-12: "if you're in a
// planning skill, it could always remind you — you're in planning mode, you do this and that").
// It lives in the document BODY under `## Loop context` — a section, not a front-matter line,
// because a standing reminder is a paragraph and the worklist panel edits the section in place
// (the edit surface is the document). The section EXISTING is the declaration; no opt-in key.
const loopNoteOf = (file) => {
  try {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    const start = lines.findIndex((l) => /^##\s+Loop context\s*$/i.test(l));
    if (start < 0) return null;
    const out = [];
    for (let i = start + 1; i < lines.length; i++) {
      if (/^##\s/.test(lines[i])) break; // the next section ends it
      out.push(lines[i]);
    }
    const body = out.join("\n").trim();
    return body || null;
  } catch {
    return null;
  }
};

// A RUN'S SETTINGS COME FROM THE DEFINITION ITS OWNING AGENT WOULD LOAD, AND THAT INCLUDES THAT
// AGENT'S OWN REPO. `skillSources.resolved(cwd)` hard-returns `dirs: []` for its `<cwd>` project
// source when cwd is falsy — deliberately, because an unexpanded `<cwd>` would otherwise glob the
// filesystem root — so calling it bare searched ONLY `~/.claude/skills` and the two synced dirs. A
// project-local skill (`<repo>/.claude/skills/<name>/SKILL.md`) therefore got NO run configuration:
// its `milestones:`, `## Loop context`, `hooks:`, `subscriptions:` and nudge cadence all read as
// absent, silently. The skill still FIRED, because Claude Code discovers project skills itself — so
// a declaration looked armed and resolved nothing, which is exactly the state skillSources' own
// header says `discoverable` exists to prevent. Measured 2026-12-14 by BUApp on their `web-from-app`,
// who declared `milestones:` and then checked the declaration instead of trusting it. Three
// project-local skills exist across the system (BUApp, BUStudio, work-manager), and
// `skill-maintenance` §2f actively instructs agents to audit these declarations per skill — so the
// trap is armed for anyone who follows the practice.
//
// THE AGENT, NOT A SESSION. This module knows agents and the skills they can load; sessions are the
// worklist's business, and a caller holding a session id folds it to a slot with `worklist.placeOf`
// before calling in. Keeps the layering one-way (worklist requires runConfig, never the reverse).
// Omitting the agent is still legal and behaves exactly as before: home plus the synced dirs.
const cwdForAgent = (agent) => {
  const slot = String(agent || "").trim().toLowerCase();
  if (!slot || !/^[a-z0-9][\w-]*$/.test(slot)) return "";
  try {
    // THE SAME PIN ITS TWO SIBLINGS ALREADY HONOUR. `worklist.windowPosOf` and `worklist.repoOf` both
    // read this directory through `AUTOBOT_AGENT_DEFS_DIR`; this one read the home path directly, so
    // it was the only agent-definition reader in the system that could not be redirected — which
    // means nothing could prove anything that depends on it without touching the real definitions.
    // Found while proving RFC-102 §8: the staleness join resolves a skill file through the agent's
    // own cwd, and with this reader unpinnable the check could only ever have been vacuous. Reading
    // the env is also the honest default here, since every other reader of this directory does.
    const defs = process.env.AUTOBOT_AGENT_DEFS_DIR || path.join(os.homedir(), ".autobot", "agents");
    const def = JSON.parse(fs.readFileSync(path.join(defs, `${slot}.json`), "utf8"));
    return String(def.cwd || "");
  } catch {
    return "";
  }
};

function skillFile(name, agent) {
  try {
    const { resolved } = require("./skillSources.cjs");
    for (const src of resolved(cwdForAgent(agent))) {
      for (const dir of src.dirs || []) {
        const p = path.join(dir, name, "SKILL.md");
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {}
  const home = path.join(os.homedir(), ".claude", "skills", name, "SKILL.md");
  return fs.existsSync(home) ? home : null;
}

const jobFile = (name) => {
  const p = path.join(os.homedir(), ".autobot", "jobs", name, "job.md");
  return fs.existsSync(p) ? p : null;
};

// source "skill:x" | "job:y" → that definition's file, or null for everything else (a lane, an
// assignment, a correction — those have no definition document to carry settings).
function fileFor(source, agent) {
  const [kind, ...rest] = String(source || "").split(":");
  const name = rest.join(":").trim();
  if (!name) return null;
  if (kind === "skill") return skillFile(name, agent);
  if (kind === "job") return jobFile(name);
  return null;
}

const intOf = (fm, key) => {
  const m = new RegExp(`^${key}:\\s*(\\d+)\\s*$`, "m").exec(fm);
  return m ? Number(m[1]) : null;
};

const boolOf = (fm, key) => new RegExp(`^${key}:\\s*true\\s*$`, "m").test(fm);

const listOf = (fm, key) => {
  const m = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(fm);
  if (!m) return null;
  const items = m[1].split(",").map((s) => s.trim()).filter(Boolean);
  return items.length ? items : null;
};

// The whole settings category for one run source. Everything null/false when the source carries
// no definition — the config layer's defaults stand underneath.
function configFor(source, { file, agent } = {}) {
  const f = file || fileFor(source, agent);
  if (!f) return { loopContext: null, loopNote: null, nudgeIdleMin: null, nudgeCooldownMin: null, nudgeCtxCeilingPct: null, nudgeOff: false, remindAtObjectives: false };
  const fm = frontMatterOf(f);
  return {
    loopContext: listOf(fm, "loopContext"),
    loopNote: loopNoteOf(f),
    // MILESTONES (the Stellar-mode plan, d-milestones): the skill's fixed posts. The agent
    // writes its own steps and carries these ids on the items that reach them; the worklist's
    // set door refuses a skill-sourced list missing one, naming it.
    milestones: listOf(fm, "milestones"),
    // RUN-ARMED HOOKS (d-run-armed-hooks): hooks this procedure arms for the life of its run —
    // armed at open, dead at close, no carry-list mutation (sessions reads them per fire).
    hooks: listOf(fm, "hooks"),
    // RUN-ARMED SUBSCRIPTIONS — pointers (note:<id>@<scope>, corpus:...) delivered at
    // session-start and post-compaction while the run is open; derived rows, never persisted.
    subscriptions: listOf(fm, "subscriptions"),
    nudgeIdleMin: intOf(fm, "nudgeIdleMin"),
    nudgeCooldownMin: intOf(fm, "nudgeCooldownMin"),
    // NUDGE OFF (the Stellar-mode plan, d-run-armed-hooks): "this skill's runs are never
    // nudged" — the option that did not exist. A declared choice, not a timeout: the run still
    // shows, still closes the ordinary ways; it is simply never chased.
    nudgeOff: boolOf(fm, "nudgeOff"),
    // THE CONTEXT CEILING, PER SKILL — the one knob context-maintenance needs. The chaser's default
    // ceiling suppresses a nudge past (say) 65% fill, which is right for ordinary work: a nudge that
    // late spends the context the agent needs to finish. But context-maintenance is the exception —
    // its last item completing is what INITIATES the compaction, so it must keep being nudged ABOVE
    // the default ceiling. A skill sets this to 100 to say "nudge me to the end regardless of fill".
    nudgeCtxCeilingPct: intOf(fm, "nudgeCtxCeilingPct"),
    remindAtObjectives: boolOf(fm, "remindAtObjectives"),
  };
}

// ── RFC-102 §8 · IS THE COPY BEHIND THE FILE? ─────────────────────────────────────────────────────
//
// TWO FACTS THE SURFACE CONFLATES. A run under `skill:<name>` says a PROCEDURE IS BEING FOLLOWED —
// the agent's own typed string. A ledger row says a skill was LOADED. Drawn as one they make the
// weaker one invisible: an agent that writes `source: "skill:rfc-execution"` without ever invoking
// it draws a row saying it loaded one.
//
// THE SIGNAL IS STALENESS, NOT ABSENCE, and §8 is emphatic about it. An agent running an
// `assignment:` without loading a procedure is ordinary work, not a lapse, and a reminder that fires
// on it is noise. What is not acceptable is a procedure being FOLLOWED FROM A COPY THAT NO LONGER
// MATCHES THE FILE — that is the case where the agent is confidently wrong rather than merely
// unguided. Measured 2026-12-27: this agent followed `rfc-execution` from a copy saying commits
// belong to the human after he verifies — countermanded 2026-12-01 — and would have left a pile
// unpushed.
//
// HERE, AND THE DIRECTION IS THE REASON: this module owns what a skill IS and where its file lives
// (skillFile, the per-agent source resolution above). It reaches DOWN to the ledger for timestamps
// and nothing in the ledger reaches back, so the layering stays one-way — the same rule stated for
// worklist→runConfig at cwdForAgent.
//
// THREE STATES, ONE READING, before this existed: loaded-now, loaded-long-ago, never-loaded. The
// first column below separates the sharp case from the merely old one.
function loadedSkills(agent, { days = 0, now = 0 } = {}) {
  const slot = String(agent || "").trim().toLowerCase();
  const at = Number(now) > 0 ? Number(now) : Date.now();
  let loads = {};
  try { loads = require("./ledger.cjs").skillLoads({ agent: slot, days }); } catch { return []; }
  const out = [];
  for (const e of Object.values(loads)) {
    const file = skillFile(e.name, slot);
    let mtime = 0;
    try { if (file) mtime = Math.floor(fs.statSync(file).mtimeMs); } catch { mtime = 0; }
    out.push({
      name: e.name,
      loadedAt: e.at || null,
      calls: e.calls,
      sessions: e.sessions,
      // THE FILE, named rather than implied: a row claiming a skill moved should say which file it
      // read to decide that, because a skill resolving to a different directory per agent is exactly
      // the surprise this would otherwise hide.
      file: file || null,
      mtime: mtime || null,
      // ageMs — "followed across a compaction", the softer reading. null when never loaded.
      ageMs: e.at ? Math.max(0, at - e.at) : null,
      // behindMs — THE SHARP ONE: the file moved UNDER the agent after it loaded. null (not 0) when
      // either end is unknown, because "not behind" and "cannot tell" are different answers.
      behindMs: e.at && mtime ? Math.max(0, mtime - e.at) : null,
      stale: !!(e.at && mtime && mtime > e.at),
    });
  }
  return out.sort((a, b) => (b.behindMs || 0) - (a.behindMs || 0) || (b.loadedAt || 0) - (a.loadedAt || 0));
}

// THE ONE WORTH ASKING ABOUT — the rows where the file genuinely moved after the load. Separated from
// the reading above because the SURFACE wants every row (absence is a state he should see) while the
// ASK wants only the sharp case (§8: "an absence of any load is NOT by itself a trigger").
const staleSkills = (agent, opts) => loadedSkills(agent, opts).filter((r) => r.stale);

module.exports = { configFor, fileFor, frontMatterOf, cwdForAgent, loadedSkills, staleSkills };
