// AN UNFINISHED RUN NUDGES ITS AGENT — the rules, proven.
//
// THE CLAIMS:
//   1. `source` is the whole selection rule: a run with one qualifies, the session's own plan never
//      does, and a source outside the configured list is ignored.
//   2. A completed run is never nudged, and neither is an empty one.
//   3. The cooldown holds, the cycle's end is a FINAL NOTICE rather than a stop, and 0 means never.
//   4. The context ceiling refuses — but an UNKNOWN context is not treated as full.
//   5. The nudge NAMES the item left active, so it is already the briefing.
//   6. Moving the list RESETS the count, which is what makes "no movement" literally true.
//   7. The count survives an unrelated write to the same record — the carry-forward trap.
//   8. The idle clock ARMS for a session carrying no hook at all, or this whole feature is dead
//      code that tests green.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// SCRATCH EVERYTHING. A suite that exercises a store must never get the keys to the real house —
// a janitor test once swept the user's live lane rows mid-demo.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-nudge-"));
process.env.AUTOBOT_WORKLISTS_DIR = path.join(scratch, "worklists");
process.env.AUTOBOT_NUDGE_FILE = path.join(scratch, "nudge.json");
// AND THE CONCEPT STORE, WHICH THIS SUITE REACHES WITHOUT MENTIONING IT. Two doors, both indirect:
// `writeRun` collects a run's procedure concepts at birth, and `nudgeText` composes the real
// `decisionBlock`, which since RFC-100 §1 WRITES a delivery stamp. Neither is named anywhere in this
// file, so the keys to the real house were handed over by a module three calls down.
//
// MEASURED, which is the only reason this is here rather than being a precaution: 23 `nudge` stamps
// per run of this suite landed on a live hold row in the user's own store — `run=skill:context-
// maintenance, by=sv`, the fixture session on line 40 — and the row itself was created by this
// suite's own `writeRun`. Found by buapi-3e reading `deliveredAt` from a consumer's seat and asking
// whether 23 stamps inside 52 milliseconds could be real. Pinned 2026-12-26.
process.env.AUTOBOT_CONTEXT_DIR = path.join(scratch, "context");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-nudge-smoketest";
fs.mkdirSync(process.env.AUTOBOT_WORKLISTS_DIR, { recursive: true });
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

const nudge = require("../electron/agents/nudge.cjs");
const worklist = require("../electron/agents/worklist.cjs");

let pass = 0;
const ok = (n) => { pass++; console.log(`  ok  ${n}`); };
// AND ITS OPPOSITE. Same latent hole tests/worklist.js had until today: assertions written
// `cond ? ok(...) : bad(...)` with no `bad` in scope have a ReferenceError on their failure path,
// so the first one to go false reports "bad is not defined" at a line number instead of what broke.
const bad = (n) => { console.error(`\n  FAILED  ${n}\n`); process.exitCode = 1; throw new Error(n); };

const CFG = nudge.normalizeSettings(null);
const run = (over = {}) => ({
  owner: "run:r1", session: "session:sv:1", source: "skill:context-maintenance",
  done: 2, total: 5, active: "the thing it stopped on", updatedAt: 1000, nudges: null, ...over,
});
const pick = (over = {}, opts = {}) =>
  nudge.pickNudge({ runs: [run(over)], session: "session:sv:1", quietMin: 99, now: 100000, settings: CFG, ...opts });

// ---- 1. SOURCE IS THE SELECTION RULE -----------------------------------------------------------
assert.ok(pick(), "a skill run with items left should be picked");
assert.equal(pick().run.source, "skill:context-maintenance");
assert.ok(pick({ source: "job:proactive-development" }), "a job run qualifies too");
ok("a run with a job: or skill: source is nudge-worthy");

// His own plan has NO source — which is why "nudge procedures, not plans" needed no rule.
assert.equal(pick({ source: "" }), null);
assert.equal(nudge.sourceCounts("", CFG.sources), false);
ok("the session's own plan is excluded by construction — it carries no source at all");

// A LANE IS CHASED NOW, AND THAT IS A CHANGED DEFAULT rather than a changed rule. The sources are
// derived from the run-kind registry (runKinds.cjs) so a kind arrives WITH its switch, and that
// swept `lane:` into the default list — where his own settings had already put it, and where his
// ask of 2026-11-09 wants it: "make sure that the subagents nudge". What did NOT change is that the
// list is his: take a prefix out and the chaser stops counting it, which is the assertion below.
assert.ok(pick({ source: "lane:lane/a-thing" }), "a lane is chased on the derived default");
assert.equal(
  pick({ source: "lane:lane/a-thing" }, { settings: { ...CFG, sources: ["job:", "skill:"] } }),
  null,
  "…and taking lanes out of the configured list is how he stops it",
);
ok("a lane is chased by default and switched off by his own list — the switch is the rule, not the kind");

// ---- 2. ONLY GENUINELY UNFINISHED ---------------------------------------------------------------
assert.equal(pick({ done: 5, total: 5 }), null);
assert.equal(pick({ done: 0, total: 0 }), null);
ok("a completed run and an empty one are both left alone");

// ---- 3. COOLDOWN, THE CYCLE, AND THE ONLY EXCUSE ------------------------------------------------
assert.equal(pick({ nudges: { count: 1, lastAt: 100000 - 60000 } }), null, "1 minute ago is inside a 30m cooldown");
assert.ok(pick({ nudges: { count: 1, lastAt: 100000 - 40 * 60000 } }), "40 minutes ago is past it");
ok("the cooldown holds, and releases");

// THE TOP IS WHERE THE CHASING STOPS — his ruling, 2026-12-28 ("once it hits the top it stops"),
// REVERSING his 2026-10-26 rule that reaching the end of a cycle is not an ending. The old rule was
// right for its time: the first stop-at-the-top was SILENT, and runs stood at 7/9 forever with
// nothing anyone could read about why. It is back only with the two things that make it legible —
// the last nudge says it is the last, and the row wears `chased ×N` afterwards (systemview's
// AgentChat). THE RUN IS NOT EXCUSED by it: it stays open, unfinished, owing an ending.
{
  assert.equal(pick({ nudges: { count: 3, lastAt: 0 } }), null, "at the top of a 3-cycle, nothing fires again");
  assert.equal(pick({ nudges: { count: 9, lastAt: 0 } }), null, "…and past it");
  const last = pick({ nudges: { count: 2, lastAt: 0 } });
  assert.equal(last.finalNotice, true, "the cycle's last nudge knows it is the last");
  assert.ok(/LAST NUDGE THIS RUN GETS/.test(last.text), "…and SAYS so, which is the condition the stop is allowed on");
  assert.ok(/stays open/i.test(last.text), "…while saying the run is not excused by it");
  assert.ok(/abandoned/.test(last.text) && /report/.test(last.text), "…and it names the only exit: the account attached, the word declared");
  const first = pick({ nudges: { count: 0, lastAt: 0 } });
  assert.ok(!/report/.test(first.text) && !/abandoned/.test(first.text), "an ORDINARY nudge never mentions the exit — the way out of work is not advertised");
  assert.equal(first.nth, 1, "the first nudge is position 1");
  assert.equal(pick({ nudges: { count: 1, lastAt: 0 } }).nth, 2, "…and the position climbs toward the top instead of wrapping");
  ok("the chase stops at the top, and the last nudge says it is the last");
}

// AND THE STOP IS READABLE FROM OUTSIDE — a surface drawing a quiet run has to be able to tell a
// chase that ENDED from a run the selector is simply not pointing at this second. Both show no
// countdown; only one of them will never fire again.
{
  assert.equal(nudge.chaseExhausted({ nudges: { count: 3 } }, CFG), true, "at the top: exhausted");
  assert.equal(nudge.chaseExhausted({ nudges: { count: 2 } }, CFG), false, "one short of it: not yet");
  assert.equal(nudge.chaseExhausted({}, CFG), false, "never nudged: not exhausted");
  ok("chaseExhausted answers the question the row has to render");
}

// THE ONLY EXCUSE IS THE DECLARED ONE: the status STARTS with "abandoned" AND the run carries a
// REPORT. Either half alone is not an ending — the word without the record is testimony, the record
// without the word is a handover nobody ended. And the word is a DECLARATION, not a mention: a
// status that merely contains "abandoned" mid-sentence never excuses anything.
//
// THE ACCOUNT IS A REPORT, AND THIS REVERSES WHAT §2.4 LANDED. A completeness press had widened it
// to any attachment and c14 was marked met on that wording; his ruling, 2026-11-09: *"if the
// worklist is nudging you, you abandon it, it shouldn't stop. It should require you to add the
// report and then a nudge should be reminding you of that."* A branch says what the work touched,
// not why it stopped — and the lenient version let a run buy its way out of the chase with a chip
// it was going to attach anyway. Two surfaces already said report and only this one disagreed: the
// drawer's `isAccounted` and the nudge's own final-notice text.
{
  const att = [{ kind: "report", ref: "why-it-died", by: "sv", ts: 1 }];
  const st = { text: "abandoned — blocked on his review", ts: 1 };
  assert.equal(pick({ status: st, attachments: att }), null, "abandoned + account = excused, nudging stops");
  assert.equal(nudge.excusedOf({ status: st, attachments: att }), true);
  ok("the excuse takes both halves: the run declared abandoned, carrying its account");

  // c13 — abandoned with NOTHING attached: the CHASE continues exactly as if nothing had been said.
  assert.ok(pick({ status: st, attachments: null }), "the word without the record is NOT an excuse");
  // BUT THE NUDGE IS NOT THE SAME NUDGE, and that is a change of his making, 2026-11-09: *"a nudge
  // should be reminding you of that."* This used to assert the texts were IDENTICAL — the bare word
  // changing nothing at all — which is right about the chase and wrong about the agent reading it:
  // a generic idle nudge about a run you believe you have already ended reads as the declaration
  // being ignored, and the obvious response is to declare it again, harder.
  const declared = pick({ status: st, attachments: null }).text;
  declared !== pick().text && /ALREADY DECLARED THIS ONE ABANDONED/.test(declared)
    ? ok("a declared run is chased like any other, but TOLD that the account is what is missing")
    : bad("a declared, unaccounted run gets the same words as an undeclared stall");
  ok("abandoned alone keeps the chase alive, exactly as if nothing had been said");

  // c14 — ONLY A REPORT ENDS IT. A branch, a document or a card attached instead say what the work
  // touched, never why it stopped, and a run could otherwise buy its way out of the chase with a
  // chip it was going to attach anyway.
  const stillChased = (att) => pick({ status: st, attachments: att });
  assert.ok(stillChased([{ kind: "branch", ref: "lane/x", ts: 1 }]), "a branch is not an account");
  assert.ok(stillChased([{ kind: "document", ref: "RFCs/RFC-078", ts: 1 }]), "nor is a document");
  assert.ok(stillChased([{ kind: "card", ref: "1794231762504", ts: 1 }]), "nor is a card");
  assert.equal(stillChased([{ kind: "report", ref: "why-it-died", ts: 1 }]), null, "the report is");
  ok("abandoned ends the nudging only with a REPORT on it — a branch, a document and a card do not");

  // AND THE NUDGE SAYS WHAT IS MISSING, which is the other half of his instruction: *"a nudge
  // should be reminding you of that."* A generic idle nudge about a run the agent believes it has
  // already ended is indistinguishable from the declaration being ignored, and the obvious
  // conclusion from that is to declare it again, harder.
  const toldWhy = stillChased([{ kind: "branch", ref: "lane/x", ts: 1 }]).text;
  /ALREADY DECLARED THIS ONE ABANDONED/.test(toldWhy) && /kind `report`/.test(toldWhy)
    ? ok("a declared, unaccounted run is told the account is what is missing, and which kind")
    : bad("the nudge does not say why a declared run is still being chased: " + toldWhy.slice(0, 200));
  // It says so on the FIRST nudge, not only at the final notice — the exit is already taken, so
  // naming the bill is not advertising the exit.
  /ALREADY DECLARED/.test(toldWhy) ? ok("…and on the first nudge of the cycle, not only the last") : bad("only the final notice says it");

  assert.ok(pick({ status: { text: "waiting on review", ts: 1 }, attachments: att }), "an account without the word is NOT an excuse");
  assert.ok(
    pick({ status: { text: "not abandoned, just slow", ts: 1 }, attachments: att }),
    "the status must START with the word — a mid-sentence mention is no declaration"
  );
  ok("the record without the word, and the word said in passing, both keep the chase alive");
}

assert.equal(nudge.pickNudge({ runs: [run()], session: "session:sv:1", quietMin: 99, settings: { ...CFG, giveUpAfter: 0 } }), null);
ok("giveUpAfter 0 still turns the feature off, said as a number");

assert.equal(nudge.pickNudge({ runs: [run()], session: "session:sv:1", quietMin: 99, settings: { ...CFG, on: false } }), null);
assert.equal(pick({}, { quietMin: 5 }), null);
ok("off is off, and quiet shorter than idleMin is not idle yet");

// ---- 4. THE CONTEXT CEILING, AND WHAT ABSENT MEANS ---------------------------------------------
assert.equal(pick({}, { ctxPct: 85 }), null);
assert.ok(pick({}, { ctxPct: 40 }), "40% has room");
// ABSENT MUST NOT READ AS FULL. ctxPct only exists once a usage report has arrived, so a session
// that has not reported is EARLY — the safest moment to nudge, not the most dangerous.
assert.ok(pick({}, { ctxPct: null }), "an unknown context must not be treated as a full one");
ok("the ceiling refuses a full session, and an unknown context is not a full one");

// ---- 4b. THE CEILING IS PER-RUN — context-maintenance nudges to its end past the default --------
// The gate moved from a global early return into the filter (same move slice 10 made for the idle
// clock), so a run whose skill set `nudgeCtxCeilingPct` is judged against THAT. This is the whole
// point of the change: context-maintenance must keep being nudged to its last item ABOVE the
// default ceiling, because finishing it is what triggers the compaction that relieves the fill.
assert.equal(pick({}, { ctxPct: 85 }), null, "a run with no ceiling of its own still obeys the default (70)");
assert.ok(pick({ ctxCeilingPct: 100 }, { ctxPct: 85 }), "a run that declared a ceiling of 100 is nudged at 85%");
assert.ok(pick({ ctxCeilingPct: 100 }, { ctxPct: 98 }), "…and at 98% — context-maintenance nudges to completion regardless of fill");
assert.equal(pick({ ctxCeilingPct: 50 }, { ctxPct: 60 }), null, "a run can also set a LOWER ceiling than the default, and it is honored");
assert.ok(pick({ ctxCeilingPct: 0 }, { ctxPct: 40 }), "0/absent ctxCeilingPct on a run falls through to the default");
ok("the context ceiling is per-run: a skill's own nudgeCtxCeilingPct overrides the chaser default");

// AND IT IS STAMPED AT BIRTH from the skill's front matter, the same path idleMin/cooldownMin take.
// context-maintenance ships `nudgeCtxCeilingPct: 100`, so a real run opened for it carries 100 and
// `all()` ships it — the field the selector above reads is not a test fixture, it is on disk.
{
  worklist.writeRun("cm1", "session:sv:1", [{ text: "square the list", state: "active" }], "skill:context-maintenance");
  const r = worklist.all().find((x) => x.owner === "run:cm1");
  assert.equal(r.ctxCeilingPct, 100, "a context-maintenance run is born carrying its skill's ceiling of 100");
  worklist.writeRun("ord1", "session:sv:1", [{ text: "a", state: "active" }], "skill:does-not-exist");
  const o = worklist.all().find((x) => x.owner === "run:ord1");
  assert.equal(o.ctxCeilingPct, null, "a skill that declares none carries null, falling through to the chaser default");
  ok("the per-run ceiling is stamped at birth from the skill's front matter and survives in all()");
}

// ---- 4c. NUDGE OFF, DECLARED (the Stellar-mode plan, d-run-armed-hooks) -------------------------
// "This skill's runs are never nudged" — the option that did not exist. A declared choice stamped
// at the run's birth, not a timeout and not a mute: the run still shows, still closes the ordinary
// ways; it is simply never chased. Absent reads false, so every pre-existing record is chased
// exactly as before.
assert.equal(pick({ nudgeOff: true }), null, "a run born nudgeOff is never picked, however idle");
assert.ok(pick({ nudgeOff: false }), "false is the ordinary chase");
assert.ok(pick({}), "absent reads false — old records are chased exactly as before");
ok("nudgeOff is the declared never-chase, per skill, honored in the chase filter");

// ---- 5. THE NUDGE IS THE BRIEFING ---------------------------------------------------------------
const text = pick().text;
assert.ok(text.includes("the thing it stopped on"), "it must name the item left active");
assert.ok(text.includes("skill:context-maintenance") && text.includes("2/5"));
assert.ok(/worklist get/.test(text), "it must point at the list, since the line is only a summary");
assert.ok(/never started/.test(nudge.nudgeText(run({ active: "" }), CFG)), "no active item is itself worth saying");
ok("the nudge names the source, the item left active and how far it got");

// ---- 5b. AND IT ASKS FOR THE LIST ITSELF -------------------------------------------------------
// His instruction, 2026-12-18: "nudges need to remind agents to update their worklists." Every
// other line of this message pointed the agent at READING the list; nothing asked it to write one,
// and the closing line ("never tidy the list to look complete") reads as a reason to leave it
// alone. Measured the same day: one agent took 16 nudges past a full cycle with its list unmoved
// for 97 minutes while it was demonstrably building — so the count had stopped telling a stall
// from progress, because only a WRITE resets it.
assert.ok(/BRING THE LIST CURRENT/.test(text), "an ordinary nudge must ask for the list to be brought current");
assert.ok(/worklist set/.test(text), "and must name the verb that does it");
assert.ok(/only what is actually done/.test(text), "updating is distinguished from making the list look finished");

const finalText = nudge.nudgeText(run({ nudges: { count: CFG.giveUpAfter - 1 } }), CFG);
assert.ok(/LAST NUDGE THIS RUN GETS/.test(finalText), "the cycle's last word says it is the last — the 2026-12-28 wording, which is what makes the stop legible rather than silent");
assert.ok(/BRING THE LIST CURRENT/.test(finalText), "which is still a live run, so it still asks for the list");

// THE DECLARED-BUT-UNACCOUNTED BRANCH IS EXEMPT, for the same reason it does not carry the ordinary
// closing line: that run is over and owes exactly one thing. Opening its bill with a list
// instruction buries the only sentence it exists to deliver.
const owedText = nudge.nudgeText(run({ status: { text: "abandoned — blocked on his press" }, attachments: [] }), CFG);
assert.ok(/the REPORT/.test(owedText), "a declared run is still told the account is what is missing");
assert.ok(!/BRING THE LIST CURRENT/.test(owedText), "and is NOT asked to update a list it has already ended");
ok("the nudge asks for the list to be brought current — except where the run is already declared");


// ---- 6 & 7. THE COUNT LIVES ON THE RUN ---------------------------------------------------------
worklist.writeRun("t1", "session:sv:1", [{ text: "a", state: "active" }], "skill:x");
const first = worklist.markNudged("run:t1");
assert.equal(first.count, 1);
assert.equal(worklist.markNudged("run:t1").count, 2);
assert.equal(worklist.all().find((r) => r.owner === "run:t1").nudges.count, 2);
ok("the count is kept on the run and reaches the row a surface draws");

// THE CARRY-FORWARD TRAP, which this file exists to pin: `save()` carries only the keys it names,
// so a key nobody added to that list is destroyed by the next unrelated write. `markStatus` is a
// write that knows nothing about nudges.
worklist.markStatus("t1", { text: "waiting on review" });
assert.equal(worklist.all().find((r) => r.owner === "run:t1").nudges.count, 2, "an unrelated write must not eat the count");
ok("the count survives a write that knows nothing about it");

// A REWRITE IS NOT A MOVE — the correction of 2026-12-28, and the half without which the stop above
// can never fire. Every list write used to drop the count, and the nudge's own first instruction is
// to write the list; an agent obeying the chase cancelled it. Measured on one session: positions
// descending 7 → 5 → 2 → 1 across four hours with the done count frozen at 17/23, 31 nudges on one
// run, 28 on another, `giveUpAfter: 10` never once reached.
worklist.writeRun("t1", "session:sv:1", [{ text: "a", state: "active" }], "skill:x");
assert.equal(worklist.all().find((r) => r.owner === "run:t1").nudges.count, 2, "an IDENTICAL rewrite keeps the count — a stall honestly reported is still a stall");
worklist.writeRun("t1", "session:sv:1", [{ text: "a", state: "done" }, { text: "b", state: "active" }], "skill:x");
assert.equal(worklist.all().find((r) => r.owner === "run:t1").nudges, null, "a real change clears it");
ok("a rewrite keeps the count; movement clears it, so the next stall earns fresh nudges");

// MOVEMENT IS MORE THAN TICKING — splitting an item into the steps it really is, or rewording one as
// understanding arrives, is exactly what the nudge asks for and must count.
{
  worklist.writeRun("t2", "session:sv:1", [{ text: "a", state: "active" }], "skill:x");
  worklist.markNudged("run:t2");
  worklist.writeRun("t2", "session:sv:1", [{ text: "a, in two parts", state: "active" }], "skill:x");
  assert.equal(worklist.all().find((r) => r.owner === "run:t2").nudges, null, "an edited item text is movement");
  worklist.markNudged("run:t2");
  worklist.writeRun("t2", "session:sv:1", [{ text: "a, in two parts", state: "active" }, { text: "the second part", state: "pending" }], "skill:x");
  assert.equal(worklist.all().find((r) => r.owner === "run:t2").nudges, null, "an added item is movement");
  ok("rewording and splitting count as movement — the nudge asks for both");
}

// ---- MOVEMENT SPENDS THE EXCUSE, AND THE ROW CARRIES THE RECORD --------------------------------
// The declared ending (abandoned + account) is read off the run by the selector — so all() must
// ship attachments, and a run that MOVES again is no longer abandoned: one old declaration must
// not excuse every future stall.
{
  await worklist.attach("t1", { kind: "report", ref: "why-it-died", by: "sv" });
  worklist.markStatus("t1", { text: "abandoned — blocked on his word" });
  const r = worklist.all().find((x) => x.owner === "run:t1");
  assert.ok(Array.isArray(r.attachments) && r.attachments[0].ref === "why-it-died", "all() ships the attachments the excuse reads");
  assert.equal(nudge.excusedOf(r), true, "declared + accounted = excused");
  worklist.writeRun("t1", "session:sv:1", [{ text: "a", state: "done" }, { text: "b", state: "active" }], "skill:x");
  const moved = worklist.all().find((x) => x.owner === "run:t1");
  assert.equal(moved.status, null, "movement SPENDS the declaration — the run is no longer abandoned");
  assert.ok(Array.isArray(moved.attachments), "…but the account it filed stays; attachments are the record, not the excuse");
  assert.equal(nudge.excusedOf(moved), false, "so the next stall earns fresh nudges, not a free pass");
  ok("movement spends the abandoned declaration; the attached account survives it");
}

// ---- 8. THE CLOCK ACTUALLY ARMS -----------------------------------------------------------------
// Without this the feature is dead code: idleWakeMs returned 0 for a session carrying no idle hook,
// 0 means no timer is armed, and a nudge "on idle" would never once fire for most agents.
const sessions = require("../electron/agents/sessions.cjs");
assert.equal(sessions.idleWakeMs({ carriesHooks: [] }), CFG.idleMin * 60000);
ok("the idle clock arms from the nudge's own setting, for a session carrying no hook at all");

// ---- settings round-trip -------------------------------------------------------------------------
assert.equal(nudge.readSettings().idleMin, CFG.idleMin, "defaults answer with no file on disk");
assert.equal(nudge.writeSettings({ idleMin: 5, sources: ["job:"] }).settings.idleMin, 5);
assert.deepEqual(nudge.readSettings().sources, ["job:"]);
assert.equal(nudge.writeSettings({ idleMin: "nonsense" }).settings.idleMin, CFG.idleMin, "junk falls back field by field");
assert.equal(nudge.writeSettings({ idleMin: 99999 }).settings.idleMin, 1440, "and is clamped, not trusted");
ok("settings default without a file, merge on write, and survive junk one field at a time");

console.log("the call site — the session spelling the worklist stamps, not a property nobody set");
{
  const fs = require("fs");
  const src = fs.readFileSync(require.resolve("../electron/agents/sessions.cjs"), "utf8");
  assert.ok(/session:\s*s\.worklistOwner/.test(src), "maybeNudge passes s.worklistOwner to pickNudge");
  assert.ok(!/session:\s*s\.id\b/.test(src), "the dead s.id spelling is gone");
  ok("maybeNudge compares the run's session the way the worklist writes it — s.id matched nothing, ever, and this suite was green while no nudge could fire");
}

console.log("the door — the gate knows the word, and SystemView holds the grant");
{
  const { GRANTS } = require("../electron/apps/capabilities.cjs");
  assert.ok(GRANTS.nudge && GRANTS.nudge.nudge === "*", "the capability table maps nudge");
  const registry = require("../electron/apps/registry.cjs");
  const sv = registry.current().find((a) => a.id === "systemview");
  assert.ok(sv.capabilities.includes("nudge"), "systemview is granted nudge");
  ok("nudge is a word the capability gate knows, and the IDE holds it — a verb with no door tests green and does nothing");
}

console.log("the countdown is the selector's answer — the door ships the pick");
{
  // HIS CATCH, 2026-10-26: "I saw two things counting down at the same time… but you only got one
  // nudge." Rows deriving their own eligibility drew N countdowns for ONE nudge, so the shell now
  // answers WHICH run would be picked — with the same pickNudge that fires.
  const src = fs.readFileSync(require.resolve("../electron/agents/sessions.cjs"), "utf8");
  const m = /function nudgePicks\(\)[\s\S]*?\n}/.exec(src);
  assert.ok(m, "nudgePicks exists beside quietOf");
  assert.ok(/session:\s*s\.worklistOwner/.test(m[0]), "the pick uses the run's own session spelling");
  assert.ok(/quietMin:\s*cfg\.idleMin/.test(m[0]), "evaluated AT maturity — the pick, not the clock, is the question");
  assert.ok(/pickNudge/.test(m[0]), "and it is the SAME selector that fires, never a second formula");
  assert.ok(
    /nudgePicks/.test(fs.readFileSync(require.resolve("../electron/apps/files-host.cjs"), "utf8")),
    "the nudge door ships the pick to the window"
  );
  assert.equal(typeof sessions.nudgePicks, "function", "exported, so a suite can ask");
  assert.deepEqual(sessions.nudgePicks(), {}, "no live sessions here — an empty answer, not a throw");
  ok("the window's countdown reads WHICH run the selector would pick — one countdown per promised nudge");
}

// ---- SESSION AGNOSTIC — THE RUN IS THE AGENT'S -------------------------------------------------
// Work owed to an AGENT used to die with the session it was given to: an assignment handed over in
// the morning kept nudging a session that was idle or gone, and the job that fired into a fresh one
// at noon could not see it. The owner is the agent; the session is only where the run last ran.
{
  const other = { session: "session:sv:99" };          // same agent, a different session of it
  const alien = { session: "session:buapi:1" };        // another agent entirely

  assert.ok(pick(other), "a run from another session OF THE SAME AGENT is still nudged");
  ok("an assignment opened in this morning's session reaches the agent in this afternoon's");

  assert.equal(pick(alien), null, "another agent's run is not this agent's to be nudged about");
  ok("the match is the agent, not every session on the machine");

  // AND THE NUDGE SAYS SO. The rest of that message assumes the agent is holding the list; a list
  // written by a session that no longer exists has to be read cold, and silence about that reads
  // as "you were just doing this".
  assert.ok(/DIFFERENT SESSION/.test(pick(other).text), "the text says where the run came from");
  assert.ok(!/DIFFERENT SESSION/.test(pick().text), "...and stays quiet when it is this session's own run");
  ok("a run arriving from elsewhere is announced as such, and one from here is not");

  // A SESSION WITH NO PROJECT IN ITS KEY (the terminal door's `session:<key>`) hears only itself —
  // treating every unplaceable session as one agent would have them nudged about each other's work.
  assert.ok(nudge.sameAgent("session:k1", "session:k1"), "an unplaceable session matches itself");
  assert.ok(!nudge.sameAgent("session:k1", "session:k2"), "...and nothing else");
  ok("an unplaceable session is its own agent — no project, no sharing");
}

// ---- A QUIET SUBAGENT NUDGES THE AGENT THAT SPAWNED IT (2026-11-09) --------------------------
// His ask: "make sure that the subagents nudge… you could see when they're quiet or when they're
// idle and there's a countdown right there. of control how long they can be idle before they
// update you." A subagent has no run record, so pickNudge could never see one — this is the
// selector for the half that lives in session state.
{
  const MIN = 60000;
  const now = 10_000_000;
  const cfg = nudge.normalizeSettings({ on: true, subagentIdleMin: 10, cooldownMin: 30, ctxCeilingPct: 70 });

  // THE THRESHOLD IS HIS NUMBER, AND IT IS THE ONLY THING THAT DECIDES.
  const quiet = { parent: "toolu_a", brief: "audit the claims", lastTs: now - 11 * MIN };
  const fresh = { parent: "toolu_b", brief: "write the spec", lastTs: now - 2 * MIN };
  assert.equal(nudge.pickSubagentNudge({ subagents: [fresh], now, settings: cfg }), null, "two minutes quiet is a subagent thinking, not an idle one");
  const picked = nudge.pickSubagentNudge({ subagents: [quiet], now, settings: cfg });
  assert.ok(picked, "eleven minutes past a ten-minute threshold is idle");
  assert.equal(picked.subagent.parent, "toolu_a");
  assert.equal(picked.mins, 11, "it reports the elapsed minutes it measured");

  // AND IT MOVES WITH THE SETTING — the whole point of the number existing.
  const patient = nudge.normalizeSettings({ on: true, subagentIdleMin: 60, cooldownMin: 30 });
  assert.equal(nudge.pickSubagentNudge({ subagents: [quiet], now, settings: patient }), null, "raise the threshold to an hour and eleven minutes is no longer idle");
  const twitchy = nudge.normalizeSettings({ on: true, subagentIdleMin: 1, cooldownMin: 30 });
  assert.ok(nudge.pickSubagentNudge({ subagents: [fresh], now, settings: twitchy }), "drop it to a minute and two minutes is");
  ok("the subagent idle threshold is a SETTING, and it is the only thing that decides idle");

  // SILENCE IS NOT DEATH, AND THE TEXT MUST NOT SAY IT IS. The window settled this wording for
  // laneLiveness ("the tone escalates but the words never diagnose") and the nudge inherits it —
  // a host that cannot tell a thinking model from a hung one must not pick one in writing.
  assert.match(picked.text, /quiet|emitted nothing/i, "it says what it measured");
  assert.match(picked.text, /audit the claims/, "and names the subagent by its brief, so the agent knows which one");
  for (const word of [/\bstalled\b/i, /\bstuck\b/i, /\bhung\b/i, /\bdead\b/i, /\bcrashed\b/i, /\bfroze/i])
    assert.ok(!word.test(picked.text), `the nudge never diagnoses — found ${word}`);
  ok("the subagent nudge reports elapsed and never diagnoses — stalled, stuck, hung, dead all absent");

  // A FINISHED SUBAGENT IS NOT IDLE. It stopped because it was done.
  assert.equal(nudge.pickSubagentNudge({ subagents: [{ ...quiet, ended: true }], now, settings: cfg }), null, "a subagent whose result came back is finished, not quiet");
  // NEVER EMITTED ANYTHING is not something a clock can time.
  assert.equal(nudge.pickSubagentNudge({ subagents: [{ parent: "toolu_c", lastTs: 0 }], now, settings: cfg }), null, "with no first event there is no clock to run");
  ok("finished and never-started are both excluded — only a subagent that spoke and then stopped");

  // THE COOLDOWN HOLDS, per subagent, off the stamp the caller keeps.
  assert.equal(nudge.pickSubagentNudge({ subagents: [{ ...quiet, nudgedAt: now - 5 * MIN }], now, settings: cfg }), null, "nudged five minutes ago, cooling down");
  assert.ok(nudge.pickSubagentNudge({ subagents: [{ ...quiet, nudgedAt: now - 31 * MIN }], now, settings: cfg }), "past the cooldown it nudges again");

  // THE CEILING REFUSES, same rule as a run's nudge: spending the context the agent needs to deal
  // with the thing it is being nudged about makes the nudge harmful.
  assert.equal(nudge.pickSubagentNudge({ subagents: [quiet], now, ctxPct: 95, settings: cfg }), null, "a nearly-full session is not nudged");
  assert.ok(nudge.pickSubagentNudge({ subagents: [quiet], now, ctxPct: null, settings: cfg }), "…and an UNKNOWN context is not treated as full");
  assert.equal(nudge.pickSubagentNudge({ subagents: [quiet], now, settings: { ...cfg, on: false } }), null, "the master switch is still the master switch");
  ok("cooldown, context ceiling and the master switch govern the subagent nudge exactly as they govern a run's");

  // THE QUIETEST ONE, not the newest — the forgotten one is the one that has been silent longest.
  const two = nudge.pickSubagentNudge({ subagents: [{ parent: "recent", lastTs: now - 12 * MIN }, { parent: "ancient", lastTs: now - 90 * MIN }], now, settings: cfg });
  assert.equal(two.subagent.parent, "ancient", "the longest-silent subagent is picked");
  ok("the quietest subagent is the one nudged about");

  // THE DEFAULT IS THE OLD HARDCODED NUMBER, so no row changes meaning on upgrade.
  assert.equal(nudge.DEFAULTS.subagentIdleMin, 10, "the default is laneLiveness' old hardcoded warn threshold");
  assert.equal(nudge.normalizeSettings({}).subagentIdleMin, 10, "…and a file that never mentions it reads the same");
  // 0 CLAMPS TO THE FLOOR, not to the default — the same thing `idleMin` and `cooldownMin` do with
  // the same clampInt, and consistency across the three minute fields beats a special case here.
  assert.equal(nudge.normalizeSettings({ subagentIdleMin: 0 }).subagentIdleMin, 1, "0 would mean idle the instant it stops talking — clamped to the one-minute floor");
  assert.equal(nudge.normalizeSettings({ subagentIdleMin: 99999 }).subagentIdleMin, 24 * 60, "and a day is the ceiling");
  ok("the threshold defaults to the number it replaced, and clamps at both ends");
}

// ---- A SUBAGENT'S CLOCK IS KEPT IN SESSION STATE (2026-11-09) ---------------------------------
// It has to be: a subagent has NO run record — no source, no items, no owner file — which is
// exactly why the disk-reading chaser could never see one. Three facts, three shapes of event, and
// one trap: the nudge's own receipt must not reset the silence it reports.
{
  const sessions = require("../electron/agents/sessions.cjs");
  const s = {};
  const T = 1_000_000;
  const ev = (e, ts) => sessions.noteSubagent(s, { ts: ts || T, ...e });

  // THE SPAWN starts nothing but the record — a subagent that has not emitted yet has no clock,
  // because timing it from the spawn would nudge about one that is still starting up.
  ev({ kind: "tool.call", name: "Agent", id: "toolu_1", input: { prompt: "audit the claims\nsecond line ignored" } });
  let [u] = sessions.subagentsOf(s);
  assert.equal(u.parent, "toolu_1");
  assert.equal(u.brief, "audit the claims", "the first line of the prompt is the brief — a whole prompt is not a row");
  assert.equal(u.lastTs, 0, "spawned is not alive: no event from inside it yet, so no clock");
  assert.equal(u.ended, false);

  // TASK IS THE SAME TOOL. The SDK has called it both things across versions, and a name the match
  // misses is a subagent whose clock never starts at all.
  ev({ kind: "tool.call", name: "Task", id: "toolu_2", input: { prompt: "the other one" } });
  assert.equal(sessions.subagentsOf(s).length, 2, "Agent and Task both spawn subagents");
  // ...AND AN ORDINARY TOOL CALL DOES NOT.
  ev({ kind: "tool.call", name: "Bash", id: "toolu_3", input: { command: "ls" } });
  assert.equal(sessions.subagentsOf(s).length, 2, "a Bash call is not a subagent");

  // THE CLOCK TICKS ON ANYTHING CARRYING `parent` — text, thinking, a tool call, a tool result.
  ev({ kind: "assistant.text", parent: "toolu_1", text: "working" }, T + 1000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").lastTs, T + 1000, "an event from inside the subagent is the clock");
  ev({ kind: "tool.call", parent: "toolu_1", id: "inner", name: "Read" }, T + 2000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").lastTs, T + 2000, "…including its own tool calls");

  // AN EVENT WITH A `parent` NOBODY SPAWNED still gets a record, because it is still something
  // running that nothing else accounts for — the same reason unseenSubagents reports a registered
  // lane with no row rather than dropping it.
  ev({ kind: "assistant.text", parent: "toolu_orphan" }, T + 3000);
  assert.ok(sessions.subagentsOf(s).some((x) => x.parent === "toolu_orphan"), "an unspawned parent is still tracked, not dropped");

  // THE END COMES FROM THE SPAWNING CALL'S RESULT, and never from the events going quiet — quiet
  // is the state this map exists to measure, so inferring death from it would be circular.
  ev({ kind: "tool.result", id: "toolu_2", ok: true }, T + 4000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_2").ended, true, "the spawning call's result is the subagent's ending");
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").ended, false, "and it ends only the one it belongs to");

  // A RESULT FROM *INSIDE* A SUBAGENT IS NOT ITS ENDING. It carries `parent`; the spawning call's
  // result does not. Without that distinction a subagent's first inner tool result would end it.
  ev({ kind: "tool.result", id: "inner", parent: "toolu_1", ok: true }, T + 5000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").ended, false, "an inner tool result is work, not an ending");
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").lastTs, T + 5000, "…and it ticks the clock");

  // A FINISHED SUBAGENT'S CLOCK IS FROZEN. Late events must not resurrect it into "alive".
  const endedAt = sessions.subagentsOf(s).find((x) => x.parent === "toolu_2").lastTs;
  ev({ kind: "assistant.text", parent: "toolu_2" }, T + 9000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_2").lastTs, endedAt, "an ended subagent's clock does not restart");
  ok("a subagent's clock starts on its first inner event, ticks on every one, and stops only at the spawning call's result");

  // THE TRAP, AND IT IS THE WHOLE REASON THE RECEIPT CARRIES AN EMPTY `parent`. The nudge emits a
  // `subagent.nudged` receipt ABOUT a subagent — if that receipt were stamped with the subagent's
  // id, it would tick the very clock it is reporting on and no second nudge could ever fire.
  const before = sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").lastTs;
  ev({ kind: "subagent.nudged", parent: "", subagent: "toolu_1", quietMin: 20 }, T + 99_000);
  assert.equal(sessions.subagentsOf(s).find((x) => x.parent === "toolu_1").lastTs, before, "the nudge's own receipt does NOT reset the silence it reports");
  ok("the nudge receipt cannot reset the clock it measures — the second nudge stays possible");
}

// ─── G-16 · A SUBAGENT SPAWNED BY A SUBAGENT (2026-11-13) ──────────────────────────────────────
//
// Filed from BUApp launch planning: three `general-purpose` research agents finished and returned,
// and the idle nudge chased one of them for two hours afterwards — roughly eighteen firings, each
// billing a full turn of the parent's context, with the human away and nothing able to satisfy it.
//
// A `general-purpose` subagent carries the Agent tool, so it spawns its own. A grandchild's
// spawning call happens INSIDE a subagent, so both its `tool.call` and its `tool.result` carry
// `event.parent` — and the two branches guarded that asymmetrically. Register never checked it;
// end required `!event.parent`. So depth 2 registered fine and could never end.
{
  const sessions = require("../electron/agents/sessions.cjs");
  const T = 2_000_000;
  const feed = (fn) => { const s = {}; fn((e, ts) => sessions.noteSubagent(s, { ts: ts || T, ...e })); return s; };
  const of = (s, id) => sessions.subagentsOf(s).find((x) => x.parent === id);

  // THE GAP'S OWN CASE: a grandchild returns normally. Its result arrives inside the parent's
  // stream, which is the ONLY thing that used to distinguish it from a depth-1 result.
  const deep = feed((ev) => {
    ev({ kind: "tool.call", name: "Agent", id: "P", input: { prompt: "research launch requirements" } });
    ev({ kind: "tool.call", name: "Agent", id: "G", parent: "P", input: { prompt: "Apple store requirements" } }, T + 1000);
    ev({ kind: "assistant.text", parent: "G" }, T + 2000);
    ev({ kind: "tool.result", id: "G", parent: "P", ok: true }, T + 3000);
  });
  assert.equal(of(deep, "G").ended, true, "a grandchild's result ends it, even though it arrived inside its parent's stream");
  assert.equal(of(deep, "G").spawnedBy, "P", "and the record says who spawned it");
  assert.equal(of(deep, "P").ended, false, "the parent is untouched by its child finishing");

  // THE REGRESSION THAT WOULD NOT HAVE BEEN CAUGHT: with the end branch returning early, a parent
  // whose children's events are its ONLY recent events reads silent for as long as they run — the
  // same false nudge pointing at the other generation. The clock has to tick before the branches.
  const waiting = feed((ev) => {
    ev({ kind: "tool.call", name: "Agent", id: "P", input: { prompt: "research" } });
    ev({ kind: "tool.call", name: "Agent", id: "G", parent: "P", input: { prompt: "a child" } }, T + 9000);
  });
  assert.equal(of(waiting, "P").lastTs, T + 9000, "spawning a child is a sign of life from the parent, not only a registration");
  assert.equal(of(deep, "P").lastTs, T + 3000, "…and so is the child's result coming back");

  // AND THE GUARD THAT WAS ALWAYS DOING THE REAL WORK still does it: an INNER tool result carries
  // its own call id, which was never registered, so it cannot be mistaken for an ending.
  const inner = feed((ev) => {
    ev({ kind: "tool.call", name: "Agent", id: "P", input: { prompt: "research" } });
    ev({ kind: "tool.call", name: "Read", id: "r1", parent: "P" }, T + 1000);
    ev({ kind: "tool.result", id: "r1", parent: "P", ok: true }, T + 2000);
  });
  assert.equal(of(inner, "P").ended, false, "an inner tool result is work, not an ending — `has(event.id)` is the guard, not `!event.parent`");
  assert.equal(of(inner, "P").lastTs, T + 2000, "…and it still ticks the clock");
  ok("G-16 — a depth-2 subagent's result ends it, and the parent's clock no longer stops while its children run");

  // THE CASCADE. The same defect one level down: a grandchild whose own result NEVER comes back —
  // the parent was interrupted, compacted, or its stream died — was stranded with nothing able to
  // reach it. A subagent cannot outlive the one that spawned it, and the parent's ending is the
  // last fact that will ever arrive about either of them.
  const orphaned = feed((ev) => {
    ev({ kind: "tool.call", name: "Agent", id: "P", input: { prompt: "research" } });
    ev({ kind: "tool.call", name: "Agent", id: "G", parent: "P", input: { prompt: "privacy law" } }, T + 1000);
    ev({ kind: "tool.call", name: "Agent", id: "GG", parent: "G", input: { prompt: "deeper still" } }, T + 1500);
    ev({ kind: "assistant.text", parent: "G" }, T + 2000);
    ev({ kind: "tool.result", id: "P", ok: true }, T + 4000);
  });
  assert.equal(of(orphaned, "G").ended, true, "the parent ending ends the child whose own result never came");
  assert.equal(of(orphaned, "GG").ended, true, "…and it reaches all the way down, not one generation");
  assert.equal(of(orphaned, "G").why, "the subagent that spawned it ended", "died-in-place is the record — a silent `ended: true` is a quieter wrong row, not a right one");
  assert.equal(of(orphaned, "G").ok, false, "a cascade is not a clean finish and must not claim to be");
  ok("a subagent that ends takes its descendants with it, with the reason kept");

  // AND THE WHOLE POINT, END TO END: none of them nudges.
  const cfg2 = nudge.normalizeSettings({ on: true, subagentIdleMin: 10, cooldownMin: 30 });
  const later = T + 2 * 3600000;
  // `deep` never ends P, deliberately — P is genuinely still open and SHOULD be chased. The claim
  // is about G, and asserting null here would have been asserting the fixture rather than the fix.
  const stillOpen = nudge.pickSubagentNudge({ subagents: sessions.subagentsOf(deep), now: later, settings: cfg2 });
  assert.equal(stillOpen.subagent.parent, "P", "the parent, which really has not reported, is still chased");
  assert.equal(nudge.pickSubagentNudge({ subagents: [of(deep, "G")], now: later, settings: cfg2 }), null, "the grandchild that returned is not");
  assert.equal(nudge.pickSubagentNudge({ subagents: sessions.subagentsOf(orphaned), now: later, settings: cfg2 }), null, "and neither is the one its parent took down");
  ok("two hours on, the case that produced eighteen firings produces none");
}

// ─── WHAT THE NUDGE MAY CLAIM ──────────────────────────────────────────────────────────────────
//
// The sharper half of G-16. The message asserted "It has not finished: no result has come back for
// it" — read off the same flag that was broken, and false on all eighteen repeats. It is the same
// class of claim as "it is stuck", which this file's own comments already forbid.
{
  const cfg = nudge.normalizeSettings({ on: true, subagentIdleMin: 10, cooldownMin: 30 });
  const MIN = 60000;
  const now = 3_000_000_000;
  const { text } = nudge.pickSubagentNudge({ subagents: [{ parent: "toolu_abc123", brief: "Apple store requirements", lastTs: now - 29 * MIN }], now, settings: cfg });

  assert.doesNotMatch(text, /has not finished/i, "the host cannot say a subagent has not finished — it can only say what reached the record");
  for (const word of ["stalled", "stuck", "hung", "dead"]) assert.doesNotMatch(text, new RegExp(word, "i"), `and still never says ${word}`);
  assert.match(text, /no result for that call has reached this record/i, "what it says instead is about the RECORD, which is the only thing it can see");

  // THE ADDRESS, which was the missing half. The nudge carried no id at all, and by the time it
  // fires the parent is usually reaped — so `TaskStop` answers "No task found" and there is
  // nothing to stop. The spawning call id is the only handle that exists.
  assert.match(text, /toolu_abc123/, "the spawning call id is in the message, so there is something to act on");
  assert.match(text, /subagents\//, "and the one check that separates a ghost from a thinker — the transcript's newest write");
  assert.match(text, /29 minute/, "the elapsed silence is still the measurement");
  ok("the subagent nudge reports the record and hands over an address — it never diagnoses");
}

// ─── THE DEFAULT LIST GOING STILL ──────────────────────────────────────────────────────────────
//
// Two inversions of the run chaser, and both are the point rather than details.
{
  const NOW = 1_794_400_000_000;
  const cfg = { ...nudge.readSettings(), on: true, planStaleMin: 90, cooldownMin: 5, idleMin: 20, ctxCeilingPct: 65 };
  const plan = (over = {}) => ({ source: "", session: "session:p:abc", updatedAt: NOW - 4 * 3600000, done: 6, total: 6, ...over });
  const pick = (over = {}, c = cfg) =>
    nudge.pickStaleList({ lists: [plan(over.plan || {})], session: "session:p:later", now: NOW, quietMin: 1, settings: c, ...over });

  // ALL-DONE IS NOT AN EXEMPTION — the case the whole thing exists for. `pickNudge` would drop this
  // record at `done >= total`; a complete plan is not finished, it is out of date.
  const hit = pick();
  assert.ok(hit, "a complete list that has not moved in four hours still speaks");
  assert.match(hit.text, /Nothing finishes it/, "it carries the claim, not a prod");
  assert.match(hit.text, /not moved in 4 hours/, "and how long it has stood");
  assert.match(hit.text, /reads 6 of 6 done/, "and says the count even when complete — that IS the finding");
  // IT DOES NOT INSTRUCT ABOUT CONTENT. The module can see a timestamp and a count, so an
  // instruction built on those would be a guess about work it has no access to. ("should" is fine
  // and is the claim's own word — *it should match where you actually are* — which is a statement
  // about what the list IS, not a demand about what to put on it.)
  assert.ok(
    !/\b(update|add|mark|rewrite|revise|square)\b/i.test(hit.text),
    "it never tells the agent what to put on the list",
  );

  // IDLE BLOCKS IT, which is the exact inverse of the run chaser. An idle agent has no stale
  // record — it has no record, because it is not working.
  assert.equal(pick({ quietMin: cfg.idleMin }), null, "at the idle threshold it holds");
  assert.equal(pick({ quietMin: 600 }), null, "and long idle holds it — he might just be asleep");
  assert.ok(pick({ quietMin: cfg.idleMin - 1 }), "one minute short of idle it still speaks");

  assert.equal(pick({ plan: { updatedAt: NOW - 60000 } }), null, "a list that moved a minute ago is not still");
  assert.equal(pick({}, { ...cfg, planStaleMin: 0 }), null, "0 means never say it");
  assert.equal(pick({}, { ...cfg, on: false }), null, "the master switch still governs it");
  assert.equal(pick({ ctxPct: 90 }), null, "and it never spends context the agent needs to finish");
  // A SOURCED RUN IS NOT THE PLAN, however still it is.
  assert.equal(
    nudge.pickStaleList({ lists: [plan({ source: "skill:x" })], session: "session:p:later", now: NOW, quietMin: 1, settings: cfg }),
    null,
    "a run is not the default list",
  );
  // MATCHED BY AGENT, not session string — a later session of the same agent still sees its list.
  assert.equal(
    nudge.pickStaleList({ lists: [plan()], session: "session:somebody-else:s1", now: NOW, quietMin: 1, settings: cfg }),
    null,
    "and never another agent's list",
  );

  // IT DOES NOT REPEAT UNTIL THE LIST MOVES. A still list stays still, so a cooldown alone would
  // fire forever on a list the agent has decided is correct.
  const told = { nudges: { count: 1, lastAt: NOW - 3 * 3600000 } };
  assert.equal(pick({ plan: told }), null, "already told, and the list has not moved since — silent");
  assert.ok(
    pick({ plan: { ...told, updatedAt: NOW - 2 * 3600000 } }),
    "but a list that moved AFTER the last telling, and went still again, speaks again",
  );
  ok("the default list speaks when it goes still while the agent is WORKING — complete is no exemption, and idle holds it");
}

console.log(`\n  ${pass} assertions, all green — an unfinished run nudges its agent\n`);
fs.rmSync(scratch, { recursive: true, force: true });

// ─── THE SECOND EXIT: A SUBAGENT WHOSE PARENT STOPPED IS OVER ─────────────────────────────────
//
// `ended` had exactly ONE writer — a tool result for the spawning call — which is right for a
// subagent that finishes and was the whole story for one that does not. Measured 2026-11-10, three
// ways in one evening: the human interrupted the parent mid-turn (the common one, and it kills
// BACKGROUND subagents too), a compaction replaced the parent's stream (five transcripts stopped
// writing at 19:07 together), and twice the stream simply died — "Connection lost mid-response",
// and "your computer went to sleep mid-response".
//
// The cost was not one wrong row. `pickSubagentNudge` skips a candidate only `if (u.ended)`, so a
// stranded entry nudges every cooldown forever — three firings at 50, 56 and 62 minutes for an
// agent dead since 19:07 — and NOTHING the agent can do satisfies it, because `TaskStop` answers
// "No task found with ID": the live task registry had already dropped what this map still held.
{
  const sessions = require("../electron/agents/sessions.cjs");
  const nudge = require("../electron/agents/nudge.cjs");
  const T = 2_000_000;
  const spawn = (s, id, brief) => sessions.noteSubagent(s, { ts: T, kind: "tool.call", name: "Agent", id, input: { prompt: brief } });
  const tick = (s, id, at) => sessions.noteSubagent(s, { ts: at, kind: "agent.text", parent: id });

  // ONE SURVIVES, THE OTHER DOES NOT — so this cannot pass by ending everything indiscriminately.
  const s = {};
  spawn(s, "toolu_live", "the one that finishes");
  spawn(s, "toolu_lost", "the one the interrupt kills");
  tick(s, "toolu_live", T + 1000);
  tick(s, "toolu_lost", T + 1000);
  sessions.noteSubagent(s, { ts: T + 2000, kind: "tool.result", id: "toolu_live", ok: true });

  const ended = sessions.endSubagents(s, "interrupted", T + 3000);
  assert.equal(ended, 1, "only the unfinished one is ended — the finished one is left alone");

  const live = sessions.subagentsOf(s).find((u) => u.parent === "toolu_live");
  const lost = sessions.subagentsOf(s).find((u) => u.parent === "toolu_lost");
  assert.equal(live.ok, true, "a subagent that really finished keeps its own result");
  assert.ok(!live.why, "and is not relabelled as stopped");
  assert.equal(lost.ended, true, "the stranded one is over");
  assert.equal(lost.ok, false, "and did not succeed");
  assert.equal(lost.why, "interrupted", "DIED IN PLACE IS THE RECORD — a silent `ended` would just be a less wrong row");
  assert.equal(lost.endedAt, T + 3000, "stamped with when its parent stopped, not with now");

  // AND THE NUDGE GOES QUIET, which is the whole point: the fault was a loop nothing could close.
  const settings = { on: true, subagentIdleMin: 10, cooldownMin: 6, ctxCeilingPct: 95 };
  const before = nudge.pickSubagentNudge({ subagents: sessions.subagentsOf({ subagents: new Map([["toolu_lost", { parent: "toolu_lost", brief: "x", lastTs: T + 1000, ended: false }]]) }), session: "k", now: T + 3_600_000, settings });
  assert.ok(before, "an unended stranded subagent IS nudged — the fault being fixed");
  const after = nudge.pickSubagentNudge({ subagents: sessions.subagentsOf(s), session: "k", now: T + 3_600_000, settings });
  assert.equal(after, null, "once ended, nothing is nudged about it ever again");

  // IDEMPOTENT. Two stop paths can both fire — an interrupt then the pump's finally — and the
  // second must not restamp a reason over the first, or the record would name the wrong cause.
  const again = sessions.endSubagents(s, "parent session ended", T + 9000);
  assert.equal(again, 0, "nothing left to end");
  assert.equal(sessions.subagentsOf(s).find((u) => u.parent === "toolu_lost").why, "interrupted", "the FIRST cause is the one kept");

  // A session that never spawned anything is not an error.
  assert.equal(sessions.endSubagents({}, "interrupted"), 0, "no map, nothing to do");
  assert.equal(sessions.endSubagents(null, "interrupted"), 0, "no session, nothing to do");

  console.log("ok   a subagent whose parent stopped is ended, with the cause, and stops nudging");
}

// ---- MUTED — A LIST THAT IS LONG, WHICH IS NOT A LIST THAT STOPPED ------------------------------
//
// His, 2026-11-12: "I know I'm not going to finish this today. This list is going to stay open...
// right now I have to tell you to abandon it." The system was extracting a FALSE declaration in
// exchange for silence, because `abandoned` was doing two jobs: *I stopped* and *stop asking me*.
{
  const muted = { ts: 123, by: "you" };
  assert.equal(nudge.mutedOf({ muted }), true);
  assert.equal(nudge.mutedOf({}), false, "absent is not muted");
  assert.equal(nudge.mutedOf({ muted: {} }), false, "a shape with no stamp is not a mute");
  assert.equal(nudge.mutedOf({ muted: true }), false, "nor is a bare boolean — the record carries who and when");
  assert.equal(nudge.mutedOf(null), false);

  assert.ok(pick(), "the control: this run IS nudge-worthy");
  assert.equal(pick({ muted }), null, "a muted run is not chased");
  ok("a muted run stops being nudged — without a word of it being abandoned");

  // AND IT IS NOT ABANDONMENT. The two states must stay tellable apart, which is the whole reason
  // this exists rather than being folded into the declared excuse.
  assert.equal(nudge.excusedOf({ muted }), false, "muted is NOT excused — nothing was declared");
  ok("muted and abandoned are different facts, and neither is read as the other");
}

// THE WRITER, AND THE RULE THAT MAKES IT DIFFERENT FROM AN ABANDONED STATUS -----------------------
{
  worklist.writeRun("m1", "session:sv:1", [{ text: "a", state: "active" }, { text: "b", state: "pending" }], "job:arc-development");
  const got = worklist.markMuted("m1", { by: "you" });
  assert.equal(got.muted, true);
  assert.ok(Number(got.ts) > 0 && got.by === "you", "it says who and when, like every other mark");

  const r = worklist.all().find((x) => x.owner === "run:m1");
  assert.equal(worklist.mutedOf(r), true, "all() ships it, so the chaser and the strip read one fact");
  assert.equal(nudge.pickNudge({ runs: [r], session: "session:sv:1", quietMin: 99, now: 1e6, settings: CFG }), null);

  // MOVEMENT DOES NOT SPEND IT — the opposite of an abandoned declaration, and deliberately so: he
  // muted it KNOWING it is long, so working on it is what he said would happen.
  worklist.writeRun("m1", "session:sv:1", [{ text: "a", state: "done" }, { text: "b", state: "active" }], "job:arc-development");
  const moved = worklist.all().find((x) => x.owner === "run:m1");
  assert.equal(worklist.mutedOf(moved), true, "working on a muted list does NOT un-mute it");
  ok("movement spends an abandoned declaration and does NOT spend a mute");

  // HIS PRESS BOTH WAYS. Un-muting clears the field rather than storing a false, so a run that is
  // not muted reads exactly like one that never was.
  assert.equal(worklist.markMuted("m1", { muted: false }).muted, false);
  const un = worklist.all().find((x) => x.owner === "run:m1");
  assert.equal(un.muted, null, "un-muting leaves no second spelling of 'no' behind");
  assert.equal(worklist.mutedOf(un), false);
  assert.ok(nudge.pickNudge({ runs: [un], session: "session:sv:1", quietMin: 99, now: 1e6, settings: CFG }), "and the chase resumes");
  ok("un-muting clears the field and the run is chased again");

  assert.equal(worklist.markMuted("nope-not-a-run", { by: "you" }), null, "a run that does not exist takes nothing");
}

// THE PLAN IS A LIST TOO — "on and off for each list", and the session's own plan has its own
// chaser. A toggle that quieted sourced runs and left this one firing would read as not working.
{
  const plan = { owner: "session:sv:1", session: "session:sv:1", source: "", updatedAt: 1000, nudges: null, done: 1, total: 3 };
  const call = (over) =>
    nudge.pickStaleList({ lists: [{ ...plan, ...over }], session: "session:sv:1", quietMin: 0, now: 1000 + CFG.planStaleMin * 60000 + 1, settings: CFG });
  assert.ok(call({}), "the control: a still plan is chased");
  assert.equal(call({ muted: { ts: 5, by: "you" } }), null, "a muted plan is not");
  ok("muting reaches the session's own plan, not only its sourced runs");
}

// AND THE PLAN IS MUTABLE TOO, not only chaseable-when-muted. Its record is owned by
// `session:<pc>:<id>` rather than `run:<id>`, so the writer has to take an owner it is given.
{
  const owner = "session:sv:plan-mute";
  const wl = require("../electron/agents/worklist.cjs");
  wl.write(owner, [{ text: "a", state: "active" }]);
  assert.equal(wl.markMuted(owner, { by: "you" }).muted, true);
  const plan = wl.all().find((r) => r.owner === owner);
  assert.equal(wl.mutedOf(plan), true, "the session's own plan can be muted by the same toggle");
  assert.equal(wl.markMuted(owner, { muted: false }).muted, false);
  assert.equal(wl.all().find((r) => r.owner === owner).muted, null);
  ok("the toggle reaches the session's own plan, whose record is not a run");
}

// PER-AGENT CADENCE — resolveFor is the def's partial `nudge` over the global file, re-clamped.
// Cadence only: definitions.cjs whitelists {on + the numbers}, so authority (managers) and
// retention can never arrive through a def — asserted here against the resolver AND the whitelist.
{
  const base = nudge.readSettings();
  assert.deepEqual(nudge.resolveFor(null), base, "no override = the global default, untouched");
  const o = nudge.resolveFor({ idleMin: 3, on: false });
  assert.equal(o.idleMin, 3, "a partial override moves only what it names");
  assert.equal(o.on, false, "an agent can quiet its own chaser");
  assert.equal(o.cooldownMin, base.cooldownMin, "unnamed fields keep the default");
  const clamped = nudge.resolveFor({ idleMin: 0 });
  assert.ok(clamped.idleMin >= 1, "the clamps hold against a def too");

  const defs = require("../electron/agents/definitions.cjs");
  const d = defs.normalize({
    description: "x",
    nudge: { idleMin: 7, on: false, managers: ["smuggled"], manager: "smuggled", sources: ["job:"], keepHours: 1 },
  });
  assert.deepEqual(d.def.nudge, { idleMin: 7, on: false }, "the whitelist keeps cadence and drops authority/retention");
  ok("per-agent nudge: resolveFor partial + clamped, whitelist cadence-only");
}
