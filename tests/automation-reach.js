// The Stellar-mode plan, slice 3 — the reach: the agent's own save (d-agent-identify +
// d-describing), self-maintaining memory (d-self-maintaining), anchor-from-anchor chains
// (d-anchor-from-anchor), routes and the arrangement (d-reaches). Real browser + real local
// embeddings for the engine half; pure geometry and fakes for the rung logic.
// node --test tests/automation-reach.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import { createLadder, relationOf, neighborsOf } from "../automation/ladder/index.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7315;

// /shop — the saving fixture: an attribute-rich ancestor (the climb's ladder), a container, a
// button. /shop?v2 — the container's own identity changed (id gone) but the ancestor survives.
// /menu — the route fixture: the dropdown does not EXIST until the button is clicked.
// /bare — the policies container lives on, its button does not (self-maintenance strikes).
const page = (url) => {
  if (url.startsWith("/menu"))
    return `<html><body>
      <header id="site-header"><nav id="mainnav"><a href="/home">Home</a><a href="/faq">FAQ</a></nav></header>
      <div id="account-area" data-area="account"><button id="menu-btn">Account menu</button></div>
      <script>
        document.getElementById("menu-btn").addEventListener("click", () => {
          if (document.getElementById("dropdown")) return;
          const d = document.createElement("div");
          d.id = "dropdown"; d.setAttribute("data-menu", "account");
          d.innerHTML = '<a href="/profile">Your profile</a><a href="/orders">Order history</a>';
          document.getElementById("account-area").appendChild(d);
        });
      </script>
    </body></html>`;
  if (url.startsWith("/bare"))
    return `<html><body>
      <div id="policies" data-section="policies"><h2>Store policies</h2><p>Policies live here.</p><a href="/terms">Terms of service</a></div>
    </body></html>`;
  // #storefront holds >80% of the page's interactive elements, so the swallow rule rejects it
  // and the walk descends — the checkout panel becomes its OWN container with a real,
  // attribute-rich ancestor above it, which is what the anchor chain is built from.
  const v2 = url.includes("v2");
  return `<html><body>
    <main id="storefront" data-region="shop">
      <div id="catalog" data-list="products">
        <a href="/p1">Dry cat food</a><a href="/p2">Puree dog food</a><a href="/p3">Bird seed</a>
        <a href="/p4">Fish flakes</a><a href="/p5">Hamster bedding</a><a href="/p6">Rabbit pellets</a>
        <a href="/p7">Horse feed</a>
      </div>
      <div ${v2 ? "" : 'id="checkout-panel"'} data-panel="checkout" class="${v2 ? "panel-x9z" : "checkout"}">
        <h2>Order summary</h2>
        <input id="promo" placeholder="Promo code" />
        <button id="pay" data-action="pay">Complete purchase</button>
      </div>
    </main>
    <div id="policies" data-section="policies"><a href="/terms">Terms of service</a><a href="/privacy">Privacy</a></div>
  </body></html>`;
};

let server;
let engine;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(page(req.url));
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear("localhost");
  engine = createEngine({ headless: true, adapterOptions: { args: ["--no-sandbox"] } });
});

after(async () => {
  await engine.close();
  server.close();
  await memory.clear("localhost");
  vectors.stop();
});

// ---- the save method ------------------------------------------------------------------------

test("save refuses without the element's own naming, and without an unanswered description", async () => {
  await engine.goto(`http://localhost:${PORT}/shop`);
  await assert.rejects(() => engine.save({ selector: "#pay" }), /name, does/);
  await assert.rejects(
    () => engine.save({ selector: "#pay", name: "Complete purchase", does: "submits the order" }),
    /for, holds, beside/
  );
});

test("save writes the sweep's record shape: container derived, element interactive within it, anchors on", async () => {
  const out = await engine.save({
    selector: "#pay",
    name: "Complete purchase button",
    does: "submits the order and takes payment",
    for: "purchase completion",
    holds: "order totals, promo entry, the payment action",
    beside: "the main shop region, above the policies links",
  });
  assert.equal(out.saved, 1);
  assert.ok(out.container, "the container was derived, not asked for");
  const rec = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Complete purchase button");
  assert.ok(rec, "the element is memory now");
  assert.equal(rec.elementName, "Complete purchase button");
  assert.ok(rec.anchors.length, "anchors were derived at save time");
  assert.ok(rec.container && rec.subSelector, "the triple is whole");
  const con = (await memory.getContainers("localhost")).find((c) => c.selector === out.container);
  assert.ok(con, "the container is memory too");
  assert.equal(con.for, "purchase completion");
  assert.ok(con.containerFunctionality.includes("holds order totals"), "the description composes from the answers");
});

test("a non-interactive selector is refused — a record is a container + an INTERACTIVE element", async () => {
  await assert.rejects(
    () =>
      engine.save({
        selector: "#storefront h2",
        name: "Order summary heading",
        does: "titles the panel",
        for: "x",
        holds: "y",
        beside: "z",
      }),
    /not an interactive element/
  );
});

test("the merge improves per field: one answer refreshed, the others stand", async () => {
  const first = (await memory.getContainers("localhost")).find((c) => c.for === "purchase completion");
  await engine.save({
    selector: "#promo",
    name: "Promo code field",
    does: "takes a discount code before payment",
    holds: "order totals, promo code entry, checkout actions",
  });
  const after2 = (await memory.getContainers("localhost")).find((c) => c.selector === first.selector);
  assert.equal(after2.for, "purchase completion", "FOR stood — nobody retyped it");
  assert.ok(after2.holds.includes("promo code entry"), "HOLDS improved");
  const count = (await memory.getContainers("localhost")).filter((c) => c.selector === first.selector).length;
  assert.equal(count, 1, "one description per container — improved, never re-piled");
});

test("find's catalog now answers with containers to look INSIDE — descriptions are the guessing surface", async () => {
  const out = await engine.find({ query: "finishing my purchase and paying", k: 3 });
  assert.ok(out.lookInside.length, "learned containers answer a search");
  assert.ok(
    out.lookInside.some((c) => c.name === "purchase completion"),
    "the described container is the guess"
  );
});

// ---- anchor-from-anchor ---------------------------------------------------------------------

test("derive builds the chain: ancestor-anchored entries and ^climb entries ride the anchors string", async () => {
  const rec = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Complete purchase button");
  const entries = rec.anchors.split(",");
  assert.ok(entries.some((e) => e.startsWith("^")), `a climb entry exists — got: ${rec.anchors}`);
  assert.ok(
    entries.some((e) => !e.startsWith("^") && e.includes(">")),
    "an ancestor-anchored full entry exists"
  );
});

test("heal climbs: the container's own identity gone, the live ancestor re-derives it fresh", async () => {
  const rec = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Complete purchase button");
  // keep ONLY climb entries — every full anchor is dead by construction on v2 (id gone, class
  // renamed, data-panel... keep data-panel out by stripping full entries)
  const climbs = rec.anchors
    .split(",")
    .filter((e) => e.startsWith("^"))
    .join(",");
  await engine.goto(`http://localhost:${PORT}/shop?v2`);
  const healed = await engine.read({ mode: "anchors", op: "heal", anchors: climbs, subSelector: rec.subSelector });
  assert.ok(healed, "the climb recovered what the dead anchors could not");
  assert.ok(healed.climbed, "and says so");
  assert.ok(healed.container, "the container was re-derived under the live ancestor");
  assert.ok(healed.anchors.split(",").some((e) => !e.startsWith("^")), "fresh anchors were derived for the new container");
});

// ---- routes ---------------------------------------------------------------------------------

test("a route summons what is not in the DOM: heal replays the steps, then the anchors walk", async () => {
  await engine.goto(`http://localhost:${PORT}/menu`);
  await engine.click({ selector: "#menu-btn" }); // summon it once, by hand, to learn it
  const saved = await engine.save({
    selector: "#dropdown > a:nth-of-type(2)",
    name: "Order history link in the account menu",
    does: "opens the list of past orders",
    for: "account actions",
    holds: "profile and order links",
    beside: "under the account menu button",
    route: [{ verb: "click", selector: "#menu-btn" }],
  });
  assert.ok(saved.record.route, "the route rode the record");

  // A fresh page: the dropdown does not exist until the route runs.
  await engine.goto(`http://localhost:${PORT}/menu?again`);
  const hit = await engine.resolve({
    container: "account actions",
    item: "Order history link in the account menu — opens the list of past orders",
  });
  assert.equal(hit.rung, "memory");
  assert.ok(hit.trail.some((t) => t.rung === "memory" && t.route), "the route was replayed");
  assert.ok(hit.selector.includes("a"), "and the summoned element resolved");
});

// ---- the arrangement ------------------------------------------------------------------------

test("relationOf reads the geometry: inside, above, beside", () => {
  const big = { top: 0, left: 0, width: 1000, height: 800 };
  const inner = { top: 10, left: 10, width: 100, height: 50 };
  const below = { top: 100, left: 10, width: 100, height: 50 };
  const right = { top: 10, left: 200, width: 100, height: 50 };
  assert.equal(relationOf(inner, big), "inside");
  assert.equal(relationOf(below, inner), "below");
  assert.equal(relationOf(inner, below), "above");
  assert.equal(relationOf(right, inner), "rightOf");
  assert.equal(relationOf(inner, right), "leftOf");
});

test("neighborsOf keeps the nearest neighbor per relation", () => {
  const me = { selector: "#a", rect: { top: 100, left: 0, width: 100, height: 50 } };
  const near = { selector: "#b", rect: { top: 0, left: 0, width: 100, height: 50 } };
  const far = { selector: "#c", rect: { top: -200, left: 0, width: 100, height: 50 } };
  const out = neighborsOf(me, [me, near, far]);
  assert.deepEqual(out, [{ selector: "#b", relation: "above" }]);
});

test("the walk: a dead container is found again from a live landmark and the remembered relation", async () => {
  const deadContainer = {
    selector: "#old-listings",
    containerName: "product listings",
    containerFunctionality: "the grid of products for sale",
    neighbors: [{ selector: "#mainnav", relation: "above" }],
    interactive: [],
  };
  const liveMap = [
    { selector: "#mainnav", containerNumber: 1, innerText: "Home About", rect: { top: 0, left: 0, width: 800, height: 40 } },
    { selector: "#new-listings", containerNumber: 2, innerText: "Puree dog food — Add to cart. Dry cat food — Add to cart.", rect: { top: 100, left: 0, width: 800, height: 400 } },
  ];
  const items = [
    { tagName: "button", selector: "#new-listings > button", subSelector: "button", attributes: "", innerText: "Add to cart", type: "clickable", container: "#new-listings" },
  ];
  const fake = {
    parseDomain: memory.parseDomain,
    searchSelectors: async () => [],
    searchContainers: async () => [{ score: 0.9, meta: deadContainer }],
    saveSelectors: async () => ({ saved: 0 }),
    saveContainers: async () => ({ saved: 0 }),
    noteMiss: async () => ({ noted: false }),
    searchLive: async (d, docs, q, k) =>
      docs.map((x) => ({ ...x, score: 0.9 })).slice(0, k),
  };
  const driver = {
    url: () => "http://fake.test/",
    readDom: async ({ mode, selector, op }) => {
      if (mode === "text")
        return selector === "#mainnav" ? "Home About" : selector === "#new-listings" ? "Puree dog food" : null; // the OLD container is dead; the walked-to one lives
      if (mode === "containers") return liveMap;
      if (mode === "interactive") return items;
      if (mode === "chunks") return [];
      if (mode === "anchors" && op === "derive") return "";
      return null;
    },
    axTree: async () => ({ nodes: [] }),
  };
  const ladder = createLadder({ memory: fake });
  const hit = await ladder.resolve(driver, { container: "product listings", item: "add the dog food to the cart" });
  assert.equal(hit.rung, "container");
  assert.equal(hit.container, "#new-listings", "the walk landed on the live container standing where the dead one stood");
  assert.ok(hit.trail.some((t) => t.walked && t.to === "#new-listings"), "and the trail says how");
});

// ---- self-maintenance -----------------------------------------------------------------------

test("a dynamic record absent while its container lives strikes out across visits — the read filter's delete", async () => {
  // Learn the Privacy link on /shop, where #policies holds Terms + Privacy.
  await engine.goto(`http://localhost:${PORT}/shop`);
  await engine.save({
    selector: "#policies > a:nth-of-type(2)",
    name: "Privacy policy link",
    does: "opens the privacy policy",
    for: "legal links",
    holds: "policy links",
    beside: "below the shop region",
  });
  const had = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Privacy policy link");
  assert.ok(had, "learned");
  // /bare keeps #policies alive but the Privacy link is gone — strike one, strike two, out.
  await engine.goto(`http://localhost:${PORT}/bare`);
  await engine.domainContext({});
  const afterOne = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Privacy policy link");
  assert.ok(afterOne, "one strike is a bad day, not a verdict");
  assert.equal(Number(afterOne.misses), 1);
  await engine.goto(`http://localhost:${PORT}/bare?second-visit`);
  await engine.domainContext({});
  const afterTwo = (await memory.getSelectors("localhost")).find((s) => s.elementName === "Privacy policy link");
  assert.equal(afterTwo, undefined, "the second miss removes it — self-maintaining, no save gate");
});
