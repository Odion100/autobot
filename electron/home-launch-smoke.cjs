// smoke:home-launch — THE LAUNCH ANIMATION HAS TO PUT THE PAGE BACK.
//
// His report: "it does this animation and it kind of feels like you go into it… it mutes the
// colours. And the problem is it doesn't reset. So everything is kind of muted. I can tell when I
// open a new page for a new tab, it looks brighter."
//
// THE REASON IT STUCK IS THE REASON IT IS EASY TO MISS: opening an app does not reload the landing
// page. The shell keeps that tab ALIVE and parks it off-screen (main.cjs's keep-warm, so coming
// back is a reposition rather than a re-raster) — so anything the page did to itself on the way out
// is still done when he comes back, for the life of the tab. Nothing in a single page load can show
// this; you have to launch, then look again.
//
// So this drives the real launcher in each candidate and then asserts the page is back to itself.
// It is a regression class, not one bug: any landing page that dims, scales or fades on the way out
// owes the same cleanup, and a new variant will be checked by this without anyone remembering to.
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");

const { APPS } = require("./apps/registry.cjs");
const opened = [];
ipcMain.handle("tabs", (_e, verb, payload) => {
  if (verb === "state") return { apps: APPS };
  // The page asks the shell to open an app; the shell would then put another tab in front. Here we
  // only record it — what matters is what the page does to ITSELF on the way out.
  if (verb === "openApp") opened.push((payload && payload.appId) || "?");
  return { ok: true };
});
ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });
ipcMain.on("home:version", (e) => { e.returnValue = "c"; }); // retired with the variants; answers a stale page
ipcMain.handle("home:nodes", () => ({ known: null })); // main's own truth today: no node registry exists
ipcMain.handle("home:layout", () => ({ positions: {} })); // no saved placements — the page draws its stations

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "home-launch.json");
// One home — home-n1, the Stellar OS node view (his call 2026-12-29).
const PAGES = ["home-n1.html"];

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180, height: 820, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "home-preload.cjs"), contextIsolation: true, sandbox: false },
  });

  const results = [];
  for (const page of PAGES) {
    opened.length = 0;
    await win.loadFile(path.join(__dirname, page));
    await new Promise((r) => setTimeout(r, 1200));

    // WHAT THE PAGE LOOKS LIKE BEFORE ANYONE TOUCHES IT — the baseline every assertion below is
    // measured against. Taken from the live cascade rather than from the stylesheet, because the
    // question is what is ON SCREEN, and a rule that exists is not a rule that applies.
    const look = () =>
      win.webContents.executeJavaScript(`(() => {
         const stage = document.querySelector(".stage") || document.body;
         const cs = getComputedStyle(stage);
         return {
           bodyClass: document.body.className || "",
           opacity: cs.opacity,
           transform: cs.transform,
           engaged: document.querySelectorAll(".engaged").length,
         };
       })()`);

    const before = await look();

    // Press the first launcher the page offers. Each candidate builds its own, so this finds the
    // thing a human would click rather than assuming a shared class.
    // EVERY CANDIDATE'S LAUNCHER, and the list is checked rather than assumed. The first version of
    // this selector missed B entirely — it reported PASS for a page it had never pressed, which is
    // the worst kind of green: a page with a broken reset would have been declared fine. If none
    // matches, that is reported as a FAILURE to exercise, not as a pass.
    const pressed = await win.webContents
      .executeJavaScript(`(() => {
         const el = document.querySelector(".vessel, .berth, .app[role=button], .app:not(.ghost)");
         if (!el) return null;
         el.click();
         return el.className || el.tagName;
       })()`)
      .catch(() => null);

    // Long enough for the departure (340ms) AND the cleanup that follows it (900ms), with room to
    // spare: this process is throttled hard while another shell holds the foreground.
    await new Promise((r) => setTimeout(r, 3000));
    const after = await look();

    const launched = opened.length > 0;
    // A page whose launcher was never found is UNTESTED, and an untested page must not report a
    // pass — otherwise this smoke quietly shrinks as candidates change.
    const exercised = !!pressed;
    // THE ASSERTION IS "BACK TO THE BASELINE", not "the class is gone". A page could clear its class
    // and still be left scaled or faded by an inline style, which is the same bug wearing different
    // clothes, and it would photograph identically.
    const reset =
      after.bodyClass === before.bodyClass &&
      after.opacity === before.opacity &&
      after.transform === before.transform &&
      after.engaged === 0;

    results.push({ page, pressed, exercised, launched, reset: reset && exercised, rawReset: reset, before, after });
  }

  const ok = results.every((r) => r.exercised && r.reset);
  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(results, null, 2)); } catch {}
  for (const r of results)
    console.log(
      `  ${r.reset ? "PASS" : r.exercised ? "FAIL" : "NOT EXERCISED — no launcher matched"}  ${r.page}: pressed=${r.pressed || "nothing"} launched=${r.launched}` +
        `  before[class="${r.before.bodyClass}" op=${r.before.opacity}] after[class="${r.after.bodyClass}" op=${r.after.opacity} engaged=${r.after.engaged}]`
    );
  console.log("HOMELAUNCH:", ok ? "PASS" : "FAIL");
  app.exit(ok ? 0 : 1);
});
