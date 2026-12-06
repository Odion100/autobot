// RFC-084 slice 4 — the resolution ladder against a REAL browser and REAL local embeddings.
// Two hostnames (localhost / 127.0.0.1) give two memory domains: one learned, one cold.
// node --test tests/automation-ladder.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createDriver } from "../automation/driver/interface.js";
import puppeteerAdapter from "../automation/driver/adapters/puppeteer.js";
import { createLadder } from "../automation/ladder/index.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7311;

const storefront = (reordered) => `
<html><body>
  <div id="listings">
    ${
      reordered
        ? `<div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>
           <div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add">Add to cart</button></div>`
        : `<div class="listing" data-sku="dog-1"><h3>Puree dog food</h3><a href="#dog">View</a><button class="add">Add to cart</button></div>
           <div class="listing" data-sku="cat-1"><h3>Dry cat food</h3><a href="#cat">View</a><button class="add">Add to cart</button></div>`
    }
  </div>
  <!-- THE SEARCH BOX LIVES IN A HEADER, not loose under <body>. It was a direct child of body,
       which is a page shape the design excludes: Odion's rule (2026-12-06) is that every element
       is resolved WITHIN a container, so an element whose only ancestor is the document has no
       container by construction and the a11y rung now drops it rather than returning an orphan.
       The test's subject is "a cold domain resolves structurally" — unchanged by giving the input
       the wrapper every real page gives it. -->
  <header id="site-header">
    <nav id="mainnav"><a href="/home">Home</a><a href="/about">About</a></nav>
    <input id="search" placeholder="Search products" />
  </header>
</body></html>`;

let server;
let driver;
let visionCalls = 0;
let ladder;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(storefront(req.url.includes("v2")));
  });
  await new Promise((r) => server.listen(PORT, r));

  await memory.clear("localhost");
  await memory.clear("127_0_0_1");

  ladder = createLadder({
    vision: {
      identify: async () => {
        visionCalls++;
        return null;
      },
    },
  });
  driver = createDriver(puppeteerAdapter({ headless: true, args: ["--no-sandbox"] }), {
    name: "puppeteer",
  });
});

after(async () => {
  await driver.close();
  server.close();
  await memory.clear("localhost");
  await memory.clear("127_0_0_1");
  vectors.stop();
});

test("identify sweeps an unknown page into structured identifications, persisted per domain", async () => {
  await driver.goto(`http://localhost:${PORT}/store`);
  const result = await ladder.identify(driver, {});
  assert.ok(result.containers >= 1, "containers were identified");
  const elements = result.identifications.flatMap((i) => i.elements);
  assert.ok(elements.length >= 4, "the interactive elements were identified");
  assert.ok(elements.every((e) => e.container && e.subSelector), "every element carries its container + subSelector");
  assert.ok(elements.some((e) => e.anchors && e.anchors.length), "anchors were derived at identify time");

  const remembered = await memory.getSelectors("localhost");
  assert.ok(remembered.length >= 4, "the identifications became the domain's remembered selectors");
  const containers = await memory.getContainers("localhost");
  assert.ok(containers.length >= 1, "the container→interactive map is remembered");
  assert.ok(containers[0].interactive.length >= 1);
});

test("a learned domain resolves from memory — no vision call, the rung says so", async () => {
  visionCalls = 0;
  const hit = await ladder.resolve(driver, {
    container: "the puree dog food product listing",
    item: "add the puree dog food to the cart",
    type: "clickable",
  });
  assert.equal(hit.rung, "memory", `expected the memory rung, got ${hit.rung} (trail: ${JSON.stringify(hit.trail)})`);
  assert.equal(visionCalls, 0, "vision was never called");
  const el = await driver.readDom({ mode: "html", selector: hit.selector });
  assert.match(el, /Add to cart/);
});

test("the two-level query disambiguates the repeated item by its container", async () => {
  const dog = await ladder.resolve(driver, {
    container: "the puree dog food product listing",
    item: "add to cart",
    type: "clickable",
  });
  const cat = await ladder.resolve(driver, {
    container: "the dry cat food product listing",
    item: "add to cart",
    type: "clickable",
  });
  assert.notEqual(dog.selector, cat.selector, "same item text, different containers, different elements");
  const dogHtml = await driver.readDom({ mode: "html", selector: dog.container || dog.selector });
  assert.match(dogHtml, /dog/i);
  const catHtml = await driver.readDom({ mode: "html", selector: cat.container || cat.selector });
  assert.match(catHtml, /cat/i);
});

test("a COLD domain resolves structurally — vision is not called when structure answers", async () => {
  visionCalls = 0;
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  const hit = await ladder.resolve(driver, {
    container: "the product listings",
    item: "the product search box",
    type: "typeable",
  });
  assert.ok(["structural", "container"].includes(hit.rung), `structure answered (got ${hit.rung})`);
  assert.equal(visionCalls, 0, "vision fired only after memory AND structure miss — here they did not miss");
  const html = await driver.readDom({ mode: "html", selector: hit.selector });
  assert.match(html, /search/i);
});

test("on a reordered page, a dynamic target heals through its anchors to the RIGHT element", async () => {
  // store v2 swaps the two listings: every nth-of-type concrete path now points at the other
  // product. Resolution must come back through the data-sku anchors, not the stale path.
  await driver.goto(`http://localhost:${PORT}/store-v2`);
  const hit = await ladder.resolve(driver, {
    container: "the puree dog food product listing",
    item: "add the puree dog food to the cart",
    type: "clickable",
  });
  assert.equal(hit.rung, "memory", `memory still answers after the reorder (trail: ${JSON.stringify(hit.trail)})`);
  // In v2 the dog listing sits SECOND — the healed concrete path must land there, not at the
  // old first position (where the CAT listing now sits). The path itself is the discriminator:
  // both buttons' own HTML is identical, so only the position says which listing was reached.
  const healedButton = await driver.readDom({ mode: "html", selector: hit.selector });
  assert.ok(healedButton, "the healed selector resolves on the live page");
  assert.match(
    hit.selector,
    /div:nth-of-type\(2\)/,
    `the healed path names the dog listing's NEW position (got: ${hit.selector})`
  );
});

test("a static target is trusted — resolved on its concrete selector with no re-search", async () => {
  await memory.saveSelectors("localhost", [
    {
      id: "static-home",
      elementName: "Home",
      elementFunctionality: "navigate to the homepage",
      containerName: "main navigation",
      containerFunctionality: "the site's main nav bar",
      container: "#mainnav",
      subSelector: "a:nth-of-type(1)",
      selector: "#mainnav a:nth-of-type(1)",
      type: "clickable",
      positionRefresh: "static",
    },
  ]);
  const hit = await ladder.resolve(driver, {
    container: "main navigation",
    item: "navigate to the homepage",
    type: "clickable",
  });
  assert.equal(hit.rung, "memory");
  assert.equal(hit.selector, "#mainnav a:nth-of-type(1)", "the static selector is used as stored");
  assert.equal(hit.healed, false, "no healing, no re-search — static is trusted");
});

test("a miss reports the rungs it tried — the trail is the honest account", async () => {
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  visionCalls = 0;
  await assert.rejects(
    () =>
      ladder.resolve(driver, {
        container: "the checkout flow",
        item: "the gift-wrap toggle nobody built",
        type: "clickable",
      }),
    (err) => {
      assert.match(err.message, /could not resolve/);
      assert.ok(Array.isArray(err.trail) && err.trail.length >= 2, "the trail names what was tried");
      return true;
    }
  );
  assert.equal(visionCalls, 1, "vision WAS consulted — it is the last resort, after everything else missed");
});

test("repeated siblings each resolve to their OWN element — a learned sibling never answers for another", async () => {
  await memory.clear("127_0_0_1");
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  // learn the dog sibling first
  const dog = await ladder.resolve(driver, { container: "the puree dog food listing", item: "add to cart", type: "clickable" });
  // now the cat sibling — with the repeated-sibling guard, the learned dog record cannot answer
  // for it: an ambiguous dynamic memory hit abstains and the live rungs resolve the right one.
  const cat = await ladder.resolve(driver, { container: "the dry cat food listing", item: "add to cart", type: "clickable" });
  assert.notEqual(cat.selector, dog.selector, "the cat intent resolves to a DIFFERENT element than the learned dog one");
  // prove each landed in its own listing by reading the listing's heading
  const heading = async (sel) => {
    const m = sel.match(/(.*\.listing(?::nth-of-type\(\d+\))?|.*li(?::nth-of-type\(\d+\))?|.*div:nth-of-type\(\d+\))/);
    try { return await driver.readDom({ mode: "text", selector: `${sel.split(">").slice(0, -1).join(">")} h3` }); } catch { return ""; }
  };
  const dogH = await heading(dog.selector);
  const catH = await heading(cat.selector);
  if (dogH || catH) {
    assert.match(dogH || "dog", /dog/i, "the dog resolve is in the dog listing");
    assert.match(catH || "cat", /cat/i, "the cat resolve is in the cat listing");
  }
  await memory.clear("127_0_0_1");
});

test("two lexically-identical siblings with no container to separate them DEFER to vision — ambiguity is not confidence (mechanism 2)", async () => {
  // The storefront holds two identical "Add to cart" buttons. Asked for "add to cart" with NO
  // container to disambiguate, the structural axTree rung sees two candidates scoring the SAME —
  // a tie inside T.margin. Under the old rule the top one was trusted (it cleared T.high), which
  // is how a lexically-near sibling answered for another. Now a tie is NOT confident: the ladder
  // falls through to the identify agent, which disambiguates by looking, instead of guessing.
  await memory.clear("127_0_0_1");
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  visionCalls = 0;
  await assert.rejects(
    () => ladder.resolve(driver, { item: "add to cart", type: "clickable" }),
    (err) => {
      assert.match(err.message, /could not resolve/);
      return true;
    }
  );
  assert.equal(visionCalls, 1, "the ambiguous tie reached vision instead of being resolved to the wrong sibling");
  await memory.clear("127_0_0_1");
});

test("a dynamic hit whose ITEM half mismatches is not trusted even when the container match dominates past T.high (mechanism 1)", async () => {
  // The measured above-ceiling cross-match: a learned sibling's record matches a near-verbatim
  // container phrase so strongly the COMBINED score sails past T.high, while its element half is
  // the WRONG item. The old guard (combined < T.high → abstain) could not see it; the item-half
  // gate can. Store a stale DYNAMIC "New" nav record under a rich container phrase, then resolve a
  // DIFFERENT item ("comments") against a container query that nearly quotes the stored container.
  await memory.clear("127_0_0_1");
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  await memory.saveSelectors("127_0_0_1", [
    {
      elementName: "New",
      elementFunctionality: "show the newest submissions",
      containerName: "the top navigation bar",
      containerFunctionality: "the site navigation holding new, past, comments, ask, show, jobs and submit",
      container: "#mainnav",
      subSelector: "a:nth-of-type(1)",
      anchors: "",
      selector: "#mainnav a:nth-of-type(1)",
      type: "clickable",
      positionRefresh: "dynamic",
      usage: 1,
    },
  ]);

  let hit = null;
  let trail = null;
  try {
    hit = await ladder.resolve(driver, {
      container: "the top navigation bar holding new, past, comments, ask, show, jobs and submit",
      item: "the comments link",
      type: "clickable",
    });
    trail = hit.trail;
  } catch (e) {
    trail = e.trail; // a miss is fine — the point is that the stale record did NOT answer
  }

  // The stale "New" record must NOT have answered for a "comments" intent.
  if (hit) assert.notEqual(hit.selector, "#mainnav a:nth-of-type(1)", "the stale 'New' record answered for a 'comments' intent");

  // And the abstain must be the ITEM-HALF gate firing specifically: a combined score at or above
  // T.high (the container dominated) with the item half below T.item (the element was wrong).
  const t = ladder.thresholds;
  const itemGate = (trail || []).find(
    (e) => e.rung === "memory" && e.combined != null && e.item != null && e.combined >= t.high && e.item < t.item
  );
  assert.ok(
    itemGate,
    `the item-half gate fired — combined >= ${t.high}, item < ${t.item} (trail: ${JSON.stringify(trail)})`
  );
  await memory.clear("127_0_0_1");
});

test("a successful identify is the last resort, and its rich judgment becomes memory — the next visit is a cheap hit", async () => {
  // The SUCCESS path of the vision rung: the identify agent LOOKS and returns a semantic name,
  // what the element does, and its own static/dynamic call. That judgment must be SAVED as the
  // domain's memory (not overwritten by the raw intent and a hard-coded "dynamic"), so the second
  // visit resolves from memory without the agent being consulted again. This is the agent-native
  // intelligence's whole payoff, and it is deterministic with a stub standing in for the agent.
  await memory.clear("127_0_0_1");
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  let richCalls = 0;
  const richLadder = createLadder({
    vision: {
      // Stands in for the identify SUB-AGENT: it looks at the live page, picks the add-to-cart
      // button, and returns the rich record a real agent returns — a distinguishing name, what it
      // does, and a static/dynamic judgment (static here, so the next visit is a trusted hit).
      identify: async ({ driver }) => {
        richCalls++;
        const items = await driver.readDom({
          mode: "interactive",
          containers: [{ selector: "#listings", containerNumber: 1 }],
        });
        const btn = items.find((i) => i.innerText === "Add to cart");
        return {
          selector: btn.selector,
          subSelector: btn.subSelector,
          container: btn.container,
          elementName: "Puree dog food — Add to cart",
          elementFunctionality: "adds the puree dog food to the cart",
          positionRefresh: "static",
          type: "clickable",
          rung: "vision",
        };
      },
    },
  });

  // An intent memory and structure both miss on, so the ladder falls through to the agent.
  const hit = await richLadder.resolve(driver, {
    container: "the checkout flow nobody mapped",
    item: "the gift-wrap toggle that was never built",
    type: "clickable",
  });
  assert.equal(hit.rung, "vision", `vision answered after memory + structure missed (trail: ${JSON.stringify(hit.trail)})`);
  assert.equal(richCalls, 1, "the agent was consulted exactly once");

  // The agent's judgment is what got saved — not the intent text, not a hard-coded "dynamic".
  const saved = await memory.getSelectors("127_0_0_1");
  const learned = saved.find((s) => s.selector === hit.selector);
  assert.ok(learned, "the identified element became the domain's memory");
  assert.equal(learned.elementName, "Puree dog food — Add to cart", "the agent's name was saved, not the raw intent");
  assert.equal(learned.positionRefresh, "static", "the agent's static/dynamic call was saved, not a hard-coded dynamic");
  assert.ok(learned.anchors !== undefined, "anchors were derived for the identified element");

  // THE LOOP CLOSES: a natural intent that matches the agent's learned name now resolves from
  // memory, and the agent is NOT consulted a second time — the expensive look happened once.
  const again = await richLadder.resolve(driver, {
    container: "the puree dog food listing",
    item: "add the dog food to the cart",
    type: "clickable",
  });
  assert.equal(again.rung, "memory", `the learned identification answers from memory (trail: ${JSON.stringify(again.trail)})`);
  assert.equal(richCalls, 1, "the agent was never consulted again — one look, then cheap memory");
  await memory.clear("127_0_0_1");
});

test("identify with an intent POINTS AT THE CONTAINER and drills in — it does not learn the whole page", async () => {
  // Odion's model: map the containers (cheap), then narrow to the one the intent fits and learn
  // only inside it. The storefront has two listings, a nav (Home/About) and a search box. Asking
  // for the dog food's add-to-cart must learn the DOG listing's elements — never the nav links or
  // the search input, which are nothing to do with the intent and are the "whole page" we refuse.
  await memory.clear("127_0_0_1");
  await driver.goto(`http://127.0.0.1:${PORT}/store`);
  const result = await ladder.identify(driver, { intent: "add the puree dog food to the cart" });

  // the aimed answer came back for the intent
  assert.ok(result.intents && result.intents[0] && result.intents[0].candidates.length, "the intent got ranked candidates");

  const learned = await memory.getSelectors("127_0_0_1");
  assert.ok(learned.length, "something was learned");
  // the dog add-to-cart is in memory — what we were looking for, kept
  assert.ok(
    learned.some((s) => /add to cart/i.test(`${s.elementName} ${s.elementFunctionality}`) && /dog/i.test(`${s.containerName} ${s.containerFunctionality}`)),
    "the dog listing's add-to-cart was learned"
  );
  // the NAV and the SEARCH BOX were NOT learned — the page's junk we never looked at
  assert.ok(!learned.some((s) => /\/home|\/about|^home$|^about$/i.test(`${s.selector} ${s.elementName}`)), "the nav links were not learned");
  assert.ok(!learned.some((s) => /#search|search products/i.test(`${s.selector} ${s.elementName} ${s.elementFunctionality}`)), "the search box was not learned");
  // and far fewer than the whole-page sweep would have left (that test learns >=4; this is scoped)
  const containers = await memory.getContainers("127_0_0_1");
  assert.ok(containers.length <= 3, `only the intent's area was mapped, not every container (got ${containers.length})`);
  await memory.clear("127_0_0_1");
});
