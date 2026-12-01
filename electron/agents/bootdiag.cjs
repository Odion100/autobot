// BOOT DIAGNOSTICS — leave a log behind for the NEXT restart, because the symptom is transient and
// nothing else records it. The reported fault is a "spurt" of the macOS loading/progress cursor at
// shell start: the pointer flicks to the busy indicator and back, repeatedly, for a few seconds.
//
// Why the existing instruments miss it:
//   - boot-timeline.json records MAIN-PROCESS phases up to did-finish-load (healthy, ~424ms) — it
//     says nothing about renderer activity AFTER the window loads, which is where the spurt lives.
//   - perf.cjs samples every 15s and only fires after a 45s sustained burn — a few-second spurt
//     falls clean through its net, and it writes no log anyway.
//
// What this records, at fine granularity, for a bounded window after boot:
//   - `cursor-changed` per webContents — the DIRECT signal. Chromium shows the progress/wait cursor
//     while a page is busy or loading; this event carries the cursor TYPE, so a flicker to
//     "progress"/"wait" and back is captured literally, with which page caused it.
//   - did-start-loading / did-stop-loading / navigation / fail / render-process-gone / unresponsive
//     per webContents — repeated start→stop loading IS the flickering cursor; this says which URL.
//   - app.getAppMetrics() every second — per-process CPU, so a brief burn that perf.cjs is too
//     coarse to see is on the record.
//
// One JSONL file per boot at ~/.autobot/logs/boot-diag-<epoch>.jsonl (the newest few kept, the rest
// pruned so the folder never grows). Fine recording stops after WINDOW_MS; the file is the evidence.

const fs = require("fs");
const path = require("path");
const os = require("os");

const WINDOW_MS = 120000; // record finely for the first 2 minutes after boot — the spurt is at start
const SAMPLE_MS = 1000; // per-second CPU, fine enough to catch a transient burn
const KEEP = 10; // boot-diag files to retain

const LOG_DIR = path.join(os.homedir(), ".autobot", "logs");

function prune() {
  try {
    const files = fs
      .readdirSync(LOG_DIR)
      .filter((f) => f.startsWith("boot-diag-") && f.endsWith(".jsonl"))
      .sort();
    for (const f of files.slice(0, Math.max(0, files.length - KEEP))) {
      try { fs.unlinkSync(path.join(LOG_DIR, f)); } catch {}
    }
  } catch {}
}

/** Start recording. Returns a stop function. `nowFn` is injectable for tests; defaults to Date.now. */
function start({ app, t0 = Date.now(), nowFn = () => Date.now() } = {}) {
  try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch {}
  const file = path.join(LOG_DIR, `boot-diag-${t0}.jsonl`);
  let stopped = false;

  const write = (rec) => {
    if (stopped) return;
    try {
      fs.appendFileSync(file, JSON.stringify({ at: nowFn() - t0, ...rec }) + "\n");
    } catch {}
  };

  write({ ev: "boot-diag-started", windowMs: WINDOW_MS, sampleMs: SAMPLE_MS });

  // Identify a webContents by id + its current URL, kept short — enough to say WHICH page.
  const who = (wc) => {
    try {
      return { wc: wc.id, url: (wc.getURL() || "").slice(0, 120) };
    } catch {
      return { wc: -1, url: "" };
    }
  };

  // The cursor is the whole point: log only NON-default cursors (progress/wait/etc.), because the
  // default "pointer"/"text" churn as the mouse moves over normal UI would drown the signal.
  const NOISE = new Set([
    "default", "pointer", "hand", "text", "none", "null", "auto", "move", "grab", "grabbing",
    // resize cursors — the mouse crossing a panel divider, not a page being busy
    "col-resize", "row-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize",
    "e-resize", "w-resize", "n-resize", "s-resize",
  ]);

  const attach = (wc) => {
    try {
      wc.on("cursor-changed", (_e, type) => {
        const t = String(type || "").toLowerCase();
        if (!NOISE.has(t)) write({ ev: "cursor", type: t, ...who(wc) });
      });
      wc.on("did-start-loading", () => write({ ev: "load-start", ...who(wc) }));
      wc.on("did-stop-loading", () => write({ ev: "load-stop", ...who(wc) }));
      wc.on("did-start-navigation", (_e, url, isInPlace, isMainFrame) => {
        if (isMainFrame) write({ ev: "nav-start", url: String(url || "").slice(0, 120), wc: wc.id });
      });
      wc.on("did-fail-load", (_e, code, desc, url, isMainFrame) =>
        write({ ev: "load-fail", code, desc, isMainFrame, url: String(url || "").slice(0, 120), wc: wc.id })
      );
      wc.on("render-process-gone", (_e, details) => write({ ev: "renderer-gone", reason: details && details.reason, ...who(wc) }));
      wc.on("unresponsive", () => write({ ev: "unresponsive", ...who(wc) }));
      wc.on("responsive", () => write({ ev: "responsive", ...who(wc) }));
    } catch (e) {
      write({ ev: "attach-error", message: String((e && e.message) || e), wc: (() => { try { return wc.id; } catch { return -1; } })() });
    }
  };

  // Every webContents, existing and future (the chrome window, every tab, every app view).
  try { for (const wc of app.webContents ? [] : []) attach(wc); } catch {}
  let onCreated = null;
  try {
    onCreated = (_e, wc) => { write({ ev: "wc-created", ...who(wc) }); attach(wc); };
    app.on("web-contents-created", onCreated);
  } catch {}

  // Per-second CPU — only processes doing real work, so the log stays legible.
  const sampler = setInterval(() => {
    let metrics = [];
    try { metrics = app.getAppMetrics(); } catch { return; }
    const hot = metrics
      .map((m) => ({ pid: m.pid, type: (m.type || "process").toLowerCase(), pct: Math.round((m.cpu && m.cpu.percentCPUUsage) || 0) }))
      .filter((r) => r.pct >= 10);
    if (hot.length) write({ ev: "cpu", rows: hot });
  }, SAMPLE_MS);
  if (sampler.unref) sampler.unref();

  const stop = () => {
    if (stopped) return;
    write({ ev: "boot-diag-stopped" });
    stopped = true;
    try { clearInterval(sampler); } catch {}
    try { if (onCreated) app.off("web-contents-created", onCreated); } catch {}
    prune();
  };

  const closer = setTimeout(stop, WINDOW_MS);
  if (closer.unref) closer.unref();

  return { stop, file };
}

module.exports = { start, WINDOW_MS, SAMPLE_MS, KEEP };
