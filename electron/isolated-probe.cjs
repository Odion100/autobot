// CAN A SUMMONED CHAT LIVE IN THE PAGE'S OWN DOM WITHOUT GIVING THE PAGE THE BRIDGE?
//
// Odion used the overlay and rejected it: he expected the floating bot he can move around, IN the
// page, and got a stuck box that persists across tabs because a shell-owned view belongs to the
// window rather than to any page. systemview's side proposes injecting into an ISOLATED WORLD —
// the chat's DOM in the page, its JS context out of the page's reach.
//
// That is a claim about Electron, not about our design, and the last time I reasoned about one of
// those (the preload wall) the answer was the opposite of the obvious. So this measures it before
// anything is built on it. Four questions, in the order that would kill the idea soonest:
//
//   1. Does an isolated world exist at all for a page with NO preload?
//   2. Do the two worlds SHARE THE DOM? (If not, the whole approach is dead.)
//   3. Does a custom element DEFINED in the isolated world upgrade a node in that shared DOM?
//      Registries hang off `window`, and the two worlds have different ones — this is the question
//      I would most expect to fail.
//   4. Can the isolated world load the component bundle from an http page, and is what it put in
//      the DOM readable by the page's own JS? (A conversation the page can read is an escalation
//      wearing a different hat.)
const http = require("http");
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "isolated-probe.json");
const WORLD = 777;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>a plain page</title></head>
<body><h1>an ordinary web page</h1>
<script>
  // The page's own JS, which must never be able to reach the bridge.
  window.__pageSaw = () => ({
    injected: !!document.getElementById("summoned"),
    canReadShadow: (() => {
      const el = document.getElementById("summoned");
      return !!(el && el.shadowRoot); // a CLOSED shadow root reads as null from anywhere
    })(),
    text: (document.getElementById("summoned") || {}).textContent || null,
    bridge: typeof window.systemview,
    probeGlobal: typeof window.__fromIsolated,
  });
</script></body></html>`;

app.whenReady().then(async () => {
  const server = http.createServer((_req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(PAGE);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  // NO PRELOAD, which is the whole point — this is a page the shell never prepared for.
  const win = new BrowserWindow({ width: 900, height: 600, show: false });
  await win.loadURL(`http://127.0.0.1:${port}/`);
  await new Promise((r) => setTimeout(r, 400));

  const out = { port };

  // ---- 1 + 2 + 3: the isolated world, the shared DOM, and a custom element -----------------------
  try {
    out.isolated = await win.webContents.executeJavaScriptInIsolatedWorld(WORLD, [
      {
        code: `(() => {
          const r = { ranInWorld: true };
          // 2 · is this the same DOM the page is rendering?
          r.sawPageHeading = !!document.querySelector("h1");
          r.sameTitle = document.title;
          // can the isolated world see the page's own globals? it must NOT, or there is no
          // isolation to speak of
          r.seesPageGlobal = typeof window.__pageSaw;
          // 3 · define a custom element HERE and put one in the shared DOM
          let upgraded = null;
          try {
            class Summoned extends HTMLElement {
              connectedCallback() {
                const sr = this.attachShadow({ mode: "closed" });
                sr.innerHTML = "<p>a private conversation</p>";
                this.setAttribute("data-upgraded", "yes");
              }
            }
            customElements.define("sv-probe", Summoned);
            const el = document.createElement("sv-probe");
            el.id = "summoned";
            document.body.appendChild(el);
            upgraded = el.getAttribute("data-upgraded");
          } catch (e) { r.defineError = String(e && e.message); }
          r.upgradedInIsolatedWorld = upgraded;
          // a global set here must be invisible to the page
          window.__fromIsolated = "a secret the page must not read";
          return r;
        })()`,
      },
    ]);
  } catch (e) {
    out.isolatedError = String((e && e.message) || e);
  }

  // ---- 4: what the PAGE can see of all that ------------------------------------------------------
  out.page = await win.webContents
    .executeJavaScript(`window.__pageSaw ? window.__pageSaw() : "the page's own script never ran"`)
    .catch((e) => ({ error: String((e && e.message) || e) }));

  // ...and whether the isolated world can fetch the installed bundle from an http origin at all.
  // The bundle lives on file://; a page served over http cannot import that, which would decide
  // HOW it has to be delivered rather than whether the approach works.
  try {
    out.bundleOverFile = await win.webContents.executeJavaScriptInIsolatedWorld(WORLD, [
      {
        code: `import(${JSON.stringify(`file://${path.join(__dirname, "ui", "vendor", "sv-components", "lib.entry.js")}`)})
                 .then(() => "imported").catch((e) => "REFUSED: " + (e && e.message))`,
      },
    ]);
  } catch (e) {
    out.bundleOverFile = `threw: ${String((e && e.message) || e)}`;
  }

  // ---- 5: THE IFRAME ROUTE, and the wall nobody has checked yet ---------------------------------
  // systemview's answer is "the iframe carries its own window.systemview.agent, safe because the
  // host page is cross-origin to it". The security half is right. The half neither of us has
  // measured is whether the bridge can GET there at all: the iframe lives inside a tab that has NO
  // PRELOAD, and a preload is a property of the WebContents, not of a frame. So the same wall that
  // killed on-demand injection may be standing behind the iframe too.
  await win.webContents.executeJavaScript(`(() => {
     const f = document.createElement("iframe");
     f.id = "summoned-frame";
     f.src = "http://127.0.0.1:${port}/?inner=1";
     f.style.cssText = "position:fixed;right:20px;bottom:20px;width:380px;height:520px;border:0";
     document.body.appendChild(f);
     return true;
   })()`).catch(() => null);
  await new Promise((r) => setTimeout(r, 600));

  out.iframe = {};
  try {
    const frames = win.webContents.mainFrame.frames || [];
    out.iframe.subframeCount = frames.length;
    const sub = frames[0];
    out.iframe.reachableFromMain = !!sub;
    if (sub) {
      out.iframe.url = sub.url;
      // Can main run code INSIDE the subframe? (This is the delivery mechanism a bridge would need.)
      out.iframe.canExecute = await sub
        .executeJavaScript(`typeof window + "|" + location.search`)
        .then((v) => v)
        .catch((e) => `REFUSED: ${(e && e.message) || e}`);
      // Is there any ipc surface in there without a preload? If not, a bridge cannot simply be
      // "exposed" — it would have to be synthesised over something the frame can already reach.
      out.iframe.hasRequire = await sub
        .executeJavaScript(`typeof require + "|" + typeof process`)
        .catch((e) => `REFUSED: ${(e && e.message) || e}`);
      // ...and can the subframe be given a custom element? It is a normal document, so this is the
      // question that decides whether the CHAT can mount there at all.
      out.iframe.customElements = await sub
        .executeJavaScript(`typeof customElements + "|" + typeof customElements?.define`)
        .catch((e) => `REFUSED: ${(e && e.message) || e}`);
    }
  } catch (e) {
    out.iframe.error = String((e && e.message) || e);
  }
  // And what the HOST page can see of the iframe's innards — the security half, measured rather
  // than assumed from "cross-origin".
  out.iframe.hostCanReach = await win.webContents
    .executeJavaScript(`(() => {
       const f = document.getElementById("summoned-frame");
       if (!f) return "no iframe";
       try { return "READ: " + typeof f.contentWindow.document; }
       catch (e) { return "BLOCKED: " + (e && e.name); }
     })()`)
    .catch((e) => String((e && e.message) || e));

  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  console.log("ISOLATED-PROBE:", JSON.stringify(out, null, 2));
  server.close();
  app.exit(0);
});
