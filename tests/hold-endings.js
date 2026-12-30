// G-158 — NO HOLD OUTLIVES ITS RUN, pressed at every ending.
//
// Four ways a run stops being open. RFC-095 wired the release to ONE of them (the close), and the
// measured cost of the other three was 9 hold rows and 1 drop tombstone standing for runs that no
// longer existed — one of them carrying 1,745 deliveries. This suite presses each ending through
// its REAL door (writeRun, deleteRun, markStatus, attach) in a scratch world, and then aims the
// pure detector at the REAL files read-only — which is the half that reddens for a door nobody has
// written yet, the failure this gap IS.
//
// THE STORE IS PINNED BEFORE ANY REQUIRE, because worklist.cjs computes DIR at load — and because
// the one measured way a suite goes wrong against this module is reaching it unpinned and mutating
// the live holds file with nothing red (d-the-sweep-is-a-named-verb-and-never-a-module-load-side-effect).

import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "hold-endings-"));
process.env.AUTOBOT_CONTEXT_DIR = path.join(SCRATCH, "context");
process.env.AUTOBOT_WORKLISTS_DIR = path.join(SCRATCH, "worklists");
process.env.AUTOBOT_DOCUMENTS = path.join(SCRATCH, "documents.json");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_DOCUMENTS, "[]");

const concepts = require("../electron/agents/concepts.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const { excusedOf } = require("../electron/agents/nudge.cjs");

let n = 0;
const ok = (m) => { n += 1; console.log(`  ok  ${m}`); };

// ── the scratch world's vocabulary ──────────────────────────────────────────────────────────────
// The hold door looks its concept up before writing a row, so the world needs one real concept.
// Seeded through the store's own writer, not by hand, so the lookup is the real lookup.
const minted = await concepts.save({ id: "the-subject", scope: "system", label: "the subject", body: "What the scratch runs stand on.", kind: "concept" });
assert.ok(!minted.error, `minting the scratch concept failed: ${JSON.stringify(minted)}`);

const SESSION_A = "session:scratch:aaaa";
const SESSION_B = "session:scratch:bbbb";
const BY = "scratch";

const openRun = (id, source, session = SESSION_A) => {
  worklist.writeRun(id, session, [{ text: "the one step", state: "active" }], source);
  return id;
};
const holdOn = (run, session = SESSION_A) => {
  const h = concepts.hold({ id: "the-subject", scope: "system", run, by: BY, session });
  assert.ok(h.ok, `the hold refused: ${JSON.stringify(h)}`);
};
const standingRows = (run) => concepts.heldSets({ by: BY, run }).runs.flatMap((r) => r.concepts);

// ── ending 1 · the CLOSE releases (the one RFC-095 wired — pinned so a regression here is loud) ──
{
  openRun("r-close", "skill:ends-by-closing");
  holdOn("skill:ends-by-closing");
  assert.strictEqual(standingRows("skill:ends-by-closing").length, 1);
  worklist.writeRun("r-close", SESSION_A, [{ text: "the one step", state: "done" }], "skill:ends-by-closing");
  assert.strictEqual(standingRows("skill:ends-by-closing").length, 0, "the close releases");
  ok("the close releases — the wired ending still holds");
}

// ── ending 2 · the DELETE releases before it unlinks (the filed defect) ─────────────────────────
{
  openRun("r-del", "skill:ends-by-delete");
  holdOn("skill:ends-by-delete");
  assert.strictEqual(standingRows("skill:ends-by-delete").length, 1);
  assert.strictEqual(worklist.deleteRun("r-del"), true, "the delete itself still succeeds");
  assert.strictEqual(standingRows("skill:ends-by-delete").length, 0, "a deleted run's holds stop standing");
  ok("the delete releases — the filed defect");
}

// ── and the delete is SESSION-PRECISE: one agent, two sessions, one source ──────────────────────
// Two concepts, because the dedupe is {id, scope, run, by} on purpose — one agent's two sessions
// must not hold the same concept twice, so each session stands on its own subject here.
{
  const second = await concepts.save({ id: "the-other-subject", scope: "system", label: "the other subject", body: "What session B stands on.", kind: "concept" });
  assert.ok(!second.error, `minting the second concept failed: ${JSON.stringify(second)}`);
  openRun("r-mine", "skill:two-sessions", SESSION_A);
  openRun("r-theirs", "skill:two-sessions", SESSION_B);
  holdOn("skill:two-sessions", SESSION_A);
  const hB = concepts.hold({ id: "the-other-subject", scope: "system", run: "skill:two-sessions", by: BY, session: SESSION_B });
  assert.ok(hB.ok, `session B's hold refused: ${JSON.stringify(hB)}`);
  assert.strictEqual(standingRows("skill:two-sessions").length, 2);
  worklist.deleteRun("r-mine");
  const left = standingRows("skill:two-sessions");
  assert.strictEqual(left.length, 1, "deleting one session's run leaves the other session standing");
  assert.strictEqual(left[0].id, "the-other-subject", "and the survivor is the OTHER session's row");
  worklist.deleteRun("r-theirs");
  assert.strictEqual(standingRows("skill:two-sessions").length, 0);
  ok("a delete releases its own session's rows and nobody else's");
}

// ── ending 3 · the ABANDONMENT releases at the EXCUSAL, in both orders ──────────────────────────
{
  // Order one (the doctrine's): attach the account, then declare — the status write is the flip.
  openRun("r-ab1", "skill:ends-by-abandonment");
  holdOn("skill:ends-by-abandonment");
  await worklist.attach("r-ab1", { kind: "report", ref: "the-account" });
  assert.strictEqual(standingRows("skill:ends-by-abandonment").length, 1, "an account alone excuses nothing");
  worklist.markStatus("r-ab1", { text: "abandoned — waiting on his word" });
  assert.strictEqual(standingRows("skill:ends-by-abandonment").length, 0, "the declaration completes the excusal and releases");
  ok("abandonment releases at the flip — account first, declaration second");

  // Order two (the chased path's): declare first, get nudged, attach the account — attach flips it.
  openRun("r-ab2", "skill:chased-abandonment");
  holdOn("skill:chased-abandonment");
  worklist.markStatus("r-ab2", { text: "abandoned — blocked" });
  assert.strictEqual(standingRows("skill:chased-abandonment").length, 1, "a declaration with no account has not ended — the chaser keeps nudging, and the set keeps standing");
  await worklist.attach("r-ab2", { kind: "report", ref: "the-late-account" });
  assert.strictEqual(standingRows("skill:chased-abandonment").length, 0, "the account completes the excusal and releases");
  ok("abandonment releases at the flip — declaration first, account second");

  // And a non-account attachment buys nothing: ACCOUNT_KINDS is {report}, read, not re-derived.
  openRun("r-ab3", "skill:branch-is-not-an-account");
  holdOn("skill:branch-is-not-an-account");
  worklist.markStatus("r-ab3", { text: "abandoned — see the branch" });
  await worklist.attach("r-ab3", { kind: "branch", ref: "lane/some-branch" });
  assert.strictEqual(standingRows("skill:branch-is-not-an-account").length, 1, "a branch is not an account — unexcused, so the set stands and the chase continues");
  ok("a non-report attachment excuses nothing — the predicate is the chaser's own");
}

// ── the DETECTOR — pure, pressed against a population it can name ───────────────────────────────
{
  openRun("r-live", "skill:still-open");
  holdOn("skill:still-open");
  const standing = new Set([`skill:still-open ${SESSION_A}`]);
  const found = concepts.orphanedHolds({
    holds: [
      { id: "a", scope: "system", run: "skill:still-open", by: BY, session: SESSION_A },
      { id: "b", scope: "system", run: "skill:deleted-long-ago", by: BY, session: SESSION_A },
      { id: "c", scope: "system", run: "skill:still-open", by: BY }, // no session — judged on source
      { id: "d", scope: "system", run: "not-a-sourced-run", by: BY },
      // THE CROSS-SESSION SURVIVOR (measured 2026-12-30): a long-lived run's hold carries the
      // session that WROTE it while the run record carries the session that last touched it.
      // Session-ID matching read this as debris and the sweep took a LIVE run's standing set — so
      // orphanhood is judged on SOURCE + PLACE (the session's second segment, which survives a
      // reopen): reopening under the same source is the same run continuing, and its earlier
      // holds are its own.
      { id: "f", scope: "system", run: "skill:still-open", by: BY, session: `session:${String(SESSION_A).split(":")[1] || ""}:an-earlier-life` },
      // AND THE OTHER AGENT'S DEAD RUN STAYS DEAD: same source standing at a DIFFERENT place must
      // not keep this row alive — sources are global strings and two agents really do run one
      // skill at once, which is why source-alone matching was the over-correction.
      { id: "g", scope: "system", run: "skill:still-open", by: "someone-else", session: "session:another-agent:their-life" },
      // A SESSION THAT NAMES NO PLACE (the MCP hold door stamps the bare tail where run records
      // carry session:<place>:<id>) is judged on its source alone, like a session-less row.
      { id: "h", scope: "system", run: "skill:still-open", by: BY, session: "agent" },
    ],
    drops: [{ id: "e", scope: "system", run: "skill:deleted-long-ago", by: null }],
    standing,
  });
  assert.deepStrictEqual(found.holds.map((h) => h.id).sort(), ["b", "g"], "the dead source's hold and the other PLACE's hold are the orphans — a live source+place keeps every session's rows, including the earlier life's");
  assert.deepStrictEqual(found.drops.map((d) => d.id), ["e"], "the tombstone is the other half of the leak");
  ok("the detector names orphans by SOURCE + PLACE — a run that outlived its opening session keeps its holds, and another agent's dead twin does not ride them");
}

// ── the SWEEP — releases orphans through releaseRun itself, so the touch history is written ─────
{
  // Fabricate the measured shape: rows whose run record never existed in this world.
  concepts.hold({ id: "the-subject", scope: "system", run: "skill:a-run-somebody-deleted", by: BY, session: "session:scratch:dead" });
  // That hold refuses? No — hold() does not check the run records; that is exactly how an orphan
  // can exist at all, and why the sweep is owed.
  const before = concepts.heldSets({ by: BY }).runs.flatMap((r) => r.concepts).length;
  assert.ok(before >= 1, "the orphan was seeded");
  const swept = concepts.releaseOrphans({});
  assert.ok(swept.ok, `the sweep refused: ${JSON.stringify(swept)}`);
  assert.ok(swept.released >= 1, "the sweep released the orphan");
  assert.ok(swept.intoTouchHistory.length >= 1, "the orphan became a TOUCH, not a vanishing — the act wrote what a filter would have lost");
  const after = concepts.heldSets({ by: BY, run: "skill:a-run-somebody-deleted" }).runs.flatMap((r) => r.concepts);
  assert.strictEqual(after.length, 0);
  // And the sweep spared the open run's set:
  assert.strictEqual(standingRows("skill:still-open").length, 1, "the sweep never touches a standing run");
  ok("releaseOrphans clears the dead and spares the living, writing touch history for both");
}

// ── the RESURRECTION trap — the release must be the attach's LAST word ──────────────────────────
// The owner's live test caught what the first version of this suite could not: the account's
// attach released at the excusal flip and then its own collection step re-collected the attached
// gap's concepts, writing the freed rows straight back — release, then resurrect, inside one call.
// Invisible here before because the scratch attachments named no registered documents, so there
// was nothing to resurrect. This world carries one.
{
  const registry = require("../electron/markdown/registry.cjs");
  const abs = path.join(SCRATCH, "G-900.md");
  fs.writeFileSync(
    abs,
    `# G-900 — the resurrection bait\n\n<gap id="G-900" by="scratch"/>\n\n<ontology scope="project:scratch" label="the resurrection bait">\n<concept id="the-bait" label="the bait">\nWhat the resurrection trap holds — a concept a document declares, so the attach collects it.\n</concept>\n</ontology>\n`,
  );
  const up = registry.upsert({ id: "G-900", kind: "gap", path: abs });
  assert.ok(up.ok, `the scratch gap did not register: ${JSON.stringify(up)}`);
  const st = await concepts.stanzaOf(fs.readFileSync(abs, "utf8"), { home: abs });
  await concepts.replaceFrom(abs, st.concepts);

  openRun("r-resurrect", "skill:resurrection-trap");
  await worklist.attach("r-resurrect", { kind: "gap", ref: "G-900" });
  const heldRows = () => concepts.heldSets({ run: "skill:resurrection-trap" }).runs.flatMap((r) => r.concepts);
  assert.ok(heldRows().length >= 1, "the attach collected the document's concept — the bait is set");
  worklist.markStatus("r-resurrect", { text: "abandoned — the resurrection trap, declared" });
  assert.ok(heldRows().length >= 1, "the bare declaration still releases nothing");
  await worklist.attach("r-resurrect", { kind: "report", ref: "the-account" });
  assert.strictEqual(
    heldRows().length,
    0,
    "the account's attach ends the run LAST — its collection must not resurrect what the excusal released",
  );
  ok("the release is the attach's last word — a collected document cannot resurrect freed holds");
}

// ── THE GATE'S OWN EYE — the real files, read-only, the check that reddens for the next door ───
// The scratch env pins are process-wide, so the real world is read by explicit path. Nothing here
// writes: the gate asserting live state is exactly the detector the design orders, and after the
// one-time sweep it stays green unless a door nobody has written yet starts leaking again.
{
  const real = path.join(os.homedir(), ".autobot");
  const holdsFile = path.join(real, "context", "concept-holds.json");
  const runsDir = path.join(real, "worklists");
  if (fs.existsSync(holdsFile) && fs.existsSync(runsDir)) {
    const f = JSON.parse(fs.readFileSync(holdsFile, "utf8"));
    const standing = new Set();
    for (const name of fs.readdirSync(runsDir).filter((x) => x.endsWith(".json") && !x.startsWith("."))) {
      let r;
      try { r = JSON.parse(fs.readFileSync(path.join(runsDir, name), "utf8")); } catch { continue; }
      if (!r || !r.source) continue;
      const items = Array.isArray(r.items) ? r.items : [];
      const allDone = items.length > 0 && items.every((i) => i && i.state === "done");
      if (allDone) continue;
      if (excusedOf({ status: r.status, attachments: Array.isArray(r.attachments) ? r.attachments : [] })) continue;
      standing.add(`${r.source} ${r.session || ""}`);
    }
    const found = concepts.orphanedHolds({ holds: f.holds || [], drops: f.drops || [], standing });
    const say = (rows) => rows.map((r) => `${r.run} · ${r.scope}:${r.id} · by ${r.by || "?"}`).join("\n    ");
    assert.strictEqual(
      found.holds.length + found.drops.length,
      0,
      `holds are standing for runs that no longer exist — a door is leaking (G-158):\n    ${say(found.holds)}\n    ${say(found.drops)}\n  releaseOrphans() clears the debris; the leaking DOOR is the thing to find.`,
    );
    ok("the live files carry no orphans — every ending releases");
  } else {
    ok("no live store on this machine — the scratch endings above are the whole press");
  }
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log(`hold-endings: ${n} checks green`);
// The explicit exit is collection.js's own pattern: the store machinery holds the loop open after a
// clean run, and an assertion failure still exits non-zero through the uncaught exception above.
process.exit(0);
