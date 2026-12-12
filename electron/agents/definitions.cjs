// AGENT DEFINITIONS — RFC-003. An agent is a configured session: what it is for,
// what it may touch, where it runs, and how it is gated. One definition, many
// runs (a run is a conversation; the run store is sessions.cjs's).
//
// THE SCHEMA IS NOT OURS AND THAT IS THE POINT. The Agent SDK already exports
// `AgentDefinition` — { description, prompt, tools, disallowedTools, skills,
// mcpServers, model, maxTurns, background, memory, effort }. Four of Odion's five
// nouns are existing fields, so we ADOPT it and pass it through instead of
// maintaining a parallel shape that has to be translated at the SDK boundary
// forever. What the SDK type does NOT carry is exactly our half:
//
//   placement  { projectCode, cwd }   — "different places where they run"
//   gating     { permissionMode }     — whether a permission surface exists at all
//
// Both are already arguments to sessions.open(), so an agent is:
//     AgentDefinition + placement + gating
//
// It also settles his open question ("skills or tools or something"): the SDK
// treats tools, skills and mcpServers as THREE axes, not one merged list — so the
// surface shows three lists, decided for us by the type rather than by taste.
const fs = require("fs");
const os = require("os");
const path = require("path");
const sources = require("./skillSources.cjs");

// REDIRECTABLE FOR TESTS, same reason as skillSources.FILE: a suite that exercises the roster
// must never get the keys to the real one.
const DIR = process.env.AUTOBOT_AGENT_DEFS_DIR || path.join(os.homedir(), ".autobot", "agents");

// Deliberately NOT ~/.autobot/agents.json — that file holds RUNS and was renamed
// to sessions.json in the same change. A directory of definitions beside a file
// of runs is legible; two files one word apart is a bug waiting for a tired hour.
function ensureDir() {
  try { fs.mkdirSync(DIR, { recursive: true }); } catch {}
}

const idOf = (name) =>
  String(name || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "agent";

const fileOf = (id) => path.join(DIR, `${id}.json`);

// Every field is optional except the name — a definition you can't save until it
// is complete is a form, and he asked for something you can shape by using it.
// The SDK half is kept in `def` verbatim so it can be spread into query options
// with no mapping step; ours sits beside it, never mixed in.
function normalize(input = {}) {
  const name = String(input.name || "").trim();
  const def = {};
  if (input.description != null) def.description = String(input.description);
  if (input.prompt != null) def.prompt = String(input.prompt);
  if (Array.isArray(input.tools)) def.tools = input.tools.map(String);
  if (Array.isArray(input.disallowedTools)) def.disallowedTools = input.disallowedTools.map(String);
  if (Array.isArray(input.skills)) def.skills = input.skills.map(String);
  // WHICH HOOKS THIS AGENT CARRIES. A hook exists for everyone the moment it is written; this is
  // the agent's opt-in, exactly like `skills` above it — and it has to be listed HERE or it does
  // not exist, because this whitelist IS the definition. Its absence is what made the profile's
  // enable switch a lie: the UI wrote `hooks`, save() reported success, and normalize() dropped
  // it, so every hook came back disabled after a re-init with nothing to explain why.
  if (Array.isArray(input.hooks)) def.hooks = input.hooks.map(String);
  // WHICH CORPORA THIS AGENT CARRIES — the context half of the definition (expert-agents,
  // 2026-11-23). An unscoped context() reads def-carried ∪ published-to-everyone; the corpus
  // keeps only its `everyone` flag, and per-agent audience lists on corpora retire. Same
  // whitelist rule as hooks above: a field normalize() drops is a field the profile cannot save.
  if (Array.isArray(input.corpora)) def.corpora = input.corpora.map(String);
  // THE CHORE BOARD — RFC-067 §4. A per-agent list of lines, each naming a skill or a job and a
  // period. It lives HERE because the list is the whole artifact a chore has: there is no runner,
  // nothing called `chores` to invoke, and so nowhere else for it to be. Listed in this whitelist
  // for the reason the line above it was: a field normalize() drops is a field the profile cannot
  // save, and it presents as "the UI is broken" rather than as a missing key.
  if (Array.isArray(input.chores)) def.chores = cleanChores(input.chores);

  // AUTO-COMPACTION, PER AGENT (his ask 2026-12-12): a PARTIAL override of the global
  // compaction.json — any subset of {on, softPct, hardPct, countdownSec, snoozeSec}. The global
  // file stays the default; sessions resolve def-over-global per reading (compaction.resolveFor),
  // and the clamps there mean a def can never express hard<soft. Same whitelist law as hooks:
  // a field normalize() drops is a field the profile cannot save.
  if (input.compaction && typeof input.compaction === "object") {
    const c = {};
    for (const k of ["softPct", "hardPct", "countdownSec", "snoozeSec"])
      if (input.compaction[k] != null && Number.isFinite(Number(input.compaction[k]))) c[k] = Number(input.compaction[k]);
    if (typeof input.compaction.on === "boolean") c.on = input.compaction.on;
    if (Object.keys(c).length) def.compaction = c;
  }

  // THE NUDGE'S CADENCE, PER AGENT (his ask 2026-12-12: the drawer keeps the global settings and
  // adds each agent's own under them) — same shape as compaction above. CADENCE ONLY: authority
  // (manager/managers), sources and retention stay global, and this whitelist is what enforces
  // that — a def naming them is a def that loses them on save.
  if (input.nudge && typeof input.nudge === "object") {
    const n = {};
    for (const k of ["idleMin", "cooldownMin", "giveUpAfter", "ctxCeilingPct", "subagentIdleMin", "planStaleMin"])
      if (input.nudge[k] != null && Number.isFinite(Number(input.nudge[k]))) n[k] = Number(input.nudge[k]);
    if (typeof input.nudge.on === "boolean") n.on = input.nudge.on;
    if (Object.keys(n).length) def.nudge = n;
  }

  if (Array.isArray(input.mcpServers)) def.mcpServers = input.mcpServers;
  if (input.model) def.model = String(input.model);
  if (input.maxTurns != null) def.maxTurns = Number(input.maxTurns) || undefined;
  if (input.background != null) def.background = !!input.background;
  if (input.memory) def.memory = input.memory;
  if (input.effort) def.effort = input.effort;
  // HOW MUCH OF ITS THINKING THIS AGENT SHOWS, by default — `display` is the SDK's thinkingDisplay
  // ("summarized" | "highlights" | "omitted"; null = the raw stream) and `budget` its thinking
  // tokens. The chat header overrides it per session; this is what a session opens on. His ask: a
  // knob he controls, because seeing the reasoning is what lets him stop a run early instead of
  // being asked to confirm before every step.
  if (input.thinking && typeof input.thinking === "object") {
    const t = {};
    if (["summarized", "highlights", "omitted"].includes(input.thinking.display)) t.display = input.thinking.display;
    if (input.thinking.budget != null && Number.isFinite(Number(input.thinking.budget))) t.budget = Number(input.thinking.budget);
    def.thinking = t;
  }
  return {
    id: input.id || idOf(name),
    name: name || input.id || "agent",
    def,
    // placement is a DEFAULT, not a pin (RFC-003 q1, my lean and his to overrule):
    // a reviewer you can point at any repo is worth more than one welded to it.
    // open() may override; if it doesn't, this is where the agent runs.
    projectCode: input.projectCode || null,
    cwd: input.cwd || null,
    // gating rides the definition so "this agent always asks" is expressible —
    // which is most of the reason to define an agent at all. Absent = the
    // shell's default at open, not a silent "bypass".
    permissionMode: input.permissionMode || null,
    createdAt: input.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
}

function list() {
  ensureDir();
  let names = [];
  // NOT the sidecars: `<id>.subs.json` lives in this dir too (RFC-013), and a glob on .json was
  // quietly pushing subscription arrays into the roster as agent records.
  try { names = fs.readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.endsWith(".subs.json")); } catch { return []; }
  const out = [];
  for (const n of names) {
    // through get(), so every reader of the roster sees hydrated subscriptions — one record shape
    const rec = get(n.replace(/\.json$/, ""));
    if (rec) out.push(rec);
  }
  return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function get(id) {
  try {
    const rec = JSON.parse(fs.readFileSync(fileOf(id), "utf8"));
    // RFC-013 — subscriptions hydrate from their sidecar: readers see one record, the def file
    // stays untouched by subscribes (the composition bell stats ITS mtime).
    try {
      const subs = JSON.parse(fs.readFileSync(subsFileOf(id), "utf8"));
      if (Array.isArray(subs) && rec && rec.def) rec.def.subscriptions = subs;
    } catch {}
    return rec;
  } catch { return null; }
}

function save(input) {
  ensureDir();
  const prev = input.id ? get(input.id) : null;
  // BOTH SHAPES, ALWAYS (autobot-e1's find, measured): normalize() reads TOP-LEVEL SDK fields,
  // but a STORED record nests them under `def` — so `{...prev}` alone never surfaced them and
  // any save that didn't hand back a flattened record silently WIPED description/prompt/tools/
  // skills (a rename in the UI emptied the agent, no error, still ran). Spread the nested def
  // halves up after their records, input last so an explicit edit still wins.
  const rec = normalize({ ...(prev || {}), ...(prev?.def || {}), ...input, ...(input.def || {}), createdAt: prev?.createdAt });
  fs.writeFileSync(fileOf(rec.id), JSON.stringify(rec, null, 2));
  // RFC-013 — subscription rows ride saves into the SIDECAR, never the def (see subscriptionsOf).
  // An explicit edit (the profile's delete) wins; otherwise hydrated rows pass through unchanged.
  const subsIn = Array.isArray(input.subscriptions)
    ? input.subscriptions
    : input.def && Array.isArray(input.def.subscriptions)
    ? input.def.subscriptions
    : prev && prev.def && Array.isArray(prev.def.subscriptions)
    ? prev.def.subscriptions
    : null;
  if (subsIn) {
    try { fs.writeFileSync(subsFileOf(rec.id), JSON.stringify(cleanSubs(subsIn), null, 2)); } catch {}
  }
  return rec;
}

// Removing a definition never touches the runs it started — those are
// conversations, and a conversation outliving the config that opened it is the
// same rule as a session outliving its view.
// DELETE MEANS GONE — his rule: the confirmation IS the safety, so a confirmed delete wipes the
// agent, not just its definition file. Def + the agent's context (vector collection AND the
// markdown notes behind it). Sessions are purged by the caller (host.cjs) because requiring
// sessions.cjs here would be circular. Nothing is kept "in case it's useful" — keeping is the
// thing he rejected.
function remove(id) {
  let ok = false;
  try { fs.unlinkSync(fileOf(id)); ok = true; } catch {}
  try { fs.unlinkSync(subsFileOf(id)); } catch {} // standing orders die with the agent
  // the agent's learned memory: context.cjs is the ONE writer of ctx-agent-* (the writer map),
  // so the wipe is ITS function and this module only calls it — never touches the scope itself.
  try { require("./context.cjs").purgeAgent(id); } catch {}
  return ok;
}

// THE DOCS FEEDING AN AGENT — RFC-055, "one window." What actually loads into a session at this
// agent's placement is more than the def prompt: Claude Code reads the CLAUDE.md stack for the
// cwd too. Those files were invisible from the profile — you had to know they exist. This lists
// every doc in the stack WITH its content so the surface can show them as chips that open and
// edit in place. Only files that exist are listed (an absent file is not part of the stack).
function docPaths(rec) {
  const map = {};
  if (rec.cwd) {
    map["claude-md"] = { label: "CLAUDE.md", path: path.join(rec.cwd, "CLAUDE.md") };
    map["claude-local-md"] = { label: "CLAUDE.local.md", path: path.join(rec.cwd, "CLAUDE.local.md") };
  }
  map["global-claude-md"] = { label: "~/.claude/CLAUDE.md", path: path.join(os.homedir(), ".claude", "CLAUDE.md") };
  return map;
}

// PAGE-LEVEL DOCS — scoped to NO single agent, so they live by the agent list, not inside one
// agent's doc stack (his catch: a thing that applies to everybody must not wear one agent's
// clothes). Two SIDES:
//   agent — context that LOADS INTO every agent (the system context, injected beside presence)
//   human — help for whoever DESIGNS agents, read by us, never sent to an agent
//
// "Defining agents" USED TO BE A SECOND COPY. There was a human walkthrough here and an
// `agent-authoring` skill that pointed at it — two artifacts saying the same six things, which is
// the exact drift the one-definition rule exists to prevent, built by the person quoting the rule.
// His call: one artifact, written well enough that both read it. So this row now opens the SKILL
// file itself. Editing it here edits what every agent runs.
// A file each; add or drop one without touching code beyond this map.
const PAGE_DOCS = {
  presence: { label: "Presence", side: "agent", path: path.join(os.homedir(), ".autobot", "presence.md") },
  "system-context": { label: "System context", side: "agent", path: path.join(os.homedir(), ".autobot", "system-context.md") },
  "defining-agents": { label: "Defining an agent", side: "human", path: path.join(os.homedir(), ".claude", "skills", "agent-authoring", "SKILL.md") },
};
// `help` is the historical channel name; it now carries every page-level doc, tagged by side so
// the surface renders the agent-side and human-side chips distinctly.
function help() {
  return Object.entries(PAGE_DOCS).map(([key, s]) => {
    let text = "";
    try { text = fs.readFileSync(s.path, "utf8"); } catch {}
    return { key, label: s.label, side: s.side, where: s.path, text };
  });
}
function saveHelp(key, text) {
  const s = PAGE_DOCS[key];
  if (!s) return { ok: false, error: `unknown page doc: ${key}` };
  try { fs.writeFileSync(s.path, String(text)); return { ok: true }; }
  catch (e) { return { ok: false, error: e.message }; }
}

function docs(id) {
  const rec = get(id);
  if (!rec) return [];
  // ONLY THIS AGENT'S OWN DOCS here — the shared system context is NOT one of them (it applies to
  // everybody, so it lives page-level, not inside one agent's stack). The def prompt leads: it is
  // a doc like the others, stored in the definition rather than on disk.
  const out = [
    { key: "prompt", label: "agent doc", where: "agent definition", text: (rec.def && rec.def.prompt) || "" },
  ];
  const paths = docPaths(rec);
  for (const key of Object.keys(paths)) {
    try {
      out.push({ key, label: paths[key].label, where: paths[key].path, text: fs.readFileSync(paths[key].path, "utf8") });
    } catch {}
  }
  return out;
}

// Writes go only to keys docPaths knows — the renderer names a doc, never a path.
function saveDoc(id, key, text) {
  const rec = get(id);
  if (!rec) return { ok: false, error: "unknown agent" };
  if (key === "prompt") {
    // save() takes the FLATTENED shape (normalize reads top-level SDK fields), so hand every def
    // field back or a prompt edit would silently drop tools/skills/description.
    save({ id: rec.id, name: rec.name, ...(rec.def || {}), prompt: String(text), projectCode: rec.projectCode, cwd: rec.cwd, permissionMode: rec.permissionMode });
    return { ok: true };
  }
  const target = docPaths(rec)[key];
  if (!target) return { ok: false, error: `unknown doc: ${key}` };
  try {
    fs.writeFileSync(target.path, String(text));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// SKILLS ARE DOCUMENTS TOO (his point: a skill is a doc that loads ON DEMAND — the only thing
// separating it from CLAUDE.md is when it loads). They are SHARED files — user-level or the
// project's .claude/skills — not per-agent state; an agent only chooses to carry them. Listed
// with content so the profile can open and edit them like any other doc.
function skillDirs(rec) {
  const dirs = [{ where: "user", dir: path.join(os.homedir(), ".claude", "skills") }];
  if (rec && rec.cwd) dirs.push({ where: "project", dir: path.join(rec.cwd, ".claude", "skills") });
  return dirs;
}

// EVERY SKILL AN AGENT CAN INVOKE, WITH WHERE IT CAME FROM. The two hardcoded directories are gone
// (see skillSources.cjs): sources are configuration, and ours is simply the one that is writable.
// `where` keeps its old values for the writable pair — "user" and "project" — because the profile
// and `saveSkill` address a skill by them; the new sources carry their own name.
function skills(id) {
  const rec = get(id);
  const out = [];
  const seen = new Set();
  for (const src of sources.resolved(rec && rec.cwd)) {
    for (const dir of src.dirs) {
      let names = [];
      try { names = fs.readdirSync(dir); } catch { continue; }
      for (const n of names) {
        if (n.startsWith(".")) continue;
        if (src.exclude.includes(n)) continue;
        // the standard shape is <name>/SKILL.md; a flat <name>.md counts too
        const p = n.endsWith(".md") ? path.join(dir, n) : path.join(dir, n, "SKILL.md");
        const name = n.replace(/\.md$/, "");
        // FIRST SOURCE WINS, and the order in the file is the precedence — the same name in two
        // sources is one skill with one body, not two rows that cannot both be the one that fires.
        const key = `${name}|${src.name}`;
        if (seen.has(key)) continue;
        try {
          const text = fs.readFileSync(p, "utf8");
          const desc = (text.match(/^description:\s*(.+)$/m) || [])[1] || "";
          seen.add(key);
          out.push({
            name,
            // back-compat: the old two sources keep the `where` the profile and saveSkill use
            where: src.name === "ours" ? "user" : src.name,
            source: src.name,
            // the two truths, carried per skill so a surface never has to infer them
            writable: src.writable,
            discoverable: src.discoverable,
            sourceNote: src.note,
            path: p,
            description: desc.slice(0, 300),
            text,
          });
        } catch {}
      }
    }
  }
  return out;
}

// What the window draws the sources panel from — including the ones that resolved to NOTHING, which
// is the whole reason this is exposed rather than inferred from the skills list. A source with no
// skills and a source that is not there are different facts.
function skillSources(id) {
  const rec = get(id);
  return sources.resolved(rec && rec.cwd).map((s) => ({
    ...s,
    count: s.unresolved ? 0 : skills(id).filter((k) => k.source === s.name).length,
  }));
}

// Writes go only to a skill the scan already knows — the renderer names a skill, never a path,
// and editing is not creating (a typo must not mint a file).
function saveSkill(id, name, where, text) {
  const target = skills(id).find((s) => s.name === name && (s.where === where || s.source === where));
  if (!target) return { ok: false, error: `unknown skill: ${name} (${where})` };
  // READ-ONLY IS ENFORCED, NOT LABELLED. A shipped skill lives in a directory keyed to the CLI's
  // version and a content hash; a synced one is overwritten by the next account sync. Letting the
  // write succeed would be worse than refusing, because it would work — once — and then evaporate,
  // having taught the agent that editing these is a thing that works.
  if (!target.writable)
    return {
      ok: false,
      error:
        `"${name}" comes from the "${target.source}" source and cannot be edited — ${target.sourceNote}. ` +
        `Read it and write your own instead; a copy under your writable source is a skill you keep.`,
    };
  try {
    fs.writeFileSync(target.path, String(text));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// CREATING A SKILL. saveSkill deliberately refuses a name the scan does not already know — "editing
// is not creating, a typo must not mint a file" — and that was right, but it left the system with
// no create verb at all. So every skill that has ever existed got here by an agent hand-writing a
// file into a dotfolder, and the only door the system offered was editing one that was already
// there. That is precisely how six copies of a dead CLI skill happened: creation outside the
// system is creation nobody can see.
//
// SO THE TWO ACTS STAY SEPARATE AND BOTH EXIST. `saveSkill` still refuses unknown names; this one
// refuses KNOWN ones. A create that silently overwrites is the accident the old refusal was
// guarding against, and this keeps the guard while opening the door.
function createSkill(id, name, where = "user", text = "") {
  const clean = String(name || "").trim().toLowerCase();
  // The name is the directory and the identity. A skill called "../x" or "My Skill" is a file we
  // cannot find again from its own front matter.
  if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(clean))
    return { ok: false, error: `a skill name is lowercase letters, digits and dashes: "${name}"` };
  const rec = get(id);
  // CREATION GOES ONLY WHERE WE CAN KEEP IT. `where` names a source; a read-only one is refused
  // here as well as in saveSkill, so "create" can never mint a file in a folder the CLI will
  // replace on its next upgrade.
  const src = sources.resolved(rec && rec.cwd).find((x) => x.name === where || (where === "user" && x.name === "ours"));
  if (src && !src.writable)
    return { ok: false, error: `the "${src.name}" source is read-only — ${src.note}. Create it under a writable source instead.` };
  const target = skillDirs(rec).find((d) => d.where === where);
  if (!target) return { ok: false, error: `unknown location: ${where}` };
  if (where === "project" && !(rec && rec.cwd))
    return { ok: false, error: "a project skill needs an agent with a cwd" };
  if (skills(id).some((sk) => sk.name === clean && sk.where === where))
    return { ok: false, error: `"${clean}" already exists at ${where} level — edit it instead` };
  const dir = path.join(target.dir, clean);
  const file = path.join(dir, "SKILL.md");
  // THE FRONT MATTER IS THE WHOLE TRIGGER, so a new skill is born with it rather than with an empty
  // file somebody fills in badly. A description is what decides whether a skill is ever chosen;
  // starting from a blank page is how one ships without one.
  const body = String(text || "").trim() || [
    "---",
    `name: ${clean}`,
    "description: WHAT this does and WHEN to use it — be pushy, models under-trigger. End with a" +
      " `Do NOT use it to…` clause naming the near-miss skills, or this will steal their turns.",
    "---",
    "",
    `# ${clean}`,
    "",
    "A router, not a document: only what the model could not already know, and every instruction",
    "naming a real command, path or verb.",
    "",
  ].join("\n");
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, body.endsWith("\n") ? body : `${body}\n`);
  } catch (e) {
    return { ok: false, error: e.message };
  }
  return { ok: true, skill: skills(id).find((sk) => sk.name === clean && sk.where === where) || null };
}

// Retiring one. The other half the system could not do: a skill's name and description load in
// EVERY session forever, so one that never fires is a permanent tax, and "delete it" has to be a
// verb or nobody ever will.
function removeSkill(id, name, where = "user") {
  const target = skills(id).find((sk) => sk.name === name && sk.where === where);
  if (!target) return { ok: false, error: `unknown skill: ${name} (${where})` };
  try {
    const dir = path.dirname(target.path);
    // A flat <name>.md has no directory of its own — removing its parent would take the whole
    // skills folder with it.
    if (path.basename(target.path) === "SKILL.md") fs.rmSync(dir, { recursive: true, force: true });
    else fs.rmSync(target.path, { force: true });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// A project rename must carry its agents, or they point at a code that no longer
// resolves and fail at open with "unknown project" (files-host calls this).
function renameProject(code, next) {
  let touched = 0;
  for (const rec of list()) {
    if (rec.projectCode !== code) continue;
    rec.projectCode = next;
    rec.updatedAt = Date.now();
    try { fs.writeFileSync(fileOf(rec.id), JSON.stringify(rec, null, 2)); touched++; } catch {}
  }
  return touched;
}

// SAVE-AS-AGENT: the authoring path that isn't a blank form. A run that already
// works describes itself — take its placement and gating, and let him name it
// and write the assignment. Captured from a thing that ran, per RFC-003 §4.
function fromSession(s = {}, extra = {}) {
  return save({
    name: extra.name || s.projectCode || "agent",
    projectCode: s.projectCode || null,
    cwd: s.cwd || null,
    permissionMode: s.permissionMode || null,
    model: s.model || undefined,
    ...extra,
  });
}

// What open() needs: the SDK half spread straight into query options, with
// placement and gating handed back separately because they are not SDK agent
// fields — they are session fields. Returns null for an unknown id so the caller
// can say so rather than opening something subtly unconfigured.
function resolve(id) {
  const rec = get(id);
  if (!rec) return null;
  return {
    id: rec.id,
    name: rec.name,
    def: rec.def || {},
    projectCode: rec.projectCode,
    cwd: rec.cwd,
    permissionMode: rec.permissionMode,
  };
}

// ADOPTION — his call, 2026-08-25: "they need to be defined explicitly even
// though they were defined implicitly. We need to make sure these things are
// defined explicitly going forward, as the point."
//
// So an implicit agent is a MIGRATION STATE, not a species. Any run that opens
// without an agentId gets a definition written for it here, immediately, and the
// run is bound to it. After this there is no such thing as an undefined agent —
// only ones you haven't renamed yet.
//
// Keyed by PLACEMENT (projectCode + cwd), not by session: a project that opens
// five conversations is one agent that ran five times, not five agents. Without
// that, adoption would turn a busy day into fifty junk definitions — the "files
// become inefficient" failure he explicitly does not want.
function adopt({ projectCode, cwd, permissionMode, model } = {}) {
  if (!projectCode) return null;
  // A TEMP PLACEMENT IS NEVER AN AGENT — his report, 2026-10-17: every run of a suite that opens
  // real sessions in a mkdtemp cwd (tests/worklist.js, projectCode "worklist-test") birthed an
  // adopted agent he then deleted by hand, four standing at once. Adoption memorialises a real
  // placement; a tmp directory is about to vanish by construction, so there is nothing to
  // memorialise. Realpath both sides — macOS spells the same tmp dir /var/… and /private/var/….
  try {
    if (cwd) {
      const os = require("os");
      const real = (x) => { try { return fs.realpathSync(x); } catch { return x; } };
      // tmpdir() is per-user and deep (/var/folders/xx/…/T); comparing the top mount catches any
      // cwd under it, however the suite nested its mkdtemp.
      const topOf = (x) => real(String(x)).split("/").slice(0, 3).join("/");
      if (topOf(cwd) === topOf(os.tmpdir())) return null;
    }
  } catch {}
  // ONE PROJECT, ONE AGENT — whatever cwd this session opened with. A cwd variation used to fall
  // through to the suffix path below and mint a HOOKLESS twin (it happened: systemview-test-16jo),
  // abandoning the configured def — hooks, chores, prompt, every idle behavior — at the plain id,
  // silently disarmed. A definition supplies defaults, never an override, so the explicit open cwd
  // still wins at open(); the def's recorded cwd is just the default placement.
  const existing = list().find((d) => d.projectCode === projectCode);
  if (existing) return resolve(existing.id);
  // THE ID IS DERIVED FROM THE NAME, so two DIFFERENT projects could slug to the same id and the
  // second would OVERWRITE the first — losing its directory silently. Caught by the test, not by
  // reading. A taken id belonging to a different project gets a stable suffix from the path.
  let id = idOf(projectCode);
  const taken = get(id);
  if (taken && taken.projectCode !== projectCode) {
    let n = 0;
    for (const ch of String(cwd || "")) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    id = `${id}-${n.toString(36).slice(0, 4)}`;
  }
  const rec = save({
    id,
    name: projectCode,
    projectCode,
    cwd: cwd || null,
    permissionMode: permissionMode || null,
    model: model || undefined,
    description: `adopted from a running session on ${new Date().toISOString().slice(0, 10)}`,
  });
  // marked so the panel can say "adopted, not yet configured" — visible, never
  // hidden, and the difference between "we wrote this for you" and "you meant it"
  try {
    const withFlag = { ...rec, adopted: true };
    fs.writeFileSync(fileOf(rec.id), JSON.stringify(withFlag, null, 2));
    return resolve(rec.id);
  } catch { return resolve(rec.id); }
}

// docPaths is exported for the STALENESS fingerprint (sessions.compositionOf): the CLAUDE.md
// stack is one of the things a session's context is composed from at open, so "has the
// composition changed" cannot be answered without asking the one place that knows the stack.

// `normalize` is exported so jobs.cjs can run a job's definition half through THIS whitelist
// rather than keeping its own. RFC-003's rule is that AgentDefinition is adopted, not paralleled;
// two whitelists is how it gets paralleled without anyone deciding to.
// RFC-013 — the subscription accessors. context.cjs's subscribe/unsubscribe call THROUGH these,
// so this module stays the sole writer of everything definition-shaped. Subscriptions live in a
// SIDECAR (`<id>.subs.json`), not the def file: the composition fingerprint is the def's mtime
// (deliberately — content-hashing that hot path is the 154%-CPU shape), so subscriptions in the
// def made every subscribe ring "re-init me". His catch, on the first live subscribe. The trade:
// a session-start subscription no longer nags running sessions — it meets the NEXT session,
// which is what session-start means.
const subsFileOf = (id) => path.join(DIR, `${String(id).replace(/[^a-zA-Z0-9._-]/g, "")}.subs.json`);
function cleanSubs(subs) {
  return (Array.isArray(subs) ? subs : [])
    .filter((r) => r && typeof r === "object" && r.what && Array.isArray(r.when))
    .map((r) => ({
      what: String(r.what),
      when: r.when.map(String),
      until: r.until && typeof r.until === "object" ? r.until : {},
      addedAt: Number(r.addedAt) || Date.now(),
      // A SUBSCRIPTION IS A HOOK, AND THESE ARE THE TWO AXES IT WAS MISSING: `if` is the condition
      // on the moment's payload, `rate` is how often it may be delivered at all. Both are read by
      // context.cjs through hooks.matchesWhen and hooks.rateAllows — nothing here interprets them.
      //
      // THEY HAVE TO BE LISTED HERE OR THEY DO NOT EXIST, which is this file's oldest lesson in its
      // other whitelist: normalize() dropping `hooks` made the profile's enable switch a lie, and a
      // key missing from THIS list is the same failure one layer down — subscribe() would write it,
      // report success, and the next read would hand back a row with no condition and no cadence.
      //
      // Written only when present, so a subscription that uses neither is byte-for-byte the row
      // this harness has written since RFC-013. That is why the four on disk needed no migration.
      ...(r.if && typeof r.if === "object" && !Array.isArray(r.if) && Object.keys(r.if).length ? { if: r.if } : {}),
      ...(r.rate ? { rate: String(r.rate) } : {}),
    }));
}
function subscriptionsOf(id) {
  try { return cleanSubs(JSON.parse(fs.readFileSync(subsFileOf(id), "utf8"))); } catch {}
  // migration: rows written while subscriptions lived in the def file
  const rec = get(id);
  return rec && rec.def && Array.isArray(rec.def.subscriptions) ? cleanSubs(rec.def.subscriptions) : [];
}
function saveSubscriptions(id, subs) {
  if (!get(id)) return { ok: false, error: `no agent "${id}"` };
  ensureDir();
  fs.writeFileSync(subsFileOf(id), JSON.stringify(cleanSubs(subs), null, 2));
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// CHORES — THE BOARD (RFC-067 §4). A per-agent list of lines; each line names a skill or a job and
// a period, and reads done or not done FOR THIS PERIOD.
//
// "CHORES" NAMES THE LIST, NOT A PROCEDURE. There is no runner here and nothing to invoke: a board
// is read, and an unchecked line is worked by running the thing it points at. A chore contributes
// the knowledge that something is due and nothing else — `doc-maintenance` off the board is
// byte-for-byte `doc-maintenance` when he asks for it.
//
// THE CHECK IS A QUERY, NEVER A STORED TICK. Nothing below writes anything. A run closes when every
// item is done and the record carries its source and its time, so the line checks itself off from
// that evidence — which is why nothing can disagree with what happened, and why nothing can be
// forgotten while the work still gets done (the one failure a hand-written tick has).
//
// AND IT DOES NOT STAY CHECKED: the period boundary is recomputed every read, so a line checked
// this week is unchecked next week. That is the point — the board answers "did I do this in THIS
// period", and an agent with no memory has no other way to know it already did.
const PERIODS = ["daily", "weekly", "monthly"];

// A LINE IS A POINTER PLUS A PERIOD, and the pointer is spelled exactly the way a run's `source`
// and a hook's `do` are spelled — `skill:<name>` / `job:<id>`. One vocabulary across the three
// mechanisms, or the board would be matching a scheme of its own against theirs.
//
// A BARE NAME READS AS A SKILL, because the three lines today are bare skill names and demanding a
// prefix would make the common case the wrong one.
function choreLine(line) {
  const raw = typeof line === "string" ? { what: line } : line && typeof line === "object" ? line : {};
  let what = String(raw.what ?? raw.name ?? raw.do ?? "").trim().slice(0, 80);
  if (!what) return null;
  if (!/^[a-z][a-z0-9-]*:/.test(what)) what = `skill:${what}`;
  const given = String(raw.period || "").trim().toLowerCase();
  // AN UNREADABLE PERIOD FAILS LOUD, not quiet: the shortest period shows a line due more often,
  // and noise is the recoverable error here while "done" about work nobody did is not.
  const period = PERIODS.includes(given) ? given : "daily";
  // RESET — a floor somebody set deliberately, 2026-10-13. His ask: *"give me the ability to reset
  // a chore from the UI… meaning that if you did it already then I say fuck yeah, I want to reset
  // it. For example, we could be using that to test job path check over and over."*
  //
  // IT IS A FLOOR, NOT A DELETION, and that is the whole design. `done` is derived from CLOSED RUNS
  // (lastClosedBySource takes the newest of the run records and the stamp file), so the two obvious
  // implementations are both wrong: clearing the stamp resets nothing, because the closed run record
  // still reports its time — and deleting the run record would destroy the evidence that the work
  // happened, to change a tick. The run happened; what he wants is for it to stop counting from now
  // on. So the line carries its own floor and the comparison takes whichever is later.
  const resetAt = Number(raw.resetAt) > 0 ? Number(raw.resetAt) : 0;
  // COUNT — how many times per period the line is due: his "twice weekly". 1 is the default and the
  // field is written ONLY when >1, so every chore ever written stays byte-for-byte what it was and
  // the board reaches the closes log only for a line that genuinely runs more than once a period.
  // Clamped to a small ceiling — a cadence nobody schedules by the dozen.
  const count = Math.min(30, Math.max(1, Math.floor(Number(raw.count) || 1)));
  return {
    what,
    period,
    ...(count > 1 ? { count } : {}),
    ...(resetAt ? { resetAt } : {}),
  };
}

// One line per pointer: the same skill twice with two periods is two rows that cannot both be the
// answer, so the first wins — the same first-source-wins rule the skill scan uses.
function cleanChores(lines) {
  const seen = new Set();
  const out = [];
  for (const l of Array.isArray(lines) ? lines : []) {
    const row = choreLine(l);
    if (!row || seen.has(row.what)) continue;
    seen.add(row.what);
    out.push(row);
  }
  return out.slice(0, 40);
}

// WHEN THE CURRENT PERIOD BEGAN, in LOCAL time — the board is read by an agent working the user's
// day, so a day is his day and not UTC's. Calendar periods, not rolling windows: "checked this
// week is unchecked next week" is a boundary, not an age. The week starts Monday (ISO).
const PERIOD_START = {
  daily: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()),
  weekly: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)),
  monthly: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
};
function periodStart(period, now = Date.now()) {
  return (PERIOD_START[period] || PERIOD_START.daily)(new Date(now)).getTime();
}

function choresOf(id) {
  const rec = get(id);
  return rec && rec.def && Array.isArray(rec.def.chores) ? cleanChores(rec.def.chores) : [];
}

// THE BOARD FOR ONE AGENT — every line with its state, and nothing written. `slot` is the agent
// DEFINITION id, the same identity `subscriptionsOf` takes.
//
// SCOPED BY PLACEMENT, because a run record carries no agent. Its session owner is
// `session:<projectCode>:<id>`, so the project is the only handle on whose work a close was — and
// an agent whose line checks itself off because a DIFFERENT agent ran the procedure somewhere else
// is a board nobody can trust. An agent with no placement scopes to nothing and counts every
// place, which is the honest degradation. The known cost, stated: placement is a default and not a
// pin (RFC-003 q1), so an agent pointed at another repo for a turn gets no credit for that turn —
// it reads due when it was done, which is the direction that fails loud.
//
// NOT CALLED FROM ANYWHERE HERE. The surface and the session-start injection are the owner's to
// wire; this is the function they read from.
function boardFor(slot, now = Date.now()) {
  const rec = get(slot);
  if (!rec) return [];
  const lines = choresOf(slot);
  if (!lines.length) return [];
  // required lazily on purpose: the roster is read by processes that have no business loading the
  // worklist store, and worklist.cjs sweeps closed runs at module load.
  const worklist = require("./worklist.cjs");
  const closed = worklist.lastClosedBySource(rec.projectCode || "");
  return lines.map((line) => {
    const since = periodStart(line.period, now);
    const at = closed[line.what] || 0;
    // WHICHEVER IS LATER: the period boundary, or a reset somebody asked for inside this period.
    // Returned alongside `since` so a reader never has to recompute it to explain the verdict —
    // and so a row can say "reset, due again" rather than looking like the tick machinery broke.
    const resetAt = Number(line.resetAt) || 0;
    const floor = Math.max(since, resetAt);
    const kind = line.what.slice(0, line.what.indexOf(":"));
    // HOW MANY TIMES IT IS DUE this period, and how many it got. A once-per-period line (every
    // existing chore) is untouched: `done` stays the `at >= floor` it always was, read off the same
    // merged last-close. A line due MORE than once reads the closes log — the only record that can
    // count rather than remember a single newest — and is done when the count clears the need.
    const need = Number(line.count) > 1 ? Number(line.count) : 1;
    const doneCount = need > 1 ? (worklist.closesSince(rec.projectCode || "", floor)[line.what] || 0) : (at >= floor ? 1 : 0);
    return {
      what: line.what,
      kind,
      name: line.what.slice(kind.length + 1),
      period: line.period,
      // the boundary this answer is against, so a reader never has to recompute it to explain itself
      since,
      // when it last closed — 0 is NEVER, and the difference between never and "42 days ago" is the
      // whole reason the stamp in worklist.cjs exists
      at,
      resetAt,
      floor,
      // how many per period, and how many done — a once-per-period line reads need:1, doneCount 0|1
      need,
      doneCount,
      done: need > 1 ? doneCount >= need : at >= floor,
    };
  });
}

// ─── TEMPLATES, AND THE SPAWN (expert-agents, 2026-11-23) ────────────────────────────────────
//
// A TEMPLATE IS A DEF WITH THE IDENTITY BLANKED — both halves: the role document's shape, the
// carried skills/tools/corpora/hooks/chores, minus everything that makes it THIS agent. One
// template, one JSON document, the def shape verbatim with the blanks marked as empty strings.
const TDIR = () => path.join(DIR, "templates");
const tfileOf = (name) => path.join(TDIR(), `${name}.json`);
const TEMPLATE_NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;

function templates() {
  try {
    return fs.readdirSync(TDIR())
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        try {
          const body = JSON.parse(fs.readFileSync(path.join(TDIR(), f), "utf8"));
          return { name: f.replace(/\.json$/, ""), description: (body.def && body.def.description) || body.description || "" };
        } catch { return { name: f.replace(/\.json$/, ""), description: "(unreadable)" }; }
      });
  } catch { return []; }
}

function getTemplate(name) {
  try { return JSON.parse(fs.readFileSync(tfileOf(String(name)), "utf8")); } catch { return null; }
}

function saveTemplate(name, body) {
  const clean = String(name || "").trim().toLowerCase();
  if (!TEMPLATE_NAME.test(clean)) return { ok: false, error: `a template name is lowercase letters, digits and dashes: "${name}"` };
  try {
    fs.mkdirSync(TDIR(), { recursive: true });
    fs.writeFileSync(tfileOf(clean), JSON.stringify(body || {}, null, 2));
    return { ok: true, name: clean };
  } catch (e) { return { ok: false, error: e.message }; }
}

// TEMPLATE AN EXISTING AGENT'S SHAPE — the first template is the manager's, by his decision. The
// identity fields are PRESENT AND EMPTY, because "blanks marked" is the chosen store shape: a
// reader sees exactly which answers a spawn owes.
function createTemplate(name, fromAgentId) {
  const clean = String(name || "").trim().toLowerCase();
  if (!TEMPLATE_NAME.test(clean)) return { ok: false, error: `a template name is lowercase letters, digits and dashes: "${name}"` };
  if (getTemplate(clean)) return { ok: false, error: `template "${clean}" already exists — edit it instead` };
  const src = fromAgentId ? get(fromAgentId) : null;
  if (fromAgentId && !src) return { ok: false, error: `no agent "${fromAgentId}" to template from` };
  const body = {
    template: true,
    id: "", name: "", projectCode: "", cwd: "",
    def: src ? { ...(src.def || {}) } : {},
    permissionMode: (src && src.permissionMode) || undefined,
  };
  return saveTemplate(clean, body);
}

function removeTemplate(name) {
  try { fs.unlinkSync(tfileOf(String(name))); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}

const projectsMap = () => {
  try {
    const file = process.env.AUTOBOT_PROJECTS_FILE || path.join(os.homedir(), ".autobot", "projects.json");
    return JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch { return {}; }
};

// THE SPAWN — def only, never a session (his q-spawn answer: created, not running; the first
// chat is a choice made at the agent). Refuses a known id (the createSkill symmetry), and
// validates the projectCode TWICE: it resolves in the shell registry, and nobody already owns it
// — one agent per project is a rule, not a coincidence of how the first nine were made.
// `cloneFrom` copies the COMPOSITION layers off an existing agent — corpora, hooks, chores — a
// new agent that starts with another agent's field, never its identity; the role document still
// comes from the template.
function createAgent({ template, id, name, projectCode, cwd, cloneFrom } = {}) {
  const cleanId = String(id || "").trim().toLowerCase();
  if (!TEMPLATE_NAME.test(cleanId)) return { ok: false, error: `an agent id is lowercase letters, digits and dashes: "${id}"` };
  if (get(cleanId)) return { ok: false, error: `agent "${cleanId}" already exists — this is create, not edit` };
  const projects = projectsMap();
  const code = String(projectCode || "").trim();
  if (!code || !projects[code])
    return { ok: false, error: `projectCode "${code}" does not resolve in ~/.autobot/projects.json — the registry is the one list, read it rather than guessing` };
  const owner = list().find((a) => a.projectCode === code);
  if (owner) return { ok: false, error: `project "${code}" already has its agent: ${owner.id}. One agent per project — a spawn claims an UNOWNED one` };
  const tpl = template ? getTemplate(template) : null;
  if (template && !tpl) return { ok: false, error: `no template "${template}" in ${TDIR()}` };
  const src = cloneFrom ? get(cloneFrom) : null;
  if (cloneFrom && !src) return { ok: false, error: `no agent "${cloneFrom}" to clone from` };
  const clone = src
    ? {
        corpora: Array.isArray(src.def && src.def.corpora) ? [...src.def.corpora] : undefined,
        hooks: Array.isArray(src.def && src.def.hooks) ? [...src.def.hooks] : undefined,
        chores: Array.isArray(src.def && src.def.chores) ? [...src.def.chores] : undefined,
      }
    : {};
  const rec = save({
    ...(tpl ? { ...tpl.def, permissionMode: tpl.permissionMode } : {}),
    ...Object.fromEntries(Object.entries(clone).filter(([, v]) => v !== undefined)),
    id: cleanId,
    name: String(name || "").trim() || cleanId,
    projectCode: code,
    cwd: String(cwd || "").trim() || projects[code],
  });
  return { ok: true, agent: rec };
}

module.exports = { normalize, list, get, save, remove, resolve, adopt, fromSession, renameProject, idOf, DIR, docs, docPaths, saveDoc, skills, skillSources, saveSkill, createSkill, removeSkill, help, saveHelp, subscriptionsOf, saveSubscriptions, choresOf, boardFor, periodStart, PERIODS, templates, getTemplate, saveTemplate, createTemplate, removeTemplate, createAgent };
