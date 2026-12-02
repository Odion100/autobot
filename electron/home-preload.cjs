// Preload for the shell's own landing page — the few verbs home needs.
const { contextBridge, ipcRenderer } = require("electron");

// THEME, THE SAME WAY EVERY APP GETS IT (`apps/svPreload.cjs`). `current()` is SYNCHRONOUS on
// purpose — a page must paint in the right theme on its first frame, and an awaited answer is a
// flash of the wrong palette on every open. The shape is `{ dark: boolean }`, matching the app
// bridge exactly, so the landing page and a hosted app read the same contract.
const theme = {
  current: () => {
    try { return ipcRenderer.sendSync("app:theme"); } catch { return { dark: true }; }
  },
  onChange: (cb) => {
    const l = (_e, t) => cb(t);
    ipcRenderer.on("autobot:theme", l);
    return () => ipcRenderer.removeListener("autobot:theme", l);
  },
};

// WHICH VERSION OF THE LANDING PAGE OPENS, as a standing choice rather than a per-page setting.
// Synchronous in both directions on purpose: the bar has to paint the right button on its FIRST
// frame, and an awaited read means a visible wrong state on every new tab.
const version = {
  current: () => { try { return ipcRenderer.sendSync("home:version"); } catch { return "c"; } },
  set: (v) => { try { return ipcRenderer.sendSync("home:version", v); } catch { return null; } },
};

contextBridge.exposeInMainWorld("autobotHome", {
  theme,
  version,
  apps: async () => (await ipcRenderer.invoke("tabs", "state")).apps,
  openApp: (appId) => ipcRenderer.invoke("tabs", "openApp", { appId }),
  go: (input) => {
    let url = input;
    if (!/^[a-z]+:\/\//i.test(url))
      url = url.includes(" ") || !url.includes(".")
        ? `https://www.google.com/search?q=${encodeURIComponent(url)}`
        : `https://${url}`;
    return ipcRenderer.invoke("tabs", "navigate", { url });
  },
});
