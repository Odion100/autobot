// THE BROWSER-LEVEL AGENT SURFACE, as one factory with two consumers.
//
// It lived inline in `preload.cjs` until RFC-083 needed it in a second page: the summon OVERLAY is
// a shell-owned window that hosts a live `<sv-agent-chat>` over whatever the user is browsing, and
// it needs exactly this and nothing else. Copying the object would have left two surfaces to keep
// in step with one set of ipc channels — the same argument that already made `dictation` and
// `vectors` factories, so this follows them rather than inventing a shape.
//
// WHY THE OVERLAY GETS A NARROW PRELOAD AND NOT THE CHROME'S. The chrome's bridge also carries tab
// control, find, and the rest of the window's levers. The overlay sits over a page the user may
// have arrived at from anywhere; it should hold the one capability it exists to use, so that if it
// is ever reached in a way nobody predicted, what it can reach is a chat and not the browser.
//
// (The page UNDER the overlay gets none of this — see RFC-083 §2. A summon never grants an origin
// a capability it did not declare; the overlay is how "anywhere" is bought without doing that.)
module.exports = (ipcRenderer) => (
{
    list: () => ipcRenderer.invoke("agent:list"),
    resumable: () => ipcRenderer.invoke("agent:resumable"),
    projects: () => ipcRenderer.invoke("agent:projects"),
    // conversations on disk for a project (claude CLI transcripts) — resume any of
    // them here with open({sessionId: t.sessionId, resume: t.sessionId})
    transcripts: (projectCode) => ipcRenderer.invoke("agent:transcripts", projectCode),
    dismiss: (projectCode, sessionId) => ipcRenderer.invoke("agent:dismiss", projectCode, sessionId),
    // one conversation's messages, newest last: [{kind, text, ts}]
    transcript: (projectCode, sessionId, opts) => ipcRenderer.invoke("agent:transcript", projectCode, sessionId, opts),
    kill: (key) => ipcRenderer.invoke("agent:kill", key),
    // AGENT DEFINITIONS (RFC-003). An agent is a configured session:
    //   { id, name, def: <SDK AgentDefinition>, projectCode, cwd, permissionMode }
    // `def` holds the SDK's own fields (prompt, tools, disallowedTools, skills,
    // mcpServers, model, …) so nothing needs translating; placement and gating sit
    // beside it because they are session facts, not agent facts.
    // Run one with open({ agentId }) — anything passed explicitly still wins.
    defs: () => ipcRenderer.invoke("agent:defs"),
    // WHO IS SIGNED IN, AND THE DOOR TO CHANGE IT. `auth()` reads; `signIn()` opens a real terminal
    // running the bundled binary's `setup-token` and hands back the key to mount it on. Reading and
    // signing in are separate verbs on purpose — the old setup page collapsed them into one word
    // that only ever read, which is exactly why it looked broken.
    auth: () => ipcRenderer.invoke("agent:auth"),
    signIn: () => ipcRenderer.invoke("agent:sign-in"),
    def: (id) => ipcRenderer.invoke("agent:def", id),
    saveDef: (rec) => ipcRenderer.invoke("agent:def-save", rec),
    removeDef: (id) => ipcRenderer.invoke("agent:def-remove", id),
    // capture a definition from a run that already works, instead of a blank form
    defFromSession: (key, extra) => ipcRenderer.invoke("agent:def-from-session", key, extra),
    async open(opts) {
      const { key, history } = await ipcRenderer.invoke("agent:open", opts);
      return {
        key,
        onEvent(cb) {
          const l = (_e, event) => cb(event);
          ipcRenderer.on(`agent:event:${key}`, l);
          return () => ipcRenderer.removeListener(`agent:event:${key}`, l);
        },
        send: (text) => ipcRenderer.send("agent:send", key, text),
        answerPermission: (id, allow, message) => ipcRenderer.invoke("agent:permission", key, id, allow, message),
        interrupt: () => ipcRenderer.invoke("agent:interrupt", key),
        // THE RUNS DOOR — same four verbs the app bridge serves (agentHostBridge.cjs), because the
        // chrome's side panel mounts the library chat now and its band reads runs off the TRANSPORT
        // (`stripRuns || laneRuns`). Without these the strip says "runs aren't available on this
        // bridge" — truthful, and the wrong truth for the surface he talks to the agents in.
        laneRuns: () => ipcRenderer.invoke("agent:lane-runs", key),
        stripRuns: () => ipcRenderer.invoke("agent:strip-runs", key),
        deleteLaneRun: (id) => ipcRenderer.invoke("agent:lane-run-delete", key, id),
        muteRun: (id, muted) => ipcRenderer.invoke("agent:run-mute", key, id, muted),
        models: () => ipcRenderer.invoke("agent:models", key),
        setModel: (model) => ipcRenderer.invoke("agent:setModel", key, model),
        thinking: () => ipcRenderer.invoke("agent:thinking", key),
        setThinking: (t) => ipcRenderer.invoke("agent:setThinking", key, t),
        stopCompaction: (by) => ipcRenderer.invoke("agent:compaction-stop", key, by),
        compactionState: () => ipcRenderer.invoke("agent:compaction-state", key),
        compactionSettings: (patch) => ipcRenderer.invoke("agent:compaction-settings", key, patch),
        dispose: () => ipcRenderer.send("agent:dispose", key),
        kill: () => ipcRenderer.invoke("agent:kill", key),
        initialEvents: history,
      };
    },
  });
