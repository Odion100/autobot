// COPY, PASTE, CUT AND SELECT-ALL — aimed at the page, not at the chrome.
//
// His report, 2026-12-05: "click this page or click the copy, you know how you got that on
// websites? That doesn't work on any website."
//
// WHY A BROWSER MADE THIS WAY LOSES COPY. This shell hosts every page in a `WebContentsView`
// layered over a chrome renderer, so one window holds TWO webContents. ⌘C is delivered by the
// application menu's `copy` ROLE, and a role aims at the focused window's contents — which is a
// sentence with an ambiguity in it the moment a window has more than one. Measured in a window
// built to the same shape (`npm run smoke:clipboard`): the view's own contents copies its
// selection perfectly when asked directly, and the menu's role reaches neither contents.
//
// AND NOTHING EVER FOCUSED THE PAGE. No code in the shell calls `view.webContents.focus()` when a
// tab is activated, so which contents holds keyboard focus is decided by whatever he last
// clicked — a url bar, a find box, the chrome.
//
// So the menu stops being roles and starts being verbs that say WHO they are for. The resolver
// below is the whole decision and it is pure, because "which contents gets the keystroke" is
// exactly the kind of thing that is wrong for months without anybody being able to point at it.

/**
 * WHICH CONTENTS AN EDIT VERB IS FOR.
 *
 * @param {object} s
 * @param {number|null} s.focused  id from `webContents.getFocusedWebContents()`, or null
 * @param {number|null} s.chrome   the shell's own chrome renderer
 * @param {number|null} s.active   the contents of the tab the window is showing
 * @param {number|null} [s.activeB] the second area's tab, when split
 * @returns {number|null} the contents id to send the verb to
 */
function resolveEditTarget({ focused, chrome, active, activeB }) {
  // SOMETHING IS GENUINELY FOCUSED — a url bar, a find box, a text field in a page. It wins, and
  // it has to: aiming at the page while he is typing in the address bar would make ⌘A select the
  // page instead of the url he is trying to replace.
  if (focused != null) return focused;

  // NOTHING IS FOCUSED, which is the state this browser sits in constantly because no tab is ever
  // given focus when it is activated. Falling through to the chrome here is what makes copy
  // silently do nothing: the chrome has no selection and never will.
  if (active != null) return active;
  if (activeB != null) return activeB;
  return chrome ?? null;
}

/**
 * THE MENU. Explicit rather than Electron's default, because the default is built from roles and
 * a role cannot be aimed. Everything that is genuinely the WINDOW's or the APP's stays a role —
 * ⌘Q, ⌘M, hide, services — and behaves exactly as macOS expects. The two exceptions are the ones
 * where "the window" is the wrong subject in a browser: the edit verbs, and ⌘W.
 *
 * @param {object} o
 * @param {(verb: string) => void} o.verb    called with "copy" | "paste" | "cut" | "selectAll" | …
 * @param {string} o.appName
 * @param {boolean} o.mac
 */
function buildTemplate({ verb, closeTab, appName = "autobot", mac = process.platform === "darwin" }) {
  const edit = (label, accelerator, name) => ({ label, accelerator, click: () => verb(name) });
  return [
    ...(mac ? [{
      label: appName,
      submenu: [
        { role: "about" }, { type: "separator" },
        { role: "services" }, { type: "separator" },
        { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" },
        { role: "quit" },
      ],
    }] : []),
    {
      label: "Edit",
      submenu: [
        // Undo and redo are aimed the same way — a page's undo belongs to the page, and the
        // chrome's belongs to whatever field is focused in it.
        edit("Undo", "CmdOrCtrl+Z", "undo"),
        edit("Redo", "Shift+CmdOrCtrl+Z", "redo"),
        { type: "separator" },
        edit("Cut", "CmdOrCtrl+X", "cut"),
        edit("Copy", "CmdOrCtrl+C", "copy"),
        edit("Paste", "CmdOrCtrl+V", "paste"),
        edit("Paste and Match Style", "Shift+CmdOrCtrl+V", "pasteAndMatchStyle"),
        edit("Select All", "CmdOrCtrl+A", "selectAll"),
      ],
    },
    {
      label: "View",
      submenu: [
        // ⌘R IS NOT HERE ON PURPOSE. A reload role aims at the window, which in this shell is the
        // CHROME — reloading it would blank the browser's own interface while leaving every page
        // untouched. The tab verbs own reload, and the nav unit is how he presses it.
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Window",
      submenu: [
        // ⌘W CLOSES THE TAB, NOT THE WINDOW. The default menu's `close` role shuts the whole
        // browser down — every tab, every set, the lot — which is a thing he had already reported.
        // Setting our own menu removes that role, so leaving ⌘W unbound would quietly make it do
        // nothing; binding it to the tab is the behaviour every other browser has.
        ...(closeTab ? [{ label: "Close Tab", accelerator: "CmdOrCtrl+W", click: () => closeTab() }] : []),
        { role: "minimize" }, { role: "zoom" },
        ...(mac ? [{ role: "front" }] : []),
      ],
    },
  ];
}

/** The verbs an edit menu may send — anything else is refused rather than invoked by name. */
const VERBS = new Set(["undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "delete"]);

module.exports = { resolveEditTarget, buildTemplate, VERBS };
