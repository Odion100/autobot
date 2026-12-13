// REPRODUCE THE DRAWER DRAG — his report (2026-12-12): in the side panel's embedded chat the
// work band "drags open (up) but won't drag closed (down)". Same fake harness as panel-shot.cjs,
// plus strip runs so the band actually renders; then a REAL input drag on the seam, down and up,
// reading the band's state after each gesture. Diagnosis instrument, not a smoke.
const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");

const W = 1280, PANEL_W = 420;

const waitFor = async (win, js, tries = 40, gap = 250) => {
  for (let i = 0; i < tries; i++) {
    const v = await win.webContents.executeJavaScript(js).catch(() => null);
    if (v) return v;
    await new Promise((r) => setTimeout(r, gap));
  }
  return null;
};

app.whenReady().then(async () => {
  const NOW = Date.now();
  const history = [
    { kind: "user.prompt", text: "hello", ts: NOW - 60000 },
    { kind: "assistant.text", done: true, ts: NOW - 50000, text: "hi — band below should render with a run." },
  ];
  ipcMain.handle("tabs", (_e, action) => {
    if (action === "state")
      return { tabs: [], apps: [], sets: [], activeId: null, activeSet: 0, agentsOpen: true, agentsWidth: PANEL_W, theme: { dark: true, choice: "dark" } };
    return {};
  });
  ipcMain.handle("agent:list", () => [{ key: "stellar:agent", projectCode: "stellar", sessionId: "agent", startedAt: NOW - 120000 }]);
  ipcMain.handle("agent:resumable", () => []);
  ipcMain.handle("agent:projects", () => []);
  ipcMain.handle("agent:defs", () => [{ id: "stellar", name: "stellar", projectCode: "stellar", cwd: "~/Stellar", def: { description: "the browser's agent" } }]);
  ipcMain.handle("agent:transcripts", () => []);
  ipcMain.handle("agent:open", () => ({ key: "stellar:agent", history }));
  ipcMain.on("agent:send", () => {});
  ipcMain.on("agent:dispose", () => {});
  ipcMain.handle("agent:kill", () => {});
  // A RUN, so the band has rows and the drawer is really there
  ipcMain.handle("agent:strip-runs", () => [{
    id: "r1", source: "assignment:probe", state: "open", startedAt: NOW - 300000,
    items: [{ text: "step one", state: "done" }, { text: "step two", state: "active" }],
  }]);
  ipcMain.handle("agent:lane-runs", () => []);
  ipcMain.handle("agent:models", () => []);
  ipcMain.handle("agent:compaction-state", () => null);
  ipcMain.handle("agent:thinking", () => null);
  ipcMain.handle("profile:detect", () => null);
  ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });

  const win = new BrowserWindow({
    width: W, height: 900, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: false },
  });
  await win.loadFile(path.join(__dirname, "ui", "dist", "index.html"));

  const q = (sel) => `(() => {
    const host = document.querySelector("sv-agent-chat");
    const sr = host && host.shadowRoot;
    const el = sr && sr.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  })()`;

  const band = await waitFor(win, q(".agent-chat__workband"));
  if (!band) { console.log("FAIL: band never rendered"); app.exit(1); return; }
  const seam = await win.webContents.executeJavaScript(q(".panel-divider--h"));
  console.log("band:", JSON.stringify(band), "seam:", JSON.stringify(seam));

  const drag = async (x, y0, y1, steps = 14) => {
    win.webContents.sendInputEvent({ type: "mouseDown", x, y: y0, button: "left", clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const y = Math.round(y0 + ((y1 - y0) * i) / steps);
      win.webContents.sendInputEvent({ type: "mouseMove", x, y, buttons: 1 });
      await new Promise((r) => setTimeout(r, 25));
    }
    win.webContents.sendInputEvent({ type: "mouseUp", x, y: y1, button: "left" });
    await new Promise((r) => setTimeout(r, 400));
  };

  const sx = Math.round(seam.x + seam.w / 2);
  const sy = Math.round(seam.y + seam.h / 2);

  // DRAG DOWN — the close gesture: from the seam to past the band's bottom
  await drag(sx, sy, Math.round(band.y + band.h + 30));
  const afterDown = await win.webContents.executeJavaScript(q(".agent-chat__workband"));
  const label = await win.webContents.executeJavaScript(q(".agent-chat__workband-label"));
  console.log("after DOWN drag — band:", JSON.stringify(afterDown), "collapsed label:", JSON.stringify(label));

  // If it closed, pull it back open (drag UP from the label), else drag the seam UP to grow
  if (label) {
    await drag(Math.round(label.x + label.w / 2), Math.round(label.y + 2), Math.round(label.y - 200));
  } else {
    await drag(sx, sy, sy - 150);
  }
  const afterUp = await win.webContents.executeJavaScript(q(".agent-chat__workband"));
  console.log("after UP drag — band:", JSON.stringify(afterUp));

  const verdict =
    (label || (afterDown && afterDown.h < band.h - 20)) ? "DOWN-DRAG WORKS (closed or shrank)" : "DOWN-DRAG DEAD (reproduced his bug)";
  console.log("VERDICT:", verdict);
  app.exit(0);
});
