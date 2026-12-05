// RFC-084 slice 9 — LOOP CONTEXT: standing context in the loop, present on every turn the way
// presence is, not a message pushed in and awaited. DOMAIN CONTEXT is the first type: where the
// automated browser is and what that domain affords, composed by the Automation module — the
// engine owns the content, this file owns only the standing delivery.
//
// WHAT CONTROLS IT IS THE SKILL/JOB BEING RUN, not a global: a session carries the block only
// while it holds an open run whose skill or job declares `loopContext:` in its front matter.
// The declaration is a property of the procedure, so a long automation skill carries its page
// context and a chat session carries nothing.
//
// THE HOT PATH IS SYNCHRONOUS AND CACHED. sendContent composes every user turn; it must never
// wait on a browser. current() answers from a cache and schedules the refresh — the block is
// eventually consistent (a page reached this turn rides the next), which is what "standing"
// means: it describes where the run IS, not what this instant's keystroke did.
const fs = require("fs");
const os = require("os");
const path = require("path");

const worklist = require("./worklist.cjs");

const TTL_MS = 15_000; // how long a composed block stands before a refresh is owed
const FETCH_TIMEOUT_MS = 1_500;
const AUTOMATION_URL =
  process.env.AUTOBOT_AUTOMATION_SERVICE || "http://localhost:6100/autobot/api";

// ---- which skill/job a session is running, and what it declared ------------------------------
// One reader for the whole settings category — runConfig.cjs — so loop context, the nudge
// cadence and the reminders cannot drift apart on what a source's front matter says.
const runConfig = require("./runConfig.cjs");

const loopContextKey = (fm) => {
  const m = /^loopContext:\s*(.+)$/m.exec(fm);
  if (!m) return null;
  const types = m[1].split(",").map((s) => s.trim()).filter(Boolean);
  return types.length ? types : null;
};

// source "skill:x" | "job:y" → the declared loop-context types, or null.
const configFor = (source) => runConfig.configFor(source).loopContext;

// ---- fetching domain context from the Automation service -------------------------------------

let _client = null;
async function fetchDomainContext() {
  const timeout = new Promise((_, rej) =>
    setTimeout(() => rej(new Error("automation service timed out")), FETCH_TIMEOUT_MS)
  );
  const get = (async () => {
    if (!_client) {
      const { Client } = await import("systemlynx");
      _client = await Client.loadService(AUTOMATION_URL);
    }
    return await _client.Automation.domainContext({});
  })();
  return await Promise.race([get, timeout]);
}

// ---- the block ---------------------------------------------------------------------------------

function renderBlock(ctx, types) {
  if (!ctx || !ctx.onPage) return "";
  const lines = [
    `<loop-context type="domain" url="${ctx.url}" domain="${ctx.domain || ""}">`,
    `You are on ${ctx.url}. This block stands on every turn while your run declares domain context (types: ${types.join(", ")}).`,
  ];
  if (ctx.source === "remembered") {
    // ON THIS PAGE, not the domain's whole memory — the context loop inserts only what the page
    // actually has (domainContext checks each learned record against the live DOM). The honest
    // ratio names both: what is here, and how much more the domain knows elsewhere.
    if (ctx.containers && ctx.containers.length) {
      lines.push(`Containers on this page (${ctx.containers.length} of ${ctx.known.containers} the domain knows):`);
      for (const c of ctx.containers) lines.push(`- ${c.name} — ${c.functionality || ""} (${c.interactive} interactive)`);
    }
    if (ctx.affordances && ctx.affordances.length) {
      lines.push(`Affordances on this page (${ctx.affordances.length} of ${ctx.known.selectors} the domain knows):`);
      for (const a of ctx.affordances) lines.push(`- ${a.name} [${a.type}] in ${a.in} — ${a.does || ""}`);
    }
    if (!(ctx.containers || []).length && !(ctx.affordances || []).length)
      lines.push(
        ctx.known.selectors
          ? `This domain has ${ctx.known.selectors} learned element(s), but none of them are on this page — Automation.identify learns what is here.`
          : "Nothing remembered for this domain yet — Automation.identify learns it in one sweep."
      );
  }
  lines.push(`</loop-context>`);
  return lines.join("\n");
}

// ---- the standing cache the hot path reads ----------------------------------------------------

const _cache = new Map(); // sessionKey → { at, block, refreshing }

// RFC-084 slice 10 — THE OBJECTIVE REMINDER: each turn names the objective the run is on, so an
// agent mid-procedure cannot lose its place. Synchronous (one worklist read), and controlled by
// the skill like everything else here: `remindAtObjectives: true` in its front matter.
function objectiveReminder(runs, remindConfigFor) {
  for (const r of runs || []) {
    const cfg = remindConfigFor(r.source);
    if (!cfg || !cfg.remindAtObjectives) continue;
    const items = r.items || [];
    const active = items.find((i) => i.state === "active");
    if (!active) continue;
    const done = items.filter((i) => i.state === "done").length;
    return `<run-objective source="${r.source}" progress="${done}/${items.length}">\nYou are on: ${active.text}\n</run-objective>`;
  }
  return "";
}

function current(sessionKey, { session, deps } = {}) {
  const d = {
    openRunsFor: (deps && deps.openRunsFor) || worklist.openRunsFor,
    configFor: (deps && deps.configFor) || configFor,
    remindConfigFor: (deps && deps.remindConfigFor) || runConfig.configFor,
    fetch: (deps && deps.fetch) || fetchDomainContext,
  };
  const entry = _cache.get(sessionKey) || { at: 0, block: "", refreshing: false };

  if (Date.now() - entry.at > TTL_MS && !entry.refreshing) {
    entry.refreshing = true;
    _cache.set(sessionKey, entry);
    (async () => {
      let block = "";
      try {
        // Only a run that DECLARED it carries it — the skill/job is the unit of control.
        const runs = d.openRunsFor(session || sessionKey) || [];
        let types = null;
        for (const r of runs) {
          types = d.configFor(r.source);
          if (types) break;
        }
        if (types) {
          const ctx = await d.fetch();
          block = renderBlock(ctx, types);
        }
      } catch {
        block = ""; // a down engine is honest absence, never a stale copy shown
      }
      _cache.set(sessionKey, { at: Date.now(), block, refreshing: false });
    })();
  }

  // The reminder is live state, never cached — one worklist read, synchronous.
  let reminder = "";
  try {
    reminder = objectiveReminder(d.openRunsFor(session || sessionKey), d.remindConfigFor);
  } catch {}

  return [entry.block, reminder].filter(Boolean).join("\n");
}

const _reset = () => _cache.clear();

module.exports = { current, configFor, renderBlock, objectiveReminder, loopContextKey, _reset };
