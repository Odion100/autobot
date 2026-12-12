// Preload for the Stellar chat page — the two verbs it needs and nothing else.
//
// The page is a HOST, not a participant: the chat lives in a cross-origin frame on the summon
// transport (its own port, its own token), so the conversation never touches this document. What
// the page may do is ask the shell for that frame's URL, and hand the shell a query the Stellar-
// mode bar carried in. The theme bridge is the same contract every shell page gets.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("stellar", {
  theme: {
    current: () => {
      try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; }
    },
    onChange: (cb) => {
      const l = (_e, t) => cb(t);
      ipcRenderer.on("autobot:theme", l);
      return () => ipcRenderer.removeListener("autobot:theme", l);
    },
  },
  // A minted summon frame for the Stellar agent's chat — {url} or null when the transport is down.
  frame: () => ipcRenderer.invoke("stellar:frame"),
  // Hand the agent a task — opens (or joins) the Stellar session and sends the text into it.
  ask: (text) => ipcRenderer.invoke("stellar:ask", { text }),
});
