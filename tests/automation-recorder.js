// RFC-084 — the LEARN-FROM-USER recorder. Against a REAL headless browser on a local server (the
// recorder needs a hostname: memory keys by domain, and data: URLs have none). The engine's own
// acts are guarded out; the human's own acts become memory. We simulate "the human" by driving the
// RAW driver (engine.driver().click) — that bypasses the engine's acting-guard exactly as a real
// user click does — and "the engine" by engine.click, which sets the guard. node --test.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7319;
const DOMAIN = "127_0_0_1";
const PAGE = `<html><body>
  <!-- WRAPPED, because an element whose only ancestor is <body> has no container — and this
       engine resolves and learns elements WITHIN containers (Odion's rule, 2026-12-06). The
       recorder used to fall back to the body element as the container for a lone control, which
       is one of
       the four paths that put the page itself into the learned store. The subject here is
       unchanged: a user's own click becomes memory. -->
  <main id="actions">
  <button id="target">Save the thing</button>
  <button id="other">Something else entirely</button>
</main></body></html>`;

let server;
let engine;

before(async () => {
  server = createServer((_req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(PAGE);
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear(DOMAIN);
  // resolver:null — a bare engine, so click("#sel") acts on the given selector with no ladder
  engine = createEngine({ headless: true, resolver: null, adapterOptions: { args: ["--no-sandbox"] } });
  await engine.goto(`http://127.0.0.1:${PORT}/`);
});

after(async () => {
  await engine.close();
  server.close();
  await memory.clear(DOMAIN);
  vectors.stop();
});

const settle = (ms = 500) => new Promise((r) => setTimeout(r, ms));

test("learnFromUser turns the recorder on, and a bare adapter that lacked it would say so", async () => {
  const res = await engine.learnFromUser(true);
  assert.equal(res.learning, true, "the puppeteer adapter carries the watcher");
});

test("the USER's own click becomes learned memory — the corrected-resolve teaches", async () => {
  // a RAW driver click is not wrapped by the engine's acting-guard, exactly like a human's click
  await engine.driver().click("#target");
  await settle();
  const learned = await memory.getSelectors(DOMAIN);
  const t = learned.find((s) => s.selector.includes("#target"));
  assert.ok(t, `the user's click was learned (have: ${JSON.stringify(learned.map((s) => s.selector))})`);
  assert.equal(t.elementName, "Save the thing", "it learned the element by its visible text");
  assert.equal(t.type, "clickable");
  assert.equal(t.source, "user", "the provenance says it was learned from the user, not a resolve");
});

test("the ENGINE's own click is NOT learned — the guard keeps the agent's acts out", async () => {
  const before = (await memory.getSelectors(DOMAIN)).length;
  await engine.click("#other"); // a guarded engine act
  await settle();
  const after = await memory.getSelectors(DOMAIN);
  assert.ok(!after.some((s) => s.selector.includes("#other")), "the engine's own click did not become memory");
  assert.equal(after.length, before, "nothing was learned from the engine acting");
});

test("turning it off stops the learning — a later user click teaches nothing", async () => {
  await engine.learnFromUser(false);
  await settle(100);
  const before = (await memory.getSelectors(DOMAIN)).length;
  await engine.driver().click("#other");
  await settle();
  const after = await memory.getSelectors(DOMAIN);
  assert.equal(after.length, before, "with the recorder off, a user click is not learned");
});
