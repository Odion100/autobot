// The local-app registry (RFC-001 lane 1). An entry with `start` is shell-owned:
// opening the app is what launches its process (apps are AVAILABLE, not running —
// Odion's rule), health says when it's up, and the process outlives the shell.
//
// Two layers: BUILT-INS ship with the browser (SystemView comes with it), and
// ADDED apps live in ~/.autobot/apps.json — same entry shape, user-visible and
// user-editable on disk. Installing a local app = installing a package; that file
// is where an install lands. Everything the shell saves lives under ~/.autobot/.
const fs = require("fs");
const path = require("path");
const os = require("os");

// AUTOBOT_APPS redirects the file for tests and headless runs — the same escape hatch
// voice-engines and projects carry, so a test can exercise add/remove/auto-open without
// writing the real dock.
const USER_APPS = process.env.AUTOBOT_APPS || path.join(os.homedir(), ".autobot", "apps.json");

// A BUILT-IN THAT LIVES IN ANOTHER REPO ASKS THE HARNESS WHERE THAT REPO IS. `~/.autobot/projects.json`
// is the map the shell already resolves a project code with, so a built-in whose process is a script
// in a sibling checkout reads it rather than carrying somebody's home directory in a committed file.
// Falls back to the conventional location, and an entry whose script is missing simply never starts —
// the app still registers, which is the right failure: visible and inert beats absent and unexplained.
const projectPath = (code, fallback) => {
  try {
    const map = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "projects.json"), "utf8")) || {};
    if (map[code]) return path.resolve(map[code]);
  } catch {}
  return fallback;
};
const SYSTEMVIEW_REPO = projectPath("systemview-test", path.join(os.homedir(), "Systemly", "systemview"));

const BUILTINS = [
  {
    id: "systemview",
    title: "SystemView",
    url: "http://localhost:3000",
    health: "http://localhost:3000/systemview/api",
    icon: "http://localhost:3000/icon.png",
    start: ["/usr/local/bin/systemview", "start", "3000"],
    // available-not-running by default, "unless configured that way" (his t1 reply):
    // autostart: true makes the shell open + launch this app at boot
    autostart: false,
    // SYSTEMVIEW TAKES ITS GRANTS LIKE EVERYONE ELSE (RFC-004 §1). If the native app is exempt
    // the gate is decorative — the first app to need something gets handed the exemption rather
    // than a grant, and the exemption is where the contract quietly dies. This list is what
    // SystemView actually uses today; it is the IDE, so it is broad, and that is a stated
    // position rather than an accident.
    capabilities: [
      "context:read", "context:write",
      "files:read", "files:write",
      // JOBS (added 2026-10-08). The IDE is where a job is read: its document, what it demands,
      // which hooks can fire it, what it has actually done. Without `jobs:read` the preload never
      // hands `window.systemview.jobs` over at all, and the surface above it cannot tell "there are
      // no jobs" from "I was given no way to look" — it printed the first while two jobs sat on
      // disk, which is a surface testifying instead of reading state.
      //
      // `jobs:write` IS BROADER THAN WHAT IS USED, and that is worth saying rather than hiding:
      // the only write this app makes is `rate`, captured where the report is read, and `rate` is
      // bundled with `save`/`remove` in the capability table. Authoring stays with `job-authoring`
      // through `jobsWrite`; nothing in this surface calls save or remove. Splitting `rate` out is
      // the right fix and it belongs to the table, not to a special case here.
      "jobs:read", "jobs:write",
      // `voice` is the mirror of `dictation` and sits beside it on purpose: dictation is what the
      // IDE HEARS, voice is what it READS BACK. Two powers, two grants — an app that transcribes
      // does not thereby get to make the machine talk.
      "projects", "auth", "agents", "dictation", "voice", "terminal", "components", "systemlynx",
      // The worklist cog's knobs (RFC-075 §3) — the IDE is where the nudge is configured.
      "nudge",
      // The release valve's knobs ride the same cog. THIS line is the one both the nudge's lane and
      // the valve's author forgot: GRANTS maps the capability to namespaces, but an app only gets
      // what its OWN list here asks for — the table alone grants nothing, and the cog renders "no
      // door" against a shell that has one.
      "compaction",
      // The configured voice engines — same cog, same one-home rule (voice-engines plan).
      "voiceEngines",
    ],
  },
  {
    // THE COMPONENT LIBRARY (RFC-080 slice 6) — the catalogue made browsable: every component in
    // its states, with knobs, built from SystemView's component library bundle. Its own process (a
    // tiny static server) depending on nothing else, so opening the app is what launches it and
    // `/health` says when it is up.
    //
    // TWO GRANTS, and each is USED — the honest list for what this surface actually is. The library
    // is where you pull up a live component, and the headline one is the chat: it rides
    // `window.systemview.agent`, so `agents` is what turns the gallery's chat from an empty
    // "connect a transport" state into a real conversation reachable from here — the whole test of
    // "pull up your chat anywhere". `components` is its own grant by the capability table's own rule
    // ("an app that hosts travelling components needs it"): the library IS the component host. It
    // deliberately does NOT take the hub grants (context/systemlynx/files) — the chat guards
    // `SystemViewService` absence (RFC-080 slice 3), so the live conversation needs none of them,
    // and a first-party built-in asking for grants it never uses is the first crack in
    // "absent, not denied". Same trust class as SystemView's own window, scoped to what it uses.
    id: "library",
    title: "Component Library",
    url: "http://localhost:3700",
    health: "http://localhost:3700/health",
    // 3700 rather than 3600: that one is taken by relative-scale-sim on this machine.
    start: ["/usr/bin/env", "node", path.join(SYSTEMVIEW_REPO, "gallery", "serve.js"), "3700"],
    autostart: false,
    capabilities: ["agents", "components"],
  },
];

function userApps() {
  try {
    const list = JSON.parse(fs.readFileSync(USER_APPS, "utf8"));
    return Array.isArray(list) ? list.filter((a) => a?.id && a?.url) : [];
  } catch {
    return [];
  }
}

const APPS = [...BUILTINS, ...userApps().filter((u) => !BUILTINS.some((b) => b.id === u.id))];

// ADDING AN APP is writing a line to ~/.autobot/apps.json — the same file an install would
// land in, so the door in the dock and a future installer are the SAME mechanism rather than
// two. Returns the list so the caller can rebuild without re-reading. `url` is required: an
// app with no address is not an app, and a registry of nameless entries is the "files become
// inefficient" failure he named.
// THE MANIFEST (RFC-004 §2). `title` and `url` are still the only required fields — an app is
// still a name and an address — but the entry now carries what the contract needs: what it may
// do (`capabilities`, §1), what it publishes (`components`, §3), how it starts, and which agent
// it brings. UNKNOWN FIELDS ARE IGNORED, NOT REJECTED: a manifest written against a later version
// of this contract must still register, or every capability we add breaks every installed app.
//
// A MISSING `capabilities` IS NOT AN UNKNOWN FIELD — it is a security decision with a default,
// and the default is NONE (§2.1). Absent = all would preserve the total-grant hole forever and
// nobody would notice, because everything would keep working.
function addApp({ title, url, capabilities, components, start, agent, autostart, icon, health }) {
  const name = String(title || "").trim();
  const addr = String(url || "").trim();
  if (!name) return { error: "an app needs a name" };
  if (!/^https?:\/\//i.test(addr)) return { error: "an app needs an http(s) address" };
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "app";
  if (BUILTINS.some((b) => b.id === id)) return { error: `"${id}" is a built-in app` };
  const list = userApps();
  const i = list.findIndex((a) => a.id === id);
  const entry = { id, title: name, url: addr, autostart: autostart === true };
  entry.capabilities = Array.isArray(capabilities) ? capabilities.map(String) : [];
  if (Array.isArray(components)) entry.components = components;
  if (start && typeof start === "object") entry.start = start;
  // The health URL — how the shell tells up from down for an app it can start. Resolved against
  // the app's own address like the icon, so a bare "/health" works.
  if (health) { try { entry.health = new URL(String(health), addr).href; } catch {} }
  if (agent && typeof agent === "object") entry.agent = agent;
  // AN APP GETS A FACE. Served by the app itself like its components are (§3.3) — resolved
  // against its own url, so the browser never holds a copy that can go stale.
  if (icon) { try { entry.icon = new URL(String(icon), addr).href; } catch {} }
  if (i >= 0) list[i] = { ...list[i], ...entry };
  else list.push(entry);
  try {
    fs.mkdirSync(path.dirname(USER_APPS), { recursive: true });
    fs.writeFileSync(USER_APPS, JSON.stringify(list, null, 2) + "\n");
  } catch (e) {
    return { error: `could not write ${USER_APPS}: ${e.message}` };
  }
  cache = null; checkedAt = 0; // the write just changed the answer — show it now, not in a second
  return { app: entry };
}

const isBuiltin = (id) => BUILTINS.some((b) => b.id === id);

// REMOVING AN APP is deleting its line from ~/.autobot/apps.json — the opposite of addApp, the
// same file. A built-in is code, not a line, so it cannot be removed (the dock offers no such
// control for one). This is what makes an added app un-stuck: before it, the only way out was
// hand-editing the file (his: "that's stuck permanently unless you just delete it").
function removeApp(id) {
  if (isBuiltin(id)) return { error: `"${id}" is a built-in app` };
  const list = userApps();
  const i = list.findIndex((a) => a.id === id);
  if (i < 0) return { error: `no app "${id}"` };
  list.splice(i, 1);
  try {
    fs.writeFileSync(USER_APPS, JSON.stringify(list, null, 2) + "\n");
  } catch (e) {
    return { error: `could not write ${USER_APPS}: ${e.message}` };
  }
  cache = null; checkedAt = 0;
  return { ok: true, id };
}

// WHETHER THE SHELL OPENS THIS APP ON ITS OWN AT BOOT — one control over both ways that happens:
// `autostart` (launch even if down) and `adopt` (open its tab if its service is already up). His
// case was adopt — VoiceStudio's backend outlived a shell restart, the shell found it up and
// opened it, and "autostart off" did nothing because adopt is the other door. Turning auto-open
// OFF closes both; ON restores the default (adopt when running), which is what most apps want.
function setAutoOpen(id, on) {
  if (isBuiltin(id)) return { error: `"${id}" is a built-in app` };
  const list = userApps();
  const i = list.findIndex((a) => a.id === id);
  if (i < 0) return { error: `no app "${id}"` };
  const next = { ...list[i] };
  if (on) delete next.adopt; // default is adopt-when-running; absence means yes
  else { next.autostart = false; next.adopt = false; } // never auto-open
  list[i] = next;
  try {
    fs.writeFileSync(USER_APPS, JSON.stringify(list, null, 2) + "\n");
  } catch (e) {
    return { error: `could not write ${USER_APPS}: ${e.message}` };
  }
  cache = null; checkedAt = 0;
  return { app: next };
}

// APPS is read at require time, so a freshly added app needs the live list, not the snapshot.
//
// CACHED, because state() calls this and broadcast() fires on EVERY page-title-updated,
// did-navigate, did-start-loading, did-stop-loading and favicon event, for every tab. The
// first cut read and JSON-parsed ~/.autobot/apps.json synchronously on each one — a loading
// page turned the main process into a disk-read loop and took the whole shell with it
// (measured: Electron at 145% CPU, a 70ms build became 17s). My regression, same afternoon.
//
// Invalidated by addApp, and by the file's own mtime so an edit on disk is still picked up
// without a restart — an fs.statSync is cheap where a read+parse was not.
let cache = null;
let cacheStamp = 0;
let checkedAt = 0;
function current() {
  // Even statSync is a syscall, and this runs on every broadcast. Within a second, the
  // cached answer is simply returned — an app added on disk shows up a beat later, which
  // is the right trade for a function on the paint path.
  const now = Date.now();
  if (cache && now - checkedAt < 1000) return cache;
  checkedAt = now;
  let stamp = 0;
  try { stamp = fs.statSync(USER_APPS).mtimeMs; } catch {}
  if (cache && stamp === cacheStamp) return cache;
  cacheStamp = stamp;
  cache = [...BUILTINS, ...userApps().filter((u) => !BUILTINS.some((b) => b.id === u.id))];
  return cache;
}

// THE CROSS-APP COMPONENT REGISTRY — RFC-004 §3.3.
//
// SystemView's markdown registry (src/atoms/Markdown/registry.js) is a CLOSED ALLOWLIST: nothing
// renders that isn't in the map, and that property is the security story, not a convenience. This
// is the second map, and it is closed the same way — a host renders a travelling component only if
// it is listed here and only on a surface the component itself declared.
//
// Three rules, all enforced here rather than trusted from the manifest:
//   NAMESPACED  — a component is always addressed `<appId>:<name>`, so one app can never publish
//                 under another's name, and a name collision between two apps is impossible
//                 rather than last-one-wins.
//   OWN-ORIGIN  — `src` is resolved against the publishing app's own `url`. The app serves its own
//                 components; nothing is copied into the browser, so a component is never a stale
//                 fork of itself. A `src` that tries to leave that origin is dropped.
//   DECLARED    — `surfaces` is the allowlist for WHERE. A component that only makes sense inside
//                 its own app says ["app"] and cannot be summoned over a web page.
const SURFACES = new Set(["markdown", "app", "overlay"]);
const MODES = new Set(["element", "frame"]);
const KINDS = new Set(["inline", "leaf", "container"]);

function components() {
  const out = [];
  for (const app of current()) {
    if (!Array.isArray(app.components) || !app.url) continue;
    let base;
    try { base = new URL(app.url); } catch { continue; }
    for (const c of app.components) {
      const name = String(c?.name || "").trim();
      const mode = String(c?.mode || "").trim();
      if (!name || !MODES.has(mode)) continue;
      // An element needs a tag to mount; a frame needs a page to load. Neither is optional,
      // and a half-declared component is dropped rather than rendered as something else.
      if (mode === "element" && !String(c.tag || "").trim()) continue;
      if (!String(c.src || "").trim()) continue;

      // OWN-ORIGIN, enforced. `src` may refine the app's address but may not leave its origin —
      // the same rule the SSRF guard applies to services (tests/same-origin.js): a value out of a
      // config file does not get to redirect where the browser fetches code from.
      let src;
      try { src = new URL(c.src, base); } catch { continue; }
      if (src.origin !== base.origin) continue;

      const surfaces = (Array.isArray(c.surfaces) ? c.surfaces : []).filter((x) => SURFACES.has(x));
      if (!surfaces.length) continue; // declared nowhere means rendered nowhere

      out.push({
        id: `${app.id}:${name}`,
        appId: app.id,
        // The publishing app's ORIGIN, on the row (systemview-21's ask). A host mounting the frame
        // path needs it to set `sandbox`/`allow`, and re-deriving it from `src` means every host
        // re-implements the same parse — and gets to disagree about the answer.
        origin: base.origin,
        name,
        mode,
        tag: mode === "element" ? String(c.tag).trim() : null,
        src: src.href,
        kind: KINDS.has(String(c.kind)) ? String(c.kind) : "leaf",
        props: c.props && typeof c.props === "object" ? c.props : {},
        surfaces,
      });
    }
  }
  return out;
}

// What a host may render RIGHT HERE. The surface is the caller's question, never the component's
// claim about itself — a page asking "what can I mount" must not be able to widen its own answer.
//
// AND `mode` IS A SCOPE DECLARATION, NOT A RENDERING PREFERENCE. This is the fix for a capability
// escalation systemview-21 and I found before anything was built on it:
//
//   A custom element mounts into the HOST's page and therefore closes over the HOST's
//   `window.systemview`. A component published by an app granted only `files:read`, mounted in
//   SystemView's markdown, would be holding SystemView's `files:write`, `terminal`, `agents` and
//   `context:write`. The gate resolves grants correctly at the preload, and then the act of
//   MOUNTING hands the publisher a strictly larger set. Escalation by rendering.
//
// So: an element may be mounted only when the publishing app IS the hosting app. Same-app is not an
// exception, it is the identity case — the component closes over the bridge of the app that
// published it, which is exactly the grants it already had, so nothing is gained. Anything crossing
// an app boundary must be a frame, where a subframe gets no preload at all
// (`nodeIntegrationInSubFrames` is unset) and the traveller reaches its own app over HTTP as its own
// origin. Safe by construction rather than by a check someone has to remember.
//
// A cross-app element is DROPPED rather than quietly resolved to a frame: an element's `src` is a
// JS module, not a page, so loading it in an iframe would render nothing and look like a bug in the
// component. If a component is meant to travel, it must be published as a frame and say so.
function componentsFor(surface, hostAppId = null) {
  return components().filter((c) => {
    if (!c.surfaces.includes(surface)) return false;
    if (c.mode === "element" && c.appId !== hostAppId) return false;
    return true;
  });
}

module.exports = { APPS, USER_APPS, addApp, removeApp, setAutoOpen, isBuiltin, current, components, componentsFor };
