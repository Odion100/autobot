// PHOTOGRAPH THE LANDING PAGES — `npm run shots:home`.
//
// The Stellar OS home has to be judged in two colour schemes, and a
// description of a design is worth nothing. This loads each one in a real window with the home
// page's own preload and captures it, so what gets looked at is what the shell would actually draw.
//
// OFFSCREEN ON PURPOSE. `capturePage` works on a window that was never shown, so this never takes
// his screen or disturbs the tab he is working in.
//
// THE COLOUR SCHEME IS SET THROUGH `nativeTheme.themeSource`, not by poking the DOM. That exercises
// the real `prefers-color-scheme` path a page will meet on his machine — setting `data-theme` by
// hand would prove the override works and say nothing about the default, which is the state the
// page is in when he first opens it.
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, nativeTheme, ipcMain } = require("electron");

// THE REAL FLEET, not a stub. The `tabs` handler lives in main.cjs and a standalone window has no
// main to register it, so `autobotHome.apps()` rejects and every candidate photographs with an
// empty app row — which would look like a design decision rather than a missing handler. This
// serves the ACTUAL registry, so what each page draws is the fleet he really has. The verbs that
// act on tabs answer harmlessly: nothing here should open or navigate anything.
const { APPS } = require("./apps/registry.cjs");
ipcMain.handle("tabs", (_e, verb) => (verb === "state" ? { apps: APPS } : { ok: true, ignored: verb }));

// AND THE THEME THE SHELL WOULD HAVE SENT. The landing page follows the window's light/dark toggle
// through `app:theme` + the `autobot:theme` broadcast, so a capture that drove
// `prefers-color-scheme` instead would be photographing a fallback nobody sees inside the shell.
// This stands in for main's `themeDark`, flipped per shot below.
let shotDark = true;
ipcMain.on("app:theme", (e) => { e.returnValue = { dark: shotDark }; });

// AND THE STANDING VERSION CHOICE the bar writes. Without a listener `sendSync` returns undefined
// and warns on every load — the bar still falls back correctly, but a warning per page is noise
// that hides a real one. The version choice retired with the variants (2026-12-27) — the stub
// answers like main does, for a stale page that still asks.
ipcMain.on("home:version", (e) => { e.returnValue = "c"; });

// THE DISTANCE, as main answers it. `{ known: null }` is today's truth (no node registry), and the
// page must say "distance unmapped" for it. The FIXTURE answer exists so the render path — the one
// branch that cannot run live until node identity exists — is still proven to draw: the last
// capture flips to it and photographs two named nodes, one open, one locked. A fixture in a test
// harness, never shown live as if real.
let nodesAnswer = { known: null };
const NODES_FIXTURE = {
  known: [
    { id: "haven", name: "Haven", access: "full" },
    { id: "forge", name: "Forge", access: "none" },
  ],
};
ipcMain.handle("home:nodes", () => nodesAnswer);

const PRELOAD = path.join(__dirname, "home-preload.cjs");
// IN THE REPO, not /tmp — a shot he cannot reference is a shot he has to be told about. These land
// under `.systemview/` (machine state, already gitignored) so an `::image[...]` chip in the chat
// resolves project-relative and he sees the picture instead of a path.
const OUT = process.env.AUTOBOT_SHOTS_DIR || path.join(__dirname, "..", ".systemview", "starfleet");
// One home since 2026-12-27 ("I use C") — plus, while the node-view bake-off stands, its three
// candidates. The n-pages leave this list when he picks and the losers are deleted.
const PAGES = ["home-c.html", "home-n1.html", "home-n2.html"];
const SCHEMES = ["dark", "light"];

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });

  // THE RENDERER'S OWN VOICE. A page that throws renders blank, and "it looks empty" is the least
  // useful thing a check can report — these are candidate designs, so a broken one must say so.
  const problems = [];
  // Electron's own dev-mode CSP notice is not a problem with anybody's page, and counting it as
  // one would mark every candidate failed and make the exit code meaningless.
  const NOISE = /Electron Security Warning|Content-Security-Policy|Insecure Resources/i;
  win.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2 && !NOISE.test(message)) problems.push(message.slice(0, 200));
  });
  win.webContents.on("render-process-gone", (_e, d) => problems.push(`renderer gone: ${d.reason}`));

  const results = [];
  for (const page of PAGES) {
    const file = path.join(__dirname, page);
    if (!fs.existsSync(file)) {
      results.push({ page, missing: true });
      continue;
    }
    for (const scheme of SCHEMES) {
      // Both halves: the shell's own decision (what the page actually follows) and the OS scheme
      // (the fallback a page meets when opened outside the shell). They should agree in the shot.
      shotDark = scheme === "dark";
      nativeTheme.themeSource = scheme;
      problems.length = 0;
      await win.loadFile(file);
      // PIN THE ZOOM, because a bare `electron <script>` run shares the generic "Electron"
      // userData — and zoom is PERSISTED PER ORIGIN in there. A sibling harness that legitimately
      // zoomed `file://` (brand/capture.cjs renders the logos at 6× for resolution) leaves that
      // factor behind, and the next capture photographs a 6×-zoomed page while reporting nothing
      // unusual: a 1180px window lays out as a ~196px viewport and every shot is a lie that looks
      // like a design. Found 2026-12-27 by a probe whose "the control is covered by the bar" was
      // this and not the page.
      await win.webContents.setZoomFactor(1);
      // The pages paint their own scenery and some fade in; give the first frames a moment rather
      // than photographing a half-painted gradient and calling it a design.
      await new Promise((r) => setTimeout(r, 900));

      // WHAT THE PAGE ACTUALLY PUT ON SCREEN, beside the picture — the same discipline the chat
      // probe earned: a screenshot cannot tell a missing element from a hidden one.
      const seen = await win.webContents
        .executeJavaScript(
          `(() => {
             const bar = document.getElementById("sf-switcher");
             const body = getComputedStyle(document.body);
             return {
               title: document.title,
               scheme: matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark",
               themeAttr: document.documentElement.getAttribute("data-theme") || "(none — following the OS)",
               bar: !!bar,
               barTabs: bar ? [...bar.querySelectorAll("button")].map((b) => b.textContent.trim()) : [],
               bg: body.backgroundColor,
               scenery: (body.backgroundImage || "none").slice(0, 60),
               color: body.color,
               marks: document.querySelectorAll("svg").length,
               inputs: document.querySelectorAll("input").length,
               // .wordmark, not h1 — the page has no h1, and the old selector printed
               // wordmark="" on every run while reading as a probe of the real element.
               // (No backticks in this comment: it lives inside a template literal.)
               wordmark: (document.querySelector(".wordmark")?.textContent || "").trim().slice(0, 40),
               legend: (document.getElementById("legend")?.textContent || "").trim().slice(0, 80),
               dnodes: document.querySelectorAll(".dnode").length,
             };
           })()`
        )
        .catch((e) => ({ error: String((e && e.message) || e) }));

      const shot = path.join(OUT, `${page.replace(/\.html$/, "")}-${scheme}.png`);
      fs.writeFileSync(shot, (await win.capturePage()).toPNG());

      // THE LIVE FLIP, PROVEN RATHER THAN READ. His correction was that the window's own toggle is
      // where light/dark comes from and that this page never followed it — so the assertion that
      // matters is that a broadcast reaching an ALREADY-OPEN page changes it, with no reload. The
      // picture above cannot show that: a page that only picks the theme up on load photographs
      // identically. This sends exactly what `broadcastTheme` sends and reads the attribute back.
      //
      // (The full-shell `smoke:theme` covers the other half — that main's loop actually SELECTS
      // this tab to send to. It cannot run beside a shell that already holds the ports, so the
      // filter in `broadcastTheme` stays reviewed-by-reading until a shell boots alone.)
      shotDark = !shotDark;
      win.webContents.send("autobot:theme", { dark: shotDark });
      await new Promise((r) => setTimeout(r, 400));
      const flipped = await win.webContents
        .executeJavaScript(`document.documentElement.getAttribute("data-theme")`)
        .catch(() => null);
      const liveFlip = flipped === (shotDark ? "dark" : "light");
      shotDark = scheme === "dark";
      win.webContents.send("autobot:theme", { dark: shotDark });

      results.push({ page, scheme, shot, liveFlip, ...seen, problems: problems.slice(0, 3) });
    }
  }

  // THE FIXTURE PASS — the distance DRAWN. The null answer's honesty is proven by the captures
  // above (legend "distance unmapped", zero .dnode); this one proves the branch that cannot run
  // live until node identity exists: two named nodes render, access said, the legend counts them.
  nodesAnswer = NODES_FIXTURE;
  shotDark = true;
  nativeTheme.themeSource = "dark";
  problems.length = 0;
  await win.loadFile(path.join(__dirname, "home-c.html"));
  await new Promise((r) => setTimeout(r, 900));
  const drawn = await win.webContents
    .executeJavaScript(
      `({ dnodes: [...document.querySelectorAll(".dnode")].map((n) => n.textContent.trim().replace(/\\s+/g, " ")),
          legend: document.getElementById("legend").textContent.trim() })`
    )
    .catch((e) => ({ error: String((e && e.message) || e), dnodes: [] }));
  fs.writeFileSync(path.join(OUT, "home-c-distance-fixture.png"), (await win.capturePage()).toPNG());
  const fixtureOk =
    !drawn.error &&
    drawn.dnodes.length === 2 &&
    /haven/i.test(drawn.dnodes[0]) && /open to you/i.test(drawn.dnodes[0]) &&
    /forge/i.test(drawn.dnodes[1]) && /locked/i.test(drawn.dnodes[1]) &&
    /2 nodes in range/i.test(drawn.legend);

  for (const r of results) {
    if (r.missing) {
      console.log(`  ${r.page}: NOT WRITTEN YET`);
      continue;
    }
    console.log(
      `  ${r.page} @ ${r.scheme}: media=${r.scheme === r.scheme ? r.scheme : "?"} attr=${r.themeAttr} ` +
        `bg=${r.bg} scenery=${r.scenery ? "yes" : "no"} bar=${r.bar ? r.barTabs.join("/") : "MISSING"} liveFlip=${r.liveFlip ? "PASS" : "FAIL"} svg=${r.marks} input=${r.inputs} ` +
        `wordmark="${r.wordmark}" legend="${r.legend}" dnodes=${r.dnodes}${r.problems && r.problems.length ? ` ERRORS: ${r.problems.join(" | ")}` : ""}`
    );
  }
  console.log(
    `  distance fixture: ${fixtureOk ? "PASS" : "FAIL"} — ${JSON.stringify(drawn)}${problems.length ? ` ERRORS: ${problems.join(" | ")}` : ""}`
  );
  console.log(`\nshots in ${OUT}`);
  const broken = results.filter((r) => !r.missing && (!r.liveFlip || (r.problems && r.problems.length)));
  const bad = broken.length + (fixtureOk ? 0 : 1);
  if (bad) console.log(`\n${bad} of ${results.length + 1} captures had a problem`);
  app.exit(bad ? 3 : 0);
});
