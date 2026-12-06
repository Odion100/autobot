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

// ---- DYNAMIC MEMORY AGES OUT ------------------------------------------------------------------
// A static selector is permanent structure and is trusted forever. A dynamic one describes a
// listing, a feed row, a search result — true of the page the day it was learned, and the page has
// moved on since. Nothing expired them, so a domain's memory only ever grew and the dead records
// kept being scored against every new intent.
test("a dynamic selector nothing has touched ages out on revisit — a static one never does", async () => {
  const DOM = "expiry_example_com";
  await memory.clear(DOM);
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();

  await memory.saveSelectors(DOM, [
    { container: "div.listings", subSelector: "> button", selector: "#old-listing", elementName: "an old listing's add button",
      type: "clickable", positionRefresh: "dynamic", seenAt: now - 20 * DAY },
    { container: "div.listings", subSelector: "> button:nth-of-type(2)", selector: "#fresh-listing", elementName: "a listing seen yesterday",
      type: "clickable", positionRefresh: "dynamic", seenAt: now - 1 * DAY },
    { container: "nav#main", subSelector: "> a", selector: "#home", elementName: "the home link",
      type: "clickable", positionRefresh: "static", seenAt: now - 400 * DAY },
  ]);
  assert.equal((await memory.getSelectors(DOM)).length, 3);

  const { swept } = await memory.sweepDynamics(DOM, { ttlMs: 14 * DAY, now });
  assert.equal(swept, 1, "exactly the stale dynamic one went");

  const left = (await memory.getSelectors(DOM)).map((s) => s.selector).sort();
  // THE STATIC ONE IS 400 DAYS OLD AND STAYS. Permanent structure does not rot, and sweeping it
  // would throw away the cheapest, most reliable memory the engine has.
  assert.deepEqual(left, ["#fresh-listing", "#home"]);
  await memory.clear(DOM);
});

test("one miss is a bad day, two is a record that describes nothing — and a sighting resets both", async () => {
  const DOM = "misses_example_com";
  await memory.clear(DOM);
  const rec = {
    container: "div.listings", subSelector: "> button", selector: "#gone",
    elementName: "a listing that has since gone", type: "clickable", positionRefresh: "dynamic",
  };
  await memory.saveSelectors(DOM, [rec]);

  // ONE MISS KEEPS IT. A page half-loaded, a logged-out view or an applied filter all look like
  // this, and forgetting on the first failure would throw away good memory on a bad day.
  const first = await memory.noteMiss(DOM, rec);
  assert.equal(first.forgotten, false);
  assert.equal(first.misses, 1);
  const after1 = await memory.getSelectors(DOM);
  assert.equal(after1.length, 1, "still remembered after one miss");
  assert.equal(after1[0].misses, 1, "but the miss is on the record");

  // A SIGHTING CLEARS IT — this is what the ladder writes back on a successful heal, and it is
  // what stops a selector that works from creeping toward removal over months.
  await memory.saveSelectors(DOM, [{ ...after1[0], misses: 0 }]);
  assert.equal((await memory.getSelectors(DOM))[0].misses, 0, "a sighting resets the count");

  // ...and two CONSECUTIVE misses remove it.
  await memory.noteMiss(DOM, { ...after1[0], misses: 0 });
  const second = await memory.noteMiss(DOM, { ...after1[0], misses: 1 });
  assert.equal(second.forgotten, true);
  assert.equal((await memory.getSelectors(DOM)).length, 0, "the record is gone");

  // A STATIC RECORD IS NEVER NOTED — it is trusted by definition; its absence today is the page's
  // state, not evidence against the memory.
  await memory.saveSelectors(DOM, [{ ...rec, selector: "#nav", positionRefresh: "static" }]);
  const noted = await memory.noteMiss(DOM, { ...rec, selector: "#nav", positionRefresh: "static" });
  assert.equal(noted.noted, false);
  assert.equal((await memory.getSelectors(DOM)).length, 1, "the static record is untouched");
  await memory.clear(DOM);
});

test("every saved selector carries the clock the sweep reads", async () => {
  const DOM = "seenat_example_com";
  await memory.clear(DOM);
  const before = Date.now();
  await memory.saveSelectors(DOM, [
    { container: "div.card", subSelector: "> button", selector: "#b", elementName: "a button", type: "clickable" },
  ]);
  const [s] = await memory.getSelectors(DOM);
  assert.ok(Number(s.seenAt) >= before, "seenAt is stamped on write, not left undefined");
  assert.equal(s.misses, 0, "and a fresh record has missed nothing");
  await memory.clear(DOM);
});

// THE ONE THAT WOULD HAVE WIPED A LIVE STORE. Every selector learned before `seenAt` existed has
// none, and reading a missing stamp as 0 makes it epoch-old. The first sweep would then have
// removed a whole domain's memory — weeks of learning — on an ordinary goto, which is exactly the
// destructive move nobody asked for.
test("records learned before the clock existed are grandfathered, never swept as ancient", async () => {
  const DOM = "grandfather_example_com";
  await memory.clear(DOM);
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();

  // WRITTEN STRAIGHT TO THE STORE, past saveSelectors — the door stamps every record now, so the
  // only way to build the legacy shape is to bypass it. This is the real thing the live store
  // holds, not a polite stand-in for it.
  await vectors.upsert(memory.collectionOf(DOM), [
    {
      id: "sel:div.listings::> button",
      text: "the listings: → learned weeks ago:",
      meta: {
        kind: "selector", container: "div.listings", subSelector: "> button", selector: "#legacy",
        elementName: "learned weeks ago", type: "clickable", positionRefresh: "dynamic",
        // no seenAt — this is the whole point
      },
    },
  ]);
  const [stripped] = await memory.getSelectors(DOM);
  assert.ok(!Number(stripped.seenAt), "fixture is genuinely undated");

  // sweep with a ttl that would doom anything read as epoch-old
  const res = await memory.sweepDynamics(DOM, { ttlMs: 14 * DAY, now });
  assert.equal(res.swept, 0, "nothing was swept on the first sight of an undated record");
  const after = await memory.getSelectors(DOM);
  assert.equal(after.length, 1, "the legacy record survived its first sweep");
  assert.ok(Number(after[0].seenAt) > 0, "and it now carries a clock, starting from today");
  await memory.clear(DOM);
});
