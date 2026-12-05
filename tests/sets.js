// smoke:sets — A SET OWNS A LAYOUT, NOT JUST A LIST (Odion, 2026-12-04).
//
// "In that top row where it says one set, what if you actually had sets of tabs? If I was to switch
// into another set, I could only have the split here and I could have another set where there's no
// split... I use Chrome right now, I got a bunch of tabs open on Chrome. But when I'm working, I
// don't want to see all those tabs... but in another set." And the prize: "I wouldn't use Chrome at
// all anymore."
//
// The thing a plain tab-group would get wrong is in his sentence: the split he set up while working
// must NOT follow him into the set where he keeps everything else. So these pin the layout crossing
// — or failing to — far more than they pin the filtering.
//
// Run: npm run smoke:sets
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../electron/sets.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };
const ids = (tabs, setId) => S.setTabs(tabs, setId).map((t) => t.id);

// A work set with a split, and a second set with nothing in it yet.
const base = () => ({
  sets: [S.newSet(1, "work"), S.newSet(2, "junk")],
  activeSet: 1,
  tabs: [
    { id: "A", set: 1, pane: 0 },
    { id: "B", set: 1, pane: 0 },
    { id: "C", set: 1, pane: 1 },
    { id: "X", set: 2, pane: 0 },
    { id: "Y", set: 2, pane: 0 },
  ],
  split: { side: "right", ratio: 0.5 },
  activeA: "A",
  activeB: "C",
});

// ── THE LAYOUT DOES NOT TRAVEL ────────────────────────────────────────────────────────────────
{
  const s = S.switchTo(base(), 2);
  assert.strictEqual(s.activeSet, 2);
  assert.strictEqual(s.split, null, "the work set's split must NOT follow him into the other set");
  assert.strictEqual(s.activeB, null);
  assert.strictEqual(s.activeA, "X", "he lands on something that is actually in this set");
  ok("switching sets leaves the split behind — the whole point of his ask");

  // ...and going back restores it exactly, which is the other half and the harder one.
  const back = S.switchTo(s, 1);
  assert.deepStrictEqual(back.split, { side: "right", ratio: 0.5 }, "the work split is waiting where he left it");
  assert.strictEqual(back.activeA, "A");
  assert.strictEqual(back.activeB, "C");
  ok("coming back restores the split AND both panes' tabs, not just the list");
}

// A SET REMEMBERS WHAT IT WAS SHOWING, not merely its tabs.
{
  let s = S.switchTo(base(), 2);
  s = { ...s, activeA: "Y" };              // he looks at Y over here
  s = S.switchTo(s, 1);
  s = S.switchTo(s, 2);
  assert.strictEqual(s.activeA, "Y", "it is still showing Y, not the first tab in the list");
  ok("a set remembers which page it was on across a round trip");
}

// ── A SPLIT THAT NO LONGER HAS TWO SIDES IS NOT RESTORED ──────────────────────────────────────
{
  // C is the only tab in the work set's second area. Move it away while the set is hidden, and the
  // saved split now describes a window with a blank half and no control in it to press.
  let s = S.switchTo(base(), 2);
  s = { ...s, tabs: s.tabs.map((t) => (t.id === "C" ? { ...t, set: 2, pane: 0 } : t)) };
  s = S.switchTo(s, 1);
  assert.strictEqual(s.split, null, "a saved split with an empty side is dropped rather than restored");
  assert.strictEqual(s.activeB, null);
  assert.ok(["A", "B"].includes(s.activeA));
  ok("a split whose other half left while the set was hidden does not come back as a blank pane");
}

// ── MOVING A TAB BETWEEN SETS ─────────────────────────────────────────────────────────────────
{
  const s = S.moveTabToSet(base(), "B", 2);
  assert.deepStrictEqual(ids(s.tabs, 1), ["A", "C"]);
  assert.deepStrictEqual(ids(s.tabs, 2), ["X", "Y", "B"]);
  assert.ok(s.split, "the work split survives — B was not part of it");
  ok("a tab sent to another set leaves this one and joins that one");

  // THE DESTINATION REMEMBERS IT, so arriving there shows what he just sent rather than whatever
  // was there before.
  const there = S.switchTo(s, 2);
  assert.strictEqual(there.activeA, "B");
  ok("switching to the destination shows the tab he just sent over");
}

// Sending away the tab that IS the second area collapses the split rather than leaving a hole.
{
  const s = S.moveTabToSet(base(), "C", 2);
  assert.strictEqual(s.split, null, "the second area lost its only tab, so there is no split");
  assert.strictEqual(s.activeB, null);
  assert.strictEqual(s.activeA, "A");
  assert.deepStrictEqual(ids(s.tabs, 1), ["A", "B"]);
  ok("sending away the only tab in an area folds the split instead of leaving half a window blank");
}

// A tab never arrives in a pane the destination does not have.
{
  const s = S.moveTabToSet(base(), "C", 2);
  assert.strictEqual(s.tabs.find((t) => t.id === "C").pane, 0,
    "it lands in the first area — carrying pane 1 across would resurrect a split that set never had");
  ok("a moved tab lands in the destination's first area, never in a pane it does not have");
}

// ── ADDING ────────────────────────────────────────────────────────────────────────────────────
{
  const s = S.addSet(base(), "reading");
  assert.strictEqual(s.sets.length, 3);
  assert.strictEqual(s.activeSet, 3, "a set you then have to go and find is half a gesture");
  assert.strictEqual(s.split, null, "a brand new set is empty, so it has no split and no tab");
  assert.strictEqual(s.activeA, null);
  // ...and the set he left kept its layout.
  assert.deepStrictEqual(s.sets.find((x) => x.id === 1).view.split, { side: "right", ratio: 0.5 });
  ok("adding a set goes there, and the set left behind keeps its layout");
}

// ── CLOSING ───────────────────────────────────────────────────────────────────────────────────
{
  const s = S.closeSet(base(), 2);
  assert.strictEqual(s.sets.length, 1);
  assert.deepStrictEqual(ids(s.tabs, 1).sort(), ["A", "B", "C", "X", "Y"],
    "its tabs move rather than being destroyed — a control that quietly closes nine pages is one nobody presses twice");
  ok("closing a set keeps its tabs, moving them to the one that remains");

  // closing the set he is IN lands him properly in the other, with that set's own layout
  const away = S.closeSet(base(), 1);
  assert.strictEqual(away.activeSet, 2);
  assert.strictEqual(away.split, null, "he lands in set 2, which has no split of its own");
  ok("closing the set he is standing in lands him in the other one, under ITS layout");

  // the last set cannot go — a window with no set has nowhere to put the next tab
  const one = { ...base(), sets: [S.newSet(1, "only")] };
  assert.deepStrictEqual(S.closeSet(one, 1), one);
  ok("the last set cannot be closed");
}

// ── DEFENSIVE ─────────────────────────────────────────────────────────────────────────────────
{
  const b = base();
  assert.strictEqual(S.switchTo(b, 99), b, "switching to a set that does not exist changes nothing");
  assert.strictEqual(S.switchTo(b, 1), b, "switching to the set you are in is a no-op, not a save-and-reload");
  assert.strictEqual(S.moveTabToSet(b, "nope", 2), b);
  assert.strictEqual(S.moveTabToSet(b, "A", 99), b);
  assert.strictEqual(S.moveTabToSet(b, "A", 1), b, "moving a tab to the set it is already in does nothing");
  assert.strictEqual(S.renameSet(b, 1, "   ").sets[0].name, "work", "a blank name is refused, not applied");
  assert.strictEqual(S.renameSet(b, 1, " planning ").sets[0].name, "planning");
  ok("unknown sets, unknown tabs and blank names are no-ops rather than throws");
}

console.log(`\n  ${n} checks passed — a set carries its own layout, and the split stays where he left it.\n`);
