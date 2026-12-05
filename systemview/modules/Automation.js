// RFC-084 slice 2 — the Automation module: the engine's front door on the SystemLynx service.
// Any part of the system drives the browser over the wire through these methods; the ladder,
// memory and vision stay inside autobot as this service's internals. The browser starts lazily
// on the first verb and runs headless — the interactive pane (slice 7) is a different consumer
// of the same engine, not a different engine.
import { createEngine } from "../../automation/engine.js";

const engine = createEngine({ headless: process.env.AUTOMATION_HEADLESS !== "0" });

export { engine };

export default {
  async goto({ url } = {}) {
    if (!url) throw new Error("Automation.goto: { url } is required");
    return await engine.goto(url);
  },

  // target: { selector } today; { intent, container, item } once the ladder mounts (slice 4).
  async click(target = {}) {
    return await engine.click(target);
  },

  async type({ text, ...target } = {}) {
    if (typeof text !== "string") throw new Error("Automation.type: { text } is required");
    return await engine.type(target, text);
  },

  // mode: text | html | containers | interactive — the declarative reads the driver offers.
  async read(options = {}) {
    return await engine.read(options);
  },

  async axTree(options = {}) {
    return await engine.axTree(options);
  },

  // Learn a page (or one container of it): structured identifications come back and become the
  // domain's remembered selectors and container map. The caller never orchestrates an agent.
  async identify(options = {}) {
    return await engine.identify(options);
  },

  // Resolve an intent to an element without acting on it — the ladder exposed directly.
  async resolve(target = {}) {
    return await engine.resolve(target);
  },

  async screenshot(options = {}) {
    return await engine.screenshot(options);
  },

  // Record a run; replay it later as the regression — recorded deltas are the expectations.
  async record({ on = true } = {}) {
    return engine.record(on);
  },

  async recording() {
    return { recording: engine.recording() };
  },

  async replay({ recording } = {}) {
    if (!Array.isArray(recording)) throw new Error("Automation.replay: { recording } is required");
    return await engine.replay(recording);
  },

  async status() {
    return engine.state();
  },

  async close() {
    await engine.close();
    return { closed: true };
  },
};
