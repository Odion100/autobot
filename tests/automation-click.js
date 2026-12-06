// RFC-084 — THE CLICK MUST MONITOR WHETHER IT ACTUALLY LANDED. A real headless browser on data:
// URLs. The bug this guards (measured 2026-12-06, DigitalOcean/Google OAuth login): a click on a
// covered/mid-navigation element ran puppeteer's clickablePoint CDP call to the 180s protocolTimeout
// and NEVER physically clicked. The fix hit-tests first, dispatches bounded at the verified point,
// and witnesses the click — so a blocked click is a fast, explained refusal, never a 3-minute stall.
// node --test tests/automation-click.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createDriver } from "../automation/driver/interface.js";
import puppeteerAdapter from "../automation/driver/adapters/puppeteer.js";
import { createEngine } from "../automation/engine.js";

const PAGE = `data:text/html,${encodeURIComponent(`
<html><body>
  <button id="real" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Real</button>
  <span id="n">0</span>
  <button id="dead">Dead</button>
  <div style="position:relative;width:120px;height:40px">
    <button id="covered" style="position:absolute;top:0;left:0;width:120px;height:40px"
      onclick="document.getElementById('n').textContent='SHOULD-NOT-FIRE'">Covered</button>
    <div id="veil" style="position:absolute;top:0;left:0;width:120px;height:40px;background:red"></div>
  </div>
  <button id="gone" style="display:none">Hidden</button>
</body></html>`)}`;

let driver;
before(async () => {
  driver = createDriver(puppeteerAdapter({ headless: true, args: ["--no-sandbox"] }), { name: "puppeteer" });
  await driver.goto(PAGE);
});
after(async () => {
  await driver.close();
});

test("a real click DISPATCHES and is WITNESSED — landed is proven, not asserted", async () => {
  const res = await driver.click("#real");
  assert.equal(res.dispatched, true, "the click was dispatched");
  assert.equal(res.landed, true, "a click event actually reached the target");
  assert.equal(res.clicked, "#real");
  const n = await driver.readDom({ mode: "text", selector: "#n" });
  assert.equal(n, "1", "the page's own handler ran — the click physically landed");
});

test("a dead button still LANDS — the click reached it, it just does nothing", async () => {
  const res = await driver.click("#dead");
  assert.equal(res.dispatched, true);
  assert.equal(res.landed, true, "the click reached the dead button; dead is not the same as not-clicked");
});

test("a COVERED target FAILS FAST with a reason — it does NOT hang to the 180s ceiling", async () => {
  const started = Date.now();
  const res = await driver.click("#covered");
  const elapsed = Date.now() - started;
  assert.equal(res.dispatched, false, "a covered target is not dispatched — we never clicked into the void");
  assert.equal(res.clicked, null);
  assert.match(res.reason, /covered by <div#veil>/, "the reason names what is actually on top");
  assert.ok(elapsed < 5000, `the covered click returned in ${elapsed}ms — fast, not the old ~180000ms hang`);
  const n = await driver.readDom({ mode: "text", selector: "#n" });
  assert.equal(n, "1", "the covered button's handler never fired — nothing was clicked through the veil");
});

test("a zero-size / hidden target is reported, not clicked", async () => {
  const res = await driver.click("#gone");
  assert.equal(res.dispatched, false);
  assert.match(res.reason, /zero size|outside the viewport/i);
});

test("the ENGINE surfaces clicked-vs-not — a blocked click is a surfaced refusal, not a silent no-op", async () => {
  const engine = createEngine({ resolver: null });
  try {
    await engine.goto(PAGE);
    const ok = await engine.click({ selector: "#real" });
    assert.equal(ok.dispatched, true);
    assert.equal(ok.clicked, "#real");

    const blocked = await engine.click({ selector: "#covered" });
    assert.equal(blocked.dispatched, false, "the engine carries up dispatched:false");
    assert.equal(blocked.clicked, null, "no selector is reported clicked when nothing was clicked");
    assert.match(blocked.reason, /covered by/, "the reason reaches the caller");
    assert.equal(blocked.delta.changed, false, "and the delta honestly says nothing changed");
  } finally {
    await engine.close();
  }
});
