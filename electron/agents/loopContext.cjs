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

const frontMatterOf = (file) => {
  try {
    const text = fs.readFileSync(file, "utf8");
    const m = /^---\n([\s\S]*?)\n---/.exec(text);
    return m ? m[1] : "";
  } catch {
    return "";
  }
};

// The declaration: `loopContext: domain` (or `loopContext: domain, <other types>`), read off the
// skill's or job's own document — the config lives where the procedure lives.
const loopContextKey = (fm) => {
  const m = /^loopContext:\s*(.+)$/m.exec(fm);
  if (!m) return null;
  const types = m[1].split(",").map((s) => s.trim()).filter(Boolean);
  return types.length ? types : null;
};

function skillFile(name) {
  // Every configured skill source, not a hardcoded vendor path — resolved() knows them all.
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

// source "skill:x" | "job:y" → the declared loop-context types, or null.
function configFor(source) {
  const [kind, ...rest] = String(source || "").split(":");
  const name = rest.join(":").trim();
  if (!name) return null;
  const file = kind === "skill" ? skillFile(name) : kind === "job" ? jobFile(name) : null;
  if (!file) return null;
  return loopContextKey(frontMatterOf(file));
}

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
    if (ctx.containers && ctx.containers.length) {
      lines.push(`Known containers (${ctx.known.containers}):`);
      for (const c of ctx.containers) lines.push(`- ${c.name} — ${c.functionality || ""} (${c.interactive} interactive)`);
    }
    if (ctx.affordances && ctx.affordances.length) {
      lines.push(`Known affordances (${ctx.known.selectors}):`);
      for (const a of ctx.affordances) lines.push(`- ${a.name} [${a.type}] in ${a.in} — ${a.does || ""}`);
    }
    if (!(ctx.containers || []).length && !(ctx.affordances || []).length)
      lines.push("Nothing remembered for this domain yet — Automation.identify learns it in one sweep.");
  }
  lines.push(`</loop-context>`);
  return lines.join("\n");
}

// ---- the standing cache the hot path reads ----------------------------------------------------

const _cache = new Map(); // sessionKey → { at, block, refreshing }

function current(sessionKey, { session, deps } = {}) {
  const d = {
    openRunsFor: (deps && deps.openRunsFor) || worklist.openRunsFor,
    configFor: (deps && deps.configFor) || configFor,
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

  return entry.block;
}

const _reset = () => _cache.clear();

module.exports = { current, configFor, renderBlock, loopContextKey, _reset };
