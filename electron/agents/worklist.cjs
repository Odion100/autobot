// THE AGENT WORKLIST — harness state, not project content (Odion's framing, via
// systemview-test, 2026-08-25). Every session gets one, in any repo, in any room.
//
// WHY A TOOL AND NOT A CONVENTION: without a tool call a plan is prose the model
// writes and forgets. With one it is state that outlives the turn and anything
// watching the event stream can render it.
//
// MEASURED FIRST (2026-08-25): this SDK ships NO todo tool. Asked to plan with
// one, the model called ToolSearch("todo task list checklist") and got back
// cron/task/worktree/messaging — nothing. So `case "TodoWrite"` in sessions.cjs's
// toolSummary is dead code from an older tool set, and systemview-test's premise
// was right: the harness has to provide this. We provide it as an in-process SDK
// MCP tool, which means no subprocess, no port, and the handler runs right here
// where the session state lives.
//
// THE WHOLE LIST, EVERY CALL — never deltas. That rule is enforced at the TOOL,
// not just in the event: if the only way to write is to send the entire list,
// a delta cannot be expressed, so a subscriber arriving mid-session can always
// render from one event. Their argument, and it belongs one layer lower than
// they proposed it.
const fs = require("fs");
const os = require("os");
const path = require("path");
// THE SDK IS LOADED WHERE IT IS USED, NOT AT MODULE SCOPE — because this module has two readers
// and only one of them wants an MCP server. `@anthropic-ai/claude-agent-sdk` is ESM-only
// (`type: module`, no `require` export), so a top-level require makes the WHOLE module unloadable
// to any CommonJS caller on a node older than 22.12 — and the hub runs v20.11.1 while the shell and
// the terminal run 22+. Measured 2026-10-27: a saved spec in the hub tried to read a run record and
// got `ERR_REQUIRE_ESM` for the SDK, a dependency it never wanted; the run-record half of the
// nudge's law could not be defended from the one process that hosts the specs. Requiring inside
// `toolsFor`/`serverFor` keeps the data functions reachable from anywhere.
const { z } = require("zod");

const SERVER = "worklist";
const TOOL = "set";
const TOOL_READ = "get";
// SDK MCP tools are addressed as mcp__<server>__<tool>; a definition that pins
// `tools` must include this name or the agent silently loses its worklist.
const TOOL_NAME = `mcp__${SERVER}__${TOOL}`;
const TOOL_READ_NAME = `mcp__${SERVER}__${TOOL_READ}`;
// THE WHITEBOARD — the worklist's sibling, same store, same lifetimes (his design, 2026-09-16).
// The list is the state of the WORK; the board is the state of the CONVERSATION — drafts under
// discussion, values being worked out, the things that otherwise float up the chat and have to be
// re-said. One tool is the whole API: markdown in replaces the board, nothing in wipes it.
const TOOL_ATTACH = "attach";
const TOOL_BOARD = "whiteboard";
const TOOL_STATUS = "status";
const TOOL_ATTACH_NAME = `mcp__${SERVER}__${TOOL_ATTACH}`;
const TOOL_BOARD_NAME = `mcp__${SERVER}__${TOOL_BOARD}`;
const TOOL_STATUS_NAME = `mcp__${SERVER}__${TOOL_STATUS}`;
const TOOL_ASSIGN = "assign";
const TOOL_ASSIGN_NAME = `mcp__${SERVER}__${TOOL_ASSIGN}`;
// All names, for the allow-list: pinning `tools` without the reader leaves an
// agent able to write a plan it can never read back.
const TOOL_NAMES = [TOOL_NAME, TOOL_READ_NAME, TOOL_ATTACH_NAME, TOOL_BOARD_NAME, TOOL_STATUS_NAME, TOOL_ASSIGN_NAME];

// ONE ACTIVE ITEM, enforced rather than requested (their §3 left it to me).
// "What is it doing right now" has to be unambiguous or the rendering is a guess;
// a rule the tool applies can't drift, a convention the model remembers will.
// Extra actives are demoted to pending in order, so the FIRST one wins — the
// model's own ordering is the intent, and we don't reorder its plan.
// WHERE THE STEPS CAME FROM. A skill is a procedure — an ordered list of steps someone follows —
// so when one fires, its steps ARE a worklist. Recording which skill they came from is what turns
// "the skill fired" into "the skill was executed, and it got to step 3."
//
// That gap is real and it is the one thing we could never measure about a skill: the Skill tool
// tells us it was CHOSEN, and nothing at all tells us it was FOLLOWED. An agent can read seven
// steps, do two, and the system sees a success.
//
// `source` is provenance, `owner` is ownership, and they are orthogonal on purpose: a job's list is
// owned by `job:<id>` and may carry steps sourced from several skills. One structure, two questions
// — whose plan is this, and where did these steps come from.
const sourceOf = (v) => String(v || "").trim().slice(0, 60);

function normalize(items = []) {
  let seenActive = false;
  return items.slice(0, 50).map((it, i) => {
    let state = it.state === "active" || it.state === "done" ? it.state : "pending";
    if (state === "active") {
      if (seenActive) state = "pending";
      else seenActive = true;
    }
    return {
      id: String(it.id ?? i + 1),
      text: String(it.text ?? "").slice(0, 300),
      state,
    };
  }).filter((it) => it.text);
}


// ---------------------------------------------------------------------------------------------
// DURABLE WORKLISTS — RFC-005 §3. One concept, two lifetimes.
//
// The worklist was session state: it lived in the session store under the session's own key, and
// nothing outside that session could read it. That is right for a conversation and wrong for a
// JOB, where reading the plan after the run is the entire point — a job that ran at 3am is a job
// nobody watched, so the list it left behind is the only account of what it did.
//
// So the worklist gains an OWNER instead of gaining a parallel structure. `session:<key>` today,
// `job:<id>` when jobs land, `<cwd-key>` for the terminal door that already wrote here. The RFC is
// explicit about why it must not be a second "job steps" model: two structures describing the same
// progress drift within a month, and then the surface showing one is lying about the other.
//
// ONE FILE PER OWNER, and the file is the truth. Not a cache beside the session store — a copy
// that can disagree is worse than no copy, and the session store already proved it by holding a
// `worklist` key nobody could read from outside.
// Overridable for TESTS ONLY. The retention test calls pruneRuns(now + 15 days) — run against
// the real store, that swept every closed run on the machine, including the user's live lane
// records (2026-09-17, his rows vanished). A test that exercises a janitor gets a scratch house.
const DIR = process.env.AUTOBOT_WORKLISTS_DIR || path.join(os.homedir(), ".autobot", "worklists");

// An owner is a free-form string; it becomes a filename, so it is sanitised rather than trusted.
// `job:abc` and `session:abc` must not collide, which is why the separator survives as a dash
// instead of being stripped.
const fileFor = (owner) =>
  path.join(DIR, `${String(owner || "unowned").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(-90)}.json`);

// SIDECARS ARE DOTFILES, and the rule is enforced in one place so it cannot rot: `all()` reads
// every .json in this directory as a worklist, so anything else living here has to be excluded by
// SHAPE rather than by name. A leading dot is a shape fileFor() cannot produce — it strips every
// character outside [a-zA-Z0-9] to a dash and then strips leading dashes — so no owner, however
// it is spelled, can ever collide with a sidecar or be hidden by this filter.
const isSidecar = (name) => name.startsWith(".");

function readFile(owner) {
  try {
    return JSON.parse(fs.readFileSync(fileFor(owner), "utf8")) || {};
  } catch {
    return {};
  }
}

function read(owner) {
  const r = readFile(owner);
  return Array.isArray(r.items) ? r.items : [];
}

const readBoard = (owner) => String(readFile(owner).whiteboard || "");

function save(owner, patch) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const cur = readFile(owner);
    // `updatedAt` is not decoration: for a list nobody watched, "when did this last move" is the
    // difference between a job that finished and a job that stopped.
    // EVERY KEY A WRITER DOES NOT OWN IS CARRIED FORWARD BY HAND, and one that is forgotten here
    // is silently destroyed by the next unrelated write — the lesson the whiteboard already taught
    // (a set() that clobbered the board made the two features enemies). `broughtIn` was the first
    // passenger; `selfDirected` (RFC-066) is the newest, and it rides for the same reason: it is
    // stamped once at a run's birth, so every later list write is a write that does not know it.
    // A WRITER MAY KEEP THE CLOCK WHERE IT WAS by passing its own `updatedAt` — markNudged does,
    // because the chaser's stamp is bookkeeping and not movement: RFC-078's standing judge
    // (run-untouched-for-days) reads this field as "when did somebody move this", which is what
    // the comment above always promised it meant. Every ordinary write still stamps now.
    const next = { owner, items: cur.items || [], source: cur.source, whiteboard: cur.whiteboard, session: cur.session, broughtIn: cur.broughtIn, status: cur.status, muted: cur.muted, repo: cur.repo, selfDirected: cur.selfDirected, attachments: cur.attachments, nudges: cur.nudges, brief: cur.brief, costBase: cur.costBase, cost: cur.cost, idleMin: cur.idleMin, cooldownMin: cur.cooldownMin, ctxCeilingPct: cur.ctxCeilingPct, nudgeOff: cur.nudgeOff, truncated: cur.truncated, openPos: cur.openPos, closePos: cur.closePos, ...patch, updatedAt: Number(patch && patch.updatedAt) > 0 ? Number(patch.updatedAt) : Date.now() };
    if (!next.source) delete next.source;
    if (!next.whiteboard) delete next.whiteboard;
    if (!next.session) delete next.session;
    if (!next.broughtIn) delete next.broughtIn;
    if (!next.status) delete next.status;
    // MUTED IS A PASSENGER, and the comment above is why it has to be named here by hand: it is
    // set by his press and every later list write is a write that knows nothing about it. Missing
    // from this literal, a mute survived exactly until the next time the agent ticked an item —
    // which is the one moment it most needed to hold, since working on a long list is precisely
    // what he muted it expecting.
    if (!next.muted) delete next.muted;
    if (!next.repo) delete next.repo;
    // A PASSENGER LIKE THE REST, named here by hand for the reason the comment above gives: set by
    // one write and unknown to every later one, so leaving it out of the carry list destroys it on
    // the next tick — which is precisely when a truncated run is still being worked.
    if (!next.truncated) delete next.truncated;
    // G-159 — the position stamps are passengers too, stamped once at the open and once at the
    // close; every tick in between is a write that knows nothing about them. Left off this list,
    // the suite's second write destroyed the foot it had just planted — caught at authoring.
    if (!next.openPos) delete next.openPos;
    if (!next.closePos) delete next.closePos;
    // RFC-102 §2 — passengers like the positions, and named here for the reason this literal's own
    // comments give twice: stamped once at the two endings, so every tick in between is a write that
    // knows nothing about them and would destroy them by omission.
    if (!next.costBase) delete next.costBase;
    if (!next.cost) delete next.cost;
    // ABSENT, NEVER EMPTY — the row's tell is whether a brief EXISTS, so "" would draw a quote
    // mark over nothing. It is also a passenger above: the owing agent ticking an item is a write
    // that knows nothing about the sender's statement, and would otherwise erase it.
    if (!next.brief) delete next.brief;
    // FALSE IS ABSENT, ON PURPOSE. Every run record already on disk is commissioned work, so
    // "no key" and "false" must be the same answer — which is what makes this need no migration.
    if (!next.selfDirected) delete next.selfDirected;
    // AN EMPTY LIST IS NO LIST. A run with nothing attached must read exactly like every run
    // already on disk — which is what makes this need no migration (RFC-072 §11.2).
    if (!Array.isArray(next.attachments) || !next.attachments.length) delete next.attachments;
    // ABSENT IS "NEVER NUDGED", so an explicit null from an items write clears it rather than
    // writing a zero nobody can distinguish from a count.
    if (!next.nudges) delete next.nudges;
    fs.writeFileSync(fileFor(owner), JSON.stringify(next, null, 2));
  } catch {}
}

// DID THE LIST ACTUALLY MOVE? — the question the nudge count rests on, and for ten days the code
// answered a different one. `write()` dropped `nudges` on EVERY write, so the count measured
// "nobody TOUCHED the list" while the nudge's own first instruction — "FIRST, BRING THE LIST
// CURRENT … write it now", added 2026-12-18 — told the agent to do the one thing that zeroed it.
// Obeying the chase cancelled the chase. Measured 2026-12-28 off a four-hour stretch of one
// session: cycle positions descending 7 → 5 → 2 → 1 with the done count frozen at 17 of 23, 31
// nudges on one run and 28 on another, ~90 nudge turns in the transcript, and `giveUpAfter: 10`
// never once reached — which is also why a stop AT the top could never have fired.
//
// MOVEMENT IS A CHANGE IN THE STEPS THEMSELVES — a state ticked, a text edited, an item added,
// split or removed. An identical rewrite is the honest report of a stall, and it KEEPS the count.
// Deliberately not "the done count rose": splitting an item into the steps it really is, or
// rewording one as understanding arrives, is real movement and the nudge asks for exactly that.
const sigOf = (items) =>
  (Array.isArray(items) ? items : [])
    .map((i) => `${String((i && i.state) || "")}\u0000${String((i && i.text) || "")}`)
    .join("\u0001");
function movedFrom(owner, items) {
  try {
    const cur = readFile(owner) || {};
    if (!Array.isArray(cur.items)) return true; // nothing to compare against: a first write moves
    return sigOf(cur.items) !== sigOf(items);
  } catch {
    return true; // unreadable: treat as movement rather than pin a count on a guess
  }
}

// The list and the board share one file, so each write patches its own half and PRESERVES the
// other — a set() that clobbered the whiteboard would make the two features enemies.
// MOVING THE LIST RESETS THE NUDGE COUNT, and that is what makes "nudged 3 times, no movement"
// literally true rather than a figure of speech. An agent that comes back, does a step and stalls
// again earns a fresh set of nudges, which is right — it is a different stall. `nudges` is a
// PASSENGER in save(), so omitting the key preserves the count; only movement clears it.
function write(owner, items, source = "") {
  save(owner, { items, source: source || undefined, ...(movedFrom(owner, items) ? { nudges: null } : {}) });
  return items;
}

function writeBoard(owner, text) {
  const t = String(text || "").slice(0, 20000);
  save(owner, { whiteboard: t || undefined });
  return t;
}

// WHICH REPO HOLDS THE LANE'S BRANCH — stamped once at registration, where repoHolding just
// answered it (his catch: autobot lanes and systemview lanes read identically on the strip, so
// the row could not answer "is this repo clean"). A project CODE when the registry knows the
// folder, the folder's basename when it does not. On the record, so the row survives restarts
// like everything else the strip draws.
function markLaneRepo(id, repo) {
  const owner = runOwner(String(id || ""));
  const name = String(repo || "").trim().slice(0, 80);
  if (!name) return null;
  try { if (!fs.existsSync(fileFor(owner))) return null; } catch { return null; }
  save(owner, { repo: name });
  return name;
}

// ---------------------------------------------------------------------------------------------
// RUNS — an EXECUTION owns its list (his design, 2026-09-17). One flat list per session broke the
// moment skills chain: "a skill replaces what's on the list" meant replace = destroyed evidence,
// and the half-done list of the outer skill was exactly the artifact worth keeping. So a skill
// firing is a RUN, the run owns its list under `run:<id>`, and the session's own plan stays its
// own file. Completion is OBSERVED, not declared: a run with every item done is finished; one
// left mid-flight is the record of where it died. No state flag to lie with.
// ---------------------------------------------------------------------------------------------
// RETENTION — his rule: no stale logs piling up. A CLOSED run (every item done) is a record
// nobody will read again; the sweep runs once per process start, quietly. A run that DIED
// mid-list is never swept — where a procedure died is the record, and it stays until someone acts
// on it.
//
// THE WINDOW IS A SETTING, NOT A CONSTANT — his ask by name: "how quickly the worklist gets
// deleted should be added to the worklist settings." It lives in the same store the cog panel
// already reads and writes (`nudge.json`, `keepHours`), because a number only an agent can change
// is a number he has to ask for every time.
//
// READ PER SWEEP, and lazily: the janitor runs at module load, so a top-level require would make
// every consumer of the worklist pull in the settings module to delete nothing. A store that cannot
// be read falls back to the default rather than refusing to prune — a janitor that stops working
// because a settings file is malformed is a worse failure than one that uses twelve hours.
// WORK HAS ARTIFACTS; A LIST IS A RECEIPT. A `job:` or `lane:` run ties a branch, a report pointer
// and a bring-in receipt to the work they came from, so sweeping its record orphans all three. A
// `skill:` run is a procedure's own bookkeeping — read the day it ran, never again.
//
// Applying ONE window to both emptied his jobs and lanes tabs: 93 job/lane sources were left with
// closed-run residue in the chore stamps and no record behind it. His correction, and it is the
// whole rule: "I never meant the job lanes… I was only talking about what is the list."
const { KINDS, kindOf, PREFIXES, OWN_PREFIXES } = require("./runKinds.cjs");

// Kept for readers that want the old predicate shape; it derives, so it cannot disagree.
const WORK_SOURCE = { test: (s) => !!(kindOf(s) || {}).work };
const KEEP_FALLBACK_H = 12;
const KEEP_WORK_FALLBACK_H = 24 * 14;
function windows() {
  try {
    const s = require("./nudge.cjs").readSettings();
    return { list: s.keepHours * 3600000, work: s.keepWorkHours * 3600000 };
  } catch {
    return { list: KEEP_FALLBACK_H * 3600000, work: KEEP_WORK_FALLBACK_H * 3600000 };
  }
}
const keepFor = (source, w) => (WORK_SOURCE.test(String(source || "")) ? w.work : w.list);
// A SOURCE THAT STARTS "lane/" IS A MISSPELLED LANE, not a kind of run. Every reader keys on
// "lane:", so this spelling files a record nothing can ever show — the write door refuses it by
// name (sessions.cjs), and pruneRuns retires the ones already on disk. One predicate, so the
// refusal and the janitor can never drift apart about what the dead convention looks like.
const misspelledLane = (source) => /^lane\//.test(String(source || ""));

function pruneRuns(now = Date.now(), keep = null) {
  const w = keep == null ? windows() : { list: keep, work: keep };
  let names = [];
  try { names = fs.readdirSync(DIR); } catch { return 0; }
  let swept = 0;
  for (const n of names) {
    if (!n.startsWith("run-") || !n.endsWith(".json")) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(DIR, n), "utf8"));
      // THE PRE-`lane:` CONVENTION IS RETIRED (2026-10-14). Three records from 2026-09-28 carried
      // source "lane/<branch>" — written before registration settled the spelling as
      // "lane:<branch>" — and they were invisible AND immortal: unreadable by every door BY
      // DESIGN (laneRuns, stripRuns and registeredLanes all key on "lane:"), and never all-done,
      // so the age rule below never aged them out. Their branches are long deleted, so
      // normalising them into visibility would draw rows pointing at nothing, in rooms that never
      // asked — retirement is the honest end, and the proactive report of 2026-10-14 preserves
      // what each one said.
      if (misspelledLane(r.source)) {
        fs.unlinkSync(path.join(DIR, n));
        swept++;
        continue;
      }
      const items = Array.isArray(r.items) ? r.items : [];
      if (items.length && items.every((i) => i.state === "done") && now - (r.updatedAt || 0) > keepFor(r.source, w)) {
        fs.unlinkSync(path.join(DIR, n));
        swept++;
      }
    } catch {}
  }
  return swept;
}
try { pruneRuns(); } catch {}

// ---------------------------------------------------------------------------------------------
// LAST DONE — the residue a swept run leaves behind (RFC-067 §4, the one build chores needed).
//
// THE PROBLEM: the board asks "did a run with this line's source close inside the current period",
// and pruneRuns deletes closed runs after fourteen days. A MONTHLY line therefore has no run left
// to find and reads "never" when the truth is "42 days ago" — wrong in exactly the case the board
// exists for.
//
// WHY NOT AN EXCEPTION IN THE JANITOR, which was the other candidate:
//   1. A run only exists BECAUSE a source was given — writeRun is the sole writer of run files and
//      is never called without one. So "sourced runs" is every run there is, and an exception for
//      them is pruneRuns repealed.
//   2. Narrowing it to "sources that are on somebody's board" makes the janitor read the agent
//      registry. This module is deliberately registry-free (see `checkSource`, injected by
//      sessions.cjs for precisely that reason).
//   3. Even narrowed it keeps WHOLE records — items, whiteboard, receipt — one per execution,
//      forever, for the sources that fire most often. A daily line is 365 files a year nobody will
//      ever read, which is the pile the janitor exists to prevent.
//
// SO: ONE INTEGER PER (PROCEDURE, PLACE), written at the moment a run closes. It cannot grow with
// time, only with the number of distinct procedures — and pruneRuns is not reopened, which matters
// for the one function here that has already destroyed the user's live records once.
//
// IT IS NOT A SECOND TRUTH, it is the same truth at lower resolution: the run record is PROOF and
// outranks the stamp wherever it still exists (see lastClosedBySource — both are read and the
// NEWEST wins, so they can only ever agree or the record can only ever be fresher). The stamp
// answers alone only for a period the janitor has already cleared.
//
// THE ONE PLACE THEY CAN DIFFER, stated rather than hidden: the user's 🗑 unlinks a run file and
// does not touch the stamp, so a deleted lane record leaves its "last done" standing. That is
// correct — deleting a record is not undoing the work — but it is the seam.
const STAMPS = path.join(DIR, ".chore-stamps.json");

function readStamps() {
  try {
    const r = JSON.parse(fs.readFileSync(STAMPS, "utf8"));
    return r && typeof r === "object" ? r : {};
  } catch {
    return {};
  }
}

// THE CLOSES LOG — a SEPARATE file from `.chore-stamps.json`, on purpose: the stamp keeps the last
// close (all a once-per-period chore needs, and what `lastClosedBySource` merges), and touching its
// shape would reach every reader of the board. A chore that runs MORE than once a period needs the
// COUNT, not just the newest, and that is the one thing a single timestamp cannot carry. So closes
// accumulate here as a short list of timestamps per source+place, and nothing that derives the
// once-per-period board reads this file — a count>1 chore is the only caller.
const CLOSES = path.join(DIR, ".chore-closes.json");
// A MONTH is the longest period the board asks about, so a close older than that can never be
// inside any live window — dropped on write so the file never grows without bound.
const CLOSES_KEEP_MS = 40 * 24 * 3600000;

function readCloses() {
  try {
    const r = JSON.parse(fs.readFileSync(CLOSES, "utf8"));
    return r && typeof r === "object" ? r : {};
  } catch {
    return {};
  }
}

// THE DIRTY SET AT THE LAST CLOSE — G-173. A THIRD file for the same reason the second one exists:
// the stamp keeps a timestamp per source+place and the closes log keeps a list of them, and neither
// can carry a payload without reaching every reader of the board.
//
// WHY IT IS KEYED BY PLACE AND NOT BY SOURCE, which is the one thing to get right here: the idle ask
// samples from `lastCloseOf(slot)`, the MAX across every source for that agent. A baseline filed per
// source would be the wrong one more often than not — the latest close is whichever procedure
// happened to finish last, so the baseline has to be filed where the question is asked.
//
// ONE ENTRY PER AGENT, overwritten at each close, never accumulated: the only window anybody asks
// about is "since the last close", so a history of baselines would be bytes nothing reads.
const CLOSE_BASES = path.join(DIR, ".close-bases.json");

function readCloseBases() {
  try {
    const r = JSON.parse(fs.readFileSync(CLOSE_BASES, "utf8"));
    return r && typeof r === "object" ? r : {};
  } catch {
    return {};
  }
}

// THE BASELINE FOR ONE AGENT, or null. Null means "no baseline", which `workSince` must read as
// ABSENCE rather than as an empty set — an empty set would subtract nothing and silently restore the
// bug this exists to fix.
function lastCloseBaseOf(place = "") {
  const p = String(place || "").toLowerCase();
  if (!p) return null;
  const row = readCloseBases()[p];
  return row && typeof row === "object" && Number(row.at) > 0 ? row : null;
}

// HOW MANY TIMES each source closed at or after `since`, scoped to one place ("" = every place).
// The count a "twice weekly" chore is measured against; 0 for a source with no closes in the window.
function closesSince(place = "", since = 0) {
  const floor = Number(since) || 0;
  const out = {};
  const closes = readCloses();
  for (const [src, byPlace] of Object.entries(closes)) {
    if (!byPlace || typeof byPlace !== "object") continue;
    let n = 0;
    for (const [p, list] of Object.entries(byPlace)) {
      if (place && p !== place) continue;
      if (Array.isArray(list)) n += list.filter((ts) => (Number(ts) || 0) >= floor).length;
    }
    if (n) out[src] = n;
  }
  return out;
}

// WHERE a run ran. A run's session owner is `session:<projectCode>:<sessionId>` (the same scheme
// laneRuns reads), and the project is the only handle a run record carries on whose work it was —
// nothing on it names an agent. "-" for an owner with no project in it, which is a real case
// (`session:<key>` from the terminal door) and not an error.
// A PLACE IS CASE-FOLDED, because one agent otherwise has TWO of them and its assigned work reaches
// neither. A live session is `session:<projectCode>:<id>` and `assign` writes
// `session:<projectCode>:assigned` — but five of ten agents on this machine have a slot that differs
// from their project code by CASE ALONE (buapp/BUApp, buapi/buAPI, bustudio/BUStudio,
// buvision/BUVision, relativescaletheory/RelativeScaleTheory), and anything that wrote the slot put
// the run somewhere no live session matches.
//
// MEASURED 2026-12-14, which is what settled the size of this fix: four `correction:work-manager`
// runs sat at `session:buapp:assigned` and `session:buapi:assigned` — 0/4, 0/3, 0/5, 0/1, five and
// six days old, `nudges` absent, never chased once. The only assigned run that WAS ever nudged
// belonged to the one agent whose slot and project code are identical. G-56 fixed the WRITER
// forward (6ffc224, and it resolves correctly — verified, including under the host's load order),
// and nothing moved the runs already on disk, nor could it have: a forward-only fix cannot reach
// them.
//
// FOLDING AT THE READER REPAIRS BOTH, past and future, and touches nobody's data. It is safe
// because every slot/projectCode difference here is case ONLY — checked across every definition —
// so no two agents can collide, and a stamp key that folds is a stamp key that stops splitting in
// two for the same agent.
const placeOf = (session) => {
  const m = /^session:([^:]+):/.exec(String(session || ""));
  return m ? m[1].toLowerCase() : "-";
};

// Called at a close and nowhere else. Monotone: a stamp never moves backwards, so an out-of-order
// write cannot age a line that was done more recently.
function stampClosed(source, session, ts = Date.now()) {
  const src = sourceOf(source);
  const when = Number(ts) || 0;
  if (!src || when <= 0) return null;
  const place = placeOf(session);
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const all = readStamps();
    const byPlace = all[src] && typeof all[src] === "object" ? all[src] : {};
    if ((Number(byPlace[place]) || 0) >= when) return Number(byPlace[place]);
    byPlace[place] = when;
    all[src] = byPlace;
    fs.writeFileSync(STAMPS, JSON.stringify(all, null, 2));
    // AND THE CLOSE IS LOGGED for a chore that runs more than once a period. Tied to the stamp
    // ADVANCING (one entry per forward close), pruned to the longest period on write so the file
    // cannot grow. A failure here never fails the stamp above — the once-per-period board, which
    // is every existing chore, does not read this file.
    try {
      const closes = readCloses();
      const cp = closes[src] && typeof closes[src] === "object" ? closes[src] : {};
      const list = (Array.isArray(cp[place]) ? cp[place] : []).map((n) => Number(n) || 0);
      list.push(when);
      const floor = when - CLOSES_KEEP_MS;
      cp[place] = list.filter((n) => n >= floor).sort((a, b) => a - b).slice(-200);
      closes[src] = cp;
      fs.writeFileSync(CLOSES, JSON.stringify(closes, null, 2));
    } catch {}
    // AND THE DIRTY SET AT THIS CLOSE — G-173. The close is the sampling point the idle ask measures
    // FROM, so it is the only moment the tree's pre-existing state can be captured; without it the
    // ask credits an agent with every path anybody left lying around, compared against a line derived
    // from `cost.files`, which `777f7d6` already taught to subtract its own baseline. One quantity,
    // corrected on one side and not the other, is what made the comparison meaningless.
    //
    // Swallowed on purpose and written AFTER the stamp, for the same reason the closes log is: a
    // failure here must never cost the close. Its cost is one ask going absent instead of wrong.
    try {
      const repo = repoOf(session, null);
      if (repo) {
        const dirty = dirtyPathsOf(repo);
        const row = { at: when, repo };
        // THE SAME CAP AND THE SAME HONESTY as `costBaseOf`: a tree dirtier than this cannot be
        // attributed in, so the baseline says how many it saw and carries no list — and the reader
        // turns that into an absent count rather than a number computed against half a baseline.
        if (dirty.length <= DIRTY_BASE_CAP) row.dirty = dirty;
        else row.dirtyOver = dirty.length;
        const bases = readCloseBases();
        if (!(Number((bases[place] || {}).at) > when)) {
          bases[place] = row;
          fs.writeFileSync(CLOSE_BASES, JSON.stringify(bases, null, 2));
        }
      }
    } catch {}
    return when;
  } catch {
    return null;
  }
}

// WHEN EACH PROCEDURE LAST CLOSED, as one map from one pass — because the board asks this per line
// and a per-line scan of the whole store would read every file three times over.
//
// READS NOTHING INTO EXISTENCE. This is the query half of the board and it writes nothing at all,
// which is the property that makes the board unable to disagree with what happened.
//
// `place` scopes it to one project; "" counts every place, which is the honest answer for a caller
// that has no placement to scope by.
function lastClosedBySource(place = "") {
  const out = {};
  const bump = (src, ts) => {
    if (src && ts > (out[src] || 0)) out[src] = ts;
  };
  for (const r of all()) {
    if (!r.owner.startsWith("run:") || !r.source) continue;
    if (place && placeOf(r.session) !== place) continue;
    // A CLOSE, NOT A VISIT: a run that died mid-list is the record of where it died, and it must
    // never check a line off. RFC-067: "a line checks off a CLOSED run, so a procedure abandoned
    // halfway leaves it unchecked — which is correct."
    if (!allDone(r.items)) continue;
    bump(r.source, r.updatedAt || 0);
  }
  const stamps = readStamps();
  for (const [src, byPlace] of Object.entries(stamps)) {
    if (!byPlace || typeof byPlace !== "object") continue;
    for (const [p, ts] of Object.entries(byPlace)) {
      if (place && p !== place) continue;
      bump(src, Number(ts) || 0);
    }
  }
  return out;
}

// One line's answer. 0 means never — an absence, never a guess at one.
const lastClosed = (source, place = "") => lastClosedBySource(place)[sourceOf(source)] || 0;

let runSeq = 0;
const newRunId = () => `r${Date.now().toString(36)}${(runSeq++ % 1296).toString(36).padStart(2, "0")}`;
const runOwner = (id) => `run:${id}`;
// WHEN A RUN STARTED, read back out of its own id. `newRunId` is `r<base36 ms><2-char seq>`, so the
// creation time is baked into every run file name and recoverable with no stored field and no
// migration — which is what lets an EXISTING run show when it began, not just when it last moved.
// A file that is not a `run-…` (the session's own plan is owner-named) or an id that does not parse
// to a plausible recent ms returns 0, and the caller falls back to `updatedAt`.
const startFromRunFile = (name) => {
  const m = String(name || "").match(/^run-r([0-9a-z]+)[0-9a-z]{2}\.json$/);
  if (!m) return 0;
  const ms = parseInt(m[1], 36);
  // sane window: after 2020-09-13 (the base36 length this decoder assumes) and not in the future
  return ms > 1600000000000 && ms < Date.now() + 86400000 ? ms : 0;
};
// THE RUN A VERB ACTS ON, RESOLVED THE SAME WAY `get` RESOLVES IT — off disk, by agent.
//
// `attach` and `status` both read the in-memory `currentRun` slot, and a HARNESS RESTART empties
// it. The run file survives, the chaser goes on nudging it, and the two verbs that are the only
// honest way to CLOSE a run — attach the account, then say "abandoned" — answer "no run is open"
// about a run `get` renders one line above. Measured 2026-11-10: a run opened before a shell
// restart could be read and advanced but could not be accounted for, so the doctrine's second
// ending was unreachable by the exact event that makes it necessary.
//
// MOST-RECENTLY-TOUCHED, not the chaser's stalest-first: these verbs act on the run you are
// STANDING on, where `get` is trying to show you the one you forgot. And the caller is told which
// run it landed on, because picking silently among several is how an attachment ends up on the
// wrong procedure with nothing on screen to say so.
function runToActOn(getRun, getOwner) {
  const live = getRun ? getRun() : null;
  if (live && live.id) return { run: live, named: false };
  const owner = getOwner ? String(getOwner() || "") : "";
  const open = owner ? openRunsFor(owner) : [];
  if (!open.length) return { run: null, named: false };
  // A TIE IS RESOLVED DETERMINISTICALLY, because two runs written in the same millisecond are a
  // real case (a procedure that opens its list and immediately splits it) and an arbitrary pick is
  // the silent-pick problem wearing a clock. Falling back to the owner string makes the answer
  // stable across processes and orderings — it is not MEANINGFUL, which is exactly why the reply
  // says a pick was made among several.
  const newest = open
    .slice()
    .sort((a, b) =>
      (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) || String(b.owner).localeCompare(String(a.owner)),
    )[0];
  return {
    run: { id: newest.owner.replace(/^run:/, ""), source: newest.source || "" },
    source: newest.source || "",
    named: true,
    count: open.length,
  };
}

// WHAT THE REPLY OWES WHEN THE RUN CAME OFF DISK. Recovering a run the slot had lost is the right
// behaviour and a SILENT recovery is not: the caller believed it was acting on the run it opened,
// and after a restart that belief is the thing being repaired. So say which source it landed on,
// and when more than one was open, say that too — a one-of-three pick the caller cannot see is how
// an account ends up filed against the wrong procedure.
//
// AND IT MUST NOT READ AS A HAPPY ENDING, which is what this sentence used to do. TWO VERY
// DIFFERENT THINGS ARRIVE HERE BY THE SAME PATH: (1) a restart emptied the slot and the run found
// on disk IS the one the caller opened — benign, and the belief is repaired; (2) the caller's run
// CLOSED, so `openRunsFor` cannot see it at all, and the pick lands on a DIFFERENT open run — the
// account filed against somebody else's procedure, which is exactly the silent failure the
// handbooks warn about and which NOTHING refuses. The mechanism is identical in both and this
// function cannot tell them apart, so the note names the second reading OUT LOUD instead of
// describing only the first. The caller is the one who knows which run it thought it was on; all
// it needs is to be told to check. Reported by BUApp, who read "recovered off disk" as reassurance
// in exactly the case where it was the warning.
const recoveredNote = (picked) =>
  !picked.named
    ? ""
    : ` — recovered off disk (${picked.source || "no source"})` +
      (picked.count > 1 ? `; ${picked.count} runs were open, this was the most recently touched` : "") +
      ". IF THAT IS NOT THE RUN YOU WERE ON, yours has closed and this landed on another open" +
      " procedure instead — nothing refuses here, so check before you rely on it.";

const allDone = (items) => items.length > 0 && items.every((i) => i.state === "done");

// The comeback: a harness restart mid-run must not orphan the run. The newest unfinished run
// with this source, started by this session, is still THE run — resume it instead of minting a
// second id and leaving a corpse that reads as died-at-step-3.
// THE MATCH IS THE AGENT, NOT THE SESSION — the other half of making a run session-agnostic, and
// the half that is easy to miss. With `r.session === session` a NEW session writing the same
// source minted a second run and left the first one open forever: the work was done under a fresh
// id while the original sat at 3/9, nudging, with nobody able to tell a resumed procedure from an
// abandoned one. An agent resumes its own open run wherever it is standing.
function openRunFor(session, source) {
  const place = placeOf(session);
  const mine = (r) => (place && place !== "-" ? placeOf(r.session) === place : r.session === session);
  const hit = all().find(
    (r) => r.owner.startsWith("run:") && r.source === source && mine(r) && !allDone(r.items)
  );
  return hit ? hit.owner.slice(4) : null;
}

// EVERY OPEN RUN THIS AGENT OWNS, READ OFF DISK — and the reason it exists is a measured failure of
// its absence.
//
// `get` is the one call that is supposed to survive a compaction, and it was rendering the open run
// from the session's `currentRun` — a SINGLE IN-MEMORY SLOT, overwritten by the next sourced write.
// So a session that wrote `skill:assignment`, left it at 9/11, and then ran a second procedure had
// no way to see the first: the slot held the second, the first stood open on disk, and `get`
// answered "6/6 done" about a session with unfinished work in it. Measured 2026-11-09, and the cost
// was not the missing row — it was that the agent read `get`, believed it, and told the human
// "nothing open" in writing while the chaser was already nudging about the run.
//
// THE CHASER READS DISK, SO THIS READS DISK, AND IT MATCHES THE SAME WAY `openRunFor` DOES — by the
// AGENT rather than the session string. Two readers of "what is open" that disagree is the whole
// bug; a door whose answer is narrower than the thing chasing you is worse than no door, because it
// reads as an all-clear.
function openRunsFor(session) {
  const place = placeOf(session);
  const mine = (r) => (place && place !== "-" ? placeOf(r.session) === place : r.session === session);
  return all()
    .filter((r) => r.owner.startsWith("run:") && mine(r) && r.items.length > 0 && !allDone(r.items))
    // STALEST FIRST, the chaser's own ordering — the run nobody has touched longest is the one most
    // likely forgotten, so it is the one to read first rather than the one to scroll to.
    .sort((a, b) => (Number(a.updatedAt) || 0) - (Number(b.updatedAt) || 0));
}

// THE LIVE SOURCED RUNS — open, and NOT declared abandoned. RFC-102 §1's ambient field reads this.
//
// WHY ABANDONMENT IS FILTERED HERE AND NOT BY THE CALLER, which is the decision this function exists
// to carry. `openRunsFor` deliberately returns every run with undone items, because the CHASER has
// to see a declared-abandoned run (that is how the account requirement is enforced — declared and
// unaccounted keeps being nudged). But "is this session working under a run" is a different
// question, and on that one an abandoned run is finished business: it has an account attached and
// nobody is advancing it.
//
// MEASURED, AND THE NUMBERS ARE WHY THIS IS NOT A REFINEMENT. On one real session 2026-12-27:
// fifteen open sourced runs, FOURTEEN of them declared abandoned, one live. An ambient `openRun`
// built on `openRunsFor` would have reported that session as working under a run on the strength of
// fourteen dead ones — and the reminder this field exists to feed (RFC-102 §§2-7) is specifically
// about detecting work that NOTHING is holding. The field would have inverted its own signal.
//
// NEWEST FIRST, the opposite of `openRunsFor`'s stalest-first chase order, because the question is
// "what am I on now" rather than "what have I forgotten".
// AND THE TIE IS BROKEN THE WAY `runToActOn` ALREADY BREAKS IT, ten lines down, for the reason
// written there: two runs written in the same millisecond are a REAL case — a procedure that opens
// its list and immediately splits it — and `updatedAt` alone has nothing to order them by, so the
// sort returns whatever order the filter happened to produce. An arbitrary pick is the silent-pick
// problem wearing a clock.
//
// FOUND BY TWO PEERS INDEPENDENTLY, 2026-12-27, and that is what made it a measurement rather than a
// theory: autobot ran `smoke:ambient-open-run` and it RED at the newest-first check; work-manager ran
// the same command against the same tree twenty minutes earlier and it came back GREEN. One green and
// one red on identical code is a flake confirmed, not argued — and neither seat could have shown it
// alone. My own first run was one of the greens, which is exactly why a passing guard proves nothing
// about determinism.
//
// Falling back to the owner string is not MEANINGFUL ordering; it is STABLE ordering, which is the
// whole requirement — the same set must answer the same way across processes and filter orderings.
/**
 * THE AMBIENT RUN FIELDS — RFC-102 §1's stamp, as ONE expression with one address.
 *
 * It lived inline in `sessions.cjs` and was RE-IMPLEMENTED by hand in the spec door that proves it,
 * which is the defect the blind pass found: neither the door nor the suite imported the production
 * line, so the stamp could have been made unconditional and all twenty-two assertions would have
 * stayed green. A proof that asserts a copy of the thing asserts the copy.
 *
 * HERE RATHER THAN IN A FILE OF ITS OWN, on this document's own precedent: `lineFor` sits beside the
 * population it reads because a reader of data this module already owns does not earn a file. This
 * reads `liveRunsFor`, two lines up.
 *
 * THE THREE DECISIONS IT CARRIES, each of which is a claim:
 *   · ABSENT, NOT EMPTY, when there is no run — `{openRun: {exists: false}}` must be answerable, and
 *     an empty string answers it the wrong way. That is why the object is spread and not filled in.
 *   · DECLARED-ABANDONED RUNS DO NOT COUNT — `liveRunsFor` carries that filter with its measurement
 *     behind it (one real session, fifteen open sourced runs, fourteen abandoned). The reminder this
 *     feeds is about work NOTHING is holding.
 *   · THE COUNT RIDES BESIDE THE NAME, because naming one of several is a PICK and a surface that
 *     picks silently is the thing this system keeps finding. `openRun` is the newest; `openRunCount`
 *     says whether that was a choice.
 *
 * An unreadable worklist dir is honestly unknown: both fields stay absent rather than claiming 0.
 */
function ambientRunFields(session) {
  try {
    const live = liveRunsFor(session) || [];
    if (!live.length || !live[0].source) return {};
    return { openRun: String(live[0].source), openRunCount: live.length };
  } catch {
    return {};
  }
}

function liveRunsFor(session) {
  return openRunsFor(session)
    .filter((r) => !abandonmentOf(String(r.owner).replace(/^run:/, "")))
    .sort(
      (a, b) =>
        (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) ||
        String(b.owner).localeCompare(String(a.owner)),
    );
}

// WHO COMMISSIONED THIS RUN (RFC-066 §3) — stamped AT BIRTH and never re-asked, because
// `selfDirected` is a fact about the moment the run STARTED, not about the moment of any later
// write. A backgrounded lane whose fifth list write lands in a turn the user did start must not be
// quietly relabelled as commissioned work, and a run resumed after a harness restart must not be
// relabelled either. So the flag is written only when the file does not exist yet; after that
// save() carries it forward like every other key its writer does not own.
//
// THE CALLER IS THE HOST, NEVER THE AGENT. sessions.cjs reads it off the session's current-turn
// origin; there is no tool parameter that reaches this, by construction — surfaces read state,
// they never testify, and a field an agent sets about its own provenance is testimony.
// THE BRIEF — his design, 2026-11-09: "they need to be able to submit more words than" a list of
// steps. A worklist item is one clause of work; a correction also has to carry WHY — what was
// violated, where, and what the sender saw — and that will not fit in a step without turning the
// step into a paragraph nobody can check off. So the record gains ONE prose field beside the
// items, written at the open and never by the owing agent: it is the sender's statement, not a
// status. Anything longer than a paragraph is a document, and attach({kind:"report"}) already
// points a run at one — this field is deliberately not a place to put a report.
// `onCollected` IS HOW THE BIRTH DELIVERS WITHOUT BLOCKING (RFC-100 §2). The collection below stays
// fire-and-forget on purpose — a run's birth must never wait on a remark parse — so the caller that
// can reach the agent hands in a callback instead of awaiting a promise this function keeps to
// itself. The other two callers pass nothing and are unchanged; what they lose is a delivery they
// have no channel for anyway (a job's run and an assigned run have no live session turn to inject).
// G-159 — WHERE THE WINDOW STOOD AT THIS MOMENT, read off the per-message file G-157's writer
// keeps (`~/.autobot/agents/<slot>.window.json`, stamped at every usage emit). RAW tokens/window/at
// and never a percentage — the reader derives the fraction, because a stored rounded pct is a
// hundred times apart from a fraction and somebody always trusts it (the units trap G-157's
// acceptance caught). null when the file is absent, torn, or windowless: a run opened by an agent
// nobody measures carries NO stamp, because absent is not zero — a bar footed at 0 for an agent
// standing at 55% is the exact lie the owner caught on his chart.
function windowPosOf(session) {
  try {
    const slot = placeOf(session);
    if (!slot || slot === "-") return null;
    const dir = process.env.AUTOBOT_AGENT_DEFS_DIR || path.join(os.homedir(), ".autobot", "agents");
    const f = JSON.parse(fs.readFileSync(path.join(dir, `${slot}.window.json`), "utf8"));
    const tokens = Number(f && f.tokens);
    const win = Number(f && f.window);
    const at = Number(f && f.at);
    if (!Number.isFinite(tokens) || tokens < 0 || !(win > 0)) return null;
    return { tokens, window: win, at: Number.isFinite(at) ? at : null };
  } catch {
    return null;
  }
}

// ── RFC-102 §2 · WHAT A CLOSING RUN COST ──────────────────────────────────────────────────────────
//
// Every run that closes is a free sample of what legitimately run-worthy work looks like, and a
// run's size is only knowable AT THE CLOSE — which is why §2 names the two endings as the sampling
// point. Nobody is asked anything, so there is nothing to shade: this population is the only thing
// standing between a derived line and a number somebody guessed.
//
// STAMPED AT THE TWO MOMENTS NOTHING ELSE CAN RECOVER, exactly as G-159's positions are, and for the
// same reason — the evidence decays. The BASE goes down at birth (where the repo stood, what the
// session had spent) because by the close there is nothing left to subtract from; the COST goes down
// once, on the write that ends the run.
//
// FILES AND COMMITS BOTH, which §2 decides and this only implements: they measure different things
// — files is how much, a commit is *somebody decided this was worth keeping* — the line derives
// either way, so recording both costs nothing and choosing now costs a guess.
//
// NULL IS AN ANSWER. A run in a directory that is not a git repo, or opened before this existed, has
// no measurable file cost, and writing 0 there would put a fabricated sample into the very
// population the design exists to keep honest. Absence is a state.
const gitOut = (dir, args) => {
  try {
    if (!dir) return "";
    return require("child_process")
      .execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", timeout: 4000, stdio: ["ignore", "pipe", "ignore"] })
      .trim();
  } catch {
    return "";
  }
};

// PORCELAIN IS COLUMNAR AND MUST NOT BE TRIMMED. `git status --porcelain` writes an unstaged
// modification as ` M path` — a LEADING SPACE in the two status columns — and gitOut's whole-output
// trim eats it on the FIRST line only, so the fixed slice(3) below then eats the first character of
// that line's path. Measured (G-173's follow-up, found by buweb USING the fix rather than reading
// it): `.systemview/boards/board.md` stored in a close baseline as `systemview/boards/board.md`, a
// path that can never match the tree again — so it read as newly-touched in every nudge forever,
// and against a zero-floor band that is a permanent ask. Only the file that happens to sort FIRST
// while unstaged-modified is hit, which is why it survived a 14-assertion suite whose fixtures led
// with untracked (`??`) lines. Every porcelain parse goes through this reader so the columns live.
const gitStatusLines = (dir) => {
  try {
    if (!dir) return [];
    return require("child_process")
      .execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8", timeout: 4000, stdio: ["ignore", "pipe", "ignore"] })
      .split("\n")
      .filter((l) => l.length > 3);
  } catch {
    return [];
  }
};

// WHERE THE RUN'S WORK LANDS. A lane stamps its own repo (markLaneRepo); everything else happens in
// the agent's own tree, which is on its definition — the same per-slot directory windowPosOf reads.
function repoOf(session, prior) {
  const r = prior && typeof prior.repo === "string" ? prior.repo : "";
  if (r) return r;
  try {
    const slot = placeOf(session);
    if (!slot || slot === "-") return "";
    const dir = process.env.AUTOBOT_AGENT_DEFS_DIR || path.join(os.homedir(), ".autobot", "agents");
    const def = JSON.parse(fs.readFileSync(path.join(dir, `${slot}.json`), "utf8"));
    return String((def && def.cwd) || "");
  } catch {
    return "";
  }
}

// THE BASE, at birth. `head` is what the repo's history is measured FROM; `turns` is what the session
// had already spent, so the run's own share is a subtraction rather than a total.
// HOW MANY DIRTY PATHS THE BASE MAY CARRY. A baseline longer than this is a tree nobody can
// attribute anything in, so the honest answer at the close is ABSENCE rather than a number computed
// against half a baseline.
const DIRTY_BASE_CAP = 500;

const dirtyPathsOf = (repo) => {
  const out = [];
  for (const line of gitStatusLines(repo)) {
    const f = line.slice(3).trim();
    if (f) out.push(f.includes(" -> ") ? f.split(" -> ").pop().trim() : f);
  }
  return out;
};

function costBaseOf(session, prior, turns) {
  const repo = repoOf(session, prior);
  const head = gitOut(repo, ["rev-parse", "HEAD"]);
  const base = { at: Date.now() };
  if (repo) base.repo = repo;
  if (head) base.head = head;
  if (Number(turns) >= 0) base.turns = Number(turns);
  // THE DIRTY SET AT THE OPEN — the thing the close had nothing to subtract.
  //
  // Found by a blind pass on RFC-102 and then MEASURED: a run of mine that changed zero files of its
  // own closed carrying `files: 16`, which was exactly the systemview tree's dirty count at that
  // moment — the previous run's uncommitted work and the human's. Without a baseline the union below
  // credits a run with every file anybody left lying around, and §3 derives its line off that
  // population, which is the one number this design exists to avoid guessing.
  if (repo) {
    const dirty = dirtyPathsOf(repo);
    if (dirty.length <= DIRTY_BASE_CAP) base.dirty = dirty;
    else base.dirtyOver = dirty.length; // said, never silently dropped
  }
  return base;
}

// THE COST, at the close. Each field is independently absent when it could not be measured, because
// a partial sample is still a sample and a zeroed one is a lie.
function costOf(prior, session, turns, nowTs) {
  const r = prior || {};
  const base = r.costBase && typeof r.costBase === "object" ? r.costBase : {};
  const repo = String(base.repo || "") || repoOf(session, r);
  const head = String(base.head || "");
  const now = Number(nowTs) > 0 ? Number(nowTs) : Date.now();
  const cost = { at: now };

  // HOW LONG IT RAN — off the base stamp, falling back to the run id, which encodes its own birth in
  // base36 (startFromRunFile). A run opened before the base existed still has an honest elapsed.
  const from = Number(base.at) || startFromRunFile(`${String(r.owner || "").replace(/^run:/, "run-")}.json`) || 0;
  if (from > 0 && now >= from) cost.ms = now - from;

  if (head && repo) {
    // COMMITS: what was decided worth keeping between the two stamps.
    const n = gitOut(repo, ["rev-list", "--count", `${head}..HEAD`]);
    if (/^\d+$/.test(n)) cost.commits = Number(n);
    // FILES: what was committed, PLUS what is dirty now AND WAS NOT DIRTY AT THE OPEN.
    //
    // Committed-only still reads 0 for a run that changed ten files and has not committed yet, which
    // is the shape of most runs at the moment they are abandoned — exactly the samples this
    // population most needs, and the reason the union is here at all. But the union against the
    // WHOLE tree credits a run with everybody else's mess: measured 2026-12-28, two runs closing
    // three minutes apart in one repo each recorded `files: 16`, which was that tree's dirty count
    // and not either run's work. Subtracting the baseline keeps the uncommitted-work case and drops
    // the attribution error.
    //
    // NO BASELINE MEANS NO NUMBER. A run opened before this stamp existed, or in a tree too dirty to
    // baseline, gets `files` ABSENT and `filesBasis` saying why — because a sample that measures the
    // wrong thing is worse than a missing one, and §3's line is derived off these.
    if (gitOut(repo, ["rev-parse", "--is-inside-work-tree"]) === "true") {
      const touched = new Set();
      for (const line of gitOut(repo, ["diff", "--name-only", `${head}..HEAD`]).split("\n")) if (line.trim()) touched.add(line.trim());
      if (Array.isArray(base.dirty)) {
        const was = new Set(base.dirty);
        for (const f of dirtyPathsOf(repo)) if (!was.has(f)) touched.add(f);
        cost.files = touched.size;
      } else {
        cost.filesBasis = Number(base.dirtyOver) > 0 ? "no-baseline-tree-too-dirty" : "no-baseline-run-predates-the-stamp";
        cost.commitsOnlyFiles = touched.size; // what CAN be attributed, named so it is not mistaken for `files`
      }
    }
  }

  // TURNS: the session's own spend across the run. Absent rather than 0 when either end is unknown —
  // "nobody counted" and "it took no turns" must not read alike.
  if (Number(base.turns) >= 0 && Number(turns) >= 0 && Number(turns) >= Number(base.turns)) {
    cost.turns = Number(turns) - Number(base.turns);
  }
  return cost;
}

// WHAT HAS MOVED SINCE A MOMENT — RFC-102 §5's "it shows what it saw", measured rather than claimed.
//
// Here and not in runAsks.cjs for the placement reason this file already states twice: it is a reader
// of data THIS module owns (the repo on the slot's definition, and the git helpers above). The ask
// store owns answers; the run store owns runs and the tree they land in.
//
// TIME-BASED, not sha-based, and that is forced rather than chosen: the sampling point is the last
// run that CLOSED, and nothing stamps a HEAD at a close — §2 stamps the head at a run's BIRTH, which
// is the wrong end for this question. A timestamp is the one thing both ends genuinely have.
//
// FILES ARE THE UNION of what was committed in the window and what is still dirty AND WAS NOT DIRTY
// AT THE CLOSE. The union is here for exactly §2's reason: an agent working with no run open has most
// often not committed yet, which is the whole population this ask exists to notice. The SUBTRACTION
// is G-173: without it the union is every dirty path in the tree whoever made it, compared against a
// line built from `cost.files`, which `777f7d6` already taught to subtract its own baseline — one
// quantity, corrected on the threshold's side and raw on the measured side. Measured six times across
// two repos; in one session five consecutive asks fired after legitimate closes and the count rose
// 26 → 44 while that agent committed nothing to any of those paths.
//
// NO BASELINE MEANS NO NUMBER, which is `costOf`'s rule at the other end and costs a real ask: a close
// stamped before `.close-bases.json` existed, or in a tree too dirty to baseline, yields `files: null`
// and a `filesBasis` saying why. `pickRunAsk` reads a non-finite `files` as "ask nothing", so the
// failure mode is SILENCE rather than a confident wrong number — and the population rebuilds at the
// next close.
// THE BASELINE IS A PARAMETER WITH A LOOKUP AS ITS DEFAULT, which is `costOf`'s shape and is here for
// `costOf`'s reason: the subject is git state against a stamped set, and a function that reads its own
// baseline off the real store cannot be tested without writing into the human's `~/.autobot`. Pass
// `{ base }` to hand one in — including `{ base: null }` to assert the no-baseline path, which the
// lookup default can never produce on demand.
function workSince(session, sinceTs, opts) {
  const since = Number(sinceTs) || 0;
  const base = opts && Object.prototype.hasOwnProperty.call(opts, "base") ? opts.base : lastCloseBaseOf(placeOf(session));
  // THE BASELINE'S OWN REPO WINS, which is `costOf`'s rule (`base.repo || repoOf(...)`) and matters
  // for more than tests: the baseline was stamped against a specific tree, so subtracting it from a
  // different one would be the attribution error this fix exists to remove, wearing a correction's
  // clothes. Falls back to the slot's definition when the baseline carries none.
  const repo = String((opts && opts.repo) || (base && base.repo) || "") || repoOf(session, null);
  const out = { files: null, commits: null, repo: repo || null, since };
  if (!repo || since <= 0) return out;
  if (gitOut(repo, ["rev-parse", "--is-inside-work-tree"]) !== "true") return out;
  const stamp = `@${Math.floor(since / 1000)}`;
  const log = gitOut(repo, ["log", `--since=${stamp}`, "--pretty=format:%H"]);
  const shas = log.split("\n").map((x) => x.trim()).filter(Boolean);
  out.commits = shas.length;
  const touched = new Set();
  if (shas.length) {
    // --name-only over the range's own commits rather than a base..HEAD diff: a rebase or a branch
    // switch inside the window would make a two-point diff describe something nobody did.
    for (const sha of shas) {
      for (const line of gitOut(repo, ["show", "--name-only", "--pretty=format:", sha]).split("\n")) {
        if (line.trim()) touched.add(line.trim());
      }
    }
  }
  // THE BASELINE IS READ BY PLACE, because `sinceTs` is already the max across this agent's sources
  // and the baseline is filed at the same grain. A row whose `at` disagrees with the window we were
  // handed is still the right one — both come from the same close — but a row for a DIFFERENT close
  // than the caller sampled from would subtract the wrong set, so the guard is the timestamp.
  const fresh = base && Math.abs(Number(base.at) - since) <= 1000 ? base : null;
  if (fresh && Array.isArray(fresh.dirty)) {
    const was = new Set(fresh.dirty);
    for (const line of gitStatusLines(repo)) {
      const f0 = line.slice(3).trim();
      if (!f0) continue;
      const f = f0.includes(" -> ") ? f0.split(" -> ").pop().trim() : f0;
      if (!was.has(f)) touched.add(f);
    }
    out.files = touched.size;
  } else {
    // ABSENT, AND IT SAYS WHICH ABSENCE. `commits` stays — it is a count over the window and carries
    // its own (smaller, named) attribution error; `files` is the one the zone decides on.
    out.filesBasis = !base
      ? "no-baseline-close-predates-the-stamp"
      : Number(base.dirtyOver) > 0
        ? "no-baseline-tree-too-dirty"
        : "no-baseline-for-this-close";
    out.committedFiles = touched.size; // what CAN be attributed to the window, named so it is not read as `files`
  }
  return out;
}

// THE LAST TIME ANY RUN OF THIS AGENT CLOSED — the sampling point above. `lastClosed` answers per
// SOURCE; the ask is about the agent, so this is the max across them. 0 when none ever has, which the
// caller must read as "no window" rather than as the epoch.
const lastCloseOf = (place = "") => {
  const by = lastClosedBySource(place);
  let max = 0;
  for (const ts of Object.values(by)) if (Number(ts) > max) max = Number(ts);
  return max;
};

function writeRun(id, session, items, source, { selfDirected, brief, relevant, onCollected, turns } = {}) {
  const owner = runOwner(id);
  let born = true;
  let hadAbandoned = false;
  let prior = null;
  try { born = !fs.existsSync(fileFor(owner)); } catch {}
  try { prior = born ? null : readFile(owner); } catch {}
  // MOVEMENT SPENDS THE EXCUSE (his design, 2026-10-26). An "abandoned" declaration is what stops
  // the nudging — so a run that moves again is no longer abandoned, and keeping the word would let
  // one old declaration excuse every future stall. Cleared alongside the nudge count, same reason.
  hadAbandoned = !born && /abandon/i.test(String(((prior || {}).status || {}).text || ""));
  // G-159 — A RUN IS BORN AND CLOSED AT A POSITION, stamped at the two moments nothing else can
  // recover: the OPEN (his rule, read off his own chart: "you're lined up with now when you first
  // start, and then you start growing and you follow now") and the CLOSE (his earlier catch: "the
  // bar was supposed to be the length when the run was closed"). Both at the moment of the ACT,
  // because the evidence decays — the same argument the lane receipt makes at :945. Once each:
  // re-stamping the open on every set would make the foot drift, and a close position belongs to
  // the write that closed it.
  const openPos = born ? windowPosOf(session) : null;
  const closePos = allDone(items) && !(prior && prior.closePos) ? windowPosOf(session) : null;
  // RFC-102 §2 — THE SAME TWO MOMENTS, for the same reason. The base is what the close subtracts
  // from, so it can only be taken at the birth; the cost is taken once, on the write that ends the
  // run, and never re-taken (a second all-done write must not re-measure a run that already closed).
  const costBase = born ? costBaseOf(session, prior, turns) : null;
  const cost = allDone(items) && !(prior && prior.cost) ? costOf({ ...(prior || {}), owner }, session, turns) : null;
  const briefText = String(brief == null ? "" : brief).trim().slice(0, 2000);
  // RFC-084 slice 10 — PER-SKILL/JOB CADENCE, stamped AT BIRTH from the source's own definition
  // (its front matter: nudgeIdleMin / nudgeCooldownMin). A long automation run sets its own clock
  // instead of being nagged on the chat's default. Stamped once because the definition is read at
  // the moment the run opens; editing a skill mid-run changes the NEXT run, not this one.
  let cadence = {};
  if (born && source) {
    try {
      const rc = require("./runConfig.cjs").configFor(source, { agent: placeOf(session) });
      if (rc.nudgeIdleMin) cadence.idleMin = rc.nudgeIdleMin;
      if (rc.nudgeCooldownMin) cadence.cooldownMin = rc.nudgeCooldownMin;
      if (rc.nudgeCtxCeilingPct) cadence.ctxCeilingPct = rc.nudgeCtxCeilingPct;
      if (rc.nudgeOff) cadence.nudgeOff = true; // declared: this skill's runs are never chased
    } catch {}
  }
  save(owner, {
    items,
    source: source || undefined,
    session,
    ...(briefText ? { brief: briefText } : {}),
    // MOVEMENT resets it, and a rewrite is not movement — see movedFrom() above. A run REOPENED
    // with its list verbatim (the only way to attach an account to a run this session did not
    // open) must not wipe the count that says how long it stalled.
    ...(movedFrom(owner, items) ? { nudges: null } : {}),
    ...(hadAbandoned ? { status: null } : {}),
    ...(born ? { selfDirected: selfDirected === true, ...cadence } : {}),
    // G-159 — the position stamps, each written once and only when a measurement existed.
    ...(openPos ? { openPos } : {}),
    ...(closePos ? { closePos } : {}),
    // RFC-102 §2 — what the run cost, recorded WITH it at the moment it closes.
    ...(costBase ? { costBase } : {}),
    ...(cost ? { cost } : {}),
  });
  // ── THE RUN COLLECTS ITS PROCEDURE'S OWN CONCEPTS AT BIRTH (RFC-099 §4) ──────────────────────
  //
  // THE SECOND ROW OF §4's TABLE, and it has to happen here because there is no other moment: a
  // skill run's material is its attachments, which arrive later, but the PROCEDURE is known the
  // instant the run exists. An agent following `rfc-execution` should be standing on what a claim is
  // and what a run is from its first step, not from whenever it remembers to ask.
  //
  // AT BIRTH ONLY, like the cadence above — the skill's document is read when the run opens, so
  // editing a skill changes the next run rather than this one, and re-collecting on every `set`
  // would re-add concepts the agent has since pruned.
  //
  // AND `relevant` IS THE AGENT'S OWN NAMING, beside its `source` and its `brief`: the addresses it
  // decided belong to this work, recorded on the run that justified them. A set derived from
  // attachments and never recorded would have to be re-derived from a tree the agent can no longer
  // see, which is the same argument the brief won.
  const src = sourceOf(source);
  if (src) {
    try {
      const store = require("./concepts.cjs");
      // FIRE AND FORGET, AND SAID OUT LOUD BECAUSE IT IS NOW A PROMISE. `collectFor` became async
      // with G-139 (it asks the parser what a document declares). A run's birth must not block on a
      // parse, and the surrounding try already swallowed a throw — so the rejection is swallowed in
      // the same place rather than becoming an unhandled rejection that kills the shell.
      if (born)
        Promise.resolve(store.collectFor({ run: src, agent: placeOf(session), by: placeOf(session), session }))
          // AND THE ANSWER REACHES THE AGENT (RFC-100 §2). The collection at birth was correct and
          // reported nowhere for as long as it existed — the same shape this arc has measured eight
          // times, one layer down: an instrument whose answer never arrives. The callback is
          // swallowed with the collection it rides, because a delivery that throws must not turn a
          // successful run birth into a rejection.
          .then((rel) => { if (onCollected) { try { onCollected(rel); } catch {} } })
          .catch(() => {});
      for (const addr of Array.isArray(relevant) ? relevant : []) {
        const t = store.resolveRef(String(addr || "").trim(), "system");
        if (t && t.id && t.scope) store.hold({ id: t.id, scope: t.scope, run: src, by: placeOf(session), session });
      }
    } catch {}
  }

  // THE CLOSE IS THE ONLY MOMENT THIS IS KNOWN (RFC-067 §4). Nothing new observes anything: the
  // stamp rides the same `allDone` the board's checked/unchecked already depends on, written in
  // the one place run files are written, so a run cannot close without leaving its residue.
  if (allDone(items)) {
    stampClosed(source, session);
    // RFC-095 — AND THE RUN'S HELD CONCEPTS STOP STANDING, ON THEIR OWN. His rule: loop context is
    // tied to the worklist so it "can die on its own, instead of sitting and running all the time."
    // This is the one place a run closes, so it is the one place that can be true without anybody
    // remembering to drop anything. The entries become TOUCHES rather than vanishing — HELD is where
    // an entry lives, TOUCHED is what it becomes.
    //
    // Required lazily and swallowed on purpose: a release that fails must never cost the save or the
    // stamp above, and composition filters to open runs anyway, so the worst case of a failure here
    // is touch history missing an entry — never a held set that goes on standing.
    try {
      if (src) require("./concepts.cjs").releaseRun({ run: src, by: placeOf(session) });
    } catch {}
  }
  return items;
}

// STANDING LANES (RFC-059 slice 2, his design) — a lane row is born from a spawn and dies at
// cleanup; nothing in between kills it. The rows read THIS, not session events, so a refresh
// cannot eat a row whose debris is still on disk. Project-scoped: a run's session field is
// `session:<project>:<id>`, and the lane rows belong to the project's chat, whichever session
// of it is open now.
function laneRuns(projectCode) {
  const pre = `session:${projectCode}:`;
  return all().filter(
    (r) => r.owner.startsWith("run:") && r.source.startsWith("lane:") && r.session.startsWith(pre)
  );
}

// THE STRIP'S ROWS, ALL OF THEM — lanes, jobs and skills, read off the same run files and for the
// same reason `laneRuns` exists: a row whose debris is still on disk must survive a refresh.
//
// His report, 2026-10-14: *"the job rows disappeared, I didn't delete them."* They had. A job or
// skill row came only from the session's in-memory events, so a SHELL restart erased every one of
// them while lane rows stood — and the run records were on disk the whole time, which made the
// strip say a job never ran while the disk said it did. Worst for an unattended job: it fires at
// 3am, files its account, closes, and the only trace is a card that disappears on the next restart.
//
// A ROW LEAVES WHEN HE CLEARS IT, AND FOR NO OTHER REASON. There was a second rule here — a
// closed non-lane run drew its row only if it had closed inside the last 24 hours — and it was
// mine, not his. It was answering "a project accumulates every job and skill run it ever had, and
// forty rows of history is not a strip, it is a log", which is a real worry that had ALREADY BEEN
// ANSWERED ONE LEVEL UP: the strip is height-bounded and scrolls, and both kinds of card collapse
// to a single header line when closed. His ruling the day that landed, 2026-10-13: *"NOT by
// dropping closed runs out, which was the other half of the ask: a row that vanishes because its
// run finished is a row he cannot find again, and watching them is what the strip is FOR."* The
// window made this file override that decision by clock, invisibly — and against a clock he is
// racing without knowing: a job that closed at 3am is gone by the time he looks on day two.
// Measured before removing it: systemview-test drew 10 rows with the window and 25 without, so it
// was hiding fifteen closed runs, twelve days of context-maintenance, chore-round and path checks.
//
// WHAT BOUNDS IT NOW, since the row count still has to end somewhere: `pruneRuns` deletes a closed
// run after fourteen days, so the history this can draw is bounded by the store rather than by a
// second rule living here — and the dismissal he presses is recorded in the window's localStorage,
// so a row he has cleared stays cleared across restarts. An OPEN run is unbounded in both
// directions: a procedure that died three days ago is exactly the thing worth seeing.
function stripRuns(projectCode) {
  const pre = `session:${projectCode}:`;
  // THE SESSION'S OWN PLAN IS A ROW TOO — his ruling, 2026-11-07: *"default list always… I don't
  // know why the default list is ever disappearing."*
  //
  // WHY IT DISAPPEARED, AND IT WAS ONLY EVER THE DISK HALF. The window learns the plan two ways: a
  // live `todo` event, which is why writing one makes the row appear that second, and this read,
  // which is what the row is rebuilt FROM on a reload or a remount. This filter wanted
  // `owner: "run:…"` and one of the three sourced prefixes — exactly what the plan is not — so the
  // row lived only as long as the session kept re-writing it, and a page that came back had no
  // plan on it at all.
  //
  // IT IS NOT A RUN AND IS NOT BECOMING ONE. No source, no nudge, no record of a procedure
  // followed; the surface tells them apart by the absent source and wears "default" for it. What
  // this read owes the strip is every row it must draw, and the plan is one of them.
  return all().filter((r) => {
    // THE PLAN IS MATCHED ON ITS OWNER, NOT ON `session`. A session's own file carries no `session`
    // field — it IS the session — so the run-shaped test below can never see it. Measured: the
    // first attempt reused that test and still returned 18 rows, all of them runs.
    if (r.owner.startsWith(pre)) return true;
    if (!r.owner.startsWith("run:") || !r.session.startsWith(pre)) return false;
    const src = String(r.source || "");
    // A CORRECTION IS A ROW HERE OR IT IS NOWHERE. This filter is a membership list, and the
    // thing a new run kind forgets: the tab counts rows the strip returns, so an assigned run
    // missing from here draws a tab that can only ever be empty — and the correction would have
    // lived only as long as the owing session kept re-writing it from a live event.
    // DERIVED FROM THE KINDS, so a new one draws a row the moment it is declared. This filter
    // was a typed list and it is exactly where `correction:` went missing — the tab counted rows
    // this returned, so the kind reached the window and could only ever draw an empty tab.
    return !!kindOf(src);
  });
}

// IS THIS BRANCH REGISTERED AS A LANE — asked of the BRANCH, across every run on disk, and
// deliberately not project-scoped (2026-10-08).
//
// `laneRuns` above is scoped to a project because the STRIP is: a lane row belongs to the
// conversation that owns it. Registration is a different question on a different axis. The run that
// registers a lane is written by whichever session did the work, and the branch lives in whichever
// repo the work was IN — and those are routinely not the same project. Every lane branch in the
// autobot repo today was registered by a systemview-test session, because that is the conversation
// that delegated them. Scoping this read by project answered "none registered" for all five.
//
// THE COLLISION IS ACCEPTED AND IT IS THE SMALL SIDE. Two repos both holding a branch called
// `lane/x` would cross-register, so a row could appear in the second. The repo half of the answer
// comes from git in that repo, which is what keeps that merely untidy — and the alternative, hiding
// five real lanes holding real work, is the failure this whole surface exists to prevent.
function registeredLanes() {
  const out = new Set();
  for (const r of all()) {
    if (!r.owner.startsWith("run:")) continue;
    const src = String(r.source || "");
    if (src.startsWith("lane:")) out.add(src.slice(5));
  }
  return out;
}

// FINDING A LANE'S RUN BY ITS BRANCH. The worklist indexes its own files, because the alternative is
// every caller learning that a lane's run is the one whose `source` is `lane:` + the branch — which
// is a scheme, and a scheme copied into three callers is a scheme that drifts in two of them.
//
// Answers null for a lane with no run file, and that is a REAL case rather than an error: closed runs
// are swept after two weeks, so a lane can outlive its record while its worktree and branch — and its
// ROW — are still there. A caller that treated null as failure would refuse to clear exactly the
// lane nobody else can.
function runIdForLane(projectCode, branch) {
  const b = String(branch || "").trim();
  if (!b) return null;
  const row = laneRuns(projectCode).find((r) => String(r.source || "") === `lane:${b}`);
  return row ? String(row.owner || "").replace(/^run:/, "") : null;
}

// The delete used to be the USER'S ALONE — "never an agent tidying quietly". OVERRIDDEN 2026-10-02 by
// him, and the reasoning that replaced it is better than mine: the bring-in model already made agents
// responsible for landing a lane's work, so leaving them unable to clear the lane afterwards left
// seven rows and seven two-step confirms for him to click through. The 🗑 stays his; it is no longer
// the only door. What keeps that honest is `announceLaneRemoved` in sessions.cjs — a lane cleared by
// anyone announces itself, so his strip drops the row whether or not he was the one who pressed.
// Scoped to run files by construction: the owner is minted from the id, so no path escapes DIR.
// WHAT THE DEFAULT LIST IS — WRITTEN ONCE, HERE, BECAUSE THIS MODULE OWNS THE LIST.
//
// It does not go in the system context. His design, 2026-11-10: if the claim is one sentence then
// renting it a permanent line in a layer every session loads is the wrong trade — the worklist owns
// the sentence and DELIVERS it at the moments it matters, which is the same effect without the
// standing cost. *"It can just go into the worklist, and then the worklist can be designed to… have
// control about a worklist and still behave like system context by injecting the context at the
// right message besides the regular nudge."*
//
// TWO FORMS OF ONE CLAIM, never two claims. `LONG` is for the moment an agent has lost the thread
// and is being reoriented; `SHORT` is the same thing for a reader who has already met it. Nothing
// else may say this in its own words — a second phrasing is a second definition.
//
// THE LOAD-BEARING CLAUSE IS "nothing finishes it", and it is what makes the stale clock legible
// rather than wrong. A sourced run is a procedure and completing it is the end; the default list is
// the agent's own movement and a complete one is not done, it is OUT OF DATE. Measured 2026-11-10:
// a session plan sat at 6/6 about work finished hours earlier while three unrelated pieces landed,
// and nothing anywhere was watching — the run nudge could not see it, because the runs were all
// legitimately closed.
const DEFAULT_LIST = {
  LONG:
    "This is your top-level list. It tracks where you are across the whole session: every sourced " +
    "run is one procedure you opened, and this is the movement they hang off. It is yours — nothing " +
    "grades it, and nothing finishes it. It should look like wherever you actually are.",
  SHORT:
    "Your top-level list. It tracks where you are overall, above every run you have opened. " +
    "Nothing finishes it; it should match where you actually are.",
};

// WHAT MEETS AN AGENT ON THE FAR SIDE OF A COMPACTION — the claim, then where the list stands.
//
// The long form here rather than the short one: this is the moment the agent holds a summary
// instead of its reasoning, so it is the one reading where the explanation earns its words. The
// nudge uses SHORT, because by then the agent has already met the long one.
//
// IT CARRIES THE ITEMS. A sentence about what the list is, next to a list the agent cannot see, is
// half a reorientation — and `get` is a call it may not think to make while it is confidently
// wrong. Capped, because this rides the input queue on a turn nobody asked for.
//
// GOVERNED BY ITS OWN KNOB (`planAfterCompaction`). It is a real thing to want off: an agent whose
// work genuinely has no top-level shape should be able to stop paying for the reminder.
// `settings` IS AN OVERRIDE FOR A CALLER THAT ALREADY HAS THEM — and for a test, which must not
// depend on whatever is in his nudge.json today. Absent, it reads the live ones, which is what the
// session does.
function compactionBlock(owner, { settings } = {}) {
  let cfg = settings || null;
  try {
    if (!cfg) cfg = require("./nudge.cjs").readSettings();
  } catch {}
  if (cfg && cfg.planAfterCompaction === false) return "";
  const o = String(owner || "");
  if (!o) return "";
  let rec = null;
  try {
    rec = readFile(o);
  } catch {
    return "";
  }
  const items = (rec && Array.isArray(rec.items) ? rec.items : []).filter(Boolean);
  const mark = (st) => (st === "done" ? "\u2713" : st === "active" ? "\u25b8" : "\u00b7");
  // AN EMPTY LIST STILL GETS THE CLAIM, and says it is empty. "There is nothing here" is the state
  // most worth naming at this moment: a session that came through a compaction with no top-level
  // list has no record of itself at all, which is exactly what the sentence is for.
  const body = items.length
    ? items.slice(0, 40).map((i) => `${mark(i.state)} ${String(i.text || "").slice(0, 300)}`).join("\n")
    : "(nothing on it)";
  const more = items.length > 40 ? `\n\u2026 and ${items.length - 40} more` : "";
  return `${DEFAULT_LIST.LONG}\n\n${body}${more}`;
}

// THE DEFAULT LIST IS NOT DELETABLE, AND THE REFUSAL LIVES HERE RATHER THAN IN THE BUTTON.
//
// A run record is a procedure's remains and clearing one is housekeeping. The session's own list is
// the spine the runs hang off, so offering to delete it is offering to delete the session's memory
// of itself — and a UI that merely hides the button leaves every other caller able to do it. His
// ruling: *"the default worklist shouldn't be deleteable. It should always show right there and
// runs at the top."*
//
// IT ANSWERS BY NAME rather than returning false, because `false` here already means "there was no
// such record" and a refusal that reads as an absence teaches the caller the wrong thing.
// WHAT IDENTIFIES THE DEFAULT LIST IS THAT IT HAS NO SOURCE, never its id. `runOwner` prefixes
// whatever it is handed, so a `run:` test can never tell them apart — and the window keys the row
// the literal "default" (bandTabs.js), which is the other shape a caller arrives with. Both are
// refused: the id the UI uses, and a record that turns out to be sourceless whatever it was called.
const DEFAULT_LIST_ID = "default";
const refuseDefault = {
  error:
    "the default list is not deletable — it is the session's own list and the runs hang off it. " +
    "Only a sourced run has a record to clear.",
};

function deleteRun(id) {
  const key = String(id || "");
  if (!key) return false;
  if (key === DEFAULT_LIST_ID) return refuseDefault;
  const owner = runOwner(key);
  let rec = null;
  try {
    rec = readFile(owner);
  } catch {
    rec = null;
  }
  // A RECORD WITH NO SOURCE IS THE PLAN. Checked before the unlink, because afterwards there is
  // nothing left to ask.
  if (rec && rec.items && !String(rec.source || "")) return refuseDefault;
  // G-158 — THE RELEASE IS AN ACT PERFORMED AT THE DOOR, and a delete is the ending RFC-095 never
  // wired: the close releases (:700), this was a bare unlink, and the measured cost was 7 hold rows
  // standing for a run the owner had deleted from his own window. Before the unlink, because
  // afterwards there is nothing left to ask — the same argument the early `rec` read above already
  // makes. Lazily required and swallowed for the two reasons :700 gives: a release that fails must
  // never cost the delete.
  //
  // `placeOf(rec.session)`, never the deleting caller's: this door is reached from any session's
  // window, and a `by` taken from the caller would release nothing on every cross-session delete
  // while reporting success — the measured case is exactly that shape. The run's own session rides
  // too, so deleting one run never releases a live same-source run in another session.
  const src = rec ? String(rec.source || "") : "";
  if (src) {
    try {
      require("./concepts.cjs").releaseRun({ run: src, by: placeOf(rec.session), session: rec.session || undefined });
    } catch {}
  }
  try {
    fs.unlinkSync(fileFor(owner));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// THE RECEIPT (RFC-063) — the one thing derivation cannot recover.
//
// A lane row answers "can I delete this?" by comparing the branch against the tree. That is
// archaeology and the evidence decays: `lane/hooks-end-of-turn` was brought in and committed, both
// files it touched were then rewritten on top of it, and the comparison went blind — blobs no
// longer matched, the patch no longer reversed, so the row said NOT BROUGHT IN about work that was
// already in. The moment the knowledge existed was the moment of the bring-in, and nothing wrote it
// down.
//
// A RECEIPT, NOT A SETTABLE VERDICT, and the distinction is the whole design. "This lane's work is
// in the tree" is a claim about current state — testimony, which derivation must always beat. "I
// applied this lane's diff into autobot at base 6dd6cc9 on 2026-10-02" is a record of an ACT: dated,
// naming the base, checkable against history. So the agent never answers the question; it leaves a
// receipt at the moment it acts, and `out` still beats it (see api/index.js `branchState` and
// `laneVerdict.js` — a receipt against proof is a receipt that is wrong).
//
// WHY ON THE RUN RECORD AND NOT IN A STORE OF ITS OWN: nothing may accumulate in the background.
// This cannot, by construction — no new file (a field on a record that already exists), the user's
// 🗑 unlinks the run file so the receipt dies with the lane it describes, and closed runs already
// sweep themselves after two weeks, so the retention is inherited rather than invented.
//
// A RUN THAT IS NOT THERE IS NOT STAMPED. save() would happily create the file, which would mint a
// lane record out of a receipt for a lane nobody ran — the one way this could accumulate.
// ---------------------------------------------------------------------------------------------
// WHAT IS HAPPENING IN THIS LANE — said by whoever is doing it, in their own words.
//
// HIS RULING, 2026-10-06, and it reverses the ordering RFC-063 shipped with: *"the whole point is
// these lanes tell me shit and they lie, because you always try to derive it… it should say what is
// the correct thing. I could go away and come back and say, boom, this is what's happening in this
// lane. It's not about the system automatically telling me what it is."*
//
// DERIVATION WAS NEVER PROOF, which is the premise that failed. Matching blobs against the tree is a
// guess about residue: it reported `in · committed` for a branch holding nothing (a branch with no
// commits is trivially merged), and `can't tell, 4/11` for a lane that had been applied and then
// reversed — a thing the actor knew exactly and had no way to say. The old hierarchy called that
// guess "proof" and the actor's own account "testimony". For ACTS it is the other way round: an
// agent knows what it did; derivation only sees what is left behind.
//
// SO A STATUS IS FREE TEXT. Not an enum — he was explicit that it could be anything: "brought in,
// tests green", "applied then reversed, not landed", "waiting on review", "needs a rebase",
// "abandoned, keeping the branch for the test". An enum would be this system deciding in advance
// which situations a lane can be in, which is the same mistake as deriving the answer.
//
// It carries `by` and `ts` so the row can say WHO said it and WHEN — that is what makes a statement
// checkable rather than authoritative. Derivation does not go away; it becomes the cross-check
// printed beside this, so a disagreement is visible instead of ranked.
// WHAT THE WRITE WAS GIVEN, BESIDE WHAT IT KEPT — so a run that closed by arithmetic is legible to
// somebody arriving later rather than only to whoever was looking at the reply. buapi-3e's residue
// after the cap was made loud, and they are right that it is the half the announcement cannot reach:
// a run reads complete because every STORED item is done, and completeness derived from a set the
// write silently reshaped leaves nothing on the RECORD saying the list it closed on is not the list
// that was sent. One stamp, written only when something actually went.
function markTruncated(id, { sent = 0, stored = 0, at = Date.now() } = {}) {
  const owner = runOwner(String(id || ""));
  try {
    if (!fs.existsSync(fileFor(owner))) return null;
  } catch {
    return null;
  }
  if (!(Number(sent) > Number(stored))) return null;
  const truncated = { sent: Number(sent), stored: Number(stored), at: Number(at) || Date.now() };
  save(owner, { truncated });
  return truncated;
}

// G-158 — THE ABANDONED ENDING RELEASES AT THE MOMENT IT IS EXCUSED, not at the status write: a run
// declared abandoned with no account attached has not ended — the chaser goes on nudging it, by
// design — so the release belongs where the chaser's own verdict flips. It READS that predicate
// (`excusedOf`, nudge.cjs) rather than re-deriving it: ACCOUNT_KINDS has had three answers to one
// question before and the lenient copy was the outlier, and a fourth copy here is how the release
// and the chase start disagreeing about whether a run is over. nudge.cjs already requires this file
// lazily inside functions; requiring it back the same way closes the cycle the way :700 does.
//
// CALLED FROM BOTH ORDERS OF THE SAME FLIP: the doctrine attaches the account and then writes the
// status (markStatus is the flip), but the chased path is the reverse — a run declared abandoned is
// nudged until the report arrives, so attach is the flip there. One helper, or the two orders end
// differently.
function releaseIfExcused(owner) {
  try {
    const r = readFile(owner);
    const src = String((r && r.source) || "");
    if (!src) return;
    if (!require("./nudge.cjs").excusedOf({ status: r.status, attachments: attachmentsOf(r) })) return;
    require("./concepts.cjs").releaseRun({ run: src, by: placeOf(r.session), session: r.session || undefined });
  } catch {}
}

function markStatus(id, { text = "", tone = "", by = "", ts = 0 } = {}) {
  const owner = runOwner(String(id || ""));
  const t = String(text || "").trim();
  try {
    if (!fs.existsSync(fileFor(owner))) return null;
  } catch {
    return null;
  }
  // AN EMPTY STATUS CLEARS IT, deliberately: a wrong statement must be retractable by whoever made
  // it — the half the receipt never had, since a bring-in could be recorded and never undone.
  if (!t) {
    save(owner, { status: null });
    return { cleared: true };
  }
  const status = {
    ts: Number(ts) > 0 ? Number(ts) : Date.now(),
    // Long enough for a sentence, short enough to stay a row. A status that wraps is a report.
    text: t.slice(0, 160),
    tone: ["ok", "warn", "note"].includes(String(tone)) ? String(tone) : "note",
    by: String(by || "").trim().slice(0, 80),
  };
  // RFC-102 §2 — THE OTHER ENDING IS A SAMPLE TOO, and the claim says so in as many words: "whether
  // it finished or it was abandoned". An abandoned run is in fact the sample the population most
  // needs — it is where work that was not worth a run shows its true size — so excluding it would
  // bias the very low tail the line is derived off. Stamped on the DECLARATION, which is the moment
  // this ending happens; once, like the all-done stamp, so a re-declaration cannot re-measure.
  let abandonCost = null;
  if (/^\s*abandoned/i.test(status.text)) {
    try {
      const prior = readFile(owner) || {};
      if (!prior.cost) abandonCost = costOf({ ...prior, owner }, prior.session, undefined, status.ts);
    } catch {}
  }
  save(owner, { status, ...(abandonCost ? { cost: abandonCost } : {}) });
  // G-158 — the declaration half of the excusal flip; see releaseIfExcused above.
  if (/^\s*abandoned/i.test(status.text)) releaseIfExcused(owner);
  return status;
}

// THE `run.abandoned` PAYLOAD — read once off the run record, so a hook on that event can judge the
// abandonment without re-reading anything (his: "the hook fires and then you read what you want off
// of it"). Returns null unless the run carries a DECLARED abandonment: a status whose text starts
// with "abandoned". It does NOT require an account — the suspicious case a watcher most wants is a
// run dropped with NO account, so `accounted` is a FIELD to read, never a gate that would hide them.
//   why        the stated reason — was it reasonable?
//   done/total where it died — dropped too early, or genuinely stuck?
//   nudges     how many times it was chased before the drop — timely, or ended the moment it stalled?
//   accounted  did it attach an account at all (false = abandoned with no explanation — the red flag)
// Pure and hoisted — `runOwner`, `readFile`, `attachmentsOf` are function declarations below.
function abandonmentOf(id) {
  const owner = runOwner(String(id || ""));
  let r;
  try {
    if (!fs.existsSync(fileFor(owner))) return null;
    r = readFile(owner);
  } catch {
    return null;
  }
  if (!r) return null;
  const why = String((r.status || {}).text || "");
  if (!/^\s*abandon/i.test(why)) return null;
  const items = Array.isArray(r.items) ? r.items : [];
  const attachments = attachmentsOf(r);
  return {
    id: String(id),
    source: r.source || "",
    why,
    done: items.filter((i) => i && i.state === "done").length,
    total: items.length,
    nudges: Number(r.nudges && r.nudges.count) || 0,
    attachments: attachments.length,
    accounted: attachments.length > 0,
  };
}

// ── ATTACHMENTS — RFC-072 §5 ────────────────────────────────────────────────────────────────────
//
// ONE MISSING FEATURE, SPECIAL-CASED THREE TIMES. Today a run carries things only if it is the
// right KIND: a job run gets a report pointer, a lane gets a branch, and the nine skill runs on his
// strip get NOTHING — open one and you get steps. That asymmetry lives in the record, not in the
// surface, which is why no surface could fix it. His words: *"adding something to attach to a
// specific worklist should be a simple MCP call… it shouldn't be this thing that's complicated
// where some of the jobs say no report."*
//
// So: a run carries `attachments[]`, each `{ kind, ref, project, by, ts }`. The unit is the LIST,
// and a job's list is a list like any other — there is no "jobs can, skills cannot" anywhere in
// this.
//
// AN ATTACHMENT CAN BE TAKEN OFF. The RFC left this open and the first build leaned append-only —
// a `detached` stamp, on the argument that a record which omits is a record that lies. His ruling,
// 2026-10-22: *"obviously you need to be able to remove an attachment. How do you fix mistakes?"*
//
// And the append-only argument does not survive it. It was written when removal was not an option;
// once it is, nothing would ever choose the stamp, and two verbs that look identical mean the wrong
// one gets picked silently. Attaching the wrong report to the wrong run is a typo in the record,
// not an event in the world — preserving it asserts a relationship nobody ever claimed.
// THE FOUR REGISTERED KINDS, PLUS THE THREE THINGS THAT ARE NOT DOCUMENTS. `rfc` and `gap` were
// missing, and their absence was not cosmetic: a run could name the ARC it served and the PROJECT
// it ran in, and not the PLAN it executed — which is the one thing the work is actually judged
// against. The alternative was `document`, under which an RFC is indistinguishable from any other
// file on the run, so the first question anybody asks of a finished run ("which plan was this?")
// had no answer in the record. A gap had the same hole: closing one is work, and the run closing
// it could not say which.
const ATTACH_KINDS = ["report", "branch", "document", "arc", "rfc", "gap", "card", "link"];

// ASYNC SINCE G-139 — the collection it rides now asks the parser what the attached document
// declares, and there is no synchronous parse. Its one caller was already an async handler.
async function attach(id, { kind = "", ref = "", project = "", by = "", ts = 0 } = {}) {
  const owner = runOwner(String(id || ""));
  const k = String(kind || "").trim().toLowerCase();
  const r = String(ref || "").trim();
  if (!ATTACH_KINDS.includes(k)) return { error: `unknown attachment kind "${kind}"`, kinds: ATTACH_KINDS };
  if (!r) return { error: "an attachment needs a ref" };
  try {
    if (!fs.existsSync(fileFor(owner))) return { error: `no run "${id}"` };
  } catch {
    return { error: `no run "${id}"` };
  }
  const cur = readFile(owner);
  const list = Array.isArray(cur.attachments) ? cur.attachments : [];
  // THE SAME THING ATTACHED TWICE IS ONE ATTACHMENT, re-stamped — a procedure that attaches on
  // every pass would otherwise grow the record without bound, and the second entry says nothing
  // the first did not. Something removed and attached again is simply attached: there is no stamp
  // left to clear, which is the point of having one verb.
  const at = list.findIndex((a) => a && a.kind === k && a.ref === r && String(a.project || "") === String(project || ""));
  const entry = {
    kind: k,
    ref: r,
    ...(project ? { project: String(project).trim().slice(0, 80) } : {}),
    by: String(by || "").trim().slice(0, 80),
    ts: Number(ts) > 0 ? Number(ts) : Date.now(),
  };
  if (at === -1) list.push(entry);
  else list[at] = entry;
  save(owner, { attachments: list });

  // AND A JOB'S OWN RUN RECORD LEARNS ABOUT ITS REPORT — the second half of the same fact, in the
  // other store, which had no writer at all for eleven days.
  //
  // `onReportFiled` (sessions.cjs) used to stamp it, called from the verb that FILED a document.
  // Filing stopped being a verb — a report is registered by writing the file with its leaf — so
  // when that caller went, nothing replaced it: `electron/agents/systemview.cjs:404` still captures
  // the hook into a const and never calls it. Measured 2026-11-10: every job run since 2026-11-06
  // reads no report while the report files sit on disk, including the run making this fix.
  //
  // THE RIGHT CALLER IS HERE, and it is not a workaround. `attach({kind:"report"})` is the
  // session-side moment a run says what it produced, and every job document already requires it
  // before the write that closes the run — so the signal is already arriving at exactly the point
  // the stamp was missing. The two stores share a run id (verified: the same id names a file under
  // `worklists/` and under `jobs/<job>/runs/`), which is what lets one write reach both.
  //
  // Lazily required, in a try, for the reason sessions.cjs does the same: jobs.cjs is reachable
  // from here but this file must not take a hard dependency on it to record an attachment, and a
  // failed stamp must never lose the attachment that succeeded.
  if (k === "report") {
    const source = String(cur.source || "");
    const job = source.startsWith("job:") ? source.slice(4).trim() : "";
    if (job) {
      try {
        require("./jobs.cjs").reported(job, String(id || ""), { path: r, label: entry.by });
      } catch {}
    }
  }

  // ── ATTACHING IS WHAT PUTS A RUN ON ITS MATERIAL (RFC-099 §4) ────────────────────────────────
  //
  // THIS IS WHY `attach` MOVED TO THE FRONT OF EVERY PROCEDURE. It was a closing act — the account
  // of what a run produced — and it is also the one record that says what the run is ABOUT, which is
  // needed at the START. A run that attaches its RFC on arrival stands on that design's concepts for
  // its whole life; one that attaches at the end stood on nothing until the moment it finished.
  //
  // COLLECTION RIDES THE VERB RATHER THAN BEING A STEP THE AGENT TAKES, because a step an agent has
  // to remember is a step that produces an empty set on the day it matters. Nothing here picks
  // anything: the concepts collected are the ones the attached document itself declares, which is
  // the difference between a derived set and the harness-chosen default his ruling refuses.
  //
  // Lazily required and swallowed, for the reason the report stamp above is: a collection that fails
  // must never cost the attachment, and the worst case of a failure is a set the agent collects by
  // calling the door itself.
  // ── THE SIXTH READING: THERE IS NO SUCH DOCUMENT ────────────────────────────────────────────
  //
  // The five readings the reply already carries all presuppose a document that WAS found — it
  // declares nothing, it points elsewhere, its stanza is unindexed, its scope was refused, it is
  // unreadable. None of them covers the ref naming no registry row at all, and in that case
  // `collectFor` hands back nothing, so `relevant` is absent and the reply is a bare "attached".
  //
  // REPORTED BY BUAPP 2026-12-28 and reproduced here for every kind, not only the one they hit: a
  // report written through a bash heredoc never reached the registry (bash is not a watched door),
  // `attach` answered "attached … on run …", and the run stood on NOTHING — which this system's own
  // nudge copy calls the loudest state there is. Their words: "a success line and a silent
  // zero-collection are indistinguishable from a working attach."
  //
  // DECIDED: IT SAYS SO, LOUDLY, AND DOES NOT REFUSE — recorded here so it can be walked back.
  // Refusing would break a legitimate order: attaching the document a run is ABOUT TO WRITE is the
  // front-of-procedure move every skill now asks for, and a refusal would force agents to re-order
  // their own work around the verb. The failure here was never the attachment, it was the SILENCE.
  // The near-matches ride along for the same reason the concept dial carries them: "did you mean"
  // is what turns a dead end into a next step, and a name that is merely unsaved looks identical to
  // a name that is misspelled until something lists the neighbours.
  const DOC_KINDS = new Set(["arc", "rfc", "gap", "report", "document"]);
  let notRegistered = null;
  if (DOC_KINDS.has(k) && r) {
    try {
      const reg = require("../markdown/registry.cjs");
      if (!reg.get(r)) {
        const want = r.toLowerCase();
        const near = (reg.list({ project: project || undefined }) || [])
          .map((x) => x && x.id)
          .filter(Boolean)
          .filter((x) => {
            const y = String(x).toLowerCase();
            return y === want || y.includes(want) || want.includes(y);
          })
          .slice(0, 3);
        // AND WHEN NOTHING LOOKS SIMILAR, SAY WHAT IS THERE. Measured 2026-12-28 against BUApp's
        // second finding: renaming a document's `id=` orphans an existing attachment silently, and
        // re-attaching the old id lands here with `near` EMPTY — because a rename deliberately
        // produces a different title, so substring matching is useless in precisely the case that
        // needs it most. Listing the project's documents of this kind turns "nothing similar" into
        // a list that, for a rename, contains the answer.
        const alsoInProject = near.length
          ? []
          : (reg.list({ kind: k, project: project || undefined }) || [])
              .map((x) => x && x.id)
              .filter(Boolean)
              .slice(0, 5);
        notRegistered = { ref: r, kind: k, project: String(project || ""), near, alsoInProject };
      }
    } catch {}
  }

  let relevant = null;
  try {
    relevant = await require("./concepts.cjs").collectFor({
      run: sourceOf(cur.source || ""),
      attachments: attachmentsOf({ ...cur, attachments: list }),
      agent: placeOf(cur.session),
      by: placeOf(cur.session),
      session: cur.session,
    });
  } catch {}
  // THE ANSWER RIDES THE ATTACHMENT'S OWN REPLY. A collection whose result reached nobody is the
  // exact shape this arc has measured eight times: a correct instrument whose answer never arrives.
  // LANDED, OR A NAMED REASON (G-139). This used to be `collected || already || declaredNotRegistered`,
  // so a document that declared nothing at all dropped the whole report and the attach answered bare
  // — the exact silence this gap was filed on. `from` cannot be the guard: it is populated whenever a
  // home resolved, so it would report on every attach.
  //
  // AND IT IS SCOPED TO THE KINDS A RUN STANDS *ON*, because a `report` attachment is the commonest
  // attach there is — it is how a run accounts for itself at the close — and "this document declares
  // nothing" printed into every closing reply is noise that would teach agents to stop reading the
  // line. A closing account is not material the run stands on.
  const standsOn = ["arc", "rfc", "gap", "document"].includes(k);
  const saysWhy = standsOn && (relevant.empty || []).length;
  // G-158 — THE RELEASE IS THIS VERB'S LAST WORD, after the collection, never before it. The
  // account half of the excusal flip (a run declared abandoned is chased until the report
  // arrives, so the attach is the moment it ends there) first ran inside the report branch above
  // — BEFORE collectFor — and the owner's live test caught what the suite could not: the release
  // fired, then the collection re-collected the attached gap's concepts and wrote the freed rows
  // straight back. Release, then resurrect, inside one call; the attach's own reply even said
  // "you have just stood this run on 2 concepts". The suite was green because its scratch
  // attachments named no registered documents, so there was nothing to resurrect — the pin for
  // this lives in hold-endings now, with a real registered document in the world.
  if (k === "report") releaseIfExcused(owner);
  const out =
    relevant && relevant.ok && (relevant.collected.length || relevant.already.length || saysWhy)
      ? { ...entry, relevant }
      : entry;
  // Rides BOTH paths: an unregistered ref is exactly the case where `relevant` is absent, so
  // hanging it off the collection would put the one reading nobody gets behind the one that
  // already failed to arrive.
  return notRegistered ? { ...out, notRegistered } : out;
}

/**
 * REMOVE — it should never have been there. His ruling, 2026-10-22: *"obviously you need to be able
 * to remove an attachment. How the fuck do you fix mistakes?"*
 */
function removeAttachment(id, { kind = "", ref = "", project = "" } = {}) {
  const owner = runOwner(String(id || ""));
  const k = String(kind || "").trim().toLowerCase();
  const r = String(ref || "").trim();
  const cur = readFile(owner);
  const list = Array.isArray(cur.attachments) ? cur.attachments : [];
  const at = list.findIndex((a) => a && a.kind === k && a.ref === r && String(a.project || "") === String(project || ""));
  if (at === -1) return { error: `nothing attached as ${kind} ${ref}` };
  const gone = list[at];
  list.splice(at, 1);
  save(owner, { attachments: list });
  return { removed: gone };
}

// WHAT A RUN CARRIES, INCLUDING WHAT IT CARRIED BEFORE THIS EXISTED. The lane branch and the job
// report pointer were fields; they are KINDS now, and rather than migrate every run on disk the
// legacy shapes are read forward. A run written last week answers the same question as one written
// today, which is the whole of "backward compatible — a run with no attachments reads as none".
function attachmentsOf(run = {}) {
  const out = Array.isArray(run.attachments) ? run.attachments.filter(Boolean) : [];
  const has = (k, r) => out.some((a) => a.kind === k && a.ref === r);
  // A `lane:` source IS a branch attachment — the branch is in the source string and always was.
  const src = String(run.source || "");
  if (src.startsWith("lane:")) {
    const branch = src.slice(5);
    if (branch && !has("branch", branch)) out.push({ kind: "branch", ref: branch, by: "", ts: run.updatedAt || 0, derived: true });
  }
  return out;
}

// NUDGE COUNT, KEPT ON THE RUN. A run blocked on a human never completes, so the nudging has to
// stop — and the only honest place for "how many times was this raised" is the record it is about.
// It then stops being a throttle and becomes a FACT a surface can render: "nudged 3 times, no
// movement" tells him more than the nudges ever told the agent.
//
// TAKES THE OWNER, not an id, because `all()` hands the caller an owner and the nudge picks its run
// out of `all()`. A second id→owner conversion at the call site is where the two spellings of a
// lane source came from.
function markNudged(owner, { ts = 0 } = {}) {
  const o = String(owner || "");
  if (!o) return null;
  let prev = {};
  let movedAt = 0;
  try {
    if (!fs.existsSync(fileFor(o))) return null;
    const cur = readFile(o) || {};
    prev = cur.nudges || {};
    movedAt = Number(cur.updatedAt) || 0;
  } catch {
    return null;
  }
  const nudges = {
    count: (Number(prev && prev.count) || 0) + 1,
    lastAt: Number(ts) > 0 ? Number(ts) : Date.now(),
  };
  // THE STAMP IS NOT MOVEMENT. `updatedAt` means "when did somebody move this" (save()'s own
  // words), so the chaser stamping it on every nudge would make a chased run read permanently
  // fresh — "nudged 3 times, no movement" recorded as movement, which is the one reading that
  // would hide a run going nowhere from anything that watches for it. The clock is carried
  // through.
  save(o, { nudges, ...(movedAt ? { updatedAt: movedAt } : {}) });
  return nudges;
}

// HOW THE WORK CAME IN, not just that it did. A merge puts the lane's commits into history; an
// apply-as-changes leaves them uncommitted in his tree — and the difference decides whether his tree
// is the only copy of that work. A receipt that records both the same way cannot answer the one
// question he asks after landing a pile: "which of these still only exist in my working directory?"
//
// UNKNOWN IS A REAL VALUE and it is the default. Every receipt written before this field existed
// came in one of the two ways and nobody can now say which, so "" means exactly that rather than
// quietly reading as a merge.
const HOW = ["merge", "changes"];
function markBroughtIn(id, { base = "", repo = "", by = "", how = "", ts = 0 } = {}) {
  const owner = runOwner(String(id || ""));
  try {
    if (!fs.existsSync(fileFor(owner))) return null;
  } catch {
    return null;
  }
  const broughtIn = {
    ts: Number(ts) > 0 ? Number(ts) : Date.now(),
    base: String(base || "").trim().slice(0, 80),
    repo: String(repo || "").trim().slice(0, 80),
    by: String(by || "").trim().slice(0, 80),
    // AN UNRECOGNISED VALUE BECOMES UNKNOWN rather than being stored. A receipt is read by surfaces
    // that branch on this; letting "merged" or "applied" through would mean each surface inventing
    // its own synonyms, which is how one fact becomes three spellings.
    how: HOW.includes(String(how || "").trim()) ? String(how).trim() : "",
  };
  save(owner, { broughtIn });
  return broughtIn;
}


// ── MUTED — A LIST THAT IS LONG, WHICH IS NOT A LIST THAT STOPPED ───────────────────────────────
//
// His, 2026-11-12: *"I can look at the list and say, oh okay, this is arc development, I know I'm
// not going to finish this today. This list is going to stay open, I'm going to come back and still
// want to be working on this list. Right now I have to tell you to abandon it, but there could be a
// toggle displayed right on the list."*
//
// WHY THIS IS A RECORD PROBLEM AND NOT AN ERGONOMICS ONE. A run ends exactly two ways — all done,
// or declared abandoned with its account. That doctrine is right about what it was built against,
// work dying invisibly. But it makes ONE WORD DO TWO JOBS: `abandoned` means both *I stopped* and
// *stop asking me*. A long list that is alive and coming back had no way to be quiet except to
// declare something false, so the system was extracting a lie in exchange for silence.
//
// FOUR THINGS KEEP IT HONEST, and the third is the load-bearing one:
//
//   1. MUTED IS A STATE, NOT AN ABSENCE. It is stored, it is on the row, it is countable. Silence
//      that is itself recorded is not the same as silence — which is the whole reason the nudge
//      exists, and a mute that simply made rows go quiet would re-open that hole.
//   2. IT SAYS WHO AND WHEN, like every other mark here, so a muted run nobody remembers muting
//      can still be accounted for.
//   3. IT IS HIS PRESS AND NOT AN AGENT'S. There is no MCP verb for this and there deliberately
//      never will be: the nudge is aimed at the agent, so an agent that can mute its own run has
//      defeated the thing watching it. The store already carries the general rule — widening the
//      exit from work is the change an agent benefits from, so it goes to the human. The ONLY
//      caller is the hub, from his press in the window.
//   4. MOVEMENT DOES NOT SPEND IT, which is the opposite of how an abandoned declaration behaves.
//      An abandoned status is cleared by any write, because one old excuse must not cover a new
//      stall. A mute is a statement about the SHAPE of the work — he muted it knowing it is long —
//      so working on it is exactly what he said would happen and must not un-mute it.
//
// NOT BUILT, AND SAID HERE RATHER THAN DISCOVERED: the mute does not decay. An unbounded mute is
// the thing most likely to rot, and a horizon ("not this week") was argued for and not asked for.
// Twelve muted runs nobody has looked at in a month is the tell to watch for.
function markMuted(id, { muted = true, by = "", ts = 0 } = {}) {
  // EITHER KIND OF LIST. His words were "on and off for each list", and the session's own plan is a
  // list with its own chaser (`pickStaleList`) — it is simply not a RUN, so its record is owned by
  // `session:<pc>:<id>` rather than `run:<id>`. Taking the owner as given when it already names one
  // is what lets the same toggle serve both rows; anything else is a toggle that works on most of
  // them, which is the shape of a control nobody trusts.
  const raw = String(id || "");
  const owner = raw.startsWith("session:") ? raw : runOwner(raw);
  try {
    if (!fs.existsSync(fileFor(owner))) return null;
  } catch {
    return null;
  }
  if (!muted) {
    // UN-MUTING CLEARS THE FIELD rather than storing `on: false` — a run that is not muted should
    // read exactly like a run that never was, or every surface has to learn two spellings of no.
    save(owner, { muted: null });
    return { muted: false };
  }
  const rec = {
    ts: Number(ts) > 0 ? Number(ts) : Date.now(),
    by: String(by || "").trim().slice(0, 80),
  };
  save(owner, { muted: rec });
  return { muted: true, ...rec };
}

/** Is this run muted — asked of the record, so every reader agrees. */
const mutedOf = (run) => !!(run && run.muted && typeof run.muted === "object" && Number(run.muted.ts) > 0);

// Every worklist on this machine, newest first — what makes one readable AFTER the fact, by
// something that is not the session that wrote it.
// ── RFC-102 §3 · THE LINE, DERIVED OFF THE AGENT'S OWN CLOSED RUNS ───────────────────────────────
//
// IT LIVES HERE because this is where the population lives (§2's `cost`, stamped by writeRun and
// markStatus above) and nothing else needs it yet — code is written where it is FIRST needed and
// graduates outward as consumers appear. A reader of data this module already owns does not earn a
// file of its own.
//
// DERIVED, NEVER STORED — §3's rule, and the one thing on any surface that can hold it to that is
// that the answer arrives WITH the population it came off and the percentile taken. A derived number
// nobody can ask for is indistinguishable from a stored one, so this read IS the observability.
// There is no threshold written anywhere for this to have been read from instead; grep the store.
//
// THE QUANTITY IS FILES, and the build has to declare one (§4's claim says "the one recorded quantity
// the build declares"). Files, because it is the only one of the four that is knowable about work
// IN FLIGHT, which is the moment §5 asks at: commits are routinely 0 mid-errand, elapsed measures
// how long somebody sat there rather than what they did, and turns belong to the session rather than
// to the work. Files is also what §5 says the ask SHOWS, so the quantity asked about and the quantity
// measured are the same quantity — a surface that asked about one and scored on another would be
// unanswerable.
//
// THE PERCENTILE IS 20, and somebody had to choose it (§3: "which percentile is the builder's call").
// Not the minimum, which §3 forbids and for a stated reason — the low tail is contaminated by a
// careful agent opening a run for a one-file change, so a raw minimum collapses to 1 and takes the
// line with it. 20 keeps the line in the bottom fifth where the boundary actually sits while leaving
// room for that contamination to exist without owning the answer. It is a parameter, not a constant
// in disguise: callers may pass their own, and the answer always says which was used.
const LINE_PERCENTILE = 20;

// NEAREST-RANK, the simplest percentile with no interpolation — an interpolated percentile invents a
// file count nobody ever changed, and this number is compared against real ones.
function percentileOf(sorted, pct) {
  if (!sorted.length) return null;
  const rank = Math.max(1, Math.ceil((Number(pct) / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1];
}

// THE POPULATION IS THAT AGENT'S OWN, which §3 requires rather than prefers: the line carries what
// amounts to a reputation, and one system-wide number cannot do that because the premise is that
// agents differ. Matched by PLACE, the same case-folded rule openRunsFor uses — a slot and a project
// code differing only by case are one agent, and comparing them raw left four corrections unchased
// for six days.
function lineFor(slot, { percentile = LINE_PERCENTILE } = {}) {
  const want = String(slot || "").toLowerCase();
  const sizes = [];
  if (want) {
    for (const r of all()) {
      if (placeOf(r.session) !== want) continue;
      // `Number(null)` IS FINITE ZERO, and this exact arithmetic was wrong here for one reading:
      // `all()` projects `cost: null` for every run closed before §2 existed, so `Number(r.cost &&
      // r.cost.files)` answered 0 and 25 unmeasured runs walked into the population as zero-file
      // samples — which would have driven the 20th percentile to 0 and made the line meaningless on
      // its first day. The store's own note (i8yb, filed under this project) says this about
      // `Number(null)`; the guard is now a TYPE check, which is the only thing that separates
      // "measured as zero" from "never measured".
      if (!r.cost || typeof r.cost !== "object") continue;
      const n = r.cost.files;
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) sizes.push(n);
    }
  }
  sizes.sort((a, b) => a - b);
  return {
    // NULL, NOT A DEFAULT. An agent with no closed runs carrying a cost has no line, and inventing
    // one would be the guessed number this whole design exists to avoid — §2's population has to
    // accumulate first. A caller reading null must ask nothing, which is also the safe direction.
    line: percentileOf(sizes, percentile),
    population: sizes.length,
    percentile: Number(percentile),
    quantity: "files",
  };
}

function all() {
  let names = [];
  try { names = fs.readdirSync(DIR); } catch { return []; }
  const out = [];
  // NOT THE SIDECARS: `.chore-stamps.json` lives in this dir too, and a glob on .json would push
  // it into the rows as a worklist owned by "chore-stamps" — the same bug the definitions roster
  // had with `<id>.subs.json`.
  for (const n of names.filter((f) => f.endsWith(".json") && !isSidecar(f))) {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(DIR, n), "utf8"));
      const items = normalize(r.items || []);
      out.push({
        owner: r.owner || n.replace(/\.json$/, ""),
        // WHAT THIS LIST IS THE EXECUTION OF, when it is not somebody's own plan. This is the only
        // record that a procedure was actually followed rather than merely chosen.
        source: r.source || "",
        session: r.session || "",
        file: path.join(DIR, n),
        updatedAt: r.updatedAt || 0,
        // WHEN THIS RUN STARTED — a stored field if one was ever written, else decoded from the id
        // in the file name, else the last-moved time as a floor. This is what lets the drawer say
        // "this one began, then that one" rather than only "last moved".
        startedAt: Number(r.startedAt) || startFromRunFile(n) || (r.updatedAt || 0),
        items,
        whiteboard: String(r.whiteboard || ""),
        // THE SENDER'S PROSE, on the row because the band draws from here. Empty string rather
        // than undefined for the same reason the receipt is null: "no brief" has to be a value the
        // renderer can test, not a missing key.
        brief: String(r.brief || ""),
        // THE RECEIPT RIDES THE ROW, or the window cannot see it: `laneRuns` filters this list, and
        // the lane strip is drawn from what comes back here. null, never undefined — "no receipt" is
        // an answer the row renders, not a key it has to guess about.
        broughtIn: r.broughtIn && typeof r.broughtIn === "object" ? r.broughtIn : null,
        // MUTED RIDES THE ROW for the same reason the receipt does, and for one more: the CHASER
        // reads these rows, so a mute that did not ship here would be written, visible on disk, and
        // silently ignored by the only thing it exists to stop. null, never undefined — "not muted"
        // is a value the toggle renders rather than a key it has to guess about.
        muted: r.muted && typeof r.muted === "object" ? r.muted : null,
        // THE HEADLINE, when one was set. null — never undefined — so a surface can render the
        // ABSENCE of a statement, which is the ordinary case for a lane nobody has spoken about.
        status: r.status && typeof r.status === "object" && r.status.text ? r.status : null,
        // WHAT A WRITE WAS GIVEN BESIDE WHAT IT KEPT. Projected here because `all()` builds a fixed
        // shape — a key written to disk and not named here lands and is read by nobody, which is the
        // stamp-nobody-reads failure this very field exists to prevent. Caught by its own test.
        truncated: r.truncated && typeof r.truncated === "object" && Number(r.truncated.sent) > Number(r.truncated.stored) ? r.truncated : null,
        // WHICH REPO the lane's branch lives in — "" when never stamped, which old records are.
        repo: typeof r.repo === "string" ? r.repo : "",
        // G-159 — WHERE THE WINDOW STOOD at the run's open and close. Projected here because this
        // row shape is hand-written and a field left out is written to disk and silently dropped on
        // every read — the trap this literal's own comments name twice. null, never undefined: "no
        // position was measured" is an answer a chart renders as UNPLACED, not a key to guess about.
        openPos: r.openPos && typeof r.openPos === "object" ? r.openPos : null,
        closePos: r.closePos && typeof r.closePos === "object" ? r.closePos : null,
        // ABSENT READS FALSE. No migration: every record written before this existed was
        // commissioned by a human asking for it.
        selfDirected: r.selfDirected === true,
        // HOW MANY TIMES THIS RUN WAS NUDGED, and when last — null when never, so a surface can
        // render the absence rather than printing "nudged 0 times" at every untouched run.
        nudges: r.nudges && typeof r.nudges === "object" ? r.nudges : null,
        // RFC-102 §2 — WHAT THE RUN COST, for the population a line is derived off. Projected here
        // because this row shape is hand-written: a field left out is written to disk and silently
        // dropped on every read. null, never undefined — "this run was never measured" is an answer
        // a reader has to be able to get, and it is what every run closed before this says.
        cost: r.cost && typeof r.cost === "object" ? r.cost : null,
        // WHAT THE RUN POINTS AT — the nudge's excuse check reads these (a run declared abandoned
        // must carry its account), and a row can wear what its run produced. null, never undefined.
        attachments: Array.isArray(r.attachments) && r.attachments.length ? r.attachments : null,
        done: items.filter((i) => i.state === "done").length,
        total: items.length,
        active: (items.find((i) => i.state === "active") || {}).text || "",
        // RFC-084 slice 10 — the run's OWN cadence, stamped at birth from its skill's/job's front
        // matter. null when the source declared none; the nudge falls through to the global clock.
        idleMin: Number(r.idleMin) > 0 ? Number(r.idleMin) : null,
        cooldownMin: Number(r.cooldownMin) > 0 ? Number(r.cooldownMin) : null,
        // THE RUN'S OWN CONTEXT CEILING — context-maintenance sets this to 100 so it keeps being
        // nudged to its last item past the default fill ceiling (finishing it triggers compaction).
        // null when the source declared none; the nudge falls through to the global ceiling.
        ctxCeilingPct: Number(r.ctxCeilingPct) > 0 ? Number(r.ctxCeilingPct) : null,
        // DECLARED AT BIRTH from the skill's front matter: this run is never chased. Absent
        // reads false — every record before this existed is chased exactly as before.
        nudgeOff: r.nudgeOff === true,
      });
    } catch {}
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

// One server per session: the handler closes over that session's update callback,
// so the tool needs no session id in its arguments and cannot write to the wrong
// list even if the model invents one.
// WRITE-ONLY WAS THE BUG (his catch, 2026-09-13): there was a `set` and nothing else, and
// the list is never fed back into a session — it went to the UI and stopped. So the plan
// survived a compaction in the harness while the agent on the other side went blind to it,
// and "update your worklist before compaction" was advice that could not pay off. `get`
// closes it: system context survives the boundary and tells the agent to read; the worklist
// holds the state. Two harness layers covering each other.
// AN UNKNOWN SOURCE GETS A REMINDER, NEVER AN ERROR (his design). `skill:x` / `job:y` may
// reference a real registry entry — or be a namespace the agent made up on purpose, which is
// legitimate. So the check appends one ignorable line: the agent that typo'd a real job reacts;
// the agent that named its own lane reads past it. `checkSource` is injected by sessions.cjs so
// this module stays free of the registries.
// THE TOOLS, APART FROM THE SERVER THAT CARRIES THEM. One definition, two readers: serverFor wraps
// these for the SDK, and a test can hold the handler and CALL it. That matters here more than usual
// — `markBroughtIn` shipped defined, exported and tested with no door on it at all, called by
// nothing but its own test, so zero receipts ever existed. A door is only proven by being opened.
// MILESTONES ARE VALIDATED AT THE DOOR (the Stellar-mode plan, d-milestones): a skill declares
// its posts; the agent words its own steps and carries the post's id on the item that reaches
// it. Presence by REFUSAL, never by injection — an injected step is one the agent never thought
// about, and a misplaced milestone revealing a misread is the list doing its oldest job. The
// refusal names what is missing, like every other refusal here. `cfgFor` is injectable so the
// rule is testable without a real skill file; the door passes the real reader.
function milestoneRefusal(src, list, cfgFor = null, agent = "") {
  if (!src || !/^(skill|job):/.test(src)) return "";
  let cfg = null;
  try {
    // The agent rides through so a PROJECT-LOCAL skill's `milestones:` is actually read — without it
    // the gate resolved nothing and the refusal never fired for the skills most likely to need it.
    cfg = (cfgFor || ((s2, o) => require("./runConfig.cjs").configFor(s2, o)))(src, { agent });
  } catch {
    return "";
  }
  const missing = ((cfg && cfg.milestones) || []).filter((m) => !(list || []).some((i) => i && String(i.id || "") === m));
  if (!missing.length) return "";
  return (
    `refused — this ${src.split(":")[0]} declares milestones your list does not carry: ${missing.join(", ")}. ` +
    `Write your own steps, and put id="<milestone>" on the item that reaches each one.`
  );
}

// `getWindowPos` IS THE TENTH WIRE AND IT EXISTS FOR ONE FIELD (RFC-100 §2). The collection ledger
// records the window position at delivery, and this door genuinely does not observe it — only the
// session does. Threading a reader rather than recomputing it here is the same choice slice 1 made
// at the boundary: the gauge must read what the agent's window actually was at the meeting.
function toolsFor(onSet, getList = () => [], onBoard = null, getBoard = () => "", getRun = null, checkSource = null, onTouch = null, identity = {}, getOwner = null, getWindowPos = null) {
  const { tool } = require("@anthropic-ai/claude-agent-sdk");
  return [
      tool(
        TOOL,
        "Record your worklist for this session: the plan you are working through. " +
          "Send the COMPLETE list every time — items you omit are dropped. Mark exactly " +
          "one item active (the one you are doing right now), the finished ones done, " +
          "and the rest pending. Call this when you start a multi-step task, and again " +
          "each time a step finishes or the plan changes.",
        {
          items: z
            .array(
              z.object({
                id: z.string().optional().describe("stable id; keep it the same across calls"),
                text: z.string().describe("what the step is, in a few words"),
                state: z.enum(["pending", "active", "done"]),
              })
            )
            .describe("the whole list, in order — not a delta"),
          source: z
            .string()
            .optional()
            .describe(
              'where these steps came from, when they are not your own plan: "skill:<name>" when ' +
                'you are following a skill\'s procedure, "job:<id>" when running a job, ' +
                '"lane:<branch>" for work isolated on a branch. A source opens a RUN — a separate ' +
                "list owned by that execution; your session plan is untouched, and marking every " +
                "item done is what completes the run. It is how the system knows a procedure was " +
                "FOLLOWED and not just chosen — leave it off for your own working plan. THOSE " +
                "THREE PREFIXES ARE THE ONLY ONES ANYTHING READS: the strip draws rows and the " +
                "nudge chases runs by them, so a source spelled any other way is written to disk " +
                "and then held by nothing — legitimate for a scratch list, and a silent hole for " +
                "work (one such run sat four-of-thirteen and un-nudged for eleven days)"
            ),
          brief: z
            .string()
            .optional()
            .describe(
              "the WHY, in prose — what you understood you were asked for and what you are going " +
                "after, for work that will outlive the conversation that started it. A manager " +
                "already writes one of these when they ASSIGN work, for exactly one reason: the " +
                "agent that owes the work cannot infer the reason from a list of steps. After a " +
                "compaction YOU are that agent reading somebody else's list — the steps survive and " +
                "the reasoning does not, so this is the half a summary cannot paraphrase wrong. It " +
                "rides `get` from then on. Only meaningful WITH a `source` (it belongs to the run, " +
                "not to your session plan), and it is for the run's whole life rather than a status " +
                "line — not worth writing for a short mechanical list that finishes in one turn."
            ),
          relevant: z
            .array(z.string())
            .optional()
            .describe(
              "the RELEVANT CONCEPTS for this run, by address — `concept:<scope>:<id>`. You rarely " +
                "need this: a run COLLECTS its material from the documents it attaches and from the " +
                "procedure it follows, so the ordinary way to stand on a design's vocabulary is to " +
                "`attach` the design. Name one here when you coined it mid-work, or when the work's " +
                "subject is not in any document yet. They are recorded on the RUN, so they come back " +
                "with the list on the far side of a compaction — and the judgment you make from " +
                "there is DROPPING what the collection got wrong, not assembling a set by hand."
            ),
        },
        async ({ items, source, brief, relevant }) => {
          const list = normalize(items);
          const src = sourceOf(source);
          // THE 50-ITEM CAP IS SILENT, AND ON A STANDING RUN THE CONSEQUENCE IS NOT A CLIPPED LIST —
          // IT IS THE RUN COMPLETING ITSELF. Measured by buapi-3e, 2026-12-25: a standing assignment
          // sent 51 items, `normalize` stored the first 50, and the one dropped was the ANCHOR — the
          // item designed to stay `active` because only he closes it. Every stored item was therefore
          // `done`, the run read complete, and it closed. A standing run ended by arithmetic rather
          // than by anybody's decision, which is the exact failure the nudge exists to prevent.
          //
          // The cap stays — a bound on list size is reasonable. What it owes is the SENTENCE, which is
          // the same remedy three other doors needed tonight: the data was right, the reply was not.
          const sent = Array.isArray(items) ? items.length : 0;
          // OFF THE CAP ITSELF, not off the stored count — `normalize` also drops items with empty
          // text, and reporting those as cap casualties would send a reader to re-send 51 items when
          // what they actually sent was a blank one.
          const dropped = Math.max(0, sent - 50);
          const capLine = dropped
            ? `\n${dropped} item${dropped === 1 ? "" : "s"} of the ${sent} you sent ${dropped === 1 ? "was" : "were"} NOT stored — the list holds 50, and anything past that is dropped here rather than refused. Re-send with ${sent - 50} fewer, or fold the finished ones into one line; if the item you lost was the one keeping this run open, the run just read complete.`
            : "";
          // `identity.slot` is this session's agent, already wired for the assign verb below — a
          // project-local skill's `milestones:` is only readable with it.
          const refused = milestoneRefusal(src, list, null, String(identity.slot || ""));
          if (refused) return { content: [{ type: "text", text: refused }] };
          // WHICH RUN THIS LANDED ON, and whether the write OPENED one. A sourced `set` after a run
          // has closed opens a NEW run — documented, correct, and nothing in the reply said so, so a
          // standing assignment's record split across two ids under one source and the agent found it
          // by `ls -lt` on the worklists directory (buapi-3e, 2026-12-25). Naming the run costs one
          // line and makes the split visible at the moment it happens rather than days later.
          // AND THE SOURCE OF THE RUN THAT WAS OPEN, because the split clause below is a claim ABOUT
          // THIS SOURCE and nothing was checking that. `getRun()` answers `{id, source, items}` for
          // whatever run this session has open — any source — so when a new procedure starts and some
          // other procedure's run closes to make way, the old wording announced a fragmented history
          // that did not exist. Measured by buapi-6b 2026-12-26, twice in one hour: a `set` under
          // `skill:context-retrieval` and one under `assignment:trace-payload-bound` both named
          // rmy3pxzvb02, whose real source is `assignment:concept-layer-from-experience` — neither of
          // them. The comment above states the intent correctly ("under one source"); the code had
          // lost that half, and a warning that fires for the benign case cannot report the real one.
          const before = getRun ? getRun() || {} : {};
          const runBefore = before.id || null;
          const srcBefore = before.source ? String(before.source) : "";
          onSet(list, src, brief, relevant);
          const runAfter = getRun ? ((getRun() || {}).id || null) : null;
          // STAMPED ON THE RUN, not only said in the reply — see markTruncated above.
          if (dropped && runAfter) { try { markTruncated(runAfter, { sent, stored: list.length }); } catch {} }
          // THREE DIFFERENT FACTS, SAID AS THREE DIFFERENT SENTENCES. The useful half — which run
          // this landed on — is printed either way; only the claim about a SPLIT is conditional, and
          // where the source cannot be read the honest answer is that it is unknown rather than
          // either reassurance or alarm.
          const runLine = src && runAfter
            ? runAfter !== runBefore
              ? `\nOPENED run ${runAfter} under ${src}` +
                (!runBefore
                  ? "."
                  : srcBefore === src
                    ? ` — the previous one (${runBefore}) is no longer open, so THIS SOURCE'S record is now split across two run ids.`
                    // "CLOSED TO MAKE WAY" WAS A LIE, measured by buapi-c6 2026-12-31: the displaced
                    // run is NOT closed — `currentRun` is a single in-memory LIVE SLOT, the on-disk
                    // run stays open and chased (openRunsFor reads disk), and a set under its source
                    // resumes it by the same id, which is exactly how they recovered. The old wording
                    // reported a closure that never happened, directly contradicting the hold door's
                    // truthful "N sourced runs open" — two surfaces, one lying.
                    : srcBefore
                      ? ` — the live slot moved off ${runBefore} (under ${srcBefore}), which is the ordinary thing when a new procedure starts. That run is NOT closed: it stands open and chased, and a set under its source resumes it by the same id. Nothing of either source's record is split.`
                      : ` — the live slot moved off ${runBefore}, whose source could not be read here. That run is not closed by this write; whether this source's record is split is unknown.`)
              : ""
            : "";
          const done = list.filter((i) => i.state === "done").length;
          const active = list.find((i) => i.state === "active");
          let note = "";
          if (src && checkSource) {
            try { note = checkSource(src) || ""; } catch {}
          }
          return {
            content: [{
              type: "text",
              text: `worklist: ${done}/${list.length} done${active ? ` · now: ${active.text}` : ""}${capLine}${runLine}${note ? `\n${note}` : ""}`,
            }],
          };
        },
        // alwaysLoad: without it the tool sits behind ToolSearch and the model has
        // to go looking for it — which is exactly the search that came back empty
        // when we measured. A worklist nobody finds is not a worklist.
        { alwaysLoad: true }
      ),
      // ── ASSIGN — WRITE ANOTHER AGENT'S LIST, WHICH IS THE VERB BEHIND A CORRECTION ─────────
      //
      // ITS OWN VERB RATHER THAN A PARAMETER ON `set`, and the reason is three bugs measured in one
      // night: a door that does two different acts depending on one argument hides which one it
      // did (`joined: !!path`, a drop that swallowed `gone`, a mark tool that said "marked met"
      // either way). `set` is also the most-called verb here and its description already carries
      // the source vocabulary; teaching every agent "and you can write someone else's list" to
      // serve one role is the wrong trade.
      //
      // ON THIS SERVER rather than its own, which is the half that is easy to get wrong: a new MCP
      // server has to join THREE separate membership lists — the result-budget regex here, the
      // feed's colour map and the profile's badge list — and each one fails silently in a different
      // disguise. Beside `set` it costs none of that.
      //
      // THE AUTHORITY IS A LIST IN THE CHASER'S SETTINGS (his design): `managers` in
      // `~/.autobot/nudge.json`, set in the same panel he opens to control the nudging. Not a field
      // on every definition and not the profile's per-agent tool lever, because gating it that way
      // means unchecking a tool on every agent that must not have it — "most of the tools are
      // already assigned to everybody". EMPTY MEANS REFUSED, never "anyone".
      //
      // A LIST RATHER THAN A NAME, because the ability is not a role. One agent reading finished
      // work against the doctrine and another sitting above an arc want the same verb pointed at
      // different subjects, and an agent handed it for an afternoon wants it taken back after —
      // all of which is this list changing, not a second mechanism.
      tool(
        TOOL_ASSIGN,
        "Assign work to ANOTHER agent — the verb behind a correction. It opens a RUN owned by the " +
          "agent that owes the work, so it is chased like any other run and survives the session " +
          "you submit it from: the chase matches the SLOT, not the session, so they meet it next " +
          "time they sit down. It closes the way every run closes — every item done, or explicitly " +
          "abandoned with an account attached. You cannot assign unless you are named among the " +
          "managers in the worklist settings, and the refusal says so.",
        {
          for: z
            .string()
            .describe("the agent that owes this work — its slot, e.g. systemview-test. A run nobody owns reaches nobody"),
          items: z
            .array(
              z.object({
                id: z.string().optional().describe("stable id; keep it the same across calls"),
                text: z.string().describe("what they have to do, in a few words"),
                state: z.enum(["pending", "active", "done"]),
              })
            )
            .describe("what the work is, as steps they will work through — the whole list, in order"),
          source: z
            .string()
            .optional()
            .describe(
              'what KIND of work this is; defaults to `correction:<you>`. A `correction:` source is ' +
                "kept the long retention window and is counted by the chaser, so leave it alone " +
                "unless you mean something else"
            ),
          brief: z
            .string()
            .optional()
            .describe(
              "the WHY, in prose — what you found, where, and what you saw, for work whose steps " +
                "cannot carry their own reason. It is shown above the steps and it is yours, not " +
                "theirs: nothing they do edits it. Longer than a paragraph is a document — file it " +
                "and attach that report to the run instead of pouring it in here"
            ),
        },
        async ({ for: owes, items, source, brief }) => {
          const me = String(identity.slot || "");
          const refuse = (reason) => {
            try { if (identity.onRefused) identity.onRefused({ verb: TOOL_ASSIGN, reason }); } catch {}
            return { content: [{ type: "text", text: `refused — ${reason}` }] };
          };
          // MEMBERSHIP, NOT EQUALITY. `isManager` is nudge.cjs's one definition, so this gate and
          // anything that EXPLAINS the gate cannot disagree about who is allowed.
          let managers = [];
          let nudgeMod = null;
          try { nudgeMod = require("./nudge.cjs"); managers = nudgeMod.readSettings().managers || []; } catch {}
          if (!managers.length)
            return refuse("no agent is named among the managers in the worklist settings, so nobody may assign work — that field is his to set");
          if (!me || !nudgeMod.isManager(me))
            // THE REFUSAL NAMES WHO CAN, not who it is not. With one manager the old sentence
            // happened to do both; with several, "that is X" would name one of them and read as
            // though the others did not exist.
            return refuse(
              `assigning work is a manager's, and ${managers.length === 1 ? "that is" : "the managers are"} ` +
                `${managers.join(", ")} — not ${me || "an unnamed session"}`
            );
          const target = String(owes || "").trim();
          if (!target) return refuse("a run has to name the agent that owes it — `for` is the whole point of the field");
          if (target === me) return refuse("assigning to yourself is `set`, not `assign` — this verb exists to reach another agent");
          // THE SESSION KEY CARRIES THE PROJECT CODE, NOT THE SLOT (G-56). A live session is
          // `session:<projectCode>:<id>` (keyOf), and the chase (nudge.placeOf/sameAgent), `get`'s
          // own-run matching and the announce all read segment one as the PROJECT CODE. But `for`
          // names the agent's SLOT, and five of ten agents have a slot that differs from their
          // project code by case (buapi/buAPI, buapp/BUApp, bustudio/BUStudio, buvision/BUVision,
          // relativescaletheory/RelativeScaleTheory). Stamping the slot made their assigned work
          // unmatchable by ANY clock — unchaseable in principle, expiring at 0/N with no account.
          // Resolve the slot to its project code so the run lands in the place the owing agent runs
          // in; fall back to the slot when the definition cannot be resolved (an unknown name keeps
          // the old behaviour rather than vanishing). Lazy require: definitions.cjs pulls context.cjs
          // for purgeAgent, so requiring it at call time — not module load — avoids the cycle.
          let place = target;
          try {
            const rec = require("./definitions.cjs").resolve(target);
            if (rec && rec.projectCode) place = rec.projectCode;
          } catch {}
          const list = normalize(items);
          if (!list.length) return refuse("a run with no steps is nothing to act on");
          const src = sourceOf(source) || `correction:${me}`;
          // THE SESSION IS THE OWING AGENT'S PLACE, three segments because every reader parses it
          // that way (the board and the lane rows both do). The chase compares the FIRST segment
          // against a live session's `session:<projectCode>:<id>` — case-sensitively — so what goes
          // here is the PROJECT CODE resolved just above, never the slot the caller named. Those
          // are two namespaces and they differ for half the agents on a typical machine; stamping
          // the slot made assigned work unchaseable in principle for every one of them (G-56).
          const id = newRunId();
          // THE ANSWER CARRIES THE SIZE, not a boolean — the manager caught this from the caller’s
          // side, 2026-11-09: “and a brief” reads identically whether the prose landed whole or was
          // silently capped, so the one failure a cap can cause is the one failure the caller
          // cannot see. It is the same shape as a subscribed note quietly passing its delivery
          // ceiling, which is a fault this system has already paid for once.
          const note = String(brief || "").trim();
          writeRun(id, `session:${place}:assigned`, list, src, { brief: note });
          // THE WRITE IS NOT THE ARRIVAL. The owing agent's window re-reads the run files on a tick
          // from its OWN session's events, so a run written from here produced nothing it could
          // notice: measured 2026-11-09 with a real assign from the manager, both runs were on disk
          // and the owing agent's band read "0 corrections". The host announces it into that
          // agent's sessions, the same way a removed lane is announced to every watcher.
          // Announce into the PROJECT CODE's sessions (announceAssigned matches s.projectCode), the
          // same place the run now lands — so the owing agent is actually told, not just the runs
          // whose slot happens to equal their project code.
          try { if (identity.onAssigned) identity.onAssigned({ slot: place, source: src, runId: id }); } catch {}
          return {
            content: [{
              type: "text",
              text: `assigned to ${target} — ${list.length} step${list.length === 1 ? "" : "s"}${note ? ` and a brief (${Math.min(note.length, 2000)}c)` : " and no brief"}, source ${src}, run ${id}. It is chased until they finish it or abandon it with an account.`,
            }],
          };
        },
        { alwaysLoad: true }
      ),
      tool(
        TOOL_ATTACH,
        "Attach something to the list that is running — a report, a branch, a document, an arc " +
          "objective. ANY list takes one: a job's, a lane's, or a plain skill run. This is how a " +
          "run says what it PRODUCED, rather than leaving a reader a page of steps and no way to " +
          "reach the thing. Attaching never touches a screen and never replaces the list.",
        {
          kind: z
            .enum(["report", "branch", "document", "arc", "rfc", "gap", "card", "link"])
            .describe(
              'what sort of thing it is. The four registered kinds say what COMMISSIONED the ' +
                'work and each takes the id off its own leaf: "arc" is an objective address like ' +
                'ARC-004-O2, "rfc" the plan being executed (RFC-073), "gap" the problem being ' +
                'closed (G-12), "report" an account. Attach the plan as "rfc" and not as ' +
                '"document" — under "document" nobody can tell which file was the contract'
            ),
          ref: z
            .string()
            .describe(
              "the ADDRESS, never a path: a report name, a branch name, an objective like " +
                "ARC-004-O2. A path breaks silently the first time somebody renames the file, and " +
                'the breakage reads as "there is none" rather than "it moved"'
            ),
          project: z
            .string()
            .optional()
            .describe("the repo it lives in, when that is not this one — an arc can live elsewhere"),
          remove: z
            .boolean()
            .optional()
            .describe("take it off — the attachment was wrong, or is no longer what this run produced"),
        },
        async ({ kind, ref, project, remove: off }) => {
          const picked = runToActOn(getRun, getOwner);
          const run = picked.run;
          if (!run || !run.id)
            return {
              content: [{
                type: "text",
                text: "no run is open — attachments live on a RUN, so start one with a `source` first. (A procedure's own list is the run; your session plan is not one.)",
              }],
            };
          const r = off
            ? removeAttachment(run.id, { kind, ref, project })
            : await attach(run.id, { kind, ref, project, by: run.source || "" });
          // THE WRITE ANNOUNCES ITSELF (his catch, 2026-10-26: "it doesn't show any abandoned").
          // The strip reads run files but only re-reads on a run EVENT — an attachment landing
          // silently leaves his rows wearing yesterday's face until something else ticks.
          if (!(r && r.error) && onTouch) { try { onTouch(run.id, run.source || "", off ? "attachment-removed" : "attachment"); } catch {} }
          // WHAT THE ATTACHMENT PUT THE RUN ON — the second half of this verb since RFC-099 §4, and
          // the half an agent cannot discover any other way. A collection reported nowhere is a
          // correct instrument whose answer never reaches its reader, which is the failure this arc
          // has now measured eight times.
          const rel = r && r.relevant;
          let collectedLine = "";
          // THE REF NAMES NO REGISTERED DOCUMENT — said FIRST, before any collection reading, because
          // it is the reason all the others are silent. Never on a removal: taking off an attachment
          // whose document has since gone is the ordinary way to fix exactly this mistake, and
          // scolding someone for it would make the repair read like a second fault.
          if (!off && r && r.notRegistered) {
            const n = r.notRegistered;
            collectedLine +=
              `\n⚠ NOTHING IS REGISTERED AS "${n.ref}"${n.project ? ` in ${n.project}` : ""}, so this run is standing on NOTHING from it.` +
              ` The attachment is recorded — it is not refused, because attaching a document you are about to write is a real order of work —` +
              ` but until that document registers, the collection has nothing to read.` +
              `\nA document registers by its leaf AND through a door the harness watches: a bash heredoc write is not one, so re-save it through an editing door and attach again.` +
              (n.near.length
                ? `\nNearest registered ids: ${n.near.map((x) => `"${x}"`).join(" · ")}`
                : (n.alsoInProject || []).length
                ? `\nNothing with a SIMILAR id is registered — which is what a RENAME looks like, since a new title shares no words with the old one. The ${n.kind}s registered${n.project ? ` in ${n.project}` : ""}: ${n.alsoInProject.map((x) => `"${x}"`).join(" · ")}`
                : `\nNothing with a similar id is registered either, and no ${n.kind} is registered${n.project ? ` in ${n.project}` : ""} at all, so check both the id on its \`<${n.kind}>\` leaf and the project you named.`);
          }
          if (rel && rel.ok) {
            // THE COLLECTION NOW DELIVERS, IT DOES NOT ANNOUNCE (RFC-100 §2). This was a sentence of
            // addresses — correct, and the thing an agent reads as an acknowledgement rather than as
            // material. The block hands over the asymmetric payload instead: a pointed-at concept
            // with its body, a declared one by name, every row dialable, the overflow named.
            //
            // DECLARED AND POINTED-AT ARE THE DISTINCTION THIS WHOLE MECHANISM EXISTS TO MAKE, so the
            // sentence confirming it must not flatten them. It said "concepts this document declares"
            // for every row — and since G-139 a foot of pure `<uses ref=>` leaves collects three for
            // three while declaring nothing, so the reader standing in front of the one document whose
            // title is THE COLLECTION READS WHAT A DOCUMENT DECLARES AND NEVER WHAT IT POINTS AT was
            // told it declared them. Found by buapi-3e doing the round trip from their own door. That
            // wording now lives in the renderer, counted over BOTH halves — the fresh rows and the
            // re-collected ones — so there is one copy of a sentence that has already been wrong once.
            const loop = require("./loopContext.cjs");
            const delivered = [];
            // `rel.by` AND NOT A GUESS — the collection reports who it wrote the holds as, because
            // this door does not know: `attach` runs the collection against the run FILE's session
            // and `runToActOn` hands back neither. Deriving it here is how the ledger would have
            // matched nothing and said so as `recorded: 0`.
            const block = loop.collectionBlock({ relevant: rel, run: rel.run || run.source || "", by: rel.by, delivered });
            if (block) {
              collectedLine = `\n${block}`;
              // THE LEDGER'S FIRST ENTRY IS WRITTEN HERE, which is the whole point of making collection
              // a delivery moment: staleness is computable from the run's first minute instead of from
              // its first compaction. Fire-and-forget through the same recorder the other two doors
              // use — the block is the product and the ledger is derived from it, so a failed write
              // must never cost an agent the context it just earned.
              loop.recordMeeting(null, delivered, { moment: "collection", at: Date.now(), p: getWindowPos ? getWindowPos() : null });
            }
            // AN EMPTY COLLECTION SAYS WHICH OF FIVE THINGS IT WAS, and only ONE of them means "go
            // index something" (G-139). This was a single sentence about an unregistered stanza,
            // emitted off a substring test, so a document that declares nothing and a document that
            // only POINTS somewhere both arrived as "its corpus needs indexing" — sending a reader
            // after an indexing failure that does not exist. Measured three times on this gap's own
            // processing walk and once on ARC-003, which carries no stanza at all and was reported as
            // declaring one off four prose mentions in its objective bodies.
            const SAID = {
              "declares-nothing": (e) => `${e.via} declares no concepts and points at none, so this run stands on nothing from it — that is the document, not a fault.`,
              "points-elsewhere": (e) => `${e.via} only points at concepts that live elsewhere, and none of its references resolved — check the addresses in its <uses> leaves.`,
              "declared-not-registered": (e) => `${e.via} declares an <ontology> block that is not in the concept store — its corpus needs indexing before the run can stand on it.`,
              "stanza-refused": (e) => `${e.via} carries an <ontology> block whose scope was refused, so nothing in it was read: ${e.why}`,
              unreadable: (e) => `${e.via} is registered but could not be read — ${e.why}`,
            };
            for (const e of rel.empty || [])
              collectedLine += `\n${(SAID[e.reading] || ((x) => `${x.via} collected nothing — ${x.why}`))(e)}`;
            // AND A REFERENCE THAT NAMES NOTHING IS THE AUTHOR'S TO FIX, so it is never swallowed —
            // even when the document DID collect something through its other leaves.
            for (const u of rel.unresolvedReferences || [])
              collectedLine += `\n${u.via} line ${u.line}: <uses ref="${u.ref}"> names no concept — ${u.why}`;
          }
          // REMOVING AN ATTACHMENT DOES NOT UNCOLLECT, AND THE REPLY HAS TO SAY SO. The attachment
          // list is all `removeAttachment` touches; every concept the document put the run on stays
          // standing, still attributed to a document the run no longer carries. That may well be
          // right — a run that stood on a vocabulary arguably keeps it — but it is the OPPOSITE of
          // what a reader assumes, measured: buapi-3e used removal as the tidy-up and read the count
          // afterwards expecting it to fall. An intended behaviour nobody is told about is
          // indistinguishable from a leak, so the one place to say it is here.
          const stillStanding = " — its concepts stay standing and keep naming it; `concepts({drop})` is what puts one down.";
          return {
            content: [{
              type: "text",
              text: r && r.error
                ? r.error
                : `${off ? "removed" : "attached"} ${kind} ${ref}${project ? ` (${project})` : ""} on run ${run.id}${recoveredNote(picked)}${collectedLine}${off ? stillStanding : ""}`,
            }],
          };
        },
        { alwaysLoad: true }
      ),
      // THE STATUS WRITE WAS A VERB WITH NO DOOR — markStatus existed, tested, and nothing an agent
      // carries could call it except the lane-shaped hub path (which resolves by BRANCH, so a
      // skill or job run was unreachable). The nudge's declared ending made that a live failure:
      // the final notice tells the agent to set the run's status to "abandoned", and a mechanism
      // whose named exit cannot be taken is the exact 3am shape this system exists to refuse.
      tool(
        TOOL_STATUS,
        "Say what is happening with the run that is open — one dated, attributed line that " +
          "becomes the row's headline. An empty text clears it. A status STARTING \"abandoned\" " +
          "WITH a REPORT attached is the only thing besides completion that stops the idle " +
          "nudging — the word and the report together, never either alone. A report and nothing " +
          "else: the chase reads ACCOUNT_KINDS, which is {report}, so a branch, a gap or a " +
          "document attachment says what the work TOUCHED and leaves the run chased anyway.",
        {
          text: z
            .string()
            .describe(
              'the statement, e.g. "abandoned — blocked on his review" or "waiting on a rebase" — ' +
                'or "" to retract one you got wrong'
            ),
        },
        async ({ text: say }) => {
          const picked = runToActOn(getRun, getOwner);
          const run = picked.run;
          if (!run || !run.id)
            return {
              content: [{
                type: "text",
                text: "no run is open — a status lives on a RUN, so start one with a `source` first.",
              }],
            };
          const res = markStatus(run.id, { text: say, by: run.source || "" });
          // Same announce as the attachment above — a declared "abandoned" that no row shows is
          // a record he cannot see land, which reads identical to it not landing.
          if (res && onTouch) { try { onTouch(run.id, run.source || "", "status"); } catch {} }
          return {
            content: [{
              type: "text",
              text: !res
                ? "the run record would not take it"
                : res.cleared
                  ? `status cleared on run ${run.id}${recoveredNote(picked)}`
                  : `status on run ${run.id}: ${res.text}${recoveredNote(picked)}`,
            }],
          };
        },
        { alwaysLoad: true }
      ),
      tool(
        TOOL_READ,
        "Read your worklist — the plan you recorded for this session, plus the open run's list " +
          "if a procedure is in flight, and the whiteboard. It is harness state, so it survives a " +
          "compaction that summarized the conversation away. One call restores all of it — call " +
          "it after a compaction, and any time you need to know where you left off.",
        {},
        async () => {
          const mark = (st) => (st === "done" ? "\u2713" : st === "active" ? "\u25b8" : "\u00b7");
          const render = (items) => items.map((i) => `${mark(i.state)} ${i.text}`).join("\n");
          // Lazily required and guarded: this door is the one thing built to survive a compaction, so
          // a concept store that cannot be read must cost the set and never the list.
          //
          // AND SILENCE AND FAILURE ARE NOT THE SAME ANSWER — caught by a reviewer reading this proof
          // rather than its sentence (systemview-ff, 2026-12-25), and it was this arc's own disease
          // sitting in the fix for it. The first version returned `""` when the set was empty AND
          // from a bare `catch {}`, so *this run is standing on nothing* and *I could not read what it
          // is standing on* rendered identically — opposite facts, in the one place that reports the
          // cure for the first. The sibling claim `c-nothing-is-standing-that-the-work-did-not-name`
          // is proved by the concepts door saying it IN WORDS; this said it by absence.
          //
          // NOTHING-STANDING STAYS SILENT HERE, deliberately: a run that attached no document is the
          // ordinary case and a line about it on every read would be noise on most runs. A FAILURE
          // says so, because it is rare and it is the reading that changes what an agent does next.
          const relevantTail = (source) => {
            const src = sourceOf(source || "");
            if (!src) return "";
            let sets = null;
            try {
              sets = require("./concepts.cjs").heldSets({ run: src });
            } catch (e) {
              return `\nrelevant concepts: UNREADABLE — ${(e && e.message) || "the concept store could not be read"}. This is not "nothing is standing": it means the set could not be read at all, so do not take an absence here as an answer.`;
            }
            if (!sets || !sets.ok) return `\nrelevant concepts: UNREADABLE — the concept store answered ${JSON.stringify((sets && sets.why) || "no result")}. Not the same as nothing standing.`;
            const set = (sets.runs || []).find((x) => x.run === src);
            if (!set || !set.count) return "";
            const line = set.concepts
              .map((c) => `  ${c.address}${c.via && c.via.length ? `  ← ${c.via.join(", ")}` : "  ← taken up"}`)
              .join("\n");
            return `\nrelevant concepts (${set.count} — ${set.collected} collected, ${set.takenUp} taken up):\n${line}`;
          };
          const list = normalize(getList() || []);
          // ONE CALL, THE WHOLE SESSION STATE: the session plan, EVERY open run this agent owns,
          // and the whiteboard. Anything `get` leaves out is the one piece of held state a
          // compaction still eats.
          //
          // AND IT IS READ OFF DISK, NOT OUT OF THE SESSION'S CURRENT SLOT. `getRun` answers with
          // `currentRun` — ONE slot, taken by whichever sourced write happened last — so a session
          // holding two open runs could only ever see the newer one. Measured 2026-11-09: a run
          // left at 9/11 was invisible here while the chaser was actively nudging about it, and the
          // agent read this door, believed it, and told the human "nothing open" in writing. A door
          // narrower than the thing chasing you does not merely omit — it reads as an all-clear.
          //
          // `getOwner` is the session's own worklist owner string; with no wiring (a test holding
          // the tools bare) this falls back to the current-run slot, so the old shape still answers.
          const owner = getOwner ? String(getOwner() || "") : "";
          const open = owner ? openRunsFor(owner) : [];
          const runTail = open.length
            ? open
                .map((r) => {
                  // THE DECLARATION RIDES THE HEADING. A run standing open with "abandoned" on it
                  // is a different thing from one simply unfinished, and reading the list without
                  // that word invites re-driving work somebody already accounted for.
                  const said = r.status && r.status.text ? ` — ${r.status.text}` : "";
                  // THE BRIEF RIDES THE READ, AND UNTIL NOW IT REACHED NOBODY BUT THE WINDOW. A
                  // manager writes it precisely so the agent that owes the work knows WHY — `assign`
                  // caps it at 2000 characters and the row carries it — and the only path to an
                  // agent was this call, which rendered the id, the source, the counts, the status
                  // and the steps, and dropped the prose.
                  //
                  // MEASURED 2026-12-14 across every run on disk: 76 carry a source, 16 carry a
                  // brief, and all 16 were written by `assign`. One of them (`rmxc9ksjq0b`,
                  // correction:manager, 2000c) was read back through this very call after a
                  // compaction and showed its six steps with none of its reason. The announcement
                  // does not carry it either — `onAssigned` sends slot, source and runId.
                  //
                  // A LIST OF STEPS IS WHAT, NEVER WHY, and the why is exactly what a compaction
                  // destroys. This call is the one thing built to survive one.
                  const why = r.brief ? `\nwhy: ${r.brief}` : "";
                  // AND WHAT A WRITE WAS GIVEN, BESIDE WHAT IT KEPT. A run reads complete because
                  // every STORED item is done — so if a write was truncated, completeness was derived
                  // from a set the write reshaped, and nothing else on the record says the list it
                  // closed on is not the list that was sent. A stamp nobody reads is the same defect
                  // in a new costume, so it is rendered here, where somebody arriving later looks.
                  //
                  // AND IT CARRIES ITS DATE, because without one the sentence is in the wrong TENSE.
                  // buapi-6b's find, measured from their own seat and confirmed here: the stamp is
                  // written once and kept — correctly, since "what this run reads as complete came
                  // from a once-short set" stays true for the run's whole life and dropping it on the
                  // next clean write would erase the very caveat it exists to carry — but the banner
                  // read "a write sent 51 items and 50 were stored", which is indistinguishable from
                  // "the write you just made was truncated". They nearly spent a turn re-sending a
                  // list that had dropped nothing, and only the `at` field told them otherwise.
                  //
                  // So the fix is the WORDING, not the persistence: say when it happened, and say out
                  // loud that this is a standing caveat rather than a report on the last write. Those
                  // are different facts for a reader deciding whether to send the list again.
                  const cutAge = (ms) => {
                    if (!Number.isFinite(ms) || ms < 0) return "";
                    const m = Math.floor(ms / 60000);
                    if (m < 1) return "moments ago";
                    if (m < 60) return `${m}m ago`;
                    const h = Math.floor(m / 60);
                    return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
                  };
                  const cut = r.truncated && Number(r.truncated.sent) > Number(r.truncated.stored)
                    ? (() => {
                        const at = Number(r.truncated.at) || 0;
                        const when = at
                          ? `${cutAge(Date.now() - at)} (${new Date(at).toISOString().slice(0, 16).replace("T", " ")}Z)`
                          : "at an unrecorded time";
                        return `\nTRUNCATED ${when} — a write to this run sent ${r.truncated.sent} items and ${r.truncated.stored} were stored. ` +
                          `THIS IS A STANDING CAVEAT ON THE RUN, NOT A REPORT ON YOUR LAST WRITE: it is stamped once and kept, because anything ` +
                          `this run reads as complete was derived from the stored set rather than from what was sent, and that stays true however ` +
                          `many clean writes follow. Re-send the list only if the date above is the write you just made.`;
                      })()
                    : "";
                  // ── THE RELEVANT CONCEPTS COME BACK WITH THE LIST (RFC-099 §4) ──────────────
                  //
                  // THE SAME ARGUMENT THE BRIEF WON, one layer along. A run's set is COLLECTED from
                  // the documents it attached, which means it was derived from a tree — and after a
                  // compaction the agent can no longer see that tree, nor remember that it collected.
                  // The steps survive, the reasoning does not, and the set is reasoning.
                  //
                  // WHAT NAMED EACH ONE RIDES IT. A concept the work collected and one the agent
                  // took up by hand are different facts about the same run: the first says what the
                  // material is, the second says what the agent decided the material was missing.
                  // Printing them identically would hide the only judgment in the whole layer.
                  return `\n\nrun ${r.owner.replace(/^run:/, "")} (${r.source || "no source"}): ${r.done}/${r.total} done${said}${cut}${why}${relevantTail(r.source)}\n${render(r.items)}`;
                })
                .join("")
            : (() => {
                const run = getRun ? getRun() : null;
                return run && run.items && run.items.length
                  ? `\n\nrun ${run.id} (${run.source}): ${run.items.filter((i) => i.state === "done").length}/${run.items.length} done\n${render(normalize(run.items))}`
                  : "";
              })();
          const board = String(getBoard() || "");
          const boardTail = board ? `\n\nwhiteboard:\n${board}` : "";
          if (!list.length) {
            return { content: [{ type: "text", text: `worklist: empty — nothing recorded for this session.${runTail}${boardTail}` }] };
          }
          const done = list.filter((i) => i.state === "done").length;
          return {
            content: [{ type: "text", text: `worklist: ${done}/${list.length} done\n${render(list)}${runTail}${boardTail}` }],
          };
        },
        // same reasoning as set: a reader the model has to hunt for is a reader it
        // will not reach for in the one moment it matters — straight after a compaction.
        { alwaysLoad: true }
      ),
      tool(
        TOOL_BOARD,
        "Your whiteboard — the freeform markdown surface beside the worklist, for the CONVERSATION'S " +
          "working state: drafts being refined, values under discussion, open threads — the things " +
          "that otherwise float up the chat and have to be re-said. Send the WHOLE board each time; " +
          "it replaces what was there. Send nothing to wipe it. It survives compaction — `get` " +
          "returns it with the list — which is the whole reason it exists. IT IS YOURS, NOT HIS: it " +
          "renders beside the chat and he can wipe it, but he does not read it (his words: \"I don't " +
          "look at the whiteboard, it's never for me — I have access, but it's not something I use, " +
          "something you use\"). So nothing you want him to SEE goes here: that is your reply, a " +
          "document he opens, or a board card. Worklist items are tasks; this is prose. Long " +
          "artifacts belong in files, not here.",
        {
          markdown: z
            .string()
            .optional()
            .describe("the whole board, as markdown — replaces what was there; omit (or empty) to wipe"),
        },
        async ({ markdown }) => {
          const text = String(markdown || "");
          if (onBoard) onBoard(text);
          return {
            content: [{
              type: "text",
              text: text ? `whiteboard: ${text.length} chars held` : "whiteboard: wiped",
            }],
          };
        },
        { alwaysLoad: true }
      ),
  ];
}

function serverFor(...wiring) {
  const { createSdkMcpServer } = require("@anthropic-ai/claude-agent-sdk");
  return createSdkMcpServer({ name: SERVER, version: "1.0.0", tools: toolsFor(...wiring) });
}

// `lastClosed` / `lastClosedBySource` are the board's read half (RFC-067 §4) — definitions.cjs
// joins them to an agent's chore lines. `stampClosed` is exported for the test, which has to be
// able to put an OLD close on the record without a time machine; nothing else should call it, the
// close in writeRun is the only writer.
module.exports = { costBaseOf, costOf, DEFAULT_LIST, DEFAULT_LIST_ID, compactionBlock, KINDS, kindOf, PREFIXES, OWN_PREFIXES, attach, HOW, removeAttachment, attachmentsOf, ATTACH_KINDS, serverFor, toolsFor, milestoneRefusal, normalize, DIR, STAMPS, read, write, readBoard, writeBoard, all, newRunId, runOwner, openRunFor, openRunsFor, liveRunsFor, ambientRunFields, runToActOn, recoveredNote, writeRun, allDone, pruneRuns, misspelledLane, laneRuns, stripRuns, registeredLanes, deleteRun, runIdForLane, markBroughtIn, markLaneRepo, markStatus, markTruncated, abandonmentOf, markMuted, mutedOf, markNudged, lineFor, LINE_PERCENTILE, stampClosed, closesSince, lastClosed, lastClosedBySource, workSince, lastCloseOf, lastCloseBaseOf, readCloseBases, CLOSE_BASES, placeOf, SERVER, TOOL, TOOL_READ, TOOL_ATTACH, TOOL_BOARD, TOOL_NAME, TOOL_READ_NAME, TOOL_ATTACH_NAME, TOOL_BOARD_NAME, TOOL_STATUS, TOOL_STATUS_NAME, TOOL_ASSIGN, TOOL_ASSIGN_NAME, TOOL_NAMES };
