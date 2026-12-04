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
function nextActiveAfterClose(remaining, closedIndex, trail) {
  if (!remaining || !remaining.length) return null;
  // WHERE YOU ACTUALLY WERE BEATS WHERE IT SITS. "When you close the tab, you would land back in
  // the tab you were in before, right? You know, close the tab and then just choose a random tab."
  // — 2026-12-04, about the position rule below, which is a GUESS at that answer. The trail knows
  // it: walk back to the most recent tab that is still open. The closed tab is already out of
  // `remaining`, so it cannot be chosen, and a tab closed from the trail is skipped the same way.
  if (trail && trail.length) {
    const live = new Set(remaining.map((t) => t.id));
    for (let k = trail.length - 1; k >= 0; k--) if (live.has(trail[k])) return trail[k];
  }
  // FALLBACK: the left neighbour. With a trail this is only reached on the first close of a
  // session, or when every tab you had visited is gone. After splicing out `closedIndex`, indices
  // below it are unchanged, so the LEFT neighbour is still at closedIndex - 1. Clamp to 0: closing
  // the leftmost tab has no left neighbour, so it falls to whatever is now leftmost.
  const left = Math.max(0, closedIndex - 1);
  return remaining[left]?.id ?? null;
}

/**
 * WHERE A NEW TAB GOES — next to the tab it came from, not at the end of the rail.
 *
 * "When you open a new tab, it should open up next to, or if you follow a link, the link opens up
 * next to the tab you're in" (2026-12-04). This is also the missing half of the fall-left rule
 * above: that rule was written on the premise that "tabs open things to the right of them", and
 * `addTab` pushed every new tab onto the END — so the tab on your left was never the one you came
 * from, and falling there landed you somewhere arbitrary. The premise is true now.
 *
 * SIBLINGS KEEP THEIR ORDER. Opening three links from one page should read 1-2-3 to the right of
 * it, not 3-2-1, so a new tab skips past the ones already opened from the same tab.
 *
 * @param {Array<{id:*, openerId?:*}>} tabs  the tab list BEFORE the insert
 * @param {*} openerId                       the tab this one came from (the active tab, for a
 *                                           plain new tab; the link's page, for a link)
 * @returns the index to splice the new tab in at
 */
function insertIndexFor(tabs, openerId) {
  if (!tabs || !tabs.length) return 0;
  const i = tabs.findIndex((t) => t.id === openerId);
  if (i === -1) return tabs.length; // nothing to sit beside — the end is the honest answer
  let j = i + 1;
  while (j < tabs.length && tabs[j].openerId === openerId) j++;
  return j;
}

/**
 * The focus trail, as a pure function so the order it keeps can be pinned.
 * Most recent LAST. A revisit moves the tab to the end rather than duplicating it, so the trail
 * reads as "where I have been, newest last" and never grows without bound.
 */
function pushTrail(trail, id, cap = 50) {
  const out = (trail || []).filter((x) => x !== id);
  out.push(id);
  return out.length > cap ? out.slice(out.length - cap) : out;
}

module.exports = { nextActiveAfterClose, insertIndexFor, pushTrail };
