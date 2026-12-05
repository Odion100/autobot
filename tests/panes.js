// smoke:panes — A SPLIT IS TWO TAB AREAS (Odion, 2026-12-04).
//
// "They need to split into two tabs. You know what I mean? Two tab areas. Just like how we do the
// document tabs... resizing and switching from tab to tab, being able to drag from tab to tab, and
// bringing it back to being all one. one set instead of two." And why it matters: "I will actually
// use that feature, which I don't use because it's clunky."
//
// The old model was `{side, ratio, other: tabId}` — ONE tab pinned beside the active one. These pin
// the three things that model could not do: a pane holding several tabs, a tab moving between
// panes, and folding back to one set without losing anything.
//
// Run: npm run smoke:panes
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../electron/panes.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };
const S = (tabs, split, activeA, activeB) => ({ tabs: tabs.map((t) => (typeof t === "string" ? { id: t, pane: 0 } : t)), split, activeA, activeB });
const ids = (tabs, pane) => P.paneTabs(tabs, pane).map((t) => t.id);

// ── SPLITTING OFF ─────────────────────────────────────────────────────────────────────────────
{
  const s = P.splitOff(S(["A", "B", "C"], null, "A", null), "C", "right");
  assert.deepStrictEqual(ids(s.tabs, 0), ["A", "B"]);
  assert.deepStrictEqual(ids(s.tabs, 1), ["C"]);
  assert.strictEqual(s.activeB, "C", "the tab he dragged over is what that side shows");
  assert.strictEqual(s.activeA, "A", "and the side he left is still showing what it was");
  assert.deepStrictEqual(s.split, { side: "right", ratio: 0.5 });
  ok("dragging a tab out leaves two AREAS — two tabs on one side, one on the other");
}

// THE ONLY TAB CANNOT BE SPLIT OFF. One empty half and no control that fills it is worse than
// nothing happening, and this is the case a one-tab model never had to think about.
{
  const s = P.splitOff(S(["A"], null, "A", null), "A", "right");
  assert.strictEqual(s.split, null);
  assert.deepStrictEqual(ids(s.tabs, 1), [], "nothing is stranded in a pane by itself");
  ok("dragging out the ONLY tab does nothing rather than leaving half a window blank");
}

// ── DRAGGING BETWEEN THE TWO AREAS ────────────────────────────────────────────────────────────
{
  let s = P.splitOff(S(["A", "B", "C"], null, "A", null), "C", "right");
  s = P.moveToPane(s, "B", 1);
  assert.deepStrictEqual(ids(s.tabs, 0), ["A"]);
  assert.deepStrictEqual(ids(s.tabs, 1), ["C", "B"], "it joins the END of that rail, keeping order");
  assert.strictEqual(s.activeB, "B", "the tab he just dragged is the one showing");
  assert.ok(s.split, "two tabs on the right and one on the left is still a split");
  ok("a second tab dragged across joins the other area rather than replacing what is there");
}

// ...and back again.
{
  let s = P.splitOff(S(["A", "B", "C"], null, "A", null), "C", "right");
  s = P.moveToPane(s, "C", 0);
  assert.strictEqual(s.split, null, "emptying the second area folds back to one set");
  assert.deepStrictEqual(ids(s.tabs, 0), ["A", "B", "C"]);
  assert.strictEqual(s.activeA, "C", "and he is left looking at the tab he dragged back");
  ok("dragging the LAST tab back out of the second area folds it to one set, nothing lost");
}

// THE SIDE HE LEFT MUST STILL SHOW SOMETHING. Moving the active tab out of a pane that still has
// others has to pick one — a pane showing nothing while holding tabs is the clunk he described.
{
  let s = P.splitOff(S(["A", "B", "C"], null, "A", null), "C", "right");
  s = P.moveToPane(s, "A", 1);           // move the LEFT pane's active tab to the right
  assert.strictEqual(s.activeA, "B", "the left side falls to the tab still in it");
  assert.strictEqual(s.activeB, "A");
  assert.deepStrictEqual(ids(s.tabs, 0), ["B"]);
  ok("moving a pane's ACTIVE tab away leaves that pane showing one it still has");
}

// EMPTYING THE LEFT is the case that would otherwise leave a hole on the left with no way to fix
// it — there is no control over there to press once it is blank.
{
  let s = P.splitOff(S(["A", "B"], null, "A", null), "B", "right");
  s = P.moveToPane(s, "A", 1);
  assert.strictEqual(s.split, null, "emptying the LEFT folds back too, rather than leaving a gap");
  assert.deepStrictEqual(ids(s.tabs, 0), ["B", "A"]);
  assert.strictEqual(s.activeA, "A", "still showing the tab he was dragging");
  ok("emptying the FIRST area folds back as well — a blank left half has no control to press");
}

// ── DROP POSITION MEANS SOMETHING ─────────────────────────────────────────────────────────────
{
  let s = P.splitOff(S(["A", "B", "C", "D"], null, "A", null), "C", "right");
  s = P.moveToPane(s, "D", 1);           // rail is C, D
  s = P.moveToPane(s, "B", 1, 0);        // dropped at the FRONT
  assert.deepStrictEqual(ids(s.tabs, 1), ["B", "C", "D"], "dropped at the front, it lands first");
  ok("dropping onto a position in the rail puts it THERE, not wherever the array had it");
}

// ── BACK TO ONE SET, EXPLICITLY ───────────────────────────────────────────────────────────────
{
  let s = P.splitOff(S(["A", "B", "C"], null, "A", null), "C", "right");
  s = P.moveToPane(s, "B", 1);
  const one = P.unsplit(s);
  assert.strictEqual(one.split, null);
  assert.deepStrictEqual(ids(one.tabs, 0), ["A", "C", "B"], "every tab comes back — none dropped");
  assert.deepStrictEqual(ids(one.tabs, 1), []);
  assert.strictEqual(one.activeA, "A", "he keeps looking at what the first area was showing");
  ok("unsplit returns EVERY tab to one rail — the old model could only discard the other side");
}

// ── AND WHAT LAYOUT ASKS ──────────────────────────────────────────────────────────────────────
{
  const two = P.splitOff(S(["A", "B"], null, "A", null), "B", "right");
  assert.strictEqual(P.splitIsLive(two.tabs, two.split), true);
  assert.strictEqual(P.splitIsLive(two.tabs, null), false);
  assert.strictEqual(P.splitIsLive([{ id: "A", pane: 0 }], { side: "right", ratio: 0.5 }), false,
    "a split with nothing in its second pane is not a split");
  assert.strictEqual(P.paneOf(two.tabs, "B"), 1);
  assert.strictEqual(P.paneOf(two.tabs, "A"), 0);
  assert.strictEqual(P.paneOf(two.tabs, "gone"), 0, "an unknown tab answers 0 rather than throwing");
  ok("layout can ask whether a split is real, and which area any tab is in");
}

// Defensive: moving a tab that is not there changes nothing.
{
  const s = S(["A"], null, "A", null);
  assert.strictEqual(P.moveToPane(s, "nope", 1), s);
  ok("moving a tab that does not exist is a no-op, not a throw");
}

// ── THE GEOMETRY HE ACTUALLY SEES ─────────────────────────────────────────────────────────────
// The rails, the divider and the drag backdrop are all placed from this, in the chrome's own
// coordinate space. Three copies of it (main, the divider, the rails) is how a rail ends up over
// the wrong page the first time the dock opens — so there is one, and it is checked here.
const BOX = { x: 0, y: 44, width: 1000, height: 700 };
{
  assert.deepStrictEqual(P.paneRects(BOX, null), { a: BOX, b: null });
  ok("with no split, the one area is the whole content box");

  const r = P.paneRects(BOX, { side: "right", ratio: 0.5 });
  assert.strictEqual(r.b.x - (r.a.x + r.a.width), P.GUTTER, "the gutter between them is uncovered chrome");
  assert.strictEqual(r.a.y, r.b.y, "side by side means the same top");
  assert.strictEqual(r.a.width + P.GUTTER + r.b.width, BOX.width, "and together they fill the box exactly");
  ok("a side-by-side split leaves exactly one gutter, and nothing else unclaimed");

  const d = P.paneRects(BOX, { side: "bottom", ratio: 0.5 });
  assert.strictEqual(d.b.y - (d.a.y + d.a.height), P.GUTTER);
  assert.strictEqual(d.a.x, d.b.x, "stacked means the same left edge");
  assert.strictEqual(d.a.height + P.GUTTER + d.b.height, BOX.height);
  ok("a stacked split does the same on the other axis");

  const narrow = P.paneRects(BOX, { side: "right", ratio: 0.25 });
  assert.ok(narrow.a.width < r.a.width && narrow.b.width > r.b.width, "the ratio moves the boundary");
  assert.strictEqual(narrow.a.width + P.GUTTER + narrow.b.width, BOX.width, "and still fills the box");
  ok("dragging the divider moves the boundary without leaving a gap or an overlap");
}

// THE RAIL IS RESERVED, NOT FLOATED. A rail drawn over the page is invisible — a WebContentsView
// sits above the whole chrome whatever its z-index — so the page has to start BELOW it.
{
  const r = P.paneRects(BOX, { side: "right", ratio: 0.5 });
  const page = P.railInset(r.a);
  assert.strictEqual(page.y, r.a.y + P.RAIL_H, "the page starts exactly where the rail ends");
  assert.strictEqual(page.y + page.height, r.a.y + r.a.height, "and still ends at the bottom of its area");
  assert.strictEqual(page.x, r.a.x);
  assert.strictEqual(page.width, r.a.width, "the rail spans its own area and no further");
  ok("each area reserves its rail, so the page begins below it instead of behind it");

  const tiny = P.railInset({ x: 0, y: 0, width: 100, height: 10 });
  assert.strictEqual(tiny.height, 0, "an area shorter than its rail clamps to zero, never negative");
  assert.strictEqual(P.railInset(null), null);
  ok("a squeezed area clamps rather than producing a negative height");
}

// WHERE A LINK-OPENED TAB LANDS — "only if two tabs are open already, should open up in the next
// tab... the next set of tabs and the split is what I'm saying."
{
  const one = [{ id: 1, pane: 0 }, { id: 2, pane: 0 }];
  // ONE AREA: nothing changes. There is no "other area" to send it to, and inventing one would
  // mean every ⌘-click splits the window.
  assert.strictEqual(P.paneForLink(one, null, 0), 0);

  const two = [{ id: 1, pane: 0 }, { id: 2, pane: 1 }];
  const sp = { side: "right", ratio: 0.5 };
  assert.strictEqual(P.paneForLink(two, sp, 0), 1, "a link from the left opens on the right");
  assert.strictEqual(P.paneForLink(two, sp, 1), 1, "a link from the right STAYS right — all on one side, never into his working pane");

  // A SPLIT THAT IS NOT LIVE IS NOT A SPLIT. One empty pane means one area, however the flag
  // reads — the same rule splitIsLive enforces everywhere else, asked at this door too.
  assert.strictEqual(P.paneForLink(one, sp, 0), 0, "a split with an empty second area sends nothing there");
  ok("a link opens on the RIGHT when two areas are live, and beside its opener when there is one");
}

console.log(`\n  ${n} checks passed — a split is two tab areas, and folding back loses nothing.\n`);
