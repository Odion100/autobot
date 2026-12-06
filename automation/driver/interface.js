// RFC-084 slice 1 — the driver interface.
//
// The narrow set of browser operations the resolution ladder and the verbs need. Everything
// above this file — the ladder, memory, delta/replay, the Automation service — talks to a
// DRIVER made here and never to a browser library. An adapter (puppeteer, playwright) supplies
// these operations; swapping the hands is swapping one adapter.
//
// The operations are deliberately DECLARATIVE: readDom takes a mode name, never a function.
// The DOM-touching code lives in ./pageScripts/ — shared, single-argument page functions each
// adapter injects with its own evaluate — so the brain above never ships code into the page
// and the scripts never know which library carried them there.

export const DRIVER_OPS = [
  "goto", //            goto(url) → { url }                      navigate, lazy-starting the browser
  "click", //           click(selector) → { clicked }            act on a resolved selector
  "hover", //           hover(selector) → { hovered }            reveal menus/tooltips; delta is what appears
  "type", //            type(selector, text) → { typed }         type into a resolved selector
  "select", //          select(selector, option) → { option }    choose a <select> option by its visible text
  "readDom", //         readDom({ mode, ... }) → data            html | text | containers | interactive | anchors | heal
  "observeMutations", //observeMutations({ start | collect })    install the observer / harvest the delta
  "axTree", //          axTree() → [{ ref, role, name, ... }]    the a11y snapshot with stable refs
  "screenshot", //      screenshot({ fullPage, selector, path }) the backup, not the path
  "press", //           press(key) → { pressed }                 a key to the focused element (Enter submits)
  "scroll", //          scroll({ selector | direction, multiple }) → where the viewport landed
];

// Optional operations — a driver is complete without them; when an adapter carries one it
// passes through. `overlay` is the eye (slice 8): drawing on the page is not something the
// ladder NEEDS, so it is not on the required interface. `watchUserActs`/`unwatchUserActs` are the
// learn-from-user recorder: a co-driven (attach) page reports the human's own clicks so a
// corrected resolve teaches the domain — headless launch adapters carry it too, which is what
// lets the recorder be tested without a real shell.
export const OPTIONAL_OPS = ["overlay", "watchUserActs", "unwatchUserActs"];

export function createDriver(adapter, { name } = {}) {
  if (!adapter || typeof adapter !== "object")
    throw new Error("createDriver: an adapter object is required");
  const missing = DRIVER_OPS.filter((op) => typeof adapter[op] !== "function");
  if (missing.length)
    throw new Error(
      `createDriver: adapter${name ? ` "${name}"` : ""} does not implement: ${missing.join(", ")}`
    );
  const driver = { name: name || adapter.name || "adapter" };
  for (const op of DRIVER_OPS) driver[op] = (...args) => adapter[op](...args);
  for (const op of OPTIONAL_OPS)
    if (typeof adapter[op] === "function") driver[op] = (...args) => adapter[op](...args);
  // Lifecycle is pass-through and optional — the interface owns operations, not the process.
  driver.close = () => (typeof adapter.close === "function" ? adapter.close() : undefined);
  driver.url = () => (typeof adapter.url === "function" ? adapter.url() : null);
  return Object.freeze(driver);
}
