// The Stellar-mode plan (d-page-rag) — page RAG against a REAL browser and REAL local embeddings,
// plus a deterministic fake half for the rung's mapping logic.
// node --test tests/automation-pagerag.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../automation/engine.js";
import { createLadder } from "../automation/ladder/index.js";
import { searchChunks } from "../automation/pageText.js";
import memory from "../automation/memory/index.js";
import vectors from "../electron/apps/vectors.cjs";

const PORT = 7313;

// A help page whose INTENT-ANSWERING words live in CONTENT, phrased nothing like the markup —
// the page-text case: "the thing about returns" is answered by what the page SAYS.
const helpPage = `
<html><body>
  <header id="site-header">
    <nav id="mainnav"><a href="/home">Home</a><a href="/contact">Contact</a></nav>
  </header>
  <div id="policies">
    <h2>Store policies</h2>
    <p>Items can be sent back within 30 days of delivery for a full refund.</p>
    <a href="/refunds">Refund policy</a>
    <a href="/shipping">Shipping details</a>
  </div>
  <div id="account">
    <h2>Your account</h2>
    <p>Change your password or close your account from the settings screen.</p>
    <a href="/settings">Account settings</a>
  </div>
</body></html>`;

let server;
let engine;

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(helpPage);
  });
  await new Promise((r) => server.listen(PORT, r));
  await memory.clear("localhost");
  engine = createEngine({ headless: true, resolver: null, adapterOptions: { args: ["--no-sandbox"] } });
  await engine.goto(`http://localhost:${PORT}/help`);
});

after(async () => {
  await engine.close();
  server.close();
  await memory.clear("localhost");
  vectors.stop();
});

// ---- the extraction: chunks carry provenance ------------------------------------------------

test("readDom mode 'chunks' extracts the page's words, each chunk knowing its element and container", async () => {
  const containers = await engine.read({ mode: "containers" });
  const chunks = await engine.read({ mode: "chunks", containers });
  assert.ok(chunks.length >= 5, `the page's words were chunked (got ${chunks.length})`);
  for (const c of chunks) {
    assert.ok(c.text, "a chunk carries text");
    assert.ok(c.selector, "a chunk knows its element");
    assert.ok(c.container, "a chunk knows its container");
    assert.ok(["clickable", "typeable", "content"].includes(c.type), "a chunk knows its kind");
  }
  const refundPara = chunks.find((c) => c.text.includes("sent back within 30 days"));
  assert.ok(refundPara, "content text is chunked, not only interactive elements");
  assert.equal(refundPara.type, "content");
  const refundLink = chunks.find((c) => c.text.includes("Refund policy"));
  assert.ok(refundLink, "interactive elements are chunks too");
  assert.equal(refundLink.type, "clickable");
  assert.equal(refundLink.container, refundPara.container, "the paragraph and its link share a container");
});

test("no element is chunked twice — the most specific container claims it", async () => {
  const containers = await engine.read({ mode: "containers" });
  const chunks = await engine.read({ mode: "chunks", containers });
  const selectors = chunks.map((c) => c.selector);
  assert.equal(selectors.length, new Set(selectors).size, "every chunk's element appears once");
});

// ---- the search: two doors ------------------------------------------------------------------

test("the meaning door: intent phrased nothing like the markup finds the page's words", async () => {
  const containers = await engine.read({ mode: "containers" });
  const chunks = await engine.read({ mode: "chunks", containers });
  const hits = await searchChunks("localhost", chunks, "sending something back to get my money", { k: 3 });
  assert.ok(hits.length, "the meaning search answered");
  const texts = hits.map((h) => h.text).join(" | ");
  assert.ok(
    /refund|sent back/i.test(texts),
    `the refund words are in the top hits — got: ${texts}`
  );
  assert.ok(hits[0].selector && hits[0].container, "a hit is a selection: element + container");
});

test("the matching door: a literal query is flagged exact and ranked first", async () => {
  const containers = await engine.read({ mode: "containers" });
  const chunks = await engine.read({ mode: "chunks", containers });
  const hits = await searchChunks("localhost", chunks, "Refund policy", { k: 3 });
  assert.ok(hits[0].exact, "the literal hit leads");
  assert.ok(hits[0].text.includes("Refund policy"));
});

// ---- the agent's door: engine.find ----------------------------------------------------------

test("engine.find returns the catalog — ranked hits, each carrying element + container", async () => {
  const out = await engine.find({ query: "the thing about returns", k: 4 });
  assert.equal(out.domain, "localhost");
  assert.ok(out.chunks > 0, "find says how much page it searched");
  assert.ok(out.hits.length >= 1 && out.hits.length <= 4, "a catalog, capped at k");
  for (const h of out.hits) {
    assert.ok(h.selector && h.container, "every hit is actionable: element + container");
    assert.ok(typeof h.exact === "boolean", "every hit says which door answered");
  }
});

test("engine.find refuses an empty query, and a page is required", async () => {
  await assert.rejects(() => engine.find({}), /query/);
});

// ---- the rung: deterministic mapping logic --------------------------------------------------

const CHUNKS = [
  { text: "Items can be sent back within 30 days for a full refund.", selector: "#policies > p", subSelector: "p", container: "#policies", containerNumber: 1, type: "content", tagName: "p" },
  { text: "Account settings /settings", selector: "#account > a", subSelector: "a", container: "#account", containerNumber: 2, type: "clickable", tagName: "a" },
];
const INTERACTIVE = [
  { tagName: "a", selector: "#policies > a:nth-of-type(1)", subSelector: "a:nth-of-type(1)", attributes: "/refunds", innerText: "Refund policy", type: "clickable", container: "#policies" },
  { tagName: "a", selector: "#policies > a:nth-of-type(2)", subSelector: "a:nth-of-type(2)", attributes: "/shipping", innerText: "Shipping details", type: "clickable", container: "#policies" },
];

const fakeDriver = () => ({
  url: () => "http://fake.test/",
  readDom: async ({ mode, op }) => {
    if (mode === "containers") return [{ selector: "#policies", containerNumber: 1, innerText: "Store policies" }];
    if (mode === "chunks") return CHUNKS;
    if (mode === "interactive") return INTERACTIVE;
    if (mode === "anchors" && op === "derive") return "";
    if (mode === "text") return null; // memory rung: nothing live
    return null;
  },
  axTree: async () => ({ nodes: [] }),
});

// searchLive dispatches on what is being searched: chunks (by their texts) or interactive items.
const fakeMemory = (chunkWinner) => ({
  parseDomain: memory.parseDomain,
  searchSelectors: async () => [],
  searchContainers: async () => [],
  saveSelectors: async () => ({ saved: 0 }),
  saveContainers: async () => ({ saved: 0 }),
  noteMiss: async () => ({ noted: false }),
  searchLive: async (domain, items, query, k) => {
    const isChunks = items.some((it) => String(it.text).includes("sent back within 30 days"));
    if (isChunks) {
      return items
        .map((it, i) => ({ ...it, score: i === chunkWinner ? 0.9 : 0.2 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, k);
    }
    // the interactive match inside the container: the refund link wins
    return items
      .map((it, i) => ({ ...it, score: String(it.text).includes("Refund") ? 0.88 : 0.3 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  },
});

test("rung pageText: an interactive chunk hit IS the answer", async () => {
  const ladder = createLadder({ memory: fakeMemory(1) }); // winner: the clickable chunk
  const hit = await ladder.resolve(fakeDriver(), { intent: "open my account settings" });
  assert.equal(hit.rung, "pageText");
  assert.equal(hit.selector, "#account > a");
  assert.equal(hit.container, "#account");
  assert.ok(hit.trail.some((t) => t.rung === "pageText"), "the rung reported itself");
});

test("rung pageText: a content hit finds the PLACE — the actionable element inside its container", async () => {
  const ladder = createLadder({ memory: fakeMemory(0) }); // winner: the refund paragraph (content)
  const hit = await ladder.resolve(fakeDriver(), { intent: "the thing about returns" });
  assert.equal(hit.rung, "pageText");
  assert.equal(hit.container, "#policies", "the paragraph's container scopes the action");
  assert.equal(hit.selector, "#policies > a:nth-of-type(1)", "the refund link, not the paragraph");
});

test("rung pageText: vision stays last — pageText answers before the identify agent is called", async () => {
  let visionCalls = 0;
  const ladder = createLadder({
    memory: fakeMemory(1),
    vision: { identify: async () => { visionCalls++; return null; } },
  });
  await ladder.resolve(fakeDriver(), { intent: "open my account settings" });
  assert.equal(visionCalls, 0, "vision was never consulted");
});
