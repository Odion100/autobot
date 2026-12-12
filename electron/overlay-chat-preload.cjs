// THE FLOATING CHAT'S OWN DOOR (d-panel-redesign — "the floating chat floats above the page, not
// in the page"). The overlay window hosts the library chat UNCHANGED — no frame, no hosted box,
// no footprint ceremony — so its preload carries exactly what the chat needs to be itself:
// the agent surface, the mic, the theme, and the two overlay verbs (mouse pass-through, close).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("autobotOverlay", {
  agents: require("./agentsBridge.cjs")(ipcRenderer),
  dictation: require("./apps/dictationBridge.cjs")(ipcRenderer),
  // the pass-through: true = clicks fall through to the page below (pointer over empty space),
  // false = the chat is under the pointer and takes its own input
  mouse: (ignore) => ipcRenderer.send("overlaychat:mouse", !!ignore),
  close: () => ipcRenderer.send("overlaychat:close"),
  theme: () => {
    try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; }
  },
  onTheme: (cb) => {
    const l = (_e, t) => cb(t);
    ipcRenderer.on("autobot:theme", l);
    return () => ipcRenderer.removeListener("autobot:theme", l);
  },
});
