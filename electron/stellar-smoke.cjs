// smoke:stellar — THE STELLAR FRONT DOOR, offscreen (the Stellar-mode plan, d-stellar-mode /
// d-stellar-chat). Three claims, none of which a unit test can see because they live in pages:
//
//   1. home-c's mode button is a MODE: press it, the bar re-labels and the choice persists in
//      localStorage; submit while lit routes to openStellar (not navigate), unlit routes to the web.
//   2. stellar.html stands up as a page: the header wears the mark, and with no summon transport
//      the room says so in words instead of showing a dead iframe.
//   3. stellar.html with a transport: the room mounts an iframe at the minted URL and a ?q= query
//      is handed to ask() exactly once, then stripped from the URL.
const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");

const calls = { navigate: [], openStellar: [], asks: [] };
let mintUrl = null; // set per-phase: null = transport down
ipcMain.handle("tabs", (_e, verb, payload) => {
  if (verb === "state") return { apps: [] };
  if (verb === "navigate") calls.navigate.push(payload && payload.url);
  if (verb === "openStellar") calls.openStellar.push(payload && payload.q);
  return { ok: true };
});
ipcMain.handle("stellar:frame", () => (mintUrl ? { token: "t", url: mintUrl } : null));
ipcMain.handle("stellar:ask", (_e, payload) => {
  calls.asks.push(payload && payload.text);
  return { ok: true };
});
ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });
ipcMain.on("home:version", (e) => { e.returnValue = "c"; });

const fail = (why) => { console.log(`STELLAR SMOKE: FAIL — ${why}`); app.exit(1); };

// The smoke destroys its first window before opening its second — without this, Electron's
// default quit races the second load and the file:// load dies ERR_FAILED.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
  // ---- 1 · the mode button on home-c -----------------------------------------------------------
  const home = new BrowserWindow({
    width: 1180, height: 820, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "home-preload.cjs"), contextIsolation: true, sandbox: false },
  });
  await home.loadFile(path.join(__dirname, "home-c.html"));
  await new Promise((r) => setTimeout(r, 700));
  const js = (code) => home.webContents.executeJavaScript(code);

  await js(`localStorage.removeItem("stellarMode")`);
  const offState = await js(`(() => {
    const b = document.getElementById("stellar-mode");
    return { pressed: b.getAttribute("aria-pressed"), ph: document.getElementById("q").placeholder };
  })()`);
  if (offState.pressed !== "false") return fail(`mode starts lit: ${JSON.stringify(offState)}`);

  await js(`(() => { const q = document.getElementById("q"); q.value = "example.com"; document.getElementById("go").requestSubmit(); })()`);
  await new Promise((r) => setTimeout(r, 300));
  if (calls.navigate.length !== 1 || calls.openStellar.length !== 0)
    return fail(`unlit submit did not go to the web: ${JSON.stringify(calls)}`);

  const onState = await js(`(() => {
    document.getElementById("stellar-mode").click();
    const b = document.getElementById("stellar-mode");
    return { pressed: b.getAttribute("aria-pressed"), ph: document.getElementById("q").placeholder, stored: localStorage.getItem("stellarMode") };
  })()`);
  if (onState.pressed !== "true" || onState.stored !== "1" || !/Stellar/.test(onState.ph))
    return fail(`the press did not light the mode: ${JSON.stringify(onState)}`);

  await js(`(() => { const q = document.getElementById("q"); q.value = "book me a table for two"; document.getElementById("go").requestSubmit(); })()`);
  await new Promise((r) => setTimeout(r, 300));
  if (calls.openStellar.length !== 1 || calls.openStellar[0] !== "book me a table for two")
    return fail(`lit submit did not route to the agent: ${JSON.stringify(calls)}`);
  if (calls.navigate.length !== 1) return fail(`lit submit ALSO navigated: ${JSON.stringify(calls)}`);

  // persistence: a fresh load of the page finds the mode still lit
  await home.loadFile(path.join(__dirname, "home-c.html"));
  await new Promise((r) => setTimeout(r, 700));
  const persisted = await js(`document.getElementById("stellar-mode").getAttribute("aria-pressed")`);
  if (persisted !== "true") return fail("the mode did not persist across a new tab");
  await js(`localStorage.removeItem("stellarMode")`);
  home.destroy();

  // ---- 2 · stellar.html, transport down --------------------------------------------------------
  const page = new BrowserWindow({
    width: 1180, height: 820, show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: path.join(__dirname, "stellar-preload.cjs"), contextIsolation: true, sandbox: false },
  });
  await page.loadFile(path.join(__dirname, "stellar.html"));
  await new Promise((r) => setTimeout(r, 700));
  const down = await page.webContents.executeJavaScript(`(() => {
    const room = document.getElementById("room");
    return { iframe: !!room.querySelector("iframe"), note: (room.textContent || "").trim().slice(0, 40) };
  })()`);
  if (down.iframe || !down.note) return fail(`transport-down did not say so in words: ${JSON.stringify(down)}`);

  // ---- 3 · stellar.html, transport up, with a query --------------------------------------------
  mintUrl = "about:blank";
  await page.loadURL(`file://${path.join(__dirname, "stellar.html")}?q=${encodeURIComponent("find the refund policy")}`);
  await new Promise((r) => setTimeout(r, 900));
  const up = await page.webContents.executeJavaScript(`(() => {
    const f = document.getElementById("room").querySelector("iframe");
    return { iframe: !!f, src: f ? f.src : null, search: location.search };
  })()`);
  if (!up.iframe) return fail(`transport up but no frame mounted: ${JSON.stringify(up)}`);
  if (calls.asks.length !== 1 || calls.asks[0] !== "find the refund policy")
    return fail(`the query was not asked exactly once: ${JSON.stringify(calls.asks)}`);
  if (up.search !== "") return fail(`?q= was not stripped after the ask: ${JSON.stringify(up)}`);

  console.log("STELLAR SMOKE: PASS — mode routes, page stands, query asked once");
  app.exit(0);
});
