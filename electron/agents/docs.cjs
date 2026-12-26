"use strict";
// RFC-058 — DOCUMENT EMBEDDINGS. The reference layer: markdown chunked, embedded, and retrieved by
// question — kept separate from the context store's notes, because the two have different truth
// conditions. A note is true because someone learned it. A chunk is true only while its file hasn't
// changed. Mixing them lets a stale chunk answer with the authority of a human correction.
//
// THE CHUNKER IS THE PART WORTH JUDGING, so it is written to be read, and `plan()` shows its work
// before a single vector exists. Chunking is normally invisible, which is exactly why RAG rots.
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const vectors = require("../apps/vectors.cjs");
const concepts = require("./concepts.cjs");

// Overridable so a test can point at its own config — the same reason the ledger takes a dir. A
// test that writes to the live path does not fail loudly, it quietly makes the real thing wrong.
const CONFIG = process.env.AUTOBOT_CORPORA || path.join(os.homedir(), ".autobot", "corpora.json");

// Tunable, and deliberately few. Each of these is a rule he can argue with after reading a plan,
// which is the entire point of showing the cuts.
const MAX_CHARS = 2200; // past this a section is split at paragraph edges
const MIN_CHARS = 40;   // below this a section has no body of its own (a heading above subheadings)
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

// ---------------------------------------------------------------------------------------------
// The chunker
// ---------------------------------------------------------------------------------------------

// Markdown is already structured, so no fixed token window: cut where the AUTHOR cut. Three rules
// carry all the weight —
//   1. a heading starts a new chunk, and the chunk remembers its full heading path
//   2. a code fence is never split, and a heading inside one is text, not a heading
//   3. an oversized section splits at paragraph breaks, never mid-sentence
/**
 * A concept's SPAN in one document — the UNION of the heading sections its `docs=` names, each
 * ending at the next heading of same-or-higher depth (RFC-085, G-105).
 *
 * `docs=` is a corpus address, so a concept's prose routinely lives in a DIFFERENT document from the
 * stanza declaring it: SystemLynx's ontology sits in `docs/ONTOLOGY.md` and points at headings in
 * `docs/API.md`. That is why this reads the concept STORE rather than the file being cut — and why
 * indexing-as-registering had to land first. The registry is truth; the cuts are derived from it.
 */
const DOCS_ADDRESS = /^corpus:([a-zA-Z0-9._-]+):(.+?)#(.+)$/;

function spansOf(corpusName, source, rows) {
  const out = [];
  for (const r of rows || []) {
    const headings = [];
    for (const a of r.docs || []) {
      const m = DOCS_ADDRESS.exec(String(a));
      if (!m) continue;
      if (m[1] !== corpusName || m[2] !== source) continue;
      headings.push(m[3].trim());
    }
    if (headings.length) out.push({ concept: `concept:${r.scope}:${r.id}`, headings });
  }
  return out;
}

/**
 * Group sections into REGIONS a chunk may not straddle.
 *
 * A region is either one concept's whole span — several sibling sections merged into one, which is
 * the "cut as one region rather than as two independent ones" half — or a single section no concept
 * claims. Returns regions in document order, each `{ concept, sections }`.
 *
 * Deliberately FIRST-MATCH on a heading title, the same rule the address resolver uses: a file
 * carrying one heading twice resolves to the earlier, and the ambiguity is the pointer checker's to
 * report rather than this function's to guess at.
 */
function regionsOf(sections, spans) {
  const owner = new Map(); // section index -> concept address
  // THE NARROWEST CLAIM WINS, NOT THE FIRST ONE READ. Two concepts can overlap legitimately — one
  // naming a document's root heading and one naming a `##` section inside it — and a root heading's
  // span runs to the end of the file, so it covers everything the specific claim covers too. Left on
  // first-claim-wins, which concept owned the section was decided by the concept STORE'S ROW ORDER,
  // which is not a promise about anything. Measured on the seeded how-we-work corpus: three concepts
  // claim a document root and swallow 9, 8 and 5 further sections between them.
  //
  // Sorted by how many sections each span covers, ascending, so a precise claim is assigned before
  // the document-wide one that contains it. Ties keep their original order, so nothing else moves.
  const reach = (span) => {
    let n = 0;
    for (const h of span.headings) {
      const start = sections.findIndex((sec) => sec.path.length && sec.path[sec.path.length - 1] === h);
      if (start < 0) continue;
      const d = sections[start].depth;
      n += 1;
      for (let i = start + 1; i < sections.length && sections[i].depth > d; i++) n += 1;
    }
    return n;
  };
  const ordered = (spans || [])
    .map((span, i) => ({ span, i, reach: reach(span) }))
    .sort((a, b) => a.reach - b.reach || a.i - b.i)
    .map((x) => x.span);
  for (const span of ordered)
    for (const h of span.headings) {
      const start = sections.findIndex((s) => s.path.length && s.path[s.path.length - 1] === h);
      if (start < 0) continue;
      const d = sections[start].depth;
      for (let i = start; i < sections.length; i++) {
        if (i > start && sections[i].depth <= d) break; // the next heading of same-or-higher depth ends it
        if (!owner.has(i)) owner.set(i, span.concept); // first claim wins; an overlap is a document defect
      }
    }
  const regions = [];
  let run = null;
  sections.forEach((sec, i) => {
    const c = owner.get(i) || null;
    if (run && run.concept === c && c !== null) {
      run.sections.push(sec);
      return;
    }
    if (run) regions.push(run);
    run = { concept: c, sections: [sec] };
  });
  if (run) regions.push(run);
  return regions;
}

function chunkMarkdown(text, { maxChars = MAX_CHARS, minChars = MIN_CHARS, spans = null } = {}) {
  const raw = String(text || "").replace(/\r\n/g, "\n");
  // Front matter is metadata about the file, not content of it.
  const body = raw.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const lines = body.split("\n");

  const sections = [];
  let stack = [];  // heading titles by depth, for the path
  let cur = { path: [], lines: [], line: 1, depth: 0 };
  let fence = null; // the exact fence marker we are inside, or null

  lines.forEach((line, i) => {
    const f = FENCE.exec(line);
    if (f) {
      // Only the SAME marker closes, so a ``` inside a ~~~ block stays text.
      if (!fence) fence = f[1];
      else if (line.trim().startsWith(fence)) fence = null;
      cur.lines.push(line);
      return;
    }
    const h = !fence && HEADING.exec(line);
    if (!h) {
      cur.lines.push(line);
      return;
    }
    if (cur.lines.length) sections.push(cur);
    const depth = h[1].length;
    stack = stack.slice(0, depth - 1);
    stack[depth - 1] = h[2];
    // DEPTH IS CARRIED, not derived from path.length. `path` is the stack FILTERED of holes, so a
    // document that skips a level (H1 then H3) has a path shorter than its depth — and the span rule
    // is "ending at the next heading of same-or-higher DEPTH", which a path index cannot answer.
    cur = { path: stack.filter(Boolean).slice(), lines: [line], line: i + 1, depth };
  });
  if (cur.lines.length) sections.push(cur);

  const out = [];
  // WITHOUT SPANS THIS IS THE ORIGINAL LOOP, section by section. `regionsOf` with no spans returns
  // one region per section with a null concept, so the unstanza'd path is the same walk over the
  // same units — identical cuts by construction rather than by a test that has to notice.
  const regions = regionsOf(sections, spans);
  for (const region of regions) {
    const merged =
      region.sections.length === 1
        ? region.sections[0]
        : {
            // A span unioning several sibling sections is ONE region. The path is the shallowest
            // section's, because that is the heading the concept was named by.
            path: region.sections.reduce((a, s) => (s.depth < a.depth ? s : a), region.sections[0]).path.slice(),
            lines: region.sections.flatMap((s) => s.lines),
            line: region.sections[0].line,
            depth: Math.min(...region.sections.map((s) => s.depth)),
          };
    const whole = merged.lines.join("\n").trim();
    if (!whole) continue;
    // A heading with no body of its own — a parent above subheadings. Indexing it produces a chunk
    // that is a title and nothing else: matches everything, answers nothing. That rule holds for a
    // concept's region too; what a concept BUYS is exemption from the length floor, not from the
    // emptiness rule (`d-a-claimed-region-clears-the-floor`). An author naming a heading is a
    // stronger statement about relevance than forty characters is, and dropping a thin claimed
    // section would make `c-a-concept-delivers-its-whole-span` false for exactly the spans an author
    // bothered to name — but a claimed heading with nothing under it still answers nothing.
    const bodyOnly = merged.lines.slice(HEADING.test(merged.lines[0]) ? 1 : 0).join("\n").trim();
    if (merged.path.length && !bodyOnly.length) continue;
    if (!region.concept && bodyOnly.length < minChars && merged.path.length) continue;
    // WHICH HEADINGS THIS REGION COVERS, and it is load-bearing for delivery rather than decoration.
    // A merged region is pathed by its SHALLOWEST section, so a sibling heading absorbed into it
    // disappears from `headingPath` entirely — and a second concept claiming only that absorbed
    // heading could then find no chunk at all. A scalar, pipe-joined, because a vector-store meta
    // value is filtered by strict equality and must not be an array.
    const tag = region.concept
      ? {
          concept: region.concept,
          covers: region.sections
            .map((sec) => (sec.path.length ? sec.path[sec.path.length - 1] : ""))
            .filter(Boolean)
            .join("|"),
        }
      : {};
    if (whole.length <= maxChars) {
      out.push({
        headingPath: merged.path.slice(),
        text: whole,
        line: merged.line,
        part: null,
        ...tag,
        ...(region.concept ? { span: { part: 1, of: 1 } } : {}),
      });
      continue;
    }
    const pieces = splitLong(merged, maxChars, minChars);
    pieces.forEach((piece, n) =>
      out.push({
        headingPath: merged.path.slice(),
        text: piece.text,
        line: piece.line,
        part: `${n + 1}/${pieces.length}`,
        ...tag,
        // CONCEPT-COMPLETENESS IS A DELIVERY PROPERTY, so the parts carry their own order. MAX_CHARS
        // is an embedding-grain constraint and a span longer than it still splits; what must not
        // happen is a reader getting one part and no way to know the rest exists.
        ...(region.concept ? { span: { part: n + 1, of: pieces.length } } : {}),
      }),
    );
  }
  return out;
}

// OVERSIZE SPLITS AT PARAGRAPH EDGES. A blank line is the author's own boundary; a token count is
// ours. And a fence is atomic — half a code block is an example that is subtly wrong rather than
// obviously broken, which is the classic failure of this whole genre.
function splitLong(sec, maxChars = MAX_CHARS, minChars = MIN_CHARS) {
  const blocks = [];
  let buf = [];
  let fence = null;
  let startLine = sec.line;
  sec.lines.forEach((line, i) => {
    const f = FENCE.exec(line);
    if (f) {
      if (!fence) fence = f[1];
      else if (line.trim().startsWith(fence)) fence = null;
    }
    if (!fence && !line.trim() && buf.length) {
      blocks.push({ text: buf.join("\n"), line: startLine });
      buf = [];
      startLine = sec.line + i + 1;
      return;
    }
    buf.push(line);
  });
  if (buf.length) blocks.push({ text: buf.join("\n"), line: startLine });

  const pieces = [];
  let acc = null;
  for (const b of blocks) {
    // A PIECE UNDER `minChars` IS A LABEL, NOT CONTENT, so it is carried into the next piece
    // instead of standing alone. `minChars` is checked on the whole SECTION before splitting, and a
    // section that splits can still shed a fragment here — measured: a heading followed by one
    // oversized code fence produced two chunks, the first of which was the four characters "# D".
    // That is precisely the chunk rule 4 exists to prevent: it matches everything and answers
    // nothing, and it orphans the fence from the heading that says what it is.
    if (acc && acc.text.trim().length >= minChars && acc.text.length + b.text.length + 2 > maxChars) {
      pieces.push(acc);
      acc = null;
    }
    if (!acc) acc = { text: b.text, line: b.line };
    else acc.text += "\n\n" + b.text;
  }
  if (acc) pieces.push(acc);
  return pieces.map((p) => ({ text: p.text.trim(), line: p.line })).filter((p) => p.text);
}

// ---------------------------------------------------------------------------------------------
// Corpora — configured, never hardcoded. That is the difference between a pipeline for two repos
// and a feature someone else can point at their own docs.
//
// `kind` decides HOW LONG it is meant to live. It is a lifecycle choice, never an approval tier:
//   permanent — published reference: it outlives the task that produced it. Wrong chunk? Fix the
//               FILE and re-index.
//   working   — private research: written to a file, embedded, and queried instead of being read
//               back whole. Invisible unless someone names the corpus; its author drops it.
// Either kind is an agent's to create (the door is context.cjs, and `working` is its default).
// Promotion is just a re-index with the other kind — same collection, nothing re-embedded.
//
// `agents` decides WHO FINDS IT WITHOUT ASKING, and it is a separate axis because `kind` was doing
// both jobs and only one of them was ever a decision. Sixteen permanent corpora, ~1,500 chunks,
// ranked on cosine alone: a question about report subtypes came back with two chapters from a
// bookkeeping corpus above this system's own reasoning, because `account` is a word in both
// domains. More corpora makes that monotonically worse, so audience is a field, not a tuning knob.
//   "everyone"            — published to every agent's unscoped search
//   ["slot", "slot"]      — those agents' unscoped searches read it; nobody else's does
//   absent                — everyone. The legacy reading, so a corpus indexed before this existed
//                           never disappears from anybody by silence.
// A NEW permanent corpus belongs to the agent that made it, because publishing to every agent is a
// decision and silence must not make it. Changing it later is one call, and an agent may make that
// call for a corpus the same way a human can.
//
// SCOPE IS A DEFAULT, NEVER A WALL. Naming a corpus reads it whatever the audience says — the
// override has to be unconditional or "go look at the accounting docs" becomes unanswerable and
// the agent re-derives from source, which is worse than the noise this fixes. And a search that
// withholds SAYS SO, naming the corpora: an agent cannot ask for a corpus it does not know exists,
// so an unnamed withholding is blindness dressed as an empty answer.
// ---------------------------------------------------------------------------------------------
function corpora() {
  try {
    const v = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// The audience, normalised. A string is a single name or the word `everyone`; a list is the named
// agents; absent is everyone (see above). Empty list is NOT everyone — it is "nobody but a caller
// who names it", which is a legitimate thing to want and an easy thing to erase by being clever.
function audienceOf(corpus) {
  const a = corpus && corpus.agents;
  if (a === undefined || a === null) return "everyone";
  if (Array.isArray(a)) return a.map((x) => String(x).trim()).filter(Boolean);
  const one = String(a).trim();
  if (!one || one === "everyone" || one === "*" || one === "all") return "everyone";
  return one.split(/[\s,]+/).filter(Boolean);
}

/** Does this agent read this corpus without naming it? A caller with no slot reads everything —
 *  withholding from an identity the system could not establish punishes the wrong party. */
function carries(corpus, slot) {
  const who = audienceOf(corpus);
  if (who === "everyone") return true;
  if (!slot) return true;
  if (who.includes(String(slot))) return true;
  // CARRYING LIVES ON THE AGENT (expert-agents, 2026-11-23) — the hooks pattern: the corpus
  // exists once, and what an agent carries is part of what the agent IS, so `def.corpora` on the
  // definition is the other half of this answer. Union, not replacement: a corpus's own audience
  // keeps working (publishing stays the corpus's), and the def's list is the agent's own.
  try {
    const defs = require("./definitions.cjs");
    const rec = defs.get(String(slot));
    const carried = rec && rec.def && Array.isArray(rec.def.corpora) ? rec.def.corpora : [];
    return carried.includes(String((corpus && corpus.name) || ""));
  } catch { return false; }
}

// RFC-078 §2.6 — HOW TO READ HITS FROM THIS SHELF. Two layers, one fact. A corpus fed by the
// documents registry is machine-fed, and SAYS SO without anybody authoring a word — the derived
// baseline below is true by construction, keyed off the same `registry:` flag that feeds the
// corpus, so there is no second copy to drift. His `treatment` value, when he writes one, prints
// on top of that baseline; an authored-only corpus prints just its statement; a corpus with
// neither prints nothing. Retrieval renders these at the bottom of any answer carrying the
// corpus's hits — instructions where the results are, not metadata in a manual.
const DERIVED_TREATMENT =
  "auto-generated from this project's registered documents — work history, not doctrine";

function treatmentOf(corpus) {
  if (!corpus) return null;
  const said =
    typeof corpus.treatment === "string" && corpus.treatment.trim() ? corpus.treatment.trim() : null;
  const derived = corpus.registry ? DERIVED_TREATMENT : null;
  if (!said && !derived) return null;
  return { said, derived };
}

function saveCorpora(list) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify(list, null, 2));
  return list;
}

const corpusNamed = (name) => corpora().find((c) => c.name === name) || null;
const collectionOf = (c) => `docs-${typeof c === "string" ? c : c.name}`;

// A tiny glob: `**/*.md`, `docs/**/*.md`, `*.md`. Not a glob library — the config is one line a
// human writes, and a dependency for that is a dependency to keep alive forever.
// Three forms, and the order matters: `**/` spans directories optionally, a trailing `**` spans the
// rest of the path, and a lone `*` never crosses a `/`. Getting this wrong is silent — a pattern
// that matches nothing excludes nothing, which is how `RFCs/**` let thirteen RFCs into a corpus
// that had explicitly ruled them out.
function globToRe(pat) {
  const esc = String(pat).replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const re = esc
    .replace(/\*\*\//g, "\u0000")   // **/  -> any number of directories, or none
    .replace(/\*\*/g, "\u0001")     // **   -> anything at all, including slashes
    .replace(/\*/g, "[^/]*")        // *    -> one path segment
    .replace(/\u0000/g, "(?:.*/)?")
    .replace(/\u0001/g, ".*");
  return new RegExp("^" + re + "$");
}

// ---------------------------------------------------------------------------------------------
// REGISTRY-FED CORPORA. A corpus record may say `registry: "<projectCode>"` instead of a glob —
// its file set is that project's rows in ~/.autobot/documents.json, the documents registry. "The
// file set comes from the registry, never a glob" is the janitor's own law: a glob over RFCs/
// would re-derive by folder what the registry already knows by leaf, and the two answers drift.
// Each row's `kind` (rfc, arc, gap, report) becomes the file's SUBSCOPE, so `name:rfcs` or
// `name:rfcs|gaps` narrows a search to exactly those document kinds.
//
// The require is lazy and the resolution is the registry's own `absPathOf` — rows store
// repo-relative paths and the project's root lives in the projects file; re-deriving that join
// here would be a second definition of the same rule.
// ---------------------------------------------------------------------------------------------
const registryMod = () => require("../markdown/registry.cjs");

// A subscope and the way a caller writes it are allowed to disagree by a plural: rows carry `rfc`,
// his own example asks for `rfcs|arcs|gaps`. One normaliser on BOTH sides (index and query) is
// what keeps that a convenience instead of a silent miss.
const normSub = (s) => String(s || "").trim().toLowerCase().replace(/s$/, "");

// Every file a corpus holds, with WHERE IT LIVES and WHAT SUBSCOPE it carries — the one shape
// `plan`, `index` and `filesOf` all walk, whatever fed it.
//   glob corpus     — { source: rel-to-root, abs: root/rel, sub: null }
//   registry corpus — { source: row.path (repo-relative), abs: via absPathOf, sub: row.kind }
// A row whose project has no root resolves to "" and is skipped here: unresolvable is not gone,
// but a file we cannot read is not indexable either way.
function entriesOf(corpus) {
  if (corpus && corpus.registry) {
    const reg = registryMod();
    return reg
      .read()
      .filter((r) => String(r.project || "") === String(corpus.registry))
      .map((r) => ({ source: r.path, abs: reg.absPathOf(r), sub: r.kind || null }))
      .filter((e) => e.source && e.abs)
      .sort((a, b) => a.source.localeCompare(b.source));
  }
  return globFilesOf(corpus).map((rel) => ({ source: rel, abs: path.join(corpus.root, rel), sub: null }));
}

// Where a chunk's source lives on disk NOW — glob corpora join the root, registry corpora resolve
// through the projects file, exactly as they did at index time.
function absOf(corpus, source) {
  if (corpus && corpus.registry) {
    if (path.isAbsolute(source)) return source;
    return registryMod().absPathOf({ project: corpus.registry, path: source });
  }
  return path.join(corpus.root, source);
}

// The public face: a registry corpus answers with the rows' ABSOLUTE paths (there is no root to be
// relative to), a glob corpus with root-relative ones as it always has.
function filesOf(corpus) {
  if (corpus && corpus.registry) return entriesOf(corpus).map((e) => e.abs);
  return globFilesOf(corpus);
}

// EXCLUDES ARE NOT A LUXURY. The first real dry run pulled SystemLynx's RFCs, scratch notes and
// bug write-ups into a "reference" corpus — 261 of 372 chunks were exactly the material he ruled
// out. A corpus is defined as much by what it leaves out as by its root.
function globFilesOf(corpus) {
  const root = corpus.root;
  const rx = globToRe(corpus.glob || "**/*.md");
  const skip = (corpus.exclude || []).map(globToRe);
  const out = [];
  const walk = (dir) => {
    let rows = [];
    try {
      rows = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const r of rows) {
      if (r.name === "node_modules" || r.name.startsWith(".")) continue;
      const full = path.join(dir, r.name);
      if (r.isDirectory()) walk(full);
      else {
        const rel = path.relative(root, full);
        if (rx.test(rel) && !skip.some((x) => x.test(rel))) out.push(rel);
      }
    }
  };
  walk(root);
  return out.sort();
}

const hashOf = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);

// THE FILE HASH IS NOT ENOUGH ONCE A SPAN CROSSES DOCUMENTS, which is the ordinary case: a stanza in
// `docs/ONTOLOGY.md` naming headings in `docs/API.md` decides how API.md is cut while leaving its
// bytes untouched. RFC-093 §"Indexing IS registering" says hash-incrementality survives "because a
// stanza is also in the file" — true only where the stanza and the prose share one, and `spansOf`'s
// own comment says they routinely do not (`d-the-cut-hash-folds-the-spans`). So a file's chunks
// carry a SECOND hash over the spans that applied to them, and either one changing re-cuts.
//
// Sorted twice over, because the store's row order is not a promise and neither is a `docs=` list's.
// Null when nothing claims the file, so a corpus indexed before this existed compares equal and does
// not churn — the migration is paid once, by the spanned files alone.
const spanSignature = (spans) =>
  spans && spans.length
    ? hashOf(
        spans
          .map((sp) => `${sp.concept}#${sp.headings.slice().sort().join("|")}`)
          .sort()
          .join("\n"),
      )
    : null;

// THE DRY RUN. Every chunk, its heading path, its size, where it came from — and NOTHING embedded.
// He reads the cuts, says where they are wrong, the rules change, it runs again. Nothing is indexed
// until the cuts have been looked at once.
function plan(name, { maxChars = MAX_CHARS } = {}) {
  const corpus = corpusNamed(name);
  if (!corpus) throw new Error(`no corpus "${name}" — add it to ${CONFIG}`);
  // The dry run reads the concept store the same way the index pass does, or it shows heading cuts
  // for a corpus that would really be cut by span — which is the one thing a dry run must not do.
  const rows = concepts.read();
  const files = [];
  for (const e of entriesOf(corpus)) {
    let text = "";
    try {
      text = fs.readFileSync(e.abs, "utf8");
    } catch {
      continue;
    }
    const spans = spansOf(corpus.name, e.source, rows);
    const chunks = chunkMarkdown(text, { maxChars, spans }).map((c) => ({ ...c, chars: c.text.length }));
    files.push({
      source: e.source,
      ...(e.sub ? { sub: e.sub } : {}),
      bytes: Buffer.byteLength(text),
      hash: hashOf(text),
      ...(spans.length ? { spanHash: spanSignature(spans), spans: spans.length } : {}),
      chunks,
    });
  }
  const all = files.flatMap((f) => f.chunks);
  return {
    corpus: corpus.name,
    kind: corpus.kind || "permanent",
    ...(corpus.registry
      ? { registry: corpus.registry, root: `registry:${corpus.registry}`, glob: "(registry rows)" }
      : { root: corpus.root, glob: corpus.glob || "**/*.md" }),
    files,
    totals: {
      files: files.length,
      chunks: all.length,
      chars: all.reduce((a, c) => a + c.chars, 0),
      biggest: all.reduce((a, c) => Math.max(a, c.chars), 0),
      overMax: all.filter((c) => c.chars > maxChars).length,
      split: all.filter((c) => c.part).length,
      empty: files.filter((f) => !f.chunks.length).length,
    },
  };
}


// ---------------------------------------------------------------------------------------------
// RFC-058 §4 — INDEXING
// ---------------------------------------------------------------------------------------------

// A stable chunk id, so re-indexing REPLACES rather than duplicates. Without this every run leaves
// another copy of the same paragraph in the collection and retrieval quietly starts returning the
// same answer three times, each with a different `indexedAt`.
const chunkId = (corpus, source, n) => `${corpus}:${source}#${n}`;

// `vectors.records()` answers with an ENVELOPE — { collection, count, records } — not a bare list.
// One reader for it, because the smoke test's double returned a plain array and that difference
// stayed invisible until the first real index run died on "rows is not iterable".
const rowsOf = (r) => (Array.isArray(r) ? r : (r && r.records) || []);

// Re-index by FILE HASH. A corpus is mostly unchanged on any given run, and embedding is the only
// expensive part of this whole pipeline — so a file whose hash matches what is already stored costs
// zero embedding calls. The hash lives on every chunk (it is the FILE's hash, not the chunk's),
// which is also what makes staleness detectable later without re-reading anything.
function indexedState(collection) {
  const byFile = new Map();
  let rows = [];
  try {
    rows = rowsOf(vectors.records(collection));
  } catch {
    return byFile;
  }
  for (const r of rows) {
    const m = (r && r.meta) || {};
    if (!m.source) continue;
    // `spanHash` is absent on every chunk written before it existed, and `|| null` is what makes
    // that compare equal to an unspanned file's signature instead of re-cutting the world.
    if (!byFile.has(m.source)) byFile.set(m.source, { hash: m.hash, spanHash: m.spanHash || null, ids: [] });
    byFile.get(m.source).ids.push(r.id);
  }
  return byFile;
}

// CREATE-OR-REFRESH — RFC-058 §7. The working-corpus flow (write research to a file, embed it,
// query it without ever reading it whole) needs `index` to be able to bring a corpus into being,
// because there is no other create door: `corpora.json` is hand-written and the `+ corpus` form is
// a human surface. Shipped for a while with only the refresh half, which left the RFC's own
// four-line example dead on its second line.
//
// The shape arguments are the ENGINE's, not a permission model — the same call backs the human's
// form. Who may do what is decided at the agent-facing door (context.cjs): an agent picks either
// kind (`working` by default), and what the door still refuses is RESHAPING or dropping a corpus
// that is already permanent.
//
// `kind` is in the rewrite condition below on purpose: passing it alone, with no root or glob,
// changes an existing corpus's kind and keeps everything else. That is PROMOTION — finished
// research becoming documentation other agents can find — and it costs no embeddings, because the
// collection is named after the corpus, not after its kind.
async function index(name, { maxChars = MAX_CHARS, root, glob, exclude, kind, agents, registry, as } = {}) {
  let corpus = corpusNamed(name);

  if (!corpus || root || glob || exclude || kind || registry || agents !== undefined) {
    const nextKind = kind || (corpus && corpus.kind) || "working";
    // THE AUDIENCE, AND THE ONE CASE THAT IS NOT INHERITANCE: a corpus coming into being as
    // permanent, or being promoted into permanent, with nothing said about who it is for. That is
    // where the default lands on the MAKER — publishing to every agent is a decision, and the
    // absence of a word must not make it. Everywhere else the existing audience carries over, so
    // a plain refresh can never quietly re-publish something.
    const born = !corpus || (nextKind === "permanent" && (!corpus || corpus.kind !== "permanent"));
    const audience =
      agents !== undefined
        ? agents
        : corpus && corpus.agents !== undefined
          ? corpus.agents
          : born && nextKind === "permanent" && as
            ? [String(as)]
            : undefined;
    const fed = registry || (corpus && corpus.registry);
    const next = {
      name,
      kind: nextKind,
      ...(fed
        ? { registry: String(fed) }
        : {
            root: root ? path.resolve(root) : corpus && corpus.root,
            glob: glob || (corpus && corpus.glob) || "**/*.md",
            ...(exclude ? { exclude } : corpus && corpus.exclude ? { exclude: corpus.exclude } : {}),
          }),
      ...(audience !== undefined ? { agents: audience } : {}),
    };
    if (!next.registry && !next.root)
      throw new Error(`no corpus "${name}" — pass a root to create one (or a registry project), or add it to ${CONFIG}`);
    // A root that does not exist indexes zero files and reports success, which reads as "my research
    // is embedded" and answers nothing forever after. Fail where the typo is.
    if (next.root && !fs.existsSync(next.root)) throw new Error(`root does not exist: ${next.root}`);
    // Same failure, registry flavour: a project code the projects file does not know resolves every
    // row to "", walks zero files, and reports success. `absPathOf` is the resolver, so it is also
    // the probe — a project it cannot root is a project this corpus cannot read.
    if (next.registry && !registryMod().absPathOf({ project: next.registry, path: "probe.md" }))
      throw new Error(`unknown project "${next.registry}" — the projects file has no root for it`);
    saveCorpora(corpus ? corpora().map((c) => (c.name === name ? next : c)) : [...corpora(), next]);
    corpus = next;
  }

  const collection = collectionOf(corpus);
  const before = indexedState(collection);
  const present = new Set();

  let indexed = 0;
  let skipped = 0;
  let conceptsWritten = 0;
  // Sources whose registration was SKIPPED because their concepts are already in the store under
  // their home — so a `concepts: 0` can be read as "nothing owed" rather than as "nothing happened",
  // which is the half of G-112 that made the defect invisible for a day.
  const conceptsHeld = [];
  const conceptFailures = [];
  let changed = 0;
  let spanned = 0;
  let retired = 0;
  // RFC-099 §2.5 — WHAT THE SWEEP TOOK, carried up beside what was retired. The store collects a
  // memory whose last subject left, and `replaceFrom` hands back the count; a pass that retired
  // concepts and did not say how many memories went with them leaves the author to find a smaller
  // number later, which is the one thing `c-nothing-disappears-silently` forbids.
  let memoriesCollected = 0;
  const memoriesGone = [];
  // Taken BEFORE phase 1 so "did this source declare anything last time" is answerable after the
  // phase has started rewriting the store. Safe to snapshot: `replaceFrom` only ever touches rows
  // homed to the source it was called for, so no other source's write can invalidate this question.
  const declaredBefore = new Set(concepts.read().map((r) => r && r.home).filter(Boolean));

  // THREE PHASES, AND THE ORDER IS THE WHOLE POINT (RFC-093, `d-the-pass-registers-before-it-cuts`).
  // Cuts are derived from the concept store, and `docs=` is a corpus address — so the stanza that
  // decides how a file is cut routinely lives in ANOTHER file, which `entriesOf` may well hand over
  // afterwards: `docs/API.md` sorts before `docs/ONTOLOGY.md`. Register-then-cut in one loop cuts
  // API.md against a store that does not yet know about it, and the hash skip then means the pass
  // never comes back. So every stanza in the corpus lands first, every retirement second, and
  // nothing is cut until the store is whole.

  // PHASE 1 — REGISTER. Reads each file once, writes the stanzas, and remembers the text for phase 3.
  const planned = [];
  for (const e of entriesOf(corpus)) {
    const source = e.source;
    present.add(source);
    let text = "";
    try {
      text = fs.readFileSync(e.abs, "utf8");
    } catch {
      continue;
    }
    const hash = hashOf(text);
    const known = before.get(source);
    planned.push({ e, source, text, hash, known });
    // An unchanged file's stanza is unchanged with it — but "unchanged" was being read off the CHUNK
    // hash, and that hash is written by phase 3 from a path separate from registration. So it proved
    // only "this file was cut" while being read as "this file was cut AND registered", which were the
    // same event only from the commit that added registration onward. G-112: the `systemlynx` corpus
    // was cut by a shell that predated that commit, writing the exact token that then certified a
    // registration which never happened — and because both inputs are on-disk state, every later pass
    // in every later process skipped it identically. Permanent and self-sealing, and reported as the
    // `concepts: 0` a genuinely unchanged corpus reports.
    //
    // THE SKIP NOW HAS TO PROVE WHAT IT CLAIMS: either this document declares nothing, or its
    // concepts are genuinely in the store under its own home. `declaredBefore` was already built
    // above and sitting here unread.
    //
    // The `<ontology` test is a cheap OVER-approximation and deliberately not the decision — a regex
    // over that string counts fenced examples, which is measured to overstate the stranded set (4
    // documents where the truth was 2). A false positive costs one wasted parse that `stanzaOf` then
    // rules on; a false negative is impossible, because no stanza exists without the string. This
    // skips the REGISTRATION only; the file still faces phase 3, because what changed may be a span
    // declared somewhere else entirely.
    if (known && known.hash === hash && !(text.includes("<ontology") && !declaredBefore.has(source))) {
      if (text.includes("<ontology")) conceptsHeld.push(source);
      continue;
    }
    // THE STANZA IS READ BEFORE THE CHUNK BRANCH BELOW, because a document can declare concepts and
    // chunk to NOTHING — a stanza over sections under MIN_CHARS is exactly that shape — and
    // registering only alongside a chunk write would leave those concepts unregistered with no one
    // told. Indexing is registering for every document that changed, whether or not it had prose
    // worth cutting.
    const stanza = await concepts.stanzaOf(text, { home: source });
    if (stanza.scope) {
      const w = await concepts.replaceFrom(source, stanza.concepts, stanza);
      conceptsWritten += (w.wrote || []).length;
      memoriesCollected += w.memoriesCollected || 0;
      memoriesGone.push(...(w.collected || []));
      if (w.indexed && !w.indexed.ok) conceptFailures.push({ source, why: w.indexed.why });
    } else if (stanza.refused) {
      // G-123 — A REFUSAL IS NOT A REMOVAL, and the arm below exists for a removal. Falling through
      // to it retired everything this document had registered, silently, because `stanzaOf` gave a
      // bad scope the same answer as no stanza at all. The guard is the ABSENCE of a refusal rather
      // than a new branch beside the old one, so there is one rule about what retires and not two.
      //
      // IT RIDES THE CHANNEL THAT ALREADY EXISTS. `conceptFailures` is read by this pass's own
      // report, so an author who indexes learns what was refused and what would have been accepted,
      // which is the whole of `c-a-refused-scope-is-told-apart-from-no-stanza` — and the proof of
      // that claim belongs HERE rather than on `stanzaOf`, because what an author meets is the
      // report and not the verb behind it.
      conceptFailures.push({ source, why: stanza.refused.why, refusedScope: stanza.refused.scope });
    } else if (declaredBefore.has(source)) {
      // THE WHOLE STANZA WAS REMOVED, which is not the same event as a concept being dropped FROM one
      // and was the hole: `stanzaOf` answers `{scope:null}` for a document with no ontology block, so
      // guarding the write on `stanza.scope` meant a de-stanza'd document retired nothing. Its
      // concepts stayed in the store, which left their spans live, which left the dependent files'
      // span hashes unchanged — so `c-removing-the-stanza-reverts-the-cuts` was false in all three
      // places at once: the store, the hashes, and the cuts. Found by writing the proof for it.
      //
      // Only for a source that actually declared something, so an ordinary prose document does not
      // pay a registry write on every edit.
      const gone = await concepts.replaceFrom(source, []);
      retired += gone.removed || 0;
      memoriesCollected += gone.memoriesCollected || 0;
      memoriesGone.push(...(gone.collected || []));
    }
  }

  // PHASE 2 — RETIRE, and it is before the cuts for phase 1's reason running backwards. A file that
  // no longer exists takes its chunks with it AND the concepts it declared (RFC-093, "Retiring is
  // de-registering") — one motion out, matching the one motion in. For a registry-fed corpus the
  // file set IS the project's registry rows, so a document that retires simply leaves `present`.
  // Retiring it AFTER the cuts would leave its dependents cut against spans that no longer exist,
  // with nothing to re-cut them until something else in those files happened to change.
  //
  // An EDGE whose target's home retired is deliberately not touched here. Deleting it would destroy
  // the evidence that something ever pointed there, so it survives and becomes a pointer-checker
  // finding instead — which is why `c-an-orphaned-edge-survives-and-is-reported` is the opposite
  // shape from the two claims either side of it.
  let removed = 0;
  for (const [source, known] of before) {
    if (present.has(source)) continue;
    await vectors.replaceWhere(collection, { source }, []);
    removed += known.ids.length;
    const gone = await concepts.replaceFrom(source, []);
    retired += gone.removed || 0;
    memoriesCollected += gone.memoriesCollected || 0;
    memoriesGone.push(...(gone.collected || []));
  }

  // PHASE 3 — CUT, against a store that is now whole. One read of it for the corpus, not one per file.
  const rows = concepts.read();
  for (const { e, source, text, hash, known } of planned) {
    const spans = spansOf(corpus.name, source, rows);
    const spanHash = spanSignature(spans);
    // BOTH HASHES, because either one moving changes the cuts: the bytes, or the spans claiming them.
    if (known && known.hash === hash && known.spanHash === spanHash) {
      skipped += known.ids.length;
      continue;
    }
    const chunks = chunkMarkdown(text, { maxChars, spans });
    if (!chunks.length) {
      // A file that chunks to nothing but HAS an entry must lose it, or a doc emptied to a stub
      // keeps answering from the version that had content.
      if (known) await vectors.replaceWhere(collection, { source }, []);
      continue;
    }
    if (spans.length) spanned += 1;
    const docs = chunks.map((c, n) => ({
      id: chunkId(corpus.name, source, n),
      text: c.text,
      meta: {
        kind: "docchunk",
        corpus: corpus.name,
        corpusKind: corpus.kind || "permanent",
        source,
        // The file's SUBSCOPE, when the corpus assigns one — a registry row's document kind. Safe
        // under the hash-skip above: the kind is declared by a leaf IN the file, so a kind that
        // changes changes the hash too and the chunk is rewritten with its new sub.
        ...(e.sub ? { sub: e.sub } : {}),
        headingPath: c.headingPath,
        line: c.line,
        part: c.part || null,
        // The concept this chunk belongs to, and where it sits in that concept's span. FLAT on the
        // meta for `concept`, because `replaceWhere`/`records` filter by strict equality on a meta
        // key — which is the door span-ordered delivery comes through.
        ...(c.concept ? { concept: c.concept } : {}),
        ...(c.span ? { span: c.span } : {}),
        // The headings this region merged. Delivery needs it because a merged region is pathed by its
        // shallowest section, so a sibling heading absorbed into it is not in `headingPath` at all.
        ...(c.covers ? { covers: c.covers } : {}),
        hash,
        // Stored even when null, so the next pass's comparison reads a declared value rather than
        // the absence that means "written before spans existed".
        spanHash,
        indexedAt: new Date().toISOString(),
      },
    }));
    // replaceWhere, not upsert: a file that LOST a section leaves orphan chunks behind otherwise,
    // and an orphan chunk is the worst kind — it reads as current and describes something deleted.
    await vectors.replaceWhere(collection, { source }, docs);
    indexed += docs.length;
    if (known) changed += 1;
  }

  return {
    corpus: corpus.name,
    kind: corpus.kind || "permanent",
    collection,
    files: present.size,
    indexed,
    changedFiles: changed,
    skipped,
    removed,
    spanned,
    concepts: conceptsWritten,
    conceptsRetired: retired,
    // ALWAYS PRESENT, never spread conditionally. A count that is absent when it is zero cannot be
    // asserted on — a typed check against a missing path is a loud red that says nothing about the
    // sweep — and this is the field a reader checks to learn that nothing went. The ADDRESSES are
    // spread, because a list is only meaningful when it has something in it.
    memoriesCollected,
    // G-112 — `concepts: 0` reads two ways and they are opposite: nothing was owed, or something was
    // owed and skipped. `conceptsHeld` names the documents that declare and were passed over because
    // their concepts are already in the store, so the zero is readable.
    ...(conceptsHeld.length ? { conceptsHeld } : {}),
    ...(conceptFailures.length ? { conceptFailures } : {}),
    ...(memoriesGone.length ? { memoriesGone: memoriesGone.slice().sort() } : {}),
    at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------
// RFC-058 §5 — RETRIEVAL
// ---------------------------------------------------------------------------------------------

// Every result says WHERE it came from and AS OF WHEN, and whether the file has moved on since.
// Staleness that is visible is survivable; staleness that is silent is the whole reason RAG rots.
function staleness(corpus, source, hash) {
  try {
    const live = hashOf(fs.readFileSync(absOf(corpus, source), "utf8"));
    return live !== hash;
  } catch {
    return true; // the file is gone — the chunk is describing something that no longer exists
  }
}

// `corpus` and `source` are QUERY FILTERS, not separate servers. Narrowing to one document is
// `{ q, source: "research/vendor-api.md" }` — the compartmentalisation is a good filter, never a
// second system.
//
// With no corpus named, only PERMANENT corpora are searched, and only those this agent CARRIES
// (see the audience note above). A working corpus is an agent's own research dump and must not
// surface in someone else's question about the framework; a permanent corpus somebody else's
// expert carries is the same problem one layer up.
//
// THE UNCARRIED ONES ARE STILL SEARCHED, AND THAT IS DELIBERATE. They cost the same vectors query
// they cost today, and their hits come back as `withheld` — a count and the corpus names, never
// the text. Dropping them before the search would make the answer cheaper and the blindness
// permanent: an agent cannot name a corpus it has never heard of, and `corpus:` is the override
// that makes scoping safe.
// HOW A CORPUS IS NAMED: `name` (everything), `name:sub` (one subscope), or `name:a|b|c` — pipes,
// the system's list syntax everywhere. The first colon splits; everything after it is subscopes.
function parseCorpusRef(ref) {
  const s = String(ref == null ? "" : ref).trim();
  const i = s.indexOf(":");
  if (i < 0) return { name: s, subs: null };
  const subs = s
    .slice(i + 1)
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);
  return { name: s.slice(0, i), subs: subs.length ? subs : null };
}

async function search({ q, corpus, source, limit = 5, min = 0, as = null } = {}) {
  if (!q || !String(q).trim()) return { error: "a question is required" };
  const all = corpora();
  // One ref or several — a string is one, an array is a sweep. Each entry may carry subscopes.
  const refs = (corpus == null ? [] : Array.isArray(corpus) ? corpus : [corpus])
    .map(parseCorpusRef)
    .filter((r) => r.name);
  const named = refs.length > 0;
  const byName = new Map(refs.map((r) => [r.name, r]));
  const wanted = named
    ? all.filter((c) => byName.has(c.name))
    : all.filter((c) => (c.kind || "permanent") === "permanent");
  if (named && !wanted.length)
    return { error: `no corpus "${refs.map((r) => r.name).join('", "')}"`, corpora: all.map((c) => c.name) };
  // A name that resolves to nothing, beside names that do, is SAID — a typo that reads as an empty
  // corpus answers wrong forever.
  const unknown = refs.map((r) => r.name).filter((n) => !all.some((c) => c.name === n));

  // NAMING A CORPUS READS IT, WHATEVER THE AUDIENCE SAYS — one name or a list of them. "Go look
  // at X" must stay answerable, and a corpus carried by nobody exists precisely to be pointed at,
  // which includes being pointed at BESIDE others (the doc-registry design, 2026-11-06: scoped to
  // no one, named at the moment of need, cross-scope by adding names). The first cut held
  // uncarried names in a list back as `withheld`, and the pilot corpus was unreachable by the very
  // multi-search built for it. `withheld` remains the UNSCOPED search's honesty — named is read.
  const override = named;
  const mine = (c) => override || carries(c, as);
  const k = Math.max(1, Number(limit) || 5);
  const out = [];
  const held = new Map();
  for (const c of wanted) {
    const subs = named ? (byName.get(c.name) || {}).subs : null;
    const wantedSubs = subs ? subs.map(normSub) : null;
    let hits = [];
    try {
      hits = await vectors.search(collectionOf(c), String(q), {
        // A subscope filter discards hits AFTER ranking, so it fetches deeper to keep `limit` honest.
        k: wantedSubs ? k * 4 : k,
        min,
        ...(source ? { where: { source } } : {}),
      });
    } catch {
      continue; // a corpus that was never indexed is an empty answer, not a failure
    }
    for (const h of hits || []) {
      const m = (h && h.meta) || {};
      // The parent name alone includes every subscope; naming subscopes filters to exactly those.
      if (wantedSubs && !wantedSubs.includes(normSub(m.sub))) continue;
      if (!mine(c)) {
        const row = held.get(c.name) || { corpus: c.name, hits: 0, best: 0 };
        row.hits += 1;
        row.best = Math.max(row.best, Number(h.score) || 0);
        held.set(c.name, row);
        continue;
      }
      out.push({
        text: h.text,
        score: h.score,
        corpus: c.name,
        source: m.source,
        ...(m.sub ? { sub: m.sub } : {}),
        headingPath: m.headingPath || [],
        line: m.line,
        part: m.part || null,
        // RFC-092 — the concept that owns this chunk's span (stamped by the cutter, RFC-093) rides
        // the search result, so the answer can arrive oriented instead of as a naked excerpt.
        ...(m.concept ? { concept: m.concept } : {}),
        indexedAt: m.indexedAt,
        stale: staleness(c, m.source, m.hash),
      });
    }
  }
  // ONE RANKED LIST, however many corpora fed it — merged by score, exactly as a single corpus ranks.
  out.sort((a, b) => (b.score || 0) - (a.score || 0));
  const withheld = [...held.values()].sort((a, b) => b.best - a.best);
  return {
    q: String(q),
    searched: wanted.filter(mine).map((c) => c.name),
    results: out.slice(0, k),
    // Said, never silently dropped — this is the line that makes `corpus:` reachable.
    ...(withheld.length ? { withheld } : {}),
    ...(unknown.length ? { unknown } : {}),
  };
}

// Cheap because `corpus` is a first-class field from day one — miserable to add later.
/**
 * RFC-093 slice 3c — SPAN-ORDERED DELIVERY. Retrieval through a concept gets the whole subject back,
 * assembled at read time from parts sized for the index.
 *
 * Concept-completeness is a DELIVERY property here, not a storage one — that is the trade the
 * approval block named as most worth rejecting, and this function is where it is paid: `MAX_CHARS`
 * still splits inside a span, so the parts are reassembled in order rather than stored whole.
 *
 * TWO WAYS A CHUNK IS SELECTED, and the second is the one that matters (`d-delivery-resolves-by-address`).
 * The fast path is `meta.concept`, written by the cutter. But `regionsOf` tags a shared region with the
 * FIRST concept that claimed it, and several concepts naming one heading is ordinary rather than a
 * defect: SystemLynx has `client`, `node-client` and `browser-client` all pointing at `#Client`. So the
 * concept's own `docs=` addresses are the truth and the tag is a shortcut — otherwise a specialisation
 * sharing its parent's section delivers nothing at all.
 *
 * Sync, because every read it makes is: the concept registry is a file and so is the vector store.
 */
function proseOf({ id, scope } = {}) {
  const found = concepts.lookup({ id, scope });
  // `lookup` says `why` on a malformed id or scope and `said` on a genuine miss — and `said` is the
  // half that carries the nearest names. Reading only one of them throws away the useful answer.
  if (!found || !found.found)
    return {
      found: false,
      why: (found && (found.why || found.said)) || `no concept ${scope}:${id}`,
      ...(found && found.near && found.near.length ? { near: found.near } : {}),
      parts: [],
      text: "",
    };
  const rec = found.concept;
  const address = `concept:${rec.scope}:${rec.id}`;

  // Grouped by the document they name, in the order the author declared them — a concept whose prose
  // spans two files reads in the order its stanza put them, not in whatever order a store returns.
  const wanted = new Map();
  const malformed = [];
  for (const a of rec.docs || []) {
    const m = DOCS_ADDRESS.exec(String(a));
    if (!m) {
      malformed.push(String(a));
      continue;
    }
    const key = `${m[1]}\u0000${m[2]}`;
    if (!wanted.has(key)) wanted.set(key, new Set());
    wanted.get(key).add(m[3].trim());
  }

  const parts = [];
  const unreachable = [];
  for (const [key, headings] of wanted) {
    const [corpusName, source] = key.split("\u0000");
    const corpus = corpusNamed(corpusName);
    if (!corpus) {
      unreachable.push({ corpus: corpusName, source, headings: [...headings], why: "no such corpus" });
      continue;
    }
    let rows = [];
    try {
      rows = rowsOf(vectors.records(collectionOf(corpus)));
    } catch {
      rows = [];
    }
    const mine = rows.filter((r) => {
      const m = (r && r.meta) || {};
      if (m.source !== source) return false;
      if (m.concept === address) return true;
      // THE ABSORBED-HEADING CASE. `covers` names every heading the region merged, so a concept whose
      // claimed heading was swallowed by another concept's wider span still finds its chunk. Measured
      // before this existed: alpha claiming two adjacent headings and beta claiming the second left
      // beta delivering ZERO — the merged region was pathed `Guide › Alpha One` and the string
      // "Alpha Two" appeared nowhere in it. Reported to me as "brings a neighbour along"; it was worse.
      if (typeof m.covers === "string" && m.covers.split("|").some((h) => headings.has(h))) return true;
      // ANYWHERE IN THE PATH, NOT JUST AT THE END. A span ends at the next heading of same-or-higher
      // DEPTH, so it CONTAINS every subsection nested under the heading it names — and in a corpus
      // indexed before span alignment those subsections are chunks of their own, pathed by their own
      // titles. Matching only the last element delivered the preamble and nothing else: measured on
      // SystemLynx's real corpus, `client` came back as 184 characters where its span is ~5,900.
      const path = Array.isArray(m.headingPath) ? m.headingPath : [];
      return path.some((h) => headings.has(h));
    });
    if (!mine.length) {
      // SAID, not swallowed. A concept pointing at a document nothing has indexed answers with silence
      // otherwise, which reads exactly like a concept that has no prose.
      unreachable.push({ corpus: corpusName, source, headings: [...headings], why: "no chunk carries it" });
      continue;
    }
    // Document order first — `line` is the source line, which `part` alone cannot stand in for once a
    // concept spans two sections of one file — then the part within a split.
    mine.sort((a, b) => (a.meta.line || 0) - (b.meta.line || 0) || ((a.meta.span && a.meta.span.part) || 1) - ((b.meta.span && b.meta.span.part) || 1));
    for (const r of mine)
      parts.push({
        corpus: corpusName,
        source,
        headingPath: r.meta.headingPath || [],
        part: (r.meta.span && r.meta.span.part) || null,
        of: (r.meta.span && r.meta.span.of) || null,
        chars: String(r.text || "").length,
        text: r.text,
      });
  }

  return {
    found: true,
    concept: address,
    label: rec.label || rec.id,
    parts,
    text: parts.map((p) => p.text).join("\n\n"),
    ...(unreachable.length ? { unreachable } : {}),
    ...(malformed.length ? { malformed } : {}),
  };
}

async function drop(name) {
  const corpus = corpusNamed(name);
  if (!corpus) return { error: `no corpus "${name}"` };
  const collection = collectionOf(corpus);
  let n = 0;
  try {
    n = rowsOf(vectors.records(collection)).length;
  } catch {}
  await vectors.drop(collection);
  return { corpus: corpus.name, collection, dropped: n };
}

// What exists, what is indexed, and how much of it has drifted from disk.
function listCorpora() {
  return corpora().map((c) => {
    let rows = [];
    try {
      rows = rowsOf(vectors.records(collectionOf(c)));
    } catch {}
    const sources = new Set(rows.map((r) => (r.meta || {}).source).filter(Boolean));
    // MATCHED vs INDEXED. Reporting only what is embedded made a corpus he had just defined read
    // as `0 files · 0 chunks` — which looks like "there is nothing there" and means "you have not
    // pressed index yet". Those are different sentences and the surface has to say which.
    let matched = 0;
    try {
      matched = filesOf(c).length;
    } catch {}
    const stale = rows.filter((r) => {
      const m = r.meta || {};
      return m.source && staleness(c, m.source, m.hash);
    }).length;
    const last = rows.map((r) => (r.meta || {}).indexedAt).filter(Boolean).sort().pop() || null;
    return {
      name: c.name,
      kind: c.kind || "permanent",
      agents: audienceOf(c),
      ...(c.registry ? { registry: c.registry } : { root: c.root, glob: c.glob || "**/*.md" }),
      // his statement on how to read hits from this shelf — the panel edits it, retrieval prints it
      ...(c.treatment ? { treatment: c.treatment } : {}),
      matched,
      files: sources.size,
      chunks: rows.length,
      stale,
      lastIndexed: last,
    };
  });
}

// THE PROJECTS THAT HAVE A REGISTERED DOCUMENT — distinct `project` across the documents registry,
// read straight off the file the shell owns (same source the hub's registry read uses). A project
// with no row is not swept: there is nothing to make searchable.
const DOCS_REGISTRY_FILE = () => process.env.AUTOBOT_DOCUMENTS || path.join(os.homedir(), ".autobot", "documents.json");
function registryProjects() {
  try {
    const raw = JSON.parse(fs.readFileSync(DOCS_REGISTRY_FILE(), "utf8"));
    const rows = Array.isArray(raw) ? raw : [];
    return [...new Set(rows.map((r) => r && r.project).filter(Boolean))].sort();
  } catch {
    return [];
  }
}

// EVERY REGISTERED PROJECT GETS A SEARCHABLE DOC-REGISTRY — gaps/AGENTS…, G-45 (filed by BUApp at
// his direction). Registration is already automatic: a leaf, the watcher, a row, the band's count.
// The corpus that makes a project's documents SEARCHABLE was the one step that waited for an agent
// to notice it was missing — and the symptom is invisible, because an empty search reads exactly
// like "never decided", which is the failure `context-retrieval` is written to prevent. It names
// `<project>-doc-registry` as the door every rfc-authoring run opens before designing; for 7 of 8
// projects that door answered nothing.
//
// This sweeps the registry for every project that has a registered document and ensures each has its
// doc-registry corpus, registry-fed and NAMED-ONLY — carried by nobody, answered only when named.
// Named-only is the POLICY, not a default: a doc-registry in every agent's unscoped search loads one
// project's plans onto every other agent (measured — buapp-doc-registry had shipped to `everyone`,
// 709 chunks, which this sweep corrects back to named-only). Idempotent: unchanged files cost zero
// embeddings (hash-based), so it is cheap to run at every boot. It dedups by the registry CODE, never
// the corpus name, so the existing `systemview-doc-registry` (fed by `systemview-test`) is refreshed,
// never duplicated. A project the projects file cannot root makes `index` throw — caught here, so one
// unrootable project never stops the rest.
//
// `indexFn` / `projectsOf` / `existingOf` are seams: the resolution — which code becomes which corpus,
// deduped and named-only — is provable without a running embedder.
async function ensureRegistryCorpora({ as = null, indexFn = index, projectsOf = registryProjects, existingOf = corpora } = {}) {
  const codes = projectsOf();
  const existing = existingOf();
  const out = [];
  for (const code of codes) {
    const have = existing.find((c) => c.registry === code);
    const name = have ? have.name : `${String(code).toLowerCase()}-doc-registry`;
    try {
      const r = (await indexFn(name, { registry: code, kind: "permanent", agents: [], as })) || {};
      out.push({ code, name, ok: true, indexed: r.indexed || 0, skipped: r.skipped || 0, changed: r.changedFiles || 0 });
    } catch (e) {
      out.push({ code, name, ok: false, error: String((e && e.message) || e) });
    }
  }
  return out;
}

module.exports = {
  chunkMarkdown,
  spansOf,
  regionsOf,
  proseOf,
  splitLong,
  corpora,
  saveCorpora,
  corpusNamed,
  registryProjects,
  ensureRegistryCorpora,
  treatmentOf,
  audienceOf,
  carries,
  collectionOf,
  filesOf,
  entriesOf,
  parseCorpusRef,
  normSub,
  globToRe,
  plan,
  index,
  search,
  drop,
  listCorpora,
  chunkId,
  hashOf,
  CONFIG,
  MAX_CHARS,
  MIN_CHARS,
};
