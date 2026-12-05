// smoke:edit-menu — WHO A KEYSTROKE IS FOR.
//
// "Click this page or click the copy... that doesn't work on any website." Every page in this
// browser lives in a WebContentsView over the chrome, so one window holds two webContents and the
// default menu's `copy` ROLE cannot say which one it means. These are the rules that decide.
//
// Run: npm run smoke:edit-menu
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const E = require("../electron/edit-menu.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const CHROME = 1, PAGE = 2, PAGE_B = 3, URLBAR = 1;

{
  // THE BUG, STATED AS A RULE. Nothing is focused — which is the state this browser sits in,
  // because no tab was ever given focus when it was activated — and the verb must still reach the
  // page he is looking at. Falling through to the chrome is what made copy silently do nothing:
  // the chrome has no selection and never will.
  assert.strictEqual(
    E.resolveEditTarget({ focused: null, chrome: CHROME, active: PAGE }), PAGE,
    "with nothing focused the verb goes to the page, never to the chrome"
  );
  ok("nothing focused — the page he is looking at gets the keystroke, not the chrome around it");
}

{
  // ...AND THE URL BAR STILL WINS WHEN HE IS IN IT. This is the half that a careless fix breaks:
  // aim everything at the page and ⌘A while typing an address selects the WEBSITE instead of the
  // url he is trying to replace.
  assert.strictEqual(
    E.resolveEditTarget({ chromeEditing: true, focused: CHROME, chrome: CHROME, active: PAGE }), CHROME,
    "a focused chrome field keeps its own copy and select-all"
  );
  // The same rule covers a text field inside a page, which is the ordinary case.
  assert.strictEqual(E.resolveEditTarget({ focused: PAGE, chrome: CHROME, active: PAGE }), PAGE);
  ok("whatever is genuinely focused wins — typing in the address bar is not hijacked by the page");
}

{
  // THE HOLE THE FIRST FIX STILL HAD, and the reason copy could stay broken after it.
  // `getFocusedWebContents()` answers with the CHROME renderer whenever he has touched the
  // browser's interface at all — which is most of the time, since the chrome owns the window.
  // Trusting that aimed every ⌘C at a renderer with no selection in it: the original bug wearing
  // the fix's clothes. The chrome is only the subject when it says it is EDITING.
  assert.strictEqual(
    E.resolveEditTarget({ focused: CHROME, chrome: CHROME, active: PAGE, chromeEditing: false }), PAGE,
    "the chrome holding focus without editing is not a reason to copy nothing"
  );
  // ...and with no tab at all it is still the only thing to aim at.
  assert.strictEqual(E.resolveEditTarget({ focused: CHROME, chrome: CHROME, active: null }), CHROME);
  ok("the chrome merely HOLDING focus does not win — only the chrome actually being typed in does");
}

{
  // SPLIT: pane A is what "the page" means, with B as the fallback only when A is gone — a window
  // showing one area must not aim at the other one's tab.
  assert.strictEqual(E.resolveEditTarget({ focused: null, chrome: CHROME, active: PAGE, activeB: PAGE_B }), PAGE);
  assert.strictEqual(E.resolveEditTarget({ focused: null, chrome: CHROME, active: null, activeB: PAGE_B }), PAGE_B,
    "with no first area the second one is still a real page");
  ok("split — the first area is the subject, the second is the fallback, never the chrome");
}

{
  // A WINDOW WITH NO TABS AT ALL still has a chrome worth aiming at, or ⌘C over the shell's own
  // interface would do nothing.
  assert.strictEqual(E.resolveEditTarget({ focused: null, chrome: CHROME, active: null }), CHROME);
  assert.strictEqual(E.resolveEditTarget({ focused: null, chrome: null, active: null }), null,
    "and nothing at all resolves to nothing rather than to an invented id");
  ok("no tabs — the chrome is the subject; nothing at all resolves to nothing");
}

{
  const t = E.buildTemplate({ verb: () => {}, appName: "autobot", mac: true });
  const edit = t.find((m) => m.label === "Edit");
  const byLabel = Object.fromEntries(edit.submenu.filter((i) => i.label).map((i) => [i.label, i]));
  assert.strictEqual(byLabel.Copy.accelerator, "CmdOrCtrl+C");
  assert.strictEqual(byLabel.Paste.accelerator, "CmdOrCtrl+V");
  assert.strictEqual(byLabel["Select All"].accelerator, "CmdOrCtrl+A");
  // NOT ROLES. A role is precisely what could not be aimed, so an item that still carries one
  // here is an item that reaches the wrong contents.
  for (const [label, item] of Object.entries(byLabel)) {
    assert.ok(!item.role, `${label} must be a verb, not a role`);
    assert.strictEqual(typeof item.click, "function", `${label} must carry a click`);
  }
  ok("every edit item is an aimed verb carrying its accelerator, and none of them is a role");
}

{
  const t = E.buildTemplate({ verb: () => {}, mac: true });
  const labels = t.map((m) => m.label);
  // SETTING A MENU REPLACES THE DEFAULT, so the standard macOS items have to still be there or he
  // quietly loses ⌘Q and the hide/services block.
  assert.ok(labels.includes("autobot"), "the app menu survives");
  const appMenu = t[0].submenu.map((i) => i.role).filter(Boolean);
  for (const r of ["quit", "hide", "services", "about"]) assert.ok(appMenu.includes(r), `${r} is still there`);
  assert.ok(t.find((m) => m.label === "Window").submenu.some((i) => i.role === "minimize"));

  // ⌘W IS THE TAB'S, NOT THE WINDOW'S. The default menu binds it to a `close` ROLE that shuts the
  // whole browser — every tab and every set — which he had already reported. Our own menu has to
  // bind it or it quietly does nothing at all.
  let closed = 0;
  const withClose = E.buildTemplate({ verb: () => {}, closeTab: () => { closed += 1; }, mac: true });
  const win = withClose.find((m) => m.label === "Window").submenu;
  const closeItem = win.find((i) => i.accelerator === "CmdOrCtrl+W");
  assert.ok(closeItem, "⌘W is bound");
  assert.ok(!win.some((i) => i.role === "close"), "and NOT to the role that closes the window");
  closeItem.click();
  assert.strictEqual(closed, 1, "it calls the tab closer");

  // ...AND ⌘R IS DELIBERATELY ABSENT. A reload role aims at the WINDOW, which here is the chrome —
  // it would blank the browser's own interface and leave every page untouched.
  const view = t.find((m) => m.label === "View").submenu.map((i) => i.role);
  assert.ok(!view.includes("reload") && !view.includes("forceReload"),
    "no reload role — it would reload the chrome, not the page");
  ok("the standard macOS menus survive the replacement, and reload is kept out on purpose");
}

{
  // Only known verbs are ever invoked by name.
  for (const v of ["copy", "paste", "cut", "selectAll", "undo", "redo"]) assert.ok(E.VERBS.has(v));
  for (const v of ["loadURL", "executeJavaScript", "destroy", "openDevTools"]) assert.ok(!E.VERBS.has(v),
    `${v} must not be callable through the edit menu`);
  ok("the verb list is a allow-list, so a menu item can never name an arbitrary webContents method");
}

console.log(`\nEDIT-MENU: PASS — ${n} checks`);
