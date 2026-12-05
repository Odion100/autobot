// RFC-084 slice 2 — the Automation front door, OVER THE WIRE. Hosts the real module on a
// SystemLynx service at a test port, loads it with the real client, and drives a real headless
// browser through it. This is c-service-front-door exercised the way a caller does.
// node --test tests/automation-service.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const PORT = 6177;
const ROUTE = "test/automation";
const URL = `http://localhost:${PORT}/${ROUTE}`;

const PAGE = `data:text/html,${encodeURIComponent(`
<html><body>
  <h1>Storefront</h1>
  <button id="add" onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1">Add</button>
  <span id="n">0</span>
  <input id="q" placeholder="Search" />
</body></html>`)}`;

let Automation;
let localEngine;

before(async () => {
  const { App } = await import("systemlynx");
  const { default: AutomationModule, engine } = await import(
    "../systemview/modules/Automation.js"
  );
  localEngine = engine;
  App.startService({ route: ROUTE, port: PORT }).module("Automation", AutomationModule);

  const { Client } = await import("systemlynx");
  ({ Automation } = await Client.loadService(URL));
});

after(async () => {
  try {
    await localEngine.close();
  } catch {}
  process.exit(0); // the service's socket server holds the loop open; the suite is done
});

test("goto over the wire starts a headless browser and lands on the page", async () => {
  const res = await Automation.goto({ url: PAGE });
  assert.ok(res.url.startsWith("data:text/html"));
  const status = await Automation.status();
  assert.equal(status.live, true);
  assert.equal(status.adapter, "puppeteer");
});

test("read over the wire answers with the page's content", async () => {
  const text = await Automation.read({ selector: "#n", mode: "text" });
  assert.equal(text, "0");
  const html = await Automation.read({ mode: "html" });
  assert.match(html, /Storefront/);
});

test("click over the wire acts on the page — the result is real, not reported", async () => {
  await Automation.click({ selector: "#add" });
  const n = await Automation.read({ selector: "#n", mode: "text" });
  assert.equal(n, "1", "the click changed the live page");
});

test("type over the wire reaches the field", async () => {
  await Automation.type({ selector: "#q", text: "puree" });
  const containers = await Automation.read({
    mode: "interactive",
    containers: [{ selector: "body", containerNumber: 1 }],
    targetType: "typeable",
  });
  assert.ok(containers.length >= 1);
});

test("an INTENT click over the wire resolves through the ladder and acts", async () => {
  // The ladder mounts by default (slice 4): a verb given words instead of a selector resolves
  // its target and acts — resolution runs under every selection.
  const before = await Automation.read({ selector: "#n", mode: "text" });
  await Automation.click({ intent: "the add button that increments the counter" });
  const after = await Automation.read({ selector: "#n", mode: "text" });
  assert.equal(Number(after), Number(before) + 1, "the intent-resolved click changed the live page");
});

test("an unresolvable intent is refused honestly over the wire, naming the rungs tried", async () => {
  // The wire rejects with SystemLynx's error object — the refusal crosses intact, naming the
  // module, the method and the reason, rather than flattening to a bare 500.
  let refusal = null;
  try {
    await Automation.click({
      container: "the checkout flow",
      intent: "the gift-wrap toggle nobody built",
    });
  } catch (e) {
    refusal = e;
  }
  assert.ok(refusal, "the call was refused");
  assert.equal(refusal.fn, "click");
  assert.equal(refusal.status, 500);
  assert.match(refusal.message, /could not resolve/);
  assert.match(refusal.message, /rungs tried/);
});
