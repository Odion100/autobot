// smoke:write-door-reach — A WRITE DOOR'S ANSWER MUST BE ABOUT A WORLD THE READER CAN ACT IN.
//
// Two defects, one family, measured by two agents in their own work and then reproduced here through
// the real handlers. Both answered truthfully about something, and about something other than what the
// writer had asked — which is the shape no guard catches, because nothing is throwing.
//
// A · THE NEAR-DUPLICATE CHECK READ SCOPES THE WRITER CANNOT. There is one vector collection for every
// scope, so the raw search behind it spanned the whole store while `context()` reads `scopes.allowed`
// and nothing else. A hit outside those scopes came back worded like any other — *a similar note
// already exists … supersede it next time instead* — and the writer cannot read it, edit it, supersede
// it or forget it. buAPI met this twice: 0.81, then 0.93 where the convergence was PROVABLE, because
// BUApp had told them in chat that they had banked that very fact after buAPI diagnosed it for them.
// Two repos keeping one world-fact for their own readers, reported as a duplication to clean up.
//
// B · AN EDIT ACCEPTED THE EDGES AND DISCARDED THEM IN SILENCE. `remember` takes `relations` and
// `uses` on every call and the handler passes its args WHOLE to the edit path, which destructured five
// fields and dropped both — then answered "Updated". systemlynx-44 measured the consequence from the
// other end: 84 of 84 system-scope records carry no `relations:` key at all, frozen out of a law that
// is live on the create path.
//
// THE CONTROL IS WHAT MAKES THE FIRST HALF MEAN ANYTHING, and it is asserted beside the finding rather
// than after it: a READABLE neighbour at comparable closeness must still come back with the supersede
// sentence. Without that, "the supersede sentence is gone" is also what deleting the near-duplicate
// check looks like. The split rests on what the reader can reach, never on the score.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// AUTOBOT_CONTEXT_DIR DOES NOT PIN EVERYTHING, AND ASSUMING IT DOES IS HOW A SUITE WRITES INTO HIS
// REAL STORE. `concepts.cjs` resolves its root and its collection lazily, so the memory shelf and the
// vector search both ride scratch — but `context.cjs` hardcodes `ROOT = ~/.autobot/context` with no
// env door, so the FILE shelves (observations, legacy notes) resolve to the real home directory
// whatever this variable says. Measured on this very suite, 2026-12-25: its pre-fold fixture landed
// in `~/.autobot/context/observations/projects/mine/` and the finally below removed only the scratch
// dir. So the file fixture is cleaned up by PATH, explicitly, under a scope nothing else uses — the
// same split `tests/context.js` and `systemview/modules/Test.js` both carry a note about.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "write-door-reach-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "write-door-reach-spec";
fs.mkdirSync(scratch, { recursive: true });
let realObsDir = null;

const concepts = require("../electron/agents/concepts.cjs");
const ctx = require("../electron/agents/context.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };
const textOf = (r) => String(((r.content || [])[0] || {}).text || "");

// Two sessions whose readable scopes do not overlap except in `system` — which is exactly the shape
// two agents on two projects have, and the shape the measured case had.
const THEIRS = ctx.toolsFor({ slot: "buapp", projectCode: "wdr-theirs" });
const MINE = ctx.toolsFor({ slot: "buapi", projectCode: "wdr-mine" });
const remOf = (t) => t.find ? t.find((x) => x.name === "remember") : t.remember;

const FACT =
  "a mongoose read anywhere is not a raw read — select false makes a present field read as ABSENT " +
  "through every mongoose, so a model read wearing a raw read's face hides the field";

try {
  // The one concept both sides file under lives in `system`, which both can read — so the only thing
  // standing between the two records is the scope each MEMORY sits in, which is the subject here.
  await concepts.save({
    id: "the-store", scope: "system", kind: "concept", label: "the store",
    body: "where records live and are read back, across every scope a session can see", relations: [],
  });

  const theirRemember = remOf(THEIRS), myRemember = remOf(MINE);
  const edges = [{ verb: "relates-to", to: "concept:system:the-store", relationship: "the fixture every write here is about" }];

  // ── A · the unreadable neighbour ──────────────────────────────────────────────────────────────
  const theirs = await theirRemember.handler(
    { text: FACT, scope: "project:wdr-theirs", concept: "the-store", relations: edges, subscribe: "no" }, {});
  assert.ok(/Remembered as/.test(textOf(theirs)), "their record has to land before mine can meet it");

  const mine = await myRemember.handler(
    { text: `${FACT} — and I measured it again on my own side today`, scope: "project:wdr-mine", concept: "the-store", relations: edges, subscribe: "no" }, {});
  const mineText = textOf(mine);

  // THE PRESCRIPTION, NOT THE WORD — the corroboration sentence says "not yours to supersede", so a
  // bare /supersede/ can never be absent and asserting it would be asserting nothing reachable.
  assert.ok(!/a similar note already exists/.test(mineText), `the near-duplicate sentence survived: ${mineText}`);
  assert.ok(!/supersede it next time instead/.test(mineText), `the supersede prescription survived: ${mineText}`);
  ok("A NEIGHBOUR IN A SCOPE THE WRITER CANNOT READ IS NEVER PRESCRIBED A SUPERSEDE — the one motion the store refuses them is the one the door used to offer");

  assert.match(mineText, /CORROBORATED in project:wdr-theirs, which this session cannot read/);
  assert.match(mineText, /not yours to supersede/);
  ok("...it is named as CORROBORATION instead, with the scope it sits in — the writer learns the fact travelled, which is the most interesting thing the instrument knows and the cheap fix would have suppressed");

  // ── A · the control, which is the whole proof ─────────────────────────────────────────────────
  const again = await myRemember.handler(
    { text: `${FACT} — a third wording of the same thing, written on my own side`, scope: "project:wdr-mine", concept: "the-store", relations: edges, subscribe: "no" }, {});
  const againText = textOf(again);
  assert.match(againText, /a similar note already exists/);
  assert.match(againText, /supersede it next time instead/);
  ok("A READABLE NEIGHBOUR STILL GETS THE SUPERSEDE SENTENCE, UNCHANGED — the remedy is real there, so the wording is; the split is reachability and not closeness");

  assert.match(againText, /CORROBORATED in project:wdr-theirs/);
  ok("...and BOTH lines stand together on one save: they answer different questions, and neither crowds the other out");

  // ── B · the edit door, on a record that can hold edges ────────────────────────────────────────
  const id = /Remembered as (\S+?) in/.exec(mineText)[1];
  const verbs = () => (concepts.lookup({ id, scope: "project:wdr-mine" }).concept.relations || []).map((r) => r.verb);
  assert.ok(!verbs().includes("contradicts"));

  const edited = await myRemember.handler({
    id, scope: "project:wdr-mine", text: "corrected body — and these are the edges I am stating on the edit",
    relations: [{ verb: "contradicts", to: "concept:system:the-store", relationship: "stated on the EDIT, which used to be discarded in silence" }],
    subscribe: "no",
  }, {});
  assert.match(textOf(edited), /1 of 1 stated edge added/);
  assert.ok(verbs().includes("contradicts"), "the edge has to be ON the record, not merely reported");
  ok("AN EDGE STATED ON AN EDIT LANDS ON THE RECORD, AND THE REPLY SAYS SO — the door accepted these and threw them away while answering \"Updated\"");

  const restated = await myRemember.handler({
    id, scope: "project:wdr-mine", text: "corrected a second time",
    relations: [{ verb: "contradicts", to: "concept:system:the-store" }], subscribe: "no",
  }, {});
  assert.match(textOf(restated), /The 1 edge you stated was already on the record\./);
  assert.equal(verbs().filter((v) => v === "contradicts").length, 1);
  ok("...restating one is idempotent rather than a second copy — an edit ADDS to what the author tied the record to, it does not re-author the whole set from memory");

  const plain = await myRemember.handler({ id, scope: "project:wdr-mine", text: "a plain correction, no edges stated", subscribe: "no" }, {});
  assert.ok(!/edge/.test(textOf(plain)), `a plain text edit talked about edges: ${textOf(plain)}`);
  ok("...and a plain text correction says nothing about edges at all — silence where none were stated, so the ordinary edit reads exactly as it always read");

  // ── B · the edit door, on a record that cannot ────────────────────────────────────────────────
  // A pre-fold record is a FILE, and a file holds no edges — so the honest answer is not a refusal of
  // the whole edit (that would have blocked a correction worth having) and not silence either.
  const op = ctx.obsPlace("project:wdr-mine");
  realObsDir = op.dir;
  ctx.writeNote(op.dir, {
    id: "a-pre-fold-observation-abcd", title: "a pre-fold observation",
    body: "written before the fold, living on the observation shelf as a file",
    by: "write-door-reach", created: new Date(1798000000000).toISOString(),
  });
  const rows = concepts.read().length;
  const preFold = await myRemember.handler({
    id: "a-pre-fold-observation-abcd", scope: "project:wdr-mine", text: "the text correction lands, and it is worth having",
    relations: [{ verb: "relates-to", to: "concept:system:the-store" }], subscribe: "no",
  }, {});
  const preText = textOf(preFold);
  assert.match(preText, /did NOT land/);
  assert.match(preText, /predates the fold/);
  assert.match(preText, /The text edit did\./);
  ok("ON A PRE-FOLD RECORD THE EDGES CANNOT LAND, AND THE REPLY SAYS WHICH HALF OF THE EDIT DID — \"Updated\" was true about the text and silent about everything an edge buys");

  assert.ok(fs.readFileSync(path.join(op.dir, "a-pre-fold-observation-abcd.md"), "utf8").includes("the text correction lands"));
  assert.equal(concepts.read().length, rows);
  ok("...and the text edit really did land while the store gained no row — the two halves of that sentence are both measured, because reporting the refusal and quietly minting a record would be the same defect wearing the fix's clothes");

  console.log(`\n${n} assertions, all green — a write door's answer is about a world the reader can act in`);
} finally {
  try { vectors.drop("write-door-reach-spec"); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
  // THE FIXTURE THAT LANDED OUTSIDE SCRATCH — removed by the path it really went to, and only if the
  // scope is this suite's own, which is why the scopes are named `wdr-*` rather than something a real
  // project could ever be called. `rmSync` on the ONE file, then `rmdir` on the directory, which fails
  // by design if anything else is in there: a suite that cleans up more than it made is the next defect.
  if (realObsDir && /[\\/]wdr-mine$/.test(realObsDir)) {
    try { fs.rmSync(path.join(realObsDir, "a-pre-fold-observation-abcd.md"), { force: true }); } catch {}
    try { fs.rmdirSync(realObsDir); } catch {}
  }
}
process.exit(0);
