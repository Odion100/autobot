// The autobot shell — milestone A+ : a real browser frame that OWNS its local apps.
// The window's own page is the React chrome (electron/ui); every tab is a
// WebContentsView positioned beside it. RFC-001 lane 1 lives here too: the shell
// adopts a running SystemView hub or launches its own (stdout filed — an unread
// pipe blocks the child at ~64KB; and we never call SystemView.shutdown(), SIGTERM
// on our own child only).
// .cjs on purpose: the repo is ESM, but Electron's entry resolves the builtin
// `electron` module reliably only through CommonJS.
const { app, BrowserWindow, WebContentsView, ipcMain, Menu, clipboard, session, systemPreferences, dialog, nativeTheme, crashReporter } = require("electron");
const path = require("path");
const fs = require("fs");
// Hoisted to the top because the landing page's version preference (below) resolves a path in
// ~/.autobot at module scope — a `const os` further down leaves this in the temporal dead zone.
const os = require("os");
const { APPS } = require("./apps/registry.cjs");
const registry = require("./apps/registry.cjs");
const appmetrics = require("./apps/appmetrics.cjs");
const { ensureApp, isUp, stopApp, wasLaunched } = require("./apps/launcher.cjs");
const termHost = require("./terminal/host.cjs");
const agentHost = require("./agents/host.cjs");
const supervisor = require("./agents/supervisor.cjs");
// RFC-005 §7.1 — page events. The shell is the only thing that can honestly emit them: it is the
// one looking at the page. `sessions` is already loaded through agents/host.cjs; taking it by name
// here is the same module instance, not a second one.
const pageEvents = require("./apps/pageEvents.cjs");
const { nextActiveAfterClose, insertIndexFor, pushTrail } = require("./tab-activation.cjs");
const panes = require("./panes.cjs");
const tabsets = require("./sets.cjs");
const address = require("./address.cjs");
const iconCache = require("./apps/icons.cjs");
const editMenu = require("./edit-menu.cjs");
const sessionStore = require("./session-store.cjs");
const { paneRects, railInset, RAIL_H, GUTTER } = panes;
const jobs = require("./agents/jobs.cjs");
const hooks = require("./agents/hooks.cjs");
const defs = require("./agents/definitions.cjs");
const sessions = require("./agents/sessions.cjs");

// A RENDERER CRASH LEFT NO ARTIFACT, BY CONFIGURATION — so the cause was unknowable even with the
// dead shell in front of you.
//
// Measured 2026-12-29, 03:27, on the live failure he reported twice: `SystemInfo.getProcessInfo`
// from the BROWSER endpoint answered `{browser:1, GPU:1, NetworkService:1, AudioService:1}` —
// ZERO renderer processes — while the browser still listed seven page targets, every one
// `attached: false`. Every CDP domain timed out rather than erroring (no renderer to service it),
// nothing burned CPU (nothing was running), the GPU process was alive (so not a GPU cascade), and
// the macOS unified log had no `jetsam` and no `memorystatus` with 62% of 36GB free (so the OS did
// not kill them). Every renderer in the shell was gone at once, including the CHROME's — which is
// why his report was "this ENTIRE window was black" rather than one tab.
//
// And there was nothing to read, because `crashReporter` was never started: no Crashpad directory
// has ever existed under this app's userData. `render-process-gone` (wired below) reports THAT a
// renderer died and carries Electron's reason code; this reports WHY, with a stack. Both halves are
// needed and neither existed.
//
// `uploadToServer: false` IS THE WHOLE POINT and is not a default worth trusting to silence: dumps
// stay on this machine. Nothing about a crash in his shell leaves it.
try {
  crashReporter.start({ submitURL: "", uploadToServer: false, compress: false });
} catch {}

const CDP_PORT = process.env.AUTOBOT_CDP_PORT || "9223";
app.commandLine.appendSwitch("remote-debugging-port", CDP_PORT);

// A smoke instance beside the LIVE shell needs its own profile — two electrons sharing one
// userData wedge on the storage dbs ("Database IO error") before a single log line prints.
if (process.env.AUTOBOT_USER_DATA) app.setPath("userData", process.env.AUTOBOT_USER_DATA);

// One shell per profile: a second launch focuses the first instead of fighting it
// for the CDP port and the storage dbs ("Database IO error"). Headless test runs
// (smoke, CDP checks) opt out — they use their own ports and die quickly.
const headless = process.env.AUTOBOT_SHELL_SHOW === "0" || process.env.AUTOBOT_SMOKE === "1";
if (!headless && !app.requestSingleInstanceLock()) {
  app.quit();
} else if (!headless) {
  app.on("second-instance", () => { if (win) { win.show(); win.focus(); } });
}

// THE LANDING PAGE IS NOW A SET, AND WHICH ONE OPENS IS THE USER'S STANDING CHOICE.
// His call: "original goes the fuck away, nobody wants original — it's just different versions, so
// whatever users want they can set it to and it remains. You could also set it on random."
//
// THE HOME IS ONE PAGE NOW: home-n1 — Stellar OS's node view (the plan's n8/n18), the page that
// shows the vision: the distance drawn as miniature systems, travel between nodes, the ask-Stellar
// bar. His call 2026-12-29: "the current page is obsolete. I just want the page that shows my
// vision." The preference file (~/.autobot/home.json) is not read; stale contents are inert.
function homeUrl() {
  return `file://${path.join(__dirname, "home-n1.html")}`;
}
// `isHome` decides which preload a file:// tab gets, so it has to match every version — matching
// only one meant pressing another on the bar loaded a page with NO bridge: no apps, no theme, no
// search. `home.html` stays in the pattern deliberately: the Original design is gone, but a stale
// restored tab or an AUTOBOT_START_URL still pointing there must not land without its bridge.
const isHome = (url) => !!(url && url.startsWith("file:") && /\/home(?:-[abc]|-n[12])?\.html$/.test(url.split("?")[0]));
const SETUP_URL = `file://${path.join(__dirname, "setup.html")}`;
const isSetup = (url) => url && url.startsWith("file:") && url.endsWith("setup.html");
// THE APPS PAGE IS A PAGE NOW, not an overlay drawn over the chrome. His words: "it pops up as
// some sort of overlay — why isn't it its own page?" The overlay had to BLANK every native view to
// be visible at all (a WebContentsView floats above the chrome whatever its z-index), which made
// managing apps modal to the whole browser.
const MANAGE_URL = `file://${path.join(__dirname, "manage.html")}`;
const isManage = (url) => url && url.startsWith("file:") && url.endsWith("manage.html");
// STELLAR — the browser-level agent's chat page (the Stellar-mode plan, d-stellar-chat): the
// SystemView chat component over the new tab's visual. The page is a shell page like the others;
// the conversation itself lives in a summon-transport frame the page merely gives room to.
const STELLAR_URL = `file://${path.join(__dirname, "stellar.html")}`;
const isStellar = (url) => url && url.startsWith("file:") && /stellar\.html(\?|$)/.test(url);
// EVERY PAGE THE SHELL OWNS, as one test — because the shell's own surfaces fall outside every
// `kind === "app"` check by default, and each one that gets added re-learns it. That is exactly how
// the landing page sat in permanent dark while every hosted app followed the toggle, and how
// setup.html still was: both are `kind:"web"`, so both were skipped.
const isShellPage = (url) => isHome(url) || isSetup(url) || isManage(url) || isStellar(url);

// ---- chrome geometry -----------------------------------------------------------
const DOCK_W = 188;
const STRIP_H = 44;
const AGENTS_W = 380; // default; drag-to-resize updates agentsW
let dockOpen = false;
let agentsOpen = false;
let agentsW = AGENTS_W;

let win = null;
const tabs = []; // { id, kind: "web" | "app", appId?, title, favicon, view }
let activeId = null;
let warmId = null; // the one tab kept rendered-but-off-screen, so returning to it is instant (see layout)
// WHERE HE HAS BEEN, newest last. Closing a tab lands back on the last one he was actually in
// rather than on whatever happens to sit beside it — his words, 2026-12-04: "close the tab and
// then just choose a random tab." `warmId` is the single previous tab and is about RENDERING, so
// it cannot answer this: it is overwritten on every switch and says nothing about the one before.
let focusTrail = [];
let nextId = 1;

// ---- SPLIT VIEW (his ask, 2026-09-17: drag a tab out, see two things side by side, resize) ----
// The geometry and the pane model both live in panes.cjs — `GUTTER`, `RAIL_H`, `paneRects` and
// `railInset` above — so the arithmetic he actually sees can be pinned by a node suite.
// TWO TAB AREAS, NOT ONE TAB BESIDE ANOTHER (his, 2026-12-04: "they need to split into two tabs...
// two tab areas, just like how we do the document tabs"). `split` is now only the GEOMETRY — its
// existence is what makes the second area real; which tabs are in it is carried by each tab's
// `pane`, and each area has its own active tab. The old `{other: tabId}` pinned a SINGLE tab
// beside the active one, which is why there was no second collection for a second rail to list,
// why switching promoted and demoted tabs between slots, and why folding back to one set had to
// drop a tab on the floor. See electron/panes.cjs for the arithmetic, tests/panes.js for the rules.
let split = null; // { side: "right"|"bottom", ratio }
let activeIdB = null; // what the SECOND area is showing; `activeId` is the first area's
// While a chip is being dragged, every view hides so the whole window is chrome — the only way
// drop zones over the content area can receive the pointer, because a WebContentsView takes
// OS-level input in its bounds and the chrome page underneath never hears it.
let dragMode = false;

const history = (wc) => wc.navigationHistory ?? wc;

// SETS OF TABS — a workspace per context, each with its own tabs AND ITS OWN SPLIT. His ask,
// 2026-12-04: "I use Chrome right now, I got a bunch of tabs open on Chrome. But when I'm working,
// I don't want to see all those tabs... but in another set", and the prize, "I wouldn't use Chrome
// at all anymore." A set owning a LAYOUT is the part a plain tab-group would miss: the split he
// set up while working must not follow him into the set where he keeps everything else. The
// arithmetic is in sets.cjs; what lives here is the live tab list it decides about.
let setList = [tabsets.newSet(1, "main")];
let activeSet = 1;
// EVERY PANE RULE ASKS ABOUT THIS SET'S TABS, never all of them. A split is live because THIS set
// has both sides; the tab to fall back to when one closes is one HE CAN SEE. Asking the whole list
// would let a hidden set's tabs hold a split open and hand him a page from another workspace.
const hereTabs = () => tabs.filter((t) => t.set === activeSet);

// TABS SURVIVE A RESTART — his, 2026-12-04: "if I refresh the app, the tabs should be remembered."
// A workspace you lose on restart is not a workspace, and the whole point of sets is to park a
// pile of pages he is not working on right now.
//
// WHAT IS SAVED IS THE ADDRESS, NOT THE TAB. Ids are minted fresh every boot, so the file records
// each page's url with which set and area it was in, and which one each area was SHOWING — three
// facts that are useless apart. User state, so it lives beside apps.json and home.json rather than
// in the repo.
const TABS_FILE = path.join(os.homedir(), ".autobot", "tabs.json");

// ---- THE ICON CACHE ------------------------------------------------------------------------
// "Sometimes... the image is gone"; "I might get the image back" after closing and reopening;
// "some images on the side panel don't load properly." Every picture in this browser was a live
// url fetched again on every draw, so a restart emptied all of them and an app that was not
// running had no face in the dock — at exactly the moment he is looking for the thing that starts
// it. The bytes are fetched once, per origin, and kept.
const ICONS_FILE = path.join(os.homedir(), ".autobot", "icons.json");
let icons = {};
try { icons = iconCache.fromFile(JSON.parse(fs.readFileSync(ICONS_FILE, "utf8"))); } catch { icons = {}; }
let iconSaveTimer = null;
const saveIcons = () => {
  clearTimeout(iconSaveTimer);
  iconSaveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(ICONS_FILE), { recursive: true });
      fs.writeFileSync(ICONS_FILE, JSON.stringify(iconCache.toFile(icons)));
    } catch {}
  }, 2000);
};

// Fetch a favicon's BYTES so the picture outlives the page that declared it. In flight per origin,
// because a tab firing `page-favicon-updated` three times during one load should cost one request.
const fetchingIcons = new Set();
async function cacheIcon(pageUrl, iconUrl) {
  const key = iconCache.keyFor(pageUrl);
  if (!key || !iconCache.shouldFetch(iconUrl) || fetchingIcons.has(key)) return;
  fetchingIcons.add(key);
  try {
    const { net } = require("electron");
    const res = await net.fetch(iconUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    const type = (res.headers.get("content-type") || "").split(";")[0].trim();
    // A 404 PAGE IS USUALLY A 200 WITH HTML IN IT. Without this check the cache fills with pages
    // and every one of them draws as a broken image box that is then never re-fetched.
    if (!/^image\//.test(type)) return;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) return;
    const before = Object.keys(icons).length;
    icons = iconCache.write(icons, pageUrl, `data:${type};base64,${buf.toString("base64")}`, Date.now());
    if (Object.keys(icons).length !== before || icons[key]) { saveIcons(); broadcast(); }
  } catch { /* offline, slow, or gone — we simply keep whatever we had */ }
  finally { fetchingIcons.delete(key); }
}

// What to DRAW for a tab: what its live page is showing, else the last picture this origin ever
// had. The fallback is the whole point — it is what an asleep tab, a restored tab and a closed
// app all have instead of nothing.
const iconFor = (url, live) => live || iconCache.read(icons, url, Date.now()) || null;
let restoring = false;
let saveTimer = null;
function saveTabs() {
  // DEBOUNCED, because this is called from `broadcast()` — which fires on every title change,
  // every navigation and every keystroke in the url bar. Writing the file each time would put a
  // disk write in the middle of his typing.
  if (restoring) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const payload = sessionStore.toPayload({
        sets: setList,
        activeSet,
        split,
        activeA: activeId,
        activeB: activeIdB,
        tabs: tabs
          .filter((t) => t.view?.webContents && !t.view.webContents.isDestroyed())
          .map((t) => ({
            id: t.id,
            url: t.pendingUrl || t.view.webContents.getURL() || t.lastUrl || "",
            // the name it is known by, so it comes back asleep still wearing it
            title: t.kind === "app" ? "" : t.view.webContents.getTitle() || t.lastTitle || "",
            kind: t.kind,
            appId: t.appId ?? null,
            set: t.set,
            pane: t.pane || 0,
          })),
      });
      fs.mkdirSync(path.dirname(TABS_FILE), { recursive: true });
      fs.writeFileSync(TABS_FILE, JSON.stringify(payload, null, 2));
    } catch { /* losing the session file must never take the shell down with it */ }
  }, 800);
}

// RESTORE. Returns false when there is nothing to restore, so the caller opens its usual home tab
// — a fresh profile, a cleared file, or a shape from a future version all take that path rather
// than half-building a window.
function restoreTabs() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(TABS_FILE, "utf8")); } catch { return false; }
  const plan = sessionStore.planRestore(saved);
  if (!plan) return false;
  restoring = true;
  try {
    setList = plan.sets;
    activeSet = plan.activeSet;
    const made = plan.open.map((rec) =>
      // AN APP TAB IS RESTORED AS A TAB, NOT AS A LAUNCH. `openApp` would run its start command, so
      // a restart would silently spawn every service he happened to have open — the autostart and
      // adopt flags decide that, a few lines below, and they decide it deliberately.
      // ...carrying the NAME it had, so an asleep tab reads as itself rather than as its host.
      Object.assign(
        addTab({ url: rec.url, kind: rec.kind, appId: rec.appId, activate: false, set: rec.set, pane: rec.pane, defer: rec.defer }),
        rec.title ? { lastTitle: rec.title } : {}
      )
    );
    if (!made.length) return false;
    split = plan.split;
    activeId = plan.showA >= 0 ? made[plan.showA].id : made[0].id;
    activeIdB = plan.showB >= 0 ? made[plan.showB].id : null;
    return true;
  } catch {
    return false;
  } finally {
    restoring = false;
  }
}



function state() {
  return {
    activeId,
    activeIdB,
    // The whole list goes over, each tab carrying its set — the chrome needs the counts to draw a
    // set bar, and sending only the visible ones would make every count zero but one.
    theme: { dark: themeDark, choice: themeChoice, alsoSwitchSystem },
    activeSet,
    sets: setList.map((x) => ({ id: x.id, name: x.name, count: tabs.filter((t) => t.set === x.id).length })),
    split: split ? { side: split.side, ratio: split.ratio } : null,
    // WHERE EACH AREA IS, in the chrome's own coordinate space — so the rails, the divider and the
    // drag backdrop are all placed from ONE piece of arithmetic instead of three copies of it that
    // drift the first time the dock opens.
    rects: (() => { const r = contentRects(); return { a: r.railA, b: r.railB, railH: RAIL_H, gutter: GUTTER }; })(),
    agentsOpen,
    agentsWidth: agentsW,
    // THE 74px CORNER IS THE WINDOW BANDS' SPACE — and in macOS fullscreen the bands are GONE
    // (they only return on a hover at the top edge). So a fixed reserve holds a hole open for
    // buttons that aren't there, which is the empty corner he reported. Chrome doesn't leave
    // that gap; it reclaims the room. Shipping the state so the CSS can reserve only when the
    // bands actually exist.
    fullScreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
    // A TAB KILLED BEHIND THE SHELL'S BACK (an external CDP close, a crashed renderer) leaves a
    // row whose webContents is gone — measured 2026-12-05: one such row made every state() read
    // throw on getTitle, which took the staging verb down with it. Dead rows are skipped, never
    // trusted to still carry a page.
    tabs: tabs.filter((t) => t.view?.webContents && !t.view.webContents.isDestroyed()).map((t) => ({
      id: t.id,
      kind: t.kind,
      set: t.set,
      // WHICH RAIL DRAWS IT. The chrome renders one strip per pane, so this is the only thing
      // telling it where each tab belongs.
      pane: t.pane || 0,
      appId: t.appId ?? null,
      title: t.kind === "app" ? t.title : t.view.webContents.getTitle() || t.lastTitle || t.pendingUrl || t.view.webContents.getURL(),
      url: t.view.webContents.getURL() || t.pendingUrl || "",
      // asleep until he looks at it — the chip reads normally, nothing has been fetched
      asleep: !!t.pendingUrl,
      favicon: iconFor(t.view.webContents.getURL() || t.pendingUrl || "", t.favicon),
      loading: t.view.webContents.isLoading(),
      canGoBack: history(t.view.webContents).canGoBack(),
      canGoForward: history(t.view.webContents).canGoForward(),
      zoom: Math.round((t.view.webContents.getZoomFactor() || 1) * 100),
    })),
    // registry.current(), not the require-time APPS snapshot — a freshly added app has to
    // appear without a restart, or "+ add app" writes a file and looks like it did nothing.
    apps: registry.current().map((a) => {
      const t = tabs.find((x) => x.appId === a.id);
      // `icon` is the app's OWN face, declared in its manifest and served from its own address;
      // `favicon` is whatever its page happens to be showing right now and only exists once a tab
      // is open. The declared icon wins, so an app in the dock looks like itself before you open it.
      return {
        id: a.id, title: a.title, tabId: t?.id ?? null,
        // THE APP'S OWN ADDRESS, so the chrome can build a deep link into it rather than guessing a
        // port. Added 2026-12-23 for the documents button, which read `app.url`, found undefined on
        // every row, and correctly rendered nothing — the registry has carried a url the whole time
        // and this map simply never forwarded it.
        url: a.url ?? null,
        favicon: t ? iconFor(t.view.webContents.getURL() || t.pendingUrl || "", t.favicon) : null,
        // THE DECLARED ICON IS A LIVE URL ON THE APP'S OWN SERVER — `http://localhost:3000/icon.png`
        // — so it cannot load while the app is down, which is precisely when he is looking at the
        // dock for the row that starts it. `iconData` is the same picture, kept, and the chrome
        // prefers it. The url still goes over so a first-ever sighting has something to fetch.
        icon: a.icon ?? null,
        iconData: a.icon ? iconCache.read(icons, a.icon, Date.now()) : null,
        // what the dock's app menu needs: whether it is the shell's to manage, whether it opens
        // itself at boot, whether it can be launched, and whether the shell is the one running it.
        builtin: registry.isBuiltin(a.id),
        autoOpen: !!(a.autostart || a.adopt !== false),
        launchable: !!a.start,
        shellRan: wasLaunched(a.id),
      };
    }),
  };
}

function broadcast() {
  // EVERY CHANGE ALREADY COMES THROUGH HERE — a tab opened, closed, moved, navigated, a set
  // switched. Hanging the save off it means there is no path that changes the window without the
  // file following, which is the failure a dozen explicit save() calls eventually has.
  saveTabs();
  if (win && !win.isDestroyed()) win.webContents.send("autobot:state", state());
  // ...and to the shell's own pages, which are renderers of their own now rather than DOM inside
  // the chrome. The overlay followed a change in the dock for free by being part of the chrome's
  // own tree; a page has to be told.
  for (const t of tabs) {
    if (!t.view || t.view.webContents.isDestroyed()) continue;
    if (!isManage(t.view.webContents.getURL())) continue;
    try { t.view.webContents.send("autobot:state", state()); } catch {}
  }
}

// RFC-083 — the summoner. Created once the window exists (it needs `win.contentView` to park the
// overlay view in), and held here because the context menu is wired per tab and must reach it.
const catalogue = require("./catalogue.cjs");
let summoner = null;
let summonTransport = null;

// A SUMMONED CHAT JOINS A SESSION THAT ALREADY EXISTS — it is pulling up an agent the user already
// has, not starting one somewhere new. So the cwd comes from the project registry exactly as the
// agent host resolves it, and an unknown project is a refusal rather than a guess at $HOME (the
// trap `agents/host.cjs` records: "run in that project's root" silently became the home folder).
const resolveSummonCwd = (projectCode) => require("./agents/host.cjs").resolveCwd(projectCode, null);

// WHERE THE ACTIVE PAGE ACTUALLY SITS, in the same coordinate space `layout()` uses for tabs. The
// context menu reports x/y relative to the PAGE, so an overlay placed at those numbers without this
// offset lands under the tab strip and behind the dock.
// A RAIL PER AREA, ABOVE ITS OWN PAGE — "two tab areas, just like how we do the document tabs".
// The rail is chrome, and pages are native views drawn over the chrome, so the room has to be
// RESERVED the way the dock and the agents panel reserve theirs; a rail drawn without this inset
// is simply invisible behind the page. Only when split: with one area the top strip is its rail.
// WHERE EACH AREA'S PAGE ACTUALLY SITS. One answer, used by layout, by the summon overlay, and
// shipped to the chrome so the rails are drawn in the same coordinate space rather than in a
// second copy of this arithmetic that can drift.
function contentBox() {
  if (!win) return { x: 0, y: STRIP_H, width: 800, height: 600 };
  const [w, h] = win.getContentSize();
  const dockW = dockOpen ? DOCK_W : 0;
  const agentsInset = agentsOpen ? agentsW : 0;
  return { x: dockW, y: STRIP_H, width: w - dockW - agentsInset, height: h - STRIP_H };
}
function contentRects() {
  const { a, b } = paneRects(contentBox(), split);
  return split ? { a: railInset(a), b: railInset(b), railA: a, railB: b } : { a, b: null, railA: a, railB: null };
}

function activeRect() {
  if (!win) return { x: 0, y: 0, width: 800, height: 600 };
  return contentRects().a;
}

function layout() {
  if (!win) return;
  // The agents panel and the dock are chrome, and pages are NATIVE views drawn over the chrome —
  // so each gets reserved space rather than being floated over. (The floating bubble version was
  // invisible behind every page; Odion caught it.) A split area's own tab rail is reserved the
  // same way, in contentRects().
  const box = contentBox();
  // A SPLIT WITH AN EMPTY SIDE IS NOT A SPLIT — one source of that rule, asked here (panes.cjs),
  // so a pane cannot be left as a gap he has no control to close.
  const mine = hereTabs();
  if (split && !panes.splitIsLive(mine, split)) { split = null; for (const t of mine) t.pane = 0; activeIdB = null; }
  if (split) {
    // Each area shows something of its own. A pane whose active tab was closed or dragged away
    // falls to the first tab it still holds rather than going blank.
    const a0 = panes.paneTabs(mine, 0), b0 = panes.paneTabs(mine, 1);
    if (!a0.some((t) => t.id === activeId)) activeId = a0[0] ? a0[0].id : activeId;
    if (!b0.some((t) => t.id === activeIdB)) activeIdB = b0[0] ? b0[0].id : null;
  } else activeIdB = null;
  const { a, b } = contentRects();
  // KEEP-WARM (tab-switch delay). Measured: the switch itself is ~0.1ms — the felt delay is a hidden
  // page REPAINTING when shown, because setVisible(false) drops its rendered surface. So the tab you
  // just left is kept visible but parked OFF-SCREEN: its surface stays warm, and returning to it is
  // a reposition, not a re-raster. Exactly ONE tab is kept warm (warmId), not all of them — keeping
  // everything warm would burn idle CPU, which is the opposite of what he asked for. dragMode still
  // blanks everything (the add form / apps page need the chrome clear).
  // An overlay left at its old coordinates after a resize reads as a bug in the component rather
  // than in its host, so it moves with everything else.
  try { if (summoner) summoner.relayout(); } catch {}
  const WARM = { x: -20000, y: 0, width: Math.max(600, box.width), height: Math.max(400, box.height) };
  for (const t of tabs) {
    if (dragMode) { t.view.setVisible(false); continue; }
    // A TAB IN ANOTHER SET IS NEVER ON SCREEN — not even as the warm one. Keeping a hidden set's
    // page warm would park another workspace's render surface in the window he is working in.
    if (t.set !== activeSet) { t.view.setVisible(false); continue; }
    if (t.id === activeId) { t.view.setVisible(true); t.view.setBounds(a); }
    else if (split && t.id === activeIdB) { t.view.setVisible(true); t.view.setBounds(b); }
    else if (t.id === warmId) { t.view.setVisible(true); t.view.setBounds(WARM); }
    else t.view.setVisible(false);
  }
  syncOverlayChats();
}

// ── THE FLOATING CHAT OVER THE PAGE (d-panel-redesign) ───────────────────────────────────────
// His ruling ended the frame path for the chat: "no floating chat in the frame." The chat floats
// in a TRANSPARENT, FRAMELESS shell window laid over the page area — the library component
// UNCHANGED, hovering bot and rounded panel and self-drag intact, exactly as it behaves in
// SystemView's own window. The page below keeps its clicks: the overlay is born pass-through
// (setIgnoreMouseEvents + forward) and only takes the pointer while it is over something the
// chat drew (the page hit-tests itself and says so over overlaychat:mouse).
//
// LIFECYCLE, per d-overlay-lifecycle: tab-bound — hidden off its tab, closed with its tab, one
// per tab. It deliberately SURVIVES navigation: the conversation is not about the page under it.
const overlayChats = new Map(); // tabId -> BrowserWindow
function overlayChatBounds() {
  const cb = win.getContentBounds();
  const r = activeRect();
  return { x: Math.round(cb.x + r.x), y: Math.round(cb.y + r.y), width: Math.round(r.width), height: Math.round(r.height) };
}
function syncOverlayChats() {
  if (!win || win.isDestroyed()) return;
  for (const [tid, bw] of [...overlayChats]) {
    if (!bw || bw.isDestroyed()) { overlayChats.delete(tid); continue; }
    if (tid === activeId) {
      bw.setBounds(overlayChatBounds());
      if (!bw.isVisible()) bw.showInactive();
    } else if (bw.isVisible()) bw.hide();
  }
}
// PARKED (his call, 2026-12-12 evening: "forget the floating chat, let's hide that feature since
// it's not working") — and the parking is also the fix for the black-browser bug: a transparent
// child window shown over the content area rendered opaque black on tab switches for him. The
// machinery stays beneath this guard for when the feature earns its way back; nothing creates an
// overlay while it stands.
const OVERLAY_CHAT_PARKED = true;
function openFloatingChat(tabId, { projectCode, sessionId } = {}) {
  if (OVERLAY_CHAT_PARKED) return { ok: false, why: "the floating chat is parked" };
  if (!win) return { ok: false, why: "no window" };
  const existing = overlayChats.get(tabId);
  if (existing && !existing.isDestroyed()) { existing.showInactive(); return { ok: true, existing: true }; }
  const bw = new BrowserWindow({
    parent: win,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    show: false,
    skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, "overlay-chat-preload.cjs"), contextIsolation: true, sandbox: false },
  });
  bw.setBounds(overlayChatBounds());
  bw.setIgnoreMouseEvents(true, { forward: true });
  const search = `pc=${encodeURIComponent(projectCode || "stellar")}${sessionId ? `&sid=${encodeURIComponent(sessionId)}` : ""}`;
  bw.loadFile(path.join(__dirname, "overlay-chat.html"), { search });
  bw.once("ready-to-show", () => { if (tabId === activeId && !bw.isDestroyed()) bw.showInactive(); });
  bw.on("closed", () => { if (overlayChats.get(tabId) === bw) overlayChats.delete(tabId); });
  overlayChats.set(tabId, bw);
  return { ok: true };
}
ipcMain.on("overlaychat:mouse", (e, ignore) => {
  for (const bw of overlayChats.values())
    if (bw && !bw.isDestroyed() && bw.webContents === e.sender) bw.setIgnoreMouseEvents(!!ignore, { forward: true });
});
ipcMain.on("overlaychat:close", (e) => {
  for (const [tid, bw] of [...overlayChats])
    if (bw && !bw.isDestroyed() && bw.webContents === e.sender) { overlayChats.delete(tid); bw.close(); }
});

function setActive(id) {
  // SWITCHING HAPPENS INSIDE A PANE. Pressing a chip in the second area changes what THAT area
  // shows and leaves the first one alone — it used to PROMOTE the tab into pane A and demote the
  // old pane A into B, so every click swapped both halves of the window and the two rails could
  // never be stable things to read. That swap is the "clunky" he named.
  // ACTIVATING A TAB THAT LIVES IN ANOTHER SET TAKES HIM TO THAT SET. Anything that can name a
  // tab — a shortcut, an app opening its own tab, a restored session — would otherwise set
  // `activeId` to a page `layout()` refuses to show, leaving a blank window and no tab marked.
  const owner = tabs.find((t) => t.id === id);
  if (owner && owner.set !== activeSet) {
    const next = tabsets.switchTo({
      sets: setList, activeSet, tabs: tabs.map((t) => ({ id: t.id, set: t.set, pane: t.pane || 0 })),
      split, activeA: activeId, activeB: activeIdB,
    }, owner.set);
    setList = next.sets; activeSet = next.activeSet; split = next.split;
    activeId = next.activeA; activeIdB = next.activeB;
  }
  // WAKE A DEFERRED TAB. This is the only door into "he is looking at it", so it is the only place
  // the held address has to be honoured.
  const waking = tabs.find((t) => t.id === id && t.pendingUrl);
  if (waking && waking.view && !waking.view.webContents.isDestroyed()) {
    const u = waking.pendingUrl;
    waking.pendingUrl = null;
    try { waking.view.webContents.loadURL(u); } catch { waking.pendingUrl = u; }
  }
  const pane = panes.paneOf(hereTabs(), id);
  if (split && pane === 1) {
    activeIdB = id;
    focusTrail = pushTrail(focusTrail, id);
    try { if (summoner) summoner.noteTabActivated(id); } catch {}
    layout();
    focusTabView(id);
    broadcast();
    return;
  }
  // The tab we are leaving becomes the one warm tab — flipping back to it is then instant.
  if (activeId && activeId !== id) warmId = activeId;
  activeId = id;
  focusTrail = pushTrail(focusTrail, id);
  // RFC-083 §3 — TAB ACTIVATION IS AN IN-PAGE CHAT'S FOCUS EVENT. An overlay has a view with its
  // own focus event; a component mounted inside an app page has none the shell can see. What the
  // shell can see is which tab the user switched to, so that is routed through the same claim —
  // which is what keeps the two kinds indistinguishable to the consumer downstream.
  try { if (summoner) summoner.noteTabActivated(id); } catch {}
  layout();
  // AFTER layout, because a view that is not visible yet cannot take focus.
  focusTabView(id);
  broadcast();
}

function wireContextMenu(wc, ownerTabId = undefined) {
  wc.on("context-menu", (_e, p) => {
    const items = [];
    if (p.linkURL) {
      items.push(
        // The tab this link came from is its opener, so it lands beside THIS page even if he
        // switched away before choosing the menu item.
        { label: "Open Link in New Tab", click: () => addTab({ url: p.linkURL, openerId: ownerTabId }) },
        { label: "Copy Link", click: () => clipboard.writeText(p.linkURL) },
        { type: "separator" }
      );
    }
    // AIMED AT THE CONTENTS THE MENU WAS RAISED ON, not at "the focused window". These were
    // `{ role: "copy" }` and `{ role: "paste" }` — and a role in this shell is unaimable for the
    // same reason the Edit menu's was: the window holds a chrome renderer AND the page's view, so
    // the role resolves to the chrome and right-click → Copy silently does nothing. Here there is
    // not even a question to get wrong: `wc` IS the page that was right-clicked.
    if (p.editFlags.canCopy) items.push({ label: "Copy", click: () => { try { wc.copy(); } catch {} } });
    if (p.editFlags.canCut) items.push({ label: "Cut", click: () => { try { wc.cut(); } catch {} } });
    if (p.editFlags.canPaste) items.push({ label: "Paste", click: () => { try { wc.paste(); } catch {} } });
    if (p.editFlags.canSelectAll) items.push({ label: "Select All", click: () => { try { wc.selectAll(); } catch {} } });
    if (items.length && items[items.length - 1].type !== "separator") items.push({ type: "separator" });

    // ----- RFC-083 §1 — SUMMON A COMPONENT ------------------------------------------------------
    // His ask: a GENERAL gesture that pulls a component up in any window — "it's not special for
    // SystemView; agent chat is a special registration in the library." So this is the shell's menu
    // over the whole library, with agents first because they are what it is wanted for.
    //
    // BUILT SYNCHRONOUSLY, and that is a constraint rather than a style: the menu is assembled from
    // the `context-menu` event params, so anything awaited here makes the menu appear AFTER the
    // click, which reads as the browser being broken. `defs.list()` is a live synchronous read, so
    // the agent half needs no cache at all.
    //
    // THE COMPONENT HALF READS THE LIBRARY'S OWN MANIFEST. §1 assumed the shell could reach the
    // catalogue directly; it cannot — `src/components/catalogue.js` is a RUNTIME registry that
    // fills as definitions execute, so it lives only inside a page that loaded the bundle, while
    // this menu is built in main with no DOM. systemview's build now emits `catalogue.json` FROM
    // that same registry and the installer copies it in, so the list is still nobody's to maintain.
    // Read at boot and on change (catalogue.cjs), never at menu time.
    const hereTab = tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents === wc);
    // THE MENU ASKS THE SUMMONER WHERE IT WOULD GO; it does not decide for itself.
    //
    // CORRECTED 2026-12-02. This gated the whole submenu on `summoner.declares(hereTab)` — written
    // when the overlay was withdrawn, when a non-declaring page genuinely had nowhere to put a
    // component. The cross-origin FRAME then replaced the overlay and served exactly those pages,
    // and this gate was never reopened. So a plain web page — the common case, and the entire point
    // of §2 — was told "this page cannot host a summoned component yet" while `summon()` would have
    // given it one immediately. The whole mechanism was unreachable from the gesture that exists to
    // reach it, which no test caught because every test called `summon()` directly.
    //
    // One decision, in one place: `canSummon` returns in-page for an origin that declared the
    // capability and the frame for everything else, which is the same branch `summon()` takes.
    const can = summoner ? summoner.canSummon(hereTab) : { ok: false, why: "summoning is not wired" };
    // THE ESCAPE HATCH, and it is deliberately not the component's. `sv:dismiss` is a component
    // ASKING to be removed, so it cannot be the only way out — one that throws before wiring its
    // handler, or never implements it, would otherwise be unremovable. That is the bug he reported
    // ("it persists on every page, I can't get rid of it") rebuilt with ceremony.
    const summoned = summoner ? summoner.liveForTab(hereTab && hereTab.id) : 0;
    if (summoned) {
      items.push({
        label: summoned === 1 ? "Remove the summoned component" : `Remove ${summoned} summoned components`,
        click: () => { try { summoner.dismissForTab(hereTab && hereTab.id); } catch {} },
      });
      items.push({ type: "separator" });
    }

    items.push({
      label: "Summon a component",
      // The vocabulary is a pure function (summonMenu.cjs) so the two claims about what this menu
      // OFFERS can be checked without a running shell. `defs.list()` is a live SYNCHRONOUS read and
      // the catalogue was read at boot and on change — nothing here awaits, because a submenu that
      // resolves after the click reads as broken.
      submenu: require("./summonMenu.cjs").buildSummonSubmenu({
        can,
        agents: defs.list(),
        components: catalogue.list(),
        onAgent: (d) => {
          try {
            // THE FLOATING CHAT IS PARKED (his call), so pulling up an agent opens the side
            // panel — the one chat surface that works — rather than doing nothing or reviving
            // the frame. When the overlay earns its way back, this routes there again.
            handleTabs(null, "agents", { open: true });
          } catch {}
        },
        onComponent: (c) => {
          try { summoner.summon(hereTab, { tag: c.tag, attrs: {} }, p.x, p.y); } catch {}
        },
      }),
    });
    items.push({ type: "separator" });
    // ----- RFC-005 §7.1 — WATCH THIS VALUE ---------------------------------------------------
    // His ask, verbatim: *right click on the web page and be able to say listen to this event,
    // listen for this change.* Point at a node, we record a stable locator and what it says right
    // now, and from then on the shell announces when it stops saying that.
    //
    // THE MENU IS ALSO THE SURFACE, for now. A watch you cannot see is a watch you cannot stop, so
    // the existing ones for this origin are listed right here with a way off. That is deliberately
    // the smallest honest thing: a real panel can come later, but shipping the create without the
    // list would leave invisible watchers running on his machine.
    const watching = pageEvents.forUrl(wc.getURL());
    items.push({ type: "separator" });
    items.push({
      label: "Watch this value",
      click: async () => {
        let loc = null;
        try { loc = await wc.executeJavaScript(pageEvents.locatorScript(p.x, p.y), true); } catch {}
        if (!loc || !loc.selector) return;
        pageEvents.save({ label: loc.label, url: loc.url, selector: loc.selector, lastValue: loc.text });
      },
    });
    if (watching.length) {
      items.push({
        label: `Watching on this site (${watching.length})`,
        submenu: watching.map((w) => ({
          label: `${w.label}${w.lastValue != null ? ` — ${String(w.lastValue).slice(0, 24)}` : ""}`,
          submenu: [
            { label: "Stop watching", click: () => pageEvents.remove(w.id) },
            // POINT IT AT A JOB — BY WRITING A HOOK (corrected 2026-10-07). This used to set a
            // `trigger` field on the job itself, and the comment here claimed it "needs no new
            // wiring: a job already carries its own trigger". That was false in the only way that
            // matters: nothing ever fired it. A job matched straight off an event has no SESSION,
            // and `jobs.given` refuses without one — so the field could arm and never run.
            //
            // A hook can do it because a hook answers WHO: the carry. So this writes the same
            // condition as a hook pointing at the job, which is the one path that fires
            // (RFC-067 §3). And it is still only a PROPOSAL — a hook fires for nobody until
            // somebody ticks it onto an agent's profile, so the label says when that has not
            // happened rather than leaving a tick that looks armed and is not.
            ...(jobs.list().length
              ? [{ type: "separator" }, ...jobs.list().map((j) => {
                  const hookName = `watch-${w.id}-${j.id}`.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
                  const existing = hooks.list().find((h) => h.name === hookName);
                  const carried = existing
                    ? defs.list().filter((d) => ((d.def && d.def.hooks) || []).includes(hookName)).length
                    : 0;
                  return {
                    label: existing && !carried
                      ? `Run job: ${j.name} — hook written, nobody carries it yet`
                      : `Run job: ${j.name}`,
                    type: "checkbox",
                    checked: !!existing,
                    click: () => {
                      try {
                        if (existing) return void hooks.remove(hookName);
                        hooks.save({
                          name: hookName,
                          on: "page.value-changed",
                          when: { watch: { equals: w.id } },
                          do: `job:${j.id}`,
                          kind: "context",
                          author: "user",
                          note: `"${w.label}" changed on ${w.url} — the ${j.name} job is for exactly this.`,
                        });
                      } catch {}
                    },
                  };
                })]
              : []),
          ],
        })),
      });
    }
    items.push({ type: "separator" });
    items.push(
      { label: "Back", enabled: history(wc).canGoBack(), click: () => history(wc).goBack() },
      { label: "Forward", enabled: history(wc).canGoForward(), click: () => history(wc).goForward() },
      { label: "Reload", click: () => wc.reload() },
      { type: "separator" },
      { label: "Inspect Element", click: () => { wc.inspectElement(p.x, p.y); } }
    );
    Menu.buildFromTemplate(items).popup();
  });
  // F12 / ⌥⌘I — devtools for the page under the pointer, detached so the layout holds
  wc.on("before-input-event", (_e, input) => {
    const combo = input.type === "keyDown" &&
      (input.key === "F12" || (input.meta && input.alt && input.key.toLowerCase() === "i"));
    if (!combo) return;
    if (wc.isDevToolsOpened()) wc.closeDevTools();
    else wc.openDevTools({ mode: "detach" });
  });
}

const activeWc = () => { const t = tabs.find((x) => x.id === activeId); return t ? t.view.webContents : null; };

// Browser-level zoom, Chrome's levels: ±0.5 zoom-level steps on the ACTIVE tab, whichever surface
// the keys landed in. Reset is 0. The page never sees these — the shell owns them, like a browser.
function zoomActive(dir) {
  const wc = activeWc();
  if (!wc) return;
  if (dir === "reset") wc.setZoomLevel(0);
  else wc.setZoomLevel(Math.max(-8, Math.min(9, wc.getZoomLevel() + (dir === "in" ? 0.5 : -0.5))));
  broadcast();
}

// Pulling the macOS first responder off a page view takes more than webContents.focus() — the
// window focuses first, then the chrome's webContents, and again a beat later so a React render
// that was mid-mount (the find bar opening) cannot lose the race.
// SEND AN EDIT VERB TO THE CONTENTS IT IS ACTUALLY FOR. The resolver is in `edit-menu.cjs` and
// tested there; this is the IO half — find the ids, call the verb on the winner.
// IS A FIELD IN THE BROWSER'S OWN INTERFACE FOCUSED? Only the chrome can know — main sees one
// renderer, not which element inside it holds the caret — so the chrome reports it, and an edit
// verb uses it to tell "he is typing a url" from "the chrome merely owns the window".
let chromeEditing = false;

function runEditVerb(verb) {
  if (!editMenu.VERBS.has(verb)) return;
  const { webContents } = require("electron");
  let focused = null;
  try { focused = webContents.getFocusedWebContents() || null; } catch {}
  const live = (t) => (t && t.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null);
  const a = live(tabs.find((t) => t.id === activeId));
  const b = live(tabs.find((t) => t.id === activeIdB));
  const chrome = win && !win.isDestroyed() ? win.webContents : null;
  const id = editMenu.resolveEditTarget({
    focused: focused ? focused.id : null,
    chrome: chrome ? chrome.id : null,
    active: a ? a.id : null,
    activeB: b ? b.id : null,
    chromeEditing,
  });
  const target = [focused, a, b, chrome].find((wc) => wc && wc.id === id);
  try { if (target && typeof target[verb] === "function") target[verb](); } catch {}

  // A SMALL RECORD OF WHERE EACH EDIT VERB WENT, so "copy still doesn't work" is evidence rather
  // than another round of guessing. It answers the two questions I could not answer from here:
  // whether the accelerator reached us at all (an empty file means it never did — the keystroke is
  // being eaten before the menu), and which contents it was aimed at when it did.
  try {
    editLog.push({
      at: new Date().toISOString(), verb,
      aimed: id === (chrome && chrome.id) ? "chrome" : id === (a && a.id) ? "pageA" : id === (b && b.id) ? "pageB" : id ? "focused" : "nothing",
      chromeEditing, hadFocus: !!focused, hit: !!target,
    });
    if (editLog.length > 20) editLog.shift();
    fs.writeFileSync(path.join(os.homedir(), ".autobot", "edit-verbs.json"), JSON.stringify(editLog, null, 1));
  } catch {}
}
const editLog = [];

function installEditMenu() {
  try {
    Menu.setApplicationMenu(Menu.buildFromTemplate(editMenu.buildTemplate({
      verb: runEditVerb,
      // ⌘W closes the TAB. With no tabs left there is nothing to close and the window stays —
      // closing it on the last tab is how a browser disappears while he is still using it.
      closeTab: () => { const id = activeId; if (id != null) closeTab(id); },
      appName: app.getName() || "autobot",
    })));
  } catch {}
}

// HAND KEYBOARD FOCUS TO THE PAGE HE JUST SWITCHED TO. Nothing in this shell ever did, so which
// contents held focus was decided by whatever he last clicked — and with nothing focused, an edit
// verb had no page to aim at. It is also just correct on its own: switching to a tab and then
// typing should type into that tab.
function focusTabView(id) {
  const t = tabs.find((x) => x.id === id);
  if (!t || !t.view || t.view.webContents.isDestroyed()) return;
  try { t.view.webContents.focus(); } catch {}
}

function claimChromeFocus() {
  const grab = () => { try { win.focus(); win.webContents.focus(); } catch {} };
  grab();
  setTimeout(grab, 80);
}

// ⌘= / ⌘- / ⌘0 and ⌘F — wired on the chrome's webContents AND every tab's, because focus can sit
// in either and a shortcut that only works in one reads as broken. Escape reaches the chrome so an
// open find bar can close from wherever it was pressed.
function wireFindZoomKeys(wc) {
  wc.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown") return;
    const mod = input.meta || input.control;
    const k = String(input.key || "");
    if (mod && (k === "=" || k === "+")) { e.preventDefault(); zoomActive("in"); return; }
    if (mod && k === "-") { e.preventDefault(); zoomActive("out"); return; }
    if (mod && k === "0") { e.preventDefault(); zoomActive("reset"); return; }
    if (mod && k.toLowerCase() === "f" && !input.alt && !input.shift) {
      e.preventDefault();
      try { win.webContents.send("autobot:find-open"); } catch {}
      claimChromeFocus();
      return;
    }
    if (k === "Escape") { try { win.webContents.send("autobot:find-close"); } catch {} }
  });
}

function addTab({ url, kind = "web", title = "", appId = null, activate = true, openerId = undefined, set = undefined, pane = undefined, defer = false }) {
  // A RESTORED TAB MAY STILL POINT AT A RETIRED VARIANT (home-a/b were deleted 2026-12-27, and
  // home.html's Original long before) — those must land on the one home, not on file-not-found.
  if (url && url.startsWith("file:") && /\/home(?:-[ab])?\.html$/.test(url.split("?")[0])) url = homeUrl();
  // Local-app tabs get the host bridge (window.systemview.terminal per RFC-001's
  // frozen transport contract); the landing page gets its few verbs; plain web
  // tabs get nothing extra.
  // sandbox: false on OUR preloads only — a sandboxed preload can require nothing
  // but "electron", and the shared dictation module needs a real require. Context
  // isolation stays on; plain web tabs stay fully sandboxed (they get no preload).
  const view = new WebContentsView(
    kind === "app"
      ? { webPreferences: { preload: path.join(__dirname, "apps/svPreload.cjs"), sandbox: false } }
      : isHome(url)
        ? { webPreferences: { preload: path.join(__dirname, "home-preload.cjs"), sandbox: false } }
        : isSetup(url)
          ? { webPreferences: { preload: path.join(__dirname, "setup-preload.cjs"), sandbox: false } }
          : isManage(url)
            ? { webPreferences: { preload: path.join(__dirname, "manage-preload.cjs"), sandbox: false } }
            : isStellar(url)
              ? { webPreferences: { preload: path.join(__dirname, "stellar-preload.cjs"), sandbox: false } }
              : {}
  );
  // NEXT TO THE TAB IT CAME FROM, not at the end of the rail. An explicit `openerId` is the page
  // that opened it (a link, target=_blank); with none, the tab he is looking at is what it opens
  // beside — which is what "it should open up next to" means for ⌘T. Recorded on the tab so
  // siblings opened from the same page keep their order instead of stacking up backwards.
  const opener = openerId === undefined ? activeId : openerId;
  // ...AND INTO THE SAME AREA. A link followed in the second pane opening a tab in the first one
  // would throw him across the window for no reason he asked for.
  const openerTab = tabs.find((t) => t.id === opener);
  const tab = { id: nextId++, kind, appId, title, favicon: null, view, openerId: opener,
                pane: pane != null ? pane : openerTab ? openerTab.pane || 0 : 0,
                // ...AND INTO THE SET HE IS IN. A tab opened from a page in the work set belongs
                // to the work set; inheriting from the opener keeps a background open honest too.
                set: set != null ? set : openerTab ? openerTab.set : activeSet };
  // WHERE IT LANDS IN THE LIST. Beside its opener normally — but a tab sent to the OTHER AREA has
  // no business sitting beside a tab in the first one: the rails filter one array, so splicing it
  // next to its opener drops it at an arbitrary spot in the other rail. It goes to the end of the
  // rail it is actually joining.
  const crossing = openerTab && (openerTab.pane || 0) !== (tab.pane || 0);
  let at = insertIndexFor(tabs, opener);
  if (crossing) {
    let last = -1;
    tabs.forEach((t, k) => { if (t.set === tab.set && (t.pane || 0) === (tab.pane || 0)) last = k; });
    at = last === -1 ? tabs.length : last + 1;
  }
  tabs.splice(at, 0, tab);
  win.contentView.addChildView(view);
  const wc = view.webContents;
  for (const ev of ["page-title-updated", "did-navigate", "did-navigate-in-page", "did-start-loading", "did-stop-loading"])
    wc.on(ev, broadcast);
  // NAVIGATION IS AMBIENT (RFC-005 §7.1). It belongs to no session, so it fans out to hooks and
  // not to feeds — every agent that carries a hook for it gets the chance to match, and nobody's
  // chat fills up with someone else's browsing.
  // A SUMMONED FRAME BELONGS TO THE PAGE IT WAS PUT IN. The element goes with the navigation for
  // free — it is the page's DOM — but the token and the shell's record do not, and a token left
  // live is a route that still answers for a frame nobody can see.
  wc.on("did-start-navigation", (_e, _u, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) { try { if (summoner) summoner.dismissForTab(tab.id); } catch {} }
  });
  // A TITLE, ONCE EARNED, IS NEVER GIVEN BACK. `getTitle()` empties during a navigation and for a
  // page that declares none, and the chip then falls through to "…" — which is the other half of
  // "sometimes the name is gone". Keeping the last real one costs a string.
  wc.on("page-title-updated", (_e, title) => { if (title && title.trim()) tab.lastTitle = title; });
  wc.on("did-navigate", (_e, url) => {
    try {
      sessions.emitAmbient({ kind: "page.navigated", url, title: wc.getTitle(), from: tab.lastUrl || "", tabId: tab.id });
      tab.lastUrl = url;
    } catch {}
  });
  // A RENDERER THAT DIES OR HANGS IS A BLACK WINDOW, AND NOTHING WAS WATCHING FOR IT.
  //
  // Measured 2026-12-29: he lost his window to a completely black screen twice in one night, an
  // hour apart, and NOTHING on this machine recorded either one — no crash report in
  // DiagnosticReports, no crashpad dump, no `app.exited` (the hub never died), no `perf.hot`, and a
  // served bundle unchanged for a day so not a bad swap. The shell listened for `focus`,
  // `did-finish-load` and `did-fail-load` on this webContents and for neither of the two events
  // that fire when the process behind it stops answering. So the only instrument was the human,
  // and the only evidence was his sentence. `split-shots.cjs` and `home-shots.cjs` — two throwaway
  // probes — both listen for `render-process-gone`, which is the tell: the pattern was known here
  // and simply never reached the shell.
  //
  // ONE EVENT WITH A REASON CODE, not two events. From his seat a dead renderer and a hung one are
  // the same black rectangle, and a hook that wants to catch "my window died" should not have to
  // match two names. Electron's own reasons (clean-exit | abnormal-exit | killed | crashed | oom |
  // launch-failed | integrity-failure) ride through verbatim, and `unresponsive`/`responsive` join
  // that set — so `{reason: "oom"}` is a matchable fact and is the one that would settle whether
  // the unnamed window leak is what kills it.
  //
  // emitAmbient IS the durable record: it writes every event to the log even when it reaches
  // nobody live, which is the case this exists for — a crash at 3am with no session awake.
  const rendererGone = (reason, extra = {}) => {
    try {
      sessions.emitAmbient({
        kind: "page.crashed",
        reason: String(reason || "unknown"),
        url: (() => { try { return wc.getURL() || tab.lastUrl || ""; } catch { return tab.lastUrl || ""; } })(),
        title: tab.lastTitle || tab.title || "",
        tabId: tab.id,
        chrome: false,
        summary: `tab ${tab.id} (${tab.lastTitle || tab.title || "?"}) — renderer ${reason}`,
        ...extra,
      });
    } catch {}
  };
  wc.on("render-process-gone", (_e, details = {}) => {
    rendererGone(details.reason, { exitCode: details.exitCode });
    broadcast();
  });
  // A HANG IS NOT A DEATH AND BOTH LOOK BLACK. `unresponsive` can recover, so the recovery is
  // reported too — otherwise the log shows a window dying and never coming back when it did.
  wc.on("unresponsive", () => rendererGone("unresponsive"));
  wc.on("responsive", () => rendererGone("responsive"));
  wc.on("page-favicon-updated", (_e, favicons) => {
    tab.favicon = favicons[0] ?? null;
    // ...AND WRITE IT DOWN. The event is the only moment this url is ever offered; a tab that is
    // closed, restored or left asleep never hears it again, which is why the image "came back"
    // only when reopening forced the page to load a second time.
    if (tab.favicon) cacheIcon(wc.getURL() || tab.pendingUrl || "", tab.favicon);
    broadcast();
  });
  // target=_blank and friends become tabs, never new windows — and ⌘-click arrives here too, as
  // a "background-tab" disposition, which is how it already worked before he asked.
  wc.setWindowOpenHandler(({ url: u, disposition }) => {
    // ⌘-CLICK IS A BACKGROUND TAB EVERYWHERE ELSE, and stealing the foreground is the thing that
    // makes you stop ⌘-clicking. ⌘⇧-click ("foreground-tab") and target=_blank still come forward.
    const background = disposition === "background-tab";
    // "ONLY IF TWO TABS ARE OPEN ALREADY... THE NEXT SET OF TABS AND THE SPLIT IS WHAT I'M SAYING."
    // With two areas live, a link that opens a new tab lands in the OTHER one — which is what the
    // split is for: keep the page you are reading, put what you opened beside it. With one area
    // there is no other area, so it opens beside its opener exactly as before.
    const from = tab.pane || 0;
    const landing = panes.paneForLink(tabs.filter((t) => t.set === tab.set), split, from);
    addTab({ url: u, openerId: tab.id, activate: !background, pane: landing });
    return { action: "deny" };
  });
  // ...and tell a freshly-loaded app which theme it is in. The preload also asks synchronously, so
  // this is the belt to that's braces — a reload mid-toggle would otherwise land in the old theme.
  if (kind === "app") wc.on("did-finish-load", () => {
    try { wc.send("autobot:theme", { dark: themeDark }); } catch {}
  });
  wireContextMenu(wc, tab.id);
  wireFindZoomKeys(wc);
  // find-in-page results belong to the chrome's find bar — counts, not positions
  wc.on("found-in-page", (_e, r) => {
    try { win.webContents.send("autobot:find", { tabId: tab.id, matches: r.matches, active: r.activeMatchOrdinal }); } catch {}
  });
  // A RESTORED TAB DOES NOT LOAD UNTIL HE LOOKS AT IT. Thirty pages fetching themselves at boot is
  // the restart being slower and hungrier than the browser it replaces — and most of them are in a
  // set he is not even in. The address is held and the page is fetched on first activation, which
  // is what Chrome does and the only part of "it will save space on my computer" this shell can
  // honestly claim. The chip still reads correctly meanwhile: `state()` falls back to pendingUrl.
  if (defer) tab.pendingUrl = url;
  else wc.loadURL(url);
  if (activate) setActive(tab.id);
  else { layout(); broadcast(); }
  return tab;
}

// A SET WITH NOTHING IN IT IS NOT AN EMPTY WINDOW — he made it to put something in, so it opens
// with a new tab rather than a black rectangle and no obvious way forward.
//
// THIS IS WHY HIS BROWSER WENT BLACK ON CLOSING A TAB (2026-12-12), and it had nothing to do with
// the floating chat it was blamed on. The invariant lived INLINE in applySets — the set-switching
// path — so switching to an empty set was safe and EMPTYING the active set by closing its last tab
// was not. Nothing then matches `activeId`, every other set's tabs are hidden by the
// `t.set !== activeSet` rule, `layout()` turns every view off, and the window's own
// `backgroundColor: "#0b0e13"` is what remains: the black rectangle that comment names, with the
// chrome still drawn around it. His window held a set of two tabs beside a set of four, so closing
// two tabs reached it.
//
// So it is a function with two callers instead of a line with one. Returns true when it opened a
// tab (the caller then owes no layout/broadcast — addTab's setActive does both).
function refillEmptyActiveSet() {
  if (tabs.some((t) => t.set === activeSet)) return false;
  addTab({ url: homeUrl() });
  return true;
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i === -1) return;
  // a tab's floating chat goes with the tab — the session keeps running; only this view dies
  const oc = overlayChats.get(id);
  if (oc && !oc.isDestroyed()) { overlayChats.delete(id); try { oc.close(); } catch {} }
  const [tab] = tabs.splice(i, 1);
  win.contentView.removeChildView(tab.view);
  tab.view.webContents.close();
  // THE TRAIL FIRST, THE POSITION ONLY AS A FALLBACK. A closed tab is dropped from the trail so
  // it can never be chosen, and a tab whose own opener is gone still lands somewhere he has been.
  focusTrail = focusTrail.filter((x) => x !== id);
  // CLOSING STAYS INSIDE THE AREA IT HAPPENED IN. Closing the second area's tab must not reach
  // across and change what the first one is showing — the trail and the position rule are both
  // asked of that pane's own tabs. (With no split, pane 0 is every tab and this is the old rule.)
  const closedPane = tab.pane || 0;
  const inThisSet = tabs.filter((t) => t.set === tab.set);
  const sameArea = split && tab.set === activeSet ? panes.paneTabs(inThisSet, closedPane) : inThisSet;
  const indexInArea = split ? Math.max(0, Math.min(sameArea.length, i)) : i;
  const trailHere = focusTrail.filter((x) => sameArea.some((t) => t.id === x));
  if (closedPane === 1 && activeIdB === id) {
    activeIdB = nextActiveAfterClose(sameArea, indexInArea, trailHere);
    if (activeIdB) focusTrail = pushTrail(focusTrail, activeIdB);
  } else if (closedPane === 0 && activeId === id) {
    activeId = nextActiveAfterClose(sameArea, indexInArea, trailHere);
    if (activeId) focusTrail = pushTrail(focusTrail, activeId);
    try { if (summoner && activeId) summoner.noteTabActivated(activeId); } catch {}
  }
  if (warmId === id) warmId = null; // the warm tab was closed — don't park a destroyed view
  // ...and any chat summoned INTO that tab went with it. Leaving it to the hub's TTL would be
  // correct eventually and wrong for 45 seconds — long enough for him to open another chat and
  // find it mute for no visible reason.
  try { if (summoner) summoner.noteTabClosed(id); } catch {}
  try { if (summoner) summoner.dismissForTab(id); } catch {}
  if (refillEmptyActiveSet()) return; // it opened one and laid out; a second layout would be noise
  layout();
  broadcast();
}

// Apps are AVAILABLE, not running — nothing spawns until you open it (Odion's t1
// note on RFC-001, "unless configured that way" → registry autostart flag).
async function openApp(appId, { activate = true } = {}) {
  const existing = tabs.find((t) => t.appId === appId);
  if (existing) return activate ? setActive(existing.id) : undefined;
  const a = APPS.find((x) => x.id === appId);
  if (!a) return;
  if (a.start) {
    const how = await ensureApp(a);
    if (how === "failed") return broadcast();
  }
  addTab({ url: a.url, kind: "app", title: a.title, appId: a.id, activate });
}

// THE GRANT RESOLVER — RFC-004 §1.1, and the answer to "how does a preload know which app it is".
//
// It cannot know on its own: addTab() hands every kind:"app" view the SAME svPreload.cjs path with
// no arguments. But main already knows — the tab record carries `appId` — so the preload asks and
// this answers. `on` + returnValue rather than `handle`, because the preload needs it synchronously:
// contextBridge.exposeInMainWorld has to run during preload execution.
//
// THE ORIGIN CHECK IS THE POINT, not a detail. A preload stays attached to its WebContentsView
// across navigation, and nothing in this file guards navigation — setWindowOpenHandler only
// redirects popups into tabs. So a registered app that navigates, follows a redirect, or has an
// open redirect would carry its grants to whatever it landed on: files:write, on someone else's
// page, with our bridge attached. Binding the answer to the URL WE ARE BEING ASKED FROM closes
// that: the grant follows the origin, not the view. This handler re-runs on every navigation
// because the preload does.
// THEME IS NOT A CAPABILITY, IT IS THE ENVIRONMENT (his report, 2026-09-14: "why isn't this one
// or both apps responding to light and dark mode coming from the browser").
//
// The toggle in the strip themed the CHROME and nothing else, because an app tab is a separate
// origin that nobody was telling anything. A browser that hosts applications owns the light/dark
// decision the way it owns the mic and the filesystem — but unlike those, theme is not an ACTION,
// so it is not gated. An app can do nothing with it except look right, and an app that must ask
// permission to match its own window is an app that will look foreign by default.
let themeDark = true;
// LIGHT/DARK IS THREE POSITIONS NOW, not a boolean: "dark" | "light" | "system". The third is a
// real choice (hand the decision back to macOS), and it is the position this shell used to be
// stuck in for every page it did not write.
let themeChoice = "dark";
let alsoSwitchSystem = false; // opt-in; flipping macOS changes every other app he has open
const appearance = require("./appearance.cjs");
const APPEARANCE_FILE = path.join(os.homedir(), ".autobot", "appearance.json");
function loadAppearance() {
  try {
    const d = JSON.parse(fs.readFileSync(APPEARANCE_FILE, "utf8"));
    if (["dark", "light", "system"].includes(d.choice)) themeChoice = d.choice;
    alsoSwitchSystem = !!d.alsoSwitchSystem;
  } catch { /* no file is the default, not an error */ }
}
const saveAppearance = () => {
  try {
    fs.mkdirSync(path.dirname(APPEARANCE_FILE), { recursive: true });
    fs.writeFileSync(APPEARANCE_FILE, JSON.stringify({ choice: themeChoice, alsoSwitchSystem }, null, 2));
  } catch {}
};

// THE ONE PLACE THE DECISION LANDS. `nativeTheme.themeSource` is what every page that is not ours
// answers `prefers-color-scheme` from — his report: "you visit websites and they respond to the
// system's light and dark mode, but I want them to respond to ours." Our own pages are told
// separately over IPC, because they read a boolean rather than a media query.
function applyAppearance({ touchSystem = false } = {}) {
  try { nativeTheme.themeSource = appearance.themeSourceFor(themeChoice); } catch {}
  let systemIsDark = true;
  try { systemIsDark = nativeTheme.shouldUseDarkColors; } catch {}
  themeDark = appearance.darkFor(themeChoice, systemIsDark);
  broadcastTheme();
  broadcast();
  // ...and macOS itself, only when he asked for that and only on a real change of his.
  if (touchSystem && alsoSwitchSystem && themeChoice !== "system")
    appearance.setSystemAppearance(themeDark, () => {});
}
function broadcastTheme() {
  for (const t of tabs) {
    if (!t.view || t.view.webContents.isDestroyed()) continue;
    // THE SHELL'S OWN HOME PAGE IS NOT AN APP, AND IT WAS THE ONE SURFACE THE TOGGLE NEVER REACHED.
    // This loop asked `kind === "app"`, which is every tab the gate knows about and excludes the
    // new-tab page — so the browser that owns the light/dark decision for every app it hosts sat
    // in permanent dark on its own landing page. His words: "there's a light/dark mode toggle at
    // the top of the app that even other apps already respond to, and it's coming from the autobot
    // shell — I don't know why we don't follow it." We do now.
    if (t.kind !== "app" && !isShellPage(t.view.webContents.getURL())) continue;
    try { t.view.webContents.send("autobot:theme", { dark: themeDark }); } catch {}
  }
}

// A CONSOLE CONTEXT IS NOT A TAB (RFC-105). The hidden views the console host creates register
// here so the grant resolver below can answer their preloads — same origin check, same
// ABSENT = NONE default, just a second place to learn WHICH app a webContents claims to be.
// Nothing else writes this map, and the factory's destroy() is the only delete.
const consoleViews = new Map(); // webContents → appId
ipcMain.on("app:grants", (e) => {
  // ONE ASSIGNMENT TO returnValue, AT THE END, AND THAT IS NOT STYLE. Electron sends the sync
  // reply on the FIRST assignment — a `deny` default written at the top and refined later never
  // reaches the preload, which receives the denial and exposes nothing. Found by building it that
  // way: the resolver computed the right answer, logged it, and every app still came back empty.
  let answer = { appId: null, origin: null, capabilities: [] };
  try {
    const tab = tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents === e.sender);
    const askingAppId = tab && tab.kind === "app" && tab.appId ? tab.appId : consoleViews.get(e.sender) || null;
    if (askingAppId) {
      const app = registry.current().find((a) => a.id === askingAppId);
      if (app && app.url) {
        // getURL() is the page this preload is being created for — the POST-navigation URL, not
        // the one the tab was opened with. Verified: it is already correct at preload time.
        const asking = new URL(e.sender.getURL() || "about:blank");
        const declared = new URL(app.url);
        if (asking.origin === declared.origin) {
          // ABSENT = NONE (RFC-004 §2.1). A manifest entry with no `capabilities` key gets
          // nothing, not everything. The opposite default would preserve the total-grant hole
          // forever and nobody would notice, because everything would keep working.
          answer = {
            appId: app.id,
            origin: declared.origin,
            capabilities: Array.isArray(app.capabilities) ? app.capabilities : [],
          };
        }
      }
    }
  } catch {
    // An unparseable URL is not a reason to hand out the harness. `answer` stays the denial.
  }
  e.returnValue = answer;
});

// THE CROSS-APP COMPONENT CATALOGUE (RFC-004 §3.3). A host asks what it may mount on the surface
// it is drawing; the registry answers with only what apps have declared for that surface. The
// answer carries resolved own-origin URLs, so a host never builds one itself from parts.
ipcMain.handle("apps:components", (e, surface) => {
  // WHICH APP IS ASKING decides more than what it may see — it decides what may be an ELEMENT.
  // Same resolution as the grant handler, and the host cannot state its own identity: a page that
  // could name itself could name someone else and mount an element in their name.
  try {
    const tab = tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents === e.sender);
    const hostAppId = tab && tab.kind === "app" ? tab.appId : null;
    return registry.componentsFor(String(surface || "app"), hostAppId);
  } catch { return []; }
});

// A preload asks for the CURRENT theme as it loads, because a tab opened later must not sit in the
// wrong one until the next toggle.
ipcMain.on("app:theme", (e) => { e.returnValue = { dark: themeDark }; });


// THE VERSION CHOICE IS GONE WITH THE VARIANTS (2026-12-27) — one home, nothing to choose. The
// channel still answers so a stale page (a restored tab serving the old bundle) gets "c" instead
// of a sendSync exception; it writes nothing.
ipcMain.on("home:version", (e) => { e.returnValue = "c"; });

// THE DISTANCE — the node view's other half (the Stellar OS room, n8/n22). The home page asks
// what other nodes this one knows of, and the honest answer today is that NO REGISTRY EXISTS:
// `known: null` means "this shell has no way of knowing", which is a different fact from
// `known: []` ("a registry exists and the organization has one node"). The page renders the two
// differently on purpose — null is "distance unmapped", [] is "alone". When node identity lands
// (the room's open question: what a node IS, what a grant says about one), this handler reads
// the registry and each entry arrives as { id, name, access } for the page to draw pressable.
ipcMain.handle("home:nodes", () => ({ known: null }));

// WHERE HE PUT THE DISTANCE. Dragging a distant node on the landing page is placement, and
// placement is his: the page writes { positions: { [nodeId]: { x, y } } } — percent of the
// viewport — on drag end, and reads it back on every open so the sky stays where he left it.
// One channel, both verbs: a payload carrying positions WRITES the file, no payload READS it.
// A missing or unreadable file answers { positions: {} } and the page falls back to its fixed
// stations, which is also what the page does on its own when nothing answers this channel at
// all (a probe or a smoke that registered its own handlers).
const HOME_LAYOUT_FILE = path.join(os.homedir(), ".autobot", "home-layout.json");
ipcMain.handle("home:layout", (_e, payload) => {
  if (payload && payload.positions && typeof payload.positions === "object") {
    try {
      fs.mkdirSync(path.dirname(HOME_LAYOUT_FILE), { recursive: true });
      fs.writeFileSync(HOME_LAYOUT_FILE, JSON.stringify({ positions: payload.positions }, null, 1));
      return { ok: true };
    } catch { return { ok: false }; }
  }
  try {
    const read = JSON.parse(fs.readFileSync(HOME_LAYOUT_FILE, "utf8"));
    return { positions: read && typeof read.positions === "object" && read.positions ? read.positions : {} };
  } catch { return { positions: {} }; }
});

// NAMED, so the smokes can drive the real verb instead of reimplementing it. A test that calls a
// copy of the logic proves the copy.
async function handleTabs(_e, action, payload = {}) {
  // ---- split verbs ----------------------------------------------------------------------------
  // THE THREE VERBS ARE ONE SHAPE NOW: the pure model in panes.cjs answers, and main applies what
  // it returns. Splitting is "move this tab to area 1", dragging between rails is the same move,
  // and folding back is every tab returning to area 0 — so the three cannot disagree about what a
  // pane is, which is how the old model ended up discarding a tab on unsplit.
  const applyPanes = (next) => {
    const byId = new Map(tabs.map((t) => [t.id, t]));
    for (const t of next.tabs) { const live = byId.get(t.id); if (live) live.pane = t.pane || 0; }
    // The rail order the model chose, applied to the real tab list — and ONLY to this set's slice
    // of it. The model was given this set's tabs, so writing its answer over the whole array would
    // delete every tab in every other set.
    const others = tabs.filter((t) => t.set !== activeSet);
    tabs.length = 0;
    for (const t of next.tabs) { const live = byId.get(t.id); if (live) tabs.push(live); }
    tabs.push(...others);
    split = next.split;
    activeId = next.activeA ?? activeId;
    activeIdB = next.activeB ?? null;
    layout(); broadcast();
    return state();
  };
  const snapshot = () => ({
    // THIS SET'S TABS ONLY. The pane model decides things like "is the split still live" and
    // "what does this area fall back to" — asked of every tab in the window, a hidden set's pages
    // would hold a split open and could be handed to him as the answer.
    tabs: hereTabs().map((t) => ({ id: t.id, pane: t.pane || 0 })),
    split, activeA: activeId, activeB: activeIdB,
  });

  if (action === "split") {
    const id = Number(payload.id);
    const side = payload.side === "bottom" ? "bottom" : "right";
    if (!tabs.some((t) => t.id === id)) return state();
    return applyPanes(panes.splitOff(snapshot(), id, side));
  }
  // DRAG A TAB FROM ONE AREA TO THE OTHER — "being able to drag from tab to tab". `at` is where in
  // the destination rail it was dropped, so the gesture places it rather than merely moving it.
  if (action === "moveToPane") {
    const id = Number(payload.id);
    if (!tabs.some((t) => t.id === id)) return state();
    const pane = payload.pane === 1 ? 1 : 0;
    if (pane === 1 && !split) return applyPanes(panes.splitOff(snapshot(), id, payload.side === "bottom" ? "bottom" : "right"));
    return applyPanes(panes.moveToPane(snapshot(), id, pane, payload.at == null ? null : Number(payload.at)));
  }
  if (action === "unsplit") return applyPanes(panes.unsplit(snapshot()));

  // ---- SETS ------------------------------------------------------------------------------------
  // Same shape as the pane verbs: sets.cjs answers, main applies. Switching saves the layout he is
  // leaving and restores the one he is going to, which is what keeps a split inside the set it
  // belongs to rather than following him around the window.
  const setSnapshot = () => ({
    sets: setList, activeSet,
    tabs: tabs.map((t) => ({ id: t.id, set: t.set, pane: t.pane || 0 })),
    split, activeA: activeId, activeB: activeIdB,
  });
  const applySets = (next) => {
    const byId = new Map(tabs.map((t) => [t.id, t]));
    for (const t of next.tabs) { const live = byId.get(t.id); if (live) { live.set = t.set; live.pane = t.pane || 0; } }
    tabs.length = 0;
    for (const t of next.tabs) { const live = byId.get(t.id); if (live) tabs.push(live); }
    setList = next.sets;
    activeSet = next.activeSet;
    split = next.split;
    activeId = next.activeA;
    activeIdB = next.activeB;
    if (!refillEmptyActiveSet()) { layout(); broadcast(); }
    return state();
  };
  if (action === "newSet") return applySets(tabsets.addSet(setSnapshot(), payload?.name));
  if (action === "switchSet") return applySets(tabsets.switchTo(setSnapshot(), Number(payload.id)));
  if (action === "renameSet") return applySets(tabsets.renameSet(setSnapshot(), Number(payload.id), payload.name));
  if (action === "closeSet") return applySets(tabsets.closeSet(setSnapshot(), Number(payload.id)));
  if (action === "moveTabToSet") return applySets(tabsets.moveTabToSet(setSnapshot(), Number(payload.id), Number(payload.set)));
  if (action === "splitRatio") {
    if (split) split.ratio = Math.min(0.85, Math.max(0.15, Number(payload.ratio) || 0.5));
    layout(); broadcast();
    return state();
  }
  // DRAG MODE, AND THE REASON HE CANNOT SEE THE PAGE.
  //
  // "Any time you try to adjust it, or when you're pulling it out to make it side by side... it
  // shows an overlay... but you can't see the page. While you drag it, you can't see the page.
  // It's that same thing where you don't seem to realize the distinction between things that come
  // from the harness — covers the page, you can't see anything."
  //
  // He has the mechanism right. A WebContentsView takes OS input inside its own bounds and floats
  // above the whole chrome whatever its z-index, so drop zones over the content area can only hear
  // the pointer if every view is hidden — and hiding them is what blanks the window. The fix is not
  // to stop hiding: it is to hand the chrome a PICTURE of what was there, so the chrome owns those
  // pixels and he keeps seeing what he is aiming at.
  //
  // CAPTURED BEFORE HIDING, obviously, and that ordering is the whole trick — a view already
  // hidden has no surface left to photograph and answers with an empty image.
  if (action === "dragMode") {
    const on = payload.on === true;
    if (!on) { dragMode = false; layout(); broadcast(); return state(); }
    const shots = [];
    if (payload.shots !== false) {
      const [w, h] = win.getContentSize();
      const dockW = dockOpen ? DOCK_W : 0;
      const agentsInset = agentsOpen ? agentsW : 0;
      const box = { x: dockW, y: STRIP_H, width: w - dockW - agentsInset, height: h - STRIP_H };
      const { a, b } = paneRects(box, split);
      const shoot = async (tabId, rect) => {
        const t = tabs.find((x) => x.id === tabId);
        if (!t || !rect || t.view.webContents.isDestroyed()) return;
        try {
          const img = await t.view.webContents.capturePage();
          if (img.isEmpty()) return;
          // HALF SIZE. This is a backdrop under a drag, not a document — full-resolution data URLs
          // of a 3456px-wide window cost more to serialise over IPC than the drag is long.
          const sz = img.getSize();
          const small = img.resize({ width: Math.max(320, Math.round(sz.width / 2)) });
          shots.push({ rect, src: small.toDataURL() });
        } catch { /* a page that cannot be photographed just leaves its rectangle empty */ }
      };
      await shoot(activeId, a);
      if (split && activeIdB) await shoot(activeIdB, b);
    }
    dragMode = true;
    layout();
    broadcast();
    return { ...state(), shots };
  }
  if (action === "theme") {
    // The chrome's own toggle still sends a boolean; the settings area sends a choice. Both land
    // in the same place, so the two controls cannot disagree about what the window is in.
    themeChoice = ["dark", "light", "system"].includes(payload.choice)
      ? payload.choice
      : payload.dark !== false ? "dark" : "light";
    if (typeof payload.alsoSwitchSystem === "boolean") alsoSwitchSystem = payload.alsoSwitchSystem;
    saveAppearance();
    applyAppearance({ touchSystem: true });
    return { dark: themeDark, choice: themeChoice, alsoSwitchSystem };
  }
  if (action === "appearance") return { dark: themeDark, choice: themeChoice, alsoSwitchSystem };
  if (action === "focusChrome") { claimChromeFocus(); return state(); }
  // The chrome telling main that one of its own fields has the caret. Deliberately NOT a state
  // broadcast: it fires on every focus and blur of the address box, and a re-render per keystroke
  // boundary is a cost for something nothing on screen depends on.
  if (action === "chromeEditing") { chromeEditing = !!payload.on; return { ok: true }; }
  if (action === "zoom") { zoomActive(payload.dir === "out" ? "out" : payload.dir === "reset" ? "reset" : "in"); return state(); }
  if (action === "find") {
    const wc = activeWc();
    if (wc && payload.text) wc.findInPage(String(payload.text), { forward: payload.forward !== false, findNext: payload.findNext === true });
    return state();
  }
  if (action === "findStop") {
    const wc = activeWc();
    if (wc) wc.stopFindInPage(payload.keep ? "keepSelection" : "clearSelection");
    return state();
  }
  const tab = tabs.find((t) => t.id === (payload.id ?? activeId));
  switch (action) {
    case "state": return state();
    case "create": addTab({ ...payload, url: payload.url || homeUrl() }); break;
    case "switch": {
      // PERF PROBE (tab-switch delay): measure the main-process half — select + layout + broadcast.
      // If this is small, the felt delay is the renderer re-render or the native view's repaint on
      // show, not the swap itself. Written to userData/logs/tabswitch.log so it can be read after a
      // few switches. Remove once the delay is located and fixed.
      const t0 = process.hrtime.bigint();
      const fromView = tabs.find((t) => t.id === activeId)?.view?.webContents;
      const toTab = tabs.find((t) => t.id === payload.id);
      setActive(payload.id);
      try {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        const logp = path.join(app.getPath("userData"), "logs", "tabswitch.log");
        fs.appendFileSync(logp, `${new Date().toISOString()} switch->${payload.id} main=${ms.toFixed(1)}ms tabs=${tabs.length} kind=${toTab?.kind} url=${(toTab?.view?.webContents?.getURL()||"").slice(0,60)} hadFrom=${!!fromView}\n`);
      } catch {}
      break;
    }
    case "close": closeTab(payload.id); break;
    case "openApp": openApp(payload.appId); break;
    // + add app — writes ~/.autobot/apps.json (the same file an install lands in) and
    // rebroadcasts so the dock shows it immediately. Errors come BACK; a door that fails
    // silently is the shape we keep finding.
    case "addApp": {
      const r = registry.addApp(payload || {});
      broadcast();
      return r;
    }
    // THE APP LIFECYCLE FROM THE DOCK (his ask: "start it, stop it, restart it, reconfigure it").
    // start = open (openApp launches if needed); stop = close the tab AND kill the service if the
    // shell is the one running it; restart = stop then start; reconfigure reuses addApp, which
    // upserts by id, so the add form prefilled is the editor. appConfig hands the form that entry.
    case "stopApp": {
      const t = tabs.find((x) => x.appId === payload.id);
      if (t) closeTab(t.id);
      const r = stopApp(payload.id); // {ok} if ours; {error} if adopted/external — the UI says which
      broadcast();
      return r;
    }
    case "restartApp": {
      const t = tabs.find((x) => x.appId === payload.id);
      if (t) closeTab(t.id);
      stopApp(payload.id); // best effort — may be adopted; openApp re-adopts or relaunches
      await openApp(payload.id, { activate: true });
      broadcast();
      return state();
    }
    case "setAutoOpen": {
      const r = registry.setAutoOpen(payload.id, payload.on === true);
      broadcast();
      return r;
    }
    case "removeApp": {
      const t = tabs.find((x) => x.appId === payload.id);
      if (t) closeTab(t.id);
      const r = registry.removeApp(payload.id);
      broadcast();
      return r;
    }
    case "appMetrics": {
      // The Apps page polls this while it is open — CPU and memory per app, by the pid listening
      // on its port. Best-effort and concurrent; an app that is down comes back running:false.
      const out = {};
      await Promise.all(registry.current().map(async (a) => { out[a.id] = await appmetrics.metricsFor(a); }));
      return out;
    }
    case "appConfig": {
      const a = registry.current().find((x) => x.id === payload.id);
      if (!a) return { error: `no app "${payload.id}"` };
      // the shape the add form takes back — start rejoined to the string the field shows
      const start = Array.isArray(a.start) ? a.start.join(" ")
        : a.start && typeof a.start === "object" ? a.start.cmd || "" : "";
      return { title: a.title, url: a.url, icon: a.icon || "", health: a.health || "", start, autostart: !!a.autostart };
    }
    // ADD-APP IS POINTING (voice-engines plan §2.6): point at an address and the form OFFERS what
    // it found — the page's own title, its favicon, a conventional /health if one answers. Probed
    // from the main process (the renderer's origin cannot fetch across), best-effort with short
    // timeouts: an unreachable page offers nothing and the human types, which is the same form.
    case "probeApp": {
      const addr = String(payload?.url || "").trim();
      if (!/^https?:\/\//i.test(addr)) return { error: "an app needs an http(s) address" };
      const out = { url: addr };
      try {
        const r = await fetch(addr, { signal: AbortSignal.timeout(2500) });
        const html = await r.text();
        const t = html.match(/<title[^>]*>([^<]*)<\/title>/i);
        if (t && t[1].trim()) out.title = t[1].trim();
        const ic = html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/i)
          || html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["'][^"']*icon[^"']*["']/i);
        out.icon = new URL(ic ? ic[1] : "/favicon.ico", addr).href;
      } catch { /* unreachable offers nothing */ }
      try {
        const h = new URL("/health", addr).href;
        const r = await fetch(h, { signal: AbortSignal.timeout(1500) });
        if (r.ok) out.health = h;
      } catch { /* no conventional health — not an error */ }
      return out;
    }
    case "navigate": {
      // THE CHROME POSTS WHAT HE TYPED, main decides what that means. Two address boxes now exist
      // (one per area) and a guess copied into both is a guess that drifts — `address.cjs` is the
      // single answer, and it is tested, which the version living in the submit handler never was.
      const url = payload.url != null ? address.toUrl(payload.url) : address.toUrl(payload.text);
      if (url && tab) tab.view.webContents.loadURL(url);
      break;
    }
    case "back": history(tab?.view.webContents ?? {}).goBack?.(); break;
    case "forward": history(tab?.view.webContents ?? {}).goForward?.(); break;
    case "reload": tab?.view.webContents.reload(); break;
    case "dock": dockOpen = !!payload.open; layout(); break;
    case "agents": {
      agentsOpen = !!payload.open;
      // no invented ceiling — the clamp MUST match the renderer's or the column
      // draws under the native views ("off to the left, you can't see it at all")
      if (payload.width) {
        const maxW = (win ? win.getContentBounds().width : 4000) - 160;
        agentsW = Math.max(180, Math.min(maxW, Math.round(payload.width)));
      }
      layout(); broadcast(); break;
    }
    case "openSetup": {
      const existing = tabs.find((t) => isSetup(t.view.webContents.getURL()));
      if (existing) setActive(existing.id); else addTab({ url: SETUP_URL });
      break;
    }
    // ONE APPS PAGE, REUSED. Pressing `manage` twice must not leave two identical tabs behind —
    // the same reason openSetup looks for its own tab first.
    case "openManage": {
      const existing = tabs.find((t) => isManage(t.view.webContents.getURL()));
      if (existing) setActive(existing.id); else addTab({ url: MANAGE_URL });
      break;
    }
    // THE STELLAR PAGE — one tab, like manage. A query rides the URL; the page sends it exactly
    // once (and strips it), so focusing an existing conversation navigates rather than stacking
    // a second Stellar beside the first.
    case "openStellar": {
      const url = payload && payload.q ? `${STELLAR_URL}?q=${encodeURIComponent(payload.q)}` : STELLAR_URL;
      const existing = tabs.find((t) => isStellar(t.view.webContents.getURL()));
      if (existing) {
        if (payload && payload.q) existing.view.webContents.loadURL(url);
        setActive(existing.id);
      } else addTab({ url });
      break;
    }
    // PULL THE CHAT OUT OF THE SIDE PANEL (d-panel-redesign) — SystemView's own gesture, mirrored:
    // the chat leaves the panel and FLOATS over the page as a summon (overlay on an undeclared
    // page, in-page where the origin declared the library). The panel shows the list again; the
    // session is untouched — the float is another view of the same conversation.
    case "floatChat": {
      // NOT a summon — the chat never rides the frame machinery (his ruling: "no floating chat
      // in the frame"). It floats in its own transparent overlay window, the component unchanged.
      if (activeId == null) return { ok: false, why: "no page to float over" };
      return openFloatingChat(activeId, payload || {});
    }
    // THE ADD/EDIT FORM LIVES IN THE CHROME AND STAYS THE ONLY ONE. The apps page is a renderer
    // in a tab now, so it cannot open a form that is part of the chrome's own tree — it asks, and
    // this relays. With no id it is "add"; with one it is "reconfigure", which the form has always
    // handled as an upsert by id.
    case "openAppForm": {
      if (win && !win.isDestroyed()) win.webContents.send("autobot:app-form", { id: payload?.id || null });
      break;
    }
  }
  return state();
}
ipcMain.handle("tabs", handleTabs);

// The setup page's verbs — his "section in the browser I go to NOW": Claude login
// state (read-only — the claude CLI owns the credential), the API-key fallback,
// and add-a-project-by-folder writing the same ~/.autobot/projects.json that
// terminals and agent sessions resolve cwd from.
const AUTOBOT_DIR = path.join(os.homedir(), ".autobot");
const PROJECTS_FILE = path.join(AUTOBOT_DIR, "projects.json");
const AUTH_FILE = path.join(AUTOBOT_DIR, "agent-auth.json");
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; } };

// ---- ADOPTING A BROWSER PROFILE (his: "check to see if there's a chrome profile and we can mimic
// the chrome profile so I don't have to keep switching back from chrome") -----------------------
//
// TWO DOORS, AND THE SPLIT IS THE WHOLE DESIGN. `detect` reads files and asks the Keychain for
// metadata only, so the dock can say a profile is there with NO permission panel — it runs on
// every chrome render and must stay silent. `adopt` is the one that unlocks the cookie key, which
// raises the macOS panel, so it is reachable only from a press he made in the settings area.
// STELLAR'S TWO VERBS (the Stellar-mode plan). `frame` mints a summon-transport frame for the
// Stellar agent's chat — the page hosts the SAME kind of cross-origin frame a summoned overlay
// gets, so the conversation never touches the page document. `ask` opens (or joins — open()
// dedupes by key) the Stellar session and sends the text in; the frame's chat shows it live, or
// in the backlog if the frame mounts after.
ipcMain.handle("stellar:frame", () => {
  try {
    if (!summonTransport) return null;
    return summonTransport.mint({
      tag: "sv-agent-chat",
      // NOT `embedded` — his correction, same as the summon menu's: embedded is "a stuck little
      // box in one corner", the unfinished flatten, never to be mounted. The chat is the HOVERING
      // agent, floating in a frame that fills the page's column (`fill`), opened to its panel —
      // and the panel itself wears the new-tab sky (backdrop="stellar": the words land on the
      // stars, the browser-level agent's own dress).
      // seeded near the top so the opened panel lands ON screen — unseeded, the bot defaults to a
      // bottom corner and the conversation opens past the viewport edge (measured by the shot probe)
      attrs: { agent: "stellar", open: true, backdrop: "stellar", x: 90, y: 110 },
      fill: true,
    });
  } catch {
    return null;
  }
});
ipcMain.handle("stellar:ask", async (_e, payload) => {
  const text = payload && String(payload.text || "").trim();
  if (!text) return { ok: false, why: "nothing to ask" };
  try {
    const s = await sessions.open({ agentId: "stellar", projectCode: "stellar", sessionId: "agent" });
    sessions.send(s.key, text);
    return { ok: true, key: s.key };
  } catch (e) {
    return { ok: false, why: String((e && e.message) || e) };
  }
});

const chromeProfile = require("./apps/chromeProfile.cjs");
ipcMain.handle("profile:detect", () => {
  try { return chromeProfile.detect(); } catch (e) { return { ok: false, why: String(e.message || e), browsers: [] }; }
});
ipcMain.handle("profile:adopt", async (_e, payload) => {
  try {
    return await chromeProfile.adopt({
      browserId: payload?.browserId || "chrome",
      profileDir: payload?.profileDir || "Default",
      // THE SHELL'S OWN JAR, which every tab shares — a plain web tab is created with no
      // partition, so `defaultSession` is the thing that makes the next page load logged in.
      session: session.defaultSession,
      bookmarksTo: path.join(os.homedir(), ".autobot", "bookmarks.json"),
    });
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});

ipcMain.handle("setup:auth-status", () => {
  const claude = readJson(path.join(os.homedir(), ".claude.json"), {});
  const auth = readJson(AUTH_FILE, {});
  return {
    signedIn: !!claude.oauthAccount,
    email: claude.oauthAccount?.emailAddress || null,
    hasApiKey: !!auth.ANTHROPIC_API_KEY,
  };
});
ipcMain.handle("setup:save-key", (_e, key) => {
  const auth = readJson(AUTH_FILE, {});
  if (key) auth.ANTHROPIC_API_KEY = key; else delete auth.ANTHROPIC_API_KEY;
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth, null, 2));
  return true;
});
ipcMain.handle("setup:projects", () => readJson(PROJECTS_FILE, {}));
ipcMain.handle("setup:pick-folder", async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("setup:add-project", (_e, code, dir) => {
  const map = readJson(PROJECTS_FILE, {});
  // same rule as the IDE picker: a code means one folder, refuse a silent re-point
  if (map[code] && path.resolve(map[code]) !== path.resolve(dir))
    return { error: `"${code}" already means ${map[code]}` };
  map[code] = dir;
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(map, null, 2));
  return map;
});
ipcMain.handle("setup:remove-project", (_e, code) => {
  const map = readJson(PROJECTS_FILE, {});
  delete map[code];
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(map, null, 2));
  return map;
});

// THE BROWSER PRESENTS ITSELF AS A BROWSER — set BEFORE any window exists, because
// `userAgentFallback` is read when each WebContents is created and a late change reaches nothing
// already open. Measured 2026-12-04: a DigitalOcean session adopted out of Chrome 158 imported
// correctly, survived a restart, and he was made to sign in again anyway — a valid session
// arriving from a browser the site has never seen is a re-auth trigger, and Electron's default
// agent announces both itself and this app. See electron/user-agent.cjs for what comes out.
try {
  const { chromeLikeUA, installedChromeVersion } = require("./user-agent.cjs");
  app.userAgentFallback = chromeLikeUA(app.userAgentFallback, installedChromeVersion());
} catch { /* a wrong user agent is cosmetic; failing to boot over it is not */ }

// WHILE ON "system" THE OS CAN CHANGE UNDER US — a schedule, a shortcut, another app. Chromium
// re-answers `prefers-color-scheme` by itself; our own pages have to be told.
try {
  nativeTheme.on("updated", () => { if (themeChoice === "system") applyAppearance(); });
} catch {}

app.whenReady().then(async () => {
  loadAppearance();
  applyAppearance();

  // BOOT TIMELINE (diagnostic, 2026-11-30) — where the seconds go on a cold start, written to
  // ~/.autobot/boot-timeline.json, OVERWRITTEN each boot so it never grows. Added to catch a
  // reported "slow, janky-in-spurts" restart that measurement had already ruled OFF the doc-registry
  // sweep (103ms), the embedder (~200ms cold) and the origin gate (microseconds). This records the
  // real main-process phases plus the chrome's first paint, so the next restart localizes the burn
  // itself — whole-shell (these marks grow) vs page content (they stay small, the tab/hub is it).
  // Harmless and removable: a Date.now() per phase and one small JSON write in a try/catch.
  const _bootT0 = Date.now();
  const _bootMarks = [];
  const _bootMark = (label) => _bootMarks.push({ at: Date.now() - _bootT0, phase: label });
  const _bootWrite = () => {
    try {
      require("fs").writeFileSync(
        require("path").join(require("os").homedir(), ".autobot", "boot-timeline.json"),
        JSON.stringify({ startedAt: new Date(_bootT0).toISOString(), marks: _bootMarks }, null, 2),
      );
    } catch {}
  };

  // THE SHELL WATCHES ITS OWN BURNING (perf.cjs) — a process pinned hot for ~45s becomes a
  // `perf.hot` ambient event, so "the machine feels slow" has a detector instead of a victim.
  require("./agents/perf.cjs").start({ app, sessions });
  _bootMark("perf-watcher-started");

  // BOOT DIAGNOSTICS (bootdiag.cjs) — the fine-grained recorder perf.cjs is too coarse to be. The
  // reported fault is a transient "spurt" of the loading/progress cursor at restart; perf samples
  // every 15s and the boot timeline stops at did-finish-load, so nothing captured it. This records
  // cursor-changed, per-page load/navigation churn, and per-second CPU for the first 2 minutes to
  // ~/.autobot/logs/boot-diag-<epoch>.jsonl, so the NEXT restart leaves evidence to read. Wired here,
  // before the window exists, so web-contents-created fires for the chrome and every tab/app view.
  require("./agents/bootdiag.cjs").start({ app, t0: _bootT0 });
  _bootMark("boot-diag-started");

  win = new BrowserWindow({
    width: 1360,
    height: 860,
    show: process.env.AUTOBOT_SHELL_SHOW !== "0",
    title: "autobot",
    titleBarStyle: "hiddenInset",
    // THE WINDOW BANDS MUST ACTUALLY BE THERE (his report, 2026-09-09: the 74px corner is
    // reserved and EMPTY — no red/yellow/green). hiddenInset alone should draw them, and
    // nothing here suppressed them, so the position is made EXPLICIT rather than left to a
    // default that something in the window state can move out of view. y:14 centres them in
    // the 44px strip; x:20 is macOS's own inset.
    trafficLightPosition: { x: 20, y: 14 },
    backgroundColor: "#0b0e13",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: false },
  });

  // ...and assert it after creation too. setWindowButtonVisibility is the only API that can
  // force them back if some window state (Split View, Stage Manager) hid them; calling it
  // with true is a no-op when they were already visible, so it costs nothing to be sure.
  try { win.setWindowButtonVisibility(true); } catch {}
  _bootMark("chrome-window-created");
  // RFC-083 — the summoner needs the window to park its overlay view in, so it is built here
  // rather than at module scope. It reads the registry LIVE (same source and same origin check as
  // the `app:grants` resolver) so there is one answer to "is this page entitled", not two.
  catalogue.start(); // read the library's manifest once, and again whenever it is reinstalled
  // RFC-083 §2 — the summon transport: a local origin on its own ephemeral port, which is what
  // makes a summoned frame cross-origin to its host BY CONSTRUCTION rather than by anyone checking.
  summonTransport = require("./summonServer.cjs")({
    onEvent: (token, type, detail) => { try { summoner && summoner.onFrameEvent(token, type, detail); } catch {} },
    // THE SUBSTRATE, PASSED IN RATHER THAN REACHED FOR. The transport decides who may touch what —
    // a summoned frame only ever sees the ONE agent its token was minted for, and the agent is not
    // a parameter it can change. Injecting it is also what makes that provable without a live
    // session: the test drives the same surface against a fake one.
    agent: {
      list: () => sessions.list(),
      open: (opts) => sessions.open({ ...opts, cwd: resolveSummonCwd(opts.projectCode) }),
      history: (key) => sessions.history(key),
      send: (key, text, images) => sessions.send(key, text, images),
      interrupt: (key) => sessions.interrupt(key),
      answerPermission: (key, id, allow, message) => sessions.answerPermission(key, id, allow, message),
      subscribe: (key, cb) => sessions.subscribe(key, cb),
      // THE RUNS DOOR, same verbs the chrome and app bridges serve — the chat's band reads runs off
      // its transport, and a summoned/Stellar chat without these wears a permanent amber "runs
      // aren't available on this bridge". Read-only pair; the mutating verbs stay off this bridge
      // on purpose (a summoned frame deletes nothing).
      stripRuns: (key) => sessions.stripRuns(key),
      laneRuns: (key) => sessions.laneRuns(key),
    },
    // VOICE IN EVERY SUMMONED CHAT — the frame records, the shell transcribes: the same
    // transcriber the chrome's dictation door uses, handed in so the transport stays testable
    // against a fake.
    dictation: (bytes, mimeType, opts) => require("./apps/dictation.cjs").transcribe(bytes, mimeType, opts ?? {}),
    // …and speaks: the harness voice (kokoro child), samples over the wire, playback in the frame.
    voice: require("./apps/voice.cjs"),
  });
  summonTransport.start().then((p) => console.log(`[summon] transport on 127.0.0.1:${p}`)).catch(() => {});

  summoner = require("./summon.cjs")({
    win,
    registryCurrent: () => registry.current(),
    bounds: () => activeRect(),
    server: summonTransport,
    // THE OVERLAY HOST (d-overlay): a shell-owned view above the page, never injected into it. The
    // factory lives here because WebContentsView only exists in a shell — the summoner's whole
    // teardown contract stays testable in plain node against a recorder with this same surface.
    makeOverlay: (url) => {
      const view = new WebContentsView({ webPreferences: { sandbox: true } });
      try { view.setBackgroundColor("#00000000"); } catch {}
      win.contentView.addChildView(view);
      view.webContents.loadURL(url);
      return {
        setBounds: (b) => view.setBounds(b),
        setVisible: (v) => { try { view.setVisible(v); } catch {} },
        raise: () => { try { win.contentView.addChildView(view); } catch {} },
        onFocus: (cb) => { try { view.webContents.on("focus", cb); } catch {} },
        destroy: () => {
          try { win.contentView.removeChildView(view); } catch {}
          try { view.webContents.close(); } catch {}
        },
      };
    },
  });
  // The chrome's own first paint — the gap from here back to boot start is the main-process cost
  // the user feels as a dead shell; a tab's content load is a SEPARATE, later thing.
  win.webContents.on("did-finish-load", () => { _bootMark("chrome-did-finish-load"); _bootWrite(); });
  // THE CHROME CAN DIE TOO, and that is the worse black screen: the tab strip and every control go
  // with it. Same reason codes, flagged `chrome: true` so a hook can tell the shell's own frame
  // from a page inside it.
  for (const [ev, fixed] of [["render-process-gone", null], ["unresponsive", "unresponsive"], ["responsive", "responsive"]]) {
    win.webContents.on(ev, (_e, details = {}) => {
      try {
        sessions.emitAmbient({
          kind: "page.crashed",
          reason: String(fixed || details.reason || "unknown"),
          exitCode: details.exitCode,
          url: "chrome",
          title: "autobot chrome",
          tabId: null,
          chrome: true,
          summary: `THE SHELL CHROME — renderer ${fixed || details.reason}`,
        });
      } catch {}
    });
  }
  wireFindZoomKeys(win.webContents);
  // the reserve follows the bands, so the chrome has to hear about the transition
  for (const ev of ["enter-full-screen", "leave-full-screen"]) win.on(ev, broadcast);

  // AND THE BANDS HAVE TO BE RE-ASSERTED, NOT JUST SET ONCE (his report again, 2026-09-12:
  // still an empty 74px corner after the explicit position above). Probed the live chrome —
  // the strip holds the reserve correctly, so this is native, not CSS. With a custom
  // trafficLightPosition macOS drops the buttons out of view across a zoom/fullscreen
  // transition, and the one-shot call at creation is long gone by then. Re-assert on every
  // transition. Skip it IN fullscreen, where macOS hides them deliberately.
  const assertBands = () => {
    if (!win || win.isDestroyed() || win.isFullScreen()) return;
    try { win.setWindowButtonVisibility(true); } catch {}
  };
  for (const ev of ["leave-full-screen", "maximize", "unmaximize", "restore", "show", "focus"]) {
    win.on(ev, assertBands);
  }

  // Smoke mode: one plain page, no chrome, tabs, or hub — keeps the action-lane
  // smoke deterministic about which target it drives.
  if (process.env.AUTOBOT_SMOKE === "1") {
    win.loadURL(process.env.AUTOBOT_START_URL || `file://${path.join(__dirname, "index.html")}`);
    return;
  }

  const uiDist = path.join(__dirname, "ui/dist/index.html");
  if (process.env.AUTOBOT_UI_URL) {
    win.loadURL(process.env.AUTOBOT_UI_URL); // vite dev server
    // THE HEADER THAT NEVER CAME BACK (his report): dev.js starts vite and this shell in the
    // same breath, so this loadURL can fire before vite answers — the chrome stays a blank
    // page forever while the native tab views paint normally ("just showing SystemView").
    // A failed MAIN-frame load of the chrome URL retries until vite is up. -3 (ERR_ABORTED)
    // is a superseded navigation, not a failure — retrying it would fight real reloads.
    win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      if (!url || !url.startsWith(process.env.AUTOBOT_UI_URL)) return;
      setTimeout(() => {
        if (win && !win.isDestroyed()) win.loadURL(process.env.AUTOBOT_UI_URL);
      }, 700);
    });
  }
  else if (fs.existsSync(uiDist)) win.loadFile(uiDist);
  else win.loadFile(path.join(__dirname, "index.html")); // pre-build placeholder
  _bootMark("chrome-load-called");

  win.on("resize", layout);

  // Voice in local apps: grant mic/media to pages, and ask macOS for the mic
  // up front so SystemView's push-to-talk works inside the shell.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(["media", "audioCapture", "clipboard-read", "notifications", "fullscreen"].includes(permission));
  });
  if (process.platform === "darwin") systemPreferences.askForMediaAccess("microphone").catch(() => {});

  // THE EDIT MENU, AIMED. "Copy doesn't work on any website" — because every page lives in a
  // WebContentsView over the chrome, and the default menu's `copy` ROLE cannot say which of the
  // window's two contents it means. These items say.
  installEditMenu();

  termHost.register();
  // WHICH APPLICATION IS USING THIS AGENT — his correction, 2026-08-25: "we're
  // talking about how it's used in the autobot browser, like what application is
  // using it?" That is NOT the cwd (where it runs from); it is the surface that
  // opened it. Only main knows that, because only main owns the tabs — so the
  // agent host is handed a resolver rather than guessing.
  agentHost.register((wc) => {
    if (!wc) return null;
    const t = tabs.find((x) => x.view?.webContents === wc || x.view?.webContents?.id === wc.id);
    if (t) return { id: t.appId || `tab:${t.id}`, title: t.kind === "app" ? t.title : (t.view?.webContents?.getTitle?.() || "web"), kind: t.kind };
    // the shell's own chrome is a real consumer too — the agents panel
    if (win && !win.isDestroyed() && win.webContents === wc) return { id: "autobot", title: "autobot", kind: "shell" };
    return null;
  }); // Claude sessions via the Agent SDK, on the user's login (RFC-002)
  require("./apps/files-host.cjs").register(() => win); // projects/files/auth for /ide (RFC-047 seam)
  require("./apps/dictation.cjs").register();
  require("./apps/vectors-host.cjs").register(); // RFC-055 — local semantic retrieval, a harness capability
  require("./apps/voice-host.cjs").register(); // speech OUT, the mirror of dictation — a harness capability
  require("./apps/context-host.cjs").register(); // RFC-055 — the context management surface (his curate verbs)
  // G-45 — EVERY REGISTERED PROJECT'S DOCUMENTS BECOME SEARCHABLE, AUTOMATICALLY. Registration is
  // already automatic (leaf → watcher → row → count); the doc-registry corpus was the one step that
  // waited for an agent to notice it was missing, and the symptom — an empty search — is invisible.
  // Swept once at boot, AFTER the embedder host (vectors-host, above) is up. Fire-and-forget: the
  // embedder is out of process and a dead one must never block the shell; idempotent and hash-cheap
  // after the first build, so running it every boot keeps all projects current for free.
  require("./agents/docs.cjs")
    .ensureRegistryCorpora({ as: "system" })
    .then((r) => {
      const touched = r.filter((x) => x.ok && (x.indexed || x.changed)).length;
      const failed = r.filter((x) => !x.ok).length;
      console.log(`[docs] registry corpora: ${r.length} projects${touched ? `, ${touched} (re)indexed` : " current"}${failed ? `, ${failed} unrootable` : ""}`);
      _bootMark(`doc-registry-sweep-done (${touched} reindexed)`);
      _bootWrite();
    })
    .catch((e) => console.warn("[docs] ensureRegistryCorpora failed:", (e && e.message) || e));
  // RFC-005 §7.1 — the watch loop. Only tabs that have a watch are read, and only a value that
  // actually MOVED is announced. It takes `tabs` as a getter rather than the array, so the module
  // never holds a reference to shell state it does not own.
  pageEvents.watchTabs(() => tabs, sessions.emitAmbient);
  require("./apps/jobs-host.cjs").register(); // RFC-005 §10 — the job API an app reads jobs through
  supervisor.boot(); // hosted agent sessions from ~/.autobot/hosted.json (none by default)
  _bootMark("hosts-registered");

  // THE SHELL AS A SERVICE — in THIS process, because that is the whole point: a separate node has
  // no webContents, which is why `systemview/service.js` (ping/echo/info) could never answer a
  // question about the window. Read-only doors onto the live page, served as SystemLynx methods AND
  // as MCP tools from the same modules — so a claim about what the window renders can finally carry
  // a living spec instead of being defended one altitude down in jsdom.
  //
  // Boots AFTER the registrations above and does not block any of them: if the hub or systemlynx is
  // absent it says so once and the shell carries on. A door that will not open beats a shell that
  // will not start.
  // RFC-084 slice 7 — the ONE write the shell service carries: stage the automation pane.
  // Opens the target as a real tab and puts it in pane 1 through the same verb the chrome's
  // drag calls — moveToPane splits off when the screen is not split, and lands the tab in the
  // existing second area when it is. His pane stays pane 0 either way.
  const openAutomationPane = async ({ url }) => {
    if (!url) throw new Error("openAutomationPane: { url } is required");
    // REUSE a staged tab already on this url — repeated staging minted duplicates, and the
    // engine then drove one tab while the user watched another (measured 2026-12-05, three
    // identical HN tabs).
    let tab = tabs.find(
      (t) =>
        (t.pane || 0) === 1 &&
        t.view?.webContents &&
        !t.view.webContents.isDestroyed() &&
        (t.view.webContents.getURL() || "").startsWith(url)
    );
    if (!tab) {
      tab = addTab({ url, activate: false });
      await handleTabs(null, "moveToPane", { id: tab.id, pane: 1, side: "right" });
    }
    // SHOW it in its pane — the whole point of staging is that he watches it. Pane-local
    // activation only: activeIdB moves, focus does not (focusTabView here would yank him
    // out of pane 0 mid-keystroke).
    if (state().split && activeIdB !== tab.id) {
      activeIdB = tab.id;
      layout();
      broadcast();
    }
    const st = state();
    return {
      tabId: tab.id,
      url,
      split: !!st.split,
      pane: tab.pane || 0,
      cdp: `http://127.0.0.1:${CDP_PORT}`,
    };
  };

  // THE CONSOLE HOST (RFC-105) — hidden page contexts agent scripts evaluate into. The factory
  // lives here for the makeOverlay reason: WebContentsView only exists in a shell, so the host's
  // own logic (queue, fresh, timeout, the cap) stays testable in plain node against a fake.
  // NEVER addChildView: the view is not in his tab strip, never visible, and is not a page he has
  // open — c-never-his-window is this absence, not a flag.
  //
  // THE CONSOLE'S COOKIES ARE THE SHELL'S JAR, NOT CHROMIUM'S (c-a-session-sticks, measured
  // 2026-12-30): a service's `SameSite=Lax` session cookie is REFUSED STORAGE when it arrives in a
  // cross-site context, and localhost→127.0.0.1 is cross-site (hosts differ; ports never counted) —
  // so a console sign-in could never stick, while the same pair through curl's jar succeeded.
  // webSecurity:false disables CORS, not SameSite. So console traffic gets curl's semantics, scoped
  // HARD: the two webRequest hooks below act ONLY on requests whose webContentsId is a console
  // view — his windows' requests pass through untouched — and Set-Cookie is STRIPPED from console
  // responses into a per-context jar, so nothing a console script signs into ever lands in the
  // partition his windows share. Browser-attached same-site cookies still ride beside the jar's.
  // (These are the default session's ONLY webRequest listeners — Electron allows one per event per
  // session, so a future listener must merge into these, not register beside them.)
  const consoleJar = require("./agents/consoleCookies.cjs")();
  const consoleViewIds = new Map(); // webContents.id → appId, for webRequest details
  {
    const ses = session.defaultSession;
    const findSetCookie = (headers) => {
      for (const k of Object.keys(headers || {})) if (k.toLowerCase() === "set-cookie") return { key: k, lines: [].concat(headers[k]) };
      return null;
    };
    ses.webRequest.onBeforeSendHeaders((details, cb) => {
      const appId = consoleViewIds.get(details.webContentsId);
      if (!appId) return cb({});
      const mine = consoleJar.cookiesFor(appId, details.url);
      if (!mine) return cb({});
      const headers = { ...details.requestHeaders };
      const existingKey = Object.keys(headers).find((k) => k.toLowerCase() === "cookie");
      if (existingKey) headers[existingKey] = `${headers[existingKey]}; ${mine}`;
      else headers.Cookie = mine;
      cb({ requestHeaders: headers });
    });
    ses.webRequest.onHeadersReceived((details, cb) => {
      const appId = consoleViewIds.get(details.webContentsId);
      if (!appId) return cb({});
      const sc = findSetCookie(details.responseHeaders);
      if (!sc) return cb({});
      consoleJar.store(appId, details.url, sc.lines);
      const headers = { ...details.responseHeaders };
      delete headers[sc.key];
      cb({ responseHeaders: headers });
    });
  }
  const consoleHost = require("./agents/console.cjs")({
    apps: () => registry.current(),
    makeContext: (app) => {
      // svPreload rides the context so the ORIGIN'S OWN grants apply — the systemlynx injection
      // included — resolved through app:grants via consoleViews, by the same origin check a tab
      // gets. The default (systemview) context loads the hub's console page; another registered
      // app's context loads that app's own URL, its cookies and session riding the shared
      // partition (slice 4's ground).
      // webSecurity OFF in this hidden context ONLY (RFC-105, decided in execution): stock
      // SystemLynx services answer `Access-Control-Allow-Origin: *` with no credentials header, and
      // a browser refuses credentialed CORS against that — so a console whose whole point is
      // sessions that stick could never call a cross-origin service with cookies riding. The agent
      // already reaches every localhost service from bash; this widens nothing, and it never
      // touches a page he is using.
      const view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, "apps/svPreload.cjs"), sandbox: false, webSecurity: false } });
      consoleViews.set(view.webContents, app.id);
      consoleViewIds.set(view.webContents.id, app.id);
      try { view.webContents.setBackgroundThrottling(false); } catch {}
      const base = String(app.url || "").replace(/\/+$/, "");
      const url = app.id === "systemview" ? `${base}/console.html` : base;
      const ready = (async () => {
        await view.webContents.loadURL(url);
        const wc = view.webContents;
        // THE RUNTIME REACHES EVERY ORIGIN (RFC-105 slice 4). console.html loads it with a script
        // tag; any other registered app's context gets the SAME file evaluated in by the shell —
        // and a grantless app gets the client bundle first, the very injection svPreload performs
        // for granted ones, here a shell decision about a shell-owned view. Both halves are
        // idempotent guards: injection for granted apps lands a beat after page scripts, so poll
        // briefly before concluding the grant is absent.
        const hasLynx = await wc.executeJavaScript(
          `new Promise((res) => { const t0 = Date.now(); (function poll() { if (window.systemlynx) return res(true); if (Date.now() - t0 > 1500) return res(false); setTimeout(poll, 100); })(); })`,
          true,
        ).catch(() => false);
        if (!hasLynx) {
          const bundle = fs.readFileSync(path.join(__dirname, "apps/systemlynx.browser.js"), "utf8");
          await wc.executeJavaScript(bundle, true).catch(() => {});
        }
        const hasUse = await wc.executeJavaScript("!!window.use", true).catch(() => false);
        if (!hasUse) {
          const hubApp = registry.current().find((a) => a.id === "systemview");
          const hubBase = String((hubApp && hubApp.url) || "http://localhost:3000").replace(/\/+$/, "");
          // The hub is not this page's origin out here — say where it lives before the runtime reads it.
          await wc.executeJavaScript(`window.__SV_HUB = ${JSON.stringify(hubBase)}; true`, true).catch(() => {});
          const runtime = await (await fetch(`${hubBase}/console-runtime.js`)).text();
          await wc.executeJavaScript(runtime, true);
        }
      })();
      return {
        ready,
        evaluate: (code) => view.webContents.executeJavaScript(code, true),
        destroy: () => {
          consoleViews.delete(view.webContents);
          consoleViewIds.delete(view.webContents.id);
          // fresh:true and a timeout both promise a discarded WORLD — the jar is part of it.
          consoleJar.clear(app.id);
          try { view.webContents.close(); } catch {}
        },
      };
    },
  });

  require("./agents/shellService.cjs")({
    tabsNow: () => state().tabs,
    webContentsFor: (appId) => {
      const t = tabs.find((x) => x.appId === appId);
      return t && t.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
    },
    openAutomationPane,
    consoleRun: (args) => consoleHost.run(args),
  });

  // HIS TABS COME BACK — "if I refresh the app, the tabs should be remembered." Sets, splits and
  // which page each area was showing, as he left them. With nothing saved (a fresh profile, a
  // smoke, an explicit start url) this falls through to the landing page, which was always the
  // behaviour: his call, "for now, I need to be in this space". Apps that adopt or autostart load
  // in the BACKGROUND; the front tab keeps the front until he goes somewhere.
  const restored = !process.env.AUTOBOT_START_URL && !process.env.AUTOBOT_SMOKE && restoreTabs();
  if (restored) { layout(); broadcast(); }
  else addTab({ url: process.env.AUTOBOT_START_URL || homeUrl() });
  for (const a of APPS) {
    if (a.autostart) openApp(a.id, { activate: false });
    // ADOPT a service that is already up — UNLESS the user turned auto-open off (adopt:false). This
    // is the door his VoiceStudio came through: its backend outlived a shell restart, the shell
    // found it up and opened it, and autostart being off did nothing because adopt is the other way.
    else if (a.adopt !== false) isUp(a.health ?? a.url).then((up) => { if (up) openApp(a.id, { activate: false }); else broadcast(); });
    else broadcast();
  }
  _bootMark("tabs-and-apps-opened");
  _bootWrite();

  // End-to-end terminal-lane smoke: prove the preload bridge inside the REAL app tab.
  if (process.env.AUTOBOT_TERMSMOKE === "1") {
    const check = async () => {
      const t = tabs.find((x) => x.appId === "systemview");
      if (!t) { console.log("TERMSMOKE: no systemview tab (hub down?)"); app.exit(2); return; }
      await new Promise((r) => setTimeout(r, 4000)); // let the page settle
      try {
        const result = await t.view.webContents.executeJavaScript(`(async () => {
          if (!window.systemview?.terminal) return { bridge: false };
          const tr = await window.systemview.terminal.open({ projectCode: "autobot", sessionId: "e2e", cwd: "${process.cwd()}" });
          let got = "";
          tr.onData((c) => (got += c));
          tr.write("echo E2E-$((6*7))" + String.fromCharCode(13));
          await new Promise((r) => setTimeout(r, 2000));
          const hist = await tr.history();
          await tr.kill();
          return { bridge: true, stream: got.includes("E2E-42"), history: hist.includes("E2E-42") };
        })()`);
        console.log("TERMSMOKE:", JSON.stringify(result));
        app.exit(result.bridge && result.stream && result.history ? 0 : 1);
      } catch (e) {
        console.log("TERMSMOKE error:", e.message);
        app.exit(1);
      }
    };
    setTimeout(check, 8000);
  }

  // End-to-end agent-lane smoke: a real Claude session through the preload bridge,
  // riding the user's login. Proves the event vocabulary arrives in a page.
  if (process.env.AUTOBOT_AGENTSMOKE === "1") {
    const check = async () => {
      const t = tabs.find((x) => x.appId === "systemview");
      if (!t) { console.log("AGENTSMOKE: no systemview tab (hub down?)"); app.exit(2); return; }
      await new Promise((r) => setTimeout(r, 4000));
      try {
        const result = await t.view.webContents.executeJavaScript(`(async () => {
          if (!window.systemview?.agent) return { bridge: false };
          const tr = await window.systemview.agent.open({ projectCode: "autobot", sessionId: "e2e" });
          const kinds = {};
          let text = "";
          tr.onEvent((ev) => { kinds[ev.kind] = (kinds[ev.kind] || 0) + 1; if (ev.kind === "assistant.text" && ev.done) text += ev.text; });
          tr.send("Reply with exactly: HARNESS-OK");
          for (let i = 0; i < 60 && !kinds.usage; i++) await new Promise((r) => setTimeout(r, 1000));
          const enveloped = (await tr.history()).every((ev) => ev.sessionId && ev.projectCode && ev.worktree);
          await tr.kill();
          return { bridge: true, ok: text.includes("HARNESS-OK"), enveloped, kinds };
        })()`);
        console.log("AGENTSMOKE:", JSON.stringify(result));
        app.exit(result.bridge && result.ok ? 0 : 1);
      } catch (e) {
        console.log("AGENTSMOKE error:", e.message);
        app.exit(1);
      }
    };
    setTimeout(check, 8000);
  }

  // THE CAPABILITY GATE, AS ASSERTIONS (RFC-004 §4's checks 1 and 2). The gate's two hard parts
  // are things you cannot verify by reading: whether sendSync resolves through event.sender for a
  // WebContentsView at preload time, and whether the grant actually dies when the view navigates
  // off-origin. Both are proved here against a real shell.
  //
  // The origin case uses 127.0.0.1 against localhost DELIBERATELY: same server, same content,
  // different origin. If the check ever degrades to a host/port/substring comparison, this is the
  // case that catches it — and it needs nothing running that the app does not already need.
  if (process.env.AUTOBOT_CAPSMOKE === "1") {
    const run = async () => {
      const results = {};
      const before = (() => { try { return fs.readFileSync(registry.USER_APPS, "utf8"); } catch { return null; } })();
      try {
        const sv = tabs.find((x) => x.appId === "systemview");
        if (!sv) { console.log("CAPSMOKE: no systemview tab (hub down?)"); app.exit(2); return; }
        await new Promise((r) => setTimeout(r, 3000));

        const keys = (t) => t.view.webContents.executeJavaScript(
          `(() => { const b = window.systemview; return { present: !!b, ns: b ? Object.keys(b).sort() : [],
             files: b && b.files ? Object.keys(b.files).sort() : null }; })()`);

        // SystemView declares every capability it uses, so the full surface must survive the gate.
        results.systemview = await keys(sv);

        // A NARROW APP. Same origin as SystemView so nothing extra has to be served; a different
        // appId, so it gets its own grant.
        registry.addApp({ title: "Capsmoke", url: "http://localhost:3000", capabilities: ["files:read"] });
        const narrow = addTab({ url: "http://localhost:3000", kind: "app", appId: "capsmoke", activate: false });
        await new Promise((r) => setTimeout(r, 3000));
        results.narrow = await keys(narrow);

        // OFF-ORIGIN: the same page, reached by an origin the app did not declare.
        await narrow.view.webContents.loadURL("http://127.0.0.1:3000");
        await new Promise((r) => setTimeout(r, 2500));
        results.offOrigin = await keys(narrow);

        // `theme` IS NOT A GRANT, so it is excluded from every count below. It is the environment
        // an app is displayed in, not an action it may take — an app that had to ask permission to
        // match its own window would look foreign by default. The earlier version of this check
        // asserted `offOrigin.ns.length === 0` and went red the moment theme shipped; "everything
        // is gone off-origin" was the wrong claim, and someone would have built on it.
        const grants = (ns) => (ns || []).filter((n) => n !== "theme");

        const ok =
          results.systemview.present && grants(results.systemview.ns).includes("agent") &&
          results.narrow.present &&
          results.narrow.files && results.narrow.files.includes("readFile") &&
          !results.narrow.files.includes("writeFile") &&
          grants(results.narrow.ns).join() === "files" &&
          // THE RULE: off-origin drops every GRANT. Theme survives, and must — a component that
          // travels needs one handed to it or it looks foreign (RFC-004 §3.3's named cost).
          grants(results.offOrigin.ns).length === 0 &&
          results.offOrigin.ns.includes("theme");

        console.log("CAPSMOKE:", JSON.stringify(results, null, 2));
        console.log("CAPSMOKE:", ok ? "PASS" : "FAIL");
        app.exit(ok ? 0 : 1);
      } catch (e) {
        console.log("CAPSMOKE error:", e.message);
        app.exit(1);
      } finally {
        // Never leave a test entry in his apps.json.
        try { if (before === null) fs.unlinkSync(registry.USER_APPS); else fs.writeFileSync(registry.USER_APPS, before); } catch {}
      }
    };
    setTimeout(run, 6000);
  }

  if (process.env.AUTOBOT_SPLITSMOKE === "1") {
    const run = async () => {
      try {
        const a = addTab({ url: "http://localhost:3200", kind: "app", appId: "blink", activate: true });
        const b = addTab({ url: "http://localhost:3300", kind: "app", appId: "workforce", activate: false });
        await new Promise((r) => setTimeout(r, 2500));
        // THE SAME VERBS THE CHROME CALLS, not the state they happen to write — a smoke that
        // assigns `split` directly proves the layout maths and nothing about whether the gesture
        // reaches it.
        setActive(a.id);
        await handleTabs(null, "split", { id: b.id, side: "right" });
        await new Promise((r) => setTimeout(r, 400));
        const av = a.view.getBounds(), bv = b.view.getBounds();
        const out = {
          bothVisible: a.view.getVisible() && b.view.getVisible(),
          sideBySide: av.x < bv.x && Math.abs(av.y - bv.y) < 2,
          gutter: bv.x - (av.x + av.width),
          // TWO AREAS, each showing its own tab — and the tab list says which rail draws which.
          stateCarries: !!state().split && state().activeIdB === b.id,
          panesSplit: state().tabs.filter((t) => t.pane === 1).map((t) => t.id).join() === String(b.id)
                   && state().tabs.filter((t) => t.pane === 0).map((t) => t.id).join() === String(a.id),
        };
        await handleTabs(null, "splitRatio", { ratio: 0.25 });
        const av2 = a.view.getBounds();
        out.ratioMoves = av2.width < av.width;
        // FOLDING BACK KEEPS BOTH TABS — the old model dropped the second one's slot entirely, so
        // "all one set" meant losing a tab. Both must survive, in one rail.
        await handleTabs(null, "unsplit", {});
        out.unsplitHides = a.view.getVisible() && !b.view.getVisible();
        out.unsplitKeepsBoth = state().tabs.length === 2 && state().tabs.every((t) => t.pane === 0);
        const ok = out.bothVisible && out.sideBySide && out.gutter === 6 && out.stateCarries &&
                   out.panesSplit && out.ratioMoves && out.unsplitHides && out.unsplitKeepsBoth;
        console.log("SPLITSMOKE:", JSON.stringify(out));
        console.log("SPLITSMOKE:", ok ? "PASS" : "FAIL");
        app.exit(ok ? 0 : 1);
      } catch (e) { console.log("SPLITSMOKE error:", e.message); app.exit(1); }
    };
    setTimeout(run, 4000);
  }

  // RFC-084 slice 7 — THE AUTOMATION PANE, END TO END IN A REAL SHELL. Stages the pane through
  // the same verb the service calls, then attaches the ENGINE over CDP and clicks — and the
  // proof of co-drive's substrate is read back through the TAB'S OWN webContents: the page the
  // user is looking at is the page the engine changed. One page, two hands.
  if (process.env.AUTOBOT_AUTOPANE_SMOKE === "1") {
    const run = async () => {
      let engine = null;
      try {
        const http = require("http");
        const page = `<html><body><h1>pane target</h1>
          <button id="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add</button>
          <span id="n">0</span></body></html>`;
        const server = http.createServer((_q, r) => { r.setHeader("content-type", "text/html"); r.end(page); });
        await new Promise((r) => server.listen(7344, "127.0.0.1", r));
        const url = "http://127.0.0.1:7344/";

        const staged = await openAutomationPane({ url });
        await new Promise((r) => setTimeout(r, 1200));
        const st = state();
        const out = {
          staged: !!staged.tabId,
          splitLive: !!st.split,
          inPaneOne: st.tabs.some((t) => t.id === staged.tabId && t.pane === 1),
          userKeepsPaneZero: st.tabs.some((t) => t.pane === 0),
        };

        // The engine attaches to the STAGED TAB over CDP and drives it.
        const { createEngine } = await import("../automation/engine.js");
        engine = createEngine({ adapter: "attach", resolver: null, adapterOptions: { browserURL: staged.cdp, matchUrl: url } });
        await engine.goto(url);
        const res = await engine.click({ selector: "#add" });
        out.engineActed = res.delta.changed === true;

        // Read the USER'S view — the tab's own webContents, not the engine's answer.
        const tab = tabs.find((t) => t.id === staged.tabId);
        const n = await tab.view.webContents.executeJavaScript("document.getElementById('n').textContent");
        out.userSeesTheChange = n === "1";

        const ok = out.staged && out.splitLive && out.inPaneOne && out.userKeepsPaneZero &&
                   out.engineActed && out.userSeesTheChange;
        console.log("AUTOPANE:", JSON.stringify(out));
        console.log("AUTOPANE:", ok ? "PASS" : "FAIL");
        if (engine) await engine.close();
        server.close();
        app.exit(ok ? 0 : 1);
      } catch (e) {
        console.log("AUTOPANE error:", e.message);
        try { if (engine) await engine.close(); } catch {}
        app.exit(1);
      }
    };
    setTimeout(run, 4000);
  }

  // THE LYNX CAPABILITY, AS ASSERTIONS. Proves the whole chain in a real shell: the gate hands
  // `lynx` only to apps that declared it, the bridge crosses the contextBridge with its nested
  // functions intact, a page loads its own SystemLynx service, and a module EVENT reaches a
  // page-side callback. Needs the blink service up on 3200 (it is the app under test).
  if (process.env.AUTOBOT_LYNXSMOKE === "1") {
    const run = async () => {
      try {
        const tab = addTab({ url: "http://localhost:3200", kind: "app", appId: "blink", activate: false });
        await new Promise((r) => setTimeout(r, 3500));
        const result = await tab.view.webContents.executeJavaScript(`(async () => {
          const out = { hasLynx: !!window.systemlynx?.Client, notUnderSystemview: !window.systemview?.systemlynx,
                        libraryShape: !!(window.systemlynx?.createClient && window.systemlynx?.HttpClient) };
          if (!out.hasLynx) return out;
          const { Client } = window.systemlynx;               // the package's own convention
          const svc = await Client.loadService("http://localhost:3200/blink/api");
          out.modules = Object.keys(svc).filter((k) => svc[k] && typeof svc[k] === "object" && typeof svc[k].on === "function").sort();
          const events = [];
          svc.Tables.on("changed", (d) => events.push(d));
          await new Promise((r) => setTimeout(r, 1500)); // the room-join handshake
          const state = await svc.Tables.setCell({ table: "clients", row: "r2", col: "rate", value: "10%" });
          out.stateReturned = Array.isArray(state.cells);
          await new Promise((r) => setTimeout(r, 900));
          out.eventHeard = events.length > 0 ? events[0] : null;
          return out;
        })()`);
        const ok = result.hasLynx && result.libraryShape && result.notUnderSystemview && result.modules?.includes("Tables") && result.stateReturned && !!result.eventHeard;
        console.log("LYNXSMOKE:", JSON.stringify(result));
        console.log("LYNXSMOKE:", ok ? "PASS" : "FAIL");
        app.exit(ok ? 0 : 1);
      } catch (e) {
        console.log("LYNXSMOKE error:", e.message);
        app.exit(1);
      }
    };
    setTimeout(run, 5000);
  }

  // APPSMOKE — the GENERIC version of the lynx smoke: point it at any registered app and it
  // proves that app actually receives its side of the contract. LYNXSMOKE above is Blink's
  // regression test and stays pinned to Blink; this one takes the app from the environment, so
  // registering a new app can be VERIFIED rather than assumed:
  //   AUTOBOT_APPSMOKE=1 AUTOBOT_APPSMOKE_URL=http://localhost:3400 AUTOBOT_APPSMOKE_ID=bustudio \
  //   AUTOBOT_APPSMOKE_SVC=/studio/api npm run shell
  // It checks four things that fail independently: the library is injected (the grant reached
  // this origin), the gate is closed (an app granted only `systemlynx` gets no other namespace,
  // absent-not-denied), the app can load its OWN service, and it can load a service on ANOTHER
  // origin — which is the buAPI case mechanically.
  if (process.env.AUTOBOT_APPSMOKE === "1") {
    const run = async () => {
      try {
        const url = process.env.AUTOBOT_APPSMOKE_URL;
        const appId = process.env.AUTOBOT_APPSMOKE_ID;
        const svcPath = process.env.AUTOBOT_APPSMOKE_SVC || "";
        const cross = process.env.AUTOBOT_APPSMOKE_CROSS || "";
        const tab = addTab({ url, kind: "app", appId, activate: false });
        await new Promise((r) => setTimeout(r, 3500));
        // Built by concatenation, not a nested template: the injected script is itself full of
        // ${...} and backticks, and nesting them is how this ends up unparseable.
        const script =
          "(async () => {" +
          "  const out = {" +
          "    hasLynx: !!(window.systemlynx && window.systemlynx.Client)," +
          "    libraryShape: !!(window.systemlynx && window.systemlynx.createClient && window.systemlynx.HttpClient)," +
          "    systemviewKeys: Object.keys(window.systemview || {}).sort()," +
          "    themeShape: typeof (window.systemview && window.systemview.theme && window.systemview.theme.current().dark)," +
          "  };" +
          "  if (!out.hasLynx) return out;" +
          "  const Client = window.systemlynx.Client;" +
          "  const mods = (svc) => Object.keys(svc).filter((k) => svc[k] && typeof svc[k] === 'object' && typeof svc[k].on === 'function').sort();" +
          "  try { out.ownModules = mods(await Client.loadService(location.origin + " + JSON.stringify(svcPath) + ")); }" +
          "  catch (e) { out.ownError = String((e && e.message) || e).slice(0, 140); }" +
          (cross
            ? "  try { out.crossModules = mods(await Client.loadService(" + JSON.stringify(cross) + ")); }" +
              "  catch (e) { out.crossError = String((e && e.message) || e).slice(0, 140); }"
            : "") +
          "  return out;" +
          "})()";
        const result = await tab.view.webContents.executeJavaScript(script);
        const gateClosed = result.systemviewKeys && result.systemviewKeys.length === 1 && result.systemviewKeys[0] === "theme";
        const ok = !!(result.hasLynx && result.libraryShape && gateClosed &&
                      result.themeShape === "boolean" && result.ownModules && result.ownModules.length &&
                      (!cross || (result.crossModules && result.crossModules.length)));
        console.log("APPSMOKE:", JSON.stringify(result));
        console.log("APPSMOKE:", ok ? "PASS" : "FAIL");
        app.exit(ok ? 0 : 1);
      } catch (e) {
        console.log("APPSMOKE error:", e.message);
        app.exit(1);
      }
    };
    setTimeout(run, 5000);
  }

  // THEMESMOKE — DOES THE WINDOW'S OWN TOGGLE ACTUALLY REACH THE LANDING PAGE?
  //
  // His correction was that the light/dark control at the top of the window is where that decision
  // lives, that every hosted app already follows it, and that the home page did not. The fix spans
  // three layers — `broadcastTheme` below, the home preload's theme surface, and `isHome` widening
  // to the bake-off candidates — and until this smoke existed all three had only been READ.
  //
  // THE SCREENSHOTS CANNOT ANSWER THIS, which is why it is a separate instrument. `shots:home`
  // drives a STUBBED `app:theme` in a standalone window: it proves each page RENDERS in both
  // schemes and says nothing about whether the shell ever tells one which scheme it is in. Those
  // are different failures that produce identical pictures.
  //
  // Three assertions, one per layer:
  //   1. FIRST PAINT — the page opens in the shell's current theme (the preload's sync read).
  //   2. LIVE FLIP — a toggle while the page is open reaches it, with NO reload.
  //   3. EVERY CANDIDATE — A, B and C get the bridge too. That is the `isHome` half: before it was
  //      widened, pressing A on the bar loaded a page with no bridge at all, which would have
  //      fallen back to the OS scheme and looked like the design ignoring him.
  // SURFACESMOKE — THE APPS PAGE IS A PAGE, THE NEW TAB HAS A SETTINGS AREA, AND THE DOCK CAN SEE
  // A CHROME PROFILE WITHOUT ASKING FOR ANYTHING.
  //
  // All three of his asks in one boot, because they share one mechanism: a surface the SHELL owns,
  // living in a real tab with its own preload. The manage page was DOM over blanked native views —
  // "it pops up as some sort of overlay — why isn't it its own page?" — and the trap in replacing it
  // is not the page, it is `isManage`: a sibling file added beside the home pages without being
  // taught to the preload switch gets `{}`, no bridge at all, and looks BROKEN rather than
  // unregistered. That has already happened once here, which is why it is asserted first.
  //
  // WHAT THIS DELIBERATELY DOES NOT DO: adopt a profile. That read unlocks the cookie key and
  // macOS raises a permission panel for it — a test that pops a dialog on whoever is at the
  // keyboard is not a test. So detection is driven for real and the import is proven separately
  // against a fixture (tests/chrome-profile.js), and the absence of the press here is the point.
  if (process.env.AUTOBOT_SURFACESMOKE === "1") {
    // A headless shell gets NAPPED by macOS and a napped main process stops running timers, so a
    // smoke that schedules itself and never fires looks exactly like a hang.
    try { require("electron").powerSaveBlocker.start("prevent-app-suspension"); } catch {}
    const REPORT = path.join(__dirname, "..", ".systemview", "starfleet", "surfacesmoke.json");
    const report = (o) => {
      try {
        fs.mkdirSync(path.dirname(REPORT), { recursive: true });
        fs.writeFileSync(REPORT, JSON.stringify(o, null, 2));
      } catch {}
    };
    const run = async () => {
      report({ ok: false, stage: "started — nothing reported back yet" });
      const out = {};
      // A SLEEP THAT RUNS IN THE RENDERER. This process's timers are dead (see above); a page's
      // are not, so the wait is asked of the page. With no page to ask, it returns at once rather
      // than hanging — a smoke that waits forever is worse than one that reads too early.
      const settle = async (contents, ms) => {
        if (!contents || contents.isDestroyed()) return;
        try { await contents.executeJavaScript(`new Promise((r) => setTimeout(() => r(true), ${ms}))`); } catch {}
      };
      try {
        const before = tabs.length;

        // ---- 1 · the apps page opens as a TAB -------------------------------------------------
        await handleTabs(null, "openManage", {});
        // Wait for the PAGE, not for a clock — and the page's own load event is the only thing
        // that actually says it is ready to be read.
        const mt0 = tabs.find((t) => t.view && isManage(t.view.webContents.getURL()));
        if (mt0 && mt0.view.webContents.isLoading())
          await new Promise((r) => mt0.view.webContents.once("did-finish-load", r));
        await settle(mt0 && mt0.view.webContents, 400);
        const mt = tabs.find((t) => t.view && isManage(t.view.webContents.getURL()));
        out.openedATab = !!mt;
        out.tabsAdded = tabs.length - before;
        if (!mt) { report({ ok: false, ...out, error: "openManage opened no tab" }); app.exit(2); return; }

        // ...and pressing it twice does not leave two identical tabs behind.
        await handleTabs(null, "openManage", {});
        await settle(mt0 && mt0.view.webContents, 150);
        out.secondPressReused = tabs.filter((t) => t.view && isManage(t.view.webContents.getURL())).length === 1;

        const wc = mt.view.webContents;
        // ---- 2 · it got its preload, which is the trap ---------------------------------------
        out.page = await wc.executeJavaScript(`(() => {
          const a = window.autobotManage;
          return {
            bridge: !!a,
            verbs: a ? Object.keys(a).sort() : [],
            theme: document.documentElement.getAttribute("data-theme"),
            cards: document.querySelectorAll(".card").length,
            addCard: !!document.querySelector(".card.add"),
            titles: [...document.querySelectorAll(".title")].map((n) => n.textContent),
            // A page that could not read the registry says so rather than rendering an empty grid
            // that looks identical to "no apps installed".
            empty: !!document.querySelector(".empty"),
          };
        })()`);

        const apps = state().apps;
        out.appCount = apps.length;
        // EVERY APP GOT A CARD, and the add-a-new-one door is the one extra. Asserting the count
        // rather than "something rendered" is what catches a render that silently drops rows.
        out.aCardPerApp = out.page.cards === apps.length + 1 && out.page.addCard === true;

        // ---- 3 · the narrow bridge actually refuses ------------------------------------------
        // The page is shell-owned, which is the argument that turns a bridge into an open channel.
        // It manages apps; it does not drive the browser.
        out.refusesUnlistedVerb = await wc.executeJavaScript(
          `window.autobotManage.act("navigate", { url: "https://example.com" }).then((r) => !!(r && r.error))`
        );

        // ---- 4 · the theme reaches it, live, with no reload ----------------------------------
        // `broadcastTheme` skipped every tab that was not `kind:"app"`, which is how the landing
        // page sat in permanent dark while every hosted app followed the toggle. A new shell page
        // inherits that bug by default unless the test for "a page we own" is widened.
        themeDark = false; broadcastTheme();
        await settle(wc, 300);
        const light = await wc.executeJavaScript(`document.documentElement.getAttribute("data-theme")`);
        themeDark = true; broadcastTheme();
        await settle(wc, 300);
        const dark = await wc.executeJavaScript(`document.documentElement.getAttribute("data-theme")`);
        out.themeFollowsTheWindow = light === "light" && dark === "dark";
        out.themeSteps = { light, dark };

        // ---- 5 · the dock's question, asked through the REAL door -----------------------------
        out.detect = chromeProfile.detect();
        out.detectAnswers = out.detect.ok === true && Array.isArray(out.detect.browsers);
        out.browsersFound = (out.detect.browsers || []).map((b) => `${b.label}:${b.profiles.length}:${b.keyPresent ? "key" : "nokey"}`);
        // On a machine with no Chromium browser the honest answer is an empty list, which the dock
        // renders as nothing at all — so the assertion is on the SHAPE, and the inventory is
        // printed rather than required.
        for (const b of out.detect.browsers || []) {
          if (typeof b.keyPresent !== "boolean" || !b.profiles.length) out.detectAnswers = false;
          for (const pr of b.profiles) if (!pr.dir || !pr.name || typeof pr.bookmarks !== "number") out.detectAnswers = false;
        }

        // ---- 6 · the settings area, on the new tab, opened the way he opens it ----------------
        const home = tabs.find((t) => t.view && isHome(t.view.webContents.getURL()));
        out.hasHomeTab = !!home;
        if (home) {
          const hwc = home.view.webContents;
          out.settings = await hwc.executeJavaScript(`(async () => {
            const bar = document.getElementById("sf-switcher");
            const cog = bar ? [...bar.querySelectorAll("button")].find((b) => /settings/i.test(b.textContent)) : null;
            if (!cog) return { cog: false };
            cog.click();
            // the profile list is fetched over IPC, so give it a moment
            await new Promise((r) => setTimeout(r, 700));
            const sheet = document.getElementById("sf-settings");
            const open = !!(sheet && sheet.hasAttribute("data-open"));
            const sections = sheet ? [...sheet.querySelectorAll("h3")].map((h) => h.textContent) : [];
            const profiles = sheet ? [...sheet.querySelectorAll(".profile")].map((p) => p.textContent.trim()) : [];
            const useButtons = sheet ? [...sheet.querySelectorAll(".profile button")].map((b) => b.textContent.trim()) : [];
            return { cog: true, open, sections, profiles, useButtons };
          })()`);
          const st = out.settings || {};
          // FOUR SECTIONS, because "there needs to be a settings area... for a bunch of things" —
          // one setting behind a cog is not an area.
          out.settingsOpens = st.cog === true && st.open === true && (st.sections || []).length >= 4;
          // The profile section lists what detection found and OFFERS it. The offer being present
          // and unpressed is the whole design: the panel comes from his press, not from opening a
          // tab.
          out.settingsOffersTheProfile =
            !(out.detect.browsers || []).length ||
            ((st.profiles || []).length > 0 && (st.useButtons || []).every((t) => /use this profile/i.test(t)));
        }

        const verdict = {
          openedATab: out.openedATab,
          secondPressReused: out.secondPressReused,
          pageGotItsBridge: out.page.bridge === true && out.page.verbs.includes("metrics") && out.page.verbs.includes("act"),
          aCardPerApp: out.aCardPerApp,
          refusesUnlistedVerb: out.refusesUnlistedVerb === true,
          themeFollowsTheWindow: out.themeFollowsTheWindow,
          detectAnswers: out.detectAnswers,
          hasHomeTab: out.hasHomeTab,
          settingsOpens: !!out.settingsOpens,
          settingsOffersTheProfile: !!out.settingsOffersTheProfile,
        };
        const ok = Object.values(verdict).every(Boolean);
        out.verdict = { ...verdict, ok };
        report(out);
        console.log("SURFACESMOKE:", ok ? "PASS" : "FAIL", JSON.stringify(verdict));
        console.log("  apps page:", JSON.stringify(out.page));
        console.log("  profiles: ", JSON.stringify(out.browsersFound));
        console.log("  settings: ", JSON.stringify(out.settings));
        app.exit(ok ? 0 : 1);
      } catch (e) {
        out.error = String((e && e.stack) || e);
        report(out);
        console.log("SURFACESMOKE error:", out.error);
        app.exit(1);
      }
    };
    // TRIGGERED BY AN EVENT, NEVER A TIMER, and that is measured rather than cautious. In a
    // headless boot with another shell already holding the foreground, this process runs
    // `setImmediate` callbacks and then stops running TIMERS entirely — traced to a file because
    // stdout through a pipe is block-buffered: "scheduled" and "setImmediate fired" both landed,
    // a 300ms timer never did, and the whenReady body had completed cleanly in between. So a
    // `setTimeout(run, 2500)` smoke sits there forever and reads exactly like a hang. Every wait
    // in `run` is likewise an event or a renderer-side sleep (the renderer is a different
    // process and keeps its own timers).
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => run());
    else run();
    // RUN THIS WITH NO OTHER SHELL UP, and that is a measured requirement rather than hygiene.
    // A second concurrent instance cannot host this smoke at all: its chrome renderer never
    // progresses — no `did-finish-load`, no `did-fail-load`, no `did-stop-loading`, traced to a
    // file — and the main process stops running TIMERS while still running `setImmediate`
    // callbacks. The visible symptom is a boot that completes, prints its ports (with
    // `bind() failed: Address already in use` above them), and then sits there producing no
    // report, which reads exactly like a hang in the smoke. It is not: it is two shells.
  }

  if (process.env.AUTOBOT_THEMESMOKE === "1") {
    // MACOS NAPS A HEADLESS SHELL, AND A NAPPED MAIN PROCESS STOPS RUNNING TIMERS. Measured the
    // hard way: this block armed, printed, and then the 5s timer never fired — process alive, 0%
    // CPU, loop asleep — every time another shell already held the foreground. Nothing in the smoke
    // was wrong; the app was suspended underneath it.
    try { require("electron").powerSaveBlocker.start("prevent-app-suspension"); } catch {}
    // THE RESULT GOES TO A FILE, NOT JUST STDOUT, and that is a lesson paid for: a headless shell's
    // stdout is BLOCK-BUFFERED when redirected, so a run that is killed — or merely inspected while
    // still going — shows an empty log and reads exactly like a hang. Two runs were diagnosed as
    // hung on that evidence before the buffer was the answer. A file is written and flushed.
    const REPORT = path.join(__dirname, "..", ".systemview", "starfleet", "themesmoke.json");
    const report = (o) => {
      try {
        fs.mkdirSync(path.dirname(REPORT), { recursive: true });
        fs.writeFileSync(REPORT, JSON.stringify(o, null, 2));
      } catch {}
    };
    const run = async () => {
      report({ ok: false, stage: "started — nothing reported back yet" });
      try {
        const tab = tabs.find((t) => t.view && isHome(t.view.webContents.getURL()));
        if (!tab) { report({ ok: false, error: "no home tab" }); app.exit(2); return; }
        const wc = tab.view.webContents;

        // A NAVIGATION IS NEVER AWAITED IN HERE, and that is a bug fixed rather than a style. An
        // `executeJavaScript` whose script navigates away can never resolve — the context that owed
        // the answer is gone — so the first version of this smoke hung forever on a
        // `location.reload()` and had to be killed. Trigger, then wait on the main-process event.
        const loaded = () => new Promise((r) => wc.once("did-finish-load", r));
        const navigate = (js) => { const p = loaded(); wc.executeJavaScript(js).catch(() => {}); return p; };

        // The bar PERSISTS an explicit light/dark choice on purpose, and a stored one pins the page
        // and makes `auto` untestable. Clear it rather than assuming this profile is fresh.
        await wc.executeJavaScript(`try { localStorage.removeItem("starfleet-theme") } catch {}; true`);
        await navigate(`location.reload(); true`);
        await new Promise((r) => setTimeout(r, 600));

        const read = () => wc.executeJavaScript(`(() => {
          const bar = document.getElementById("sf-switcher");
          const btns = bar ? [...bar.querySelectorAll("button")] : [];
          return {
            page: location.pathname.split("/").pop(),
            attr: document.documentElement.getAttribute("data-theme"),
            bridge: !!(window.autobotHome && window.autobotHome.theme),
            sync: (() => { try { return window.autobotHome.theme.current().dark } catch (e) { return "THREW: " + e.message } })(),
            bar: !!bar,
            mode: btns.length ? btns[btns.length - 1].textContent.trim() : null,
            bg: getComputedStyle(document.body).backgroundColor,
          };
        })()`);

        const steps = [];
        const snap = async (step, expect) => {
          const r = await read();
          // THE ATTRIBUTE IS THE CONTRACT every variant styles against, so it is what gets asserted
          // — not the background colour, which each design is free to choose differently.
          const ok = r.attr === expect && r.bridge === true && r.bar === true && r.sync === (expect === "dark");
          steps.push({ step, expect, ...r, ok });
        };

        // The two statements the real `tabs:theme` action runs, which is what the chrome's toggle
        // calls. Driving them directly exercises the same broadcast the human's click does.
        themeDark = true; broadcastTheme();
        await new Promise((r) => setTimeout(r, 400));
        await snap("first paint on the default version, shell=dark", "dark");

        // NO RELOAD BETWEEN THESE. A page that only picks the theme up on load would pass the first
        // assertion and fail here, and that is the failure his correction was actually about.
        themeDark = false; broadcastTheme();
        await new Promise((r) => setTimeout(r, 500));
        await snap("live flip to light, page never reloaded", "light");

        themeDark = true; broadcastTheme();
        await new Promise((r) => setTimeout(r, 500));
        await snap("live flip back to dark", "dark");

        // The one home, reached the way he will reach it: the bar's own navigation. (home-n1,
        // the Stellar OS node view — his 2026-12-29 call — exercised in the scheme opposite to
        // the flips above so a hardcoded palette cannot pass by luck.)
        themeDark = false;
        broadcastTheme();
        await navigate(`location.href = "home-n1.html"; true`);
        await new Promise((r) => setTimeout(r, 500));
        await snap("home-n1.html via the bar, shell=light", "light");

        // ...AND THE HOME RESOLVES TO N1 ALWAYS, with nothing read from the retired preference
        // file: stale contents must be inert rather than resolved into a deleted variant's path.
        const pref = {};
        pref.resolvesToHome = homeUrl().endsWith("home-n1.html");
        try {
          const HOME_PREF = path.join(os.homedir(), ".autobot", "home.json");
          const before = fs.existsSync(HOME_PREF) ? fs.readFileSync(HOME_PREF, "utf8") : null;
          fs.mkdirSync(path.dirname(HOME_PREF), { recursive: true });
          fs.writeFileSync(HOME_PREF, JSON.stringify({ version: "a" }));
          pref.stalePrefIsInert = homeUrl().endsWith("home-n1.html");
          if (before === null) fs.rmSync(HOME_PREF, { force: true });
          else fs.writeFileSync(HOME_PREF, before);
        } catch { pref.stalePrefIsInert = false; }
        const prefOk = pref.resolvesToHome && pref.stalePrefIsInert;

        const ok = steps.length === 4 && steps.every((s) => s.ok) && prefOk;
        for (const s of steps)
          console.log(`  ${s.ok ? "PASS" : "FAIL"}  ${s.step}\n        page=${s.page} attr=${s.attr} (want ${s.expect}) bridge=${s.bridge} sync.dark=${s.sync} bar=${s.bar} mode="${s.mode}" bg=${s.bg}`);
        console.log(`  ${prefOk ? "PASS" : "FAIL"}  the home resolves to C with the retired preference inert\n        ${JSON.stringify(pref)}`);
        console.log("THEMESMOKE:", ok ? "PASS" : "FAIL");
        report({ ok, prefOk, pref, steps });
        app.exit(ok ? 0 : 1);
      } catch (e) {
        console.log("THEMESMOKE error:", e.message);
        report({ ok: false, error: String((e && e.stack) || e) });
        app.exit(1);
      }
    };
    setTimeout(run, 5000);
  }
});

app.on("window-all-closed", () => app.quit());
// The hub OUTLIVES the shell (Odion's call on RFC-001 q2) — agents keep their hub
// when the window closes. We never kill the child; it was spawned to be the hub,
// not to be ours.

// The word on quit (his review): sessions surviving is the feature AND the hazard,
// so quitting with live terminals says so — keep them (default) or end them all.
// Headless runs (smoke, CI) skip the dialog.
let quitResolved = false;
app.on("before-quit", (e) => {
  if (quitResolved || process.env.AUTOBOT_SHELL_SHOW === "0" || process.env.AUTOBOT_SMOKE === "1") return;
  e.preventDefault();
  (async () => {
    const terminalSessions = require("./terminal/sessions.cjs");
    const live = await terminalSessions.list().catch(() => []);
    if (live.length) {
      const { response } = await dialog.showMessageBox({
        type: "question",
        buttons: ["Keep Them Running", "End All Sessions"],
        defaultId: 0,
        message: `${live.length} terminal session${live.length === 1 ? "" : "s"} will keep running after the browser closes`,
        detail: live.map((s) => `${s.projectCode} · ${s.sessionId}`).join("\n") +
          "\n\nThe SystemView hub also keeps running, by design — agents stay connected.",
      });
      if (response === 1) for (const s of live) await terminalSessions.kill(s.key).catch(() => {});
    }
    quitResolved = true;
    app.quit();
  })();
});
