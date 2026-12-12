// Adapter #2 — the Playwright LIBRARY (not @playwright/mcp) behind the driver interface. Our
// code drives its locator engine; the page scripts are the same files the Puppeteer adapter
// injects, which is what keeps the brain above adapter-blind. Defaults to the system Chrome
// channel so no second browser download is owed.
import { chromium } from "playwright";
import containersScript from "../pageScripts/containers.js";
import interactiveScript from "../pageScripts/interactive.js";
import anchorsScript from "../pageScripts/anchors.js";
import axScript from "../pageScripts/ax.js";
import deltaScript from "../pageScripts/delta.js";
import overlayScript from "../pageScripts/overlay.js";
import presentScript from "../pageScripts/present.js";
import chunksScript from "../pageScripts/chunks.js";
import labelScript from "../pageScripts/label.js";

// The seven operations over a playwright Page, shared by the launch adapter below and the
// attach adapter (which drives a page living in SOMEBODY ELSE'S browser — the shell's).
export function opsOver({ ensurePage, requirePage }) {
  return {
    async goto(url) {
      const p = await ensurePage();
      await p.goto(url, { waitUntil: "domcontentloaded" });
      return { url: p.url() };
    },

    async click(selector) {
      await requirePage().locator(selector).first().click();
      return { clicked: selector };
    },

    // HOVER — reveals menus/tooltips; the engine wraps it in withDelta so what it reveals is
    // the returned delta.
    async hover(selector) {
      await requirePage().locator(selector).first().hover();
      return { hovered: selector };
    },

    // SELECT — choose a native <select> option by visible text (exact, then contains), value last.
    async select(selector, option) {
      const p = requirePage();
      await p.locator(selector).first().scrollIntoViewIfNeeded().catch(() => {});
      return await p.evaluate(
        (sel, opt) => {
          const el = document.querySelector(sel);
          if (!el || el.tagName !== "SELECT") return { selected: sel, option: null, reason: "not a <select>" };
          const opts = Array.from(el.options);
          const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
          const want = norm(opt);
          const match =
            opts.find((o) => norm(o.textContent) === want) ||
            opts.find((o) => norm(o.textContent).includes(want)) ||
            opts.find((o) => o.value === opt);
          if (!match) return { selected: sel, option: null, options: opts.map((o) => o.textContent.trim()) };
          el.value = match.value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          return { selected: sel, option: { value: match.value, label: match.textContent.trim() } };
        },
        selector,
        option
      );
    },

    async type(selector, text) {
      await requirePage().locator(selector).first().pressSequentially(text, { delay: 20 });
      return { typed: selector };
    },

    // A key to whatever holds focus — Enter after a type is how a form submits.
    async press(key) {
      await requirePage().keyboard.press(key);
      return { pressed: key };
    },

    // Viewport movement as a verb — to an element (centered), or by half-viewport pages.
    async scroll({ selector, direction = "down", multiple = 1 } = {}) {
      const p = requirePage();
      if (selector) {
        await p.locator(selector).first().scrollIntoViewIfNeeded();
        return { scrolled: selector };
      }
      return await p.evaluate((opts) => {
        const dy = (window.innerHeight / 2) * opts.multiple * (opts.direction === "up" ? -1 : 1);
        window.scrollBy(0, dy);
        return {
          scrolled: opts.direction,
          top: window.pageYOffset || document.documentElement.scrollTop,
          height: document.body.scrollHeight,
        };
      }, { direction, multiple });
    },

    async readDom({ mode = "html", selector, ...options } = {}) {
      const p = requirePage();
      if (mode === "html") {
        if (selector) {
          const loc = p.locator(selector).first();
          if ((await loc.count()) === 0) return null;
          return await loc.evaluate((e) => e.outerHTML);
        }
        return await p.content();
      }
      if (mode === "text") {
        if (selector) {
          const loc = p.locator(selector).first();
          if ((await loc.count()) === 0) return null;
          return await loc.evaluate((e) => (e.innerText || e.textContent || "").trim());
        }
        return await p.evaluate(() => document.body.innerText);
      }
      if (mode === "containers") return await p.evaluate(containersScript, options);
      if (mode === "interactive") return await p.evaluate(interactiveScript, options);
      if (mode === "anchors") return await p.evaluate(anchorsScript, options);
      if (mode === "present") return await p.evaluate(presentScript, options);
      if (mode === "chunks") return await p.evaluate(chunksScript, options);
      if (mode === "label") return await p.evaluate(labelScript, options);
      throw new Error(`readDom: unknown mode "${mode}"`);
    },

    async observeMutations({ mode = "start" } = {}) {
      return await requirePage().evaluate(deltaScript, { mode });
    },

    async axTree(options = {}) {
      return await requirePage().evaluate(axScript, options);
    },

    // Optional op — the eye. Draws the resolved box/rung on the live page; the delta observer
    // ignores it by its data-autobot-overlay root.
    async overlay(options = {}) {
      return await requirePage().evaluate(overlayScript, options);
    },

    async screenshot({ fullPage = false, selector, path } = {}) {
      const p = requirePage();
      const file = path || `${process.cwd()}/screenshots/${Date.now()}.png`;
      if (selector) {
        const loc = p.locator(selector).first();
        if ((await loc.count()) === 0) return null;
        await loc.screenshot({ path: file });
      } else {
        await p.screenshot({ path: file, fullPage });
      }
      return file;
    },
  };
}

export default function playwrightAdapter({
  headless = true,
  channel = "chrome",
  launch = {},
} = {}) {
  let browser = null;
  let page = null;

  const ensurePage = async () => {
    if (page) return page;
    browser = await chromium.launch({ headless, channel, ...launch });
    page = await browser.newPage();
    // Follow a spawned tab — a target=_blank click's consequence lives in the child.
    page.context().on("page", (np) => (page = np));
    return page;
  };

  const requirePage = () => {
    if (!page) throw new Error("driver: no page yet — goto(url) first");
    return page;
  };

  return {
    name: "playwright",
    ...opsOver({ ensurePage, requirePage }),
    url: () => (page ? page.url() : null),

    async close() {
      if (browser) await browser.close();
      browser = null;
      page = null;
    },
  };
}
