// smoke:summon-server — THE TOKEN IS THE CAPABILITY, AND THE PORT IS THE ORIGIN.
//
// RFC-083 §2's security rests on two structural facts rather than on anyone being careful:
//
//   1. The summon frame is served from the shell's OWN PORT, so it is a different origin from any
//      host page BY CONSTRUCTION. Measured earlier the hard way: a same-origin iframe is fully
//      readable by its host, and nothing about it looks wrong — the chat still renders, the page
//      just happens to be able to read the conversation. That failure leaves no trace, which is why
//      it is asserted here instead of remembered.
//   2. Every route refuses without a live token. Removal is therefore REAL: dropping the token
//      makes the document, the bundle and the event channel all stop answering at once, so a frame
//      that somehow survives in the DOM is inert rather than merely hidden.
//
// None of this needs Electron — it is the transport, and it is worth testing where it is fast.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const summonServer = require("../electron/summonServer.cjs");

const get = async (url, opts) => {
  const res = await fetch(url, opts);
  return { status: res.status, body: await res.text(), type: res.headers.get("content-type") || "" };
};

test("the transport refuses everything without a live token, and removal is real", async () => {
  const events = [];
  const S = summonServer({ onEvent: (token, type, detail) => events.push({ token, type, detail }) });
  const port = await S.start();
  assert.ok(port > 0, "the server must bind a real port");

  const { token, url } = S.mint({ tag: "sv-button", attrs: { label: "hello" } });

  // ---- the frame document is served for a live token -------------------------------------------
  const frame = await get(url);
  assert.strictEqual(frame.status, 200);
  assert.match(frame.type, /text\/html/);
  assert.match(frame.body, /sv-button/, "the frame must carry the component it was minted for");
  assert.match(frame.body, /hosted/, "hosted mode is what makes the frame the positioning unit");
  // THE SHIM MUST NOT TALK TO ITS PARENT. A message posted to the host window is readable by the
  // host page's JS, which hands back what the origin boundary is protecting. Asserted as a string
  // because it is the one mistake most likely to be reintroduced by someone "simplifying" it.
  assert.ok(!/postMessage\s*\(/.test(frame.body), "the frame must never postMessage to its parent");

  // ---- an unknown token gets the same refusal as a dead one ------------------------------------
  const bogus = await get(`http://127.0.0.1:${port}/f/${"0".repeat(32)}`);
  assert.strictEqual(bogus.status, 404);
  // A refusal that distinguished "wrong token" from "no such route" would be a probe oracle.
  const noRoute = await get(`http://127.0.0.1:${port}/nonsense`);
  assert.strictEqual(noRoute.status, 404);
  assert.strictEqual(noRoute.body, bogus.body, "refusals must be indistinguishable");

  // ---- the bundle is served SAME-ORIGIN TO THE FRAME, which file:// could never be --------------
  const entry = await get(`http://127.0.0.1:${port}/b/${token}/lib.entry.js`);
  assert.strictEqual(entry.status, 200, "the frame must be able to import the library over http");
  assert.match(entry.type, /javascript/);

  // ---- ...and cannot be walked out of ----------------------------------------------------------
  for (const climb of ["../../../etc/passwd", "..%2f..%2fpackage.json", "./../../package.json"]) {
    const out = await get(`http://127.0.0.1:${port}/b/${token}/${climb}`);
    assert.strictEqual(out.status, 404, `path traversal must be refused: ${climb}`);
  }

  // ---- the event channel carries the seam's three events ----------------------------------------
  for (const [type, detail] of [
    ["sv:footprint", { width: 320, height: 180 }],
    ["sv:drag", { phase: "start", dx: 0, dy: 0 }],
    ["sv:dismiss", {}],
  ])
    await get(`http://127.0.0.1:${port}/e/${token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, detail }),
    });
  assert.deepStrictEqual(events.map((e) => e.type), ["sv:footprint", "sv:drag", "sv:dismiss"]);
  assert.strictEqual(events[0].detail.width, 320);
  assert.strictEqual(events[1].detail.phase, "start");

  // ---- REMOVAL IS REAL: dropping the token kills every route at once ---------------------------
  S.drop(token);
  assert.strictEqual((await get(url)).status, 404, "the frame document must stop answering");
  assert.strictEqual((await get(`http://127.0.0.1:${port}/b/${token}/lib.entry.js`)).status, 404, "so must the bundle");
  const after = events.length;
  await get(`http://127.0.0.1:${port}/e/${token}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "sv:footprint", detail: { width: 1, height: 1 } }),
  });
  assert.strictEqual(events.length, after, "a dropped frame's events must not be accepted");

  // ---- THE ORIGIN, asserted rather than assumed -------------------------------------------------
  // The whole security property is that this port is not the host page's port. Two summons share
  // the origin with each other and with nothing else.
  const second = S.mint({ tag: "sv-badge", attrs: {} });
  assert.strictEqual(new URL(second.url).origin, `http://127.0.0.1:${port}`);
  assert.notStrictEqual(new URL(second.url).origin, "http://localhost:3000");
  assert.notStrictEqual(new URL(second.url).origin, "https://example.com");

  console.log(`  port=${port} tokens=${S.count()} events=${events.map((e) => e.type).join(",")}`);
  S.stop();
});
