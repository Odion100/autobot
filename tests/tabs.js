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
const { nextActiveAfterClose } = require("../electron/tab-activation.cjs");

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

console.log(`\n  ${n} checks passed — closing a tab falls left.\n`);
