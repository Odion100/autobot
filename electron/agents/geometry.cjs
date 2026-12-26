"use strict";

// The geometry instrument — RFC-094. A READ over the concept store (RFC-091) that emits structured
// findings about the SET, rather than answers to a question.
//
// The distinction the whole module turns on: a search returns hits and leaves the reader to
// interpret scores; a finding says which kind it is, which concepts it concerns and which scope it
// came from, and never says what to do about it. Deciding stays owned.
//
// NOTHING HERE WRITES. The store arrives as an injected `store` so a double whose every mutating
// method throws can be handed in — which is what pays `c-the-instrument-cannot-write`. A namespace
// carrying no writing doors proves nothing, because an agent can call a read door and a writing door
// in the same breath.

const concepts = require("./concepts.cjs");

// ── the two declared thresholds ────────────────────────────────────────────────────────────────
//
// DUPLICATE_AT is the line above which two same-scope bodies are close enough to be worth reporting,
// and it is MEASURED. SystemLynx's reference ontology, 26 real bodies, all 325 pairs scored
// (`d-the-ceiling-pair-is-not-the-ceiling` in RFC-094 carries the figures):
//
//     0.4590  the floor
//     0.6292  the median
//     0.6499  server-module / client-module — the pair the plan called the CEILING, at rank 124
//     0.7772  client-module / socket-emitter — the highest GENUINELY UNDECLARED pair
//     0.7966  node-client / browser-client — declared, and only rank 4
//     0.8141  server-manager / express-server — the top of the whole ontology, and DECLARED (has-part)
//     ------  an empty band, 0.78 to 0.90, with nothing undeclared in it
//     0.8980  two paraphrases held apart by an author's edge
//     0.9430  two deliberate paraphrases with nothing declared — what an actual duplicate scores
//
// RE-MEASURED after the directive residue was stripped, and the FIRST FIGURES WERE CONTAMINATED:
// `why` is embedded, and a relation-carrying concept was storing its own `::relation{…}` source in
// `why`, so two concepts carrying the same `relationship` sentence had that sentence counted twice
// toward their similarity. It inflated precisely the pairs an author had declared — the declared
// four lost 0.02 to 0.045 while the highest undeclared pair lost 0.007 — and it had the mirror pair
// reading as rank 1 when it is rank 4. 0.88 survives the correction with a WIDER margin.
//
// AND THE DECLARED/UNDECLARED COLUMN IS THE INSTRUMENT'S, NOT AN AUTHOR'S EYE. A first pass annotated
// it by reading RFC-096 §7's list of four and calling everything else undeclared — which is how
// `server-manager` / `express-server` got published three times as "the highest undeclared pair" when
// `server-manager` has carried `has-part → express-server` since 10b6ded. §7 lists the pairs an author
// thought worth declaring, not the pairs that ARE declared; the ontology carried 58 edges at that walk and 60 an hour later — every count here is a DATED
// OBSERVATION and never an invariant, which is why nothing asserts one. Asked
// through `declaredBetween`, the top FIVE pairs are all declared and the highest genuinely undeclared
// one is `client-module` / `socket-emitter` at 0.7772 — so the real margin under 0.88 is 0.103.
//
// RE-WALKED AGAINST THE LIVE STORE 2026-12-24 at the reference author's request, the first three walks having
// scored a scratch copy: 26 concepts, 59 relations, 51 of 325 pairs carrying an edge, margin 0.1028. The top
// five pairs are all declared and `findings({min:0.88})` returns zero duplicate-suspect. Fourth measurement,
// fourth time the line held. AND THE HARNESS AROUND IT GOT THE DECLARED COLUMN WRONG A SECOND TIME, by a new
// mechanism: a one-off script keyed its row map on `scope:id` where `key` below joins on `scope|id`, so every
// lookup missed and all 325 pairs read undeclared. The instrument was right both times; the thing reading it
// was not. Hand-build nothing around this that `findings` already does — widened by the reference
// author into the rule worth keeping: a harness that re-derives a join the instrument already
// performs is a second implementation of the thing under test, and it is the implementation with
// no tests.
//
// `client` / `http-client` sets nothing and checks everything: at 0.6922 over the live store a shared stem over
// two unrelated jobs does not converge, which is the space reading bodies and never names. It carries a `uses`
// edge, so it is a control on the SCORE only — below the line nothing is emitted either way.
//
// BOUNDARY_GAP is the largest gap between the top two concepts that still reads as a question
// landing BETWEEN them. Measured against the reference ontology with nine real questions, four aimed
// at a single concept and five at a seam: at 0.05 it flags four of the five seams and one of the
// four sharp ones — and that one is arguable rather than wrong, since `namespace-addressing`
// outranked `parse-methods` on a question naming parseMethods, which is a boundary problem.
//
// ANSWERING_AT IS THE FLOOR UNDER THE WHOLE BOUNDARY READING, and it was found by measuring rather
// than designed in. Without it the reading fires on any question NEITHER concept answers: measured
// live, "how does the harness decide which terminal a command runs in" reported a badly-drawn
// boundary between `lane` and `correction` at 0.532 against 0.517, when the truth about that
// question is that nothing covers it — which is the coverage reading's job and not this one's. Two
// concepts failing equally is not a boundary. The bar is the note store's own ECHO_FLOOR, borrowed
// for the reason `converging` borrows its threshold: it is the same judgement about the same model.
const DUPLICATE_AT = 0.88;
// RFC-099 §3.6 — THE CORROBORATION FLOOR, deliberately LOOSER than the duplicate line and matching
// the store's own `CONVERGING`. The asymmetry is the design: a defect-hunt wants a tight net because
// a false duplicate sends somebody to delete something, and corroboration wants a wide one because a
// missed pair is a chapter nobody learns is owed. Two numbers for two meanings of the same closeness.
const CORROBORATION_AT = 0.8;
const BOUNDARY_GAP = 0.05;
const ANSWERING_AT = 0.62;
// RFC-094 — THE FAMILY READING. A generated id family (`block-*`, 62 members, 1891 emittable pairs)
// buries its own signal: measured 2026-12-26, `system` answered 162 findings, 134 of them duplicate
// suspects and nearly all one family against itself, with the only real pair — `block-tabs ≈
// block-tab` at 0.978 — sitting in 133 near-identical lines. A reader who must scroll 133 pairs to
// learn there is nothing else does not read it, which makes volume the defect rather than ordering
// (the list was already sorted, and the signal was already first).
//
// COLLAPSE AT FIVE, because below that a family is not noise. `leaf-*` carries three findings and
// reads perfectly well as three lines; collapsing it would cost a reader the pairs and buy nothing.
const FAMILY_AT = 5;
// AND THE OUTLIER GAP IS ITS OWN NUMBER, NOT `BOUNDARY_GAP` BORROWED. The idea is the same one
// `boundaryFor` argues — the gap, not the score, is the finding — but the POPULATION is different:
// `BOUNDARY_GAP` measures two concepts ranked against ONE question, this measures two pair-scores
// inside one family's own distribution. Borrowing the constant is the coordinate-space mistake, and
// it is not hypothetical: at 0.05 the measured `block` outlier survives and the measured
// `capability` one DIES — the collapse would have hidden exactly one of the two things it exists to
// preserve.
//
// THE VALUE IS SET FROM THE WINDOW BETWEEN TWO MEASURED POPULATIONS, not picked. Read off the live
// store 2026-12-26, at full precision rather than the rounded display:
//
//   the real outlier gaps      block 0.05813  ·  capability 0.03054     ← must stay ABOVE the line
//   the largest body step      capability 0.01684 (block's largest 0.00546)  ← must stay BELOW it
//
// So anything in (0.0168, 0.0305) separates signal from body, and 0.025 sits near the middle of it:
// 0.008 of headroom over the widest step inside a family, 0.006 under the narrowest real outlier.
//
// IT WAS 0.03 FOR ONE RED. Set equal to the capability gap as it reads ROUNDED (0.955 − 0.925), it
// put the real case exactly on a strict `<` and let floating point decide it — `0.955 - 0.925`
// evaluates to 0.029999999999999916, so the measured outlier fell on the wrong side of its own
// threshold. A boundary constant set to the value it is meant to admit is a coin flip; the suite's
// check is on the WINDOW for that reason, not on a fixture that happens to pass.
const FAMILY_GAP = 0.025;

// The three ways to read a cross-scope convergence. Attached to the finding; never ranked, never
// reduced to one. A `suggested` field is deliberately absent — a merge instruction is what turns an
// instrument into a tool that gets ignored after its first wrong merge.
const READING_TABLE = [
  { reading: "homonym", says: "two different things that share a word — leave both, and let the bodies carry the difference" },
  { reading: "edge-wanted", says: "one concept defined twice — the narrower scope should reference the wider one rather than redefine it" },
  { reading: "misfiled", says: "a concept that was always the wider scope's — it is in the wrong drawer, not duplicated" },
];

// ── the edge between two concepts ──────────────────────────────────────────────────────────────
//
// An explicit relation is the AUTHOR'S STATEMENT that a closeness is intended: somebody who knew the
// two sat close held them apart on purpose and said what the distinction is. Read from either end,
// because an edge is stored once and the author picks which end carries it.

const key = (c) => `${c.scope}|${c.id}`;
const list2 = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

function edgesOf(row, resolveRef) {
  return list2(row.relations)
    .map((rel) => ({ verb: rel.verb, relationship: rel.relationship || null, to: resolveRef(rel.to, row.scope) }))
    .concat(list2(row.uses).map((u) => ({ verb: "uses", relationship: u.relationship || null, to: resolveRef(u.ref, row.scope) })));
}

/** The declared edge between two concepts, from whichever end carries it — or null. */
function declaredBetween(byKey, a, b, resolveRef) {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const row = byKey.get(key(from));
    if (!row) continue;
    for (const e of edgesOf(row, resolveRef))
      if (e.to && e.to.id === to.id && e.to.scope === to.scope)
        return { verb: e.verb, relationship: e.relationship, from: { id: from.id, scope: from.scope }, to: { id: to.id, scope: to.scope } };
  }
  return null;
}

// ── the shared-name reading (G-110) ────────────────────────────────────────────────────────────
//
// A NAME COLLISION IS A DIFFERENT DEFECT FROM A DEFINITION COLLISION, and the convergence reading
// cannot see it: the space embeds the body and never the id, so two concepts whose names collide and
// whose bodies genuinely differ are never surfaced by it at all. RFC-096 §7 names four deliberately
// close pairs and TWO of them are name-only, so half the standard's own examples had no instrument
// behind them (`d-a-shared-name-is-its-own-finding`).
//
// THE COMPARISON IS THE HEAD TOKEN — the last word of the kebab id — and that is not an arbitrary cut.
// In English compounds the head noun is what the name IS; the modifiers say which one. `http-client`,
// `node-client` and `browser-client` are all clients, which is exactly why a reader confuses them,
// and `the-window` / `the-build` share a token without sharing anything a reader could mix up. All
// four of §7's pairs collide on the head and nothing else in that ontology does spuriously.
//
// It never asks the space about a name. RFC-091 decided against embedding the id, with a claim and a
// proof behind it; this reads the id as a string.

const headOf = (id) => {
  const parts = String(id || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return parts.length ? parts[parts.length - 1] : null;
};

// ── the findings ───────────────────────────────────────────────────────────────────────────────
//
// EVERY FINDING CARRIES ITS SCOPE, because the reading is scope-relative: the same two bodies at one
// scope are a duplicate suspect and across two scopes are a question about which drawer they belong
// in. `scopes` is always present and always a list; `scope` is the single scope when the finding has
// one and null when it spans two, where the KIND is what says so.

function findingScope(a, b) {
  const scopes = a.scope === b.scope ? [a.scope] : [a.scope, b.scope];
  return { scope: scopes.length === 1 ? scopes[0] : null, scopes };
}

const pair = (a, b) => [
  { id: a.id, scope: a.scope, label: a.label || a.id },
  { id: b.id, scope: b.scope, label: b.label || b.id },
];

// ── RFC-099 §3.6 — CORROBORATION, the inversion over the remembered half ───────────────────────
//
// Two concepts carrying one idea is a defect. Two MEMORIES of one fact, saved at different times,
// are BOTH TRUE — the closeness is evidence, not drift. So the remembered half gets its own finding
// rather than being fed to the one above, and the difference is not cosmetic: running the duplicate
// hunt unchanged over memories would drown the real concept duplicates in false ones.
//
// AND PROVENANCE SEPARATES CORROBORATION FROM RESTATEMENT, NOT GEOMETRY. Two agents independently
// reaching one fact and two agents each restating something half-remembered produce the SAME
// closeness at 0.8. What tells them apart is a fact rather than a heuristic: the dial log records
// one line per READ, so if the later author had DIALLED the earlier record before writing their own,
// that is a restatement wearing corroboration's clothes.
//
// THIS IS THE HALF THAT COULD NOT EXIST BEFORE SLICE 1. Reads are only logged against memories
// because a memory became a concept record; before that, "written independently" was testimony, and
// this plan's own problem section says what testimony is worth here.

/**
 * Which of the two records is the later one, and whether its author had already read the earlier.
 *
 * IT REPORTS, IT DOES NOT JUDGE. `restatement` is a fact about the record — a dial by that author,
 * of that record, before that save — and the finding carries it so a reader can tell the two cases
 * apart. Nothing here decides what to do about either.
 *
 * UNKNOWN IS ITS OWN ANSWER AND IS NOT FOLDED INTO EITHER. A record with no author, or a pair whose
 * saves cannot be ordered, cannot be read for independence — and calling that "independent" would
 * manufacture the strongest signal in the design out of missing data.
 */
function provenanceOf(a, b, rows, dialRows) {
  const at = (c) => {
    const r = rows.find((x) => x && x.id === c.id && x.scope === c.scope);
    return r && Number.isFinite(Number(r.at)) ? Number(r.at) : null;
  };
  const by = (c) => {
    const r = rows.find((x) => x && x.id === c.id && x.scope === c.scope);
    return (r && r.by) || null;
  };
  const aAt = at(a);
  const bAt = at(b);
  const dates = { [key(a)]: aAt, [key(b)]: bAt };
  if (aAt == null || bAt == null) return { reading: "unknown", why: "one of the records carries no save time, so the pair cannot be ordered", dates };

  const [first, second] = aAt <= bAt ? [a, b] : [b, a];
  const secondBy = by(second);
  const secondAt = Math.max(aAt, bAt);
  if (!secondBy) return { reading: "unknown", why: "the later record names no author, so nothing can be said about what that author had read", dates };

  // THE READ HAS TO PRE-DATE THE SAVE. A dial AFTER the save is the author re-reading their own
  // neighbour — ordinary, and the opposite of evidence that they were copying it.
  const sawIt = dialRows.filter(
    (d) => d && d.id === first.id && d.scope === first.scope && d.by === secondBy && Number(d.ts) < secondAt,
  );
  if (!sawIt.length)
    return {
      reading: "independent-arrival",
      why: `${secondBy} had not read ${key(first)} before writing ${key(second)} — two authors reached this separately`,
      dates,
      later: key(second),
      author: secondBy,
    };
  return {
    reading: "restatement",
    why: `${secondBy} read ${key(first)} ${sawIt.length}× before writing ${key(second)} — a repetition rather than a second arrival`,
    dates,
    later: key(second),
    author: secondBy,
    reads: sawIt.length,
    lastRead: Math.max(...sawIt.map((d) => Number(d.ts))),
  };
}

// ── the two readings that need a question (slice 3) ────────────────────────────────────────────
//
// The three kinds above read the SET and need nothing from an asker. These two read a QUERY, which
// is why the plan puts them after the read path answers concept-first: there is no query stream to
// read until somebody is asking.

/**
 * A question landing BETWEEN two concepts — a boundary badly drawn.
 *
 * The gap, not the score, is the finding: two concepts at 0.91 and 0.90 have not answered a question
 * between them, they have failed to divide a subject. A single concept well clear of the next is a
 * boundary that works, however middling its absolute score.
 */
async function boundaryFor({ question, scope, scopes, ladder = false, gap = BOUNDARY_GAP, floor = ANSWERING_AT, store = concepts } = {}) {
  const asked = await store.ask({ question, scope, scopes, ladder, k: 5 });
  if (!asked.ok) return asked;
  const top = asked.results || [];
  const out = [];
  if (top.length >= 2 && (top[0].score || 0) >= floor) {
    const [a, b] = top;
    const delta = a.score - b.score;
    if (delta < gap) {
      // IT READS THE DECLARED EDGE, which it never did (2026-12-26). This was the second of two blind
      // spots in one instrument: `findings` skipped `declaredBetween` on its cross-scope branch and
      // this function never called it AT ALL, though it already receives `store` and needed nothing
      // new to do so. A badly-drawn boundary between two concepts whose authors had written the edge
      // saying what the distinction IS is a different finding from one between two nobody has
      // separated — the first is a question that lands between two well-separated concepts (which is
      // a COVERAGE reading, not a boundary one), the second is the boundary genuinely being undrawn.
      //
      // READ ONLY WHEN A FINDING IS ACTUALLY EMITTED, so a question with a clean boundary costs
      // nothing: this reads the whole set off disk, and `boundaryFor` runs per question asked.
      let saidSo = null;
      try {
        const rows = store.read().filter((r) => r && r.id && r.scope && r.kind !== "memory");
        saidSo = declaredBetween(new Map(rows.map((r) => [key(r), r])), a, b, store.resolveRef);
      } catch {}
      out.push({
        kind: "converging-boundary",
        ...findingScope(a, b),
        concepts: pair(a, b),
        question,
        scores: [a.score, b.score],
        delta,
        gap,
        ...(saidSo ? { declared: saidSo } : {}),
      });
    }
  }
  return { ok: true, question, gap, floor, ranked: top.length, topScore: top.length ? top[0].score : null, count: out.length, findings: out };
}

/**
 * Prose that answered while no concept claims its span.
 *
 * PURE CLASSIFICATION OVER HITS THE CALLER ALREADY HOLDS — it takes search results rather than
 * searching, which is what makes this reading free in the sense the design means: the miss is already
 * known at the moment the chunk answers, and the only thing missing was somebody saying so. Taking a
 * corpus search of its own would also have given the instrument a second way to reach the vector
 * store, which is a write path's worth of surface for a reading that needs none.
 *
 * The cutter stamps `concept` on a chunk whose region a span claimed (RFC-093). No stamp is the
 * finding; a chunk from a document nobody points at is exactly the case.
 */
function coverageOf(sections, { question = null } = {}) {
  const hits = Array.isArray(sections) ? sections.filter(Boolean) : [];
  const unclaimed = hits.filter((h) => !h.concept);
  const out = unclaimed.map((h) => ({
    kind: "coverage-miss",
    scope: null,
    scopes: [],
    question,
    corpus: h.corpus || null,
    source: h.source || null,
    heading: Array.isArray(h.headingPath) && h.headingPath.length ? String(h.headingPath[h.headingPath.length - 1]) : null,
    score: typeof h.score === "number" ? h.score : null,
  }));
  return { ok: true, question, answered: hits.length, claimed: hits.length - unclaimed.length, count: out.length, findings: out };
}

/**
 * Read a scope (or several) and report what the set looks like.
 *
 * `{ scope }` or `{ scopes }` narrows; neither reads everything. `min` overrides DUPLICATE_AT, and is
 * reported back on the answer so a reader never has to guess which line produced the findings.
 */
// THE FAMILY IS THE ID'S FIRST KEBAB TOKEN — and it is a WEAKER signal than `headOf`'s last token,
// deliberately. The head is what a name IS, so a head collision is a reader-confusion finding on its
// own; a shared PREFIX is only a naming scheme, and this file already pre-argues the counter-case in
// `headOf`'s own comment: `the-window` / `the-build` share a first token and nothing a reader could
// mix up. Measured — that group is real and has five members in `agent:systemview-test`. So a family
// never upgrades a finding; it only ever GROUPS findings that converged on their own.
const familyOf = (id) => {
  const i = String(id || "").indexOf("-");
  return i > 0 ? String(id).slice(0, i).toLowerCase() : null;
};

/**
 * Group a family's findings into one line and keep its OUTLIERS standing individually.
 *
 * REPORTS EVIDENCE AND DECIDES NOTHING, which is what the two counter-cases force. Measured in
 * `system`: `block-*` is 62 members whose every one declares `is-a -> concept:block`, and
 * `capability-*` is a real 17-member family with NO shared edge at all — so a parent rule would miss
 * capability entirely while a prefix rule would group `the-*`. Neither is the rule; the line carries
 * BOTH readings (the member count, and the shared edge with its fraction or `prefixOnly`) and lets
 * the reader judge.
 *
 * TAGS, NEVER DELETES. Every finding stays in `findings[]` with `family` and `outlier` on it, so a
 * caller reading programmatically still gets all 134 pairs; the collapse is what a READER is shown.
 * A reading that threw its own evidence away to be shorter would be the enumeration defect wearing
 * a summary.
 */
function familiesOf(out, rows) {
  // The family's full membership comes from the SET, not from the findings — a family of 62 whose
  // pairs only surfaced 97 times must still say 62, or the line reports the sample as the population.
  const members = new Map();
  for (const r of rows) {
    const f = familyOf(r.id);
    if (!f) continue;
    const k = `${r.scope}|${f}`;
    if (!members.has(k)) members.set(k, []);
    members.get(k).push(r);
  }

  // Only same-scope, same-family, same-kind findings group. A cross-scope pair is the reading
  // table's case and is never one family against itself.
  const groups = new Map();
  for (const fnd of out) {
    const ends = fnd.concepts || fnd.memories || [];
    if (ends.length !== 2 || fnd.crossScope || fnd.kind === "cross-scope-convergence") continue;
    const [a, b] = ends;
    if (a.scope !== b.scope) continue;
    const fa = familyOf(a.id);
    if (!fa || fa !== familyOf(b.id)) continue;
    const k = `${a.scope}|${fa}|${fnd.kind}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(fnd);
  }

  const families = [];
  for (const [k, found] of groups) {
    if (found.length < FAMILY_AT) continue;
    const [scope, prefix, kind] = k.split("|");
    const ms = members.get(`${scope}|${prefix}`) || [];

    // WHAT THE MEMBERS DECLARE IN COMMON — the structural half of the reading. An edge every member
    // writes is the family being real in the ontology and not only in the names; a family with none
    // is `prefixOnly`, which is a fact about the grouping rather than a defect in the concepts.
    const edges = new Map();
    for (const m of ms)
      for (const e of [...(m.relations || []), ...(m.uses || [])]) {
        const to = String((e && (e.to || e.ref)) || "");
        if (!to) continue;
        const label = `${(e && e.verb) || "uses"} ${to}`;
        edges.set(label, (edges.get(label) || 0) + 1);
      }
    let shared = null;
    for (const [label, n] of edges) if (!shared || n > shared.of) shared = { edge: label, of: n };
    const parent = shared && shared.of === ms.length && ms.length > 1 ? { ...shared, from: ms.length } : null;

    // THE OUTLIERS — a pair standing clear of the NEXT pair in its own family by more than
    // FAMILY_GAP. Sorted descending and read as a sequence, so "clear of the next" is literal: the
    // run of outliers ends at the first pair that is not clear, which is where the family's body
    // begins. A family whose scores are a smooth ramp has no outliers and collapses whole.
    const scored = found.filter((f) => Number.isFinite(f.score)).sort((a, b) => b.score - a.score);
    const outliers = [];
    for (let i = 0; i < scored.length - 1; i++) {
      if (scored[i].score - scored[i + 1].score < FAMILY_GAP) break;
      outliers.push(scored[i]);
    }
    for (const f of found) {
      f.family = prefix;
      f.outlier = outliers.includes(f);
    }

    families.push({
      kind: "family",
      prefix,
      scope,
      of: kind,
      members: ms.length,
      pairs: found.length,
      band: scored.length ? [scored[scored.length - 1].score, scored[0].score] : null,
      parent,
      prefixOnly: !parent,
      gap: FAMILY_GAP,
      outliers: outliers.length,
    });
  }
  return families;
}

function findings({ scope, scopes, min = DUPLICATE_AT, memoryMin = CORROBORATION_AT, store = concepts } = {}) {
  const conv = store.converging({ scope, scopes, min });
  if (!conv.ok) return conv;

  const resolveRef = store.resolveRef;
  const inScope = (s) => (scopes ? scopes.includes(s) : scope ? s === scope : true);
  // RFC-099 §3 — THE FINDINGS PASS IS A VOCABULARY READ AND BOTH HALVES OF IT HAD TO LEARN THAT.
  // `converging` above excludes memories for free, because it asks the space for `{ kind: "concept" }`
  // and a memory embeds as `kind: "memory"` — but the NAME-COLLISION half below reads the registry
  // rows directly, so without this filter the one half would have been clean and the other would have
  // reported every memory sharing a head with a concept as a collision. Two halves of one instrument
  // disagreeing about what the set is, which is exactly the shape that reads as a finding.
  //
  // AND §3.6 INVERTS OVER THE REMEMBERED HALF rather than extending this one: two memories arriving at
  // the same conclusion are CORROBORATION, not duplicates, so they get their own finding in slice 6
  // and must not arrive here as duplicate suspects in the meantime.
  const rows = store.read().filter((r) => r && r.id && r.scope && r.kind !== "memory" && inScope(r.scope));
  const byKey = new Map(rows.map((r) => [key(r), r]));

  const out = [];
  const converged = new Set();

  for (const p of conv.pairs) {
    const { a, b, score, crossScope } = p;
    converged.add([key(a), key(b)].sort().join("~"));
    const where = findingScope(a, b);

    if (crossScope) {
      // No verdict, and no `suggested` field. The three readings and nothing telling the reader which.
      //
      // IT READS THE DECLARED EDGE TOO (2026-12-26). This branch used to `continue` BEFORE
      // `declaredBetween` ran, so two authors who had written the edge saying what their cross-scope
      // distinction IS were handed the three readings as though nobody had said anything — the one
      // finding in the set where the answer was already in the ontology. The kind does not change,
      // because a cross-scope pair is still the reading table's case; what changes is that the
      // reader is shown the sentence somebody already wrote.
      const saidSo = declaredBetween(byKey, a, b, resolveRef);
      out.push({
        kind: "cross-scope-convergence",
        ...where,
        concepts: pair(a, b),
        score,
        ...(saidSo ? { declared: saidSo } : {}),
        readings: READING_TABLE,
      });
      continue;
    }

    const declared = declaredBetween(byKey, a, b, resolveRef);
    out.push(
      declared
        ? { kind: "declared-distinct", ...where, concepts: pair(a, b), score, declared }
        : { kind: "duplicate-suspect", ...where, concepts: pair(a, b), score },
    );
  }

  // The shared-name reading, same scope only — a cross-scope homonym is the reading table's case and
  // arrives above. A pair that ALSO converged is already reported under the kind that describes what
  // is actually wrong with it, so it is not reported twice.
  const heads = new Map();
  for (const r of rows) {
    const h = headOf(r.id);
    if (!h) continue;
    const bucket = `${r.scope}|${h}`;
    if (!heads.has(bucket)) heads.set(bucket, []);
    heads.get(bucket).push(r);
  }
  for (const [bucket, members] of heads) {
    if (members.length < 2) continue;
    const head = bucket.slice(bucket.indexOf("|") + 1);
    for (let i = 0; i < members.length; i++)
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i];
        const b = members[j];
        if (converged.has([key(a), key(b)].sort().join("~"))) continue;
        const declared = declaredBetween(byKey, a, b, resolveRef);
        // AND WHETHER THE TWO ARE SIBLINGS, because the remedy differs and the finding could not say
        // which. `capability-context-read ≈ capability-jobs-read` is two members of one family
        // colliding on a head — an artifact of the naming scheme, and usually correct. `claim ≈
        // block-claim` is a bare concept against its rendered face in another family, which is a
        // MISSING EDGE: the four document kinds that have the edge written (`rfc`, `report`, `arc`,
        // `gap`) report `declared-distinct` here while the nine that do not report a collision, so
        // the set already shows what the remedy looks like. One word tells those apart.
        const fa = familyOf(a.id);
        const fb = familyOf(b.id);
        out.push({
          kind: declared ? "declared-distinct" : "name-collision",
          ...findingScope(a, b),
          concepts: pair(a, b),
          head,
          by: "name",
          related: fa && fa === fb ? "siblings" : "cross-family",
          ...(declared ? { declared } : {}),
        });
      }
  }

  // ── RFC-099 §3.6 — THE REMEMBERED HALF, read as CORROBORATION ────────────────────────────────
  //
  // A SECOND CALL, NOT A WIDENED FIRST. `converging` above asked the space for concepts; this asks
  // for memories, at the LOOSER floor — corroboration wants the wide net a defect-hunt wants tight,
  // because a pair that is merely similar is still two people having noticed the same thing, while a
  // pair that is merely similar among DEFINITIONS is noise.
  //
  // AND IT CARRIES THE ADDRESSES AND THE DATES AND NEVER A VERDICT. The sentence the claim promises
  // is *this has been observed N times, across these dates* — so the dates are the payload, not
  // decoration, and nothing in the finding says delete, merge or keep.
  const memConv = store.converging({ scope, scopes, min: memoryMin, kind: "memory" });
  const memRows = memConv.ok ? store.read().filter((r) => r && r.kind === "memory" && inScope(r.scope)) : [];
  // ONE PASS OVER THE DIAL LOG for the whole reading, the same discipline the listing keeps: this is
  // append-only and read per pair otherwise, which is cost that grows with the store on an instrument
  // whose entire job is to be run over the whole of it.
  const dialRows = memConv.ok && typeof store.dials === "function" ? store.dials({}) : [];
  const corroborations = [];
  if (memConv.ok)
    for (const p of memConv.pairs) {
      const { a, b, score, crossScope } = p;
      const prov = provenanceOf(a, b, memRows, dialRows);
      corroborations.push({
        kind: "corroboration",
        ...findingScope(a, b),
        memories: pair(a, b),
        score,
        crossScope,
        observed: 2,
        dates: prov.dates,
        provenance: prov,
      });
    }
  // THE CORROBORATIONS JOIN `findings` so one reader sees one list — a second array would make the
  // remembered half something a caller has to know to look for, which is the shape `c-a-vocabulary-read-stays-a-vocabulary`
  // already refused from the other direction.
  out.push(...corroborations);

  // AFTER the corroborations join, so a family reading covers everything in `findings[]` rather than
  // the concept half alone. It tags in place and returns the summaries.
  const familyLines = familiesOf(out, rows);

  const counts = {};
  for (const f of out) counts[f.kind] = (counts[f.kind] || 0) + 1;

  return {
    ok: true,
    scope: scope || null,
    scopes: scopes || null,
    compared: conv.compared,
    // BOTH HALVES COUNTED SEPARATELY, because an empty concept pass and an empty memory pass are
    // different facts and only one of them is a clean vocabulary. A single `compared` number would
    // make a store with no memories in it read exactly like one whose memories nobody compared.
    comparedMemories: memConv.ok ? memConv.compared : 0,
    thresholds: { duplicateAt: min, boundaryGap: BOUNDARY_GAP, corroborationAt: memoryMin, familyAt: FAMILY_AT, familyGap: FAMILY_GAP },
    // THE FAMILIES ARE A SECOND READING OF THE SAME `findings`, never a filter over them. Every pair
    // is still below with `family` and `outlier` on it; this is what lets a READER see 134 duplicate
    // suspects as the few lines they actually are.
    families: familyLines,
    count: out.length,
    counts,
    findings: out,
  };
}

module.exports = {
  findings,
  boundaryFor,
  coverageOf,
  DUPLICATE_AT,
  CORROBORATION_AT,
  BOUNDARY_GAP,
  ANSWERING_AT,
  READING_TABLE,
  FAMILY_AT,
  FAMILY_GAP,
  familyOf,
  familiesOf,
  headOf,
  declaredBetween,
  provenanceOf,
};
