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
  const transport = require("./summonServer.cjs")({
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
  out.inside = sub
    ? await sub
        .executeJavaScript(`(() => {
           const el = document.querySelector("sv-button");
           return {
             mounted: !!el,
             hosted: el ? el.hasAttribute("hosted") : null,
             label: el ? el.getAttribute("label") : null,
             shadow: el ? !!el.shadowRoot : null,
             bodyBox: [Math.ceil(document.body.getBoundingClientRect().width),
                       Math.ceil(document.body.getBoundingClientRect().height)],
           };
         })()`)
        .catch((e) => ({ error: String((e && e.message) || e) }))
    : { error: "the summon frame is not among the page's subframes" };

  out.events = events.map((e) => e.type);
  out.footprint = events.find((e) => e.type === "sv:footprint") || null;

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
  const sized = !!(out.footprint && out.footprint.detail && out.footprint.detail.width > 0);
  const removed = out.afterDismiss.frameGone === true && out.afterDismiss.routeDead === 404;
  const ok = out.originsDiffer && crossOrigin && windowSealed && mounted && sized && removed;

  out.verdict = { crossOrigin, windowSealed, mounted, sized, removed, ok };
  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  console.log("SUMMONFRAME:", ok ? "PASS" : "FAIL", JSON.stringify(out.verdict));
  console.log("  host→frame:", out.host.reach, "|", out.host.reachWindow);
  console.log("  inside:", JSON.stringify(out.inside));
  console.log("  events:", out.events.join(","), "| after dismiss:", JSON.stringify(out.afterDismiss));
  hostServer.close();
  transport.stop();
  app.exit(ok ? 0 : 1);
});
