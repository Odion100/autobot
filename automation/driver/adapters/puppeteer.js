// Adapter #1 — Puppeteer behind the driver interface. Today's hands, unchanged in what they
// do; what changed is that nothing above this file may name them. The page scripts are shared
// with every other adapter — this file only carries them into the page.
import puppeteer from "puppeteer";
import containersScript from "../pageScripts/containers.js";
import interactiveScript from "../pageScripts/interactive.js";
import anchorsScript from "../pageScripts/anchors.js";
import axScript from "../pageScripts/ax.js";
import deltaScript from "../pageScripts/delta.js";
import overlayScript from "../pageScripts/overlay.js";
import presentScript from "../pageScripts/present.js";
import labelScript from "../pageScripts/label.js";
import captureUserScript from "../pageScripts/captureUser.js";

// FOLLOW A SPAWNED TAB. A click on a target=_blank link puts the action's consequence in a
// child tab — staying on the opener means driving a page the story has left (measured
// 2026-12-05: an eBay listing opened its item page in a new tab and the engine kept reading
// the results). Only children OF THE DRIVEN PAGE are followed — the opener check is what
// keeps the user's own tabs out when the browser is a shared shell.
export function followSpawnedTabs(browser, getPage, setPage) {
  browser.on("targetcreated", async (t) => {
    try {
      const current = getPage();
      if (!current || t.type() !== "page" || t.opener() !== current.target()) return;
      const np = await t.page();
      if (np) setPage(np);
    } catch {}
  });
}

// The page-level ops over a puppeteer Page, shared with the attach adapter the same way
// playwright.js shares its opsOver — one implementation of the ops, two ways of getting a page
// (launch here, connect there).
export function opsOver({ ensurePage, requirePage }) {
  // An act SCROLLS ITS ELEMENT INTO VIEW first — a watcher sees where the hands are. Centered,
  // instant: the eye draws right after, and a smooth scroll would race it.
  const intoView = (p, selector) =>
    p.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) el.scrollIntoView({ block: "center", behavior: "instant" });
    }, selector);

  return {
    async click(selector) {
      const p = requirePage();
      await intoView(p, selector);
      await p.click(selector);
      return { clicked: selector };
    },

    // HOVER — some things only appear or become clickable on hover (menus, tooltips). Routed
    // through withDelta by the engine like any act, so whatever it reveals IS the returned delta.
    async hover(selector) {
      const p = requirePage();
      await intoView(p, selector);
      await p.hover(selector);
      return { hovered: selector };
    },

    // SELECT — a native <select> is not a click target; its options are chosen by value. Match
    // the option by VISIBLE TEXT (exact, then contains), fall back to value, set it and fire the
    // change event the page listens on. Answers which option it landed on, or null if none matched.
    async select(selector, option) {
      const p = requirePage();
      await intoView(p, selector);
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
      const p = requirePage();
      await intoView(p, selector);
      await p.type(selector, text, { delay: 20 });
      return { typed: selector };
    },

    // A key to whatever holds focus — Enter after a type is how a form submits. The old
    // engine carried pressKey; the first live drive re-learned why (an un-submittable search).
    async press(key) {
      await requirePage().keyboard.press(key);
      return { pressed: key };
    },

    // Viewport movement as a verb — to an element (centered), or by half-viewport pages the
    // way the old engine's scrollUp/scrollDown moved. Answers where the viewport landed.
    async scroll({ selector, direction = "down", multiple = 1 } = {}) {
      const p = requirePage();
      if (selector) {
        await intoView(p, selector);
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

    // Declarative reads — the mode picks the shared page script; no code crosses this line
    // from above.
    async readDom({ mode = "html", selector, ...options } = {}) {
      const p = requirePage();
      if (mode === "html") {
        if (selector) {
          const el = await p.$(selector);
          if (!el) return null;
          return await p.evaluate((e) => e.outerHTML, el);
        }
        return await p.content();
      }
      if (mode === "text") {
        if (selector) {
          const el = await p.$(selector);
          if (!el) return null;
          return await p.evaluate((e) => (e.innerText || e.textContent || "").trim(), el);
        }
        return await p.evaluate(() => document.body.innerText);
      }
      if (mode === "containers") return await p.evaluate(containersScript, options);
      if (mode === "interactive") return await p.evaluate(interactiveScript, options);
      if (mode === "anchors") return await p.evaluate(anchorsScript, options);
      if (mode === "present") return await p.evaluate(presentScript, options);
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

    // Optional op — learn from the user. Exposes a Node callback the page reports to, then installs
    // the capture-phase listeners (now, and on every future navigation). The callback round-trips
    // asynchronously, which is exactly why the engine's acting-guard holds briefly AFTER its own
    // act — a CDP click is a trusted event and otherwise indistinguishable from the human's.
    async watchUserActs(onAct) {
      const p = requirePage();
      try {
        await p.exposeFunction("__sv_onUserAct", (rec) => {
          try {
            onAct(rec);
          } catch {}
        });
      } catch {
        /* already exposed on this page — fine, re-installing the listener below is enough */
      }
      await p.evaluateOnNewDocument(captureUserScript); // survive navigations
      await p.evaluate(captureUserScript); // and the current document
      return { watching: true };
    },

    async unwatchUserActs() {
      try {
        await requirePage().evaluate(() => window.__sv_captureOff && window.__sv_captureOff());
      } catch {}
      return { watching: false };
    },

    async screenshot({ fullPage = false, selector, path } = {}) {
      const p = requirePage();
      const file = path || `${process.cwd()}/screenshots/${Date.now()}.png`;
      if (selector) {
        const el = await p.$(selector);
        if (!el) return null;
        await el.screenshot({ path: file });
      } else {
        await p.screenshot({ path: file, fullPage });
      }
      return file;
    },
  };
}

export default function puppeteerAdapter({
  headless = true,
  args = [],
  launch = {},
} = {}) {
  let browser = null;
  let page = null;

  const ensurePage = async () => {
    if (page) return page;
    browser = await puppeteer.launch({ headless, args, ...launch });
    page = (await browser.pages())[0] || (await browser.newPage());
    followSpawnedTabs(browser, () => page, (np) => (page = np));
    return page;
  };

  const requirePage = () => {
    if (!page) throw new Error("driver: no page yet — goto(url) first");
    return page;
  };

  return {
    name: "puppeteer",
    ...opsOver({ ensurePage, requirePage }),

    async goto(url) {
      const p = await ensurePage();
      await p.goto(url, { waitUntil: "domcontentloaded" });
      return { url: p.url() };
    },

    url: () => (page ? page.url() : null),

    async close() {
      if (browser) await browser.close();
      browser = null;
      page = null;
    },
  };
}
