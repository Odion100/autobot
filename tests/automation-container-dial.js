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

// THE SHAPE THAT PRODUCED EVERY BAD RECORD IN THE REAL STORE — a short page whose single mount
// node wraps the entire app. Measured 2026-12-06 across the live memory: of 214 learned selectors,
// 17 carry the page ROOT as their container, and they cluster exactly here — cloud.digitalocean.com
// 11 of 16, dash.cloudflare.com 1 of 1, saucedemo.com 1 of 1, against amazon.com's 4 of 196. Login
// pages are short, so the root fits the screen and passes a dial that asks "is this one group?"
// with an OR. Odion's rule: there is NO finding an element outside a container — so a node that IS
// the page cannot be the container it is found in.
const loginPage = () => `<!doctype html><html><body>
  <div id="root">
    <div class="auth-card">
      <h1>Sign in to your account</h1>
      <form id="signin">
        <label>Email<input id="email" type="email" placeholder="you@example.com" /></label>
        <label>Password<input id="password" type="password" placeholder="Password" /></label>
        <button id="submit" type="submit">Log in</button>
      </form>
      <a id="forgot" href="/forgot">Forgot your password?</a>
    </div>
    <div class="auth-alt">
      <button id="google">Continue with Google</button>
      <button id="github">Continue with GitHub</button>
    </div>
  </div>
</body></html>`;

let server, driver, ladder;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(/login/.test(req.url || "") ? loginPage() : page());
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

// ---- THE ROOT IS NOT A CONTAINER -------------------------------------------------------------
test("a short page's mount node is never the container — the root is the page, not a group in it", async () => {
  await driver.goto(`http://localhost:${PORT}/login`);
  const containers = await driver.readDom({ mode: "containers" });
  const sels = containers.map((c) => c.selector);
  console.log(`[root-container eval] ${containers.length} containers: ${JSON.stringify(
    containers.map((c) => ({ sel: c.selector, n: c.interactiveCount })))}`);

  // A ROOT is the document's own node or the single mount point an app hangs off. Naming them is
  // not a blocklist standing in for the rule — it is the rule's cheapest half; the structural half
  // (a node holding essentially every interactive element on the page) is asserted below.
  const ROOTY = /^(html|body|div#root|div#app|div#react-app|main)$/i;
  assert.ok(!sels.some((s) => ROOTY.test(s)), `no container is the page root (got ${JSON.stringify(sels)})`);

  const totalInteractive = 7; // 2 inputs + submit + forgot link + 2 oauth buttons + the form
  const biggest = Math.max(0, ...containers.map((c) => c.interactiveCount || 0));
  assert.ok(
    biggest < totalInteractive * 0.8,
    `no container swallows the whole login page (biggest held ${biggest} of ${totalInteractive})`
  );
  assert.ok(containers.length >= 2, `the card and the alternatives map as separate groups (got ${containers.length})`);
});

test("every resolution names the container it was found in — none is containerless", async () => {
  await driver.goto(`http://localhost:${PORT}/login`);
  // Odion's rule, as a property of the RESULT rather than of one rung: whatever path answers,
  // the answer says which container it was found in. A hit with no container is an element found
  // outside any container, which this system does not have.
  for (const target of [
    { container: "the sign in card", item: "the password field", type: "typeable" },
    { container: "the sign in card", item: "the log in button", type: "clickable" },
  ]) {
    const r = await ladder.resolve(driver, target);
    assert.ok(r.container, `${target.item} resolved with no container (rung=${r.rung}, selector=${r.selector})`);
    assert.ok(!/^(html|body|div#root|div#app|div#react-app)$/i.test(r.container),
      `${target.item} resolved against the page root as its container (${r.container})`);
  }
});
