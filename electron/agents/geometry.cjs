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
const BOUNDARY_GAP = 0.05;
const ANSWERING_AT = 0.62;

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
    if (delta < gap)
      out.push({
        kind: "converging-boundary",
        ...findingScope(a, b),
        concepts: pair(a, b),
        question,
        scores: [a.score, b.score],
        delta,
        gap,
      });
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
function findings({ scope, scopes, min = DUPLICATE_AT, store = concepts } = {}) {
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
      out.push({ kind: "cross-scope-convergence", ...where, concepts: pair(a, b), score, readings: READING_TABLE });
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
        out.push({
          kind: declared ? "declared-distinct" : "name-collision",
          ...findingScope(a, b),
          concepts: pair(a, b),
          head,
          by: "name",
          ...(declared ? { declared } : {}),
        });
      }
  }

  const counts = {};
  for (const f of out) counts[f.kind] = (counts[f.kind] || 0) + 1;

  return {
    ok: true,
    scope: scope || null,
    scopes: scopes || null,
    compared: conv.compared,
    thresholds: { duplicateAt: min, boundaryGap: BOUNDARY_GAP },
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
  BOUNDARY_GAP,
  ANSWERING_AT,
  READING_TABLE,
  headOf,
  declaredBetween,
};
