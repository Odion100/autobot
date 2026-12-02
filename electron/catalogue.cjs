// THE COMPONENT LIBRARY'S VOCABULARY, AS MAIN CAN SEE IT — RFC-083 §1.
//
// §1 said the summon menu "reads the catalogue… not a hand-maintained list; it is the library's own
// manifest surfaced as a menu", and that turned out to be unbuildable as written: the library's
// `catalogue.js` is a RUNTIME registry — a component joins it by BEING DEFINED — so it exists only
// inside a page that loaded the bundle. This menu is assembled in the main process, with no DOM,
// over a page that may hold nothing of ours.
//
// So systemview's components build now emits `catalogue.json` beside the bundle, generated from
// that same runtime registry rather than typed out, and the installer copies it in with everything
// else. This reads that file. "Not hand-maintained" still holds — nobody writes this list, the
// build does — and a component an agent compiles on the fly stays outside it, which matches the
// RFC's bound that the menu places CATALOGUED components only.
//
// CACHED, BECAUSE THE MENU IS BUILT SYNCHRONOUSLY. A `context-menu` handler that awaits anything
// makes the menu appear after the click, which reads as the browser being broken. The file is read
// once at boot and re-read when it changes, so the cost at menu time is a property access.
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "ui", "vendor", "sv-components", "catalogue.json");

let entries = [];
let watching = false;

function read() {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8"));
    entries = Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.tag === "string") : [];
  } catch {
    // ABSENT IS NORMAL, NOT AN ERROR. The bundle is installed by `npm run ui:components` and a
    // checkout that has not run it has no catalogue — the menu should say so, not throw at boot.
    entries = [];
  }
  return entries;
}

module.exports = {
  // Re-read on change rather than on every open. `fs.watch` fires more than once for one write on
  // some platforms, which is harmless here: the handler is a file read into a local array.
  start() {
    read();
    if (watching) return;
    try {
      fs.watch(path.dirname(FILE), (_ev, name) => { if (name === "catalogue.json") read(); });
      watching = true;
    } catch {}
  },
  list: () => entries,
  get: (tag) => entries.find((e) => e.tag === tag) || null,
  // Attributes worth offering from a menu: the ones a human would set. `hidden` are host-seeded
  // (the chat's x/y), and `system` is the boundary's own (theme) — neither is a choice the person
  // right-clicking is making.
  options: (tag) => {
    const m = (module.exports.get(tag) || {}).manifest || {};
    return Object.entries(m)
      .filter(([, d]) => d && !d.hidden && !d.system && !d.alias)
      .map(([name, d]) => ({ name, ...d }));
  },
};
