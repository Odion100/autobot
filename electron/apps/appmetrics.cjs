// Per-app CPU and memory for the Apps page. The shell's own perf agent samples ELECTRON's
// process tree (getAppMetrics); these apps are separate OS processes — a spawned hub, an adopted
// VoiceStudio — so the host asks the OS directly, by the pid LISTENING on the app's port. The
// listener is the process actually doing the app's work (an npm launcher's own pid would undercount
// its server child), which is why this resolves by port rather than by the pid we happened to spawn.
//
// Best-effort and honest: no listener, or ps/lsof unavailable, returns null — the page shows "—",
// never a zero that reads as "idle" when the truth is "unknown". macOS/BSD lsof + ps.
const { execFile } = require("child_process");

const portOf = (u) => { try { return Number(new URL(u).port) || null; } catch { return null; } };

function pidOnPort(port) {
  return new Promise((resolve) => {
    if (!port) return resolve(null);
    execFile("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], { timeout: 2500 }, (err, out) => {
      if (err) return resolve(null);
      const pid = String(out || "").split(/\s+/).filter(Boolean).map(Number).find(Number.isInteger);
      resolve(pid || null);
    });
  });
}

function usage(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve(null);
    execFile("ps", ["-o", "%cpu=,rss=", "-p", String(pid)], { timeout: 2500 }, (err, out) => {
      if (err || !String(out).trim()) return resolve(null);
      const [cpu, rss] = String(out).trim().split(/\s+/).map(Number);
      resolve({ cpu: Math.round((cpu || 0) * 10) / 10, memMB: Math.round((rss || 0) / 1024) });
    });
  });
}

// For one app: its listener pid, whether it is up, and its cpu/mem — all best-effort.
async function metricsFor(app) {
  const pid = await pidOnPort(portOf(app.url) || portOf(app.health));
  const u = pid ? await usage(pid) : null;
  return { pid: pid || null, running: !!u, cpu: u ? u.cpu : null, memMB: u ? u.memMB : null };
}

module.exports = { portOf, pidOnPort, usage, metricsFor };
