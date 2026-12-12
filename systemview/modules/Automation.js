// RFC-084 slice 2 — the Automation module: the engine's front door on the SystemLynx service.
// Any part of the system drives the browser over the wire through these methods; the ladder,
// memory and vision stay inside autobot as this service's internals. The browser starts lazily
// on the first verb and runs headless — the interactive pane (slice 7) is a different consumer
// of the same engine, not a different engine.
import { createEngine } from "../../automation/engine.js";
import { createLadder } from "../../automation/ladder/index.js";
import createIdentifier from "../../automation/identify.js";
import memory from "../../automation/memory/index.js";

const HEADLESS = process.env.AUTOMATION_HEADLESS !== "0";

// THE IDENTIFY SUB-AGENT IS MOUNTED HERE, on the live service — this is where the agent-native
// last resort belongs (the harness's auth, not the unit tests). One ladder, shared across every
// engine: resolve(driver, …) takes the driver as an argument, so the resolver holds no per-engine
// state. On a memory+structure miss the ladder calls the identify agent, which looks and learns.
const resolver = createLadder({ vision: createIdentifier() });

// THE DRIVER IS SWAPPABLE AT THE FRONT DOOR — one headless engine per adapter, created lazily,
// one of them active. Automation.adapter({ name }) is how a caller mounts the other hands; the
// verbs above never change shape.
const engines = { puppeteer: createEngine({ headless: HEADLESS, resolver }) };
let headlessName = "puppeteer";

// TWO MODES, ONE ENGINE SHAPE. The headless run is the floor; the INTERACTIVE mode on top stages
// a real tab in the shell's second pane (over the shell service) and attaches to it over CDP —
// the user keeps pane 0, the automation lives in pane 1, and both drive the same live page.
const SHELL_SERVICE =
  process.env.AUTOBOT_SHELL_SERVICE || "http://localhost:6110/autobotshell/api";

let interactive = null; // { engine, tabId, url }
const active = () => (interactive ? interactive.engine : engines[headlessName]);

const engine = engines.puppeteer;
export { engine };

export default {
  async goto({ url } = {}) {
    if (!url) throw new Error("Automation.goto: { url } is required");
    return await active().goto(url);
  },

  // target: { selector } today; { intent, container, item } once the ladder mounts (slice 4).
  async click(target = {}) {
    return await active().click(target);
  },

  async type({ text, ...target } = {}) {
    if (typeof text !== "string") throw new Error("Automation.type: { text } is required");
    return await active().type(target, text);
  },

  // Hover to reveal what only a hover shows (menus, tooltips). Same targeting as click; the
  // delta is whatever it brought up.
  async hover(target = {}) {
    return await active().hover(target);
  },

  // Choose a <select> option by its visible text. Target the dropdown by intent/selector; { option }
  // is the option's visible text (exact, then contains).
  async select({ option, ...target } = {}) {
    if (typeof option !== "string") throw new Error("Automation.select: { option } is required — the option's visible text");
    return await active().select(target, option);
  },

  // A key to the focused element — Enter after a type is how a form submits.
  async press({ key } = {}) {
    if (!key) throw new Error('Automation.press: { key } is required — e.g. "Enter"');
    return await active().press(key);
  },

  // Viewport movement — { intent } or { selector } scrolls the element into view (eye drawn);
  // { direction: "down"|"up", multiple } pages by half-viewports.
  async scroll(options = {}) {
    return await active().scroll(options);
  },

  // mode: text | html | containers | interactive — the declarative reads the driver offers.
  async read(options = {}) {
    return await active().read(options);
  },

  async axTree(options = {}) {
    return await active().axTree(options);
  },

  // INTENT-FIRST identification: you are mid-task, trying to get to something — pass what you
  // are trying to do ({ intent } or { intents: [...] }) and ranked candidates per intent come
  // back, the elements you would act on. The page is learned along the way (identifications
  // become the domain's memory). No intent = the preload case: learn the page whole. The caller
  // never orchestrates an agent.
  async identify(options = {}) {
    return await active().identify(options);
  },

  // Resolve an intent to an element without acting on it — the ladder exposed directly.
  async resolve(target = {}) {
    return await active().resolve(target);
  },

  // Search the page's own words — the page RAG, by meaning or exact match. A catalog of ranked
  // hits comes back, each carrying its element and container; the top hit is lit on the live
  // page when the eye is on. find → act → save, one motion.
  async find(options = {}) {
    return await active().find(options);
  },

  // Save YOUR OWN identification into domain context — you found the element yourself, now it
  // becomes memory, in the same container+element shape the identify sweep writes. The signature
  // enforces the describing: name/does for the element, for/holds/beside for its container.
  async save(options = {}) {
    return await active().save(options);
  },

  async screenshot(options = {}) {
    return await active().screenshot(options);
  },

  // Domain context — where the browser is and what that domain affords. Remembered by default;
  // pass { query } for a live search of meaning against the page. Reachable by any caller; the
  // loop's standing delivery is the harness's half.
  async domainContext(options = {}) {
    return await active().domainContext(options);
  },

  // The eye — the action-visibility overlay toggle. Off by default; when on, each action draws
  // the resolved element's box, the click point, and the rung that resolved it, on the live page.
  async eye({ on = true } = {}) {
    return await active().eye(on);
  },

  // The container MAP overlay — draw every container's box on the live page, so what the engine
  // groups the page into is visible, and the container dial can be judged by eye. Off clears it.
  async showContainers({ on = true } = {}) {
    return await active().showContainers(on);
  },

  // Learn from the USER — toggle the recorder that watches the human's own clicks/types on the
  // co-driven page and learns each as memory. The fix for "a corrected resolve teaches nothing":
  // when the agent resolves wrong and the person reaches for the right thing, the right thing is
  // what gets learned. Most useful in interactive (pane) mode, where a human is actually driving.
  async learnFromUser({ on = true } = {}) {
    return await active().learnFromUser(on);
  },

  // Record a run; replay it later as the regression — recorded deltas are the expectations.
  async record({ on = true } = {}) {
    return active().record(on);
  },

  async recording() {
    return { recording: active().recording() };
  },

  async replay({ recording } = {}) {
    // Default to the engine's own current recording — record → replay is the ordinary loop.
    const rec = Array.isArray(recording) ? recording : active().recording();
    if (!Array.isArray(rec) || !rec.length)
      throw new Error("Automation.replay: nothing to replay — record a run first or pass { recording }");
    return await active().replay(rec);
  },

  // Mount the other hands: the headless engine for the named adapter becomes the active one.
  async adapter({ name } = {}) {
    if (!name || !["puppeteer", "playwright"].includes(name))
      throw new Error('Automation.adapter: { name } is "puppeteer" or "playwright"');
    if (!engines[name]) engines[name] = createEngine({ adapter: name, headless: HEADLESS, resolver });
    headlessName = name;
    return { adapter: name };
  },

  // The learned world, for a surface to read — which domains carry memory, and one domain's
  // shape whole. The workforce app is the reader: what the automation sees, inspectable.
  async domains() {
    return { domains: await memory.domains() };
  },

  async memory({ domain } = {}) {
    if (!domain) throw new Error("Automation.memory: { domain } is required");
    const d = memory.parseDomain(domain) || domain;
    return {
      domain: d,
      containers: await memory.getContainers(d),
      selectors: await memory.getSelectors(d),
    };
  },

  // Memory hygiene — drop a domain's learned selectors and containers. Spec cleanup rides this
  // too: a spec that identifies a fixture domain forgets it on the way out.
  async forget({ domain } = {}) {
    if (!domain) throw new Error("Automation.forget: { domain } is required");
    await memory.clear(domain);
    return { forgot: domain };
  },

  // Drop ONE learned selector by its storeId (what memory() hands back on each selector) — the
  // human pruning a single wrong thing the engine learned, without forgetting the whole domain.
  // The id is the store address; a domain is still required because memory is one collection per
  // domain. The surface's per-selector delete writes through here.
  async forgetSelector({ domain, id } = {}) {
    if (!domain || !id) throw new Error("Automation.forgetSelector: { domain, id } are required");
    const d = memory.parseDomain(domain) || domain;
    await memory.removeSelectors(d, [id]);
    return { forgot: id, domain: d };
  },

  // INTERACTIVE MODE — the split screen. Stages a real tab in the shell's second pane (the
  // shell service's one write), attaches to it over CDP, and routes every verb at that tab
  // until headless() is called. The user keeps their pane; both hands share the staged page.
  async pane({ url } = {}) {
    if (!url) throw new Error("Automation.pane: { url } is required");
    const { Client } = await import("systemlynx");
    const shell = await Client.loadService(SHELL_SERVICE);
    if (!shell.Automation)
      throw new Error("Automation.pane: the shell is up but carries no staging verb — restart the shell");
    const staged = await shell.Automation.pane({ url });
    // The outgoing engine CLOSES (disconnects — his tab lives on) and the eye CARRIES: both
    // are state a caller set on "the automation", not on one engine instance. Measured
    // 2026-12-05: pane→pane leaked the previous attach and silently turned the eye off.
    const eyeWasOn = active().state().eye;
    if (interactive) {
      await interactive.engine.close();
      interactive = null;
    }
    const attached = createEngine({
      adapter: "attach",
      adapterOptions: { browserURL: staged.cdp, matchUrl: url },
      resolver, // the interactive pane resolves on a miss too — the identify agent looks at his live tab
    });
    await attached.goto(url); // attach to the staged tab (already on the url — finding it IS the attach)
    if (eyeWasOn) await attached.eye(true);
    interactive = { engine: attached, tabId: staged.tabId, url };
    return { ...staged, mode: "interactive" };
  },

  // Back to the headless floor. Disconnects from the shell tab (never closes it — it is his).
  async headless() {
    if (interactive) {
      await interactive.engine.close();
      interactive = null;
    }
    return { mode: "headless" };
  },

  async status() {
    return { ...active().state(), mode: interactive ? "interactive" : "headless" };
  },

  async close() {
    if (interactive) {
      await interactive.engine.close();
      interactive = null;
    }
    for (const e of Object.values(engines)) await e.close();
    return { closed: true };
  },
};
