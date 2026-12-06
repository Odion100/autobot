// The ATTACH adapter — RFC-084 slice 7's seam. Instead of launching a browser, connect over CDP
// to one that already exists: the Electron shell (remote-debugging-port, :9223 by default). The
// page this drives is a REAL TAB in his window — which is what makes the split-screen surface
// co-driven for free: he drives it by hand because it is his tab; the engine drives it over CDP;
// neither locks the other out.
//
// Puppeteer's connect carries this, NOT playwright's connectOverCDP — measured 2026-12-05 against
// the live shell: playwright initializes every target up front and hung 30s on a shell carrying
// many windows/webviews (the near-empty smoke shell passed, which is what hid it); puppeteer
// attaches per-target lazily and connected in 26ms. The ops are the same opsOver the launch
// adapter uses — one implementation, two ways of getting a page.
//
// close() DISCONNECTS, never closes: the browser is his window. (puppeteer.connect makes that
// distinction explicit — disconnect() detaches, close() would close HIS browser. Never close().)
import puppeteer from "puppeteer";
import { opsOver, followSpawnedTabs } from "./puppeteer.js";

export default function attachAdapter({
  browserURL = `http://127.0.0.1:${process.env.AUTOBOT_CDP_PORT || "9223"}`,
  matchUrl,
  timeoutMs = 10000,
} = {}) {
  let browser = null;
  let page = null;

  const findPage = async () => {
    // NEWEST match wins. Staging can leave more than one tab on the same url, and the one the
    // user is looking at is the one staged last — binding the first match drove a background
    // tab while the visible one sat still (measured 2026-12-05, three staged HN tabs).
    const pages = await browser.pages();
    for (let i = pages.length - 1; i >= 0; i--)
      if (!matchUrl || pages[i].url().startsWith(matchUrl)) return pages[i];
    return null;
  };

  const ensurePage = async () => {
    if (page && !page.isClosed()) return page;
    if (!browser || !browser.isConnected()) {
      // protocolTimeout: 30s — the LIVE hang site. The default is 180s, so a click (or any CDP
      // command) that wedged on the co-driven tab mid-redirect sat for 3 minutes (measured
      // 2026-12-06, DigitalOcean login). This caps every command on the attached browser; the
      // click op above already fails much faster, this is the backstop for the rest.
      browser = await puppeteer.connect({ browserURL, defaultViewport: null, protocolTimeout: 30_000 });
      // Children of the DRIVEN tab only — the opener check is what keeps his own tabs out.
      followSpawnedTabs(browser, () => page, (np) => (page = np));
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      page = await findPage();
      if (page) return page;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(
      `attach: no page matching ${JSON.stringify(matchUrl || "(any)")} in the browser at ${browserURL} within ${timeoutMs}ms`
    );
  };

  const requirePage = () => {
    if (!page || page.isClosed()) throw new Error("attach: no page attached yet — goto(url) first");
    return page;
  };

  const ops = opsOver({ ensurePage, requirePage });

  return {
    name: "attach",
    ...ops,

    // goto on an attached page: find the tab first, then navigate IT. If the tab is already on
    // the target url, finding it IS the navigation.
    async goto(url) {
      const p = await ensurePage();
      if (p.url() !== url) await p.goto(url, { waitUntil: "domcontentloaded" });
      return { url: p.url() };
    },

    url: () => (page && !page.isClosed() ? page.url() : null),

    async close() {
      if (browser && browser.isConnected()) browser.disconnect(); // detach; the shell lives on
      browser = null;
      page = null;
    },
  };
}
