// REMEMBERING HIS TABS — what gets written down, and how a window is rebuilt from it.
//
// His ask, 2026-12-04: "if I refresh the app, the tabs should be remembered." A workspace you lose
// on restart is not a workspace, and sets only pay off if the pile you parked is still parked
// tomorrow.
//
// WHAT IS SAVED IS THE ADDRESS, NOT THE TAB. Tab ids are minted fresh on every boot, so a saved
// record carries the url plus the three facts that are useless apart: which SET it was in, which
// AREA of that set, and whether that area was SHOWING it.
//
// Pure, for the same reason panes.cjs and sets.cjs are: main.cjs owns electron views and cannot be
// required by a test without booting the app, so the decisions live here and main does the IO.

const SHAPE_VERSION = 1;

/** The file's contents, from live state. `tabs` arrive already flattened by the caller. */
function toPayload({ sets, activeSet, tabs, split, activeA, activeB }) {
  return {
    version: SHAPE_VERSION,
    activeSet,
    sets: (sets || []).map((x) => ({ id: x.id, name: x.name, view: x.view || null })),
    tabs: (tabs || [])
      // A TAB WITH NO ADDRESS CANNOT BE RESTORED, so it is not written down. `about:blank` is the
      // state of a view that never loaded; saving it restores a blank tab he never opened.
      .filter((t) => t.url && !t.url.startsWith("about:"))
      .map((t) => ({
        url: t.url,
        // THE NAME IS SAVED WITH THE ADDRESS. A restored tab is asleep, so it has no page to ask
        // for a title and nothing to show but its host — and for a url with no host (a file, an
        // ip) that left the chip reading "…". The name he gave it by visiting it is free to keep.
        title: t.title || null,
        kind: t.kind === "app" ? "app" : "web",
        appId: t.appId ?? null,
        set: t.set,
        pane: t.pane || 0,
        showing: t.id === activeA ? "a" : t.id === activeB ? "b" : null,
      })),
    split: split || null,
  };
}

/**
 * THE RESTORE PLAN — what to open, in order, and what the window should be showing afterwards.
 *
 * Returns `null` when there is nothing usable, so the caller takes its ordinary path (a fresh
 * profile, a cleared file, a shape from a version that does not exist yet) rather than
 * half-building a window out of a file it did not understand.
 */
function planRestore(saved) {
  if (!saved || saved.version !== SHAPE_VERSION) return null;
  if (!Array.isArray(saved.tabs) || !saved.tabs.length) return null;

  const sets = (Array.isArray(saved.sets) && saved.sets.length ? saved.sets : [{ id: 1, name: "main" }]).map((x) => ({
    id: x.id,
    name: x.name || `set ${x.id}`,
    view: x.view || { split: null, activeA: null, activeB: null },
  }));
  const activeSet = sets.some((x) => x.id === saved.activeSet) ? saved.activeSet : sets[0].id;

  // A TAB WHOSE SET NO LONGER EXISTS IS NOT DROPPED — it goes to the set he will land in. Dropping
  // it loses a page to a bookkeeping mismatch, which is the one thing this feature must never do.
  const open = saved.tabs
    .filter((t) => t && t.url)
    .map((t) => ({
      url: t.url,
      title: typeof t.title === "string" && t.title ? t.title : null,
      kind: t.kind === "app" ? "app" : "web",
      appId: t.appId ?? null,
      set: sets.some((x) => x.id === t.set) ? t.set : activeSet,
      pane: t.pane === 1 ? 1 : 0,
      showing: t.showing === "a" || t.showing === "b" ? t.showing : null,
      // ONLY WHAT THE WINDOW WILL ACTUALLY SHOW LOADS NOW. Thirty pages fetching themselves at boot
      // makes the restart slower and hungrier than the browser this replaces, and most of them are
      // in a set he is not even in.
      defer: true,
    }));

  const here = open.filter((t) => t.set === activeSet);
  const showA = here.find((t) => t.showing === "a") || here.find((t) => t.pane === 0) || here[0] || null;
  const showB = here.find((t) => t.showing === "b") || null;
  for (const t of [showA, showB]) if (t) t.defer = false;

  // A SAVED SPLIT IS ONLY HONOURED IF THIS SET STILL HAS BOTH SIDES — same rule as switching sets,
  // asked at the other door, because a restored window with a blank half has no control in it.
  const bothSides = here.some((t) => t.pane === 0) && here.some((t) => t.pane === 1);
  const split = bothSides ? saved.split || null : null;

  return {
    sets,
    activeSet,
    open,
    split,
    // indices rather than ids, because the caller does not know what ids it will mint
    showA: showA ? open.indexOf(showA) : -1,
    showB: split && showB ? open.indexOf(showB) : -1,
  };
}

module.exports = { SHAPE_VERSION, toPayload, planRestore };
