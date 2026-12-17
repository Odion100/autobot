// IPC face of the agent session substrate — what the preload's window.systemview.agent
// talks to. Same division as the terminal host: sessions belong to the substrate and
// outlive any view; this layer routes event channels per (webContents, session) and
// cleans up when a view lets go. cwd resolution is the host's job — the browser side
// never learns a project's absolute root.
const { ipcMain, dialog, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const sessions = require("./sessions.cjs");
const definitions = require("./definitions.cjs");
const ledger = require("./ledger.cjs");
const hooks = require("./hooks.cjs");
const contextStore = require("./context.cjs");
const docs = require("./docs.cjs");

const PROJECTS = path.join(os.homedir(), ".autobot", "projects.json");
function resolveCwd(projectCode, cwd) {
  if (cwd) return cwd;
  // "browser" = conversations for the browser as a USER, not tied to any codebase
  // (Odion's distinction) — they live in the browser's own home directory.
  if (projectCode === "browser") {
    const home = path.join(os.homedir(), ".autobot", "home");
    fs.mkdirSync(home, { recursive: true });
    return home;
  }
  try {
    const map = JSON.parse(fs.readFileSync(PROJECTS, "utf8"));
    if (map[projectCode] && fs.existsSync(map[projectCode])) return map[projectCode];
  } catch {}
  // AN UNKNOWN PROJECT IS A REFUSAL, NEVER A GUESS — the home fallback ran a :::cmd block's bundle
  // rebuild in ~ when the block named a project that wasn't registered: "run in that project's
  // root" silently became "run in your home folder". Refusing surfaces as the block's own
  // "didn't run" face, which is the honest answer; home is only ever deliberate ("browser" above).
  throw new Error(`no project "${projectCode}" is registered — nowhere to run this`);
}

// key -> Map<webContents, unsubscribe>
const wired = new Map();

function wire(key, wc) {
  let byWc = wired.get(key);
  if (!byWc) wired.set(key, (byWc = new Map()));
  if (byWc.has(wc)) return;
  const off = sessions.subscribe(key, (event) => {
    if (!wc.isDestroyed()) wc.send(`agent:event:${key}`, event);
  });
  byWc.set(wc, off);
  wc.once("destroyed", () => unwire(key, wc));
}

function unwire(key, wc) {
  const byWc = wired.get(key);
  const off = byWc?.get(wc);
  if (off) { off(); byWc.delete(wc); }
}

function register(surfaceOf) {
  ipcMain.handle("agent:open", async (e, opts = {}) => {
    const s = await sessions.open({ ...opts, cwd: resolveCwd(opts.projectCode, opts.cwd) });
    wire(s.key, e.sender);
    // an agent can be used by more than one surface over its life, so this is a
    // SET that grows, not a field that gets overwritten by whoever asked last
    try { sessions.noteUsedBy(s.key, surfaceOf?.(e.sender)); } catch {}
    return { key: s.key, history: sessions.history(s.key) };
  });
  ipcMain.on("agent:send", (_e, key, text, images) => { try { sessions.send(key, text, images); } catch {} });
  ipcMain.handle("agent:permission", (_e, key, id, allow, message) =>
    sessions.answerPermission(key, id, allow, message));
  ipcMain.handle("agent:interrupt", (_e, key) => sessions.interrupt(key));
  // the whiteboard is a shared surface: the user's wipe is as real as the agent's
  ipcMain.handle("agent:whiteboard-wipe", (_e, key) => sessions.wipeWhiteboard(key));
  // standing lanes: run files by project, and the user's confirmed delete of one
  ipcMain.handle("agent:lane-runs", (_e, key) => sessions.laneRuns(key));
  ipcMain.handle("agent:strip-runs", (_e, key) => sessions.stripRuns(key));
  ipcMain.handle("agent:lane-run-delete", (_e, key, id) => sessions.deleteLaneRun(key, id));
  // MUTING A LIST IS HIS PRESS AND REACHES THE HARNESS ONLY THROUGH HERE — no MCP verb exists for
  // it, because the nudge is aimed at the agent and an agent that can silence its own chase has
  // defeated it.
  ipcMain.handle("agent:run-mute", (_e, key, id, muted) => sessions.muteRun(key, id, muted));
  // model switching — setModel is a request; truth arrives on the next re-init
  ipcMain.handle("agent:models", (_e, key) => sessions.models(key));
  ipcMain.handle("agent:setModel", (_e, key, model) => sessions.setModel(key, model));
  ipcMain.handle("agent:thinking", (_e, key) => sessions.thinkingOf(key));
  ipcMain.handle("agent:setThinking", (_e, key, t) => sessions.setThinking(key, t));
  // AUTO-COMPACTION — the release valve. Stop a running countdown (refused on the hard ceiling);
  // read the live pending state + settings for a view attaching mid-countdown; tune the settings.
  ipcMain.handle("agent:compaction-stop", (_e, key, by) => sessions.stopCompaction(key, by || "you"));
  ipcMain.handle("agent:compaction-state", (_e, key) => sessions.compactionState(key));
  ipcMain.handle("agent:compaction-settings", (_e, key, patch) =>
    patch ? sessions.writeCompactionSettings(patch) : { ok: true, settings: sessions.compactionSettings() });
  ipcMain.handle("agent:history", (_e, key) => sessions.history(key));
  // dispose detaches THIS view — the session keeps thinking (same contract as terminals)
  ipcMain.on("agent:dispose", (e, key) => unwire(key, e.sender));
  ipcMain.handle("agent:kill", (_e, key) => sessions.kill(key));
  // RE-INIT — the only way a running agent picks up an edited presence / system context /
  // agent doc, because the system prompt was taken by the SDK at query time (see
  // sessions.reinit). The substrate replaces the session object, so every view that was
  // wired to the old one has to be re-pointed at the new one or the window goes deaf while
  // the agent carries on talking — the panel would look dead and be fine.
  ipcMain.handle("agent:refresh", async (e, key) => {
    const viewers = [...(wired.get(key)?.keys() || [])];
    for (const wc of viewers) unwire(key, wc);
    const s = await sessions.reinit(key);
    for (const wc of viewers) if (!wc.isDestroyed()) wire(s.key, wc);
    wire(s.key, e.sender);
    // ONLY NOW. The receipt is emitted after the views are back on the new session — emitting it
    // inside reinit() put it in history while the subscriber set was empty on purpose, so the one
    // panel that needed to show it was the one panel that could not hear it.
    sessions.announceReinit(s.key);
    return { key: s.key, history: sessions.history(s.key) };
  });
  ipcMain.handle("agent:list", () => sessions.list());
  // conversations already on disk for a project's directory (claude CLI transcripts) —
  // pick one and open({resume: sessionId}) continues it here; the transfer click
  ipcMain.handle("agent:transcripts", (_e, projectCode) =>
    sessions.transcriptsFor(resolveCwd(projectCode, null), projectCode));
  // dismissal is a LIST decision — the transcript on disk stays untouched
  ipcMain.handle("agent:dismiss", (_e, projectCode, sessionId) =>
    sessions.dismissTranscript(projectCode, sessionId));
  // one conversation's own messages, newest last — so a resumed panel opens with
  // the conversation on screen (the substrate also seeds these into initialEvents)
  ipcMain.handle("agent:transcript", (_e, projectCode, sessionId, opts) =>
    sessions.transcriptMessages(resolveCwd(projectCode, null), sessionId, opts));
  // sticky sessions from previous shell runs, resumable by open()ing the same key
  ipcMain.handle("agent:resumable", () => {
    try {
      // through the substrate, never by path — the run store's name changed in
      // RFC-003 and a second reader is a second place to forget
      const store = sessions.loadSessionStore();
      const liveKeys = new Set(sessions.list().map((s) => s.key));
      return Object.entries(store)
        .filter(([key]) => !liveKeys.has(key))
        .map(([key, v]) => ({ key, ...v }));
    } catch { return []; }
  });
  // AGENT DEFINITIONS (RFC-003) — the shell owns them, so every app and page sees
  // the same agents. Deliberately separate verbs from the session ones: defining
  // an agent and running one are different acts, and collapsing them is how you
  // end up unable to edit a definition without disturbing a conversation.
  // SIGNING IN, FROM HERE INSTEAD OF FROM AN EDITOR. His ask 2026-12-17: when credentials expire he
  // goes back to VS Code to run /login, because there is no `claude` on PATH — the Agent SDK spawns
  // its own BUNDLED binary, so the login verb lives in a file nothing on the shell surface pointed
  // at. The setup page's "sign in" only ever READ ~/.claude.json; nothing there could sign anybody
  // in, which is why it read as broken.
  //
  // `setup-token` takes no arguments and is purely interactive — it prints a URL, waits for the code
  // pasted back. So it is given a real PTY through the terminal module rather than spawned headless,
  // where it would hang with its prompt invisible.
  const sdkClaude = () => {
    for (const pkg of [
      "@anthropic-ai/claude-agent-sdk-darwin-arm64",
      "@anthropic-ai/claude-agent-sdk-darwin-x64",
      "@anthropic-ai/claude-agent-sdk-linux-x64",
      "@anthropic-ai/claude-agent-sdk-linux-arm64",
    ]) {
      const p = path.join(__dirname, "..", "..", "node_modules", pkg, "claude");
      if (fs.existsSync(p)) return p;
    }
    return null;
  };
  ipcMain.handle("agent:auth", () => {
    const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch { return {}; } };
    const claude = read(path.join(os.homedir(), ".claude.json"));
    const auth = read(path.join(os.homedir(), ".autobot", "agent-auth.json"));
    const bin = sdkClaude();
    return {
      signedIn: !!claude.oauthAccount,
      email: (claude.oauthAccount && claude.oauthAccount.emailAddress) || null,
      hasApiKey: !!auth.ANTHROPIC_API_KEY,
      // WHETHER SIGNING IN IS EVEN POSSIBLE, said out loud. Without the bundled binary there is no
      // login verb at all, and a button that cannot work must not render as one.
      canSignIn: !!bin,
    };
  });
  // IT HANDS BACK THE ADDRESS AND THE COMMAND — it does NOT open the session itself. `term:open`
  // wires its output to WHOEVER CALLED IT, so a handler that opened the terminal here would start
  // setup-token with nothing attached to its output: the prompt would be running and invisible,
  // which is the same failure as the button that did nothing. The surface that will DISPLAY it
  // opens it, and this stays the one place that knows where the binary is.
  //
  // Its OWN session id, never a shell somebody is working in — this writes credentials, and sharing
  // one would put a token prompt under their cursor.
  ipcMain.handle("agent:sign-in", () => {
    const bin = sdkClaude();
    if (!bin) return { ok: false, error: "no bundled claude binary — cannot sign in from here" };
    return {
      ok: true,
      projectCode: "autobot",
      sessionId: "sign-in",
      cwd: os.homedir(),
      command: `${JSON.stringify(bin)} setup-token`,
    };
  });
  ipcMain.handle("agent:defs", () => definitions.list());
  // RFC-013 — one agent's subscriptions, RESOLVED for display: title, size, spent count, and
  // whether the target still exists. Reads two small files per call — fetched on open and on
  // defs:changed, never polled.
  ipcMain.handle("agent:subs", (_e, id) => {
    const rows = definitions.subscriptionsOf(id);
    const rec = definitions.get(id);
    const allowed = ["system", rec && rec.projectCode ? `project:${rec.projectCode}` : null, `agent:${id}`].filter(Boolean);
    let st = {};
    try { st = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "context", "subscriptions-state.json"), "utf8")) || {}; } catch {}
    return rows.map((r) => {
      let t = null;
      try { t = contextStore.resolveWhat(r.what, allowed); } catch {}
      return {
        ...r,
        title: t && t.title ? t.title : null,
        chars: t && t.body ? t.body.length : 0,
        body: t && t.body ? t.body : "",
        broken: !t || !!t.denied,
        spent: st[`${id}|${r.what}`] || 0,
      };
    });
  });
  // THE WINDOW NEVER NEEDS A REFRESH (his rule, said with heat): the defs dir is watched, and
  // every window hears about a change — a subscribe, a def save, a new agent — the moment the
  // disk moves. Debounced; the payload is a ping, the window re-reads the truth itself.
  try {
    let defsT = null;
    fs.watch(definitions.DIR, () => {
      clearTimeout(defsT);
      defsT = setTimeout(() => {
        for (const w of BrowserWindow.getAllWindows()) {
          try { if (!w.isDestroyed()) w.webContents.send("defs:changed"); } catch {}
        }
      }, 150);
    });
  } catch {}
  ipcMain.handle("agent:def", (_e, id) => definitions.get(id));
  ipcMain.handle("agent:def-save", (_e, rec) => definitions.save(rec));
  ipcMain.handle("agent:def-remove", (_e, id) => {
    // DELETE MEANS GONE — def + its context (in definitions.remove) + its sessions (here, where
    // both modules are in scope without a circular require).
    const ok = definitions.remove(id);
    try { sessions.purgeAgent(id); } catch {}
    return ok;
  });
  // THE DOCS FEEDING AN AGENT (RFC-055 "one window"): def prompt + the CLAUDE.md
  // stack at its cwd, listed with content, written back by key (never by path).
  ipcMain.handle("agent:docs", (_e, id) => definitions.docs(id));
  ipcMain.handle("agent:doc-save", (_e, id, key, text) => definitions.saveDoc(id, key, text));
  // skills are docs that load ON DEMAND — shared files (user / project), editable like the rest
  ipcMain.handle("agent:skills", (_e, id) => definitions.skills(id));
  // TOOLS — the SELECTABLE universe for def.tools (the SDK's real set minus the harness tools that
  // ride regardless). Lives on sessions, not definitions, because the ground truth is the capability
  // list a real session reported — and definitions must not require sessions (the cycle runs the
  // other way).
  ipcMain.handle("agent:tools", (_e, id) => sessions.tools(id));
  // WHERE SKILLS COME FROM — exposed in its own right, because a source that resolved to NOTHING
  // cannot be inferred from the skills list. "no skills here" and "this folder is not there" are
  // different facts, and the shipped source is absent between CLI versions by construction.
  ipcMain.handle("agent:skill-sources", (_e, id) => definitions.skillSources(id));
  ipcMain.handle("agent:skill-save", (_e, id, name, where, text) => definitions.saveSkill(id, name, where, text));
  // CREATE and REMOVE are separate verbs from save, deliberately: save refuses a name it does not
  // know, create refuses one it does. Without these two the system could list and edit skills but
  // never make one, so every skill entered through a dotfolder by hand and nothing could see it.
  ipcMain.handle("agent:skill-create", (_e, id, name, where, text) => definitions.createSkill(id, name, where, text));
  ipcMain.handle("agent:skill-remove", (_e, id, name, where) => definitions.removeSkill(id, name, where));
  // THE TEMPLATE SHELF AND THE SPAWN (expert-agents, 2026-11-23) — same symmetry as the pair
  // above: create refuses a known id, save edits a known one, and the spawn makes a DEF only.
  ipcMain.handle("agent:template-list", () => definitions.templates());
  ipcMain.handle("agent:template-get", (_e, name) => definitions.getTemplate(name));
  ipcMain.handle("agent:template-save", (_e, name, body) => definitions.saveTemplate(name, body));
  ipcMain.handle("agent:template-create", (_e, name, fromAgentId) => definitions.createTemplate(name, fromAgentId));
  ipcMain.handle("agent:template-remove", (_e, name) => definitions.removeTemplate(name));
  ipcMain.handle("agent:create", (_e, input) => definitions.createAgent(input));
  // PAGE-LEVEL HELP — for the humans designing agents, scoped to no agent (so NOT agent:docs).
  // Lives by the agent list; the defining-agents template/walkthrough is the first one.
  ipcMain.handle("agent:help", () => definitions.help());
  ipcMain.handle("agent:help-save", (_e, key, text) => definitions.saveHelp(key, text));
  // per-agent run summary from the store — runs, last activity, last-known real
  // capabilities — so the profile can tell a dead test agent from a working one.
  // CONTEXT HOOKS — files in ~/.autobot/hooks, listed and edited from the window like docs and
  // skills. `events` is the PICKER's source: the vocabulary the sessions substrate actually emits,
  // so a hook can only ever be attached to a moment that really happens.
  ipcMain.handle("agent:hooks", () => ({ hooks: hooks.list(), events: sessions.EVENTS, ambient: hooks.AMBIENT }));
  // A SAVE FROM THE WINDOW IS THE OPERATOR'S ACT, so it is stamped "user" and the record's own
  // author field is ignored — the same rule the MCP tools follow from the other side: who wrote
  // this is never taken from what the caller sent. It also means that when the operator edits a
  // hook an agent proposed, they take it over: the agent can no longer overwrite it, which is the
  // right way round.
  ipcMain.handle("agent:hook-save", (_e, rec) => {
    try { return { hook: hooks.save({ ...(rec || {}), author: "user" }) }; }
    catch (err) { return { error: String(err?.message || err) }; }
  });
  ipcMain.handle("agent:hook-remove", (_e, name) => hooks.remove(name));

  // THE CHORE BOARD, READ (RFC-067 §4). `boardFor` has existed with one caller — the agent's own
  // `chores` verb — and definitions.cjs says so in a comment: *"NOT CALLED FROM ANYWHERE HERE. The
  // surface and the session-start injection are the owner's to wire."* This is the surface half.
  //
  // READ-ONLY ON PURPOSE, and it is the whole design: done/not-done is a QUERY over closed run
  // records, never a stored tick. There is no write verb here to add, because there is nothing to
  // write — the LINES are saved with the definition like every other field.
  ipcMain.handle("agent:board", (_e, agentId) => {
    try {
      const rec = agentId ? definitions.resolve(agentId) : null;
      if (!rec) return { rows: [], error: "no such agent" };
      return { rows: definitions.boardFor(rec.id), periods: definitions.PERIODS };
    } catch (err) {
      return { rows: [], error: String(err?.message || err) };
    }
  });

  // STATISTICS — the half of the context system that says what gets USED, not just what exists.
  // Two measurements that must not share a table: RETRIEVAL (notes — is this earning its place?)
  // and WEIGHT (the always-loaded layers — never retrieved, so size is the whole story).
  ipcMain.handle("agent:context-stats", (_e, agentId) => {
    const rec = agentId ? definitions.resolve(agentId) : null;
    const scopes = ["system"];
    if (rec && rec.projectCode) scopes.push(`project:${rec.projectCode}`);
    if (rec) scopes.push(`agent:${rec.id}`);
    return {
      store: contextStore.stats(scopes),
      weight: sessions.weights(rec ? rec.id : null, rec ? rec.cwd : null),
    };
  });

  // RFC-058 §8 — THE CORPORA SURFACE. His index, on his screen: what is embedded, how it was cut,
  // and the buttons that change it. The agent tools and these handlers call the SAME functions in
  // docs.cjs — one implementation, two doors — so a dry run he reads is the dry run an agent gets.
  //
  // The reason this exists at all: chunking is invisible, which is exactly why RAG rots. A pipeline
  // whose cuts nobody has ever looked at is a pipeline nobody can correct.
  ipcMain.handle("agent:docs-list", () => {
    try { return { corpora: docs.listCorpora() }; } catch (e) { return { error: String(e.message || e) }; }
  });
  ipcMain.handle("agent:docs-plan", (_e, name, opts) => {
    try { return { plan: docs.plan(name, opts || {}) }; } catch (e) { return { error: String(e.message || e) }; }
  });
  // The same door `docs()` gives an agent. One box on the surface, two answers underneath — which
  // one it reaches is whichever scope is open, exactly as it is for an agent.
  // A PATH IS PICKED, NOT TYPED. This is a desktop app; making him type a root and then a glob
  // pattern made him the editor of a config file. A typo in a glob matches nothing and the corpus
  // is simply empty — silent, and indistinguishable from "there was nothing there".
  ipcMain.handle("agent:pick-path", async (_e, kind) => {
    const r = await dialog.showOpenDialog({
      properties: kind === "file" ? ["openFile"] : ["openDirectory"],
      ...(kind === "file" ? { filters: [{ name: "Markdown", extensions: ["md", "markdown"] }] } : {}),
      message: kind === "file" ? "Pick a document to embed" : "Pick a folder to embed",
    });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    return { path: r.filePaths[0] };
  });

  // WHAT THE PATTERN ACTUALLY MATCHED, before anything is saved. The same `filesOf` the indexer
  // uses, so the list he ticks through is the list that gets embedded.
  ipcMain.handle("agent:docs-preview", (_e, spec) => {
    try {
      return { files: docs.filesOf({ root: spec.root, glob: spec.glob || "**/*.md", exclude: spec.exclude || [] }) };
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });

  ipcMain.handle("agent:docs-search", async (_e, opts) => {
    try { return await docs.search(opts || {}); } catch (e) { return { error: String(e.message || e) }; }
  });
  ipcMain.handle("agent:docs-index", async (_e, name) => {
    try { return { result: await docs.index(name) }; } catch (e) { return { error: String(e.message || e) }; }
  });
  ipcMain.handle("agent:docs-drop", async (_e, name) => {
    try { return await docs.drop(name); } catch (e) { return { error: String(e.message || e) }; }
  });
  // The config is a file he owns; this writes it for him rather than making him find the JSON.
  ipcMain.handle("agent:docs-save-corpus", (_e, rec) => {
    try {
      const all = docs.corpora().filter((c) => c.name !== rec.name);
      if (rec.remove) {
        docs.saveCorpora(all);
        return { corpora: docs.listCorpora(), removed: rec.name };
      }
      // THE AUDIENCE SURVIVES A SAVE. This handler rebuilds the record field by field, so any key
      // it does not name is DELETED by an edit — and `agents` is the one that decides whose
      // unscoped search reads this corpus. Carried from the form when the form sends it, and
      // from the existing record when it does not, so editing a glob can never silently
      // re-publish a corpus to everyone.
      const was = docs.corpora().find((c) => c.name === rec.name) || {};
      const audience = rec.agents !== undefined ? rec.agents : was.agents;
      // THE TREATMENT SURVIVES A SAVE the same way the audience does — carried from the form when
      // the form sends it, from the existing record when it does not. An empty string from the
      // form CLEARS it: the spread below drops the key, which is how he takes a statement back.
      const treatment = rec.treatment !== undefined ? rec.treatment : was.treatment;
      // A REGISTRY CORPUS STAYS REGISTRY-FED (RFC-078 §2.6 — one fact, no second copy). The feed
      // is not the form's to rewrite: rebuilding a machine-fed record with the form's root/glob
      // would turn it into a broken glob corpus on any save of its treatment or audience.
      docs.saveCorpora(all.concat([{
        name: rec.name,
        kind: rec.kind === "working" ? "working" : "permanent",
        ...(was.registry
          ? { registry: was.registry }
          : {
              root: rec.root,
              glob: rec.glob || "**/*.md",
              ...(Array.isArray(rec.exclude) && rec.exclude.length ? { exclude: rec.exclude } : {}),
            }),
        ...(audience !== undefined ? { agents: audience } : {}),
        ...(typeof treatment === "string" && treatment.trim() ? { treatment: treatment.trim() } : {}),
      }]));
      return { corpora: docs.listCorpora() };
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });

  // RFC-057 — the call ledger, global by default with an agent/project filter. Deliberately NOT
  // folded into agent:context-stats: one answers "is this note earning its place", the other "is
  // this tool being used, and properly" — same dialect, different ledgers, and merging them would
  // make a surface that can only ever be read one way.
  ipcMain.handle("agent:call-stats", (_e, opts) => ledger.stats(opts || {}));

  ipcMain.handle("agent:runs", () => sessions.agentRuns());
  // save-as-agent: capture a definition from a run that already works, rather
  // than asking him to fill a blank form (RFC-003 §4)
  ipcMain.handle("agent:def-from-session", (_e, key, extra) => {
    const s = sessions.list().find((x) => x.key === key);
    if (!s) return { error: `no live session: ${key}` };
    return definitions.fromSession(s, extra || {});
  });

  // the projects the shell can host an agent for (same map that resolves cwd)
  ipcMain.handle("agent:projects", () => {
    try { return Object.keys(JSON.parse(fs.readFileSync(PROJECTS, "utf8"))); } catch { return []; }
  });
}

// EXPORTED so the summon transport resolves cwd the same way this host does. A second copy of
// "where does this agent run" is exactly the shape that drifts: the refusal for an unknown project
// is the load-bearing part (home was silently substituted once), and it must not exist twice.
module.exports = { register, resolveCwd };
