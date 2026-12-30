// `openRun` AND `openRunCount` — RFC-102 §1's ambient fields, and `liveRunsFor` underneath them.
//
// Proven against real run records written by the module's OWN writers, the same discipline
// tests/run-abandoned.js states: the record shape is the thing under test, and a fixture that
// invents it proves only what we already believed.
//
// WHAT THIS SUITE EXISTS TO PIN, and it is one decision rather than a field: a DECLARED-ABANDONED
// run is not a run this session is working under. `openRunsFor` deliberately returns abandoned runs
// — the chaser has to see them, because declared-and-unaccounted is exactly what keeps being nudged
// — so an ambient field built on it would report a session as working on the strength of finished
// business. Measured on one real session 2026-12-27: fifteen open sourced runs, FOURTEEN abandoned,
// one live. The reminder these fields feed is about work NOTHING is holding, so that would have
// inverted the signal the field exists to give.
//
// Run: npm run smoke:ambient-open-run
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// THE STORE IS SCRATCH — set before the require, because DIR is read at module load.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-ambient-open-run-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
// AND THE CONTEXT STORE IS SCRATCH TOO — measured 2026-12-30: this suite pinned worklists alone,
// so every run it opened had its hold COLLECTION written into the REAL ~/.autobot/context store
// (12 skill:rfc-execution holds re-minted on every gate run, session tail = this suite's name),
// which is exactly the live-state leak hold-endings' gate check exists to catch. A world is every
// store the doors under test can reach, not the one the suite is about.
process.env.AUTOBOT_CONTEXT_DIR = path.join(scratch, "context");
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

const worklist = require("../electron/agents/worklist.cjs");
const hooks = require("../electron/agents/hooks.cjs");

const SESSION = "session:systemview-test:ambient-open-run";
const open = [
  { text: "step one", state: "done" },
  { text: "step two", state: "active" },
];
const finished = [{ text: "the only step", state: "done" }];

// ── 1 · NO RUN AT ALL → no live runs, and the field will therefore be ABSENT ──────────────────
assert.deepEqual(worklist.liveRunsFor(SESSION), [], "a session with no runs owns no live ones");

// ── 2 · AN OPEN SOURCED RUN IS LIVE ───────────────────────────────────────────────────────────
worklist.writeRun("amb-live", SESSION, open, "skill:rfc-execution");
let live = worklist.liveRunsFor(SESSION);
assert.equal(live.length, 1, "one open sourced run is one live run");
assert.equal(live[0].source, "skill:rfc-execution", "and it is named by its source");

// ── 3 · A FINISHED RUN IS NOT LIVE — every item done closes it ─────────────────────────────────
worklist.writeRun("amb-done", SESSION, finished, "assignment:already-finished");
live = worklist.liveRunsFor(SESSION);
assert.equal(live.length, 1, "a run with every item done is not live");
assert.equal(live[0].source, "skill:rfc-execution");

// ── 4 · THE DECISION — A DECLARED-ABANDONED RUN IS NOT LIVE, THOUGH IT IS STILL OPEN ───────────
worklist.writeRun("amb-dead", SESSION, open, "assignment:declared-abandoned");
assert.equal(worklist.openRunsFor(SESSION).length, 2, "both open runs are open as far as the chaser is concerned");
worklist.markStatus("amb-dead", { text: "abandoned — waiting on his press", by: "systemview-test" });
assert.ok(worklist.abandonmentOf("amb-dead"), "the status declares it abandoned");
assert.equal(
  worklist.openRunsFor(SESSION).length,
  2,
  "openRunsFor STILL returns it — the chase must keep seeing a declared abandonment, which is why the filter lives in liveRunsFor and not there",
);
live = worklist.liveRunsFor(SESSION);
assert.equal(live.length, 1, "but it is not a run this session is working under");
assert.equal(live[0].source, "skill:rfc-execution", "the live one is the one that answers");

// ── 5 · EVERY RUN ABANDONED → NOTHING LIVE, which is the case the reminder is for ──────────────
worklist.markStatus("amb-live", { text: "abandoned — blocked on a peer", by: "systemview-test" });
assert.equal(worklist.openRunsFor(SESSION).length, 2, "two runs still open");
assert.deepEqual(
  worklist.liveRunsFor(SESSION),
  [],
  "and NOTHING live — a session whose every run is declared dead is working under none of them",
);

// ── 6 · A RETRACTED STATUS BRINGS IT BACK, because abandonment is a declaration and not a state ─
worklist.markStatus("amb-live", { text: "", by: "systemview-test" });
live = worklist.liveRunsFor(SESSION);
assert.equal(live.length, 1, "clearing the status makes the run live again");
assert.equal(live[0].source, "skill:rfc-execution");

// ── 7 · NEWEST FIRST — the opposite of openRunsFor's stalest-first chase order ─────────────────
// `openRun` names ONE of several and `openRunCount` says whether that was a pick, so which one is
// named has to be the one being worked rather than the one longest forgotten.
//
// THIS CHECK WAS A COIN FLIP UNTIL 2026-12-27 AND TWO PEERS CAUGHT IT. It wrote the second run
// immediately after the first and asserted an ordering; on a fast machine both writes land in the
// SAME MILLISECOND, `updatedAt` ties, and the sort has nothing to order by — so it passed or failed
// on where a millisecond boundary happened to fall. autobot got a red, work-manager got a green on
// the same tree twenty minutes apart, and my own first run was one of the greens.
//
// SO THE GAP IS FORCED RATHER THAN HOPED FOR. Writing with a real gap is what makes the newest-first
// rule testable at all; the TIE is then tested on purpose, below, against the stable fallback.
await new Promise((r) => setTimeout(r, 5));
worklist.writeRun("amb-second", SESSION, open, "assignment:the-newer-one");
live = worklist.liveRunsFor(SESSION);
assert.equal(live.length, 2, "two live runs");
assert.ok(
  (Number(live[0].updatedAt) || 0) > (Number(live[1].updatedAt) || 0),
  "the fixture really did produce two distinct stamps — otherwise this check is about the tiebreak, not the ordering",
);
assert.equal(live[0].source, "assignment:the-newer-one", "the NEWEST is named first");

// ── 7b · AND A GENUINE TIE IS BROKEN DETERMINISTICALLY, which is the case that flaked ───────────
// Same stamp on both, which is the real case a procedure that splits its list produces. The answer
// must be STABLE rather than meaningful: the same set has to answer the same way every time, across
// processes and whatever order the filter produced.
{
  // A DIFFERENT SLOT, not a different session id — resolution is by PLACE, which check 8 below
  // asserts and which I forgot one block after writing it: `session:systemview-test:…-tied` is the
  // same slot, so it saw all four runs and the fixture read as broken rather than as mis-scoped.
  const tied = "session:tie-slot:1";
  worklist.writeRun("amb-tie-a", tied, open, "assignment:tie-a");
  worklist.writeRun("amb-tie-b", tied, open, "assignment:tie-b");
  const rows = worklist.liveRunsFor(tied);
  assert.equal(rows.length, 2, "two live runs in the tied session");
  // Force the tie rather than wait for one: whatever the clock did, make the stamps equal on disk.
  //
  // THE FILES ARE FOUND BY THEIR CONTENT, NOT BY REBUILDING THEIR NAME. `fileFor` slugs an owner by
  // replacing every non-alphanumeric run with a dash, stripping the edges and slicing the last 90 —
  // a PRIVATE rule, and a test that reimplements it is a second copy that drifts the first time the
  // slug changes. My first attempt guessed `owner.replace(/:/g,'-')` and silently matched nothing,
  // which read as the tie not reproducing rather than as the fixture missing its own files.
  const stamp = Math.max(...rows.map((r) => Number(r.updatedAt) || 0));
  const owners = new Set(rows.map((r) => String(r.owner)));
  let touched = 0;
  for (const name of fs.readdirSync(process.env.AUTOBOT_WORKLISTS_DIR)) {
    if (!name.endsWith(".json") || name.startsWith(".")) continue;
    const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, name);
    let j;
    try { j = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
    if (!j || !owners.has(String(j.owner))) continue;
    j.updatedAt = stamp;
    fs.writeFileSync(f, JSON.stringify(j));
    touched += 1;
  }
  assert.equal(touched, 2, "the fixture found and re-stamped BOTH run files — otherwise the tie below is not being exercised at all");
  const first = worklist.liveRunsFor(tied);
  const second = worklist.liveRunsFor(tied);
  assert.equal(first.length, 2, "both still live with equal stamps");
  assert.equal(
    first.map((r) => r.source).join("|"),
    second.map((r) => r.source).join("|"),
    "A TIE ANSWERS THE SAME WAY TWICE — stable, which is the whole requirement; meaningful is not available and is not claimed",
  );
  assert.equal(
    (Number(first[0].updatedAt) || 0),
    (Number(first[1].updatedAt) || 0),
    "and the stamps really were equal, so this exercised the fallback rather than the clock",
  );
}
const stalest = worklist.openRunsFor(SESSION);
assert.ok(
  stalest.findIndex((r) => r.source === "assignment:the-newer-one") > 0,
  "while the chase order puts the newest LAST — the two orderings are deliberately opposite",
);

// ── 8 · ANOTHER SESSION IN THE SAME SLOT SHARES THE RUNS; A DIFFERENT SLOT DOES NOT ────────────
// The resolution is by PLACE, not by session id — the chase matches the slot so work survives the
// session it was opened from. Asserted because the field is described as "this session's" and the
// truth is narrower in one direction and wider in the other.
assert.equal(
  worklist.liveRunsFor("session:systemview-test:a-different-session").length,
  2,
  "a second session in the same slot sees the same live runs",
);
assert.equal(
  worklist.liveRunsFor("session:buAPI:somebody-else").length,
  0,
  "another slot's session sees none of them",
);

// ── 9 · THE FIELDS ARE DECLARED, so a hook author can discover them ───────────────────────────
const ambient = Object.fromEntries((hooks.AMBIENT || []).map((a) => [a.name, a.what]));
assert.ok(ambient.openRun, "openRun is declared in hooks.AMBIENT");
assert.ok(ambient.openRunCount, "openRunCount is declared in hooks.AMBIENT");
assert.match(
  ambient.openRun,
  /abandon/i,
  "and the declaration says what it does with an abandoned run, because that is the field's one surprise",
);

// ── 10 · THE STAMP IS CONDITIONAL — absent, not empty, when there is none ──────────────────────
// The claim's own wording: "on a session with no run the field is absent rather than empty, so a
// hook asking whether it exists gets a true answer." Asserted on the SHAPE the choke point builds,
// because an empty string would satisfy a truthiness check and answer `exists` the wrong way.
const stampOf = (session) => {
  const l = worklist.liveRunsFor(session) || [];
  const openRun = l.length && l[0].source ? String(l[0].source) : null;
  return { ...(openRun ? { openRun, openRunCount: l.length } : {}) };
};
assert.deepEqual(stampOf("session:buAPI:somebody-else"), {}, "no run → neither field is present at all");
assert.ok(!("openRun" in stampOf("session:buAPI:somebody-else")), "and `exists` can therefore answer false");
const stamped = stampOf(SESSION);
assert.equal(stamped.openRun, "assignment:the-newer-one");
assert.equal(stamped.openRunCount, 2, "the count rides beside it so naming one of two reads as a pick");

fs.rmSync(scratch, { recursive: true, force: true });
console.log("ok — ambient openRun: 10 checks, and a declared abandonment is not a run you are working under");
