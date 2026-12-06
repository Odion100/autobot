// RFC-084 slice 6 — delta as the result payload, replay as the regression. Real browser;
// the "broken" page is the same storefront with its handler removed, so replay's diff of
// diffs catches the regression with no hand-written assertion anywhere.
// node --test tests/automation-delta.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import { diffDeltas, summarize } from "../automation/delta/index.js";

const PORT = 7333;
let broken = false;

const PAGE = () => `
<html><body>
  <button id="add" ${broken ? "" : `onclick="document.getElementById('n').textContent=(+document.getElementById('n').textContent)+1"`}>Add</button>
  <span id="n">0</span>
  <button id="dead">Dead</button>
</body></html>`;

let server;
let engine;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(PAGE());
  });
  await new Promise((r) => server.listen(PORT, r));
  engine = createEngine({ resolver: null }); // selectors only — this slice is about results, not resolution
});

after(async () => {
  await engine.close();
  server.close();
});

test("diffDeltas is pure and says what diverged", () => {
  const changed = summarize({ changed: true, mutations: [{ type: "characterData", text: "1" }] });
  const nothing = summarize({ changed: false, mutations: [] });
  const diff = diffDeltas(changed, nothing);
  assert.equal(diff.diverged, true);
  assert.equal(diff.divergences[0].kind, "changed");
  assert.match(diff.divergences[0].says, /this run changed nothing/);
  assert.equal(diffDeltas(changed, changed).diverged, false);
});

test("a click's RESULT is the delta it caused", async () => {
  await engine.goto(`http://localhost:${PORT}/`);
  const res = await engine.click({ selector: "#add" });
  assert.equal(res.delta.changed, true, "the change IS the payload");
  assert.ok(res.delta.added.includes("1"), "the new counter text rides in the delta");
});

test("a dead button's result says NOTHING CHANGED — first-class, not an error", async () => {
  const res = await engine.click({ selector: "#dead" });
  assert.equal(res.delta.changed, false);
  assert.equal(res.delta.mutationCount, 0);
});

test("replay against an unbroken page: no divergence, no hand-written assertions", async () => {
  engine.record(true);
  await engine.goto(`http://localhost:${PORT}/`);
  await engine.click({ selector: "#add" });
  const recording = engine.recording();
  engine.record(false);
  assert.equal(recording.length, 2, "goto + click recorded");

  const result = await engine.replay(recording);
  assert.equal(result.diverged, false, "same page, same deltas — the regression passes");
});

test("replay against a BROKEN page: the diff of diffs reports the divergence", async () => {
  engine.record(true);
  await engine.goto(`http://localhost:${PORT}/`);
  await engine.click({ selector: "#add" });
  const recording = engine.recording();
  engine.record(false);

  broken = true; // the deploy that killed the button
  const result = await engine.replay(recording);
  broken = false;

  assert.equal(result.diverged, true, "the regression is caught");
  const step = result.steps.find((s) => s.diverged);
  assert.ok(step.divergences.some((d) => d.kind === "changed"), "named: the recorded run changed the page here, this run did not");
});

test("withDelta treats a destroyed context as the navigation it is, never a failure", async () => {
  const { withDelta } = await import("../automation/delta/index.js");
  const fake = {
    observeMutations: async ({ mode }) => {
      if (mode === "collect")
        throw new Error("Execution context was destroyed, most likely because of a navigation.");
    },
    url: () => "https://example.com/after",
  };
  const { result, delta } = await withDelta(fake, async () => "acted");
  assert.equal(result, "acted");
  assert.equal(delta.navigated, true);
  assert.equal(delta.changed, true, "a navigation is the biggest change a page can report");
  assert.equal(delta.url, "https://example.com/after");
});

test("withDelta reads a URL change as a navigation even when the observer SURVIVES it (soft/SPA nav)", async () => {
  const { withDelta } = await import("../automation/delta/index.js");
  // The observer lives — a pushState route change mutates in place and never destroys the context,
  // so collect returns a normal (even empty) mutation set. The URL moving is what says "navigated".
  let here = "https://shop.example.com/";
  const fake = {
    observeMutations: async ({ mode }) => (mode === "collect" ? { changed: false, mutations: [] } : undefined),
    url: () => here,
  };
  const { delta } = await withDelta(fake, async () => {
    here = "https://shop.example.com/search?q=headphones"; // the action navigated, observer intact
  });
  assert.equal(delta.navigated, true, "the URL moved, so it navigated");
  assert.equal(delta.changed, true, "a navigation reads as changed, never as 'nothing happened'");
  assert.equal(delta.url, "https://shop.example.com/search?q=headphones", "the delta carries where we landed");
});

test("withDelta leaves a non-navigating action's delta untouched — a same-URL mutation is not a nav", async () => {
  const { withDelta } = await import("../automation/delta/index.js");
  const fake = {
    observeMutations: async ({ mode }) =>
      mode === "collect" ? { changed: true, url: "https://x/", mutations: [{ type: "childList", added: [{ text: "a tooltip" }], removed: [] }] } : undefined,
    url: () => "https://x/", // never moves
  };
  const { delta } = await withDelta(fake, async () => "hovered");
  assert.equal(delta.navigated, undefined, "no URL change, so no navigation flag invented");
  assert.equal(delta.changed, true);
  assert.deepEqual(delta.added, ["a tooltip"], "the real in-page delta is preserved");
});
