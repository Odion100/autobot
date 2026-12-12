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
// THE SHELL'S OWN LIGHT/DARK, which is what every page answers `prefers-color-scheme` from now —
// three positions, because "follow the system" is a real choice and not an absence.
const appearance = {
  get: () => ipcRenderer.invoke("tabs", "appearance", {}),
  set: (choice, alsoSwitchSystem) => ipcRenderer.invoke("tabs", "theme", { choice, alsoSwitchSystem }),
};

const version = {
  current: () => { try { return ipcRenderer.sendSync("home:version"); } catch { return "c"; } },
  set: (v) => { try { return ipcRenderer.sendSync("home:version", v); } catch { return null; } },
};

// THE SETTINGS AREA LIVES ON THE NEW TAB — his call: "There needs to be a settings area... this is
// where it could live for now. On the new tab, right?" So the landing page's bar grows a settings
// sheet, and these are the verbs it needs beyond theme and version.
//
// `profiles` IS SILENT and `adopt` IS NOT, and that split is deliberate rather than tidy: detect
// reads files and asks the Keychain only whether the key exists, so the sheet can show what is
// there with no permission panel. `adopt` unlocks the cookie key, which raises the macOS panel —
// so it is only ever called from a press, and never on open.
const browserProfile = {
  detect: () => ipcRenderer.invoke("profile:detect"),
  adopt: (opts) => ipcRenderer.invoke("profile:adopt", opts || {}),
};

contextBridge.exposeInMainWorld("autobotHome", {
  theme,
  appearance,
  version,
  browserProfile,
  // The doors the settings sheet offers rather than reimplementing: the apps page is its own page
  // now, and setup.html already owns the Claude login and the project folders.
  openManage: () => ipcRenderer.invoke("tabs", "openManage"),
  openSetup: () => ipcRenderer.invoke("tabs", "openSetup"),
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
  // STELLAR MODE's branch of the same fork: the input goes to the browser's agent instead of the
  // web — the Stellar page opens carrying the query, sends it exactly once, and the conversation
  // is where the answer lands.
  stellar: (q) => ipcRenderer.invoke("tabs", "openStellar", { q }),
});
