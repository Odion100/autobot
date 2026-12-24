"use strict";

/**
 * THE POINTER CHECKER (RFC-093) — the OUTER RING, and only the outer ring.
 *
 * It answers one question about a corpus: does every address in it lead somewhere? It is a script
 * with no intelligence on purpose — it reports, it never decides whether what an address resolves
 * TO is still true. That inner ring is `O-geometry-instrument`'s and doc-maintenance's, and a
 * checker that reported on truth would be the wrong instrument claiming the right finding
 * (RFC-093, "Resolution is necessary and not sufficient").
 *
 * A clean corpus returns an EMPTY findings list, never an error — an empty result and a crash must
 * not look alike to the pass that consumes it, because conflating them is exactly how a false clean
 * propagates to everything downstream.
 */

const fs = require("fs");
const path = require("path");
const docs = require("./docs.cjs");
const concepts = require("./concepts.cjs");
const registry = require("../markdown/registry.cjs");

// THE CUTTER'S OWN HEADING RULE, copied from `docs.cjs:24` deliberately rather than imported,
// because the point of this checker is that it asks the CUTTER what a heading is and not the
// RESOLVER. Importing docs.cjs's constant would be better still; it is not exported, and widening
// that export is a change RFC-093 did not decide. If it is ever exported, this goes.
const CUTTER_HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
// The resolver's rule. G-107 CLOSED 2026-12-24: it used to be fence-blind and blind to a closing run
// of hashes, and this checker carried rows reporting exactly that divergence. `context.cjs` now uses
// the cutter's own FENCE and HEADING rules, so the two views below coincide — which means
// `heading-is-fence-content`, `heading-closing-hash` and `resolver-blind` are now DORMANT GUARDS
// rather than live reports. They are kept deliberately: they are what fires if anybody changes one
// module's notion of a heading and not the other's, which is the drift the gap was about.
const RESOLVER_HEADING = /^#{1,6}\s/;

const FENCE = /^\s*(```|~~~)/;

/** Every address attribute this checker knows, and which ring each belongs to. */
const ADDRESS_ATTRS = ["docs"];
const CONCEPT_ATTRS = ["to", "ref"];
// `from=` is the OTHER provenance field — a `|`-separated list of registered-document addresses
// (`RFC-078`, `G-91`, cross-repo `<project>:RFC-nnn`). It had no failure row at all, so a `from=`
// naming a renumbered or non-existent document left the checker reporting the corpus CLEAN: the
// false clean reached from a direction the heading rules cannot see, which is a whole field the walk
// never visited (G-108).
const PROVENANCE_ATTRS = ["from"];

/**
 * THE ONE RULE THAT TELLS A LIVE ATTRIBUTE FROM THE GRAMMAR'S OWN DOCUMENTATION, and it had to be
 * decided here because RFC-093 does not mention it (`d-documentation-is-not-a-pointer`).
 *
 * A checker that reports its own documentation as a broken pointer is one nobody runs twice. Every
 * non-address in the tree when this was written — measured, 5 of 5 — was an EXAMPLE: four inside a
 * code fence and one inside inline backticks, all of them prose about the field rather than uses of
 * it. So: a fenced line contributes nothing, and inline-code spans are removed before attributes
 * are read. No character is special-cased, and the fence half is the same awareness the heading
 * rule already needs — one notion of "live or illustrative", used twice.
 */
function codeSpans(line) {
  const spans = [];
  const re = /`[^`]*`/g;
  let m;
  while ((m = re.exec(String(line)))) spans.push([m.index, m.index + m[0].length]);
  return spans;
}

/**
 * Is the attribute starting at `at` a LIVE one, or part of an inline-code example?
 *
 * THE FIRST VERSION OF THIS STRIPPED INLINE CODE OUT OF THE LINE AND READ ATTRIBUTES FROM WHAT WAS
 * LEFT, WHICH CORRUPTED EVERY ADDRESS WHOSE HEADING LEGITIMATELY CONTAINS BACKTICKS. Measured: the
 * real address `corpus:systemlynx:docs/LOADBALANCER.md#Joining the cluster — the ``clone`` plugin`
 * arrived as "the  plugin" and was reported `heading-missing` — a false positive manufactured by
 * the rule meant to prevent false positives. So liveness is decided by POSITION and the value is
 * never rewritten: a checker that edits what it is checking is measuring its own edit.
 */
function isLive(line, at) {
  return !codeSpans(line).some(([s, e]) => at >= s && at < e);
}

/** Kept as an export for the suite: the span map a reader can assert against. */
function liveText(line) {
  const spans = codeSpans(line);
  return { line: String(line), spans };
}

/**
 * The scope a bare `concept:<id>` reference resolves against — declared ONCE per document on its
 * stanza leaf, `<ontology scope="project:systemlynx" …>` (either spelling). Derived here rather
 * than asked of the caller, because a caller that has to supply it will not, and a missing scope
 * turns every legal bare reference into a reported malformation. Measured before this existed:
 * forty-one false `malformed` findings in one corpus, every one of them a correct address.
 */
function scopeOfDocument(raw) {
  const m =
    /<ontology\b[^>]*\bscope="([^"]+)"/.exec(String(raw)) ||
    /::ontology\{[^}]*\bscope=([^\s}]+)/.exec(String(raw));
  return m ? m[1].replace(/^["']|["']$/g, "") : null;
}

/** Both views of every heading in a file, computed once. */
function headingsOf(raw) {
  const out = [];
  let fence = null;
  const lines = String(raw).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (f) {
      // Only the SAME marker closes, so a ``` inside a ~~~ block stays text. This used to toggle on
      // any fence line, which disagreed with the cutter about exactly the nesting case.
      if (!fence) fence = f[1];
      else if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    const m = CUTTER_HEADING.exec(line);
    // G-107 CLOSED: the resolver is fence-aware now, so its view is computed the same way rather
    // than from a second regex that modelled the old blindness.
    const resolver = !fence && RESOLVER_HEADING.test(line) ? (m ? m[2].trim() : line.replace(/^#{1,6}\s+/, "").trim()) : null;
    const cutter = !fence && m ? m[2].trim() : null;
    // A FENCED HEADING-SHAPED LINE IS RECORDED WITH BOTH VIEWS NULL, so the miss branch can say WHY.
    // G-107 made the resolver agree with the cutter, which was right and cost the author a diagnosis:
    // an address naming a fenced line stopped being `heading-is-fence-content` ("it resolves and was
    // never cut") and became a bare `heading-missing` about a line that is visibly IN the file. True,
    // and unhelpful. Agreement does not require being less useful, so the title it WOULD have had
    // rides along under `fenced`.
    const fenced = fence && m ? m[2].trim() : null;
    if (resolver !== null || cutter !== null || fenced !== null)
      out.push({ line: i + 1, resolver, cutter, fenced, fence: !!fence });
  }
  return out;
}

// A corpus's entries, keyed by the `source` an address names. `entriesOf` is the uniform door —
// glob corpora join their root, registry corpora resolve through the projects file — which is also
// why "file missing" here means what RFC-093 says it means: the address names a source that is NOT
// IN THE CORPUS, rather than one that is merely absent from disk. A registry corpus has no `root`
// at all, so anything built on joining one would have reported every doc-registry address unknown.
const entryCache = new Map();
function entriesFor(corpus) {
  const key = corpus.name || JSON.stringify(corpus);
  if (!entryCache.has(key)) {
    let m = new Map();
    try {
      for (const e of docs.entriesOf(corpus) || []) m.set(e.source, e.abs);
    } catch {
      m = new Map();
    }
    entryCache.set(key, m);
  }
  return entryCache.get(key);
}

const fileCache = new Map();
function headingsFor(abs) {
  if (fileCache.has(abs)) return fileCache.get(abs);
  let v = null;
  try {
    v = headingsOf(fs.readFileSync(abs, "utf8"));
  } catch {
    v = null; // unreadable → the caller reports file-missing; it never guesses a heading list
  }
  fileCache.set(abs, v);
  return v;
}

/** `corpus:<name>:<source>#<heading>` — the whole grammar, and nothing else is an address. */
const ADDRESS = /^corpus:([a-zA-Z0-9._-]+):(.+?)#(.+)$/;

/** One `docs=` address, resolved. Returns a finding kind or null for clean. */
function checkAddress(address) {
  const m = ADDRESS.exec(address);
  if (!m) return { kind: "malformed", detail: "not `corpus:<name>:<source>#<heading>`" };
  const [, corpusName, source, headingRaw] = m;
  const heading = headingRaw.trim();
  const corpus = docs.corpusNamed && docs.corpusNamed(corpusName);
  if (!corpus) return { kind: "corpus-unknown", detail: `no corpus named "${corpusName}"` };
  const abs = entriesFor(corpus).get(source);
  if (!abs) return { kind: "file-missing", detail: `${source} is not in ${corpusName}` };
  const hs = headingsFor(abs);
  if (hs === null) return { kind: "file-missing", detail: `${source} is in ${corpusName} and cannot be read` };

  const byCutter = hs.filter((h) => h.cutter === heading);
  const byResolver = hs.filter((h) => h.resolver === heading);

  if (!byCutter.length && !byResolver.length) {
    // It is MISSING either way — the kind is about resolvability and stays honest. The detail is
    // where the author is told that the line they are looking at is fence content (G-107).
    const inFence = hs.find((h) => h.fenced === heading);
    return {
      kind: "heading-missing",
      detail: inFence
        ? `no heading "${heading}" in ${source} — the line at ${source}:${inFence.line} looks like one but sits inside a code fence, so it is a heading to neither the cutter nor the resolver`
        : `no heading "${heading}" in ${source}`,
    };
  }

  // RESOLVES AND MUST NOT — the cutter never cut a chunk here, so the address hands back prose
  // belonging to no chunk at all. Two causes and they are told apart, because a reader fixes them
  // differently: the line sits inside a code fence (G-107), or it carries a CLOSING run of hashes
  // that the cutter strips and the resolver does not. The second is a divergence RFC-093 does not
  // name; it costs nothing to carry, and nothing in the tree was written that way when this
  // landed, so it is latent rather than live.
  if (!byCutter.length && byResolver.length) {
    const fenced = byResolver.some((h) => h.fence);
    return fenced
      ? {
          kind: "heading-is-fence-content",
          detail: `"${heading}" in ${source}:${byResolver[0].line} is inside a code fence — it resolves and was never cut`,
        }
      : {
          kind: "heading-closing-hash",
          detail: `"${heading}" in ${source}:${byResolver[0].line} matches the resolver but not the cutter — a closing run of hashes`,
        };
  }

  // The cutter sees it and the resolver does not — the same divergence from the other side, so an
  // address that is correct about the document is unreachable through the address machinery.
  if (byCutter.length && !byResolver.length)
    return {
      kind: "resolver-blind",
      detail: `"${heading}" in ${source}:${byCutter[0].line} is a heading to the cutter and not to the resolver`,
    };

  // RESOLVES, AND REPORTED ANYWAY — first match wins silently (`context.cjs:231` is a findIndex),
  // so the reader cannot see which of the two sections they were handed.
  if (byCutter.length > 1)
    return {
      kind: "heading-duplicated",
      detail: `"${heading}" appears ${byCutter.length} times in ${source} (lines ${byCutter
        .map((h) => h.line)
        .join(", ")}) — it resolves to the first`,
    };

  return null;
}

/**
 * One `from=` provenance address, resolved against the DOCUMENTS registry.
 *
 * `<id>` or `<project>:<id>`. The project half is compared case-insensitively on purpose: project
 * codes are written `buAPI` in the registry and `buapi` in plenty of prose, and a checker that
 * reported every one of those as wrong-project would be reporting a convention, not a defect.
 */
function checkProvenance(ref) {
  const s = String(ref || "").trim();
  if (!s) return null;
  const i = s.indexOf(":");
  const project = i >= 0 ? s.slice(0, i) : null;
  const id = i >= 0 ? s.slice(i + 1) : s;
  if (!id) return { kind: "from-unregistered", detail: `"${s}" names no document id` };
  let row = null;
  try {
    row = registry.get(id);
  } catch {
    return null; // the registry being unreadable is not this address's fault, and guessing is worse
  }
  if (!row) return { kind: "from-unregistered", detail: `no registered document with id ${id}` };
  if (project && String(row.project || "").toLowerCase() !== project.toLowerCase())
    return {
      kind: "from-wrong-project",
      detail: `${id} is registered in ${row.project || "?"}, not ${project}`,
    };
  return null;
}

/** Scopes, most general first — `o15`: references flow UP the ladder, never down. */
const RUNG = (scope) => (scope === "system" ? 0 : String(scope).startsWith("project:") ? 1 : 2);

/** One `to=`/`ref=` concept address, resolved against the store. */
function checkConceptRef(ref, fromScope, liveSources) {
  const target = concepts.resolveRef(ref, fromScope);
  if (!target) return { kind: "malformed", detail: `"${ref}" is not a concept address` };
  // ONE OBJECT, NOT TWO POSITIONAL ARGUMENTS — `lookup({ id, scope })`. Called positionally it got
  // `scope: undefined`, failed its own scope guard, and returned `{found:false}` for every concept
  // in the store: 44 false `target-missing` findings on a corpus whose concepts were all present,
  // reported by me as a true count before I read the signature.
  const found = concepts.lookup({ id: target.id, scope: target.scope });
  const row = found && found.found ? found.concept : null;
  if (!row)
    return {
      kind: "target-missing",
      detail: `no concept at (${target.id}, ${target.scope})`,
    };
  // HOME RETIRED — the concept is still in the store and the document that declared it is gone, so
  // it is an orphan wearing a concept's authority. The edge SURVIVES and is reported; deleting it
  // would destroy the evidence that anything ever pointed there (RFC-093).
  if (liveSources && row.home && !liveSources.has(row.home))
    return {
      kind: "home-retired",
      detail: `(${target.id}, ${target.scope}) is declared by ${row.home}, which is no longer a live source`,
    };
  if (fromScope && RUNG(fromScope) < RUNG(target.scope))
    return {
      kind: "down-the-ladder",
      detail: `${fromScope} references ${target.scope} — references flow up, never down`,
    };
  return null;
}

/**
 * Walk a corpus and report every address that leads nowhere.
 *
 * `{ corpus }` names it. Returns `{ ok, corpus, checked, findings }` — findings EMPTY on a clean
 * corpus, and `ok:false` only when the corpus itself cannot be resolved, which is a different
 * answer from "nothing is wrong".
 */
function check({ corpus: corpusName, scopeOf = null } = {}) {
  fileCache.clear();
  const corpus = docs.corpusNamed && docs.corpusNamed(corpusName);
  if (!corpus) return { ok: false, error: `no corpus "${corpusName}"`, findings: [] };

  entryCache.clear();
  let entries = [];
  try {
    entries = docs.entriesOf(corpus) || [];
  } catch (e) {
    return { ok: false, error: `corpus "${corpusName}" could not be listed: ${e.message}`, findings: [] };
  }
  const liveSources = new Set(entries.map((e) => e.source));

  const findings = [];
  let addresses = 0;

  for (const entry of entries) {
    const file = entry.abs;
    let raw = "";
    try {
      raw = fs.readFileSync(file, "utf8");
    } catch {
      continue; // a file that vanished between listing and reading is not a pointer finding
    }
    const rel = entry.source;
    const docScope = (typeof scopeOf === "function" ? scopeOf(rel) : null) || scopeOfDocument(raw);
    const lines = raw.split("\n");
    let fence = false;
    for (let i = 0; i < lines.length; i++) {
      if (FENCE.test(lines[i])) {
        fence = !fence;
        continue;
      }
      if (fence) continue; // the grammar's own examples live here
      const text = lines[i];
      for (const attr of ADDRESS_ATTRS)
        for (const m of text.matchAll(new RegExp(`\\b${attr}="([^"]*)"`, "g"))) {
          if (!isLive(text, m.index)) continue;
          for (const one of m[1].split("|")) {
            const address = one.trim();
            if (!address) continue;
            addresses += 1;
            const bad = checkAddress(address);
            if (bad) findings.push({ ...bad, address, from: rel, line: i + 1 });
          }
        }
      for (const attr of PROVENANCE_ATTRS)
        for (const m of text.matchAll(new RegExp(`\\b${attr}="([^"]*)"`, "g"))) {
          if (!isLive(text, m.index)) continue;
          for (const one of m[1].split("|")) {
            const ref = one.trim();
            if (!ref) continue;
            addresses += 1;
            const bad = checkProvenance(ref);
            if (bad) findings.push({ ...bad, address: ref, from: rel, line: i + 1 });
          }
        }
      for (const attr of CONCEPT_ATTRS)
        for (const m of text.matchAll(new RegExp(`\\b${attr}="([^"]*)"`, "g"))) {
          if (!isLive(text, m.index)) continue;
          for (const one of m[1].split("|")) {
            const ref = one.trim();
            if (!ref || !ref.startsWith("concept:")) continue;
            addresses += 1;
            const bad = checkConceptRef(ref, docScope, liveSources);
            if (bad) findings.push({ ...bad, address: ref, from: rel, line: i + 1 });
          }
        }
    }
  }

  return {
    ok: true,
    corpus: corpusName,
    checked: { files: entries.length, addresses },
    findings,
  };
}

const KINDS = [
  "malformed",
  "corpus-unknown",
  "file-missing",
  "heading-missing",
  "heading-duplicated",
  "heading-is-fence-content",
  "heading-closing-hash",
  "resolver-blind",
  "from-unregistered",
  "from-wrong-project",
  "target-missing",
  "home-retired",
  "down-the-ladder",
];

module.exports = { check, checkAddress, checkConceptRef, checkProvenance, headingsOf, liveText, isLive, scopeOfDocument, KINDS };
