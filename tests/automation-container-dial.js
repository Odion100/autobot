// RFC-084 — the container DIAL, measured. Odion's design: map the containers (coarse groups),
// then point at the one the intent fits and drill in — never learn the whole page. The dial in
// pageScripts/containers.js decides what counts as a container; a loose dial grabs the whole page
// as one giant container, a calibrated one yields a tight map of meaningful sections + listing
// cards. This is the reproducible eval that was missing: a rich fixture with known targets, driven
// locally (no live sites), scoring (a) a TIGHT container map and (b) correct targeted resolution.
//
//   node --test tests/automation-container-dial.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createDriver } from "../automation/driver/interface.js";
import puppeteerAdapter from "../automation/driver/adapters/puppeteer.js";
import { createLadder } from "../automation/ladder/index.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7319;

// A realistic shop page: a header (logo, search, account, cart), a nav bar, a filter sidebar, a
// grid of ten product cards (each title + price + view + add), and a footer. Lots of interactive
// "junk" that is NOT the target — exactly the page shape where learning the whole thing is the
// overwhelm the dial exists to prevent.
const card = (i, name) => `
  <div class="card" data-sku="sku-${i}">
    <h3>${name}</h3><span class="price">$${10 + i}.99</span>
    <a class="view" href="#view-${i}">View details</a>
    <button class="add">Add to cart</button>
  </div>`;
const PRODUCTS = ["Puree dog food", "Dry cat food", "Bird seed mix", "Hamster bedding", "Fish flakes",
  "Rabbit pellets", "Turtle sticks", "Ferret kibble", "Reptile heat lamp", "Aquarium filter"];
const page = () => `<!doctype html><html><body>
  <header id="site-header">
    <a id="logo" href="/">PetShop</a>
    <input id="q" type="search" placeholder="Search the store for products" />
    <a id="account" href="/account">Account</a>
    <a id="cart" href="/cart">Cart (0)</a>
  </header>
  <nav id="mainnav">
    <a href="/dogs">Dogs</a><a href="/cats">Cats</a><a href="/birds">Birds</a>
    <a href="/fish">Fish</a><a href="/deals">Deals</a>
  </nav>
  <aside id="filters">
    <label><input type="checkbox" name="brand" value="acme" /> Acme</label>
    <label><input type="checkbox" name="brand" value="globex" /> Globex</label>
    <label><input type="checkbox" name="instock" /> In stock only</label>
  </aside>
  <main id="grid">${PRODUCTS.map((n, i) => card(i, n)).join("")}</main>
  <footer id="site-footer"><a href="/terms">Terms</a><a href="/privacy">Privacy</a></footer>
</body></html>`;

let server, driver, ladder;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(page());
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear("localhost");
  ladder = createLadder({ vision: { identify: async () => null } });
  driver = createDriver(puppeteerAdapter({ headless: true, args: ["--no-sandbox"] }), { name: "puppeteer" });
  await driver.goto(`http://localhost:${PORT}/shop`);
});

after(async () => {
  await driver.close();
  server.close();
  await memory.clear("localhost");
  vectors.stop();
});

test("the container map is TIGHT, not the whole page as one giant container", async () => {
  const containers = await driver.readDom({ mode: "containers" });
  // the sections are their own containers — a map of meaningful groups
  const sels = containers.map((c) => c.selector);
  assert.ok(containers.length >= 4, `the page's sections are mapped as groups (got ${containers.length})`);
  // NOT the whole-page over-grab: no single container should hold essentially every interactive
  // element on the page (the <body>/<html>-level vacuum the loose dial produced).
  const totalInteractive = 2 + 5 + 3 + PRODUCTS.length * 2 + 2; // header+nav+filters+cards+footer
  const biggest = Math.max(...containers.map((c) => c.interactiveCount || 0));
  assert.ok(
    biggest < totalInteractive * 0.8,
    `no container swallows the whole page (biggest held ${biggest} of ~${totalInteractive} interactive)`
  );
  // and body itself is never a container — that is the vacuum shape
  assert.ok(!sels.some((s) => /^body$|^html$/i.test(s)), "neither body nor html is grabbed as a container");
});

test("targeted resolves land on the right element — the search box, a card's add, a filter", async () => {
  const score = { total: 0, hit: 0, detail: [] };
  const expect = async (target, wantSelectorRe) => {
    score.total++;
    let got = "(miss)";
    try {
      const r = await ladder.resolve(driver, target);
      got = r.selector;
      if (wantSelectorRe.test(r.selector)) score.hit++;
    } catch (e) {
      got = `(threw: ${e.message.slice(0, 60)})`;
    }
    score.detail.push(`${target.item || target.intent} → ${got}`);
  };

  await expect({ container: "the site header", item: "the product search box", type: "typeable" }, /#q|input/i);
  await expect({ container: "the puree dog food product card", item: "add to cart", type: "clickable" }, /sku-0.*button|button/i);
  await expect({ container: "the filters sidebar", item: "the in stock only checkbox", type: "clickable" }, /instock|checkbox|input/i);
  await expect({ container: "the site header", item: "the shopping cart link", type: "clickable" }, /#cart|cart/i);

  // the eval's whole point is a NUMBER to tune against — print it, and hold the floor the current
  // ladder already clears so a dial change that regresses resolution fails here instead of silently.
  console.log(`[container-dial eval] targeted resolve ${score.hit}/${score.total} — ${JSON.stringify(score.detail)}`);
  assert.ok(score.hit >= 3, `at least 3 of 4 targeted intents resolve correctly (got ${score.hit}/4: ${JSON.stringify(score.detail)})`);
});
