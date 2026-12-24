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
//     0.4672  the floor
//     0.6534  the median
//     0.6947  server-module / client-module — the pair the plan called the CEILING, at rank 83
//     0.8215  server-manager / express-server — the highest UNDECLARED pair, and the real constraint
//     0.8374  node-client / browser-client — the top of the whole ontology, and declared
//     ------  an empty band, 0.84 to 0.94, with nothing in it
//     0.9430  two deliberate paraphrases of one sentence — what an actual duplicate scores
//
// So the line goes in the empty band rather than hard against either edge: 0.04 clear of the closest
// thing that is merely RELATED, 0.06 clear of a real twin. Set tight against the related pairs it
// reports six false positives over a carefully authored ontology; set above the twins it reports
// nothing at all.
//
// `client` / `http-client` sets nothing and checks everything: at 0.7013 a shared stem over two
// unrelated jobs does not converge, which is the space reading bodies and never names.
//
// BOUNDARY_GAP is slice 3's and is declared here with the other one so both live in one place.
const DUPLICATE_AT = 0.88;
const BOUNDARY_GAP = 0.05;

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
  const rows = store.read().filter((r) => r && r.id && r.scope && inScope(r.scope));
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
  DUPLICATE_AT,
  BOUNDARY_GAP,
  READING_TABLE,
  headOf,
  declaredBetween,
};
