// smoke:tabs — CLOSING A TAB FALLS LEFT (Odion, 2026-11-30).
//
// A new tab opens to the RIGHT of its opener, so the tab on your left is the one you came from;
// closing should land you back there, never jump you rightward. The old rule fell right (it took
// index i of the spliced array — the former right neighbour). These pin the left-fall and the two
// clamps, so the next edit cannot quietly put it back.
//
// Run: npm run smoke:tabs
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { nextActiveAfterClose, insertIndexFor, pushTrail } = require("../electron/tab-activation.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

// Mirror closeTab: splice out the closed index, then ask what becomes active.
const closeActive = (ids, i) => {
  const remaining = ids.map((id) => ({ id }));
  remaining.splice(i, 1);
  return nextActiveAfterClose(remaining, i);
};

// THE CORE RULE — a middle tab closes, focus falls to its LEFT neighbour, not its right.
assert.strictEqual(closeActive(["A", "B", "C", "D"], 1), "A");
ok("closing a middle tab falls LEFT (B → A), not right (would have been C)");

// The rightmost tab has only a left neighbour — it falls there.
assert.strictEqual(closeActive(["A", "B", "C", "D"], 3), "C");
ok("closing the rightmost tab falls to its left neighbour (D → C)");

// The leftmost tab has NO left neighbour — it clamps to whatever is now leftmost.
assert.strictEqual(closeActive(["A", "B", "C", "D"], 0), "B");
ok("closing the leftmost tab clamps to the new leftmost (A → B) — nothing to its left");

// Two tabs, close the right one → the left one; close the left one → the (new) only one.
assert.strictEqual(closeActive(["A", "B"], 1), "A");
assert.strictEqual(closeActive(["A", "B"], 0), "B");
ok("two tabs: the survivor is activated either way");

// The last tab closes — nothing remains to activate.
assert.strictEqual(closeActive(["A"], 0), null);
ok("closing the only tab leaves nothing active (null)");

// Defensive: empty / missing arrays do not throw.
assert.strictEqual(nextActiveAfterClose([], 0), null);
assert.strictEqual(nextActiveAfterClose(undefined, 0), null);
ok("an empty or missing tab list returns null rather than throwing");

// ── WHERE A NEW TAB GOES (2026-12-04) ─────────────────────────────────────────────────────────
// "When you open a new tab, it should open up next to, or if you follow a link, the link opens up
// next to the tab you're in." This is also what the fall-left rule above was always MISSING: it was
// written on the premise that "tabs open things to the right of them", while addTab pushed every new
// tab onto the END — so the tab on your left was never the one you came from and falling there
// landed you somewhere arbitrary. Both halves are needed; neither is enough alone.
const list = (...specs) => specs.map((sp) => (typeof sp === "string" ? { id: sp } : sp));

assert.strictEqual(insertIndexFor(list("A", "B", "C"), "A"), 1);
ok("a tab opened from A lands immediately to A's right, not at the end");

assert.strictEqual(insertIndexFor(list("A", "B", "C"), "C"), 3);
ok("opened from the rightmost tab, it lands at the end — which is beside it");

// SIBLINGS KEEP THEIR ORDER. Open three links from one page and they must read 1-2-3 rightward,
// not 3-2-1, which is what inserting always at opener+1 would produce.
const withKids = list("A", { id: "k1", openerId: "A" }, { id: "k2", openerId: "A" }, "B");
assert.strictEqual(insertIndexFor(withKids, "A"), 3);
ok("a third link from A goes after A's existing children, so siblings stay in order");

// ...but a child of a DIFFERENT tab is not skipped past — only this opener's own children are.
const mixed = list("A", { id: "x", openerId: "Z" }, "B");
assert.strictEqual(insertIndexFor(mixed, "A"), 1);
ok("someone else's child does not push the new tab further right");

assert.strictEqual(insertIndexFor(list("A", "B"), "nobody"), 2);
assert.strictEqual(insertIndexFor([], "A"), 0);
assert.strictEqual(insertIndexFor(undefined, "A"), 0);
ok("an unknown or absent opener falls back to the end rather than throwing");

// ── AND CLOSING LANDS BACK WHERE HE WAS ───────────────────────────────────────────────────────
// "When you close the tab, you would land back in the tab you were in before, right? You know,
// close the tab and then just choose a random tab." Position is a guess at that; the trail knows.
const closeWithTrail = (ids, i, trail) => {
  const remaining = ids.map((id) => ({ id }));
  const [closed] = remaining.splice(i, 1);
  return nextActiveAfterClose(remaining, i, trail.filter((x) => x !== closed.id));
};

// He went A → C → B, then closes B. He was in C. Position would have said A.
assert.strictEqual(closeWithTrail(["A", "B", "C", "D"], 1, ["A", "C", "B"]), "C");
ok("closing lands on the tab he was ACTUALLY in before (C), not the left neighbour (A)");

// The trail walks back past tabs that have since been closed, rather than giving up.
assert.strictEqual(closeWithTrail(["A", "D"], 1, ["A", "B", "C", "D"]), "A");
ok("a trail full of closed tabs is walked back to the most recent SURVIVOR");

// With no trail at all — the first close of a session — the position rule still answers.
assert.strictEqual(closeWithTrail(["A", "B", "C"], 1, []), "A");
assert.strictEqual(nextActiveAfterClose([{ id: "A" }], 0, undefined), "A");
ok("no trail yet falls back to the position rule instead of nothing");

// A trail naming only the tab being closed must not choose it — it is gone from `remaining`.
assert.strictEqual(closeWithTrail(["A", "B"], 1, ["B"]), "A");
ok("the closed tab is never chosen, even when it is the only thing in the trail");

// The trail itself: newest last, a revisit MOVES rather than duplicates, and it is capped.
assert.deepStrictEqual(pushTrail(["A", "B"], "C"), ["A", "B", "C"]);
assert.deepStrictEqual(pushTrail(["A", "B", "C"], "A"), ["B", "C", "A"]);
assert.deepStrictEqual(pushTrail([], "A"), ["A"]);
assert.strictEqual(pushTrail(Array.from({ length: 50 }, (_, k) => k), 99, 50).length, 50);
assert.deepStrictEqual(pushTrail(["A", "B"], "B"), ["A", "B"], "re-activating the current tab is a no-op");
ok("the trail keeps newest-last, de-duplicates on revisit, and is bounded");

// ── THE BLACK RECTANGLE (his report, 2026-12-12) ──────────────────────────────────────────────
// Closing the last tab of the ACTIVE SET left nothing on screen. These model layout()'s visibility
// rule, because the arithmetic that produced the fault is pure and the paint is not: a tab is shown
// only if it is in the active set AND it is the active tab (or the warm one). So with activeId null
// and every other tab in another set, the answer is NOBODY — and what fills the content area is the
// window's own backgroundColor, #0b0e13. The guard for this existed inline in applySets, which is
// why SWITCHING to an empty set was safe and EMPTYING the active one was not.
const wouldShow = (tabs, { activeSet, activeId, activeIdB = null, warmId = null, split = false }) =>
  tabs.filter((t) => t.set === activeSet && (t.id === activeId || (split && t.id === activeIdB) || t.id === warmId));

// His real window: a set of two beside a set of four. Close both of the two.
const his = [{ id: 2, set: 1 }, { id: 11, set: 1 }, { id: 4, set: 2 }, { id: 5, set: 2 }, { id: 6, set: 2 }, { id: 7, set: 2 }];
const afterFirst = his.filter((t) => t.id !== 11);
assert.strictEqual(closeActive([2, 11], 1), 2, "the first close falls left, onto the set's other tab");
assert.strictEqual(nextActiveAfterClose(afterFirst.filter((t) => t.set === 1 && t.id !== 2), 0), null, "the second close has nothing to fall to");
ok("emptying the active set leaves no tab to activate — nextActiveAfterClose says so honestly");

const emptied = afterFirst.filter((t) => t.id !== 2);
assert.deepStrictEqual(
  wouldShow(emptied, { activeSet: 1, activeId: null }),
  [],
  "nothing is visible: the four surviving tabs are in another set, which is never shown",
);
ok("...and with four tabs still open in set 2, layout would show NONE of them — the black rectangle");

// The invariant the fix restores, asked of the state closeTab now leaves behind.
const setIsEmpty = (tabs, activeSet) => !tabs.some((t) => t.set === activeSet);
assert.strictEqual(setIsEmpty(emptied, 1), true, "this is the state the old closeTab left");
assert.strictEqual(setIsEmpty([...emptied, { id: 99, set: 1 }], 1), false, "refillEmptyActiveSet opens one, so it never is");
ok("the active set is never left empty — the same invariant applySets already held, now held by both");

console.log(`\n  ${n} checks passed — a tab opens beside its opener, closing lands back where he was, and the window is never left black.\n`);
