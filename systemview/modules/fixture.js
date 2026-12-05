// Plugin fixture verbs — test-side logic a spec's Before/After calls, extended onto the Plugin
// module. A disposable page the automation specs stand on: fixture() serves (or swaps) the html
// at one local port, which is what lets a replay spec BREAK the page between record and replay
// without anything touching a page anybody uses. A facilitator, deliberately dumb: it serves
// what it is handed and reports what it did — a red through here is the page or the engine,
// never a judgment this file made.
import { createServer } from "http";

const PORT = Number(process.env.AUTOMATION_FIXTURE_PORT) || 7390;

let server = null;
let html = "<html><body>fixture: nothing set</body></html>";

const PAGES = {
  // One storefront, the shape every automation spec reads: repeated listings (the two-level
  // query's case), a counter the add button drives, a dead button, a search box.
  storefront: `<html><body>
    <div id="listings">
      <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add to cart</button></div>
      <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>
    </div>
    <span id="n">0</span>
    <button id="dead">Dead button</button>
    <input id="q" placeholder="Search products" />
  </body></html>`,
  // The storefront REORDERED — the listings swap places, skus intact, so every nth-of-type path
  // now points at the other product. The anchored-healing spec's page.
  reordered: `<html><body>
    <div id="listings">
      <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>
      <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add to cart</button></div>
    </div>
    <span id="n">0</span>
    <button id="dead">Dead button</button>
    <input id="q" placeholder="Search products" />
  </body></html>`,
  // The same storefront with the add handler GONE — the deploy that killed the button, for replay.
  broken: `<html><body>
    <div id="listings">
      <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add">Add to cart</button></div>
      <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>
    </div>
    <span id="n">0</span>
    <button id="dead">Dead button</button>
    <input id="q" placeholder="Search products" />
  </body></html>`,
};

export default {
  // Serve a named page (or raw html) at the fixture port. Calling it again SWAPS what the same
  // url serves — the mechanism replay's divergence case stands on.
  async fixture({ page, rawHtml } = {}) {
    html = rawHtml || PAGES[page] || PAGES.storefront;
    if (!server) {
      server = createServer((_q, r) => {
        r.setHeader("content-type", "text/html");
        r.end(html);
      });
      await new Promise((resolve) => server.listen(PORT, resolve));
    }
    return { url: `http://localhost:${PORT}/`, serving: page || (rawHtml ? "raw" : "storefront") };
  },

  async fixtureOff() {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
    return { off: true };
  },
};
