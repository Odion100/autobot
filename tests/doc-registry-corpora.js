// smoke:doc-registry — G-45, EVERY REGISTERED PROJECT GETS A SEARCHABLE DOC-REGISTRY.
//
// The corpus `context-retrieval` names as "has this been DECIDED?" existed for one project; the
// other seven registered documents the system counts but could not search. ensureRegistryCorpora
// sweeps the registry and ensures each project's doc-registry corpus exists — registry-fed,
// permanent, NAMED-ONLY. These pin the resolution (which code → which corpus, deduped, named-only)
// with every seam injected, so no embedder and no real registry are touched.
//
// Run: npm run smoke:doc-registry
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

let n = 0;
const ok = (w) => {
  n += 1;
  console.log("  ok  " + w);
};

const { ensureRegistryCorpora, registryProjects } = require("../electron/agents/docs.cjs");

async function main() {
  // --- resolution: dedup by code, keep existing names, new projects get a derived name, named-only ---
  {
    const calls = [];
    const indexFn = async (name, opts) => {
      calls.push({ name, opts });
      return { indexed: 1, skipped: 0, changedFiles: 1 };
    };
    const projectsOf = () => ["BUApp", "buweb", "systemview-test"];
    const existingOf = () => [
      { name: "systemview-doc-registry", registry: "systemview-test", agents: [] },
      { name: "buapp-doc-registry", registry: "BUApp", agents: "everyone" },
    ];
    await ensureRegistryCorpora({ as: "system", indexFn, projectsOf, existingOf });
    const byCode = (c) => calls.find((x) => x.opts.registry === c);

    // DEDUP BY REGISTRY CODE, not name — systemview-test refreshes the EXISTING corpus, never a dup
    assert.strictEqual(byCode("systemview-test").name, "systemview-doc-registry");
    ok("systemview-test refreshes systemview-doc-registry (deduped by code, not a systemview-test-doc-registry dup)");

    assert.strictEqual(byCode("BUApp").name, "buapp-doc-registry");
    assert.strictEqual(byCode("buweb").name, "buweb-doc-registry");
    ok("an existing corpus keeps its name; a new project gets <lowercased-code>-doc-registry");

    for (const c of calls) {
      assert.strictEqual(c.opts.kind, "permanent");
      assert.deepStrictEqual(c.opts.agents, [], `${c.name} must be named-only`);
    }
    ok("every doc-registry is registry-fed, permanent, and NAMED-ONLY (buapp's 'everyone' corrected back)");
  }

  // --- one unrootable project (index throws) does not stop the rest ---
  {
    const indexFn = async (name, opts) => {
      if (opts.registry === "ghost") throw new Error("unknown project");
      return { indexed: 1 };
    };
    const out = await ensureRegistryCorpora({ indexFn, projectsOf: () => ["ghost", "buweb"], existingOf: () => [] });
    assert.strictEqual(out.find((x) => x.code === "ghost").ok, false);
    assert.strictEqual(out.find((x) => x.code === "buweb").ok, true);
    ok("an unrootable project is reported failed; the rest still index");
  }

  // --- registryProjects reads distinct, sorted projects off the registry file ---
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "docreg-"));
    const f = path.join(tmp, "documents.json");
    fs.writeFileSync(
      f,
      JSON.stringify([{ id: "a", project: "buAPI" }, { id: "b", project: "buAPI" }, { id: "c", project: "autobot" }, { id: "d" }]),
    );
    process.env.AUTOBOT_DOCUMENTS = f;
    try {
      assert.deepStrictEqual(registryProjects(), ["autobot", "buAPI"]);
      ok("registryProjects returns distinct, sorted projects and ignores rows with no project");
    } finally {
      delete process.env.AUTOBOT_DOCUMENTS;
    }
  }

  console.log(`\n  ${n} checks passed — every registered project gets a named-only doc-registry, automatically.\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
