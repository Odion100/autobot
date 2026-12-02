// Preload for local-app tabs (SystemView first): the host side of RFC-001's frozen
// transport contract. A plain browser has no window.systemview.terminal — its absence
// is how the <Terminal> component knows to say "no terminal host here".
const { contextBridge, ipcRenderer } = require("electron");
const { build } = require("./capabilities.cjs");

// The FULL surface — what this preload is capable of offering. What an app actually RECEIVES is
// this filtered by its grants, at the bottom of the file. Nothing below is exposed directly.
const FULL = {
  // The Web Speech API doesn't work in Electron (no Google speech service behind
  // webkitSpeechRecognition) — the host provides dictation instead. Per the dividing
  // rule (RFC-001): CAPABILITIES belong to the browser, SURFACES belong to the app.
  dictation: require("./dictationBridge.cjs")(ipcRenderer),
  // RFC-055 — semantic retrieval belongs to the HARNESS, so every app gets it;
  // SystemView supplies the corpus and the node types, never the runtime.
  vectors: require("./vectorsBridge.cjs")(ipcRenderer),
  voice: require("./voiceBridge.cjs")(ipcRenderer),

  // RFC-055 — the context store's management half: list/edit/delete notes. Reading and
  // querying ride on `vectors` above; these are the curate verbs his surface needs.
  context: {
    notes: (scope) => ipcRenderer.invoke("context:notes", scope),
    save: (scope, id, fields) => ipcRenderer.invoke("context:save", scope, id, fields),
    remove: (scope, id) => ipcRenderer.invoke("context:delete", scope, id),
  },
  // The host-served IDE surfaces (/ide fills in from these): projects, the
  // fileProviders-shaped codebase methods, and read-only auth status.
  projects: {
    list: () => ipcRenderer.invoke("files:projects"),
    // name-first flow (his rule: choose the code BEFORE it's in): pickFolder()
    // opens the dialog and writes NOTHING → ask the human, defaultCode prefilled
    // → put(code, dir) commits. rename migrates saved sessions with it.
    pickFolder: () => ipcRenderer.invoke("files:pick-folder"), // -> { dir, defaultCode } | null
    put: (code, dir) => ipcRenderer.invoke("files:add-project", code, dir), // -> { code, dir } | { error }
    rename: (code, next) => ipcRenderer.invoke("files:rename-project", code, next), // -> { code, dir } | { error }
    // opens the native folder picker; code defaults to the folder name
    add: (code) => ipcRenderer.invoke("files:pick-project", code),
    remove: (code) => ipcRenderer.invoke("files:remove-project", code),
  },
  files: {
    readFile: (pc, rel) => ipcRenderer.invoke("files:read", pc, rel),
    writeFile: (pc, rel, content) => ipcRenderer.invoke("files:write", pc, rel, content),
    // RFC-073 §3 — THE WINDOW TELLS ITS SHELL ABOUT A SAVE THE HUB MADE. The documents tab writes
    // through the hub (its own process), so the shell's parse-on-write never sees his press; this is
    // the one-line door that closes that seam. Fire-and-forget on the caller's side.
    noteDocument: (pc, rel) => ipcRenderer.invoke("documents:note", pc, rel),
    listFiles: (pc, rel) => ipcRenderer.invoke("files:list", pc, rel),
    search: (pc, pattern, opts) => ipcRenderer.invoke("files:search", pc, pattern, opts),
    // git: read + staging
    gitState: (pc) => ipcRenderer.invoke("files:git-state", pc),
    changedFiles: (pc) => ipcRenderer.invoke("files:changed", pc),
    getDiff: (pc, rel, opts) => ipcRenderer.invoke("files:diff", pc, rel, opts),
    stageFiles: (pc, paths, unstage) => ipcRenderer.invoke("files:stage", pc, paths, unstage),
    stageHunk: (pc, rel, hunk, unstage) => ipcRenderer.invoke("files:stage-hunk", pc, rel, hunk, unstage),
    // git verbs (gitState/getDiff/stageFiles/commit) CUT 2026-08-24 with their
    // handlers — his call: the new plugin doesn't need them; commits stay his press.
  },
  auth: {
    status: () => ipcRenderer.invoke("files:auth-status"),
  },
  // THE NUDGE'S SETTINGS, read and written through the harness rather than held by the window.
  // One home: the harness is what reads these on every idle tick, so a copy the window owns is a
  // setting that changes nothing — the same reason the send had to become an event in the host.
  nudge: {
    read: () => ipcRenderer.invoke("nudge:settings"),
    write: (patch) => ipcRenderer.invoke("nudge:settings-write", patch),
  },
  // THE CONFIGURED VOICE ENGINES (voice-engines plan) — rows in ~/.autobot/voice-engines.json,
  // read by the voice capability and the dictation slot; this door is the settings surface's.
  voiceEngines: {
    read: () => ipcRenderer.invoke("voice-engines:read"),
    write: (cfg) => ipcRenderer.invoke("voice-engines:write", cfg),
  },
  // AUTO-COMPACTION — the release valve's knobs, same one-home rule as the nudge's: the harness
  // reads these on every usage tick, so a copy the window owned would be a setting that does nothing.
  compaction: {
    read: () => ipcRenderer.invoke("compaction:settings"),
    write: (patch) => ipcRenderer.invoke("compaction:settings-write", patch),
  },
  // RFC-004 §3.3 — what this surface may mount. A host that renders travelling components asks
  // here; the answer is already filtered to the surface and carries resolved own-origin src URLs,
  // so a host never assembles one from parts.
  components: {
    list: (surface) => ipcRenderer.invoke("apps:components", surface),
  },
  // RFC-005 §10 — JOBS, for the app that is the surface for them without owning them. Every verb
  // here goes through the engine: nothing an app calls writes into a store the app can see, which
  // is what keeps "workers can be deleted without the engine changing" true rather than aspirational.
  // RFC-071 — A DOCUMENT HAS MEMBERS. The window observes the send; the HOST emits the event, the
  // same rule page events live by: a surface that could emit its own trigger could forge a hook it
  // was never granted. So this door carries the facts and nothing else — the shell decides it is an
  // event, and the hook layer decides who hears it.
  documents: {
    sendUpdate: (payload) => ipcRenderer.invoke("documents:send-update", payload),
    // the gate (2026-11-06): what is held for his press, and the press itself
    fires: (payload) => ipcRenderer.invoke("documents:fires", payload),
    releaseFires: (payload) => ipcRenderer.invoke("documents:release-fires", payload),
  },
  jobs: {
    list: () => ipcRenderer.invoke("jobs:list"),
    get: (id) => ipcRenderer.invoke("jobs:get", id),
    runs: (id) => ipcRenderer.invoke("jobs:runs", id),
    // What may be hooked — so a surface OFFERS a trigger instead of asking someone to type one.
    vocabulary: () => ipcRenderer.invoke("jobs:vocabulary"),
    save: (rec) => ipcRenderer.invoke("jobs:save", rec),
    remove: (id) => ipcRenderer.invoke("jobs:remove", id),
    // §5 — capturable where the report is READ. One call, no ceremony.
    rate: (id, runId, body) => ipcRenderer.invoke("jobs:rate", id, runId, body),
    // his own mark on a run ("walked it", "approved") — free text, "" clears it; `states` is the
    // offered vocabulary, not a closed set
    state: (id, runId, state) => ipcRenderer.invoke("jobs:state", id, runId, state),
    states: () => ipcRenderer.invoke("jobs:states"),
    // The ambient stream: things that happened to nobody in particular. `subscribe` returns an
    // unsubscribe, the same shape the agent feed uses, so a surface never has to remember a key.
    events: (limit) => ipcRenderer.invoke("jobs:events", limit),
    subscribe: (cb) => {
      ipcRenderer.invoke("jobs:subscribe");
      const l = (_e, ev) => cb(ev);
      ipcRenderer.on("jobs:event", l);
      return () => ipcRenderer.removeListener("jobs:event", l);
    },
  },
  // RFC-005 §7.1 — what is being watched on which page. A watch created from a right-click is
  // invisible until something draws it, and an invisible watcher is why a human turns a feature off.
  watches: {
    list: () => ipcRenderer.invoke("watches:list"),
    save: (rec) => ipcRenderer.invoke("watches:save", rec),
    remove: (id) => ipcRenderer.invoke("watches:remove", id),
  },
  agent: require("./agentHostBridge.cjs")(ipcRenderer),
  terminal: {
    // Every live session on the machine — including survivors from previous shell
    // runs, which is the point: nothing runs invisibly. Each entry: { projectCode,
    // sessionId, key, pid }. Kill any of them with killSession, view open or not.
    sessions: () => ipcRenderer.invoke("term:list"),
    killSession: (projectCode, sessionId = "main") =>
      ipcRenderer.invoke("term:kill", `${projectCode}:${sessionId}`),

    // open({ projectCode, sessionId?, cwd, cols?, rows? }) -> Promise<Transport>
    async open(opts) {
      const { key, history } = await ipcRenderer.invoke("term:open", opts);
      return {
        onData(cb) {
          const l = (_e, chunk) => cb(chunk);
          ipcRenderer.on(`term:data:${key}`, l);
          return () => ipcRenderer.removeListener(`term:data:${key}`, l);
        },
        onExit(cb) {
          const l = (_e, info) => cb(info);
          ipcRenderer.on(`term:exit:${key}`, l);
          return () => ipcRenderer.removeListener(`term:exit:${key}`, l);
        },
        write: (data) => ipcRenderer.send("term:write", key, data),
        resize: (cols, rows) => ipcRenderer.send("term:resize", key, cols, rows),
        history: () => ipcRenderer.invoke("term:history", key),
        // ⌘K semantics: truncates the host-side scrollback so a remount stays clear —
        // pair with xterm.clear() in the component
        clear: () => ipcRenderer.send("term:clear", key),
        // detaches this view; the session keeps running (kill is separate + deliberate)
        dispose: () => ipcRenderer.send("term:dispose", key),
        kill: () => ipcRenderer.invoke("term:kill", key),
        initialHistory: history,
      };
    },
  },
};

// ---------------------------------------------------------------------------------------------
// THE GATE — RFC-004 §1. Everything above is the menu; this decides what is on the plate.

// IDENTITY COMES FROM MAIN, SYNCHRONOUSLY. A preload cannot know which app it belongs to on its
// own: main.cjs:addTab hands every kind:"app" view this same file path, with no arguments and no
// per-app copy. So we ask, and main answers from `event.sender` -> tab -> appId (it already
// carries appId on the tab record). sendSync rather than invoke because exposeInMainWorld has to
// run DURING preload execution — an awaited answer arrives after the page has already looked for
// its bridge and found nothing.
//
// This re-runs on EVERY navigation, and that is the property that makes the grant ORIGIN-bound
// instead of view-bound. The preload stays attached to a WebContentsView across navigation, so an
// app that follows a redirect would otherwise carry files:write to wherever it landed. Main
// re-checks the URL it is being asked from each time and answers [] when it is not the registered
// origin. A launch-time additionalArguments would have been resolved once, at first load, and been
// wrong for every navigation after it.
let granted = [];
try {
  const answer = ipcRenderer.sendSync("app:grants");
  if (answer && Array.isArray(answer.capabilities)) granted = answer.capabilities;
} catch {
  // No answer means no grant. Failing closed is the only safe direction here: a preload that
  // exposes the full bag when the handler is missing would make every future refactor of main a
  // silent security regression.
  granted = [];
}

// THEME RIDES OUTSIDE THE GATE, DELIBERATELY. Everything else an app receives is a capability —
// an action it may take — and absent-not-denied applies. Theme is not an action: it is the
// environment the app is being displayed in, and an app that had to ask permission to match its own
// window would look foreign by default, which is the failure the whole component story is trying to
// avoid. So it is always present, even for an app granted nothing at all.
//
// `current()` is synchronous because a page must paint in the right theme on its FIRST frame — an
// awaited answer means a flash of the wrong one on every load.
const theme = {
  current() {
    try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; }
  },
  onChange(cb) {
    const l = (_e, t) => { try { cb(t); } catch {} };
    ipcRenderer.on("autobot:theme", l);
    return () => ipcRenderer.removeListener("autobot:theme", l);
  },
};

const EXPOSED = build(FULL, granted);
contextBridge.exposeInMainWorld("systemview", { ...EXPOSED, theme });

// window.systemlynx IS systemlynx — the library, injected into the PAGE world for apps holding
// the `systemlynx` grant. The real bundle runs in the page (real sockets, real axios), so
// `const { Client } = systemlynx; Client.loadService(url)` is exactly the package's own
// convention — nothing proxied, nothing invented. webFrame.executeJavaScript targets the main
// world, and the preload runs before page scripts, so the global is there when an app looks.
if (granted.includes("systemlynx")) {
  try {
    const { webFrame } = require("electron");
    const fs = require("fs");
    const path = require("path");
    webFrame.executeJavaScript(fs.readFileSync(path.join(__dirname, "systemlynx.browser.js"), "utf8"))
      .catch((e) => console.error("[systemlynx inject]", e.message));
  } catch (e) { console.error("[systemlynx inject]", e.message); }
}
