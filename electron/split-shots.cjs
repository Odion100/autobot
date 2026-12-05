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
function scene({ split, dragging, sets, activeSet, tabs }) {
  const box = { x: 0, y: STRIP_H, width: W, height: H - STRIP_H };
  const r = panes.paneRects(box, split);
  const tab = (id, pane, title, url, set = 1) => ({
    id, pane, set, kind: "web", appId: null, title, url, favicon: null,
    loading: false, canGoBack: false, canGoForward: false, zoom: 100,
  });
  const defaultTabs = split
    ? [tab(1, 0, "SystemView", "http://localhost:3000/specs/systemview-test"),
       tab(2, 0, "DigitalOcean", "https://cloud.digitalocean.com/droplets"),
       tab(3, 1, "Google", "https://console.cloud.google.com/"),
       tab(4, 1, "new tab", "file:///Users/x/autobot/electron/home-c.html")]
    : [tab(1, 0, "SystemView", "http://localhost:3000/specs/systemview-test"),
       tab(2, 0, "DigitalOcean", "https://cloud.digitalocean.com/droplets")];
  const all = (tabs || defaultTabs).map((t) => ({ ...t, set: t.set == null ? 1 : t.set }));
  const here = all.filter((t) => t.set === (activeSet || 1));
  return {
    activeSet: activeSet || 1,
    sets: sets || [{ id: 1, name: "main", count: all.length }],
    activeId: (here.find((t) => (t.pane || 0) === 0) || here[0] || {}).id ?? null,
    activeIdB: split ? (here.find((t) => (t.pane || 0) === 1) || {}).id ?? null : null,
    split,
    rects: { a: r.a, b: r.b, railH: RAIL_H, gutter: GUTTER },
    agentsOpen: false,
    agentsWidth: 380,
    fullScreen: false,
    tabs: all,
    apps: [],
    dragging: !!dragging,
  };
}

let current = scene({ split: null });
ipcMain.on("shot:state", (e) => { e.returnValue = current; });

// STAND-IN PAGE PICTURES. Main sends real captures; what matters here is that the chrome paints
// whatever it is given at the rectangles it is given, so these are flat colours — unmistakable in
// a screenshot, and impossible to confuse with a page that merely failed to hide.
const swatch = (hex) => {
  const { nativeImage } = require("electron");
  const w = 64, h = 40, px = Buffer.alloc(w * h * 4);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < w * h; i++) { px[i * 4] = b; px[i * 4 + 1] = g; px[i * 4 + 2] = r; px[i * 4 + 3] = 255; }
  return nativeImage.createFromBuffer(px, { width: w, height: h }).toDataURL();
};
let shotsReply = [];
ipcMain.on("shot:shots", (e) => { e.returnValue = shotsReply; });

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
    const nav = n.querySelector(".navbar");
    const input = n.querySelector(".url-input");
    const firstChip = n.querySelector(".strip-tab");
    return { pane: n.dataset.railpane, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
             chips: [...n.querySelectorAll(".strip-tab .tab-title")].map((t) => t.textContent),
             // THE SAME MEASUREMENT THAT CAUGHT THE TOP STRIP'S + TWICE, now for the rails: the
             // distance from the last tab to the +. Presence assertions cannot see this at all.
             plusGap: (() => {
               const cs = [...n.querySelectorAll(".strip-tab")];
               const plus = n.querySelector(".pane-rail-new");
               if (!cs.length || !plus) return null;
               return Math.round(plus.getBoundingClientRect().left - cs[cs.length - 1].getBoundingClientRect().right);
             })(),
             // THE ADDRESS BOX FOR THIS AREA — present, what it SAYS, how wide, and whether its
             // text is cut off. Presence alone would have passed with the box 40px wide showing
             // "http://l…", which is the fault this suite exists to catch rather than repeat.
             nav: nav ? (() => { const b = nav.getBoundingClientRect(); return {
               navpane: nav.dataset.navpane,
               x: Math.round(b.x), w: Math.round(b.width), right: Math.round(b.right),
               value: input ? input.value : null,
               inputW: input ? Math.round(input.getBoundingClientRect().width) : null,
               clipped: input ? input.scrollWidth > input.clientWidth + 1 : null,
               // CLIPPING A LONG URL IS NORMAL — every browser does it, and the tail is the part
               // nobody reads. What a narrow box owes is the part at the FRONT: the host. So
               // measure the host in the input's own font rather than asserting "never clipped",
               // which went red on the localhost:3000/specs path with the box working fine.
               // (NO BACKTICKS IN HERE — this comment lives inside a template literal, and the
               // pair that quoted that path closed it. The file then failed to PARSE, electron
               // threw during load, and the only symptom was a run that produced no verdict at
               // 0% CPU — which reads exactly like the App Nap stall documented elsewhere. It
               // cost four runs and a wrong diagnosis.)
               hostFits: (() => {
                 if (!input || !input.value) return null;
                 let host; try { host = new URL(input.value).host; } catch { return null; }
                 const cs = getComputedStyle(input);
                 // MEASURED WITH A SPAN, NOT A CANVAS. A 2d context in a hidden, throttled
                 // renderer never came back — the suite sat at 0% CPU with no output, which is
                 // indistinguishable from the macOS throttle that stalls a second shell. A span
                 // needs no graphics context and lays out in the same pass as everything else.
                 const probe = document.createElement("span");
                 probe.textContent = host;
                 probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre;" +
                   "font:" + cs.font + ";font-family:" + cs.fontFamily + ";font-size:" + cs.fontSize;
                 document.body.appendChild(probe);
                 const need = probe.getBoundingClientRect().width;
                 probe.remove();
                 const have = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
                 return { host, need: Math.round(need), have: Math.round(have), fits: need <= have };
               })(),
               // ...and it must not be drawn ON the tabs. A box and a chip can each measure
               // perfectly and still overlap; only the gap between them says so.
               gapToFirstChip: firstChip ? Math.round(firstChip.getBoundingClientRect().left - b.right) : null,
             }; })() : null };
  });
  return {
    rails,
    // a wider net, so "zero chips in the strip" can be told from "zero chips anywhere" — the
    // first is a layout bug, the second is a page that never got its state
    anyChips: document.querySelectorAll(".strip-tab").length,
    setChips: document.querySelectorAll(".set-chip").length,
    // THE DOOR OUT OF ONE SET. With a single set the whole bar is display:none, so the only thing
    // standing between him and a second one is this icon — if it ever hides with the bar, sets
    // become unreachable and the feature silently ceases to exist.
    newSetBtn: !!document.querySelector(".top-strip .set-new"),
    // THE NEW-TAB + MUST STAY BESIDE THE TABS. Twice now a flex change has sent it to the far end
    // of the row, and both times every assertion passed and the screenshot showed it instantly.
    // The gap between the last chip and the + is the measurement that would have caught it.
    plusGap: (() => {
      const chips = [...document.querySelectorAll(".top-strip .strip-tabs .strip-tab")];
      const plus = document.querySelector(".top-strip .new-tab");
      if (!chips.length || !plus) return null;
      return Math.round(plus.getBoundingClientRect().left - chips[chips.length - 1].getBoundingClientRect().right);
    })(),
    // THE TOP ADDRESS BOX — it is the whole window's while there is one area, and it stands down
    // when there are two, where pane A's own rail carries one instead.
    topNav: (() => {
      const n = document.querySelector(".top-strip .navbar");
      if (!n) return null;
      const i = n.querySelector(".url-input");
      const b = n.getBoundingClientRect();
      return { x: Math.round(b.x), w: Math.round(b.width), value: i ? i.value : null };
    })(),
    setLabel: !!document.querySelector(".set-bar-label"),
    topPlus: !!document.querySelector(".top-strip .new-tab"),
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

  // ---- 4 · A DRAG, WITH THE PAGES STILL VISIBLE UNDER IT --------------------------------------
  // The thing he actually reported. Every scene above renders with no drag in flight, so the
  // backdrop had never been drawn at all — "it works" would have been my word for it.
  current = scene({ split: { side: "right", ratio: 0.5 } });
  const dragRects = panes.paneRects({ x: 0, y: STRIP_H, width: W, height: H - STRIP_H }, { side: "right", ratio: 0.5 });
  shotsReply = [
    { rect: dragRects.a, src: swatch("#2d6cdf") },
    { rect: dragRects.b, src: swatch("#1f8f5f") },
  ];
  await win.webContents.reload();
  await waitFor(win, `document.querySelectorAll(".pane-rail").length === 2`, "two rails before the drag");

  // A REAL GESTURE, not a state flag: press a chip in the first rail and move the pointer over the
  // second area, exactly as his hand would. The chrome arms on pointerdown and only begins the
  // drag once the pointer has travelled more than 10px.
  out.drag = await win.webContents.executeJavaScript(`(async () => {
    const chip = document.querySelector('.pane-rail[data-railpane="0"] .strip-tab');
    if (!chip) return { error: "no chip in the first rail" };
    const r = chip.getBoundingClientRect();
    const at = (type, x, y, target) => (target || window).dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true }));
    at("pointerdown", r.x + 20, r.y + 14, chip);
    at("pointermove", r.x + 40, r.y + 20);           // past the 10px threshold — the drag begins
    await new Promise((res) => setTimeout(res, 300)); // let the bridge answer with the pictures
    at("pointermove", 1050, 400);                     // now over the SECOND area
    await new Promise((res) => setTimeout(res, 200));
    const imgs = [...document.querySelectorAll(".drag-backdrop img")].map((n) => {
      const b = n.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), src: n.src.slice(0, 22) };
    });
    const hl = document.querySelector(".pane-drop");
    const hb = hl && hl.getBoundingClientRect();
    return {
      imgs,
      dimmedChip: !!document.querySelector(".strip-tab.dragging"),
      highlight: hb ? { x: Math.round(hb.x), w: Math.round(hb.width) } : null,
      hotRail: !!document.querySelector('.pane-rail.hot[data-railpane="1"]'),
    };
  })()`).catch((e) => ({ error: String(e) }));
  out.files.push(await shot(win, "4-dragging"));
  // release, so the scene does not sit mid-gesture in anything that reads it later
  await win.webContents.executeJavaScript(`window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })); true`);

  // ---- 5 · THE FIRST PULL, from a single row of tabs ------------------------------------------
  // The case that had never been photographed, and the only drag with nothing underneath it before
  // the backdrop existed — so it was the one where an opaque overlay went unnoticed. His report:
  // "the first initial pull still blinds you, still cannot see."
  current = scene({ split: null });
  const whole = { x: 0, y: STRIP_H, width: W, height: H - STRIP_H };
  shotsReply = [{ rect: whole, src: swatch("#2d6cdf") }];
  await win.webContents.reload();
  await waitFor(win, `document.querySelectorAll(".strip-tab").length === 2`, "a single rail before the first pull");
  out.firstPull = await win.webContents.executeJavaScript(`(async () => {
    const chip = document.querySelector(".top-strip .strip-tab");
    if (!chip) return { error: "no chip in the single rail" };
    const r = chip.getBoundingClientRect();
    const at = (type, x, y, target) => (target || window).dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true }));
    at("pointerdown", r.x + 20, r.y + 14, chip);
    at("pointermove", r.x + 40, r.y + 20);
    await new Promise((res) => setTimeout(res, 300));
    at("pointermove", 1100, 500);                    // over the "side by side" zone
    await new Promise((res) => setTimeout(res, 200));
    const ov = document.querySelector(".split-overlay");
    const img = document.querySelector(".drag-backdrop img");
    const ib = img && img.getBoundingClientRect();
    // ALPHA IS THE ASSERTION. "An overlay is present" was already true while he could see nothing
    // through it — what has to be checked is whether it is SEE-THROUGH.
    const bg = ov ? getComputedStyle(ov).backgroundColor : null;
    const alpha = bg && bg.startsWith("rgba") ? Number(bg.split(",").pop().replace(")", "").trim())
                : bg && bg !== "transparent" ? 1 : 0;
    return {
      overlay: !!ov, overlayBg: bg, overlayAlpha: alpha,
      zones: document.querySelectorAll(".drop-zone").length,
      hot: !!document.querySelector(".drop-zone.hot"),
      backdrop: ib ? { x: Math.round(ib.x), y: Math.round(ib.y), w: Math.round(ib.width), h: Math.round(ib.height) } : null,
    };
  })()`).catch((e) => ({ error: String(e) }));
  out.files.push(await shot(win, "5-first-pull"));
  await win.webContents.executeJavaScript(`window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })); true`);

  // ---- 6 & 7 · TWO SETS, AND THE SPLIT STAYS IN THE ONE IT BELONGS TO -------------------------
  // "If I was to switch into another set, I could only have the split here and I could have
  // another set where there's no split." The model half is tests/sets.js; what these answer is
  // whether the window DRAWS it — the rails showing only this set's tabs, and the other set's pile
  // still visible as a count rather than forgotten.
  const twoSets = [{ id: 1, name: "work", count: 4 }, { id: 2, name: "junk", count: 3 }];
  const everyTab = [
    { id: 1, pane: 0, set: 1 }, { id: 2, pane: 0, set: 1 }, { id: 3, pane: 1, set: 1 }, { id: 4, pane: 1, set: 1 },
    { id: 5, pane: 0, set: 2 }, { id: 6, pane: 0, set: 2 }, { id: 7, pane: 0, set: 2 },
  ].map((t, i) => ({
    ...t, kind: "web", appId: null, favicon: null, loading: false, canGoBack: false, canGoForward: false, zoom: 100,
    title: `page ${i + 1}`, url: `https://site${i + 1}.example/`,
  }));

  shotsReply = [];
  current = scene({ split: { side: "right", ratio: 0.5 }, sets: twoSets, activeSet: 1, tabs: everyTab });
  await win.webContents.reload();
  await waitFor(win, `document.querySelectorAll(".set-chip").length === 2`, "two set chips");
  out.files.push(await shot(win, "6-work-set-split"));
  const readSets = () => win.webContents.executeJavaScript(`(() => ({
    chips: [...document.querySelectorAll(".set-chip")].map((n) => ({
      id: n.dataset.setid, name: (n.querySelector(".set-name") || {}).textContent,
      count: (n.querySelector(".set-count") || {}).textContent, active: n.classList.contains("active"),
    })),
    railChips: [...document.querySelectorAll(".pane-rail .strip-tab")].length,
    topChips: [...document.querySelectorAll(".top-strip .strip-tabs .strip-tab")].length,
    rails: document.querySelectorAll(".pane-rail").length,
  }))()`);
  out.setsWork = await readSets();

  current = scene({ split: null, sets: twoSets, activeSet: 2, tabs: everyTab });
  await win.webContents.reload();
  await waitFor(win, `document.querySelectorAll(".set-chip").length === 2`, "two set chips in the other set");
  out.files.push(await shot(win, "7-junk-set-no-split"));
  out.setsJunk = await readSets();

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
  const d = out.drag || {};
  const f = out.firstPull || {};
  const sw = out.setsWork || {}, sj = out.setsJunk || {};
  const v = {
    // A chip per set, each carrying the count of what is parked in it, and the one he is in marked.
    setBarNamesEverySet: (sw.chips || []).length === 2 &&
      sw.chips[0].name === "work" && sw.chips[1].name === "junk" &&
      sw.chips[0].count === "4" && sw.chips[1].count === "3",
    setBarMarksTheOneHeIsIn: (sw.chips || []).filter((c) => c.active).length === 1 && sw.chips[0].active === true &&
      (sj.chips || []).filter((c) => c.active).length === 1 && sj.chips[1].active === true,
    // ONLY THIS SET'S TABS ARE DRAWN — the other set's three are a number, not a row of chips.
    // ONE SET SHOWS NO SET UI AT ALL — scenes 1-5 all run with a single set, so this asserts the
    // absence across every one of them rather than in a scene built to prove it.
    oneSetShowsNoSetChips: (out.one.setChips === 0) && out.one.setLabel === false,
    newTabPlusStaysWithTheTabs: typeof out.one.plusGap === "number" && out.one.plusGap >= 0 && out.one.plusGap < 40,
    oneSetStillOffersASecond: out.one.newSetBtn === true && out.two.newSetBtn === true,
    railsShowOnlyThisSet: sw.rails === 2 && sw.railChips === 4,
    // ...AND THE SPLIT DID NOT FOLLOW HIM. The junk set draws one rail in the top strip, no panes.
    // AND THE + GOES WHEN THE TABS GO: "there shouldn't be a plus button up top if it splits to
    // the bottom."
    noTopPlusWhileSplit: out.two.topPlus === false && out.one.topPlus === true,
    theSplitStaysInItsOwnSet: sj.rails === 0 && sj.topChips === 3,
    // THE FIRST PULL IS NOT BLIND: the page is painted under the zones, and the sheet over it is
    // see-through rather than the flat surface colour it used to be.
    firstPullShowsThePage: !!f.backdrop && near(f.backdrop.w, whole.width) && near(f.backdrop.h, whole.height),
    firstPullOverlayIsSeeThrough: f.overlay === true && typeof f.overlayAlpha === "number" && f.overlayAlpha < 0.5,
    firstPullStillOffersBothZones: f.zones === 2 && f.hot === true,
    // THE COMPLAINT, ANSWERED: both pages are on screen while the drag is in flight, each filling
    // its own area — not a blank window with an overlay floating in it.
    pagesVisibleWhileDragging: Array.isArray(d.imgs) && d.imgs.length === 2 &&
      near(d.imgs[0].x, dragRects.a.x) && near(d.imgs[0].w, dragRects.a.width) &&
      near(d.imgs[1].x, dragRects.b.x) && near(d.imgs[1].w, dragRects.b.width),
    dragMarksItsSource: d.dimmedChip === true,
    dropTargetIsTheAreaUnderThePointer: !!d.highlight && near(d.highlight.x, dragRects.b.x) && d.hotRail === true,
    wayBackIsNotClipped: typeof w.scrollW === "number" && w.scrollW <= w.clientW,
    oneAreaHasNoRails: out.one.rails.length === 0 && out.one.topStripTabs === 2,
    oneAreaOffersNoUnsplit: out.one.unsplitBtn === false,
    // TWO RAILS, ONE PER AREA, each listing only its own tabs.
    twoRails: (out.two.rails || []).length === 2,
    railsSitOnTheirOwnAreas: !!railA && !!railB &&
      near(railA.x, r.a.x) && near(railA.w, r.a.width) && near(railA.y, r.a.y) &&
      near(railB.x, r.b.x) && near(railB.w, r.b.width) && near(railB.y, r.b.y),
    railHeightIsReserved: !!railA && near(railA.h, RAIL_H),
    // "WHEN YOU DO SPLIT YOU DON'T HAVE A URL BOX FOR THE OTHER TABS." Both areas carry one...
    eachAreaHasItsOwnAddress: !!railA?.nav && !!railB?.nav &&
      railA.nav.navpane === "0" && railB.nav.navpane === "1",
    // ...AND EACH SHOWS ITS OWN PAGE, which is the half that would still be broken if both boxes
    // were drawn from `state.activeId` the way the single one was.
    eachAddressCarriesItsOwnUrl:
      railA?.nav?.value === "http://localhost:3000/specs/systemview-test" &&
      railB?.nav?.value === "https://console.cloud.google.com/",
    // A BOX THAT IS PRESENT AND UNREADABLE IS NOT A BOX. Measured in the input's own font: the
    // host fits in both areas, with room left over. (The tail of a long path is clipped, as it is
    // in every browser and as it is in the top strip — that is not the thing being asserted.)
    railAddressShowsItsHost: railA?.nav?.hostFits?.fits === true && railB?.nav?.hostFits?.fits === true &&
      railA.nav.inputW > 100 && railB.nav.inputW > 100,
    // ...AND THE RAIL'S + STAYS BESIDE ITS TABS, by the same rule and the same measurement as the
    // top strip's: "the space grows from the right side towards the left instead of having empty
    // space." It sat ~570px away from the last chip in a half-width rail.
    railPlusStaysWithTheTabs: typeof railA?.plusGap === "number" && railA.plusGap >= 0 && railA.plusGap < 40 &&
      typeof railB?.plusGap === "number" && railB.plusGap >= 0 && railB.plusGap < 40,
    railAddressClearsTheTabs: typeof railA?.nav?.gapToFirstChip === "number" &&
      railA.nav.gapToFirstChip >= 0 && railA.nav.gapToFirstChip < 40 &&
      railB.nav.gapToFirstChip >= 0 && railB.nav.gapToFirstChip < 40,
    // ONE BOX PER PAGE. Whole: the top strip has it. Split: it stands down, so pane A is not
    // addressed twice by two boxes that can disagree.
    topAddressStandsDownWhenSplit: out.two.topNav === null,
    oneAreaKeepsTheTopAddress: !!out.one.topNav &&
      out.one.topNav.value === "http://localhost:3000/specs/systemview-test",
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
  console.log("  drag     :", JSON.stringify(out.drag));
  console.log("  1st pull :", JSON.stringify(out.firstPull));
  console.log("  sets     :", JSON.stringify({ work: out.setsWork, junk: out.setsJunk }));
  console.log("  one area :", JSON.stringify(out.one));
  console.log("  two areas:", JSON.stringify(out.two));
  console.log("  address  :", JSON.stringify({ top1: out.one.topNav, top2: out.two.topNav,
    railA: (out.two.rails[0] || {}).nav, railB: (out.two.rails[1] || {}).nav }));
  console.log("  rail plus:", JSON.stringify((out.two.rails || []).map((r) => ({ pane: r.pane, plusGap: r.plusGap }))));
  console.log("  stacked  :", JSON.stringify(out.stacked.rails));
  console.log("  files    :", out.files.join("\n             "));
  app.exit(ok ? 0 : 1);
});
