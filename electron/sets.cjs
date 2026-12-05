// SETS OF TABS — a workspace per context, each with its own tabs AND its own split.
//
// His ask, 2026-12-04: "In that top row where it says one set, what if you actually had sets of
// tabs? If I was to switch into another set, I could only have the split here and I could have
// another set where there's no split... I use Chrome right now, I got a bunch of tabs open on
// Chrome. But when I'm working, I don't want to see all those tabs... but in another set." And the
// prize: "I wouldn't use Chrome at all anymore. Then it will save space on my computer."
//
// SO A SET OWNS A LAYOUT, NOT JUST A LIST. That is the part a plain tab-group would miss: the
// split he set up while working has to stay in the work set and NOT follow him into the one where
// he keeps everything else. Each set therefore carries `split`, `activeA` and `activeB`, saved on
// the way out and restored on the way in — switching is a swap of the whole view, not a filter
// over one.
//
// Pure, like panes.cjs and tab-activation.cjs: main.cjs owns the electron views and cannot be
// required by a test without booting the app, so what decides WHAT HE SEES lives here.

const setTabs = (tabs, setId) => (tabs || []).filter((t) => t.set === setId);

/** A fresh set. `view` is its saved layout — empty until something is put in it. */
const newSet = (id, name) => ({ id, name: name || `set ${id}`, view: { split: null, activeA: null, activeB: null } });

/**
 * SWITCH — save the layout he is leaving, restore the one he is going to.
 *
 * Returns the whole next state because four things move together and a caller that updates three
 * of them has a window showing the wrong page with the right rails. A set with no saved active tab
 * (brand new, or everything in it was closed) falls to its first tab, or to nothing.
 */
function switchTo(s, setId) {
  if (!s.sets.some((x) => x.id === setId)) return s;
  if (setId === s.activeSet) return s;
  const sets = s.sets.map((x) =>
    x.id === s.activeSet ? { ...x, view: { split: s.split, activeA: s.activeA, activeB: s.activeB } } : x
  );
  const target = sets.find((x) => x.id === setId);
  const mine = setTabs(s.tabs, setId);
  const live = (id) => (mine.some((t) => t.id === id) ? id : null);
  const v = target.view || {};
  const activeA = live(v.activeA) || (mine.find((t) => (t.pane || 0) === 0) || mine[0] || {}).id || null;
  const activeB = live(v.activeB);
  // A SAVED SPLIT IS ONLY RESTORED IF IT STILL HAS BOTH SIDES. Tabs can be closed or moved out
  // while a set is hidden, and restoring a split onto an empty half is a blank pane with no
  // control in it — the same rule panes.cjs enforces, asked at the other door.
  const bothSides = !!v.split && mine.some((t) => (t.pane || 0) === 0) && mine.some((t) => (t.pane || 0) === 1);
  return {
    ...s,
    sets,
    activeSet: setId,
    split: bothSides ? v.split : null,
    activeA,
    activeB: bothSides ? activeB || (mine.find((t) => (t.pane || 0) === 1) || {}).id || null : null,
  };
}

/** Add a set and go to it — making one you then have to find is half a gesture. */
function addSet(s, name) {
  const id = Math.max(0, ...s.sets.map((x) => x.id)) + 1;
  const withIt = { ...s, sets: [...s.sets, newSet(id, name)] };
  return switchTo(withIt, id);
}

/**
 * MOVE A TAB TO ANOTHER SET — the gesture behind "a bunch of tabs over here, but not while I'm
 * working". The tab leaves the current view entirely, so whatever it was showing has to fall to
 * something that is still here.
 */
function moveTabToSet(s, id, setId) {
  const moving = (s.tabs || []).find((t) => t.id === id);
  if (!moving || !s.sets.some((x) => x.id === setId) || moving.set === setId) return s;
  // IT JOINS THE END OF THE DESTINATION'S RAIL. The tab list is one ordering that every set
  // filters, so leaving it where it sat drops it into the MIDDLE of the set it arrives in —
  // measured: moving B out of [A,B,C] put it ahead of X and Y rather than after them.
  const tabs = s.tabs.map((t) => (t.id === id ? { ...t, set: setId, pane: 0 } : t));
  const moved = tabs.find((t) => t.id === id);
  tabs.splice(tabs.indexOf(moved), 1);
  let last = -1;
  tabs.forEach((t, k) => { if (t.set === setId) last = k; });
  tabs.splice(last === -1 ? tabs.length : last + 1, 0, moved);
  // A TAB SENT AWAY LANDS IN THE OTHER SET'S FIRST AREA, never in a pane that set may not have.
  // Carrying `pane: 1` across would resurrect a split in a set that has none.
  const here = setTabs(tabs, s.activeSet);
  let { activeA, activeB, split } = s;
  if (activeA === id) activeA = (here.find((t) => (t.pane || 0) === 0) || here[0] || {}).id || null;
  if (activeB === id) activeB = (here.find((t) => (t.pane || 0) === 1) || {}).id || null;
  const bothSides = here.some((t) => (t.pane || 0) === 0) && here.some((t) => (t.pane || 0) === 1);
  if (!bothSides) { split = null; activeB = null; for (const t of here) t.pane = 0; }
  // ...and the destination remembers it, so arriving there shows what he just sent.
  const sets = s.sets.map((x) => (x.id === setId ? { ...x, view: { ...(x.view || {}), activeA: id } } : x));
  return { ...s, tabs, sets, split, activeA, activeB };
}

/**
 * CLOSE A SET. Its tabs are NOT silently destroyed — they move to the set he lands in, because a
 * control that quietly closes nine pages is a control nobody presses twice. The last set cannot be
 * closed: a window with no set has nowhere to put the next tab.
 */
function closeSet(s, setId) {
  if (s.sets.length < 2 || !s.sets.some((x) => x.id === setId)) return s;
  const fallback = s.sets.find((x) => x.id !== setId).id;
  const tabs = s.tabs.map((t) => (t.set === setId ? { ...t, set: fallback, pane: 0 } : t));
  const sets = s.sets.filter((x) => x.id !== setId);
  const next = { ...s, tabs, sets, activeSet: s.activeSet === setId ? fallback : s.activeSet };
  // Land in the fallback properly rather than half-switched, so its own saved layout applies.
  return s.activeSet === setId
    ? switchTo({ ...next, activeSet: setId, sets: sets.map((x) => (x.id === fallback ? x : x)) }, fallback)
    : next;
}

const renameSet = (s, setId, name) => ({
  ...s,
  sets: s.sets.map((x) => (x.id === setId ? { ...x, name: String(name || "").trim() || x.name } : x)),
});

module.exports = { newSet, setTabs, switchTo, addSet, moveTabToSet, closeSet, renameSet };
