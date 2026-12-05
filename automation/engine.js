// RFC-084 slice 2 — the engine facade the Automation service module wraps.
//
// One engine owns one driver (one browser). The verbs act by SELECTOR today; INTENT lands when
// the ladder arrives (slice 4) and plugs in as the resolver — the facade's shape doesn't change,
// the resolution under it deepens. Everything here talks to the driver interface and never to a
// browser library.
import { createDriver } from "./driver/interface.js";
import puppeteerAdapter from "./driver/adapters/puppeteer.js";
import playwrightAdapter from "./driver/adapters/playwright.js";
import { createLadder } from "./ladder/index.js";

const ADAPTERS = { puppeteer: puppeteerAdapter, playwright: playwrightAdapter };

export function registerAdapter(name, factory) {
  ADAPTERS[name] = factory;
}

export function createEngine({ adapter = "puppeteer", headless = true, resolver, adapterOptions = {} } = {}) {
  // The ladder is the DEFAULT resolver — resolution runs under every selection. Pass
  // resolver: null to run bare (selectors only, honest refusal on intent).
  if (resolver === undefined) resolver = createLadder();
  let driver = null;
  const state = { adapter, headless, startedAt: null, lastAction: null };

  const ensureDriver = () => {
    if (driver) return driver;
    const factory = ADAPTERS[adapter];
    if (!factory) throw new Error(`engine: unknown adapter "${adapter}" — have: ${Object.keys(ADAPTERS).join(", ")}`);
    driver = createDriver(factory({ headless, ...adapterOptions }), { name: adapter });
    state.startedAt = Date.now();
    return driver;
  };

  // intent → selector. Until the ladder plugs in, an intent with no selector is refused
  // honestly rather than guessed at — a refusal is surfaced, never forced past.
  const resolveTarget = async (target = {}) => {
    if (typeof target === "string") return target;
    if (target.selector) return target.selector;
    if (resolver) {
      const hit = await resolver.resolve(ensureDriver(), target);
      if (hit && hit.selector) return hit.selector;
      throw new Error(`engine: could not resolve intent ${JSON.stringify(target.intent || target)}`);
    }
    throw new Error("engine: no selector given and no resolver mounted — pass { selector } or mount the ladder");
  };

  return {
    state: () => ({ ...state, url: driver ? driver.url() : null, live: !!driver }),

    setResolver(r) {
      resolver = r;
    },

    driver: () => ensureDriver(),

    async goto(url) {
      const res = await ensureDriver().goto(url);
      state.lastAction = { verb: "goto", url: res.url };
      return res;
    },

    async click(target) {
      const selector = await resolveTarget(target);
      const res = await ensureDriver().click(selector);
      state.lastAction = { verb: "click", selector };
      return res;
    },

    async type(target, text) {
      const selector = await resolveTarget(target);
      const res = await ensureDriver().type(selector, text);
      state.lastAction = { verb: "type", selector };
      return res;
    },

    async read({ selector, mode = "text", ...options } = {}) {
      const res = await ensureDriver().readDom({ mode, selector, ...options });
      state.lastAction = { verb: "read", mode, selector };
      return res;
    },

    async axTree(options) {
      return await ensureDriver().axTree(options);
    },

    // The resolve path exposed directly — learn or preload a page. One path, two entries.
    async identify(options = {}) {
      if (!resolver || typeof resolver.identify !== "function")
        throw new Error("engine: no resolver mounted — identify needs the ladder");
      return await resolver.identify(ensureDriver(), options);
    },

    async resolve(target = {}) {
      if (!resolver) throw new Error("engine: no resolver mounted");
      return await resolver.resolve(ensureDriver(), target);
    },

    async screenshot(options) {
      return await ensureDriver().screenshot(options);
    },

    async close() {
      if (driver) await driver.close();
      driver = null;
      state.startedAt = null;
    },
  };
}
