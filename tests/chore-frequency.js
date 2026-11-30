// CHORE FREQUENCY — his "twice weekly". The count rides the chore line, closes accumulate in the
// closes log, and boardFor is DONE only once the count clears the need. A once-per-period line (every
// chore ever written) stays byte-for-byte what it was. Run: npm run smoke:chore-frequency
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-chore-freq-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
process.env.AUTOBOT_AGENT_DEFS_DIR = path.join(scratch, "agents");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_AGENT_DEFS_DIR, { recursive: true });

const worklist = require("../electron/agents/worklist.cjs");
const defs = require("../electron/agents/definitions.cjs");

const now = Date.now();

// --- closesSince: counts per place, honors the floor (all within seconds of now = same period) ---
worklist.stampClosed("skill:web", "session:buapp:s1", now - 3000);
worklist.stampClosed("skill:web", "session:buapp:s2", now - 2000); // same place, a 2nd close (newer)
worklist.stampClosed("skill:web", "session:other:s9", now - 1000); // a different place
assert.equal(worklist.closesSince("buapp", 0)["skill:web"], 2, "two closes in buapp");
assert.equal(worklist.closesSince("", 0)["skill:web"], 3, "three closes across every place");
assert.equal(worklist.closesSince("buapp", now - 2500)["skill:web"], 1, "the floor drops the older one");
assert.equal(worklist.closesSince("buapp", 0)["skill:never"], undefined, "a source with no closes is absent");

// --- choreLine round-trip via choresOf: count>1 is kept, count:1 is OMITTED (byte-for-byte) ---
defs.save({
  id: "a1",
  projectCode: "buapp",
  def: {
    chores: [
      { what: "skill:web", period: "weekly", count: 2 },
      { what: "skill:audit", period: "weekly", count: 1 },
    ],
  },
});
const chores = defs.choresOf("a1");
assert.equal(chores.find((c) => c.what === "skill:web").count, 2, "count 2 preserved");
assert.equal("count" in chores.find((c) => c.what === "skill:audit"), false, "count 1 omitted — unchanged on disk");

// --- boardFor honors the count ---
const board = defs.boardFor("a1", now);
const web = board.find((r) => r.what === "skill:web");
assert.equal(web.need, 2);
assert.equal(web.doneCount, 2, "both closes counted this period");
assert.equal(web.done, true, "done once the count clears the need");
const audit = board.find((r) => r.what === "skill:audit");
assert.equal(audit.need, 1);
assert.equal(audit.done, false, "a once-per-period line with no close is not done");
assert.equal(audit.doneCount, 0);

console.log("chore-frequency: all assertions passed");
