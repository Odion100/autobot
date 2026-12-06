// RFC-084 slice 8 — the eye: off by default, and when on each action draws the resolved box,
// click point and rung on the live page. node --test tests/automation-eye.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../automation/engine.js";

const PAGE = `data:text/html,${encodeURIComponent(`
<html><body>
  <button id="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add</button>
  <span id="n">0</span>
</body></html>`)}`;

let engine;

before(async () => {
  engine = createEngine({ resolver: null });
  await engine.goto(PAGE);
});
after(async () => {
  await engine.close();
});

test("OFF BY DEFAULT — an action draws nothing", async () => {
  await engine.click({ selector: "#add" });
  const overlay = await engine.read({ selector: "#autobot-eye", mode: "html" });
  assert.equal(overlay, null, "no overlay root exists");
});

test("eye on → the action draws the box, the point, and the rung label", async () => {
  await engine.eye(true);
  const res = await engine.click({ selector: "#add" });
  assert.equal(res.rung, "given");
  const overlay = await engine.read({ selector: "#autobot-eye", mode: "html" });
  assert.ok(overlay, "the overlay root is on the page");
  assert.match(overlay, /given/, "the badge names the rung that resolved the element");
  assert.match(overlay, /border-radius: 50%/, "the click point is drawn");
});

test("the overlay never pollutes the delta — the eye is not page change", async () => {
  const res = await engine.click({ selector: "#add" });
  const texts = [...res.delta.added, ...res.delta.removed].join(" ");
  assert.ok(!texts.includes("given"), "nothing of the overlay rides in the delta");
  assert.equal(res.delta.changed, true, "the real change still reads");
});

test("eye off clears the drawing", async () => {
  await engine.eye(false);
  const overlay = await engine.read({ selector: "#autobot-eye", mode: "html" });
  assert.equal(overlay, null, "the box is gone the moment the eye closes");
  const status = engine.state();
  assert.equal(status.eye, false);
});

const MAP_PAGE = `data:text/html,${encodeURIComponent(`
<html><body>
  <header><a href="/">Logo</a><input id="s" placeholder="search" /></header>
  <nav><a href="/a">A</a><a href="/b">B</a></nav>
  <main><div class="row"><h3>One</h3><button>Add one</button></div>
  <div class="row"><h3>Two</h3><button>Add two</button></div></main>
</body></html>`)}`;

test("showContainers draws the container MAP — every container's box on the page, dashed", async () => {
  await engine.goto(MAP_PAGE);
  const res = await engine.showContainers(true);
  assert.ok(res.map === true, "the map is on");
  assert.ok(res.drawn >= 1, `at least one container box was drawn (got ${res.drawn}, asked ${res.asked})`);
  const overlay = await engine.read({ selector: "#autobot-eye", mode: "html" });
  assert.ok(overlay, "the overlay root is on the page");
  assert.match(overlay, /dashed/, "container boxes are drawn dashed — the map, not an action box");
});

test("showContainers(false) clears the map", async () => {
  await engine.showContainers(false);
  const overlay = await engine.read({ selector: "#autobot-eye", mode: "html" });
  assert.equal(overlay, null, "the map is gone when turned off");
});
