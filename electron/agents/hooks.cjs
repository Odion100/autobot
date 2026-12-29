// CONTEXT HOOKS — an event that points an agent at a procedure, at the moment it matters.
//
// The stack had two modes for getting context to an agent: LOADED (presence, the system context,
// the agent's own doc — paid every turn, forever) and RETRIEVED (the store, docs, skills — paid
// only when the agent thinks to ask). Hooks are a third, for the procedure that is needed rarely
// and urgently: compaction prep is four steps every agent would carry all session to use almost
// never, and the agent will not think to ask for it because the moment arrives from OUTSIDE. It
// has to be pushed.
//
// A HOOK POINTING AT A PROCEDURE HOLDS NO CONTENT. It says "this moment happened, and this skill
// applies" and hands over a POINTER; the agent still decides whether to pull it. That keeps the
// intended-not-enforced property skills already have, it costs a line instead of a procedure, and
// — the part that matters most here — a hook can never drift from the skill, because a hook has
// nothing to drift with. Skills stay the single home of every procedure. The hook is pure wiring.
//
// WHICH IS A FACT ABOUT `skill:`, NOT ABOUT HOOKS, and the sentence above used to claim otherwise.
// A `do` that names CONTENT — `note:<id>@<scope>`, `corpus:<name>:<source>#<heading>` — hands the
// body over instead, because the whole point of shelving a paragraph for your own compaction is
// that you will not be in a position to go and fetch it. That is the context-subscription
// mechanism, merged into this one (see isContent, below): same `on`, same `when`, same `rate`,
// same `until`, same carrying. A content pointer still holds no content OF ITS OWN — it names
// something in the store, which is why it cannot drift either.
//
// WHICH IS WHY THIS LIVES BESIDE SKILLS. A skill is procedural context whose body loads on use.
// The only difference is who pulls the trigger: a skill fires when the model judges it relevant, a
// hook fires when an event does. Same body, two doors.
const fs = require("fs");
const os = require("os");
const path = require("path");

// One home, and the scope is declared INSIDE the file rather than by which folder it sits in —
// so moving a hook from "mine" to "everyone's" is an edit, not a file move, and the answer to
// "who does this apply to" is in the thing you are reading.
const DIR = path.join(os.homedir(), ".autobot", "hooks");

// A `when` condition is only as good as the vocabulary the event declares (his rule). Fields
// with a FIXED set of values carry them in `values` — machine-readable, so a surface can OFFER
// them (the jobs pattern: offer a trigger, don't ask someone to type one) and an agent authoring
// a hook copies instead of guessing.
const EVENTS = [
  { name: "session.started", what: "a session opened — `origin` is cold | reinit | resumed", fields: ["origin", "model"], values: { origin: ["cold", "reinit", "resumed"] } },
  { name: "session.thinking", what: "how much of its reasoning this session shows was changed — his knob in the chat header; `display` is summarized | highlights | omitted | null (the raw stream), `budget` its thinking tokens", fields: ["display", "budget"], values: { display: ["summarized", "highlights", "omitted", null] } },
  { name: "session.reinit", what: "the session was re-initialized on current docs", fields: ["resumedFrom", "agentId"] },
  { name: "session.ended", what: "the session finished or was interrupted", fields: ["reason"], values: { reason: ["finished", "interrupted", "error"] } },
  { name: "user.prompt", what: "a turn arrived from the human (or a visiting agent)", fields: ["text"] },
  // THE MOMENT BEFORE THE TURN, and the reason it exists is the merge of subscriptions into hooks:
  // `every-turn` was one of three moments a subscription could name, and a hook had no way to say
  // it. Fired through sessions.fireHooks and NOT through emit() — the same choice `idle` makes, for
  // the same reason: a row in the feed per turn is one row per turn, forever, for a moment the feed
  // already shows as `user.prompt`. It carries the human's text, so a hook can say "when he
  // mentions a deploy, point at the deploy skill" — which is the capability a subscription's fixed
  // vocabulary of three moments could never express.
  { name: "turn.started", what: "a turn is beginning — `text` is what the human just said. Fired to hooks only, never to the feed (`user.prompt` is the feed's row for the same moment)", fields: ["text"] },
  // EMITTED SINCE RFC-013 AND DECLARED BY NOBODY UNTIL NOW — the `compaction.hold` case below,
  // arriving a second time: a moment that fires on the feed and that `hooks.isEvent` refuses at the
  // writing door, so nobody could hook the one event that says what standing context an agent was
  // handed. Found while answering G-120, which adds the `loop-context` moment; adding a new moment
  // under an undeclared kind would have been knowingly shipping half a path.
  //
  // `moment` NAMES A LAYER AND NEVER A SEVERITY, and keeping the three apart is the point: the
  // subscribed-notes shelf at a boundary (`post-compaction`) or on every turn (`every-turn`), the
  // worklist block riding that same boundary (`source: "worklist"` beside `post-compaction`), and
  // the composed loop-context block (`loop-context`) — held concepts, skill notes, the objective
  // reminder, domain context. `text` carries the characters VERBATIM, which is what a surface
  // showing what an agent is running on needs; anything recomposed answers what the block would say
  // now rather than what the agent received.
  { name: "context.injected", what: "standing context was composed into a prompt — `moment` says which LAYER (the subscribed-notes shelf at a boundary or on every turn, or the composed loop-context block), and `text` carries the exact characters the agent was handed rather than a recomposition", fields: ["moment", "source", "chars", "text"], values: { moment: ["post-compaction", "every-turn", "loop-context", "fire"] } },
  { name: "assistant.text", what: "the agent spoke", fields: ["text", "done"], values: { done: [true, false] } },
  { name: "assistant.thinking", what: "the agent thought out loud", fields: ["text", "done"], values: { done: [true, false] } },
  { name: "tool.call", what: "the agent called a tool", fields: ["tool", "summary", "input.command", "input.file_path"] },
  { name: "tool.result", what: "a tool answered", fields: ["tool", "ok", "output"], values: { ok: [true, false] } },
  { name: "file.changed", what: "a file under the session's cwd changed", fields: ["path"] },
  { name: "permission.request", what: "the agent asked before acting", fields: ["title", "detail"] },
  // THIS ENTRY USED TO READ "fires at the END of a turn, a safe place to hook", AND IT WAS WRONG
  // BY HALF — which is how the context-maintenance hook came to fire beside the human's message
  // for weeks while looking perfectly armed. `usage` is emitted twice with two meanings: a
  // `snapshot` per assistant message (the ruler, mid-turn — and the FIRST one lands right after
  // the prompt, before the turn has spent anything) and the receipt at the yield. A hook does not
  // have to choose between them any more (RFC-012 holds session-level pointers for the boundary
  // and takes the freshest match), but the description must not claim a precision it never had.
  // The usage event's auto-compaction DISTANCES (pctToAutoCompact / pctToForcedCompact): points to
  // this agent's soft line and hard ceiling, recomputed off wherever the thresholds sit (per-agent
  // override or global) — so a when-clause does {"pctToAutoCompact":{"lte":5}} instead of copying a
  // percent, and {"lte":0} is at/past the line. No `near` boolean beside them (his ruling: near
  // MEANS points-to). ABSENT, never null, when auto-compaction is off or pct unknown — the
  // matcher's Number(null) is 0, so a null would satisfy any lte on a dead state.
  { name: "usage", what: "token usage was reported — mid-turn snapshots and the turn's cost at the yield. pctToAutoCompact/pctToForcedCompact are distances in points to this agent's compaction lines — hook a distance, never a copied percent", fields: ["pct", "contextTokens", "contextWindow", "inputTokens", "outputTokens", "snapshot", "pctToAutoCompact", "pctToForcedCompact", "autoCompactSoftPct", "autoCompactHardPct"], values: { snapshot: [true, false] }, units: { pct: "%", pctToAutoCompact: "pts", pctToForcedCompact: "pts", autoCompactSoftPct: "%", autoCompactHardPct: "%", contextTokens: "tokens", contextWindow: "tokens", inputTokens: "tokens", outputTokens: "tokens" } },
  // IDLE IS NOT END-OF-TURN, AND THE DIFFERENCE IS THE HUMAN (his catch). A turn ending means he
  // has just been answered and may be mid-sentence; `idle` means nobody has come back. That is the
  // only moment a LONG procedure — doc maintenance, an audit — competes with nothing at all. The
  // signal costs nothing new: RFC-012 already made the harness watch for the SDK's yield, so idle
  // is that same boundary plus a longer quiet, cancelled by any activity.
  { name: "idle", what: "the session has been quiet since it last handed the turn back — nobody came back. The moment for work that should never compete with the human; `quietMin` is how long it has been", fields: ["quietMin"] },
  { name: "compaction.after", what: "a compaction finished — the summary is in place and the reasoning behind it is gone", fields: ["trigger", "preTokens", "postTokens"], values: { trigger: ["auto", "manual"] } },
  // THE HOLD — fill is over the soft line and nothing is counting down, because something is in the
  // way. It was EMITTED and hookable from the day it existed (emit -> fireHooks -> hooks.fire) and
  // simply never DECLARED, so `hooks.isEvent` refused it at the writing door: a moment that fires and
  // that nobody can write a hook against. His ask 2026-12-14: *"if that showing context maintenance
  // is needed, then that event should be able to be fired. Whatever the event needs to be described
  // properly in code to do that."* This is the description.
  //
  // `reason` IS THE WHOLE POINT OF HOOKING IT, and the five are not interchangeable — two of them are
  // good news. `pass-not-started` and `pass-running` are the maintenance gate (nobody has opened the
  // pass / it is open and unfinished); `snoozed` is a human stop still in its window; `compacting`
  // and `queued` mean a compaction is already on its way and the hold is the valve not double-firing.
  // An EMPTY reason is the hold ENDING — hook on that to learn when a session got its room back.
  { name: "compaction.hold", what: "fill is over the auto-compaction line and nothing is counting down — `reason` says what is in the way, and an empty reason means the hold just ended. Hooking {\"reason\": \"pass-not-started\"} is how the context-maintenance pass is ASKED FOR at the exact moment it is being waited on", fields: ["reason", "pct", "softPct", "hardPct"], values: { reason: ["pass-not-started", "pass-running", "pass-not-done", "snoozed", "compacting", "queued", ""] } },
  { name: "todo.updated", what: "the worklist changed — `source` says which skill or job these steps are the execution of, `run` which execution", fields: ["source", "run"] },
  { name: "run.started", what: "a procedure's execution opened its own worklist — a skill fired with steps, or a job began", fields: ["source", "id"] },
  { name: "run.finished", what: "an execution's list went all-done — the only thing that marks a procedure complete", fields: ["source", "id"] },
  { name: "run.step", what: "a run's ACTIVE item advanced — a step was reached. `step` is the item's declared id (a skill's MILESTONE marker, matching however the agent worded the item); `item` is the agent's own wording. {\"step\": \"save\"} fires at a named milestone; {\"item\": {\"contains\": \"…\"}} matches free text", fields: ["source", "id", "item", "step", "index", "done", "total"] },
  { name: "run.abandoned", what: "a run was declared abandoned — the OTHER ending (run.finished is all-done; this is the explicit stop). Read `why` (the stated reason — reasonable?), `done`/`total` (where it died — dropped too early?), `nudges` (how often it was chased first — timely?), `accounted` (true=an account was attached, false=dropped with NO explanation, the case most worth catching)", fields: ["source", "id", "why", "done", "total", "nudges", "attachments", "accounted"], values: { accounted: [true, false] } },
  // THE FIRE (his design, 2026-12-26: "it's basically hooks… we may also want to hook onto it").
  // Emitted at the measurement that detected the crossing — per usage snapshot, never on a clock —
  // and the built-in carrier re-delivers the row at turn end regardless of any hook. Positions are
  // window FRACTIONS (0..1); `drift` and `delta` are window-percent points, the chart's own units.
  { name: "hold.fired", what: "a held row's weighted drift crossed Δ — the context this agent is standing on has gone a whole frame stale. `address` is the concept or pinned passage, `run` the worklist it rides. The carrier re-delivers it whether or not anything hooks this — at TURN-END today, which is a limit of the input queue and not the design: a fire was landed as an INTERRUPT, and a push onto a busy session's queue is discarded rather than deferred (G-162)", fields: ["run", "address", "weight", "foot", "now", "drift", "delta", "by"] },
  { name: "message.landed", what: "a cross-session message arrived", fields: ["from", "text"] },
  { name: "status", what: "the session narrated its own state", fields: ["status"] },
  // PAGE EVENTS (RFC-005 §7.1) — the browser already SEES these, so making them triggers is
  // emitting what we already observe rather than building a second mechanism. They are AMBIENT:
  // they belong to no session, they fan out to hooks and not to feeds (sessions.emitAmbient).
  //
  // THE HOST EMITS, NEVER THE PAGE. A registered app has no door that reaches emit() — if it did,
  // an app could forge the trigger for a hook it was never granted. So the shell observes the page
  // and announces what it saw; the page is watched, not trusted.
  // RFC-071 — A DOCUMENT HAS MEMBERS. His design: there is no meeting object, there is a document
  // with people on it, and an update reaches them through THIS system rather than a second one
  // ("at the end of the day, these are hooks, right?"). Ambient, like the page events: it belongs
  // to no session, so it fans out to hooks and never into somebody's feed. `members` is the list
  // the document itself carries, and membership is edited by editing the file.
  //
  // IT IS PIPE-WRAPPED — `|buapi|systemlynx|` — so a standing hook matches one member exactly:
  // `{ members: { contains: "|buapi|" } }`. Without the bars a bare `contains: "bu"` also matches
  // `buapi`, which is how an agent ends up woken for somebody else's document.
  //
  // `arc` IS PRESENT ONLY when the document carries an `::arc{id=…}` block, so `{ arc: { exists:
  // true } }` asks "is this an arc update?" and `{ arc: "ARC-001" }` aims at one. The id travels
  // rather than the path because the kebab title after it gets renamed, and a path-matching hook
  // would break silently on that.
  { name: "document.updated", what: "a document someone is a member of was updated — he pressed send, or it auto-updates. `members` is pipe-wrapped: match one with contains `|buapi|`", fields: ["path", "project", "members", "by", "summary", "threads", "thread", "arc"] },
  // THE REGISTRY ANNOUNCES ITSELF — one event, deliberately dumb, because the `when` is where the
  // questions live. See `announceRegistry` in sessions.cjs for why it carries `was` as well as
  // `state`: without the prior, every condition is a LEVEL test and re-fires on every later edit.
  //
  // `docKind` is arc | rfc | report | gap — the event's own `kind` is taken by the envelope, which
  // names the event rather than the document. `state` and `was` are the derived state now and a
  // moment ago, so a TRANSITION is `{ "state.done": true, "was.done": false }` where a bare
  // `{ "state.done": true }` matches again on every later edit of a document done for a week.
  // `changed` is the keys that moved, pipe-wrapped like `members` (`|done|hasProof|`); `first` is
  // a first registration and `gone` a row that went away. A re-parse that moved nothing does not
  // fire at all, which is what keeps the startup sweep from waking every hook in the system.
  //
  // THE DOTTED FIELDS ARE LISTED INDIVIDUALLY RATHER THAN AS `state` AND `was`, because the picker
  // offers this list verbatim and a CONTAINER is not a choice: somebody selecting `state` has
  // picked an object, and no operator does anything useful with one. The matcher has always read
  // dotted paths, so the only thing missing was saying which paths are worth asking about. They
  // span kinds on purpose — a row's keys depend on its kind, and the hook is matched on `docKind`
  // beside them, so an irrelevant pair is simply a condition that never matches rather than a
  // wrong one. `values` is what stops a closed set — four kinds, two verdicts — being typed from
  // memory into a free-text box.
  { name: "document.changed", what: "a registered document's row moved — newly registered, a state change, or the leaf lifted out. Ask a field with `is`, or what it WAS a moment ago with `was`. `members` and `changed` are pipe-wrapped", prior: true, fields: ["id", "docKind", "project", "path", "arc", "members", "by", "first", "gone", "changed", "state.done", "state.verdict", "state.resolvedDeclared", "state.hasProof", "state.claims.total", "state.objectives.done", "state.objectives.total", "state.retired"], values: { docKind: ["arc", "rfc", "report", "gap"], first: [true, false], gone: [true, false], "state.done": [true, false], "state.verdict": ["approved", "rejected"], "state.resolvedDeclared": [true], "state.hasProof": [true], "state.retired": [true] } },
  { name: "page.navigated", what: "a tab went somewhere — fires on every tab, watched or not", fields: ["url", "title", "from", "tabId"] },
  { name: "page.value-changed", what: "a value someone asked us to watch is no longer what it was", fields: ["watch", "label", "from", "to", "url", "selector"] },
  { name: "page.crashed", what: "the renderer behind a tab (or the shell chrome) died or stopped answering — THE BLACK WINDOW, which until 2026-12-29 nothing watched for and no log recorded. `reason` carries Electron's own code verbatim (clean-exit | abnormal-exit | killed | crashed | oom | launch-failed | integrity-failure) plus `unresponsive` and its `responsive` recovery, because from the human's seat a dead renderer and a hung one are the same black rectangle. `chrome: true` is the shell's own frame rather than a page inside it, which is the worse one — the tab strip and every control go with it. {reason: \"oom\"} is the match that would settle whether the unnamed window leak is what kills it", fields: ["reason", "exitCode", "url", "title", "tabId", "chrome"], values: { reason: ["clean-exit", "abnormal-exit", "killed", "crashed", "oom", "launch-failed", "integrity-failure", "unresponsive", "responsive"] } },
  // Ambient like page.* — the HOST samples its own processes (a page that could report its own
  // performance could also lie about it), and a sustained burn becomes a moment instead of a
  // machine that mysteriously crawls. Born from 2026-10-28: one CSS animation held the GPU at
  // ~110% for an evening, through two reboots, and nothing said so.
  { name: "perf.hot", what: "a shell process has been burning CPU — hot for ~45s of consecutive samples, announced once per process per cooldown; `pct` is of one core, `type` is gpu-process | renderer | utility | browser", fields: ["pct", "type", "pid", "sustainedSec"], values: { type: ["gpu-process", "renderer", "utility", "browser"] } },
  // Ambient like perf.hot — the launcher owns app lifecycle, so a death is its to announce. The hub
  // is collateral to any agent's port-scoped service kill (`lsof -ti:<port>` sweeps its registration
  // socket), so "the dashboard went empty and nobody said why" needed a moment, not a silent log.
  { name: "app.exited", what: "a shell-launched app exited (the systemview hub included). The launcher brings it back UNLESS the human stopped it or it is crash-looping. `deliberate` true = a Stop; false = it died — a crash, or a port-scoped kill from another service's restart sweeping the hub's socket. `respawning` says whether the launcher is bringing it back", fields: ["id", "code", "signal", "deliberate", "respawning"], values: { deliberate: ["true", "false"], respawning: ["true", "false"] } },
  // A HOOK WAS ARMED OR DISARMED — the flip that otherwise left no trace. A carry changes standing
  // behaviour and until now only the agent's own account said it happened; an agent switching one
  // off because it felt blocked, or a manager arming the team onto an arc, both now leave a row.
  // `firedEver` is honest (a real last-fire stamp, never absence-in-the-rate-ledger): a DISARM with
  // `firedEver:false` is the one most worth catching — a hook turned off that never did anything.
  { name: "hook.carried", what: "a hook was armed or disarmed on an agent. `carry` true=armed / false=disarmed; `by` who flipped it (self, or a manager arming across the team); `agent` whose carry list changed; `hook` its name; `do` its pointer; `firedEver` whether this hook had ever fired for this agent before the flip (a disarm with firedEver:false is the one most worth catching)", fields: ["by", "agent", "hook", "carry", "do", "firedEver"], values: { carry: [true, false], firedEver: [true, false] } },
  // NOT LISTED: `hook.fired`. It is emitted (the receipt every hook writes to the feed) but it is
  // deliberately not hookable — a hook on it would deliver a pointer, which writes a receipt,
  // which fires the hook, at input-queue speed. hooks.fire() refuses the kind; leaving it out of
  // the picker means nobody is offered the loop in the first place.
];

// AMBIENT FIELDS — stamped onto EVERY session event at the fire choke point (sessions.fireHooks),
// so any hook's `when` can mix "what happened" with "what the world can afford" (his design): a
// study hook on a cold start can add {"ctxPct": {"lte": 40}}; a quota-aware one can back off when
// the account is throttled. Absent means honestly unknown — the quota fields exist only after the
// API has reported a limit event; nothing here is invented.
const AMBIENT = [
  { name: "ctxPct", what: "context window fill % of the session the event belongs to" },
  { name: "quietMin", what: "minutes this session has been quiet, 0 while a turn is in flight — so \"only while I am free\" is sayable on any event. It FILTERS: a match arriving mid-turn is dropped, not held. To hold one until the quiet comes, set the hook's `deliver` to `idle`" },
  { name: "quotaStatus", what: "last account quota status the API reported (e.g. rejected) — absent until one arrives" },
  { name: "quotaType", what: "which limit that report named — five_hour | weekly — absent until one arrives" },
  { name: "quotaResetsInMin", what: "minutes until that limit resets, at fire time — absent until one arrives" },
  { name: "humanQuietMin", what: "minutes since the HUMAN last said anything, in ANY session — a global clock, not this session's. `quietMin` answers \"am I free\"; this answers \"is he here\", which no single session can know: one he has not touched in hours may be one he parked while talking to someone else. ABSENT until he has spoken once this shell, so a fresh boot never reads as a long absence" },
  { name: "agentsWorking", what: "how many sessions have a turn in flight or tools outstanding right now, counted live. Pair it with humanQuietMin: {humanQuietMin:{gte:45}, agentsWorking:{gte:1}} is \"he walked away and work is still running\" — the moment to take over watching it. With `rate: once-per-rise` that fires once per absence and re-arms when he comes back" },
  { name: "openRun", what: "the SOURCE of the live sourced run this session is working under — `skill:rfc-execution`, `assignment:x`, `job:y`. ABSENT when there is none, so {openRun:{exists:false}} is \"nothing is holding this work\" and {openRun:{startsWith:\"skill:\"}} is \"mid-procedure\". A run DECLARED ABANDONED does not count as live: it has an account attached and is finished business, and counting it would report a session as working when every run it owns is dead" },
  { name: "openRunCount", what: "how many LIVE sourced runs this session owns, so \"on a run\" and \"on several at once\" are different matches. `openRun` names the newest of them; this says whether naming one was a pick. ABSENT whenever openRun is absent, because both keys ride one spread — so {openRunCount:{exists:false}} is the no-run match, and matching it against a zero can never fire. A count nobody took is not a count of nothing" },
];

// ---------------------------------------------------------------------------------------------
// Front matter. Deliberately a small parser and not a YAML dependency: the fields are a fixed,
// documented set, and a value that looks like JSON is parsed as JSON so `when` can be an object
// without inventing nested-YAML support we would then have to keep correct.
// ---------------------------------------------------------------------------------------------
function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(text || ""));
  if (!m) return { meta: {}, body: String(text || "") };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    const key = kv[1];
    let raw = kv[2].trim();
    if (raw.startsWith("#") || raw === "") {
      meta[key] = "";
      continue;
    }
    raw = raw.replace(/\s+#.*$/, "").trim(); // trailing comment
    if (/^[[{]/.test(raw)) {
      try {
        meta[key] = JSON.parse(raw);
        continue;
      } catch {}
    }
    if (/^(true|false)$/i.test(raw)) meta[key] = /^true$/i.test(raw);
    else meta[key] = raw.replace(/^["']|["']$/g, "");
  }
  return { meta, body: m[2] };
}

// ---------------------------------------------------------------------------------------------
// WHAT A HOOK POINTS AT. `do` is a POINTER and `<kind>:<name>` is its whole grammar — one field,
// so a hook never has two places to say what it runs and no surface has to decide which wins.
//
// `skill:` and `job:` are the two kinds that resolve today, and they are the SAME FIELD on purpose
// (RFC-067 §3): a hook already carries who (whoever ticked it), when (its event and rate) and what
// (`do`), which is everything needed to hand work to an agent, so a job is triggered exactly as a
// skill is and there is nothing else to sit between the two. A second field — `job:` beside
// `skill:` — would be two grammars for one thing, where one of them inevitably gets a feature the
// other does not and a hook behaves differently depending on which shelf it was filed on. That is
// the same argument `until` won against being a second kind of hook.
//
// The difference is not in the pointer, it is in what the pointer MEANS: a skill is advertised and
// CHOSEN, so its pointer may be declined; a job is GIVEN, so its pointer may not. pointerText()
// is where that lands.
function targetOf(hook = {}) {
  const raw = String((hook && hook.do) || "").trim();
  const m = /^([a-z][a-z0-9-]*):(.+)$/.exec(raw);
  return m ? { kind: m[1], name: m[2].trim() } : { kind: "", name: raw };
}

const isJob = (hook) => targetOf(hook).kind === "job";

// ---------------------------------------------------------------------------------------------
// A THIRD KIND OF POINTER: ONE THAT NAMES CONTENT. This is the whole of the subscription merge
// (settled 2026-10-05), and it fits in the field that already existed rather than beside it.
//
// A context SUBSCRIPTION had the same five axes this file spends four hundred lines on — a moment,
// a lifetime, a target, a delivery vehicle — and two of them were missing: no `when`, so it could
// not say "only when the compaction was automatic", and no `rate`, so it could not say "at most
// once a day". It had a fixed vocabulary of three moments where a hook has the whole event list. It
// was a hook with its condition and its cadence amputated, kept apart by one real difference:
//
//   a skill pointer is DECLINED OR TAKEN — the agent decides, and the hook holds no content.
//   a content pointer is INJECTED — the body itself is handed over, so the agent cannot not read it.
//
// That difference lands in exactly one place, pointerText(), the same way `job:` lands in exactly
// one place. Everything above it — `on`, `when`, `rate`, `until`, `deliver`, who carries it — is
// shared, which is the evidence they were always one mechanism.
//
// WHY THE CONTENT IS NOT RESOLVED HERE. A note lives in the context store and a corpus section in a
// document; both are context.cjs's, along with the per-item size cap and the wrapper the human
// edits. Reaching into them from here would put the store's rules in two files. So this module
// classifies and context.cjs renders — the same division hooks/jobs already uses.
const CONTENT_KINDS = new Set(["note", "corpus"]);
const isContent = (hook) => CONTENT_KINDS.has(targetOf(hook).kind);

// ---------------------------------------------------------------------------------------------
// The condition.
//
// THIS RUNS ON EVERY EVENT, SO IT HAS TO BE CHEAP — and the argument is a day we already paid for:
// a main process that read and parsed one JSON file per browser event sat at 154% CPU, jammed its
// own IPC, and left a microphone recording with nowhere to send the stop. A hook predicate sits in
// exactly that position. So: declarative matching on fields of the payload, microseconds, no
// scripts, no filesystem, no allocation beyond the compare. `tool.call` is a nightmare as a
// blanket hook and perfectly reasonable as "tool.call where the tool is Bash and the command
// touches git push" — the `when` clause is the whole difference between a firehose and a trigger.
// ---------------------------------------------------------------------------------------------
const at = (obj, dotted) => String(dotted).split(".").reduce((o, k) => (o == null ? o : o[k]), obj);

function testOne(value, cond, ctx) {
  if (cond === null || typeof cond !== "object" || Array.isArray(cond)) {
    if (Array.isArray(cond)) return cond.some((c) => testOne(value, c, ctx));
    return value === cond || String(value) === String(cond);
  }
  const s = value == null ? "" : String(value);
  for (const [op, arg] of Object.entries(cond)) {
    switch (op) {
      case "equals": if (s !== String(arg)) return false; break;
      case "not": if (s === String(arg)) return false; break;
      // The prior pair compares exactly like equals/not — matchesWhen has already pointed `s` at
      // the previous snapshot, so there is nothing different to do here. One definition of what
      // equality means, whichever snapshot is being asked about.
      case "was": if (s !== String(arg)) return false; break;
      case "wasNot": if (s === String(arg)) return false; break;
      // SUBSTRING MATCHING IS CASE-INSENSITIVE, and that is a decision, not a shortcut. These
      // operators are overwhelmingly pointed at HUMAN text — a trigger word in a message, a
      // fragment of a command — and a human typing "hookTest" means the same thing they meant when
      // they wrote "hooktest". Caught the first time the feature was tried, by exactly that typo.
      // Anyone who needs exactness still has it: `equals` is exact, and `matches` takes a regex
      // where the caller decides the flags.
      case "contains": if (!s.toLowerCase().includes(String(arg).toLowerCase())) return false; break;
      case "startsWith": if (!s.toLowerCase().startsWith(String(arg).toLowerCase())) return false; break;
      case "endsWith": if (!s.toLowerCase().endsWith(String(arg).toLowerCase())) return false; break;
      // A regex from a hook FILE is still declarative — it is data, not code, it cannot reach the
      // filesystem or the session, and it is bounded by the string it runs on.
      // Case-insensitive like the other string operators, and for the same reason: these point at
      // human text. JS has no inline (?i), so the flag goes here. Anyone needing case to matter
      // uses `equals`, or writes the classes explicitly.
      case "matches": try { if (!new RegExp(String(arg), "i").test(s)) return false; } catch { return false; } break;
      case "in": if (!(Array.isArray(arg) ? arg : [arg]).map(String).includes(s)) return false; break;
      case "gt": if (!(Number(value) > Number(arg))) return false; break;
      case "gte": if (!(Number(value) >= Number(arg))) return false; break;
      case "lt": if (!(Number(value) < Number(arg))) return false; break;
      case "lte": if (!(Number(value) <= Number(arg))) return false; break;
      case "exists": if ((value != null && s !== "") !== !!arg) return false; break;
      // SELF-RELATIVE — the only operator that reads the CARRIER rather than the event. `ctx`
      // is the agent this hook is firing for (threaded from fire()), and `isSelf: true` passes
      // when this field equals the carrier's own project code — so one hook, carried by many,
      // reaches each only for its own repo and never names a project in the `when`. Comparison is
      // code-to-code and case-exact: a document row's `project` is the projects.json key and so is
      // ctx.projectCode, so unlike slot↔code (G-56) there is no namespace to cross. A missing
      // carrier project (anon / no session) is "", so `isSelf: true` matches nothing — a
      // my-own-project hook simply does not fire where there is no project to own. `isSelf: false`
      // is the explicit negation (a NOT-mine condition).
      case "isSelf": if ((s === String((ctx && ctx.projectCode) || "")) !== !!arg) return false; break;
      default: return false; // an operator we do not know must NEVER silently pass
    }
  }
  return true;
}

// `when: {}` means "always, for this event" — the common case, and it reads right.
function matchesWhen(when, event, ctx) {
  if (!when || typeof when !== "object") return true;
  return Object.entries(when).every(([field, cond]) => {
    const op = cond && typeof cond === "object" && !Array.isArray(cond) ? Object.keys(cond)[0] : "";
    return testOne(at(event, PRIOR_OPS.has(op) ? priorField(field) : field), cond, ctx);
  });
}

// THE OPERATORS, NAMED ONCE. testOne's default case refuses an operator it does not know, which is
// the right firing-time answer — an unknown operator must never silently pass — but it makes a
// TYPO into a condition that is false forever: a hook that looks correct, lists correctly, and
// never fires. So the same vocabulary is checkable at a writing door, where somebody is watching.
// Derived from the switch by hand and kept beside it on purpose; a test asserts they agree.
const OPS = ["equals", "not", "contains", "startsWith", "endsWith", "matches", "in", "gt", "gte", "lt", "lte", "exists", "isSelf", "was", "wasNot"];

// `was` / `wasNot` — THE OPERATOR READS A DIFFERENT SNAPSHOT, which is the only operator pair here
// that changes WHICH value is tested rather than how. His design: one field with `is | is not | was
// | was not` beside it, instead of a field list doubled into `state.x` and `was.x`. A transition is
// then two ordinary rows — `done is true`, `done was false` — which is what anybody would write.
//
// THE FIELD NAME IS THE SAME EITHER WAY: `state.done` under `was` reads `was.done`. The `state.`
// prefix is stripped because the prior is stored as a sibling of the current state, not inside it.
//
// AND IT IS ONLY OFFERED WHERE THE EVENT DECLARES A PRIOR (`prior: true`). Two of the twenty-five
// carry one. An operator offered where there is nothing to read is a condition that is FALSE
// FOREVER — a hook that writes correctly, lists correctly and never fires, which is the exact
// failure `checkWhen` exists to catch at the writing door rather than at 3am.
const PRIOR_OPS = new Set(["was", "wasNot"]);
const priorField = (field) => "was." + String(field).replace(/^state\./, "");

// "" when the condition is usable, otherwise the sentence to refuse with.
//
// `on` IS TAKEN SO THE PRIOR PAIR CAN BE CHECKED AGAINST THE EVENT. `was` is the one operator whose
// usability is not a property of the condition alone — it reads a snapshot only some events carry,
// and on the rest it is false forever in exactly the way an unknown operator is. Refusing it here
// is the same discipline, at the same door, for the same reason.
function checkWhen(when, on = "") {
  if (when == null || when === "") return "";
  if (typeof when !== "object" || Array.isArray(when)) return "a condition is an object of field -> test, like {\"trigger\": \"auto\"}";
  const ev = String(on || "") ? EVENTS.find((e) => e.name === String(on)) : null;
  for (const [field, cond] of Object.entries(when)) {
    if (cond === null || typeof cond !== "object" || Array.isArray(cond)) continue; // a bare value is an equality test
    for (const op of Object.keys(cond)) {
      if (!OPS.includes(op))
        return `"${op}" is not an operator (on field "${field}"). A condition with an operator I do not know is false forever — the hook would list correctly and never fire. Operators: ${OPS.join(" ")}`;
      if (PRIOR_OPS.has(op) && ev && !ev.prior)
        return `"${op}" asks what "${field}" WAS, and ${ev.name} carries no previous value — the condition would be false forever. Events that do: ${EVENTS.filter((e) => e.prior).map((e) => e.name).join(", ") || "none"}`;
    }
  }
  return "";
}

// ---------------------------------------------------------------------------------------------
// THE THREE MOMENTS, AS EVENTS. A subscription named one of `every-turn | session-start |
// post-compaction`; a hook names an event. These are the same three moments and this is the map,
// in one place, so the two vocabularies cannot drift apart.
//
// `compaction.after` WAS ALREADY HERE, declared and emitted, before any of this — which is the
// evidence the merge is natural rather than forced: the sharpest subscription moment and a hook
// event were already the same moment under two names.
const MOMENTS = {
  "every-turn": "turn.started",
  "session-start": "session.started",
  "post-compaction": "compaction.after",
};
const eventForMoment = (m) => MOMENTS[String(m || "").trim()] || "";

// ---------------------------------------------------------------------------------------------
// WHEN THE POINTER IS HANDED OVER — RFC-012.
//
// A pointer used to be pushed the instant its event matched, which put it on the input queue
// beside whatever the human had just asked for. It competes with that request and it correctly
// loses: the agent answers the person, and the longer the turn runs the more certain the pointer
// is forgotten. The hook text itself conceded the problem ("finish what you are doing first"),
// which is the tell that the timing was wrong rather than the wording.
//
// So a session-level pointer is held and handed over when the agent YIELDS THE TURN — the real
// boundary, where there is nothing to compete with and nothing to interrupt. The UI already shows
// the session cooking, so a pointer that lands there reads as one continuous run rather than a
// second bubble.
//
// AN IN-TURN HOOK DOES NOT MOVE, and that is the whole reason this is a classification and not a
// blanket change. A hook armed on `tool.call` — something watching for `git push` — exists to land
// NEAR the action. Deferring it to the end of the turn would deliver it after the thing it was
// watching for already happened, which is worse than not having it. Those events are named here
// explicitly, and `deliver:` in the front matter overrides the default in either direction for the
// author who knows better than the table.
const IN_TURN_EVENTS = new Set(["tool.call", "tool.result", "permission.request", "file.changed"]);

// "now" | "turn-end"
// THREE MOMENTS, AND THE THIRD IS NOT A LONGER SECOND. `now` lands beside the action. `turn-end`
// waits for the turn's edge, because a pointer on the input queue competes with what the human just
// asked for. `idle` waits for the session to go genuinely QUIET — because a turn boundary inside an
// hour of work is still an interruption, and "always tell me, just not now" had no way to be said.
//
// IT IS A SCHEDULE, NOT A FILTER, and that is the whole distinction from `{quietMin: {gte: 10}}` in
// a `when`: the condition DROPS a match that arrives while you are busy, this one KEEPS it and
// hands it over when the quiet comes. Both are legitimate and they are not alternatives — his
// words: *"I knew what I was doing with idle and if you missed the event, that was okay. That's
// still a valid thing. But deferring it is also a valid thing."*
function deliverAt(hook = {}) {
  const d = String(hook.deliver || "").trim();
  if (d === "now" || d === "turn-end" || d === "idle") return d;
  return IN_TURN_EVENTS.has(String(hook.on || "")) ? "now" : "turn-end";
}

// ---------------------------------------------------------------------------------------------
// FIRE UNTIL CLEARED — `until:`, a key beside `guard:` and deliberately NOT a second kind of hook.
//
// The failure it ends: a pointer arrives once, the agent is busy, the moment passes, and the
// procedure never runs — the guard has already burned the one shot. A persisting hook comes back
// every turn until the procedure ACTUALLY RAN.
//
// AND THE PROOF IS THE RUN RECORD, NEVER THE AGENT'S WORD. An agent's testimony is the weakest
// evidence in this system, and it can wipe its own worklist at will — it routinely does. So being
// cleared means the system OBSERVED a run carrying this hook's own source go all-done
// (worklist.allDone on the persisted items, which is what emits `run.finished`). There is no flag
// an agent can set.
//
//   until: run                  · cleared by a finished run whose source is this hook's `do`
//   until: run:skill:<name>     · cleared by a finished run with that exact source
//
// It stays ONE vocabulary with `guard` on purpose (his rule): the moment fire-until-cleared
// becomes a second kind of hook there are two grammars for one thing, one of them gets a feature
// the other does not, and a hook behaves differently depending on which shelf it was filed on.
// While uncleared, `until` SUSPENDS the guard — at most once per turn, forever. Once cleared the
// ordinary guard applies again, which for `once-per-session` means it is done for good.
function clearedBy(hook = {}) {
  const u = String(hook.until || "").trim();
  if (!u) return "";
  if (u === "run") return String(hook.do || "").trim();
  const m = /^run:(.+)$/.exec(u);
  return m ? m[1].trim() : "";
}

const persists = (hook) => !!clearedBy(hook);

// `cleared` is the session's own record of finished runs: source -> when it went all-done.
// THE TIMESTAMP IS NOT DECORATION. A pass that finished BEFORE the pointer went out is not an
// answer to it — without the compare, a run completed an hour ago would silence a hook that has
// not yet been read once.
function isCleared(hook, ctx = {}) {
  const want = clearedBy(hook);
  if (!want) return false;
  const at = ctx.cleared instanceof Map ? ctx.cleared.get(want) : undefined;
  if (at === undefined) return false;
  const seen = ctx.fired instanceof Map ? ctx.fired.get(hook.name) : undefined;
  return !seen || at >= (seen.firstTs || seen.ts || 0);
}

// ---------------------------------------------------------------------------------------------
// WHO CARRIES IT. A hook is a LIBRARY ENTRY: writing one makes it exist for everybody, and each
// agent switches on the ones that apply to it — exactly how a skill already works, and the same
// reason. You write the procedure once and hand it to whoever needs it, instead of re-creating it
// per agent and then owning six copies that drift.
//
// THE LIST LIVES ON THE AGENT, not on the hook. Both were possible; this one matches the act. You
// enable a hook while standing on an agent's profile, so the press should write to the thing you
// are standing on — one file, one write. ("Which agents carry this hook?" is still answerable; it
// is a scan of a handful of definition files, not a reason to invert the ownership.)
//
// This replaces an earlier `scope:` field that tried to do the same job by TARGETING —
// `agent:<id>` / `project:<code>` / `every-agent`. It had two mechanisms fighting: a targeted hook
// fired whether or not anyone opted in, while `every-agent` required carrying and therefore fired
// for NOBODY, since no definition listed any. A hook that looks correct, appears in the list, and
// silently never runs is the worst failure this system can have. One mechanism now: carried, or
// not. `scope` survives only as the suggestion the editor pre-fills.
function inScope(hook, ctx = {}) {
  return (ctx.carries || []).includes(hook.name);
}

// ---------------------------------------------------------------------------------------------
// Reading. Nothing is cached across calls on purpose right now — the directory is small and the
// only caller is an event emitter that already has an mtime-shaped cache pattern available if this
// ever shows up in a profile. Premature caching here is how an edited hook stops taking effect and
// nobody can work out why.
// ---------------------------------------------------------------------------------------------
function list() {
  let names = [];
  try { names = fs.readdirSync(DIR); } catch { return []; }
  const out = [];
  for (const n of names.filter((f) => f.endsWith(".md"))) {
    const p = path.join(DIR, n);
    let text = "";
    try { text = fs.readFileSync(p, "utf8"); } catch { continue; }
    const { meta, body } = parseFrontMatter(text);
    const name = String(meta.name || n.replace(/\.md$/, "")).trim();
    if (!name || !meta.on) continue; // a hook with no event is not a hook
    out.push({
      name,
      file: p,
      on: String(meta.on).trim(),
      when: meta.when && typeof meta.when === "object" ? meta.when : {},
      scope: String(meta.scope || "every-agent").trim(),
      // `do` is a POINTER — "skill:<name>" or "job:<name>" (targetOf is the grammar). The value is
      // carried verbatim so a future kind (doc:, hook:, run:) needs no change here, only a resolver
      // that understands it.
      do: String(meta.do || "").trim(),
      // WHAT THE JOB IS GIVEN (RFC-067 §3). The one thing a hook could not carry: `when` matches the
      // event payload, and nothing on a hook said *run this WITH these*. It is an object and it is
      // stored as JSON in the front matter, which the small parser already reads — the same way
      // `when` avoided inventing nested-YAML support. Empty for a skill hook, and empty is the
      // honest value rather than an absence: a job that declares no inputs needs none.
      with: meta.with && typeof meta.with === "object" && !Array.isArray(meta.with) ? meta.with : {},
      // context = a pointer arrives and the agent decides. work = something RUNS. The branch is
      // where the trust level changes, so it is recorded explicitly and defaults to the quiet one.
      kind: String(meta.kind || "context").trim(),
      // THE FIRE RATE. `rate` is the name for what this holds — how often the hook may fire at
      // all, which is a different axis from `when`'s condition. `guard` is the old spelling and is
      // still read, so the hooks already on disk keep working.
      rate: String(meta.rate || meta.guard || "").trim(),
      guard: String(meta.rate || meta.guard || "").trim(),
      // RFC-012, both of them configuration beside `guard` rather than new species of hook.
      // `until` — keep firing until the system observes the procedure ran.
      // `deliver` — "now" or "turn-end"; empty means the default for this event (see deliverAt).
      until: String(meta.until || "").trim(),
      deliver: String(meta.deliver || "").trim(),
      enabled: meta.enabled === false ? false : true,
      // WHO WROTE IT. Added when the authoring tool was built, and deliberately BEFORE it, because
      // every hook already on disk when a writer starts is a hook nobody can attribute afterwards.
      // "user" = the operator, through the window. "agent:<slot>" = an agent, through its tool.
      // An empty author means hand-written before attribution existed, and is treated as the
      // operator's: an agent may not overwrite one, which is the conservative reading.
      author: String(meta.author || "").trim(),
      note: body.trim(),
    });
  }
  return out;
}

const forAgent = (ctx = {}) => list().filter((h) => h.enabled && inScope(h, ctx));

// ---------------------------------------------------------------------------------------------
// FIRING.
//
// This is called from `emit()` — from EVERY emitted event — which is the design working as
// intended: observability and hookability are the same surface, so anything the feed can draw is
// something a hook can attach to, with no per-moment integration anywhere.
//
// It also means this sits on the hottest path in the harness, so the shape matters more than the
// cleverness. An INDEX keyed by event name, rebuilt only when the directory's mtime moves:
//   - no hooks wired at all  -> one Map lookup on an empty Map, and out
//   - hooks wired elsewhere  -> one Map lookup that misses, and out
//   - a hook on this event   -> the declarative `when` runs, which is a handful of string compares
// The thing we are refusing to do is `list()` per event — readdir + readFile + parse per emit is
// precisely the read-a-file-per-event shape that cost a day of CPU and a jammed main process.
// ---------------------------------------------------------------------------------------------
let INDEX = null;
let INDEX_AT = 0;

const dirStamp = () => {
  try { return fs.statSync(DIR).mtimeMs; } catch { return 0; }
};

function index() {
  const st = dirStamp();
  if (INDEX && st === INDEX_AT) return INDEX;
  const byEvent = new Map();
  for (const h of list()) {
    if (!h.enabled) continue;
    if (!byEvent.has(h.on)) byEvent.set(h.on, []);
    byEvent.get(h.on).push(h);
  }
  INDEX = byEvent;
  INDEX_AT = st;
  return INDEX;
}

// A hook that fires forever is a context leak, so a guard is checked before anything is delivered.
// `fired` is the caller's own state — one per session — so a guard can never leak across sessions.
//   once-per-session  · fires once, then never again for this session
//   cooldown:<sec>    · at most once every N seconds
//
// `until` (RFC-012) sits in FRONT of the guard rather than beside it. While a persisting hook is
// uncleared the guard is suspended and the only limit is one per turn — a hook that matched three
// events inside one turn is one pointer, not three. The turn number is the caller's (the session
// counts its own yields); without it "one per turn" would silently mean "no limit".
// ── THE FIRE RATE ───────────────────────────────────────────────────────────────────────────
// His decomposition, and it was one field doing two jobs. `when` is a CONDITION — what must be
// true right now. The rate is a fact about this hook and this agent OVER TIME — how often it may
// fire at all — and the two are orthogonal: "past 60%" and "at most once a day" compose without
// interfering, which is the test that they were ever separate axes. `guard` is the old name and
// still reads; `rate` is what it is.
//
// EVERY ONE OF THESE TAKES A COUNT. `2-per-day` is the same family as `once-per-day` with the
// budget turned up; `once-per-X` is the n=1 spelling and stays the one nearly every hook wants.
//
// THREE FAMILIES, because people mean all three and only two existed:
//   cooldown:<duration>  sliding — "no sooner than N since the last fire". How you say twice-weekly.
//   once-per-day|week|month  CALENDAR — once within each period, however the periods fall. Fire at
//                            11pm Monday and a sliding day blocks all Tuesday daytime; "once per
//                            day" does not, and the calendar one is what the words mean.
//   once-per-rise        EDGE — once per CROSSING of its own `when`, re-armed when the condition
//                            goes false again. Neither a clock nor a calendar: a fact about the
//                            condition's shape.
//   once-per-compaction  THE SAME EDGE, named for what the human means (his correction,
//                            2026-10-18: "what the fuck is a rise… I said once per compaction, it
//                            sounds better"). For a usage hook the fall IS the compaction, so the
//                            two words are one behaviour — this one says it in the reader's unit.
//
// WHY THE EDGE FAMILY EXISTS (found 2026-10-12, from his report: *"two times in a row context
// maintenance did not fire"*). `context-maintenance` is `on: usage, when: pct >= 60` with
// `once-per-session`. It fired at the first crossing and then NEVER AGAIN for that session's whole
// life: the pass runs, he compacts, the window drops to 25%, it climbs back past 60% — and the
// guard eats every one of those crossings, silently, forever. `s.hooksFired` is created once at
// session birth and nothing clears it, not even a compaction.
//
// The old rates could not express it. A clock re-fires at sustained high usage whether or not
// anything changed; a calendar is blind to the window entirely. `once-per-session` was always
// standing in for ONCE PER CONTEXT, and that proxy broke the moment sessions started outliving
// their windows — which is now normal. A threshold hook wants to fire once per crossing, which is
// hysteresis, which needs the FALL to be observed. That is the whole mechanism: see fire().
//
// AND IT IS PERSISTED, which is the bug the rest of this fixes. Fire history lived in a Map created
// per session, so every rate longer than one session's life silently degraded to once-per-session —
// a 3.5-day cadence in a session restarted daily fired daily. `once-per-session` was the only one
// that ever worked, because it is the only one whose scope IS the thing it was stored in.
const STATE_FILE = path.join(os.homedir(), ".autobot", "hooks-fired.json");

// A RATE IS A NUMBER AND A TIME CATEGORY — his decomposition, 2026-11-07: *"you can hear the
// components: a number per a… and a selector for a time category — session, crossing, whatever.
// What if I said twice per day?"* It could not be said. The count was welded into the word `once`,
// so every named rate meant exactly one fire per window and a BUDGET had no spelling at all. The
// nearest thing was a sliding `cooldown:12h`, which is a different promise: spacing forbids 9am and
// 10am, where "twice per day" allows them. `once-per-X` is still written and read everywhere — it
// is `1-per-X`, which is why nothing on disk had to change.
const PER_FAMILY = { session: "session", rise: "edge", compaction: "edge", hour: "cal", day: "cal", week: "cal", month: "cal" };
const RATE_FORMS = /^((once|[1-9]\d*)-per-(session|rise|compaction|hour|day|week|month)|cooldown:.+)$/;

/**
 * THE ONE PLACE A RATE IS READ. Four families, and what each needs kept is different: a session
 * budget is counted in the session's own map, an edge budget in that same map (the fall clears it),
 * a calendar budget needs a count INSIDE a bucket on disk, and a cooldown needs only the last fire.
 * Returns null for anything unreadable — and the callers treat null as BLOCKED, never as open.
 */
function parseRate(g) {
  const s = String(g == null ? "" : g).trim();
  if (!s) return null;
  if (s.startsWith("cooldown:")) return { family: "cooldown", n: 1, cat: "", ms: parseDur(s.slice("cooldown:".length)) };
  const m = /^(once|[1-9]\d*)-per-([a-z]+)$/.exec(s);
  const family = m && PER_FAMILY[m[2]];
  if (!family) return null;
  const n = m[1] === "once" ? 1 : Number(m[1]);
  if (!Number.isInteger(n) || n < 1) return null;
  return { family, n, cat: m[2], ms: 0 };
}

// Durations people write: 30m, 24h, 3d12h, 2w — and bare digits, which `cooldown:` has always
// meant as SECONDS, so old hooks keep their meaning.
function parseDur(s) {
  const t = String(s || "").trim().toLowerCase();
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t) * 1000; // legacy: bare seconds
  if (!/^(\d+(ms|s|m|h|d|w))+$/.test(t)) return NaN; // NaN is "malformed", never "no limit"
  const U = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  let ms = 0;
  for (const [, n, u] of t.matchAll(/(\d+)(ms|s|m|h|d|w)/g)) ms += Number(n) * U[u];
  return ms;
}

const rateOf = (hook) => String((hook && (hook.rate || hook.guard)) || "").trim();

// THE EDGE FAMILY, IN ONE PLACE. `once-per-compaction` is his word for `once-per-rise` and the two
// are one behaviour — but the pair was enumerated at four separate sites and his spelling was
// missing from two of them: the falling edge in fire() (so it never re-armed, degrading silently to
// `once-per-session`) and the no-`when` refusal at the writing door (so the one shape that cannot
// work was accepted). An alias checked in some branches and not others is worse than no alias.
const isEdgeRate = (g) => {
  const r = parseRate(g);
  return !!r && r.family === "edge";
};

function readFiredState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) || {}; } catch { return {}; }
}
function writeFiredState(st) {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2));
  } catch {}
}
// The key is the AGENT and the hook: a shared hook carried by three agents has three cadences,
// not one, or the first agent to fire would silence the other two for a week.
const firedKey = (hook, ctx) => `${ctx.agentId || ctx.projectCode || "anon"}|${hook.name}`;

// Which calendar bucket a moment falls in — local time, because "twice per day" means his day.
// Takes the CATEGORY (`hour` | `day` | `week` | `month`), so the bucket does not have to be derived
// from the whole rate string and a new count cannot change which bucket an old rate lands in.
function periodKey(cat, ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  if (cat === "month") return `${y}-${d.getMonth() + 1}`;
  if (cat === "week") {
    // ISO-ish week number is overkill; days-since-epoch over 7 is stable and monotonic
    const days = Math.floor((ts - d.getTimezoneOffset() * 60000) / 86400000);
    return `w${Math.floor(days / 7)}`;
  }
  const day = `${y}-${d.getMonth() + 1}-${d.getDate()}`;
  return cat === "hour" ? `${day}-${d.getHours()}` : day;
}

function rateAllows(hook, fired, ctx = {}) {
  const seen = fired instanceof Map ? fired.get(hook.name) : undefined;
  if (persists(hook) && !isCleared(hook, { ...ctx, fired })) {
    return !seen || seen.turn !== ctx.turn;
  }
  const g = rateOf(hook);
  if (!g) return true;
  // A MALFORMED RATE BLOCKS, IT DOES NOT OPEN. The old default was "an unknown guard is a typo,
  // not a lock" — sane for a `when`, backwards for a rate: `cooldown:2w` parsed as nothing and
  // meant no limit at all, so the hook you slowed down fired every time instead. Loudest possible
  // failure is refusal at the writing door (see the save gate); this is the belt for anything
  // already on disk.
  const r = parseRate(g);
  if (!r) return false;

  // THE BUDGET IS A COUNT, AND THE SESSION'S MAP ALREADY KEEPS ONE — `fire()` increments `count`
  // on every delivery, so a session or edge budget needs no new storage: fires so far < allowance.
  // n=1 is the old `!seen`, exactly.
  if (r.family === "session" || r.family === "edge") return ((seen || {}).count || 0) < r.n;
  // ARMED UNTIL IT FIRES; RE-ARMED BY THE FALL. The falling edge is observed in fire(), which
  // deletes the entry when `when` stops matching — so the count above is "fires since the last
  // fall", and a crossing budget falls out of the same arithmetic. Session-scoped on purpose: a
  // fresh session is a fresh context and therefore armed, which is what you want when the harness
  // restarts at 80% full.

  const st = readFiredState();
  const last = st[firedKey(hook, ctx)];
  if (r.family === "cal") {
    if (!last || !last.ts) return true;
    // A NEW BUCKET IS A FRESH ALLOWANCE; inside the bucket, what is left of it. A record written
    // before counts existed carries no `n` and is read as one fire — so an upgrade cannot hand a
    // hook a second fire it had already spent.
    if (periodKey(r.cat, last.ts) !== periodKey(r.cat, Date.now())) return true;
    return (last.n || 1) < r.n;
  }
  if (!Number.isFinite(r.ms) || r.ms <= 0) return false;
  if (!last || !last.ts) return true;
  return Date.now() - last.ts >= r.ms;
}

// Stamped when a pointer is actually HANDED OVER, not when it matched — same reason the receipt is
// written at delivery. Called by the session; a match that is held and then dropped has not spent
// the agent's daily allowance.
function recordFired(hook, ctx = {}) {
  const r = parseRate(rateOf(hook));
  const now = Date.now();
  const key = firedKey(hook, ctx);
  // A HONEST `firedEver`, costed at one write per agent+hook EVER. `hook.carried` wants to say
  // whether a hook ever fired before it was disarmed, and the rate ledger below cannot answer for a
  // hook with no rate (the common case — arc-development has none) because this used to return
  // before writing anything. So stamp `lastFired` ONCE, on the first fire, for every hook; absence
  // of the field then means never-fired rather than merely has-no-rate. Only the first fire writes
  // (prev.lastFired gates it), so a frequent rate-less hook is not a write per tick.
  // NOTHING DURABLE TO REMEMBER for either session-scoped family's COUNT — the session's map holds
  // it, and persisting an edge rate's bucket would be worse than useless (a restart would find it
  // still "fired" and stay silent on a fresh window). That still holds; only `lastFired` is kept.
  if (!r || r.family === "session" || r.family === "edge") {
    const prev = readFiredState()[key];
    if (!prev || !prev.lastFired) {
      const st = readFiredState();
      st[key] = { ...(st[key] || {}), lastFired: now, hook: hook.name };
      writeFiredState(st);
    }
    return;
  }
  const st = readFiredState();
  const prev = st[key];
  // INSIDE THE SAME BUCKET THE COUNT CLIMBS; a new bucket starts at one. `ts` stays the LATEST
  // fire, because that is what both the bucket comparison and a cooldown's gap are measured from.
  const same = r.family === "cal" && prev && prev.ts && periodKey(r.cat, prev.ts) === periodKey(r.cat, now);
  st[key] = { ts: now, lastFired: (prev && prev.lastFired) || now, hook: hook.name, n: same ? (prev.n || 1) + 1 : 1 };
  writeFiredState(st);
}

// HAS THIS HOOK EVER FIRED FOR THIS AGENT — honest, off the `lastFired` stamp above (or a legacy
// rate `ts`), never off mere presence-in-the-ledger. Checks every identity the fire path might
// have keyed under (agentId, the slot/id, projectCode), because the carry knows the agent by its
// definition and the fire knew it by its session envelope, and those are not always the same string.
function firedEver(candidates, hookName) {
  try {
    const st = readFiredState();
    const ids = (Array.isArray(candidates) ? candidates : [candidates]).filter(Boolean);
    return ids.some((id) => {
      const e = st[`${id}|${hookName}`];
      return !!(e && (e.lastFired || e.ts));
    });
  } catch {
    return false;
  }
}

// the old name, kept so nothing that calls it has to care which axis it was asking about
const guardAllows = rateAllows;

// ---------------------------------------------------------------------------------------------
// GIVING A JOB — the one thing that happens between a job hook matching and its pointer going out,
// and the reason it happens HERE rather than in the pointer text: a refusal has to be a fact about
// the fire, not a sentence somebody rendered. The returned hook carries the verdict, so every
// surface downstream — the pointer, the `hook.fired` receipt, a panel — reads one answer instead of
// each re-deriving it and two of them disagreeing.
//
// THE MISSING INPUT IS NAMED AND NOTHING RUNS. This is the requirement RFC-067 §2 calls worthless
// if it is not enforced, and the shape of the enforcement matters as much as its existence:
//
//   - the hook is still RETURNED, carrying its refusal. Dropping it would make a hook that looks
//     correct, appears in every list, and silently never runs — which this file already calls the
//     worst failure the mechanism has. A refusal that reaches nobody is the same failure wearing a
//     better excuse.
//   - no run is opened. `jobs.given` is the only door that opens one and it is behind the same
//     gate, so there can be no run record for a job that was given too little.
//
// THE RUN OPENS ONLY IF THE CALLER NAMED THE SESSION. A run is joined to its continuation by
// (source, session) — that is what lets the agent's own first `worklist.set({ source: "job:<id>" })`
// continue THIS run instead of minting a rival — so a caller that cannot name the session cannot
// honestly open one, and pretending otherwise would mint exactly the orphan corpse it was supposed
// to prevent. With no session the hook still fires and the pointer still tells the agent which
// source to open; the agent's own write is then the birth, through the door that already exists.
function resolveJob(hook, event, ctx) {
  const t = targetOf(hook);
  if (t.kind !== "job") return hook;
  const inputs = hook.with && typeof hook.with === "object" ? hook.with : {};
  // A COPY, ALWAYS. These objects come out of the cached index and are handed to every session that
  // carries the hook; attaching this run's verdict to them would leak one session's refusal into
  // the next match, for everybody.
  let gate = { ok: false, refusal: "", missing: [], declared: [] };
  try {
    const jobs = require("./jobs.cjs"); // lazily — jobs.cjs requires this module
    const session = String(ctx.session || "").trim();
    gate = session ? jobs.given(t.name, { session, inputs, why: whyOf(hook, event), event }) : jobs.check(t.name, inputs);
  } catch (err) {
    gate = { ok: false, missing: [], declared: [], refusal: `The \`${t.name}\` job could not be read, so it was not run: ${String(err && err.message) || err}` };
  }
  // EXPLICIT, NOT A SPREAD OF THE VERDICT. `jobs.check` answers with the whole job record on it —
  // document and worklist included — and spreading that would both overwrite `job` with an object
  // and hang a copy of every job document off every fired hook.
  return {
    ...hook,
    job: t.name,
    with: inputs,
    given: gate.ok === true,
    missing: Array.isArray(gate.missing) ? gate.missing : [],
    declared: Array.isArray(gate.declared) ? gate.declared : [],
    refusal: String(gate.refusal || ""),
    runId: String(gate.runId || ""),
    runSource: String(gate.source || ""),
  };
}

// WHY DID THIS RUN? — the question §4 says you must always be able to answer at 3am, and the hook
// is the only thing that knows. Carried onto the job's own run record at birth.
const whyOf = (hook, event = {}) => `hook "${hook.name}" matched ${event.kind || hook.on}`;

// Which hooks apply to this event, for this agent, right now. Returns [] fast and often.
// `ctx`: { agentId, projectCode, carries: [names opted into], fired: Map, cleared: Map, turn: n,
//          session: the worklist owner a job's run belongs to — absent means no run is opened here }
function fire(event = {}, ctx = {}) {
  const kind = String(event.kind || "");
  // A hook's own receipt is not a hook point. Without this a hook on `hook.fired` would deliver a
  // pointer, which emits a receipt, which fires the hook — an injection loop, at input-queue speed.
  if (!kind || kind === "hook.fired") return [];
  const hooks = index().get(kind);
  if (!hooks || !hooks.length) return [];
  const fired = ctx.fired instanceof Map ? ctx.fired : new Map();
  const out = [];
  for (const h of hooks) {
    if (!inScope(h, ctx)) continue;
    if (!matchesWhen(h.when, event, ctx)) {
      // THE FALLING EDGE — the only place in this file where a NON-match does work. A
      // `once-per-rise` hook is re-armed the moment its condition stops holding, so the next
      // crossing fires. Safe to key on "being in this loop": `hooks` came from
      // `index().get(kind)`, so every hook here is `on` this event kind, and a usage hook can
      // never be re-armed by some unrelated event that simply lacks a `pct` field.
      if (isEdgeRate(rateOf(h))) fired.delete(h.name);
      continue;
    }
    if (!guardAllows(h, fired, ctx)) continue;
    const prev = fired.get(h.name);
    const now = Date.now();
    // `firstTs` is what isCleared() compares a finished run against, so it must survive every
    // later fire — a persisting hook rewrites this record every turn, and overwriting the first
    // sighting would make "the run finished after the pointer went out" unanswerable.
    fired.set(h.name, { ts: now, firstTs: prev ? prev.firstTs || prev.ts : now, turn: ctx.turn, count: ((prev || {}).count || 0) + 1 });
    // A SKILL HOOK IS UNTOUCHED BY THIS AND PAYS NOTHING FOR IT — resolveJob returns the same
    // object it was handed unless `do` names a job, so the hot path is one regex on a string the
    // index already parsed.
    out.push(resolveJob(h, event, ctx));
  }
  return out;
}

// THE POINTER, AS TEXT. A hook delivers a pointer and never a payload — this is the whole of what
// reaches the model, and it is deliberately small enough to read in one breath. It rides the same
// wrapper convention as a cross-session message (`<context-hook …>`), so the pump can recognise it
// and the feed can draw it as a thing that HAPPENED rather than as words the human typed.
function pointerText(hook, event = {}, identity = {}) {
  // CONTENT IS NOT POINTED AT, IT IS HANDED OVER — the one branch the subscription merge needs, and
  // it is this shape for the same reason the job branch below it is: what changes is not a noun in
  // a sentence, it is whether the agent may decline. Everything under this line is written for
  // something optional. Rendering lives in context.cjs (the store's caps and the human's wrapper
  // are its rules, not this file's); an empty string means the target is gone, and the caller
  // delivers nothing rather than an empty message.
  if (isContent(hook)) {
    try { return require("./context.cjs").contentDelivery(hook, event, identity); } catch { return ""; }
  }
  // A JOB IS GIVEN, SO ITS POINTER IS NOT THE SKILL POINTER WITH A NOUN SWAPPED. Everything below
  // this branch is built for something the agent may decline — "it is a pointer, not an
  // instruction", "ignore it if it does not apply" — and that paragraph handed to an assigned job
  // is a licence to drop work nobody else is going to do. The template is his and it says what it
  // says; a job gets its own text rather than a flag that quietly reverses the meaning of his.
  if (isJob(hook)) return jobPointerText(hook, event);
  const what = hook.do ? `The \`${String(hook.do).replace(/^skill:/, "")}\` skill applies here.` : "";
  const note = hook.note ? `\n${hook.note}` : "";
  // THE TEXT FOLLOWS THE TIMING, and the old text is the evidence that the timing was wrong. It
  // read "finish what you are doing first — anything the human asked for comes before this",
  // because a pointer used to land beside a message the human had just sent and an agent that took
  // it as the next instruction did housekeeping instead of answering them. That deferral is now
  // structural: a turn-end pointer arrives when there is nothing left to defer to, so repeating the
  // apology would be telling the agent to postpone a moment that has already waited for it.
  //
  // An in-turn pointer still gets the old sentence, and still needs it, for the old reason.
  const atEnd = deliverAt(hook) === "turn-end";
  // TWO DOORS, NOT THREE — and the words that say so are HIS FILE, not this code. His question,
  // and it had no good answer: *"why is the wrapper text requiring me to refresh and not something
  // I can see and easily change?"* Every other layer that reaches every agent is already a file he
  // owns — presence.md says where you are, system-context.md says how to be, both read at session
  // open so an edit needs no rebuild. This text reaches every agent on every hook fire and was the
  // one such layer buried in a source file behind a shell relaunch. Same mold now, one step
  // further: read at FIRE time, so an edit lands on the very next pointer instead of the next boot.
  // The built-in below is the fallback, not the definition.
  //
  // TWO DOORS, NOT THREE. "A pointer, not an instruction — ignore it if it does not apply" was
  // read by an agent (buAPI, 2026-09-30) as licence for a THIRD option: do a proportionate
  // version, the spirit without the ceremony. It hand-rolled context-maintenance — two notes and
  // a tidy worklist — and skipped the stale-ordered `list` pass, which is the only step that
  // finds notes nobody would think to search for. Running the real procedure afterwards turned up
  // a note in `system` scope, read by every agent, describing a world that no longer exists.
  // That is the whole case for naming the third door and shutting it: the value of a procedure is
  // the steps you would not have thought of, so a subset is not a smaller version of it.
  const orNot =
    `There is no third option: if it applies, INVOKE the skill — do not hand-roll a subset, ` +
    `because what you would leave out is exactly what you do not know is in there. If it does ` +
    `not apply, say so in one line and carry on.`;
  // `when` is TIMING ONLY — `orNot` is a separate paragraph the template places itself, or the
  // fallback appends. Having it in both is how it printed twice the first time this ran.
  const when = atEnd
    ? `You have just handed the turn back, so nothing is waiting on you — this is the moment to ` +
      `act on it if it applies. It is still a pointer, not an instruction: ignore it if it does not.`
    : `Finish what you are doing first — anything the human asked for comes before this. ` +
      `This is a pointer, not an instruction: pull the skill when you reach a natural stopping ` +
      `point if it applies, and ignore it if it does not.`;
  // A PERSISTING HOOK SAYS SO. Otherwise the agent reads the same pointer three turns running as a
  // malfunction, when it is the mechanism: it comes back because the procedure has not run yet.
  const again = persists(hook)
    ? `\nThis one persists: it returns every turn until a run with \`source: "${clearedBy(hook)}"\` ` +
      `has every item done. The run record is what clears it — saying it is handled does not.`
    : "";
  const kind = event.kind || hook.on;
  const body = pointerTemplate()
    ? pointerTemplate()
        .replace(/\{\{event\}\}/g, kind)
        .replace(/\{\{what\}\}/g, what)
        .replace(/\{\{note\}\}/g, hook.note ? String(hook.note) : "")
        .replace(/\{\{when\}\}/g, when)
        .replace(/\{\{again\}\}/g, again.replace(/^\n/, ""))
        // a placeholder that resolved to nothing must not leave a blank line behind
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : `A context hook fired: **${kind}**. ${what}${note}\n${when}\n\n${orNot}${again}`;
  return `<context-hook name="${hook.name}" on="${kind}">\n${body}\n</context-hook>`;
}

// THE JOB POINTER. Two shapes, and which one you get is a fact decided at fire time (resolveJob),
// not a judgement made here.
//
// THE REFUSAL, when the job was given less than it declared: it names the job, names what was
// missing, and says nothing ran. It goes to the agent rather than to a log because the agent is the
// one in a conversation with the human — a refusal in a file is a silence with extra steps. And it
// tells the agent NOT to improvise the missing value, because an agent handed an incomplete job and
// an idle moment will fill the gap helpfully, which is the exact failure part 2 exists to stop.
//
// THE GIVING, otherwise: the job's name, what it was given, and the source its run must carry. No
// procedure text — the document is loaded whole, by name, and copying any of it here would be a
// second copy of the instructions to drift from the first.
function jobPointerText(hook, event = {}) {
  const kind = event.kind || hook.on;
  const name = targetOf(hook).name;
  const wrap = (body) => `<context-hook name="${hook.name}" on="${kind}">\n${body}\n</context-hook>`;
  const note = hook.note ? `\n\n${String(hook.note).trim()}` : "";

  if (hook.refusal)
    return wrap(
      `A job was handed to you by the \`${hook.name}\` hook on **${kind}**, and it was REFUSED.\n\n` +
        `${hook.refusal}\n\n` +
        `Do not fill in the missing value and do not run a reduced version of the job: a job given ` +
        `less than it declared is a refusal, not a smaller job. Say in one line that it was refused ` +
        `and what was missing, so whoever wired the hook can fix its \`with:\`, and carry on.${note}`
    );

  const inputs = hook.with && typeof hook.with === "object" ? hook.with : {};
  const given = Object.keys(inputs).length
    ? `It was given:\n${Object.entries(inputs).map(([k, v]) => `- \`${k}\`: ${JSON.stringify(v)}`).join("\n")}`
    : `It was given no inputs, and declares none.`;
  const run = hook.runId
    ? `Its run is already open as \`${hook.runSource}\` — write your plan to the worklist with ` +
      `\`source: "${hook.runSource}"\` and it continues that same run rather than starting a second one.`
    : `Open its run before you start: write your plan to the worklist with ` +
      `\`source: "job:${name}"\`. That run closing is the only thing that records the job as done.`;

  return wrap(
    `The \`${name}\` job has been GIVEN to you on **${kind}**.\n\n` +
      `A job is not a suggestion and there is no proportionate version of it: load the document ` +
      `whole by name and follow it, including its bounds. If you cannot load it, say so — do not ` +
      `reconstruct it from its name.\n\n${given}\n\n${run}${note}`
  );
}

// HIS FILE, READ AT FIRE TIME (see the note in pointerText). The comment block at the top is for
// him, not for the agent — it is how the placeholders are documented where they are edited, so it
// is stripped on the way out. No caching on purpose: a hook fires rarely and an edit that needs a
// restart to take effect is the thing this replaced.
const POINTER_FILE = path.join(os.homedir(), ".autobot", "hook-pointer.md");
function pointerTemplate() {
  try {
    return fs.readFileSync(POINTER_FILE, "utf8").replace(/<!--[\s\S]*?-->/g, "").trim();
  } catch {
    return ""; // no file, or unreadable — the built-in text stands
  }
}

// ---------------------------------------------------------------------------------------------
// Writing. A hook is a FILE, same as a skill or a doc — so it can be edited in the window, read in
// a terminal, diffed, and copied between machines without a database in the middle. The front
// matter is regenerated from the record rather than patched, so the file always reflects the
// fields we actually support; the body (the human note) is preserved verbatim.
// ---------------------------------------------------------------------------------------------
const slug = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");

function save(rec = {}) {
  const name = slug(rec.name);
  if (!name) throw new Error("a hook needs a name");
  if (!String(rec.on || "").trim()) throw new Error("a hook needs an event to fire on");
  // A MALFORMED RATE IS REFUSED HERE, where somebody is watching. `cooldown:2w` used to save
  // cleanly, read back cleanly, and fire every single time — a hook you slowed down becoming the
  // noisiest thing in the system, silently. The vocabulary is checked at the writing door for the
  // same reason the event name is.
  const rateIn = String(rec.rate || rec.guard || "").trim();
  if (rateIn) {
    if (!RATE_FORMS.test(rateIn))
      throw new Error(
        `a rate is a COUNT and a TIME CATEGORY — <n>-per-session | rise | compaction | hour | day | ` +
          `week | month ("2-per-day" is twice a day, "once-per-X" is the n=1 spelling) — or ` +
          `cooldown:<duration> for a sliding gap instead of a budget. Got "${rateIn}"`
      );
    // A RISE WITH NO CONDITION CAN NEVER FALL, so it degenerates silently into
    // `once-per-session` — which is precisely the bug this rate was added to fix, wearing the new
    // name. Refused here, where somebody is watching, rather than discovered months later from a
    // hook that looks correct and fired once.
    if (isEdgeRate(rateIn) && !(rec.when && typeof rec.when === "object" && Object.keys(rec.when).length))
      throw new Error(
        `${rateIn} is once per CROSSING of a condition, so it needs a \`when\` to cross. ` +
          `With nothing to go false it could never re-arm and would mean once-per-session — the ` +
          `exact failure it exists to end. Give it a \`when\`, or use a different rate.`
      );
    if (rateIn.startsWith("cooldown:")) {
      const ms = parseDur(rateIn.slice("cooldown:".length));
      if (!Number.isFinite(ms) || ms <= 0)
        throw new Error(
          `"${rateIn}" is not a duration I can read. Write it like 30m, 24h, 3d12h, 2w ` +
            `(bare digits still mean seconds). A rate that cannot be parsed would either block ` +
            `forever or not at all, and both are worse than this refusal.`
        );
    }
  }
  // A CONDITION WITH AN OPERATOR I DO NOT KNOW IS REFUSED HERE. Same door, same reason as the rate
  // and the event name: testOne() correctly refuses an unknown operator at fire time, which turns a
  // typo into a hook that is false forever and looks perfect in every list.
  {
    const bad = checkWhen(rec.when, rec.on);
    if (bad) throw new Error(bad);
  }
  // A CONTENT POINTER IS CHECKED AGAINST THE SAME GATE A SUBSCRIPTION IS — it must resolve, and it
  // must be under the per-item cap. The cap is not a nicety: content is INJECTED, so a hook with a
  // 4000-char note behind it spends that on every carrier at every match, and nobody who reads the
  // hook file would see the size. context.cjs owns the refusals so there is one wording.
  {
    const t = targetOf(rec);
    if (CONTENT_KINDS.has(t.kind)) require("./context.cjs").checkContent(String(rec.do || "").trim(), null);
  }
  const inputs = rec.with && typeof rec.with === "object" && !Array.isArray(rec.with) ? rec.with : {};
  // A HOOK THAT POINTS AT A JOB IT CANNOT GIVE WHAT THE JOB DECLARED IS REFUSED HERE, where
  // somebody is watching — the same move as the event name and the rate, and for the same reason.
  // The fire-time check is the one that must never be skipped, but a hook that will refuse on every
  // single match is broken at the moment it is written, and finding that out at 3am from a feed row
  // is strictly worse than finding it out now. (RFC-067 §9: register anything; assigning something
  // without its contract is what to refuse.)
  //
  // ONLY WHEN THE JOB ALREADY EXISTS. A hook written before its job is not an error — the job may
  // be authored afterwards, and refusing would make the two orderings behave differently.
  {
    const t = targetOf(rec);
    if (t.kind === "job" && t.name) {
      // lazily, and in a try: jobs.cjs requires THIS module, so a top-level require would be a
      // cycle, and a hook must still be writable if the job store is unreadable.
      let gate = null;
      try {
        const jobs = require("./jobs.cjs");
        if (jobs.get(t.name)) gate = jobs.check(t.name, inputs);
      } catch {}
      if (gate && !gate.ok)
        throw new Error(
          `the "${t.name}" job must be given ${gate.missing.map((n) => `\`${n}\``).join(", ")} — ` +
            `put ${gate.missing.length === 1 ? "it" : "them"} in this hook's \`with:\`. It declares: ` +
            `${gate.declared.join(", ")}. A hook that cannot supply what a job requires would refuse on every match.`
        );
    }
  }
  fs.mkdirSync(DIR, { recursive: true });
  const when = rec.when && typeof rec.when === "object" ? rec.when : {};
  const lines = [
    "---",
    `name: ${name}`,
    `on: ${String(rec.on).trim()}`,
    `when: ${JSON.stringify(when)}`,
    `scope: ${String(rec.scope || "every-agent").trim()}`,
    `do: ${String(rec.do || "").trim()}`,
    `kind: ${String(rec.kind || "context").trim()}`,
  ];
  // Written only when there is something to give, so a skill hook's file does not carry an empty
  // object explaining nothing — the same rule `until` and `deliver` follow.
  if (Object.keys(inputs).length) lines.push(`with: ${JSON.stringify(inputs)}`);
  if (rec.author) lines.push(`author: ${String(rec.author).trim()}`);
  // written under its real name; `guard` is read on the way in but never written on the way out,
  // so a hook edited once migrates itself and there is only ever one spelling on disk
  const rateWritten = String(rec.rate || rec.guard || "").trim();
  if (rateWritten) lines.push(`rate: ${rateWritten}`);
  // Written only when set, so a file says what was CHOSEN — an explicit `deliver: turn-end` on
  // every hook would make the default invisible and the two indistinguishable in a diff.
  if (rec.until) lines.push(`until: ${String(rec.until).trim()}`);
  if (rec.deliver) lines.push(`deliver: ${String(rec.deliver).trim()}`);
  if (rec.enabled === false) lines.push("enabled: false");
  lines.push("---", "", String(rec.note || "").trim(), "");
  const file = path.join(DIR, `${name}.md`);
  fs.writeFileSync(file, lines.join("\n"));
  // A RENAME IS A MOVE, NOT A COPY. Without this an edited name leaves the old file in place and
  // the hook silently fires twice under two names — the kind of duplicate that is invisible until
  // it is injecting context you never wired.
  const was = slug(rec.wasName);
  if (was && was !== name) { try { fs.unlinkSync(path.join(DIR, `${was}.md`)); } catch {} }
  // THE WRITER INVALIDATES THE CACHE, because the directory's mtime does not move when a file
  // inside it is REWRITTEN — only when one is added or removed. Found while wiring `with:` (2026-10-04):
  // editing an existing hook left `index()` serving the version from before the edit, so the hook kept
  // firing on its old condition, with its old `do`, with its old inputs, until something unrelated
  // happened to touch the folder. Exactly the failure the no-caching note on list() warns about,
  // one layer down — and invisible, because every surface reads list() and agreed with the edit.
  INDEX = null;
  return list().find((h) => h.name === name) || null;
}

// A hook can only attach to a moment the system really emits — checked at the WRITING door
// rather than the firing one, because a hook on an event that never happens is silent, appears
// correct in every list, and is the worst failure this mechanism has.
// WHO MAY OVERWRITE WHAT. This lives here and not in the tool, because there is already more than
// one writing door — the window and an agent's tool today, an app through the bridge later — and a
// rule that lives in one door is a rule the other doors do not have. The operator owns everything,
// because they are the operator. Everyone else may edit only what they wrote, which is the whole
// reason `author` exists: it makes the check evidence rather than good manners. An unattributed
// hook was hand-written before authors were recorded and reads as the operator's — the
// conservative side of the ambiguity, and the side that cannot lose someone's work.
function mayWrite(existing, author) {
  if (!existing) return true;
  if (author === "user") return true;
  return !!author && existing.author === author;
}

// ...EXCEPT THE BODY, WHICH IS AGENT CONTEXT AND THEREFORE THE AGENTS' TO CORRECT. A hook's front
// matter is the operator's instrument — what it fires on, who it is suggested for, what it points
// at — and `mayWrite` above keeps it that way. Its BODY is something else: prose INJECTED into
// every carrying agent at the moment the hook matches, read as the most considered thing they
// hold. When the trigger moves and the prose does not, every carrier is handed a false statement
// at the one moment it is acting on it, and the agents are both the only readers and the only
// party in a position to know it has gone wrong.
//
// Measured 2026-12-13: `context-maintenance` fires at `lte: 0` and its body still said "within 0
// points … the 5 is this hook's own margin" — a sentence contradicting itself, delivered to eleven
// carrying agents, sitting uncorrectable for days behind `author: user` while two agents noted it
// as "waits on him". Nothing was waiting on him; the rule had simply made a documentation defect
// unfixable.
//
// So a write that changes ONLY the body is allowed, and the attribution stays with whoever wrote
// the trigger. "Cannot lose someone's work" still holds for everything that makes the hook a hook.
const TRIGGER_FIELDS = ["on", "scope", "do", "kind", "rate", "until", "deliver"];
function isBodyOnlyWrite(existing, incoming) {
  if (!existing || !incoming) return false;
  const norm = (v) => (v == null || v === "" ? "" : String(v).trim());
  if (norm(incoming.name || existing.name) !== norm(existing.name)) return false;
  for (const k of TRIGGER_FIELDS) {
    // An omitted field means "unchanged" at this door — the caller is editing prose, not clearing
    // configuration, and a blank that silently wiped a rate would be exactly the loss this guards.
    if (incoming[k] === undefined) continue;
    if (norm(incoming[k]) !== norm(existing[k])) return false;
  }
  const same = (a, b) => JSON.stringify(a && typeof a === "object" ? a : {}) === JSON.stringify(b && typeof b === "object" ? b : {});
  if (incoming.when !== undefined && !same(incoming.when, existing.when)) return false;
  if (incoming.with !== undefined && !same(incoming.with, existing.with)) return false;
  return true;
}

const isEvent = (name) => EVENTS.some((e) => e.name === String(name || "").trim());

function remove(name) {
  const n = slug(name);
  let gone = false;
  try { fs.unlinkSync(path.join(DIR, `${n}.md`)); gone = true; } catch {}
  // THE RATE RECORD DIES WITH THE HOOK. Found by cleaning up after a probe (2026-10-02): deleting a
  // hook left its entries in hooks-fired.json forever — one line of orphan state per hook anyone
  // ever tried, which nothing swept. His constraint is that nothing accumulates in the background,
  // and the only way to honour that is for the record to be unable to outlive what it describes.
  // Keyed `<agent>|<hook>`, so every agent's record for this hook goes, not just one.
  try {
    const st = readFiredState();
    let touched = false;
    for (const k of Object.keys(st)) if (k.endsWith(`|${n}`)) { delete st[k]; touched = true; }
    if (touched) writeFiredState(st);
  } catch {}
  INDEX = null; // same reason as in save(): the writer invalidates, never the reader's clock
  return gone;
}

module.exports = {
  DIR,
  EVENTS,
  AMBIENT,
  isEvent,
  mayWrite,
  isBodyOnlyWrite,
  TRIGGER_FIELDS,
  list,
  fire,
  pointerText,
  save,
  remove,
  forAgent,
  // RFC-012 — the session asks these two: when to hand a matched pointer over, and what would
  // clear a persisting one. Both are policy, and policy about hooks lives with the hooks.
  deliverAt,
  clearedBy,
  persists,
  isCleared,
  IN_TURN_EVENTS,
  // RFC-067 §3 — `do` names a skill or a job by the same grammar, and this is that grammar. Every
  // reader of `do` goes through it, so "which kind is this pointer" has exactly one answer.
  targetOf,
  isJob,
  // THE SUBSCRIPTION MERGE — a `do` that names content instead of a procedure, and the map from
  // the three moment names to the events they always were. One grammar, one matcher, one ledger.
  isContent,
  CONTENT_KINDS,
  MOMENTS,
  eventForMoment,
  OPS,
  checkWhen,
  // THE MATCHER ITSELF, so a test can assert a `when` against a real event rather than reading the
  // event by eye and reasoning about what would have matched. The difference between a transition
  // condition and a level one is only visible by RUNNING both against two successive events.
  matchesWhen,
  // exported for tests and for the UI's "would this have fired?" preview
  parseFrontMatter,
  matchesWhen,
  inScope,
  guardAllows,
  rateAllows,
  recordFired,
  firedEver,
  parseDur,
  RATE_FORMS,
  parseRate,
};
