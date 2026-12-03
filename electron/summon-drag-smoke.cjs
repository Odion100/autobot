// smoke:summon-drag — THE SHELL IS THE ONLY THING THAT MOVES A SUMMONED FRAME, AND THAT IS A
// MEASUREMENT RATHER THAN A PREFERENCE.
//
// The frame is sized to its component exactly (no minimum — see summon.cjs), so it is SMALL, and a
// drag of any speed takes the pointer outside it almost immediately. The obvious conclusion is that
// the host page then receives the pointer events and the shell needs its own tracker in the page to
// finish the gesture. That is what this file was written to prove, and the measurement said no:
//
//     press inside the frame, move 320px out of it
//       host page (the shell's isolated world) : pointermove 0, pointerdown 0, pointerup 0
//       the frame's own document               : pointermove 8, ALL EIGHT outside its own box
//       control, press on the host page        : pointermove 5   (the listener was never the issue)
//
// The browser's mouse capture keeps the WHOLE gesture with the frame that received the mousedown.
// So the host-side tracker could not fire, ever, and the frame keeps emitting deltas for the entire
// drag — including the part outside itself, the only part anyone was worried about. The tracker was
// removed, and what this smoke now pins is the consequence:
//
//   · every `sv:drag` {phase:"move"} delta is applied EXACTLY, including a long run of them;
//   · the shell's record cannot go stale, because nothing else writes the element's position — so a
//     reposition never snaps the frame back to somewhere it has not been;
//   · NOTHING of ours is left listening in the page. A capture-phase pointermove listener in a page
//     the user is only lending us is a cost even when it is correct, and this asserts there is none;
//   · `end` with no `move` before it (a click on the handle) is a no-op, not a throw or a jump;
//   · a drag that runs off the viewport edge is settled back inside it by `end`.
//
// AND THE CROSS-FRAME MEASUREMENT IS RE-RUN HERE, not just cited. It is the reason the shell's drag
// looks the way it does, so if a future Electron changes mouse capture this goes red and says why,
// rather than leaving a comment that quietly stops being true.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "summon-drag.json");
const WORLD = 0x5f;

// A tall, plain page with something under the frame, so a tracker that outlives its drag has
// something to visibly interfere with.
const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>a page being browsed</title>
<style>body{margin:0;height:3000px;font:14px system-ui}</style></head>
<body><h1>an ordinary page</h1><p id="under">text the user is reading</p></body></html>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const out = {};
  const hostServer = http.createServer((_q, r) => { r.setHeader("content-type", "text/html"); r.end(HOST_PAGE); });
  await new Promise((r) => hostServer.listen(0, "127.0.0.1", r));
  const hostPort = hostServer.address().port;

  let summoner = null;
  const transport = require("./summonServer.cjs")({
    onEvent: (token, type, detail) => { try { summoner && summoner.onFrameEvent(token, type, detail); } catch {} },
  });
  const summonPort = await transport.start();

  // NO PRELOAD, and the window must be SHOWN: sendInputEvent is delivered to a real window's input
  // path, and a hidden window has nowhere to deliver it. (This is the one smoke that cannot run
  // fully headless, and saying so beats a green run that pressed nothing.)
  const win = new BrowserWindow({ width: 1100, height: 760, show: true, webPreferences: {} });
  await win.loadURL(`http://127.0.0.1:${hostPort}/`);
  await sleep(400);

  const VIEW = { x: 0, y: 0, width: 1100, height: 760 };
  const tab = { id: 1, kind: "web", appId: null, view: { webContents: win.webContents } };
  summoner = require("./summon.cjs")({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => [],
    bounds: () => VIEW,
    server: transport,
  });

  // sv-button needs no agent and no bridge — a drag failure here is the SEAM's, which is the thing
  // under test.
  const res = summoner.summon(tab, { tag: "sv-button", attrs: { label: "drag me" } }, 300, 200);
  const token = res && res.token;
  out.summon = res;
  await sleep(2200); // the bundle loads and the first footprint lands

  // Where the element actually is, read from the page rather than from our own bookkeeping.
  const box = () =>
    win.webContents.executeJavaScript(`(() => {
       const el = document.getElementById(${JSON.stringify(res.frameId)});
       if (!el) return null;
       const r = el.getBoundingClientRect();
       return { left: Math.round(r.left), top: Math.round(r.top),
                w: Math.round(r.width), h: Math.round(r.height) };
     })()`).catch(() => null);

  out.placed = await box();

  // ---- 1 · A MOVE WHILE THE POINTER IS INSIDE: the shell applies the component's delta ----------
  const before = await box();
  summoner.onFrameEvent(token, "sv:drag", { phase: "move", dx: 60, dy: 40 });
  await sleep(250);
  const afterMove = await box();
  out.insideMove = {
    before, after: afterMove,
    dx: afterMove && before ? afterMove.left - before.left : null,
    dy: afterMove && before ? afterMove.top - before.top : null,
  };

  // ---- 2 · A LONG RUN OF DELTAS LANDS EXACTLY -------------------------------------------------
  // Thirty small moves, the way a real drag arrives: the failure this catches is rounding or a
  // dropped event accumulating into a frame that lags the cursor by a few pixels per drag.
  const runStart = await box();
  for (let i = 0; i < 30; i += 1) summoner.onFrameEvent(token, "sv:drag", { phase: "move", dx: 7, dy: 4 });
  await sleep(400);
  const runEnd = await box();
  out.longRun = {
    start: runStart, end: runEnd, moves: 30,
    dx: runEnd.left - runStart.left, dy: runEnd.top - runStart.top,
    exact: runEnd.left - runStart.left === 210 && runEnd.top - runStart.top === 120,
  };

  // ---- 3 · WHO ACTUALLY RECEIVES A CROSS-FRAME DRAG -------------------------------------------
  // The measurement the design rests on, re-run rather than cited. Counters go into the shell's own
  // isolated world and into the frame's document; then a REAL pointer is pressed inside the frame
  // and moved far outside it.
  //
  // (Real input, deliberately. `element.dispatchEvent` skips hit-testing entirely, so a synthesised
  // drag test passes against a control no cursor can use — a mistake that has cost a day before.)
  await win.webContents
    .executeJavaScriptInIsolatedWorld(WORLD, [{ code: `
       window.__hostSaw = { move: 0, down: 0, up: 0 };
       addEventListener("pointermove", () => window.__hostSaw.move++, true);
       addEventListener("pointerdown", () => window.__hostSaw.down++, true);
       addEventListener("pointerup", () => window.__hostSaw.up++, true);
       true` }])
    .catch(() => {});
  const sub = (win.webContents.mainFrame.frames || []).find((f) => f.url.includes(`:${summonPort}/`));
  if (sub)
    await sub
      .executeJavaScript(`(() => {
         window.__frameSaw = { move: 0, outside: 0 };
         addEventListener("pointermove", (e) => {
           window.__frameSaw.move++;
           const r = document.documentElement.getBoundingClientRect();
           if (e.clientX < 0 || e.clientY < 0 || e.clientX > r.width || e.clientY > r.height)
             window.__frameSaw.outside++;
         }, true);
         true
       })()`)
      .catch(() => {});

  const grab = await box();
  const from = { x: grab.left + Math.round(grab.w / 2), y: grab.top + Math.round(grab.h / 2) };
  win.webContents.sendInputEvent({ type: "mouseDown", x: from.x, y: from.y, button: "left", clickCount: 1 });
  await sleep(60);
  for (let i = 1; i <= 8; i += 1) {
    win.webContents.sendInputEvent({ type: "mouseMove", x: from.x + i * 40, y: from.y + i * 25 });
    await sleep(40);
  }
  win.webContents.sendInputEvent({ type: "mouseUp", x: from.x + 320, y: from.y + 200, button: "left", clickCount: 1 });
  await sleep(150);

  out.whoSawTheDrag = {
    host: await win.webContents
      .executeJavaScriptInIsolatedWorld(WORLD, [{ code: `JSON.stringify(window.__hostSaw)` }])
      .then((v) => JSON.parse(v))
      .catch(() => null),
    frame: sub
      ? await sub.executeJavaScript(`JSON.stringify(window.__frameSaw)`).then((v) => JSON.parse(v)).catch(() => null)
      : null,
  };

  // CONTROL — the same gesture pressed on the host page, so a host count of zero above means
  // "capture kept it in the frame" and not "the listener never worked".
  win.webContents.sendInputEvent({ type: "mouseDown", x: 60, y: 620, button: "left", clickCount: 1 });
  for (let i = 1; i <= 5; i += 1) { win.webContents.sendInputEvent({ type: "mouseMove", x: 60 + i * 30, y: 620 }); await sleep(40); }
  win.webContents.sendInputEvent({ type: "mouseUp", x: 210, y: 620, button: "left", clickCount: 1 });
  await sleep(150);
  out.control = await win.webContents
    .executeJavaScriptInIsolatedWorld(WORLD, [{ code: `JSON.stringify(window.__hostSaw)` }])
    .then((v) => JSON.parse(v))
    .catch(() => null);

  // NOTHING OF OURS IS LISTENING IN HIS PAGE for a drag. (`__hostSaw` above is this smoke's own
  // probe, not the shell's — the shell must leave no mover behind.)
  out.noTrackerInstalled = await win.webContents
    .executeJavaScriptInIsolatedWorld(WORLD, [{ code: `typeof window.__svDrag === "undefined" || window.__svDrag === null` }])
    .catch(() => null);

  // ---- 3b · THE RECORD IS AUTHORITATIVE ------------------------------------------------------
  // Re-report the SAME footprint, which calls place() and rewrites position from the shell's record.
  // Nothing may move: if anything other than the shell had written the element's position, this is
  // where the frame would snap away from where the user left it.
  const atEnd = await box();
  summoner.onFrameEvent(token, "sv:footprint", { width: atEnd.w, height: atEnd.h });
  await sleep(300);
  const afterReplace = await box();
  out.recordFresh = {
    atEnd, afterReplace,
    drift: { left: afterReplace.left - atEnd.left, top: afterReplace.top - atEnd.top },
  };

  // ---- 3c · A DRAG OFF THE EDGE IS SETTLED BACK ----------------------------------------------
  summoner.onFrameEvent(token, "sv:drag", { phase: "start" });
  for (let i = 0; i < 40; i += 1) summoner.onFrameEvent(token, "sv:drag", { phase: "move", dx: 60, dy: 40 });
  await sleep(300);
  summoner.onFrameEvent(token, "sv:drag", { phase: "end" });
  await sleep(300);
  const settled = await box();
  out.settled = {
    box: settled, view: VIEW,
    inside: settled.left >= 0 && settled.top >= 0 &&
            settled.left + settled.w <= VIEW.width && settled.top + settled.h <= VIEW.height,
  };

  // ---- 4 · `end` WITH NO `move` BEFORE IT ------------------------------------------------------
  // A click on the drag handle. It must not throw, must not install anything, and must not move.
  const quiet = await box();
  let threw = null;
  try { summoner.onFrameEvent(token, "sv:drag", { phase: "end" }); } catch (e) { threw = String((e && e.message) || e); }
  await sleep(250);
  const afterBareEnd = await box();
  out.bareEnd = {
    threw, before: quiet, after: afterBareEnd,
    still: !!(afterBareEnd && quiet && afterBareEnd.left === quiet.left && afterBareEnd.top === quiet.top),
  };

  // ---- 5 · ...AND A MOVE AFTER THE DRAG IS OVER MUST NOT MOVE ANYTHING -------------------------
  // The failure this guards is the nastiest of the three: a tracker that survived its drag turns an
  // ordinary mouse movement over the page into a frame that follows the cursor.
  const resting = await box();
  win.webContents.sendInputEvent({ type: "mouseMove", x: resting.left - 200, y: resting.top + 240 });
  await sleep(150);
  win.webContents.sendInputEvent({ type: "mouseMove", x: 40, y: 600 });
  await sleep(200);
  const afterIdleMove = await box();
  out.idleMove = {
    resting, after: afterIdleMove,
    still: !!(afterIdleMove && resting && afterIdleMove.left === resting.left && afterIdleMove.top === resting.top),
  };

  summoner.dismiss(token);
  await sleep(200);
  out.dismissed = await win.webContents
    .executeJavaScript(`!document.getElementById(${JSON.stringify(res.frameId)})`)
    .catch(() => null);

  const v = {
    // the component's own deltas are applied exactly — one of them, and thirty of them
    insideMoveExact: out.insideMove.dx === 60 && out.insideMove.dy === 40,
    longRunExact: out.longRun.exact,
    // THE MEASUREMENT THE DESIGN RESTS ON: capture keeps a cross-frame drag in the frame
    hostSawNothing: !!(out.whoSawTheDrag.host && out.whoSawTheDrag.host.move === 0 && out.whoSawTheDrag.host.down === 0),
    frameSawItAll: !!(out.whoSawTheDrag.frame && out.whoSawTheDrag.frame.move >= 8 && out.whoSawTheDrag.frame.outside >= 8),
    // ...and the control that stops the line above meaning "the listener was broken"
    controlProvesTheListener: !!(out.control && out.control.move >= 5 && out.control.down >= 1),
    // nothing of the shell's is left listening in a page it was only lent
    noTrackerInstalled: out.noTrackerInstalled === true,
    // the shell is the only mover, so a reposition never snaps the frame away from the user
    recordNotStale: out.recordFresh.drift.left === 0 && out.recordFresh.drift.top === 0,
    settledInsideViewport: out.settled.inside,
    bareEndIsNoOp: out.bareEnd.threw === null && out.bareEnd.still,
    idleMoveIgnored: out.idleMove.still,
    removed: out.dismissed === true,
  };
  const ok = Object.values(v).every(Boolean);
  out.verdict = { ...v, ok };

  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  console.log("SUMMONDRAG:", ok ? "PASS" : "FAIL", JSON.stringify(v));
  console.log("  inside move:", JSON.stringify(out.insideMove));
  console.log("  long run:", JSON.stringify(out.longRun));
  console.log("  who saw the drag:", JSON.stringify(out.whoSawTheDrag), "| control:", JSON.stringify(out.control));
  console.log("  settled:", JSON.stringify(out.settled));
  console.log("  record:", JSON.stringify(out.recordFresh), "| no tracker:", out.noTrackerInstalled);
  console.log("  bare end:", JSON.stringify(out.bareEnd), "| idle move:", JSON.stringify(out.idleMove));
  hostServer.close();
  transport.stop();
  app.exit(ok ? 0 : 1);
});
