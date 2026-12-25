// smoke:loop-context-announced — G-120. THE COMPOSED LOOP BLOCK IS ANNOUNCED.
//
// `loopContext.current()` composes a standing block every turn and `sendContent` puts it in the
// user message. Nothing emitted it, and the line that should have been its twin sits three lines
// below the omission: the every-turn SHELF is found in the same `content` array and emitted with
// its full text, so the shelf is on the live stream, in `s.events`, in `history()` and through
// `onEvent` — and the loop block was in none of them. A surface rendering what an agent is actually
// running on was left reading the CLI's own transcript for characters this process was holding.
//
// WHY THIS SUITE EXISTS BESIDE THE SAVED SPEC RATHER THAN INSTEAD OF IT. The spec doors prove the
// INVARIANT the emit rests on — that the block survives `sendContent` byte-identical as its own
// element, and that the shelf's prefix probe cannot see it. They cannot prove the emit FIRES,
// because they reach the Autobot service and the emit lives in the session path. Only driving a
// real session answers that, so that is what this does: open one, subscribe, send, and read the
// event off the stream. No model reply is waited on — `send()` emits and pushes synchronously, and
// the assertion is about what went onto the stream, not about what came back.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// SCRATCH BEFORE THE MODULE LOADS. `worklist.cjs` resolves DIR from the environment once at module
// load, and sessions requires it at ITS load — so a pin set afterwards reaches nothing and the run
// this suite writes would land in his real `~/.autobot/worklists`.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "loop-announced-"));
fs.mkdirSync(path.join(scratch, "work"), { recursive: true });
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
process.env.AUTOBOT_NUDGE_FILE = path.join(scratch, "nudge.json");

const sessions = require("../electron/agents/sessions.cjs");
const worklist = require("../electron/agents/worklist.cjs");
const loopContext = require("../electron/agents/loopContext.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

// A WATCHDOG, because the failure this suite can have is a HANG and a hang reports nothing. Driving
// a real session is the only way to answer whether the emit fires, and the cost of that is a door
// that can wait forever — so it is given a ceiling and the ceiling says where it stopped.
const watchdog = setTimeout(() => {
  console.error("TIMED OUT — the session never got far enough to assert. Last stage: " + stage);
  process.exit(1);
}, 90000);
watchdog.unref?.();
let stage = "opening the session";

const key = "loop-announced:t1";
console.log("  ..  opening a scratch session");
const s = await sessions.open({
  projectCode: "loop-announced",
  sessionId: "t1",
  cwd: path.join(scratch, "work"),
  permissionMode: "bypassPermissions",
});

// A RUN THAT DECLARES LOOP CONTEXT, and `skill:web-automation` is chosen because it is the one real
// skill whose front matter carries the declaration AND whose `## Loop context` section renders
// SYNCHRONOUSLY — no browser, no engine, no await. The domain half of the block needs a page and a
// fetch; the skill note does not, which is what makes a non-empty block reachable here at all.
stage = "writing the run";
console.log("  ..  session open, writing the declaring run");
const runId = worklist.newRunId ? worklist.newRunId() : `r-${process.pid}`;
worklist.writeRun(
  runId,
  s.worklistOwner,
  [{ id: "a", text: "stage the page", state: "active" }],
  "skill:web-automation",
);

const composed = loopContext.current(s.key, { session: s.worklistOwner });
assert.ok(composed, "precondition: the run declares loop context, so a block composes at all");
ok("the fixture composes a real block — a suite asserting an emit against an empty block proves nothing");

stage = "sending";
const seen = [];
sessions.subscribe(s.key, (e) => { if (e.kind === "context.injected") seen.push(e); });

sessions.send(s.key, "what is standing in front of me right now");

// `send()` emits synchronously before it pushes onto the input queue, so this is already decided.
// A small wait regardless, because a failure should be a failure and not a race read as one.
await new Promise((r) => setTimeout(r, 200));

const loop = seen.find((e) => e.moment === "loop-context");
if (!loop) {
  console.error("context.injected events seen:", JSON.stringify(seen.map((e) => e.moment)));
  console.error("history kinds:", JSON.stringify(sessions.history(s.key).map((e) => e.kind)));
}
assert.ok(loop, "a context.injected carrying moment=loop-context reached the stream");
ok("THE BLOCK IS ANNOUNCED — the event the shelf has always had, now on the layer that never did");

assert.equal(loop.text, composed, "the event carries the block VERBATIM, not a recomposition of it");
ok("verbatim — the characters the agent received, which is the only thing a surface showing them can use");

assert.equal(loop.chars, composed.length, "`chars` counts the text it shipped beside it");
ok("`chars` agrees with its own `text` — a length a reader can trust without measuring");

// AND THE FIELDS A CONSUMER ACTUALLY READS THAT THIS SUITE WAS SILENT ABOUT. RFC-097's drawer
// renders the block's `at` from `e.ts` and scopes the feed by `e.sessionId`; both are stamped by
// `emit()` for every event rather than by this call site, so they are guaranteed by construction —
// which is precisely why they were untested. Clean-by-construction and untested read identically
// from outside, and only the second one degrades silently when somebody reworks the envelope.
assert.ok(Number.isFinite(loop.ts), "the announcement carries a `ts` — the drawer's `at` is derived from it");
assert.equal(loop.sessionId, s.sessionId, "and the session that was handed the block, so a feed can be scoped to one conversation");
ok("`ts` and `sessionId` are on it — the envelope a consuming surface reads, asserted rather than assumed");

// THE TWO LAYERS STAY APART. The gap's filer corrected exactly this mistake in the other direction,
// reading a NAME MATCH as an IDENTITY MATCH between the subscribed-notes shelf and this block: both
// stand every turn, and they are different context. A single `moment` for both would have made them
// indistinguishable to the one reader who needs them apart.
assert.ok(
  !seen.some((e) => e.moment === "loop-context" && e.text.startsWith('<injected-context moment="every-turn"')),
  "the announced loop block is not the every-turn shelf wearing its name",
);
ok("the shelf and the loop block are separate moments — not one name over two layers");

// AND IT IS REACHABLE AFTER THE FACT, which is the half the gap was actually filed about: the surface
// that needs this renders sessions that closed hours ago, so a live listener is not enough.
const replayed = sessions.history(s.key).filter((e) => e.kind === "context.injected" && e.moment === "loop-context");
assert.equal(replayed.length, 1, "the event is in history(), not only on the live stream");
assert.equal(replayed[0].text, composed, "and history carries the same characters");
ok("in `history()` too — a watcher attaching late reads it, which a stream-only event could never give");

clearTimeout(watchdog);
sessions.kill(s.key);
console.log(`\n${n} assertions, all green — G-120: the composed loop block reaches the stream and the record`);
// EXIT RATHER THAN FALL OFF THE END. `kill` ends the session, and the SDK's own handles still hold
// the loop open afterwards — so a suite that merely finishes hangs forever at a green, which reads
// in CI as the one thing it is not.
process.exit(0);
