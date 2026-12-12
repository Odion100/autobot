// Bridge between the React chrome and the main process — the chrome never touches
// Electron APIs directly, it just asks for tab operations and listens to state.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("autobot", {
  tabs: (action, payload) => ipcRenderer.invoke("tabs", action, payload),
  // Find-in-page: the bar lives in the chrome; open/close arrive from shortcuts pressed anywhere,
  // results from whichever tab is being searched.
  find: {
    onOpen: (cb) => { const l = () => cb(); ipcRenderer.on("autobot:find-open", l); return () => ipcRenderer.removeListener("autobot:find-open", l); },
    onClose: (cb) => { const l = () => cb(); ipcRenderer.on("autobot:find-close", l); return () => ipcRenderer.removeListener("autobot:find-close", l); },
    onResult: (cb) => { const l = (_e, r) => cb(r); ipcRenderer.on("autobot:find", l); return () => ipcRenderer.removeListener("autobot:find", l); },
  },
  // THE DOCK SAYS WHETHER A BROWSER PROFILE IS THERE — his: "in the apps area on the side panel can
  // we have the system check to see if there's a chrome profile". `detect` is file reads plus a
  // metadata-only Keychain question, so the dock can ask it on render with no permission panel;
  // `adopt` unlocks the cookie key and raises one, so it belongs to a press and lives in settings.
  profile: {
    detect: () => ipcRenderer.invoke("profile:detect"),
    adopt: (opts) => ipcRenderer.invoke("profile:adopt", opts || {}),
  },
  // THE APPS PAGE ASKS FOR THE CHROME'S ONE EDITOR. It is a page in a tab now (electron/manage.html),
  // so it cannot open a form that lives in the chrome's own tree — main relays its ask here. No id
  // means "add"; an id means "reconfigure", which the form has always handled as an upsert.
  onAppForm: (cb) => {
    const l = (_e, p) => cb(p || {});
    ipcRenderer.on("autobot:app-form", l);
    return () => ipcRenderer.removeListener("autobot:app-form", l);
  },
  onState: (cb) => {
    const listener = (_e, s) => cb(s);
    ipcRenderer.on("autobot:state", listener);
    return () => ipcRenderer.removeListener("autobot:state", listener);
  },
  // THE SHELL'S LIGHT, readable synchronously — the library chat's theme module (appTheme.js)
  // adopts the HOST's truth at module load when the host publishes it, and without this door it
  // fell back to its own localStorage (light) and stripped sv-dark off the chrome at boot — the
  // "panel comes up white in dark mode" bug, cured only by toggling.
  theme: {
    current: () => { try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; } },
    onChange: (cb) => {
      const l = (_e, t) => cb(t);
      ipcRenderer.on("autobot:theme", l);
      return () => ipcRenderer.removeListener("autobot:theme", l);
    },
  },
  // Same voice behavior SystemView's chat has — one shared implementation
  dictation: require("./apps/dictationBridge.cjs")(ipcRenderer),
  // SPEECH OUT, the mirror of dictation — the chat's auto-speak rides the harness voice
  // (kokoro in a node child; the renderer only plays samples). Without this door the panel's
  // chat said "voice failed": speech is a harness capability and the chrome is a host too.
  voice: require("./apps/voiceBridge.cjs")(ipcRenderer),
  // RFC-055 — local embeddings + a JSON-file vector store, offline, no key
  vectors: require("./apps/vectorsBridge.cjs")(ipcRenderer),
  // The browser-level agent surface — same session substrate the apps see, same
  // RFC-048 events, rendered by the chrome's own panel.
  agents: require("./agentsBridge.cjs")(ipcRenderer),
});
