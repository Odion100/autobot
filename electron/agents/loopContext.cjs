// RFC-084 slice 9 — LOOP CONTEXT: standing context in the loop, present on every turn the way
// presence is, not a message pushed in and awaited. DOMAIN CONTEXT is the first type: where the
// automated browser is and what that domain affords, composed by the Automation module — the
// engine owns the content, this file owns only the standing delivery.
//
// WHAT CONTROLS IT IS THE SKILL/JOB BEING RUN, not a global: a session carries the block only
// while it holds an open run whose skill or job declares `loopContext:` in its front matter.
// The declaration is a property of the procedure, so a long automation skill carries its page
// context and a chat session carries nothing.
//
// THE HOT PATH IS SYNCHRONOUS AND CACHED. sendContent composes every user turn; it must never
// wait on a browser. current() answers from a cache and schedules the refresh — the block is
// eventually consistent (a page reached this turn rides the next), which is what "standing"
// means: it describes where the run IS, not what this instant's keystroke did.
const fs = require("fs");
const os = require("os");
const path = require("path");

const worklist = require("./worklist.cjs");

const TTL_MS = 15_000; // how long a composed block stands before a refresh is owed
const FETCH_TIMEOUT_MS = 1_500;
const AUTOMATION_URL =
  process.env.AUTOBOT_AUTOMATION_SERVICE || "http://localhost:6100/autobot/api";

// ---- which skill/job a session is running, and what it declared ------------------------------
// One reader for the whole settings category — runConfig.cjs — so loop context, the nudge
// cadence and the reminders cannot drift apart on what a source's front matter says.
const runConfig = require("./runConfig.cjs");

const loopContextKey = (fm) => {
  const m = /^loopContext:\s*(.+)$/m.exec(fm);
  if (!m) return null;
  const types = m[1].split(",").map((s) => s.trim()).filter(Boolean);
  return types.length ? types : null;
};

// source "skill:x" | "job:y" → the declared loop-context types, or null.
// THE AGENT RIDES THROUGH, so a PROJECT-LOCAL skill's `## Loop context` is actually read. Without
// it `runConfig` searched only `~/.claude/skills` and the synced dirs, so a project skill declaring
// the mode looked armed and resolved nothing (measured 2026-12-14, BUApp's `web-from-app`).
const configFor = (source, agent) => runConfig.configFor(source, { agent }).loopContext;

// ---- fetching domain context from the Automation service -------------------------------------

let _client = null;
async function fetchDomainContext() {
  const timeout = new Promise((_, rej) =>
    setTimeout(() => rej(new Error("automation service timed out")), FETCH_TIMEOUT_MS)
  );
  const get = (async () => {
    if (!_client) {
      const { Client } = await import("systemlynx");
      _client = await Client.loadService(AUTOMATION_URL);
    }
    return await _client.Automation.domainContext({});
  })();
  return await Promise.race([get, timeout]);
}

// ---- the block ---------------------------------------------------------------------------------

function renderBlock(ctx, types) {
  const label = (types || ["domain"]).join(", ");
  // THE MODE ALWAYS SPEAKS — on, or absent, never ambiguous. While a run declares domain context
  // the mode is ON, and this block says so EVEN WITH NO PAGE DATA (off-page, or the engine not
  // answering yet): the agent has to be able to tell the mode is live, not read an empty page as
  // the mode being off. Absence of the WHOLE block is the only "off" (no declaring run holding it
  // open). Odion, 2026-12-06: "the loop should let them know even if there's no information …
  // so they know it's on and know it's off."
  if (!ctx || !ctx.onPage)
    return (
      `<loop-context type="domain" state="on">\n` +
      `Automation mode is ON — your run declares domain context (types: ${label}). No page is ` +
      `attached yet: stage one (§1 of the web-automation skill) and this block fills with the page ` +
      `and its affordances each turn. The mode stays on until your run's final "leave automation" ` +
      `item is checked off.\n` +
      `</loop-context>`
    );
  const lines = [
    `<loop-context type="domain" state="on" url="${ctx.url}" domain="${ctx.domain || ""}">`,
    `You are on ${ctx.url}. This block stands on every turn while your run declares domain context (types: ${label}).`,
  ];
  if (ctx.source === "remembered") {
    // ON THIS PAGE, not the domain's whole memory — the context loop inserts only what the page
    // actually has (domainContext checks each learned record against the live DOM). BUT "on this
    // page" is not a cap: a search-results grid has 100+ listing cards present, and this block
    // STANDS ON EVERY TURN — enumerating them injected 50KB of product titles the first time it
    // was ever switched on (measured 2026-12-06, amazon.com). Standing context must be SMALL and
    // DURABLE: the chrome an agent steers by (nav, search, filters), not the content it reads live.
    // So cap hard, and prefer the durable groups — a chrome container holds many interactive
    // elements; a single listing card holds one or two, so interactive-count DESC floats the nav
    // and filters above the grid. The honest ratio still names how much more is here and in memory.
    const MAX_CONTAINERS = 6;
    const MAX_AFFORDANCES = 12;
    // A single learned record can carry a huge concatenated label (Amazon's "All Departments"
    // menu inlines its whole list — ~900 chars in ONE affordance). Standing context clips every
    // entry so no one line can blow the budget; the agent reads the full thing live when it acts.
    const clip = (s, n = 64) => {
      const t = String(s || "").replace(/\s+/g, " ").trim();
      return t.length > n ? t.slice(0, n - 1) + "…" : t;
    };
    if (ctx.containers && ctx.containers.length) {
      const sorted = [...ctx.containers].sort((a, b) => (b.interactive || 0) - (a.interactive || 0));
      const show = sorted.slice(0, MAX_CONTAINERS);
      lines.push(`Containers on this page (${ctx.containers.length} here, ${ctx.known.containers} known to the domain — the ${show.length} with the most to act on):`);
      for (const c of show) lines.push(`- ${clip(c.name)} (${c.interactive} interactive)`);
      if (ctx.containers.length > show.length)
        lines.push(`- …and ${ctx.containers.length - show.length} more content groups here (read them live with Automation.read when you need one).`);
    }
    if (ctx.affordances && ctx.affordances.length) {
      const show = ctx.affordances.slice(0, MAX_AFFORDANCES);
      lines.push(`Affordances on this page (${ctx.affordances.length} here, ${ctx.known.selectors} known to the domain — first ${show.length}):`);
      for (const a of show) {
        // elementFunctionality is stored as "<type> — <text>"; the type is already in [brackets],
        // so strip the redundant prefix rather than print "[clickable] — clickable — …".
        const does = clip(String(a.does || "").replace(new RegExp(`^${a.type}\\s*—\\s*`), ""), 48);
        lines.push(`- ${clip(a.name)} [${a.type}]${does ? ` — ${does}` : ""}`);
      }
      if (ctx.affordances.length > show.length)
        lines.push(`- …and ${ctx.affordances.length - show.length} more — resolve one by intent (Automation.click/type with { intent }) rather than from this list.`);
    }
    if (!(ctx.containers || []).length && !(ctx.affordances || []).length)
      lines.push(
        ctx.known.selectors
          ? `This domain has ${ctx.known.selectors} learned element(s), but none of them are on this page — Automation.identify learns what is here.`
          : "Nothing remembered for this domain yet — Automation.identify learns it in one sweep."
      );
  }
  lines.push(`</loop-context>`);
  return lines.join("\n");
}

// ---- the standing cache the hot path reads ----------------------------------------------------

const _cache = new Map(); // sessionKey → { at, block, refreshing }

// RFC-084 slice 10 — THE OBJECTIVE REMINDER: each turn names the objective the run is on, so an
// agent mid-procedure cannot lose its place. Synchronous (one worklist read), and controlled by
// the skill like everything else here: `remindAtObjectives: true` in its front matter.
function objectiveReminder(runs, remindConfigFor) {
  for (const r of runs || []) {
    const cfg = remindConfigFor(r.source);
    if (!cfg || !cfg.remindAtObjectives) continue;
    const items = r.items || [];
    const active = items.find((i) => i.state === "active");
    if (!active) continue;
    const done = items.filter((i) => i.state === "done").length;
    return `<run-objective source="${r.source}" progress="${done}/${items.length}">\nYou are on: ${active.text}\n</run-objective>`;
  }
  return "";
}

// THE PROCEDURE'S OWN STANDING TEXT (his design 2026-12-12: "if you're in a planning skill, it
// could always remind you — you're in planning mode, you do this and that"). A skill/job whose
// document carries a `## Loop context` section rides that text on every turn its run is open —
// the section EXISTING is the declaration, read through the same runConfig reader as everything
// else here. Synchronous like the objective reminder: one small file read per open run, no cache
// to go stale, gone the moment the run closes.
function skillNotes(runs, cfgFor) {
  const out = [];
  for (const r of runs || []) {
    let cfg = null;
    try { cfg = cfgFor(r.source); } catch { cfg = null; }
    if (cfg && cfg.loopNote)
      out.push(`<loop-context type="skill" source="${r.source}">\n${cfg.loopNote}\n</loop-context>`);
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// THE HELD CONCEPTS (RFC-095) — a fourth block type, on the path that already runs.
//
// Run-scoped exactly as the skill note is, composed live rather than cached, and gone the moment the
// run closes. No new hook type and no slot machinery.
//
// THE ENTRY IS RESOLVED FROM THE STORE HERE, AT COMPOSITION, and that is the whole design rather
// than an implementation detail: a hold takes up an ADDRESS, so a concept edited while somebody
// holds it arrives corrected on the very next prompt. Rendering a string clipped at hold time would
// satisfy every other claim in RFC-095 while rebuilding the exact failure it opens on.
// ---------------------------------------------------------------------------------------------

// HOW MANY RENDER IN FULL, PER RUN. His ruling: the budget is per skill, and runs stack — "usually
// one, sometimes two, rarely three" at once, so the realistic worst case is three blocks rather than
// one global ceiling needing cross-run arbitration. No priority machinery between concurrent runs is
// deliberate: the agents load them, so the agent is the arbiter.
//
// RFC-099 §5 — THE CAP MOVED FROM HOLDING TO DELIVERY, AND `MAX_HELD` IS GONE.
//
// It was 5, and it was a cap on how much an agent could be STANDING ON, because the block was
// composed into every single turn and a per-turn tenant has to be small. The whole of §5 is that it
// is no longer a per-turn tenant: it is delivered at the MOMENTS where it can change a decision, so
// the thing to bound is what a MOMENT carries, never what the work implies. Hold what the work
// implies; each moment delivers what it can carry and NAMES WHAT IT DROPPED.
//
// THE NUMBERS ARE MEASURED, not argued — the same discipline that set the per-entry ceilings below,
// and for the same reason: the first attempt at those was wrong in a way only the measurement
// showed. Over the 61 real concepts in the live store, a rendered entry (address, clipped body,
// clipped why, age, up to two docs=) runs 363–766 characters, median 559, mean 566; the block's own
// frame is 187.
//
//   - COMPACTION_BUDGET — about ten entries at the median. The old effective ceiling was 5 × 566 +
//     187 ≈ 3,000 characters paid EVERY TURN; this is twice that, paid ONCE per compaction. The
//     comparison that sets it is the other tenant at this same moment: `worklist.compactionBlock`
//     allows 40 items at 300 characters, so up to ~12,000 — the concepts half at half of that is
//     deliberately the smaller of the two at the one moment where both matter most.
//   - DECISION_BUDGET — about three entries at the median, and THE FIRST DERIVATION OF IT WAS WRONG
//     in a way the measurement corrected. It was set on the rule "the block must stay the smaller
//     half of the message it rides in", from an estimate that the nudge's own text runs ~2,000
//     characters. Measured: the nudge without a block is 1,282, so at 1,800 the block is 59% of the
//     message and the rule is broken by its own number. THE RULE WAS THE WRONG RULE. What actually
//     protects the instruction is ORDER, not share — the head and the bring-the-list-current
//     paragraph both come BEFORE this block, so an agent reads what it is being asked to do first
//     whatever the block costs. So the bound is on the WHOLE message instead: 1,800 keeps a nudge
//     around 3,000 characters, which is one ordinary injected block in this harness, and the share
//     is reported by the gate door rather than asserted as a law nothing enforces.
const COMPACTION_BUDGET = 6000;
const DECISION_BUDGET = 1800;
//   - COLLECTION_BUDGET (RFC-100 §2) — derived from the UNIT this moment has to carry, which is the
//     other two budgets' derivation applied to a different shape. A collection is one document's
//     stanza, and the stanzas on disk run three to eight concepts; the asymmetry means only the
//     POINTED-AT ones cost a body (566 at the median above), while a declared one costs a name and
//     one clipped sentence (~250). So 4,000 carries a seven-concept stanza whole at the median even
//     if every one of them is a reference, and the overflow names the rest by address.
//     NOT the compaction's 6,000: this moment rides a tool reply or one injected turn in the middle
//     of work, where the compaction block is the whole of what an agent wakes up holding.
const COLLECTION_BUDGET = 4000;
// THE ACQUAINTANCE INSTALLMENT (2026-12-29). The same unit as a collection, because it is the same
// debt being paid late: whole bodies an agent was owed at take-up and never got.
const ACQUAINTANCE_BUDGET = 4000;

// PER-ENTRY CLIPPING, because one record carrying 900 characters is a measured event on this surface
// and not a hypothetical. A concept gets far more room than a container label (64) because the body
// IS the thing being held — a 64-character definition teaches nothing — but it is still a clip, and
// the full body is one dial away, which is what the dialable-verbatim rule guarantees.
//
// MEASURED OVER THE 44 REAL CONCEPTS IN THE LIVE STORE, and the first attempt (220/160) was wrong in
// a way only the measurement showed: it clipped the MEDIAN, so every entry in a real block ended
// mid-sentence and the block was an index rather than standing context. The two ontologies have
// different shapes and that is what picks the number:
//
//     system (the practice ontology — claim, run, press, review)  body p50 335, MAX 388
//     project:systemlynx (a reference ontology)                   body p50 583, max 1287
//
// 400 is the knee for the one agents actually hold while following a procedure: at it, 100% of the
// system ontology renders WHOLE and nothing is truncated. A reference ontology's bodies are two to
// three times longer and stay clipped — that is the clip working rather than missing, and the dial
// is right there on the address.
const HELD_BODY = 400;
const HELD_WHY = 240;
// THE AUTHOR'S `relationship=` SENTENCE GETS ITS OWN CLIP, AND THE CLIP IS THE POINT (G-139). It is
// unbounded authored prose — the three in G-139's own foot run 150-230 characters each — and every
// entry is spent against the moment's budget, so rendering it raw would push concepts into the
// overflow silently: the agent loses a body it would have had, and nothing says a sentence took it.
// Smaller than HELD_WHY on purpose: this says why the WORK reached for the concept, not what the
// concept is, so it is a lead rather than a definition.
const HELD_RELATIONSHIP = 180;

const squeeze = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();

// CLIP AT A SENTENCE, NOT AT A CHARACTER. Measured over the reference ontology by its own author
// 2026-12-24: 18 of 26 held entries clipped, and all 18 cut mid-sentence, because the boundary was
// wherever the budget happened to land. The cost is not the lost words — it is that a cut sentence
// WARNS WITHOUT INFORMING. `dispatcher` kept "the difference is silent when you get it wrong" and
// lost what the difference IS, which spends a holder's attention on an alarm it does not answer;
// `http-client` kept "The violation is bypassing the Cl" and lost the sentence separating a
// legitimate custom transport from the violation. That is worse than a clean truncation, because it
// reads as complete.
//
// AND A FLOOR, because the naive fix is worse in the case that author pre-refuted himself: a body
// whose first sentence runs 450 characters has no boundary inside 400 at all, and taking the last
// one before the limit would hand back almost nothing. Below the floor the character cut stands,
// which is honestly a FRAGMENT — where a short clean break reads as a complete thought that happens
// to be wrong.
//
// THE ELLIPSIS SURVIVES EITHER CUT, and that is the whole reason a sentence clip is safe here: an
// entry ending in a full stop with nothing after it looks finished, which is the same lie one rung
// quieter. The mark says clipped; the sentence says what it was going to say.
//
// The division of labour this settles, in that author's words and mine: he owns WHICH 400 characters
// a holder gets — front-load the distinguishing sentence, put the authoring metadata behind it — and
// this owns what happens at the edge.
const CLIP_FLOOR = 0.6;
const SENTENCE_END = /[.!?]["'’”)]?(?=\s|$)/g;
// ── RFC-100 §8 · THE MEMORIES RIDE THE HOLD, AS ONE LINE OF POINTERS ───────────────────────────
//
// A memory is tied to the work's own concepts (the maintenance tie-step), so a held concept is the
// natural carrier for the dated records about it: post-compaction the collection hands the concepts
// back, and the gotchas filed under them are one dial away instead of needing a question nobody
// thinks to ask. Search slots protect the search door; EDGES carry the gotchas through the standing
// door, which is the whole of §8's bargain.
//
// POINTERS, NEVER PAYLOAD, AND ONE LINE REGARDLESS OF TIER. The not-add list's "no memory bodies in
// any payload" is the bound, and it is the reason this is addresses and labels rather than bodies —
// a dense block that quietly grew eight memory bodies would be the injection storm the gauge exists
// to prevent, arriving through the one door the gauge does not grade. The cap is THREE shown with
// the remainder counted, because an uncounted truncation is a complete-looking list from an
// incomplete read, and the count is what stops this line becoming that.
//
// IT RIDES EVERY TIER INCLUDING `pointer`. The claim is unconditional — when a held concept reaches
// an agent, the memories under it are visible — and a tier that withheld them would make it false
// for the freshest holds, which are exactly the ones an agent is most likely to act on.
const MEMORY_SHOWN = 3;
function memoryLine(store, rec) {
  let mem = [];
  try { mem = store.memoriesUnder({ id: rec.id, scope: rec.scope }) || []; } catch { mem = []; }
  if (!mem.length) return null;
  const shown = mem.slice(0, MEMORY_SHOWN).map((m) => m.address).join(" ");
  return `  memories=${shown}${mem.length > MEMORY_SHOWN ? ` (+${mem.length - MEMORY_SHOWN} more filed here)` : ""} — dated records under this concept, as POINTERS; dial one for its body.`;
}

const clipTo = (v, n) => {
  const t = squeeze(v);
  if (t.length <= n) return t;
  // THE MARK HAS TO FIT INSIDE THE BUDGET, which is why the boundary is hunted in `n - 2` and not in
  // `n`: a sentence ending exactly at the ceiling plus " …" is n + 2 characters, and
  // `c-no-entry-outgrows-the-ceiling` says no entry outgrows it whatever the body behind it does. A
  // clip that breaks the ceiling to announce itself has broken the thing it was announcing.
  const room = Math.max(0, n - 2);
  const cut = t.slice(0, room);
  let end = -1;
  let hit;
  SENTENCE_END.lastIndex = 0;
  while ((hit = SENTENCE_END.exec(cut))) end = hit.index + hit[0].length;
  if (end >= Math.floor(n * CLIP_FLOOR)) return t.slice(0, end) + " …";
  return t.slice(0, n - 1) + "…";
};

const heldAge = (ms) => {
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
};

/**
 * One `<relevant-concepts>` block per run that is holding anything.
 *
 * Entries are most-recently-held first, so the concept just taken up for the step in hand is at the
 * top. Past what the moment can carry the rest are NAMED BY ADDRESS rather than counted: the
 * container precedent prints "…and 94 more" because containers are interchangeable discoveries, and
 * a relevant concept is the work's own material — a bare count renders a decision as a number, and
 * an id costs about twenty characters and stays dialable.
 *
 * `budget` IS THE MOMENT'S, IN CHARACTERS, AND ITS ABSENCE MEANS NO CAP (RFC-099 §5). A caller that
 * names no budget gets everything, because holding is no longer the thing being bounded — the old
 * count cap belonged to a per-turn tenant and there is no per-turn tenant any more. Bodies are
 * rendered until the next one would not fit, and every address appears either on a body line or in
 * the overflow, which is the whole of "a POINTER is delivered even when content is not": knowing you
 * hold something is the one thing retrieval cannot recover, because a compaction takes the knowledge
 * of what to ask for.
 *
 * NO MINIMUM IS FORCED. A budget too small for one entry yields pointers alone, and that is the
 * honest answer rather than a degenerate one — the agent still learns what it is standing on.
 */
/**
 * RFC-100 §1 — IT REPORTS WHAT IT DELIVERED AND WRITES NOTHING. `delivered` is an out-array the
 * caller supplies; each hold whose BODY was actually rendered is pushed into it, and the caller
 * records the meeting with its own `moment` name. A composer that wrote to the store would be a
 * side effect in the one function three doors share, and the test seams here all pass a `store`.
 *
 * AN OVERFLOWED HOLD IS NOT DELIVERED, and that is the load-bearing line rather than a detail. The
 * overflow prints an ADDRESS; the gauge asks whether the CONTENT has been in front of the agent. If
 * an address counted, a hold could sit permanently at the bottom of the budget, be named in the
 * overflow line at every moment, and read as freshly delivered forever — which makes slice 4's
 * unbribable sort bribable by exactly the holds it exists to rescue.
 */
function conceptNotes(runs, { store, by, now = Date.now(), budget = null, delivered = null, p = null, only = null } = {}) {
  const concepts = store || require("./concepts.cjs");
  const live = (runs || []).filter((r) => r && r.source);
  if (!live.length) return "";

  let sets;
  try {
    sets = concepts.heldSets({ by, now });
  } catch {
    return ""; // a store that cannot be read holds nothing standing — never a stale copy
  }
  if (!sets || !sets.ok) return "";

  // RFC-100 §4 — THE KNOB IS READ ONCE PER COMPOSITION, not once per hold: every row in one block is
  // graded against the same λ, and re-reading the file per entry would let a dial moved mid-render
  // split one block across two curves.
  const knob = (() => { try { return require("./staleness.cjs"); } catch { return null; } })();
  const dial = knob ? knob.read() : null;
  const lambda = dial ? dial.lambda : null;
  const bar = dial ? dial.reabsorbBar : 1;

  // ITERATED OVER THE RUNS AND NOT OVER THE HELD SETS (RFC-100 §4). `heldSets` answers only for runs
  // that hold something, so walking it could never reach the zeroth row — a sourced run standing on
  // NOTHING has no entry there to be absent from. The run is the thing that exists; its set is what
  // may be empty.
  const byRun = new Map((sets.runs || []).map((r) => [r.run, r]));
  const out = [];
  for (const run of live) {
    // ONLY RUNS THAT ARE ACTUALLY OPEN. A hold whose run has closed is cleared by `releaseRun`, but
    // composition must not depend on that having happened — the block is what an agent reads.
    const set = byRun.get(run.source);
    if (!set || !set.concepts.length) {
      if (only === "unmet") continue; // the debt pass owes nothing to a run holding nothing
      const zeroth = standingOnNothing(run);
      if (zeroth) out.push(zeroth);
      continue;
    }
    // ── THE ACQUAINTANCE DEBT — his ruling, 2026-12-29: "they add the concepts themselves, but
    // they never get them delivered. I don't like that." `only: "unmet"` restricts the composition
    // to rows whose ledger is EMPTY — held, and never once had their body in front of the agent.
    // Measured the day of the ruling: a skill:rfc-execution collection of 13 was cut at 3 by the
    // collection budget, and no later moment fired for that session in over an hour, so ten rows
    // stood at "never delivered" with nothing owing them anything — the guarantee everyone assumed
    // of a hold did not exist. Met rows stay the moments' business: this is a FINITE catch-up that
    // goes silent when the debt is zero, not the per-turn channel RFC-099 §5 retired.
    // ── d-the-fire-is-a-reminder (his ruling, 2026-12-30) — ONLY FIRST MEETINGS GET BODIES. ──────
    //
    // "When you get handed it, it feels like you gotta do something about it. If you just take a
    // look, then you just decide." Injected content reads as a task, whatever its size — a body
    // demands re-absorption, a label demands an answer — so a row the agent has ALREADY MET is
    // never enumerated again: no body, no label, no address. The met rows fold into one REMINDER
    // (composed below the first-meeting entries), and the agent looks and decides. The two keepers
    // are both FIRST meetings: the collection at worklist initialization ("of course"), and this
    // composer's never-delivered rows — including the acquaintance drain, which is the same first
    // meeting arriving in installments. This supersedes d-the-survey (labels were still a handing)
    // and the 12-26 fire design (bodies entire); the decision and its walk-back condition live in
    // the planning report "Procedures on the context layer".
    const unmet = set.concepts.filter((c) => !c.deliveries);
    const metRows = only === "unmet" ? [] : set.concepts.filter((c) => !!c.deliveries);
    const members = unmet;
    // WHICH MET ROWS HAVE DRIFTED — graded on the same gauge, and the grade decides SILENCE vs the
    // reminder, never a payload: fresh rows (pointer tier) earn nothing at all, drifted ones share
    // one reminder line below the first meetings.
    const drifted = metRows.filter((c) => {
      if (!knob) return true;
      const l = Array.isArray(c.deliveredAt) && c.deliveredAt.length ? c.deliveredAt[c.deliveredAt.length - 1] : null;
      const lastP = l && Number.isFinite(l.p) ? l.p : null;
      const w = Number.isFinite(c.weight) && c.weight > 0 ? c.weight : 1;
      return knob.earns(knob.staleness({ now: p, since: lastP, lambda, weight: w })) !== "pointer";
    });
    if (!members.length && !drifted.length) continue;

    const lines = only === "unmet"
      ? [
          `<relevant-concepts run="${set.run}" type="acquaintance" unmet="${members.length}">`,
          "First acquaintance — these holds were collected or taken up and their bodies have never been delivered: the moment that took them up ran out of budget, and no later moment fired. Handed over now, in installments; what does not fit returns next turn until every held row has been met once.",
        ]
      : [
          `<relevant-concepts run="${set.run}" relevant="${set.concepts.length}">`,
          ...(members.length
            ? ["These are the first meetings — concepts this run stands on whose bodies have never been in front of you. Dial any address verbatim for the full body; drop any the work does not need."]
            : []),
        ];
    // SPENT AGAINST THE BUDGET AS THE BODIES ARE BUILT, so the cut is made on what the entries
    // ACTUALLY cost rather than on a count standing in for their cost. A five-entry cap and a
    // character budget disagree by a factor of two over the measured spread (363 to 766), which is
    // exactly the case the old constant could not express.
    let spent = lines.reduce((n, l) => n + l.length + 1, 0);
    const rest = [];
    let full = false;
    // ── RFC-100 §4 · THE UNBRIBABLE SORT — LEAST RECENTLY DELIVERED, AND IT IS A CLOCK SORT ──────
    //
    // NOT A SORT ON S, and that is the single most confusable line in this slice: λ shapes the GAUGE
    // — what a row displays and how MUCH a moment sends — and never the ORDER. Order is read off the
    // ledger's clock, which cannot be shaped by any constant, which is exactly why the ramp cannot
    // storm. An implementation that sorts by S looks like it implements §4 and has broken it.
    //
    // NEVER-DELIVERED FIRST. A hold that has never had its body in front of the agent is the stalest
    // thing in the set by definition, and `lastDeliveredMs` is null for it — sorting nulls last is
    // the default a comparator gets wrong by accident, so it is stated.
    const queue = [...members].sort((a, b) => {
      const an = a.lastDeliveredMs === null || a.lastDeliveredMs === undefined;
      const bn = b.lastDeliveredMs === null || b.lastDeliveredMs === undefined;
      if (an !== bn) return an ? -1 : 1;
      if (an && bn) return (b.heldMs || 0) - (a.heldMs || 0); // both unmet: oldest acquaintance first
      return b.lastDeliveredMs - a.lastDeliveredMs; // longest since the last meeting first
    });
    for (const c of queue) {
      if (full) { rest.push(c); continue; }
      const age = heldAge(c.heldMs);
      // HOW MUCH THIS HOLD EARNS AT THIS MOMENT. `p_d` is the window position of the LAST delivery,
      // which is null wherever that door did not observe it — and the grader reads null as the full
      // payload rather than as a number, which is the whole reason slice 1 refused to write a zero.
      const lastP = (() => {
        const l = Array.isArray(c.deliveredAt) && c.deliveredAt.length ? c.deliveredAt[c.deliveredAt.length - 1] : null;
        return l && Number.isFinite(l.p) ? l.p : null;
      })();
      // A HOLD NEVER DELIVERED IS MAXIMALLY STALE, stated rather than computed: there is no absorption
      // point to measure from, and reading that absence as "unknown, so send everything" happens to
      // give the right answer here for the wrong reason — so it is said in the branch instead.
      // RFC-100 §3 — THE ROW'S OWN WEIGHT RIDES THE READING, never the exponent and never the sort.
      // A heavy hold reads more rotten at every position and reaches the re-absorb bar sooner, while
      // the curve's profile stays the one the dial sets for every row.
      const w = Number.isFinite(c.weight) && c.weight > 0 ? c.weight : 1;
      const S = !knob || !c.deliveries ? 1 : knob.staleness({ now: p, since: lastP, lambda, weight: w });
      // ── RFC-100 §5 · THE BIG CLOCK, WHICH A LIGHT TOUCH MAY NOT RESET ────────────────────────
      //
      // The small clock above runs from the LAST delivery and drives the graduated touches. The big
      // one runs from first acquaintance and is never reset by a touch — because a drip of
      // name-and-sentence top-ups must not forever defer the full re-read while the agent's
      // paraphrase of the whole thing rots underneath it. Only a RE-ABSORPTION resets it, which is
      // why `reabsorb` is its own moment in the ledger's enum rather than a flag on a boundary entry.
      //
      // ITS ORIGIN IS THE FIRST LEDGER ENTRY'S POSITION, NOT `heldAt`. The design says "computed from
      // the initial heldAt" and the record cannot answer that: `heldAt` is a clock reading and the
      // gauge needs a window POSITION, which nothing captures at hold time. Adding a `heldP` field
      // would mean naming it in both of `save`'s carry list and `all`'s row shape — the trap that
      // silently ate a field of mine at slice 1 — to record something the two doors that call `hold`
      // genuinely do not observe. So the big clock starts at the FIRST MEETING, and that is defensible
      // on its own terms rather than as a workaround: nothing can rot before it has been read, and
      // since collection now delivers, the first meeting IS the acquaintance for every collected hold.
      // A concept taken up by hand starts its big clock at the first moment its body was in front of
      // the agent, which is the thing the clock is actually about.
      const origin = (() => {
        const log = Array.isArray(c.deliveredAt) ? c.deliveredAt : [];
        for (let i = log.length - 1; i >= 0; i -= 1) if (log[i].moment === "reabsorb") return log[i];
        return log[0] || null;
      })();
      const big = !knob || !origin ? null : knob.staleness({ now: p, since: Number.isFinite(origin.p) ? origin.p : null, lambda, weight: w });
      // PAST THE BAR THE MOMENT STOPS TOPPING UP. The bar selects a PAYLOAD, never a moment — nothing
      // new fires, this is the same delivery deciding to hand over the whole thing instead of a drip.
      const reabsorbing = big !== null && big >= bar;
      const tier = reabsorbing ? "reabsorb" : knob ? knob.earns(S) : "clip";
      // ── RFC-100 §2 · A PINNED PASSAGE RIDES THE SAME RAMP WITH ITS OWN PAYLOADS ───────────────
      //
      // Same ledger, same gauge, same two clocks — only what each tier HANDS OVER differs, because a
      // passage's "name" is its heading and its "whole" is the prose. Branched before the concept
      // lookup, which would otherwise answer "no concept at that address" and render the row as a
      // vanished concept — the loudest possible wrong answer about a passage that is perfectly fine.
      if (c.chunk) {
        const chunked = chunkEntry(c, { tier, gauge: `S ${S === null ? "?" : S.toFixed(2)}${w !== 1 ? ` ×${w} weight` : ""}`, big, bar, age });
        const entry = chunked.lines;
        const cost = entry.reduce((n, l) => n + l.length + 1, 0);
        // THE PROGRESS GUARANTEE (2026-12-29). In the acquaintance drain the budget is a TARGET,
        // not a wall the first row can die against: a body costlier than what the preamble left
        // would deliver zero every round, and one round per turn means that row is never met —
        // the starvation this mode exists to end, reborn at the budget's own edge.
        if (budget !== null && spent + cost > budget && !(only === "unmet" && delivered && !delivered.length)) { full = true; rest.push(c); continue; }
        spent += cost;
        lines.push(...entry);
        if (delivered)
          delivered.push({
            chunk: c.chunk, run: set.run, by: by === undefined ? undefined : by || null,
            // THE RE-ABSORPTION NAMES ITSELF — §5's moment, written where it is EARNED rather than
            // stamped by whichever door composed the block. Only when the passage was actually handed
            // over entire: a downgrade to its heading, or a heading that answers to nothing, is not one.
            ...(chunked.rendered === "reabsorb" ? { moment: "reabsorb" } : {}),
          });
        continue;
      }
      let hit = null;
      try { hit = concepts.lookup({ id: c.id, scope: c.scope }); } catch { hit = null; }
      const entry = [];
      // WHAT THIS ROW ACTUALLY GOT, as opposed to what the gauge graded it. The ledger records the
      // RENDER and not the grade (§5), so a concept that stopped resolving is handed an absence line
      // and was not re-absorbed however high its big clock read.
      let rendered = tier;
      if (!hit || !hit.found || !hit.concept) {
        rendered = "gone";
        // ABSENCE STATED, NEVER A STALE COPY SHOWN. A relevant concept that stopped resolving says
        // so; rendering the words that stood at heldAt is the one thing this block may not do.
        entry.push(`- ${c.address} — NO LONGER IN THE STORE. It was held${age ? ` ${age} ago` : ""} and nothing answers to that address now.`);
      } else {
        const rec = hit.concept;
        const body = clipTo(rec.body, HELD_BODY);
        const why = clipTo(rec.why, HELD_WHY);
        // WHAT NAMED IT RIDES THE ENTRY (RFC-099 §4) — the material the work declared and the one
        // the agent took up by hand are different facts, and the drop is only decidable against it.
        const named = c.via && c.via.length ? ` [from ${c.via.join(", ")}${age ? `, ${age}` : ""}]` : age ? ` [taken up ${age}]` : "";
        // ── RFC-100 §4 · WHAT THE GAUGE DECIDES: HOW MUCH, NEVER WHO AND NEVER WHETHER ────────────
        //
        // Three payloads, graded by S, and NO TIER IS A GATE — the pointer still prints the ADDRESS,
        // so the one thing retrieval cannot recover (knowing you hold something at all) is never
        // what a grade costs. The design's words: a hold near S=0 earns nothing, mid earns name and
        // sentence, high earns the clip.
        //
        // THE READING IS PRINTED BESIDE THE ROW, because a payload that silently shrank is
        // indistinguishable from a concept whose body got shorter — and the agent is the party who
        // can say the grading got it wrong. `?` where the absorption point was never observed, which
        // is also the case that earns the full clip.
        // THE WEIGHT IS PRINTED WHERE IT IS NOT 1, because a row that ripened earlier than its peers
        // is otherwise indistinguishable from a gauge that is wrong — and the agent is the party who
        // can say the planning author over-weighted it.
        const gauge = `S ${S === null ? "?" : S.toFixed(2)}${w !== 1 ? ` ×${w} weight` : ""}`;
        if (tier === "reabsorb") {
          // ── RFC-100 §5 · THE THING WHOLE ─────────────────────────────────────────────────────
          //
          // Past the bar the agent does not get another top-up, it gets the subject back entire: the
          // body UNCLIPPED, and — for a concept that came from a document — every other concept that
          // document declares, which IS its stanza. The stanza is reachable synchronously because the
          // concepts in it are in the store; reading the file would put a parse on the hot path, and
          // the stanza's concepts are the stanza's content.
          //
          // AND FOR A SKILL, THE POINTER THAT SAYS RE-READ IT. A procedure's authority is the file,
          // not a record of it, so handing back a concept body would be handing back the paraphrase
          // this payload exists to replace. The instruction is to go and read the thing.
          const whole = String(rec.body || "").replace(/\s+/g, " ").trim();
          entry.push(`- ${c.address} — RE-ABSORB. You have been topped up on this since ${heldAge(c.heldMs) || "it was taken up"} ago without reading it whole; here it is entire. ${whole}${rec.why ? ` Why: ${String(rec.why).replace(/\s+/g, " ").trim()}` : ""} [${gauge}, big clock ${big.toFixed(2)} past the ${bar} bar]`);
          for (const a of c.as || []) entry.push(`  as=${a.relationship} (${a.via})`);
          const leads = [].concat(rec.docs || []).filter(Boolean);
          if (leads.length) entry.push(`  docs=${leads.join(" ")}`);
          const proc = (c.via || []).filter((v) => /^(skill|job):/.test(String(v)));
          if (proc.length) entry.push(`  RE-READ ${proc.join(", ")} off disk — a procedure's authority is its file, and what you are holding is a paraphrase of it.`);
          { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
          const home = String(rec.home || "");
          if (home) {
            // THE STANZA ENTIRE, which is every concept sharing this document's home. Named rather
            // than rendered when there are others: the budget is still the budget, and a re-absorption
            // that blew it would push the holds it was rescuing into the overflow.
            let siblings = [];
            try { siblings = concepts.read().filter((r) => r && String(r.home || "") === home && r.id !== rec.id); } catch { siblings = []; }
            entry.push(
              siblings.length
                ? `  Its stanza is ${home} — the rest of it: ${siblings.map((r) => concepts.addressOf({ id: r.id, scope: r.scope })).join(" ")}. Dial any of them, or re-read the document's foot whole.`
                : `  Its stanza is ${home}, and it is the only concept in it.`
            );
          }
        } else if (tier === "pointer") {
          // THE FRESHEST ROWS COST A LINE EACH AND SAY WHY. They were in front of the agent recently;
          // re-sending the body is the cost this whole gauge exists to avoid paying twice.
          entry.push(`- ${c.address} — ${rec.label || c.id} [${gauge}, delivered ${heldAge(c.lastDeliveredMs) || "just now"} ago${c.via && c.via.length ? `, from ${c.via.join(", ")}` : ""}] — recently in front of you, so the body is not repeated; dial the address for it.`);
          { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
        } else if (tier === "sentence") {
          entry.push(`- ${c.address} — ${rec.label || c.id}${why ? `. Why: ${why}` : ""}${named.replace("]", `, ${gauge}]`)}`);
          for (const a of c.as || []) entry.push(`  as=${clipTo(a.relationship, HELD_RELATIONSHIP)} (${a.via})`);
          { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
        } else {
          entry.push(`- ${c.address} — ${body}${why ? ` Why: ${why}` : ""}${named.replace("]", `, ${gauge}]`) || ` [${gauge}]`}`);
          // AND WHY THE WORK REACHED FOR IT, in the author's own words, after `Why:` rather than
          // inside it — the concept's `why` says what the concept is for, this says what it is doing
          // in THIS run. One line per naming, because two documents may have named it for two reasons
          // and collapsing them would silently keep whichever was collected first.
          for (const a of c.as || []) entry.push(`  as=${clipTo(a.relationship, HELD_RELATIONSHIP)} (${a.via})`);
          const leads = [].concat(rec.docs || []).filter(Boolean);
          if (leads.length) entry.push(`  docs=${leads.slice(0, 2).join(" ")}${leads.length > 2 ? ` (+${leads.length - 2} more on the concept)` : ""}`);
          { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
        }
      }
      const cost = entry.reduce((n, l) => n + l.length + 1, 0);
      // THE PROGRESS GUARANTEE — same clause as the chunk branch above, same reason.
      if (budget !== null && spent + cost > budget && !(only === "unmet" && delivered && !delivered.length)) { full = true; rest.push(c); continue; }
      spent += cost;
      lines.push(...entry);
      // DELIVERED — the body is in the block. Recorded even when the concept no longer resolves and
      // the entry says so: the agent was handed something about this hold at this moment, and that
      // IS the meeting. Pretending otherwise would leave a vanished concept looking never-delivered
      // and therefore permanently top of the re-injection sort, which is the opposite of useful.
      if (delivered)
        delivered.push({
          id: c.id, scope: c.scope, run: set.run, by: by === undefined ? undefined : by || null,
          // RFC-100 §5 — THE RE-ABSORPTION NAMES ITS OWN MOMENT. Past the bar this composition handed
          // the subject back ENTIRE, which is the one act that moves the big clock's origin; stamping
          // it with the composing door's name instead is why the origin never moved and a hold past
          // the bar re-delivered whole at every moment forever. Written only where it was EARNED —
          // a concept that no longer resolves got an absence line, not the thing whole.
          ...(rendered === "reabsorb" ? { moment: "reabsorb" } : {}),
        });
    }
    if (rest.length) {
      // THE OVERFLOW PROMISES DIALABILITY, SO IT HAS TO KEEP IT. Found by writing the proof: a held
      // concept removed from the store had its address printed here unmarked, which is the same
      // "stale copy" failure the shown entries are careful about, one line down and quieter — the
      // entries say NO LONGER IN THE STORE, and the overflow was offering a dead address as a lead.
      // Resolving each costs one in-memory registry read.
      const marked = rest.map((c) => {
        let hit = null;
        try { hit = concepts.lookup({ id: c.id, scope: c.scope }); } catch { hit = null; }
        return hit && hit.found ? c.address : `${c.address} (gone from the store)`;
      });
      // AND THE BUDGET SAYS SO IN WORDS. §5's third claim: a budget must never cost an agent the
      // knowledge that something exists, so the line that drops bodies says a budget dropped them.
      lines.push(
        `- …and ${rest.length} more standing under this run${budget === null ? "" : `, whose bodies did not fit this moment's ${budget}-character budget`} — shown by address so they stay dialable: ${marked.join(" ")}`
      );
    }
    // ── THE REMINDER (d-the-fire-is-a-reminder, 2026-12-30) — what an already-met, drifted hold
    // earns: one shared line, NO bodies, NO labels, NO addresses. "When you get handed it, it feels
    // like you gotta do something about it. If you just take a look, then you just decide." The
    // reminder counts as the meeting (recorded below) — the replant now marks REMINDED rather than
    // content-in-front, which is the decision's recorded trade; without the record it would
    // recompose at every moment forever.
    if (drifted.length) {
      lines.push(conceptReminder(drifted.length));
      if (delivered)
        for (const c of drifted)
          delivered.push(
            c.chunk
              ? { chunk: c.chunk, run: set.run, by: by === undefined ? undefined : by || null }
              : { id: c.id, scope: c.scope, run: set.run, by: by === undefined ? undefined : by || null }
          );
    }
    lines.push("</relevant-concepts>");
    out.push(lines.join("\n"));
  }
  return out.join("\n");
}

/**
 * d-the-fire-is-a-reminder (his ruling, 2026-12-30, planning report "Procedures on the context
 * layer") — the ONE payload a stale already-met hold earns, shared by the moment composer and the
 * fire. Four parts and no content: look, how to dial, the memory pointer, the curation invitation.
 * Deliberately no addresses and no labels — anything handed reads as a task; the look and the
 * deciding are the agent's.
 */
function conceptReminder(n, { fired = false } = {}) {
  return [
    `- REMINDER — ${n} concept${n === 1 ? "" : "s"} you have already met ${fired ? "fired: each has drifted a whole Δ" : "may have drifted"} since you last absorbed ${n === 1 ? "it" : "them"}. Nothing is re-handed, deliberately: take a look and decide.`,
    `  concepts({held:true}) lists what you are standing on; dial any address verbatim — concepts({ref:"concept:<scope>:<id>"}) or context("corpus:<name>:<source>#<heading>") — and the edges fan out from whatever answers. Memories may be filed under what you hold, each one a dial away.`,
    `  And it is the moment to CURATE: link a memory you have made (remember, with relations), coin a concept the work surfaced, drop what has gone dead.`,
  ].join("\n");
}

/**
 * RFC-100 §2 — WHAT A PINNED PASSAGE HANDS OVER AT EACH TIER.
 *
 * The heading is the light touch, the clip is mid, and the PASSAGE ENTIRE is the re-absorption — his
 * landing that a foot should point at the actual doctrine and not only at the definition, because the
 * rule broken at 3am is prose.
 *
 * THE PROSE IS READ HERE AND NOT STORED, the same discipline §7 keeps for a chunk's position: the
 * document is the copy, and a passage cached on a hold row would be a second copy drifting against a
 * file somebody edits. The read is one file per rendered row, which is why only the two paying tiers
 * do it — the heading is already in the address.
 *
 * A JUST-READ PASSAGE GETS THE HEADING WHATEVER THE GAUGE SAYS at its first delivery, because the
 * agent has this minute read the document it is in. That is the same asymmetry §2 applies to a
 * declared concept, one rung down.
 */
// RFC-100 §5 — IT RETURNS WHAT IT RENDERED, NOT ONLY THE LINES. The ledger records what was actually
// handed over (the rule stated at the `delivered` push below), and this function can DOWNGRADE: a
// just-read passage drops to its heading, and one whose prose has gone answers with the absence. A
// caller that stamped the incoming `tier` would record a re-absorption for a row that was handed a
// sentence saying the passage no longer exists.
function chunkEntry(c, { tier, gauge, big, bar, age }) {
  const addr = String(c.chunk);
  const heading = addr.split("#").slice(1).join("#");
  const source = (addr.split("#")[0] || "").split(":").slice(2).join(":");
  const named = c.via && c.via.length ? `from ${c.via.join(", ")}${age ? `, ${age}` : ""}` : age ? `pinned ${age}` : "";
  const sentence = (c.as || []).map((a) => a.relationship).filter(Boolean)[0] || "";
  const justRead = c.justRead === true && !c.deliveries;
  const effective = justRead ? "pointer" : tier;
  const head = `- ${addr} — a PASSAGE: “${heading}” in ${source}`;
  if (effective === "pointer")
    return { rendered: "pointer", lines: [
      `${head} [${gauge}${named ? `, ${named}` : ""}]${justRead ? " — you have just read the document it is in, so only its heading is handed back." : " — recently in front of you; dial the address for the prose."}`,
      ...(sentence ? [`  as=${clipTo(sentence, HELD_RELATIONSHIP)}`] : []),
    ] };
  let prose = "";
  try { prose = String((require("./context.cjs").sectionOf(addr) || {}).body || "").replace(/\s+/g, " ").trim(); } catch { prose = ""; }
  if (!prose)
    // THE PASSAGE IS GONE AND THE ROW SAYS SO, never a silently thinner payload: a heading renamed or
    // re-cut away is the author's to fix, and a row that quietly degraded to its heading would read
    // as the gauge working.
    return { rendered: "gone", lines: [`${head} — NO LONGER IN THE DOCUMENT. It was pinned${age ? ` ${age} ago` : ""} and that heading answers to nothing now; the foot that names it needs fixing. [${gauge}]`] };
  if (effective === "reabsorb")
    return { rendered: "reabsorb", lines: [
      `${head} — RE-ABSORB, so here is the passage entire. ${prose} [${gauge}, big clock ${big === null ? "?" : big.toFixed(2)} past the ${bar} bar]`,
      ...(sentence ? [`  as=${sentence}`] : []),
    ] };
  return { rendered: effective, lines: [
    `${head} — ${clipTo(prose, HELD_BODY)} [${gauge}${named ? `, ${named}` : ""}]`,
    ...(sentence ? [`  as=${clipTo(sentence, HELD_RELATIONSHIP)}`] : []),
  ] };
}

/**
 * THE FIRE'S BLOCK (his design, 2026-12-26) — the turn-end carrier's payload: every latched row,
 * handed back ENTIRE. A fire is past staleness arguing by definition — the row drifted a whole Δ —
 * so there is no tier to grade: a chunk gets its passage whole (chunkEntry's re-absorb arm), a
 * concept its body whole with its sentences and the memories filed under it (his mid-run reminders:
 * "even in the middle of your run, you would be reminded to check the test"). The caller records
 * the delivery positioned with moment "fire" — the replant — and consumes the latch; this function
 * only composes.
 */
function firedBlock({ rows, store } = {}) {
  // d-the-fire-is-a-reminder (2026-12-30) SUPERSEDES the 12-26 entire-body design this function
  // used to implement: "when you get handed it, it feels like you gotta do something about it. If
  // you just take a look, then you just decide." The fire now composes the same four-part reminder
  // the moment composer uses — no bodies, no labels, no addresses — and the caller's mechanics are
  // unchanged: the latch is consumed and the delivery recorded with moment "fire", so the replant
  // (now marking REMINDED) still stops the row firing forever. `store` stays in the signature for
  // the callers that pass it; nothing here reads it any more.
  void store;
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  if (!list.length) return "";
  const runs = [...new Set(list.map((c) => c && c.run).filter(Boolean))];
  return [
    `<relevant-concepts type="fire" fired="${list.length}">`,
    conceptReminder(list.length, { fired: true }),
    ...(runs.length ? [`  (standing under: ${runs.join(", ")})`] : []),
    "</relevant-concepts>",
  ].join("\n");
}

/**
 * RFC-100 §4 — THE ZEROTH ROW: A SOURCED RUN STANDING ON NOTHING IS TOLD SO.
 *
 * NO SECOND WATCHER, which is the design's own constraint and the reason this lives inside the same
 * composer rather than beside it: a run with zero holds reads S=1 from birth, so it is simply the
 * stalest possible row and the moments that already fire deliver it. Nothing new observes anything.
 *
 * AND IT IS GUIDANCE, NOT A COMPLAINT. The agent is told what to DO — attach the document the work
 * is about, declare `relevant`, build the context — because "you are standing on nothing" with no
 * move attached is a status line, and a status line at a decision point is noise that teaches an
 * agent to skip the block.
 *
 * WHICH EMPTY IT IS, AS FAR AS A SYNCHRONOUS READ CAN SAY — and the limit is stated rather than
 * papered over. The collection layer's five readings (declares-nothing, points-elsewhere,
 * stanza-refused, declared-not-registered, unreadable — G-139) require PARSING the attached
 * documents, and `readingsFor` is async for that reason while this composer is on the hot path:
 * `current()` composes every user turn and must never wait on remark. So the two empties this can
 * tell apart are the two that matter most and cost nothing — NOTHING ATTACHED (by far the common
 * one, and the one with an obvious move) and ATTACHED BUT STANDING ON NOTHING, where the documents
 * are named and the door that explains why is named with them. An agent that wants the five
 * readings is one call from them; an agent that never learns it is standing on nothing is not.
 */
function standingOnNothing(run) {
  const source = String((run && run.source) || "");
  if (!source) return "";
  const attached = (Array.isArray(run && run.attachments) ? run.attachments : []).filter(Boolean);
  // A REPORT IS NOT MATERIAL A RUN STANDS ON — it is how a run accounts for itself at the close, and
  // the commonest attachment there is. Counting one would turn "I filed my account" into "I have
  // attached my material", which is the louder half of the same wrong answer `attach` already filters.
  const standsOn = attached.filter((a) => ["arc", "rfc", "gap", "document"].includes(String(a.kind || "")));
  const lines = [
    `<relevant-concepts run="${source}" relevant="0">`,
    `This run is standing on NOTHING — no concepts collected, none taken up. That is the stalest a run can read, so you are being told at every moment until it changes.`,
  ];
  if (!standsOn.length) {
    lines.push(
      attached.length
        ? `Nothing it carries is material: ${attached.map((a) => `${a.kind} ${a.ref}`).join(", ")} — a report, a branch or a card is what a run PRODUCED, never what it stands on.`
        : `No document is attached to it at all, which is the whole of the reason.`
    );
    lines.push(
      `The move: \`attach({kind, ref})\` the arc, RFC or gap this work is ABOUT — attaching is what collects, so the vocabulary arrives with it. A concept you coined mid-work is \`concepts({hold})\`, and \`relevant\` on the next \`set\` records the addresses you named yourself.`
    );
  } else {
    // ATTACHED AND STILL EMPTY IS THE HARDER EMPTY, and the honest answer names the documents and the
    // door rather than guessing which of the five readings applies without reading them.
    lines.push(
      `It carries ${standsOn.map((a) => `${a.kind} ${a.ref}`).join(", ")} and collected nothing from them. That is a fact about those documents — they declare no concepts, point only at addresses that do not resolve, carry a refused stanza, or declare a stanza nobody has indexed. \`concepts({held:true})\` names which of those it was, per document, without writing anything.`
    );
  }
  lines.push("</relevant-concepts>");
  return lines.join("\n");
}

/**
 * RFC-100 §2 — WHAT A COLLECTION HANDS THE AGENT, in the same turn the attach or the run birth
 * happened. The dead zone this closes is the stretch between attaching a document and the first
 * compaction boundary, which is the hottest part of a run and was the one part delivering nothing.
 *
 * ASYMMETRIC BY WHAT THE CONVERSATION HAS ALREADY SEEN, and that is the whole of §2 rather than a
 * refinement of it: a concept the document POINTS AT (`<uses ref=>`) has never had its body in front
 * of the agent, so it arrives as its clipped block; one the document DECLARES arrives by name and
 * the author's sentence, because reading the document that defines it is how the agent got here.
 * Re-sending a body somebody just read is the cost this moment exists not to pay.
 *
 * THE DISTINCTION IS READ, NEVER INFERRED. `collectFor` records `how` on every row for exactly this
 * reader, and the obvious inference is wrong: a reference whose author wrote no `relationship=`
 * arrives with a null sentence, indistinguishable from a declared concept, so keying the asymmetry
 * off the sentence would misreport the one case G-139 was filed to name.
 *
 * AND THE DECLARED/POINTED-AT WORDING LIVES HERE NOW, once. `712f20b` fixed that sentence in the
 * attach reply — it called a document's references a declaration — and this block says the same
 * thing per row AND in its head, so the reply hands the counting to this function instead of
 * keeping a second copy of a sentence that was already wrong once.
 *
 * IT REPORTS WHAT IT DELIVERED AND WRITES NOTHING — `delivered` is the caller's out-array, the same
 * seam `conceptNotes` uses, and the caller records the meeting with `moment: "collection"`. A
 * composer that wrote to the store would put a side effect inside the one function two doors share.
 */
function collectionBlock({ relevant, store, run = "", by, budget = COLLECTION_BUDGET, delivered = null } = {}) {
  if (!relevant || !relevant.ok) return "";
  const concepts = store || require("./concepts.cjs");
  const pairs = []
    .concat((relevant.collected || []).filter(Boolean).map((c) => ({ ...c, met: false })))
    // A SECOND MEETING IS STILL A MEETING (§1): "attaching a document twice is two meetings with one
    // concept, and the age of the first is part of the story." So a re-collected hold is rendered
    // exactly like a fresh one of its kind and its ledger grows by one — the asymmetry is about what
    // the DOCUMENT is, never about how long the hold has stood. This is the write path
    // `c-a-second-meeting-never-erases-the-first` actually turns on, and it is why `collectFor`'s
    // `already` had to stop being a bare address: a string names no row for the ledger to find.
    .concat((relevant.already || []).filter((c) => c && c.id && c.scope).map((c) => ({ ...c, met: true })));
  if (!pairs.length) return "";

  // ── ONE CONCEPT IS ONE ROW, WHATEVER IT WAS REACHED BY — RFC-102 §D ────────────────────────────
  //
  // The collection resolves one entry PER (concept, via) pair, which is right: the via and the
  // sentence written at it are per-reference facts and the agent needs both. What is wrong is
  // handing the pairs to the reader as rows.
  //
  // MEASURED 2026-12-27 on one `skill:rfc-execution` run after its procedure gained a foot: the
  // document points at `rfc`, `run` and `press`, the skill points at the same three, and this block
  // announced TWELVE concepts. The holds file held NINE rows, none duplicated by concept and run —
  // each of those three one row carrying two `as` entries. So the STORE's keying was already right
  // on this axis and needed no change; the thing that miscounted was the block the agent reads. (I
  // wrote the opposite diagnosis into the design first and the holds file refuted it.)
  //
  // AND THE OVERFLOW LINE WAS THE SAME DEFECT IN ITS OTHER HALF: a concept shown from via A while
  // its via-B twin sat in `rest` got listed twice — once in the body, once under "…and 4 more",
  // where the 4 was really 2. Folding here fixes both at once, because a row can no longer be
  // simultaneously rendered and overflowed.
  //
  // ONE ROW NAMES EVERY ROUTE. That is the whole reason the fold does not lose anything, and it is
  // the same bargain §F makes on the window's own rows: a concept reached two ways is one row
  // naming both, so the fold stops the double delivery and nothing stops being answerable.
  const byAddress = new Map();
  for (const c of pairs) {
    const key = c.address || `${c.scope}:${c.id}`;
    const seen = byAddress.get(key);
    const route = { via: c.via || null, relationship: c.relationship || null };
    if (!seen) {
      byAddress.set(key, { ...c, routes: [route] });
      continue;
    }
    seen.routes.push(route);
    // A SECOND MEETING ANYWHERE IS A SECOND MEETING — if either pair had met this concept before,
    // the folded row says so, because "you are being re-handed this" is true of the concept.
    seen.met = seen.met || c.met;
    // THE BODY WINS OVER THE WITHHOLDING. `declared` withholds the body on the grounds that the
    // agent has just read the document defining it; `referenced` ships it. Reached both ways, the
    // document just read is only ONE of the routes, so the grounds for withholding do not hold and
    // the body goes in. The reverse would silently drop a body the reader was owed.
    if (seen.how === "declared" && c.how === "referenced") {
      seen.how = "referenced";
      seen.via = c.via;
      seen.relationship = c.relationship;
    }
    seen.justRead = seen.justRead || c.justRead;
    const w = Number(c.weight);
    if (Number.isFinite(w) && w > 0 && !(Number(seen.weight) >= w)) seen.weight = w;
  }
  const rows = [...byAddress.values()];

  const howMany = (h) => rows.filter((c) => c.how === h).length;
  const dec = howMany("declared");
  const ref = howMany("referenced");
  // A PASSAGE IS COUNTED AS A PASSAGE (RFC-100 §2). Folding it into "points at" would be the same
  // flattening `712f20b` fixed one rung up — a reader told a document points at five concepts when
  // two of them are prose cannot tell what it is now standing on.
  const pas = howMany("passage");
  const named = [
    dec ? `declares ${dec}` : "",
    ref ? `points at ${ref} concept${ref === 1 ? "" : "s"}` : "",
    pas ? `pins ${pas} passage${pas === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" and ") || "names none of them";

  const lines = [
    `<relevant-concepts type="collection"${run ? ` run="${run}"` : ""} collected="${rows.length}">`,
    // AN INSTRUCTION, NOT A LIST — §2's one wording requirement, and the reason is that the old
    // reply was a sentence of addresses an agent could read as an acknowledgement. It opens with
    // what to DO with what the run now stands on, because that is the only thing the agent has to
    // decide at this moment.
    `You have just stood this run on ${rows.length} concept${rows.length === 1 ? "" : "s"} — the document ${named}. READ what follows, explore any that bear on the work, and DROP the ones it does not need: the dropping is the judgment here, not the picking. Only what this conversation has not already seen is spelled out — a concept the document POINTS AT arrives with its body, one it DECLARES arrives by name, because you have just read the document that defines it. Every address is dialable verbatim for the full body.`,
  ];
  let spent = lines.reduce((n, l) => n + l.length + 1, 0);
  const rest = [];
  let full = false;
  for (const c of rows) {
    if (full) { rest.push(c); continue; }
    let hit = null;
    try { hit = concepts.lookup({ id: c.id, scope: c.scope }); } catch { hit = null; }
    const rec = hit && hit.found ? hit.concept : null;
    // A SECOND MEETING SAYS SO. Without it a repeat attach renders identically to a first one and the
    // agent cannot tell "you are being re-handed this" from "this is new", which is the one thing the
    // ledger exists to keep honest.
    const again = c.met ? ", met again" : "";
    // EVERY ROUTE NAMED, not just the first one folded. The bracket is what tells a reader whether a
    // concept came from the procedure or from the document, and a concept that came from both is
    // exactly the case where naming one of them is worse than naming none.
    const routes = Array.isArray(c.routes) && c.routes.length ? c.routes : [{ via: c.via || null, relationship: c.relationship || null }];
    const viaList = [...new Set(routes.map((r) => r.via).filter(Boolean))].join(" and ") || "an unnamed route";
    // ONE `as=` PER ROUTE THAT WROTE ONE. Two routes legitimately say two different things about one
    // concept — that is why the store keeps them per-via — so collapsing them into one sentence
    // would drop a claim somebody made, and printing the same sentence twice would read as emphasis.
    const asLines = () => {
      const said = [];
      for (const r of routes) {
        if (!r.relationship) continue;
        const line = `  as=${clipTo(r.relationship, HELD_RELATIONSHIP)}${r.via ? ` (${r.via})` : ""}`;
        if (!said.includes(line)) said.push(line);
      }
      return said;
    };
    const entry = [];
    if (!rec) {
      // ABSENCE STATED, NEVER A STALE COPY — the same rule the standing block keeps. The collection
      // itself resolved this address, so a miss here means the concept went between the collect and
      // the render; saying so beats rendering words nothing answers to.
      entry.push(`- ${c.address} — NO LONGER IN THE STORE. ${viaList} names that address and nothing answers to it now.`);
    } else if (c.how === "passage") {
      // ── RFC-100 §2's TWO NEW ROWS · A PINNED PASSAGE AT COLLECTION ─────────────────────────────
      //
      // The asymmetry is the same one the concept rows keep, one rung down: prose from ELSEWHERE
      // arrives as its clip, and a passage of the document the agent has just read arrives as its
      // HEADING ONLY. `justRead` is decided by the collection, not here, because only the collection
      // knows which document was being attached when the row was taken.
      const heading = String(c.address).split("#").slice(1).join("#");
      const src = (String(c.address).split("#")[0] || "").split(":").slice(2).join(":");
      if (c.justRead) {
        entry.push(`- ${c.address} — a PASSAGE: “${heading}”, in ${src}, which you have just read. Its heading only; dial the address for the prose. [pinned by ${viaList}${again}]`);
      } else {
        let prose = "";
        try { prose = String((require("./context.cjs").sectionOf(c.address) || {}).body || "").replace(/\s+/g, " ").trim(); } catch { prose = ""; }
        entry.push(
          prose
            ? `- ${c.address} — a PASSAGE: “${heading}” in ${src}. ${clipTo(prose, HELD_BODY)} [pinned by ${viaList}${again}]`
            : `- ${c.address} — a PASSAGE the foot pins and the document no longer has: nothing answers to “${heading}” in ${src}. The foot needs fixing. [pinned by ${viaList}${again}]`
        );
      }
      entry.push(...asLines());
    } else if (c.how === "referenced") {
      const body = clipTo(rec.body, HELD_BODY);
      const why = clipTo(rec.why, HELD_WHY);
      entry.push(`- ${c.address} — ${body}${why ? ` Why: ${why}` : ""} [pointed at by ${viaList}${again}]`);
      // THE AUTHOR'S SENTENCE, after the body rather than instead of it: the body says what the
      // concept is, this says what it is doing in THIS work, and a reference is precisely the case
      // where somebody wrote that down.
      entry.push(...asLines());
      const leads = [].concat(rec.docs || []).filter(Boolean);
      if (leads.length) entry.push(`  docs=${leads.slice(0, 2).join(" ")}${leads.length > 2 ? ` (+${leads.length - 2} more on the concept)` : ""}`);
      // RFC-100 §8 — AND AT COLLECTION TOO, which is the moment §8's own sentence names: "post-
      // compaction the collection hands back the concepts and the dated records are one dial away".
      // A pointer line here costs against this moment's budget like any other line, so an overflow
      // is NAMED rather than silent — the same bargain every row in this block makes.
      { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
    } else {
      // DECLARED — THE NAME AND THE AUTHOR'S SENTENCE, AND THE BODY WITHHELD ON PURPOSE. The sentence
      // is the `relationship=` where one exists (a document can both declare a concept and point at
      // it, and `collectFor` merges those into one row) and the concept's own `why` otherwise, which
      // is the nearest thing to the author's sentence a declaration carries. The body is NOT clipped
      // in here: it is in the document the agent has just read, and the address re-dials it whole.
      // ONE SENTENCE INLINE, THE REST AS THEIR OWN LINES — RFC-102 §D's other half. A declared
      // concept whose row folded two routes has two authors' sentences, and printing the first and
      // dropping the second would lose a claim somebody made while the row claimed to name both
      // routes. The inline one is kept because a declared row has no body under it to separate the
      // sentence from, and `rec.why` stands in only when no route wrote anything at all.
      const written = routes.map((r) => r.relationship).filter(Boolean);
      const said = clipTo(written[0] || rec.why, HELD_WHY);
      entry.push(
        `- ${c.address} — ${rec.label || c.id}${said ? `. ${said}` : ""} [declared by ${viaList}${again}] — its body is in that document, which you have just read; dial the address for it verbatim.`
      );
      if (written.length > 1) entry.push(...asLines().filter((l) => !l.includes(clipTo(written[0], HELD_RELATIONSHIP))));
      // AND THE MEMORIES EVEN HERE, where the BODY is deliberately withheld — because the reason for
      // withholding it does not reach them. The body is in the document the agent has just read; a
      // dated record filed under the concept is precisely what the document does NOT contain.
      { const ml = memoryLine(concepts, rec); if (ml) entry.push(ml); }
    }
    const cost = entry.reduce((n, l) => n + l.length + 1, 0);
    if (budget !== null && spent + cost > budget) { full = true; rest.push(c); continue; }
    spent += cost;
    lines.push(...entry);
    // DELIVERED — and the same rule as every other moment: the ledger records what was RENDERED, so
    // an overflowed row below is named and NOT recorded. The gauge asks whether the content was in
    // front of the agent; an address is not content.
    if (delivered) delivered.push({ id: c.id, scope: c.scope, run, by: by === undefined ? undefined : by || null });
  }
  if (rest.length) {
    // OVERFLOW NAMED, which is this slice's second claim and the reason it is a claim at all: a
    // budget must never cost an agent the knowledge that something exists. Addresses, because a
    // count renders a decision as a number and an id stays dialable for twenty characters.
    lines.push(
      `- …and ${rest.length} more now standing under this run, whose bodies did not fit this moment's ${budget}-character budget — shown by address so they stay dialable: ${rest.map((c) => c.address).join(" ")}`
    );
  }
  lines.push("</relevant-concepts>");
  return lines.join("\n");
}

function current(sessionKey, { session, deps } = {}) {
  const d = {
    openRunsFor: (deps && deps.openRunsFor) || worklist.openRunsFor,
    configFor: (deps && deps.configFor) || configFor,
    remindConfigFor: (deps && deps.remindConfigFor) || ((src, agent) => runConfig.configFor(src, { agent })),
    fetch: (deps && deps.fetch) || fetchDomainContext,
  };
  const entry = _cache.get(sessionKey) || { at: 0, block: "", refreshing: false };

  if (Date.now() - entry.at > TTL_MS && !entry.refreshing) {
    entry.refreshing = true;
    _cache.set(sessionKey, entry);
    (async () => {
      let block = "";
      try {
        // Only a run that DECLARED it carries it — the skill/job is the unit of control.
        const runs = d.openRunsFor(session || sessionKey) || [];
        const agent = require("./worklist.cjs").placeOf(session || sessionKey);
        let types = null;
        for (const r of runs) {
          types = d.configFor(r.source, agent);
          if (types) break;
        }
        if (types) {
          // The mode is ON the moment a run declares it. A fetch failure (engine down, off-page)
          // costs the PAGE DATA, not the mode signal — renderBlock still announces the mode so the
          // agent never reads a quiet engine as "mode off". Only no declaring run leaves block "".
          let ctx = null;
          try { ctx = await d.fetch(); } catch { ctx = null; }
          block = renderBlock(ctx, types);
        }
      } catch {
        block = ""; // no declaring run resolvable — the mode is genuinely off
      }
      _cache.set(sessionKey, { at: Date.now(), block, refreshing: false });
    })();
  }

  // The reminder and the procedure's standing text are live state, never cached — one worklist
  // read plus one small file read per open run, synchronous.
  let reminder = "";
  let notes = "";
  try {
    const runs = d.openRunsFor(session || sessionKey);
    const place = require("./worklist.cjs").placeOf(session || sessionKey);
    reminder = objectiveReminder(runs, (src) => d.remindConfigFor(src, place));
    notes = skillNotes(runs, d.remindConfigFor);
  } catch {}

  // RFC-099 §5 — THE CONCEPTS TENANT HAS LEFT THIS CHANNEL, and that is a deletion worth seeing
  // rather than a line quietly missing. `conceptNotes` was composed here, every turn, for every
  // session with an open run — and the material a run stands on does not change between turns, so
  // the agent was being charged for re-reading the same block at every single prompt. It is now
  // delivered at the MOMENTS where it can change a decision: `compactionBlock` at the boundary and
  // `decisionBlock` on the nudge, both below.
  //
  // THE CHANNEL ITSELF STAYS, and only this tenant moved. `type="domain"` carries another document's
  // met claim and its content genuinely changes every turn; `type="skill"` is a procedure's own
  // authored standing text. Both are still composed here.
  return [entry.block, notes, reminder].filter(Boolean).join("\n");
}

// AN ABANDONED RUN IS STILL OPEN, AND ITS MATERIAL IS FINISHED WORK — found by a reviewer reading
// the wiring rather than the note (systemview-ff, 2026-12-25). The moments scope on `openRunsFor`,
// and `abandoned` STOPS THE CHASE WITHOUT CLOSING THE RECORD (note `dz2i`: twelve runs reading
// "abandoned — <account>" with every one of them still an open row a hold can ride). So a run
// somebody accounted for and walked away from was being handed back at every compaction as material
// to stand on, forever.
//
// EXCLUDED FROM THE DELIVERY, NOT FROM THE RECORD, and the difference is the whole of it. The run
// stays open, its set stays standing, `concepts({held:true})` still shows it — because an
// abandoned run can be REOPENED by writing its list again under the same source, and a delivery
// that had deleted its set would have silently cost the agent the material it comes back to.
//
// AND THE COUNT IS REPORTED RATHER THAN THE SET SILENTLY SHRINKING. A moment that drops a whole run
// without saying so reads as "this is everything you are standing on", which is the same disease
// §5's third claim exists to refuse one layer down.
const declaredEnded = (run) => /^abandon/i.test(String(((run && run.status) || {}).text || "").trim());

function partitionEnded(runs) {
  const all = (runs || []).filter(Boolean);
  return { live: all.filter((r) => !declaredEnded(r)), ended: all.filter(declaredEnded) };
}

const endedNote = (ended) =>
  !ended || !ended.length
    ? ""
    : `\n\nNot shown: ${ended.length} run${ended.length === 1 ? "" : "s"} you declared abandoned (${ended
        .map((r) => r.source)
        .join(", ")}) — still open, still standing on whatever ${ended.length === 1 ? "it" : "they"} collected, and deliberately left out of this moment because the work ended. Ask \`concepts({held:true})\` to see ${ended.length === 1 ? "it" : "them"}, or write the list again under the same source to pick the work back up.`;

/**
 * THE COMPACTION BOUNDARY (RFC-099 §5) — what an agent is handed when it comes out holding a summary
 * instead of its reasoning.
 *
 * This is the moment with a measured cost behind it: the steps survive and the reasoning does not,
 * and the material a run is standing on IS reasoning. Everything else at this boundary can be asked
 * for; this cannot, because the compaction takes the knowledge of what to ask for.
 *
 * IT IS NOT A SUBSCRIPTION, for the reason written beside the worklist's block at `sessions.cjs`: a
 * shelf is capped, so a row per agent for a fact true of every agent would compete for space against
 * notes an author deliberately chose.
 *
 * THE SENTENCE IS THE BOUNDARY'S, NOT THE CHANNEL'S. `conceptNotes` renders the set; this says what
 * the reader is looking at and what it is for right now, which at this one moment is different from
 * what it is for on an ordinary turn.
 */
// THE ACQUAINTANCE DRAIN'S COMPOSER — conceptNotes restricted to unmet rows. Called at the turn
// boundary (the same idle point the fires flush at) until no held row on an open run has an empty
// ledger. Empty string the moment the debt is zero, which is what makes it finite.
function acquaintanceBlock({ runs, by, store, p = null, delivered = null } = {}) {
  return conceptNotes(runs, { store, by, budget: ACQUAINTANCE_BUDGET, delivered, p, only: "unmet" });
}

function compactionBlock({ runs, by, store, now = Date.now(), budget = COMPACTION_BUDGET, p = null } = {}) {
  const { live, ended } = partitionEnded(runs);
  const delivered = [];
  const set = conceptNotes(live, { store, by, now, budget, delivered, p });
  recordMeeting(store, delivered, { moment: "boundary", at: now, p });
  if (!set) return "";
  return (
    "WHAT YOUR OPEN RUNS ARE STANDING ON — the concepts collected from the documents each run " +
    "attached and the procedure it follows. You are being handed this rather than left to ask for " +
    "it, because a compaction takes the knowledge of what to ask for: every other record here " +
    "survives as something you could go and read, and this one survives as something you would " +
    "have to already know existed. Dial any address verbatim for the whole body.\n\n" +
    set +
    endedNote(ended)
  );
}

/**
 * A DECISION POINT (RFC-099 §5) — the nudge, which arrives exactly when a run is being reasoned
 * about and is therefore the second moment where this material can change what happens next.
 *
 * Narrower than the boundary's budget on purpose: this rides inside a message whose own instruction
 * is the point of it, and a block larger than the message it is attached to buries that instruction.
 */
function decisionBlock({ runs, by, store, now = Date.now(), budget = DECISION_BUDGET, p = null, record = true, delivered = [] } = {}) {
  const { live, ended } = partitionEnded(runs);
  const set = conceptNotes(live, { store, by, now, budget, delivered, p });
  // A DELIVERY IS RECORDED WHERE IT REACHES A SESSION, and composing is not reaching. The window's
  // countdown preview (`nudgePicks`) runs the same pick that fires — deliberately — which means it
  // COMPOSES this block every ~10s poll, and recording at compose turned the preview into a flood:
  // measured 2026-12-26, 125+ position-less "nudge" deliveries on one row in under an hour (and it
  // explains the 1,745-delivery orphan G-158 found — weeks of ticks). The pure-function-that-
  // starts-writing trap, in the live shell via the preview door. `record: false` is the preview's
  // honest mode: the caller collects `delivered` and the SEND site records what actually arrived,
  // with the position it arrived at.
  if (record) recordMeeting(store, delivered, { moment: "nudge", at: now, p });
  if (!set) return endedNote(ended).trim();
  return `WHAT THIS RUN IS STANDING ON, since you are about to decide something about it:\n\n${set}${endedNote(ended)}`;
}

/**
 * RFC-100 §1 — one place the three doors record through, so a fourth door cannot forget half of it.
 * Fire-and-forget by construction: composing a block must never fail because the ledger could not be
 * written, and a lost entry costs a slightly stale gauge rather than a lost prompt.
 */
function recordMeeting(store, delivered, { moment, at, p }) {
  if (!delivered || !delivered.length) return;
  try { (store || require("./concepts.cjs")).recordDeliveries(delivered, { moment, at, p }); } catch { /* the block is the product; the ledger is derived */ }
}

const _reset = () => _cache.clear();

// `clipTo` IS EXPORTED FOR THE CHECKERS, and that is not a convenience. A checker that holds its own
// notion of where the cut lands reports a FALSE CLEAN — the worst answer a checker can give — and the
// measurement that settled the clip had to be run twice for exactly that reason: the first pass
// re-implemented this function and got 2-of-18 where the answer is 17. A consumer measuring the same
// property had to pull the body out of this module's SOURCE TEXT to avoid repeating it. Anything that
// wants to know whether a clip is honest calls this, never a copy of it.
module.exports = { current, configFor, recordMeeting, renderBlock, objectiveReminder, skillNotes, conceptNotes, collectionBlock, compactionBlock, decisionBlock, firedBlock, acquaintanceBlock, loopContextKey, clipTo, CLIP_FLOOR, COMPACTION_BUDGET, DECISION_BUDGET, COLLECTION_BUDGET, ACQUAINTANCE_BUDGET, HELD_BODY, HELD_WHY, HELD_RELATIONSHIP, _reset };
