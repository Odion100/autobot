// smoke:presence — THE BROADCAST ACTUALLY ARRIVES IN A PAGE THAT HAS NO HUB CLIENT.
//
// RFC-083 §3's lease is only worth anything if the holder reaches every instance, and the two
// directions travel different wires: claims go shell → hub, the broadcast comes hub → consumer.
// SystemView's own window gets the second one by holding the hub service; a SUMMONED page does not
// and never will — it carries the narrow agent bridge. So the shell relays it. If that relay is
// wrong, every unit test on both sides still passes and two windows double-voice in exactly the
// case the feature exists for.
//
// IT STANDS UP ITS OWN HUB. The real one outlives the shell and is shared by every agent on this
// machine, so restarting it to test a module is not this test's to do — and pointing at it would
// make the result depend on whether somebody else restarted it today. A private hub on a private
// port tests the wire and nothing else.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const { App } = require("systemlynx");
// RESOLVED FROM THE PROJECT REGISTRY, never hardcoded — the same rule install-components.cjs
// follows. A literal path makes the test pass on one machine and fail everywhere else, and the
// failure reads as "the module is missing" rather than "your checkout is somewhere else".
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
const SV = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "projects.json"), "utf8"))["systemview-test"];
const Presence = require(path.join(SV, "api", "Presence.js"));

const PORT = 3977;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("a holder broadcast reaches a relay that only has the hub's URL", async (t) => {
  // ---- a hub, with the real module on it -------------------------------------------------------
  const lease = new Presence({ ttlMs: 60000 });
  App.startService({ route: "/systemview/api", port: PORT, host: "localhost" }).module("Presence", {
    mount: function (agentCode, instanceId) { return out(this, lease.mount(agentCode, instanceId)); },
    claim: function (agentCode, instanceId) { return out(this, lease.claim(agentCode, instanceId)); },
    release: function (agentCode, instanceId) { return out(this, lease.release(agentCode, instanceId)); },
    holder: function (agentCode) { return lease.holder(agentCode) || null; },
  });
  function out(ctx, moved) {
    if (moved) ctx.emit("holder", moved);
    return moved || null;
  }
  await wait(900);

  // ---- the relay, which is all a summoned page's shell has -------------------------------------
  process.env.SV_PORT = String(PORT);
  const relay = require("../electron/agents/presenceRelay.cjs");
  const heard = [];
  const r = relay({ deliver: (m) => heard.push(m), log: () => {} });
  r.start();
  for (let i = 0; i < 40 && !r.attached(); i++) await wait(150);
  assert.ok(r.attached(), "the relay never attached to the hub's Presence module");

  // ---- a claim from somewhere else entirely, exactly as the shell's sensor makes it -------------
  const { Client } = require("systemlynx");
  const svc = await Client.loadService(`http://localhost:${PORT}/systemview/api`);
  await svc.Presence.mount("autobot", "instance-one");
  await svc.Presence.mount("autobot", "instance-two");
  await svc.Presence.claim("autobot", "instance-two");
  for (let i = 0; i < 40 && heard.length < 2; i++) await wait(150);

  // THE FIRST MOUNT IS A HOLDER CHANGE (nobody → instance-one); the second mount is NOT (it must
  // not silence the chat the user is already talking to); the claim IS. So two broadcasts, not
  // three — and asserting the count is what catches a relay that fires on every call.
  assert.strictEqual(heard.length, 2, `expected 2 holder changes, heard ${heard.length}: ${JSON.stringify(heard)}`);
  assert.strictEqual(heard[0].holderInstanceId, "instance-one");
  assert.strictEqual(heard[1].holderInstanceId, "instance-two");
  assert.strictEqual(heard[1].agentCode, "autobot");
  assert.ok(heard[1].generation > heard[0].generation, "the generation must rise, or ordering guards cannot work");

  // ---- and the mid-flight read a chat does on mount ---------------------------------------------
  const now = await r.holder("autobot");
  assert.strictEqual(now.holderInstanceId, "instance-two", "holder() is what stops a lone chat sitting silent");
  assert.strictEqual(await r.holder("nobody-here"), null, "an unknown agent is null, never a guess");

  // PRINTED, NOT DIAGNOSTIC'D. `t.diagnostic` is buffered by the reporter and an immediate
  // `process.exit` drops it — so a run that really did assert looked identical to one that somehow
  // skipped to the end. The line below is the proof the assertions were reached.
  console.log(`  heard: ${heard.map((m) => `${m.reason}->${m.holderInstanceId} g${m.generation}`).join(" | ")}`);
  console.log(`  holder() on mount: ${now.holderInstanceId}`);
  process.exit(0); // the hub holds the loop open; the assertions are done
});
