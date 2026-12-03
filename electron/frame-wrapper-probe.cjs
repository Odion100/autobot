// DOES A GENERAL WRAPPER COMPONENT FIGHT THE SUMMON TRANSPORT? — measuring before agreeing a shape.
//
// Odion rejected the hosted-drag-in-the-chat direction: "The chat shouldn't have to hand it a drag.
// There needs to be a draggable frame for injection, in general. It could be like a component itself
// that takes attributes." So a general `sv-frame` wraps whatever is summoned, carries the chrome
// (handle + close), measures its own content, and emits all three seam events — and the thing inside
// renders and emits nothing.
//
// That is systemview's component to build. What is MINE is whether the transport underneath still
// works when the frame document holds a WRAPPER rather than a bare component, and the two mounting
// shapes have different risks. Four questions, in the order that would kill the idea soonest:
//
//   1. SLOTTED — wrapper in light DOM, component slotted into its shadow root. Does the inner still
//      upgrade and keep its own shadow root?
//   2. ATTRIBUTE FORM — `<sv-frame component="sv-button" label="x">` creating the inner INSIDE its
//      own shadow root. Does a custom element created inside another element's shadow root upgrade
//      at all? This is the one I would most expect to fail, because the last time I assumed a
//      registry was reachable from somewhere (`customElements` in an isolated world) it was null.
//   3. Can the wrapper MEASURE its content directly? That is the whole reason it beats the chat
//      reporting its own footprint — same document, same origin, no boundary in between.
//   4. Is `window.systemview.agent` still reachable from inside the wrapper? The bridge is on the
//      frame's window, so a DOM wrapper should be irrelevant to it — "should be" is why this asks.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "frame-wrapper.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>a page being browsed</title></head>
<body style="margin:0;height:2000px"><h1>an ordinary page</h1></body></html>`;

app.whenReady().then(async () => {
  const out = {};
  const hostServer = http.createServer((_q, r) => { r.setHeader("content-type", "text/html"); r.end(HOST_PAGE); });
  await new Promise((r) => hostServer.listen(0, "127.0.0.1", r));
  const hostPort = hostServer.address().port;

  let summoner = null;
  const footprints = [];
  const transport = require("./summonServer.cjs")({
    onEvent: (token, type, detail) => {
      if (type === "sv:footprint") footprints.push(detail);
      try { summoner && summoner.onFrameEvent(token, type, detail); } catch {}
    },
  });
  const summonPort = await transport.start();

  const win = new BrowserWindow({ width: 1100, height: 800, show: false, webPreferences: {} });
  await win.loadURL(`http://127.0.0.1:${hostPort}/`);
  await sleep(300);

  const tab = { id: 1, kind: "web", appId: null, view: { webContents: win.webContents } };
  summoner = require("./summon.cjs")({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => [],
    bounds: () => ({ x: 0, y: 0, width: 1100, height: 800 }),
    server: transport,
  });

  const res = summoner.summon(tab, { tag: "sv-button", attrs: { label: "inner" } }, 100, 100);
  await sleep(2200);
  const frame = (win.webContents.mainFrame.frames || []).find((f) => f.url.includes(`:${summonPort}/`));
  if (!frame) {
    console.log("FRAMEWRAPPER: FAIL — no summon frame");
    app.exit(1);
    return;
  }

  // Everything below runs INSIDE the summon frame, which is where sv-frame would live.
  out.probe = await frame
    .executeJavaScript(`(async () => {
      const r = {};
      const inner = document.querySelector("sv-button");
      r.innerFoundBefore = !!inner;
      r.innerHadShadowBefore = !!(inner && inner.shadowRoot);

      // ---- 1 · SLOTTED: a wrapper in light DOM, the component slotted through its shadow root ----
      class ProbeSlotted extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          const sr = this.attachShadow({ mode: "open" });
          sr.innerHTML = "<div class=bar style='height:22px;background:#333'></div><slot></slot>";
        }
      }
      customElements.define("probe-slotted", ProbeSlotted);
      const wrap = document.createElement("probe-slotted");
      document.body.appendChild(wrap);
      wrap.appendChild(inner);                       // re-parent the live component into the wrapper
      await new Promise((x) => requestAnimationFrame(x));
      await new Promise((x) => setTimeout(x, 120));

      r.slotted = {
        innerStillThere: !!document.querySelector("probe-slotted sv-button"),
        // RE-PARENTING DISCONNECTS AND RECONNECTS a custom element, so this is also asking whether
        // the component survives being moved — which is exactly what wrapping an already-mounted
        // component would do.
        innerKeptShadow: !!(document.querySelector("sv-button") || {}).shadowRoot,
        wrapperHasShadow: !!wrap.shadowRoot,
        // 3 · can the wrapper measure its own content? same document, no boundary.
        wrapperBox: [Math.ceil(wrap.getBoundingClientRect().width), Math.ceil(wrap.getBoundingClientRect().height)],
        innerBox: [Math.ceil(inner.getBoundingClientRect().width), Math.ceil(inner.getBoundingClientRect().height)],
      };

      // ---- 2 · ATTRIBUTE FORM: the wrapper creates the inner INSIDE its own shadow root ----------
      // The question that would kill the attribute shape: does a custom element created inside
      // another element's SHADOW ROOT upgrade? The registry is per-document rather than per-tree, so
      // it should — and "should" is not a measurement.
      class ProbeAttr extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          const sr = this.attachShadow({ mode: "open" });
          const bar = document.createElement("div");
          bar.style.cssText = "height:22px;background:#333";
          sr.appendChild(bar);
          const tag = this.getAttribute("component");
          if (tag) {
            const el = document.createElement(tag);
            for (const a of [...this.attributes])
              if (a.name !== "component") el.setAttribute(a.name, a.value);
            sr.appendChild(el);                      // created INSIDE the shadow root
          }
        }
      }
      customElements.define("probe-attr", ProbeAttr);
      const byAttr = document.createElement("probe-attr");
      byAttr.setAttribute("component", "sv-button");
      byAttr.setAttribute("label", "made by the wrapper");
      document.body.appendChild(byAttr);
      await new Promise((x) => requestAnimationFrame(x));
      await new Promise((x) => setTimeout(x, 200));

      const made = byAttr.shadowRoot && byAttr.shadowRoot.querySelector("sv-button");
      r.attribute = {
        created: !!made,
        // THE REAL QUESTION: did it UPGRADE inside the shadow root, or is it an inert unknown tag?
        upgraded: !!(made && made.shadowRoot),
        constructorName: made ? made.constructor.name : null,
        attributePassedThrough: made ? made.getAttribute("label") : null,
        box: made ? [Math.ceil(made.getBoundingClientRect().width), Math.ceil(made.getBoundingClientRect().height)] : null,
      };

      // ---- 4 · the bridge, from inside the wrapper ----------------------------------------------
      r.bridge = {
        onWindow: typeof (window.systemview && window.systemview.agent && window.systemview.agent.open),
        // reachable from code running inside the wrapper's own shadow tree, which is where a
        // wrapped chat would call it from
        fromInsideShadow: (() => {
          try { return typeof byAttr.shadowRoot.ownerDocument.defaultView.systemview.agent.open; }
          catch (e) { return "THREW: " + e.name; }
        })(),
      };

      // ---- and what the body now measures, which is what the shell is told -----------------------
      const b = document.body.getBoundingClientRect();
      r.bodyBox = [Math.ceil(b.width), Math.ceil(b.height)];
      return r;
    })()`)
    .catch((e) => ({ error: String((e && e.message) || e) }));

  out.footprints = footprints;
  const p = out.probe || {};
  const v = {
    slottedKeepsTheComponentAlive: !!(p.slotted && p.slotted.innerStillThere && p.slotted.innerKeptShadow),
    wrapperCanMeasureItsContent: !!(p.slotted && p.slotted.wrapperBox[0] > 0 && p.slotted.innerBox[0] > 0),
    attributeFormUpgradesInShadow: !!(p.attribute && p.attribute.created && p.attribute.upgraded),
    attributesPassThrough: !!(p.attribute && p.attribute.attributePassedThrough === "made by the wrapper"),
    bridgeUnaffected: p.bridge && p.bridge.onWindow === "function" && p.bridge.fromInsideShadow === "function",
    // THE FRAME FOLLOWS THE DOCUMENT. This probe grows the frame's content after mount — which is
    // what a wrapper does, and what a chat expanding from its collapsed icon does. The first run of
    // this file measured the shell being told 64x31 while the document had become 164x106: one
    // reading taken at the earliest possible moment and then held forever, which is the clipped
    // panel Odion reported. The last footprint must now be the document's real size.
    footprintFollowsTheContent:
      footprints.length > 1 &&
      p.bodyBox &&
      footprints[footprints.length - 1].width === p.bodyBox[0] &&
      footprints[footprints.length - 1].height === p.bodyBox[1],
  };
  const ok = Object.values(v).every(Boolean);
  out.verdict = { ...v, ok };

  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(out, null, 2)); } catch {}
  console.log("FRAMEWRAPPER:", ok ? "PASS" : "FAIL", JSON.stringify(v));
  console.log("  slotted:  ", JSON.stringify(p.slotted));
  console.log("  attribute:", JSON.stringify(p.attribute));
  console.log("  bridge:   ", JSON.stringify(p.bridge), "| body:", JSON.stringify(p.bodyBox));
  console.log("  footprints the shell was told:", JSON.stringify(footprints));
  hostServer.close();
  transport.stop();
  app.exit(ok ? 0 : 1);
});
