// smoke:memory-corroboration — RFC-099 slice 6. OVER THE REMEMBERED HALF, CLOSENESS IS EVIDENCE.
//
// Two concepts carrying one idea is a defect. Two memories of one fact, saved at different times, are
// BOTH TRUE — so the remembered half gets its own finding rather than being fed to the duplicate hunt,
// and the difference is not cosmetic: running that hunt unchanged over memories would drown the real
// concept duplicates in false ones.
//
// THE CONTROL IS THE WHOLE PROOF AND IT IS ASSERTED FIRST. The same two bodies, saved once as memories
// and once as concepts, come back as CORROBORATION and as a DUPLICATE SUSPECT at the same score — so
// the inversion rests on what a record IS and not on how close the words are. Without that contrast,
// "the memory pair was not reported as a duplicate" is also what a broken memory pass looks like.
//
// AND PROVENANCE IS THE HALF THAT KEEPS THE WORD HONEST. Two agents independently reaching one fact
// and one agent restating something half-remembered produce the SAME closeness, so the finding is told
// apart by a fact rather than a heuristic: did the later author DIAL the earlier record before writing
// their own. A read AFTER the save is an author re-reading their own neighbour and must not count —
// which is the one condition a plausible implementation drops, and the one asserted hardest here.
//
// THE DOOR AN AGENT MEETS IS `concepts({findings:true})`, PROVED IN THE SAVED SPEC. This file measures
// the instrument; `specs/tests/Test.gateDoorConcepts.rfc099-s6.json` proves the reading ARRIVES.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "memory-corroboration-"));
process.env.AUTOBOT_CONTEXT_DIR = scratch;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "memory-corroboration-spec";
fs.mkdirSync(scratch, { recursive: true });

const concepts = require("../electron/agents/concepts.cjs");
const geometry = require("../electron/agents/geometry.cjs");
const vectors = require("../electron/apps/vectors.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const SCOPE = "project:spec";
const T = 1798000000000;
const DAY = 24 * 3600 * 1000;
const FACT =
  "git says the branch is ahead by N commits and that number measures a ref nobody ever pushes to, " +
  "so the commits are not unpushed at all";

const subject = (id) =>
  concepts.save({ id, scope: SCOPE, label: id.replace(/-/g, " "),
    body: `${id} is the subject this world is about, written at enough length to clear the writer's floor and give the derived space real shape.` });

const memory = (id, body, by, at) =>
  concepts.save({ id, scope: SCOPE, kind: "memory", label: id.replace(/-/g, " "), body, by, at,
    relations: [{ verb: "relates-to", to: "concept:the-ahead-count", relationship: "what this record is about" }] });

const corroborationIn = (r) => r.findings.filter((f) => f.kind === "corroboration");

try {
  await subject("the-ahead-count");
  await memory("first-arrival", `${FACT} — reached from one side.`, "agent-a", T);
  await memory("second-arrival", `${FACT} — reached from the other side.`, "agent-b", T + 2 * DAY);

  // ── THE INVERSION, AND ITS CONTROL ────────────────────────────────────────────────────────────
  let r = geometry.findings({ scope: SCOPE });
  let corr = corroborationIn(r);
  assert.equal(corr.length, 1);
  assert.equal(r.findings.filter((f) => f.kind === "duplicate-suspect").length, 0);
  assert.ok(corr[0].score >= 0.9, `the pair scores ${corr[0].score}, which is not the near-twin this fixture means`);
  ok("TWO MEMORIES OF ONE FACT ARE CORROBORATION — a pair scoring well above the duplicate line is reported as evidence and NOT as a duplicate suspect");

  // THE SAME TWO BODIES, AS CONCEPTS. This is the assertion that makes the one above mean something.
  await concepts.save({ id: "ahead-read-one", scope: SCOPE, label: "ahead read one", body: `${FACT} — reached from one side.` });
  await concepts.save({ id: "ahead-read-two", scope: SCOPE, label: "ahead read two", body: `${FACT} — reached from the other side.` });
  r = geometry.findings({ scope: SCOPE });
  const dupes = r.findings.filter((f) => f.kind === "duplicate-suspect");
  corr = corroborationIn(r);
  assert.equal(dupes.length, 1);
  assert.equal(corr.length, 1);
  assert.ok(Math.abs(dupes[0].score - corr[0].score) < 0.02, "the control is only a control if the two pairs score alike");
  ok("ONE ANSWER, TWO OPPOSITE FINDINGS, IDENTICAL BODIES — the concept pair is a duplicate suspect and the memory pair is corroboration at the same score, so the inversion is decided by what a record IS");

  assert.equal(r.compared, 3);
  assert.equal(r.comparedMemories, 2);
  assert.equal(r.thresholds.corroborationAt, 0.8);
  assert.equal(r.thresholds.duplicateAt, 0.88);
  ok("BOTH HALVES ARE COUNTED SEPARATELY and both floors reported — an empty concept pass and an empty memory pass are different facts, and the looser corroboration floor is declared rather than implied");

  // ── THE FLOORS ARE GENUINELY DIFFERENT, not two names for one number ───────────────────────────
  // Raise the duplicate line PAST the measured pair and leave the corroboration floor where it is:
  // the concept finding goes and the corroboration stands, so one number is not doing both jobs.
  //
  // THE LINE IS DERIVED FROM THE MEASUREMENT, NOT GUESSED. A hard-coded 0.99 read as a safe ceiling
  // and was not — this fixture's pair scores 0.995, so the assertion failed on my own guess about a
  // number sitting right there in the previous result.
  const over = Math.min(0.9999, dupes[0].score + 0.001);
  const between = geometry.findings({ scope: SCOPE, min: over, memoryMin: 0.8 });
  assert.equal(corroborationIn(between).length, 1);
  assert.equal(between.findings.filter((f) => f.kind === "duplicate-suspect").length, 0);
  ok(`THE TWO FLOORS ARE INDEPENDENT — raising the duplicate line to ${over.toFixed(4)}, past the measured pair, silences the concept finding and leaves the corroboration standing, so one number is not doing both jobs`);

  // ── PROVENANCE ────────────────────────────────────────────────────────────────────────────────
  corr = corroborationIn(geometry.findings({ scope: SCOPE }));
  assert.equal(corr[0].provenance.reading, "independent-arrival");
  assert.equal(corr[0].provenance.author, "agent-b");
  assert.match(corr[0].provenance.why, /had not read/);
  assert.equal(corr[0].observed, 2);
  assert.deepEqual(Object.keys(corr[0].dates).sort(), ["project:spec|first-arrival", "project:spec|second-arrival"]);
  ok("WITH NO DIAL BETWEEN THEM IT READS AS AN INDEPENDENT ARRIVAL, naming the later author and carrying both dates — the sentence the claim promises, checkable rather than a label");

  concepts.logDial({ id: "first-arrival", scope: SCOPE, how: "search", by: "agent-b", at: T + 60000 });
  corr = corroborationIn(geometry.findings({ scope: SCOPE }));
  assert.equal(corr[0].provenance.reading, "restatement");
  assert.equal(corr[0].provenance.reads, 1);
  assert.equal(corr[0].provenance.lastRead, T + 60000);
  assert.match(corr[0].provenance.why, /a repetition rather than a second arrival/);
  ok("ONE DIAL FLIPS IT TO RESTATEMENT — same pair, same score, different verdict, decided by the dial log rather than by the words");

  // THE CONDITION A PLAUSIBLE IMPLEMENTATION DROPS.
  concepts.logDial({ id: "first-arrival", scope: SCOPE, how: "lookup", by: "agent-b", at: T + 5 * DAY });
  corr = corroborationIn(geometry.findings({ scope: SCOPE }));
  assert.equal(corr[0].provenance.reads, 1);
  ok("A READ MADE AFTER THE SAVE DOES NOT COUNT — an author re-reading their own neighbour is ordinary, and the opposite of evidence that they were copying it");

  // AND A DIAL BY SOMEBODY ELSE IS NOT THE LATER AUTHOR HAVING READ IT.
  concepts.logDial({ id: "first-arrival", scope: SCOPE, how: "search", by: "agent-c", at: T + 120000 });
  corr = corroborationIn(geometry.findings({ scope: SCOPE }));
  assert.equal(corr[0].provenance.reads, 1);
  assert.equal(corr[0].provenance.author, "agent-b");
  ok("AND A THIRD PARTY'S READ IS NOT THE LATER AUTHOR'S — the dial is matched on `by`, so a popular record does not make every later save a restatement");

  // ── UNKNOWN IS ITS OWN ANSWER ─────────────────────────────────────────────────────────────────
  // Manufacturing "independent" out of missing data would invent the strongest signal in the design.
  await concepts.save({ id: "anonymous-arrival", scope: SCOPE, kind: "memory", label: "anonymous arrival",
    body: `${FACT} — reached by nobody in particular.`, at: T + 3 * DAY,
    relations: [{ verb: "relates-to", to: "concept:the-ahead-count", relationship: "what this record is about" }] });
  const withAnon = corroborationIn(geometry.findings({ scope: SCOPE }));
  const anonPair = withAnon.find((f) => f.memories.some((m) => m.id === "anonymous-arrival"));
  assert.ok(anonPair, "the anonymous record did not pair with anything, so this assertion is vacuous");
  assert.equal(anonPair.provenance.reading, "unknown");
  assert.match(anonPair.provenance.why, /names no author/);
  ok("A RECORD WITH NO AUTHOR READS AS UNKNOWN, NOT AS INDEPENDENT — calling missing data an independent arrival would manufacture the strongest signal in this design out of nothing");

  // ── THE INSTRUMENT STILL WRITES NOTHING ───────────────────────────────────────────────────────
  // The corroboration reading added two store reads (`converging` with a kind, and `dials`), and the
  // no-write claim is the one an added read is most likely to break by reaching for a writer.
  const WRITERS = ["save", "write", "replaceFrom", "merge", "indexOne", "reindex", "observe", "mention",
    "logDial", "readForWrite", "retire", "collect", "fork", "logFork"];
  const attempted = [];
  const double = { ...concepts };
  for (const w of WRITERS) double[w] = (...a) => { attempted.push(w); throw new Error(`THE INSTRUMENT WROTE: ${w}(${a.length})`); };
  const readOnly = geometry.findings({ scope: SCOPE, store: double });
  assert.ok(readOnly.ok);
  assert.equal(attempted.length, 0, `it reached for ${attempted.join(", ")}`);
  assert.ok(corroborationIn(readOnly).length >= 1, "it completed against the read-only store but emitted no corroboration, so completing proves little");
  ok(`THE CORROBORATION READING REACHES NO WRITER — handed a store whose ${WRITERS.length} mutating doors all throw, it still emitted its findings, `
     + "which matters because this slice added two store reads to an instrument whose claim is that it cannot write");

  console.log(`\n${n} assertions, all green — RFC-099 slice 6: closeness is evidence over the remembered half, and provenance says which kind`);
} finally {
  try { vectors.drop("memory-corroboration-spec"); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}
process.exit(0);
