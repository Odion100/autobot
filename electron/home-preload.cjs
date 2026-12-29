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

// THE SHELL'S OWN LIGHT/DARK, which is what every page answers `prefers-color-scheme` from now —
// three positions, because "follow the system" is a real choice and not an absence.
// (The `version` verb left with the home variants, 2026-12-27 — one home, nothing to choose.)
const appearance = {
  get: () => ipcRenderer.invoke("tabs", "appearance", {}),
  set: (choice, alsoSwitchSystem) => ipcRenderer.invoke("tabs", "theme", { choice, alsoSwitchSystem }),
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
  browserProfile,
  // The doors the settings sheet offers rather than reimplementing: the apps page is its own page
  // now, and setup.html already owns the Claude login and the project folders.
  openManage: () => ipcRenderer.invoke("tabs", "openManage"),
  openSetup: () => ipcRenderer.invoke("tabs", "openSetup"),
  apps: async () => (await ipcRenderer.invoke("tabs", "state")).apps,
  // THE DISTANCE (n8/n22): what other nodes this one knows of. `{ known: null }` while no node
  // registry exists — "no way of knowing" is a different truth from "zero nodes" and the page
  // says each honestly. Entries, when they exist, arrive as { id, name, access }.
  nodes: () => ipcRenderer.invoke("home:nodes"),
  // WHERE HE PUT EACH DISTANT NODE — dragging one is placement, and placement persists.
  // `get` answers { positions: { [id]: { x, y } } } (percent of the viewport); `set` writes the
  // whole map back. The page tolerates both verbs rejecting (a host that never registered the
  // channel), falling back to its fixed stations, so this bridge is an offer and not a demand.
  layout: {
    get: () => ipcRenderer.invoke("home:layout"),
    set: (positions) => ipcRenderer.invoke("home:layout", { positions }),
  },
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
