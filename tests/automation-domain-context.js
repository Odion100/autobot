// RFC-084 slice 9 — domain context composed by the ENGINE: remembered affordances, or a live
// search of meaning against the page. node --test tests/automation-domain-context.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7355;
const PAGE = `
<html><body>
  <div id="listings">
    <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><button class="add">Add to cart</button></div>
    <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><button class="add">Add to cart</button></div>
  </div>
  <!-- IN A HEADER, not loose under body. An element whose only ancestor is the document has no
       container, and this engine resolves and learns elements WITHIN containers (Odion's rule,
       2026-12-06) — so a floating control is a page shape the design excludes, and it is not the
       shape any real storefront has. -->
  <header id="site-header">
    <input id="q" placeholder="Search products" />
    <a id="cart" href="/cart">Cart</a>
  </header>
</body></html>`;

let server;
let engine;

before(async () => {
  server = createServer((_q, r) => {
    r.setHeader("content-type", "text/html");
    r.end(PAGE);
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear("localhost");
  engine = createEngine({});
});

after(async () => {
  await engine.close();
  server.close();
  await memory.clear("localhost");
  vectors.stop();
});

test("no page yet → onPage false, and no browser is started to answer it", async () => {
  const ctx = await engine.domainContext({});
  assert.equal(ctx.onPage, false);
  assert.equal(engine.state().live, false, "asking where you are never launches a browser");
});

test("REMEMBERED: after identify, domain context carries the url, domain and learned affordances", async () => {
  await engine.goto(`http://localhost:${PORT}/`);
  await engine.identify({});
  const ctx = await engine.domainContext({});
  assert.equal(ctx.onPage, true);
  assert.equal(ctx.source, "remembered");
  assert.equal(ctx.domain, "localhost");
  assert.ok(ctx.known.containers >= 1 && ctx.known.selectors >= 3);
  assert.ok(ctx.affordances.some((a) => /Add to cart/.test(a.name)));
});

test("REMEMBERED is CHECKED AGAINST THE PAGE — a learned element not on this page is not inserted", async () => {
  // a real element that IS on the page, and a remembered one that is NOT (a page it learned
  // elsewhere on the domain). Only the present one may be surfaced.
  await memory.saveSelectors("localhost", [
    { container: "#gone", subSelector: "button", selector: "#gone > button.vanished", elementName: "Checkout", elementFunctionality: "clickable — Checkout", containerName: "a cart page that is not open", type: "clickable" },
  ]);
  const ctx = await engine.domainContext({});
  assert.ok(ctx.affordances.some((a) => /Add to cart/.test(a.name)), "what is on the page is surfaced");
  assert.ok(!ctx.affordances.some((a) => /Checkout/.test(a.name)), "what the domain learned ELSEWHERE is not");
  assert.ok(ctx.onThisPage < ctx.known.selectors, "the honest ratio: fewer on this page than the domain knows");
});

test("LIVE: a query searches meaning against the page as it is right now", async () => {
  const ctx = await engine.domainContext({ query: "put the puree dog food in my basket" });
  assert.equal(ctx.source, "live");
  assert.ok(ctx.hits.length >= 1);
  const top = ctx.hits[0];
  assert.match(top.meta.container || "", /dog|listing/i, "the live search lands in the dog listing");
});
