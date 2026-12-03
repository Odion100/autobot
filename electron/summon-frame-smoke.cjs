// smoke:summon-frame — THE HOST PAGE MUST NOT BE ABLE TO READ INTO WHAT WE PUT IN IT.
//
// This is RFC-083 §2's load-bearing claim, and it is the one that fails SILENTLY: a same-origin
// frame is fully readable by its host with the component still rendering perfectly, so nothing
// about the broken state looks broken. Measured earlier in `isolated-probe.cjs` — the host read a
// same-origin iframe's document straight out. The node test can only assert that two origins
// differ; only a real page can assert that the browser actually refuses.
//
// It also proves the rest of the loop end to end with a component that needs NO agent bridge
// (sv-button), which is deliberate: it separates "does the transport work" from "does the chat
// work", and those have failed independently all day.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "summon-frame.json");

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>an ordinary page</title></head>
<body><h1>a page that never declared anything</h1></body></html>`;

app.whenReady().then(async () => {
  const out = {};
  const hostServer = http.createServer((_q, r) => { r.setHeader("content-type", "text/html"); r.end(HOST_PAGE); });
  await new Promise((r) => hostServer.listen(0, "127.0.0.1", r));
  const hostPort = hostServer.address().port;

  const events = [];
  let summoner = null;
  // A FAKE SUBSTRATE, and the distinction matters. Faking a session to claim "the live chat works"
  // would prove the fake — that road was tried and abandoned earlier today. What is under test here
  // is the BRIDGE: does a chat mounted in a summoned frame clear its host gate, call open, receive
  // its backlog, and render a pushed event? Those are the transport's job. Whether a real Claude
  // session answers is the shell's, and no harness can stand in for it.
  let pushEvent = null;
  const fakeAgent = {
    list: () => [{ key: "autobot:probe", projectCode: "autobot", sessionId: "probe-1" }],
    open: async (opts) => ({ key: `${opts.projectCode}:probe` }),
    history: () => [{ kind: "text", role: "user", text: "a line from the backlog" }],
    send: () => {},
    interrupt: () => {},
    answerPermission: () => {},
    subscribe: (_key, cb) => { pushEvent = cb; return () => { pushEvent = null; }; },
  };

  const transport = require("./summonServer.cjs")({
    agent: fakeAgent,
    onEvent: (token, type, detail) => {
      events.push({ type, detail });
      try { summoner && summoner.onFrameEvent(token, type, detail); } catch {}
    },
  });
  const summonPort = await transport.start();
  out.origins = { host: `http://127.0.0.1:${hostPort}`, summon: `http://127.0.0.1:${summonPort}` };
  out.originsDiffer = hostPort !== summonPort;

  // NO PRELOAD — a page the shell never prepared for, which is the whole case.
  const win = new BrowserWindow({ width: 1100, height: 760, show: false });
  await win.loadURL(`http://127.0.0.1:${hostPort}/`);
  await new Promise((r) => setTimeout(r, 300));

  const tab = { id: 1, kind: "web", appId: null, view: { webContents: win.webContents } };
  summoner = require("./summon.cjs")({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => [],
    bounds: () => ({ x: 0, y: 0, width: 1100, height: 760 }),
    server: transport,
  });

  // sv-button needs no agent, no hub and no bridge — so a failure here is the TRANSPORT's, which is
  // exactly the thing under test.
  const res = summoner.summon(tab, { tag: "sv-button", attrs: { label: "summoned" } }, 120, 90);
  out.summon = res;
  await new Promise((r) => setTimeout(r, 2500));

  // ---- what the HOST page can see ----------------------------------------------------------------
  out.host = await win.webContents
    .executeJavaScript(`(() => {
       const f = document.querySelector("iframe[id^=sv-summoned-]");
       if (!f) return { frame: false };
       const r = f.getBoundingClientRect();
       let reach = null;
       // THE ASSERTION. A cross-origin frame must throw here; a same-origin one hands the host the
       // whole document, and everything still looks fine on screen.
       try { reach = "READ: " + String(f.contentWindow.document.title); }
       catch (e) { reach = "BLOCKED: " + (e && e.name); }
       let reachWindow = null;
       try { reachWindow = "READ: " + typeof f.contentWindow.__summoned; }
       catch (e) { reachWindow = "BLOCKED: " + (e && e.name); }
       return { frame: true, src: f.src, box: [Math.round(r.width), Math.round(r.height)],
                pos: [Math.round(r.left), Math.round(r.top)], reach, reachWindow };
     })()`)
    .catch((e) => ({ error: String((e && e.message) || e) }));

  // ---- and what is actually inside it -------------------------------------------------------------
  const sub = (win.webContents.mainFrame.frames || []).find((f) => f.url.includes(`:${summonPort}/`));
  // EVERY FRAMED SUMMON IS WRAPPED IN sv-frame NOW, so the component is a child of the wrapper's
  // shadow root rather than of the document — and the chrome the wrapper adds is the thing worth
  // asserting, because it is what a component that implements NOTHING gets for free.
  out.inside = sub
    ? await sub
        .executeJavaScript(`(() => {
           const frame = document.querySelector("sv-frame");
           const sr = frame && frame.shadowRoot;
           const el = sr && sr.querySelector("sv-button");
           const box = document.body.getBoundingClientRect();
           return {
             wrapped: !!frame,
             mounted: !!el,
             // the wrapper forces hosted on what it mounts — the component renders in flow and
             // brings no chrome of its own
             hosted: el ? el.hasAttribute("hosted") : null,
             label: el ? el.getAttribute("label") : null,
             shadow: el ? !!el.shadowRoot : null,
             // THE CHROME, which is the whole of Odion's redirect: a handle to drag it by and a
             // close, on a component (sv-button) that emits nothing and knows nothing about either.
             handle: !!(sr && sr.querySelector(".sv-frame__bar")),
             close: !!(sr && sr.querySelector(".sv-frame__close")),
             bodyBox: [Math.ceil(box.width), Math.ceil(box.height)],
           };
         })()`)
        .catch((e) => ({ error: String((e && e.message) || e) }))
    : { error: "the summon frame is not among the page's subframes" };

  out.events = events.map((e) => e.type);
  out.footprint = events.find((e) => e.type === "sv:footprint") || null;

  // ---- THE FRAME FITS THE COMPONENT, AND NEVER COVERS THE PAGE ----------------------------------
  // Two bounds, one question asked of two components, and both have already been got wrong here:
  //   · a frame LARGER THAN ITS COMPONENT leaves a transparent edge lying over the host page and
  //     swallowing every click that lands on it. Measured at 29px, from a well-meant minimum size —
  //     an invisible rectangle intercepting input is the reported bug in miniature.
  //   · a frame larger than the WINDOW is a component covering the page it was summoned into. The
  //     shell clamps what it GRANTS rather than obeying the report, and the clamp is deliberately
  //     not applied where the component measures (that would feed the ceiling back into the number
  //     being read, and the frame would settle a resize late on every open, or oscillate).
  const fitted = await win.webContents
    .executeJavaScript(`(() => {
       const f = document.querySelector("iframe[id^=sv-summoned-]");
       const b = f.getBoundingClientRect();
       const inner = ${JSON.stringify((out.inside && out.inside.bodyBox) || null)};
       return { frame: [Math.round(b.width), Math.round(b.height)], inner };
     })()`)
    .catch(() => null);
  summoner.onFrameEvent(res.token, "sv:footprint", { width: 99999, height: 99999 });
  await new Promise((r) => setTimeout(r, 400));
  const clamped = await win.webContents
    .executeJavaScript(`(() => {
       const f = document.querySelector("iframe[id^=sv-summoned-]");
       const b = f.getBoundingClientRect();
       return { w: Math.round(b.width), h: Math.round(b.height),
                left: Math.round(b.left), top: Math.round(b.top) };
     })()`)
    .catch(() => null);
  out.fit = {
    fitted,
    // exact: the frame is the component's own box, with no slack in either direction
    exact: !!(fitted && fitted.inner && fitted.frame[0] === fitted.inner[0] && fitted.frame[1] === fitted.inner[1]),
    clamped,
    // and an absurd report is refused rather than obeyed — inside the viewport, both axes
    withinViewport: !!(clamped && clamped.w <= 1100 && clamped.h <= 760 &&
                       clamped.left >= 0 && clamped.top >= 0 &&
                       clamped.left + clamped.w <= 1100 && clamped.top + clamped.h <= 760),
  };
  // put it back, so the dismissal assertions below run against the real thing
  if (fitted && fitted.inner)
    summoner.onFrameEvent(res.token, "sv:footprint", { width: fitted.inner[0], height: fitted.inner[1] });
  await new Promise((r) => setTimeout(r, 300));

  // ---- THE CHAT, OVER THE BRIDGE -----------------------------------------------------------------
  const chat = summoner.summon(tab, { tag: "sv-agent-chat", attrs: { agent: "autobot", open: true } }, 400, 90);
  out.chat = { summoned: chat };
  await new Promise((r) => setTimeout(r, 4000));
  const chatFrame = (win.webContents.mainFrame.frames || []).find(
    (f) => f.url.includes(`:${summonPort}/`) && f.url.includes(chat.token)
  );
  out.chat.inside = chatFrame
    ? await chatFrame
        .executeJavaScript(`(() => {
           const frame = document.querySelector("sv-frame");
           const el = (frame && frame.shadowRoot && frame.shadowRoot.querySelector("sv-agent-chat"))
             || document.querySelector("sv-agent-chat");
           const sr = el && el.shadowRoot;
           const t = (sr && sr.textContent) || "";
           return {
             mounted: !!el,
             // THE HOST GATE. Without a bridge the chat says it is not inside the browser — the
             // exact message this whole transport exists to stop producing.
             bridgeShape: typeof (window.systemview && window.systemview.agent && window.systemview.agent.open),
             notInsideBrowser: /isn.t running inside the browser/i.test(t),
             sawBacklog: /a line from the backlog/.test(t),
             textareas: sr ? sr.querySelectorAll("textarea").length : 0,
             text: t.replace(/\s+/g, " ").slice(0, 160),
           };
         })()`)
        .catch((e) => ({ error: String((e && e.message) || e) }))
    : { error: "the chat frame is not among the page's subframes" };

  // ...and a streamed event must reach the transcript, which is what SSE is carrying.
  if (pushEvent) { try { pushEvent({ kind: "text", role: "assistant", text: "streamed-through-sse" }); } catch {} }
  await new Promise((r) => setTimeout(r, 1500));
  out.chat.afterPush = chatFrame
    ? await chatFrame
        .executeJavaScript(`(() => {
           const frame = document.querySelector("sv-frame");
           const chat = (frame && frame.shadowRoot && frame.shadowRoot.querySelector("sv-agent-chat"))
             || document.querySelector("sv-agent-chat");
           const sr = chat && chat.shadowRoot;
           const t = (sr && sr.textContent) || "";
           return { sawStreamed: /streamed-through-sse/.test(t), text: t.replace(/\s+/g, " ").slice(-160) };
         })()`)
        .catch(() => null)
    : null;
  summoner.dismiss(chat.token);

  // ---- REMOVAL: the element goes AND every route dies ---------------------------------------------
  const token = res && res.token;
  summoner.dismiss(token);
  await new Promise((r) => setTimeout(r, 600));
  out.afterDismiss = {
    frameGone: await win.webContents
      .executeJavaScript(`!document.querySelector("iframe[id^=sv-summoned-]")`)
      .catch(() => null),
    routeDead: await fetch(`http://127.0.0.1:${summonPort}/f/${token}`).then((r) => r.status).catch(() => "no answer"),
    tokensLeft: transport.count(),
  };

  const crossOrigin = typeof out.host.reach === "string" && out.host.reach.startsWith("BLOCKED");
  const windowSealed = typeof out.host.reachWindow === "string" && out.host.reachWindow.startsWith("BLOCKED");
  const mounted = !!(out.inside && out.inside.mounted && out.inside.hosted);
  // c-any-component-is-movable, with the fixture the claim is actually about: sv-button implements
  // nothing, emits nothing, and knows nothing about the seam — and still arrives with both.
  const chromeOnASilentComponent = !!(out.inside && out.inside.wrapped && out.inside.handle && out.inside.close);
  const sized = !!(out.footprint && out.footprint.detail && out.footprint.detail.width > 0);
  const fits = out.fit.exact && out.fit.withinViewport;
  const removed = out.afterDismiss.frameGone === true && out.afterDismiss.routeDead === 404;
  // The chat's own half: the gate cleared and the backlog arrived THROUGH the synthesised bridge.
  const ci = out.chat.inside || {};
  const chatBridged = ci.bridgeShape === "function" && ci.mounted === true && ci.notInsideBrowser === false;
  const chatBacklog = ci.sawBacklog === true;
  const chatStreamed = !!(out.chat.afterPush && out.chat.afterPush.sawStreamed);
  // ONE VERDICT, both halves in it: the frame is cross-origin and sealed, the component mounts
  // hosted, the footprint is applied, removal is real, and a chat mounted in it clears its host
  // gate, receives its backlog, and renders an event pushed down the stream. Anything less than all
  // of that is a summoned chat the user cannot actually hold a conversation in.
  const ok =
    out.originsDiffer && crossOrigin && windowSealed && mounted && chromeOnASilentComponent &&
    sized && fits && removed &&
    chatBridged && chatBacklog && chatStreamed;

  // THE CHAT'S HALF IS NOW ASSERTED TOO, and the reason it was not is worth keeping.
  //
  // It sat here REPORTED while the attach handshake was unknown: the gate cleared, the stream was
  // reachable, and the transcript stayed blank. Asserting a condition whose mechanism you have not
  // established just paints a guess green or red at random.
  //
  // What closed it was reading the CONSUMER instead of agreeing a shape in prose. openAgent takes
  // what open() returns and uses it AS the transport: it reads initialEvents, falls back to a
  // history FUNCTION, and seeds an empty transcript when it finds neither — which is precisely what
  // a history ARRAY is. One field name, failing silently, with the chat otherwise working.
  //
  // So both halves are the exit code now. The backlog arriving and a pushed event landing in the
  // transcript are what "the chat works in a summoned frame" MEANS; leaving them reported would be
  // a smoke that goes green on a chat nobody can talk to.
  out.verdict = {
    crossOrigin, windowSealed, mounted, chromeOnASilentComponent, sized, fits, removed,
    chatBridged, chatBacklog, chatStreamed, ok,
  };
  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  console.log("SUMMONFRAME:", ok ? "PASS" : "FAIL", JSON.stringify(out.verdict));
  console.log("  chat attach:", JSON.stringify({ backlog: chatBacklog, streamed: chatStreamed }));
  console.log("  host→frame:", out.host.reach, "|", out.host.reachWindow);
  console.log("  inside:", JSON.stringify(out.inside), "| fit:", JSON.stringify(out.fit));
  console.log("  events:", out.events.join(","), "| after dismiss:", JSON.stringify(out.afterDismiss));
  console.log("  chat:", JSON.stringify(out.chat.inside), "| streamed:", JSON.stringify(out.chat.afterPush));
  hostServer.close();
  transport.stop();
  app.exit(ok ? 0 : 1);
});
