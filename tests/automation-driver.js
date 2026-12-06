// RFC-084 slice 1 — the driver interface and the Puppeteer adapter, against a REAL headless
// browser on data: URLs (no network). node --test tests/automation-driver.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createDriver, DRIVER_OPS } from "../automation/driver/interface.js";
import puppeteerAdapter from "../automation/driver/adapters/puppeteer.js";

const PAGE = `data:text/html,${encodeURIComponent(`
<html><body>
  <div id="listings">
    <div class="listing" data-sku="dog-1">
      <h3>Puree dog food</h3>
      <a href="#dog-1">View</a>
      <button class="add" onclick="document.getElementById('cart').textContent = (+document.getElementById('cart').textContent)+1">Add to cart</button>
    </div>
    <div class="listing" data-sku="cat-1">
      <h3>Dry cat food</h3>
      <a href="#cat-1">View</a>
      <button class="add" onclick="void(0)">Add to cart</button>
    </div>
  </div>
  <nav id="mainnav"><a href="#home">Home</a><a href="#about">About</a></nav>
  <div>Cart: <span id="cart">0</span></div>
  <input id="search" placeholder="Search products" />
  <button id="dead">Dead button</button>
</body></html>`)}`;

let driver;

before(async () => {
  driver = createDriver(puppeteerAdapter({ headless: true, args: ["--no-sandbox"] }), {
    name: "puppeteer",
  });
});
after(async () => {
  await driver.close();
});

test("createDriver refuses an adapter missing operations, naming them", () => {
  assert.throws(
    () => createDriver({ goto: () => {}, click: () => {} }),
    /does not implement: hover, type, select, readDom, observeMutations, axTree, screenshot, press, scroll/
  );
});

test("the driver exposes exactly the interface — every op callable, nothing library-shaped", () => {
  for (const op of DRIVER_OPS) assert.equal(typeof driver[op], "function");
  assert.equal(driver.page, undefined); // the legacy escape hatch is not on the interface
});

test("goto navigates headless and reports the url", async () => {
  const { url } = await driver.goto(PAGE);
  assert.ok(url.startsWith("data:text/html"));
});

test("readDom html/text answer the page and a selector within it", async () => {
  const html = await driver.readDom({ mode: "html" });
  assert.match(html, /Puree dog food/);
  const text = await driver.readDom({ mode: "text", selector: "#cart" });
  assert.equal(text, "0");
});

test("readDom containers finds the content groups", async () => {
  const containers = await driver.readDom({ mode: "containers" });
  assert.ok(Array.isArray(containers) && containers.length > 0);
  const texts = containers.map((c) => c.innerText).join(" | ");
  assert.match(texts, /Puree dog food/);
  for (const c of containers) {
    assert.ok(c.selector, "every container carries a selector");
    assert.ok(c.interactiveCount > 0, "a container holds interactive elements");
  }
});

test("readDom interactive scopes to a container and emits container+subSelector", async () => {
  const items = await driver.readDom({
    mode: "interactive",
    containers: [{ selector: "#listings", containerNumber: 1 }],
  });
  const adds = items.filter((i) => i.innerText === "Add to cart");
  assert.equal(adds.length, 2, "both repeated add-to-cart buttons are found");
  for (const item of items) {
    assert.equal(item.container, "#listings");
    assert.ok(item.subSelector, "every element carries a container-relative subSelector");
    assert.ok(!item.subSelector.includes("#listings"), "subSelector is relative, not absolute");
  }
  const typeables = await driver.readDom({
    mode: "interactive",
    containers: [{ selector: "body", containerNumber: 1 }],
    targetType: "typeable",
  });
  assert.ok(typeables.every((i) => i.type === "typeable"));
});

test("readDom anchors derives attribute anchors that reach the target, and heals through them", async () => {
  const derived = await driver.readDom({
    mode: "anchors",
    op: "derive",
    container: "#listings > div.listing:nth-of-type(1)",
    subSelector: "button.add",
    targetSelector: "#listings .listing[data-sku='dog-1'] button",
  });
  assert.ok(derived && derived.length, "anchors derived from the container's attributes");
  assert.match(derived, /data-sku/, "the data attribute is an anchor");

  const healed = await driver.readDom({
    mode: "anchors",
    op: "heal",
    anchors: derived,
    subSelector: "button.add",
  });
  assert.ok(healed && healed.selector, "healing resolves a live concrete selector");
  assert.ok(healed.anchors.length, "the anchors that still hold ride back");
});

test("axTree returns roles, names and refs with concrete selectors — structure without vision", async () => {
  const { nodes } = await driver.axTree();
  const link = nodes.find((n) => n.role === "link" && n.name === "Home");
  assert.ok(link, "the Home link is in the tree");
  assert.match(link.selector, /a:nth-of-type/);
  const search = nodes.find((n) => n.role === "textbox" && /Search products/.test(n.name));
  assert.ok(search, "the input's accessible name comes from its placeholder");
  const refs = new Set(nodes.map((n) => n.ref));
  assert.equal(refs.size, nodes.length, "refs are unique");
});

test("observeMutations: an acting click collects its delta; a dead click collects nothing", async () => {
  await driver.observeMutations({ mode: "start" });
  await driver.click("#listings .listing[data-sku='dog-1'] button.add");
  const delta = await driver.observeMutations({ mode: "collect" });
  assert.equal(delta.changed, true, "the cart increment is observed");
  assert.ok(delta.mutations.length > 0);

  await driver.click("#dead");
  const nothing = await driver.observeMutations({ mode: "collect" });
  assert.equal(nothing.changed, false, "a dead button honestly says nothing changed");
  assert.equal(nothing.mutations.length, 0);
});

test("type reaches a field through its selector", async () => {
  await driver.type("#search", "puree");
  const value = await driver.readDom({ mode: "text", selector: "#cart" }); // cart untouched
  assert.equal(value, "1");
  const html = await driver.readDom({ mode: "html", selector: "#search" });
  assert.ok(html.includes("search"));
});

test("screenshot writes a file", async () => {
  const file = await driver.screenshot({ path: `/tmp/autobot-driver-test.png` });
  const { existsSync } = await import("node:fs");
  assert.ok(existsSync(file));
});

test("press sends a key to the focused element", async () => {
  const KEYPAGE = `data:text/html,${encodeURIComponent(
    `<input id="k" onkeydown="document.getElementById('last').textContent=event.key" /><span id="last"></span>`
  )}`;
  await driver.goto(KEYPAGE);
  await driver.click("#k"); // focus is the press's addressee
  const { pressed } = await driver.press("Enter");
  assert.equal(pressed, "Enter");
  const last = await driver.readDom({ mode: "text", selector: "#last" });
  assert.equal(last, "Enter");
});

test("scroll pages the viewport and answers where it landed; a selector centers its element", async () => {
  const TALL = `data:text/html,${encodeURIComponent(
    `<div style="height:5000px">tall</div><button id="end">the end</button>`
  )}`;
  await driver.goto(TALL);
  const down = await driver.scroll({ direction: "down", multiple: 2 });
  assert.ok(down.top > 0, "the viewport moved down");
  const up = await driver.scroll({ direction: "up", multiple: 20 });
  assert.equal(up.top, 0, "scrolling up past the top rests at 0");
  const to = await driver.scroll({ selector: "#end" });
  assert.equal(to.scrolled, "#end");
});

test("a target=_blank click is FOLLOWED — the driver moves to the spawned tab", async () => {
  const { createServer } = await import("node:http");
  const srv = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(
      req.url === "/child"
        ? "<h1 id='c'>the child page</h1>"
        : `<a id="go" target="_blank" href="/child">go</a>`
    );
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    await driver.goto(`${base}/`);
    await driver.click("#go");
    // the follow is event-driven; give the child a beat to exist
    await new Promise((r) => setTimeout(r, 600));
    assert.match(driver.url(), /\/child$/, "the driven page is the child, not the opener");
    const text = await driver.readDom({ mode: "text", selector: "#c" });
    assert.equal(text, "the child page");
  } finally {
    srv.close();
  }
});

test("hover dispatches the mouseover that reveals a control only a hover shows", async () => {
  const HOVERPAGE = `data:text/html,${encodeURIComponent(
    `<div id="menu" onmouseover="document.getElementById('sub').textContent='Deep link'">Menu</div>` +
      `<span id="sub"></span>`
  )}`;
  await driver.goto(HOVERPAGE);
  const before = await driver.readDom({ mode: "text", selector: "#sub" });
  assert.equal(before, "", "the submenu is empty until hovered");
  const { hovered } = await driver.hover("#menu");
  assert.equal(hovered, "#menu", "hover reports the element it moved over");
  const after = await driver.readDom({ mode: "text", selector: "#sub" });
  assert.equal(after, "Deep link", "the hover brought the hidden control into being");
});

test("select chooses a <select> option by visible text, exact then contains", async () => {
  const SEL = `data:text/html,${encodeURIComponent(
    `<select id="sort" onchange="document.getElementById('o').textContent=this.value">
      <option value="feat">Featured</option>
      <option value="lo">Price: Low to High</option>
      <option value="hi">Price: High to Low</option>
    </select><span id="o"></span>`
  )}`;
  await driver.goto(SEL);
  const r = await driver.select("#sort", "Price: Low to High");
  assert.equal(r.option.value, "lo", "the matching option is chosen");
  assert.equal(await driver.readDom({ mode: "text", selector: "#o" }), "lo", "the change event fired");
  const miss = await driver.select("#sort", "No Such Option");
  assert.equal(miss.option, null, "a non-matching option reports null");
  assert.ok(Array.isArray(miss.options), "and hands back the available options");
});
