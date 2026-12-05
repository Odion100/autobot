// TWO TAB AREAS, NOT ONE TAB BESIDE ANOTHER — the split's arithmetic, pure.
//
// His words, 2026-12-04: "they need to split into two tabs. You know what I mean? Two tab areas.
// Just like how we do the document tabs... resizing and switching from tab to tab, being able to
// drag from tab to tab, and bringing it back to being all one. one set instead of two." And the
// reason it has not been used: "I will actually use that feature, which I don't use because it's
// clunky."
//
// WHAT WAS THERE BEFORE could not grow into that. A split was `{ side, ratio, other: tabId }` — a
// SINGLE tab id pinned beside the active one — so there was no second collection for a second rail
// to list, switching panes PROMOTED and DEMOTED tabs between the two slots, and the only way back
// to one was to drop the other tab's slot on the floor. Every one of his three complaints follows
// from that shape rather than from the UI on top of it.
//
// THE MODEL NOW: every tab carries `pane` (0 or 1), each pane has its own active tab, and the
// split is just `{ side, ratio }` — its EXISTENCE is what makes pane 1 real. Folding back to one
// set is then a move of every tab to pane 0 rather than a deletion, which is what makes "bringing
// it back to being all one" lossless.
//
// Pure on purpose, like `tab-activation.cjs`: main.cjs owns electron views and cannot be required
// by a test without booting the app, so the arithmetic that decides what he SEES lives here.

/** Tabs belonging to one pane, in rail order. */
const paneTabs = (tabs, pane) => (tabs || []).filter((t) => (t.pane || 0) === pane);

/**
 * Is a split still real? A pane with nothing in it is not a pane — it is a gap he cannot close.
 * Answered here rather than in layout() so the rule has one home.
 */
const splitIsLive = (tabs, split) => !!split && paneTabs(tabs, 1).length > 0 && paneTabs(tabs, 0).length > 0;

/**
 * MOVE A TAB BETWEEN AREAS — the drag he asked for ("being able to drag from tab to tab").
 *
 * Returns the whole next state rather than mutating, so a test can assert the three things that
 * move together: which pane the tab is in, which tab each pane is now showing, and whether the
 * split survived the move at all.
 *
 * @param {{tabs:Array, split:Object|null, activeA:*, activeB:*}} s
 * @param {*} id     the tab being moved
 * @param {number} pane  0 or 1
 * @param {number} [at]  index within the destination rail; appended when omitted
 */
function moveToPane(s, id, pane, at) {
  const tabs = s.tabs.map((t) => ({ ...t }));
  const moving = tabs.find((t) => t.id === id);
  if (!moving) return s;
  const from = moving.pane || 0;
  moving.pane = pane;

  // REORDER WITHIN THE DESTINATION RAIL. Dropping onto a position has to mean something or the
  // drag is only half a gesture — it would move the tab across and then put it wherever it
  // happened to sit in the underlying array.
  const i = tabs.indexOf(moving);
  tabs.splice(i, 1);
  if (at == null) {
    // Append after the last tab already in that pane, so each rail keeps its own order. WITH THE
    // PANE EMPTY the answer is the END of the list, never the front: the array is one ordering that
    // both rails filter, so inserting at 0 silently reorders the OTHER rail — splitting C off
    // [A,B,C] and folding back came out C,B,A, with A at the end having never moved.
    let last = -1;
    tabs.forEach((t, k) => { if ((t.pane || 0) === pane) last = k; });
    tabs.splice(last === -1 ? tabs.length : last + 1, 0, moving);
  } else {
    const dest = tabs.filter((t) => (t.pane || 0) === pane);
    const anchor = dest[Math.min(at, dest.length - 1)];
    const k = anchor ? tabs.indexOf(anchor) : tabs.length;
    tabs.splice(at >= dest.length ? k + 1 : k, 0, moving);
  }

  let { activeA, activeB, split } = s;
  // The moved tab becomes what its new pane is showing — he dragged it there to look at it.
  if (pane === 0) activeA = id; else activeB = id;
  // ...and the pane it LEFT falls back to something still in it, or to nothing.
  const leftBehind = paneTabs(tabs, from);
  if (from === 0 && activeA === id) activeA = leftBehind[0] ? leftBehind[0].id : null;
  if (from === 1 && activeB === id) activeB = leftBehind[0] ? leftBehind[0].id : null;
  if (from === 0 && !leftBehind.length) {
    // EMPTYING PANE 0 IS NOT A HOLE ON THE LEFT. Everything comes back to one set, keeping the
    // tab he just dragged as the one showing — the alternative is a window with a blank half and
    // no control that fills it.
    for (const t of tabs) t.pane = 0;
    return { tabs, split: null, activeA: id, activeB: null };
  }
  if (from === 1 && !leftBehind.length) return { tabs, split: null, activeA: activeA || id, activeB: null };

  return { tabs, split, activeA, activeB };
}

/**
 * SPLIT — take a tab out of the single rail and start a second area with it.
 * Idempotent against an existing split: dropping another tab over there just moves it.
 */
function splitOff(s, id, side) {
  const next = moveToPane({ ...s, split: s.split || { side, ratio: 0.5 } }, id, 1);
  // A split needs something on BOTH sides. Dragging the only tab out is a no-op rather than a
  // window with one empty half.
  if (!splitIsLive(next.tabs, next.split)) return { ...s, split: null };
  return { ...next, split: { ...(next.split || {}), side, ratio: (s.split && s.split.ratio) || 0.5 } };
}

/**
 * BACK TO ONE SET — "bringing it back to being all one. one set instead of two."
 * Every tab returns to the single rail in rail order; nothing is dropped. What he was looking at
 * in pane A stays what he is looking at.
 */
function unsplit(s) {
  const tabs = s.tabs.map((t) => ({ ...t, pane: 0 }));
  return { tabs, split: null, activeA: s.activeA || (tabs[0] && tabs[0].id) || null, activeB: null };
}

/**
 * WHERE A LINK-OPENED TAB LANDS. His ask, 2026-12-05: "any link that's already set up to open up
 * in the new tab... only if two tabs are open already, should open up in the next tab. I mean,
 * the next set of tabs and the split is what I'm saying."
 *
 * With two areas live, a link opens in the OTHER one — which is what a split is for: keep the
 * page you are reading, put what you opened beside it. With one area there is no other area, so
 * it opens beside its opener exactly as it always did.
 *
 * Pure because it is a RULE, not plumbing: the alternative is an expression buried in a window
 * handler that no test can reach, which is where the old address guess lived too.
 */
function paneForLink(tabs, split, fromPane) {
  const from = fromPane === 1 ? 1 : 0;
  if (!splitIsLive(tabs, split)) return from;
  // WITH A SPLIT LIVE, A CHILD LANDS ON THE RIGHT — from either side. From pane 0 that is
  // "keep the page you are reading, put what you opened beside it"; from pane 1 it is "all
  // on one side": a tab already on the right spawning into pane 0 dumps its child into the
  // pane he is working in, which is how an eBay listing opened by the automation landed on
  // top of his work (his correction, 2026-12-05 — "it should open up on the right side if
  // there's a split... that way it would have been all on one side").
  return 1;
}

/** Which pane holds a tab — used to switch WITHIN a pane rather than promoting between them. */
const paneOf = (tabs, id) => {
  const t = (tabs || []).find((x) => x.id === id);
  return t ? t.pane || 0 : 0;
};

// ---- THE GEOMETRY, beside the model that decides what goes in it ---------------------------
// `side` "right" puts the second area beside the first, "bottom" puts it under. `ratio` is the
// first area's share. The GUTTER between them is deliberately UNCOVERED chrome: native views
// swallow the mouse inside their own bounds, so that gap is the only place a divider can be
// grabbed at all.
const GUTTER = 6;

// A RAIL PER AREA, above its own page. The room is RESERVED rather than floated over, the same
// way the dock and the agents panel reserve theirs — chrome drawn without that reserve is simply
// invisible behind the page, which is the first thing every surface in this shell has to learn.
const RAIL_H = 32;
const railInset = (rect) => (rect ? { ...rect, y: rect.y + RAIL_H, height: Math.max(0, rect.height - RAIL_H) } : null);

function paneRects(box, sp) {
  if (!sp) return { a: box, b: null };
  if (sp.side === "right") {
    const aw = Math.round((box.width - GUTTER) * sp.ratio);
    return {
      a: { x: box.x, y: box.y, width: aw, height: box.height },
      b: { x: box.x + aw + GUTTER, y: box.y, width: box.width - aw - GUTTER, height: box.height },
    };
  }
  const ah = Math.round((box.height - GUTTER) * sp.ratio);
  return {
    a: { x: box.x, y: box.y, width: box.width, height: ah },
    b: { x: box.x, y: box.y + ah + GUTTER, width: box.width, height: box.height - ah - GUTTER },
  };
}

module.exports = { GUTTER, RAIL_H, paneRects, railInset, paneTabs, paneOf, splitIsLive, paneForLink, moveToPane, splitOff, unsplit };
