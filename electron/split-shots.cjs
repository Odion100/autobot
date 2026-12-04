// shots:split — PHOTOGRAPH THE SPLIT, because arithmetic cannot tell you whether a rail landed on
// the right half of the window.
//
// tests/panes.js pins the model and the geometry. This is the other half: the REAL chrome bundle,
// fed a crafted state, drawing the surfaces that only exist while a split is live — a rail above
// each area, the backdrop pictures under a drag, the top strip collapsed to "two areas · one set".
//
// IT CANNOT BE DONE IN A SECOND SHELL. With another shell holding the ports, a new instance's
// chrome renderer never loads at all and its main-process timers stop (both traced — see the
// surface smoke). And it must not be done by driving his window, which he is working in. So this
// is a plain BrowserWindow over `ui/dist` with a stubbed bridge: it answers LAYOUT AND RENDER and
// says nothing about the verbs.
//
//   AUTOBOT_SHELL_SHOW=0 electron electron/split-shots.cjs
const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, ipcMain } = require("electron");

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const W = 1400, H = 900, STRIP_H = 44, RAIL_H = 32, GUTTER = 6;

const panes = require("./panes.cjs");

// The scene the chrome is asked to draw. Built with the SAME geometry the shell ships, so a
// mistake in that arithmetic shows up here as a misplaced rail rather than being hidden by a
// second copy made for the test.
function scene({ split, dragging }) {
  const box = { x: 0, y: STRIP_H, width: W, height: H - STRIP_H };
  const r = panes.paneRects(box, split);
  const tab = (id, pane, title, url) => ({
    id, pane, kind: "web", appId: null, title, url, favicon: null,
    loading: false, canGoBack: false, canGoForward: false, zoom: 100,
  });
  return {
    activeId: 1,
    activeIdB: split ? 3 : null,
    split,
    rects: { a: r.a, b: r.b, railH: RAIL_H, gutter: GUTTER },
    agentsOpen: false,
    agentsWidth: 380,
    fullScreen: false,
    tabs: split
      ? [tab(1, 0, "SystemView", "http://localhost:3000/specs/systemview-test"),
         tab(2, 0, "DigitalOcean", "https://cloud.digitalocean.com/droplets"),
         tab(3, 1, "Google", "https://console.cloud.google.com/"),
         tab(4, 1, "new tab", "file:///Users/x/autobot/electron/home-c.html")]
      : [tab(1, 0, "SystemView", "http://localhost:3000/specs/systemview-test"),
         tab(2, 0, "DigitalOcean", "https://cloud.digitalocean.com/droplets")],
    apps: [],
    dragging: !!dragging,
  };
}

let current = scene({ split: null });
ipcMain.on("shot:state", (e) => { e.returnValue = current; });

// WAIT FOR THE CONDITION, NEVER FOR A CLOCK. A hidden window's renderer is THROTTLED — React
// schedules its paint through a timer, so a fixed sleep can expire before the first render even
// with a second of slack. Measured here: a 1200ms wait found zero tabs and the very next call,
// milliseconds later, found both. A smoke that reads too early does not fail honestly; it reports
// an empty surface and reads exactly like a bug in the surface.
const waitFor = async (win, js, what, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    try { if (await win.webContents.executeJavaScript(js)) return true; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  console.log(`  [waitFor] gave up on: ${what}`);
  return false;
};

const shot = async (win, name) => {
  const img = await win.webContents.capturePage();
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `split-${name}.png`);
  fs.writeFileSync(file, img.toPNG());
  return file;
};

// Reading the rendered DOM is what turns a picture into an assertion: a screenshot shows a human
// something is wrong, a measurement says WHAT.
const measure = (win) => win.webContents.executeJavaScript(`(() => {
  const box = (sel) => { const n = document.querySelector(sel); if (!n) return null;
    const r = n.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const rails = [...document.querySelectorAll(".pane-rail")].map((n) => {
    const r = n.getBoundingClientRect();
    return { pane: n.dataset.railpane, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
             chips: [...n.querySelectorAll(".strip-tab .tab-title")].map((t) => t.textContent) };
  });
  return {
    rails,
    // a wider net, so "zero chips in the strip" can be told from "zero chips anywhere" — the
    // first is a layout bug, the second is a page that never got its state
    anyChips: document.querySelectorAll(".strip-tab").length,
    sawState: !!document.querySelector(".top-strip"),
    topStripTabs: [...document.querySelectorAll(".top-strip .strip-tabs .strip-tab")].length,
    // THE CONTROLS IN THE TOP ROW MUST NOT SIT ON EACH OTHER. A picture showed the way-back
    // button with the + drawn through it; boxes say by how much, and which one moved.
    topRow: [".split-note", ".unsplit-btn", ".new-tab"].map((sel) => {
      const n = document.querySelector(sel);
      if (!n) return { sel, missing: true };
      const r = n.getBoundingClientRect();
      return { sel, x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right) };
    }),
    unsplitBtn: !!document.querySelector(".unsplit-btn"),
    divider: box(".split-divider"),
    backdrops: [...document.querySelectorAll(".drag-backdrop img")].map((n) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }),
  };
})()`);

app.whenReady().then(async () => {
  try { require("electron").powerSaveBlocker.start("prevent-app-suspension"); } catch {}
  const win = new BrowserWindow({
    width: W, height: H, show: false,
    webPreferences: { preload: path.join(__dirname, "split-shots-preload.cjs"), sandbox: false },
  });
  const dist = path.join(__dirname, "ui/dist/index.html");
  if (!fs.existsSync(dist)) { console.log("SPLITSHOTS: FAIL — no ui/dist, run npm run ui:build"); app.exit(2); return; }
  win.webContents.on("console-message", (_e, lvl, msg) => { if (lvl >= 2) console.log("  [renderer]", msg.slice(0, 200)); });
  win.webContents.on("render-process-gone", (_e, d) => console.log("  [renderer gone]", JSON.stringify(d)));
  await win.loadFile(dist);

  const out = { files: [] };

  // ---- 1 · one area, unchanged ---------------------------------------------------------------
  // RELOADED LIKE THE OTHERS. The first measurement used the initial load and came back with zero
  // chips, which is either a broken single-area strip or a race against React's first paint — and
  // those are different bugs. Measuring every scene the same way removes the difference.
  await waitFor(win, `document.querySelectorAll(".strip-tab").length === 2`, "two chips in the single rail");
  out.files.push(await shot(win, "1-one-area"));
  out.one = await measure(win);

  // ---- 2 · two areas, each with its own rail --------------------------------------------------
  current = scene({ split: { side: "right", ratio: 0.5 } });
  await win.webContents.reload();
  await waitFor(win, `document.querySelectorAll(".pane-rail").length === 2`, "a rail above each area");
  out.files.push(await shot(win, "2-two-areas"));
  out.two = await measure(win);
  out.whyNarrow = await win.webContents.executeJavaScript(`(() => {
    const b = document.querySelector(".unsplit-btn"), n = document.querySelector(".split-note");
    if (!b) return "no button";
    const cs = getComputedStyle(b), ps = getComputedStyle(n);
    return { text: JSON.stringify(b.textContent), scrollW: b.scrollWidth, clientW: b.clientWidth,
             flex: cs.flex, white: cs.whiteSpace, font: cs.fontSize, pad: cs.padding,
             parentFlex: ps.flex, parentW: Math.round(n.getBoundingClientRect().width), parentOverflow: ps.overflowX };
  })()`).catch((e) => String(e));


  // ---- 3 · stacked, which is the other axis ---------------------------------------------------
  current = scene({ split: { side: "bottom", ratio: 0.5 } });
  await win.webContents.reload();
  await waitFor(win, `(() => { const r = [...document.querySelectorAll(".pane-rail")]; return r.length === 2 && r[0].getBoundingClientRect().y !== r[1].getBoundingClientRect().y; })()`, "two rails, stacked");
  out.files.push(await shot(win, "3-stacked"));
  out.stacked = await measure(win);

  // ---- the verdict ----------------------------------------------------------------------------
  const r = panes.paneRects({ x: 0, y: STRIP_H, width: W, height: H - STRIP_H }, { side: "right", ratio: 0.5 });
  const near = (a, b, slack = 2) => Math.abs(a - b) <= slack;
  const railA = (out.two.rails || []).find((x) => x.pane === "0");
  const railB = (out.two.rails || []).find((x) => x.pane === "1");
  // NOTHING IN THE TOP ROW IS CLIPPED. `.top-strip button` sizes every button there to a 28px
  // square because every control up there had been an icon; a labelled one inherits that and its
  // text spills out from under the button beside it — scrollWidth 70 inside clientWidth 28, which
  // a screenshot shows and a layout assertion would otherwise sail straight past.
  const w = out.whyNarrow || {};
  const v = {
    wayBackIsNotClipped: typeof w.scrollW === "number" && w.scrollW <= w.clientW,
    oneAreaHasNoRails: out.one.rails.length === 0 && out.one.topStripTabs === 2,
    oneAreaOffersNoUnsplit: out.one.unsplitBtn === false,
    // TWO RAILS, ONE PER AREA, each listing only its own tabs.
    twoRails: (out.two.rails || []).length === 2,
    railsSitOnTheirOwnAreas: !!railA && !!railB &&
      near(railA.x, r.a.x) && near(railA.w, r.a.width) && near(railA.y, r.a.y) &&
      near(railB.x, r.b.x) && near(railB.w, r.b.width) && near(railB.y, r.b.y),
    railHeightIsReserved: !!railA && near(railA.h, RAIL_H),
    eachRailListsItsOwn: !!railA && !!railB && railA.chips.length === 2 && railB.chips.length === 2 &&
      railA.chips.join() !== railB.chips.join(),
    // ...and the top strip stops listing tabs, keeping only the way back.
    topStripCollapses: out.two.topStripTabs === 0 && out.two.unsplitBtn === true,
    // The divider is IN the gutter, not beside it.
    dividerInTheGutter: !!out.two.divider && near(out.two.divider.x, r.a.x + r.a.width) && near(out.two.divider.w, GUTTER),
    stackedRailsStack: (out.stacked.rails || []).length === 2 &&
      out.stacked.rails[0].y !== out.stacked.rails[1].y &&
      near(out.stacked.rails[0].x, out.stacked.rails[1].x),
  };
  const ok = Object.values(v).every(Boolean);
  out.verdict = { ...v, ok };
  fs.writeFileSync(path.join(OUT, "split-shots.json"), JSON.stringify(out, null, 2));
  console.log("SPLITSHOTS:", ok ? "PASS" : "FAIL", JSON.stringify(v));
  console.log("  way back :", JSON.stringify(out.whyNarrow));
  console.log("  one area :", JSON.stringify(out.one));
  console.log("  two areas:", JSON.stringify(out.two));
  console.log("  stacked  :", JSON.stringify(out.stacked.rails));
  console.log("  files    :", out.files.join("\n             "));
  app.exit(ok ? 0 : 1);
});
