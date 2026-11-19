// The app registry's write verbs — add, remove, auto-open — against a redirected apps.json.
// smoke:appregistry
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-apps-"));
process.env.AUTOBOT_APPS = path.join(tmp, "apps.json");

const reg = require("../electron/apps/registry.cjs");
const read = () => JSON.parse(fs.readFileSync(process.env.AUTOBOT_APPS, "utf8"));
const got = (id) => reg.current().find((a) => a.id === id);

test("app registry: add → auto-open → reconfigure → remove, and built-ins are untouchable", () => {
  // ADD writes a line, and the entry is addressable through current() without a restart.
  const a = reg.addApp({ title: "Voice Studio", url: "http://localhost:3900", health: "/health", start: ["/bin/true"] });
  assert.ok(a.app && a.app.id === "voice-studio", "add returns the entry with a machine id");
  assert.ok(got("voice-studio"), "the added app is live in current() immediately");
  assert.strictEqual(read().length, 1, "and it landed on disk");

  // AUTO-OPEN OFF writes both gates shut — this is the fix for the adopt-on-boot surprise.
  const off = reg.setAutoOpen("voice-studio", false);
  assert.strictEqual(off.app.autostart, false);
  assert.strictEqual(off.app.adopt, false, "auto-open off closes adopt, not just autostart");
  // ON clears the flag back to the default (absence = adopt when running).
  const on = reg.setAutoOpen("voice-studio", true);
  assert.ok(on.app.adopt === undefined, "auto-open on restores the default by removing the flag");

  // A BUILT-IN IS CODE, NOT A LINE — it cannot be removed or reconfigured through this door.
  assert.ok(reg.isBuiltin("systemview"), "systemview is a built-in");
  assert.ok(reg.removeApp("systemview").error, "removing a built-in is refused, by name");
  assert.ok(reg.setAutoOpen("systemview").error, "setting auto-open on a built-in is refused");

  // REMOVE deletes the line — the thing that was impossible without hand-editing the file.
  const r = reg.removeApp("voice-studio");
  assert.ok(r.ok, "remove reports ok");
  assert.ok(!got("voice-studio"), "and the app is gone from current()");
  assert.strictEqual(read().length, 0, "the line is gone from disk too");
  assert.ok(reg.removeApp("voice-studio").error, "removing what is already gone is a refusal, not a silent ok");
});

test("app metrics: a listening port reads running with a pid; a dead port reads stopped", async () => {
  const http = require("node:http");
  const metrics = require("../electron/apps/appmetrics.cjs");
  const srv = http.createServer((_q, s) => s.end("ok"));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;

  const up = await metrics.metricsFor({ url: `http://127.0.0.1:${port}` });
  assert.strictEqual(up.running, true, "a port with a listener reads running");
  assert.ok(Number.isInteger(up.pid), "and resolves to the listener's pid");
  assert.ok(up.cpu === null || typeof up.cpu === "number", "cpu is a number or an honest null, never a fake zero");

  srv.close();
  await new Promise((r) => setTimeout(r, 50));
  const down = await metrics.metricsFor({ url: `http://127.0.0.1:${port}` });
  assert.strictEqual(down.running, false, "a dead port reads stopped");
  assert.strictEqual(down.cpu, null, "and its cpu is null, not zero");

  // a non-http address resolves no port and never throws
  const none = await metrics.metricsFor({ url: "not-a-url" });
  assert.strictEqual(none.running, false);
});
