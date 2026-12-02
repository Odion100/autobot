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
  onState: (cb) => {
    const listener = (_e, s) => cb(s);
    ipcRenderer.on("autobot:state", listener);
    return () => ipcRenderer.removeListener("autobot:state", listener);
  },
  // Same voice behavior SystemView's chat has — one shared implementation
  dictation: require("./apps/dictationBridge.cjs")(ipcRenderer),
  // RFC-055 — local embeddings + a JSON-file vector store, offline, no key
  vectors: require("./apps/vectorsBridge.cjs")(ipcRenderer),
  // The browser-level agent surface — same session substrate the apps see, same
  // RFC-048 events, rendered by the chrome's own panel.
  agents: require("./agentsBridge.cjs")(ipcRenderer),
});
