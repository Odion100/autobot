// WHICH TAB BECOMES ACTIVE WHEN YOU CLOSE ONE — and the rule is FALL LEFT.
//
// Odion, 2026-11-30: "Tabs open things to the right of them. So when you close the tab, shouldn't
// you fall to the left?" A new tab opens to the right of the one that spawned it, so the tab on your
// LEFT is the one you came from — closing should land you back there, not jump you rightward into a
// tab you have not seen. The old rule activated index `i` of the spliced array, which is the RIGHT
// neighbour (the former i+1 shifted left into i); this one takes i-1, the left neighbour.
//
// Pure on purpose: `main.cjs` owns the electron views and cannot be required by a test without
// booting the app, so the arithmetic that was wrong lives here where a node suite can pin it.

/**
 * The id to activate after the active tab at `closedIndex` was removed.
 * @param {Array<{id:*}>} remaining  the tabs array AFTER the closed tab was spliced out
 * @param {number} closedIndex       the index the closed tab occupied before the splice
 * @returns the left neighbour's id, clamped to the new leftmost when the leftmost tab closed,
 *          or null when nothing remains.
 */
function nextActiveAfterClose(remaining, closedIndex) {
  if (!remaining || !remaining.length) return null;
  // After splicing out `closedIndex`, indices below it are unchanged, so the LEFT neighbour is still
  // at closedIndex - 1. Clamp to 0: closing the leftmost tab has no left neighbour, so it falls to
  // whatever is now leftmost.
  const left = Math.max(0, closedIndex - 1);
  return remaining[left]?.id ?? null;
}

module.exports = { nextActiveAfterClose };
