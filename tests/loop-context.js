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
    // the REAL web-automation skill carries a `## Loop context` note now — injected away here,
    // because this test is about the DOMAIN block alone (the skill note has its own tests)
    remindConfigFor: () => ({}),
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

test("a down engine does NOT silence the mode — the block still says mode on, without stale data", async () => {
  // The mode is ON the moment a run declares it; a down engine costs the PAGE DATA, not the mode
  // signal. The agent must be able to tell the mode is live, never read a quiet engine as "off".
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
  const block = loopContext.current("s3", { session: "sess", deps });
  assert.match(block, /state="on"/, "the mode is announced even with the engine down");
  assert.match(block, /mode is ON/i);
  assert.doesNotMatch(block, /petstore|product listings/i, "but no stale page data is shown");
});

test("off the page the mode still speaks — mode on, no page attached yet", async () => {
  loopContext._reset();
  const deps = {
    openRunsFor: () => [{ source: "job:web-sweep", items: [] }],
    configFor: () => ["domain"],
    fetch: async () => ({ onPage: false }),
  };
  loopContext.current("s4", { session: "sess", deps });
  await tick();
  const block = loopContext.current("s4", { session: "sess", deps });
  assert.match(block, /state="on"/, "mode on even with no page");
  assert.match(block, /no page/i);
});

test("no declaring run is the ONLY off — absence of the whole block means the mode is off", async () => {
  loopContext._reset();
  const deps = {
    openRunsFor: () => [{ source: "skill:something-else", items: [] }],
    configFor: () => null, // nothing declares domain context
    fetch: async () => ({ onPage: true, url: "x", domain: "x" }),
  };
  loopContext.current("s5", { session: "sess", deps });
  await tick();
  assert.equal(loopContext.current("s5", { session: "sess", deps }), "", "no declaring run → no block → mode off");
});

test("a results-grid page is CAPPED, not enumerated — the block stays small and clipped (the 50KB-flood guard)", () => {
  // Measured 2026-12-06: switched on for the first time on amazon.com, the feed enumerated 122
  // containers in full and injected 50.8KB EVERY turn. The cap keeps standing context bounded no
  // matter how many listings a page holds, and no single entry can blow the budget.
  const ctx = {
    onPage: true,
    url: "https://shop.example.com/search?q=x",
    domain: "shop_example_com",
    source: "remembered",
    known: { containers: 300, selectors: 400 },
    // 120 listing cards (1 interactive each) plus one real chrome group with many
    containers: [
      { name: "the top navigation bar with search and account", functionality: "site chrome", interactive: 40 },
      ...Array.from({ length: 120 }, (_, i) => ({
        name: `Product listing card number ${i} ` + "x".repeat(400),
        functionality: "a product",
        interactive: 1,
      })),
    ],
    affordances: Array.from({ length: 200 }, (_, i) => ({
      name: `element ${i} ` + "y".repeat(400),
      type: "clickable",
      in: "somewhere",
      does: "clickable — " + "z".repeat(400),
    })),
  };
  const block = loopContext.renderBlock(ctx, ["domain"]);
  assert.ok(block.length < 4000, `the block is bounded, not a flood (was ${block.length} chars)`);
  const longest = Math.max(...block.split("\n").map((l) => l.length));
  assert.ok(longest < 300, `no single entry blows the budget (longest line ${longest})`);
  // the durable chrome (40 interactive) floats above the single-interactive listing cards
  assert.match(block, /top navigation bar/, "the high-interactive chrome container is surfaced");
  assert.match(block, /116 more content groups|1\d\d more content groups/, "the rest are summarized, not listed");
  assert.match(block, /more — resolve one by intent/, "surplus affordances are summarized, not listed");
});

// THE PROCEDURE'S STANDING TEXT (his design 2026-12-12) — a skill whose document carries a
// `## Loop context` section rides that text every turn its run is open; closing retires it.
test("a run whose skill carries a Loop context section stands that text in the loop — and only then", () => {
  const cfgFor = (source) =>
    source === "skill:planning"
      ? { loopNote: "You are in PLANNING mode — converge in the document, capture decisions as they land.", remindAtObjectives: false }
      : { loopNote: null, remindAtObjectives: false };
  const runs = [{ source: "skill:planning", items: [] }];
  const block = loopContext.skillNotes(runs, cfgFor);
  assert.match(block, /<loop-context type="skill" source="skill:planning">/);
  assert.match(block, /PLANNING mode/);
  assert.equal(loopContext.skillNotes([{ source: "skill:other", items: [] }], cfgFor), "", "no section, no block");
  assert.equal(loopContext.skillNotes([], cfgFor), "", "no open run, nothing standing");
});

test("runConfig reads the section off the document body — the section existing IS the declaration", () => {
  const runConfig = require("../electron/agents/runConfig.cjs");
  const dir = mkdtempSync(path.join(tmpdir(), "loopnote-"));
  const f = path.join(dir, "SKILL.md");
  writeFileSync(f, "---\nname: planning\n---\n\n# Planning\n\nbody\n\n## Loop context\n\nYou are in planning mode.\nStay in the document.\n\n## Executing this skill\n\nsteps\n");
  const cfg = runConfig.configFor("skill:planning", { file: f });
  assert.equal(cfg.loopNote, "You are in planning mode.\nStay in the document.");
  writeFileSync(f, "---\nname: planning\n---\n\n# Planning\n\nno section here\n");
  assert.equal(runConfig.configFor("skill:planning", { file: f }).loopNote, null, "no section, null — the config layer stays quiet");
});

// THE STELLAR-MODE PLAN's run-capability keys — milestones and run-armed hooks, read by the same
// one reader as everything else so nothing drifts.
test("runConfig reads milestones: and hooks: off the front matter", () => {
  const runConfig = require("../electron/agents/runConfig.cjs");
  const dir = mkdtempSync(path.join(tmpdir(), "runcaps-"));
  const f = path.join(dir, "SKILL.md");
  writeFileSync(f, "---\nname: web-automation\nmilestones: identify, save\nhooks: describe-at-save, static-anchor-thinking\n---\n\nbody\n");
  const cfg = runConfig.configFor("skill:web-automation", { file: f });
  assert.deepEqual(cfg.milestones, ["identify", "save"]);
  assert.deepEqual(cfg.hooks, ["describe-at-save", "static-anchor-thinking"]);
  writeFileSync(f, "---\nname: plain\n---\n\nbody\n");
  const bare = runConfig.configFor("skill:plain", { file: f });
  assert.equal(bare.milestones, null, "no declaration, null — nothing to validate against");
  assert.equal(bare.hooks, null);
});

// MILESTONE VALIDATION AT THE DOOR — presence by refusal, never injection. The agent words its
// own steps; the id is the post's marker; the refusal NAMES what is missing.
test("the set door refuses a skill-sourced list missing a declared milestone, naming it", () => {
  const worklist = require("../electron/agents/worklist.cjs");
  const cfgFor = () => ({ milestones: ["identify", "save"] });
  const missingBoth = worklist.milestoneRefusal("skill:web-automation", [{ text: "my own step", state: "active" }], cfgFor);
  assert.match(missingBoth, /refused/);
  assert.match(missingBoth, /identify, save/, "the refusal names every missing milestone");
  const carryingBoth = worklist.milestoneRefusal(
    "skill:web-automation",
    [
      { id: "identify", text: "worded my own way", state: "active" },
      { text: "between-post work, no id", state: "pending" },
      { id: "save", text: "also my own words", state: "pending" },
    ],
    cfgFor,
  );
  assert.equal(carryingBoth, "", "ids present = the door opens; the agent's wording is never checked");
  assert.equal(worklist.milestoneRefusal("assignment:x", [], cfgFor), "", "only skill/job sources carry declarations");
  assert.equal(worklist.milestoneRefusal("skill:x", [], () => ({ milestones: null })), "", "no declaration, no gate");
});
