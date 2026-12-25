// smoke:memory-fork — RFC-099 slice 5. AGE OPENS A JUDGMENT; IT NEVER FIRES A TIMER.
//
// Four claims land here, and the shape of this suite follows the one sentence the design is most
// likely to fail on: *there is no third door where a memory simply stays a memory.* A system that
// surfaced candidates beautifully and left every one of them standing would pass every other
// assertion about this slice, so the OUTCOME is asserted directly and both arms of it are walked.
//
//   · THE EVIDENCE — a candidate arrives carrying what it has DONE, not its birthday: the count, who
//     reached it, through which of the five doors, and when it was last reached at all. Asserted per
//     door rather than on the total, because the total is the number that hides the delivery.
//   · THE DELIVERY ENTRY — `delivered` is in the vocabulary and `logDial` refuses anything outside
//     it, so a missing entry is a write that silently does nothing rather than a louder failure.
//   · THE VERDICT — recorded, append-only, newest last, and a judged record is HELD BACK from the
//     next reading. That is the whole of "so a keep is not re-litigated".
//   · NO THIRD DOOR — a graduation naming no chapter is refused; both terminal verdicts retire the
//     record; and the verdict outlives it.
//
// THE DOOR AN AGENT MEETS IS `list`, AND IT IS PROVED IN THE SAVED SPEC, NOT HERE. This file measures
// the store's half — the reading, the log, the retirement — through the real functions. A green here
// buys the module's behaviour; `specs/tests/Test.gateDoorFork.rfc099-s5.json` is what proves the
// evidence ARRIVES, which is the distinction note 7xh6 exists for.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "memory-fork-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "memory-fork-spec";
fs.mkdirSync(scratch, { recursive: true });

const concepts = require("../electron/agents/concepts.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SCOPE = "project:spec";
const body = (who) =>
  `${who} is written at enough length to be a real record rather than a stub the writer would ` +
  "refuse, and to give the derived space something with shape in it.";

const subject = async (id, docs) =>
  concepts.save({ id, scope: SCOPE, label: id.replace(/-/g, " "), body: body(id), ...(docs ? { docs } : {}) });

const memory = async (id, about, at) =>
  concepts.save({
    id, scope: SCOPE, kind: "memory", label: id.replace(/-/g, " "), body: body(id),
    ...(Number.isFinite(at) ? { at } : {}),
    relations: [{ verb: "relates-to", to: `concept:${about}`, relationship: "what this record is about" }],
  });

try {
  // ── THE VOCABULARY ────────────────────────────────────────────────────────────────────────────
  // `delivered` has to BE in it, and the test is the refusal rather than the array: `logDial`
  // validates `how` against the vocabulary, so a missing entry makes every delivery write nothing
  // at all while reporting a well-formed `{ok:false}` nobody reads.
  await subject("the-model");
  await memory("a-record-about-the-model", "the-model");

  assert.equal(concepts.logDial({ id: "a-record-about-the-model", scope: SCOPE, how: "delivered", by: "spec" }).ok, true);
  assert.equal(concepts.logDial({ id: "a-record-about-the-model", scope: SCOPE, how: "telepathy", by: "spec" }).ok, false);
  ok("`delivered` IS the vocabulary's fifth door — and a door outside it is refused, which is why a missing entry would be a silent no-op");

  for (const how of ["lookup", "search", "traverse", "held"])
    assert.equal(concepts.logDial({ id: "a-record-about-the-model", scope: SCOPE, how, by: "spec" }).ok, true);
  ok("and the four that were there still are — the entry was ADDED, not swapped in for one of them");

  // ── THE DEMAND READING ────────────────────────────────────────────────────────────────────────
  const d = concepts.demandOn({ id: "a-record-about-the-model", scope: SCOPE });
  assert.equal(d.count, 5);
  assert.deepEqual(Object.keys(d.how).sort(), ["delivered", "held", "lookup", "search", "traverse"]);
  assert.equal(d.delivered, 1);
  assert.deepEqual(d.by, ["spec"]);
  assert.ok(d.last > 0);
  ok("DEMAND IS READ PER DOOR, not as a total — the count, every door by name, the readers, and when it was last reached at all");

  // THE WHOLE POINT OF THE ENTRY, in one assertion: a record reached ONLY by delivery is
  // indistinguishable from an unwanted one on any reading that cannot see the door.
  await memory("a-record-only-ever-delivered", "the-model");
  concepts.logDial({ id: "a-record-only-ever-delivered", scope: SCOPE, how: "delivered", by: "spec" });
  const only = concepts.demandOn({ id: "a-record-only-ever-delivered", scope: SCOPE });
  assert.equal(only.count, 1);
  assert.equal(only.delivered, 1);
  assert.equal(only.how.lookup, undefined);
  assert.equal(only.how.search, undefined);
  ok("A RECORD REACHED ONLY BY DELIVERY READS AS REACHED — zero lookups and zero searches, and the arrival still counts");

  // ── THE READING ───────────────────────────────────────────────────────────────────────────────
  await subject("the-written-up-thing", ["corpus:how-we-work:claims.md#What a claim is"]);
  await memory("a-record-about-a-written-up-thing", "the-written-up-thing");

  const all = concepts.candidates({ scope: SCOPE });
  assert.equal(all.total, 3);
  const written = all.candidates.find((c) => c.id === "a-record-about-a-written-up-thing");
  assert.deepEqual(written.graduatesInto, ["corpus:how-we-work:claims.md#What a claim is"]);
  assert.equal(written.subjects.length, 1);
  assert.equal(written.subjects[0].tied, 1);
  ok("A CANDIDATE ARRIVES KNOWING WHERE A GRADUATION WOULD GO — its subject's own docs=, the same field the cap law branches on, read from the other end");

  // SUBJECTS ARE DISTINCT, NOT EDGES. A record written through `remember` reaches its home by two
  // edges since the fold, so an un-deduped list shows one subject twice at the moment somebody is
  // judging how many things the record is about.
  await concepts.save({
    id: "a-record-tied-twice", scope: SCOPE, kind: "memory", label: "a record tied twice", body: body("a-record-tied-twice"),
    relations: [
      { verb: "relates-to", to: "concept:the-model", relationship: "what this record is about" },
      { verb: "filed-under", to: "concept:the-model", relationship: "the concept this observation is filed under" },
    ],
  });
  const twice = concepts.candidates({ scope: SCOPE }).candidates.find((c) => c.id === "a-record-tied-twice");
  assert.equal(twice.subjects.length, 1);
  ok("TWO EDGES TO ONE SUBJECT IS ONE SUBJECT — the reading dedupes by address, so a reader is not told a record is about the same thing twice");

  // AGE ORDERS THE READING AND DOES NOT FILTER THE STORE.
  await memory("the-oldest-record", "the-model", Date.now() - 400 * 24 * 3600 * 1000);
  const ordered = concepts.candidates({ scope: SCOPE });
  assert.equal(ordered.candidates[0].id, "the-oldest-record");
  const cut = concepts.candidates({ scope: SCOPE, olderThan: Date.now() - 300 * 24 * 3600 * 1000 });
  assert.equal(cut.total, 1);
  assert.equal(cut.candidates[0].id, "the-oldest-record");
  assert.equal(concepts.read().filter((r) => r && r.kind === "memory").length, 5);
  ok("AGE OPENS THE QUESTION AND REMOVES NOTHING — oldest first, a cutoff narrows what comes up for judgment, and every record is still in the store afterwards");

  // NO SILENT CAP.
  const capped = concepts.candidates({ scope: SCOPE, limit: 2 });
  assert.equal(capped.candidates.length, 2);
  assert.equal(capped.total, 5);
  assert.equal(capped.heldBack, 3);
  assert.equal(capped.heldBackIds.length, 3);
  ok("A LIMIT NAMES WHAT IT LEFT OUT — the total, the held-back count and their addresses, because a truncation nobody reports reads as the whole set");

  // ── THE VERDICT ───────────────────────────────────────────────────────────────────────────────
  const noChapter = await concepts.fork({ id: "the-oldest-record", scope: SCOPE, verdict: "graduating" });
  assert.equal(noChapter.ok, false);
  assert.match(noChapter.why, /a graduation names the chapter/);
  assert.equal(concepts.forks({ id: "the-oldest-record", scope: SCOPE }).length, 0);
  ok("A GRADUATION WITH NO CHAPTER IS REFUSED and records NOTHING — a keep by another name is the third door this design does not have");

  const notAVerdict = await concepts.fork({ id: "the-oldest-record", scope: SCOPE, verdict: "keep" });
  assert.equal(notAVerdict.ok, false);
  assert.match(notAVerdict.why, /no door where a record simply stays a memory/);
  ok("and a verdict outside the three is refused in those words, so the absent door is named rather than merely missing");

  const committed = await concepts.fork({
    id: "the-oldest-record", scope: SCOPE, verdict: "graduating",
    into: "corpus:how-we-work:claims.md#What a claim is", why: "durable, and its subject has a chapter", by: "spec",
  });
  assert.equal(committed.ok, true);
  assert.equal(committed.retired, false);
  assert.ok(concepts.lookup({ id: "the-oldest-record", scope: SCOPE }).found);
  ok("GRADUATING IS A COMMITMENT, NOT A REMOVAL — the record stands, the answer says the chapter is owed, and nothing has been thrown away on a promise");

  const held = concepts.candidates({ scope: SCOPE });
  assert.equal(held.candidates.find((c) => c.id === "the-oldest-record"), undefined);
  assert.equal(held.total, 4);
  const shown = concepts.candidates({ scope: SCOPE, includeJudged: true });
  assert.equal(shown.total, 5);
  assert.equal(shown.candidates.find((c) => c.id === "the-oldest-record").verdict.verdict, "graduating");
  ok("A JUDGED RECORD IS HELD BACK FROM THE NEXT READING and is reachable on request, carrying the verdict — the judgment is made once and is never hidden");

  const done = await concepts.fork({
    id: "the-oldest-record", scope: SCOPE, verdict: "graduated",
    into: "corpus:how-we-work:claims.md#What a claim is", by: "spec",
  });
  assert.equal(done.ok, true);
  assert.equal(done.retired, true);
  assert.equal(concepts.lookup({ id: "the-oldest-record", scope: SCOPE }).found, false);
  const trail = concepts.forks({ id: "the-oldest-record", scope: SCOPE });
  assert.deepEqual(trail.map((r) => r.verdict), ["graduating", "graduated"]);
  assert.equal(trail[0].why, "durable, and its subject has a chapter");
  ok("THE RECORD LEAVES AND THE VERDICT OUTLIVES IT — both lines readable afterwards, newest last, with the reasoning attached to the one that had it");

  const dropped = await concepts.fork({ id: "a-record-only-ever-delivered", scope: SCOPE, verdict: "dropped", why: "not durable", by: "spec" });
  assert.equal(dropped.ok, true);
  assert.equal(dropped.retired, true);
  assert.equal(concepts.lookup({ id: "a-record-only-ever-delivered", scope: SCOPE }).found, false);
  assert.equal(concepts.verdictOn({ id: "a-record-only-ever-delivered", scope: SCOPE }).verdict, "dropped");
  ok("THE GO ARM RETIRES IT TOO — both terminal verdicts leave the store, which is what makes the remembered set a layer in transit rather than a second store");

  // THE RETIREMENT GOES THROUGH `retire`, so the SWEEP runs with it. A fork that unlinked by hand
  // would pass every assertion above while leaving a subject's orphaned records behind.
  await subject("a-subject-with-one-record");
  await memory("the-only-record-about-it", "a-subject-with-one-record");
  await memory("a-second-record-about-it", "a-subject-with-one-record");
  const sweepRan = await concepts.fork({ id: "the-only-record-about-it", scope: SCOPE, verdict: "dropped", by: "spec" });
  assert.equal(sweepRan.retired, true);
  assert.equal(sweepRan.memoriesCollected, 0);
  assert.ok(concepts.lookup({ id: "a-second-record-about-it", scope: SCOPE }).found);
  ok("A DROP RUNS THE SWEEP AND THE SWEEP DOES NOT CASCADE — the removal reports what it collected, and a sibling record whose subject is alive is untouched");

  // ── NO CLOCK, at the module ───────────────────────────────────────────────────────────────────
  // Asserted here as well as in memory-sweep.js, because the claim names the RANKING and the sweep,
  // and the fork is the third thing that could have quietly started removing on age.
  const agedBefore = concepts.read().filter((r) => r && r.kind === "memory").length;
  concepts.candidates({ scope: SCOPE, olderThan: Date.now() });
  concepts.candidates({ scope: SCOPE });
  assert.equal(concepts.read().filter((r) => r && r.kind === "memory").length, agedBefore);
  ok("READING THE FORK REMOVES NOTHING — every candidate surfaced by a cutoff that matches all of them is still in the store, because the reading surfaces and does not decide");

  console.log(`\n${n} assertions, all green — RFC-099 slice 5: the fork's evidence, its delivery entry, and the verdict that is made once`);
} finally {
  try { vectors.drop("memory-fork-spec"); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}
process.exit(0);
