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
  // Every drag delta the component actually emits, kept so a failure can say WHY rather than only
  // that the frame did not move far enough.
  const emittedDrags = [];
  const transport = require("./summonServer.cjs")({
    onEvent: (token, type, detail) => {
      if (type === "sv:drag") emittedDrags.push(`${detail.phase}:${detail.dx || 0},${detail.dy || 0}`);
      try { summoner && summoner.onFrameEvent(token, type, detail); } catch {}
    },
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

  // WAIT FOR THE COMPONENT TO ACTUALLY BE THERE, AND SAY SO IF IT NEVER IS.
  //
  // This was a fixed 2.2s sleep, which is a guess about how long a bundle takes to load — and the
  // guess is wrong exactly when the machine is busy, which is also when somebody is most likely to
  // be running this. Measured: a run where the sleep expired first left the frame at its DEFAULT
  // 380x520, the vertical drag then clamped against the viewport, and the smoke reported FAIL on a
  // seam that was working perfectly. A test that cannot tell "broken" from "I never got to it"
  // reports the first and means the second.
  const DEFAULT = { w: 380, h: 520 };
  let mounted = false;
  for (let i = 0; i < 40 && !mounted; i += 1) {
    await sleep(400);
    const b = await win.webContents
      .executeJavaScript(`(() => {
         const el = document.getElementById(${JSON.stringify(res.frameId)});
         if (!el) return null;
         const r = el.getBoundingClientRect();
         return [Math.round(r.width), Math.round(r.height)];
       })()`)
      .catch(() => null);
    // The frame is sized to the component once its footprint lands, so a size that is no longer the
    // shell's opening guess IS the signal that the component rendered and reported.
    mounted = !!(b && (b[0] !== DEFAULT.w || b[1] !== DEFAULT.h));
  }
  out.mounted = mounted;
  if (!mounted) {
    console.log("SUMMONDRAG: NOT RUN — the component never reported a footprint, so nothing below was exercised.");
    console.log("  The frame sat at the shell's default 380x520. Usually the bundle not loading, or this process");
    console.log("  throttled behind a foreground app. Re-run it with the machine idle.");
    try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify({ mounted: false }, null, 2)); } catch {}
    hostServer.close();
    transport.stop();
    app.exit(2);
    return;
  }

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
  // COUNT ONLY THE POINTS WE INJECTED, because a REAL cursor is also on this screen.
  //
  // This smoke needs a visible window (sendInputEvent is delivered to a real window's input path),
  // which means the machine's actual mouse generates pointer events into the same counters. It was
  // green all night while nobody was at the keyboard and went red the moment somebody was: the host
  // page recorded 24 moves it never received from this test, and the frame recorded 27 with ZERO
  // outside its own box — the signature of a cursor resting on it rather than of a 320px drag.
  //
  // A count is therefore not evidence. The INJECTED COORDINATES are: every point this file sends is
  // known exactly, so each side records the points it saw and the assertion asks whether OUR points
  // arrived there. A stray real move lands on some other pixel and is ignored by construction,
  // which makes the measurement valid whether or not the machine is in use.
  await win.webContents
    .executeJavaScriptInIsolatedWorld(WORLD, [{ code: `
       window.__hostSaw = { pts: [], down: 0, up: 0 };
       addEventListener("pointermove", (e) => window.__hostSaw.pts.push(e.clientX + "," + e.clientY), true);
       addEventListener("pointerdown", () => window.__hostSaw.down++, true);
       addEventListener("pointerup", () => window.__hostSaw.up++, true);
       true` }])
    .catch(() => {});
  const sub = (win.webContents.mainFrame.frames || []).find((f) => f.url.includes(`:${summonPort}/`));
  if (sub)
    await sub
      .executeJavaScript(`(() => {
         // The frame sees its own coordinate space, so what arrives here is the injected page point
         // MINUS the frame's offset. Recorded raw and converted on the host side, where the offset
         // is known — converting in here would bake this smoke's arithmetic into the thing measured.
         window.__frameSaw = { pts: [], outside: 0 };
         addEventListener("pointermove", (e) => {
           window.__frameSaw.pts.push(e.clientX + "," + e.clientY);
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
  const injected = [];
  for (let i = 1; i <= 8; i += 1) {
    const pt = { x: from.x + i * 40, y: from.y + i * 25 };
    injected.push(pt);
    win.webContents.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
    await sleep(40);
  }
  // The same points as the FRAME would see them: page coordinates minus the frame's own offset.
  const ourPointsInFrame = injected.map((pt) => `${pt.x - grab.left},${pt.y - grab.top}`);
  const ourPointsInPage = injected.map((pt) => `${pt.x},${pt.y}`);
  // HOW MANY OF THOSE ARE GENUINELY BEYOND THE FRAME'S EDGE, computed from the geometry rather than
  // written down. This was a literal 8 — calibrated to a frame that happened to be 83x31 — and it
  // went red the day the component gained a wrapper and became 108x66, because the first point of
  // the drag now lands INSIDE the larger box. The measurement was right and the magic number was
  // stale, which is the most annoying kind of red: nothing is broken and something says it is.
  const expectedOutside = injected.filter(
    (pt) => pt.x - grab.left > grab.w || pt.y - grab.top > grab.h || pt.x < grab.left || pt.y < grab.top
  ).length;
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
  const controlPoints = [];
  for (let i = 1; i <= 5; i += 1) {
    const pt = { x: 60 + i * 30, y: 620 };
    controlPoints.push(`${pt.x},${pt.y}`);
    win.webContents.sendInputEvent({ type: "mouseMove", x: pt.x, y: pt.y });
    await sleep(40);
  }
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

  // ---- 6 · THE WHOLE GESTURE, FROM THE REAL HANDLE -------------------------------------------
  // Everything above drives `onFrameEvent` directly, which proves the SHELL's half and enters below
  // the user's hand. This is the span nothing else tests: a real pointer pressed on sv-frame's own
  // drag bar, through the component's handler, out over the token'd channel, into the shell, and
  // the iframe in the host page actually moves. My own rule, aimed at my own mark — a claim opening
  // "When a user drags…" discharged by evidence entering below the handle leaves a gap exactly the
  // width of the gesture.
  emittedDrags.length = 0; // only this gesture's
  const beforeHandle = await box();
  const bar = sub
    ? await sub
        .executeJavaScript(`(() => {
           const f = document.querySelector("sv-frame");
           const el = f && f.shadowRoot && f.shadowRoot.querySelector(".sv-frame__bar");
           if (!el) return null;
           const r = el.getBoundingClientRect();
           return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
         })()`)
        .catch(() => null)
    : null;

  if (bar && beforeHandle) {
    // the handle's point in PAGE coordinates — the frame's offset plus its own box
    const from = { x: beforeHandle.left + bar.x, y: beforeHandle.top + bar.y };
    // DRIVEN BY CDP, NOT sendInputEvent, AND THE REASON IS A MEASUREMENT.
    //
    // The handle measures its delta in SCREEN coordinates, because that is the only reference the
    // frame's own movement does not shift. `sendInputEvent` populates clientX/clientY/pageX/pageY
    // and leaves screenX/screenY at 0,0 — measured: four injected moves arrived as
    // client [150,130] [200,160] [250,190] [300,220] with screen [0,0] every time. So every delta a
    // screen-based handler computes from it is zero, and this case would report a dead handle
    // forever while the product was fine. A FALSE RED caused by the instrument, which is the exact
    // thing the inadmissible outcome exists for — but better than excusing it is using a tool that
    // can actually drive the thing: CDP's Input.dispatchMouseEvent DOES populate screen coords
    // (same four moves: screen [614,421] [664,451] [714,481] [764,511], deltas exact).
    //
    // DRAG BACK TOWARD THE ORIGIN, not away from it. By this point the earlier cases have parked the
    // frame hard against the bottom-right corner, where `place()` clamps it to the viewport — so a
    // drag further right and down is correctly refused and this read zero movement, which looks
    // exactly like a dead handle. The clamp was doing its job; the test was pushing into a wall.
    let cdp = false;
    try { win.webContents.debugger.attach("1.3"); cdp = true; } catch {}
    const mouse = async (type, x, y) => {
      if (!cdp) return;
      await win.webContents.debugger
        .sendCommand("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 })
        .catch(() => {});
    };
    await mouse("mousePressed", from.x, from.y);
    await sleep(80);
    for (let i = 1; i <= 6; i += 1) {
      await mouse("mouseMoved", from.x - i * 25, from.y - i * 15);
      await sleep(60);
    }
    await mouse("mouseReleased", from.x - 150, from.y - 90);
    await sleep(500);
    out.drivenByCdp = cdp;
    try { win.webContents.debugger.detach(); } catch {}
  }
  const afterHandle = await box();
  out.realHandleDrag = {
    bar, before: beforeHandle, after: afterHandle, emitted: emittedDrags,
    // THE DIAGNOSIS, when it moves once and sticks. A delta measured in the FRAME's own coordinate
    // space is self-cancelling as soon as the shell moves the frame by it: the pointer's position
    // relative to the frame stops changing, so every delta after the first is zero. The reference
    // has to be something the frame's own movement does not shift.
    deadAfterFirst:
      emittedDrags.filter((d) => d.startsWith("move:")).length > 1 &&
      emittedDrags.filter((d) => d.startsWith("move:") && d !== "move:0,0").length === 1,
    dx: afterHandle && beforeHandle ? afterHandle.left - beforeHandle.left : null,
    dy: afterHandle && beforeHandle ? afterHandle.top - beforeHandle.top : null,
    // It must MOVE, and move the way the pointer went. Exact pixels are the component's arithmetic
    // and not this file's business; that it followed, and followed far, is.
    followed: !!(afterHandle && beforeHandle &&
      beforeHandle.left - afterHandle.left >= 100 && beforeHandle.top - afterHandle.top >= 50),
  };

  summoner.dismiss(token);
  await sleep(200);
  out.dismissed = await win.webContents
    .executeJavaScript(`!document.getElementById(${JSON.stringify(res.frameId)})`)
    .catch(() => null);

  // ---- IS THIS RUN EVEN ADMISSIBLE? ------------------------------------------------------------
  // THE INJECTED GESTURE SHARES ONE INPUT PIPELINE WITH THE MACHINE'S REAL MOUSE, and pointer
  // CAPTURE is global state. So a real click anywhere, while this is mid-drag, ends the capture that
  // the whole measurement depends on — and the remaining injected moves go to whatever is under
  // them instead of to the frame that received the mousedown.
  //
  // Measured, the second time this ran with somebody at the keyboard: all eight injected points
  // turned up in the HOST page's list, the frame saw only fractional coordinates from a resting
  // cursor, and a `pointerup` arrived that this file never sent. Reported as FAIL, it reads as "the
  // design is wrong" — a lie, and the more expensive direction than hanging, because somebody acts
  // on it.
  //
  // So the run DECLARES ITSELF INADMISSIBLE rather than returning a verdict about the design. The
  // assertions that drive the seam directly are unaffected and still reported; only the three that
  // need a real pointer are withheld, and they are withheld by name.
  const ourPage = new Set(ourPointsInPage);
  const hostPts = out.whoSawTheDrag.host?.pts || [];
  const framePts = out.whoSawTheDrag.frame?.pts || [];
  const foreignOnHost = hostPts.filter((pt) => !ourPage.has(pt));
  const strayRelease = (out.whoSawTheDrag.host?.up || 0) > 0; // we send no mouseUp before reading

  // AND THE OPPOSITE FAILURE, WHICH IS THE ONE THAT PASSES VACUOUSLY.
  //
  // Contamination is extra events. This is MISSING ones: throttled behind a foreground app, this
  // process delivered ONE of eight injected moves. `hostSawNothing` was then true — not because
  // capture kept the gesture in the frame, but because the gesture never happened. A test whose
  // central assertion is "X did not see our points" is satisfied by our points existing nowhere, so
  // it MUST first prove they existed somewhere.
  //
  // (I caught exactly this shape reviewing somebody else's proof hours earlier — an uncomputed
  // field making `!undefined` true — and then shipped it in my own. The check is cheap: count what
  // arrived, on either side, before reading anything into where it arrived.)
  const delivered = ourPointsInPage.filter((p, i) => hostPts.includes(p) || framePts.includes(ourPointsInFrame[i])).length;
  const controlDelivered = controlPoints.filter((p) => (out.control?.pts || []).includes(p)).length;
  const inputDropped = delivered < ourPointsInPage.length || controlDelivered < controlPoints.length;

  const contaminated = foreignOnHost.length > 0 || strayRelease || inputDropped;

  const v = {
    // the component's own deltas are applied exactly — one of them, and thirty of them
    insideMoveExact: out.insideMove.dx === 60 && out.insideMove.dy === 40,
    longRunExact: out.longRun.exact,
    // THE MEASUREMENT THE DESIGN RESTS ON: capture keeps a cross-frame drag in the frame. Asked of
    // OUR points rather than of a count, so a cursor resting on the screen cannot answer it.
    hostSawNothing: !!(
      out.whoSawTheDrag.host &&
      out.whoSawTheDrag.host.down === 0 &&
      ourPointsInPage.every((p) => !out.whoSawTheDrag.host.pts.includes(p))
    ),
    // EVERY injected point reached the frame, and the ones past its own edge are counted from the
    // geometry — so this keeps meaning the same thing whatever size the frame happens to be. The
    // property under test is that the frame goes on receiving moves it can no longer contain.
    frameSawItAll: !!(
      out.whoSawTheDrag.frame &&
      ourPointsInFrame.every((p) => out.whoSawTheDrag.frame.pts.includes(p)) &&
      expectedOutside >= 1 &&
      out.whoSawTheDrag.frame.outside >= expectedOutside
    ),
    // ...and the control that stops the line above meaning "the listener was broken"
    // The control asks for ITS OWN points by name, exactly as the line above does — otherwise it
    // would be a weaker check than the thing it exists to control for, and a stray real move could
    // satisfy it.
    controlProvesTheListener: !!(
      out.control && out.control.pts && controlPoints.every((p) => out.control.pts.includes(p))
    ),
    // nothing of the shell's is left listening in a page it was only lent
    noTrackerInstalled: out.noTrackerInstalled === true,
    // the shell is the only mover, so a reposition never snaps the frame away from the user
    recordNotStale: out.recordFresh.drift.left === 0 && out.recordFresh.drift.top === 0,
    settledInsideViewport: out.settled.inside,
    bareEndIsNoOp: out.bareEnd.threw === null && out.bareEnd.still,
    idleMoveIgnored: out.idleMove.still,
    // THE END-TO-END, and the only assertion here that starts where the user's hand does.
    realHandleMovedIt: out.realHandleDrag.followed,
    removed: out.dismissed === true,
  };
  // The three that need a real pointer; everything else drives the seam directly and stands.
  const NEEDS_A_REAL_POINTER = ["hostSawNothing", "frameSawItAll", "controlProvesTheListener", "realHandleMovedIt"];
  if (contaminated) for (const k of NEEDS_A_REAL_POINTER) v[k] = "not measured — the machine was in use";

  const judged = Object.entries(v).filter(([, val]) => typeof val === "boolean");
  const ok = judged.every(([, val]) => val);
  out.verdict = { ...v, contaminated, ok };
  out.contamination = contaminated
    ? {
        why: inputDropped
          ? "injected input was DROPPED — this process is throttled, so nothing was exercised"
          : "a real mouse was on this machine during the drag",
        delivered: `${delivered}/${ourPointsInPage.length} drag points, ${controlDelivered}/${controlPoints.length} control points`,
        foreignPointsOnHost: foreignOnHost.length,
        strayRelease,
        sample: foreignOnHost.slice(0, 4),
      }
    : null;

  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  // THREE OUTCOMES, NOT TWO. "Could not be measured" is its own answer and gets its own exit code,
  // because collapsing it into PASS hides a gap and collapsing it into FAIL invents a regression.
  console.log(
    "SUMMONDRAG:",
    contaminated ? (ok ? "PARTIAL — the real-pointer half was NOT MEASURED" : "FAIL") : ok ? "PASS" : "FAIL",
    JSON.stringify(v)
  );
  if (contaminated)
    console.log(
      "  NOT A VERDICT ON THE DESIGN —",
      JSON.stringify(out.contamination),
      "\n  Re-run it when nobody is using the screen; the seam-driven assertions above still stand."
    );
  console.log("  inside move:", JSON.stringify(out.insideMove));
  console.log("  long run:", JSON.stringify(out.longRun));
  console.log("  who saw the drag:", JSON.stringify(out.whoSawTheDrag), "| expected outside:", expectedOutside);
  console.log("  settled:", JSON.stringify(out.settled));
  console.log("  record:", JSON.stringify(out.recordFresh), "| no tracker:", out.noTrackerInstalled);
  console.log("  real handle drag:", JSON.stringify(out.realHandleDrag));
  if (out.realHandleDrag.deadAfterFirst)
    console.log("  ^ THE FRAME MOVED ONCE AND STUCK: every delta after the first is zero, which is what a",
                "\n    delta measured in the frame's own coordinate space does once the frame moves by it.");
  console.log("  bare end:", JSON.stringify(out.bareEnd), "| idle move:", JSON.stringify(out.idleMove));
  hostServer.close();
  transport.stop();
  // 0 pass · 1 fail · 2 inadmissible, so a caller can tell "it did not run" from "it is broken".
  app.exit(ok ? (contaminated ? 2 : 0) : 1);
});
