// RFC-080 slice 3 — DOES THE LIBRARY'S CHAT RENDER REAL HARNESS AGENTS?
//
// `npm run smoke:svchat`. The claim slice 3 exists to prove (`c-one-definition`) is that one
// definition serves two apps, and this is autobot's end of it: the component from systemview's
// library, mounted in a real Electron window with the CHROME'S OWN PRELOAD, fed by `svHost()`, and
// asked whether it rendered the harness's actual agents.
//
// IT DOES NOT TOUCH HIS PANEL. The window is headless and the fixture is its own page, so nothing
// about the surface he works in changes — the visible swap is a separate decision with its own ask.
// Print the evidence, then the verdict, the way every smoke here does: a failure has to say what
// the world looked like rather than only that it was wrong.
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

// THE AGENT HANDLERS, REGISTERED HERE. `svHost` reaches the harness over IPC, so without them this
// window has a bridge whose every call rejects — which reads exactly like a component that cannot
// see the harness. The real shell registers them in main.cjs; a standalone smoke must do it itself,
// and `register` is the same door main uses (it takes the surface-resolver, which nothing in this
// check needs).
require("../agents/host.cjs").register(() => "svchat-smoke");

const FIXTURE = path.join(__dirname, "probe-svchat.html");
const PRELOAD = path.join(__dirname, "..", "preload.cjs");

app.whenReady().then(async () => {
  // The chrome's preload, because `svHost` reads `window.autobot.agents` — with any other preload
  // this would prove a fixture works, which is not the thing in question.
  // PANEL-SHAPED, and offscreen. `capturePage` works on a window that was never shown, which is
  // the whole reason this can answer "what does it LOOK like" without taking his screen.
  const win = new BrowserWindow({
    width: 440,
    height: 900,
    show: process.env.AUTOBOT_SHELL_SHOW === "1",
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });

  // THE RENDERER'S OWN VOICE. A module script that throws leaves `window.__probe` null, and
  // "never reported" is the least useful thing a check can say — so its console comes through here.
  win.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2 || /error|fail/i.test(message)) console.log("  renderer:", message);
  });

  const fail = (why, evidence) => {
    if (evidence !== undefined) console.log("  evidence:", JSON.stringify(evidence));
    console.log(`SVCHAT: FAIL — ${why}`);
    app.exit(3);
  };

  try {
    // AUTOBOT_SVCHAT_QUERY lets one fixture answer more than one question — `display=block`
    // re-runs the hostile-host case the library now claims to survive.
    await win.loadFile(FIXTURE, process.env.AUTOBOT_SVCHAT_QUERY ? { search: process.env.AUTOBOT_SVCHAT_QUERY } : undefined);
  } catch (e) {
    return fail(`the fixture would not load: ${(e && e.message) || e}`);
  }

  // The fixture resolves its own report once the lazy chunk has settled; poll for it rather than
  // guessing a delay, and say so if it never arrives.
  let out = null;
  for (let i = 0; i < 100; i++) {
    out = await win.webContents.executeJavaScript("window.__probe || null").catch(() => null);
    if (out) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  if (!out) return fail("the fixture never reported — the module script did not run to completion");
  console.log("SVCHAT evidence:", JSON.stringify(out, null, 1));

  if (out.stage === "import") return fail("the library bundle would not import over file://", out);
  if (!out.registered) return fail("importing the bundle did not register <sv-agent-chat>", out);
  if (!out.bridge) return fail("the chrome's bridge is absent — window.autobot.agents missing", out);
  if (!out.hostBuilt) return fail("svHost() returned null against a present bridge", out);
  if (!out.shadow) return fail("the element mounted no shadow root", out);
  if (out.emptyState) return fail("the chat stayed on its empty state — the transport never took", out);
  if (!out.defsCount) return fail("the harness reported no agent definitions, so nothing proves it read real ones", out);

  // THE PICTURE, because a structural pass says nothing about whether the thing is usable. An
  // embedded surface has to be LOOKED at, and the component's author has no live session to look
  // with — so the capture is the half of this check that crosses the repo boundary.
  const shot = process.env.AUTOBOT_SVCHAT_SHOT || path.join(require("os").tmpdir(), "svchat.png");
  try {
    const img = await win.capturePage();
    fs.writeFileSync(shot, img.toPNG());
    console.log("  capture:", shot);
  } catch (e) {
    console.log("  capture failed:", (e && e.message) || e);
  }

  console.log(
    `SVCHAT: PASS — the library's chat mounted in a sealed root off the chrome's own bridge and ` +
      `read ${out.defsCount} real agent definition(s) (${(out.defsProjects || []).join(", ")})`
  );
  app.exit(0);
});
