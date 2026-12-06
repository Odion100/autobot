// THE HOSTED AGENT CONTRACT (RFC-046) — `window.systemview.agent`, as one factory.
//
// It lived inline in `svPreload.cjs` until RFC-083's summon overlay needed the SAME object. The
// overlay is a shell-owned page that floats a live `<sv-agent-chat>` over whatever the user is
// browsing, and the component's "am I inside the browser?" gate is specifically
// `typeof window.systemview.agent.open === "function"` (systemview src/utils/hostAgent.js). A
// narrower bridge passes nothing: the chat renders, decides it is not hosted, and says so.
//
// SO THE OVERLAY NEEDS THE WHOLE CONTRACT, NOT A SUBSET — `open` to clear the gate and join the
// conversation, `sessions` because auto-attach matches `projectCode` against a live `sessionId` to
// decide whether to join rather than start. Copying it would have left two surfaces to keep in step
// with one set of ipc channels.
//
// WHAT DOES *NOT* CHANGE: who may have it. In an app tab this object is still filtered through the
// capability gate at the bottom of svPreload — a page gets it only if its manifest declared
// `agents`. The overlay gets it unfiltered because the overlay is OURS, not the user's page, which
// is precisely how RFC-083 buys "summon anywhere" without ever granting an origin a capability it
// did not declare.
module.exports = (ipcRenderer) => (
{
  // RFC-083 §3 — THE VOICE LEASE, ON THE BRIDGE RATHER THAN ON A HOST GLOBAL.
  //
  // SystemView's own window reads Presence off its loaded hub service. Nothing summoned can: an
  // overlay or an injected page holds this bridge and no SystemLynx client. Since the chat already
  // reaches its agent through here and never through host globals, this is the one route that
  // exists everywhere the chat can go — so the broadcast rides it too.
  //
  // `holder()` is a PROMISE here where the hub module's is a direct call, because this one crosses
  // IPC. A consumer that awaits both is correct against either.
  presence: {
    on: (event, cb) => {
      if (event !== "holder" || typeof cb !== "function") return () => {};
      ipcRenderer.send("presence:subscribe");
      const l = (_e, m) => cb(m);
      ipcRenderer.on("autobot:presence-holder", l);
      return () => ipcRenderer.removeListener("autobot:presence-holder", l);
    },
    // Same two shapes the hub module takes, for the same reason: this call crosses IPC and a
    // mismatched shape returns null rather than failing, which reads as "nobody holds the lease".
    holder: (a) => ipcRenderer.invoke("presence:holder", typeof a === "string" ? a : a && a.agentCode),
  },

    // Every live agent session in this shell: { key, projectCode, sessionId, cwd,
    // sdkSessionId, startedAt }. Sessions ride the user's Claude Code login.
    sessions: () => ipcRenderer.invoke("agent:list"),
    // Claude conversations already on disk for this project's directory —
    // [{sessionId, lastActive, sizeBytes, about}]; open({resume: sessionId})
    // continues one of them HERE, same data, nothing copied.
    transcripts: (projectCode) => ipcRenderer.invoke("agent:transcripts", projectCode),
    // one conversation's messages, newest last: [{kind, text, ts}]
    transcript: (projectCode, sessionId, opts) => ipcRenderer.invoke("agent:transcript", projectCode, sessionId, opts),
    killSession: (projectCode, sessionId = "agent") =>
      ipcRenderer.invoke("agent:kill", `${projectCode}:${sessionId}`),
    // RE-INIT a running session in place: same conversation (resumed by sdk session id),
    // freshly composed system prompt. This is how an edit to presence / the system context /
    // an agent's own doc reaches an agent that is already running — nothing else does, because
    // the SDK took the prompt at query time and compaction only rewrites the conversation.
    // Returns { key, history }; the caller re-seeds its feed from history.
    refresh: (key) => ipcRenderer.invoke("agent:refresh", key),

    // AGENT DEFINITIONS (RFC-003). An agent is a configured session:
    //   { id, name, def: <SDK AgentDefinition>, projectCode, cwd, permissionMode }
    // `def` holds the SDK's own fields (prompt, tools, disallowedTools, skills,
    // mcpServers, model, …) so nothing needs translating; placement and gating sit
    // beside it because they are session facts, not agent facts.
    // Run one with open({ agentId }) — anything passed explicitly still wins.
    defs: () => ipcRenderer.invoke("agent:defs"),
    // RFC-013 — one agent's subscriptions, resolved for display; and the no-refresh channel.
    subsOf: (id) => ipcRenderer.invoke("agent:subs", id),
    onDefsChanged: (cb) => {
      const l = () => { try { cb(); } catch {} };
      ipcRenderer.on("defs:changed", l);
      return () => ipcRenderer.removeListener("defs:changed", l);
    },
    def: (id) => ipcRenderer.invoke("agent:def", id),
    saveDef: (rec) => ipcRenderer.invoke("agent:def-save", rec),
    removeDef: (id) => ipcRenderer.invoke("agent:def-remove", id),
    // capture a definition from a run that already works, instead of a blank form
    defFromSession: (key, extra) => ipcRenderer.invoke("agent:def-from-session", key, extra),
    // every doc feeding an agent (def prompt + CLAUDE.md stack), and the write-back
    docs: (id) => ipcRenderer.invoke("agent:docs", id),
    saveDoc: (id, key, text) => ipcRenderer.invoke("agent:doc-save", id, key, text),
    // skills: shared on-demand docs (user + project scan), editable by name
    skills: (id) => ipcRenderer.invoke("agent:skills", id),
    // tools: { selectable:[names], always:[names], source } — the universe a human ticks into def.tools
    tools: (id) => ipcRenderer.invoke("agent:tools", id),
    // each source: name, pattern, writable, discoverable, count, unresolved, note
    skillSources: (id) => ipcRenderer.invoke("agent:skill-sources", id),
    saveSkill: (id, name, where, text) => ipcRenderer.invoke("agent:skill-save", id, name, where, text),
    // Creating and retiring are their own verbs — save edits a skill that exists, create refuses
    // one that does. Until these existed the system could read and edit skills but never make one.
    createSkill: (id, name, where, text) => ipcRenderer.invoke("agent:skill-create", id, name, where, text),
    templates: () => ipcRenderer.invoke("agent:template-list"),
    getTemplate: (name) => ipcRenderer.invoke("agent:template-get", name),
    saveTemplate: (name, body) => ipcRenderer.invoke("agent:template-save", name, body),
    createTemplate: (name, fromAgentId) => ipcRenderer.invoke("agent:template-create", name, fromAgentId),
    removeTemplate: (name) => ipcRenderer.invoke("agent:template-remove", name),
    createAgent: (input) => ipcRenderer.invoke("agent:create", input),
    removeSkill: (id, name, where) => ipcRenderer.invoke("agent:skill-remove", id, name, where),
    // page-level HELP — for the humans designing agents, scoped to no agent
    help: () => ipcRenderer.invoke("agent:help"),
    saveHelp: (key, text) => ipcRenderer.invoke("agent:help-save", key, text),
    // CONTEXT HOOKS (files in ~/.autobot/hooks). A hook is `on` (which emitted event) + `when`
    // (a cheap declarative predicate over that event's payload) + `do` (a POINTER to a skill —
    // never the procedure itself). hooks() also returns the event VOCABULARY, which is what the
    // picker is built from: you can only hook a moment the system actually announces.
    hooks: () => ipcRenderer.invoke("agent:hooks"),
    // The chore board, computed: each line plus whether it is done FOR THIS PERIOD. A read; the
    // lines themselves ride the definition through saveDef.
    board: (agentId) => ipcRenderer.invoke("agent:board", agentId),
    saveHook: (rec) => ipcRenderer.invoke("agent:hook-save", rec),
    removeHook: (name) => ipcRenderer.invoke("agent:hook-remove", name),
    // STATISTICS — { store: { since, notes[], readers, totals }, weight: { rows[], totalTokens } }.
    // `store` is retrieval: what is pulled, how often, by whom. `weight` is the opposite question:
    // what every turn costs before anyone asks for anything.
    contextStats: (agentId) => ipcRenderer.invoke("agent:context-stats", agentId),
    // RFC-057 — what has actually been CALLED: tools, MCP, skills, hooks. {days, agent, project}
    callStats: (opts) => ipcRenderer.invoke("agent:call-stats", opts || {}),
    // RFC-058 §8 — the document corpora: what is embedded, how it was cut, and the buttons that
    // change it. Same functions the agent tools call, so a dry run he reads is the one they get.
    docsList: () => ipcRenderer.invoke("agent:docs-list"),
    docsPlan: (name, opts) => ipcRenderer.invoke("agent:docs-plan", name, opts || {}),
    docsSearch: (opts) => ipcRenderer.invoke("agent:docs-search", opts || {}),
    // a real picker, and a preview of what the pattern matched before anything is saved
    pickPath: (kind) => ipcRenderer.invoke("agent:pick-path", kind || "dir"),
    docsPreview: (spec) => ipcRenderer.invoke("agent:docs-preview", spec || {}),
    docsIndex: (name) => ipcRenderer.invoke("agent:docs-index", name),
    docsDrop: (name) => ipcRenderer.invoke("agent:docs-drop", name),
    saveCorpus: (rec) => ipcRenderer.invoke("agent:docs-save-corpus", rec),
    // per-agent run history: { [agentId]: { runs, lastActive, capabilities } }
    runs: () => ipcRenderer.invoke("agent:runs"),

    // open({ projectCode, sessionId?, model?, permissionMode? }) -> Promise<AgentTransport>
    // Events speak RFC-048 (the session event vocabulary): session.started /
    // assistant.text / assistant.thinking / tool.call / tool.result / file.changed /
    // permission.request / usage / compaction / status / session.ended — every
    // event enveloped with sessionId, projectCode, cwd, branch, worktree.
    // (compaction = the boundary receipt with pre/postTokens; status = the SDK's
    // own compacting/compact_result narration. Both were shipping unlisted — d2
    // built against the documented nine and missed compaction for a week.)
    async open(opts) {
      const { key, history } = await ipcRenderer.invoke("agent:open", opts);
      return {
        onEvent(cb) {
          const l = (_e, event) => cb(event);
          ipcRenderer.on(`agent:event:${key}`, l);
          return () => ipcRenderer.removeListener(`agent:event:${key}`, l);
        },
        // images: [{ name, mime, data (base64, no prefix), thumb (small data URL) }] — the full
        // bytes go to the model, the thumb is what the feed keeps. See sessions.send.
        send: (text, images) => ipcRenderer.send("agent:send", key, text, images),
        // answer a permission-request event; allow=false may carry a reason
        answerPermission: (id, allow, message) =>
          ipcRenderer.invoke("agent:permission", key, id, allow, message),
        interrupt: () => ipcRenderer.invoke("agent:interrupt", key),
        wipeWhiteboard: () => ipcRenderer.invoke("agent:whiteboard-wipe", key),
        // standing lanes (RFC-059): every lane run for this PROJECT — refresh-proof, read from
        // disk — and the user's confirmed delete of one
        laneRuns: () => ipcRenderer.invoke("agent:lane-runs", key),
        stripRuns: () => ipcRenderer.invoke("agent:strip-runs", key),
        deleteLaneRun: (id) => ipcRenderer.invoke("agent:lane-run-delete", key, id),
        muteRun: (id, muted) => ipcRenderer.invoke("agent:run-mute", key, id, muted),
        // model switching — SDK menu + a request whose truth is the next re-init
        models: () => ipcRenderer.invoke("agent:models", key),
        setModel: (model) => ipcRenderer.invoke("agent:setModel", key, model),
        thinking: () => ipcRenderer.invoke("agent:thinking", key),
        setThinking: (t) => ipcRenderer.invoke("agent:setThinking", key, t),
        // AUTO-COMPACTION — stop a running countdown (the human's press, or the agent's own),
        // read the live pending state for a view attaching mid-count, and read/tune settings.
        stopCompaction: (by) => ipcRenderer.invoke("agent:compaction-stop", key, by),
        compactionState: () => ipcRenderer.invoke("agent:compaction-state", key),
        compactionSettings: (patch) => ipcRenderer.invoke("agent:compaction-settings", key, patch),
        history: () => ipcRenderer.invoke("agent:history", key),
        // detaches this view; the session keeps thinking (kill is separate + deliberate)
        dispose: () => ipcRenderer.send("agent:dispose", key),
        kill: () => ipcRenderer.invoke("agent:kill", key),
        initialEvents: history,
      };
    },
  });
