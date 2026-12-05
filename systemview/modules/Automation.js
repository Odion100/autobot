// RFC-084 slice 2 — the Automation module: the engine's front door on the SystemLynx service.
// Any part of the system drives the browser over the wire through these methods; the ladder,
// memory and vision stay inside autobot as this service's internals. The browser starts lazily
// on the first verb and runs headless — the interactive pane (slice 7) is a different consumer
// of the same engine, not a different engine.
import { createEngine } from "../../automation/engine.js";

const engine = createEngine({ headless: process.env.AUTOMATION_HEADLESS !== "0" });

// TWO MODES, ONE ENGINE SHAPE. The headless run is the floor; the INTERACTIVE mode on top stages
// a real tab in the shell's second pane (over the shell service) and attaches to it over CDP —
// the user keeps pane 0, the automation lives in pane 1, and both drive the same live page.
const SHELL_SERVICE =
  process.env.AUTOBOT_SHELL_SERVICE || "http://localhost:6110/autobotshell/api";

let interactive = null; // { engine, tabId, url }
const active = () => (interactive ? interactive.engine : engine);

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

  // mode: text | html | containers | interactive — the declarative reads the driver offers.
  async read(options = {}) {
    return await active().read(options);
  },

  async axTree(options = {}) {
    return await active().axTree(options);
  },

  // Learn a page (or one container of it): structured identifications come back and become the
  // domain's remembered selectors and container map. The caller never orchestrates an agent.
  async identify(options = {}) {
    return await active().identify(options);
  },

  // Resolve an intent to an element without acting on it — the ladder exposed directly.
  async resolve(target = {}) {
    return await active().resolve(target);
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

  // Record a run; replay it later as the regression — recorded deltas are the expectations.
  async record({ on = true } = {}) {
    return active().record(on);
  },

  async recording() {
    return { recording: active().recording() };
  },

  async replay({ recording } = {}) {
    if (!Array.isArray(recording)) throw new Error("Automation.replay: { recording } is required");
    return await active().replay(recording);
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
    const attached = createEngine({
      adapter: "attach",
      adapterOptions: { browserURL: staged.cdp, matchUrl: url },
    });
    await attached.goto(url); // attach to the staged tab (already on the url — finding it IS the attach)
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
    await engine.close();
    return { closed: true };
  },
};
