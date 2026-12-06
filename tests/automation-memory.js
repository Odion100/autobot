// RFC-084 slice 3 — domain memory on the harness vector store, with REAL local embeddings
// (the same bge model the agent store runs). No Chroma anywhere in this path.
// node --test tests/automation-memory.js
import { test, after } from "node:test";
import assert from "node:assert/strict";
import memory, { parseDomain } from "../automation/memory/index.js";
import vectors from "../../autobot/electron/apps/vectors.cjs";

const DOMAIN = "spec-petstore_example_com"; // spec-scoped, disposable — never a real domain's memory

after(async () => {
  await memory.clear(DOMAIN);
  vectors.stop();
});

test("parseDomain normalizes a url to a collection-safe domain", () => {
  assert.equal(parseDomain("https://www.petstore.example.com/products?q=1"), "petstore_example_com");
  assert.equal(parseDomain("not a url"), "not a url".replace(/\./g, "_") ? "not a url" : null);
});

test("selectors save and come back by TWO-LEVEL intent — container scopes the repeated item", async () => {
  await memory.saveSelectors(DOMAIN, [
    {
      elementName: "Add to cart",
      elementFunctionality: "adds the puree dog food to the shopping cart",
      containerName: "puree dog food listing",
      containerFunctionality: "the product card for puree dog food",
      container: "#listings .listing:nth-of-type(1)",
      subSelector: "button.add",
      anchors: "[data-sku='dog-1']",
      selector: "#listings .listing:nth-of-type(1) button.add",
      type: "clickable",
      positionRefresh: "dynamic",
    },
    {
      elementName: "Add to cart",
      elementFunctionality: "adds the dry cat food to the shopping cart",
      containerName: "dry cat food listing",
      containerFunctionality: "the product card for dry cat food",
      container: "#listings .listing:nth-of-type(2)",
      subSelector: "button.add",
      anchors: "[data-sku='cat-1']",
      selector: "#listings .listing:nth-of-type(2) button.add",
      type: "clickable",
      positionRefresh: "dynamic",
    },
  ]);

  const hits = await memory.searchSelectors(DOMAIN, "the puree dog food listing, its add to cart", 2);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].meta.container, "#listings .listing:nth-of-type(1)", "the container level disambiguates the repeated item");
  assert.equal(hits[0].meta.kind, "selector");
});

test("the container→interactive map is remembered per domain and inflates whole", async () => {
  await memory.saveContainers(DOMAIN, [
    {
      selector: "#listings",
      containerName: "product listings",
      containerFunctionality: "the grid of product cards",
      positionRefresh: "dynamic",
      interactive: [
        { subSelector: ".listing:nth-of-type(1) button.add", innerText: "Add to cart" },
        { subSelector: ".listing:nth-of-type(2) button.add", innerText: "Add to cart" },
      ],
    },
  ]);
  const containers = await memory.getContainers(DOMAIN);
  assert.equal(containers.length, 1);
  assert.equal(containers[0].interactive.length, 2, "the interactive map survives the round trip");

  const found = await memory.searchContainers(DOMAIN, "the grid of products for sale", 1);
  assert.equal(found[0].meta.selector, "#listings");
});

test("selectors and containers live in ONE collection, filtered by kind — never cross-answering", async () => {
  const sels = await memory.getSelectors(DOMAIN);
  const cons = await memory.getContainers(DOMAIN);
  assert.ok(sels.every((s) => s.kind === "selector"));
  assert.ok(cons.every((c) => c.kind === "container"));
  const hits = await memory.searchSelectors(DOMAIN, "the grid of product cards", 5);
  assert.ok(hits.every((h) => h.meta.kind === "selector"), "a selector search never returns a container");
});

test("searchLive embeds live content temporarily, answers, and leaves nothing behind", async () => {
  const hits = await memory.searchLive(
    DOMAIN,
    [
      { text: "Home: navigate to the homepage", meta: { selector: "nav a:nth-of-type(1)" } },
      { text: "Add to cart: adds puree dog food to the cart", meta: { selector: "button.add" } },
      { text: "Search products: the product search box", meta: { selector: "#search" } },
    ],
    "put the puree dog food in my basket",
    1
  );
  assert.equal(hits[0].meta.selector, "button.add");
  const leftovers = vectors
    .collections()
    .filter((c) => c.collection.includes("-live"));
  assert.equal(leftovers.length, 0, "the working embed is dropped after the search");
});

test("domains() lists the learned world — automation collections only, scratch excluded", async () => {
  const mem = memory;
  await mem.saveSelectors("domains_test_example_com", [
    { container: "nav", subSelector: "a", selector: "nav > a", elementName: "home", elementFunctionality: "clickable — home", type: "clickable" },
  ]);
  const domains = await mem.domains();
  const mine = domains.find((d) => d.domain === "domains_test_example_com");
  assert.ok(mine, "the saved domain is listed");
  assert.equal(mine.selectors, 1);
  assert.equal(mine.containers, 0);
  assert.ok(!domains.some((d) => d.domain.endsWith("-live")), "scratch embeds are not domains");
  await mem.clear("domains_test_example_com");
});

test("getSelectors carries a storeId, and removeSelectors drops ONE by it — the panel's per-selector forget", async () => {
  const DOM = "prune_test_example_com";
  await memory.clear(DOM);
  await memory.saveSelectors(DOM, [
    { container: "#a", subSelector: "button", selector: "#a button", elementName: "keep me", elementFunctionality: "clickable — keep", type: "clickable" },
    { container: "#b", subSelector: "button", selector: "#b button", elementName: "drop me", elementFunctionality: "clickable — drop", type: "clickable" },
  ]);
  const before = await memory.getSelectors(DOM);
  assert.equal(before.length, 2);
  assert.ok(before.every((s) => typeof s.storeId === "string" && s.storeId.startsWith("sel:")), "each selector carries its storeId");

  const drop = before.find((s) => s.elementName === "drop me");
  await memory.removeSelectors(DOM, [drop.storeId]);

  const after = await memory.getSelectors(DOM);
  assert.equal(after.length, 1, "exactly one selector was removed");
  assert.equal(after[0].elementName, "keep me", "the other selector is untouched");
  await memory.clear(DOM);
});

// ---- THE CONTAINER-FIRST RULE, ENFORCED AT THE DOOR ------------------------------------------
// Odion's correction, 2026-12-06: in this system there is NO finding an element outside a
// container — every element is resolved WITHIN one. So there is no storing one either, and the
// guarantee lives here rather than in each caller, because every write path comes through this
// function and a rule enforced at the door cannot be forgotten by the next path somebody adds.
test("a containerless element cannot be stored — the door refuses it, loudly", async () => {
  const DOM = "container_rule_example_com";
  await memory.clear(DOM);

  const warnings = [];
  const realWarn = console.warn;
  console.warn = (...a) => warnings.push(a.join(" "));
  let res;
  try {
    res = await memory.saveSelectors(DOM, [
      // the good one
      { container: "div.auth-card", subSelector: "input", selector: "input#password",
        elementName: "the password field", elementFunctionality: "typeable", type: "typeable" },
      // no container at all — what the a11y rung used to return before it named its container
      { container: "", subSelector: "", selector: "input#orphan", elementName: "an orphan", type: "typeable" },
      { subSelector: "", selector: "input#missing", elementName: "no container key at all", type: "typeable" },
      // ...and THE PAGE WEARING A CONTAINER'S CLOTHES, which is the shape actually found in the
      // live store: a real-looking record whose container is the app's mount node.
      { container: "div#root", subSelector: "> div > button", selector: "button#submit", elementName: "log in", type: "clickable" },
      { container: "div#react-app", subSelector: "> a", selector: "a#link", elementName: "a sidebar link", type: "clickable" },
      { container: "body", subSelector: "> button", selector: "button#b", elementName: "a button", type: "clickable" },
    ]);
  } finally {
    console.warn = realWarn;
  }

  assert.equal(res.saved, 1, "only the element with a real container was stored");
  assert.equal(res.refused, 5, "the orphan, the missing key and the three page-roots were refused");

  const stored = await memory.getSelectors(DOM);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].selector, "input#password");

  // A SILENT DROP WOULD HIDE THE BUG THIS RULE EXISTS TO CATCH — a refusal means some rung
  // resolved an element without a container, and the engine would merely look like it failed
  // to learn.
  assert.equal(warnings.length, 1, "the refusal is reported, not swallowed");
  assert.match(warnings[0], /refused 5 containerless/, warnings[0] || "(no warning)");

  await memory.clear(DOM);
});
