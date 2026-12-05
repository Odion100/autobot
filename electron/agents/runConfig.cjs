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

function skillFile(name) {
  try {
    const { resolved } = require("./skillSources.cjs");
    for (const src of resolved()) {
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
function fileFor(source) {
  const [kind, ...rest] = String(source || "").split(":");
  const name = rest.join(":").trim();
  if (!name) return null;
  if (kind === "skill") return skillFile(name);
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
function configFor(source, { file } = {}) {
  const f = file || fileFor(source);
  if (!f) return { loopContext: null, nudgeIdleMin: null, nudgeCooldownMin: null, remindAtObjectives: false };
  const fm = frontMatterOf(f);
  return {
    loopContext: listOf(fm, "loopContext"),
    nudgeIdleMin: intOf(fm, "nudgeIdleMin"),
    nudgeCooldownMin: intOf(fm, "nudgeCooldownMin"),
    remindAtObjectives: boolOf(fm, "remindAtObjectives"),
  };
}

module.exports = { configFor, fileFor, frontMatterOf };
