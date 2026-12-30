// THE CONSOLE HOST (RFC-105) — agent scripts run where the sessions live.
//
// Every existing agent door onto a service is one-shot and stateless: `probe` cannot hold a
// session (buAPI G-168 — a signIn answers a real Set-Cookie and the next call goes out anonymous),
// and the workaround it taught was hand-rolled curl, which misses the envelope and produces
// confident answers about `undefined`. This module is the inversion: one hidden page context per
// origin, living in the shell's own partition, where a script composes calls, keeps REPL state
// between runs, and gets back an echo of what the wire actually received.
//
// WHY IT LIVES IN THE SHELL and not beside `Autobot.Test` (where RFC-105 first placed it): a
// `WebContentsView` exists only in the Electron main process. `systemview/service.js` (:6100) is a
// plain node process — the same reason shellService.cjs gives for its own existence ("a separate
// node has no BrowserWindow and no webContents"). The document was corrected in the open; the
// module is served as `AutobotShell.Console.run`.
//
// NEVER HIS WINDOW. The context this module evaluates into is created by a factory main.cjs hands
// in, and that factory never calls `addChildView` — the view is not in the tab strip, not visible,
// and is not any page he has open. His pages stay read-only to this design exactly as they are to
// CDP reads. The factory is injected (the makeOverlay precedent) so everything here — the queue,
// fresh semantics, the timeout, the serialization cap — is testable in plain node against a fake.
//
// THE BOUNDS, each one a claim in RFC-105:
//   - one evaluation per context at a time; a second call QUEUES (two scripts interleaving in one
//     scope is a race nobody asked for) — c-calls-queue-never-interleave
//   - a script that outruns its timeout gets the timeout NAMED, and the context is RESET — the
//     zombie evaluation cannot be aborted, so letting the next queued script share its scope would
//     be exactly the interleave the queue exists to prevent. The reply says the scope was
//     discarded; it is never an empty answer — c-failures-speak
//   - results are serialized under a stated cap, truncation said in the reply — c-failures-speak
//   - `origin` names a REGISTERED app or the call is refused with the registry named as the
//     bound — an origin's session is a credential, so arbitrary URLs are not origins here

const MAX_RESULT = 64 * 1024; // the reply cap — truncation is STATED, never silent
const DEFAULT_TIMEOUT = 30_000;
const MAX_TIMEOUT = 120_000;
const MIN_TIMEOUT = 1_000;

// THE IN-PAGE HARNESS — installed once per context, idempotent. Scripts run as AsyncFunction
// bodies over ONE persistent `scope` object; `console.*` inside a script is a parameter shadowing
// the page's own console (captured per run without touching the page's global — the queue
// guarantees two runs never capture at once); `echo` is the array slice 2's use() wrap pushes
// {service, module, method, args, ms} rows onto, so the plumbing is stable before the runtime
// lands. Serialization happens IN the page: a JSON string under the cap crosses the IPC boundary
// whole, and a value that will not stringify (cycles, functions, bigints) is said rather than
// thrown.
const HARNESS = `(() => {
  if (window.__svConsole) return true;
  const MAX = __MAX__;
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const safe = () => {
    const seen = new WeakSet();
    return (k, v) => {
      if (typeof v === "function") return "[function " + (v.name || "anonymous") + "]";
      if (typeof v === "bigint") return String(v) + "n";
      if (v && typeof v === "object") { if (seen.has(v)) return "[circular]"; seen.add(v); }
      return v;
    };
  };
  const fmt = (v) => {
    if (typeof v === "string") return v;
    try { const j = JSON.stringify(v, safe()); return j === undefined ? String(v) : j; } catch { return String(v); }
  };
  const serialize = (value) => {
    let json;
    try { json = value === undefined ? "undefined" : JSON.stringify(value, safe(), 1); } catch (e) { json = JSON.stringify("[unserializable: " + String((e && e.message) || e) + "]"); }
    if (json === undefined) json = JSON.stringify(String(value));
    const truncated = json.length > MAX;
    return { json: truncated ? json.slice(0, MAX) : json, truncated, length: json.length };
  };
  const state = { scope: {}, runs: 0 };
  state.run = async (script) => {
    state.runs += 1;
    const logs = [];
    const echo = [];
    const captured = {};
    for (const level of ["log", "info", "warn", "error", "debug"]) {
      captured[level] = (...a) => {
        try { logs.push({ level, text: a.map(fmt).join(" ") }); } catch {}
        try { console[level](...a); } catch {}
      };
    }
    // PUBLISHED FOR THE RUNTIME: use()'s call wraps push {service, module, method, args, ms} onto
    // the CURRENT run's echo through this pointer. Runs are serialized by the host's queue, so the
    // pointer is never two runs' at once; a zombie evaluation's late rows land in its own old
    // array, never the next caller's.
    state.currentEcho = echo;
    try {
      const fn = new AsyncFunction("scope", "echo", "console", script);
      const value = await fn(state.scope, echo, captured);
      return { ok: true, ...serialize(value), logs, echo, runs: state.runs };
    } catch (e) {
      return {
        ok: false,
        error: { message: String((e && e.message) || e).slice(0, 2000), stack: String((e && e.stack) || "").slice(0, 4000) },
        logs, echo, runs: state.runs,
      };
    }
  };
  window.__svConsole = state;
  return true;
})()`;

/**
 * @param deps.makeContext (app) => { ready?: Promise, evaluate(code) => Promise<any>, destroy() }
 *                         — a hidden page context at that app's origin. Injected because
 *                         WebContentsView only exists in a shell; tests hand in a vm-backed fake.
 * @param deps.apps        () => the live app registry (registry.current()) — the trust list that
 *                         bounds `origin`.
 */
module.exports = function createConsoleHost({
  makeContext,
  apps,
  defaultOrigin = "systemview",
  maxResult = MAX_RESULT,
  defaultTimeout = DEFAULT_TIMEOUT,
  maxTimeout = MAX_TIMEOUT,
  minTimeout = MIN_TIMEOUT,
} = {}) {
  if (typeof makeContext !== "function") throw new Error("console host: makeContext is required");
  const registry = typeof apps === "function" ? apps : () => [];
  const harness = HARNESS.replace("__MAX__", String(maxResult));

  const contexts = new Map(); // origin → { ctx }
  // THE QUEUE LIVES APART FROM THE CONTEXT. A fresh (or a timeout reset) destroys the context and
  // must NOT destroy the ordering — later callers still wait behind earlier ones, whatever happened
  // to the page in between.
  const queues = new Map(); // origin → Promise (the tail of that origin's chain)

  function destroy(origin) {
    const rec = contexts.get(origin);
    if (!rec) return;
    contexts.delete(origin);
    try { rec.ctx.destroy(); } catch {}
  }

  async function ensure(origin, app) {
    let rec = contexts.get(origin);
    if (rec) return rec;
    const ctx = makeContext(app);
    rec = { ctx };
    contexts.set(origin, rec);
    if (ctx.ready) await ctx.ready;
    await ctx.evaluate(harness);
    return rec;
  }

  async function run({ script, origin, fresh, timeout } = {}) {
    if (!script || typeof script !== "string") {
      return { ok: false, error: { message: "script is required — a JavaScript program, run as an async function body over the context's persistent `scope`" } };
    }
    const name = String(origin || defaultOrigin);
    const app = registry().find((a) => a && a.id === name) || null;
    if (!app) {
      // THE REGISTRY IS THE BOUND, and the refusal names it — an origin's session is a credential,
      // so "any URL" is not an origin here (RFC-105, c-origin-adjacency's refusal half).
      const known = registry().map((a) => a && a.id).filter(Boolean);
      return { ok: false, origin: name, error: { message: `"${name}" is not a registered app — the app registry is the bound on console origins. Registered: ${known.join(", ") || "(none)"}` } };
    }
    const ms = Math.max(minTimeout, Math.min(maxTimeout, Number(timeout) || defaultTimeout));

    const prior = queues.get(name) || Promise.resolve();
    const job = prior.catch(() => {}).then(async () => {
      if (fresh) destroy(name);
      let rec;
      try {
        rec = await ensure(name, app);
      } catch (e) {
        // A context that cannot load is a stated refusal, not a hang and not an empty reply.
        destroy(name);
        return { ok: false, origin: name, error: { message: `the ${name} console context could not load: ${String((e && e.message) || e).slice(0, 300)} — is the app up?` } };
      }
      const started = Date.now();
      let timer;
      const timedOut = new Promise((res) => { timer = setTimeout(() => res({ __timeout: true }), ms); });
      const evaluated = rec.ctx
        .evaluate(`window.__svConsole.run(${JSON.stringify(script)})`)
        .catch((e) => ({ ok: false, error: { message: String((e && e.message) || e).slice(0, 500) }, logs: [], echo: [] }));
      const raced = await Promise.race([evaluated, timedOut]);
      clearTimeout(timer);
      const duration = Date.now() - started;

      if (raced && raced.__timeout) {
        // The evaluation cannot be aborted — only abandoned. Abandoning it INTO the shared scope
        // would hand the next queued script a context with a zombie still writing, so the reset is
        // what keeps c-calls-queue-never-interleave true under timeout.
        destroy(name);
        return {
          ok: false, origin: name, timeout: ms, duration,
          error: { message: `timeout after ${ms}ms — the ${name} context was reset and its REPL scope discarded; raise timeout (max ${maxTimeout}ms) or split the script` },
        };
      }

      const r = raced || {};
      const out = { ok: !!r.ok, origin: name, duration, console: r.logs || [], echo: r.echo || [] };
      if (r.error) out.error = r.error;
      if (r.ok) {
        if (r.truncated) {
          out.truncated = true;
          out.resultText = r.json;
          out.resultLength = r.length; // the full size, so "how much was cut" is readable
        } else if (r.json === "undefined") {
          // a script with no return value is a normal script, not a defect
        } else {
          try { out.result = JSON.parse(r.json); } catch { out.resultText = r.json; }
        }
      }
      return out;
    });
    queues.set(name, job);
    return job;
  }

  return {
    run,
    // How many contexts stand right now — a diagnostic, never state anything derives from.
    stats: () => ({ contexts: [...contexts.keys()] }),
    stopAll: () => { for (const origin of [...contexts.keys()]) destroy(origin); },
    _harness: harness, // exposed for the test's vm-backed fake, nothing else reads it
  };
};
