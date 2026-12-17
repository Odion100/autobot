// The setup page's few verbs — auth status, the API-key fallback, and the
// add-a-project-by-folder flow. All state lands in visible files under ~/.autobot
// (and Claude login state is only READ — the claude CLI owns it).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("autobotSetup", {
  // ONE READER FOR "who is signed in, and can we sign in at all" — `agent:auth`, the same
  // channel the chrome's bridge serves. The page had its own `setup:auth-status`, which does not
  // carry canSignIn, so the no-binary guard below was unreachable.
  auth: () => ipcRenderer.invoke("agent:auth"),
  // SIGNING IN, FOR REAL. This page said "sign in" for months and only ever READ the auth file —
  // the word was wired to a readout, which is exactly why it looked broken. `signIn()` resolves the
  // bundled binary's login verb; `openTerm` then starts it HERE so its output is wired to this
  // page (term:open attaches to whoever calls it), and `writeTerm` sends the pasted code back.
  signIn: () => ipcRenderer.invoke("agent:sign-in"),
  openTerm: (opts) => ipcRenderer.invoke("term:open", opts),
  writeTerm: (key, data) => ipcRenderer.send("term:write", key, data),
  // The data channel is KEYED — `term:data:<key>` — so a page listening on a bare "term:data"
  // hears nothing at all and reads as a terminal that never prints.
  onTermData: (key, cb) => {
    const ch = `term:data:${key}`;
    const l = (_e, chunk) => cb(chunk);
    ipcRenderer.on(ch, l);
    return () => ipcRenderer.removeListener(ch, l);
  },
  saveKey: (key) => ipcRenderer.invoke("setup:save-key", key),
  clearKey: () => ipcRenderer.invoke("setup:save-key", null),
  projects: () => ipcRenderer.invoke("setup:projects"),
  pickFolder: () => ipcRenderer.invoke("setup:pick-folder"),
  addProject: (code, dir) => ipcRenderer.invoke("setup:add-project", code, dir),
  removeProject: (code) => ipcRenderer.invoke("setup:remove-project", code),
});
