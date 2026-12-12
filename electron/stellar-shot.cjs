// A LOOK, not a smoke: stellar.html with the REAL vendored chat in a REAL transport frame, the
// backdrop attr on — screenshot the composed page so the visual is judged by eye before anyone
// claims the chat wears the sky. (The smoke asserts mechanics; this exists because a page that
// passed every mechanic still shipped looking wrong.)
const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, ipcMain } = require("electron");

const OUT = "/tmp/stellar-shot.png";

app.whenReady().then(async () => {
  let pushEvent = null;
  const fakeAgent = {
    list: () => [{ key: "stellar:agent", projectCode: "stellar", sessionId: "agent" }],
    open: async () => ({ key: "stellar:agent" }),
    history: () => [
      { kind: "text", role: "user", text: "find me a good price on dry cat food" },
      { kind: "text", role: "assistant", text: "On it — searching the page's own words for cat food listings, then I'll compare the prices I find and bring back the best one with a link." },
    ],
    send: () => {},
    interrupt: () => {},
    answerPermission: () => {},
    stripRuns: () => [],
    laneRuns: () => [],
    subscribe: (_k, cb) => { pushEvent = cb; return () => { pushEvent = null; }; },
  };
  const transport = require("./summonServer.cjs")({ agent: fakeAgent, onEvent: () => {} });
  await transport.start();

  ipcMain.handle("stellar:frame", () =>
    transport.mint({ tag: "sv-agent-chat", attrs: { agent: "stellar", open: true, backdrop: "stellar", x: 90, y: 110 }, fill: true })
  );
  ipcMain.handle("stellar:ask", () => ({ ok: true }));
  ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });

  const win = new BrowserWindow({
    width: 1280, height: 860, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "stellar-preload.cjs"), contextIsolation: true, sandbox: false },
  });
  await win.loadFile(path.join(__dirname, "stellar.html"));
  await new Promise((r) => setTimeout(r, 6000)); // the heavy chat lazy-loads

  const img = await win.webContents.capturePage();
  fs.writeFileSync(OUT, img.toPNG());
  console.log("SHOT:", OUT);
  transport.stop();
  app.exit(0);
});
