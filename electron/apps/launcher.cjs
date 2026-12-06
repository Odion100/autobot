// Launches shell-owned local apps (RFC-001 lane 1). The traps this encodes, verified
// by systemview-test against SystemView's code: health-check BEFORE spawning (their
// `start` attaches to an occupied port and hangs as a child), stdout FILED not piped
// (an unread pipe blocks the child at ~64KB), and the process OUTLIVES the shell
// (Odion's q2 call) — detached + unref, never killed on quit.
const { spawn } = require("child_process");
const { app } = require("electron");
const path = require("path");
const os = require("os");
const fs = require("fs");

const isUp = (health) => fetch(health).then((r) => r.ok).catch(() => false);

// WHAT THE SHELL ITSELF SPAWNED THIS SESSION — appId -> pid. Only these can be STOPPED from the
// dock: a process we started is ours to end. An ADOPTED service (already up when we looked — the
// VoiceStudio case, launched by the user) is never in here, and stopping it is the app's own job,
// not ours to kill by guessing at a port. The map is the honest boundary between the two.
const launched = new Map();
// A DELIBERATE STOP vs A DEATH. stopApp adds an id here so the exit handler can tell "the human
// stopped it" (leave it down) from "it died" (bring it back). The death that mattered: another
// agent's service restart does `kill $(lsof -ti:<port>)`, and `lsof -ti` matches ANY socket on the
// port — including the hub's own client connection, which registration IS — so the sweep takes the
// hub with the service. That is a death, not a stop, and the hub now survives the whole class
// instead of leaving the dashboard empty until someone notices (root cause found 2026-12-06).
const stopping = new Set();
// Respawn history per id, to break a crash loop: an app that dies again within seconds of being
// brought back is broken, not collateral, and respawning it forever is worse than letting it stop.
const respawns = new Map();
const wasLaunched = (id) => launched.has(id);
const pidOf = (id) => launched.get(id) || null;

// Stop an app the shell launched: kill the detached process group it leads. Refuses — by saying so,
// not silently — for an app we did not start, because killing a process we don't own by inferring
// it from a port is exactly the irreversible guess to never make.
function stopApp(id) {
  const pid = launched.get(id);
  if (!pid) return { error: "the shell did not launch this app — stop it in the app itself" };
  stopping.add(id); // a deliberate stop — the exit handler reads this and does NOT respawn
  // WHO ASKED — stamped before the kill. stopApp is the one in-shell path that SIGTERMs an app, and
  // a recurrent hub death with no explanation needed this: the stack names which code path called
  // it (the manage-UI `act`, a programmatic restart). Paired with the hub's own SIGTERM timestamp,
  // a death with NO line here is an EXTERNAL kill — not the shell — which is how "does an agent's
  // test run take the hub down" gets answered instead of guessed. Added 2026-12-06.
  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(
      path.join(logDir, `${id}.log`),
      `[launcher] ${id}: stopApp(pid ${pid}) called at ${new Date().toISOString()}\n${new Error("stopApp caller").stack}\n`,
    );
  } catch {}
  try {
    process.kill(-pid); // the group: detached spawn made the child its leader
  } catch {
    try { process.kill(pid); } catch (e) { return { error: `could not stop: ${e.message}` }; }
  }
  launched.delete(id);
  return { ok: true, id };
}

// -> "adopted" | "launched" | "failed" | "no-start"
async function ensureApp(entry) {
  if (await isUp(entry.health ?? entry.url)) return "adopted";
  if (!entry.start) return "no-start";

  const logDir = path.join(app.getPath("userData"), "logs");
  fs.mkdirSync(logDir, { recursive: true });
  const out = fs.openSync(path.join(logDir, `${entry.id}.log`), "a");
  const env = { ...process.env, PATH: `${process.env.PATH || ""}:/usr/local/bin` };
  delete env.ELECTRON_RUN_AS_NODE;

  // TWO SHAPES OF `start`, and the object one is the contract's (RFC-004 §2).
  //   array   ["/usr/local/bin/systemview", "start", "3000"]   — an absolute binary, no cwd
  //   object  { cwd: "~/Systemly/business", cmd: "npm run app" } — needs a working directory
  //
  // The object form exists because most apps are a repo with a script, and `npm run app` is
  // meaningless without somewhere to run it. Caught by systemview-21 before a cold launch ever
  // happened: `entry.start[0]` on an object is `undefined`, and the failure hides completely
  // while the app is already up, because isUp() returns "adopted" before `start` is read.
  let cmd, args, cwd;
  if (Array.isArray(entry.start)) {
    [cmd, ...args] = entry.start;
  } else if (entry.start && typeof entry.start === "object") {
    // `~` IS SHELL SYNTAX, and there is no shell here — spawn would look for a literal "~"
    // directory. Expand it ourselves rather than reaching for shell:true, which would turn a
    // manifest field into a command line.
    cwd = String(entry.start.cwd || "").replace(/^~(?=$|\/)/, os.homedir());
    [cmd, ...args] = String(entry.start.cmd || "").trim().split(/\s+/);
    if (cwd && !fs.existsSync(cwd)) {
      fs.writeSync(out, `[launcher] ${entry.id}: cwd does not exist: ${cwd}\n`);
      return "failed";
    }
  }
  if (!cmd) {
    fs.writeSync(out, `[launcher] ${entry.id}: unusable "start" — need ["bin",...] or {cwd,cmd}\n`);
    return "failed";
  }

  const child = spawn(cmd, args, {
    stdio: ["ignore", out, out],
    env,
    cwd: cwd || undefined,
    detached: true,
  });
  // THE DEATH LEAVES A STAMP (gaps/SYSTEMVIEW_HUB_DROPS…, filed by buAPI's agent): the hub died
  // five times in one session and nothing anywhere said so — detached + unref meant the exit was
  // absorbed, the next health poll relaunched, and the only symptom was a minute of refused
  // connections corrupting a test run. The child's stderr already lands in this same log file, so
  // the spawn stamp and the exit stamp beside it turn a silent respawn into a readable timeline:
  // when it came up, when it died, with what code or signal, and what it printed last.
  fs.writeSync(out, `[launcher] ${entry.id}: spawned pid ${child.pid} at ${new Date().toISOString()}\n`);
  launched.set(entry.id, child.pid); // ours to stop from the dock
  child.on("exit", (code, signal) => {
    launched.delete(entry.id);
    const deliberate = stopping.delete(entry.id); // true only if stopApp flagged this id
    try {
      fs.writeSync(out, `[launcher] ${entry.id}: pid ${child.pid} EXITED code=${code} signal=${signal} at ${new Date().toISOString()}${deliberate ? " (stopped)" : ""} — if nobody killed it, read the lines above this one\n`);
    } catch {}
    // THE DEATH IS NEVER SILENT — a push, not a log somebody has to pull (the gap Odion named). An
    // ambient emit means a hook can catch it (an auditor's wake) and a window can surface it. Lazy
    // require: sessions does not require this module, so there is no cycle, and loading it here
    // avoids any module-load ordering coupling.
    try {
      require("../agents/sessions.cjs").emitAmbient({
        kind: "app.exited", id: entry.id, code, signal, deliberate, respawning: !deliberate,
      });
    } catch {}
    if (deliberate) return; // the human stopped it — leave it down
    // CRASH-LOOP GUARD. If it has died this fast this often, it is broken, not collateral, and
    // respawning forever is worse than stopping. Keep only the last minute of deaths.
    const now = Date.now();
    const hist = (respawns.get(entry.id) || []).filter((t) => now - t < 60000);
    if (hist.length >= 3) {
      try { fs.writeSync(out, `[launcher] ${entry.id}: died ${hist.length + 1}x within 60s — NOT respawning (crash loop, not collateral)\n`); } catch {}
      respawns.delete(entry.id);
      return;
    }
    respawns.set(entry.id, [...hist, now]);
    // BRING IT BACK. ensureApp adopts if something already holds the port, so a respawn never
    // doubles; the 1s delay lets the port release first.
    setTimeout(() => { ensureApp(entry).catch(() => {}); }, 1000);
  });
  child.unref();

  for (let i = 0; i < 60; i++) {
    if (await isUp(entry.health ?? entry.url)) return "launched";
    await new Promise((r) => setTimeout(r, 500));
  }
  return "failed";
}

module.exports = { ensureApp, isUp, stopApp, wasLaunched, pidOf };
