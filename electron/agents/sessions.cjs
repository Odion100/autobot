// The agent session substrate — RFC-002 step 2. Claude sessions live in the browser's
// main process via the Agent SDK (which spawns its bundled native claude binary and
// rides the user's existing Claude Code login — no API key involved). Sessions are
// keyed (projectCode, sessionId) like terminals, outlive any view, and emit the
// RFC-048 event vocabulary (systemview repo, RFCs/RFC-048-the-session-event-vocabulary.md):
//   session.started | assistant.text | assistant.thinking | tool.call | tool.result
//   | file.changed | permission.request | usage | compaction | status | session.ended
// Every event carries the envelope: sessionId, projectCode, cwd, worktree — a
// straight echo of what open() was given. Branch and arrangement are IDE state
// (Odion's line, 2026-08-23): the IDE chose the directory, the IDE labels the feed. Whatever emits activity — this SDK stream today, hooks or
// an agentci adapter tomorrow — speaks these events; the renderer never knows the lane.
const fs = require("fs");
const path = require("path");

const HISTORY_LIMIT = 2000;

// WHICH REPO HOLDS A LANE'S BRANCH — and the answer is not always the session's own folder.
//
// The work here is full-stack and coupled across repos: a SystemView change routinely needs
// autobot's `electron/`, so the branch for that half is cut in autobot while the session's cwd is
// systemview. The lane guard below used to run `git rev-parse` against `s.cwd` and nothing else,
// which made every such lane UNREGISTERABLE — and the refusal it printed named the branch and the
// fix as though the fix were one command away, when no command could satisfy it. A proactive run
// hit exactly that on 2026-10-13: branch cut in autobot, registration refused from a systemview
// session, so the work could not be handed over at all.
//
// The session's own folder is tried FIRST — that is the common case and it costs one spawn. The
// registry's other roots are only consulted when that misses, and the holder is returned rather
// than a boolean so a caller can say WHERE the branch lives instead of only that it exists.
const { buildUpdate } = require("../apps/documentUpdate.cjs");
const documents = require("../markdown/registry.cjs");
const tagGrammar = require("../markdown/tagGrammar.cjs");
const docFires = require("../markdown/fires.cjs");
const docWrite = require("../markdown/write.cjs");
const PROJECTS_FILE = () => path.join(require("os").homedir(), ".autobot", "projects.json");
const { jobRunOf, onRunOpened, onRunClosed } = require("./runSlots.cjs");
function branchIn(dir, branch) {
  if (!dir || !branch) return false;
  try {
    return (
      require("child_process").spawnSync(
        "git", ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
        { cwd: dir, encoding: "utf8", timeout: 4000 },
      ).status === 0
    );
  } catch {
    return false;
  }
}
function repoHolding(branch, cwd) {
  if (!branch) return null;
  if (branchIn(cwd, branch)) return cwd;
  let map = {};
  try {
    map = JSON.parse(fs.readFileSync(PROJECTS_FILE(), "utf8")) || {};
  } catch {
    return null; // no registry readable — the session's own folder was the whole answer
  }
  if (!map || typeof map !== "object" || Array.isArray(map)) return null;
  for (const dir of Object.values(map)) {
    if (typeof dir !== "string" || !dir || dir === cwd) continue;
    if (branchIn(dir, branch)) return dir;
  }
  return null;
}

const sessions = new Map(); // key -> session record

// WHEN HE LAST SAID ANYTHING, ANYWHERE. Stamped in fireHooks at the one moment that can know it (a
// turn beginning with `turnFromHook` false) and read back as the ambient `humanQuietMin`.
//
// 0 MEANS "NOT SINCE THIS SHELL STARTED", and that is reported as unknown rather than as an eternity
// of absence: a shell that just booted has observed no message, which is not the same claim as "he
// has been gone forever" — and a hook asking `{humanQuietMin: {gte: 45}}` must not fire on a fresh
// boot. Same omission rule the compaction distances keep, and for the same reason.
let lastHumanAt = 0;

// THE LAST QUOTA REPORT the API gave anyone — {status, type, resetsAt(sec)} — cached so ambient
// stamping (fireHooks) can say what the account can afford. Absent until a limit event arrives;
// the API only speaks at limit moments, and inventing a number would be worse than saying nothing.
let lastQuota = null;
function noteQuota(m) {
  const q = m && m.quotaLimits;
  if (!q) return;
  lastQuota = { status: q.status || "", type: q.rateLimitType || "", resetsAt: q.resetsAt || 0 };
}

// Sticky across shell restarts: the SDK's session id is enough to resume a
// conversation, so it lives in ~/.autobot/sessions.json (the visible shell-state
// home). open() auto-resumes from here; kill() is the deliberate forget.
const os = require("os");
// RFC-003 §3 — THIS FILE HOLDS RUNS, NOT AGENTS. It was named agents.json before
// an agent was a thing you could define; now that definitions exist (agents/
// definitions.cjs) the old name would have two meanings a week apart. Renamed to
// sessions.json, READ-BOTH / WRITE-NEW for one release so a shell that comes up
// on the old file loses nothing — same migration shape as the project rename.
const STORE = path.join(os.homedir(), ".autobot", "sessions.json");
const STORE_LEGACY = path.join(os.homedir(), ".autobot", "agents.json");
function loadStore() {
  // READ-BOTH means MERGE, not "new else old". Returning the new file the moment
  // it parses orphans every legacy-only key — invisible, not an error, and only
  // survivable by luck (right now both files happen to hold the same 6 runs).
  // New wins per key; legacy fills the gaps until it is empty of anything unique.
  let legacy = {}, current = {};
  try { legacy = JSON.parse(fs.readFileSync(STORE_LEGACY, "utf8")); } catch {}
  try { current = JSON.parse(fs.readFileSync(STORE, "utf8")); } catch {}
  return { ...legacy, ...current };
}
function saveStore(mutate) {
  const store = loadStore();
  mutate(store);
  try { fs.writeFileSync(STORE, JSON.stringify(store, null, 2)); } catch {}
}

const keyOf = (projectCode, sessionId = "agent") => `${projectCode}:${sessionId}`;

// DELETE MEANS GONE — purge every run that belonged to a deleted agent (his rule: a confirmed
// delete leaves nothing behind). Keyed off the run's agentId, which open() stamps on it.
function purgeAgent(id) {
  let n = 0;
  saveStore((store) => {
    for (const key of Object.keys(store)) {
      if (store[key] && store[key].agentId === id) { delete store[key]; n++; }
    }
  });
  return n;
}

// WHAT THE STORE KNOWS PER AGENT — for the profile's delete decision: how many runs a
// definition has, when it last did anything, and the real capability lists its last
// session reported. Live sessions are a separate question (list() answers it).
function agentRuns() {
  const store = loadStore();
  const out = {};
  for (const key of Object.keys(store)) {
    const r = store[key];
    if (!r || !r.agentId) continue;
    const a = out[r.agentId] || (out[r.agentId] = { runs: 0, lastActive: 0, capabilities: null });
    a.runs++;
    if ((r.lastActive || 0) >= a.lastActive) {
      a.lastActive = r.lastActive || 0;
      if (r.capabilities) a.capabilities = r.capabilities;
    }
  }
  return out;
}

// THE TOOL UNIVERSE A HUMAN SELECTS FROM — the honest half of "you just select them". `def.tools`
// is an opt-OUT allowlist (empty/absent = ALL, same rule as skills): the moment it is pinned,
// open() sets allowedTools to EXACTLY def.tools plus the harness tools it appends no matter what
// (worklist, context, discovery, services — line ~474). So two facts shape this list:
//   1. those appended tools RIDE REGARDLESS, so listing them is noise and un-listing one does
//      nothing — they are returned as `always`, shown but not tickable.
//   2. everything ELSE the SDK exposed is selectable, and the selectable set must be the WHOLE
//      non-always universe — because narrowing a pinned def.tools silently drops anything not in
//      it, so a short hand-picked universe would strip systemview/Skill/Workflow on the first
//      exclusion. The ground truth is what the SDK actually reported for a real session
//      (capabilities.tools, frozen at open — RFC-064): this agent's latest, else any agent's, else
//      a built-in floor for a system that has never run one.
const FLOOR_TOOLS = ["Task", "Bash", "Read", "Write", "Edit", "NotebookEdit", "WebFetch", "WebSearch"];
function tools(id) {
  const always = new Set([
    ...worklist.TOOL_NAMES,
    discovery.TOOL_NAME,
    ...services.TOOL_NAMES,
    ...context.TOOL_NAMES,
  ]);
  const runs = agentRuns();
  const capsOf = (r) => (r && r.capabilities && Array.isArray(r.capabilities.tools) ? r.capabilities.tools : null);
  let universe = capsOf(id && runs[id]);
  let source = universe ? "sdk" : null;
  if (!universe) {
    for (const k of Object.keys(runs)) {
      const c = capsOf(runs[k]);
      if (c) { universe = c; source = "peer"; break; }
    }
  }
  if (!universe) { universe = FLOOR_TOOLS; source = "floor"; }
  const selectable = universe.filter((t) => !always.has(t));
  return { selectable, always: [...always], source };
}

const definitions = require("./definitions.cjs");
const hooks = require("./hooks.cjs");
const ledger = require("./ledger.cjs");
const worklist = require("./worklist.cjs");
const nudge = require("./nudge.cjs");
const compaction = require("./compaction.cjs");
const skillSources = require("./skillSources.cjs");
const context = require("./context.cjs");
const discovery = require("./discovery.cjs");
const services = require("./services.cjs");
const systemview = require("./systemview.cjs");

// THE LEVEL-0 STAMP (RFC-055, my half of the context MCP).
//
// The premise it exists for: an agent does not reach for tools it was never told
// exist. Discovery, worklist and context are all merged into every session, but a
// merged tool the model never considers is a tool that is not there.
//
// IT RIDES THE SYSTEM PROMPT, NOT A USER TURN. The obvious implementation — push a
// message into the input queue at open — is wrong twice: it would spend a model
// turn the human did not ask for on EVERY session open, and it would show up in
// his feed as words he did not type. The system prompt costs no turn and is not
// part of the conversation at all.
//
// WHICH ALSO ANSWERS THE RE-STAMP. Compaction rewrites the CONVERSATION; the system
// prompt is not in it, so a stamp placed here survives a boundary by construction
// and there is nothing to re-fire. A re-stamp would have been a user turn arriving
// out of nowhere immediately after a compaction — the worst moment for one.
// PRESENCE RIDES WITH THE STAMP — his call, 2026-09-09: the stamp named the tools but
// nothing said WHERE THE AGENT IS. An agent outside systemview's repo knew nothing of the
// browser, the chat, or that its reply renders as interactive markdown — the original
// Part-A failure, rebuilt. The text is a FILE he edits (~/.autobot/presence.md), read at
// open, so fixing "we forgot to tell them X" is one edit, no rebuild, no code. Known
// imperfection, his words: harness-level for now — an app should eventually inject its own
// presence through its handle, because "in the browser" does not necessarily mean "in
// SystemView". Structure upgrades later; context gets solved now.
const PRESENCE_FILE = path.join(os.homedir(), ".autobot", "presence.md");
function presence() {
  try {
    const t = fs.readFileSync(PRESENCE_FILE, "utf8").trim();
    return t ? t + "\n\n" : "";
  } catch {
    return "";
  }
}

// THE SYSTEM CONTEXT — the one definition EVERY agent gets (his design, the defining-agents
// draft): presence says WHERE you are, this says HOW TO BE — context is retrieved not memorized,
// the store is yours to keep clean, the room rules. Same mold as presence deliberately: one file
// he edits, read at open, injected for every agent, so there are no copies and nothing to drift.
// It rides the same composition as presence, so it re-arrives after compaction the same way.
const SYSTEM_CONTEXT_FILE = path.join(os.homedir(), ".autobot", "system-context.md");
function systemContext() {
  try {
    const t = fs.readFileSync(SYSTEM_CONTEXT_FILE, "utf8").trim();
    return t ? t + "\n\n" : "";
  } catch {
    return "";
  }
}

// STALENESS, ASKED CHEAPLY. A session's system prompt is built from exactly three inputs:
// presence, the system context, and the agent's own definition file. Edit any of them and
// every RUNNING session is wearing an old composition — true, invisible, and until now
// undetectable from the outside. This is the fingerprint that makes it visible.
//
// MTIMES, NOT CONTENT. `list()` is polled by the panel, so this sits on a hot path, and a
// synchronous read-and-hash per call per session is precisely the shape that put the app at
// 154% CPU and jammed the main process on 2026-09-12. Three stat calls answer the only
// question being asked — "has anything it was built from been touched since?" — and a
// touched-but-identical file costing one offered re-init is a trade worth making.
// A cheap stable number over the composed fields only. Not a crypto hash — it just has to CHANGE
// when one of these does and not when anything else in the file does, which is all `staleParts`
// compares. Unreadable definition returns 0, the same as a missing file did before.
//
// AND IT IS MEMOISED ON THE FILE'S MTIME, which is not an optimisation — it is the whole reason
// this is allowed to exist. The comment above says a synchronous read-and-hash per call per session
// is "precisely the shape that put the app at 154% CPU and jammed the main process on 2026-09-12",
// and `list()` is polled by the panel while `staleParts(s)` is called TWICE in the same projection.
// The first version of this function did exactly the forbidden thing; the store's own note
// (`the defs dir: sidecars for churn`) warned about it and I did not read it until the maintenance
// pass an hour later.
//
// So the hot path is one stat, as it was before. The read and the hash happen only when the mtime
// has actually moved — which is the only moment the answer could be different. Keyed per agent, and
// a stat failure falls through to a re-read rather than serving a stale number, because being wrong
// about staleness is the one thing this cannot afford.
// A SKILL'S DESCRIPTION IS COMPOSED, AND NOTHING WAS WATCHING IT.
//
// `COMPOSED_FIELDS` below contains "skills" — but that is the def's LIST OF NAMES, and the stamp
// beside it is `<id>.json`'s mtime. So adding a skill to an agent moved the number, while WRITING
// the skill, or editing the description that actually gets injected, moved nothing at all. Measured
// 2026-10-19: a skill was created and its description rewritten about fifteen times, and no session
// ever reported stale — his words, *"I didn't get any message to update anyone's context about this
// new skill."* He was right to be puzzled; the fingerprint could not see it.
//
// ONE SHARED SCAN, ON A TTL — not a stat per skill per session per poll. The rule this file already
// lives by is that a synchronous read-and-hash per call per session is "precisely the shape that put
// the app at 154% CPU and jammed the main process on 2026-09-12", and `list()` is polled with
// `staleParts(s)` called twice per session per projection. Skill files are GLOBAL, so the scan has
// no business being per-session: one pass over the resolved sources, cached for a second, shared by
// every session that asks. Cost is therefore bounded by the clock rather than by how many rooms are
// open — strictly cheaper than the three stats already here once two sessions exist.
//
// MTIMES, NOT CONTENT, for the same reason as above: a touched-but-identical file costing one
// offered re-init is a trade worth making; a hash of every SKILL.md on every poll is not.
const SKILLS_TTL_MS = 1000;
let SKILLS_SCAN = { at: 0, mtimes: null };
function skillMtimes() {
  const now = Date.now();
  if (SKILLS_SCAN.mtimes && now - SKILLS_SCAN.at < SKILLS_TTL_MS) return SKILLS_SCAN.mtimes;
  const mtimes = new Map();
  try {
    // `cwd` is deliberately absent: a <cwd>-patterned source resolves to nothing without one, and a
    // project-local skill is already covered by the CLAUDE.md stack part of the fingerprint.
    for (const src of skillSources.resolved("")) {
      for (const dir of src.dirs || []) {
        let names = [];
        try { names = fs.readdirSync(dir); } catch { continue; }
        for (const name of names) {
          try {
            const m = fs.statSync(path.join(dir, name, "SKILL.md")).mtimeMs;
            // FIRST SOURCE WINS, matching resolution order — a project skill shadowing a user one
            // must not have both mtimes folded in, or shadowing would read as churn.
            if (!mtimes.has(name)) mtimes.set(name, m);
          } catch { /* not a skill dir */ }
        }
      }
    }
  } catch { /* no sources readable — absent is 0 below, never a crash */ }
  SKILLS_SCAN = { at: now, mtimes };
  return mtimes;
}

// The stamp for ONE agent: only the skills it carries, so another agent's skill churn never asks
// this one to re-initialize. A carried name with no file on disk contributes 0 — which still
// CHANGES the number the moment that file appears, which is the new-skill case.
function skillsStamp(agentId) {
  if (!agentId) return 0;
  let names = [];
  try {
    const rec = definitions.get(agentId);
    const list = rec && rec.def && rec.def.skills;
    names = Array.isArray(list) ? list.map((x) => (typeof x === "string" ? x : (x && x.name) || "")).filter(Boolean) : [];
  } catch { return 0; }
  if (!names.length) return 0;
  const mt = skillMtimes();
  let h = 0;
  for (const n of names.slice().sort()) {
    const shape = `${n}=${mt.get(n) || 0}`;
    for (let i = 0; i < shape.length; i += 1) h = (h * 31 + shape.charCodeAt(i)) | 0;
  }
  return h;
}

const COMPOSED_FIELDS = [
  "prompt", "skills", "tools", "disallowedTools",
  "mcpServers", "model", "effort", "thinking", "maxTurns", "background", "memory",
  // `verbosity` composes into the system prompt through `stamped`, so it belongs here or changing it
  // moves no fingerprint, offers no re-init, and reads as a setting that does nothing.
  "verbosity",
];
const STAMP_CACHE = new Map(); // agentId -> { mtime, stamp }
function composedStamp(agentId) {
  try {
    const file = path.join(definitions.DIR, `${agentId}.json`);
    let mtime = 0;
    try { mtime = fs.statSync(file).mtimeMs; } catch { return 0; } // no file is no composition
    const hit = STAMP_CACHE.get(agentId);
    if (hit && hit.mtime === mtime) return hit.stamp;
    const rec = definitions.get(agentId);
    const def = (rec && rec.def) || {};
    const shape = COMPOSED_FIELDS.map((k) => `${k}=${JSON.stringify(def[k] === undefined ? null : def[k])}`).join("|");
    let h = 0;
    for (let i = 0; i < shape.length; i += 1) h = (h * 31 + shape.charCodeAt(i)) | 0;
    STAMP_CACHE.set(agentId, { mtime, stamp: h });
    return h;
  } catch {
    return 0;
  }
}

// WHEN THIS SHELL BOOTED — a composition part like any file's mtime, because the shell's own code
// IS part of what a session runs on: its watcher, its doors, its delivery wiring all live in this
// process. A session that outlived the process it opened under is wired to a dead one — measured
// 2026-10-25: a session from before a shell restart wrote a registration leaf with Bash and no row
// landed, because its watcher belonged to the old shell; nothing offered a refresh because nothing
// counted the shell as a thing that changes. His: "I can refresh your session on the agent page
// only when it pops up" — this is what makes it pop up.
const SHELL_BOOT = Date.now();

function compositionOf(agentId, cwd) {
  const t = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  // KEYED BY THE NAME A HUMAN READS, not an anonymous list. "presence, the system context or this
  // doc changed" is three guesses in a trench coat; naming the file that actually moved is the
  // difference between a notice and information, and the data was already here to say it.
  const parts = {
    Presence: t(PRESENCE_FILE),
    "System context": t(SYSTEM_CONTEXT_FILE),
    "The shell": SHELL_BOOT,
  };
  // THE AGENT DOC, FINGERPRINTED BY WHAT IS ACTUALLY COMPOSED — not by the file's mtime.
  //
  // His objection, 2026-10-12: *"we know that this shit is requiring a re-init. It doesn't require
  // a re-init… not everything in there is immediate context and you don't have to aim at the
  // entire document."* Correct. This used to be `t(<id>.json)`, so ANY write to the definition
  // moved the stamp and every live session reported stale — saving a chore line asked him to
  // re-initialize a session for a field that never enters a system prompt.
  //
  // THE DEFINITION IS A MIX, and the split is what reaches the SDK at open:
  //   COMPOSED  prompt (the doc), skills (their descriptions are injected), tools /
  //             disallowedTools, mcpServers, model, effort, maxTurns, background, memory
  //   NOT       chores   — read on demand, only when the `chores` verb is called
  //             hooks    — fire at runtime, and the carry list is read per fire (see carriesOf)
  //             subscriptions — delivered at their moment, and they live in a sidecar anyway
  //             name / description — surfaces, never the prompt
  //
  // So the whitelist below IS the claim "this is what a re-init would change", and a field added
  // to the definition is NOT stale-making until somebody puts it here on purpose. That is the
  // right default: a false "up to date" is one bad paragraph, while crying stale at every write
  // teaches him to ignore the notice, which costs the real ones too.
  if (agentId) parts["Agent doc"] = composedStamp(agentId);
  // NAMED SEPARATELY FROM THE AGENT DOC, deliberately. The panel says WHICH input moved, and
  // "Skills" versus "Agent doc" is the difference between "a procedure you carry was rewritten" and
  // "your own definition changed" — two different things to go and look at.
  if (agentId) parts.Skills = skillsStamp(agentId);
  // AND THE CLAUDE.md STACK — his catch. It is composed into a session at open exactly like the
  // rest, by Claude Code rather than by us, which is precisely why it was missed: the fingerprint
  // only knew the files THIS file writes. An edit to CLAUDE.md would have left the page saying
  // "up to date" over an agent still wearing the old one. The stack is asked of definitions, the
  // one place that knows what it is, so adding a file to it never needs a second edit here.
  try {
    for (const d of Object.values(definitions.docPaths({ cwd }))) parts[d.label] = t(d.path);
  } catch {}
  return parts;
}

// WHICH inputs moved since this session opened — [] when nothing did. The comparison is per-key
// so a session that opened before a key existed (an agent adopted mid-life, a CLAUDE.md created
// later) reads as changed for that key alone rather than as wholesale staleness.
function staleParts(s) {
  const now = compositionOf(s.agentId, s.cwd);
  const was = s.composition || {};
  return Object.keys(now).filter((k) => (was[k] || 0) !== now[k]);
}

const STAMP =
  "SHARED MEMORY. This harness carries context across sessions and agents:\n" +
  `- \`${context.TOOL_NAMES[1]}\` — search what has already been learned (conventions, corrections, ` +
  "project facts, prior lessons) BEFORE deriving or guessing. An empty answer means nothing matches; proceed.\n" +
  `- \`${context.TOOL_NAMES[0]}\` — write one small note the moment you learn something a future ` +
  "session would otherwise rediscover: a correction from the user, a convention, a gotcha, what a command really does.\n" +
  `- \`${worklist.TOOL_NAME}\` — your plan for multi-step work; send the whole list every time.\n` +
  `- \`${worklist.TOOL_READ_NAME}\` — read that plan back. It is harness state, so it survives a ` +
  "compaction the conversation does not: after one, this is where you left off.\n" +
  `- \`${worklist.TOOL_BOARD_NAME}\` — the whiteboard beside that list: freeform markdown for the ` +
  "conversation's working state, rendered live for the user. Whole board each call; empty wipes.\n" +
  `- \`${discovery.TOOL_NAME}\` — find a tool by describing what you need, instead of assuming none exists.`;

// WHAT AN AGENT PAYS EVERY TURN. The store's numbers answer "is this note earning its place";
// these layers are never retrieved, so frequency means nothing for them and SIZE is the whole
// story. Presence, the system context, the agent's own doc and the CLAUDE.md stack are composed
// into the system prompt at open and charged on every single turn for the life of the session —
// which makes a paragraph nobody needed the most expensive kind of writing in the system.
//
// Tokens are ESTIMATED at ~4 chars each, and reported as an estimate. The exact count is a
// tokenizer call per layer per agent on a surface that gets polled; the decision this informs
// ("is this doc too long?") does not change between 1,180 and 1,240.
function weights(agentId, cwd) {
  const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
  const layers = [
    { key: "presence", label: "Presence", scope: "every agent", path: PRESENCE_FILE },
    { key: "system-context", label: "System context", scope: "every agent", path: SYSTEM_CONTEXT_FILE },
  ];
  // MEASURE WHAT IS INJECTED, NOT THE FILE THAT HOLDS IT. The definition's json carries tools,
  // mcp servers, placement and gating — none of which reach the model. Only `def.prompt` does.
  // Sizing the file made the agent doc look like the heaviest layer in the system, which is the
  // one number here most likely to make someone delete good writing.
  let docBytes = 0;
  if (agentId) {
    try { docBytes = Buffer.byteLength(String((definitions.resolve(agentId)?.def || {}).prompt || ""), "utf8"); } catch {}
    layers.push({ key: "agent-doc", label: "Agent doc", scope: "this agent", path: null, bytes: docBytes });
  }
  try {
    for (const [key, d] of Object.entries(definitions.docPaths({ cwd })))
      layers.push({ key, label: d.label, scope: "this placement", path: d.path });
  } catch {}
  const rows = layers.map((l) => {
    const bytes = l.bytes != null ? l.bytes : sizeOf(l.path);
    return { ...l, bytes, tokens: Math.round(bytes / 4), missing: !bytes };
  });
  // The stamp is composed in code rather than read from a file, so it has no path — but it is
  // paid exactly like the rest and hiding it would understate the total.
  rows.push({ key: "stamp", label: "Shared-memory stamp", scope: "every agent", path: null, bytes: STAMP.length, tokens: Math.round(STAMP.length / 4), missing: false });
  return { rows, totalTokens: rows.reduce((a, r) => a + r.tokens, 0) };
}

// The definition's SDK half → query options. Only tool access, skills and MCP are
// forwarded as-is; `prompt` becomes systemPrompt (the assignment IS the system
// prompt), and undefined fields are omitted entirely rather than sent as
// undefined, which the SDK would treat as "set to nothing" for some of them.
// RFC-013 test seams — the identity mapping and wrapping for the two prompt-side moments,
// extracted so the boundaries are provable without a live model.
// `ctx` — { fired, event } — is what makes a content hook's `when` and `rate` mean anything at
// these three moments: the condition needs the moment's own payload to match on, and the cadence
// needs the session's fire map. Optional at every one of them, because the three test seams below
// are called without a session and must keep behaving exactly as they did.
function startInjection(def = {}, ctx = {}) {
  try {
    const t = context.injectedFor({ projectCode: def.projectCode, slot: def.id }, "session-start", ctx);
    return t ? t + "\n\n" : "";
  } catch { return ""; }
}
function postCompactionInjection(identity = {}, ctx = {}) {
  try {
    const t = context.injectedFor(identity, "post-compaction", ctx);
    if (!t) return null;
    return { type: "user", message: { role: "user", content: [{ type: "text", text: t }] }, parent_tool_use_id: null, session_id: "" };
  } catch { return null; }
}

// HOW MUCH THE AGENT SAYS — `def.verbosity`, his ask 2026-12-17: *"I need to be able to tweak how
// verbose you guys are to see if I can get the right setting."*
//
// NAMED LEVELS, NOT A NUMBER. A slider from 1 to 10 reads like a control and reaches the model as
// nothing it can act on; each level here is a sentence the model can actually follow. And an UNSET
// verbosity injects NOTHING, so every agent defined before this existed is unchanged — the absence
// is the old behaviour rather than a silent default somebody has to discover.
const VERBOSITY = {
  terse:
    "LENGTH: answer in as few words as carry the answer. No preamble, no restating the question, no " +
    "recap of what you just did, no closing summary. A sentence is a complete reply. Where a table or " +
    "a list is the answer, give that alone.",
  brief:
    "LENGTH: lead with the answer, then at most a short paragraph of why. Cut preamble and closing " +
    "summaries. Detail is owed when it changes what they would do, and not otherwise.",
  full:
    "LENGTH: explain your reasoning and what you measured. Long is fine where the content earns it; " +
    "padding is not.",
};
const verbosityClause = (def = {}) => {
  const v = String(def.verbosity || "").trim().toLowerCase();
  return VERBOSITY[v] ? `\n\n${VERBOSITY[v]}\n` : "";
};

function sdkOptionsOf(def = {}, ctx = {}) {
  const o = {};
  // A CUSTOM systemPrompt REPLACES the preset — and per the SDK, `append` has no
  // effect once systemPrompt is a string. So the stamp is composed differently in
  // each case rather than set once: appended to the agent's own assignment when it
  // has one, appended to the claude_code preset when it does not. Either way it is
  // present, and neither way costs a turn.
  // RFC-013 — the session-start shelf rides the same composition as presence: not part of the
  // conversation, costs no turn, and survives compaction by construction. Read at open — a fresh
  // mark reaches the NEXT session, which is what "session-start" means.
  const stamped = presence() + systemContext() + verbosityClause(def) + startInjection(def, ctx) + STAMP;
  o.systemPrompt = def.prompt
    ? `${def.prompt}\n\n${stamped}`
    : { type: "preset", preset: "claude_code", append: stamped };
  // A definition that PINS `tools` would otherwise drop the worklist without
  // saying so — the agent keeps working and quietly stops being able to plan.
  // The worklist is harness state, so it is always appended, never negotiable.
  if (def.tools?.length)
    o.allowedTools = [...def.tools, ...worklist.TOOL_NAMES, discovery.TOOL_NAME, ...services.TOOL_NAMES, ...context.TOOL_NAMES];
  if (def.disallowedTools?.length) o.disallowedTools = def.disallowedTools;
  // The thinking BUDGET is a start option; the DISPLAY is not (the SDK only has a live setter for
  // it), so the display is applied right after `system/init` — see the init handler.
  if (def.thinking && def.thinking.budget != null) o.thinking = { type: "enabled", budgetTokens: Number(def.thinking.budget) };
  // PER-AGENT SKILL CARRY (his design — the profile's toggle writes def.skills). The SDK's own
  // context filter: a listed set enables exactly those; absent/empty forwards nothing, which is
  // the SDK's "no override" = all discovered — the same back-compat the UI promises. This line
  // was MISSING while the comment above claimed skills were forwarded — the toggle would have
  // been a control writing a field nothing read.
  if (Array.isArray(def.skills) && def.skills.length) o.skills = def.skills;
  // FORWARDED NOW — the "real server to wire" arrived (SystemLynx's MCP workbench,
  // the first SystemLynx service exposing tools over MCP). The shape mismatch this
  // comment warned about is the whole job: a definition stores an ARRAY of specs
  // because that is a list a human edits and orders; query options want a RECORD
  // keyed by name. Mapping here keeps the definition human-shaped and the SDK call
  // correct, instead of making one of them wear the other's shape.
  //
  // A spec is { name, ...connection } — whatever the SDK's own server config takes
  // (type/url for http, command/args for stdio). We do not interpret the connection
  // half: unknown transports are the SDK's business, and inventing validation here
  // would mean a new transport needs a change in this file to be usable.
  if (Array.isArray(def.mcpServers) && def.mcpServers.length) {
    const record = {};
    def.mcpServers.forEach((spec, i) => {
      if (!spec || typeof spec !== "object") return;
      const { name, ...connection } = spec;
      // A nameless spec is still a spec — key it positionally rather than dropping
      // it silently, which is the failure this comment existed to prevent.
      const key = String(name || `mcp-${i}`);
      if (Object.keys(connection).length) record[key] = connection;
    });
    if (Object.keys(record).length) o.mcpServers = record;
  }
  if (def.maxTurns) o.maxTurns = def.maxTurns;
  // NO HIDDEN MEMORY (gaps/AGENTS_LOAD_HIDDEN_CONTEXT_THE_SYSTEM_CANNOT_SEE — G-17). The SDK's
  // auto-memory writes a per-project note store at ~/.claude/projects/<slug>/memory/ and injects
  // its MEMORY.md index into EVERY session's prompt, unasked, labelled "user's auto-memory" — an
  // always-loaded layer this system has no door onto, cannot curate, and cannot correct. It once
  // beat presence's own commit rule and won, because the hidden copy loads first and loads always,
  // so an agent asked leave to commit that its visible documents had already granted. His ruling:
  // "everything is supposed to be visible — that's hidden context and it's a violation." The
  // CONTEXT STACK is the memory here (presence, the system context, agent docs, skills, the store,
  // the corpora, subscriptions, hooks); this turns the competing invisible one OFF for every
  // session the shell opens. `settings` is the highest-priority user layer (sdk.d.ts: "flag
  // settings"), so it wins over any settings.json, and auto-dream (background consolidation of that
  // store) goes off with it. Note it does NOT touch settingSources, so CLAUDE.md still loads.
  o.settings = { ...(o.settings || {}), autoMemoryEnabled: false, autoDreamEnabled: false };
  return o;
}

// The model's REAL context window — the rule App.jsx learned the hard way (the
// 200k-era guess pegged red at 457k of real context on a 1M-window model).
// Shipped on session.started AND usage so consumers never mirror this regex:
// d2 already reads contextWindow, and App.jsx now prefers the shipped number.
const contextWindowOf = (model) =>
  model ? (/haiku|-3-|sonnet-4-5|opus-4-5/.test(model) ? 200000 : 1000000) : undefined;

// WHERE IN ITS WINDOW A SESSION IS, 0..1 — ONE HOME FOR ONE FORMULA (RFC-100). Every delivery writes
// `p` into the hold ledger and the gauge reads it back, so the boundary, the nudge and the collection
// must all mean the same thing by it; slice 1 derived it inline at one site and slice 2 needs it at
// two more, which is the moment a second copy would start drifting.
//
// `null`, NEVER 0, when either field is missing. Slice 3 has to tell "delivered at an unknown
// position" from "delivered at the start of the window", and a zero standing in for an absence makes
// a hold look maximally stale forever.
const windowPosOf = (s) => {
  const win = contextWindowOf(s && s.model);
  return win && s && s.lastCtxSnapshot ? Math.max(0, Math.min(1, s.lastCtxSnapshot / win)) : null;
};

// Streaming input for the SDK: an async iterable we can push user turns into forever.
function inputQueue() {
  const buffered = [];
  let wake = null;
  let done = false;
  return {
    // `tag` and `meta` are optional and only membership delivery uses them today — see
    // `mergePending`. Every other caller pushes a bare message and is unaffected.
    push(msg, tag = null, meta = null) { buffered.push({ msg, tag, meta }); if (wake) { wake(); wake = null; } },
    // MERGE RATHER THAN INTERRUPT AGAIN. A message still sitting in `buffered` has NOT been
    // yielded, so the session was never going to read it as its own turn — it would only have
    // arrived as N copies of being interrupted. Rewriting it in place therefore loses nothing.
    //
    // Safe by construction, not by luck: this is synchronous and `buffered.shift()` is the only
    // way out, so if the entry is still in the array it cannot be mid-consumption. That is why
    // the merge lives HERE, inside the closure that owns the array, instead of in the caller —
    // from outside, `s.input` exposes no way to see what is pending, and anything that tried
    // would be guessing at a race.
    mergePending(tag, rewrite) {
      if (!tag) return false;
      const entry = buffered.find((b) => b.tag === tag);
      if (!entry) return false;
      const next = rewrite(entry.meta);
      if (typeof next === "string" && entry.msg?.message?.content?.[0]) {
        entry.msg.message.content[0].text = next;
      }
      return true;
    },
    end() { done = true; if (wake) { wake(); wake = null; } },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (buffered.length) yield buffered.shift().msg;
        if (done) return;
        await new Promise((r) => { wake = r; });
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// THE TURN BOUNDARY — RFC-012.
//
// The SDK announces the real yield: `m.type === "result"` is the agent handing the turn back, not
// an inference from activity going quiet. So the boundary is OBSERVED, and the debounce below is a
// safety net on a signal we actually have rather than the mechanism itself.
//
// What it nets: `result` lands, and a turn the human had already queued has not been announced yet
// — flushing into that gap would put the pointer back beside his message, which is the exact
// failure this RFC exists to end. Any in-turn activity cancels the flush, so the timer only has to
// cover the race between the yield and the next turn being seen. 1.5s covers it with room, and the
// seam stays under what reads as a pause in the UI.
//
// AND IT IS CHEAP TO BE WRONG. A persisting hook (`until:`) comes back next turn, so a missed
// boundary costs one turn instead of the procedure — which is what lets the value be conservative
// at all. Without persistence the timing would have to be exact, because a miss would be permanent.
const TURN_SETTLE_MS = 1500;

// A turn is in flight while any of these are arriving. `usage` is not here on purpose: the
// mid-turn snapshot and the end-of-turn receipt share the kind, so treating it as activity would
// make the session's own ruler tick cancel the flush it just armed.
const TURN_ACTIVITY = new Set([
  "user.prompt",
  "assistant.text",
  "assistant.thinking",
  "tool.call",
  "tool.result",
  "permission.request",
]);

// Hand the pointer over. THE WRAPPER IS THE POINT: it rides the same path a cross-session message
// does — the pump recognises it and the feed draws a row instead of pretending the human typed it.
function deliverHook(s, h, event) {
  // THE POINTER IS BUILT ONCE AND KEPT, because the receipt needs the same words the agent got.
  // It used to be built inline here and discarded: the feed could say a hook fired and never what
  // it said, and `HOOKWRAP` strips the text out of the transcript on purpose (so the mechanism
  // cannot draw as the human typing) — which left the pointer visible to nobody at all. Hidden
  // from the transcript and available on the row is the behaviour; this is the half that was
  // missing.
  //
  // THE IDENTITY RIDES IN, because a content hook's `do` names a note in a SCOPE and whether this
  // agent may be met by it is a fact about the agent, not about the event. A skill pointer ignores
  // it entirely.
  let pointer = "";
  try { pointer = hooks.pointerText(h, event, { slot: s.agentId, projectCode: s.projectCode }); } catch {}
  // NOTHING TO HAND OVER IS NOT A DELIVERY. A content hook whose target was deleted renders to
  // nothing, and pushing an empty user message would start a turn that says nothing, write a
  // receipt for a delivery that did not happen, and spend the hook's cadence on it — the
  // recordFired at the foot of this function is exactly that spend.
  if (!String(pointer || "").trim()) return;
  try {
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text: pointer }] },
      parent_tool_use_id: null,
      session_id: "",
    });
  } catch {}
  // NOBODY SENT THIS ONE. The pointer now on the queue will start a turn, and the harness knows —
  // without asking the agent — that a hook and not the human started it. Marked here, at the only
  // place a hook enters the conversation, and committed when that turn actually begins.
  s.nextTurnFromHook = true;
  // THE RECEIPT, AND IT IS WRITTEN AT DELIVERY, NOT AT MATCH. A pointer held for the turn boundary
  // has not reached anyone yet; a receipt at match time would put a row in the feed for something
  // that had not happened, and for a hook whose session ends first, never would.
  // AND A JOB'S VERDICT RIDES WITH IT. Without this a job that fired and was REFUSED for a missing
  // input drew the identical row to one that ran — the row reporting the pointer rather than what
  // happened, which is a surface testifying instead of reading state. `given` is the fact; `missing`
  // is why not; `with` is what it was handed; `runId` is the record it opened.
  emit(s, {
    kind: "hook.fired",
    name: h.name,
    on: event.kind,
    to: h.do,
    hookKind: h.kind,
    note: h.note || "",
    text: pointer,
    when: h.when && Object.keys(h.when).length ? h.when : null,
    rate: h.rate || h.guard || "",
    ...(h.job
      ? {
          job: h.job,
          given: h.given === true,
          inputs: h.with && Object.keys(h.with).length ? h.with : null,
          missing: Array.isArray(h.missing) && h.missing.length ? h.missing : null,
          runId: h.runId || "",
        }
      : {}),
  });
  logLife(s, `hook fired: ${h.name} on ${event.kind} -> ${h.do || "(no target)"}`);
  // THE RATE'S CLOCK STARTS AT DELIVERY, not at match — same reason the receipt is written here.
  // A pointer that matched, was held for the turn boundary and then dropped has not spent the
  // agent's once-a-day; recording at match time would silently eat cadences nobody received.
  try { hooks.recordFired(h, { agentId: s.agentId, projectCode: s.projectCode }); } catch {}
}

function flushTurnEndHooks(s) {
  s.turnEndTimer = null;
  if (s.turnActive) return;        // something started again — a pause is not an ending
  if (s.toolsInFlight > 0) return; // work is still outstanding, whatever the message stream said
  // A COMPACTION HELD FOR THIS BOUNDARY GOES FIRST, ahead of the deliveries and the hooks. It is the
  // most urgent thing the session can be handed, and anything pushed before it would be swallowed by
  // the compaction it triggers. Pushed here the queue is idle, so it dequeues into a turn instead of
  // being removed — which is the whole difference between this and pushing mid-turn (fireCompaction).
  if (s.compactionCtl && s.compactionCtl.pendingPush) pushCompact(s);
  // HELD DELIVERIES GO FIRST — ambient document updates that arrived while a turn was running
  // (the wake fix: a push mid-turn lands in the CLI's queue, which is HIS). The CLI is idle at
  // this boundary, so each push starts its own turn, which is the whole point of holding them.
  const dels = s.pendingDeliveries;
  if (dels && dels.size) {
    const heldDels = [...dels.entries()];
    dels.clear();
    for (const [tag, m] of heldDels) { try { pushDelivery(s, tag, m); } catch {} }
  }
  // THE FIRE'S CARRIER. ROWS LATCHED BY THE SNAPSHOT SCAN RE-DELIVER HERE, AND THIS IS NOT WHAT HE
  // DECIDED — it is what the input queue permits. His landing, stated twice and never in question,
  // is that A FIRE INTERRUPTS: "fires interrupt BY DESIGN, mid-conversation included — the dials
  // own the cadence, never politeness." This comment used to quote him as "we wait for you to
  // stop", which is the opposite of his ruling and is how the drift stayed invisible for a day
  // while he watched a bar cross Δ and nothing arrived.
  //
  // IT WAITS BECAUSE PUSHING MID-TURN LOSES THE FIRE, not because waiting is right: a push onto a
  // busy session's queue is DISCARDED, not deferred — fireCompaction below carries the measurement
  // off his own BUApp transcript (enqueued 11:36:12.729, removed 11:36:15.099, never dequeued).
  // So moving this call, or dropping the toolsInFlight guard, makes the fire vanish on exactly the
  // busy sessions it most needs to reach. The gap is open as G-162 and the channel it names is the
  // tool stream — the one path that already reaches an agent mid-turn.
  try { flushFiredHolds(s); } catch { /* the fire never blocks the boundary */ }
  try { flushAcquaintance(s); } catch { /* the debt never blocks the boundary */ }
  const pend = s.pendingHooks;
  if (!pend || !pend.size) return;
  const held = [...pend.values()];
  pend.clear();
  for (const { hook, event } of held) deliverHook(s, hook, event);
}

function armFlush(s) {
  if (s.turnEndTimer) clearTimeout(s.turnEndTimer);
  s.turnEndTimer = setTimeout(() => flushTurnEndHooks(s), TURN_SETTLE_MS);
  if (s.turnEndTimer.unref) s.turnEndTimer.unref();
}

// IDLE — THE TURN ENDED AND NOBODY CAME BACK (his ask). End-of-turn and idle are different
// moments and the difference is the human: a turn ending means he has just been answered and may
// be typing, while idle means he left. Work that should never compete with him — doc maintenance,
// an audit, anything long — belongs here and nowhere else.
//
// It reuses the boundary RFC-012 already observes rather than inventing a second detector, and it
// is cancelled by the same TURN_ACTIVITY set, so a session that is doing anything at all is not
// idle. Emitted ONCE per quiet stretch: a hook's own guard decides the cadence, and an event that
// repeated every N minutes would make `cooldown:` meaningless by drowning it.
// THE HARNESS REPORTS; THE HOOK JUDGES (his call, and it deleted a design). The first version of
// this picked five minutes and emitted once — a threshold of mine, in code, which is a setting
// competing with configuration that already exists. A hook carries `when` and `guard`: ask for
// `{quietMin: {gte: 15}}` and you have named your own duration; add `cooldown:` and you have named
// how often it may repeat. So there is nothing here to configure, and no rungs file, no setting —
// quiet simply TICKS and reports its total, and every question about "how long" and "how often" is
// answered where it was always answerable.
//
// The one number left is RESOLUTION, not policy: a minute is the granularity `quietMin` is
// measured in, the same way ctxPct is a whole percent.
//
// AND IT NEVER REACHES THE FEED. This goes through fireHooks, not emit — a session that sits quiet
// for a week must not write ten thousand rows about its own silence into anyone's log. Hooks are
// the only consumer of a tick, so hooks are the only thing it is handed to.
// THE INTERVAL IS HIS HOOKS', TOO (his last cut). A minute was still a number I picked: if the
// only idle hook in play asks for `{quietMin: {gte: 15}}`, waking fourteen times to learn it is
// not fifteen yet is work nobody ordered. So the wake comes from the THRESHOLDS THEMSELVES —
// the smallest one any carried idle hook declared — and a wake does not count or accumulate
// anything, it asks one question: has the last activity passed that threshold. Nothing is
// tracked between wakes, because the clock already knows.
let IDLE_TICK_OVERRIDE = 0;
function __setIdleTick(ms) { IDLE_TICK_OVERRIDE = Number(ms) || 0; } // tests only

// WHICH HOOKS THIS SESSION CARRIES, READ NOW RATHER THAN AT BIRTH.
//
// His objection, 2026-10-12, and it is about the design and not a bug hunt: *"sometimes it's like
// if I enable this hook, you tell me I got to refresh the context. That makes no sense because
// hooks aren't a part of your context. They just jump into your chat out of nowhere. What the fuck
// does that have to do with you resetting your session to enable the hook?"*
//
// Nothing, is the answer. The carry list was COPIED onto the session record when the session was
// built and every fire read that copy, so ticking a hook on the profile wrote to disk and a
// running session never looked again. Restarting "worked" only because it rebuilt the snapshot —
// a session reset to pick up a list that was never part of the session's context in the first
// place. tests/hooks.js already describes this shape from the other side: the switches moved, the
// agent behaved enabled, and the truth on disk was empty.
//
// So it is read per call. The cost is one small JSON read of one definition file, on an event that
// already walks the hook index; the definition store is a handful of files and `list()` next door
// deliberately does not cache for the same reason. THE SNAPSHOT REMAINS THE FALLBACK: if the
// definition cannot be read at this instant, a session must keep firing the hooks it had rather
// than silently carrying none — losing a pointer is the failure this whole file is written against.
function carriesOf(s) {
  if (!s) return [];
  let base;
  try {
    const defs = require("./definitions.cjs");
    const id = s.agentId || null;
    const rec = id ? defs.get(id) || defs.resolve(id) : null;
    const live = rec && rec.def && Array.isArray(rec.def.hooks) ? rec.def.hooks.map(String) : null;
    base = (live || s.carriesHooks || []).slice();
  } catch {
    base = (s.carriesHooks || []).slice();
  }
  // RUN-ARMED HOOKS (the Stellar-mode plan, d-run-armed-hooks): a hook a skill/job declares in
  // its front matter is CARRIED FOR THE LIFE OF ITS RUN — armed by the run being open, dead with
  // it, no list mutated anywhere. Computed per fire exactly like the def's own list above, so a
  // run closing disarms as immediately as a def edit lands. This is what makes "put this item on
  // the worklist" the whole instruction: entering the mode does its own arming.
  try {
    const worklist = require("./worklist.cjs");
    const runConfig = require("./runConfig.cjs");
    for (const r of worklist.openRunsFor(s.worklistOwner) || []) {
      const armed = runConfig.configFor(r.source, { agent: worklist.placeOf(s.worklistOwner) }).hooks || [];
      for (const h of armed) if (!base.includes(h)) base.push(h);
    }
  } catch {}
  return base;
}

function idleWakeMs(s) {
  const mins = [];
  // THE NUDGE IS A LISTENER IN ITS OWN RIGHT, so it sets a floor even when the session carries no
  // idle hook at all. Without this, `idleWakeMs` returns 0 for an agent with nothing armed, no
  // timer runs, and a nudge delivered "on idle" is dead code that tests green — the exact failure
  // shape of a verb with no door.
  try {
    const cfg = nudgeSettingsFor(s); // per-agent cadence — the floor follows this agent's own idleMin
    if (cfg.on && cfg.giveUpAfter) mins.push(Math.max(1, cfg.idleMin));
  } catch {}
  const carries = carriesOf(s);
  if (!carries.length) return mins.length ? Math.min(...mins) * 60000 : 0;
  try {
    for (const h of hooks.list()) {
      if (h.enabled === false) continue;
      if (!carries.includes(h.name)) continue;
      // A HOOK HELD FOR THE QUIET IS A LISTENER WHATEVER EVENT IT WATCHES. `deliver: "idle"` on a
      // `document.changed` hook needs this clock running or its pointer waits for a quiet nobody
      // is measuring — the same dead-verb shape the nudge floor above exists to prevent.
      const waits = hooks.deliverAt(h) === "idle";
      if (h.on !== "idle" && !waits) continue;
      const q = (h.when || {}).quietMin || {};
      const n = Number(q.gte != null ? q.gte : q.gt);
      // a hook that names no duration wants any quiet at all, so it sets the floor
      mins.push(n > 0 ? n : 1);
    }
  } catch { return 0; }
  return mins.length ? Math.min(...mins) * 60000 : 0; // 0 = nobody listens, so no clock runs
}

// DERIVED, NOT COUNTED (his catch). The first version did `idleMin += 1` per tick, which trusts
// every tick to have fired on time — and background timers are throttled in Electron while a
// sleeping laptop stops them dead, so a three-hour nap would have reported two minutes. The tick's
// only job is to give hooks a chance to be ASKED; the answer comes from the clock.
//
// AND IT IS NOT ARMED AT ALL unless something is listening — an agent carrying no idle hook pays
// nothing, no timer and no wakeups, which is the honest answer to "isn't this inefficient": the
// cost exists only where somebody asked for the signal, at the rate they asked for it.
function armIdle(s) {
  if (s.idleTimer) clearInterval(s.idleTimer);
  s.idleTimer = null;
  s.quietSince = Date.now();
  const every = IDLE_TICK_OVERRIDE || idleWakeMs(s);
  if (!every) return; // nobody listens — no clock runs
  s.idleTimer = setInterval(() => {
    if (s.turnActive || s.toolsInFlight > 0) return; // busy after all — not quiet
    // ONE QUESTION, ASKED OF THE CLOCK: how long since he last did anything. No accumulator, so a
    // throttled or slept timer cannot make this lie.
    const quietMin = Math.floor((Date.now() - (s.quietSince || Date.now())) / 60000);
    if (quietMin < 1) return;
    try { fireHooks(s, { kind: "idle", quietMin }); } catch {}
    // AND THE DEFERRED POINTERS GO NOW, because this is the moment they were waiting for. After
    // fireHooks, so a `deliver: "idle"` hook on the `idle` event itself is handed over in the same
    // tick it matched rather than the next one.
    try { flushIdleHooks(s); } catch {}
    try { maybeNudge(s, quietMin); } catch {}
  }, every);
  if (s.idleTimer.unref) s.idleTimer.unref();
}

// WHAT WAS HELD FOR THE QUIET, handed over now. Drained before delivering so a pointer whose own
// turn starts mid-flush cannot be handed over twice, and cleared on the way out either way — a
// pointer that failed to deliver is not re-tried forever, which would make one bad hook permanent.
function flushIdleHooks(s) {
  if (!s.idleHooks || !s.idleHooks.size) return 0;
  const held = [...s.idleHooks.values()];
  s.idleHooks.clear();
  for (const { hook, event } of held) {
    try { deliverHook(s, hook, event); } catch {}
  }
  return held.length;
}

// Called from the pump the moment the SDK yields. The counter is what makes "at most once per
// turn" meanable for a persisting hook — hooks.guardAllows compares it, and without it the phrase
// would quietly mean "no limit at all".
function armTurnEnd(s) {
  s.turnActive = false;
  s.turnSeq = (s.turnSeq || 0) + 1;
  armFlush(s);
  armIdle(s);
}

// HOOKS FIRE FROM emit(), AND THAT IS THE WHOLE DESIGN, NOT A SHORTCUT. Hook points are the
// events the system already announces — we do not invent injection sites, because a private
// injection call bolted into a handler buys one hook and no visibility, where an emitted event
// buys a hook AND a row in the feed. Putting the call here means every moment this harness
// announces is hookable the day it is announced, and a future moment (a browser event, a webhook)
// becomes hookable by being emitted, with nothing to wire.
//
// It also puts a predicate on the hottest path in the process, which is the thing that went wrong
// on 2026-09-12 — so the cheap exits are the point: streaming deltas never even reach the index,
// and the index itself is a Map keyed by event name that only rebuilds when the hooks directory's
// mtime moves. With nothing wired this is one lookup on an empty Map.
function fireHooks(s, event) {
  // A token at a time is not a moment. Deltas are the highest-frequency events in the system and
  // nothing meaningful can key off half a sentence — the settled event carries the same text.
  if ((event.kind === "assistant.text" || event.kind === "assistant.thinking") && event.done !== true) return;
  // THE TURN IS ALIVE AGAIN. Anything a working session emits cancels a flush that was armed on a
  // boundary that turned out not to be one — including the pointer's own turn, so a delivered hook
  // can never be flushed on top of itself.
  if (TURN_ACTIVITY.has(event.kind)) {
    // A TURN IS STARTING — the one moment `turnActive` goes false -> true. Whatever the queue was
    // holding is now the turn in flight, and the holder is reset so a pointer that is never
    // followed by a turn cannot colour the next one the human starts.
    if (!s.turnActive) {
      s.turnFromHook = s.nextTurnFromHook === true;
      s.nextTurnFromHook = false;
      // THE HUMAN'S CLOCK, AND IT IS THE ONLY MOMENT THAT KNOWS. A turn starting with
      // `turnFromHook` false is a turn HE started — every mechanism that pushes onto a session's
      // input (a hook pointer, a nudge, a document delivery, the compaction valve) sets
      // `nextTurnFromHook` first, precisely so the harness can tell "nobody sent this one" from a
      // real message. So the discriminator already existed; this is the stamp it was missing.
      //
      // MODULE-LEVEL, NOT PER-SESSION, because the question is "is he at the keyboard" and that is
      // not a fact about any one session. A session he has not touched in three hours may be one he
      // parked deliberately while talking to another agent — `quietMin` on that session says
      // nothing about whether he is here. One clock across every session is the only thing that
      // answers it.
      if (!s.turnFromHook) lastHumanAt = Date.now();
    }
    s.turnActive = true;
    if (s.turnEndTimer) { clearTimeout(s.turnEndTimer); s.turnEndTimer = null; }
    // and the quiet stretch is over — the next yield starts a fresh one from now
    if (s.idleTimer) { clearInterval(s.idleTimer); s.idleTimer = null; }
    s.quietSince = 0;
  }
  // CLEARING IS READ FROM THE RUN RECORD, NOT FROM THE AGENT. `run.finished` is emitted by the
  // harness when a write leaves every item done (worklist.allDone on the persisted list) — there is
  // no flag an agent can set, and an agent that wipes its worklist has not cleared anything.
  if (event.kind === "run.finished" && event.source) s.runsDone.set(String(event.source), Date.now());
  // AUTO-COMPACTION re-evaluates on every fill reading. `usage` is emitted per assistant message and
  // again at the yield, so the release valve sees the climb, not only the turn's ending.
  if (event.kind === "usage" && typeof event.pct === "number") { try { maybeCompact(s, event.pct); } catch {} }
  // AMBIENT FIELDS (his design, hooks.AMBIENT is the declaration): every event carries what the
  // world can afford alongside what happened, so a `when` can say {"ctxPct":{"lte":40}} on any
  // kind. Stamped on a copy — the emitted event that feeds/history see stays exactly what
  // happened. Absent means unknown: the quota trio exists only after the API reported a limit.
  const win = contextWindowOf(s.model);
  // `quietMin` IS AMBIENT TOO, so "only while I am free" is sayable on ANY event rather than only
  // on `idle`. His ask: *"could we make idle one of the query values in when… say document change,
  // and also when idle, so even if the document changed while you work it wouldn't interrupt you."*
  //
  // AND IT IS A FILTER, WHICH IS THE HALF WORTH KNOWING. A `when` decides whether this fire counts,
  // so `{quietMin: {gte: 10}}` on a busy session DROPS the match — it does not hold it. That is a
  // legitimate thing to want (his words: *"if you missed the event, that was okay"*) and it is not
  // the same thing as waiting: holding a pointer until the quiet arrives is `deliver: "idle"`.
  //
  // DERIVED FROM THE CLOCK, never an accumulator, the same rule `armIdle` states: a throttled or
  // slept timer must not be able to make this lie. Zero while a turn is in flight, because quiet
  // during work is not quiet. Never CLOBBERS an event that carries its own — `idle` computes the
  // same number from the same field, and an ambient stamp overwriting an event's own fact would be
  // the surface testifying over the thing that happened.
  const quiet =
    s.turnActive || s.toolsInFlight > 0 || !s.quietSince
      ? 0
      : Math.floor((Date.now() - s.quietSince) / 60000);
  // HIS PRESENCE, AND HOW MUCH WORK IS RUNNING WITHOUT HIM — the pair, because neither one means
  // anything alone. His design, 2026-12-14: work-manager should wake when he walks away WHILE agents
  // are still working, and what it does on waking is ARM its supervision hooks and stay up managing
  // — *"he wakes up and then he arms his hooks that makes him watch the work. And then he's up from
  // then on."* The hooks are off while he is here because he can see an abandoned run himself.
  //
  // FIELDS, NOT AN EVENT, because absence has no edge: nothing happens at the moment he stops, so
  // there is nothing to fire on. The idle tick is already the heartbeat that notices. Pair these
  // with `rate: "once-per-rise"` and the arming happens once per absence and re-arms when he comes
  // back, which is the edge family doing exactly what it was built for.
  //
  // `agentsWorking` COUNTS EVERY SESSION BUT THIS ONE'S OWN TURN HONESTLY — a session is working if
  // it has a turn in flight or tools outstanding, which is the same pair `armIdle` and
  // `flushTurnEndHooks` both read. Counted live rather than tracked, so nothing can drift.
  const humanQuiet = lastHumanAt ? Math.floor((Date.now() - lastHumanAt) / 60000) : null;
  let working = 0;
  for (const other of sessions.values()) if (other.turnActive || other.toolsInFlight > 0) working += 1;

  // WHAT RUN THIS SESSION IS WORKING UNDER — RFC-102 §1, and it is the whole of that slice's new
  // machinery: with it the reminder is one hook, no poll and no second surface.
  //
  // READ OFF DISK AT FIRE TIME, never from an in-memory slot. `worklist.cjs` records the measured
  // reason in its own header: `get` once rendered the open run from a single `currentRun` field that
  // the next sourced write overwrote, so a session running a second procedure lost the first. The
  // disk is the state; this is a read of it.
  //
  // ABSENT, NOT EMPTY, WHEN THERE IS NONE — which is the claim's own wording and the reason the
  // spread is conditional. `{openRun: {exists: false}}` has to be answerable, and an empty string
  // would make it answer the wrong way.
  //
  // DECLARED-ABANDONED RUNS DO NOT COUNT, and `liveRunsFor` carries that filter with the measurement
  // behind it: one real session held fifteen open sourced runs of which fourteen were abandoned. The
  // reminder this feeds is about work NOTHING is holding, so counting finished business as holding
  // it would have inverted the signal this field exists to give.
  //
  // THE COUNT RIDES BESIDE IT because naming one of several is a PICK, and a surface that picks
  // silently is the thing this system keeps finding. `openRun` is the newest; `openRunCount` says
  // whether that was a choice.
  // ONE EXPRESSION, ONE ADDRESS — `worklist.ambientRunFields`, which carries the three decisions this
  // comment block describes and is the SAME function the spec door calls. It was inline here and
  // hand-copied there, so the proof asserted a copy: the stamp could have been made unconditional and
  // every assertion would have stayed green (the blind pass's finding 3).
  const ambient = worklist.ambientRunFields(s.worklistOwner);

  const ev = {
    ...event,
    ...(event.quietMin == null ? { quietMin: quiet } : {}),
    ...(humanQuiet == null ? {} : { humanQuietMin: humanQuiet }),
    agentsWorking: working,
    ...ambient,
    ...(win && s.lastCtxSnapshot ? { ctxPct: Math.round((s.lastCtxSnapshot / win) * 100) } : {}),
    ...(lastQuota
      ? {
          quotaStatus: lastQuota.status,
          quotaType: lastQuota.type,
          ...(lastQuota.resetsAt ? { quotaResetsInMin: Math.max(0, Math.round((lastQuota.resetsAt * 1000 - Date.now()) / 60000)) } : {}),
        }
      : {}),
  };
  let hits = [];
  try {
    hits = hooks.fire(ev, {
      agentId: s.agentId,
      projectCode: s.projectCode,
      // THE SESSION, so a `job:` hook can open its run at match time instead of asking the agent to
      // open it. A run is joined to its continuation by (source, session) — without the key, fire()
      // would either mint a run against nobody or leave the job to the agent's first worklist write.
      // The lane that built the fire path refused to guess this rather than risk an orphan record.
      session: s.worklistOwner,
      // `every-agent` is conservative by default (see hooks.inScope): an agent carries a shared
      // hook the way it carries a skill, so nothing acquires one it never opted into.
      carries: carriesOf(s),
      fired: s.hooksFired,
      // what a persisting hook is measured against, and which turn this is
      cleared: s.runsDone,
      turn: s.turnSeq || 0,
    });
  } catch {}
  for (const h of hits) {
    // WHERE THE POINTER GOES DEPENDS ON WHAT KIND OF MOMENT THIS IS (hooks.deliverAt). An in-turn
    // hook — one watching a tool call — is handed over now, because its whole value is proximity
    // to the action. A session-level pointer is HELD for the yield: pushing it now would put it on
    // the input queue beside the request the human just made, where it competes with the thing he
    // asked for and loses.
    // HELD FOR THE QUIET, not for the turn's edge. `turn-end` waits for a boundary, and a boundary
    // inside an hour of work is still an interruption — so this is the third moment: always tell
    // me, just not now. Keyed by name like the turn-end holder, so a hook matching repeatedly
    // while the session works hands over ONE pointer carrying the freshest match.
    //
    // THE IDLE TICK IS WHAT FLUSHES IT, and `idleWakeMs` counts these hooks as listeners for
    // exactly that reason: an agent carrying one but no `on: idle` hook would otherwise run no
    // clock, and the pointer would wait for a quiet nobody is measuring.
    if (hooks.deliverAt(h) === "idle") {
      s.idleHooks.set(h.name, { hook: h, event });
      continue;
    }
    if (hooks.deliverAt(h) === "turn-end") {
      // Keyed by name, so a hook that matched three events inside one turn is ONE pointer. The
      // newest match wins the payload — for a threshold hook that is the freshest reading, which
      // is the whole second half of the argument: a `pct` measured at the start of a heavy turn is
      // stale by 15–20 points before anyone acts on it.
      s.pendingHooks.set(h.name, { hook: h, event });
      // A MOMENT THAT ARRIVES AT AN IDLE SESSION HAS NO TURN TO WAIT FOR. `session.started`, a
      // cross-session message, a page event fanned out by emitAmbient — none of them are inside a
      // turn, and without this the pointer would sit in the queue until the human happened to say
      // something, which for an unattended agent is never. The same timer, so a turn that starts
      // inside the window still wins and the pointer waits for its ending instead.
      if (!s.turnActive && !s.turnEndTimer) armFlush(s);
      continue;
    }
    deliverHook(s, h, event);
  }
}

// ================================================================================================
// WHAT A SOURCED WRITE SAYS BACK ABOUT ITS OWN SOURCE — the only place the three prefixes are ever
// EXPLAINED to an agent, so it is a named function with the registries handed in rather than the
// inline closure no test could reach.
//
// A LANE SAYS SO POSITIVELY: registering is the whole act now — cut a branch, write a list against
// it — so the one call that does it has to confirm it did, or the agent cannot tell a registered
// lane from a plain sourced run. The branch is verified at the write (which throws otherwise), so
// this is a statement and not a check.
//
// AN UNKNOWN skill/job NAME IS A MILD REMINDER (his design): either a typo pointing a record at
// nothing, or a namespace made up on purpose, and only the agent knows which.
//
// AN UNKNOWN PREFIX WAS THE SILENT CASE, and it is the one that cost nine items. `assignment:
// run-the-proofs` passed this door with no word at all on 29 Oct and sat there: no row in the strip
// and never nudged — so four of its thirteen items closed and nine went quiet with nothing anywhere
// saying so. Still not an error, because a scratch list IS legitimate; what it owes is a sentence
// saying what the write just bought.
//
// AND THE SENTENCE IS DERIVED NOW, NOT TYPED — because the typed version became false the moment a
// fourth kind of run existed. `correction:` joined the chaser's sources, the strip's filter and the
// work-retention window on 2026-11-09, and this door went on telling agents that anything outside
// skill/job/lane "draws no row and is never nudged". Measured the same day: a correction assigned
// by the manager, drawing its own tab and actively being chased, was reported as unheld to the
// agent working it — which is the exact failure this note exists to prevent, inverted. An agent
// that believes it would re-file work the system is already holding.
//
// `sources` is the list HE controls in the band's settings, so "is this chased" is read from the
// switch rather than claimed beside it: turn `correction:` off and this sentence changes with it.
function sourceNote(src, { skills = [], jobs = [], sources = [] } = {}) {
  const s = String(src || "");
  if (!s) return "";
  if (/^lane:/.test(s))
    return `registered as a lane on ${s.slice(5)} — it has a row in his strip now, and it stands there until he clears it.`;
  // CHASED IS A FACT ABOUT HIS SETTINGS, read the same way the chaser reads it (literal prefix
  // match, nudge.cjs sourceCounts) rather than re-implemented.
  const chased = (Array.isArray(sources) ? sources : []).some((p) => p && s.startsWith(String(p)));
  const m = /^(skill|job):(.+)$/.exec(s);
  if (!m) {
    const { KINDS, OWN_PREFIXES, kindOf } = require("./runKinds.cjs");
    // A KIND THIS SYSTEM READS gets a positive line even when nothing above knows its name — which
    // is the whole point of deriving: a kind added to the registry is told it is held on the day it
    // is added, rather than on the day somebody remembers to edit this sentence.
    const k = kindOf(s);
    if (k) {
      // THE SUFFIX IS THE THING NAMED — a job id, a skill name, a branch, or for a kind an
      // agent cannot source itself, WHO SENT IT. That last one is the only fact the source carries
      // that the items do not, so it is said rather than dropped into a generic sentence.
      const named = s.slice(k.prefix.length).trim();
      const who = !k.own && named ? ` sent by ${named}` : named ? ` (${named})` : "";
      return (
        `${k.label.replace(/s$/, "")} run${who} — it has a row in the ${k.label} tab and ` +
        `${chased ? "is chased like a job or a skill" : `is NOT chased, because ${k.label} are switched off in his worklist settings`}. ` +
        `It closes the way every run closes: every item done, or abandoned with an account attached.`
      );
    }
    // AND THE LIST IN THE REFUSAL IS DERIVED TOO, so it cannot name three prefixes on a day there
    // are five. Only the ones an agent may source its OWN run with are offered.
    return (
      `note: "${s}" is not a prefix this system reads (${KINDS.map((x) => x.prefix).join(" ")}), so this run ` +
      `draws no row in his strip${chased ? "" : " and is never nudged"}. Fine for a scratch list; if it is work ` +
      `anybody should be held to, write it again under one of ${OWN_PREFIXES.join(" ")}.`
    );
  }
  if (m[1] === "skill") {
    const known = skills.some((sk) => sk && sk.name === m[2]);
    return known ? "" : `note: no skill named "${m[2]}" exists — fine if this is a namespace of your own.`;
  }
  const known = jobs.some((j) => j && (j.id === m[2] || j.name === m[2]));
  return known ? "" : `note: no job "${m[2]}" exists — fine if this is a namespace of your own.`;
}

// ================================================================================================
// AUTO-COMPACTION — the release valve. Policy (thresholds, the decision) is compaction.cjs; the
// clock and the `/compact` push are the session's, the same split nudge.cjs keeps.
// ================================================================================================

// IS THE MAINTENANCE PASS DONE? Agnostic: find the hook THIS agent carries on the `usage` event,
// read what it points at (`do`), and ask whether that run finished since fill crossed soft. No
// usage hook carried → nothing is bound → the gate is open, because the pass is a courtesy of the
// soft path, never a block. Repoint the hook and the gate follows it; this never names a skill.
function passGateFor(s) {
  let src = "";
  try {
    const carries = carriesOf(s);
    // THE HOOK MAY NOW BE ON EITHER MOMENT, and that is the point of this run: `usage` is the old
    // binding (it matches on fill and is therefore readable at the wrong instant — see the hold emit
    // below), `compaction.hold` is the new one, which can only match WHILE the hold is live. Both are
    // accepted so repointing a hook is a hook edit and never a code change, and `compaction.hold` is
    // preferred when an agent carries both — the more specific moment wins.
    const carried = hooks.list().filter((x) => hooks.inScope(x, { carries }));
    const h = carried.find((x) => x.on === "compaction.hold") || carried.find((x) => x.on === "usage");
    src = h ? String(h.do || "").trim() : "";
  } catch { src = ""; }
  const doneAt = s.runsDone.get(src) || 0;
  const softAt = s.compactionCtl.softAt;
  // IS A RUN WITH THIS SOURCE OPEN RIGHT NOW — the fact the gate never had, and the only thing that
  // can tell "halfway through the pass" from "never asked". Read off the run records, not off the
  // agent: an agent that says it is working on the pass has asserted nothing a surface can check.
  let open = false;
  try {
    if (src) open = (worklist.openRunsFor(s.worklistOwner) || []).some((r) => String(r.source || "") === src);
  } catch { open = false; }
  return {
    ready: compaction.passReady({ src, doneAt, softAt }),
    state: compaction.passState({ src, doneAt, softAt, open }),
  };
}

// The old name, kept because the tests and the bridge both dial it and it is still the question most
// callers are asking. The gate's WORD is passGateFor().
function passReadyFor(s) {
  return passGateFor(s).ready;
}

function compactionPending(s) {
  const c = s.compactionCtl.countdown;
  if (!c) return null;
  return { secondsLeft: Math.max(0, Math.ceil((c.endsAt - Date.now()) / 1000)), hard: !!c.hard, cancellable: !c.hard };
}

function clearCountdown(s) {
  const ctl = s.compactionCtl;
  if (ctl.timer) { clearInterval(ctl.timer); ctl.timer = null; }
  ctl.countdown = null;
}

// THE PUSH ITSELF — a bare /compact user message, the same push send() makes for a typed one, minus
// the injection composition that would prepend text to a slash command. Only ever called at a moment
// the session can actually take it (see fireCompaction).
//
// `firedAt` IS STAMPED HERE AND NOWHERE ELSE, because it means "a /compact is on the queue". Stamped
// at the DECISION instead, it held the valve for 120s over a push that was never made — the window
// then read "compacting…" about a compaction that did not exist.
function pushCompact(s) {
  const ctl = s.compactionCtl;
  ctl.pendingPush = false;
  ctl.firedAt = Date.now();
  try {
    s.input.push({ type: "user", message: { role: "user", content: [{ type: "text", text: "/compact" }] }, parent_tool_use_id: null, session_id: "" });
  } catch {}
  emit(s, { kind: "compaction.fired", trigger: "auto" });
  logLife(s, "compaction fired — /compact pushed to the input queue");
  armPushWatchdog(s);
}

// THE BACKSTOP HAS TO BE A TIMER, BECAUSE WHAT IT GUARDS AGAINST IS A SESSION GOING QUIET.
// `evaluate()`'s IN_FLIGHT_MS check is only ever reached from `maybeCompact`, and `maybeCompact`
// only runs on a `usage` reading. A push that is swallowed starts no turn — so there is no reading,
// so the check written for exactly this case can never execute. The comment at `compaction.after`
// calls that check "a backstop for a push that never arrives"; it was a backstop that could only
// run when the push DID arrive.
//
// MEASURED 2026-12-15, systemview-test's own log: fired 20:19:50.357, held "compacting" at
// 20:19:51.404 — and then not one line for TWENTY-TWO AND A HALF HOURS, until he came home to a
// session sitting at 67% with the chip still reading "compacting" and compacted it by hand. The
// valve had latched and nothing in the process could unlatch it.
//
// So: one-shot timer per push. If `compaction.after` has not cleared `firedAt` by the deadline the
// push was swallowed — retry it while the session is idle (twice, so a genuinely broken queue cannot
// spin), then stand down and leave the valve ARMABLE rather than latched. `unref` so a pending
// watchdog never holds the process open.
// The watchdog's own deadline. Defaults to evaluate's IN_FLIGHT_MS — the same number, because they
// are the same judgement about how long a push may be outstanding — but separately overridable so
// the smoke test can prove it in under a second. It is deliberately NOT an override of IN_FLIGHT_MS
// itself: that one is evaluate's, and shortening it makes every in-flight assertion in the suite go
// stale mid-run (measured — it broke claim 1 the first time I tried it).
const watchdogMs = () => Number(process.env.AUTOBOT_COMPACTION_WATCHDOG_MS) || compaction.IN_FLIGHT_MS;

function armPushWatchdog(s) {
  const ctl = s.compactionCtl;
  if (!ctl) return;
  if (ctl.watchdog) clearTimeout(ctl.watchdog);
  ctl.watchdog = setTimeout(() => {
    ctl.watchdog = null;
    if (!ctl.firedAt) return; // compaction.after already cleared it — the push landed, nothing owed
    ctl.firedAt = 0;
    ctl.pendingPush = false;
    ctl.pushTries = (ctl.pushTries || 0) + 1;
    if (ctl.pushTries <= 2 && !s.turnActive && !(s.toolsInFlight > 0)) {
      logLife(s, `compaction push went unanswered — retrying (${ctl.pushTries}/2)`);
      pushCompact(s);
      return;
    }
    logLife(s, "compaction push went unanswered — valve re-armed, no further retry");
    try { emit(s, { kind: "compaction.pending", ...compactionPending(s) }); } catch {}
  }, watchdogMs());
  if (ctl.watchdog && ctl.watchdog.unref) ctl.watchdog.unref();
}

function fireCompaction(s) {
  const ctl = s.compactionCtl;
  clearCountdown(s);
  ctl.snoozeUntil = 0;
  ctl.softAt = 0;

  // A PUSH ONTO A BUSY SESSION'S QUEUE IS DISCARDED, NOT DEFERRED — and the comment that used to sit
  // here said the opposite: *"it rides the input queue, so pushed mid-turn it compacts at the yield
  // rather than interrupting the turn."* Measured false.
  //
  // 2026-12-14, BUApp, from his own transcript: the valve armed at 77%, fired at 11:36:12.728, the
  // `/compact` was enqueued as a `queued_command` at 11:36:12.729 — and REMOVED at 11:36:15.099,
  // 2.4 seconds later, without ever being dequeued into a turn. BUApp was mid-turn grinding through
  // a maintenance pass. He sat watching a session at 77% that had already "fired", gave up, and
  // pressed /compact himself. The same queue delivered a hook pointer fine 48 seconds later at a
  // boundary — `enqueue → dequeue → user turn`. Busy is the whole difference.
  //
  // THE MACHINERY FOR THIS ALREADY EXISTED AND THE VALVE WAS THE ONE THING NOT USING IT. Document
  // deliveries hold on exactly this condition (`s.pendingDeliveries`, flushed by flushTurnEndHooks
  // at the RFC-012 settled boundary) for exactly this reason. One mechanism, one lesson, and the
  // compaction push was pushing blind past it.
  if (s.turnActive || s.toolsInFlight > 0) {
    ctl.pendingPush = true;
    ctl.firedAt = Date.now(); // outstanding either way — this is what stops the valve re-arming in a storm
    logLife(s, "compaction due — /compact HELD for the turn boundary (session is mid-turn)");
    return;
  }
  pushCompact(s);
}

// THE VALVE WRITES ITS OWN RECORD, because the chip is the only other witness and it lives in a
// window nobody is watching at 3am. Every emit here is a transition the renderer draws and the disk
// forgot: twice the question "did it ever arm?" had no answer but his eyes. Transitions only — a
// per-second line would drown the log the breadcrumbs are for.
function startCountdown(s, hard, pct) {
  const ctl = s.compactionCtl;
  clearCountdown(s);
  const secs = compactionSettingsFor(s).countdownSec;
  ctl.heldFor = "";
  ctl.countdown = { hard: !!hard, endsAt: Date.now() + secs * 1000 };
  emit(s, { kind: "compaction.pending", ...compactionPending(s) });
  logLife(s, `compaction armed: ${hard ? "hard, cannot be stopped" : "soft"} at ${pct == null ? "?" : pct}% · ${secs}s`);
  ctl.timer = setInterval(() => {
    const p = compactionPending(s);
    if (!p) { clearCountdown(s); return; }
    if (p.secondsLeft <= 0) { fireCompaction(s); return; }
    emit(s, { kind: "compaction.pending", ...p });
  }, 1000);
  if (ctl.timer && ctl.timer.unref) ctl.timer.unref();
}

// PER-AGENT COMPACTION SETTINGS (his ask 2026-12-12): the definition's partial `compaction`
// override on the global file. Resolved per reading, so a def edit lands at the next usage tick —
// no re-init, no restart.
function compactionSettingsFor(s) {
  let override = null;
  try { override = ((definitions.get(s.agentId) || {}).def || {}).compaction || null; } catch {}
  return compaction.resolveFor(override);
}

// PER-AGENT NUDGE CADENCE (his ask 2026-12-12) — the same resolution compaction gets: the def's
// partial `nudge` object over the global file, per reading, so a def edit lands at the next tick.
// definitions.cjs whitelists the cadence fields only; authority and retention stay global.
function nudgeSettingsFor(s) {
  let override = null;
  try { override = ((definitions.get(s.agentId) || {}).def || {}).nudge || null; } catch {}
  return nudge.resolveFor(override);
}

// AUTO-COMPACTION STATE ON THE USAGE EVENT (his ask 2026-12-12; reduced to ONE concept the same
// night, his correction: "near auto compact MEANS points to auto compact" — so there is no
// boolean beside the distance, because they were the same fact twice and the boolean was the
// vague copy). DISTANCES only: a hook's when-clause owns its own arithmetic —
// {"pctToAutoCompact":{"lte":5}} = within 5 points of the soft line, {"lte":0} = at/past it —
// and the distance recomputes off whatever the thresholds currently resolve to (per-agent
// override or global), so no hook ever carries a copy of a setting. OMITTED, not null, when
// auto-compaction is off or pct is unknown: the matcher's Number(null) is 0, so a null distance
// would satisfy any lte and fire hooks on a dead state — a missing field goes NaN and matches
// nothing, which is the truthful answer.
function autoCompactionFields(pct, cst) {
  const f = {
    // OFF IS A STATE, AND IT IS NOT DERIVABLE FROM THE MISSING DISTANCE. The paragraph above refuses
    // a boolean BESIDE the distance, and that still holds — `nearAutoCompact` was the same fact
    // twice. This is a different fact: when auto-compaction is off the distances are omitted, and
    // they are ALSO omitted when pct is simply unknown, so a reader of the omission cannot tell
    // "nothing to report" from "this will never fire". The window drew nothing for both.
    //
    // MEASURED 2026-12-14, and it cost five hours: `~/.autobot/compaction.json` was written with
    // `on: false` at 01:29:56 and EVERY agent resolved off except work-manager, whose own override
    // carries `on: true` — so one session kept compacting and the fleet silently stopped. BUApp sat
    // at 72% while the line above his input said nothing at all, because nothing is exactly what the
    // window had to say. He had to ask. A surface that cannot say "off" is a surface that lies by
    // omission, and this is the field that lets it say so.
    autoCompactOn: !!cst.on,
    autoCompactSoftPct: cst.softPct,
    autoCompactHardPct: cst.hardPct,
    // RIDES WITH THE THRESHOLDS, for the same reason they do: the window must never carry a copy of
    // a setting, and "how early does the notice show" is a setting like any other. It was a literal
    // in the window until he asked to control it.
    autoCompactNoticeFromPct: cst.noticeFromPct,
  };
  if (pct != null && cst.on) {
    f.pctToAutoCompact = cst.softPct - pct; // points left before the soft line; 0 or negative = at/past it
    f.pctToForcedCompact = cst.hardPct - pct; // same for the valve
  }
  return f;
}

// Called on every `usage` reading (fireHooks). Tracks the soft-crossing base for the gate, asks
// compaction.evaluate() what to do, and acts — the only writer of the countdown.
function maybeCompact(s, pct) {
  const ctl = s.compactionCtl;
  const settings = compactionSettingsFor(s);
  const gate = passGateFor(s);
  if (pct != null && pct >= settings.softPct) { if (!ctl.softAt) ctl.softAt = Date.now(); }
  else { ctl.softAt = 0; ctl.snoozeUntil = 0; ctl.heldFor = ""; }
  const verdict = compaction.evaluate({
    pct, now: Date.now(), settings,
    countdown: ctl.countdown, snoozeUntil: ctl.snoozeUntil,
    passReady: gate.ready, passState: gate.state,
    // THE FIELD THAT WAS WRITTEN AND NEVER READ (G-81). Without it every reading between the push
    // and the yield re-armed the valve on the same crossing — 40 double-fires out of 168, in storms.
    firedAt: ctl.firedAt, pendingPush: !!ctl.pendingPush,
  });
  if (verdict.kind === "start-soft") startCountdown(s, false, pct);
  else if (verdict.kind === "start-hard") startCountdown(s, true, pct);
  else if (verdict.kind === "clear" && ctl.countdown) {
    clearCountdown(s);
    emit(s, { kind: "compaction.cancelled", reason: verdict.reason });
    logLife(s, `compaction cleared: ${verdict.reason}`);
  }
  // THE HOLD IS THE STATE THAT LOOKS LIKE A BUG AND IS NOT — over soft, nothing counting down,
  // because the maintenance pass has not closed since the crossing or a stop is still snoozed.
  // Logged ONCE per reason while it holds (the reading repeats every usage event), and cleared when
  // fill drops back under soft, so a re-crossing says so again.
  // `compacting` is a hold like any other and is logged the same once-per-reason way — but it is the
  // one hold that is GOOD NEWS, so the line says what it is waiting for rather than what is wrong.
  else if (verdict.kind === "hold") {
    // THE LOG IS ONCE PER REASON. THE EMIT IS EVERY READING. Those are two different readers and this
    // split is the whole fix: `logLife` is a narration of what CHANGED, so repeating it would be
    // noise — but `compaction.hold` is a STATE, and a hook can only meet a state that is still being
    // asserted when it looks.
    //
    // HOLDING FOR THE PASS AND ASKING FOR THE PASS ARE NOW ONE ACT. His directive 2026-12-14: *"if
    // that showing context maintenance is needed, then that event should be able to be fired… they
    // should be getting the event."* Before this, the hold held here and a SEPARATE hook on `usage`
    // did the asking, and the two shared no condition — which deadlocked: `3-per-rise` is rate family
    // `edge`, `rateAllows` lets through `count < n`, and `fire()` re-arms only on the FALLING edge.
    // So the hook spent its three fires on three consecutive readings of one crossing, the pass never
    // closed, the gate held, fill never fell, nothing re-armed, and the gate waited forever for a pass
    // nothing could ask for. Only the hard valve broke it.
    //
    // Emitting every reading moves the rate decision onto the HOOK, where `cooldown:` is a clock and
    // can never be starved by its own effect. The window pays nothing for the repetition: feedRows
    // folds `compaction.hold` into state (`s.holdReason`) and pushes no row, so re-asserting the same
    // reason is idempotent there.
    const changed = ctl.heldFor !== verdict.reason;
    ctl.heldFor = verdict.reason;
    if (changed) logLife(s, `compaction held at ${pct}%: ${verdict.reason}`);
    // AND IT IS EMITTED, NOT ONLY LOGGED — his ask 2026-12-14: "I need to see the context information
    // in the UI… so I know what's happening in real life." A hold was a log line and nothing else, so
    // a session sitting at its line waiting on a maintenance pass looked identical in the window to
    // one with plenty of room. The window could not have drawn it: the state did not leave the host.
    //
    // The thresholds ride `usage` already (autoCompactionFields), so this event carries only what
    // usage cannot: WHY it is holding, and at what reading. A surface reads state; this is the state.
    emit(s, { kind: "compaction.hold", reason: verdict.reason, pct, softPct: settings.softPct, hardPct: settings.hardPct });
  }
  // AND THE HOLD HAS TO BE ABLE TO END. Without this the window would latch on the last hold forever:
  // every other verdict means the hold is over, and saying so is the same honesty as saying it began.
  else if (verdict.kind !== "hold" && ctl.heldFor) {
    ctl.heldFor = "";
    emit(s, { kind: "compaction.hold", reason: "", pct, softPct: settings.softPct, hardPct: settings.hardPct });
  }
}

// STOP — pressable by the human and callable by the agent through the bridge. Refused on a hard
// countdown: the valve is the valve. A stop defers by the snooze window toward the hard line; while
// snoozed the soft path holds, but evaluate()'s hard check ignores snooze, so reaching the ceiling
// still fires. `by` is who pressed, so the window can say "the agent held its own compaction".
function stopCountdown(s, by = "you") {
  const ctl = s.compactionCtl;
  if (!ctl.countdown) return { ok: false, error: "nothing is counting down" };
  if (ctl.countdown.hard) return { ok: false, error: "the hard ceiling cannot be stopped — this is the release valve" };
  clearCountdown(s);
  const snoozeSec = compactionSettingsFor(s).snoozeSec;
  ctl.snoozeUntil = snoozeSec > 0 ? Date.now() + snoozeSec * 1000 : 0;
  emit(s, { kind: "compaction.cancelled", by, snoozedSec: snoozeSec });
  logLife(s, `compaction stopped by ${by} — snoozed ${snoozeSec}s toward the hard line`);
  return { ok: true, snoozedSec: snoozeSec };
}

function stopCompaction(key, by = "you") {
  const s = get(key);
  if (!s) return { ok: false, error: "no such session" };
  return stopCountdown(s, by);
}

// What the bridge hands a freshly-opened window so it can draw a countdown already in flight.
function compactionState(key) {
  const s = get(key);
  if (!s) return { ok: false, error: "no such session" };
  return { ok: true, pending: compactionPending(s), settings: compactionSettingsFor(s) };
}

// WHICH TOOL SPAWNS A SUBAGENT. The SDK has called it both things across versions, and a name this
// list misses is a subagent whose clock never starts — so it matches loosely rather than exactly.
const SPAWNS_SUBAGENT = (name) => /^(agent|task)$/i.test(String(name || ""));

/**
 * KEEP EACH SUBAGENT'S LIVENESS, off the events that already flow through `emit`.
 *
 * Three facts, and each comes from a different shape of event:
 *   · IT EXISTS and WHAT IT IS FOR — the Agent/Task tool CALL. Its `id` is the `parent` every event
 *     from inside that subagent will carry, and its prompt is the only description there will ever
 *     be of what it was asked to do.
 *   · IT IS ALIVE — any event stamped with `parent`. That is the clock, and it is the only honest
 *     one: a subagent emits when it does something, and the gaps are thinking.
 *   · IT IS FINISHED — the tool RESULT whose id is that same spawning call. Never inferred from the
 *     events going quiet, because quiet is exactly the state this map exists to measure.
 */
function noteSubagent(s, event) {
  if (!s.subagents) s.subagents = new Map();
  const at = Number(event.ts) || Date.now();
  // THE CLOCK COMES FIRST, because one event is routinely two facts about two different subagents.
  // A depth-2 spawn — a `general-purpose` subagent carries the Agent tool, so it spawns its own —
  // arrives as a call that REGISTERS the grandchild and, by carrying `parent`, is also the only
  // sign of life its parent emits while it waits. Running the clock inside the fall-through branch
  // made those two mutually exclusive: the spawn and the end both returned early, so a parent whose
  // children were its only recent events read silent for as long as they ran, and got nudged for it.
  if (event.parent) {
    const u = s.subagents.get(event.parent) || { parent: event.parent, brief: "", ended: false };
    if (!u.ended) s.subagents.set(event.parent, { ...u, lastTs: at });
  }
  // THE SPAWN. Recorded with the prompt, so the nudge can name which subagent it means — an id
  // alone is visible without being legible. `spawnedBy` is who spawned it: empty at depth 1, and
  // the parent's spawning call deeper down, which is what the cascade below walks.
  if (event.kind === "tool.call" && SPAWNS_SUBAGENT(event.name) && event.id) {
    const brief = String((event.input && (event.input.prompt || event.input.description)) || "").trim();
    const prev = s.subagents.get(event.id) || {};
    s.subagents.set(event.id, { ...prev, parent: event.id, spawnedBy: event.parent || prev.spawnedBy || "", brief: brief.split("\n").find(Boolean) || "", spawnedAt: at, lastTs: prev.lastTs || 0, ended: false });
    return;
  }
  // THE END. A result for the spawning call is the subagent's own ending, and it is the ONLY thing
  // that sets `ended` here — see the doc comment above.
  //
  // IT DOES NOT MATTER WHOSE STREAM THE RESULT ARRIVED IN, and requiring `!event.parent` was G-16.
  // The register branch has never checked `parent`, so a grandchild registers like any other
  // subagent; the end branch did, so nothing could ever set its flag and `pickSubagentNudge` —
  // whose filter is `if (u.ended) return false` — chased it every cooldown for the life of the
  // session, with no task id to stop and the live registry answering "No task found". Eighteen
  // firings over two hours in BUApp on 2026-11-13, every one of them billing a full turn.
  //
  // `s.subagents.has(event.id)` is the guard `!event.parent` was standing in for, and it is the
  // better one: a subagent's INTERNAL tool result carries its own call id, which was never
  // registered, so it cannot collide with a spawning call's.
  if (event.kind === "tool.result" && event.id && s.subagents.has(event.id)) {
    const u = s.subagents.get(event.id);
    s.subagents.set(event.id, { ...u, ended: true, endedAt: at, ok: event.ok !== false });
    endDescendants(s, event.id, at);
    return;
  }
}

/**
 * A SUBAGENT CANNOT OUTLIVE THE ONE THAT SPAWNED IT, so when a parent ends its children are over.
 *
 * This is the second exit (see `endSubagents`) one level down, and it is the same defect wearing a
 * different hat: a grandchild whose own result never comes back — because the parent was
 * interrupted, compacted, or its stream died — is stranded `ended: false` with nothing able to
 * reach it. The parent's ending is the fact that settles it, and it is the last one that will ever
 * arrive, so this is the only place it can be read.
 *
 * `why` is kept and shown for the same reason it is there: died-in-place is the record, and a
 * silent `ended: true` would replace one wrong row with a quieter one.
 */
function endDescendants(s, id, now = Date.now(), seen = new Set()) {
  if (!s || !s.subagents || !id || seen.has(id)) return 0;
  seen.add(id);
  let n = 0;
  [...s.subagents.entries()].forEach(([kid, u]) => {
    if (u.ended || u.spawnedBy !== id) return;
    s.subagents.set(kid, { ...u, ended: true, endedAt: now, ok: false, why: "the subagent that spawned it ended" });
    n += 1 + endDescendants(s, kid, now, seen);
  });
  return n;
}

/** The liveness map as the selector wants it — a plain list, nothing derived. */
function subagentsOf(s) {
  return s && s.subagents ? [...s.subagents.values()] : [];
}

/**
 * THE SECOND EXIT — a subagent whose parent stopped is over, and the record has to say so.
 *
 * `noteSubagent` sets `ended` in exactly one place: a tool RESULT for the spawning call. That is
 * the right rule for a subagent that FINISHES, and it was the only rule, so a subagent that never
 * produces a result stayed `ended: false` for the life of the session. Three ways that happens, all
 * three measured on 2026-11-10 in one evening:
 *
 *   · THE HUMAN INTERRUPTS the parent mid-turn — the common one, since he interrupts constantly,
 *     and it kills background subagents too (a reader of mine died at 19:35 on a keystroke).
 *   · A COMPACTION replaces the parent's stream. Five transcripts stopped writing at 19:07 together.
 *   · THE STREAM DIES — "API Error: Connection lost mid-response", and once "your computer went to
 *     sleep mid-response".
 *
 * And the cost was not one wrong row. The nudge's candidate filter is `if (u.ended) return false`,
 * so a stranded entry is nudged every cooldown FOREVER, with nothing the agent can do to satisfy
 * it: `TaskStop` answers "No task found with ID" because the live task registry has already dropped
 * what this map still holds. Three firings at 50, 56 and 62 minutes for an agent dead since 19:07.
 * The window's row is the worse half — it draws `running` with a liveness pill counting up, so a
 * surface testifies to a state the disk contradicts.
 *
 * WHY NOT AT TURN END, which looks like the obvious boundary: a BACKGROUND subagent legitimately
 * outlives the turn that spawned it and reports in a later one. Ending them at turn end would mark
 * live work dead — the same lie pointing the other way. So this fires only where the parent itself
 * stops: an interrupt, a kill, a re-init, or the pump exiting.
 *
 * `why` is kept and shown. "died in place" is the record; a silent `ended: true` would merely
 * replace one wrong row with a less wrong one.
 */
function endSubagents(s, why, now = Date.now()) {
  if (!s || !s.subagents) return 0;
  let n = 0;
  s.subagents.forEach((u, id) => {
    if (u.ended) return;
    s.subagents.set(id, { ...u, ended: true, endedAt: now, ok: false, why: String(why || "stopped") });
    n += 1;
  });
  if (n) logLife(s, `subagents ended: ${n} (${why})`);
  return n;
}

function emit(s, event) {
  event.ts = Date.now();
  // the rule-3 envelope, stamped once here so no emitter can forget it
  event.sessionId = s.sessionId;
  event.projectCode = s.projectCode;
  event.cwd = s.cwd;
  event.worktree = s.cwd;
  s.events.push(event);
  if (s.events.length > HISTORY_LIMIT) s.events.splice(0, s.events.length - HISTORY_LIMIT);
  // A SUBAGENT'S CLOCK IS KEPT HERE, FOR THE SAME REASON EVERYTHING ELSE IS. emit() is already the
  // one seam the feed, the hooks and the ledger all draw from, so the liveness map gets it free and
  // no future emitter can forget to tick it — the alternative was stamping three call sites in the
  // message loop and losing the fourth that gets added next month.
  //
  // IT HAS TO LIVE IN SESSION STATE BECAUSE A SUBAGENT HAS NOWHERE ELSE TO LIVE. No run record, no
  // source, no owner file — which is exactly why the disk-reading chaser could never see one, and
  // why `unseenSubagents` in the window had to derive them from the event stream too.
  try { noteSubagent(s, event); } catch {}
  for (const sub of s.subs) { try { sub(event); } catch {} }
  // RFC-057 — THE SAME SEAM, A THIRD TIME. emit() is where the feed draws, where hooks fire, and now
  // where the ledger is written: observability, hookability and accountability are one surface, so
  // anything a future event adds is measurable for free. record() swallows its own errors — a
  // ledger that can break a session is worse than no ledger.
  ledger.record(s, event);
  fireHooks(s, event);
}

// ---------------------------------------------------------------------------------------------
// AMBIENT EVENTS — RFC-005 §7.1. Something happened that belongs to NO session: a value changed on
// a page, a schedule came due, something arrived from outside. `emit()` above cannot carry these,
// because every line of it is about one session's feed, one session's ledger, one session's
// history — and an ambient event has no session to be about.
//
// IT FANS OUT TO HOOKS AND NOT TO FEEDS, and that asymmetry is the whole design. Pushing a page
// event into every live session's event list would put a stranger's click in your chat: N copies
// of one fact, in N places none of them belong. But every session must still get the chance to
// MATCH it, because carrying a hook is how an agent opts in — so `fire()` runs per session, with
// that session's own `carries` list and its own guard state, and only the ones that opted in see
// anything at all. A session that carries nothing pays one Map lookup that misses.
//
// The receipt still lands in the right place: fireHooks emits `hook.fired` into the session that
// actually received the pointer, so an unattended trigger is never silent, and it is never noisy
// for anyone it did not reach.
const AMBIENT_LIMIT = 500;
const ambient = [];
const ambientSubs = new Set();

// RFC-071 — MEMBERSHIP IS THE SUBSCRIPTION, AND IT DELIVERS ITSELF. His correction, 2026-10-19:
// *"How could no agent have the hook? It shouldn't be up to the agent. If the UI says the agent
// has the hook, then they have the hook. If you're in the members, then you get the messages."*
//
// He is right, and the first build had it wrong. Delivery rode on hooks alone, which meant the
// document's chip said buAPI was a member while buAPI heard nothing — because somebody had to arm
// a hook on buAPI first. A surface that claims a subscription nobody is honouring is the exact
// failure this system refuses everywhere else.
//
// So a `document.updated` is delivered to the sessions of the projects named in its `members`,
// directly, by the harness. Hooks still fire for whoever carries one — they are the general
// mechanism and this is not replacing them — but membership no longer DEPENDS on one existing.
// It RETURNS the project codes it actually reached — RFC-073 c30: `told=` is stamped only on a
// successful hand-off, and only this function knows which sessions took the push.
// THE DELIVERY'S WORDS, COMPOSED FROM ITS META — module-level because a HELD delivery (below)
// composes at FLUSH time, after every merge has landed, not at arrival. The meta carries the
// document's own address so composition needs nothing from the event that started it.
const DELIVERY_TAIL =
  `\n\nRead the file rather than trusting this line — it is current and this is a ` +
  `summary. You are on it because the document says so (\`::members\`), which is also how ` +
  `you stop being on it.`;
// A FAULT IS NOT AN UPDATE, AND THE TAIL IS WRONG FOR IT TWICE OVER: there is nothing to go and
// read — the summary IS the whole fact — and the recipient is not on it by `::members`, it is on
// it because it WROTE the thing that broke. A block reporting itself from the chat was arriving
// as "a document you are a member of was updated", pointing at a chat transcript. His catch:
// *"why does this say document? It's not coming from the document."*
const FAULT_TAIL = `\n\nThis is yours to fix where you wrote it. Nothing to open — the line above is the whole fact.`;
// A DECISION GETS ITS OWN SENTENCE. "A document you are a member of was updated" is the right
// headline for an edit — it says the shape changed and the recipient should go and look. It is the
// WRONG headline for a press: a verdict is one complete fact, the summary already carries it, and
// sending somebody to open a file to discover what they have already been told is the same cost
// autobot filed as a bug the first time it received a creation wearing the word "moved". So
// decisions are counted and named, and `m.decisions` survives a merge.
// SEVERAL FAULTS THAT SAY ONE THING ARE ONE FAULT, AND COUNTING THEM AS SEVERAL SENDS SOMEBODY TO
// EDIT WORK THAT IS NOT BROKEN. A claim whose fold closes early swallows every block after it, so
// the IDENTICAL fault is reported once per swallowed block and this composed "3 things you wrote
// are broken" over three claim ids. Reported 2026-12-19 by buapi-38 on buAPI RFC-038: one jam and
// two sound claims sitting inside its runaway fold, and they nearly edited all three. Grouped on
// the reason the sender supplies rather than on the composed sentence — the summary is prose and
// regrouping prose is the guessing the payload's `decision`/`fault` flags already exist to avoid.
const faultGroups = (m) => {
  const reasons = m.faultReasons || [];
  const refs = m.faultRefs || [];
  const lines = m.faultLines || [];
  const out = [];
  reasons.forEach((reason, i) => {
    const subject = { ref: refs[i] || "", line: Number(lines[i]) || 0 };
    const hit = out.find((g) => g.reason === reason);
    if (hit) hit.subjects.push(subject);
    else out.push({ reason, subjects: [subject] });
  });
  return out;
};
// ONE GROUP WITH SEVERAL SUBJECTS is the shape worth saying differently; anything else keeps the
// wording it had. An older wake carries no reasons at all, so this answers null and the count
// below stays exactly as it was.
const oneFaultManyBlocks = (m) => {
  const groups = faultGroups(m);
  if (groups.length !== 1) return null;
  const subjects = groups[0].subjects.filter((x) => x.ref);
  return subjects.length > 1 ? { reason: groups[0].reason, subjects } : null;
};
// EACH SUBJECT WITH ITS COORDINATE, when it has one. buapi-38's argument, 2026-12-19: a line number
// is not an ordering CLAIM — it is true whatever order the reports arrived in — so naming them lets
// the reader find the earliest themselves, which is the inference the direction sentence licenses.
// Saying WHICH one is the jam from here would mean trusting that reports arrive in document order,
// and they arrive in RENDER order. Sorted, because numbers the reader has to re-sort are numbers
// that have not done their job; a subject with no line keeps its place at the end.
const faultSubjects = (subjects) =>
  [...subjects]
    .sort((a, b) => (a.line || Infinity) - (b.line || Infinity))
    .map((x) => (x.line ? `${x.ref} (L${x.line})` : x.ref))
    .join(", ");
const deliveryHeadline = (m) => {
  const where = `${m.project}:${m.path}`;
  if (m.decisions > 0 && m.decisions === m.summaries.filter(Boolean).length)
    return m.decisions > 1
      ? `${m.decisions} decisions were made in a document you are on — ${where}.`
      : `A decision was made in a document you are on — ${where}.`;
  if (m.threads.length > 1)
    return `${m.threads.length} threads you are in moved — ${where}: ${m.threads.join(", ")}.`;
  if (m.faults > 0 && m.faults === m.summaries.filter(Boolean).length) {
    // A FAULT NAMES A PLACE, NOT A FILE. `.systemview/chats/<project>.<room>.jsonl` is the room's
    // COMMAND log — 103 of 107 lines in his were `command` records — not the conversation, which
    // lives in the agent runtime's own transcript outside the project entirely. So printing that
    // path invited somebody to open the wrong thing, and there is no right thing to open: the
    // summary is the whole fact. His catch: "how is that the chat?"
    const spot = /^\.systemview\/chats\//.test(m.path || "") ? `the ${m.project} chat` : where;
    const one = oneFaultManyBlocks(m);
    if (one) return `One fault, reported against ${one.subjects.length} things you wrote — in ${spot}.`;
    return m.faults > 1
      ? `${m.faults} things you wrote are broken — in ${spot}.`
      : `Something you wrote is broken — in ${spot}.`;
  }
  if (m.threads.length === 1) return `A thread you are in moved — ${where}, thread ${m.threads[0]}.`;
  return `A document you are a member of was updated — ${where}.`;
};
const composeDelivery = (m) => {
  const notes = m.summaries.filter(Boolean);
  // ALL FAULTS, OR THE DOCUMENT TAIL. A merge that mixed a fault with a real edit still has a file
  // worth opening, so the stronger instruction wins rather than the last one in.
  const allFaults = m.faults > 0 && m.faults === notes.length;
  const one = allFaults ? oneFaultManyBlocks(m) : null;
  if (one) {
    // SAID ONCE, WITH THE SUBJECTS NAMED — and the order of work, because which of them is the
    // cause is readable from the document and not from here. A fold closes early FORWARDS: it
    // swallows what follows it and never what precedes it, so the earliest is the one to fix.
    const body =
      `${faultSubjects(one.subjects)} — the same fault on every one of them: ${one.reason}. ` +
      `A fold that closes early swallows every block AFTER it and none before it, so this is one ` +
      `break and the rest are inside it. Fix the earliest of these and re-read the document ` +
      `before touching the others.`;
    return `${deliveryHeadline(m)} ${body}${FAULT_TAIL}`;
  }
  return `${deliveryHeadline(m)}${notes.length ? ` ${notes.join(" ")}` : ""}${allFaults ? FAULT_TAIL : DELIVERY_TAIL}`;
};
// One push, one wake. `nextTurnFromHook` rides along so the turn this starts is labelled as the
// mechanism's, never as the human typing (RFC-066 §3).
// One message's ADJACENT text blocks, joined — the content array otherwise unchanged, so tool_use
// and thinking keep their order. A markdown line can only straddle adjacent text blocks, which is
// exactly the seam this closes; both the live emission and the transcript replay read through it,
// so an old transcript renders whole on its next read too.
function coalesceText(content) {
  const out = [];
  for (const b of content) {
    const last = out[out.length - 1];
    if (b && b.type === "text" && last && last.type === "text") out[out.length - 1] = { ...last, text: (last.text || "") + (b.text || "") };
    else out.push(b);
  }
  return out;
}

// THE FIRE'S CARRIER. Composes every latched row for this slot into one `<relevant-concepts
// type="fire">` block, pushes it as its own turn (the queue is idle at this boundary, so it
// dequeues into a turn — the same reason held deliveries flush here), announces it on the stream,
// and then — AT THE PUSH, never at a compose (the tick flood's lesson, 5b4a7e7) — records the
// delivery POSITIONED with moment "fire" and consumes the latches in one write. That record is the
// replant: the foot moves to this delivery and the bar starts over.
function flushFiredHolds(s) {
  const place = String(s.projectCode || "").toLowerCase() || null;
  if (!place) return;
  let concepts;
  try { concepts = require("./concepts.cjs"); } catch { return; }
  const pending = concepts.firedPending({ by: place });
  if (!pending.length) return;
  let block = "";
  try { block = require("./loopContext.cjs").firedBlock({ rows: pending, store: concepts }); } catch { block = ""; }
  if (!block) return;
  s.input.push({
    type: "user",
    message: { role: "user", content: [{ type: "text", text: block }] },
    parent_tool_use_id: null,
    session_id: "",
  });
  s.nextTurnFromHook = true;
  try { emit(s, { kind: "context.injected", moment: "fire", chars: block.length, text: block }); } catch {}
  concepts.consumeFired({ by: place, p: windowPosOf(s), at: Date.now() });
}

// THE ACQUAINTANCE DRAIN — his ruling, 2026-12-29: "they add the concepts themselves, but they
// never get them delivered. I don't like that." A hold whose ledger is empty has NEVER had its
// body in front of the agent — the moment that took it up ran out of budget, and the draining
// moments (boundary, worklist, nudge) may simply not occur: measured on a live skill:rfc-execution
// run, 10 of 13 collected rows stood at "never delivered" for over an hour on an active session.
// So unmet acquaintance is a DEBT, paid here at the same idle boundary the fires flush at, one
// ACQUAINTANCE_BUDGET installment per turn, until no held row on an open run is unmet. Finite by
// construction — a met row never rides this channel — so it is not the per-turn delivery RFC-099
// §5 retired. Recorded at the PUSH, never at a compose (the tick flood's lesson, 5b4a7e7).
function flushAcquaintance(s) {
  let worklist;
  try { worklist = require("./worklist.cjs"); } catch { return; }
  const place = worklist.placeOf(s.worklistOwner);
  if (!place) return;
  const runs = worklist.openRunsFor(s.worklistOwner) || [];
  if (!runs.length) return;
  const loop = require("./loopContext.cjs");
  const delivered = [];
  let block = "";
  try { block = loop.acquaintanceBlock({ runs, by: place, p: windowPosOf(s), delivered }); } catch { block = ""; }
  if (!block) return;
  s.input.push({
    type: "user",
    message: { role: "user", content: [{ type: "text", text: block }] },
    parent_tool_use_id: null,
    session_id: "",
  });
  s.nextTurnFromHook = true;
  try { emit(s, { kind: "context.injected", moment: "acquaintance", source: "concepts", chars: block.length, text: block }); } catch {}
  try { loop.recordMeeting(null, delivered, { moment: "acquaintance", at: Date.now(), p: windowPosOf(s) }); } catch {}
}

function pushDelivery(s, tag, m) {
  s.input.push({
    type: "user",
    message: { role: "user", content: [{ type: "text", text: composeDelivery(m) }] },
    parent_tool_use_id: null,
    session_id: "",
  }, tag, m);
  s.nextTurnFromHook = true;
}

function deliverToMembers(e) {
  const reached = [];
  if (e.kind !== "document.updated") return reached;
  const named = String(e.members || "")
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!named.length) return reached;
  for (const s of sessions.values()) {
    if (!named.includes(s.projectCode)) continue;
    // Never to the WRITER: an agent whose own tool call put the answer in the file is the one
    // session that cannot be news to (RFC-073 §3 — the watcher fires per-session, so `by` names it).
    // HIS press is NOT the writer's session: the old "never to the room it came from" rule skipped
    // the project's own agent whenever HE pressed send on that project's document — he is not the
    // agent, and the agent is exactly who should hear him. Measured 2026-10-26: *"I clicked the
    // send update button and you didn't get no message."* `by="you"` skips nobody now.
    if (e.by && e.by !== "you" && s.projectCode === e.by) continue;
    const meta = {
      project: e.project || "",
      path: e.path || "",
      threads: e.thread ? [e.thread] : [],
      summaries: [e.summary || ""],
      // A DECISION IS COUNTED, not inferred. The sender flags it (`documentUpdate.cjs`), and
      // the count rides the meta so a HELD delivery composed at flush time still knows.
      decisions: e.decision ? 1 : 0,
      // Flagged by the sender like `decision`, never inferred from the wording — a headline that
      // pattern-matched prose would be guessing at the one thing the sender knows for certain.
      faults: e.fault ? 1 : 0,
      fault: !!e.fault,
      // THE FAULT'S PARTS, PARALLEL ARRAYS — so a merge can group by reason at FLUSH time. They
      // are only ever read together and a held delivery composes later than it arrives, which is
      // why the reason cannot be recovered from the summary at that point either.
      faultReasons: e.fault && e.faultReason ? [String(e.faultReason)] : [],
      faultRefs: e.fault && e.faultReason ? [String(e.faultRef || "")] : [],
      faultLines: e.fault && e.faultReason ? [Number(e.faultLine) || 0] : [],
    };
    const tag = `doc:${e.project || ""}:${e.path || ""}`;
    try {
      // ONE DOCUMENT, ONE WAKE — his instruction: "make sure the way you guys receive messages
      // doesn't overwhelm." A delivery already HELD for this document grows in place; one still
      // sitting unconsumed in the input queue is rewritten there. Either way: no second wake.
      const mergeInto = (m) => {
        if (e.thread && !m.threads.includes(e.thread)) m.threads.push(e.thread);
        if (e.summary) m.summaries.push(e.summary);
        // A MERGE MUST NOT UNDER-REPORT A DECISION. An edit arriving on top of a press would
        // otherwise drop the whole wake back to "a document was updated", which is how a decision
        // becomes invisible by being followed by a typo. `m.decisions` is absent on wakes written
        // before this landed, so it is coerced rather than assumed.
        m.decisions = (m.decisions || 0) + (e.decision ? 1 : 0);
        m.faults = (m.faults || 0) + (e.fault ? 1 : 0);
        if (e.fault && e.faultReason) {
          m.faultReasons = [...(m.faultReasons || []), String(e.faultReason)];
          m.faultRefs = [...(m.faultRefs || []), String(e.faultRef || "")];
          m.faultLines = [...(m.faultLines || []), Number(e.faultLine) || 0];
        }
        return composeDelivery(m);
      };
      const held = s.pendingDeliveries ? s.pendingDeliveries.get(tag) : null;
      const merged = held ? (mergeInto(held), true) : s.input.mergePending(tag, mergeInto);
      if (merged) {
        // The RECEIPT is SystemView's window to draw, not ours — so this reports the fact
        // (`merged`: an update to a delivery already announced, not a new one) and lets that
        // surface decide between collapsing the row and adding one. A receipt that cannot say
        // which of the two it is would make the log claim N interruptions that never happened.
        emit(s, {
          kind: "message.landed",
          from: e.by || "you",
          merged: true,
          preview: `${e.project}:${e.path} — also ${e.thread || "document"}`,
          doc: { project: e.project || "", path: e.path || "", thread: e.thread || "", summary: e.summary || "", merged: true, fault: !!e.fault },
        });
        reached.push(s.projectCode);
        continue;
      }
      // THE WAKE FIX (his order: "the queue is mine… why is events coming from outside being
      // queued? you fucked up"). A user message handed to the CLI mid-turn lands in the CLI's OWN
      // queue — his queue — and rides his next message instead of starting a turn. So a BUSY
      // session never gets the push: the delivery is held here, beside the hooks RFC-012 already
      // holds, and flushed at the settled boundary — where a push lands on an idle CLI and
      // provably starts its own turn (the nudge is the proof; it fires only on idle and wakes).
      if (s.turnActive || s.toolsInFlight > 0) {
        s.pendingDeliveries.set(tag, meta);
        emit(s, {
          kind: "message.landed",
          from: e.by || "you",
          held: true,
          preview: deliveryHeadline(meta).slice(0, 140),
          doc: {
            project: meta.project,
            path: meta.path,
            thread: e.thread || "",
            summary: e.summary || "",
            text: composeDelivery(meta),
            held: true,
            // THE RECEIPT HAS TO SAY WHAT IT IS, not only the message inside it. The window draws
            // a row per delivery and labelled every one "document updated" off the event kind —
            // so a block reporting its own breakage showed up in HIS log as a document update,
            // which is not what happened. The body was already right; the row was not, and the
            // row is what he reads without expanding anything.
            fault: !!e.fault,
          },
        });
        reached.push(s.projectCode);
        continue;
      }
      pushDelivery(s, tag, meta);
      // THE RECEIPT CARRIES THE FACTS, not just a sentence. His: *"why isn't that thread log
      // expandable like most logs so you can see details?"* — a one-line note with a 140-character
      // preview is a row that can only ever be read, so the window gets the document, the thread
      // and the whole delivered text and can open all three.
      emit(s, {
        kind: "message.landed",
        from: e.by || "you",
        preview: deliveryHeadline(meta).slice(0, 140),
        doc: {
          project: meta.project,
          path: meta.path,
          thread: e.thread || "",
          summary: e.summary || "",
          text: composeDelivery(meta),
          fault: !!e.fault,
        },
      });
      reached.push(s.projectCode);
    } catch {}
  }
  return reached;
}

// AN UNFINISHED RUN NUDGES ITS AGENT — the delivery half. `pickNudge` decides (purely, in
// nudge.cjs); this pushes the turn, records that it happened, and leaves a receipt.
//
// IT PUSHES A TURN RATHER THAN FIRING A HOOK for the same reason document delivery does: a hook
// only fires for an agent that carries it, so a nudge routed through one reaches whoever the human
// remembered to tick. This is the floor every agent gets.
//
// THE RECEIPT IS NOT DECORATION. A nudge that only exists as an injected turn is invisible the
// moment the transcript scrolls, and "nothing runs invisibly" is the rule this harness lives by —
// so the window gets an event, and the COUNT is stamped on the run itself where a row can read it.
// THE SUBAGENT HALF OF THE SAME CLOCK — his ask, 2026-11-09: "make sure that the subagents nudge…
// control how long they can be idle before they update you."
//
// The decision is `nudge.pickSubagentNudge`, pure and tested; this pushes the turn, stamps the
// cooldown on the session's own map (a subagent has no record to stamp) and leaves the same kind of
// receipt a run's nudge leaves — because a nudge that exists only as an injected turn is invisible
// the moment the transcript scrolls, and nothing here runs invisibly.
function maybeNudgeSubagent(s, ctxPct) {
  const picked = nudge.pickSubagentNudge({
    subagents: subagentsOf(s),
    session: s.worklistOwner,
    ctxPct,
    settings: nudgeSettingsFor(s),
  });
  if (!picked) return null;
  const { subagent, text, mins } = picked;
  try {
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    s.nextTurnFromHook = true;
    // THE COOLDOWN STAMP LIVES WHERE THE SUBAGENT LIVES. `markNudged` writes to a run FILE and
    // there is no file here — so the map is the ledger, and it dies with the session exactly as the
    // subagent does.
    const u = s.subagents.get(subagent.parent);
    if (u) s.subagents.set(subagent.parent, { ...u, nudgedAt: Date.now(), nudges: (Number(u.nudges) || 0) + 1 });
    emit(s, {
      kind: "subagent.nudged",
      // DELIBERATELY EMPTY, and this is load-bearing. `noteSubagent` bumps a subagent's clock on
      // any event carrying `parent` — so stamping this receipt with the subagent's id would reset
      // the very silence it is reporting, and the second nudge could never fire. The receipt is
      // ABOUT a subagent, it did not come FROM one.
      parent: "",
      subagent: subagent.parent,
      brief: subagent.brief || "",
      quietMin: mins,
      text,
    });
  } catch {
    return null;
  }
  return subagent;
}

// THE DEFAULT LIST HAS GONE STILL WHILE THE AGENT IS WORKING — the delivery half. The decision is
// `nudge.pickStaleList`, pure and tested; this pushes the turn and stamps the record so it does not
// repeat until the list moves.
//
// IT STAMPS THE PLAN'S OWN RECORD, not a run's. `markNudged` carries `updatedAt` through so the
// stamp cannot read as movement — which is what lets the selector say "already told, and it has not
// moved since" instead of firing every tick forever.
function maybeNudgeStaleList(s, quietMin, ctxPct) {
  const picked = nudge.pickStaleList({
    lists: worklist.all(),
    session: s.worklistOwner,
    quietMin,
    ctxPct,
    settings: nudgeSettingsFor(s),
  });
  if (!picked) return null;
  const { plan, text, stillMs } = picked;
  try {
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    s.nextTurnFromHook = true;
    worklist.markNudged(plan.owner);
    emit(s, { kind: "list.still", run: plan.owner || "", stillMin: Math.floor(stillMs / 60000), text });
    logLife(s, `the default list has stood ${Math.floor(stillMs / 60000)}m — said so`);
    return { told: true, stillMs };
  } catch {
    return null;
  }
}

// THE PROCEDURE MOVED UNDER YOU — RFC-102 §8's delivery half. Decision in `nudge.pickSkillReload`,
// pure and tested; this reads the ledger-against-file staleness and pushes the turn.
//
// THE COOLDOWN STAMP IS IN MEMORY, like the subagent nudge's and for a sharper version of the same
// reason: a stale copy is a fact about THIS session's loaded state, and a new session loads its
// skills afresh — so a stamp that outlived the session would suppress the one telling that a fresh
// session might actually need. It dies with the session exactly as the staleness it describes does.
function maybeSkillReload(s, quietMin, ctxPct) {
  try {
    const cfg = nudgeSettingsFor(s);
    const slot = worklist.placeOf(s.worklistOwner);
    if (!slot) return null;
    const stale = require("./runConfig.cjs").staleSkills(slot, { days: 7 });
    if (!stale.length) return null;
    const picked = nudge.pickSkillReload({
      runs: worklist.all(),
      session: s.worklistOwner,
      stale,
      lastToldAt: Number(s.skillReloadToldAt) || 0,
      quietMin,
      ctxPct,
      settings: cfg,
    });
    if (!picked) return null;
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text: picked.text }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    s.nextTurnFromHook = true;
    s.skillReloadToldAt = Date.now();
    emit(s, {
      kind: "skill.stale",
      skill: picked.skill,
      behindMs: Number(picked.row && picked.row.behindMs) || 0,
      ageMs: Number(picked.row && picked.row.ageMs) || 0,
      file: (picked.row && picked.row.file) || "",
      text: picked.text,
    });
    return picked;
  } catch {
    return null;
  }
}

// THE ASK AT THE HANDBACK — RFC-102 §5's delivery half. The DECISION is `nudge.pickRunAsk`, pure and
// tested; this measures what the agent did, pushes the turn, and RECORDS the ask in §6's store so the
// answer has somewhere to land. Recording is not optional: §6 is built before the asking for exactly
// this reason — an ask that fires with nowhere to land throws its answer away invisibly.
function maybeRunAsk(s, quietMin, ctxPct) {
  try {
    const cfg = nudgeSettingsFor(s);
    const slot = worklist.placeOf(s.worklistOwner);
    if (!slot) return null;
    // THE WINDOW IS SINCE THE LAST RUN CLOSED. No close ever → no window, and nothing is asked: a
    // measurement taken from the epoch would charge an agent for every file it ever touched.
    const since = worklist.lastCloseOf(slot);
    if (!since) return null;
    const saw = worklist.workSince(s.worklistOwner, since);
    const asks = require("./runAsks.cjs");
    // TURNS SINCE THAT CLOSE, off the same running counter §2's cost uses. Absent rather than 0 when
    // the counter has not been stamped, because "nobody counted" and "it took no turns" differ.
    const turns = Number(s.turnsSpent) >= 0 && Number(s.turnsAtLastClose) >= 0
      ? Number(s.turnsSpent) - Number(s.turnsAtLastClose)
      : undefined;
    const rows = asks.rowsFor(slot) || [];
    const lastAskAt = rows.reduce((m, r) => (Number(r.at) > m ? Number(r.at) : m), 0);
    const picked = nudge.pickRunAsk({
      runs: worklist.all(),
      session: s.worklistOwner,
      slot,
      band: asks.bandOf(slot),
      saw: { ...saw, turns },
      lastAskAt,
      quietMin,
      ctxPct,
      settings: cfg,
    });
    if (!picked) return null;
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text: picked.text }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    s.nextTurnFromHook = true;
    // RECORDED WHERE IT REACHED A SESSION, the same rule the run nudge's delivery stamp follows: the
    // pick is also run by preview paths, and recording at the compose is what flooded the ledger with
    // a stamp per poll once already.
    const row = asks.ask({
      session: s.worklistOwner,
      slot,
      saw: picked.saw,
      line: picked.band,
      at: Date.now(),
    });
    emit(s, {
      kind: "run.asked",
      slot,
      zone: picked.zone,
      kindOfAsk: picked.kind,
      files: Number(picked.saw && picked.saw.files) || 0,
      commits: Number(picked.saw && picked.saw.commits) || 0,
      turns: Number(picked.saw && picked.saw.turns) || 0,
      line: picked.band && picked.band.line,
      population: picked.band && picked.band.population,
      ask: (row && row.id) || "",
      text: picked.text,
    });
    return picked;
  } catch {
    return null;
  }
}

function maybeNudge(s, quietMin) {
  const cfg = nudgeSettingsFor(s); // per-agent cadence over the global default
  if (!cfg.on) return null;
  // THE SAME DERIVATION the ambient `ctxPct` uses, from the same two fields — a second formula
  // here is how the nudge's ceiling and a hook's `{ctxPct: {lte: N}}` would start disagreeing.
  const win = contextWindowOf(s.model);
  const ctxPct = win && s.lastCtxSnapshot ? Math.round((s.lastCtxSnapshot / win) * 100) : null;
  // A QUIET SUBAGENT IS ASKED ABOUT FIRST, and the ordering is the point rather than a preference.
  // An idle RUN is work that has stopped — it costs nothing while it waits, and the nudge about it
  // is still true in thirty minutes. A quiet SUBAGENT is work that may be running right now,
  // spending tokens, with nobody accountable for it. One of those two is urgent and it is not the
  // list. Both share the session's quiet clock, so without an order they would race for the same
  // turn and the cooldown would hide whichever lost.
  const sub = maybeNudgeSubagent(s, ctxPct);
  if (sub) return sub;
  // THEN THE DEFAULT LIST, BEFORE THE RUNS — and the order holds for the same reason the subagent
  // goes first. A run nudge points at one procedure; this one says what the top-level list IS, so
  // if both are due the reorientation is the more useful thing to arrive. It also cannot race the
  // run nudge in practice: this one is BLOCKED by idle and the run nudge REQUIRES it, so the two
  // are mutually exclusive on the same tick by construction rather than by ordering.
  const still = maybeNudgeStaleList(s, quietMin, ctxPct);
  if (still) return still;
  // RFC-102 §8 GOES BEFORE THE RUN NUDGE, and the ordering is an argument rather than a preference:
  // both require a LIVE RUN, so both can be due on one tick. The run nudge says KEEP GOING; the
  // reload says WHAT YOU ARE FOLLOWING MAY HAVE BEEN COUNTERMANDED. Telling an agent to drive on
  // against a wrong instruction is strictly the worse of the two outcomes, so the correction of the
  // instruction arrives first. It is also self-limiting: it fires only when a file genuinely moved
  // after the load, which is rare, where the run nudge fires on every stall.
  const reload = maybeSkillReload(s, quietMin, ctxPct);
  if (reload) return reload;
  // ...AND THE ASK IS LAST (RFC-102 §5), because every chaser above it is about work the system
  // already has a record of, while this one is about work it has NO record of — so if anything else
  // is due, the thing already being tracked is the more useful arrival. It cannot race the run nudge
  // either: `pickRunAsk` refuses while any run is live and `pickNudge` requires one, so they are
  // mutually exclusive by construction and not merely by this ordering. Wired after the pick below,
  // so the ask only ever speaks into a silence nothing else filled.
  const picked = nudge.pickNudge({
    runs: worklist.all(),
    // THE RUN'S OWN SPELLING OF WHERE IT RAN — `session:<projectCode>:<sessionId>`, the exact
    // string the worklist stamps (s.worklistOwner). The first wiring passed `s.id`, a property no
    // session ever had: undefined matched nothing, the selector returned null for every agent, and
    // the 15-claim suite stayed green because it feeds pickNudge its session directly. The nudge
    // that "worked" had never once fired — found live, 2026-10-26, by him waiting for one.
    session: s.worklistOwner,
    quietMin,
    ctxPct,
    settings: cfg,
  });
  if (!picked) return maybeRunAsk(s, quietMin, ctxPct);
  const { run, text, finalNotice } = picked;
  try {
    s.input.push({
      type: "user",
      message: { role: "user", content: [{ type: "text", text }] },
      parent_tool_use_id: null,
      session_id: "",
    });
    s.nextTurnFromHook = true;
    // THE DELIVERY IS RECORDED AT THE PUSH, not at the compose — the pick runs for the countdown
    // preview too, and recording there flooded the ledger with a stamp per poll (125+ fake
    // deliveries on one row in an hour, measured 2026-12-26). This is the one place the block
    // actually reaches a session, and it lands POSITIONED: the same two fields the nudge's own
    // ceiling reads, as a fraction — so a real nudge is a real re-absorption and the chart can
    // replant the row's foot where it genuinely re-entered the window. Absent is not zero: no
    // snapshot, null position, a delivery that honestly does not know where it landed.
    try {
      if (Array.isArray(picked.delivered) && picked.delivered.length) {
        const pNow = win && s.lastCtxSnapshot ? Math.min(1, s.lastCtxSnapshot / win) : null;
        require("./concepts.cjs").recordDeliveries(picked.delivered, { moment: "nudge", at: Date.now(), p: pNow });
      }
    } catch {}
    const counted = worklist.markNudged(run.owner) || {};
    emit(s, {
      kind: "run.nudged",
      source: run.source || "",
      run: run.owner || "",
      active: run.active || "",
      done: Number(run.done) || 0,
      total: Number(run.total) || 0,
      count: Number(counted.count) || 1,
      // THE ROW SHOWS WHAT WAS SAID (his: "the log is about to show me what kind of message you
      // get from the nudge") — a receipt that hides the message is half a receipt.
      text,
      // THE CYCLE'S LAST WORD, SAID AS SUCH. Nudging no longer stops on a count (his rule) — the
      // final notice names the only exits (done, or abandoned + the account) and the cycle resets.
      finalNotice: finalNotice === true,
      quietMin,
    });
  } catch {
    return null;
  }
  return run;
}

// THE NUDGE'S CLOCK, READABLE (his: "see the countdown… watch it and boom"). The countdown row
// needs the one number only this file knows: when each session went quiet. Project code → ms,
// 0 while a turn is running — so a visible countdown always means "the clock is actually ticking".
function quietOf() {
  const out = {};
  for (const s of sessions.values()) {
    if (s && s.projectCode) out[s.projectCode] = Number(s.quietSince) || 0;
  }
  return out;
}

// THE COUNTDOWN IS THE SELECTOR'S ANSWER, NOT THE ROW'S OPINION (his, 2026-10-26: "I saw two
// things counting down at the same time… but you only got one nudge"). Every list row deriving its
// own eligibility drew N countdowns for ONE nudge — a surface promising wakes the selector never
// makes. So the shell answers WHICH run would be picked when each session's quiet clock matures,
// with the SAME pickNudge that will fire — evaluated at the due moment, so the cooldown and
// give-up rules the row cannot know are already in the answer. Project code → { owner, source,
// dueAt }; absent means nothing would be nudged, and no row should count down.
function nudgePicks() {
  const out = {};
  let cfg;
  try { cfg = nudge.readSettings(); } catch { return out; }
  if (!cfg.on || !cfg.giveUpAfter) return out;
  let runs;
  try { runs = worklist.all(); } catch { return out; }
  for (const s of sessions.values()) {
    try {
      if (!s || !s.projectCode || s.turnActive || s.toolsInFlight > 0 || !s.quietSince) continue;
      const dueAt = Number(s.quietSince) + cfg.idleMin * 60000;
      const win = contextWindowOf(s.model);
      const ctxPct = win && s.lastCtxSnapshot ? Math.round((s.lastCtxSnapshot / win) * 100) : null;
      const picked = nudge.pickNudge({
        runs,
        session: s.worklistOwner,
        now: Math.max(dueAt, Date.now()),
        quietMin: cfg.idleMin, // "when the clock matures" — the pick, not the maturity, is the question
        ctxPct,
        settings: cfg,
      });
      if (picked) out[s.projectCode] = { owner: picked.run.owner || "", source: picked.run.source || "", dueAt };
    } catch {}
  }
  return out;
}

// ─── `document.changed` — THE REGISTRY ANNOUNCES ITSELF ────────────────────────────────────────
//
// His design, 2026-11-13: *"shouldn't we just add a hook that reaches from the registry… the hooks
// aren't fired because something NEEDS a claim, the hooks are fired because something CHANGED, and
// then we have the configurations on the hook."*
//
// THAT SPLIT IS THE WHOLE DESIGN AND IT IS WHY THERE IS ONE EVENT RATHER THAN A FAMILY. The event
// stays dumb — a registered document's row moved — and every question anybody wants to ask lives in
// the hook's `when`, which already reads dotted paths: `{kind: "gap", "state.done": true}`. An event
// per question (`document.needs-claim`, `document.resolved`, …) would mean the next question needs
// a code change, and the vocabulary a hook can express would be whatever somebody thought of first.
//
// IT FIRES AT THE ONE SEAM EVERY REGISTERED WRITE PASSES THROUGH. `registerParsed` is reached by a
// first registration, a state change, a leaf lifted out, and a file that stopped declaring itself —
// all of it. A future caller cannot forget to announce, because there is nothing else to call.
//
// AND IT CARRIES THE PRIOR STATE, WHICH IS WHAT MAKES IT USABLE RATHER THAN NOISE. With only the
// current row every `when` is a LEVEL test: `{"state.done": true}` matches again on every later
// edit of a document that has been done for a week, and the only lever against that is `rate:`,
// which is the wrong instrument — a throttle suppresses the fires you wanted just as readily as the
// ones you did not. With `was` beside `state`, a transition is expressible in the vocabulary that
// already exists — `{"state.done": true, "was.done": false}` is "just became done" — and no new
// operator is needed. `page.value-changed` already carries `from`/`to` for exactly this reason.
//
// `changed` IS PIPE-WRAPPED, the same convention `members` uses, so `{changed: {contains: "|done|"}}`
// matches one key exactly rather than any key containing that word.
const stateKeys = (st) => Object.keys(st || {}).filter((k) => k !== "parsed");
const sameState = (a, b) => {
  const A = a || {}, B = b || {};
  const keys = new Set([...stateKeys(A), ...stateKeys(B)]);
  for (const k of keys) if (JSON.stringify(A[k]) !== JSON.stringify(B[k])) return false;
  return true;
};
const movedKeys = (a, b) => {
  const A = a || {}, B = b || {};
  const keys = [...new Set([...stateKeys(A), ...stateKeys(B)])];
  return keys.filter((k) => JSON.stringify(A[k]) !== JSON.stringify(B[k]));
};

function announceRegistry(abs, wasRows, by = "") {
  const before = new Map((wasRows || []).map((r) => [r.id, r]));
  const after = new Map((documents.rowsAtPath(abs) || []).map((r) => [r.id, r]));
  const { project, rel } = documents.locate(abs);
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(id);
    const now = after.get(id);
    // A RE-PARSE THAT MOVED NOTHING IS NOT A CHANGE. The startup sweep re-announces every
    // registered row for every resuming session, so without this a cold start would wake every
    // hook in the system about documents nobody touched.
    if (was && now && sameState(was.state, now.state)) continue;
    const row = now || was;
    emitAmbient({
      kind: "document.changed",
      id,
      by: by || "",
      docKind: row.kind || "",
      project: row.project || project || "",
      path: row.path || rel || abs,
      arc: row.arc || "",
      // PIPE-WRAPPED like document.updated's, so `contains: "|buapi|"` cannot also match `buapi2`.
      members: row.members && row.members.length ? `|${[].concat(row.members).join("|")}|` : "",
      state: (now && now.state) || {},
      was: (was && was.state) || {},
      first: !was,
      gone: !now,
      changed: movedKeys(was && was.state, now && now.state).length
        ? `|${movedKeys(was && was.state, now && now.state).join("|")}|`
        : "",
      text: `${row.kind || "document"} ${id}${!was ? " registered" : !now ? " deregistered" : " changed"} in ${row.project || project || "?"}`,
    });
  }
}

/**
 * @param {object} event
 * @param {object} [opts]
 * @param {string} [opts.except] a sessionId to skip in the hook fan-out. For an event that is BOTH
 *   one session's own (it goes in that session's feed and ledger through `emit`) AND everybody
 *   else's business — `run.abandoned` is the case — the owner must not have its hook fired twice.
 */
function emitAmbient(event = {}, { except = null } = {}) {
  const e = { ...event, ts: Date.now(), ambient: true };
  ambient.push(e);
  if (ambient.length > AMBIENT_LIMIT) ambient.splice(0, ambient.length - AMBIENT_LIMIT);
  for (const sub of ambientSubs) { try { sub(e); } catch {} }
  try { e.delivered = deliverToMembers(e) || []; } catch { e.delivered = []; }
  // EVERY WAKE IS WRITTEN DOWN, because until now none of them were. The log recorded sessions
  // starting and ending and hooks firing, and said nothing about the thing that most often puts an
  // agent to work: an ambient event delivered to it. So "what woke you, and why" was answerable
  // only by the agent's own account of itself — the weakest evidence there is — and a delivery
  // that reached NOBODY left no trace at all, which is the case worth seeing most: a message sent
  // into a room with no live session looks identical to one that was never sent.
  try {
    const who = Array.isArray(e.delivered) && e.delivered.length ? e.delivered.join(", ") : "nobody live";
    const why = String(e.summary || e.text || "").replace(/\s+/g, " ").trim().slice(0, 160);
    logLife(
      { key: `ambient/${e.project || "-"}` },
      `woke ${who} — ${e.kind}${e.by ? ` from ${e.by}` : ""}${why ? `: ${why}` : ""}`,
    );
  } catch {}
  // A COPY PER SESSION. fireHooks hands the event to hooks.fire, which reads it and does not write
  // — but emit() downstream stamps fields onto whatever it is given, and one shared object stamped
  // by several sessions is the bug that would be invisible until two agents disagreed about which
  // session an event came from.
  for (const s of ambientAudience(sessions.values(), except)) {
    try { fireHooks(s, { ...e }); } catch {}
  }
  return e;
}

/**
 * WHO AN AMBIENT EVENT IS OFFERED TO. Pure, and separate from the loop, because "everyone except
 * the one who already heard it" is the kind of condition that is wrong for months without anybody
 * being able to point at it — and because the loop it came from cannot be driven from a test
 * without a live session in the map.
 *
 * It is an OFFER, not a delivery: `fireHooks` fires only for a session that CARRIES the matching
 * hook, so the real audience self-selects down from this list to whoever armed it.
 */
function ambientAudience(allSessions, except = null) {
  return [...allSessions].filter((s) => s && (!except || s.sessionId !== except));
}

const ambientHistory = (limit = 100) => ambient.slice(-Math.max(1, Math.min(limit, AMBIENT_LIMIT)));
function subscribeAmbient(fn) {
  ambientSubs.add(fn);
  return () => ambientSubs.delete(fn);
}

// THE REGISTRY-REINDEX DEBOUNCE — one trailing pass per project, not one per parse. The timers are
// module-level because the bursts cross sessions: three resuming sessions each sweep the same 27
// rows, and per-session timers would still run three passes. unref'd so a pending reindex never
// holds the shell open.
const registryReindexTimers = new Map();
let REGISTRY_REINDEX_MS = 2000;
// test seam, same species as __setIdleTick: the debounce is the behaviour under test, and a suite
// that has to really wait two seconds per claim is a suite that stops being run.
function __setRegistryReindexMs(ms) { REGISTRY_REINDEX_MS = ms; }
function scheduleRegistryReindex(project) {
  const t = registryReindexTimers.get(project);
  if (t) clearTimeout(t);
  const timer = setTimeout(() => {
    registryReindexTimers.delete(project);
    try {
      const docsEngine = require("./docs.cjs");
      for (const c of docsEngine.corpora()) {
        if (c.registry && c.registry === project) docsEngine.index(c.name).catch(() => {});
      }
    } catch {}
  }, REGISTRY_REINDEX_MS);
  if (timer.unref) timer.unref();
  registryReindexTimers.set(project, timer);
}

// RFC-073 §3 — THE ANNOUNCE DOOR. A markdown file changed (the watcher, a tool's schema, his press
// through files:write) and this is everything that follows: ONE parse answers registration and
// fires; the registry is upserted; each fire is routed through the member router exactly as a
// document send is; and `told=` is stamped for precisely who was reached — plus the writer, who
// cannot be news to. A failed hand-off stamps nothing, so the fire stays visible to the next parse,
// which is the sweep's whole input (c30). Fire-and-forget at every call site: announcing is derived
// behaviour and must never make a write or an emit fail.
async function announceDocument(absPath, opts = {}) {
  const abs = String(absPath || "");
  if (!/\.(md|markdown)$/i.test(abs)) return { ok: true, skipped: true };
  // THE REGISTRY IS THE FILTER (c33): a file we do not know costs a LOOKUP — and, for markdown, one
  // bounded head-read to see whether it is INTRODUCING itself (a registration leaf near the top).
  // No leaf, not ours → no parse. A registered document, or one carrying a leaf, pays the parse.
  if (!documents.byPath(abs) && opts.source == null) {
    let head = "";
    try {
      const fd = require("fs").openSync(abs, "r");
      const buf = Buffer.alloc(4096);
      head = buf.toString("utf8", 0, require("fs").readSync(fd, buf, 0, 4096, 0));
      require("fs").closeSync(fd);
    } catch {
      return { ok: false, error: `cannot read ${abs}` };
    }
    // The leaf may be spelled either way — a tag-authored document introduces itself as
    // `<report id="…"/>` (tagGrammar translates it before the parse), so the head filter accepts
    // both spellings or a tag-born document could never register at all.
    if (!/^::(arc|rfc|report|gap)\{/m.test(head) && !/^<(arc|rfc|report|gap)[\s/>]/m.test(head))
      return { ok: true, registered: false, parsed: false };
  }
  // THE SETTLE — DISK HOLDS THE CANONICAL FORM (the tags plan, reports/2026-12-11 in systemview).
  // This parse is the save moment (documents are saved by writing files), so a registered document
  // written in tag form is rewritten here to the one spelling every downstream consumer matches —
  // presses, marks, claims parsing, every `^::` grep. The translator is line-preserving and returns
  // the SAME string when no tag is present, so the second pass this write triggers is a no-op and
  // the loop closes itself. An unclosed tag does not translate (it stays visible text), so a jammed
  // document settles only what is sound and never has lines swallowed.
  try {
    const rawSrc = fs.readFileSync(abs, "utf8");
    // CANONICAL = TAGS — FINAL, his direction held through the night of 2026-12-12 and said with
    // heat once the seams were fixed: everything renders, the corpus already sits as tags, and a
    // rarely-used path that breaks later is "not a problem — fix that thing" when it is met (his
    // chopstick rule). The brief rollback between these lines was my over-caution, not his call
    // twice. Colon directives remain the accepted writing shorthand forever and settle INTO tags;
    // the emitter guards keep unrepresentable values (quotes, angle brackets) in colon residue.
    const settled = tagGrammar.fencesToTags(tagGrammar.tagsToFences(rawSrc));
    if (settled !== rawSrc) {
      // ATOMIC, because this fires unprompted (a git checkout settles a whole corpus) while the
      // registry is parsing the same documents. An in-place writeFileSync truncates first, so a
      // parse landing in that window reads a SHORT file — which is not an error, it is a document
      // with fewer claims, and the row it produces disagrees with a direct parse of the same path.
      require("../markdown/write.cjs").writeAtomic(abs, settled);
      // THE LEDGER — the settle is the ONE moment the system observes tag authoring (the rewrite
      // erases the evidence from disk by design), so his question "which form is being used?" is
      // answerable only if this moment writes itself down. One JSONL line per settle: who, which
      // file, how many lines translated. Append-only, grep-friendly, never read on any hot path.
      try {
        const a1 = rawSrc.split("\n");
        const b1 = settled.split("\n");
        const translated = a1.reduce((c, l, i) => (l !== b1[i] ? c + 1 : c), 0);
        const entry = {
          ts: new Date().toISOString(),
          by: opts.by || "",
          project: documents.locate(abs).project || "",
          path: documents.locate(abs).rel || abs,
          lines: translated,
        };
        fs.appendFileSync(path.join(os.homedir(), ".autobot", "tag-usage.jsonl"), JSON.stringify(entry) + "\n");
        emitAmbient({
          kind: "document.settled",
          ...entry,
          text: `${entry.path} settled to canonical tags — ${translated} line${translated === 1 ? "" : "s"} rewritten by the watcher${entry.by ? ` (written by ${entry.by})` : ""}`,
        });
      } catch {}
    }
  } catch {}
  const res = await docFires.scan(abs, opts.source);
  if (!res.ok) return res;
  // EVERY leaf registers — a document can carry several identities now (the spec fixture holding
  // the mock leaf it exercises); the primary (`res.registration`) still decides fires below.
  // A FILE THAT STOPS DECLARING ITSELF IS THE ONE CASE THAT MUST REACH `registerParsed`, AND IT WAS
  // THE ONE CASE THAT COULD NOT. Gating this on `res.registration` meant a lifted leaf never called
  // the function whose job explicitly includes the teardown — "a leaf REMOVED from the file takes
  // its row with it... a file with no leaves left loses every row it had". So the correct code sat
  // unreachable and the rows outlived the identity: measured 2026-11-10, nine deregistered fixtures
  // answered `registry()` as real, flagged STALE, with nothing able to finish the job.
  //
  // It is safe unconditionally because of the filter above: past that early return this file is
  // either already registered or carries a leaf in its head, so there is no third case to reach
  // here. An empty list is exactly what `registerParsed` wants — it answers `registered: false`.
  //
  // AND IT FIXES THE REFUSAL REPORT WITH THE SAME LINE. A document whose ONLY leaf is malformed also
  // has no `res.registration`, so the fault it computed was discarded before the reporter below
  // could say it — a malformed leaf was indistinguishable from no leaf at the one surface meant to
  // tell the author apart.
  // THE REGISTRY'S OWN MOMENT, CAPTURED EITHER SIDE OF THE ONE WRITE THAT MAKES IT. Read before,
  // read after, and `registryChanged` below says what moved — see its doc comment for why the
  // event carries the PRIOR state rather than only the current one.
  const wasRows = documents.rowsAtPath(abs);
  const reg = documents.registerParsed(abs, res.registrations || res.registration || [], res.blocks, res.text);
  try { announceRegistry(abs, wasRows, opts.by); } catch {}
  // THE DOC-REGISTRY KEEPS ITSELF CURRENT (his design, 2026-11-06: the registry was chosen as the
  // feed precisely so the index never goes stale by hand). This parse is the one moment the system
  // observes a registered document change, so any registry-fed corpus covering this project
  // re-indexes HERE — hash-skip makes it the changed file's cost and nothing else. Fire-and-forget:
  // a save must never wait on, or fail for, an embedding.
  //
  // DEBOUNCED PER CORPUS, because the trigger is per PARSE and parses arrive in bursts: the startup
  // sweep re-announces every registered row for every resuming session, which as written first was
  // ~27 racing full-hash passes on the main process at the exact moment he clicks the tab — the
  // "new stupid process slowing shit down" he reported the same hour it armed. A burst now
  // coalesces to one pass per corpus, two seconds after the last parse in it.
  if (res.registration) {
    try {
      const { project } = documents.locate(abs);
      if (project) scheduleRegistryReindex(project);
    } catch {}
  }
  // A LEAF THAT COULD NOT REGISTER GOES BACK TO WHOEVER WROTE IT. His design: *"if you file it
  // incorrectly, the system should be able to pick that up and send a message to the agent who
  // wrote it — which we should be able to know because they called the bash to write it. And that
  // message as a log that I can see, that you can fix."*
  //
  // BOTH HALVES WERE ALREADY HERE AND NEITHER WAS JOINED TO THE OTHER. The parse computes the
  // fault (`refusalsOf`) and `registerParsed` now returns it; `opts.by` has always carried the
  // session whose tool was in flight when the write landed. So the only thing missing was this
  // line: the answer was being discarded one statement after it was computed. An ambient event
  // rather than a private message, because a fault he cannot see is the same silence in a
  // different place — this reaches the author's session AND his log.
  if (reg && reg.refused && reg.refused.length)
    emitAmbient({
      kind: "document.refused",
      by: opts.by || "",
      project: documents.locate(abs).project || "",
      path: documents.locate(abs).rel || abs,
      refused: reg.refused,
      // The wording is the message, so it is composed once here rather than by each reader.
      text: `${reg.refused.length} registration leaf${reg.refused.length === 1 ? "" : "es"} refused in ${
        documents.locate(abs).rel || abs
      } — ${reg.refused.map((r) => `line ${r.line}: ${r.why}`).join("; ")}`,
    });
  // AN ID COLLISION IS REPORTED, NEVER SILENT (G-59). `registerParsed` refuses a newcomer that
  // would take an id a different live document already holds — it keeps the holder registered and
  // returns the contest. The old behaviour evicted the earlier document with no warning, no flag
  // and no row. This emits the same kind of visible event `document.refused` does, so the contest
  // reaches the taker's session AND the life log, naming BOTH sides so one can be renumbered onto a
  // free id.
  if (reg && reg.collisions && reg.collisions.length)
    emitAmbient({
      kind: "document.collision",
      by: opts.by || "",
      project: documents.locate(abs).project || "",
      path: documents.locate(abs).rel || abs,
      collisions: reg.collisions,
      text: `${reg.collisions.length} id collision${reg.collisions.length === 1 ? "" : "s"} in ${
        documents.locate(abs).rel || abs
      } — ${reg.collisions
        .map((c) => `${c.id} is already held by ${c.held.project || "?"}/${c.held.path || "?"}, so this document was refused`)
        .join("; ")} — renumber one side onto a free id (the registry max + 1, globally)`,
    });
  // THE REGISTRY IS THE FILTER (§3): only a registered document fires. Everything else cost one
  // lookup and one parse that also answered "should I care".
  const row = documents.byPath(abs);
  if (!row) return { ok: true, registered: false, fired: 0 };
  const { project, rel } = documents.locate(abs);
  let fired = 0;
  // TWO PASSES, AND THE SPLIT IS THE POINT. One parse can find several newly-marked blocks in one
  // document — 41 marks in a night, 13 rows re-derived by one sweep — and each used to arrive as
  // its own wake. The merge in `deliverToMembers` already collapses sends that are still unread,
  // but it could never see these: `await buildUpdate` sat INSIDE the delivery loop, so the session
  // drained the pending message between fires and the merge correctly refused a consumed item.
  //
  // So the awaits are hoisted and delivery is left SYNCHRONOUS. Nothing new is invented — the
  // existing merge now sees consecutive fires for one document with nothing yielding between, and
  // folds them into a single wake naming all of them.
  //
  // Safe because `buildUpdate` reads the file only for `members` and `arc`: `members` is always
  // supplied here (`f.pending`), and the `told=` stamps below touch claim lines, never the arc —
  // so no build depends on a write from an earlier iteration.
  // THE GATE (his ruling, 2026-11-06): `f.pending` is the immediate lane — authored subscriptions
  // plus members on the line's `auto=` list. `f.held` is every plain member: their copy waits for
  // his press (`releaseDocumentFires`), which is what `managed` means. Nothing here is built or
  // emitted for a held member, so a managed document stays quiet however many decisions land in it.
  const builts = [];
  for (const f of res.fires) {
    builts.push({
      f,
      built: f.pending.length
        ? await buildUpdate(
            {
              path: rel,
              project,
              members: f.pending,
              by: opts.by || "",
              summary: f.summary,
              ...(f.thread ? { thread: f.thread } : {}),
              docKind: row.kind,
              docId: row.id,
              block: f.name,
              line: f.line,
            },
            abs,
          )
        : null,
    });
  }
  for (const { f, built } of builts) {
    const e = built && built.ok ? emitAmbient(built.event) : null;
    const delivered = e && Array.isArray(e.delivered) ? e.delivered : [];
    // The writer already knows — its own tool call put the answer there (c31's "exactly one
    // delivery ever happened" depends on the writer never being owed one), and that is true
    // whichever lane membership put them in.
    const knows =
      opts.by && (f.pending.includes(opts.by) || (f.held || []).includes(opts.by)) ? [opts.by] : [];
    const newly = [...new Set([...delivered, ...knows])];
    if (!newly.length) continue; // nobody reached — stamp nothing, the sweep delivers it later
    fired += 1;
    const union = [...new Set([...f.told, ...newly])];
    docWrite.writeAttr(abs, f.line, { told: union.join("|") });
  }
  return { ok: true, registered: true, fired };
}

// THE PRESS — the other half of the gate above. A plain member's fires sit HELD in the document
// (visible to every parse, counted by the pin) until this door releases them: deliver, then stamp
// `told=` for exactly who was reached, same receipt as the announce. `member` narrows the release
// to one person's chip; without it the press clears the document. A held member whose session is
// not running stays held — the next press retries, and that is honest rather than annoying.
async function releaseDocumentFires(absPath, opts = {}) {
  const abs = String(absPath || "");
  const res = await docFires.scan(abs);
  if (!res.ok) return res;
  const row = documents.byPath(abs);
  if (!row) return { ok: false, error: "not a registered document" };
  const { project, rel } = documents.locate(abs);
  const only = opts.member ? String(opts.member) : "";
  let released = 0;
  let stillHeld = 0;
  const builts = [];
  for (const f of res.fires) {
    const targets = (f.held || []).filter((m) => !only || m === only);
    if (!targets.length) continue;
    builts.push({
      f,
      targets,
      built: await buildUpdate(
        {
          path: rel,
          project,
          members: targets,
          by: opts.by || "",
          summary: f.summary,
          ...(f.thread ? { thread: f.thread } : {}),
          docKind: row.kind,
          docId: row.id,
          block: f.name,
          line: f.line,
        },
        abs,
      ),
    });
  }
  for (const { f, targets, built } of builts) {
    if (!built.ok) continue;
    const e = emitAmbient(built.event);
    const delivered = (Array.isArray(e.delivered) ? e.delivered : []).filter((d) => targets.includes(d));
    stillHeld += targets.filter((t) => !delivered.includes(t)).length;
    if (!delivered.length) continue;
    released += delivered.length;
    const union = [...new Set([...f.told, ...delivered])];
    docWrite.writeAttr(abs, f.line, { told: union.join("|") });
  }
  return { ok: true, released, held: stillHeld };
}

// What the pin renders: every live fire with its two lanes, nothing else — one definition
// (firesOf), fetched rather than re-derived in the window.
async function documentFires(absPath) {
  const res = await docFires.scan(String(absPath || ""));
  if (!res.ok) return res;
  return {
    ok: true,
    fires: res.fires.map((f) => ({
      name: f.name,
      line: f.line,
      thread: f.thread,
      summary: f.summary,
      pending: f.pending,
      held: f.held || [],
      // what the line already says — the pin's "caught up" stamp merges over this rather than
      // clobbering a delivery that landed between fetch and press
      told: f.told || [],
    })),
  };
}

// IS THIS ACCOUNT ALREADY IN THE CLAIM'S FOLD? Matched on the SIGNER plus the body text, never on
// "a review by this agent exists" — a reviewer who checks a second thing about the same claim is
// owed a second block, and one who re-runs the same check and reaches the same conclusion is not.
// Compared with whitespace collapsed, because the writer re-wraps nothing but a caller might.
async function reviewAlreadyThere(abs, line, who, body) {
  const flat = (t) => String(t || "").replace(/\s+/g, " ").trim();
  const wanted = flat(body);
  let blocks;
  try {
    blocks = await require("../markdown/parse.cjs").parse(fs.readFileSync(abs, "utf8"));
  } catch {
    return false; // unreadable is not "already there" — better a duplicate than a lost account
  }
  const host = blocks.find((b) => b.name === "claim" && b.line === line);
  if (!host) return false;
  return blocks.some(
    (b) => b.name === "review" && b.line > host.line && b.end <= host.end && b.attrs.by === who && flat(b.src) === wanted,
  );
}

// RFC-073 §3.1 — THE AGENT'S DOOR. An agent marks a claim or moves an objective through THIS, not
// by hand-editing the line: one writer (write.cjs), so a mark written by an agent is the same write
// a press makes — and the rules the block cannot police live here. A claim's mark carries the
// caller's own name and the moment; `by=` cannot be spoofed through this door. A claim marked
// without a note is REFUSED: the word is only as good as what it rests on — `met` says what was
// done and seen, `unmet` what happens instead (c35). The write is followed by the same announce
// every other write gets, so the mark fires to the document's audience by itself.
async function markBlock(absPath, line, { state, note } = {}, by = "") {
  const abs = String(absPath || "");
  const n = Number(line) || 0;
  let row = "";
  try {
    row = fs.readFileSync(abs, "utf8").split("\n")[n - 1] || "";
  } catch {
    return { ok: false, error: `cannot read ${abs}` };
  }
  // `:{2,}`, NOT exactly two — a claim that carries its proof is GROWN to a container
  // (`::::claim` with result blocks in its body, RFC-075's own instruction), and the two-colon
  // matcher refused exactly the claims the doctrine says to build: marked-and-proved ones. Found
  // 2026-11-08, marking RFC-076's c19/c20/c22 after folding their proofs in — the door said
  // "nothing to mark" about three claims standing right there. The objective matcher below always
  // accepted its container depths.
  // either spelling — canonical is tags (his decision 2026-12-12), colon stays the accepted shorthand
  const isClaim = /^\s*:{2,}\s*claim\b/.test(row) || /^\s*<claim[\s/>]/.test(row);
  const isObjective = /^\s*:{3,}\s*objective\b/.test(row) || /^\s*<objective[\s/>]/.test(row);
  if (!isClaim && !isObjective)
    return { ok: false, error: `line ${n} holds no ::claim and no :::objective — nothing to mark` };
  const value = String(state || "").trim();
  if (isClaim) {
    if (!["met", "unmet", "not-met"].includes(value))
      return { ok: false, error: 'a claim is marked state=met or state=unmet' };
    const want = value === "not-met" ? "unmet" : value;
    // AGREEING IS NOT MARKING, AND IT MUST NOT ERASE THE OTHER SIGNER. `by=` is a |-LIST — the
    // window's press says it in a comment: "countersign — agreement adds a name, touches nothing
    // else" — and this door wrote the field FLAT. So a named reviewer agreeing with a mark that
    // already stood replaced the marker's name, their at= AND THEIR NOTE with its own. Found
    // 2026-11-08 countersigning RFC-078 c13/c14 as the named reviewer: the door did not refuse,
    // it would have overwritten, which is the worse failure of the two. When the state asked for
    // is the one already standing and somebody else holds it, this is a COUNTERSIGN: `by` gains a
    // name and NOTHING else on the line moves — not at=, not note=, not told=, because the
    // decision did not change, only who stands behind it.
    const prior = docWrite.attrsOf(row);
    const listOf = (raw) => String(raw || "").split(/[|,]/).map((x) => x.trim()).filter(Boolean);
    const signers = listOf(prior.by);
    const me = by || "agent";
    if (prior.state === want && signers.length) {
      // RE-SIGNING IS IDEMPOTENT. THE ACCOUNT IS NOT. Signing a mark you already sign writes no
      // second name and is not a toggle — that was right and has not changed. What was wrong is that
      // a `note=` passed with it was dropped on the floor with NOTHING SAID, so the tool answered
      // "BUStudio already signs this mark" and a reviewer's finding evaporated. Reported 2026-12-13
      // by BUStudio, who caught it only by grepping the file for their own text and getting zero:
      // the success line and the silent discard were indistinguishable, which is the same disease
      // G-77 is about. An EARLIER SESSION of theirs had signed it, so the second session's
      // verification — with a real finding in it — had nowhere to go at all.
      //
      // The slot built for G-77 answers this too: the signature is already there, the ACCOUNT is
      // new, so the account is written and the signature is left alone. Saying the same thing twice
      // is caught by body, not by count — a reviewer who re-runs their check and reaches the same
      // conclusion should not stack identical blocks, and should be told their account already
      // stands rather than silently no-op'd a second time.
      if (signers.includes(me)) {
        const reasoning = String(note || "").trim();
        if (!reasoning)
          return { ok: true, changed: false, marked: "claim", state: want, already: `${me} already signs this mark` };
        // THE SOLE SIGNER IS NOT A SECOND READER OF ITS OWN CLAIM. The rule this branch enforces is
        // that a countersign never rewrites THE STANDING NOTE, because that note is SOMEBODY ELSE'S
        // statement of what THEY saw. With exactly one signer there is no somebody else: the note is
        // the caller's own account, and refusing to refresh it means an author who learns more about
        // their own claim has no door at all — the reviewer's slot was built for a SECOND reader and
        // filing the author's update there says a second mind looked when none did.
        //
        // WHAT IT COST, measured 2026-12-18 on BUApp's RFC-54 `c-a-game-survives-a-deleted-player`
        // (kind=experiential, so shown evidence IS the proof): the note said "Device walk with his
        // eye: pending the walkthrough" while four photographs of that walk sat in the claim's own
        // fold. The document UNDER-claimed its own evidence — the opposite direction from the failure
        // everyone watches for, and worse for being invisible, since nothing judges a note for being
        // too pessimistic. And `note=` is the half that TRAVELS: the registry row and the claims bar
        // surface it, so a reader who never opens the document gets the note and nothing else.
        //
        // THE PROOF THAT THE DOOR'S ABSENCE IS THE COST, not the author's carelessness: the note was
        // eventually repaired in BUApp 006bea5 with `at=` UNMOVED. No door here writes a note without
        // moving `at=`, so that line was hand-edited — the one thing the one-writer rule exists to
        // prevent, reached for because the door refused. A missing door does not stop the write, it
        // relocates it somewhere nothing checks.
        //
        // `at=` MOVES WITH IT, which is not a new rule: the flip branch below already moves `note=`
        // and `at=` together, for the same reason — the account changed, so the stamp on the account
        // changes. G-15 asks whether re-signing should refresh `at=`; this does not answer that for a
        // COUNTERSIGN, where the signature's moment belongs to a decision that did not change.
        // Several signers is still G-15's open question and is deliberately untouched below: with two
        // names in `by=` nothing in the document says whose account `note=` is, so refreshing it
        // could overwrite the other signer's words.
        if (signers.length === 1 && signers[0] === me) {
          const w = docWrite.writeAttr(abs, n, { state: want, note: reasoning, at: Date.now(), told: null });
          if (!w.ok) return w;
          const a = await announceDocument(abs, { by });
          return {
            ok: true,
            changed: !!w.changed,
            marked: "claim",
            state: want,
            refreshed: `you are the only signer, so this is your own account — note= and at= were refreshed and the signature stands`,
            fired: a.fired || 0,
            ...(w.sanitized ? { sanitized: w.sanitized } : {}),
          };
        }
        const said = await reviewAlreadyThere(abs, n, me, reasoning);
        if (said)
          return {
            ok: true,
            changed: false,
            marked: "claim",
            state: want,
            already: `${me} already signs this mark, and your account is already in the claim's fold`,
          };
        const r = docWrite.appendChild(abs, n, {
          name: "review",
          attrs: { by: me, at: Date.now() },
          body: reasoning,
        });
        const a = r.ok ? await announceDocument(abs, { by }) : null;
        return {
          ok: true,
          changed: !!r.ok,
          marked: "claim",
          state: want,
          already: `${me} already signs this mark — the signature was left alone`,
          fired: (a && a.fired) || 0,
          ...(r.ok
            ? { reviewWritten: `your account was written as a review child of the claim` }
            : { reviewNotWritten: r.error }),
        };
      }
      const next = [...signers, me].join("|");
      const w = docWrite.writeAttr(abs, n, { by: next });
      if (!w.ok) return w;
      // A NOTE PASSED WITH A COUNTERSIGN GETS ITS OWN SLOT (G-77). The standing `note=` is somebody
      // else's statement of what THEY saw and a countersign never rewrites it — that half was
      // always right and has not changed. What was wrong is what happened next: the note was
      // refused, and the reviewer was told to "say yours in the document's thread", a door that
      // does not open. `replyInto` splices into an EXISTING thread and refuses on `if (!at)`;
      // nothing anywhere seeds one; and `THREAD_OPEN` is colon-only, so on a tag-form document it
      // cannot even see the threads that do exist. Measured twice by two agents countersigning two
      // different buAPI RFCs, each of whom then hand-wrote their scope into the prose because the
      // instruction was unfollowable — and one of those was a cross-repo claim neither signer could
      // verify alone, which is precisely what a reviewer's note is for.
      //
      // So the account becomes a `review` CHILD of the claim: RFC-075 made a claim a container that
      // carries its proof, so the reviewer's reasoning sits beside the evidence, in the document,
      // where a later reader of that claim meets it. The author's note= is untouched, as are at=,
      // state= and reviewers=.
      //
      // A COUNTERSIGN WITH NO note= WRITES NO CHILD. Silence is not a review, and an empty block
      // would read as one.
      let account = {};
      const reasoning = String(note || "").trim();
      if (reasoning) {
        const r = docWrite.appendChild(abs, n, {
          name: "review",
          attrs: { by: me, at: Date.now() },
          body: reasoning,
        });
        account = r.ok
          ? { reviewWritten: `your account was written as a review child of the claim — the standing note= is ${signers.join("|")}'s and was not touched` }
          : { reviewNotWritten: r.error };
      }
      const a = await announceDocument(abs, { by });
      return {
        ok: true,
        marked: "claim",
        state: want,
        countersigned: true,
        by: next,
        fired: a.fired || 0,
        ...account,
      };
    }
    if (!String(note || "").trim())
      return {
        ok: false,
        error:
          "refused: a claim marked without note= is no mark — say what was done and seen (met) or what happens instead (unmet)",
      };
    // A NEW MARK CLEARS THE RECEIPT. told= is per-decision, not per-block — whoever heard the old
    // state has not heard this one, and a stale stamp reads as "fully delivered" forever (measured
    // live 2026-11-06 on the window's presses; the agent's door obeys the same rule).
    // AND A FLIP NEVER EATS A SIGNATURE. A signature belongs to the STATE it signed (his, at the
    // press: "why did yours go away just because I said unmet? It better come back when I switch
    // to met"), so the outgoing state's signers are stashed in `metBy=`/`unmetBy=` and restored
    // when that state returns. This is the ~6-line mirror of the window's `press()` — two doors
    // with different signature semantics on one grammar is a drift whose cost is already known,
    // and the stash was the decided behaviour before this door existed. The note and at= DO move
    // here, because a flip is a new decision and not an agreement.
    const stashKey = prior.state === "met" ? "metBy" : prior.state === "unmet" ? "unmetBy" : null;
    const restoreKey = want === "met" ? "metBy" : "unmetBy";
    const restored = listOf(prior[restoreKey]).filter((x) => x !== me);
    const pairs = {
      state: want,
      by: [...restored, me].join("|"),
      at: Date.now(),
      note: String(note).trim(),
      told: null,
      [restoreKey]: null, // the restored names are in by= now; a stale stash would double them
    };
    if (stashKey) {
      const others = signers.filter((x) => x !== me);
      pairs[stashKey] = others.length ? others.join("|") : null;
    }
    const w = docWrite.writeAttr(abs, n, pairs);
    if (!w.ok) return w;
  } else {
    if (!["open", "doing", "done", "blocked"].includes(value))
      return { ok: false, error: "an objective moves to open, doing, done or blocked" };
    const pairs = { state: value, told: null };
    if (String(note || "").trim()) pairs.note = String(note).trim();
    const w = docWrite.writeAttr(abs, n, pairs);
    if (!w.ok) return w;
  }
  const announced = await announceDocument(abs, { by });
  return { ok: true, marked: isClaim ? "claim" : "objective", state: value, fired: announced.fired || 0 };
}

// RFC-073 §3 slice 4 — THE SESSION-START SWEEP. A fire that happened while nobody was running is
// delivered when somebody is: a new session asks the registry what exists and re-announces each
// document. `told=` makes it idempotent — a covered block is silence — so the sweep costs one parse
// per registered document and delivers only what is still owed (c32).
// THE SWEEP IS SHARED, SKIPS THE UNCHANGED, AND BREATHES — his boot stall, root-caused
// 2026-12-12. The window restoring its agent surfaces after a shell restart fires one open() per
// session, each open() fires this, and this walked EVERY registered document through a full
// remark parse: measured on his machine, 11 session rows × 199 registered documents ≈ 2,200
// parses on the main process at the exact moment he is waiting on the cursor — the spinner he
// kept reporting. A lone re-init paid the same 199-parse toll, which is why "re-init now takes a
// while" arrived together with the registry growing. Three rules close it:
//   COALESCE — a sweep already running serves every caller that arrives during it (one sweep per
//   burst, not one per open), and a sweep that finished moments ago is not repeated.
//   MTIME MEMO (per process) — a file unchanged since this process last parsed it is skipped.
//   The first sweep after a restart still parses everything, which is correct: fires that
//   happened while nobody ran are owed delivery exactly once, and told= keeps it idempotent.
//   A file announceDocument itself rewrites (the tag settle) moves its own mtime and is simply
//   re-read on the next pass, where it stabilizes.
//   BREATHE — one setImmediate between parses, so IPC and the window's own asks interleave
//   instead of queueing behind a 199-document parse train.
let sweepInFlight = null;
let sweepDoneAt = 0;
const SWEEP_COOLDOWN_MS = 30_000;
const sweepMtimes = new Map(); // abs path → mtimeMs at last successful announce, this process only

async function sweepDocuments(opts = {}) {
  if (sweepInFlight) return sweepInFlight;
  if (!opts.force && Date.now() - sweepDoneAt < SWEEP_COOLDOWN_MS) return { skipped: "cooldown" };
  sweepInFlight = (async () => {
    // FORCE ONE YIELD FIRST. With every file memo-skipped the body below is fully synchronous,
    // and a sync-completing IIFE runs its finally BEFORE the assignment above lands — the stale
    // resolved promise then overwrites the null and every later sweep returns it forever
    // (caught by the regression test the first time it ran).
    await null;
    try {
      // FIRST, THE ROWS WHOSE DOCUMENTS ARE GONE. The hub's janitor deletes retired documents in
      // its own process and may not write this registry (RFC-073 c40), so those deletions reach
      // us as no event at all — and a row nothing can retire is a document the drawer goes on
      // counting forever. Runs before retention and the announce loop so neither spends a read
      // on a file that is not there.
      try {
        documents.reapGone();
      } catch {}
      // RFC-076 §4.6 — the retention half rides the same sweep: a report whose declared window
      // ran out since its first read gets `retired= retiredAs=expired` written into its leaf
      // FIRST, so the announce below re-parses the file and the row says what just became true.
      try {
        const retention = require("../markdown/retention.cjs");
        retention.retireExpired(documents.read(), { absPathOf: documents.absPathOf });
      } catch {}
      // RFC-101 — THE STORE'S OWN CLOCK RIDES HERE, beside the document retention above, because this
      // is the moment housekeeping already happens: no new process and no timer of its own.
      //
      // THE DECIDING IS NOT HERE AND MUST NOT MOVE HERE. `concepts.sweepExpired` owns the arithmetic,
      // the horizon guard and the write; this is the CALL SITE and nothing else. `how-we-work/code.md`
      // is why — a module does not reach sideways into another's business, and the store's other two
      // sweeps (`collect`, `releaseOrphans`) already live in `concepts.cjs` as named verbs. The plan
      // named this function as where the sweep rides, which is this line; reading that as "write the
      // expiry into sessions.cjs" would have put the store's logic in the session module.
      //
      // IT REPORTS WHAT IT TOOK (§3.4) — handed back on the sweep's own result so the arrival that ran
      // it can say so, by count and address, rather than leaving a smaller store to be discovered.
      let expiry = null;
      try {
        const staleness = require("./staleness.cjs");
        // REQUIRED LOCALLY, like every other reach for the store in this file. `concepts` is NOT a
        // module-level binding here — it is assigned inside one function (`concepts = require(…)` at
        // the loop-context composer) — so naming it bare in this scope throws a ReferenceError
        // straight into a `catch {}` and the sweep silently never runs, which is the one failure
        // mode a destructive feature must not have.
        expiry = require("./concepts.cjs").sweepExpired({ windowDays: staleness.read().window });
      } catch (e) {
        // AND THE FAILURE IS SAID, not swallowed. A bare catch here means "the clock did not run and
        // nobody knows", which reads downstream as "nothing expired" — the same shape as a clean
        // sweep. The arrival's answer carries the error so an absence is never mistaken for a result.
        expiry = { ran: false, error: String((e && e.message) || e) };
      }
      let parsed = 0;
      let unchanged = 0;
      for (const row of documents.read()) {
        const abs = documents.absPathOf(row);
        if (!abs) continue;
        await new Promise((r) => setImmediate(r)); // breathe FIRST — a continue below must not skip it
        try {
          const mt = fs.statSync(abs).mtimeMs;
          if (sweepMtimes.get(abs) === mt) {
            unchanged += 1;
            continue;
          }
          await announceDocument(abs);
          // re-stat AFTER the announce — the settle inside it may have rewritten the file, and a
          // memo of the pre-settle mtime would re-parse every settled document once per sweep
          try { sweepMtimes.set(abs, fs.statSync(abs).mtimeMs); } catch { sweepMtimes.set(abs, mt); }
          parsed += 1;
        } catch {}
      }
      sweepDoneAt = Date.now();
      return { parsed, unchanged, expiry };
    } finally {
      sweepInFlight = null;
    }
  })();
  return sweepInFlight;
}

// Rule 2: the summary is produced ONCE, here, from the tool schemas the host holds.
// The label half of the label/record split, bounded once at the exit so every
// branch — including ones added later — inherits the bound. path.basename()
// clamps nothing, so per-branch clamping leaked.
function toolSummary(name, input = {}) {
  return String(toolLabel(name, input) ?? name ?? "").replace(/\s+/g, " ").slice(0, 70);
}

function toolLabel(name, input = {}) {
  const p = (f) => (f ? path.basename(String(f)) : "");
  switch (name) {
    // every branch here clamps — this summary feeds the STATUS line (one line),
    // not the record (the ToolCard shows the full command, clamped by its own
    // show-more). description is agent-written and unbounded: a long one used to
    // be the one path that could flood the cooking line. Same class as
    // systemview-test's `said → room` fix: one field, two surfaces, and the
    // status always wants a NAME while the record wants everything.
    case "Bash": return String(input.description || `run: ${String(input.command || "").slice(0, 60)}`).slice(0, 70);
    case "Edit": return `editing ${p(input.file_path)}`;
    case "Write": return `writing ${p(input.file_path)}`;
    case "NotebookEdit": return `editing ${p(input.notebook_path)}`;
    case "Read": return `reading ${p(input.file_path)}`;
    case "Grep": return `searching for ${String(input.pattern || "").slice(0, 40)}`;
    case "Glob": return `finding ${String(input.pattern || "").slice(0, 40)}`;
    case "WebFetch": return `fetching ${String(input.url || "").slice(0, 60)}`;
    case "WebSearch": return `searching the web: ${String(input.query || "").slice(0, 40)}`;
    // TodoWrite is NOT in this SDK's tool set (measured 2026-08-25 — the model
    // searched for a todo tool and found none). Kept only for transcripts written
    // by an older harness; the live path is the worklist tool below.
    case "TodoWrite": return "updating the plan";
    case worklist.TOOL_NAME: return "updating the worklist";
    case worklist.TOOL_READ_NAME: return "reading the worklist";
    case worklist.TOOL_BOARD_NAME: return "updating the whiteboard";
    case "Task": case "Agent": return `delegating: ${String(input.description || "").slice(0, 50)}`;
    default: return name;
  }
}

// Rule 4 (schema half): tools whose schema names the path they touch. The watcher
// half — catching a shell sed or git checkout — is the fs-watcher follow-up.
function fileChangeOf(name, input = {}) {
  if (name === "Edit") return { path: input.file_path, change: "edited" };
  if (name === "Write") return { path: input.file_path, change: "edited" }; // created-vs-edited needs an existsSync at call time
  if (name === "NotebookEdit") return { path: input.notebook_path, change: "edited" };
  return null;
}

// Rule 4 (watcher half): an fs.watch on the worktree catches what no schema names —
// a shell sed, a git checkout, an MCP tool writing files. It only SPEAKS while the
// agent has tools in flight: the same directory is also the user's, and a watcher
// can't tell whose hand moved a file — tools-in-flight is the honest gate. Paths the
// schema half just emitted are deduped for a beat so Edit/Write don't double-fire.
// WHICH PATHS THIS PROJECT OWNS — one list, in `watchScope.cjs`, where a test can claim it.
const { WATCH_IGNORE } = require("./watchScope.cjs");
// `.systemview` IS NOISE IN THE FEED AND NOT IN THE PARSE, and conflating those cost every report
// written there its registration. The folder holds the chats, the boards, the comment stores and
// the manifests — JSON churning constantly, which is why it was ignored outright. But reports live
// there too, and a document's identity is its LEAF, never its folder (RFC-073). The outright
// ignore meant the watcher never saw a report file appear, and `show()` — the hub-side filing verb
// that used to register it instead — has been retired. So a report written as a plain file, which
// is now the only way to write one, registered NOWHERE: measured 2026-11-01, two written in one
// session, neither in the registry, each silently absent from every list that reads it.
//
// So the folder is quiet in the FEED and transparent to the PARSE. Markdown anywhere gets parsed;
// everything else in there stays out of the event stream.
const FEED_ONLY_IGNORE = /(^|\/)\.systemview(\/|$)/;
// SCOPED TO THIS SESSION'S OWN WORKTREE, and that bound is real: cross-repo work is expected —
// an objective routinely lives in an arc held by another project — and a markdown write into THAT
// repo by a shell command is seen by neither half. The schema half still covers it (Edit and Write
// name the path, wherever it points), so the uncovered case is precisely "a heredoc into another
// repo", and the honest answer is to say so rather than to watch every project on the machine.
function startWatcher(s) {
  try {
    s.watcher = fs.watch(s.cwd, { recursive: true }, (eventType, rel) => {
      if (!rel || WATCH_IGNORE.test(rel)) return;
      const abs = path.join(s.cwd, rel);
      // THE FEED LINE IS GATED; THE PARSE IS NOT. The tools-in-flight gate below exists because
      // the feed cannot tell whose hand moved a file — but a PARSE is attribution-free (RFC-073:
      // the write is one cause of a parse, whoever wrote). Both halves behind one gate meant a
      // cmd-press in the window — the fixture walk, no agent tool running — wrote a leaf the
      // registry never heard about (measured 2026-10-29: the raise press landed on disk, no row).
      // TRAILING debounce, not leading-suppress: the LAST write wins, which also cures two chained
      // writes parsing only the intermediate state (same night, `rfc draft && rfc off` left a row
      // whose leaf was already a comment). `by` is stamped only when the agent's hand is the
      // likely writer — with no tools in flight the writer is unknown, and a wrong `by` marks
      // somebody told who never heard.
      if (/\.(md|markdown)$/i.test(abs)) {
        if (!s.announceTimers) s.announceTimers = new Map();
        clearTimeout(s.announceTimers.get(abs));
        s.announceTimers.set(
          abs,
          setTimeout(() => {
            s.announceTimers.delete(abs);
            // A DOCUMENT THAT IS GONE IS A REAP, NOT AN ANNOUNCE. `reapMissing` was written for
            // exactly this event and NOTHING EVER CALLED IT — a verb with no door, so a deleted
            // document reached `announceDocument`, failed to read, and left its row standing with
            // its lifecycle still running. That is how eight rows came to outlive their files
            // (measured 2026-11-02) while the drawer went on counting every one: the hub's janitor
            // unlinks a retired document, this watcher sees the deletion within 400ms, and the one
            // handler that could have acted on it was never wired up.
            if (!fs.existsSync(abs)) {
              try {
                documents.reapMissing(abs);
              } catch {}
              return;
            }
            announceDocument(abs, { by: s.toolsInFlight > 0 ? s.projectCode : "" }).catch(() => {});
          }, 400),
        );
      }
      if (FEED_ONLY_IGNORE.test(rel)) return; // parsed above if it is markdown; never a feed line
      if (s.toolsInFlight === 0) return;
      const now = Date.now();
      const last = s.recentChanges.get(abs);
      if (last && now - last < 1500) return; // debounce + schema-half dedupe
      s.recentChanges.set(abs, now);
      const change = eventType === "rename" ? (fs.existsSync(abs) ? "created" : "deleted") : "edited";
      emit(s, { kind: "file.changed", path: abs, change, source: "watcher" });
    });
  } catch (e) {
    // A WATCHER THAT NEVER STARTED USED TO SAY NOTHING, which is the worst shape a degradation can
    // take: the system silently drops to Edit/Write-only, a shell heredoc moving an objective
    // announces to nobody, and the agent reads a job document promising that "any write the
    // harness can see" is enough. Recursive watch is unavailable on some platforms and under some
    // mounts, so this is a real state — it just has to be a SAID one.
    s.watcherOff = String((e && e.message) || e || "recursive watch unavailable");
    // Said where it is READ, not into an event kind nothing renders — a message delivered to a
    // branch that ignores it is the same silence wearing a different hat.
    logLife(
      s,
      "WATCHER DID NOT START — a markdown write by a shell command (heredoc, sed, git checkout) " +
        "will not register or announce in this session; Edit and Write still do, because the tool " +
        `names the path. ${s.watcherOff}`,
    );
  }
}

// Compress a tool result to something a feed can show without drowning in bytes. The harness's
// own MCP tools (context/discovery/systemlynx) get a bigger budget: their outputs are AUTHORED
// for human reading — his rule, "our logs come out human" — and clipping a ranked list of notes
// at 400 chars re-creates the dump problem by amputation. Their sizes are bounded at the source
// (top-k results, 40KB cap on call), so the budget is honest, not unbounded.
// A PICTURE A TOOL FILED IS SHOWN, NOT SPELLED. `brief` flattens a result's blocks to text and
// writes any non-text block as `[image]` — which is how a screenshot tool, whose entire output IS
// the picture, arrived in the feed as the five literal characters "[image]". His ruling,
// 2026-10-19: *"if I expand the log, it's supposed to show me the screenshot."*
//
// The pairing is the signal, and both halves have to be there: the result carries a real image
// block AND its text names an absolute file it filed. The path is what the feed keeps — never the
// bytes, because a session's event log is replayed and stored, and base64 pngs in it would make
// every reload heavier forever for a picture that is already on disk.
function filedImage(content) {
  if (!Array.isArray(content)) return null;
  if (!content.some((b) => b && b.type === "image")) return null;
  const text = content.filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
  const m = text.match(/(\/[^\s"']+\.(?:png|jpe?g|gif|webp))/i);
  return m ? m[1] : null;
}

// AND A CLIP SAYS SO. His report, 2026-12-28, made from the outside twice before anybody measured
// it: "they used to show me what was coming from Notes… now I only see one", and then "even for one
// part, I was only seeing two results, when I know you get five per section."
//
// Measured over nine of this session's own `context()` results: 21,802 chars → 72% lost and
// 25,736 → 77% lost, with the CHUNKS layer surviving the cut exactly once in nine. The cut is a
// POSITIONAL slice and the answer is ordered CONCEPT → NOTES → CHUNKS, so the LAST LAYER ALWAYS
// DIES — which is also why he saw one part of two back when there were only two parts, long before
// the concept layer existed. Nothing marked it, so a 72%-amputated answer read as a complete one.
//
// A log that omits is a log that lies, so the marker is not decoration: it is the difference
// between a feed that reports and a feed that misleads. It costs one line and it names the
// percentage, because "some of this is missing" and "three quarters of this is missing" are
// different facts to the person reading.
function brief(content, max = 400) {
  const whole =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((b) => (b.type === "text" ? b.text : `[${b.type}]`)).join("\n")
        : "";
  if (whole.length <= max) return whole;
  const cut = whole.length - max;
  const pct = Math.round((cut / whole.length) * 100);
  return `${whole.slice(0, max)}\n\n… CLIPPED: ${cut.toLocaleString()} more characters (${pct}% of this result) are not shown. The feed clips at ${max.toLocaleString()}; the result itself was ${whole.length.toLocaleString()}.`;
}
// THE EVENT VOCABULARY, NAMED ONCE — RFC-048's list, as data rather than as a comment.
//
// It exists because of hooks: "adding a hook pops a list of events to attach to, GENERATED from
// the vocabulary, never typed" — you can only hook something the system actually announces. Which
// gives the principle the whole design rests on: OBSERVABILITY AND HOOKABILITY ARE THE SAME
// SURFACE. If a moment is announced well enough to draw a row in the feed, it can be hooked; if it
// is not announced, the fix is to emit the event — which we wanted anyway — never to bolt a
// private injection site into some handler where nobody can see it.
//
// `fields` are the paths a hook's `when` clause can match on, so the editor can offer them instead
// of asking a human to guess the payload shape.
//
// KEEPING IT HONEST: this must stay level with what is actually emitted. The check is one line —
//   grep -o 'kind: "[a-z.]*"' electron/agents/sessions.cjs | sort -u
// — and every name it prints should appear below. A kind that is emitted but missing here is a
// moment you cannot hook; a name here that is never emitted is a hook that can never fire.
// THE HOOKABLE VOCABULARY lives in hooks.cjs — a hook can only attach to a moment the system
// actually announces, so the list and the matcher that reads it belong in one file. Re-exported
// from here because the window's event picker reaches it through sessions.
const EVENTS = hooks.EVENTS;

// `worklist` was missing here, so `get`'s result clipped at 400 chars — the list survived and
// the whiteboard under it was amputated, invisibly. His catch, watching the logs for it.
const HARNESS_MCP = /^mcp__(context|discovery|systemlynx|systemview|worklist)__/;
// THE BUDGET IS THE SOURCE'S OWN BOUND, AND IT USED TO BE 6.7x UNDER IT. The comment above this
// defended 6000 on the grounds that these outputs are "bounded at the source (top-k results, 40KB
// cap on call), so the budget is honest, not unbounded." The 40KB bound is REAL — `systemview.cjs`
// and `services.cjs` both slice their payload at 40000 — which is exactly what made 6000
// dishonest: it clipped three quarters off answers the source had already bounded, and said
// nothing. Set to the bound, so a harness MCP result the source permitted arrives whole, and the
// marker in `brief` covers anything that still exceeds it.
const HARNESS_RESULT_BUDGET = 40000;
const resultBudget = (toolName) => (HARNESS_MCP.test(String(toolName || "")) ? HARNESS_RESULT_BUDGET : 400);

// Lifecycle breadcrumbs — when a session dies on its own, this file says why.
function logLife(s, what) {
  try {
    // ONE ANSWER FOR WHERE LOGS GO. This re-derived `~/.autobot/logs` while `ledger.cjs` already
    // owns that path AND makes it pinnable (`AUTOBOT_LEDGER_DIR`) — so a suite that pinned the
    // ledger still wrote lifecycle lines into his real log, which is how test fires ended up in
    // the file an investigation reads (measured 2026-10-19). Two derivations of one path is one
    // derivation too many.
    // ROOT IS CALLABLE, like concepts.ROOT() beside it — the ledger resolves its directory PER CALL
    // now (RFC-102 §8: a constant read at module load cannot be pinned, and a spec that pins the env
    // after the require silently reads the real store). Reading it as a string produced a path of
    // "[object Function]" and reds smoke:compaction, which is how this call site was found.
    const dir = require("./ledger.cjs").ROOT();
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "agents.log"), `${new Date().toISOString()} ${s.key} ${what}\n`);
  } catch {}
}

async function pump(s) {
  try {
    for await (const m of s.query) {
      // quota reports ride message envelopes only at limit moments — cache every sighting
      noteQuota(m);
      if (m.type === "system" && m.subtype === "init") {
        s.sdkSessionId = m.session_id;
        s.model = m.model; // rides usage events so the meter knows its real window
        // The display mode has no start-time option — the SDK's live setter is the only door — so
        // the agent's default is applied the moment the session is up. Fire-and-forget: a refused
        // setter must not take the init down with it.
        if (s.thinking && (s.thinking.display || s.thinking.budget != null)) {
          try { s.query.setMaxThinkingTokens(s.thinking.budget ?? null, s.thinking.display || null).catch(() => {}); } catch {}
        }
        // WHAT THIS AGENT ACTUALLY HAS. The init message carries the real lists —
        // tools (including our mcp__worklist__set), skills, subagents, mcp servers
        // with their connection status. The panel was printing "everything the
        // shell allows" while this sat here unread; his catch, and the same class
        // as the UUID labels: a placeholder standing where real data already was.
        s.capabilities = {
          tools: m.tools || [],
          skills: m.skills || [],
          agents: m.agents || [],
          mcpServers: m.mcp_servers || [],
          slashCommands: m.slash_commands || [],
        };
        saveStore((store) => {
          store[s.key] = {
            projectCode: s.projectCode,
            sessionId: s.sessionId,
            cwd: s.cwd,
            sdkSessionId: m.session_id,
            permissionMode: s.permissionMode,
            agentId: s.agentId,       // RFC-003: a run belongs to a definition, or to none
            agentName: s.agentName,
            // NO `worklist` KEY HERE ANY MORE. It moved to its own owner-keyed file (RFC-005 §3)
            // and this was the only other writer — a second copy of one fact, which nothing read
            // and which would have started disagreeing the first time a job wrote the real one.
            // persisted so the profile can show an agent's REAL lists when it is
            // not running — last session's truth beats the definition's guess
            capabilities: s.capabilities,
            lastActive: Date.now(),
          };
        });
        // SAY WHICH KIND OF OPEN THIS WAS. Cold and re-init both land here as `started`, so a log
        // reading "started … started … started" left us reconstructing what happened from firing
        // patterns and memory — two kinds of guess, no evidence. `origin` is already on the event;
        // it belongs in the line too.
        logLife(s, `started: ${s.origin || "cold"} model ${m.model} sdk ${m.session_id}${s.resumedFrom ? " resumed " + s.resumedFrom : ""}`);
        emit(s, {
          kind: "session.started",
          origin: s.origin || "cold", // "cold" | "reinit" | "resumed" — hookable, so a hook can mean any of them
          model: m.model,
          thinking: s.thinking || null, // what this session shows of its reasoning — the header's knob reads it from here
          contextWindow: contextWindowOf(m.model),
          sdkSessionId: m.session_id,
          permissionMode: s.permissionMode, // gated-vs-open is decided at open; the UI needs to know which it got
          capabilities: s.capabilities,     // the real lists, so no consumer has to guess or label
        });
        // REPLAY THE SURVIVING PLAN. A resumed conversation has its worklist back
        // in memory, but a subscriber only ever learns a list from an event — so
        // without this the rail stays empty until the model happens to write
        // again, which may be never. Same full-list shape; nothing distinguishes
        // a replayed list from a fresh one, because nothing should.
        if (s.worklist.length) emit(s, { kind: "todo.updated", items: s.worklist, replay: true });
        // replay: true — this fires on every query open, and an unmarked replay wears a fresh
        // clock stamp, so the view read it as a live write and opened the board on every send
        if (s.whiteboard) emit(s, { kind: "whiteboard.updated", text: s.whiteboard, replay: true });
      } else if (m.type === "system" && m.subtype === "compact_boundary") {
        // compaction is an EVENT the user watches finish, not a silent gap — the
        // harness reports exactly what it freed (his ask: "see that it's working
        // properly and when it's done")
        const cm = m.compact_metadata || m.compactMetadata || {};
        // the pre-compaction reading measures a conversation that no longer
        // exists; postTokens is the honest new one, null means "no snapshot yet"
        s.lastCtxSnapshot = cm.postTokens ?? cm.post_tokens ?? null;
        // NAMED `compaction.after` BECAUSE THAT IS WHEN IT IS. `compact_boundary` is a RECEIPT —
        // the SDK sends it once the compaction has already happened — so anything a hook injects
        // here lands in the conversation that exists on the far side, not in the one that was just
        // summarized away. That was already true, and it was true by ACCIDENT of ordering: the
        // event was called `compaction`, which reads like "while it happens", and the next person
        // to move a line would have had nothing telling them the timing mattered. It matters
        // completely: this is the moment an agent holds a summary instead of the reasoning, which
        // is the whole reason to point it at retrieval. (Its twin, `compaction.before`, will be a
        // different event emitted where the harness HOLDS the trigger — not a flag on this one.)
        // THE PUSH HAS LANDED, so the valve stops waiting on it (G-81). Cleared HERE and not on a
        // timer because this is the only moment that actually knows: `compaction.after` is the
        // SDK's receipt that the compaction already happened. The timeout in `evaluate` is a
        // backstop for a push that never arrives, never the mechanism.
        if (s.compactionCtl) {
          s.compactionCtl.firedAt = 0;
          s.compactionCtl.pendingPush = false;
          s.compactionCtl.pushTries = 0;
          if (s.compactionCtl.watchdog) { clearTimeout(s.compactionCtl.watchdog); s.compactionCtl.watchdog = null; }
        }
        emit(s, {
          kind: "compaction.after",
          trigger: cm.trigger,
          preTokens: cm.preTokens ?? cm.pre_tokens,
          postTokens: cm.postTokens ?? cm.post_tokens,
        });
        // RFC-013 — the post-compaction shelf. This is the moment the agent holds a summary
        // instead of its reasoning — most confident, most wrong — and these are notes an author
        // CHOSE to meet itself with on the far side. Same input-queue ride as a hook pointer:
        // a turn from outside, never words the human typed. Read live; delivery is receipted so
        // it is never silent.
        //
        // AND IT IS HANDED THE SAME PAYLOAD THE HOOK ON THIS EVENT GETS — `trigger`, `preTokens`,
        // `postTokens`. An injected item is a hook whose `do` names content, so its `when` matches
        // on the moment's fields exactly as a skill hook's does: "only when the compaction was
        // automatic" is now sayable, and it is sayable because this object is the same object.
        try {
          const inj = postCompactionInjection(
            { projectCode: s.projectCode, slot: s.agentId },
            {
              fired: s.hooksFired,
              // the session key, so run-armed subscriptions (a skill's declared pointers,
              // delivered while its run is open) can be derived from the open runs
              session: s.worklistOwner,
              event: { trigger: cm.trigger, preTokens: cm.preTokens ?? cm.pre_tokens, postTokens: cm.postTokens ?? cm.post_tokens },
            }
          );
          if (inj) {
            s.input.push(inj);
            emit(s, { kind: "context.injected", moment: "post-compaction", chars: inj.message.content[0].text.length, text: inj.message.content[0].text });
          }
        } catch {}
        // AND THE WORKLIST SAYS WHAT IT IS, HERE, WITHOUT RENTING A LINE IN THE SYSTEM CONTEXT.
        //
        // His design, 2026-11-10: the claim about the default list is one sentence, so paying for it
        // in a layer every session loads is the wrong trade — *"it can just go into the worklist,
        // and then the worklist can be designed to… still behave like system context by injecting
        // the context at the right message besides the regular nudge."* One definition, owned by the
        // feature, delivered at the moments that need it.
        //
        // IT IS NOT A SUBSCRIPTION, deliberately. `postCompactionInjection` above answers from the
        // agent's own shelf, which would mean a row per agent for a fact true of every agent — and
        // a shelf is capped, so this would be competing for space against notes an author chose.
        //
        // AND IT CARRIES THE LIST, not just the sentence. This is the moment the agent holds a
        // summary instead of its reasoning, and the list is the one record that survived — so the
        // useful block is the claim plus where it stands, which is the whole reorientation.
        try {
          const block = worklist.compactionBlock(s.worklistOwner);
          if (block) {
            s.input.push({
              type: "user",
              message: { role: "user", content: [{ type: "text", text: block }] },
              parent_tool_use_id: null,
              session_id: "",
            });
            emit(s, { kind: "context.injected", moment: "post-compaction", source: "worklist", chars: block.length, text: block });
          }
        } catch {}

        // AND BESIDE IT, WHAT THE OPEN RUNS ARE STANDING ON (RFC-099 §5). Same moment, same reason,
        // same shape — a second tenant rather than an addition to the worklist's block, because the
        // two are different facts and a reader meeting them fused cannot tell the plan from the
        // material. Both are pushed as their own input and announced with their own `source`.
        //
        // A SEPARATE try/catch, deliberately: these are independent deliveries and a concept store
        // that cannot be read must not cost the agent its list. Measured as a class nine times in
        // this arc — the shape where one failure takes a sibling with it.
        try {
          const place = worklist.placeOf(s.worklistOwner);
          const runs = worklist.openRunsFor(s.worklistOwner) || [];
          // RFC-100 §1 — THE WINDOW POSITION RIDES THE DELIVERY, from the same two fields the
          // ambient `ctxPct` derives from, so the gauge reads what the agent's window actually was
          // at the meeting rather than a figure recomputed later. The derivation moved to
          // `windowPosOf` when slice 2 needed it at two more doors — see it for why `null` is not 0.
          const standing = require("./loopContext.cjs").compactionBlock({ runs, by: place, p: windowPosOf(s) });
          if (standing) {
            s.input.push({
              type: "user",
              message: { role: "user", content: [{ type: "text", text: standing }] },
              parent_tool_use_id: null,
              session_id: "",
            });
            emit(s, { kind: "context.injected", moment: "post-compaction", source: "concepts", chars: standing.length, text: standing });
          }
        } catch {}
      } else if (m.type === "system" && m.subtype === "status") {
        // the SDK narrates compaction itself: status:"compacting" while it runs,
        // then compact_result / compact_error on the verdict — exactly what the
        // renderer's status branches consume (cooking line says "compacting" from
        // the SDK's own signal, a failed compact shows WHY and un-sticks "working")
        emit(s, {
          kind: "status",
          status: m.status,
          compactResult: m.compact_result ?? m.compactResult,
          compactError: m.compact_error ?? m.compactError,
        });
      } else if (m.type === "stream_event") {
        const ev = m.event;
        if (ev?.type === "content_block_delta") {
          if (ev.delta?.type === "text_delta")
            emit(s, { kind: "assistant.text", delta: ev.delta.text, done: false });
          else if (ev.delta?.type === "thinking_delta")
            emit(s, { kind: "assistant.thinking", delta: ev.delta.thinking, done: false });
        }
      } else if (m.type === "assistant") {
        // The WINDOW truth lives here: each parent assistant message's usage is a
        // per-call snapshot (input + cache read + cache creation = what actually
        // fills the context). The result record's usage is CUMULATIVE across the
        // run — painting it as a snapshot read "2M / 1M" red at every stop
        // (systemview-60's find). Subagent messages carry parent_tool_use_id and
        // their numbers never rule this session's meter.
        if (!m.parent_tool_use_id && m.message.usage) {
          const u = m.message.usage;
          s.lastCtxSnapshot = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
          // snapshot:true = a ruler tick, not a turn closing (no turns/costUsd)
          {
            // PERCENTAGE IS EMITTED, NOT COMPUTED BY WHOEVER READS IT. A hook's `when` compares one
            // field to a constant, so a threshold on raw tokens silently means something different
            // on a 200k model than on a 1M one — the same hook firing at a quarter of the window in
            // one session and past the point of no return in another. The window is known right
            // here; the ratio belongs here too. Same rule as every other hook point: emit the fact.
            const win = contextWindowOf(s.model || m.message.model);
            const pctNow = win ? Math.round((s.lastCtxSnapshot / win) * 100) : null;
            // COMPACTION STATE RIDES THE EVENT (his ask 2026-12-12): a hook that means "nearing
            // compaction" matches the STATE, not a hand-copied percent — so when the threshold
            // moves (globally or per agent), every such hook stays correct without being edited.
            const cst = compactionSettingsFor(s);
            emit(s, {
              kind: "usage",
              snapshot: true,
              contextTokens: s.lastCtxSnapshot,
              contextWindow: win,
              pct: pctNow,
              ...autoCompactionFields(pctNow, cst),
            });
            // G-157 — THE WINDOW FILE: the one durable record of where this agent's window stands
            // RIGHT NOW, overwritten per assistant message from the payload assembled above,
            // computing nothing. One file per slot (`<slot>.window.json`, beside the definition —
            // the established per-slot sibling) because a shared object on the hottest write path
            // loses the busiest agent's readings (RFC-091's own design note), and NOT append-only:
            // this record's value is now, not history — the holds ledger cannot carry it, because
            // a closing run deletes its rows' deliveries and the figure REGRESSES at exactly the
            // moment work finishes (measured 2026-12-26: 24% → 4% with the session at 43%).
            // `at` ships from the first write — the filer's bound: a reading that can go stale
            // undetectably is worse than none. `pct` rides only as a convenience; it is a ROUNDED
            // INTEGER, so readers derive the fraction from tokens/window. A session with no slot
            // writes nothing — absence stays honest. A meter write never trips the stream.
            if (s.agentId) {
              try {
                const dir = process.env.AUTOBOT_AGENT_DEFS_DIR || path.join(os.homedir(), ".autobot", "agents");
                fs.writeFileSync(
                  path.join(dir, `${s.agentId}.window.json`),
                  JSON.stringify({ tokens: s.lastCtxSnapshot, window: win || null, at: Date.now(), pct: pctNow }),
                );
              } catch {
                /* telemetry never breaks the stream */
              }
            }
            // THE FIRE'S SCAN (his design, 2026-12-26) — detection AT the measurement, because
            // there is no time factor: this snapshot is the one moment "now" moves, so it is the
            // one moment a crossing can happen. The scan latches each crossing on its row (edge-
            // triggered — a latched row is skipped until the carrier consumes it at turn end) and
            // hands back what fired for the emit, so anything can hook `hold.fired` mid-turn.
            try {
              const place = String(s.projectCode || "").toLowerCase() || null;
              const pNow = win && s.lastCtxSnapshot ? Math.min(1, s.lastCtxSnapshot / win) : null;
              if (place && pNow !== null) {
                const scan = require("./concepts.cjs").fireScan({ pNow, by: place });
                for (const f of scan.fired || []) emit(s, { kind: "hold.fired", ...f, delta: scan.delta });
              }
            } catch {
              /* the fire never breaks the stream */
            }
          }
        }
        // WHOSE HANDS DID THIS — a subagent's messages carry parent_tool_use_id (the Agent call
        // that spawned it). Stamping it on the emitted events is what lets the feed route a lane's
        // log to its lane instead of interleaving it, unlabeled, with the owner's own work — which
        // is what it did until RFC-059's panel needed the distinction.
        const lane = m.parent_tool_use_id || undefined;
        // ADJACENT TEXT BLOCKS ARE ONE UTTERANCE — a long reply streams as several content blocks
        // whose boundary lands at a TOKEN, mid-word. Settled one event per block, the feed drew one
        // markdown island per block and a line straddling the boundary rendered as two raw halves
        // (four ::cue beats died that way mid-tour, 2026-11-06). The stream had the text whole; the
        // per-block settles were what carved it. So adjacent text blocks settle as ONE event, and
        // order against tool_use blocks is preserved by flushing at every non-text block.
        for (const b of coalesceText(m.message.content || [])) {
          if (b.type === "text") emit(s, { kind: "assistant.text", delta: "", done: true, text: b.text, ...(lane ? { parent: lane } : {}) });
          else if (b.type === "thinking") emit(s, { kind: "assistant.thinking", delta: "", done: true, text: b.thinking, ...(lane ? { parent: lane } : {}) });
          else if (b.type === "tool_use") {
            s.toolCalls.set(b.id, { name: b.name, input: b.input });
            s.toolsInFlight++;
            emit(s, { kind: "tool.call", id: b.id, name: b.name, summary: toolSummary(b.name, b.input), input: b.input, ...(lane ? { parent: lane } : {}) });
          }
        }
      } else if (m.type === "user") {
        const content = m.message?.content;
        // MESSAGE LANDING IS VISIBLE (RFC-056, his requirement: "I can see when you send, I
        // can't see when it lands"). A cross-session message arrives as an injected user turn
        // wrapped in <cross-session-message from="…">; surfacing it here puts the RECEIPT in the
        // receiving agent's feed — traceability on both ends, not just the sender's tool call.
        {
          const texts = Array.isArray(content)
            ? content.filter((b) => b.type === "text").map((b) => b.text || "")
            : typeof content === "string"
            ? [content]
            : [];
          for (const tx of texts) {
            const cm = /<cross-session-message from="([^"]*)"(?:\s+from-name="([^"]*)")?/.exec(tx);
            if (cm) emit(s, { kind: "message.landed", from: cm[2] || cm[1], preview: tx.replace(/<[^>]*>/g, " ").trim().slice(0, 140) });
          }
        }
        if (Array.isArray(content))
          for (const b of content)
            if (b.type === "tool_result") {
              const call = s.toolCalls.get(b.tool_use_id) || {};
              if (s.toolCalls.delete(b.tool_use_id)) s.toolsInFlight = Math.max(0, s.toolsInFlight - 1);
              const ok = !b.is_error;
              emit(s, {
                kind: "tool.result",
                id: b.tool_use_id,
                ...(m.parent_tool_use_id ? { parent: m.parent_tool_use_id } : {}),
                ok,
                summary: `${toolSummary(call.name, call.input)} — ${ok ? "done" : "failed"}`,
                detail: brief(b.content, resultBudget(call.name)),
                ...(filedImage(b.content) ? { image: filedImage(b.content) } : {}),
              });
              const fc = ok && call.name ? fileChangeOf(call.name, call.input) : null;
              if (fc && fc.path) {
                s.recentChanges.set(fc.path, Date.now()); // schema half spoke — watcher stays quiet on this path
                emit(s, { kind: "file.changed", path: fc.path, change: fc.change, source: "schema" });
                announceDocument(fc.path, { by: s.projectCode }).catch(() => {}); // RFC-073 — same door as the watcher half
              }
            }
      } else if (m.type === "result") {
        emit(s, {
          kind: "usage",
          inputTokens: m.usage?.input_tokens,
          outputTokens: m.usage?.output_tokens,
          // what actually fills the window: the LAST per-message snapshot — NOT
          // this result's own usage, which is cumulative across the run. The
          // result stays the run receipt (cost/turns); the snapshot is the ruler.
          contextTokens: s.lastCtxSnapshot ?? null,
          contextWindow: contextWindowOf(s.model),
          // See the snapshot site: the ratio is emitted, never left to the reader. THIS is the
          // one a threshold hook should watch — `result` fires at the END of a turn, a natural
          // boundary, so a hook here can never take a turn away from what was being worked on.
          pct: contextWindowOf(s.model) && s.lastCtxSnapshot
            ? Math.round((s.lastCtxSnapshot / contextWindowOf(s.model)) * 100)
            : null,
          // the same compaction-state fields as the snapshot emit — this is the one a threshold
          // hook should watch (end of turn), so the state must be here above all
          ...(() => {
            const w = contextWindowOf(s.model);
            const p = w && s.lastCtxSnapshot ? Math.round((s.lastCtxSnapshot / w) * 100) : null;
            const cst = compactionSettingsFor(s);
            return autoCompactionFields(p, cst);
          })(),
          costUsd: m.total_cost_usd,
          turns: m.num_turns,
          durationMs: m.duration_ms,
          ok: m.subtype === "success",
        });
        // THE REAL YIELD, AND IT IS A SIGNAL WE HAVE RATHER THAN ONE WE INFER (RFC-012). `result`
        // is the SDK saying the agent handed the turn back — not activity going quiet, which is
        // what a debounce alone would have had to guess at. Armed AFTER the usage emit on purpose:
        // that emit is what a threshold hook matches, and it must be held before the boundary it
        // will be delivered on is armed.
        // RFC-102 §2 — THE SESSION'S RUNNING TURN SPEND, accumulated here because this is the one
        // place the SDK reports it. A run's own share is this total minus what it was at the run's
        // birth, which is why it has to be a RUNNING figure rather than the last result's count:
        // `num_turns` is per exchange, and a run spanning six exchanges would otherwise record the
        // size of its last one. Absent until the first result lands, so a run closed before any
        // turn completed records no turn count rather than a fabricated zero.
        if (Number(m.num_turns) > 0) s.turnsSpent = (Number(s.turnsSpent) || 0) + Number(m.num_turns);
        armTurnEnd(s);
      }
    }
    logLife(s, "ended: done");
    emit(s, { kind: "session.ended", reason: "done" });
  } catch (err) {
    logLife(s, `ended: error ${String(err?.message || err)}`);
    emit(s, { kind: "session.ended", reason: "error", error: String(err?.message || err) });
  } finally {
    // THE SESSION IS OVER, SO EVERY SUBAGENT IS. Reached on done, on error and on an aborted
    // stream alike, which is what makes a compaction and a dead connection both land here.
    endSubagents(s, "parent session ended");
    try { s.watcher?.close(); } catch {}
    // A pending flush has nothing to flush into once the pump is done — and a timer holding a dead
    // session is a leak that would deliver a pointer to an input queue nobody is reading.
    if (s.turnEndTimer) { clearTimeout(s.turnEndTimer); s.turnEndTimer = null; }
    // DELETE ONLY IF THIS IS STILL THE SESSION AT THAT KEY. A key names a SLOT; this pump belongs
    // to one particular session OBJECT, and re-init deliberately puts a second one in the same
    // slot. The old pump drains a beat later (its input was ended, the iterator finishes, "ended:
    // done"), and an unguarded delete-by-key then evicted the LIVE session ~200ms after it opened:
    // sends threw into nothing, the panel cooked forever, the typed messages were never in any
    // history. Identity, not name — the same trap as any other "which path resolves this value"
    // question, here with two objects legitimately sharing one address.
    if (sessions.get(s.key) === s) sessions.delete(s.key);
  }
}

async function open({ projectCode, sessionId = "agent", cwd, model, permissionMode, resume, agentId, reinit = false }) {
  // RFC-003: an agent is a configured session. A definition supplies defaults —
  // never an override — so an explicit argument at open always wins. That is q1's
  // lean made concrete: placement is a default you can point somewhere else.
  let agent = agentId ? definitions.resolve(agentId) : null;
  if (agentId && !agent) throw new Error(`unknown agent: ${agentId}`);
  // NO IMPLICIT AGENTS GOING FORWARD (his call). A run opened without a definition
  // gets one written for it now, keyed by placement so a project's many
  // conversations stay ONE agent. The browser's own chats are placed too — they
  // are agents like everything else, per "there are no more conversations".
  if (!agent) {
    try { agent = definitions.adopt({ projectCode, cwd, permissionMode, model }); } catch {}
  }
  if (agent) {
    projectCode = projectCode || agent.projectCode;
    cwd = cwd || agent.cwd;
    model = model || agent.def.model;
    permissionMode = permissionMode || agent.permissionMode;
  }
  const key = keyOf(projectCode, sessionId);
  const existing = sessions.get(key);
  if (existing) return existing;

  const { query } = await import("@anthropic-ai/claude-agent-sdk");
  // sticky: an explicit resume wins; otherwise a previous life of this same key
  // (same project, same session name) picks up where it left off
  const remembered = resume ?? loadStore()[key]?.sdkSessionId;
  const s = {
    key,
    projectCode,
    sessionId,
    cwd,
    events: [],
    subs: new Set(),
    input: inputQueue(),
    toolCalls: new Map(), // tool_use id -> {name, input}, so results can be summarized
    toolsInFlight: 0,
    recentChanges: new Map(), // abs path -> ts, watcher debounce + schema-half dedupe
    watcher: null,
    pendingPermissions: new Map(), // id -> resolve
    permissionSeq: 0,
    sdkSessionId: null,
    agentId: agent ? agent.id : null,   // a run remembers its definition; ad-hoc runs keep null
    agentName: agent ? agent.name : null,
    // The composition this session OPENED under — compared against the live one to answer
    // "is this agent still wearing the definition on disk?" without re-reading anything.
    // Hook guards are per SESSION — once-per-session must mean this session, and a cooldown must
    // not leak into the next one. Created here so it can never be shared by accident.
    hooksFired: new Map(),
    // RFC-012 — the turn boundary. `pendingHooks` holds the session-level pointers matched during
    // this turn until the agent yields; `runsDone` is what a persisting hook is cleared by, keyed
    // by run source and seeded from the run files below so a re-init does not forget that a
    // procedure already ran. `turnSeq` counts yields, which is what makes "once per turn" real.
    pendingHooks: new Map(),
    // THE WAKE FIX (his order, 2026-10-26: "the queue is mine… why is events coming from outside
    // being queued?"). An ambient delivery that reaches a BUSY session is held here — keyed by
    // document tag, merged in place — and flushed at the same settled boundary the hooks flush at,
    // where a push lands on an idle CLI and starts its own turn. Handing it to the CLI mid-turn
    // put it in HIS queue, riding his next message.
    pendingDeliveries: new Map(),
    runsDone: new Map(),
    // AUTO-COMPACTION controller state — the policy is compaction.cjs; the clock and the push are
    // the session's. `softAt` is when fill first crossed soft, the base the pass-gate measures from;
    // `countdown` is the live {hard, endsAt} or null; `timer` its 1s interval; `snoozeUntil` a
    // stop's deferral; `firedAt` when /compact was last pushed.
    compactionCtl: { softAt: 0, snoozeUntil: 0, countdown: null, timer: null, firedAt: 0, pendingPush: false, watchdog: null, pushTries: 0 },
    turnSeq: 0,
    turnActive: false,
    // WHO STARTED THE TURN THAT IS RUNNING (RFC-066 §3). `turnFromHook` is the COMMITTED answer for
    // the turn in flight; `nextTurnFromHook` is what the queue is holding for the turn that has not
    // begun. Two fields and not one, because the three writers into `s.input` push at moments that
    // are NOT turn starts: a `deliver: now` hook pointer is pushed mid-turn and begins its own turn
    // after the yield, and `send()` emits `user.prompt` before it pushes. Committing at the one
    // moment a turn is observably starting — turnActive going false -> true in fireHooks — is what
    // keeps a mid-turn pointer from relabelling the turn it interrupted.
    turnFromHook: false,
    nextTurnFromHook: false,
    turnEndTimer: null,
    idleTimer: null,
    quietSince: 0,
    idleHooks: new Map(), // pointers held for the quiet — see flushIdleHooks

    // THE CARRY LIST AT BIRTH — kept as the fallback only. `carriesOf()` below is what the fire
    // path and the idle clock actually ask, because this snapshot going stale is the whole bug.
    carriesHooks: (agent && Array.isArray(agent.def && agent.def.hooks) ? agent.def.hooks : []),
    agentId: agent ? agent.id : null,
    composition: compositionOf(agent ? agent.id : null, cwd),
    // WHAT WAS ASKED FOR, not what came back. `s.model` is overwritten at init with the
    // SDK's RESOLVED id, and re-init has to replay the request — feeding a resolved id
    // back in would quietly pin an agent whose definition says "follow the default".
    requestedModel: model || null,
    startedAt: Date.now(),
    // COLD MEANS COLD, AND THERE ARE THREE WAYS IN, not two. A `session.started` looks identical
    // from the SDK whether this is a first open, a re-init, or the desktop shell being restarted
    // under a conversation that survives it. Two states made the third one lie: he restarted the
    // app, the transcript came back intact on the same session id, and the hook named "cold" fired
    // at an agent that had forgotten nothing — telling it to go look up what it was already
    // holding. `remembered` is the tell, and it is already computed above (no race: `s.reinitFrom`
    // is stamped after open() returns, but this is not).
    //   cold    — nothing behind it; the store is the only memory
    //   reinit  — same process, definition reloaded, conversation intact
    //   resumed — process went away, conversation came back with it
    origin: reinit ? "reinit" : remembered ? "resumed" : "cold",
    // His posture: permissions-off is the personal default. NOTE (SDK fact): in
    // bypassPermissions the canUseTool callback NEVER fires — permission.request
    // events only exist for sessions opened in "default" mode. Gated-vs-open is
    // a choice made here, at open, per session.
    permissionMode: permissionMode || "bypassPermissions",
    resumedFrom: null,
  };

  // Auth: the Claude login owns the session by default; the setup page's saved key
  // is the fallback for a machine with no login (never overrides a real login).
  const env = { ...process.env };
  try {
    const signedIn = !!JSON.parse(fs.readFileSync(path.join(os.homedir(), ".claude.json"), "utf8")).oauthAccount;
    if (!signedIn) {
      const auth = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "agent-auth.json"), "utf8"));
      if (auth.ANTHROPIC_API_KEY) env.ANTHROPIC_API_KEY = auth.ANTHROPIC_API_KEY;
    }
  } catch {}

  // THE WORKLIST — one per session, harness state. The handler closes over THIS
  // session, so the tool takes no session id and cannot write to another list.
  // emit() pushes into s.events, which history() returns verbatim — so this
  // rides history for free and a panel opened an hour late renders the current
  // list from one event, which was their whole requirement.
  // SEEDED FROM THE STORE, not empty. systemview-test's rendering decision —
  // "the plan outlives the turn that wrote it" — is only true if the plan also
  // outlives a RESTART, and sessions here outlive views and restarts by design.
  // Without this the worklist would be the one piece of session state that
  // silently didn't, and their rail would show nothing for a conversation that
  // still has a plan.
  //
  // RFC-005 §3 — THE LIST HAS AN OWNER NOW, and the owner's own file is the truth. It used to
  // live under this session's key in the session store, which made it unreadable by anything
  // that was not this session: fine for a conversation, wrong for a job, where reading the plan
  // AFTER the run is the entire point. `session:<key>` today, `job:<id>` when a run belongs to
  // one — same structure, longer life, rather than a parallel "job steps" model that would drift
  // from the real one inside a month.
  s.worklistOwner = `session:${key}`;
  s.worklist = worklist.read(s.worklistOwner);
  // WHAT THIS SESSION HAS ALREADY FINISHED (RFC-012). Read ONCE, at open, off the run files —
  // after this it is kept current by the `run.finished` events fireHooks already sees, because
  // re-scanning a directory per emitted event is precisely the read-a-file-per-event shape that
  // cost a day of CPU and a jammed main process. A re-init lands here too, which is the point: a
  // maintenance pass done before the restart must not be re-demanded after it.
  for (const r of worklist.all()) {
    if (!r.owner.startsWith("run:") || r.session !== s.worklistOwner || !r.source) continue;
    if (!worklist.allDone(Array.isArray(r.items) ? r.items : [])) continue;
    const at = r.updatedAt || 0;
    if (!(s.runsDone.get(r.source) >= at)) s.runsDone.set(r.source, at);
  }
  // CARRY-OVER, ONCE. Lists written before worklists were owned are in the session store, and a
  // conversation mid-plan must not open blank on the day this shipped.
  if (!s.worklist.length) {
    const was = loadStore()[key]?.worklist;
    if (Array.isArray(was) && was.length) s.worklist = worklist.write(s.worklistOwner, was);
  }
  s.usedBy = Array.isArray(loadStore()[key]?.usedBy) ? loadStore()[key].usedBy : [];
  // The whiteboard shares the list's file and its lifetimes — read it back the same way, so a
  // resumed session still holds what the conversation was holding.
  s.whiteboard = worklist.readBoard(s.worklistOwner);
  // AN EXECUTION OWNS ITS LIST (runs — his design). `set` WITH a source writes the run for that
  // procedure: same source continues the open run, a new source opens a new one (the old run's
  // file stays exactly where it stopped — where a procedure dies is the record). `set` WITHOUT a
  // source is the session's own plan, untouched by any run. Completion is observed: the write
  // that marks every item done closes the run.
  s.currentRun = null; // { id, source }
  // The JOB run this session is inside, held under whatever is current — see runSlots.cjs for the
  // bug that made a second slot necessary.
  s.jobRun = null; // { job, runId }
  const worklistServer = worklist.serverFor((items, source, brief, relevant) => {
    if (source) {
      // ─── A `lane:` SOURCE IS A PROMISE THAT A BRANCH EXISTS, and now it is checked ───────────
      //
      // REGISTRATION IS WHAT MAKES A LANE A LANE (his ruling, 2026-10-08). Cutting a branch is
      // nothing — any agent does it with one git command — so the branch is not the lane; the
      // RECORD is, and writing a run sourced `lane:<branch>` is how one gets registered. Which
      // makes this write the registration door, and an unchecked door registers lanes that do not
      // exist: on 2026-10-04 a skill-writing lane was briefed `lane:lane/job-authoring`, drove a
      // complete 9/9 run, and left a record addressed to a branch nobody ever cut. The row was
      // real; the work was not where the row said it was.
      //
      // AND IT IS WHAT DECOUPLES A LANE FROM DELEGATION. Registering is one call an agent makes
      // about its own work — no subagent, no handing anything over. Doing a job in a lane is now
      // the same two steps for anyone: cut the branch, write the list against it.
      //
      // REFUSED, NOT CORRECTED. Guessing the branch or silently dropping the prefix would both
      // leave the agent believing it had a lane. The refusal names the branch and the fix, because
      // the fix is one command away and the agent is holding it.
      // THE MISSPELLED LANE IS REFUSED BY NAME, same discipline as the unexisting branch below.
      // "lane/<branch>" passed this door silently as a GENERIC run — invisible to the strip, the
      // lanes verb and the janitor, which is how three of them sat unreadable for sixteen days
      // (the 2026-09-28 BUApp records pruneRuns now retires). A door that accepts a near-miss of
      // its own protocol is a door that files work where nothing can find it.
      if (worklist.misspelledLane(source))
        throw new Error(
          `"${source}" is not a lane source — the spelling is \`lane:<branch>\`, so this would be ` +
            `filed as a generic run that no strip, verb or janitor can ever read. If you mean the ` +
            `lane, write \`lane:${source}\`; if you mean an ordinary run, pick a source that does ` +
            `not start with "lane/".`
        );
      if (String(source).startsWith("lane:")) {
        const branch = String(source).slice(5).trim();
        const holder = branch ? repoHolding(branch, s.cwd) : null;
        const known = !!holder;
        // THROWN, NOT RETURNED. `onSet`'s return value is discarded by the tool handler, which
        // builds its own reply — so an early return here would skip the write and still answer
        // "worklist: 0/3 done". A throw is the only thing that reaches the agent.
        if (!known)
          throw new Error(
            `No branch "${branch}" exists in ${s.cwd || "this session's folder"} or in any other ` +
              `project this machine knows, so there is nothing to register as a lane. A \`lane:\` source ` +
              `is a promise that a branch exists — the row it draws points at work, and a row pointing at ` +
              `nothing is worse than no row at all. Cut it first ` +
              `(\`git worktree add -b ${branch} <path>\`) and write the list again, or give this work a ` +
              `source with no branch in it.`
          );
        // THE JOB THIS LANE BELONGS TO, recorded on the JOB's run record at the only moment the
        // relation is a fact: registration, while the job's run is still this session's current
        // one (the switch below replaces it). His design, 2026-10-14: the job record is the
        // surface that points at everything a run produced — the lane is just a branch of work,
        // disposable by construction, so it learns nothing. Same reach-back rule as a report filed
        // after the last item: currentRun if it is a job's, else the job run that just closed.
        // ONE DECISION, SHARED WITH THE REPORT STAMP (runSlots.jobRunOf). These two reach-backs
        // were copies of each other, and the copy that ran LATER — the report stamp — was the one
        // that silently failed, because by then the lane's run had closed and taken the only
        // reference to the job's run with it.
        const jr = jobRunOf(s);
        if (jr) {
          try { require("./jobs.cjs").laneCut(jr.job, jr.runId, { branch, repo: holder }); } catch {}
        }
        // WHICH REPO, held for the lane's own record — the row's answer to "is this repo clean"
        // (his catch: autobot and systemview lanes read identically on the strip). The registry's
        // code when it knows the folder; the folder's own name when it does not.
        s.pendingLaneRepo = (() => {
          try {
            const map = JSON.parse(fs.readFileSync(PROJECTS_FILE(), "utf8")) || {};
            for (const [code, dir] of Object.entries(map)) if (dir === holder) return code;
          } catch {}
          return require("path").basename(String(holder || ""));
        })();
      }
      if (!s.currentRun || s.currentRun.source !== source) {
        // resume the unfinished run this session already started on this source — a harness
        // restart mid-run must not mint a corpse that reads as died-at-step-3
        const back = worklist.openRunFor(s.worklistOwner, source);
        s.currentRun = { id: back || worklist.newRunId(), source };
        // Held separately, because `currentRun` is a single slot and a lane's run is about to take
        // it. This is the reference that used to be lost.
        s.jobRun = onRunOpened(s, s.currentRun);
        // ANNOUNCED AFTER THE FILE EXISTS, NOT HERE. The strip reads the run FILES from disk when it
        // is told a run started, and `writeRun` is thirty lines below this — so the read landed
        // before the record and found nothing, and the row waited for a reload. His words,
        // 2026-11-04: *"I don't see any list down here… I refresh the page and there it is."*
        // The flag is held and spent below, so "a run opened" still means exactly what it meant.
        if (!back) s.announceRunStarted = { id: s.currentRun.id, source };
        // A JOB NAMED IN THE CONVERSATION LEAVES THE SAME EVIDENCE AS ONE A HOOK FIRED (2026-10-08).
        //
        // `jobs.given()` is the only door that opens a job's RUN RECORD, and it is reached only
        // through a hook. So the other legitimate way a job is handed over — the human saying "do
        // the accounting one", which RFC-067 §3 names explicitly — produced a worklist run with the
        // right source and NO job-side record. Everything that reads the record then failed
        // silently: the report pointer had no file to land on, the status never flipped to
        // finished, and the job's card had nothing to show. The worklist half worked, which is what
        // made it quiet.
        //
        // THE GATE IS NOT CLAIMED TO HAVE RUN, and that is the whole care taken here. `given()`
        // checks the declared inputs against a hook's `with:`; a human supplying them in a sentence
        // cannot be checked that way and must not be recorded as though it had been. So the record
        // is opened with a `why` that says exactly how it arrived, and the refusal machinery is left
        // where it belongs — on the path that can actually be refused.
        if (String(source).startsWith("job:")) {
          try {
            const jobsMod = require("./jobs.cjs");
            const name = source.slice(4);
            if (jobsMod.get(name) && !jobsMod.runsOf(name).some((r) => String(r.id) === String(s.currentRun.id)))
              jobsMod.startRun(name, {
                runId: s.currentRun.id,
                why: "named in the conversation, not fired by a hook — its declared inputs were not machine-checked",
              });
          } catch {}
        }
      }
      // NOBODY SENT ME HERE — AND THE HOST SAYS SO, NOT THE AGENT (RFC-066 §3). Read off the
      // session's current-turn origin, which the harness observed; there is no tool parameter
      // carrying this and there must never be one. writeRun stamps it only at the run's BIRTH, so
      // a lane's later list writes — possibly landing in a turn the human did start — cannot
      // relabel the provenance of the run.
      // THE BRIEF IS THE AGENT'S OWN WHY, and it reaches writeRun by the same door a manager's
      // does — one storage, one reader, no second concept. `save` merges the existing brief before
      // the patch and writeRun only spreads a non-empty one, so this is write-once-and-preserved:
      // the repeated `set` calls a procedure makes as it advances cannot wipe the reason it opened
      // with, and passing a new one deliberately replaces it.
      // AND THE RUN'S BIRTH DELIVERS WHAT IT COLLECTED (RFC-100 §2) — the other half of the same
      // moment the attach door now serves. A skill opening with a foot stands the run on its
      // procedure's concepts, and until this callback existed that collection reported to nobody: the
      // agent learned what it was standing on at the first compaction boundary, which is the END of
      // the stretch where it would have mattered.
      //
      // INJECTED AS A TURN RATHER THAN RIDING THE REPLY, and that is what keeps the birth
      // non-blocking. `collectFor` is async (it parses the document) and `writeRun` deliberately does
      // not await it, so the tool reply is long gone by the time the set resolves — pushing it onto
      // the session's own input is the same channel the compaction block uses, and it lands in the
      // same turn the agent is still working in.
      worklist.writeRun(s.currentRun.id, s.worklistOwner, items, source, {
        selfDirected: s.turnFromHook === true,
        brief,
        relevant,
        // RFC-102 §2 — what this session has spent so far. Stamped as the BASE at the run's birth and
        // subtracted at its close, so the number recorded is the run's own share and not the
        // session's whole life.
        turns: Number(s.turnsSpent) >= 0 ? Number(s.turnsSpent) : undefined,
        onCollected: (rel) => {
          const loop = require("./loopContext.cjs");
          const delivered = [];
          const block = loop.collectionBlock({ relevant: rel, run: source, by: rel && rel.by, delivered });
          if (!block) return;
          s.input.push({
            type: "user",
            message: { role: "user", content: [{ type: "text", text: block }] },
            parent_tool_use_id: null,
            session_id: "",
          });
          emit(s, { kind: "context.injected", moment: "collection", source: "concepts", chars: block.length, text: block });
          loop.recordMeeting(null, delivered, { moment: "collection", at: Date.now(), p: windowPosOf(s) });
        },
      });
      // the repo resolved at the lane verify lands the moment the record exists — synchronous,
      // because a stamp scheduled for "later" raced the very first read of the row
      if (s.pendingLaneRepo && String(source).startsWith("lane:")) {
        try { worklist.markLaneRepo(s.currentRun.id, s.pendingLaneRepo); } catch {}
        s.pendingLaneRepo = null;
      }
      s.worklistSource = source;
      // The birth announcement, now that there is a record to read. Order matters between these
      // two: `run.started` is what makes a watcher re-read the files, and `todo.updated` carries
      // the items for the live row — a watcher seeing the items first would paint a row the disk
      // does not account for yet.
      if (s.announceRunStarted) {
        emit(s, { kind: "run.started", ...s.announceRunStarted });
        s.announceRunStarted = null;
      }
      emit(s, { kind: "todo.updated", items, source, run: s.currentRun.id });
      // RUN.STEP — the active item ADVANCED (the Stellar-mode plan's d-milestones /
      // d-run-armed-hooks): the moment a step is reached, carrying the item's TEXT and its ID —
      // the milestone marker — so a when-clause matches {step: "<milestone>"} however the agent
      // worded the item. Emitted after todo.updated so a watcher never hears about a step on a
      // row it has not been handed yet; keyed on id+text so a reword of the same active item is
      // an advance (the item changed) but a pure state echo is not.
      {
        const activeNow = (items || []).find((i) => i && i.state === "active") || null;
        const activeKey = activeNow ? `${activeNow.id || ""}|${activeNow.text || ""}` : "";
        if (activeNow && activeKey !== s.currentRun.lastActiveKey) {
          emit(s, {
            kind: "run.step",
            source,
            id: s.currentRun.id,
            item: String(activeNow.text || ""),
            step: activeNow.id ? String(activeNow.id) : null,
            index: items.indexOf(activeNow),
            done: items.filter((i) => i && i.state === "done").length,
            total: items.length,
          });
        }
        s.currentRun.lastActiveKey = activeKey;
      }
      if (worklist.allDone(items)) {
        // RFC-102 §5 — the floor for "turns since the last close". Stamped here because this is the
        // moment a close happens; without it the ask would report the session's whole turn history.
        if (Number(s.turnsSpent) >= 0) s.turnsAtLastClose = Number(s.turnsSpent);
        emit(s, { kind: "run.finished", id: s.currentRun.id, source });
        // A JOB'S RUN RECORD HAS TO CLOSE TOO (2026-10-08). `jobs.done` observes the close off the
        // worklist and stamps the run record finished — and NOTHING called it, so every job run on
        // disk said "running" forever however finished it was. A surface reading that record could
        // never show finished work waiting, which is the whole of RFC-067 §4. Observed, not
        // claimed: `done` re-reads the list and refuses to close a run that is not all-done, so
        // this is the moment it is true rather than the moment somebody says it is.
        if (String(source || "").startsWith("job:")) {
          try { require("./jobs.cjs").done(source.slice(4), s.currentRun.id); } catch {}
          // AND IT STAYS REACHABLE FOR THE REPORT. An agent usually files its account AFTER it
          // marks the last item done, so a pointer that could only be stamped while the run was
          // open would miss the common order by one call.
          s.lastJobRun = { job: source.slice(4), runId: s.currentRun.id };
        }
        // A LANE'S CLOSE MUST NOT ERASE THE JOB UNDERNEATH IT. `currentRun` still goes to null —
        // nothing is current — but the job run stays held until its OWN list goes all-done.
        {
          const after = onRunClosed(s, s.currentRun);
          s.jobRun = after.jobRun;
          s.lastJobRun = after.lastJobRun || s.lastJobRun;
        }
        s.currentRun = null;
      }
      return;
    }
    s.worklist = items;
    s.worklistSource = "";
    // persisted on every write, not at init — a plan written mid-session and
    // then interrupted is exactly the one worth keeping
    worklist.write(s.worklistOwner, items);
    emit(s, { kind: "todo.updated", items, source: "" });
  }, () => s.worklist, (text) => {
    s.whiteboard = text;
    worklist.writeBoard(s.worklistOwner, text);
    emit(s, { kind: "whiteboard.updated", text });
  }, () => s.whiteboard, () => {
    if (!s.currentRun) return null;
    return { id: s.currentRun.id, source: s.currentRun.source, items: worklist.read(worklist.runOwner(s.currentRun.id)) };
  }, (src) =>
    sourceNote(src, {
      skills: definitions.skills(agent ? agent.id : null),
      jobs: require("./jobs.cjs").list(),
      // The chaser's own list, so what this door SAYS about nudging and what the chaser DOES
      // cannot disagree — the drift that made the old sentence false.
      sources: (() => { try { return require("./nudge.cjs").readSettings().sources || []; } catch { return []; } })(),
    }), (id, source, what) => {
    // A STATUS OR ATTACHMENT IS NEWS THE STRIP READS OFF DISK — without an announce his rows wear
    // yesterday's face until some unrelated run event ticks a refresh (his catch, 2026-10-26: the
    // run he watched me declare abandoned "doesn't show any abandoned"). Same seam as
    // whiteboard.updated: write, then say so.
    emit(s, { kind: "run.updated", id, source, what });
    // run.abandoned — the OTHER ending. `run.finished` fires when a list goes all-done; this fires
    // when a run is declared abandoned, off the same status write, carrying the signals a hook reads
    // to judge it (why, done/total, nudges, accounted). A declaration with no account still fires —
    // that is the case most worth catching, so `accounted:false` rides the payload rather than
    // silencing it. Null when the status is not an abandonment, so ordinary status edits say nothing.
    if (what === "status") {
      try {
        const ab = worklist.abandonmentOf(id);
        if (ab) {
          // THE OWNING SESSION, through emit: its feed, its ledger, its hooks. The ledger entry is
          // why this is not simply swapped for the ambient call below — an accountability event
          // that leaves no ledger record is the wrong trade to make for reach.
          emit(s, { kind: "run.abandoned", ...ab });
          // ...AND EVERY OTHER SESSION, because the one party who should hear an abandonment is the
          // one who did not do it. The payload calls `accounted:false` the case most worth
          // catching, and a manager or auditor is exactly the disinterested third party who should
          // catch it — but session-scoped, the event reached only the interested party. Found and
          // TESTED by systemview-8a (a probe abandonment at 17:05 while an auditor carried the
          // hook: nothing arrived); their fallback was scanning run-*.json off disk.
          //
          // THIS IS NOT NOISY. `fireHooks` only fires for a session that CARRIES the hook, so
          // going ambient self-selects the audience to whoever armed `run.abandoned` — the
          // auditor — and reaches nobody else. `except` keeps the owner from hearing it twice.
          emitAmbient(
            { kind: "run.abandoned", ...ab, by: agent ? agent.id : s.projectCode, project: s.projectCode },
            { except: s.sessionId }
          );
        }
      } catch {}
    }
  }, {
    // WHO IS CALLING, closed over here and never taken from tool arguments — the same rule the
    // context server's slot follows. `assign` compares this against the manager named in the
    // settings, so a model inventing a name cannot assign anything.
    slot: agent ? agent.id : s.projectCode,
    // A REFUSAL IS SAID, NOT RETURNED AND FORGOTTEN (his: "you should probably propagate the
    // message back to the agent's chat, just like we do with some things that have failed"). The
    // verb hands the reason over; this is the only half with a session to speak into.
    onRefused: ({ verb, reason }) => {
      emit(s, { kind: "worklist.refused", verb, reason });
      logLife(s, `worklist ${verb} refused: ${reason}`);
    },
    // AND AN ASSIGNMENT IS ANNOUNCED INTO THE PLACE IT LANDED, for the same reason a refusal is
    // spoken: the sender's session is the only one that learns anything from the write, and the
    // agent that now owes the work is somewhere else entirely. Measured 2026-11-09 — without this
    // the run sat on disk and the owing agent's band read "0 corrections" until an unrelated event
    // in that session happened to tick the re-read.
    onAssigned: ({ slot, source, runId }) => {
      const told = announceAssigned(slot, { source, runId });
      logLife(s, `assigned ${source} to ${slot} (run ${runId}) — ${told} session(s) told`);
    },
  // WHOSE RUNS `get` READS OFF DISK. The same string the worklist stamps on every record and the
  // same one the chaser matches against — so the door that tells an agent what is open and the
  // clock that nudges it about what is open are reading one place. They were not: `get` rendered
  // `currentRun`, a single in-memory slot, and went quiet about every other open run this agent
  // owned.
  }, () => s.worklistOwner,
  // AND WHERE IN ITS WINDOW THIS SESSION IS (RFC-100 §2) — the tenth wire, for one field. The attach
  // door writes the collection's ledger entry and the position at delivery is the gauge's input; only
  // the session observes it, so it is read through here rather than recomputed from a figure the
  // worklist module has no access to.
  () => windowPosOf(s));

  // DISCOVERY — one tool that finds the others (RFC-055, his design). Built from the
  // definition's OWN mcpServers record, so it can never describe a server this agent is
  // not actually wired to: the thing doing the connecting is the thing reporting the
  // connection, which is the presence principle applied one layer down.
  // COMPOSED ONCE PER OPEN, AND THAT IS A FIX, NOT A TIDY-UP. sdkOptionsOf() builds the system
  // prompt, and building the system prompt DELIVERS the session-start shelf — so calling it three
  // times in this function (here, in the query options, and again for the mcp record) delivered
  // three times: a subscription gated `until: { turns: 1 }` was spent before the model had read it
  // once, and with the merge it would also burn its rate three times per open. Found while wiring
  // the rate ledger through this path, because the ledger is the first thing that counts.
  //
  // The session is handed in, so the composition's `when` can match on this open (`origin` — cold,
  // reinit or resumed) and its `rate` can be spent against this session's own fire map.
  const sdkOpts = sdkOptionsOf(agent ? agent.def : {}, {
    fired: s.hooksFired,
    // the session key, so run-armed subscriptions (a skill's declared pointers, alive while its
    // run is open) ride the session-start injection too — a RESUMED session mid-run re-grounds
    session: s.worklistOwner,
    event: { origin: s.origin, model: s.requestedModel || null },
  });
  const wiredMcp = agent ? sdkOpts.mcpServers : null;
  const discoveryServer = discovery.serverFor(wiredMcp);
  // The third tier: SystemLynx services he has whitelisted, attachable mid-session. Identity
  // rides in (RFC-056): per-agent call sessions — each agent's sign-in cookies are its own.
  const servicesServer = services.serverFor({ projectCode, slot: agent ? agent.id : null });

  // CONTEXT — shared memory across sessions and agents (RFC-055). Identity is
  // CLOSED OVER here and never taken from tool arguments: `slot` is the agent
  // DEFINITION id, so a note filed to agent scope follows the slot across
  // re-clones and cannot be misfiled by a model inventing a name. An ad-hoc run
  // with no definition has no slot — it gets system (and project when known) and
  // no agent scope at all, which is the honest degradation: an anonymous session
  // has no slot to inherit from or write to.
  // The SESSION rides in beside the slot (G-121): `slot` says which agent, this says which
  // conversation, and a dial could previously answer only the first — so an agent running two
  // sessions at once had every per-session reading of what it absorbed rounded up to per-agent.
  // Closed over here with the rest of the identity, never taken from a tool argument.
  //
  // `sessionId` AND NOT THE COMPOSITE KEY, because the point is the JOIN. Every sibling record the
  // gap cites keys its session the same way — `ledger.cjs:73` writes `session: s.sessionId` onto the
  // compaction row — and a dial stamped with a different identifier for the same conversation would
  // be attributable in principle and joinable to nothing, which answers the letter of the ask and
  // none of it.
  const contextServer = context.serverFor({ projectCode, slot: agent ? agent.id : null, session: sessionId || null,
    // G-122 — the live context reading, as a GETTER off the session record rather than a value, so
    // every dial is stamped with where the conversation actually was and not where it opened.
    // `lastCtxSnapshot` is the same number the `usage` event publishes as `contextTokens`.
    contextTokens: () => {
      const live = sessions.get(key);
      return live && Number.isFinite(live.lastCtxSnapshot) ? live.lastCtxSnapshot : null;
    },
    // RFC-100 §1 — the same reading as a FRACTION of the model's window, for the dial's ledger entry.
    // `windowPosOf` is the one home for that formula (slice 2 extracted it when a third door needed
    // it); passing the session record rather than the number is what keeps it that way.
    windowPos: () => windowPosOf(sessions.get(key)),
  });

  // SYSTEMVIEW — the agent face of the hub (RFC-056): tests, probe-grade calls, logs, stats, the
  // TV, the window-driving verbs — as tools with THIS session's identity, replacing the CLI door.
  const systemviewServer = systemview.serverFor({
    projectCode,
    slot: agent ? agent.id : null,
    // the half the hub cannot do: drop the run record and tell every strip in this project, so a
    // lane cleared by an agent disappears the same way one cleared by his press does
    onLaneRemoved: (branch) => removeLaneByBranch(projectCode, branch),
    onLaneBroughtIn: (branch, opts) => recordLaneBroughtIn(projectCode, branch, opts),
    // A JOB'S RUN POINTS AT THE REPORT IT FILED (RFC-067 §2 part 6). The host is the only place
    // that knows both halves — which document was just filed, and whether this session is working a
    // job — so the stamp happens here and nothing is asked of the agent.
    // WHICH LANES THIS PROJECT HAS REGISTERED — run records, which live on this side. The lanes
    // verb intersects the hub's git answer with this, so a branch nobody registered is reported as
    // a branch rather than listed as a lane.
    // REGISTERED LANES, ASKED OF THE BRANCH rather than of this project — see
    // worklist.registeredLanes for why the two axes are different and what scoping it by project
    // got wrong.
    laneRuns: () => [...worklist.registeredLanes()],
    // AN AGENT CAN SAY "I UPDATED THIS, TELL THE MEMBERS" — with no window open anywhere. Until
    // now the only trigger was the window's press, so an agent that moved an objective in an arc
    // could not announce it and every member stayed behind. Injected rather than imported for the
    // same reason as the three above: this file requires systemview.cjs and cannot be required
    // back. The EMIT stays here, where the session host lives, so the tool builds an event and
    // never announces one itself.
    // RFC-073 §3.1 — the agent's write door, with the caller's own name stamped as `by` so a mark
    // is attributable and cannot speak as anybody else.
    markBlock: (absPath, line, attrs) => markBlock(absPath, line, attrs, projectCode),
    announceUpdate: async (payload = {}) => {
      // Resolving a project code to a folder happens HERE and not in the tool, because seven
      // places in this shell already read projects.json and an eighth copy is worse than a
      // slightly longer injected function.
      let abs = "";
      try {
        const map = JSON.parse(fs.readFileSync(PROJECTS_FILE(), "utf8")) || {};
        const dir = map[String(payload.project || projectCode || "")];
        const rel = String(payload.path || "");
        if (dir) abs = path.isAbsolute(rel) ? rel : path.join(path.resolve(dir), rel);
      } catch {}
      const built = await buildUpdate({ ...payload, by: payload.by || projectCode }, abs);
      if (!built.ok) return built;
      try {
        emitAmbient(built.event);
      } catch (e) {
        return { ok: false, error: (e && e.message) || "could not announce it" };
      }
      return { ok: true, sent: built.members, arc: built.event.arc || "", path: built.event.path };
    },
  });

  // The agent's default; the header's knob overrides it per session (setThinking). Carried on the
  // session so `session.started` can say it and a window can draw the knob honestly.
  s.thinking = (agent && agent.def && agent.def.thinking) || null;
  s.query = query({
    prompt: s.input,
    options: {
      cwd,
      model,
      env,
      resume: remembered,
      includePartialMessages: true,
      permissionMode: s.permissionMode,
      // THE SDK HALF, SPREAD VERBATIM — no mapping step, because the definition
      // already stores the SDK's own AgentDefinition fields (systemPrompt aside:
      // `prompt` is the assignment, and it is what the SDK reads). Anything the
      // definition doesn't set simply isn't here, so an unconfigured agent opens
      // exactly like today's ad-hoc session.
      //
      // AND IT RUNS FOR EVERY SESSION, DEFINITION OR NOT. It used to be guarded by
      // `agent ?`, with a second `systemPrompt:` key below it to cover ad-hoc runs —
      // and that key, being LATER in the literal, won. So the composed prompt
      // sdkOptionsOf builds (presence + system context + stamp) was overwritten by a
      // stamp-only copy on every single session, definition or not: the two layers we
      // spent a day writing reached nobody, silently, while the files on disk looked
      // perfect and the code read as if it worked. `sdkOptionsOf({})` already handles
      // the no-definition case — preset plus the same composition — so there is one
      // place that composes a system prompt and no second copy to drift.
      ...sdkOpts,
      // EVERY session gets the worklist — it is harness state, not a capability
      // that touches the repo, so nothing is gained by withholding it. Merged
      // AFTER the definition's options so a definition cannot drop it by accident.
      // …and the definition's OWN servers ride alongside rather than being
      // overwritten: spreading the mapped record first and the worklist second
      // keeps "never negotiable" true for the worklist without making it the only
      // server an agent may have. A definition naming a server called "worklist"
      // still loses to ours, deliberately.
      mcpServers: {
        ...(agent ? sdkOpts.mcpServers : {}),
        [worklist.SERVER]: worklistServer,
        // Same reasoning as the worklist: every agent should be able to ASK what it can
        // do rather than be told. Withholding discovery buys nothing — it exposes no new
        // reach, it only makes the reach an agent already has findable.
        [discovery.SERVER]: discoveryServer,
        [services.SERVER]: servicesServer,
        [context.SERVER]: contextServer,
        [systemview.SERVER]: systemviewServer,
      },
      canUseTool: (tool, input) =>
        new Promise((resolve) => {
          const id = `perm-${++s.permissionSeq}`;
          s.pendingPermissions.set(id, { resolve, input });
          emit(s, {
            kind: "permission.request",
            id,
            title: toolSummary(tool, input),
            detail: tool,
            input,
            options: ["allow", "deny"],
          });
        }),
    },
  });

  // A resume CONTINUES the transcript but replays nothing — so the substrate seeds
  // the history itself, and every surface opens with the conversation ON SCREEN.
  s.resumedFrom = remembered || null;
  if (remembered) {
    for (const msg of transcriptMessages(cwd, remembered, { limit: 140 })) {
      msg.replay = true;
      msg.sessionId = s.sessionId; msg.projectCode = s.projectCode;
      msg.cwd = s.cwd; msg.worktree = s.cwd;
      if (!msg.ts) msg.ts = 0;
      s.events.push(msg);
    }
  }

  sessions.set(key, s);
  // ARM THE IDLE CLOCK AT OPEN, NOT ONLY AT TURN-END (G-57). The clock was armed exclusively by
  // armTurnEnd (on the SDK `result` message), so a session RESUMED but not yet driven — exactly the
  // state of an agent that owes assigned work and is doing nothing — had `idleTimer: null` and no
  // clock at all: the chase could keep an agent going but never GET one going. idleWakeMs already
  // counts the nudge as a listener, so arming here gives an undriven session the same clock a driven
  // one gets after its first yield. Safe on a cold open with a pending prompt: the turn starting
  // clears this timer in fireHooks before it could fire.
  armIdle(s);
  startWatcher(s);
  // RFC-073 slice 4 — a session arriving is one cause of a parse: whatever fired while nobody was
  // running is delivered now, and told= keeps it to exactly what is still owed.
  sweepDocuments().catch(() => {});
  // THE PUMP'S PROMISE IS KEPT. Nothing awaits a session's lifetime — but re-init has to know
  // when the OLD one is actually over, because the next one resumes the same sdk session id and
  // two `claude` processes on one transcript is not a race we get to win. Fire-and-forget was
  // fine while the only way a session ended was the user ending it.
  s.pumping = pump(s);
  return s;
}

function get(key) {
  const s = sessions.get(key);
  if (!s) throw new Error(`no agent session ${key}`);
  return s;
}

// IMAGES RIDE THE SAME TURN AS THE WORDS. A message is content BLOCKS, not a string — it always
// was at the API, we were just hard-coding one text block and throwing the rest of the shape away.
// Each picture arrives as { name, mime, data (base64, no data: prefix), thumb (small data URL) }.
//
// THE FULL BYTES GO TO THE MODEL; THE THUMB GOES TO THE RECORD. The event feeds every attached
// view and is kept in history, and a few screenshots at full size would put megabytes of base64 in
// a list bounded by COUNT, not by weight. The renderer downsizes once, on the way in, and the two
// halves part company here: `data` is sent, `thumb` is remembered.
//
// Images come BEFORE the text in the block list — Anthropic's own guidance, and it reads right:
// the picture is what you are pointing at, the sentence is what you are saying about it.
// RFC-013 — the every-turn shelf: the highest rent in the system (spends attention on every
// single prompt), which is why its cap is the smallest. Read live per send; rides as a leading
// block inside the SAME user message, so the feed (which echoes only the human's text) never
// shows it as words he typed. Extracted so the boundary is testable without a live model —
// delivery verified by a test, not by reading my own code.
function sendContent(identity, text, pics = [], ctx = {}) {
  let turnShelf = "";
  // THE MOMENT'S OWN PAYLOAD, so an every-turn item can carry a condition: `turn.started` declares
  // `text`, which is what the human just said, so {"text": {"contains": "deploy"}} is expressible
  // and the smallest, most expensive shelf in the system stops being all-or-nothing. Built here
  // rather than taken from the caller so the one existing caller needs no new argument to be right.
  const ev = { kind: "turn.started", text: String(text || ""), ...(ctx.event && typeof ctx.event === "object" ? ctx.event : {}) };
  try { turnShelf = context.injectedFor(identity, "every-turn", { ...ctx, event: ev }); } catch {}
  return [
    ...pics.map((im) => ({
      type: "image",
      source: { type: "base64", media_type: im.mime, data: im.data },
    })),
    ...(turnShelf && String(text || "").trim() ? [{ type: "text", text: turnShelf }] : []),
    // RFC-084 slice 9 — LOOP CONTEXT: standing on every PROMPT the agent is handed while the
    // session's open run declares it (the skill/job carries the config). Composed by the Automation
    // module; read here from a cache so the send path never waits on a browser.
    //
    // "EVERY PROMPT" AND NOT "EVERY TURN", and the distinction is the line directly below this one:
    // the block attaches only when the incoming text is non-empty, so it rides the prompts a human
    // or a hook sends and NOT every turn of an agent's tool loop. This comment said "on every turn
    // like presence" and its own code said otherwise — and the comment is the half people read, so
    // RFC-095's claims inherited the same over-claim and a blind pass had to catch it there. The
    // claim that survived says PROMPT for this reason.
    ...(ctx.loopBlock && String(text || "").trim() ? [{ type: "text", text: ctx.loopBlock }] : []),
    // A picture with no caption is a whole message — do not invent words for it, and do not send
    // an empty text block, which the API rejects.
    ...(String(text || "").trim() ? [{ type: "text", text }] : []),
  ];
}

function send(key, text, images = []) {
  const s = get(key);
  // THE HUMAN ASKED. Cleared before the emit below, because emitting `user.prompt` is what trips
  // the turn-start transition that commits the flag — set it after and the commit reads the stale
  // value from whatever queued last.
  s.nextTurnFromHook = false;
  const pics = (Array.isArray(images) ? images : []).filter((im) => im && im.data && im.mime);
  // echoed into the feed so history carries BOTH sides — a late-attaching view
  // (or another window) can replay the whole conversation, not just the answers
  emit(s, {
    kind: "user.prompt",
    text,
    images: pics.map((im) => ({ name: im.name || "image", mime: im.mime, thumb: im.thumb || "" })),
  });
  // `turn.started` — THE MOMENT A SUBSCRIPTION CALLED `every-turn`, NOW AN EVENT A HOOK CAN NAME.
  // Through fireHooks and NOT through emit(), which is the choice `idle` already makes: the feed
  // has a row for this moment (`user.prompt`, emitted just above) and a second one per turn would
  // be a row per turn forever for a fact already on the screen. Fired AFTER user.prompt so the
  // turn-start transition has already been taken, and before the content is composed so a pointer
  // on it is held for this turn's ending rather than the next one's.
  try { fireHooks(s, { kind: "turn.started", text }); } catch {}
  let loopBlock = "";
  try { loopBlock = require("./loopContext.cjs").current(key, { session: s.worklistOwner }); } catch {}
  const content = sendContent({ projectCode: s.projectCode, slot: s.agentId }, text, pics, { fired: s.hooksFired, loopBlock });
  if (!content.length) return;
  const turnInj = content.find((b) => b.text && b.text.startsWith('<injected-context moment="every-turn"'));
  if (turnInj) emit(s, { kind: "context.injected", moment: "every-turn", chars: turnInj.text.length, text: turnInj.text });
  // G-120 — THE LOOP BLOCK IS ANNOUNCED TOO, and the line above is the twin it never had. The
  // every-turn SHELF has been on the live stream, in `s.events`, in `history()` and through
  // `onEvent` for as long as it has existed; the composed loop-context block sat one element away
  // in the same array and reached nothing, so a surface rendering what an agent is actually running
  // on (SystemView's RFC-097) was reduced to reading the CLI's own transcript for characters this
  // process was holding.
  //
  // FOUND BY IDENTITY, NOT BY A PREFIX, and the reason is a case I got wrong once before writing
  // this down. `current()` joins FOUR parts — domain, skill notes, held concepts, objective
  // reminder — and three of them do open `<loop-context`. The fourth does not: `objectiveReminder`
  // emits `<run-objective …>` and sits LAST in the join, so on a turn where a run reminds and
  // nothing else contributes, the composed block opens `<run-objective` and a startsWith probe
  // modelled on the shelf's line above finds nothing at all. `=== loopBlock` cannot misidentify
  // whatever the parts happen to be, and it is true to what was SENT rather than to what was
  // composed: the block only enters `content` on a turn that carries text.
  //
  // A MOMENT OF ITS OWN, because the gap's filer corrected exactly this mistake in the other
  // direction — reading a NAME MATCH as an IDENTITY MATCH between these two layers. Both stand every
  // turn and they are not the same context, so `every-turn` here would have made them
  // indistinguishable to the one reader who needs them apart.
  const loopInj = loopBlock && content.find((b) => b.text === loopBlock);
  if (loopInj) emit(s, { kind: "context.injected", moment: "loop-context", chars: loopInj.text.length, text: loopInj.text });
  s.input.push({
    type: "user",
    message: { role: "user", content },
    parent_tool_use_id: null,
    session_id: "",
  });
}

function answerPermission(key, id, allow, message) {
  const s = get(key);
  const pending = s.pendingPermissions.get(id);
  if (!pending) return false;
  s.pendingPermissions.delete(id);
  pending.resolve(
    allow
      ? { behavior: "allow", updatedInput: pending.input }
      : { behavior: "deny", message: message || "denied by user" }
  );
  return true;
}

// AN INTERRUPT TAKES THE SUBAGENTS WITH IT, and the record says so — see `endSubagents`. This is
// the path his own keystroke takes, and it is the one that stranded entries all evening.
const interrupt = (key) => {
  const s = sessions.get(key);
  if (s) endSubagents(s, "interrupted");
  return get(key).query.interrupt();
};

// THE USER'S WIPE — the whiteboard is a shared surface, so either side may erase it. No
// notification ceremony on the agent side: its next `get` shows the board empty, which is how
// anyone finds out a whiteboard got erased — by looking at it.
function wipeWhiteboard(key) {
  const s = get(key);
  s.whiteboard = "";
  worklist.writeBoard(s.worklistOwner, "");
  emit(s, { kind: "whiteboard.updated", text: "" });
  return true;
}

// STANDING LANES (RFC-059 slice 2) — the rows read run files + git, not session events, so they
// outlive refreshes. Keyed by PROJECT, not by this session: the lanes an earlier life of this
// chat spawned still belong on its strip. Delete is the user's press, after the row's confirm.
function laneRuns(key) {
  return worklist.laneRuns(String(key || "").split(":")[0]);
}

// EVERY ROW THE STRIP DRAWS, not just the lanes. Additive beside `laneRuns` rather than a widening
// of it: that one is also read by `runIdForLane` and the receipt path, where "lane" means lane.
function stripRuns(key) {
  return worklist.stripRuns(String(key || "").split(":")[0]);
}
// A RUN DELETED BY ID ANNOUNCES ITSELF, the same way one removed by branch already does. The
// comment under `announceLaneRemoved` makes the argument and the fix only reached the by-branch
// path: the strip's rows come from run FILES and re-read when something ticks, so a delete that
// emits nothing leaves the row on every OTHER watcher's screen — the pressing session drops it
// only because its own callback calls refreshLanes().
//
// HIS REPORT, 2026-11-10: he deleted a run and "the status went away" while the row stayed. The
// status reads off the run file, which is gone; the row is drawn from the last read. That is this
// hole for every session but the one that pressed.
//
// IT REUSES `lane.removed` RATHER THAN MINTING A KIND. `laneTick.js` is the one list of events that
// mean re-read, and a new kind would reach nothing until that list learned it — an event nobody
// listens for is worse than none, because it looks handled. The run id rides as `branch` because
// that is the field the kind already carries and the window uses it only to know something went.
const deleteLaneRun = (_key, id) => {
  const projectCode = String(_key || "").split(":")[0];
  const run = worklist.all().find((r) => r.owner === `run:${String(id || "")}`);
  const branch = run && String(run.source || "").startsWith("lane:") ? String(run.source).slice(5) : String(id || "");
  const gone = worklist.deleteRun(id);
  // `=== true`, NOT TRUTHY. `deleteRun` answers three ways: `true` deleted, `false` no such record,
  // and an `{error}` OBJECT when it refuses — the default list is not deletable. An object is
  // truthy, so a loose test would announce a removal for the one case where nothing was removed,
  // and every watcher would drop a row that is still there.
  if (gone === true) {
    try { announceLaneRemoved(projectCode, branch); } catch {}
  }
  return gone;
};

// MUTE A LIST — his press, and the only caller of `worklist.markMuted` there is.
//
// His, 2026-11-12: *"I know I'm not going to finish this today. This list is going to stay open...
// right now I have to tell you to abandon it, but there could be a toggle displayed right on the
// list."* The reasoning for the field — why it is not abandonment, and why movement must not spend
// it — is in worklist.cjs; what belongs HERE is the one rule this layer enforces.
//
// THERE IS NO MCP VERB FOR THIS AND THERE DELIBERATELY NEVER WILL BE. The nudge is aimed at the
// agent, so an agent that can mute its own run has defeated the thing watching it. This path is the
// window's IPC — a press in his hand — and that is the whole access control.
//
// It reuses `lane.removed` to say re-read, exactly as the delete above does and for the same
// reason: `laneTick.js` is the one list of events that mean re-read, and a new kind would reach
// nothing until that list learned it.
const muteRun = (_key, id, muted = true) => {
  const projectCode = String(_key || "").split(":")[0];
  const res = worklist.markMuted(String(id || ""), { muted: !!muted, by: "you" });
  if (res) {
    try { announceLaneRemoved(projectCode, String(id || "")); } catch {}
  }
  return res;
};

// A LANE DISAPPEARING IS AN EVENT — and until now it was the only lifecycle moment that wasn't.
//
// The strip's rows come from run FILES, and `refreshLanes()` re-reads only when something ticks:
// `run.started`, `run.finished`, `todo.updated` with a `lane:` source. Nothing ticked when a lane was
// REMOVED. The only reason the user's strip ever dropped a row is that his own press called
// refreshLanes() in the same callback (useAgentSession.js:113) — so the row vanished because he
// clicked, not because the lane was gone. Anyone else clearing a lane left a ghost row sitting on a
// surface whose entire claim is that it reads state instead of being told.
//
// The precedent is eight lines up: wipeWhiteboard emits `whiteboard.updated` so every watcher clears
// together, whoever erased it. Lanes get the same treatment. Keyed by PROJECT because that is how a
// lane row is keyed — the lanes an earlier life of this chat spawned still belong on its strip.
// A CORRECTION HAS TO ARRIVE, NOT WAIT TO BE FOUND — and without this it waited. RFC-078 §2.8's
// whole claim is that work handed to another agent reaches it; measured 2026-11-09 with a real
// assign from the manager, the two runs were on disk, `stripRuns` returned them FIRST, and the
// owing agent's band read "0 corrections". The window re-reads the run files on a tick from ITS
// OWN session's events (laneTicks), and a run written by somebody else produces none — so the row
// appeared only when something unrelated happened to happen.
//
// SAME SHAPE AS `lane.removed` ABOVE, for the same reason: a fact that arrived from outside the
// session has to be announced into it. Targeted at the OWING agent's sessions by slot, because
// that is who the run belongs to — the sender already knows, and every other project's drawer
// would be drawing a row about work that is not theirs.
function announceAssigned(slot, { source = "", runId = "" } = {}) {
  let told = 0;
  for (const s of sessions.values()) {
    if (s.projectCode !== slot) continue;
    emit(s, { kind: "run.assigned", source: String(source || ""), runId: String(runId || "") });
    told++;
  }
  return told;
}

function announceLaneRemoved(projectCode, branch) {
  let told = 0;
  for (const s of sessions.values()) {
    if (s.projectCode !== projectCode) continue;
    emit(s, { kind: "lane.removed", branch: String(branch || "") });
    told++;
  }
  return told;
}

// RECORDING A BRING-IN (RFC-063's door, 2026-10-03). The receipt is stamped by the OWNER at the
// moment it applies a lane's diff, because that is the only moment the fact is known for certain —
// twenty minutes later the owner has edited those files and derivation has gone blind. BUApp proved
// it from the other side: a verified bring-in read "can't tell (0/1 match)" within the hour.
//
// `by` is the session's own slot, which is honest: the agent that applied the diff is the one making
// the claim, and a receipt is a claim. `markBroughtIn` refuses a run that does not exist, so a
// receipt can never mint a lane — and it lives on the run record, so it dies with the lane.
function recordLaneBroughtIn(projectCode, branch, { base = "", repo = "", how = "" } = {}) {
  const id = worklist.runIdForLane(projectCode, String(branch || "").trim());
  if (!id) return null;
  const me = [...sessions.values()].find((s) => s.projectCode === projectCode);
  return worklist.markBroughtIn(id, {
    base,
    repo: repo || projectCode,
    // WHICH WAY IT CAME IN — the branch block knows, because it is the thing that did it: `merge`
    // from mergeBranch, `changes` from the apply path. Absent stays absent; this door never guesses.
    how,
    by: (me && me.agentId) || `project:${projectCode}`,
  });
}

// BY BRANCH, NOT BY RUN ID. A caller holding a branch name should not have to learn the id scheme to
// clean up after itself, and the branch is the only name a lane has in every other door.
//
// THE RECORD GOING IS NOT CONDITIONAL ON FINDING IT. A lane whose run file was already swept (two
// weeks of retention) still has a worktree and a branch on disk and still has a ROW — so a remove
// that refused because there was no record would leave exactly the lane nobody can clear. It reports
// `record: false` and announces anyway.
function removeLaneByBranch(projectCode, branch) {
  const b = String(branch || "").trim();
  if (!b) return { ok: false, error: "which branch?" };
  const id = worklist.runIdForLane(projectCode, b);
  const record = id ? worklist.deleteRun(id) : false;
  return { ok: true, branch: b, record, told: announceLaneRemoved(projectCode, b) };
}

// Model switching — a real SDK primitive (verified by experiment 2026-08-24), not
// a slash command. supportedModels() is the menu: the SDK owns the list, so no
// panel hardcodes one. setModel is a REQUEST — truth arrives on the next turn's
// re-init (another session.started, same sdk id = update, the compaction
// convention) and on every assistant message's own `model` stamp.
const models = (key) => get(key).query.supportedModels();
const setModel = async (key, model) => { await get(key).query.setModel(model); return true; };
// HOW MUCH OF ITS THINKING THIS SESSION SHOWS — his knob. `display` is the SDK's thinkingDisplay
// ("summarized" | "highlights" | "omitted" | null for the raw stream); `budget` its thinking tokens.
// Unlike setModel this takes effect for the rest of the session without a re-init, so the session
// records it and says so at once — there is no next-turn truth to wait for.
const setThinking = async (key, { display = null, budget = null } = {}) => {
  const s = get(key);
  const d = ["summarized", "highlights", "omitted"].includes(display) ? display : null;
  const b = budget != null && Number.isFinite(Number(budget)) ? Number(budget) : null;
  await s.query.setMaxThinkingTokens(b, d);
  s.thinking = { display: d, budget: b };
  emit(s, { kind: "session.thinking", display: d, budget: b });
  return s.thinking;
};
const thinkingOf = (key) => get(key).thinking || null;

function subscribe(key, cb) {
  const s = get(key);
  s.subs.add(cb);
  return () => s.subs.delete(cb);
}

const history = (key) => get(key).events.slice();

async function kill(key) {
  const s = sessions.get(key);
  if (!s) {
    // not running — still forget the sticky record so a dead conversation can be dismissed
    saveStore((store) => { delete store[key]; });
    return false;
  }
  endSubagents(s, "parent killed");
  try { s.input.end(); await s.query.interrupt(); } catch {}
  try { s.watcher?.close(); } catch {}
  saveStore((store) => { delete store[key]; }); // kill = the deliberate forget
  emit(s, { kind: "session.ended", reason: "interrupted" });
  sessions.delete(key);
  return true;
}

// RE-INIT — BECAUSE A SYSTEM PROMPT IS COMPOSED ONCE, AT OPEN, AND THE SDK TOOK IT AT
// QUERY TIME. Editing presence, the system context, or an agent's own doc changes nothing
// for a session already running: it keeps wearing the composition it opened under. And
// compaction is no help — compaction rewrites the CONVERSATION, not the prompt. That is
// exactly the property that makes the prompt survive a boundary, and exactly the property
// that makes it unreachable. The only way a live agent picks up an edited definition is to
// be opened again.
//
// SO: tear the query down and open the SAME key against the SAME sdk session id. `resume`
// continues the transcript; the options are rebuilt from scratch, which is the whole point.
// It is NOT a kill — kill is the deliberate forget and drops the sticky record, which would
// strand the conversation. The record is what we come back as.
//
// NEVER AUTOMATIC. Saving presence.md makes every live session stale at once, and yanking
// a session out from under a turn to fix a paragraph is a worse bug than the stale paragraph.
// Staleness is SHOWN (see compositionOf/list); the re-init is a press, like a commit.
async function reinit(key) {
  const s = sessions.get(key);
  if (!s) throw new Error(`no agent session ${key}`);
  const resume = s.sdkSessionId || loadStore()[key]?.sdkSessionId || undefined;
  const { projectCode, sessionId, cwd, requestedModel, permissionMode, agentId } = s;
  // A RE-INIT IS A TEARDOWN TOO. The conversation is resumed, but the process holding the
  // subagents is not — so they end here, rather than being inherited as live by a session that
  // never spawned them.
  endSubagents(s, "parent re-initialised");
  try { s.input.end(); await s.query.interrupt(); } catch {}
  try { s.watcher?.close(); } catch {}
  // WAIT FOR THE OLD ONE TO ACTUALLY BE OVER. Ending the input makes the iterator finish, but not
  // instantly — measured at ~226ms — and the replacement resumes the SAME sdk session id, so an
  // overlap means two processes holding one transcript. The first build did not wait: the new
  // session opened 226ms before the old one exited and then hung for ten minutes, producing no
  // init and no error. Bounded, because a pump that refuses to end must not take the re-init
  // down with it — better a rare overlap than a button that never returns.
  try {
    await Promise.race([s.pumping, new Promise((r) => setTimeout(r, 5000))]);
  } catch {}
  // Identity, not name: the old pump's own cleanup is guarded the same way (see pump's finally),
  // because for a beat two session objects legitimately answer to one key.
  if (sessions.get(key) === s) sessions.delete(key);
  const next = await open({
    projectCode, sessionId, cwd, agentId, permissionMode,
    model: requestedModel || undefined,
    resume,
    reinit: true,
  });
  logLife(next, `reinit: resumed ${resume || "(none)"}`);
  // The receipt is NOT emitted here — see announceReinit. Nothing is listening yet at this
  // instant, by construction, because the host unwired the views before calling this.
  next.reinitFrom = resume || null;
  return next;
}

// THE RECEIPT IS PART OF THE RECORD, not a toast that disappears. A re-init changes what an agent
// IS mid-conversation; six turns later the only honest way to read the transcript is to see where
// that happened — same reasoning that earned the compaction boundary its own line.
//
// SEPARATE FROM reinit() BECAUSE OF WHO IS LISTENING. The host unwires every view, re-inits, then
// rewires — so an emit inside reinit lands in the new session's stored history with an empty
// subscriber set, and the panel you are actually watching never sees it. True in the record,
// invisible on screen, which is the worst of both. The host calls this once the views are back.
function announceReinit(key) {
  const s = sessions.get(key);
  if (!s) return;
  emit(s, { kind: "session.reinit", resumedFrom: s.reinitFrom || null, agentId: s.agentId || null });
}

// USED BY — which APPLICATION in this browser is using the agent. Distinct from
// cwd (where it runs) and from projectCode (whose code it works on): an agent can
// run on the autobot repo while being USED by SystemView. His correction, and it
// is the thing the panel most needed to say. A set, because a session can be
// opened by several surfaces over its life and the last one to ask is not the
// only truth.
function noteUsedBy(key, surface) {
  const s = sessions.get(key);
  if (!s || !surface || !surface.id) return;
  s.usedBy = s.usedBy || [];
  if (!s.usedBy.some((u) => u.id === surface.id)) {
    s.usedBy.push({ id: surface.id, title: surface.title, kind: surface.kind });
    saveStore((store) => { if (store[key]) store[key].usedBy = s.usedBy; });
    emit(s, { kind: "status", status: "used-by", usedBy: s.usedBy });
  }
}

const list = () =>
  [...sessions.values()].map((s) => {
    // ONE PASS, READ TWICE. staleParts was called twice per session per poll — memoised, so
    // usually one stat each, but a cache miss (any def edit) paid the full composition hash twice
    // in the same projection. The board card is his; the fix is a local.
    const staleNames = staleParts(s);
    return {
    key: s.key,
    projectCode: s.projectCode,
    sessionId: s.sessionId,
    cwd: s.cwd,
    sdkSessionId: s.sdkSessionId,
    permissionMode: s.permissionMode,
    agentId: s.agentId,
    agentName: s.agentName,
    // STALE = running on an older composition than the files now hold. Shown, never acted on:
    // re-init is a press (see reinit), because restarting an agent mid-turn to pick up a
    // paragraph is worse than the paragraph being late.
    staleParts: staleNames,   // the NAMES that moved — the panel says which, not "something"
    stale: staleNames.length > 0,
    capabilities: s.capabilities || null,   // null = not started yet, NOT "has nothing"
    usedBy: s.usedBy || [],                 // which applications are using this agent
    worklist: s.worklist || [],
    startedAt: s.startedAt,
  };
  });

// The conversations that already exist on disk for a directory — the claude CLI
// stores each session at ~/.claude/projects/<cwd with / → -> as <sessionId>.jsonl.
// This is what makes transfer a CLICK: pick one, open({resume: sessionId, cwd}) and
// it is the SAME conversation continuing here. ~/.claude sits outside every project
// root (the files API rightly refuses it), so it gets its own read-only call.
// The conversation itself, read from the transcript file — newest last. Tail-read
// only (these files reach GBs): the last few MB hold far more than any panel shows.
// Returns simplified messages the RFC-048 renderers already know how to draw.
function transcriptMessages(cwd, sessionId, { limit = 50 } = {}) {
  const file = path.join(os.homedir(), ".claude", "projects", cwd.replace(/\//g, "-"), `${sessionId}.jsonl`);
  let fd, size;
  try { fd = fs.openSync(file, "r"); size = fs.fstatSync(fd).size; } catch { return []; }
  const want = Math.min(size, 4 * 1024 * 1024);
  const buf = Buffer.alloc(want);
  fs.readSync(fd, buf, 0, want, size - want);
  fs.closeSync(fd);
  let lines = buf.toString("utf8").split("\n");
  if (want < size) lines = lines.slice(1); // first line is a partial record
  const out = [];
  let lastUsage = null; // declared HERE — an implicit global leaked one session's meter into another
  const callNames = new Map(); // tool_use id -> name, so a replayed result gets the same budget the live pump gave it

  for (const line of lines) {
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    // Subagent (sidechain) records live in the same transcript. Their usage/model
    // must NEVER rule the meter (a haiku subagent's window shrank the ruler 5× and
    // flared the meter to "due" on every attach), and their chatter isn't the
    // conversation — skip the whole record.
    if (rec.isSidechain) continue;
    const ts = Date.parse(rec.timestamp) || undefined;
    if (rec.type === "user") {
      const c = rec.message?.content;
      if (typeof c === "string") {
        if (c && !c.trimStart().startsWith("<")) out.push({ kind: "user.prompt", text: c, ts });
      } else if (Array.isArray(c)) {
        for (const b of c) {
          if (b.type === "text" && b.text && !b.text.trimStart().startsWith("<"))
            out.push({ kind: "user.prompt", text: b.text, ts });
          // the work is part of the conversation — results replay too
          else if (b.type === "tool_result")
            out.push({
              kind: "tool.result",
              id: b.tool_use_id,
              ok: !b.is_error,
              detail: brief(b.content, resultBudget(callNames.get(b.tool_use_id))),
              // Replay shows the picture too — a log that only shows it live is a log that forgets.
              ...(filedImage(b.content) ? { image: filedImage(b.content) } : {}),
              ts,
            });
        }
      }
    } else if (rec.type === "system" && rec.subtype === "compact_boundary") {
      // the receipt: compaction is a real event with the harness's own numbers
      // (his 458k → 9k) — never again a mystery whether it worked
      const cm = rec.compactMetadata || {};
      out.push({ kind: "compaction.after", trigger: cm.trigger, preTokens: cm.preTokens, postTokens: cm.postTokens, ts });
    } else if (rec.type === "assistant") {
      // the meter reads from here — EVERY conversation's context fill is in its
      // transcript, so every conversation gets the bar, not just live ones.
      // model rides along: it names the real context window (fable = 1M).
      const u = rec.message?.usage;
      if (u) lastUsage = {
        kind: "usage",
        model: rec.message?.model,
        contextTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
        contextWindow: contextWindowOf(rec.message?.model),
        ts,
      };
      for (const b of coalesceText(rec.message?.content || [])) {
        if (b.type === "text" && b.text) out.push({ kind: "assistant.text", done: true, delta: "", text: b.text, ts });
        else if (b.type === "thinking" && b.thinking) out.push({ kind: "assistant.thinking", done: true, delta: "", text: b.thinking, ts });
        else if (b.type === "tool_use") {
          callNames.set(b.id, b.name);
          out.push({ kind: "tool.call", id: b.id, name: b.name, summary: toolSummary(b.name, b.input), input: b.input, ts });
        }
      }
    }
  }
  const tail = out.slice(-limit);
  if (lastUsage) tail.push(lastUsage);
  return tail;
}

// Dismissed conversations: a LIST decision, not a delete — the transcript on disk
// is Claude Code's own history and stays untouched. ~/.autobot/agents-dismissed.json
// is a flat map "projectCode:sessionId" -> dismissedAt (his ask 2026-08-24: "I need
// to be able to delete sessions I'm not using anymore").
const DISMISSED_FILE = path.join(os.homedir(), ".autobot", "agents-dismissed.json");
const readDismissed = () => {
  try { return JSON.parse(fs.readFileSync(DISMISSED_FILE, "utf8")); } catch { return {}; }
};
function dismissTranscript(projectCode, sessionId) {
  const map = readDismissed();
  map[`${projectCode}:${sessionId}`] = Date.now();
  fs.mkdirSync(path.dirname(DISMISSED_FILE), { recursive: true });
  fs.writeFileSync(DISMISSED_FILE, JSON.stringify(map, null, 2));
  return true;
}

function transcriptsFor(cwd, projectCode) {
  const dir = path.join(os.homedir(), ".claude", "projects", cwd.replace(/\//g, "-"));
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return []; }
  const dismissed = readDismissed();
  const out = [];
  for (const name of entries) {
    // top-level sessions only — agent-*.jsonl are subagent transcripts
    if (!/^[0-9a-f-]{36}\.jsonl$/.test(name)) continue;
    if (projectCode && dismissed[`${projectCode}:${name.slice(0, -6)}`]) continue;
    const file = path.join(dir, name);
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    // "what it's about": the summary record if the file starts with one, else the
    // first user message — read only the head, these files can be GBs
    let about = "";
    let fallback = "";
    try {
      const fd = fs.openSync(file, "r");
      const buf = Buffer.alloc(64 * 1024);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      let textAbout = "";
      let title = "";
      const scan = (chunk) => {
        for (const line of chunk.split("\n")) {
          try {
            const rec = JSON.parse(line);
            // the newest ai-title IS the tab name he recognizes — titles are
            // rewritten as the conversation goes on, so the last one wins
            // (evidence: 1.5GB transcript, 10 ai-titles, 0 summary records)
            if (rec.type === "ai-title" && rec.aiTitle) title = rec.aiTitle;
            else if (rec.type === "summary" && rec.summary && !title) title = rec.summary;
            else if (rec.type === "user" && !textAbout) {
              const c = rec.message?.content;
              const text = typeof c === "string" ? c : Array.isArray(c) ? c.find((b) => b.type === "text")?.text : "";
              if (text && !text.trimStart().startsWith("<")) textAbout = text;
              else if (text && !fallback) fallback = text.replace(/<[^>]*>/g, " ");
            }
          } catch {} // partial boundary lines — fine
        }
      };
      scan(buf.toString("utf8", 0, n));
      if (st.size > n) {
        // titles live near the END of a long file — scan the tail too, its last wins
        const tail = Buffer.alloc(Math.min(st.size - n, 256 * 1024));
        const fd2 = fs.openSync(file, "r");
        const tn = fs.readSync(fd2, tail, 0, tail.length, st.size - tail.length);
        fs.closeSync(fd2);
        scan(tail.toString("utf8", 0, tn));
      }
      about = title || textAbout;
    } catch {}
    out.push({
      sessionId: name.slice(0, -6),
      lastActive: st.mtimeMs,
      sizeBytes: st.size,
      about: (about || fallback).replace(/\s+/g, " ").trim().slice(0, 140),
    });
  }
  return out.sort((a, b) => b.lastActive - a.lastActive).slice(0, 50);
}

module.exports = {
  brief,
  resultBudget,
  HARNESS_RESULT_BUDGET,
  autoCompactionFields, // test seam: the distance fields are OMITTED (not null) on a dead state
  // TEST SEAM (G-85): a push onto a BUSY session's queue is discarded, not deferred — so the valve
  // holds it for the turn boundary. Driven directly because the only honest proof is that
  // fireCompaction on a mid-turn session does not touch `input` at all.
  fireCompaction, pushCompact, flushTurnEndHooks,
  sendContent, startInjection, postCompactionInjection, // RFC-013 test seams
  sdkOptionsOf, // test seam (G-17): proves every session's options force auto-memory OFF
  composedStamp, skillsStamp, skillMtimes, compositionOf, // test seam: proves which fields staleness watches, and that the hot path is cached
  repoHolding, // test seam: a lane's branch may live in a COUPLED repo, not the session's own folder
  purgeAgent, agentRuns, tools,
  // TEST SEAM: a subagent's liveness is kept in SESSION state because a subagent has no run
  // record to keep it in — so the only way to prove the clock starts, ticks, stops at the result
  // and is NOT reset by the nudge's own receipt is to drive these two directly.
  noteSubagent, subagentsOf, endSubagents,
  setThinking, thinkingOf, // the thinking knob — RFC-073's cousin: how much of the reasoning reaches the window
  open, send, answerPermission, interrupt, wipeWhiteboard, laneRuns, stripRuns, deleteLaneRun, muteRun, removeLaneByBranch, announceLaneRemoved, announceAssigned, recordLaneBroughtIn, models, setModel, subscribe, history, kill, reinit, announceReinit, list, keyOf, noteUsedBy,
  transcriptsFor, transcriptMessages, dismissTranscript, toolSummary,
  // ONE READER FOR THE RUN STORE. host.cjs and files-host.cjs each opened this
  // file by path; with the name changing, a missed caller reads an empty object
  // and silently reports no resumable sessions — the same "both halves moved,
  // nothing left answering" shape that cost the blank-code-panel hour. Anyone
  // who needs the store takes it from here, so the rename is one edit forever.
  EVENTS,
  emitAmbient, ambientHistory, subscribeAmbient, ambientAudience, // ambientAudience: test seam — who an ambient event is offered to
  announceDocument, sweepDocuments, markBlock, releaseDocumentFires, documentFires,
  weights,
  loadSessionStore: loadStore,
  saveSessionStore: saveStore,
  // RFC-012 — THE TURN BOUNDARY, EXPORTED SO IT CAN BE PROVEN. Holding a pointer until the agent
  // yields is the kind of behaviour that is invisible when it is right and indistinguishable from
  // "the hook never fired" when it is wrong, and the only thing that separates those two readings
  // is a test that can drive the boundary without a live model on the other end.
  TURN_SETTLE_MS, idleWakeMs, __setIdleTick, fireHooks, armTurnEnd, armIdle, flushTurnEndHooks, maybeNudge, quietOf, nudgePicks,
  // AUTO-COMPACTION — the release valve. `maybeCompact`/`passReadyFor` exported as test seams so the
  // valve can be driven without a live model; `stopCompaction`/`compactionState` are the bridge's.
  maybeCompact, passReadyFor, stopCompaction, stopCountdown, compactionState, sourceNote, __setRegistryReindexMs,
  compactionSettings: compaction.readSettings, writeCompactionSettings: compaction.writeSettings,
};
