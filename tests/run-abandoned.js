// run.abandoned's payload — `abandonmentOf`, proven against real run records written by the module's
// OWN writers (not hand-built JSON: the record shape is the thing under test, and a fixture that
// invents it proves only what we already believe). A declared abandonment carries its judging
// signals; a run with no abandoned status says nothing; an account toggles `accounted` WITHOUT
// gating the event, because a drop with no account is the case most worth surfacing.
//
// Run: npm run smoke:run-abandoned
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// THE STORE IS SCRATCH — set before the require, because DIR is read at module load.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-run-abandoned-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });

const worklist = require("../electron/agents/worklist.cjs");

const items = [
  { text: "step one", state: "done" },
  { text: "step two", state: "active" },
];

// 1 · a run that is merely open is not an abandonment
worklist.writeRun("r-live", "owner", items, "job:proactive-development");
assert.equal(worklist.abandonmentOf("r-live"), null, "a running list is not an abandonment");

// 2 · a non-abandoned status still says nothing — ordinary status edits must not fire the event
worklist.markStatus("r-live", { text: "waiting on a rebase" });
assert.equal(worklist.abandonmentOf("r-live"), null, "a plain status is not an abandonment");

// 3 · declared abandoned with NO account — FIRES, and says so (the case most worth catching)
worklist.writeRun("r-drop", "owner", items, "job:proactive-development");
worklist.markStatus("r-drop", { text: "abandoned — he turned it off mid-run" });
const noAccount = worklist.abandonmentOf("r-drop");
assert.ok(noAccount, "a declared abandonment fires even with no account");
assert.equal(noAccount.accounted, false, "no attachment => accounted:false (the red flag)");
assert.equal(noAccount.attachments, 0);
assert.equal(noAccount.why, "abandoned — he turned it off mid-run");
assert.equal(noAccount.done, 1, "where it died — one of two done");
assert.equal(noAccount.total, 2);
assert.equal(noAccount.source, "job:proactive-development");
assert.equal(noAccount.id, "r-drop");

// 4 · attach an account — `accounted` flips, the payload still carries everything
await worklist.attach("r-drop", { kind: "report", ref: "the account" });
const accounted = worklist.abandonmentOf("r-drop");
assert.equal(accounted.accounted, true, "an attachment => accounted:true");
assert.equal(accounted.attachments, 1);
assert.equal(accounted.why, "abandoned — he turned it off mid-run", "attaching does not clear the status");

// 5 · the nudge count rides the payload — the 'was it chased, or dropped the moment it stalled' signal
worklist.markNudged(worklist.runOwner("r-drop"));
worklist.markNudged(worklist.runOwner("r-drop"));
assert.equal(worklist.abandonmentOf("r-drop").nudges, 2, "nudge count is read for 'timely?'");

// 6 · a run that does not exist is null, never a throw
assert.equal(worklist.abandonmentOf("no-such-run"), null);

console.log("run-abandoned: all assertions passed");

// ---- WHO HEARS AN ABANDONMENT ----------------------------------------------------------------
// Routed by systemview-8a, 2026-12-06, and TESTED by them before it reached me: `run.abandoned`
// fired only the ABANDONING session's own hooks. An agent carrying the hook heard only its own
// abandonments — never another agent's. The payload calls `accounted:false` "the case most worth
// catching", and a manager or auditor is exactly the disinterested third party who should catch
// it, so the one event built for a disinterested reader reached only the interested party. Their
// fallback was scanning run-*.json off disk.
//
// THE SHAPE CHOSEN, and why it is not a straight swap to emitAmbient: `emit` writes the session's
// FEED and its LEDGER; emitAmbient deliberately writes neither ("pushing a page event into every
// live session's feed would put a stranger's click in your chat"). Swapping would have bought
// reach by dropping the ledger record of an accountability event — the wrong trade. So the owner
// still goes through emit, and an ambient fan-out carries it to everyone else.
{
  const sessions = require("../electron/agents/sessions.cjs");
  const mk = (sessionId) => ({ sessionId, projectCode: "p", cwd: "/tmp", events: [], subs: new Set() });
  const all = [mk("owner"), mk("auditor"), mk("bystander")];

  // EVERY OTHER SESSION IS OFFERED IT — which is the whole fix.
  const offered = sessions.ambientAudience(all, "owner").map((s) => s.sessionId);
  assert.deepStrictEqual(offered, ["auditor", "bystander"], "everyone but the abandoning session");

  // ...AND THE OWNER IS NOT OFFERED IT TWICE. It already heard the event through emit(), which is
  // what put the entry in its feed and its ledger; firing its hook again here would double every
  // abandonment for the one agent guaranteed to know about it already.
  assert.ok(!offered.includes("owner"), "the owner does not hear its own abandonment twice");

  // With no exception named, an ordinary ambient event still reaches everyone.
  assert.strictEqual(sessions.ambientAudience(all).length, 3, "a plain ambient event excludes nobody");
  assert.strictEqual(sessions.ambientAudience(all, null).length, 3);
  assert.strictEqual(sessions.ambientAudience([]).length, 0, "no sessions is an empty audience, not a throw");

  // THIS IS AN OFFER, NOT A DELIVERY, and the distinction is what makes going ambient safe rather
  // than noisy: fireHooks only fires for a session that CARRIES the hook, so the real audience
  // narrows from this list to whoever armed `run.abandoned` — the auditor — and reaches no one
  // else's chat.
  console.log("  ok  an abandonment is offered to every session except the one that declared it");
}
