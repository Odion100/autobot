// smoke:summon-drag — THE SHELL IS THE ONLY THING THAT MOVES A SUMMONED FRAME.
//
// HISTORY, because a measurement this file used to carry earned its keep: in the iframe era the
// obvious worry was that a drag faster than the frame put the pointer in the HOST page, needing a
// host-side tracker — and the measurement said no (press inside, move 320px out: host saw 0
// pointer events, the frame saw all 8, mouse capture keeps the gesture with the mousedown's
// frame). The overlay is a SHELL-OWNED VIEW now (d-overlay): there is nothing of ours in the page
// at all, so the host-leak question died structurally and what remains under test is the
// bookkeeping the seam always needed — which is plain node against the injected view factory:
//
//   · every `sv:drag` {phase:"move"} delta is applied EXACTLY, including a long run of them;
//   · the shell's record cannot go stale — nothing else writes the position, and frameBounds is
//     that record exposed;
//   · `end` with no `move` before it (a click on the handle) is a no-op, not a jump;
//   · a drag that runs off the viewport edge is settled back inside it by `end`;
//   · a footprint and a drag compose — the clamp respects the latest of both.
// node --test tests/summon-drag.js
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const summoner = require("../electron/summon.cjs");
const summonServer = require("../electron/summonServer.cjs");

const AREA = { x: 0, y: 44, width: 1200, height: 760 };

const build = async (t) => {
  const views = [];
  const S = summonServer({});
  await S.start();
  t.after(() => { try { S.stop(); } catch {} });
  const sum = summoner({
    win: { contentView: { addChildView() {}, removeChildView() {} } },
    registryCurrent: () => [],
    bounds: () => AREA,
    server: S,
    makeOverlay: (url) => {
      const v = { url, bounds: null, destroyed: false, visible: true };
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
  const tab = { id: 1, kind: "web", appId: null, view: { webContents: { getURL: () => "https://example.com/" } } };
  return { S, sum, views, tab };
};

test("every move delta is applied exactly, and the record is the single source", async (t) => {
  const { sum, views, tab } = await build(t);
  const { token } = sum.summon(tab, { tag: "sv-button", attrs: {} }, 100, 100);
  sum.onFrameEvent(token, "sv:footprint", { width: 200, height: 120 });
  const start = sum.frameBounds(token);
  assert.deepStrictEqual([start.left, start.top, start.w, start.h], [100, 100, 200, 120]);

  // a long run of small deltas — each applied, none lost, none rounded away twice
  for (let i = 0; i < 40; i++) sum.onFrameEvent(token, "sv:drag", { phase: "move", dx: 3, dy: 2 });
  const after = sum.frameBounds(token);
  assert.strictEqual(after.left, 220, "40 × dx3 applied exactly");
  assert.strictEqual(after.top, 180, "40 × dy2 applied exactly");
  // ...and the VIEW was placed where the record says, in window coordinates
  const v = views[0];
  assert.deepStrictEqual(v.bounds, { x: AREA.x + 220, y: AREA.y + 180, width: 200, height: 120 });
});

test("end with no move is a no-op; a drag off the edge settles back inside the viewport", async (t) => {
  const { sum, tab } = await build(t);
  const { token } = sum.summon(tab, { tag: "sv-button", attrs: {} }, 50, 50);
  sum.onFrameEvent(token, "sv:footprint", { width: 300, height: 200 });

  const before = sum.frameBounds(token);
  sum.onFrameEvent(token, "sv:drag", { phase: "start" });
  sum.onFrameEvent(token, "sv:drag", { phase: "end" });
  assert.deepStrictEqual(sum.frameBounds(token), before, "a click on the handle moves nothing");

  // run it far off the right edge, then end — the settle clamps it back inside
  sum.onFrameEvent(token, "sv:drag", { phase: "start" });
  for (let i = 0; i < 100; i++) sum.onFrameEvent(token, "sv:drag", { phase: "move", dx: 50, dy: 0 });
  sum.onFrameEvent(token, "sv:drag", { phase: "end" });
  const settled = sum.frameBounds(token);
  assert.ok(settled.left + settled.w <= AREA.width, `settled inside: ${settled.left}+${settled.w} <= ${AREA.width}`);
  assert.ok(settled.left >= 0, "never past the left edge either");
});

test("an absurd footprint is clamped to the area the shell grants, not obeyed", async (t) => {
  const { sum, tab } = await build(t);
  const { token } = sum.summon(tab, { tag: "sv-button", attrs: {} }, 10, 10);
  sum.onFrameEvent(token, "sv:footprint", { width: 99999, height: 99999 });
  const b = sum.frameBounds(token);
  assert.ok(b.w <= AREA.width - 16 && b.h <= AREA.height - 16, `clamped: ${b.w}x${b.h}`);
});
