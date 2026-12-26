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
      .map((u) => ({ ref: String(u.ref), relationship: u.relationship || null })),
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

module.exports = { keyFor, addressOf, resolve, mint, retire, about, all, FILE, NO_PROJECT };
