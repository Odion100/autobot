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

// WHY EVERY TEST BELOW CLOSES ITS SERVER IN A `finally`.
// `S.stop()` used to sit on the last line, so the FIRST failing assertion jumped over it, left a
// listening socket holding the event loop open, and `node --test` waited forever. A red test that
// hangs is worse than one that fails: the output is identical to an environment problem, and this
// one was misread as "the harness is throttled" twice in a day before the cause was found.
// The fix is `t.after`, which node:test runs even when an assertion throws.

const require = createRequire(import.meta.url);
const summonServer = require("../electron/summonServer.cjs");

const get = async (url, opts) => {
  const res = await fetch(url, opts);
  return { status: res.status, body: await res.text(), type: res.headers.get("content-type") || "" };
};

test("the transport refuses everything without a live token, and removal is real", async (t) => {
  const events = [];
  const S = summonServer({ onEvent: (token, type, detail) => events.push({ token, type, detail }) });
  t.after(() => { try { S.stop(); } catch {} });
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
});

test("the agent surface is scoped to the ONE agent the token was minted for", async (t) => {
  // A FAKE SUBSTRATE, injected — which is why the server takes `agent` rather than requiring
  // sessions.cjs. The point under test is who may reach what, and that must be provable without a
  // live Claude session, or it would only ever be tested by hand.
  const opened = [];
  const subs = new Map();
  const live = { count: 0 };
  const S = summonServer({
    agent: {
      list: () => [
        { key: "autobot:1", projectCode: "autobot", sessionId: "s-1" },
        { key: "systemview-test:9", projectCode: "systemview-test", sessionId: "s-9" },
      ],
      open: async (opts) => { opened.push(opts); return { key: `${opts.projectCode}:1` }; },
      history: () => [{ kind: "text", text: "earlier" }],
      send: (key, text) => subs.get(key)?.({ kind: "text", text: `echo:${text}` }),
      interrupt: () => "interrupted",
      answerPermission: () => "answered",
      // COUNTED, not just stored by key — a Map keyed on the session cannot tell one subscription
      // from two, which would make the stacking assertion below unable to fail.
      subscribe: (key, cb) => {
        subs.set(key, cb);
        live.count += 1;
        return () => { live.count -= 1; subs.delete(key); };
      },
    },
  });
  t.after(() => { try { S.stop(); } catch {} });
  const port = await S.start();
  const { token } = S.mint({ tag: "sv-agent-chat", attrs: { agent: "autobot", open: true } });
  const call = (method, ...args) =>
    fetch(`http://127.0.0.1:${port}/a/${token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method, args }),
    }).then((r) => r.json());

  // ---- sessions() sees ONLY this agent ----------------------------------------------------------
  const rows = (await call("sessions")).value;
  assert.strictEqual(rows.length, 1, `a summoned frame must not enumerate other agents: ${JSON.stringify(rows)}`);
  assert.strictEqual(rows[0].projectCode, "autobot");

  // ---- THE AGENT IS NOT A PARAMETER -------------------------------------------------------------
  // The frame asking for a different agent must still get its own. If this ever regresses, a token
  // for one conversation becomes a token for all of them, and nothing visible changes.
  const r = await call("open", { projectCode: "systemview-test", sneaky: true });
  assert.strictEqual(r.value.key, "autobot:1");
  assert.strictEqual(opened[0].projectCode, "autobot", "the token's agent must override what was asked for");
  // THE FIELD NAME IS THE CONTRACT, and it is asserted by name because getting it wrong fails
  // SILENTLY: `openAgent` reads `initialEvents`, falls back to a `history` FUNCTION, and a
  // `history` ARRAY matches neither — so the chat attaches, works, and shows an empty transcript.
  // That exact mistake shipped here and was only visible by driving a real chat.
  assert.deepStrictEqual(r.value.initialEvents, [{ kind: "text", text: "earlier" }], "open carries the backlog as initialEvents");
  assert.strictEqual(r.value.history, undefined, "a `history` array would match neither branch of the consumer");

  // ---- a key this frame did not open is refused -------------------------------------------------
  const stolen = await call("send", "systemview-test:9", "hello");
  assert.match(stolen.error || "", /not this frame/, "a frame must not act on another frame's session");

  // ---- DETACHING IS NOT KILLING ----------------------------------------------------------------
  // A frame summoned into an arbitrary page may read and answer a conversation; it must not be able
  // to END one. `dispose` detaches this view and the session stays open — so a host page that
  // dismisses the frame cannot take down a session the user is also holding in a tab.
  assert.strictEqual(live.count, 1, "opening subscribes exactly once");
  assert.deepStrictEqual((await call("dispose", "autobot:1")).value, { ok: true });
  assert.strictEqual(live.count, 0, "dispose must release the shell-side subscription");
  assert.ok(!(await call("send", "autobot:1", "still there")).error, "the session itself must survive a dispose");

  // ---- RE-OPENING IS IDEMPOTENT, which is not cosmetic -----------------------------------------
  // The chat's attach effect re-runs on a dependency change and opens again. With one subscription
  // per key, the second open REPLACES the first; with a list of unsubscribe functions both stay
  // live and every event arrives twice — which reads as the agent repeating itself, not as a bug.
  await call("open", {});
  await call("open", {});
  assert.strictEqual(live.count, 1, "re-opening the same session must not stack subscriptions");

  // ---- an unknown method is refused rather than reaching the substrate --------------------------
  // `kill` is deliberately absent from this surface and therefore lands here. The assertion is the
  // thing keeping it absent: adding it to the door would turn this red.
  assert.match((await call("kill", "autobot:1")).error || "", /unknown method/);

  // ---- and a frame summoned for the multi-agent strip gets NO agent surface at all --------------
  const strip = S.mint({ tag: "sv-agent-chat", attrs: { agent: "*" } });
  const stripCall = await fetch(`http://127.0.0.1:${port}/a/${strip.token}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ method: "sessions", args: [] }),
  }).then((x) => x.json());
  assert.match(stripCall.error || "", /not summoned for a single agent/);

  console.log(`  scoped: sessions=${rows.length} openedAs=${opened[0].projectCode} stolen="${stolen.error}"`);
});
