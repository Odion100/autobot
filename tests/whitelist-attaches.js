// WHITELISTED IS ATTACHED — held to assertions, including the parts that are easy to get wrong.
//
// His call: *"I don't really think that you should be blocking the ability for agents to connect
// to a new SystemLynx MCP. The whitelist should probably just automatically load whatever is
// whitelisted."*
//
// The whitelist itself is untouched and still the whole security model — an agent passes a NAME,
// never a URL (`tests/same-origin.js` guards the other half of that). What went away is the
// second step: an agent having to discover and call `loadService` before using a service he had
// already approved by listing it. That step protected nothing, and its refusal — `"X" is not
// attached — attach it first` — blamed the caller for it.
//
// SO WHAT IS ASSERTED HERE IS THE THREE THINGS THAT MAKE AUTO-ATTACH SAFE, not the convenience:
//
//   1. ONE DEAD SERVICE DOES NOT STOP THE OTHERS. A whitelist is a list; a list that attaches
//      serially and throws on the first failure would make one stopped process hide every other
//      service on the machine.
//   2. A REFUSAL NAMES THE REAL CAUSE. Three different situations used to produce one sentence.
//      Not whitelisted is HIS decision to change. Whitelisted but down is the service's problem,
//      and the refusal has to say which service and why. Whitelisted and still warming is nobody's
//      fault and about to fix itself. A caller that cannot tell those apart cannot act.
//   3. A MISSING SERVICE IS RETRIED, BUT NOT HAMMERED. Starting a service after the session began
//      is the common case, so a failure cannot be permanent — and a dead port must not be dialled
//      on every tool call either.
//
// Run: npm run smoke:whitelist
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const SRC = process.env.WHITELIST_SRC || path.join(path.dirname(new URL(import.meta.url).pathname), "..", "electron", "agents", "services.cjs");

// THE REAL WHITELIST IS NEVER TOUCHED. It is read from `~/.autobot/services.json` by the module
// under test, so this swaps the file aside and puts it back — a test that rewrote his approvals
// would be a worse bug than the one it was checking for.
const REAL = path.join(os.homedir(), ".autobot", "services.json");
const SAVED = `${REAL}.smoke-backup`;
const had = fs.existsSync(REAL);
if (had) fs.copyFileSync(REAL, SAVED);

const restore = () => {
  try {
    if (had) fs.copyFileSync(SAVED, REAL);
    else fs.rmSync(REAL, { force: true });
    fs.rmSync(SAVED, { force: true });
  } catch {}
};
process.on("exit", restore);

// ─── A REAL SYSTEMLYNX-SHAPED SERVICE, and a port with nothing on it ───────────────────────────
//
// NOT A STUB OF `attach`. The whole question is whether a catalog read that fails takes the
// others down with it, so one service answers a genuine connectionData document over HTTP and the
// other is a port that refuses the connection. Mocking `attach` would assert the mock.
const serve = (body) =>
  new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(body(req)));
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
  });

const deadPort = await new Promise((resolve) => {
  const s = http.createServer(() => {});
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => resolve(p)); // bound once, then closed — nothing is listening on it now
  });
});

const live = await serve(() => ({
  serviceUrl: null, // refined by nobody — `attach` keeps the whitelisted address
  modules: [{ name: "Thing", route: "/thing", methods: [{ fn: "doIt" }, { fn: "readIt" }] }],
  mcp: [],
}));
const liveUrl = `http://127.0.0.1:${live.port}`;

fs.mkdirSync(path.dirname(REAL), { recursive: true });
fs.writeFileSync(
  REAL,
  JSON.stringify([
    { name: "UpService", url: liveUrl },
    { name: "DownService", url: `http://127.0.0.1:${deadPort}` },
  ]),
);

const svc = require_(SRC);

let failures = 0;
const check = (what, fn) => {
  try {
    fn();
    console.log(`ok   ${what}`);
  } catch (e) {
    failures += 1;
    console.log(`FAIL ${what}\n       ${e.message}`);
  }
};

// ─── 1 · ONE DEAD SERVICE DOES NOT STOP THE OTHERS ─────────────────────────────────────────────
//
// CAUGHT, so a warm-up that throws reports as a failed assertion instead of killing this process.
// An attach that rejects is the exact bug rule 1 is about, and a crash says it less clearly than
// a named line does.
let first = null;
let threw = null;
try {
  first = await svc.ready();
} catch (e) {
  threw = e;
}

check("the live service attached without anybody calling loadService", () => {
  assert.ok(svc.attached.has("UpService"), "UpService should be attached off the whitelist alone");
  assert.equal(svc.attached.get("UpService").methods, 2, "both of its methods should be indexed");
});

check("the dead one failed WITHOUT taking the live one down with it", () => {
  assert.ok(!svc.attached.has("DownService"));
  assert.ok(first, "there is a report at all");
  assert.equal(first.failed.length, 1, "exactly one failure");
  assert.equal(first.failed[0].name, "DownService");
  assert.ok(first.failed[0].why, "the failure carries a reason");
});

check("the reason is KEPT, not swallowed", () => {
  assert.ok(svc.errors.get("DownService"), "the dead service's error is held for the refusal to use");
});

check("the warm-up never throws, however dead the whitelist is", () => {
  assert.equal(threw, null, `the warm-up rejected: ${threw && threw.message}`);
  assert.ok(first && Array.isArray(first.failed), "it reports what failed instead of throwing");
});

// ─── 2 · THE REFUSAL NAMES THE REAL CAUSE ──────────────────────────────────────────────────────
const list = svc.whitelist();

check("not whitelisted reads as HIS decision to change, and names the file", () => {
  const t = svc.whyNot("Whatever", { list, errs: svc.errors });
  assert.match(t, /not whitelisted/);
  assert.match(t, /services\.json/, "it says where the whitelist lives");
  assert.match(t, /UpService/, "and what IS whitelisted, so he can see what he has");
});

check("whitelisted but down says which service and WHY", () => {
  const t = svc.whyNot("DownService", { list, errs: svc.errors });
  assert.match(t, /did not come up/);
  assert.ok(!/attach it first/.test(t), "it must never tell the caller to do the step that is gone");
});

check("whitelisted and still warming is nobody's fault and says so", () => {
  const t = svc.whyNot("UpService", { list, errs: new Map() });
  assert.match(t, /has not finished attaching/);
  assert.ok(!/did not come up/.test(t), "warming is not the same sentence as down");
});

check("the three cases are three different sentences", () => {
  const a = svc.whyNot("Whatever", { list, errs: svc.errors });
  const b = svc.whyNot("DownService", { list, errs: svc.errors });
  const c = svc.whyNot("UpService", { list, errs: new Map() });
  assert.equal(new Set([a, b, c]).size, 3, "a collapse back into one sentence is the bug");
});

// A CALL on a service that did not come up must say so rather than blame the caller.
let called = null;
try {
  await svc.call("DownService", "Thing.doIt", {});
} catch (e) {
  called = e.message;
}
check("a call on a down service refuses with the service's own reason", () => {
  assert.ok(called, "it refuses");
  assert.match(called, /did not come up/);
  assert.ok(!/attach it first/.test(called));
});

// ─── 3 · RETRIED, BUT NOT HAMMERED ─────────────────────────────────────────────────────────────
check("ready() does not re-dial a dead port on every single ask", () => {
  const before = svc.ready();
  const after = svc.ready();
  assert.strictEqual(before, after, "inside the retry window it hands back the same warm-up");
});

check("the retry window is a real window, not a permanent give-up", () => {
  assert.ok(svc.RETRY_MS > 0 && svc.RETRY_MS <= 120000, `RETRY_MS is ${svc.RETRY_MS}`);
});

// AND A SERVICE HE STARTS LATER DOES COME UP. The dead port gets something listening on it, and
// the next ask past the window attaches it — no session restart, no verb to call.
const late = await new Promise((resolve) => {
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ modules: [{ name: "Late", route: "/late", methods: [{ fn: "up" }] }], mcp: [] }));
  });
  srv.listen(deadPort, "127.0.0.1", () => resolve(srv));
});
// THE CLOCK IS ADVANCED, NOT WAITED OUT. The window is 30 seconds and the rule is about elapsed
// time, not about this process sitting still — a unit test that sleeps for its own timeout is the
// reason a suite stops being run.
await svc.ready({ now: Date.now() + svc.RETRY_MS + 1 });
check("a service started AFTER the session attaches itself on the next ask", () => {
  assert.ok(svc.attached.has("DownService"), "it came up without a restart and without loadService");
  assert.ok(!svc.errors.get("DownService"), "and its old error is cleared, not left to mislead");
});

live.srv.close();
late.close();
restore();

console.log(failures ? `\n# fail ${failures}` : "\n# fail 0");
process.exit(failures ? 1 : 0);
