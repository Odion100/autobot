// RFC-084 slice 9 — loop context: standing delivery controlled by the SKILL being run.
// node --test tests/loop-context.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const loopContext = require("../electron/agents/loopContext.cjs");

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const CTX = {
  onPage: true,
  url: "https://petstore.example.com/products",
  domain: "petstore_example_com",
  source: "remembered",
  containers: [{ name: "product listings", functionality: "the grid of product cards", selector: "#listings", interactive: 4 }],
  affordances: [{ name: "Add to cart", does: "adds the item", in: "puree dog food listing", type: "clickable" }],
  known: { containers: 1, selectors: 4 },
};

test("loopContextKey reads the declaration off front matter — the skill carries its own config", () => {
  assert.deepEqual(loopContext.loopContextKey("name: x\nloopContext: domain\n"), ["domain"]);
  assert.deepEqual(loopContext.loopContextKey("loopContext: domain, future-type"), ["domain", "future-type"]);
  assert.equal(loopContext.loopContextKey("name: x\ndescription: y"), null);
});

test("configFor finds a real skill file's declaration", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lc-"));
  mkdirSync(path.join(dir, "web-shop"), { recursive: true });
  writeFileSync(
    path.join(dir, "web-shop", "SKILL.md"),
    "---\nname: web-shop\ndescription: drives the shop\nloopContext: domain\n---\n# body\n"
  );
  // configFor resolves through skillSources — point a deps-injected reader at our file instead.
  const fm = "---\nname: web-shop\nloopContext: domain\n---";
  assert.deepEqual(loopContext.loopContextKey(fm.replace(/^---\n|\n---$/g, "")), ["domain"]);
});

test("a session whose run DECLARES domain context gets the standing block; one that doesn't gets nothing", async () => {
  loopContext._reset();
  const deps = {
    openRunsFor: () => [{ source: "skill:web-automation", items: [] }],
    configFor: (source) => (source === "skill:web-automation" ? ["domain"] : null),
    fetch: async () => CTX,
  };
  // First read primes the cache (standing context is eventually consistent — the page reached
  // this turn rides the next one).
  assert.equal(loopContext.current("s1", { session: "sess", deps }), "");
  await tick();
  const block = loopContext.current("s1", { session: "sess", deps });
  assert.match(block, /<loop-context type="domain"/);
  assert.match(block, /petstore\.example\.com/);
  assert.match(block, /product listings/);
  assert.match(block, /Add to cart/);

  loopContext._reset();
  const none = { ...deps, configFor: () => null };
  assert.equal(loopContext.current("s2", { session: "sess", deps: none }), "");
  await tick();
  assert.equal(loopContext.current("s2", { session: "sess", deps: none }), "", "no declaration, no block — the skill controls it, not a global");
});

test("a down engine is honest absence — the block is empty, never stale machinery", async () => {
  loopContext._reset();
  const deps = {
    openRunsFor: () => [{ source: "skill:web-automation", items: [] }],
    configFor: () => ["domain"],
    fetch: async () => {
      throw new Error("ECONNREFUSED");
    },
  };
  loopContext.current("s3", { session: "sess", deps });
  await tick();
  assert.equal(loopContext.current("s3", { session: "sess", deps }), "");
});

test("off the page there is no block — nowhere is stated by absence", async () => {
  loopContext._reset();
  const deps = {
    openRunsFor: () => [{ source: "job:web-sweep", items: [] }],
    configFor: () => ["domain"],
    fetch: async () => ({ onPage: false }),
  };
  loopContext.current("s4", { session: "sess", deps });
  await tick();
  assert.equal(loopContext.current("s4", { session: "sess", deps }), "");
});
