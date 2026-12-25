// RFC-073 §3.1 — WHAT THE GRAMMAR IS, as data. Which blocks register a document, and which attribute
// is a block's ANSWER. This is the list RFC-053 said there must be one of; it lived in SystemView's
// `registry.js` beside the React components, and the components are rightly the app's while this is
// not. An app's `registry.js` maps a name to a component. This maps a name to what it MEANS.
//
// Declarative on purpose: a fourth kind of document, or a sixth firing block, is a line here and
// nowhere else. Nothing below is a function of anything but the name.

// A REGISTRATION LEAF makes a document self-describing (RFC-072 for `::arc`; this RFC adds the other
// two). `id` is the identity — the number travels, the kebab title after it is cosmetic. `arc=` on
// an RFC is the one relationship the registry holds, because "what is being built for this arc" is
// a question the system should answer without a grep.
const REGISTRATION = {
  // AN ARC CAN SERVE AN OBJECTIVE TOO (his design, 2026-11-16): a child arc carries
  // `arc=<PARENT>-O-<name>` on its own leaf and attaches as a PLAN, exactly as an RFC does —
  // decomposition of one multi-piece objective, the same derivation one level up. Without the
  // relation here the attr is parsed and thrown away, so the attachment never reaches the row
  // and nothing downstream can see it.
  arc: { kind: "arc", id: "id", relation: "arc" },
  rfc: { kind: "rfc", id: "id", relation: "arc" },
  report: { kind: "report", id: "id" },
  // A gap is written INTO ANOTHER PROJECT'S repo by the agent who hit it there — a bug, or a
  // feature that project is missing, found doing work that needed it. Not the owner's own note
  // (that is the board); a message from outside, filed where the fix lives. The body may be one
  // line: a gap needs only its leaf and its completion (`resolved=`).
  // AND A GAP CAN SERVE AN OBJECTIVE (2026-11-17, the third kind through the same door): some
  // objectives are mostly a bug that needs to die, so `arc=<ARC>-O-<name>` on a gap's leaf
  // attaches it as a plan — resolved is its settled.
  // `carry` names scalar leaf attributes kept verbatim on the row (beyond `id`/`relation`). `by` is
  // the FILER — a gap is a message from outside and the receiver answers SOMEBODY; dropping it (as
  // the row did until G-46) left the sender legible only in `Gap.js` and invisible to every list,
  // route and audit. A carried attribute reaches the row only if `registry.cjs` FIELDS whitelists it
  // AND `registerParsed` hands it to `upsert` — the whitelist is the floor, the caller is the door.
  gap: { kind: "gap", id: "id", relation: "arc", carry: ["by"] },
};

// WHAT DONE MEANS, PER KIND (RFC-073 §1.4). The parse yields done-ness like any other answer;
// nothing in the registry says it.
//
// THE FOUR WINDOWS ARE GONE — arc 30, rfc 30, gap 14, report 7 — and RFC-076 §4.6 is why.
//
// They were *"days a completed document stays findable in the lists before the sweep writes
// `retired`"*, and under this design that sweep must never exist: **a timer that retires a document
// is a decision nobody made, attributed to nobody, with no reason attached.** Retirement is a hand
// with a reason now, from a closed list, and the reason is the whole point — a clock cannot give
// one. Nothing imported `LIFECYCLE` at any time, so the numbers described a sweep that was never
// built; deleting them is removing a promise the code had already failed to keep, not a feature.
//
// **This amends RFC-073 §2**, which committed to "the sweep job of §4.2" writing `retired`. That
// half is withdrawn. The sweep's OTHER job — re-parsing documents nobody has open — stands.
//
// THE ONE CLOCK THAT SURVIVES IS NOT HERE and is not a window: a report may carry `retain=14d` on
// its own leaf, started by your FIRST OPEN rather than at filing, surfaced by the document itself,
// and divertable by a press. That is per-document and gated on your attention, so it measures
// whether you read the thing rather than what the calendar says. It is slice 6 and it is not built.
const LIFECYCLE = {
  arc: {}, // done when every objective is state=done (and there is at least one)
  rfc: {}, // done at verdict=; built at a `## STATUS` heading; settled= declared when it stops moving
  gap: { done: "resolved" }, // done when its leaf carries resolved= AND the document carries a proof (§4.5)
  report: {}, // never done — it is a view, it only gets old
};

// A FIRING BLOCK records a decision in the document by writing one attribute. `answer` names it;
// `done` is the value that counts as fired where the attribute is a state rather than a verdict.
// `summary` is the one line a subscriber receives — a block that announces itself knows what it is,
// which is what replaces "412 lines, 3 threads, 1 reply". Result blocks (`cmd`, `run`, `test`,
// `branch`) are NOT here: they write nothing into the document, so there is nothing to detect.
const FIRING = {
  question: {
    answer: "answer",
    summary: (b) => `answered "${b.attrs.answer}" — ${b.label}`,
  },
  approval: {
    answer: "verdict",
    summary: (b) => `${b.attrs.verdict} — ${b.attrs.ask || ""}`.trim(),
  },
  objective: {
    answer: "state",
    done: "done",
    summary: (b) => `${b.attrs.id || "objective"} is done — ${firstLine(b.src)}`,
  },
  // A COMMIT RECORD IS AN ACCOUNT, NOT A DECISION — so it does not fire, and this is the one
  // entry removed from this map rather than added to it.
  //
  // `sha=` is written when a commit that ALREADY HAPPENED is recorded in a document. Nothing is
  // decided by writing it down: the decision was the commit, somewhere else, and the block is
  // bookkeeping that a reader consults rather than news a member has to be woken for. The cost
  // was measured the obvious way — fifteen records added to one report in an evening woke every
  // member of that report fifteen times, for work they already knew about, with the threads
  // untouched. His catch: "these threads aren't even changing, is this still sending you updates
  // for no reason?"
  //
  // WHAT STILL TELLS SOMEBODY THE WORK LANDED is the objective moving to `done`, or a claim being
  // marked — both decisions, both already firing. Nothing is lost by this except the noise.
  // commit: { answer: "sha" } — deliberately absent.
  reply: {
    // a reply has no answer attribute: the block existing is the decision
    answer: null,
    summary: (b) => `${b.attrs.by || "somebody"} replied — ${firstLine(b.src)}`,
  },
  // A claim's mark is news for its audience (c14: `cN met — <statement>`) — met or not met, both
  // are answers; unchecked is the absence this block exists to make visible, so it never fires.
  claim: {
    answer: "state",
    summary: (b) => `${b.attrs.id || "claim"} ${b.attrs.state === "unmet" ? "not met" : b.attrs.state} — ${b.label}`,
  },
  // The registration leaf is also a firing block for ONE kind: a gap completing is news for whoever
  // filed it (c29: `gap resolved — <title>`).
  gap: {
    answer: "resolved",
    summary: (b) => `gap resolved — ${b.attrs.title || b.attrs.id || ""}`.trim(),
  },
};

const firstLine = (src) =>
  String(src || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)[0] || "";

/**
 * EVERY registration leaf among `blocks`, in document order — a document may carry several
 * identities, and each one registers its own row (his design, 2026-10-29: a spec fixture holds a
 * spec leaf as its identity AND the mock leaf it exercises, pressable because the mock has a row).
 * The old rule here — "the first one wins; a document is one thing" — was never a ruling: it was a
 * brainstorm question of his, answered mid-work and mistakenly baked in as doctrine.
 */
function registrationsOf(blocks) {
  const out = [];
  for (const b of blocks || []) {
    const def = REGISTRATION[b.name];
    if (!def || b.kind !== "leaf") continue;
    const id = String((b.attrs || {})[def.id] || "").trim();
    if (!id) continue;
    const reg = { kind: def.kind, id };
    if (def.relation && b.attrs[def.relation]) reg[def.relation] = String(b.attrs[def.relation]).trim();
    // Scalar carry-throughs (e.g. a gap's `by=` filer) — kept verbatim when the leaf carries them.
    for (const attr of def.carry || []) {
      if (b.attrs[attr] != null && String(b.attrs[attr]).trim()) reg[attr] = String(b.attrs[attr]).trim();
    }
    out.push(reg);
  }
  return out;
}

/**
 * WHAT THE PARSE REFUSED, AND WHY — the half that used to be thrown away.
 *
 * `registrationsOf` walks every block and `continue`s past the ones it cannot use. That silence is
 * the defect: a malformed leaf registers nothing and reads exactly like a document that never
 * claimed anything, so the author learns nothing and the row never appears. Measured 2026-10-30 —
 * a report was filed carrying TWO `::report` leaves, one of them unregistered and flagged on screen
 * as "no subtype, no retention", and nothing anywhere said so; the write was parsed, the fault was
 * computed, and the knowledge was discarded.
 *
 * A separate function rather than a changed return, because `registrationsOf` has callers that
 * index and iterate it — a refusal is new information, not a new shape for the old answer.
 */
function refusalsOf(blocks) {
  const out = [];
  for (const b of blocks || []) {
    const def = REGISTRATION[b.name];
    if (!def) continue; // not a registration block at all — nothing was being claimed
    // An INLINE `:report`/`:gap` is prose — a chip pointing at a document, or syntax being QUOTED
    // ("a dead :report chip") — never an attempt to register one. Refusing it re-announced a false
    // fault on every startup sweep: measured 2026-11-24, a spec report whose claim label quoted
    // chip syntax was refused as a malformed leaf at every one of ~9 resuming sessions' sweeps,
    // every restart, since the file was written. Only leaf registers; only a CONTAINER wearing a
    // registration name is the malformed-leaf case worth telling the author about.
    if (b.kind === "inline") continue;
    if (b.kind !== "leaf")
      out.push({ name: b.name, line: Number(b.line) || 0, why: `::${b.name} must be a LEAF — one line, no body` });
    else if (!String((b.attrs || {})[def.id] || "").trim())
      out.push({ name: b.name, line: Number(b.line) || 0, why: `::${b.name} carries no ${def.id}= — nothing to register it as` });
  }
  return out;
}

/** The PRIMARY identity — the first leaf: what the document is when one answer is needed (fires,
 * audiences, teardown-by-identity). The further leaves register too; see registrationsOf. */
function registrationOf(blocks) {
  return registrationsOf(blocks)[0] || null;
}

/** True when a firing block carries its answer — the thing a subscriber would be told about. */
function hasFired(block) {
  const def = FIRING[block.name];
  if (!def) return false;
  if (def.answer === null) return true;
  const v = String((block.attrs || {})[def.answer] || "").trim();
  if (!v) return false;
  return def.done ? v === def.done : true;
}

// ─── WHAT COUNTS AS EVIDENCE — ONE DEFINITION, AND IT IS CONFIGURABLE ──────────────────────────
//
// Every condition in the system that requires evidence reads THIS, so there is one answer to "is
// there proof here" and no kind gets its own private version of it. A gap's `resolved` was the
// first to need it (RFC-076 §4.5); a claim's `met` is the second; a
// report's `spec` subtype will be the third. Configurable because the two halves answer different
// obligations and different conditions demand different halves.
//
// - **spec** — something PRESSES it and it answers, so it can go red on its own. This is what
//   rides the change loop: it keeps being true, or stops being true out loud.
// - **shown** — evidence a human READS. It makes the check easy now and nothing re-runs it, which
//   is exactly right for a claim only an eye can settle and never enough for one a machine can.
const PROOF_KINDS = {
  spec: ["test", "run", "cmd"],
  shown: ["image", "file", "diff", "logs", "branch"],
};

// THE CONTRACT SPECS — the two blocks that assert the published surface, and the ONE definition
// of that set.
//
// NOT `PROOF_KINDS.spec`, which carries `cmd` as well, and the line between them is WHO RE-RUNS
// IT. A test asserts the published surface — the highest level of contract, what SystemLynx
// exists for — and a run re-runs beside it; both are defences the change loop runs with nobody
// remembering to. A cmd is the BEHAVIOURAL tier's own proof: a person presses it, it can run
// anything at any level (a unit test, a grep, a script), and it is true while somebody runs it.
// So a cmd answers "is there evidence in this claim's fold" (met) and never "what does the change
// loop re-run" (settled). Collecting cmds into a headless run would also execute shell he never
// pressed and report it as a passing proof.
const SPECS = ["test", "run"];

/**
 * THE GRABBER. Every runnable spec in a parsed document, as an ADDRESS rather than a copy:
 *
 *   { kind: "test"|"run", label, title, attrs, line, end }
 *
 * Recorded on the registry row at save time (registry.cjs), which is the whole point — the parse
 * already happened to derive the row's state, so every later reader GRABS the inventory out of
 * JSON instead of re-parsing markdown to find blocks somebody already found. The hub's collector,
 * the arc diagram's per-node counts and the drawer's progress all read the same list and none of
 * them carries a markdown parser.
 *
 * The BODY is deliberately not stored. `line`/`end` is an exact span, so a runner slices the file
 * when it is actually about to execute something — a document's text in two places is a document
 * that can disagree with itself, and the registry is an index, not a mirror.
 */
function specsOf(blocks) {
  // WHICH CLAIM A SPEC DEFENDS, by span containment. A spec inside a claim's fold IS that claim's
  // proof, and the two are read together the moment one goes red: "if the proof is wrapped in a
  // claim it should also say its claim… so when something fails I can look at the test and look at
  // the claim." Without it a failing row names a document and a line number and leaves the reader
  // to work out what was being defended.
  //
  // The INNERMOST containing claim wins, so a claim nested inside another attributes the spec to
  // the one that actually holds it.
  const claims = (blocks || []).filter((b) => b && b.name === "claim" && (b.attrs || {}).id);
  const claimOf = (spec) => {
    let best = null;
    for (const c of claims) {
      const from = Number(c.line) || 0;
      const to = Number(c.end || c.line) || 0;
      if (!(Number(spec.line) > from && Number(spec.end || spec.line) <= to)) continue;
      if (!best || from > (Number(best.line) || 0)) best = c;
    }
    // The LINE as well as the id, so a reader can be taken straight to the claim rather than to the
    // document that contains it. An address that only names the file still leaves you scrolling.
    return best ? { id: String(best.attrs.id), line: Number(best.line) || 0 } : { id: "", line: 0 };
  };
  return (blocks || [])
    .filter((b) => b && SPECS.includes(b.name))
    .map((b) => ({
      kind: b.name,
      label: String(b.label || "").trim(),
      title: String((b.attrs || {}).title || "").trim(),
      // THE WHOLE ATTRIBUTE SET, so the inventory is sufficient on its own. Without it a runner
      // would have to go back and read the opening fence to find `project=` — which is parsing
      // markdown to finish a grab, the exact thing this exists to remove.
      attrs: { ...(b.attrs || {}) },
      // The claim this spec defends, or "" when it stands on its own in the document body.
      claim: claimOf(b).id,
      claimLine: claimOf(b).line,
      line: Number(b.line) || 0,
      end: Number(b.end || b.line) || 0,
    }));
}

/**
 * Every block sitting INSIDE a container's own body — ONE definition of "in its fold".
 *
 * A LEAF CLAIM HAS NO BODY, so `from === to` and this is empty — which is the point: a one-line
 * `::claim[…]` cannot carry its proof, so it cannot be met until somebody grows it.
 *
 * Exported because the judges (judges.cjs) ask a finer question than the counts below — *is there a
 * CONTRACT spec in this fold, or only a cmd* — and a second span implementation beside this one is
 * two definitions of containment waiting to disagree about an edge.
 */
function insideOf(blocks, owner) {
  const from = Number(owner.line) || 0;
  const to = Number(owner.end) || from;
  return (blocks || []).filter((b) => b !== owner && Number(b.line) > from && Number(b.end || b.line) <= to);
}

/**
 * Every proof block sitting INSIDE a container's own body, counted by half — and an EMPTY one is
 * not counted, for the same reason `claimProved` does not accept one. Three places in this file
 * asked this question by NAME alone and all three read an empty block as proof; the comment on
 * `specd` below already names the principle — one vocabulary, not a second idea of what counts —
 * and an empty block counting here while paying nothing there would be exactly that second idea.
 */
function proofInside(blocks, owner) {
  const inside = insideOf(blocks, owner).filter(proofBearing);
  return {
    spec: inside.filter((b) => PROOF_KINDS.spec.includes(b.name)).length,
    shown: inside.filter((b) => PROOF_KINDS.shown.includes(b.name)).length,
  };
}

/** Marked met by somebody — and an AGENT's mark carries a statement or it is not a mark. */
function isMarkedMet(claim) {
  const a = claim.attrs || {};
  if (String(a.state || "").trim() !== "met") return false;
  const by = String(a.by || "").trim();
  const note = String(a.note || "").trim();
  // RFC-075's rule: an AGENT's mark (`by=<projectCode>`) with no `note=` counts as UNCHECKED, because
  // a human's press is its own evidence and only an agent's mark owes the statement.
  //
  // AND THE NAME SAID "a project code" WHILE THE MECHANISM SAID "anything at all" — measured
  // 2026-12-22 on buAPI RFC-045 `c-sendemail-is-the-one-door`, an experiential claim HE pressed:
  // `state="met" by="you"`, a `<file>` embed sitting in the fold as its shown evidence, `claimProved`
  // → true, and this function → FALSE. So the document said met, the proof was recognised, and the
  // count called it unproven anyway. `by="you"` is exactly what the window writes for his press; it
  // is not a project code and never was one.
  //
  // THE WINDOW ALREADY HAD THIS RIGHT (`src/atoms/Markdown/claims.js`), which is the part worth
  // noticing: these two runtimes drifted on the MARK rule while `claimKinds` holds the KIND rule for
  // both. One definition was extracted and the one beside it was left typed twice. It belongs in
  // `systemview-plugin/claimKinds` next to the other, and goes there the moment that package's next
  // version is installed here — until then this comment is the pointer, not a second opinion.
  //
  // `by` MAY NAME SEVERAL SIGNERS (`you|buAPI`), split the way the window splits them, so a claim he
  // countersigned alongside an agent is still his press.
  if (!by) return true;
  const signers = by.split(/[|,]/).map((x) => x.trim()).filter(Boolean);
  if (signers.includes("you")) return true;
  return !!note;
}

/**
 * WHAT A CLAIM'S PROOF OWES, by its own declaration — AND THE RULE IS NOT THIS FILE'S.
 *
 * It is shared with the window, which draws the `::claims` bar over the buffer being edited while
 * this derives the registry row off the file on disk. Same question, two runtimes — and when the
 * rule was typed in both places it drifted: the bar read `4/7 met` while the row honestly said `2`.
 * One definition now, in `systemview-plugin/claimKinds`, which belongs to neither side.
 *
 * Three kinds, differing by who answers and how the answer rots: CONTRACTUAL owes a test or run the
 * system re-runs on its own; BEHAVIOURAL owes a command line or above; EXPERIENTIAL owes anything
 * shown, because a claim the human's eye settles still owes evidence — it just does not owe
 * something that re-runs. Silence reads CONTRACTUAL, the strictest, so an author declares their way
 * down in a visible edit and nothing lands in the weak tier by writing nothing.
 *
 * CONTRACTUAL WAS ADDED ABOVE BEHAVIOURAL rather than renamed from it, and the incoherence it ends
 * is this file's own: behavioural was proved by a cmd here while `owed` below flagged the same claim
 * for having no spec — one word demanding a test and accepting a command, so a claim could sit
 * permanently met-but-owed with no way out. Now it is a declaration instead of a trap.
 */
const { normalizeKind, kindOf } = require("systemview-plugin/claimKinds");

/**
 * Which half of the vocabulary this claim's kind asks for — kept because callers read it, and
 * DERIVED rather than decided, so there is still one rule. "spec" is the contractual kind alone:
 * the only one that promised a defence the change loop re-runs.
 */
function proofOwed(claim) {
  return kindOf((claim.attrs || {}).kind).defended ? "spec" : "shown";
}

/**
 * True when a proof block actually CARRIES something — so an empty one cannot pay a claim.
 *
 * `claimProved` used to test a block's NAME alone, which meant an empty `<run></run>` or a bare
 * `<test></test>` satisfied a claim: the mark said met, the fold looked defended, and there was
 * nothing in it to run. Reported by a blind pass of systemview-test's reading this file, and
 * reproduced here before being believed — all four of `<test></test>`, `<run></run>`,
 * `<run project="autobot"></run>` and `<image/>` read proved.
 *
 * WHY THIS IS THE STRUCTURAL QUESTION AND NOT THE OUTCOME ONE, which is the line that keeps the
 * fix honest: whether a block is empty is readable from the document alone. Whether its proof
 * PASSED is not — this host holds no results (`parse.cjs` yields no result field on any path), and
 * answering that here would mean retyping systemview's own rule, which is exactly the duplication
 * that once had the window reading 4/7 met while the row said 2. Empty stays here; outcome does not
 * live in this file at all.
 *
 * AND THE SPLIT BY `kind` IS LOAD-BEARING — a "non-empty body" test would have been catastrophic.
 * Measured: a LEAF carries its content in `label` (`<test>Autobot.Test.ping</test>`,
 * `<file>path</file>`, `<branch>name</branch>`) or in `attrs` (`<image src="shot.png"/>`), and its
 * `src` is ALWAYS empty — so a body check would have marked every leaf proof in the system unproved.
 * A CONTAINER carries its content in the body, and `project=` is metadata rather than content, so an
 * empty `<run>` does not become proof by naming a project.
 *
 * Consistent with `insideOf` above rather than new policy: a leaf claim has no body and so cannot be
 * met until somebody grows it. This says the same thing one level in.
 */
function proofBearing(b) {
  // A CHIP IN A SENTENCE IS A POINTER, AND A POINTER IS NOT EVIDENCE (G-132). `parse.cjs` maps a
  // textDirective to kind `inline`, and position deciding embed-versus-link is the whole design of a
  // chip — so a complete tag pair written mid-prose is a LINK to something, which is exactly what
  // cannot discharge a proof. `I ran <cmd>yarn test</cmd> and it passed.` parses as a `cmd` carrying
  // its sentence as a label, which satisfied every name test in this file: it closed a gap, and it
  // paid a behavioural claim whose only other evidence was nothing.
  //
  // THIS BELONGS HERE AND NOT IN THE TWO CALLERS, because neither of them has ever asked `kind` —
  // the emptiness floor was a second idea of what counts and this is a FIRST one, missing from both.
  // One line here reaches the document's close predicate and every claim's fold at once.
  if (b.kind === "inline") return false;
  if (b.kind === "container") {
    return !!String(b.src || "")
      .replace(/^<[^>]*>/, "")
      .replace(/<\/[^>]*>\s*$/, "")
      .trim();
  }
  if (String(b.label || "").trim()) return true;
  return Object.values(b.attrs || {}).some((v) => String(v == null ? "" : v).trim());
}

/** True when this claim carries the proof its kind owes. */
function claimProved(claim, blocks) {
  const accepts = kindOf((claim.attrs || {}).kind).proof;
  return insideOf(blocks, claim).some((b) => accepts.includes(b.name) && proofBearing(b));
}

/**
 * THE CLAIMS THAT ARE ACTUALLY MET — marked met AND carrying their proof.
 *
 * MARKED IS NOT MET. Measured on RFC-076 the day this landed: 24 of 41 claims marked met, 21 of
 * them with nothing embedded at all, while a green suite that proved most of them ran on every
 * change. The marks were honest and the evidence existed; it simply never became addressable, so
 * every reader had to take one agent's word for something a machine already checked. A rule in a
 * skill could not stop that — it had already been written there — so the CONDITION stops it.
 */
function metClaims(claims, blocks) {
  return (claims || []).filter((c) => isMarkedMet(c) && claimProved(c, blocks));
}

/**
 * THE DERIVED `state` A REGISTRY ROW CARRIES (RFC-073 §1.4) — what the last parse saw, at that
 * time. Never truth: a list of forty documents cannot open forty files per paint, so the row keeps
 * done-ness, verdict, objective counts, approvals waiting and `parsed` — and anything reading it
 * knows it may lag, because `parsed` says when. Wipe it and the next parse rebuilds it.
 */
function deriveState(blocks, kind, source) {
  const all = blocks || [];
  const approvals = all.filter((b) => b.name === "approval");
  // EVERY APPROVAL BLOCK, AND THE WEAKEST ANSWER WINS (RFC-076 §4.1). This read `approvals[0]` —
  // the first block in the file and no other — so a document carrying a design approval and a
  // claims-completeness approval reported whichever happened to be typed first. RFC-075 carries
  // two, RFC-076 carries two, and RFC-076's own row read `verdict: approved` beside
  // `approvals: 1` — approved off one block while another waited. Not a preference: a defect.
  //
  // A REJECTION ANYWHERE IS THE ANSWER, because one reviewer saying no is the decision; and
  // `approved` needs them ALL to carry one, which is what "every approval block approved" means.
  // `verdicts.length` is the floor — every-of-nothing is true, so without it a document with no
  // approval block at all would read approved for free. That empty set is the case this gets
  // wrong by default, which is why the floor is written before the `every`.
  // ONE DEPARTURE FROM §4.1's SNIPPET, AND IT IS §2's TABLE THAT DECIDES IT. The snippet reads
  // `verdicts.every(Boolean)` — every block carrying SOMETHING — while §2's RFC table and §9's
  // commitment both say *"every approval block carries `verdict=approved`"*. Under `Boolean` a
  // hand-written `verdict=deferred` reads as APPROVED, which is the exact thing the problem
  // section arbitrates against: a surface saying something the document does not support. The
  // control only ever writes `approved` or `rejected`, so for every verdict a press can produce
  // these two readings are identical; they differ only where somebody typed a third word, and
  // there the strict one is the honest answer.
  const verdicts = approvals.map((b) => String((b.attrs || {}).verdict || "").trim());
  const rejected = verdicts.some((v) => v === "rejected");
  const approved = verdicts.length > 0 && verdicts.every((v) => v === "approved");
  const verdict = rejected ? "rejected" : approved ? "approved" : "";
  const waiting = verdicts.filter((v) => !v).length;
  const objectives = all.filter((b) => b.name === "objective");
  const objDone = objectives.filter((b) => String((b.attrs || {}).state || "").trim() === "done").length;
  // REVIEWED IS AN ATTRIBUTE HERE AND A STATE ON A TASK, and the difference is not an inconsistency
  // to tidy: a task PROGRESSES written → reviewed → done, so its review is a state; an objective's
  // review is ORTHOGONAL to open/done — he reads an objective and it holds while the work is still
  // open, so `reviewed=<date>` rides beside `state=open` and both are true at once.
  // HIS PEN ALONE. `reviewed=` is Odion's own tracking instrument, in his words "it only means
  // something to me, on the objectives" — so AGENTS NEVER WRITE IT, and the count exists to SHOW
  // his walk rather than to gate anything. Nothing should branch on this number.
  // AND THE STAMPS MOVING IS NORMAL, not a defect: he clears them between review rounds (round one
  // walked the objectives and ended in the arc's approval; round two walks each objective's PLAN)
  // and re-stamps as he goes. 2026-12-24, three agents including this one read a disappearing-stamp
  // pattern as a writer replaying a stale copy and "restored" them three times, stomping his
  // instrument. The count is here so his walk is VISIBLE — never so a drop can be read as damage.
  const objReviewed = objectives.filter((b) => String((b.attrs || {}).reviewed || "").trim()).length;
  // THE LEAF OF THIS DERIVATION'S OWN KIND — a document can carry several leaves now, and a row's
  // state must read its own: the spec row reads the report leaf's retain=, the mock RFC row reads
  // the rfc leaf's settled=, out of one file. Falls back to the first leaf of any kind so a derive
  // asked about a kind with no leaf still answers rather than throwing.
  const leaf =
    all.find((b) => REGISTRATION[b.name] && REGISTRATION[b.name].kind === kind && b.kind === "leaf") ||
    all.find((b) => REGISTRATION[b.name] && b.kind === "leaf");
  const retired = !!(leaf && String((leaf.attrs || {}).retired || "").trim());
  // THE RETIREMENT CARRIES ITS REASON ONTO THE ROW (RFC-076 §4.2) — raw, ungrouped, unvalidated.
  //
  // NOTHING BRANCHES ON IT HERE, and that is the design: `retired` is true with or without a
  // reason, so a document with an unreadable one is still retired rather than half-in-half-out.
  // The GROUPING — ending leaves the lists, pause stays in them showing why — is the renderer's
  // (`lifecycleState.js`: RETIRE_REASONS, GROUP_OF), because that is where the lists are. One
  // vocabulary, and the host does not get a second copy of it to drift from.
  //
  // `retiredAs=`, which is its own attribute because a retirement can land on any kind and both
  // shorter names are already spent: `as=` is a report's SUBTYPE and `why=` is a gap's REJECTION
  // reason, so either would put two meanings in one slot on a line that really does carry both.
  const retiredAs = retired ? String((leaf.attrs || {}).retiredAs || "").trim() : "";
  const supersededBy = retired ? String((leaf.attrs || {}).supersededBy || "").trim() : "";
  // RFC-075 round two (his): between built and retired a spec SETTLES — the modification stopped
  // because there is nothing left to modify. A declaration (`settled=<date>` on the leaf), never
  // derived from quiet: a document nobody touched because nobody cared would read as settled.
  // ─── THE EMPTY-SET FLOOR FOR AN RFC (RFC-076 §5) ────────────────────────────────────────────
  //
  // `built` and `settled` BOTH NEED AT LEAST ONE CLAIM, and this is the floor §5's table names:
  // *"an RFC with no claims reading as built and settled"*. Measured before landing it, an RFC
  // with zero claim blocks, a verdict and a STATUS heading read `built: true, settled: true` —
  // "there is nothing left to satisfy" about a document that never said what it would satisfy.
  // That is the empty set taking the whole trail for free, which is what every floor here stops.
  //
  // THE FLOOR ONLY, NOT §2's FULL CONDITION. §2's table also requires the claims to be all MET and
  // co-signed before `settled`; that is a bigger change and §6 assigns it to no slice, so it is
  // not built. The count is kept on the row so a surface can say which half is missing.
  //
  // §6 ASSIGNS THIS FLOOR TO NO SLICE EITHER — §9 commits to §5 and the six slices never carry it.
  // It lands here because it is one line, it is approved, and leaving it out would mean shipping
  // the states with the hole §5 exists to close. Verified against the repo first: both RFCs that
  // read settled carry claims, so no live document changes state.
  const claims = all.filter((b) => b.name === "claim");
  // MARKED IS NOT MET. A claim counts as met when it is marked met AND it carries its proof INSIDE
  // ITSELF — see `metClaims`. *"All of these needed proofs before they could be said that they were
  // met… whether it was behavioral or experiential, they both need to have some type of proof
  // inside of it, one requiring a spec."*
  const claimsMet = metClaims(claims, all).length;
  const claimsMarked = claims.filter((b) => isMarkedMet(b)).length;
  const settled = !!(leaf && String((leaf.attrs || {}).settled || "").trim()) && claims.length > 0;
  // ─── A GAP'S TWO ENDINGS, AND THE ONE THAT NEEDS EVIDENCE (RFC-076 §4.5) ────────────────────
  //
  // `resolved=` USED TO BE A DECLARATION WITH NOTHING BEHIND IT, which made the one state in the
  // system that should be hardest to claim the easiest. It now needs a PROOF in the document — a
  // `:::run`, a `:::cmd` or a `::test` — so writing `resolved=` into a gap with nothing runnable
  // in it does not reach the state, and the control says what is missing instead of refusing.
  //
  // THE PROOF BLOCK ITSELF IS NOT RESTRICTED. A gap takes whatever actually closed it: if the fix
  // landed in the suite the test chip IS the evidence; if it changed something the suite cannot
  // see, a run block is the only thing that can answer. Any preference beyond that belongs in the
  // skill that writes gaps, not in an enforcement rule somebody has to bend.
  // READS THE ONE VOCABULARY (PROOF_KINDS), not a private list of three names. A gap's evidence is
  // the whole DOCUMENT's rather than one block's body, which is the only difference — a gap is
  // closed by what is in it, a claim by what is in itself.
  // READS `proofBearing` AND NOT ONLY THE NAME (G-132). This was a bare name test, so two things
  // nobody can run closed a gap: an EMPTY block, which `proofInside` had already floored for a claim
  // three hundred lines above under a comment stating the principle — *one vocabulary, not a second
  // idea of what counts* — and an inline CHIP, which neither reader had ever floored. Measured on
  // G-132's own text: `done=true` beside `met=0, unproved=1`, one empty `<cmd>` closing the document
  // and paying its claim nothing. The sentence the nudge on a proofless gap already says out loud —
  // *a resolution nobody can run is a claim, not a close* — is now what the predicate enforces.
  const hasProof = all.some((b) => PROOF_KINDS.spec.includes(b.name) && proofBearing(b));
  const resolvedDeclared = !!(leaf && String((leaf.attrs || {}).resolved || "").trim());
  // THE SECOND ENDING, AND IT IS A FORK RATHER THAN A STEP. `rejected` shares no term with
  // `resolved`: declined on purpose, carrying its reason in `why=`. Without the reason a rejected
  // gap is indistinguishable from a gap nobody looked at, which is the exact failure a gap exists
  // to prevent — so the reason is carried onto the row for the surfaces to insist on.
  const rejectedGap = !!(leaf && String((leaf.attrs || {}).rejected || "").trim());
  // ACCEPTED — the owning project taking the gap on, and a gap's answer to an RFC's `approved`.
  // It is the FLOOR rather than an ending: it says somebody picked this up, which is the first
  // thing a gap could ever show. Without it a gap had one station before an ending, so a gap being
  // fixed read on every surface exactly like one nobody had opened.
  const acceptedGap = !!(leaf && String((leaf.attrs || {}).accepted || "").trim());
  const rejectedWhy = rejectedGap ? String((leaf.attrs || {}).why || "").trim() : "";
  // AND THE THIRD HALF — A GAP CARRIES A CLAIM, which `claims.md` has said all along and nothing
  // enforced. His ruling, 2026-11-13: *"a claim should be in a gap and it should have a proof."*
  //
  // THE CLAIM IS WHAT GIVES A RESOLUTION A SURFACE SOMEBODY CAN CHECK OFF. Without one the account
  // is prose and a sha — work was shown, and there is nothing to mark. Measured the day this
  // landed: zero of the four registered gaps carried one, including the two that had already
  // reached `done` on evidence alone.
  //
  // THE CONDITION IS THAT A CLAIM EXISTS — this counts them and asks nothing about who wrote it. A
  // sentence written before the fix cannot be fitted to what shipped, which is why filing it with
  // the gap gets the most out of it; a gap that arrives without one closes on a claim its resolver
  // writes.
  const hasClaim = claims.length > 0;
  const done =
    kind === "arc"
      ? objectives.length > 0 && objDone === objectives.length
      : kind === "rfc"
        ? !!verdict
        : kind === "gap"
          ? resolvedDeclared && hasProof && hasClaim
          : false; // a report is never done — it is a view, it only gets old
  const state = { done, approvals: waiting, parsed: Date.now() };
  if (verdict) state.verdict = verdict;
  if (objectives.length) state.objectives = { done: objDone, reviewed: objReviewed, total: objectives.length };
  // THE TASK LIST — the plan-and-execute-directly outcome's tracker (the manager plan's scaffold;
  // systemview's ::::tasks block renders it). An arc tracks through objectives and an RFC through
  // claims; a direct plan tracks through ::task leaves, so the row carries their counts the same
  // way it carries the decisions bar. Silence is `written` (being defined); `reviewed` means he
  // read it and it held; check-off is gated on review AT THE DOORS, so the derive only reads.
  const tasks = all.filter((b) => b.name === "task");
  if (tasks.length) {
    const tDone = tasks.filter((b) => (b.attrs || {}).state === "done").length;
    const tReviewed = tasks.filter((b) => (b.attrs || {}).state === "reviewed").length;
    state.tasks = { done: tDone, reviewed: tReviewed, written: tasks.length - tDone - tReviewed };
  }
  // A REPORT'S SUBTYPE RIDES THE ROW. `as=` picks what done means for a report (an OPEN vocabulary
  // — nothing branches on it), and the band fans reports out by it, so the row has to carry the
  // word: a surface that had to open every file to group a list would not group it.
  if (kind === "report" && leaf) {
    const subtype = String((leaf.attrs || {}).as || "").trim();
    if (subtype) state.subtype = subtype;
    // REQUIRED, BOTH OF THEM (RFC-076 §2 amendment, 2026-10-29): a report declares its subtype
    // AND its ending — `retain=<window>` or `retain=permanent` — or the row SAYS what is missing.
    // Surfaced, never refused: a registration that silently failed is a document the system
    // denies exists, and a bare leaf lumped under the kind label is how six "reports" turned out
    // to be one notice, one plan, one spec and three nobody could name.
    const retain = String((leaf.attrs || {}).retain || "").trim();
    if (retain) state.retain = retain;
    // AND `as=spec` OWES A RUNNABLE BLOCK, derived the same way the two attributes are. A spec
    // report is the one kind consumed by being RUN rather than read, so one carrying only prose —
    // or only `:::cmd` blocks — is the kind's whole promise unmet, and his complaint in the words
    // he made it in: *"you didn't write a spec, you just wrote a bunch of command lines."*
    //
    // `SPECS` is `test|run` and that is the line, not a judgment about cmds: a cmd is real evidence
    // and may satisfy a CLAIM, it is simply not a thing the headless collector re-runs, so it
    // cannot be what makes a document still answer next month. Said on the row rather than
    // refused, like every other missing declaration here — a surface that refuses the write loses
    // the document, and the agent that wrote it learns nothing.
    const runnable = (blocks || []).some((b) => b && SPECS.includes(b.name));
    // AND EVERY REPORT OPENS WITH A :::glance — the fixed nine-field header (his ask, 2026-11-11:
    // *"I want to see the same things across every report"*). It is a BODY fact like `no spec`, not
    // a leaf attr, so the block never sees it and only the parse can — surfaced on the row and the
    // leaf, never refused, like every other missing declaration here. This is the half an agent
    // cannot skip: the instruction could not just "live" in the report-writing skill, because the
    // skill is skipped for a quick report, so the surface has to testify instead.
    const hasGlance = (blocks || []).some((b) => b && b.name === "glance");
    const missing = [
      !subtype && "no subtype",
      !retain && "no retention",
      subtype === "spec" && !runnable && "no spec",
      !hasGlance && "no glance",
    ].filter(Boolean);
    if (missing.length) state.invalid = missing.join(", ");
  }
  if (retired) state.retired = true;
  if (retiredAs) state.retiredAs = retiredAs;
  if (supersededBy) state.supersededBy = supersededBy;
  // THE TWO HALVES OF `resolved` ARE KEPT SEPARATELY, not just their conjunction in `done`. A
  // surface that can only see `done: false` has to say "not resolved" and stop; one that can see
  // `resolvedDeclared: true, hasProof: false` can say *what is missing* — which is the whole
  // difference between a control that refuses and a control that offers to fix it (§4.5).
  if (kind === "gap") {
    if (resolvedDeclared) state.resolvedDeclared = true;
    if (hasProof) state.hasProof = true;
    // THE CLAIM COUNT RIDES THE ROW FOR THE SAME REASON THE OTHER TWO HALVES DO — a surface that
    // can only see `done: false` says "not resolved" and stops; one that can see WHICH half is
    // missing can offer to add it. And it is on the row from the moment the gap is FILED, which is
    // the half that makes the requirement fair: the obligation is the filer's, so the hole has to
    // be visible where the filer is standing. Gate it only at closing time and the person blocked
    // is the owner who just did the work — who then writes the sentence themselves, which is the
    // self-grading the claim exists to prevent.
    state.claims = { total: claims.length, met: claimsMet };
    if (claimsMarked !== claimsMet) state.claims.unproved = claimsMarked - claimsMet;
    if (acceptedGap) state.accepted = true;
    if (rejectedGap) state.rejected = true;
    if (rejectedWhy) state.rejectedWhy = rejectedWhy;
  }
  if (settled) state.settled = true;
  // And `built` carries the same floor — a STATUS heading over no claims says a design landed
  // without ever saying what landing would mean.
  if (kind === "rfc" && claims.length > 0 && /^##\s*STATUS/m.test(String(source || ""))) state.built = true;
  // THE ROW SAYS WHICH HALF IS MISSING. `met` is the real count; `marked` is how many somebody
  // SAID were met. When they differ, the gap between them is the number of claims resting on
  // testimony with nothing embedded — which is the one thing nobody could see before.
  //
  // AND THE OTHER HALF IS `spec'd`, WHICH THIS ROW DID NOT CARRY AT ALL. `met` and `unproved` ask the
  // PROOF question — does the fold carry the proof THIS CLAIM'S KIND owes (claimProved → kindOf.proof)
  // — and that is KIND-AWARE: a `:::cmd` satisfies a BEHAVIOURAL claim, but a CONTRACTUAL one, and a
  // kind-less one since silence reads contractual, owes test/run, so a cmd leaves it `unproved`, NOT
  // met. (CORRECTED 2026-12-25, systemview G-117: this said "a behavioural or experiential claim",
  // which was true of the table at the time and is the DEFECT that gap fixed — `experiential` owed
  // `shown` in its own printed sentence while accepting the spec blocks in its predicate. An
  // experiential claim is no longer discharged by a cmd, so a cmd now leaves one `unproved` here
  // too. Nothing in this file changed; the shared table it reads did.) `spec'd` is the narrower CONTRACT question asked over the
  // contractual claims ALONE: does a defence stand that the change loop re-runs without anybody
  // remembering to. The window derived that for itself and the row could not answer it, so the same
  // document could read "met" to an agent and "0 spec'd" to a person.
  //
  // Measured on RFC-076, 2026-11-11: 45 claims, 44 marked met, 46 `:::cmd` blocks, zero `::test`
  // and zero `:::run`, and not one `kind=experiential` — so all 45 owe a spec and none has one.
  // From the row, every one of those 44 looked defended.
  //
  // ONE VOCABULARY, NOT A SECOND IDEA OF WHAT COUNTS: `SPECS` is the test/run set whose comment is
  // his ruling about cmds, `proofOwed` is what the claim's own `kind=` asks for, and `insideOf` is
  // the one definition of "in its fold". Nothing new is invented here — the question was simply
  // never asked on this side.
  if (kind === "rfc" && claims.length) {
    const owesSpec = claims.filter((c) => proofOwed(c) === "spec");
    const specd = owesSpec.filter((c) =>
      insideOf(all, c).some((b) => SPECS.includes(b.name) && proofBearing(b)),
    ).length;
    state.claims = { total: claims.length, met: claimsMet };
    if (claimsMarked !== claimsMet) state.claims.unproved = claimsMarked - claimsMet;
    // SAID AS A FRACTION OF WHAT OWES ONE, because only a contractual claim promised a spec and
    // counting the other two kinds in the denominator would report a hole that is not there.
    if (owesSpec.length) state.claims.contractual = owesSpec.length;
    if (owesSpec.length) state.claims.specd = specd;
  }
  return state;
}

// ─── THE OBJECTIVE'S ADDRESS (RFC-076 §4.4, slice 4) ───────────────────────────────────────────
//
// WHAT WAS MISSING: nothing anywhere knew which plan serves which objective. An arc was "done"
// when every `::objective` carried `state=done` — a flag an agent writes by hand — so "the arc is
// finished" rested on somebody remembering to tick a box in the arc's own file.
//
// THE ATTACHMENT IS THE OBJECTIVE'S ADDRESS, not the arc's: a plan's leaf carries
// `arc=ARC-004-O2`. THIS COSTS NO NEW STORAGE — `REGISTRATION.rfc` already declares
// `relation: "arc"`, so whatever string sits in `arc=` is already kept on the row and already
// filterable. What changes is what we write into it and what reads it.
//
// SLICE 4 IS DELIBERATELY STATE-FREE. `planned` lands on the row so a surface can say *"O3 has no
// plan attached"*, and NOTHING derives differently because of it — an arc's `done` still comes off
// `::objective state=done`. That is what lets this land without a flag day: every arc in the repo
// keeps the state it had, and slice 5 is the one that changes what the states mean.

/**
 * `ARC-004-O2` → `ARC-004`. The arc an objective address belongs to.
 *
 * IT STRIPS THE OBJECTIVE, it does not match the arc. An address is `<whatever the arc's id is>-O<n>`,
 * so the only part with a fixed shape is the objective suffix — and that is the part to read. A
 * matcher anchored on `ARC-\d+` quietly decides that every arc in the system is numbered, which is
 * a rule nothing else enforces: `registrationOf` takes any non-empty `id`. An id that says what it
 * is (`MOCK-ARC`) would attach plans that no arc could ever claim, and the failure is silent —
 * `planned` just stays 0 and the arc reads honestly unplanned forever.
 *
 * An address with no objective suffix is not an address: a plan carrying `arc=ARC-004` names the
 * arc at large and claims no objective, which is the answer, not a parse failure.
 */
const arcOfAddress = (addr) => {
  // `O<digits>` or `O-<name>` — the objective id is a name, not a position (his rule, 2026-11-16),
  // and this was the third parser holding the old digits-only shape after the window and the hub
  // widened: a plan at `arc=MOCK-ARC-O-feed-rows` stripped to nothing here, so `planned` stayed 0
  // and the arc read honestly unplanned about an attachment that existed. Greedy, last `-O` wins —
  // the same one rule as the other two.
  const m = /^(.+)-(O(?:\d+|-[a-z0-9][\w-]*))$/i.exec(String(addr || "").trim());
  return m ? m[1].toUpperCase() : "";
};

/**
 * THE UPWARD FOLD (RFC-076 §4.4) — what this arc's objectives can say about the plans serving them.
 *
 * Pure, and it takes the registry rows rather than reading them — `deriveState` sees one document
 * and this is the first thing in the system that cannot, so the dependency is a parameter and the
 * caller that has both supplies it.
 *
 * Two counts, and each is a floor against the empty set:
 *
 * - **planned** — objectives with at least one plan pointed at them. AN OBJECTIVE WITH NO PLAN IS
 *   INCOMPLETE (his ruling): this counts objectives that ARE served, never attachments that exist,
 *   so two plans on one objective is one objective planned, and a plan attached to an objective
 *   the arc does not have counts for nothing.
 * - **complete** — objectives whose every plan is SETTLED, read off the plan rows' own derived
 *   state. The settling happened in the plan's document; the arc never stores it and cannot fake
 *   it, which is what makes `settled` the one state on this kind nothing can press into place. A
 *   plan that is attached and unsettled — including one retired mid-flight — holds its objective
 *   open, because a cancelled plan on a live objective is a question for a hand, not a completion.
 *
 * @param {Array} blocks the ARC's own blocks
 * @param {string} arcId e.g. `ARC-004`
 * @param {Array} rows every registry row
 * @returns {{planned: number, complete: number}}
 */
function deriveArc(blocks, arcId, rows) {
  const objectives = (blocks || []).filter((b) => b.name === "objective");
  if (!objectives.length || !arcId) return { planned: 0, complete: 0, claims: { met: 0, total: 0 } };
  // The plans grouped by the address each one claims. A plan whose `arc=` names only the ARC (the
  // old way) lands under `ARC-004`, which matches no objective address — so it plans nothing, and
  // that is the honest answer rather than crediting it to all of them.
  const plansAt = new Map();
  for (const r of rows || []) {
    const addr = String((r && r.arc) || "").trim().toUpperCase();
    if (!addr) continue;
    // A DOCUMENT IS NEVER ITS OWN PLAN. An arc leaf pointing `arc=` at one of its own objectives
    // would otherwise count the document as serving itself — a free `planned` with no work behind
    // it, and the smallest cycle there is.
    if (String((r && r.id) || "").toUpperCase() === String(arcId).toUpperCase()) continue;
    if (!plansAt.has(addr)) plansAt.set(addr, []);
    plansAt.get(addr).push(r);
  }
  // SETTLED, IN THE PLAN'S OWN KIND'S VOCABULARY. An rfc row carries `state.settled` as a flag; an
  // arc row never does — its settled is DERIVED (every objective planned and complete, under a
  // granted verdict), which is exactly what makes it the one state nothing can press into place.
  // Reading only the flag would hold a parent objective open forever over a child arc that finished.
  // A GAP'S SETTLED IS RESOLVED — `done` on its row, which the derivation already gates on the
  // declaration AND a proof AND a claim. A rejected or retired gap is an ending, not a completion:
  // declined work on a live objective is a question for a hand, the same rule a retired rfc rides.
  const settledOf = (p) => {
    const st = (p && p.state) || {};
    if (p && p.kind === "arc") {
      const v = String(st.verdict || "").toLowerCase();
      if (!v || v === "rejected") return false;
      const o = st.objectives || {};
      const total = Number(o.total) || 0;
      return total > 0 && Number(o.planned) === total && Number(o.complete) === total;
    }
    if (p && p.kind === "gap") return !!st.done;
    return !!st.settled;
  };
  let planned = 0;
  let complete = 0;
  // THE CLAIMS ROLL UP (2026-11-16): the sum over every plan serving this arc's objectives rides
  // the arc's own row as `state.claims`, so a child arc contributes its claims to ITS parent the
  // same way an rfc does — the composition is data, re-derived bottom-up by the climb, never a
  // recursive walk here. Without this a parent's bar reads 0/0 over a child arc full of met claims,
  // which is the bar lying in the direction of nothing-happened.
  const claims = { met: 0, total: 0 };
  for (const o of objectives) {
    const id = String((o.attrs || {}).id || "").trim();
    if (!id) continue;
    const plans = plansAt.get(`${String(arcId).toUpperCase()}-${id.toUpperCase()}`) || [];
    if (!plans.length) continue;
    planned += 1;
    if (plans.every(settledOf)) complete += 1;
    for (const p of plans) {
      const c = ((p && p.state) || {}).claims || {};
      claims.met += Number(c.met) || 0;
      claims.total += Number(c.total) || 0;
    }
  }
  return { planned, complete, claims };
}

module.exports = {
  REGISTRATION,
  LIFECYCLE,
  FIRING,
  registrationOf,
  registrationsOf,
  refusalsOf,
  hasFired,
  deriveState,
  firstLine,
  deriveArc,
  arcOfAddress,
  PROOF_KINDS,
  SPECS,
  specsOf,
  insideOf,
  proofInside,
  proofOwed,
  claimProved,
  proofBearing,
  isMarkedMet,
  metClaims,
};
