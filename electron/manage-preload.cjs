// Preload for the shell's own APPS page — the surface that used to be an overlay.
//
// WHY IT IS A PAGE NOW. It was DOM drawn over the chrome, and because a WebContentsView floats
// above the whole chrome regardless of z-index, showing it meant BLANKING every native view
// (`dragMode`) so an app's page could not cover it. His words: "it pops up as some sort of
// overlay — why isn't it its own page? ... All the settings and stuff that we built into the app
// opens up in web pages." So it is a page in a tab now: no blanking, it has a tab you can leave
// and come back to, and it stops being modal to the entire browser.
//
// THIS BRIDGE IS NARROW ON PURPOSE. `act` takes an ACTION NAME rather than exposing the whole
// `tabs` channel, and the allow-list below is the whole of it — the page is shell-owned, but a
// shell-owned page is still a renderer, and "it's ours" is the argument that turns a bridge into
// an open channel.
const { contextBridge, ipcRenderer } = require("electron");

// The app lifecycle, and nothing else. Notably absent: `navigate`, `create`, `switch` — this page
// manages apps, it does not drive the browser.
const ALLOWED = new Set(["openApp", "close", "restartApp", "stopApp", "removeApp", "setAutoOpen"]);

const theme = {
  // SYNCHRONOUS, like every other shell page: a page must paint in the right theme on its first
  // frame, and an awaited answer is a visible flash of the wrong palette on every open.
  current: () => {
    try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; }
  },
  onChange: (cb) => {
    const l = (_e, t) => cb(t);
    ipcRenderer.on("autobot:theme", l);
    return () => ipcRenderer.removeListener("autobot:theme", l);
  },
};

contextBridge.exposeInMainWorld("autobotManage", {
  theme,
  apps: async () => (await ipcRenderer.invoke("tabs", "state")).apps,
  metrics: () => ipcRenderer.invoke("tabs", "appMetrics"),
  act: (action, payload) =>
    ALLOWED.has(action)
      ? ipcRenderer.invoke("tabs", action, payload || {})
      : Promise.resolve({ error: `manage cannot "${action}"` }),
  // THE EDITOR LIVES IN THE CHROME and stays the only one. Both of these ask the chrome to open
  // its add/edit form rather than this page growing a second copy that would drift from it.
  addApp: () => ipcRenderer.invoke("tabs", "openAppForm", {}),
  configure: (id) => ipcRenderer.invoke("tabs", "openAppForm", { id }),
  // The registry broadcasts on every write, so the list follows a change made anywhere — the
  // dock, this page, another window — with no reload. Main sends state to this page as well as
  // to the chrome (see `broadcast`).
  onChange: (cb) => {
    const l = (_e, s) => cb(s);
    ipcRenderer.on("autobot:state", l);
    return () => ipcRenderer.removeListener("autobot:state", l);
  },
});
