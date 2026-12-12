// A LOOK at the FLOATING CHAT OVERLAY (d-panel-redesign: "no floating chat in the frame") — the
// transparent shell window that hosts the library chat unchanged over any page. Captures the
// overlay window itself (alpha kept), so the chat's floating composition is judged by eye.
const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, ipcMain } = require("electron");

const OUT = process.env.AUTOBOT_OVERLAY_SHOT || "/tmp/overlay-chat-shot.png";

app.whenReady().then(async () => {
  const NOW = Date.now();
  const history = [
    { kind: "user.prompt", text: "find me a good price on dry cat food", ts: NOW - 60000 },
    { kind: "assistant.text", done: true, ts: NOW - 50000,
      text: "On it — searching the page's own words for cat food listings, then I'll compare the prices I find and bring back the best one with a link." },
  ];
  ipcMain.handle("agent:list", () => [{ key: "stellar:agent", projectCode: "stellar", sessionId: "agent", startedAt: NOW - 120000 }]);
  ipcMain.handle("agent:resumable", () => []);
  ipcMain.handle("agent:projects", () => []);
  ipcMain.handle("agent:defs", () => [{ id: "stellar", name: "stellar", projectCode: "stellar", cwd: "~/Stellar", def: {} }]);
  ipcMain.handle("agent:transcripts", () => []);
  ipcMain.handle("agent:open", () => ({ key: "stellar:agent", history }));
  ipcMain.on("agent:send", () => {});
  ipcMain.on("agent:dispose", () => {});
  ipcMain.handle("agent:kill", () => {});
  ipcMain.handle("agent:strip-runs", () => []);
  ipcMain.handle("agent:lane-runs", () => []);
  ipcMain.handle("agent:models", () => []);
  ipcMain.handle("agent:compaction-state", () => null);
  ipcMain.handle("agent:thinking", () => null);
  ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });
  ipcMain.on("overlaychat:mouse", () => {});
  ipcMain.on("overlaychat:close", () => {});

  const bw = new BrowserWindow({
    width: 1100, height: 800, frame: false, transparent: true, hasShadow: false,
    show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "overlay-chat-preload.cjs"), contextIsolation: true, sandbox: false },
  });
  bw.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2 || /error|fail/i.test(message)) console.log("  renderer:", message);
  });
  await bw.loadFile(path.join(__dirname, "overlay-chat.html"), { search: "pc=stellar&sid=agent" });
  await new Promise((r) => setTimeout(r, 7000)); // the heavy chat lazy-loads

  const audit = await bw.webContents.executeJavaScript(`(() => {
    const el = document.querySelector("sv-agent-chat");
    const sr = el && el.shadowRoot;
    const bot = sr && sr.querySelector("[data-sv='bot']");
    const panel = sr && [...sr.querySelectorAll("[class]")].find((n) => /__panel$| __panel |agent-chat__panel(\\s|$)/.test(" " + n.className + " "));
    return {
      mounted: !!el,
      bot: bot ? bot.getBoundingClientRect().toJSON() : null,
      panelBox: panel ? panel.getBoundingClientRect().toJSON() : null,
      text: sr ? (sr.textContent || "").slice(0, 160) : null,
    };
  })()`);
  console.log("OVERLAY audit:", JSON.stringify(audit, null, 1));

  const img = await bw.webContents.capturePage();
  fs.writeFileSync(OUT, img.toPNG());
  console.log("SHOT:", OUT);
  app.exit(0);
});
