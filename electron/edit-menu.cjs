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
 * @param {boolean} [s.chromeEditing] is a FIELD IN THE CHROME focused — the address box, the find
 *   box, a set being renamed? The chrome reports this itself, because it is the only party that
 *   can know it.
 * @returns {number|null} the contents id to send the verb to
 */
function resolveEditTarget({ focused, chrome, active, activeB, chromeEditing }) {
  // HE IS TYPING IN THE BROWSER'S OWN INTERFACE. The address box must keep its own copy, cut and
  // select-all, or ⌘A while editing a url selects the WEBSITE instead of the text he is replacing.
  if (chromeEditing) return chrome ?? null;

  // A FOCUSED PAGE WINS — but "focused" being the CHROME means nothing here, and that distinction
  // is the whole repair. `getFocusedWebContents()` answers with the chrome renderer whenever he
  // has touched the browser's interface at all, which is most of the time; an earlier version of
  // this function trusted that and aimed every ⌘C at a renderer with no selection in it, which is
  // indistinguishable from the bug it was written to fix.
  if (focused != null && focused !== chrome) return focused;

  // Otherwise: the page he is looking at. Never the chrome — it has no selection and never will.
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
