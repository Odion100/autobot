// smoke:console — THE CONSOLE HOST (RFC-105), proven in plain node against a vm-backed context.
//
// WHY THIS FILE EXISTS. The console is the inversion of G-168: one hidden context per origin where
// an agent's script composes calls, keeps REPL state between runs, and gets failures back in words.
// Everything the host OWNS — the per-origin queue, fresh semantics, the timeout-and-reset, the
// serialization cap, the registry bound on origins — is decidable without a shell, because the
// view factory is injected (the makeOverlay precedent). What this file deliberately does NOT cover:
// that a real WebContentsView loads the hub's console page and stays out of his tab strip — that is
// the live half, proven through the service door once a shell restart arms the module.
//
// The vm sandbox is the page: `window` is a plain object the harness installs itself onto, and the
// AsyncFunction it builds runs in the vm's own realm — same shape executeJavaScript gives the page
// world, minus the browser.
import assert from "node:assert";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const createConsoleHost = require("../electron/agents/console.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

const APPS = [
  { id: "systemview", url: "http://localhost:3000" },
  { id: "blink", url: "http://localhost:4100" },
];

const events = [];
function makeVmContext(app) {
  const sandbox = {
    window: {},
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    setTimeout, clearTimeout,
  };
  vm.createContext(sandbox);
  events.push("created:" + app.id);
  return {
    evaluate: (code) => Promise.resolve(vm.runInContext(code, sandbox)),
    destroy: () => { events.push("destroyed:" + app.id); },
  };
}

function freshHost(overrides = {}) {
  return createConsoleHost({
    makeContext: makeVmContext,
    apps: () => APPS,
    minTimeout: 50,
    defaultTimeout: 150,
    maxTimeout: 300,
    ...overrides,
  });
}

// ── 1 · A SCRIPT RUNS AND ITS VALUE COMES BACK ────────────────────────────────────────────────
{
  const host = freshHost();
  const r = await host.run({ script: "return 1 + 1" });
  assert.equal(r.ok, true);
  assert.equal(r.result, 2);
  assert.equal(r.origin, "systemview"); // the default origin, nobody named one
  ok("a script runs in the default (systemview) context and returns its value");

  // ── 2 · REPL STATE SURVIVES CALLS (c-state-survives-calls) ──────────────────────────────────
  const w = await host.run({ script: "scope.user = { id: 'u1', name: 'Walter' }; return scope.user.id" });
  assert.equal(w.result, "u1");
  const rb = await host.run({ script: "return scope.user.name" });
  assert.equal(rb.result, "Walter");
  ok("a value set on the scope in one call reads back in the next");

  // ── 3 · FRESH EMPTIES IT — the context is recreated, the scope gone ─────────────────────────
  const before = events.filter((e) => e === "destroyed:systemview").length;
  const f = await host.run({ script: "return scope.user", fresh: true });
  assert.equal(f.ok, true);
  assert.equal("result" in f, false); // undefined return — the scope is empty, said by absence
  assert.equal(events.filter((e) => e === "destroyed:systemview").length, before + 1);
  ok("fresh discards the scope and destroys the old context");

  // ── 3.5 · THE ECHO POINTER: what the runtime's use() wraps push lands on THIS run's reply ────
  const ec = await host.run({ script: "window.__svConsole.currentEcho.push({ service: 'buAPI', module: 'Users', method: 'exists', args: [{ email: 'x@y.z' }], ms: 12 }); return 'called'" });
  assert.equal(ec.echo.length, 1);
  assert.equal(ec.echo[0].method, "exists");
  assert.deepEqual(ec.echo[0].args, [{ email: "x@y.z" }]);
  const ecNext = await host.run({ script: "return 'nothing called'" });
  assert.deepEqual(ecNext.echo, []); // the pointer moved with the run — no leak across calls
  ok("a row pushed on currentEcho rides THIS run's reply and never the next one's");

  // ── 4 · CONSOLE OUTPUT IS CAPTURED WHOLE ────────────────────────────────────────────────────
  const c = await host.run({ script: "console.log('hello', { a: 1 }); console.error('bad'); return true" });
  assert.equal(c.console.length, 2);
  assert.equal(c.console[0].level, "log");
  assert.ok(c.console[0].text.includes("hello") && c.console[0].text.includes('{"a":1}'));
  assert.equal(c.console[1].level, "error");
  ok("console.* lands in the reply, per level, objects formatted");

  // ── 5 · AN ERROR IS A RESULT, NEVER AN EMPTY REPLY (c-failures-speak) ───────────────────────
  const e1 = await host.run({ script: "throw new Error('boom')" });
  assert.equal(e1.ok, false);
  assert.equal(e1.error.message, "boom");
  assert.ok(e1.error.stack && e1.error.stack.length > 0);
  ok("a thrown error comes back with its message and stack");

  const e2 = await host.run({ script: "return use('Users')" });
  assert.equal(e2.ok, false);
  assert.ok(/use is not defined/.test(e2.error.message));
  ok("before slice 2, use() refuses honestly — a ReferenceError in words, not a hang");

  // ── 6 · THE QUEUE: TWO SCRIPTS AT ONE CONTEXT NEVER INTERLEAVE (c-calls-queue-…) ────────────
  const a = host.run({ script: "scope.seq = ['a-start']; await new Promise(r => setTimeout(r, 60)); scope.seq.push('a-end'); return scope.seq" });
  const b = host.run({ script: "scope.seq.push('b'); return scope.seq" });
  const [ra, rbq] = await Promise.all([a, b]);
  assert.deepEqual(ra.result, ["a-start", "a-end"]);
  assert.deepEqual(rbq.result, ["a-start", "a-end", "b"]); // b saw a WHOLE, never a's half-run state
  ok("a second script queues behind the first — both complete, neither reads half-run state");
}

// ── 7 · TIMEOUT: NAMED, AND THE CONTEXT IS RESET SO THE ZOMBIE CANNOT INTERLEAVE ──────────────
{
  const host = freshHost();
  await host.run({ script: "scope.keep = 'alive'; return 1" });
  const t = await host.run({ script: "await new Promise(() => {})", timeout: 60 });
  assert.equal(t.ok, false);
  assert.equal(t.timeout, 60);
  assert.ok(/timeout after 60ms/.test(t.error.message) && /scope discarded/.test(t.error.message));
  const after = await host.run({ script: "return scope.keep" });
  assert.equal("result" in after, false); // the reset is real: the old scope did not survive
  ok("a timeout is named in words and the context is reset — the next call gets a clean scope");

  // the clamp: an absurd ask lands on the host's own ceiling
  const t2 = await host.run({ script: "await new Promise(() => {})", timeout: 999999 });
  assert.equal(t2.timeout, 300);
  ok("timeout is clamped to the host's stated maximum");
}

// ── 8 · THE CAP: TRUNCATION IS STATED, NEVER SILENT ───────────────────────────────────────────
{
  const host = freshHost({ maxResult: 100 });
  const r = await host.run({ script: "return 'x'.repeat(500)" });
  assert.equal(r.ok, true);
  assert.equal(r.truncated, true);
  assert.equal(r.resultText.length, 100);
  assert.ok(r.resultLength > 100); // the full size is said, so "how much was cut" is readable
  assert.equal("result" in r, false); // a cut JSON string is not parseable — handed back as text
  ok("a result past the cap comes back truncated and SAYS so, with the full length");

  const cyc = await host.run({ script: "const a = {}; a.self = a; return a" });
  assert.equal(cyc.ok, true);
  assert.equal(cyc.result.self, "[circular]");
  ok("a cyclic value serializes with the cycle said, not thrown");
}

// ── 9 · THE REGISTRY IS THE BOUND ON ORIGINS ──────────────────────────────────────────────────
{
  const host = freshHost();
  const r = await host.run({ script: "return 1", origin: "not-an-app" });
  assert.equal(r.ok, false);
  assert.ok(/not a registered app/.test(r.error.message));
  assert.ok(r.error.message.includes("systemview") && r.error.message.includes("blink"));
  ok("an unregistered origin is refused with the registry named as the bound");

  assert.deepEqual(host.stats().contexts, []); // the refusal created NOTHING — no context for a bad name
  const r2 = await host.run({ script: "return 'hi'", origin: "blink" });
  assert.equal(r2.ok, true);
  assert.equal(r2.origin, "blink");
  await host.run({ script: "return 1" });
  assert.deepEqual(host.stats().contexts.sort(), ["blink", "systemview"].sort());
  ok("a registered origin gets its own context, separate from the default's — and a refused one gets none");

  const none = await host.run({});
  assert.equal(none.ok, false);
  assert.ok(/script is required/.test(none.error.message));
  ok("no script is a stated refusal, not a crash");
}

// ── 10 · A CONTEXT THAT CANNOT LOAD IS A STATED REFUSAL ───────────────────────────────────────
{
  const host = createConsoleHost({
    makeContext: () => ({ ready: Promise.reject(new Error("ECONNREFUSED 127.0.0.1:3000")), evaluate: () => Promise.resolve(), destroy: () => {} }),
    apps: () => APPS,
  });
  const r = await host.run({ script: "return 1" });
  assert.equal(r.ok, false);
  assert.ok(/could not load/.test(r.error.message) && /is the app up/.test(r.error.message));
  ok("a context whose page cannot load refuses in words — a down app is not a hang");
}

// ── 11 · stopAll TEARS EVERY CONTEXT DOWN ─────────────────────────────────────────────────────
{
  const host = freshHost();
  await host.run({ script: "return 1" });
  await host.run({ script: "return 1", origin: "blink" });
  host.stopAll();
  assert.deepEqual(host.stats().contexts, []);
  ok("stopAll destroys every standing context");
}

console.log(`\nconsole-host: ${n} checks green`);
