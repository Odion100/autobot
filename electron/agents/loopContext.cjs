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
// THE AGENT RIDES THROUGH, so a PROJECT-LOCAL skill's `## Loop context` is actually read. Without
// it `runConfig` searched only `~/.claude/skills` and the synced dirs, so a project skill declaring
// the mode looked armed and resolved nothing (measured 2026-12-14, BUApp's `web-from-app`).
const configFor = (source, agent) => runConfig.configFor(source, { agent }).loopContext;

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
  const label = (types || ["domain"]).join(", ");
  // THE MODE ALWAYS SPEAKS — on, or absent, never ambiguous. While a run declares domain context
  // the mode is ON, and this block says so EVEN WITH NO PAGE DATA (off-page, or the engine not
  // answering yet): the agent has to be able to tell the mode is live, not read an empty page as
  // the mode being off. Absence of the WHOLE block is the only "off" (no declaring run holding it
  // open). Odion, 2026-12-06: "the loop should let them know even if there's no information …
  // so they know it's on and know it's off."
  if (!ctx || !ctx.onPage)
    return (
      `<loop-context type="domain" state="on">\n` +
      `Automation mode is ON — your run declares domain context (types: ${label}). No page is ` +
      `attached yet: stage one (§1 of the web-automation skill) and this block fills with the page ` +
      `and its affordances each turn. The mode stays on until your run's final "leave automation" ` +
      `item is checked off.\n` +
      `</loop-context>`
    );
  const lines = [
    `<loop-context type="domain" state="on" url="${ctx.url}" domain="${ctx.domain || ""}">`,
    `You are on ${ctx.url}. This block stands on every turn while your run declares domain context (types: ${label}).`,
  ];
  if (ctx.source === "remembered") {
    // ON THIS PAGE, not the domain's whole memory — the context loop inserts only what the page
    // actually has (domainContext checks each learned record against the live DOM). BUT "on this
    // page" is not a cap: a search-results grid has 100+ listing cards present, and this block
    // STANDS ON EVERY TURN — enumerating them injected 50KB of product titles the first time it
    // was ever switched on (measured 2026-12-06, amazon.com). Standing context must be SMALL and
    // DURABLE: the chrome an agent steers by (nav, search, filters), not the content it reads live.
    // So cap hard, and prefer the durable groups — a chrome container holds many interactive
    // elements; a single listing card holds one or two, so interactive-count DESC floats the nav
    // and filters above the grid. The honest ratio still names how much more is here and in memory.
    const MAX_CONTAINERS = 6;
    const MAX_AFFORDANCES = 12;
    // A single learned record can carry a huge concatenated label (Amazon's "All Departments"
    // menu inlines its whole list — ~900 chars in ONE affordance). Standing context clips every
    // entry so no one line can blow the budget; the agent reads the full thing live when it acts.
    const clip = (s, n = 64) => {
      const t = String(s || "").replace(/\s+/g, " ").trim();
      return t.length > n ? t.slice(0, n - 1) + "…" : t;
    };
    if (ctx.containers && ctx.containers.length) {
      const sorted = [...ctx.containers].sort((a, b) => (b.interactive || 0) - (a.interactive || 0));
      const show = sorted.slice(0, MAX_CONTAINERS);
      lines.push(`Containers on this page (${ctx.containers.length} here, ${ctx.known.containers} known to the domain — the ${show.length} with the most to act on):`);
      for (const c of show) lines.push(`- ${clip(c.name)} (${c.interactive} interactive)`);
      if (ctx.containers.length > show.length)
        lines.push(`- …and ${ctx.containers.length - show.length} more content groups here (read them live with Automation.read when you need one).`);
    }
    if (ctx.affordances && ctx.affordances.length) {
      const show = ctx.affordances.slice(0, MAX_AFFORDANCES);
      lines.push(`Affordances on this page (${ctx.affordances.length} here, ${ctx.known.selectors} known to the domain — first ${show.length}):`);
      for (const a of show) {
        // elementFunctionality is stored as "<type> — <text>"; the type is already in [brackets],
        // so strip the redundant prefix rather than print "[clickable] — clickable — …".
        const does = clip(String(a.does || "").replace(new RegExp(`^${a.type}\\s*—\\s*`), ""), 48);
        lines.push(`- ${clip(a.name)} [${a.type}]${does ? ` — ${does}` : ""}`);
      }
      if (ctx.affordances.length > show.length)
        lines.push(`- …and ${ctx.affordances.length - show.length} more — resolve one by intent (Automation.click/type with { intent }) rather than from this list.`);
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

// THE PROCEDURE'S OWN STANDING TEXT (his design 2026-12-12: "if you're in a planning skill, it
// could always remind you — you're in planning mode, you do this and that"). A skill/job whose
// document carries a `## Loop context` section rides that text on every turn its run is open —
// the section EXISTING is the declaration, read through the same runConfig reader as everything
// else here. Synchronous like the objective reminder: one small file read per open run, no cache
// to go stale, gone the moment the run closes.
function skillNotes(runs, cfgFor) {
  const out = [];
  for (const r of runs || []) {
    let cfg = null;
    try { cfg = cfgFor(r.source); } catch { cfg = null; }
    if (cfg && cfg.loopNote)
      out.push(`<loop-context type="skill" source="${r.source}">\n${cfg.loopNote}\n</loop-context>`);
  }
  return out.join("\n");
}

function current(sessionKey, { session, deps } = {}) {
  const d = {
    openRunsFor: (deps && deps.openRunsFor) || worklist.openRunsFor,
    configFor: (deps && deps.configFor) || configFor,
    remindConfigFor: (deps && deps.remindConfigFor) || ((src, agent) => runConfig.configFor(src, { agent })),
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
        const agent = require("./worklist.cjs").placeOf(session || sessionKey);
        let types = null;
        for (const r of runs) {
          types = d.configFor(r.source, agent);
          if (types) break;
        }
        if (types) {
          // The mode is ON the moment a run declares it. A fetch failure (engine down, off-page)
          // costs the PAGE DATA, not the mode signal — renderBlock still announces the mode so the
          // agent never reads a quiet engine as "mode off". Only no declaring run leaves block "".
          let ctx = null;
          try { ctx = await d.fetch(); } catch { ctx = null; }
          block = renderBlock(ctx, types);
        }
      } catch {
        block = ""; // no declaring run resolvable — the mode is genuinely off
      }
      _cache.set(sessionKey, { at: Date.now(), block, refreshing: false });
    })();
  }

  // The reminder and the procedure's standing text are live state, never cached — one worklist
  // read plus one small file read per open run, synchronous.
  let reminder = "";
  let notes = "";
  try {
    const runs = d.openRunsFor(session || sessionKey);
    reminder = objectiveReminder(runs, (src) => d.remindConfigFor(src, require("./worklist.cjs").placeOf(session || sessionKey)));
    notes = skillNotes(runs, d.remindConfigFor);
  } catch {}

  return [entry.block, notes, reminder].filter(Boolean).join("\n");
}

const _reset = () => _cache.clear();

module.exports = { current, configFor, renderBlock, objectiveReminder, skillNotes, loopContextKey, _reset };
