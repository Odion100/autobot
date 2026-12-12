// smoke:summon-teardown — A SUMMONED COMPONENT DIES WITH THE PAGE, AND REMOVAL NEVER ASKS THE
// COMPONENT ANYTHING.
//
// These two are one subject from the user's side and they were the bug actually reported: the old
// overlay was a shell-owned view, so it belonged to the WINDOW rather than to any page — it survived
// every navigation and appeared over the next tab, and its X collapsed the content while leaving an
// empty frame behind. "I can't get rid of it" is what that feels like.
//
// The overlay is a SHELL-OWNED VIEW again now (d-overlay, his 2026-12-12 ruling) — above the page,
// never injected — and these guarantees are exactly what must survive that return: the lifecycle
// stays TAB-BOUND (hidden off its tab, dead on nav/close/menu), so "I can't get rid of it" cannot
// come back. The shell still owns three exits that must not depend on the component behaving at
// all: navigation, tab close, and a dismiss on the context menu. `sv:dismiss` is the component
// ASKING, and every path through it can fail to fire. If asking were the only exit we would have
// rebuilt the reported bug with ceremony.
//
// Needs no Electron: the view factory is INJECTED (makeOverlay), so what is under test is the
// shell's bookkeeping — whether dropping a frame drops its token and destroys its view.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const summoner = require("../electron/summon.cjs");
const summonServer = require("../electron/summonServer.cjs");

// A recorder with the overlay factory's exact surface — the test can assert a view was actually
// DESTROYED, not merely forgotten by the shell, which is the failure that leaves a dead frame on
// screen.
const fakeWc = () => ({
  executeJavaScript: () => Promise.resolve({ ok: true, where: "in-page" }),
  getURL: () => "https://example.com/reading",
});
const webTab = (id, wc) => ({ id, kind: "web", appId: null, view: { webContents: wc } });

const build = () => {
  const views = [];
  const S = summonServer({});
  const sum = summoner({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => [],
    bounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
    server: S,
    makeOverlay: (url) => {
      const v = { url, bounds: null, visible: true, destroyed: false };
      views.push(v);
      return {
        setBounds: (b) => { v.bounds = b; },
        setVisible: (vis) => { v.visible = vis; },
        raise: () => {},
        onFocus: () => {},
        destroy: () => { v.destroyed = true; },
      };
    },
  });
  return { S, sum, views };
};

test("closing or leaving a tab takes its summoned frames with it", async (t) => {
  const { S, sum, views } = build();
  await S.start();
  t.after(() => { try { S.stop(); } catch {} });

  const wc1 = fakeWc();
  const wc2 = fakeWc();
  const a = sum.summon(webTab(1, wc1), { tag: "sv-button", attrs: { label: "one" } }, 10, 10);
  const b = sum.summon(webTab(1, wc1), { tag: "sv-badge", attrs: {} }, 20, 20);
  const c = sum.summon(webTab(2, wc2), { tag: "sv-button", attrs: { label: "other tab" } }, 30, 30);
  assert.ok(a.token && b.token && c.token, "three live summons");
  assert.strictEqual(sum.liveForTab(1), 2);
  assert.strictEqual(sum.liveForTab(2), 1);
  assert.strictEqual(S.count(), 3, "a live frame holds a live token");

  // THE TAB GOES — and takes its own frames and nobody else's. A teardown that swept every frame
  // would be invisible here if only one tab were open, which is exactly how that bug ships.
  const gone = sum.dismissForTab(1);
  assert.strictEqual(gone, 2, "both of that tab's frames");
  assert.strictEqual(sum.liveForTab(1), 0);
  assert.strictEqual(sum.liveForTab(2), 1, "the other tab's frame is untouched");

  // REMOVAL IS REAL, NOT BOOKKEEPING. The views are destroyed...
  assert.strictEqual(views.filter((v) => v.destroyed).length, 2, "both of that tab's views are destroyed");
  assert.strictEqual(views.filter((v) => !v.destroyed).length, 1, "the other tab's view lives");
  // ...and its token stops answering, so a frame that somehow survived in the DOM is inert.
  assert.strictEqual(S.count(), 1, "dropping a frame drops its token");
  assert.strictEqual(S.has(a.token), false);
  assert.strictEqual(S.has(b.token), false);
  assert.strictEqual(S.has(c.token), true);
});

test("removal never depends on the component behaving, and is idempotent", async (t) => {
  const { S, sum } = build();
  await S.start();
  t.after(() => { try { S.stop(); } catch {} });

  const wc = fakeWc();
  const { token } = sum.summon(webTab(7, wc), { tag: "sv-button", attrs: {} }, 0, 0);

  // The shell's own exit, asking the component nothing — this is the context-menu dismiss.
  assert.strictEqual(sum.dismiss(token), true);
  assert.strictEqual(S.has(token), false);

  // A SECOND DISMISS IS A NO-OP, NEVER AN ERROR, and this is not politeness. The shell may already
  // be tearing a frame down for its own reason (navigation) at the moment the component emits
  // `sv:dismiss` — so the race is real, routine, and must be harmless. The payoff is on the
  // component's side: it may emit freely without first checking whether its frame still exists.
  assert.strictEqual(sum.dismiss(token), false, "a frame already gone answers false, not a throw");
  assert.strictEqual(sum.onFrameEvent(token, "sv:dismiss", {}), false, "a dropped frame's last gasp is not an error");
  assert.strictEqual(sum.onFrameEvent(token, "sv:footprint", { width: 100, height: 40 }), false);
  assert.strictEqual(sum.onFrameEvent(token, "sv:drag", { phase: "move", dx: 5, dy: 5 }), false);

  // ...and dismissing a tab with nothing on it is zero, not a crash.
  assert.strictEqual(sum.dismissForTab(999), 0);
});

test("the overlay is tab-bound: hidden the moment he looks elsewhere, back when he returns", async (t) => {
  const { S, sum, views } = build();
  await S.start();
  t.after(() => { try { S.stop(); } catch {} });

  sum.summon(webTab(1, fakeWc()), { tag: "sv-agent-chat", attrs: { agent: "stellar" } }, 10, 10);
  const v = views[0];
  assert.strictEqual(v.visible, true, "born visible over its own tab");
  assert.ok(v.bounds && v.bounds.width > 0, "placed with a real starting size");

  sum.noteTabActivated(2);
  assert.strictEqual(v.visible, false, "another tab active — the first overlay's 'it appeared over the next tab' must not return");
  sum.noteTabActivated(1);
  assert.strictEqual(v.visible, true, "back on its tab, back on screen");
});
