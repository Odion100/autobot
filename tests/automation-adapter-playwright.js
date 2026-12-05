// RFC-084 slice 5 — the Playwright adapter mounted in place of Puppeteer: the SAME brain
// (interface, page scripts, ladder) resolves and acts through the other hands. This is
// c-adapter-agnostic exercised for real. node --test tests/automation-adapter-playwright.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7322;
const PAGE = `
<html><body>
  <div id="listings">
    <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add to cart</button></div>
    <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>
  </div>
  <span id="n">0</span>
  <input id="q" placeholder="Search products" />
</body></html>`;

let server;
let engine;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(PAGE);
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear("localhost");
  engine = createEngine({ adapter: "playwright", headless: true });
});

after(async () => {
  await engine.close();
  server.close();
  await memory.clear("localhost");
  vectors.stop();
});

test("the engine reports the swapped adapter", async () => {
  await engine.goto(`http://localhost:${PORT}/`);
  const state = engine.state();
  assert.equal(state.adapter, "playwright");
  assert.equal(state.live, true);
});

test("the same declarative reads answer through the other hands", async () => {
  const text = await engine.read({ selector: "#n", mode: "text" });
  assert.equal(text, "0");
  const containers = await engine.read({ mode: "containers" });
  assert.ok(containers.length >= 2, "container discovery (incl. repeated siblings) runs unchanged");
  assert.ok(containers.some((c) => c.repeatedSibling), "per-listing containers emitted");
});

test("verbs act through the swapped adapter — a click changes the live page", async () => {
  await engine.click({ selector: "#listings .listing[data-sku='dog-1'] button.add" });
  assert.equal(await engine.read({ selector: "#n", mode: "text" }), "1");
  await engine.type({ selector: "#q" }, "puree");
});

test("the LADDER resolves an intent through the swapped adapter — identify, then a memory hit", async () => {
  const learned = await engine.identify({});
  assert.ok(learned.containers >= 1);

  const hit = await engine.resolve({
    container: "the puree dog food product listing",
    item: "add the puree dog food to the cart",
    type: "clickable",
  });
  assert.ok(hit.selector, "the intent resolved");
  assert.ok(["memory", "container", "structural"].includes(hit.rung));

  const before = await engine.read({ selector: "#n", mode: "text" });
  await engine.click({
    container: "the puree dog food product listing",
    item: "add the puree dog food to the cart",
    type: "clickable",
  });
  const after = await engine.read({ selector: "#n", mode: "text" });
  assert.equal(Number(after), Number(before) + 1, "the intent-resolved click acted on the right element");
});

test("the delta observer runs in-page identically", async () => {
  const d = engine.driver();
  await d.observeMutations({ mode: "start" });
  await engine.click({ selector: "#listings .listing[data-sku='dog-1'] button.add" });
  const delta = await d.observeMutations({ mode: "collect" });
  assert.equal(delta.changed, true);
});
