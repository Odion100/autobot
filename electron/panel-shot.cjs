// A LOOK, not a smoke: the CHROME'S OWN SIDE PANEL with the library chat mounted — the hovering
// agent, Stellar's mark, the sky in the conversation panel — photographed so the composed surface
// is judged by eye before anyone claims it. (stellar-shot.cjs is the same eye for the Stellar page;
// this one exists because the side panel shipped wrong while every mechanic was green.)
const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, ipcMain } = require("electron");

const OUT = process.env.AUTOBOT_PANEL_SHOT || "/tmp/panel-shot.png";
const W = 1280, PANEL_W = 420;

app.whenReady().then(async () => {
  // THE FAKE HARNESS — the chrome's ipc surface, answered just enough for the panel to live:
  // one live Stellar session with a short real-shaped feed, one definition, no tabs.
  const NOW = Date.now();
  const history = [
    { kind: "user.prompt", text: "find me a good price on dry cat food", ts: NOW - 60000 },
    { kind: "assistant.text", done: true, ts: NOW - 50000,
      text: "On it — searching the page's own words for cat food listings, then I'll compare the prices I find and bring back the best one with a link." },
  ];
  ipcMain.handle("tabs", (_e, action) => {
    if (action === "state")
      return { tabs: [], apps: [], sets: [], activeId: null, activeSet: 0, agentsOpen: true, agentsWidth: PANEL_W, theme: { dark: process.env.AUTOBOT_PANEL_THEME !== "light", choice: process.env.AUTOBOT_PANEL_THEME || "dark" } };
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
  ipcMain.handle("agent:strip-runs", () => []);
  ipcMain.handle("agent:lane-runs", () => []);
  ipcMain.handle("agent:models", () => []);
  ipcMain.handle("agent:compaction-state", () => null);
  ipcMain.handle("agent:thinking", () => null);
  ipcMain.handle("profile:detect", () => null);
  // the sync theme door the chat's appTheme adopts at module load — absent, the probe reproduces
  // the boots-light bug instead of proving the fix
  ipcMain.on("app:theme", (e) => { e.returnValue = { dark: process.env.AUTOBOT_PANEL_THEME !== "light" }; });

  const win = new BrowserWindow({
    width: W, height: 900, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: false },
  });
  win.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2 || /error|fail/i.test(message)) console.log("  renderer:", message);
  });
  await win.loadFile(path.join(__dirname, "ui", "dist", "index.html"));

  // the panel polls its lists on mount — wait for the stellar row to exist, then click it
  // (AUTOBOT_PANEL_LIST=1 photographs the LIST view instead: hero + cards, no click)
  let clicked = "NO ROW";
  if (process.env.AUTOBOT_PANEL_LIST === "1") {
    // the panel auto-opens Stellar now, so the agents view is behind the … door — press it,
    // then WAIT FOR THE CARDS (a timed shot raced the lists and photographed "Loading chat…")
    // PRESS INSIDE THE RETRY — the auto-open joins Stellar when the lists land, which can be
    // AFTER a single early press and flips the view back to the conversation. Keep pressing ⋯
    // until the cards are actually on screen.
    await new Promise((r) => setTimeout(r, 2500));
    for (let i = 0; i < 30; i++) {
      const n = await win.webContents.executeJavaScript(`(() => {
        const cards = document.querySelectorAll(".agent-card").length;
        if (cards) return cards;
        const b = [...document.querySelectorAll(".agent-iconbtn")].find((x) => /all agents/.test(x.title || ""));
        if (b) b.click();
        return 0;
      })()`).catch(() => 0);
      if (n > 0) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 600));
    const probe = await win.webContents.executeJavaScript(
      `({ column: !!document.querySelector(".agent-column"), htmlClass: document.documentElement.className, bodyBg: getComputedStyle(document.body).backgroundColor, body: (document.body.textContent || "").slice(0, 120) })`
    ).catch((e) => ({ err: String(e) }));
    console.log("LIST probe:", JSON.stringify(probe));
    const img0 = await win.webContents.capturePage();
    fs.writeFileSync(OUT, img0.toPNG());
    console.log("SHOT (list):", OUT);
    app.exit(0);
    return;
  }
  for (let i = 0; i < 30; i++) {
    clicked = await win.webContents.executeJavaScript(`(() => {
      const cards = [...document.querySelectorAll(".agent-card")];
      const card = cards.find((c) => /stellar/i.test(c.textContent || ""));
      const enter = card && card.querySelector(".card-enter");
      if (enter) { enter.click(); return "clicked ▸ on: " + (card.querySelector(".card-name")?.textContent || "").slice(0, 40); }
      return "NO ROW";
    })()`);
    if (clicked !== "NO ROW") break;
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log("  " + clicked);

  await new Promise((r) => setTimeout(r, 6000)); // the heavy chat lazy-loads

  // what actually mounted, so an empty-looking shot carries its own diagnosis
  const audit = await win.webContents.executeJavaScript(`(() => {
    const el = document.querySelector("sv-agent-chat");
    if (!el) return { mounted: false, body: (document.body.textContent || "").slice(0, 200) };
    const sr = el.shadowRoot;
    const q = (s) => sr && sr.querySelector(s);
    const bot = q("[data-sv='bot']");
    const panel = q("[class*='__panel']");
    const face = q("[class*='__face']");
    return {
      mounted: true,
      attrs: { agent: el.getAttribute("agent"), session: el.getAttribute("session"), backdrop: el.getAttribute("backdrop"), open: el.getAttribute("open") },
      bridge: !!(window.systemview && window.systemview.agent),
      bot: bot ? bot.getBoundingClientRect().toJSON() : null,
      panel: panel ? { rect: panel.getBoundingClientRect().toJSON(), bg: getComputedStyle(panel).backgroundImage.slice(0, 120) } : null,
      faceIsSvg: !!(face && face.querySelector("svg")),
      text: sr ? (sr.textContent || "").slice(0, 300) : null,
    };
  })()`);
  console.log("PANEL audit:", JSON.stringify(audit, null, 1));

  const img = await win.webContents.capturePage();
  fs.writeFileSync(OUT, img.toPNG());
  console.log("SHOT:", OUT);
  app.exit(0);
});
