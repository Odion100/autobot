// RFC-100 §6 — THE INSTANCE: A STANZA MINTS A NODE, AND THE NODE RESOLVES.
//
// A document's foot already says what it is ABOUT. What nothing could do until now is treat the
// document itself as a thing in the graph — dial it, see what it points at, walk from a definition
// back to every document that references it. The concepts a stanza DECLARES are durable through the
// `home=` join; what a stanza POINTS AT was not durable anywhere. `collectFor` re-reads the file on
// every collection and persists the result only as per-run hold rows that clear when the run closes,
// so "walk from this gap to what it references" had no record behind it. This is that record.
//
// ── WHY ITS OWN FILE, AND NOT A ROW IN concepts.json ─────────────────────────────────────────────
//
// Because ten guards in concepts.cjs are written as `kind !== "memory"` to mean *is a concept*, and
// a third kind makes every one of them wrong at once — silently, in ten different disguises: the
// vocabulary read, `enumerate`'s counts, the findings pass comparing a body-less record against real
// bodies, the orrery. That is the narrowed-guard shape exactly (a guard whose real population is one
// tenant, stated nowhere), and the remedy for it is not to audit ten sites and hope the eleventh
// never gets written — it is to not create the ambiguity. §7's citizenship bounds say chunks are
// "excluded from pairwise findings and the orrery"; a separate file makes that STRUCTURAL rather
// than a rule ten readers have to keep.
//
// It is still the concept store: the store is a directory, and `concepts.json`, `concept-holds.json`
// and `staleness.json` already live in it side by side.
//
// ── THE KEY IS THE PATH, AND THAT WAS ARGUED BEFORE THE PRESS ────────────────────────────────────
//
// `instance:<project>:<path>`, never `instance:<scope>:<document-id>`. Three measurements settled it
// (RFC-100 §6's adopted thread): fifteen `SKILL.md` feet carry a stanza and NONE carry a registration
// leaf, so a document id would mint nothing for the largest population of stanzas; a document id is a
// contested global namespace with an open gap against it (G-59 — eleven ids contested across five
// repos, and `upsert` refuses a second live claimant precisely because the number cannot be allowed
// to split); and a stanza's scope is not the document's project, so scope cannot disambiguate an id
// either. The registry id rides as `docId`, an attribute, resolvable as a SECONDARY lookup.
const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = () => process.env.AUTOBOT_CONTEXT_DIR || path.join(os.homedir(), ".autobot", "context");
const FILE = () => path.join(DIR(), "instances.json");

// NO PROJECT IS WRITTEN AS `-`, NOT AS AN EMPTY SEGMENT. A skill lives outside every project root, so
// `locate` answers `{project: ""}` for the fifteen feet this key exists to serve — and an address
// reading `instance::concept-building/SKILL.md` has a hole in it that looks like a bug at every
// surface it is printed on. Three segments always, and the middle one says "outside every project"
// in a character nobody mistakes for an accident.
const NO_PROJECT = "-";

function readRows() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), "utf8"));
    const rows = Array.isArray(raw) ? raw : Array.isArray(raw && raw.instances) ? raw.instances : [];
    return rows.filter((r) => r && typeof r === "object" && r.key);
  } catch {
    return [];
  }
}

function writeRows(rows) {
  const file = FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ instances: rows }, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

/**
 * The key for a home — `<project>:<path>`, project-relative where a project contains it.
 *
 * TAKES THE `home` STRING THE CONCEPTS ALREADY CARRY, which is what keeps one identity for one
 * document: `replaceFrom` is keyed on `home`, the collection's join is on `home`, and an instance
 * keyed on anything else would be a second notion of which file this is. A skill's home is already
 * the path-shaped `<name>/SKILL.md` that `homeOf` synthesises because no registry row exists to look
 * one up in — so it arrives here needing no special case beyond the project being absent.
 */
function keyFor(home) {
  const h = String(home || "").trim();
  if (!h) return null;
  let project = NO_PROJECT;
  let rel = h;
  if (path.isAbsolute(h)) {
    try {
      const at = require("../markdown/registry.cjs").locate(h);
      if (at && at.project) { project = at.project; rel = at.rel; }
      else rel = h;
    } catch { rel = h; }
  }
  return { project, path: rel, key: `${project}:${rel}` };
}

const addressOf = (rec) => (rec && rec.key ? `instance:${rec.key}` : "");

/**
 * Resolve an instance reference.
 *
 * `instance:<project>:<path>` is the key. `instance:<document-id>` resolves too — through `docId`,
 * and ONLY as a fallback, because the whole argument for the path key is that a document id can be
 * contested and renumbered. A single-segment reference that happens to match two documents' ids is
 * answered as the ambiguity it is rather than resolved to the first.
 */
function resolve(ref) {
  const r = String(ref || "").trim();
  if (!r.startsWith("instance:")) return { found: false, why: "an instance address starts with `instance:`" };
  const rest = r.slice("instance:".length);
  if (!rest) return { found: false, why: "an instance address needs a key — `instance:<project>:<path>`" };
  const rows = readRows();
  const exact = rows.find((x) => x.key === rest);
  if (exact) return { found: true, instance: exact, by: "key" };
  // THE SECONDARY LOOKUP, and it says which door answered so a caller can tell a stable address from
  // a number that may move under it (`c-a-renumber-orphans-nothing`).
  const byId = rows.filter((x) => String(x.docId || "") === rest);
  if (byId.length === 1) return { found: true, instance: byId[0], by: "docId" };
  if (byId.length > 1)
    return {
      found: false,
      why: `${rest} names ${byId.length} documents — a document id is an attribute here, not the key, and it is contested`,
      matches: byId.map(addressOf),
    };
  return { found: false, why: `no instance answers to ${r}`, of: rows.length };
}

/**
 * Mint or replace the instance for a source — the same motion `replaceFrom` uses for its concepts.
 *
 * REPLACED, NOT APPENDED: a document re-indexed is one node whose edges changed, and a second row
 * for one path would fork the identity the key exists to keep singular. A stanza that stops
 * declaring a self-concept still mints — `of: null` is the honest answer for a foot of pure
 * references, which is the commonest gap shape in this repo, and refusing to mint one would leave
 * exactly the documents whose edges matter most unwalkable.
 */
function mint({ home, scope, of = null, uses = [], docId = null, at = Date.now() } = {}) {
  const k = keyFor(home);
  if (!k) return { ok: false, why: "an instance needs the document's home" };
  const rec = {
    kind: "instance",
    key: k.key,
    project: k.project,
    path: k.path,
    of: of || null,
    scope: scope || null,
    home: String(home),
    at,
    ...(() => {
      // THE REGISTRY ID IS DERIVED HERE, not asked of the caller — it is a fact about the file, and
      // the key is already being derived from the file one line up. A caller that had to look it up
      // is a caller that will forget to, and the riding attribute is the whole of how a renumber
      // orphans nothing: it has to be present to be re-derivable.
      if (docId) return { docId: String(docId) };
      try {
        const row = require("../markdown/registry.cjs").byPath(String(home));
        return row && row.id ? { docId: String(row.id) } : {};
      } catch { return {}; }
    })(),
    uses: (Array.isArray(uses) ? uses : [])
      .filter((u) => u && u.ref)
      // THE AUTHORED WEIGHT RIDES THE NODE TOO (RFC-100 §3) — it is part of what the document SAID
      // about this reference, so a reader walking the graph sees the planning decision rather than
      // only its effect on somebody's hold rows.
      .map((u) => ({ ref: String(u.ref), relationship: u.relationship || null, ...(Number.isFinite(u.weight) && u.weight !== 1 ? { weight: u.weight } : {}) })),
  };
  const rows = readRows().filter((r) => r.key !== rec.key);
  rows.push(rec);
  writeRows(rows);
  return { ok: true, instance: rec, address: addressOf(rec) };
}

/** The document left — its node goes with it. A stanza removed is a node retired, not an orphan kept. */
function retire(home) {
  const k = keyFor(home);
  if (!k) return { ok: false, why: "a retirement needs the document's home" };
  const rows = readRows();
  const keep = rows.filter((r) => r.key !== k.key);
  if (keep.length !== rows.length) writeRows(keep);
  return { ok: true, retired: rows.length - keep.length, address: `instance:${k.key}` };
}

/**
 * The documents that stand in a concept's graph — `c-references-become-walkable`.
 *
 * TWO RELATIONS, NAMED SEPARATELY rather than merged into one list: a document that IS an instance of
 * this concept (its foot opens with it as the self-concept) and a document that POINTS AT it are
 * different facts, and a caller that cannot tell them apart cannot answer "what is this" differently
 * from "who cites this".
 */
function about(address) {
  const a = String(address || "").trim();
  if (!a) return { of: [], referencing: [] };
  const rows = readRows();
  return {
    of: rows.filter((r) => String(r.of || "") === a).map((r) => ({ address: addressOf(r), path: r.path, project: r.project, docId: r.docId || null })),
    referencing: rows
      .filter((r) => (r.uses || []).some((u) => u.ref === a))
      .map((r) => ({
        address: addressOf(r),
        path: r.path,
        project: r.project,
        docId: r.docId || null,
        relationship: ((r.uses || []).find((u) => u.ref === a) || {}).relationship || null,
      })),
  };
}

/** Every instance, for the surfaces that list them. Never joined into the concept rows — see the head. */
const all = () => readRows();

// ── RFC-100 §7 · THE CHUNK IS AN INSTANCE TOO — NAMELESS, AND AUTHORED EDGES ARE WHY IT EXISTS ───
//
// A search returns chunks and a chunk is a dead end: an address, a vector in the docs index, and
// nothing to walk. §7 gives it the record shape above one rung down — NAMELESS: no label, no
// aliases, never compared.
//
// NOTHING MINTS AT INDEX TIME. A chunk's identity already exists — it IS its position in its
// document, and the corpus address says so — so 600 chunks do not get 600 records. The resolver
// synthesizes the node on READ: its type is the `docs=` join reversed, its positional edges are
// derived from the document's own heading list at answer time. Derived means never stored and never
// drifting.
//
// AN AUTHORED EDGE IS THE ONLY THING THAT PERSISTS ONE. What the address cannot carry is edges, so
// `uses` on a chunk accepts writes and THE FIRST WRITE CREATES the stored record at that identity.
// That is the whole storage rule, from both sides: written-on chunks have a row, and chunks nobody
// wrote on store nothing.
const CHUNK = /^corpus:([a-zA-Z0-9._-]+):([^#]+)#(.+)$/;

/** Is this a chunk address, and what are its parts? */
function chunkParts(address) {
  const m = CHUNK.exec(String(address || "").trim());
  return m ? { corpus: m[1], source: m[2], heading: m[3].trim(), key: String(address).trim() } : null;
}

/** The STORED half of a chunk — only ever present where somebody authored an edge. */
function chunkRow(address) {
  const k = chunkParts(address);
  if (!k) return null;
  return readRows().find((r) => r.kind === "chunk" && r.key === k.key) || null;
}

/**
 * Write an edge ON a passage — the act that creates its record.
 *
 * STORED ONCE, READ BOTH WAYS. A reciprocal write is refused as a second copy of one fact: the dial
 * prints OUT and IN from the single stored edge, so `used-by` is free and authoring it by hand would
 * be two records to keep in agreement forever.
 *
 * `by` IS THE AUTHOR, recorded because an edge on a passage is a CLAIM somebody made about where a
 * sentence belongs, and the next reader meeting it should know whose reading it is.
 */
function writeChunkEdge(address, { ref, relationship = null, by = null, at = Date.now() } = {}) {
  const k = chunkParts(address);
  if (!k) return { ok: false, why: `${address} is not a chunk address — write corpus:<name>:<source>#<heading>` };
  const target = String(ref || "").trim();
  if (!target) return { ok: false, why: "an edge names what it points at — `concept:<scope>:<id>` or another chunk address" };
  if (target === k.key) return { ok: false, why: "a passage cannot point at itself" };
  // THE RECIPROCAL IS REFUSED BY NAME, not silently deduped: an author who means to say both
  // directions is making the mistake this rule exists to name, and a quiet no-op teaches nothing.
  const mirror = chunkRow(target);
  if (mirror && (mirror.uses || []).some((u) => u.ref === k.key))
    return {
      ok: false,
      why: `${target} already points at this passage — an edge is stored once and read both ways, so the reverse is already on the dial. Writing it again would be a second copy of one fact.`,
    };
  const rows = readRows();
  const at_i = rows.findIndex((r) => r.kind === "chunk" && r.key === k.key);
  const existing = at_i === -1 ? null : rows[at_i];
  const uses = (existing ? existing.uses || [] : []).filter((u) => u.ref !== target);
  const rec = {
    kind: "chunk",
    key: k.key,
    corpus: k.corpus,
    source: k.source,
    heading: k.heading,
    at: existing ? existing.at : at,
    uses: uses.concat([{ ref: target, relationship: relationship || null, by: by || null, at }]),
  };
  if (at_i === -1) rows.push(rec); else rows[at_i] = rec;
  writeRows(rows);
  return { ok: true, chunk: rec, created: at_i === -1, edges: rec.uses.length };
}

/**
 * The passages that point at an address — the IN direction, read off the one stored edge.
 *
 * Works for a concept address and for another chunk's, which is what makes chunk→chunk authoring
 * worth having: a passage that continues an argument three documents away is reachable from both.
 */
const chunksReferencing = (address) => {
  const a = String(address || "").trim();
  if (!a) return [];
  return readRows()
    .filter((r) => r.kind === "chunk" && (r.uses || []).some((u) => u.ref === a))
    .map((r) => ({ key: r.key, relationship: ((r.uses || []).find((u) => u.ref === a) || {}).relationship || null, by: ((r.uses || []).find((u) => u.ref === a) || {}).by || null }));
};

module.exports = {
  keyFor, addressOf, resolve, mint, retire, about, all, FILE, NO_PROJECT,
  chunkParts, chunkRow, writeChunkEdge, chunksReferencing,
};
