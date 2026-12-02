// smoke:sensor — AN IN-PAGE CHAT AND AN OVERLAY CHAT ARE THE SAME THING TO THE LEASE.
//
// RFC-083 §3's consumer keys on `holderInstanceId === mine` and genuinely cannot tell the two kinds
// apart — by design, and that only stays true if the SHELL reports both the same. The failure this
// guards is quiet and plausible: an in-page chat that never claims is permanently mute beside an
// overlay that always speaks, which looks exactly like the lease working correctly.
//
// It drives the real sensor (`electron/summon.cjs`) against a real hub module, so what is asserted
// is the holder the hub actually settled on — not that a function was called.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { App } = require("systemlynx");
const SV = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "projects.json"), "utf8"))["systemview-test"];
const Presence = require(path.join(SV, "api", "Presence.js"));

const PORT = 3978;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("the shell's sensor moves the lease for in-page mounts exactly as it does for overlays", async () => {
  const lease = new Presence({ ttlMs: 60000 });
  App.startService({ route: "/systemview/api", port: PORT, host: "localhost" })
    .module("Presence", Presence.hubMethods(lease, (ctx, moved) => {
      if (moved) ctx.emit("holder", moved);
      return moved || null;
    }));
  await wait(900);

  process.env.SV_PORT = String(PORT);
  const summoner = require("../electron/summon.cjs");

  // An app that DECLARED agents, so the in-page path is the one taken. Two tabs on that origin —
  // the realistic shape of "the same agent's chat open in two windows".
  const REGISTRY = [{ id: "studio", url: "http://localhost:3400", capabilities: ["agents"] }];
  const placed = [];
  const tab = (id) => ({
    id,
    kind: "app",
    appId: "studio",
    view: {
      webContents: {
        getURL: () => "http://localhost:3400/",
        isDestroyed: () => false,
        // the page answers as a real one would once loadAndPlace succeeds
        executeJavaScript: async (js) => { placed.push(js.length); return { ok: true, where: "in-page" }; },
      },
    },
  });

  const S = summoner({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => REGISTRY,
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
  });

  const spec = { tag: "sv-agent-chat", attrs: { agent: "autobot", open: true, embedded: true } };
  const held = () => (lease.holder("autobot") || {}).holderInstanceId || null;

  // ---- first in-page summon takes the lease ----------------------------------------------------
  const first = await S.summon(tab(1), spec, 10, 10);
  assert.strictEqual(first.where, "in-page", "a declared origin must get it in the page, not an overlay");
  await wait(250);
  const one = held();
  assert.ok(one && one.startsWith("in-page-"), `an in-page mount must hold the lease; got ${one}`);

  // ---- A SUMMON IS AN ACT OF ATTENTION, so the new one takes the voice -------------------------
  // This assertion was the other way round first, and getting it wrong is instructive: the hub's
  // `mount` deliberately does NOT steal from a live holder, so I assumed a second summon must not
  // either. But mount's restraint is for an instance that appears WITHOUT attention — a tab
  // restoring at boot, a background window. A summon is the user right-clicking and asking for the
  // chat right here, right now; muting the thing they just asked for would be the bug. So the
  // sensor mounts AND claims, and "does not steal" stays a property of mount alone (Presence.test.js).
  const second = await S.summon(tab(2), spec, 10, 10);
  assert.strictEqual(second.where, "in-page");
  await wait(250);
  const two = held();
  assert.notStrictEqual(two, one, "the chat the user just summoned must be the one that speaks");
  assert.ok(two.startsWith("in-page-"), `expected the tab-2 instance, got ${two}`);

  // ---- switching tabs IS the in-page focus event ------------------------------------------------
  S.noteTabActivated(1);
  await wait(250);
  assert.strictEqual(held(), one, "switching back to the first tab must transfer the lease back");
  S.noteTabActivated(2);
  await wait(250);
  assert.strictEqual(held(), two, "and forward again — this is what 'follows attention' means");

  // Re-activating the tab that ALREADY holds it must be silent — a repeated focus event is not a
  // transfer, and a broadcast per tab switch would be noise on every subscriber.
  S.noteTabActivated(2);
  await wait(250);
  assert.strictEqual(held(), two, "re-activating the holder changes nothing");

  S.noteTabActivated(1);
  await wait(250);
  assert.strictEqual(held(), one, "back to the first");

  // ---- closing the holding tab promotes the other, rather than leaving nobody speaking ----------
  S.noteTabClosed(1);
  await wait(250);
  assert.strictEqual(held(), two, "closing the holder must promote the survivor, not mute everyone");

  // ---- and the last one leaving clears the lane -------------------------------------------------
  S.noteTabClosed(2);
  await wait(250);
  assert.strictEqual(held(), null, "no instances means no holder pointing at a dead window");

  // A COMPONENT WITH NO SINGLE AGENT HAS NO VOICE TO ARBITRATE. The multi-agent strip and every
  // non-chat component must not invent a holder — a lease for something that never speaks would
  // mute a real chat.
  await S.summon(tab(3), { tag: "sv-agent-chat", attrs: { agent: "*" } }, 0, 0);
  await S.summon(tab(3), { tag: "sv-button", attrs: {} }, 0, 0);
  await wait(250);
  assert.strictEqual(lease.state().length, 0, `nothing voiceless may create a lane; got ${JSON.stringify(lease.state())}`);

  console.log(`  in-page lease moved: ${one} -> ${two} -> ${one}, promoted to ${two}, then cleared`);
  console.log(`  placements executed in-page: ${placed.length}`);
  process.exit(0); // the hub holds the loop open; the assertions are done
});
