// AN UNFINISHED RUN NUDGES ITS AGENT.
//
// His ask: *"the worklists have a sort of cool down that nudges you, the agent, when you didn't
// complete it."* And then the refinement that collapsed the whole design: *"job and skill nudge."*
//
// WHY `source` IS THE WHOLE SELECTION RULE. A run carries one and a session's own plan does not —
// `run.started(source, id)` and `todo.updated(source, run)` have said so since runs existed. So
// "nudge procedures, not plans" needs no new concept and no per-list special case: nudge anything
// with a source, and the bare session plan is excluded for free rather than by a rule somebody
// wrote. That matters because a plan is ALLOWED to outlive a quiet stretch — a list carrying
// "UNPROVEN: needs his press" is parked on purpose, and nagging about it teaches the agent to
// ignore nudges.
//
// WHY THIS IS NOT A HOOK. A hook only fires for an agent that CARRIES it — the tick lives on the
// profile and is the human's to set. A nudge delivered that way is a nudge most agents never get,
// which is exactly the failure document delivery already hit and rejected ("the chip said buAPI
// was a member while buAPI heard nothing"). Hooks stay available to anyone wanting more; this is
// the floor everybody gets.
//
// WHAT IT MUST NOT BECOME: a thing that nags with nothing to show for it. A run blocked on a human
// never completes on its own, so the count is kept ON THE RUN — and the count is then a fact a
// surface can render ("nudged 3 times, no movement"), which is more useful than the nudge was.
//
// THE NUDGING ITSELF DOES NOT TIME OUT. There are exactly two endings: the run CLOSES, or it is
// DECLARED abandoned with its account attached (excusedOf). Reaching the end of a cycle is a FINAL
// NOTICE and the position wraps — a deadline the agent can simply outlast is a deadline that
// teaches it to wait, which is the one thing a nudge may not teach.
const fs = require("fs");
const os = require("os");
const path = require("path");

// Beside `hooks/` and `jobs/`, because this is harness policy and the harness is what reads it.
// The window writes it through a door (systemview.cjs) rather than owning a second copy — a
// setting the window holds and the harness cannot see is a setting that does nothing.
const FILE = () =>
  process.env.AUTOBOT_NUDGE_FILE || path.join(os.homedir(), ".autobot", "nudge.json");

// DEFAULTS THAT WORK WITH NO FILE AT ALL. The file is an override, never a requirement: a fresh
// machine nudges correctly and nobody has to be told to create anything.
const DEFAULTS = Object.freeze({
  on: true,
  // Quiet minutes before the first nudge. Deliberately longer than the shortest idle hook here
  // (chore-round at 20) is not required — this is its own listener and sets its own floor.
  idleMin: 20,
  // THE DEFAULT LIST'S OWN CLOCK, measuring a different thing from every number around it. `idleMin`
  // is how long a session may go QUIET; this is how long the session's own list may go UNCHANGED —
  // and being complete is not an exemption, which is the whole reason it exists. His ask: *"it could
  // be all completed now, but it's just not on the same timeline as the other ones."* 0 turns it off.
  planStaleMin: 90,
  // WHETHER THE SAME SENTENCE MEETS THE AGENT AFTER A COMPACTION. The worklist owns the claim and
  // delivers it rather than renting a permanent line in the system context, and the far side of a
  // compaction is the sharpest moment for it: the list is the only surviving record of the session.
  //
  // OFF BY DEFAULT, AND THAT IS HIS CAUTION RATHER THAN A WEAK FEATURE: *"this injection might
  // throw off the regular flow… as long as it remains the option, then I can control it."* An
  // injection arrives as a turn nobody asked for, in the middle of whatever the agent was mid-way
  // through — so it is a thing to switch ON after deciding you want it, not a thing to discover.
  // The stale nudge is the other half and has its own knob; either, both or neither is a real
  // configuration.
  planAfterCompaction: false,
  // Between nudges FOR THE SAME RUN. The cooldown he asked for by name.
  cooldownMin: 30,
  // THE CYCLE LENGTH, not a stopping point — the name is older than the rule. Reaching it is the
  // cycle's FINAL NOTICE: the position wraps and the nudging continues until the run closes or is
  // declared abandoned with its account attached (cycleOf, excusedOf). 0 turns the feature off.
  giveUpAfter: 3,
  // Never nudge a session fuller than this. A nudge at 95% spends the context the agent needs to
  // finish the thing it is being nudged about, which makes the nudge actively harmful.
  ctxCeilingPct: 70,
  // HOW LONG A SUBAGENT MAY BE QUIET BEFORE IT COUNTS AS IDLE — his ask, 2026-11-09: "the lanes is
  // where the subagents go. You could see when they're quiet or when they're idle and there's a
  // countdown right there. of control how long they can be idle before they update you."
  //
  // IT IS ITS OWN NUMBER, NOT `idleMin`, because the two clocks measure different things. `idleMin`
  // is how long THIS agent may sit before being pointed back at its own run — a conversation's
  // pace, 20 minutes. This is how long a SUBAGENT may go without emitting anything before the
  // agent that spawned it should look: a different question, a different tolerance, and bolting it
  // onto `idleMin` would mean one slider governing both and neither set where he wants it.
  //
  // THE DEFAULT IS THE OLD HARDCODED NUMBER. `laneLiveness` warned at `mins >= 10` with nothing
  // able to change it; 10 here keeps every row reading exactly as it did and makes the number his.
  subagentIdleMin: 10,
  // WHICH SOURCES COUNT — prefixes, matched literally. His: "job and skill nudge."
  //
  // `correction:` is here because a correction IS work somebody owes, and the whole of his control
  // over how it nudges is this list — same idle window, same cooldown, same ceiling, same switch.
  // No per-source knobs (his simplification, 2026-11-09: "I can just make it work on what it works
  // now, basically how the settings are now").
  // DERIVED FROM THE KINDS (worklist.cjs KINDS) rather than typed, so a kind that arrives
  // arrives WITH its switch — which is his ask: "that could go to the worklist settings as well,
  // as which one counts". A typed list here is how `correction:` came to be chased by the code and
  // called unheld by the door in the same breath.
  sources: Object.freeze(require("./runKinds.cjs").PREFIXES.slice()),
  // WHO MAY ASSIGN WORK TO ANOTHER AGENT — slot names, and an empty list means nobody.
  //
  // IT IS A LIST BECAUSE THE ABILITY IS NOT A ROLE (his ask, 2026-11-10: "we should be able to
  // assign more than one manager"). It was one name compared with `===`, so exactly one agent on
  // the machine could put work in anybody's place. What he is describing is a VERB somebody may
  // use: one agent reading finished work against the doctrine, another sitting above an arc, and
  // then the general case — handing it to an agent for an afternoon and taking it back. None of
  // that is a second mechanism. It is this list having more than one name in it.
  //
  // THE AUTHORITY IS HERE RATHER THAN A FIELD ON EVERY DEFINITION, and that is his design: the
  // profile's lever is allow/deny per agent, so gating `assign` that way would mean unchecking a
  // tool on every agent that must not have it — "most of the tools are already assigned to
  // everybody". A list in the settings he already opens to control the nudging is the same control
  // with none of that work, and it sits beside the thing it governs.
  //
  // EMPTY IS THE DEFAULT AND IT MEANS REFUSED, not "anyone". A blank authority that admitted
  // everybody would hand every agent the power to write another agent's list, which is the one
  // outcome this field exists to prevent.
  managers: [],
  // HOW LONG A CLOSED RUN IS KEPT — AND IT IS TWO NUMBERS, because they are two kinds of thing.
  //
  // His ask was about the LISTS: "how quickly the worklist gets deleted should be added to the
  // worklist settings." Applied to every run record it emptied his jobs and lanes tabs — 93 job and
  // lane sources left closed-run residue in `.chore-stamps.json` with no record behind it. His
  // correction: "I never meant the job lanes… I was only talking about what is the list. If I was
  // talking about all of them, I would have said the work lists."
  //
  // The reasoning that justified twelve hours — a run attaches its product, so the row is only a
  // receipt — is TRUE OF A SKILL RUN and false of a lane. A skill's list is a procedure's own
  // bookkeeping, read the day it ran and never again. A lane is a BRANCH somebody may come back to
  // in a fortnight, with a report pointer and a bring-in receipt hanging off it; sweeping its record
  // orphans the branch and loses what came of it.
  //
  // A run that DIED mid-list is never swept at either setting.
  keepHours: 4, // closed receipt lists (skill, session, assignment) — his number, 2026-12-13: "it probably should just be four"
  // HALVED, his instruction 2026-12-13: "cut down in half whatever time they do." Seven days
  // still outlives any week somebody comes back to a branch in, and the artifact itself — the
  // branch, the report, the registered document — never depended on this row to exist.
  keepWorkHours: 24 * 7, // closed JOB, LANE and CORRECTION runs — the things with artifacts attached
});

// ONE ANSWER SHAPE FOR TWO SPELLINGS. Everything downstream asks "is this agent a manager", which
// is a membership question — so this always answers a list, whatever it was handed.
const managerList = (v) => {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return [...new Set(raw.map((n) => (typeof n === "string" ? n.trim() : "")).filter(Boolean))];
};

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};

// JUNK IS IGNORED FIELD BY FIELD, never by throwing the file away. A settings file half-edited by
// hand should lose the line that is wrong, not every line that was right.
function normalizeSettings(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const sources = Array.isArray(r.sources)
    ? r.sources.map((s) => String(s || "").trim()).filter(Boolean)
    : null;
  return {
    on: typeof r.on === "boolean" ? r.on : DEFAULTS.on,
    idleMin: clampInt(r.idleMin, 1, 24 * 60, DEFAULTS.idleMin),
    cooldownMin: clampInt(r.cooldownMin, 1, 24 * 60, DEFAULTS.cooldownMin),
    // 0 is a legitimate value and means "never nudge", so the floor is 0 rather than 1.
    giveUpAfter: clampInt(r.giveUpAfter, 0, 100, DEFAULTS.giveUpAfter),
    ctxCeilingPct: clampInt(r.ctxCeilingPct, 1, 100, DEFAULTS.ctxCeilingPct),
    // Same bounds as the other minute fields: a floor of 1 because 0 would mean "idle the instant
    // it stops talking", which every thinking subagent is.
    subagentIdleMin: clampInt(r.subagentIdleMin, 1, 24 * 60, DEFAULTS.subagentIdleMin),
    // 0 IS A REAL SETTING — "never tell me the list has gone stale" — so the floor is 0, the same
    // shape `giveUpAfter` uses for the same reason.
    planStaleMin: clampInt(r.planStaleMin, 0, 24 * 60, DEFAULTS.planStaleMin),
    planAfterCompaction:
      typeof r.planAfterCompaction === "boolean" ? r.planAfterCompaction : DEFAULTS.planAfterCompaction,
    // An EMPTY list is not the same as an absent one: [] means nothing qualifies, which is a way
    // to turn this off that survives somebody flipping `on` back.
    sources: sources ? sources : DEFAULTS.sources.slice(),
    // SLOT NAMES, OR NOBODY. Each one trimmed, and anything that is not a string is dropped rather
    // than coerced — `true` admitting a caller named "true" is the kind of accident a whitelist
    // exists to stop.
    //
    // A BARE STRING IS READ AS A LIST OF ONE, because that is what every settings file on this
    // machine already holds (`"manager": "manager"`). Migrating the file would mean a write nobody
    // asked for, and refusing the old spelling would silently un-manager the one agent that had it —
    // so the old spelling keeps working and both are answered as a list.
    managers: managerList(r.managers !== undefined ? r.managers : r.manager),
    // FLOOR OF 1 HOUR, not 0. "Delete closed runs instantly" reads like a tidiness setting and is
    // really a way to lose the record of work that just finished, before anybody has read it — and
    // it is unrecoverable, unlike every other value here.
    keepHours: clampInt(r.keepHours, 1, 24 * 14, DEFAULTS.keepHours),
    // A LONGER FLOOR, deliberately: a lane's record is the only thing tying a branch to the work it
    // came from, so "sweep it within the hour" is not a tidiness choice anybody should be offered.
    keepWorkHours: clampInt(r.keepWorkHours, 24, 24 * 90, DEFAULTS.keepWorkHours),
  };
}

function readSettings() {
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(FILE(), "utf8")));
  } catch {
    return normalizeSettings(null);
  }
}

// PER-AGENT RESOLUTION (his ask 2026-12-12: the chat drawer keeps the global settings and adds
// each agent's own under them) — the same shape compaction.resolveFor has, for the same reason.
// The global file stays the default; an agent definition's `nudge` object is a PARTIAL override —
// the per-agent subset is the CADENCE ({on, idleMin, cooldownMin, giveUpAfter, ctxCeilingPct,
// subagentIdleMin, planStaleMin}); authority (manager/managers) and retention stay global, which
// definitions.cjs enforces by whitelist so a def cannot smuggle them in.
function resolveFor(override) {
  const base = readSettings();
  if (!override || typeof override !== "object") return base;
  return normalizeSettings({ ...base, ...override });
}

function writeSettings(patch = {}) {
  const next = normalizeSettings({ ...readSettings(), ...(patch && typeof patch === "object" ? patch : {}) });
  const f = FILE();
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `${JSON.stringify(next, null, 2)}\n`);
  } catch (e) {
    return { ok: false, error: (e && e.message) || "could not write the nudge settings", settings: next };
  }
  return { ok: true, settings: next };
}

const sourceCounts = (source, sources) => {
  const s = String(source || "");
  if (!s) return false; // the session's own plan — excluded by construction, not by a rule
  return sources.some((p) => s.startsWith(p));
};

// WHAT THE AGENT IS ACTUALLY TOLD. Not "you have an incomplete list" — that is a sentence you have
// to go look something up to act on. It names the source, the item left active, and how far the
// run got, so the nudge is already the briefing.
//
// AND IT INTRODUCES ITSELF, AND IT CARRIES THE RULE (his critique, 2026-10-26: "did not even
// mention that it was a worklist nudge… talking as if the agent knows… doesn't seem to be
// reminding you of a rule"). A nudge lands by definition on a session that lost its thread —
// quiet, maybe compactions deep — so a message that assumes context is a message written for the
// one agent that will never receive it. It says what it is (the harness's idle nudge, no human
// typed it), why it fired, where it stands on the give-up clock, and the law that makes it
// binding: WORK TO COMPLETION — the worklist's own mantra, the philosophy the list exists for.
// THE CYCLE, DERIVED — NEVER STORED TWICE. The record keeps one count; where this nudge stands in
// it is arithmetic on that count.
//
// REACHING THE TOP IS NOW AN ENDING OF THE CHASE — his ruling, 2026-12-28: "there needs to be a
// top amount of nudges… 10 times, first cycle, boom", and "I made it so that the count resets.
// Maybe now I should make it that once it hits the top it stops." This REVERSES his 2026-10-26
// rule ("reaching the end of nudges is not stopping"), and the reversal is recorded here rather
// than argued again: what made the old rule right was that the stop used to be SILENT — runs
// stood at 7/9 forever with nothing anyone could read about why. The stop is only allowed back
// because two things now carry it: the final notice SAYS it is the last one, and the run wears
// `chased ×N, no movement` on its row afterwards. The chase ends; the run does not. It stays
// open, visible, and owing one of its two endings — nothing is excused by a timeout.
//
// AND THE COUNT ONLY CLIMBS ON A STALL — `movedFrom` in worklist.cjs is the other half of this
// ruling, without which the top is unreachable: before 2026-12-28 any list write reset the count,
// including the rewrite this very nudge asks for.
function cycleOf(run, cfg) {
  const giveUp = Math.max(1, Number(cfg && cfg.giveUpAfter) || 1);
  const prior = Number(run && run.nudges && run.nudges.count) || 0;
  const nth = Math.min(prior + 1, giveUp); // this nudge's position, 1-based; the top is the last
  return { nth, of: giveUp, finalNotice: nth >= giveUp };
}

// HAS THE CHASE RUN OUT? — true once the count has reached the top. Read by the filter below and
// by any surface that has to explain a quiet run: a chase that stopped must be legible as STOPPED
// rather than as a run nobody is watching.
function chaseExhausted(run, cfg) {
  const giveUp = Math.max(1, Number(cfg && cfg.giveUpAfter) || 1);
  return (Number(run && run.nudges && run.nudges.count) || 0) >= giveUp;
}

// THE ONLY TWO ENDINGS (his design, 2026-10-26, verbatim frame: report required, status confirmed).
// A run stops being nudged when it CLOSES, or when it is DECLARED abandoned — the status STARTS
// with the word AND the run carries at least one attachment holding the account. Both halves,
// deliberately: the word without the record is testimony, the record without the word is a
// handover nobody ended. Movement spends the declaration (writeRun clears an abandoned status), so
// one old excuse cannot cover a new stall. "Abandoned" is the word on purpose — agents will grind
// out the last two items rather than write it next to their own run.
//
// THE ACCOUNT IS A REPORT, AND THAT IS HIS RULING — 2026-11-09, given with some impatience because
// he has given it before: *"if the worklist is nudging you, you abandon it, it shouldn't stop. It
// should require you to add the report and then a nudge should be reminding you of that."*
//
// THIS REVERSES WHAT §2.4 LANDED, deliberately and in the open. The first wiring demanded kind
// `report`; a completeness press widened it to any attachment, and c14 was marked met on that
// wording. The cost showed up in use: a BRANCH is not an account of why work stopped, and a run
// could buy its way out of the chase with a chip it was going to attach anyway. Two other surfaces
// already disagreed with the lenient version and both said report — the drawer's own `isAccounted`
// (ACCOUNT_KINDS = {report}) and the final-notice text twenty lines below, which has always told
// the agent to write a report document and attach it with kind `report`. One fact had three
// answers and the lenient one was the outlier.
//
// THE STATUS STILL HAS TO START WITH "abandoned" — a declaration, not a mention. The old
// `/abandon/i`-anywhere let "not abandoned, just slow" read as the word being said.
const ACCOUNT_KINDS = new Set(["report"]);

function excusedOf(run) {
  const st = run && run.status && typeof run.status === "object" ? String(run.status.text || "") : "";
  if (!/^\s*abandoned/i.test(st)) return false;
  const atts = Array.isArray(run && run.attachments) ? run.attachments : [];
  return atts.some((a) => a && ACCOUNT_KINDS.has(String(a.kind || "")));
}

// IS THIS RUN MUTED — a list that is LONG, which is not a list that stopped.
//
// Read here rather than imported, the way `excusedOf` reads the status shape: this file is the
// chaser and must answer about a run record without pulling worklist.cjs in at module scope. The
// WRITER is `worklist.markMuted`, and the whole argument for the field — why it is his press and
// never an agent's, and why movement must not spend it — lives there, in one place.
const mutedOf = (run) => !!(run && run.muted && typeof run.muted === "object" && Number(run.muted.ts) > 0);

// IS THIS RUN DECLARED AND UNACCOUNTED — the state his instruction is about. The word is said, the
// report is not there, and the nudging therefore continues; a nudge that did not SAY why would read
// as the declaration being ignored.
function declaredUnaccounted(run) {
  const st = run && run.status && typeof run.status === "object" ? String(run.status.text || "") : "";
  if (!/^\s*abandoned/i.test(st)) return false;
  return !excusedOf(run);
}

function nudgeText(run, cfg, { session, delivered } = {}) {
  const done = Number(run.done) || 0;
  const total = Number(run.total) || 0;
  const active = String(run.active || "").trim();
  const { nth, of, finalNotice } = cycleOf(run, cfg);
  const stalled = active
    ? `the item left active is: "${active}"`
    : `nothing is marked active, which is its own problem — ${total - done} item(s) never started`;
  // BRING THE LIST CURRENT — his instruction, 2026-12-18: "nudges need to remind agents to update
  // their worklists." Every other word of this message tells the agent to READ the list; nothing
  // told it to WRITE one, and the ordinary nudge's closing line — never tidy the list to look
  // complete — reads as a reason to leave it alone entirely. Measured the same day: buAPI took 16
  // nudges past a full cycle with its list unmoved for 97 minutes while it was demonstrably
  // building. The mechanical half matters as much as the manners: a WRITE is what resets the cycle
  // (`write` drops `nudges`), so an agent that works without recording it accumulates nudges
  // forever and the count stops telling a stall from progress.
  //
  // IT IS NOT ON THE DECLARED-BUT-UNACCOUNTED BRANCH, for the same reason that branch does not get
  // the ordinary closing line: that run is over and owes exactly one thing. Opening its bill with
  // a list instruction buries the only sentence it is there to deliver.
  const bringCurrent =
    `\n\nFIRST, BRING THE LIST CURRENT — before you decide anything about the work. If you have ` +
    `moved since you last wrote it (items finished, an item you now understand well enough to ` +
    `split into the steps it really is, something you found along the way and did not do), write ` +
    `it now: \`worklist set\`, the WHOLE list, exactly one item active. Recording what happened is ` +
    `not the same as making a list look finished — mark done only what is actually done. A list ` +
    `that no longer describes what you are doing is why this nudge cannot tell a run that stalled ` +
    `from one that is moving, and writing it is what resets this cycle.`;

  // WHAT THIS RUN IS STANDING ON (RFC-099 §5) — the second of the two moments. A nudge arrives at
  // exactly the point a run is being reasoned about, which is what makes it a decision point rather
  // than a notification: the agent is about to decide whether this work moves, and the material the
  // work declared is what that decision should be made against.
  //
  // REQUIRED LAZILY AND SWALLOWED, and the lazy part is structural rather than caution: nudge is
  // required by worklist, loopContext requires worklist, so a load-time require here is a cycle. The
  // swallow is the ordinary rule — a concept store that cannot be read must cost the block and never
  // the nudge, which is the only thing keeping the run alive.
  //
  // AND IT IS NOT ON THE DECLARED-BUT-UNACCOUNTED BRANCH, for the reason the list instruction is not
  // either: that run is over and owes exactly one thing, and burying the only sentence it exists to
  // deliver is the failure that branch was written to avoid.
  let standing = "";
  try {
    const place = require("./worklist.cjs").placeOf(run.session || session);
    // NEVER RECORDED HERE — composing is not delivering. This text is built by the pick, and the
    // pick is run by the SEND path and by the countdown PREVIEW alike (that is the countdown's
    // whole promise); recording at compose made every preview poll a fake delivery. The caller
    // that actually pushes the message records `delivered`, with the position it landed at.
    const block = require("./loopContext.cjs").decisionBlock({ runs: [run], by: place, record: false, delivered });
    if (block) standing = `\n\n${block}`;
  } catch {}

  const head =
    `⏰ Idle nudge — from the harness, not the human. Your session went quiet with a run still ` +
    `open on the worklist: \`${run.source}\` stands at ${done}/${total} and ${stalled}. ` +
    `(Nudge ${nth} of ${of} this cycle.)\n\n` +
    `The rule this enforces is the worklist's own mantra: WORK TO COMPLETION. A sourced run is a ` +
    `procedure the system is watching — it completes only when every item is done, and nothing ` +
    `else marks it complete. Read \`worklist get\` before acting — this line is a summary and the ` +
    `list is the state.` +
    // A RUN CAN NOW ARRIVE FROM ANOTHER SESSION, and the rest of this message assumes the agent is
    // holding that list in its head. It is not: a list written by a session that no longer exists
    // has to be read cold, and a nudge that does not say so reads as "you were just doing this".
    (session && run.session && String(run.session) !== String(session)
      ? `\n\nTHIS RUN WAS OPENED IN A DIFFERENT SESSION of yours — the work is owed by you, not ` +
        `by that session, which is why it reached you here. You are not holding this list: read ` +
        `it, and read the whiteboard with it, before you decide anything about it.`
      : "");
  // THE DECLARED-BUT-UNACCOUNTED NUDGE — his instruction, 2026-11-09: the chase continues and the
  // nudge "should be reminding you of that". Without this the agent reads a generic idle nudge
  // about a run it believes it has already ended, which is indistinguishable from the declaration
  // being ignored — and the obvious conclusion from that is to declare it again, harder.
  if (declaredUnaccounted(run)) {
    return (
      `${head}\n\nYOU HAVE ALREADY DECLARED THIS ONE ABANDONED, and the chase is continuing ` +
      `because the account is not on it. The word alone does not end a run — if it did, every ` +
      `stall could be talked out of existence. What is missing is one thing: the REPORT. Write ` +
      `the account as a report document (a file with a \`::report\` leaf) saying why this cannot ` +
      `go further, attach it to this run (\`worklist attach\`, kind \`report\`), and the nudging ` +
      `stops on the next tick — the declaration you already made still stands. A branch, a ` +
      `document or a card attached instead will NOT do it: those say what the work touched, not ` +
      `why it stopped.`
    );
  }
  // AND THIS ONE IS EXEMPT FROM THE RULE BELOW, which is why it sits above it: naming the exit
  // on every ordinary nudge would advertise the way out of work, but this agent has ALREADY
  // taken that exit and is being told the account it owes. That is not an advertisement, it
  // is the bill.
  // ORDINARY NUDGES STAY CLEAN (his: the exit is named only on the final notice). Naming the
  // abandonment door every time would advertise the way out of work; the cycle's last word is
  // where it belongs, beside the fact that the nudging does not otherwise stop.
  if (!finalNotice) {
    return (
      `${head}${bringCurrent}${standing}\n\nThen drive it to done — or leave it exactly where it stopped; never tidy the list ` +
      `to look complete, because where a procedure died is the most useful thing it records.`
    );
  }
  return (
    `${head}${bringCurrent}${standing}\n\nTHIS IS THE LAST NUDGE THIS RUN GETS. The chase stops after this one — not ` +
    `because the work is excused, but because ${of} unanswered nudges is already the answer. The ` +
    `run STAYS OPEN and wears it: its row will read "chased ×${of}, no movement", which is a ` +
    `worse record than being nudged. Nothing else fires, so this is the moment. Either drive the ` +
    `list to done, or end it honestly: write the account as a report document (a file with a ` +
    `\`::report\` leaf) saying why it cannot go further, attach it to this run ` +
    `(\`worklist attach\`, kind \`report\`), and declare ` +
    `it (\`worklist status\`, text starting "abandoned"). And if the list has MOVED and you ` +
    `simply never wrote it down, write it now — real movement resets the count and the chase ` +
    `comes back; an identical rewrite does not.`
  );
}

/**
 * Which run, if any, should be nudged right now. PURE — no clock, no disk, no session.
 *
 * Returns `{ run, text }`, or `null` with nothing selected. The caller does the pushing; keeping
 * the decision separable is what lets the rules be tested without standing up a session, and the
 * rules are the part that goes wrong.
 */
// WHOSE RUN IT IS. A run used to be nudged only inside the session that opened it, which meant
// work owed to an AGENT died with the session it was given to: an assignment handed over in the
// morning kept nudging a session that was idle or gone, and the job that fired into a fresh one
// at noon was blind to it. The owner is the agent, and in this harness the agent slot IS the
// project code carried in the session key (`session:<projectCode>:<id>`), so the comparison is
// the place rather than the whole string.
//
// A SESSION WITH NO PROJECT FALLS BACK TO ITSELF. `session:<key>` from the terminal door has no
// project in it, and treating every such session as one agent would have them nudging each other
// about lists they never wrote — so an unplaceable session only ever hears about its own runs.
// CASE-FOLDED, for the reason worklist.cjs's copy states at length: a slot and a project code that
// differ only by case are ONE agent, and comparing them raw left four assigned corrections
// unchaseable for six days with no nudge ever fired.
const placeOf = (session) => {
  const m = /^session:([^:]+):/.exec(String(session || ""));
  return m ? m[1].toLowerCase() : "";
};
const sameAgent = (a, b) => {
  const pa = placeOf(a);
  const pb = placeOf(b);
  if (!pa || !pb) return String(a || "") === String(b || "");
  return pa === pb;
};

function pickNudge({ runs = [], session = "", now = Date.now(), quietMin = 0, ctxPct = null, settings } = {}) {
  const cfg = settings || readSettings();
  if (!cfg.on) return null;
  if (!cfg.giveUpAfter) return null; // 0 = no cycle length = the feature is off by that knob
  // THE CONTEXT CEILING IS NO LONGER A GLOBAL EARLY RETURN — it moved into the filter below, the
  // same move RFC-084 slice 10 made for the idle clock and for the same reason: one global gate
  // cannot honor two ceilings. The chaser's default ceiling suppresses a nudge past (say) 65% fill
  // — right for ordinary work, where a late nudge spends the context the agent needs to finish. But
  // context-maintenance is the exception: finishing its LAST item is what triggers the compaction
  // that relieves the fill, so it declares `nudgeCtxCeilingPct: 100` and must keep being nudged
  // above the default ceiling. A global early return here meant the one run that most needed the
  // nudge was the one it suppressed — an agent stuck at 4-of-6 in context-maintenance, past 65%,
  // never pushed to the item that would have let the session compact. The per-run ceiling below
  // fixes exactly that; `ctxPct` is still ABSENT until a usage report arrives, and absent must not
  // read as "full" — a session that has not reported is early, the safest time to nudge.

  const candidates = (runs || []).filter((r) => {
    if (!r || !sameAgent(r.session, session)) return false;
    if (!sourceCounts(r.source, cfg.sources)) return false;
    // NUDGE OFF, DECLARED (d-run-armed-hooks): the skill said its runs are never chased. A
    // declared choice stamped at the run's birth — not a timeout, not a mute; the run still
    // shows and still closes the ordinary ways.
    if (r.nudgeOff === true) return false;
    // THE RUN'S OWN CONTEXT CEILING, falling back to the chaser default. A run whose skill set
    // `nudgeCtxCeilingPct` is judged against THAT; everything else against `cfg.ctxCeilingPct`, so
    // ordinary runs behave exactly as before while context-maintenance nudges to its end.
    const ceiling = Number(r.ctxCeilingPct) > 0 ? Number(r.ctxCeilingPct) : cfg.ctxCeilingPct;
    if (ctxPct != null && Number(ctxPct) > ceiling) return false;
    // RFC-084 slice 10 — THE RUN'S OWN CLOCK FIRST. A run whose skill/job declared its cadence is
    // judged idle against THAT, not the chat's default — a long automation run asked to be left
    // alone for 45 minutes, and the global idleMin must not overrule what its own definition said.
    // The gate moved from the top of this function into the filter for exactly that reason: one
    // global early-return cannot honor two clocks.
    if (quietMin < (Number(r.idleMin) > 0 ? Number(r.idleMin) : cfg.idleMin)) return false;
    const total = Number(r.total) || 0;
    const done = Number(r.done) || 0;
    if (!total || done >= total) return false; // nothing open, or all-done: the run closed properly
    // THE COUNT STOPS THE NUDGING AT THE TOP — his ruling 2026-12-28, reversing 2026-10-26; the
    // reasoning and both dates are on cycleOf above. This line existed once and was removed for
    // being a SILENT timeout; it is back only with the two things that make it legible — the final
    // notice says it is the last, and the row says `chased ×N, no movement` afterwards. THE RUN IS
    // NOT EXCUSED: it stays open, counts as unfinished everywhere, and still owes one of its two
    // endings. What stops is the waking, and only after `giveUpAfter` nudges nobody answered.
    if (chaseExhausted(r, cfg)) return false;
    // The only EXCUSE is still the declared one: abandoned + the account attached.
    if (excusedOf(r)) return false;
    // MUTED — a list that is LONG, which is not a list that stopped. His press and never an
    // agent's; the record and the reasoning are in worklist.cjs (markMuted). It sits beside the
    // declared excuse rather than above it because the two mean different things and a reader of
    // this filter has to be able to tell them apart: `excusedOf` is *this is over*, muted is
    // *this is alive and slow, and I know it is open*.
    if (mutedOf(r)) return false;
    const n = r.nudges && typeof r.nudges === "object" ? r.nudges : null;
    const lastAt = Number(n && n.lastAt) || 0;
    const cooldown = Number(r.cooldownMin) > 0 ? Number(r.cooldownMin) : cfg.cooldownMin;
    if (lastAt && now - lastAt < cooldown * 60000) return false; // cooling down, on the run's own clock when it set one
    return true;
  });
  if (!candidates.length) return null;

  // THE STALEST ONE, not the newest. Two unfinished runs means the one nobody has touched longest
  // is the one actually abandoned; nudging the recent one would surface the list the agent is
  // most likely still holding in its head.
  candidates.sort((a, b) => (Number(a.updatedAt) || 0) - (Number(b.updatedAt) || 0));
  const run = candidates[0];
  // `delivered` rides the pick so the one caller that actually SENDS can record what arrived —
  // the preview caller reads the same answer and records nothing, which is the whole fix.
  const delivered = [];
  return { run, text: nudgeText(run, cfg, { session, delivered }), delivered, ...cycleOf(run, cfg) };
}

// A QUIET SUBAGENT NUDGES THE AGENT THAT SPAWNED IT — his ask, 2026-11-09, and the gap it closes is
// the one `unseenSubagents` only half-closed. That selector made a running subagent VISIBLE; it
// still needed somebody to be looking at the window. A subagent that goes quiet while its owner has
// moved on is work spending tokens with nobody accountable for it, and "nothing runs invisibly" is
// not satisfied by a row that happens to be on a tab he is not on.
//
// IT IS A SEPARATE SELECTOR BECAUSE A SUBAGENT IS NOT A RUN. It has no run record — no source, no
// items, no owner file — which is exactly why `pickNudge` cannot see it: that function filters run
// records off disk, and a subagent is session state that dies with the session. So this takes the
// session's own liveness map and answers the same shape.
//
// SILENCE IS NOT DEATH AND THIS MUST NOT SAY IT IS. `laneLiveness` already settled the wording for
// the window — a subagent thinking for two minutes emits nothing, so elapsed is reported and the
// number speaks. The same discipline holds here: the text says how long it has been quiet and asks
// the agent to look. It never says stalled, stuck, hung or dead, because the host does not know.
function pickSubagentNudge({ subagents = [], session = "", now = Date.now(), ctxPct = null, settings } = {}) {
  const cfg = settings || readSettings();
  if (!cfg.on) return null;
  if (ctxPct != null && Number(ctxPct) > cfg.ctxCeilingPct) return null;

  const windowMs = cfg.subagentIdleMin * 60000;
  const candidates = (subagents || []).filter((u) => {
    if (!u || !u.parent) return false;
    // A FINISHED SUBAGENT IS NOT IDLE. It stopped because it was done, and nudging about it would
    // point the agent at work that has already landed.
    if (u.ended) return false;
    const last = Number(u.lastTs) || 0;
    // NEVER EMITTED ANYTHING AT ALL is not something this can time. With no first event there is no
    // clock to run, and inventing one from the spawn moment would nudge about a subagent that is
    // still starting up.
    if (!last) return false;
    if (now - last < windowMs) return false;
    const was = Number(u.nudgedAt) || 0;
    if (was && now - was < cfg.cooldownMin * 60000) return false;
    return true;
  });
  if (!candidates.length) return null;

  // THE QUIETEST ONE. Two silent subagents means the one that has been silent longest is the one
  // most likely to have been forgotten.
  candidates.sort((a, b) => (Number(a.lastTs) || 0) - (Number(b.lastTs) || 0));
  const u = candidates[0];
  const mins = Math.floor((now - (Number(u.lastTs) || 0)) / 60000);
  const named = String(u.brief || "").trim();
  const which = named ? `"${named}"` : `the one spawned by ${u.parent}`;
  // WHAT THIS MESSAGE MAY SAY IS BOUNDED BY WHAT THE RECORD KNOWS, and the line that used to sit
  // here — "It has not finished: no result has come back for it" — broke that bound. It read the
  // same `ended` flag the filter above reads, and asserted a fact about the SUBAGENT from it. G-16
  // is what that costs when the flag is wrong: eighteen repeats of a sentence that was false on
  // every one of them, each arriving a turn after the result it denied. The flag is fixed now, and
  // the sentence is still not one the host can make — "it has not finished" is the same class of
  // claim as "it is stuck", which the comment at the top of this file already forbids.
  //
  // So it reports the RECORD and names the ADDRESS instead. The address is the half that was
  // missing: the nudge carried no id, and by the time it fires the parent is usually reaped, so
  // `TaskStop` answers "No task found" and there is nothing to stop. The spawning call id is the
  // only handle there is, and the transcript mtime is the only check that separates a ghost from
  // an agent that is thinking — neither was ever offered, so the message asked for action and
  // supplied no way to take it.
  const text =
    `⏰ A SUBAGENT HAS GONE QUIET — from the harness, not the human. ${which} has emitted nothing ` +
    `for ${mins} minute(s), past the ${cfg.subagentIdleMin}-minute threshold in your worklist settings. ` +
    `Its spawning call is ${u.parent}, and no result for that call has reached this record.\n\n` +
    `THAT LAST PART IS A FACT ABOUT THE RECORD, NOT ABOUT THE SUBAGENT — and this is not a ` +
    `diagnosis, because the harness is not able to make one. A subagent thinking for several ` +
    `minutes emits nothing and is perfectly alive, so all that has been measured is the silence. ` +
    `The one check that separates the two is on disk: compare the newest write under this ` +
    `session's \`subagents/\` transcripts against the clock — an agent that is working is still ` +
    `writing. What IS true either way: work you spawned is spending tokens with nobody watching ` +
    `it. So check on it, or say in the chat what it was for and what you intend to do about it. ` +
    `Work pushed out to a subagent is brought back in by whoever sent it out.`;
  return { subagent: u, text, mins };
}

// MAY THIS AGENT ASSIGN — the one definition, so the verb's gate and any surface that explains it
// cannot disagree about who is allowed. An empty list is nobody, never anybody.
const isManager = (slot, settings) => {
  const cfg = settings || readSettings();
  const me = String(slot || "").trim();
  return !!me && (cfg.managers || []).includes(me);
};

// THE DEFAULT LIST HAS GONE STILL — and two things make this selector unlike every other one here.
//
// ONE: ALL-DONE IS NOT AN EXEMPTION. `pickNudge` drops a run the moment `done >= total`, correctly —
// a procedure that finished is finished. The session's own list is not a procedure. It is the
// agent's record of where it is, so a complete one is not done, it is OUT OF DATE, and nothing else
// that watches can see that. Measured 2026-11-10: a plan sat at 6/6 about work closed hours earlier
// while three unrelated pieces landed on top of it, every run legitimately shut.
//
// TWO: IDLE BLOCKS THIS NUDGE RATHER THAN TRIGGERING IT, and that is the inverse of the run chaser.
// His reasoning, 2026-11-10: *"idle might be a reason to not send you a message when it comes to the
// default list. You might just be sleeping, and you might just be not working… I think it should
// only nudge you when you actually active and not using that list."* An idle agent has no stale
// record — it has no record because it is not working. The failure worth naming is the agent that is
// BUSY and has stopped writing down what it is doing, so the condition is stillness of the LIST
// while the SESSION moves.
//
// SO THE CLOCK IS MOVEMENT, NOT QUIET. `updatedAt` means "when did somebody move this" — the chaser
// carries it through its own nudges so a chased run cannot read as fresh — which makes it exactly
// the stamp for "has this list stopped matching reality".
//
// HOW LONG, IN WORDS NOBODY HAS TO CONVERT: minutes under an hour, then hours, FLOORED. "2 hours"
// about 1h58m is a number the reader can check and find generous.
const stoodFor = (ms) => {
  const mins = Math.floor(Math.max(0, Number(ms) || 0) / 60000);
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"}`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} hour${hrs === 1 ? "" : "s"}`;
};

// THE CLAIM, THEN THE FACT, THEN NOTHING ELSE. The sentence is `DEFAULT_LIST.SHORT` — one
// definition, owned by the worklist, never re-phrased here (his design: the worklist owns it and
// delivers it, instead of a copy living in the system context). It does NOT say what the agent
// should have written: this module can see a timestamp and a count, and an instruction built on
// those two would be a guess about work it has no access to.
//
// IT SAYS THE COUNT EVEN WHEN COMPLETE, because that is the case it exists for. "6 of 6 done" read
// beside "nothing finishes it" is the whole finding in one line.
function staleListText(plan, stillMs) {
  let claim = "Your top-level list. It tracks where you are overall, above every run you have opened. Nothing finishes it; it should match where you actually are.";
  try {
    claim = require("./worklist.cjs").DEFAULT_LIST.SHORT || claim;
  } catch {}
  const total = Number(plan && plan.total) || 0;
  const done = Number(plan && plan.done) || 0;
  const stands = total ? `${done} of ${total} done` : "nothing on it";
  return `${claim} It has not moved in ${stoodFor(stillMs)} and currently reads ${stands}.`;
}

// ── RFC-102 §5 · THE ASK, AT THE HANDBACK ─────────────────────────────────────────────────────────
//
// On `idle`, inside the band, with no live run: *you have been doing work — did you forget to open a
// run or call a skill?*
//
// IT FIRES AT IDLE AND NOT AT THE WRITE, which is §5's own reason and worth keeping in front of
// whoever edits this: a nudge landing mid-write interrupts the very thing it is asking about, while
// one landing as the agent hands the turn back arrives when the errand is OVER and the question is
// answerable. `idle` is already this system's moment for work that must not compete with the human.
//
// IT SHOWS WHAT IT SAW — the turns, the files, the commits it is reacting to — and it is NOT a draft
// list. A run's items are INTENT; all this can see is which files moved, so a drafted list would be
// something the agent deletes before writing the real one. Showing the evidence is what makes the
// reminder checkable rather than nagging.
//
// IT DOES NOT ESCALATE. A reminder that escalates has become a gate, and the gate is the parked
// security half of the planning report. Repetition here would be the escalation arriving by
// accident, which is why the ordinary nudge cooldown governs it rather than a clock of its own.
//
// PURE, like the two pickers above: the band and what-it-saw are handed IN. The caller owns the disk
// and the clock, and that separation is what lets these rules be tested without standing up a
// session — the rules being the part that goes wrong.
function pickRunAsk({ runs = [], session = "", slot = "", band = null, saw = null, lastAskAt = 0, now = Date.now(), quietMin = 0, ctxPct = null, settings } = {}) {
  const cfg = settings || readSettings();
  if (!cfg.on) return null;

  // NOT ASKED TWICE (§5's own claim). An agent that stopped MID-LIST already gets the stalled-run
  // nudge, and a second question beside it about having no run would be the system talking over
  // itself about the same silence. `liveRunsFor`'s discrimination is the one that matters here: a
  // DECLARED-ABANDONED run is still open to the chaser and is not work in flight, so it must not
  // suppress the ask — that was measured at 78% of the real population in slice 4, and reading it
  // the other way would have silenced this ask almost everywhere.
  // THE SAME DEFECT AS `pickSkillReload`'s, found while fixing that one — AND THE CONSEQUENCE IS
  // INVERTED, which I had backwards in this comment until I read the line below it. `session` and
  // `slot` are both parameters here and neither was read, against a caller that hands in
  // `worklist.all()` — every run on a shared box. But a live run SUPPRESSES this ask, so the
  // unfiltered read never misfired: it SILENCED. Any other agent anywhere holding one open sourced
  // run switched this question off for everybody, and on a box running six agents that is close to
  // permanently. A false negative with no symptom — the ask names no run in its text, so there was
  // nothing on screen to report, which is why this one came in with no bug attached to it.
  const mineAsk = (r) => !session || sameAgent(r.session, session);
  const live = (runs || []).filter((r) => r && mineAsk(r) && r.source && !excusedOf(r) && Number(r.total) > 0 && Number(r.done) < Number(r.total));
  if (live.length) return null;

  // THE BOUNDS ALREADY ON A NUDGE (§5's second claim) — the same three, read the same way, because an
  // ask that obeyed different bounds would be a second chaser with its own temperament.
  if (quietMin < cfg.idleMin) return null;
  if (ctxPct != null && Number(ctxPct) > cfg.ctxCeilingPct) return null;
  if (Number(lastAskAt) > 0 && now - Number(lastAskAt) < cfg.cooldownMin * 60000) return null;

  // THE ZONE DECIDES, and it is the ONE recorded quantity on both sides — §6 declared files, §5 says
  // the ask shows files, so the quantity asked about and the quantity scored are the same number.
  //
  // A TYPE CHECK, NOT `Number.isFinite(Number(x))` — G-173, and `lineFor` carries the same guard for
  // the same reason. `Number(null)` IS FINITE ZERO, so the coercing form turned "never measured" into
  // "measured as zero" and handed it to `zoneOf`. That looked harmless because a 0 lands `below` for
  // most agents and `below` returns null — but a band whose floor is 0 (a documentation agent's, the
  // very population this gap was measured on) zones 0 as INSIDE and fires an ask asserting "0 files"
  // about a window nobody could measure. Verified both ways before and after: low=1 silent either
  // form, low=0 fires on the coercing one and is silent on this one.
  const size = saw && typeof saw.files === "number" && Number.isFinite(saw.files) && saw.files >= 0 ? saw.files : null;
  if (size === null) return null;
  const zone = require("./runAsks.cjs").zoneOf(size, band);
  if (zone === null) return null; // no band yet: §3's population has not accumulated, so ask nothing
  if (zone === "below") return null; // an errand — free BY MEASUREMENT rather than by rule


  // THE SAME TYPE CHECK as the zone's, for the same `Number(null)` reason — and `commits` genuinely
  // needed it: `workSince` hands null when it cannot measure, which the coercing form rendered as
  // "0 commits" about a window nobody counted. (`turns` arrives undefined rather than null, so it was
  // already safe; it is written the same way because a reader must not have to know which is which.)
  const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const nCommits = num(saw.commits);
  const nTurns = num(saw.turns);
  // AND COMMITS IS SAID TO BE WHAT IT IS — G-173's residual, labelled rather than left to be read as
  // the agent's own. The file count is now baseline-corrected and the turn count is authorship-scoped,
  // but a commit count over a window is every commit in the repo in that window, whoever made it, and
  // nothing in git can tell them apart: every session here commits as the same person. So the one
  // number that cannot be scoped says so in the sentence, which is the claim's second branch —
  // "scoped to that agent, OR labelled as not being" — and is only worth a clause when it is non-zero.
  const saidCommits = nCommits === null ? null : `${nCommits} commit${nCommits === 1 ? "" : "s"}${nCommits > 0 ? " in the repo (any session)" : ""}`;
  const saidTurns = nTurns === null ? null : `${nTurns} turn${nTurns === 1 ? "" : "s"}`;
  // AND FILES CARRIES THE SAME HONESTY, conditioned on the one thing that can contaminate it. With
  // NO commits in the window, every counted file is a path that became dirty since the close and was
  // not dirty at it — as agent-scoped as a filesystem can be, because nothing else moved. With
  // commits in the window the union includes their `--name-only`, and those commits may be any
  // session's, so the count spans the repo for that window and the sentence says so. This is G-173's
  // residual labelled at the exact condition under which it exists, rather than a permanent hedge on
  // a number that is usually clean.
  // THE PLAIN FORM REQUIRES A MEASURED ZERO, not merely "not positive" — `nCommits === null` means
  // nobody counted, and unknown is not zero. Written as `=== 0` so the unknown case takes the
  // labelled branch, which is the conservative direction: over-labelling costs four words, and
  // under-labelling is the whole defect.
  const saidFiles = nCommits === 0
    ? `${size} file${size === 1 ? "" : "s"}`
    : `${size} file${size === 1 ? "" : "s"} touched in the repo this window`;
  const evidence = [saidTurns, saidFiles, saidCommits].filter(Boolean).join(", ");

  // ABOVE THE BAND — the answer is known. Nudging without asking is not a softer ask: spending the
  // agent's turn to be told what the measurement already says is the one cost §4 refuses.
  if (zone === "above") {
    return {
      kind: "nudge",
      zone,
      band,
      saw,
      text:
        `⏰ Idle nudge — from the harness, not the human. You have been working with NO run open: ${evidence} ` +
        `since the last one closed. That is past your own line (${band.line} ${band.quantity}, derived from ` +
        `${band.population} closed run${band.population === 1 ? "" : "s"} of yours at the ${band.percentile}th percentile), ` +
        `so this is not a question — work this size is run-worthy by your own record. Open one: \`worklist set\` ` +
        `with a \`source\`, and the steps you have actually been doing. Work outside a run is held by nothing.`,
    };
  }

  // INSIDE THE BAND — the only place an answer carries information, so this one is a QUESTION and it
  // says that the answer is the point.
  return {
    kind: "ask",
    zone,
    band,
    saw,
    text:
      `⏰ Idle nudge — from the harness, not the human. You have been working with no run open: ${evidence} ` +
      `since the last one closed. DID YOU FORGET to open a run or call a skill — or was that genuinely an errand? ` +
      `

Both answers are useful and neither is a telling-off. Your line sits at ${band.line} ${band.quantity} ` +
      `(derived from ${band.population} closed run${band.population === 1 ? "" : "s"} of yours, ${band.percentile}th ` +
      `percentile) and this sits inside the band around it — which is exactly where an answer teaches the system ` +
      `something, so answering is worth more here than it is anywhere else. Say which it was in your reply; if it ` +
      `was work, open the run now (\`worklist set\` with a \`source\`) and the follow-through is what scores it.`,
  };
}

// ── RFC-102 §8 · THE PROCEDURE MOVED UNDER YOU ────────────────────────────────────────────────────
//
// *The procedure you are running changed since you loaded it — reload it?* On `idle`, inside §5's
// bounds, naming the skill and how far behind the copy is.
//
// THE TRIGGER IS STALENESS, NEVER ABSENCE, and that is §8's own emphasis rather than a softening.
// An agent running an `assignment:` without loading a procedure is ordinary work; a reminder firing
// on it is noise. The case worth a turn is a procedure being FOLLOWED FROM A COPY THAT NO LONGER
// MATCHES THE FILE, because that is the one where the agent is confidently wrong rather than merely
// unguided. Measured 2026-12-27: this agent followed `rfc-execution` from a copy saying commits
// belong to the human after he verifies — countermanded 2026-12-01 — and would have left a pile
// unpushed.
//
// IT IS ABOUT A PROCEDURE BEING FOLLOWED, so it requires a live run under `skill:<name>` and asks
// only about THAT skill. A stale copy of a skill nobody is running is a fact for the surface to show,
// not a turn to spend: §8 draws the full reading and asks about one row of it.
//
// PURE, and the staleness is handed IN for the same reason the band is: the caller owns the disk.
function pickSkillReload({ runs = [], session = "", stale = [], lastToldAt = 0, now = Date.now(), quietMin = 0, ctxPct = null, settings } = {}) {
  const cfg = settings || readSettings();
  if (!cfg.on) return null;
  if (quietMin < cfg.idleMin) return null;
  if (ctxPct != null && Number(ctxPct) > cfg.ctxCeilingPct) return null;
  if (Number(lastToldAt) > 0 && now - Number(lastToldAt) < cfg.cooldownMin * 60000) return null;

  // WHICH PROCEDURE IS ACTUALLY BEING FOLLOWED — a live run, by the same liveness test §5 uses, so a
  // declared-abandoned run cannot make this fire about a procedure nobody is on.
  // WHOSE RUN IT IS, AND THIS FILTER WAS ANTICIPATED AND NEVER WIRED — `session` has been a parameter
  // of this function since it was written and the body never read it, while the caller hands in
  // `worklist.all()`, which is EVERY run on the machine. `~/.autobot/worklists/` is shared by every
  // agent on this box, so a stale copy of skill X here plus ANYBODY's live run under `skill:X`
  // anywhere fired this at the wrong desk, naming a run its reader cannot act on. Measured by
  // buAPI 2026-12-28, twice, against a live `skill:rfc-execution` run belonging to systemview-test:
  // a misrouted nudge that RE-FIRES and cannot be satisfied by the agent receiving it is a permanent
  // false signal, not noise.
  //
  // `sameAgent` rather than string equality, because a run's `session` and the asker's differ in
  // shape and the slot is the identity — the same comparison `loadedRows.js` needed for the same
  // reason. Unfiltered when no session is given, which is how the pure tests above call it.
  const mine = (r) => !session || sameAgent(r.session, session);
  const live = (runs || []).filter((r) => r && mine(r) && String(r.source || "").startsWith("skill:") && !excusedOf(r) && Number(r.total) > 0 && Number(r.done) < Number(r.total));
  if (!live.length) return null;
  const names = new Set(live.map((r) => String(r.source).slice(6)));
  const hit = (stale || []).find((x) => x && x.stale && names.has(x.name));
  if (!hit) return null;

  const behindH = Math.round((Number(hit.behindMs) || 0) / 360000) / 10;
  const ageH = Math.round((Number(hit.ageMs) || 0) / 360000) / 10;
  return {
    skill: hit.name,
    row: hit,
    text:
      `⏰ Idle nudge — from the harness, not the human. THE PROCEDURE YOU ARE RUNNING CHANGED SINCE ` +
      `YOU LOADED IT. You have a live run under \`skill:${hit.name}\`, and that skill's file was ` +
      `written ${behindH}h AFTER your copy was loaded (loaded ${ageH}h ago; the ledger is the record, ` +
      `not your recollection). The file is \`${hit.file || "?"}\`.\n\n` +
      `This is not about having skipped anything — it is the narrower and worse case: an instruction ` +
      `you are following may have been countermanded. It has happened here before, and the copy said ` +
      `commits belong to the human after he verifies, which stopped being true on 2026-12-01.\n\n` +
      `RELOAD IT before the next decision it governs — invoke the skill again rather than working ` +
      `from what you remember of it. Nothing is blocked and nothing is gated; if you have already ` +
      `reloaded it this turn, the ledger will say so and this will not fire again.`,
  };
}

function pickStaleList({ lists = [], session = "", now = Date.now(), quietMin = 0, ctxPct = null, settings } = {}) {
  const cfg = settings || readSettings();
  if (!cfg.on) return null;
  if (!cfg.planStaleMin) return null;
  // IDLE HOLDS IT. Same threshold the run chaser uses to MEAN idle, read the other way round.
  if (Number(quietMin) >= cfg.idleMin) return null;
  // Absent context must not read as full — a session that has not reported yet is early.
  if (ctxPct != null && Number(ctxPct) > cfg.ctxCeilingPct) return null;

  // THE SOURCELESS RECORD IS THE PLAN, one per agent. Matched by AGENT and not session string, the
  // rule `openRunsFor` follows, so a later session of the same agent still sees its own list.
  const plan = (lists || []).find((l) => l && !String(l.source || "") && sameAgent(l.session, session));
  if (!plan) return null;
  // MUTED REACHES THE PLAN TOO — his words were "on and off for each list", and the session's own
  // plan is a list with a row like any other. A toggle that quieted sourced runs and left the plan
  // chaser firing would read as the toggle not working.
  if (mutedOf(plan)) return null;

  const movedAt = Number(plan.updatedAt) || 0;
  if (!movedAt) return null; // never written: no list to have gone still
  const stillMs = now - movedAt;
  if (stillMs < cfg.planStaleMin * 60000) return null;

  const n = plan.nudges && typeof plan.nudges === "object" ? plan.nudges : null;
  const lastAt = Number(n && n.lastAt) || 0;
  if (lastAt && now - lastAt < cfg.cooldownMin * 60000) return null;
  // AND IT DOES NOT REPEAT UNTIL THE LIST MOVES. A still list stays still by definition, so a
  // cooldown alone would fire forever on a list the agent has decided is correct — which is how a
  // reorientation becomes noise.
  if (lastAt && lastAt > movedAt) return null;

  return { plan, stillMs, text: staleListText(plan, stillMs) };
}

module.exports = { DEFAULTS, FILE, normalizeSettings, readSettings, writeSettings, resolveFor, sourceCounts, nudgeText, pickNudge, pickSubagentNudge,
  pickStaleList,
  staleListText, pickRunAsk, pickSkillReload, cycleOf, chaseExhausted, excusedOf, mutedOf, sameAgent, managerList, isManager };
