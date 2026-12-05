// smoke:session — HIS TABS COME BACK (Odion, 2026-12-04: "if I refresh the app, the tabs should be
// remembered.")
//
// A workspace you lose on restart is not a workspace, so sets and this are one feature. What is
// saved is the ADDRESS, never the tab — ids are minted fresh every boot — plus the three facts
// that are useless apart: which set, which area, and whether that area was showing it.
//
// Run: npm run smoke:session
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../electron/session-store.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const live = {
  sets: [
    { id: 1, name: "work", view: { split: { side: "right", ratio: 0.4 }, activeA: 1, activeB: 3 } },
    { id: 2, name: "junk", view: { split: null, activeA: 5, activeB: null } },
  ],
  activeSet: 1,
  split: { side: "right", ratio: 0.4 },
  activeA: 1,
  activeB: 3,
  tabs: [
    { id: 1, url: "https://systemview.local/a", kind: "web", appId: null, set: 1, pane: 0 },
    { id: 2, url: "https://cloud.digitalocean.com/", kind: "web", appId: null, set: 1, pane: 0 },
    { id: 3, url: "http://localhost:3000/", kind: "app", appId: "systemview", set: 1, pane: 1 },
    { id: 5, url: "https://news.example/", kind: "web", appId: null, set: 2, pane: 0 },
  ],
};

// ── WHAT GETS WRITTEN DOWN ────────────────────────────────────────────────────────────────────
{
  const p = S.toPayload(live);
  assert.strictEqual(p.version, S.SHAPE_VERSION, "the shape is versioned, so a future one is ignored rather than half-read");
  assert.deepStrictEqual(p.tabs.map((t) => t.url), live.tabs.map((t) => t.url));
  assert.deepStrictEqual(p.tabs.map((t) => t.set), [1, 1, 1, 2]);
  assert.deepStrictEqual(p.tabs.map((t) => t.pane), [0, 0, 1, 0]);
  assert.deepStrictEqual(p.tabs.map((t) => t.showing), ["a", null, "b", null],
    "which area was showing which page is the part that makes a restore look like the window he closed");
  assert.strictEqual(p.tabs[2].kind, "app");
  assert.strictEqual(p.tabs[2].appId, "systemview", "an app tab has to come back as that app, not as a url");
  assert.deepStrictEqual(p.sets.map((x) => x.name), ["work", "junk"]);
  ok("the file records the address, the set, the area and which area was showing it");

  // A view that never loaded has no address. Saving it restores a blank tab he never opened.
  const blank = S.toPayload({ ...live, tabs: [...live.tabs, { id: 9, url: "about:blank", set: 1, pane: 0 }, { id: 10, url: "", set: 1, pane: 0 }] });
  assert.strictEqual(blank.tabs.length, 4, "about:blank and an empty address are not written down");
  ok("a tab with no real address is left out rather than restored as a blank");
}

// ── WHAT COMES BACK ───────────────────────────────────────────────────────────────────────────
{
  const plan = S.planRestore(S.toPayload(live));
  assert.deepStrictEqual(plan.sets.map((x) => x.name), ["work", "junk"]);
  assert.strictEqual(plan.activeSet, 1);
  assert.strictEqual(plan.open.length, 4, "every tab comes back, including the ones in the other set");
  assert.deepStrictEqual(plan.split, { side: "right", ratio: 0.4 }, "the work set's split is still there");
  assert.strictEqual(plan.open[plan.showA].url, "https://systemview.local/a");
  assert.strictEqual(plan.open[plan.showB].url, "http://localhost:3000/");
  ok("the window comes back as he left it — both areas showing the page each one was on");

  // THE LAZY HALF, and the only honest part of "it will save space on my computer": thirty pages
  // fetching themselves at boot is a restart slower and hungrier than the browser it replaces.
  assert.strictEqual(plan.open.filter((t) => !t.defer).length, 2, "only the two pages actually on screen load now");
  assert.strictEqual(plan.open[plan.showA].defer, false);
  assert.strictEqual(plan.open[plan.showB].defer, false);
  assert.ok(plan.open.filter((t) => t.set === 2).every((t) => t.defer), "nothing in the set he is not in loads at all");
  ok("only what the window will actually show is fetched — the rest wait to be looked at");
}

// A SPLIT WITH ONE SIDE MISSING IS NOT RESTORED. Tabs can be closed between sessions by anything —
// a crash, a hand-edited file, a set that was pruned — and a restored window with a blank half has
// no control in it to press.
{
  const saved = S.toPayload(live);
  saved.tabs = saved.tabs.filter((t) => t.pane !== 1);  // the second area's only page is gone
  const plan = S.planRestore(saved);
  assert.strictEqual(plan.split, null);
  assert.strictEqual(plan.showB, -1);
  assert.ok(plan.showA >= 0, "he still lands on something");
  ok("a saved split whose other half is gone comes back as one area, not as half a blank window");
}

// A tab whose set vanished is KEPT, in the set he lands in — losing a page to a bookkeeping
// mismatch is the one thing this feature must never do.
{
  const saved = S.toPayload(live);
  saved.sets = saved.sets.filter((x) => x.id === 1);
  saved.activeSet = 1;
  const plan = S.planRestore(saved);
  assert.strictEqual(plan.open.length, 4, "the orphan is not dropped");
  assert.ok(plan.open.every((t) => t.set === 1));
  ok("a tab whose set no longer exists moves to the set he lands in rather than being lost");
}

// ── WHEN THERE IS NOTHING TO RESTORE ──────────────────────────────────────────────────────────
{
  assert.strictEqual(S.planRestore(null), null);
  assert.strictEqual(S.planRestore({}), null);
  assert.strictEqual(S.planRestore({ version: 999, tabs: [{ url: "x" }] }), null,
    "a shape from a version that does not exist yet is ignored, not half-read");
  assert.strictEqual(S.planRestore({ version: 1, tabs: [] }), null);
  ok("nothing saved, or a shape we do not understand, answers null so the shell opens normally");
}

// A saved activeSet that is gone falls back rather than leaving him in a set that does not exist.
{
  const saved = S.toPayload(live);
  saved.activeSet = 77;
  const plan = S.planRestore(saved);
  assert.strictEqual(plan.activeSet, 1);
  assert.ok(plan.showA >= 0);
  ok("an active set that no longer exists falls back to the first one");
}

// THE NAME COMES BACK WITH THE ADDRESS. "Sometimes the tabs are missing the name" — a restored
// tab is asleep, so it has no page to ask, and a url with no host (a file, a bare ip) left the
// chip reading "…". The title he already earned by visiting the page is free to carry.
{
  const withNames = {
    ...live,
    tabs: [
      { id: 1, url: "file:///Users/x/notes.html", title: "Notes", kind: "web", set: 1, pane: 0 },
      { id: 2, url: "https://cloud.digitalocean.com/droplets", title: "Droplets", kind: "web", set: 1, pane: 0 },
      { id: 3, url: "http://10.0.0.4:8080/", title: "", kind: "web", set: 1, pane: 0 },
    ],
  };
  const plan = S.planRestore(S.toPayload(withNames));
  assert.strictEqual(plan.open[0].title, "Notes", "a file page keeps the only name it has");
  assert.strictEqual(plan.open[1].title, "Droplets");
  // AN ABSENT NAME IS NULL, NOT "" — the caller tests it to decide whether to set one at all, and
  // an empty string would overwrite a real title with nothing.
  assert.strictEqual(plan.open[2].title, null, "no name saved reads as none, never as empty");
  ok("a restored tab comes back wearing the name it had, so an asleep chip is never just its host");
}

console.log(`\n  ${n} checks passed — his tabs, his sets and his split come back; only what shows loads.\n`);
