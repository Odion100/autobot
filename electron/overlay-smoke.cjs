// PROVE THE SUMMON OVERLAY ACTUALLY MOUNTS — `npm run smoke:overlay`.
//
// RFC-083 §2's whole claim is that a component can be placed over any page WITHOUT giving that page
// the bridge. The half worth proving by running is the overlay itself: does a shell-owned file://
// page load the installed library, mount the catalogued tag with its attributes, reach a live agent
// through the narrow preload, and paint? Every one of those can fail in a way that photographs as
// an empty box, so the check reads the DOM rather than looking at a picture.
//
// STANDALONE ON PURPOSE. It boots its own tiny Electron app instead of the real shell, because a
// second full shell cannot run beside the one the user already has (it is throttled to a near-stop
// by macOS the moment another holds the foreground — measured 2026-12-02, two runs misdiagnosed as
// hangs). This needs none of the shell: a window, the overlay's own preload, and the agent host.
const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, WebContentsView, ipcMain } = require("electron");

// The agent bridge the overlay's preload exposes is served by the same host the chrome uses, so
// what mounts here mounts through the real path rather than a stub that resembles it.
require("./agents/host.cjs").register(() => "overlay-smoke");

const AGENT = process.env.AUTOBOT_OVERLAY_AGENT || "autobot";
// Same attributes the menu sends — a smoke that mounts a different configuration from
// the product proves the wrong thing.
const SPEC = { tag: "sv-agent-chat", attrs: { agent: AGENT, open: true, embedded: true } };
ipcMain.on("overlay:spec", (e) => { e.returnValue = SPEC; });
const sensed = [];
ipcMain.on("overlay:mounted", (_e, code) => sensed.push(code));
ipcMain.on("overlay:close", () => sensed.push("closed"));

const OUT = path.join(__dirname, "..", ".systemview", "starfleet");
const REPORT = path.join(OUT, "overlay-smoke.json");
const report = (o) => {
  try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(REPORT, JSON.stringify(o, null, 2)); } catch {}
};

app.whenReady().then(async () => {
  report({ ok: false, stage: "started" });
  const win = new BrowserWindow({ width: 1200, height: 820, show: process.env.AUTOBOT_SHELL_SHOW === "1" });
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "overlay-preload.cjs"),
      contextIsolation: true,
      sandbox: false,
    },
  });
  win.contentView.addChildView(view);
  view.setBounds({ x: 740, y: 120, width: 420, height: 560 });
  try { view.setBackgroundColor("#00000000"); } catch {}

  const problems = [];
  const NOISE = /Electron Security Warning|Content-Security-Policy|Insecure Resources|deprecated/i;
  view.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2 && !NOISE.test(message)) problems.push(String(message).slice(0, 200));
  });

  await view.webContents.loadURL(`file://${path.join(__dirname, "overlay.html")}`);

  // The heavy chat arrives by dynamic import once a transport attaches, so this waits on the page's
  // own verdict rather than on a frame count. The page reports failure too — an overlay that
  // renders blank is indistinguishable from one that never opened, which is the whole reason it
  // writes `__overlay` either way.
  let verdict = null;
  for (let i = 0; i < 200; i++) {
    verdict = await view.webContents.executeJavaScript("window.__overlay || null").catch(() => null);
    if (verdict) break;
    await new Promise((r) => setTimeout(r, 150));
  }

  // WHAT IS ACTUALLY IN THE SHADOW. "It mounted" and "it painted something a human could use" are
  // different claims, and only the second one is worth making.
  const audit = await view.webContents
    .executeJavaScript(`(() => {
       const el = document.querySelector(${JSON.stringify(SPEC.tag)});
       if (!el) return { element: false };
       const sr = el.shadowRoot;
       const inner = sr && sr.querySelector(".sv-host");
       const px = (n) => (n ? Math.round(n.clientWidth) + "x" + Math.round(n.clientHeight) : null);
       return {
         element: true,
         attr: el.getAttribute("agent"),
         shadow: !!sr,
         elementBox: px(el),
         innerBox: px(inner),
         textareas: sr ? sr.querySelectorAll("textarea").length : 0,
         buttons: sr ? sr.querySelectorAll("button").length : 0,
         // the page under an overlay must never gain the bridge — here there IS no page under it,
         // but the overlay's own surface should be narrow: agents and nothing else
         bridgeKeys: Object.keys(window.autobot || {}),
         // the hosted contract the component gates on: open being a FUNCTION is the entire test
         // (no backticks in here — this whole audit is a template literal and one would close it)
         hostAgent: !!(window.systemview && window.systemview.agent),
         hostAgentOpen: typeof (window.systemview && window.systemview.agent && window.systemview.agent.open),
         // ...and the overlay must still NOT carry the rest of the window's levers
         hostKeys: Object.keys(window.systemview || {}),
         text: (inner && inner.textContent || "").slice(0, 200),
       };
     })()`)
    .catch((e) => ({ error: String((e && e.message) || e) }));

  const narrow = Array.isArray(audit.bridgeKeys) && audit.bridgeKeys.length === 1 && audit.bridgeKeys[0] === "agents";
  // THE COMPOSER IS THE PASS CONDITION, not the presence of a shadow root. Mounted, painted and
  // usable are three different claims and only the third is worth making — the first run of this
  // smoke returned ok on a "Loading chat…" placeholder with zero textareas.
  const usable = audit.textareas > 0;
  const gated = audit.hostAgentOpen === "function" && Array.isArray(audit.hostKeys) && audit.hostKeys.length === 1;
  const ok = !!(verdict && verdict.ok && audit.element && audit.shadow && usable && narrow && gated && !problems.length);

  // PHOTOGRAPH THE VIEW, NOT THE WINDOW. The overlay is a child WebContentsView; the window's own
  // webContents has no page in this harness, so capturing it writes a zero-byte PNG that reads as
  // "it rendered nothing" when in fact nothing was ever pointed at it.
  // THE PICTURE NEEDS A SECOND, DIFFERENT MOUNT, and the reason is an Electron limit rather than a
  // choice: a child WebContentsView inside a window that was never shown has no display surface, so
  // `capturePage` refuses with "Current display surface not available for capture". A hidden
  // WINDOW's own contents DO paint and capture (that is how `shots:home` works), so the page is
  // loaded once more into the window itself purely to be photographed.
  //
  // The audit above is the real configuration and the real evidence; this is only so a human can
  // look at what the audit measured. Showing the window instead would have taken the user's screen.
  const shot = path.join(OUT, "overlay.png");
  let shotErr = null;
  try {
    const shotWin = new BrowserWindow({
      width: 420, height: 560, show: false,
      webPreferences: { preload: path.join(__dirname, "overlay-preload.cjs"), contextIsolation: true, sandbox: false },
    });
    await shotWin.loadURL(`file://${path.join(__dirname, "overlay.html")}`);
    for (let i = 0; i < 200; i++) {
      const v = await shotWin.webContents.executeJavaScript("window.__overlay || null").catch(() => null);
      if (v) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const png = (await shotWin.webContents.capturePage()).toPNG();
    if (png && png.length) fs.writeFileSync(shot, png);
    else shotErr = "the photograph pass captured nothing";
    shotWin.destroy();
  } catch (e) { shotErr = String((e && e.message) || e); }

  report({ ok, usable, gated, verdict, audit, narrowBridge: narrow, sensed, problems: problems.slice(0, 3), shot, shotErr });
  console.log("OVERLAYSMOKE:", ok ? "PASS" : "FAIL", JSON.stringify({ verdict, narrow, sensed }));
  app.exit(ok ? 0 : 1);
});
