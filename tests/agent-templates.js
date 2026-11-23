// EXPERT-AGENTS, as a test instead of an argument.
//
// THE CLAIMS, in the order they'd hurt if they broke:
//   1. A template made from an agent is the def shape verbatim with the identity BLANKED —
//      present and empty, so a reader sees exactly which answers a spawn owes.
//   2. The spawn creates a DEF ONLY, and refuses: a known id, a projectCode that does not
//      resolve, and a project that already has its agent (one agent per project is a rule).
//   3. A clone copies the COMPOSITION — corpora, hooks, chores — never the identity.
//   4. Carrying lives on the agent: a corpus scoped to somebody else still answers a slot whose
//      def carries it, and still refuses a slot that neither owns nor carries.
//
// Run: npm run smoke:templates
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-tpl-"));
process.env.HOME = scratch;
os.homedir = () => scratch;
process.env.AUTOBOT_AGENT_DEFS_DIR = path.join(scratch, ".autobot", "agents");
process.env.AUTOBOT_PROJECTS_FILE = path.join(scratch, ".autobot", "projects.json");
fs.mkdirSync(path.join(scratch, ".autobot"), { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_PROJECTS_FILE, JSON.stringify({ alpha: "/tmp/alpha", beta: "/tmp/beta" }));

const defs = require("../electron/agents/definitions.cjs");

// an existing agent to template from, carrying both halves
defs.save({ id: "manager", name: "manager", projectCode: "alpha", cwd: "/tmp/alpha",
  prompt: "run the fleet", corpora: ["how-we-work"], hooks: ["usage-check"], chores: ["audit weekly"] });

// 1 · template the manager's shape
const t = defs.createTemplate("manager-shape", "manager");
assert.equal(t.ok, true, t.error);
const tpl = defs.getTemplate("manager-shape");
assert.equal(tpl.id, "", "identity is blanked, present and empty");
assert.equal(tpl.projectCode, "", "projectCode blanked");
assert.equal(tpl.def.prompt, "run the fleet", "the role document's shape travels");
assert.deepEqual(tpl.def.corpora, ["how-we-work"], "the context half travels");
assert.equal(defs.createTemplate("manager-shape", "manager").ok, false, "create refuses a known template");

// 2 · the spawn's three refusals
assert.equal(defs.createAgent({ id: "manager", projectCode: "beta" }).ok, false, "refuses a known id");
assert.equal(defs.createAgent({ id: "fresh", projectCode: "nope" }).ok, false, "refuses an unresolvable project");
assert.equal(defs.createAgent({ id: "fresh", projectCode: "alpha" }).ok, false, "refuses a claimed project — one agent each");

// 3 · spawn from template + clone: composition copied, identity its own, def only
const made = defs.createAgent({ template: "manager-shape", id: "second", name: "Second Manager", projectCode: "beta", cloneFrom: "manager" });
assert.equal(made.ok, true, made.error);
const rec = defs.get("second");
assert.equal(rec.projectCode, "beta");
assert.equal(rec.cwd, "/tmp/beta", "cwd defaults from the project registry");
assert.equal(rec.def.prompt, "run the fleet", "role shape from the template");
assert.deepEqual(rec.def.corpora, ["how-we-work"], "clone copies carried corpora");
assert.deepEqual(rec.def.hooks, ["usage-check"], "clone copies hooks");
assert.deepEqual(rec.def.chores && rec.def.chores.length, 1, "clone copies chores");

// 4 · carrying lives on the agent — docs.carries unions def.corpora
const docs = require("../electron/agents/docs.cjs");
const corpus = { name: "how-we-work", agents: ["somebody-else"] };
assert.equal(docs.carries(corpus, "second"), true, "a def-carried corpus answers the carrier");
defs.save({ id: "manager", projectCode: "alpha", corpora: [] });
assert.equal(docs.carries(corpus, "manager"), false, "neither owned nor carried stays withheld");

console.log("agent-templates: all claims hold");
