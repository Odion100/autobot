// smoke:clipboard — CAN A WEBSITE COPY? His report, 2026-12-05: "click this page or click the
// copy, you know how you got that on websites? That doesn't work on any website."
//
// THREE DIFFERENT MECHANISMS WEAR THE WORD "COPY" and they fail for three different reasons:
//   1 · ⌘C on a selection      — on macOS this is delivered by the APPLICATION MENU's Edit roles.
//                                No menu, no copy, anywhere, in any page.
//   2 · the right-click menu   — main builds its own, so this one is ours either way.
//   3 · a page's COPY BUTTON   — `navigator.clipboard.writeText()`, which asks the session for a
//                                permission; a handler that answers only for names it recognises
//                                denies it silently and the button does nothing.
//
// This measures all three in a real window rather than reasoning about them. It is a plain
// BrowserWindow with a data: page, not a second shell — a second shell cannot boot while his is
// up (the ports are taken and its renderer never loads).
//
//   npm run smoke:clipboard
const { app, BrowserWindow, Menu, clipboard, session } = require("electron");
const http = require("http");

// SERVED OVER LOCALHOST, NOT FROM A data: URL. The first version of this probe loaded the page as
// data: and reported the page button broken — but `navigator.clipboard` is only exposed in a
// SECURE CONTEXT, and a data: url is an opaque origin that is not one. So the API was undefined
// and no permission was ever requested: the instrument was measuring itself. `http://localhost`
// is treated as potentially-trustworthy, which is the context his apps actually run in.
const serve = (body) => new Promise((done) => {
  const srv = http.createServer((_q, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(body); });
  srv.listen(0, "127.0.0.1", () => done({ url: `http://localhost:${srv.address().port}/`, srv }));
});

const out = {};
const ok = (v) => v === true;

// AN executeJavaScript THAT REJECTS TAKES THE RUN DOWN SILENTLY — the await never settles, the
// process sits alive, and the log is empty. Cost one stalled run here: scenario 5 re-declared a
// `const` that scenario 4 had already declared IN THE SAME PAGE CONTEXT, which is a SyntaxError
// thrown in the renderer. Every injected script is now an IIFE, and this says so out loud.
process.on("unhandledRejection", (e) => {
  console.log("CLIPBOARD: FAIL — unhandled rejection:", String((e && e.message) || e));
  app.exit(3);
});

app.whenReady().then(async () => {
  // ---- 1 · IS THERE AN EDIT MENU AT ALL? -----------------------------------------------------
  // Electron installs a default menu when nobody calls setApplicationMenu, and that default is
  // where ⌘C/⌘V/⌘X/⌘A come from on macOS. If this is null, every page in the browser is
  // uncopyable and no page is at fault.
  const menu = Menu.getApplicationMenu();
  const roles = [];
  if (menu) for (const item of menu.items) for (const sub of (item.submenu?.items || [])) if (sub.role) roles.push(sub.role);
  out.menu = { exists: !!menu, roles: roles.filter((r) => ["copy", "paste", "cut", "selectall", "selectAll"].includes(String(r))) };

  // ---- 2 · WHAT PERMISSION DOES A COPY BUTTON ACTUALLY ASK FOR? ------------------------------
  // Measured rather than remembered: the name Chromium uses here is the whole question, since the
  // shell's handler answers by name and denies everything it does not recognise.
  const asked = [];
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    asked.push(permission);
    // Deliberately the shell's OWN list, so this reproduces the live behaviour rather than a
    // friendlier one invented for the test.
    cb(["media", "audioCapture", "clipboard-read", "notifications", "fullscreen"].includes(permission));
  });
  const checked = [];
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    checked.push(permission);
    return ["media", "audioCapture", "clipboard-read", "notifications", "fullscreen"].includes(permission);
  });

  const win = new BrowserWindow({ width: 600, height: 400, show: false });
  const page = `<!doctype html><meta charset="utf-8">
    <body><p id="t">PAGE-TEXT-TO-COPY</p>
    <button id="b">copy</button>
    <script>
      window.result = {};
      document.getElementById("b").onclick = async () => {
        try { await navigator.clipboard.writeText("FROM-THE-PAGE-BUTTON"); window.result.api = "ok"; }
        catch (e) { window.result.api = String(e && e.name || e); }
      };
    </script></body>`;
  const served = await serve(page);
  await win.loadURL(served.url);
  // A COPY NEEDS A FOCUSED FRAME. Without this the selection exists and `copy()` reaches nothing,
  // which reads exactly like a broken clipboard.
  win.webContents.focus();

  // THE PAGE'S OWN COPY BUTTON, pressed the way a person presses it — inside a user gesture,
  // because the clipboard API refuses outside one and that refusal would look like the bug.
  clipboard.writeText("UNTOUCHED");
  await win.webContents.executeJavaScript(`document.getElementById("b").click(); true`);
  await new Promise((r) => setTimeout(r, 600));
  out.pageButton = {
    api: await win.webContents.executeJavaScript(`window.result.api || null`),
    landed: clipboard.readText(),
    asked: [...new Set(asked)],
    checked: [...new Set(checked)],
  };

  // ---- 3 · THE SELECTION PATH — what ⌘C would reach if a menu delivered it -------------------
  clipboard.writeText("UNTOUCHED");
  await win.webContents.executeJavaScript(`
    (() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("t"));
      getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()`);
  win.webContents.copy();
  await new Promise((r) => setTimeout(r, 300));
  out.selection = { landed: clipboard.readText() };

  // ---- 4 · THE SHELL'S ACTUAL SHAPE: a chrome renderer AND a WebContentsView ------------------
  //
  // Scenarios 1-3 pass in a plain window, so the mechanism is fine and the fault has to be
  // something THIS browser does differently. It hosts pages in a `WebContentsView` layered over a
  // chrome page — two webContents in one window — and ⌘C is delivered by the application menu's
  // copy ROLE, which acts on whichever one holds focus. Nothing in the shell focuses a tab's view
  // when it is activated, so "copy does not work on any website" would follow exactly.
  const { WebContentsView } = require("electron");
  const shell = new BrowserWindow({ width: 900, height: 600, show: false });
  await shell.loadURL("data:text/html,<body style='background:#111'>chrome</body>");
  const view = new WebContentsView({});
  shell.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 44, width: 900, height: 556 });
  await view.webContents.loadURL(served.url);
  await view.webContents.executeJavaScript(`
    (() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("t"));
      getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()`);

  // The menu item ⌘C actually fires. Found by role rather than by label, because the label is
  // localised and the role is not.
  const editCopy = (() => {
    const m = Menu.getApplicationMenu();
    for (const item of (m?.items || [])) for (const sub of (item.submenu?.items || [])) if (sub.role === "copy") return sub;
    return null;
  })();

  // (a) THE CHROME HOLDS FOCUS — the state the shell is in after any chrome interaction, and the
  //     state it is in at boot, since nothing ever hands focus to the page.
  shell.webContents.focus();
  clipboard.writeText("UNTOUCHED");
  try { editCopy && editCopy.click(); } catch {}
  await new Promise((r) => setTimeout(r, 300));
  const chromeFocused = clipboard.readText();

  // (b) THE PAGE HOLDS FOCUS — what one `view.webContents.focus()` on activation would give.
  view.webContents.focus();
  clipboard.writeText("UNTOUCHED");
  try { editCopy && editCopy.click(); } catch {}
  await new Promise((r) => setTimeout(r, 300));
  const viewFocused = clipboard.readText();

  // WHICH CONTENTS HOLDS THE SELECTION, asked directly — so "the menu missed" can be told apart
  // from "nothing had a selection". Each contents is asked to copy on its own.
  clipboard.writeText("UNTOUCHED");
  shell.webContents.copy();
  await new Promise((r) => setTimeout(r, 200));
  const chromeCopyVerb = clipboard.readText();
  clipboard.writeText("UNTOUCHED");
  view.webContents.copy();
  await new Promise((r) => setTimeout(r, 200));
  const viewCopyVerb = clipboard.readText();

  // ...AND WHETHER ELECTRON CAN EVEN NAME THE RIGHT TARGET. This is what a fix has to stand on:
  // an Edit menu whose items resolve the focused CONTENTS rather than the focused WINDOW.
  const { webContents } = require("electron");
  view.webContents.focus();
  const focused = webContents.getFocusedWebContents();
  out.twoContents = {
    chromeFocused, viewFocused, hasCopyItem: !!editCopy,
    chromeCopyVerb, viewCopyVerb,
    focusedIsTheView: !!focused && focused.id === view.webContents.id,
    focusedIsChrome: !!focused && focused.id === shell.webContents.id,
    focusedResolves: !!focused,
  };

  // ---- 5 · THE FIX: AN AIMED MENU, in the same two-contents window ---------------------------
  // Scenario 4 is the "before" and it fails for a reason no page is responsible for. This is the
  // same window, the same selection, and the same act — pressing Copy in the Edit menu — with the
  // item resolving its own target instead of relying on a role to guess which contents is meant.
  const em = require("./edit-menu.cjs");
  // `focusedOverride` and `editing` exist so the two branches that CANNOT be produced in a hidden
  // window — where getFocusedWebContents() is always null — are still driven against real
  // contents rather than asserted in the abstract.
  const aim = (verb, focusedOverride, editing) => {
    let focused = null;
    try { focused = webContents.getFocusedWebContents() || null; } catch {}
    const focusedId = focusedOverride !== undefined ? focusedOverride : (focused ? focused.id : null);
    const id = em.resolveEditTarget({
      focused: focusedId,
      chrome: shell.webContents.id,
      active: view.webContents.id,
      chromeEditing: !!editing,
    });
    const target = [focused, view.webContents, shell.webContents].find((wc) => wc && wc.id === id);
    if (target && typeof target[verb] === "function") target[verb]();
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate(em.buildTemplate({ verb: aim, appName: "autobot" })));
  const aimedCopy = (() => {
    const m = Menu.getApplicationMenu();
    for (const item of (m?.items || [])) for (const sub of (item.submenu?.items || [])) if (sub.label === "Copy") return sub;
    return null;
  })();
  // The selection is still in the view from scenario 4; re-assert it so this scenario does not
  // quietly depend on the one above having left the right state.
  await view.webContents.executeJavaScript(`
    (() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("t"));
      getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()`);
  clipboard.writeText("UNTOUCHED");
  try { aimedCopy && aimedCopy.click(); } catch {}
  await new Promise((r) => setTimeout(r, 400));
  out.aimed = { hasItem: !!aimedCopy, landed: clipboard.readText() };

  // ---- 6 · THE CHROME HOLDING FOCUS IS NOT THE CHROME BEING TYPED IN -------------------------
  // The hole the first fix still had, and the reason copy could stay broken after it:
  // getFocusedWebContents() answers with the CHROME whenever he has touched the browser's
  // interface, which is most of the time. Trusting that aimed every ⌘C at a renderer with no
  // selection — the original bug wearing the fix's clothes.
  const reselect = () => view.webContents.executeJavaScript(`
    (() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("t"));
      getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()`);

  await reselect();
  clipboard.writeText("UNTOUCHED");
  aim("copy", shell.webContents.id, false);     // chrome focused, NOT editing
  await new Promise((r) => setTimeout(r, 300));
  const chromeFocusedNotEditing = clipboard.readText();

  await reselect();
  clipboard.writeText("UNTOUCHED");
  aim("copy", shell.webContents.id, true);      // he is typing a url — the chrome keeps its copy
  await new Promise((r) => setTimeout(r, 300));
  const chromeEditing = clipboard.readText();

  out.chromeFocus = { chromeFocusedNotEditing, chromeEditing };

  // ---- the verdict ---------------------------------------------------------------------------
  const v = {
    // The one that explains "doesn't work on ANY website".
    editMenuDeliversCopy: out.menu.exists && out.menu.roles.length > 0,
    // The page's own button reached the clipboard.
    pageCopyButtonWorks: out.pageButton.landed === "FROM-THE-PAGE-BUTTON",
    // A selection can be copied by the verb the menu would call.
    selectionCopies: out.selection.landed === "PAGE-TEXT-TO-COPY",
    // THE ONE THAT MATTERS: ⌘C reaches the PAGE in a window shaped like the shell's.
    // The page's own contents CAN copy — so whatever is wrong is about which contents is asked.
    theViewCanCopyWhenAskedDirectly: out.twoContents.viewCopyVerb === "PAGE-TEXT-TO-COPY",
    // THE FAULT, HELD: a role-built Copy reaches neither contents in a two-contents window. Kept
    // as a live condition rather than a comment, so the day it starts working we find out.
    roleBasedCopyMissesThePage: out.twoContents.viewFocused !== "PAGE-TEXT-TO-COPY",
    // THE FIX: an aimed Copy lands the page's selection with nothing focused at all.
    aimedCopyReachesThePage: out.aimed.landed === "PAGE-TEXT-TO-COPY",
    // THE SECOND HOLE, CLOSED: the chrome owning the window is not a reason to copy nothing...
    chromeFocusedStillCopiesThePage: out.chromeFocus.chromeFocusedNotEditing === "PAGE-TEXT-TO-COPY",
    // ...but the address box being TYPED IN keeps its own copy, or ⌘A there would select the site.
    chromeEditingKeepsItsOwnCopy: out.chromeFocus.chromeEditing === "UNTOUCHED",
  };
  const pass = Object.values(v).every(ok);
  console.log("CLIPBOARD:", pass ? "PASS" : "FAIL", JSON.stringify(v));
  console.log("  menu    :", JSON.stringify(out.menu));
  console.log("  button  :", JSON.stringify(out.pageButton));
  console.log("  selection:", JSON.stringify(out.selection));
  console.log("  2 contents:", JSON.stringify(out.twoContents));
  console.log("  aimed   :", JSON.stringify(out.aimed));
  console.log("  chromefx:", JSON.stringify(out.chromeFocus));
  try { served.srv.close(); } catch {}
  app.exit(pass ? 0 : 1);
});
