"use strict";

// The concept store — RFC-091. The registry is truth; the vector space is derived from it.
//
// Slice 1 is everything the record makes possible with no embedding at all: the durable registry,
// exact lookup with an informative refusal, enumeration of a scope, re-declaration as update, merge,
// the one address resolver, and reverse-edge traversal. Search is slice 2, the verb slice 3, the dial
// log slice 4.

const fs = require("fs");
const os = require("os");
const path = require("path");

// THE ROOT IS ENV-PINNABLE AND context.cjs's IS NOT (RFC-091, d-concept-root-pin). A suite that
// requires a module writing under ~/.autobot with no pin writes HIS LIVE STORE — measured: three junk
// rows into documents.json and RFC-073's row overwritten by a fixture. Resolved per CALL rather than
// at load, so setting the variable after requiring still works; the load-time shape is what forces
// HOME-before-require on jobs, definitions and hooks.
const ROOT = () => process.env.AUTOBOT_CONTEXT_DIR || path.join(os.homedir(), ".autobot", "context");
const FILE = () => path.join(ROOT(), "concepts.json");

// THE COLLECTION IS PINNABLE FOR THE SAME REASON THE ROOT IS. The vector store lives under
// ~/.autobot/vectors with no override of its own, so a suite embeds into his real space unless it
// can name a scratch collection — the shape tests/context.js already uses with its `smoketest-*`
// names. Real embedding, real cosine, a thrown-away collection.
const vectors = require("../apps/vectors.cjs");
const COLLECTION = () => process.env.AUTOBOT_CONCEPTS_COLLECTION || "ctx-concepts";

const SCOPE = /^(system|project:[A-Za-z0-9_.-]+|agent:[A-Za-z0-9_.-]+)$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const isScope = (s) => typeof s === "string" && SCOPE.test(s);
const isId = (s) => typeof s === "string" && ID.test(s);
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : []);

// ── the file ───────────────────────────────────────────────────────────────────────────────────
//
// A STORE THAT ANSWERS EMPTY ON READ FAILURE ERASES ITSELF, and read-modify-write is the amplifier:
// documents.json lost 114 rows that way. Three parts, all of them needed. A READER may treat a broken
// store as empty — a short list is a bad answer, not a destroyed one. A WRITER may never: it throws,
// and it copies the bytes aside first, because a file this code cannot parse is still the only copy
// of those records.

const MISREAD = "the concept registry exists but could not be read as records — refusing to write over it";

function readRaw() {
  let text;
  try {
    text = fs.readFileSync(FILE(), "utf8");
  } catch (e) {
    // Genuinely absent is genuinely empty — a first run has no file and that is not a fault.
    if (e && e.code === "ENOENT") return { ok: true, rows: [] };
    return { ok: false, why: `${MISREAD} (${(e && e.code) || "unreadable"})` };
  }
  if (!text.trim()) return { ok: true, rows: [] };
  try {
    const doc = JSON.parse(text);
    const rows = doc && doc.concepts;
    if (!Array.isArray(rows)) return { ok: false, why: `${MISREAD} (no concepts array)` };
    return { ok: true, rows };
  } catch {
    return { ok: false, why: `${MISREAD} (unparseable JSON)` };
  }
}

/** Every record, for READING. A broken store answers empty rather than throwing at the surface. */
function read() {
  const r = readRaw();
  if (r.ok) return r.rows;
  console.warn(`[concepts] ${r.why} — reads answer empty; writes are refused until it is repaired`);
  return [];
}

/** Every record, for MUTATING. Throws rather than let a write proceed on an assumed-empty registry. */
function readForWrite() {
  const r = readRaw();
  if (!r.ok) {
    try {
      const broken = `${FILE()}.unreadable-${Date.now()}`;
      if (fs.existsSync(FILE()) && !fs.existsSync(broken)) fs.copyFileSync(FILE(), broken);
    } catch {}
    throw new Error(r.why);
  }
  return r.rows;
}

// Temp then rename. writeFileSync straight at the real path leaves a half-written file behind a
// crash, a kill or a full disk — and a half-written registry is exactly the input read-as-empty
// destroys. Rename is atomic within a filesystem, so the real path only ever holds a whole document.
function write(rows) {
  const file = FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ concepts: rows }, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

// ── the address grammar ────────────────────────────────────────────────────────────────────────
//
// One resolver for both slots: `to=` on a relation and `ref=` on a use take the same shape, so a
// relation and a reference resolve identically (RFC-085). `concept:<id>` is the asking scope;
// `concept:<scope>:<id>` crosses the ladder.

function resolveRef(ref, fromScope) {
  if (typeof ref !== "string") return null;
  const s = ref.trim();
  if (!s.startsWith("concept:")) return null;
  const rest = s.slice("concept:".length);
  if (!rest) return null;

  let m = /^system:(.+)$/.exec(rest);
  if (m) return isId(m[1]) ? { id: m[1], scope: "system" } : null;

  m = /^(project|agent):([A-Za-z0-9_.-]+):(.+)$/.exec(rest);
  if (m) return isId(m[3]) ? { id: m[3], scope: `${m[1]}:${m[2]}` } : null;

  // A colon left here is a scope that named no concept — malformed, not a plain id.
  if (rest.includes(":")) return null;
  if (!isScope(fromScope)) return null;
  return isId(rest) ? { id: rest, scope: fromScope } : null;
}

const addressOf = ({ id, scope }) => (scope === "system" ? `concept:system:${id}` : `concept:${scope}:${id}`);

/**
 * RESOLVE AND LOOK UP IN ONE MOTION, because `resolveRef` above PARSES and says nothing whatever
 * about existence — and that fact, already written down in a comment in a sibling file, has now
 * produced OPPOSITE failures at two call sites.
 *
 * - `pointers.cjs` calls it and then looks up, correctly. Its own comment records what happened when
 *   that lookup was once called POSITIONALLY: `{found:false}` for every concept in the store and 44
 *   false `target-missing` findings on a corpus whose concepts were all present — a false RED,
 *   reported as a true count before the signature was read.
 * - `shellService.cjs`'s `at` called it and did NOT look up, so `concept:system:no-such-thing` came
 *   back carrying an id, a scope and no body — a false CLEAN, a dead pointer wearing a hit, in the
 *   door whose entire subject is addresses.
 *
 * So the knowledge existed, in a comment, and did not reach the next caller. A comment doing a
 * mechanism's job is a thing that reads as the answer and is narrower than the question. This is the
 * mechanism: a caller that wants a CONCEPT asks for one, and `resolveRef` is left to the callers who
 * genuinely want a parsed address and nothing more (the edge walkers, which want exactly that).
 *
 * Returns the parsed address either way, so a reader can see it was understood and still found
 * nothing — the distinction between "that is not an address" and "that address names no concept",
 * which `found` alone cannot carry.
 */
function resolveConcept(ref, fromScope) {
  const address = resolveRef(ref, fromScope);
  if (!address) return { ok: true, parsed: false, found: false, ref: String(ref == null ? "" : ref), said: "that is not a concept address" };
  const hit = lookup(address);
  if (!hit || !hit.found || !hit.concept)
    return { ok: true, parsed: true, found: false, ref: String(ref == null ? "" : ref), address: addressOf(address), at: address, said: (hit && hit.said) || "that address names no concept", nearest: (hit && hit.nearest) || [] };
  return { ok: true, parsed: true, found: true, ref: String(ref == null ? "" : ref), address: addressOf(address), at: address, concept: hit.concept };
}

// ── records ────────────────────────────────────────────────────────────────────────────────────

function normalize(input, at) {
  const rec = {
    id: String(input.id).trim(),
    scope: String(input.scope).trim(),
    label: typeof input.label === "string" && input.label.trim() ? input.label.trim() : String(input.id).trim(),
    body: String(input.body).trim(),
    why: typeof input.why === "string" && input.why.trim() ? input.why.trim() : null,
    docs: list(input.docs),
    from: list(input.from),
    aliases: list(input.aliases),
    relations: [],
    uses: [],
    at: Number.isFinite(input.at) ? input.at : at,
    home: typeof input.home === "string" && input.home.trim() ? input.home.trim() : null,
    // RFC-092 — the ids of observations filed under this concept, store-side state rather than
    // authored content. IN THE WHITELIST because normalize is the one gate every stored record
    // passes (replaceFrom included): a field named anywhere else is silently dropped from every
    // concept the indexing write stores — the laqr failure shape, measured twice.
    observations: list(input.observations),
    // RFC-099 §1 — THE KIND, and the one field that makes a record ROT. A memory is a concept
    // record carrying `kind="memory"`; everything else is the curated vocabulary and reads
    // "concept". IN THE WHITELIST for the same reason `observations` is — this is the one gate
    // every stored record passes, `replaceFrom` included, so a field named anywhere else is
    // silently dropped from every record the indexing write stores (the laqr shape, measured twice).
    //
    // SILENCE IS "concept", NOT A THIRD STATE. Every row written before this landing carries no
    // `kind` and is vocabulary, which is what it should read as — so the default is what makes this
    // land without a migration pass over the store.
    kind: input.kind === "memory" ? "memory" : "concept",
    // RFC-099 §6 (slice 4) — WHO OBSERVED IT, AND WHERE TO LOOK. A memory is a record somebody wrote
    // down, so it carries its author and the pointer at what it came from; a curated concept is a
    // definition and carries null for both, because a definition is not somebody's observation.
    //
    // IN THE WHITELIST FOR THE SAME REASON AS `observations` AND `kind`, and the comment above says
    // why in those words: normalize is the one gate every stored record passes, `replaceFrom`
    // included, so a field named anywhere else is silently dropped from every record the indexing
    // write stores. When the note shelf folded into this layer these were the two fields a note had
    // that a concept did not, and losing them would have meant a memory that nobody can attribute and
    // no way back to its source.
    //
    // `by` IS STAMPED BY THE CALLER FROM SESSION IDENTITY AND NEVER SENT BY THE MODEL — the same rule
    // `logDial` states for its own `by`, and the same one the note store applied before the fold.
    by: typeof input.by === "string" && input.by.trim() ? input.by.trim() : null,
    pointer: typeof input.pointer === "string" && input.pointer.trim() ? input.pointer.trim() : null,
  };

  // A relation lives on the SOURCE record and nowhere else. The reverse direction is derived by
  // scanning, which is affordable because the registry is one enumerable file and correct because
  // there is no second copy to drift.
  if (Array.isArray(input.relations))
    for (const r of input.relations) {
      if (!r || typeof r.verb !== "string" || typeof r.to !== "string") continue;
      rec.relations.push({
        verb: r.verb.trim(),
        to: r.to.trim(),
        relationship: typeof r.relationship === "string" ? r.relationship.trim() : null,
        why: typeof r.why === "string" && r.why.trim() ? r.why.trim() : null,
      });
    }

  if (Array.isArray(input.uses))
    for (const u of input.uses) {
      if (!u || typeof u.ref !== "string") continue;
      rec.uses.push({
        ref: u.ref.trim(),
        relationship: typeof u.relationship === "string" ? u.relationship.trim() : null,
      });
    }

  // An id must never also sit on its own alias list — the lookup tries id first, so a self-alias is
  // a row that can never be reached through the alias path and reads as one that can.
  rec.aliases = rec.aliases.filter((a) => a !== rec.id);
  return rec;
}

function validate(input) {
  if (!input || typeof input !== "object") return "a concept record is required";
  if (!isId(input.id)) return `id must be a plain identifier — got ${JSON.stringify(input && input.id)}`;
  if (!isScope(input.scope))
    return `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(input && input.scope)}`;
  if (typeof input.body !== "string" || !input.body.trim()) return "a concept with no body states nothing — body is required";
  return null;
}

/**
 * Save a concept. A re-declared (id, scope) is an UPDATE — the record is replaced in place and no
 * second one appears beside it.
 */
async function save(input, { now = Date.now() } = {}) {
  const bad = validate(input);
  if (bad) return { ok: false, why: bad };

  const rec = normalize(input, now);
  const rows = readForWrite();
  const i = rows.findIndex((r) => r && r.id === rec.id && r.scope === rec.scope);
  const updated = i >= 0;
  // Aliases earned by a past merge are history, not input: a plain re-declaration that forgets to
  // repeat them would retire a name somebody can still search for.
  if (updated) {
    const kept = list(rows[i].aliases).filter((a) => a !== rec.id && !rec.aliases.includes(a));
    rec.aliases = rec.aliases.concat(kept);
    rows[i] = rec;
  } else rows.push(rec);

  write(rows);

  // THE REGISTRY IS TRUTH AND THE SPACE IS DERIVED, so the order is not arbitrary: the record lands
  // first and the vectors follow. A space that cannot be written — no model on disk, a dead embedder
  // — must never cost the record, so the save still succeeded and says what did not happen. reindex()
  // is what puts it right, and it needs nothing but the one file.
  let indexed = { ok: false, why: "not attempted" };
  try {
    if (!vectors.modelReady()) indexed = { ok: false, why: "the local embedding model is not on disk — reindex() when it is" };
    else { await indexOne(rec); indexed = { ok: true }; }
  } catch (err) {
    indexed = { ok: false, why: String((err && err.message) || err).slice(0, 200) };
  }

  return { ok: true, updated, concept: rec, address: addressOf(rec), indexed };
}

// ── the derived space ──────────────────────────────────────────────────────────────────────────
//
// TWO KINDS OF VECTOR AND THE DISTINCTION IS THE WHOLE OF IT. A concept's OWN vector is its body and
// its why — never its label or its id, so homonyms with well-written bodies separate in the space
// even where their names collide. Beside those sit ALIAS ENTRY VECTORS carrying alias text, which
// resolve to a concept and are EXCLUDED from every pairwise reading. So "bodies only" is about what
// the instrument MEASURES, not about what the collection holds.
//
// ONE COLLECTION, not one per scope: a cross-scope convergence can only be called by scoring a
// project concept against a system concept INSIDE ONE RANKING, and collections are separate files
// searched one at a time.

// OBSERVATIONS ARE DELIBERATELY NOT HERE (RFC-092): the geometry instrument reads BODIES — the
// crystal, not the raw material — so an observation filing under a concept must never move what
// that concept embeds to. The ids live on the record (normalize) and nothing turns them into text.
const bodyText = (rec) => [rec.body, rec.why].filter(Boolean).join("\n\n");
const vecId = (rec, kind, i) => (kind === "alias" ? `${rec.scope}|${rec.id}|alias|${i}` : `${rec.scope}|${rec.id}`);

function docsFor(rec) {
  // RFC-099 §3 — THE STAMP IS THE WHOLE FILTER, and it is the strongest argument for a kind over a
  // sibling `<memory>` block. `converging` already asks the space for `{ kind: "concept" }` (that is
  // how alias vectors are told from body vectors), so embedding a memory's body as `kind: "memory"`
  // excludes it from the duplicate engine through a filter that exists and is already load-bearing.
  // Nothing new watches anything.
  const memory = rec.kind === "memory";
  const base = { concept: rec.id, scope: rec.scope, label: rec.label, at: rec.at, home: rec.home || null };
  const out = [{ id: vecId(rec, "body"), text: bodyText(rec), meta: { ...base, kind: memory ? "memory" : "concept" } }];
  // THE KIND IS NAMED BY THE RECORD, NOT BY THE VECTOR — a call made here rather than escalated,
  // because the design says which reads include memories and not which vectors. Nothing authors an
  // alias onto a memory (`remember` writes none), but a memory that ever carried one would put a
  // way-IN into the space stamped `alias`, and every alias read would then be answering a vocabulary
  // question out of the remembered half. One rule, applied to the whole record.
  rec.aliases.forEach((a, i) =>
    out.push({ id: vecId(rec, "alias", i), text: a, meta: { ...base, kind: memory ? "memory-alias" : "alias", alias: a } }),
  );
  return out;
}

/**
 * Put one concept's vectors in the space, replacing whatever it had there before — so a re-declared
 * body does not leave its old one answering, and a dropped alias stops being a way in.
 */
async function indexOne(rec) {
  return vectors.replaceWhere(COLLECTION(), { concept: rec.id, scope: rec.scope }, docsFor(rec));
}

/**
 * Rebuild the whole space from the registry. The registry is truth and this is derived, so dropping
 * the collection costs nothing a walk of the one file cannot put back.
 */
async function reindex() {
  const rows = read();
  const docs = [];
  for (const r of rows) if (r && r.id && r.scope) docs.push(...docsFor(normalize(r, r.at || Date.now())));
  vectors.drop(COLLECTION());
  if (!docs.length) return { collection: COLLECTION(), concepts: 0, vectors: 0 };
  const res = await vectors.index(COLLECTION(), docs);
  return { collection: COLLECTION(), concepts: rows.length, vectors: res.count };
}

// The ladder, as o15 rules it: a reference flows UP, so an ask inside a project sees the system's
// concepts in the SAME ranking. Only the one step is ruled — an agent slot's relationship to a
// project scope is not, so it is not invented here.
const ladderFor = (scope) => (scope === "system" ? ["system"] : [scope, "system"]);

/**
 * Ask the concept space a question. Narrowing changes what the answers are COMPARED AGAINST, not
 * merely what survives the comparison, because vectors.search filters ahead of scoring.
 */
async function ask({ question, scope, scopes, ladder = false, k = 5, min = 0 } = {}) {
  if (typeof question !== "string" || !question.trim()) return { ok: false, why: "a question is required" };
  if (scope !== undefined && !isScope(scope))
    return { ok: false, why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(scope)}` };
  if (scopes !== undefined && (!Array.isArray(scopes) || !scopes.length || !scopes.every(isScope)))
    return { ok: false, why: `scopes must be a non-empty list of real scopes — got ${JSON.stringify(scopes)}` };

  // THREE WAYS TO SAY WHAT IS COMPARED, and no-scope means EVERY scope here on purpose. This is the
  // primitive: the geometry instrument has to score a project concept against another project's to
  // read a convergence at all, so it needs the whole set. What an AGENT gets is narrower — the verb
  // above supplies the asker's own ladder (system, its project, its slot) for an unscoped ask, which
  // is the positional-visibility rule. A door that read every scope by default would hand one
  // project's agent another project's concepts unasked.
  const where = scopes
    ? { scope: scopes }
    : scope === undefined
    ? undefined
    : { scope: ladder ? ladderFor(scope) : scope };
  // Asked for k CONCEPTS, not k vectors — an alias and its own body both matching must not spend two
  // of the asker's slots on one concept.
  const hits = await vectors.search(COLLECTION(), question, { k: Math.max(1, k) * 4, min, where });

  const best = new Map();
  for (const h of hits) {
    const m = h.meta || {};
    if (!m.concept || !m.scope) continue;
    const key = `${m.scope}|${m.concept}`;
    const prev = best.get(key);
    const row = {
      id: m.concept,
      scope: m.scope,
      label: m.label || m.concept,
      at: m.at || null,
      // RFC-099 §3 — AN ASK INCLUDES MEMORIES AND SAYS WHICH ONES THEY ARE. It filters nothing (the
      // `where` above carries scope and nothing else), because retrieval is exactly what the
      // remembered half is for. What it owes the reader is the DISTINCTION: §3.5's whole point is
      // that a memory is not a fact — one dated observation by one agent against prose somebody
      // synthesized — and an answer that cannot tell them apart hands both over as equally settled.
      kind: m.kind === "memory" || m.kind === "memory-alias" ? "memory" : "concept",
      via: m.kind === "alias" || m.kind === "memory-alias" ? "alias" : "body",
      matched: m.kind === "alias" || m.kind === "memory-alias" ? m.alias : null,
      score: h.score,
      text: m.kind === "alias" || m.kind === "memory-alias" ? null : h.text,
    };
    // THE BEST-SCORING VECTOR IS WHAT `via` REPORTS, and nothing overrides that. A first pass
    // preferred the body wherever both landed, on the reasoning that a body is the honest account of
    // why a concept came back — and it was measured wrong: on the query "telemetry" the alias scores
    // 0.93 against the body's 0.49, so preferring the body reported the concept arriving by a route
    // that had almost nothing to do with it. An agent asking why something matched is owed the
    // vector that actually matched.
    if (!prev || row.score > prev.score) best.set(key, row);
  }

  const results = [...best.values()].sort((a, b) => b.score - a.score).slice(0, k);
  return { ok: true, question, scope: scope || null, ladder: !!ladder, comparedAgainst: where ? where.scope : "every scope", count: results.length, results };
}

// ── lookup ─────────────────────────────────────────────────────────────────────────────────────

function distance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

const tokens = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// What NEARLY matched, for the refusal. The claim says the miss names what nearly matched and in
// which scopes, and NEVER a ranked list with a score — so proximity orders this list and no number
// from it leaves the function.
function nearest(rows, id, scope, cap = 5) {
  const asked = String(id).toLowerCase();
  const askedTokens = new Set(tokens(id));
  const scored = [];
  for (const r of rows) {
    if (!r || !r.id) continue;
    if (r.id === id && r.scope === scope) continue;
    // RFC-099 §3 — NEAREST IS A VOCABULARY SUGGESTION, and the design's table does not name it, so
    // this is a call: every caller of `nearest` is answering *which concept did you mean* — the
    // miss text, and §2's constructive refusal naming the nearest existing concepts and the coining
    // path. Offering a memory as the answer to that would propose filing a definition under
    // somebody's dated observation, which is the one direction the split exists to prevent.
    if (r.kind === "memory") continue;
    const names = [r.id].concat(list(r.aliases));
    let best = Infinity;
    let how = null;
    for (const name of names) {
      const n = name.toLowerCase();
      const d = n === asked ? 0 : distance(asked, n);
      const shares = tokens(name).some((t) => askedTokens.has(t));
      const near = Math.min(d, shares ? Math.max(1, Math.abs(n.length - asked.length)) : Infinity);
      if (near < best) {
        best = near;
        how = name === r.id ? "id" : "alias";
      }
    }
    // Close enough to be worth saying, scaled to the length of what was asked for.
    const ceiling = Math.max(2, Math.ceil(asked.length / 2));
    if (best <= ceiling) scored.push({ d: best, id: r.id, scope: r.scope, label: r.label || r.id, matched: how });
  }
  // The SAME id in another scope is the most informative thing a miss can say, so it sorts first
  // whatever its distance — asking the wrong scope is the common mistake, not a typo.
  scored.sort((a, b) => {
    const ea = a.id === id ? 0 : 1;
    const eb = b.id === id ? 0 : 1;
    return ea - eb || a.d - b.d || a.id.localeCompare(b.id);
  });
  return scored.slice(0, cap).map(({ id: nid, scope: nscope, label, matched }) => ({ id: nid, scope: nscope, label, matched }));
}

/**
 * Does this concept exist? A definite answer or a definite no — never a ranked list with a score,
 * and never a bare empty answer.
 *
 * RFC-099 §3 — THIS ONE IS NOT FILTERED, and the reason is the listing/walk split. An address is not
 * a listing: `lookup` answers *is there a record at this address*, and a memory at that address
 * exists. It is also the door `relations()` and the traversal go through, so filtering here would
 * break the walk that `c-a-memory-is-reachable-from-its-subject` is about. What a reader gets to
 * tell them apart is the record itself, which now carries `kind`.
 */
function lookup({ id, scope } = {}) {
  if (!isId(id)) return { found: false, why: `id must be a plain identifier — got ${JSON.stringify(id)}`, near: [], scopes: [] };
  if (!isScope(scope))
    return { found: false, why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(scope)}`, near: [], scopes: [] };

  const rows = read();
  const exact = rows.find((r) => r && r.id === id && r.scope === scope);
  if (exact) return { found: true, via: "id", concept: exact, address: addressOf(exact) };

  const byAlias = rows.find((r) => r && r.scope === scope && list(r.aliases).includes(id));
  if (byAlias) return { found: true, via: "alias", asked: id, concept: byAlias, address: addressOf(byAlias) };

  const near = nearest(rows, id, scope);
  const scopes = Array.from(new Set(near.map((n) => n.scope)));
  // RFC-099 §3 — THE SENTENCE COUNTS WHAT `nearest` ACTUALLY COMPARED. It skips memories (above), so
  // reporting `rows.length` here said "3 concept(s) were compared" where two were — the miniature of
  // the disease this whole document is about, a read reporting clean about a field it never entered.
  // Caught by reading the probe's answer rather than the code.
  const vocabulary = rows.filter((r) => r && r.kind !== "memory");
  const said = near.length
    ? `no concept "${id}" in ${scope}. Nearest: ${near.map((n) => `${n.id} (${n.scope})`).join(", ")}`
    : `no concept "${id}" in ${scope}, and nothing in the set is near that name — ${vocabulary.length} concept(s) across ${
        new Set(vocabulary.map((r) => r && r.scope).filter(Boolean)).size
      } scope(s) were compared`;
  return { found: false, asked: { id, scope }, near, scopes, said };
}

/** Every concept in one scope — complete, never a sample and never a ranked subset. */
function enumerate({ scope } = {}) {
  if (!isScope(scope)) return { ok: false, why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(scope)}` };
  const rows = read();
  // RFC-099 §3 — THE FILTER IS ON THE LISTING, NEVER ON THE WALK. A scope LISTING answers *what does
  // this scope define*, and a vocabulary with ten thousand observations in it has stopped answering
  // that question. `relations()` below is the walk and stays inclusive in both directions, which is
  // what `c-a-memory-is-reachable-from-its-subject` promises — the two claims only looked like they
  // contradicted each other because the design's table never said what a walk does.
  const mine = rows.filter((r) => r && r.scope === scope && r.kind !== "memory");
  // AND IT SAYS THE FILTER RAN. A reader who lists a scope and sees eighteen rows cannot otherwise
  // tell a small vocabulary from a filtered one, and silent exclusion reads as absence — the same
  // disease as a checker reporting clean because it never entered the field.
  const held = rows.filter((r) => r && r.scope === scope && r.kind === "memory").length;
  const concepts = mine
    .map((r) => ({
      id: r.id,
      label: r.label || r.id,
      out: list2(r.relations).length + list2(r.uses).length,
      in: incoming(rows, { id: r.id, scope: r.scope }).length,
      aliases: list(r.aliases),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { ok: true, scope, count: concepts.length, memories: held, concepts };
}

const list2 = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

// ── edges, stored once and read from both ends ─────────────────────────────────────────────────

function incoming(rows, target) {
  const hits = [];
  for (const r of rows) {
    if (!r || !r.scope) continue;
    for (const rel of list2(r.relations)) {
      const t = resolveRef(rel.to, r.scope);
      if (t && t.id === target.id && t.scope === target.scope)
        // RFC-099 §3 — THE WALK CARRIES THE KIND IN BOTH DIRECTIONS. The incoming side is how a
        // memory is reached FROM its subject, which is half of what
        // `c-a-memory-is-reachable-from-its-subject` promises — and a reader standing on a concept
        // looking at nine things pointing at it is owed which of them are definitions and which are
        // somebody's dated observations. Nothing is filtered here; the kind is reported.
        hits.push({ verb: rel.verb, relationship: rel.relationship, why: rel.why, from: { id: r.id, scope: r.scope, kind: r.kind === "memory" ? "memory" : "concept" } });
    }
    for (const u of list2(r.uses)) {
      const t = resolveRef(u.ref, r.scope);
      if (t && t.id === target.id && t.scope === target.scope)
        // THE SAME KIND THE RELATIONS BRANCH CARRIES. It was named there and not here, so a reader
        // standing at a concept got its inbound relations labelled memory-or-concept and its inbound
        // `uses` edges labelled nothing — and `uses` counts toward the edge law exactly as a relation
        // does, so a memory whose only tie is a use was the case that read as unattributed. Slice 1's
        // claim promises the walk NAMES each one rather than leaving a reader to guess; its spec used
        // relations, so the sibling branch went unproved. Found by probing the four-tie record.
        hits.push({ verb: "uses", relationship: u.relationship, why: null, from: { id: r.id, scope: r.scope, kind: r.kind === "memory" ? "memory" : "concept" } });
    }
  }
  return hits;
}

/** Every relation into and out of one concept. Written once, on the source, read from either end. */
// The verb `remember` writes from a memory to its home concept. Named once; see `memoriesUnder`.
const HOME_EDGE = "filed-under";

function relations({ id, scope } = {}) {
  const hit = lookup({ id, scope });
  if (!hit.found) return { ok: false, ...hit };
  const r = hit.concept;
  const out = list2(r.relations)
    .map((rel) => ({ verb: rel.verb, relationship: rel.relationship, why: rel.why, to: resolveRef(rel.to, r.scope), ref: rel.to }))
    .concat(list2(r.uses).map((u) => ({ verb: "uses", relationship: u.relationship, why: null, to: resolveRef(u.ref, r.scope), ref: u.ref })));
  return {
    ok: true,
    concept: { id: r.id, scope: r.scope, label: r.label, kind: r.kind === "memory" ? "memory" : "concept" },
    out,
    in: incoming(read(), { id: r.id, scope: r.scope }),
  };
}

/**
 * RFC-100 §8 — THE MEMORIES FILED UNDER ONE CONCEPT, AS POINTERS.
 *
 * `filed-under` lives on the MEMORY and points at its home, so this direction is a scan — the same
 * scan `incoming()` already affords, narrowed to the one verb and to records the store calls
 * memories. It exists as its own read for a reason that is not convenience: TWO SURFACES now need
 * exactly this list (the held-concept delivery and `context()`'s address dial), and the verb string
 * is the kind of constant that gets retyped slightly differently in the second place and then
 * answers empty forever without anything looking broken.
 *
 * WHAT COMES BACK IS A POINTER AND NEVER A BODY. §8's whole bargain is that search slots protect the
 * search door while EDGES carry the dated gotchas through the standing door — and the not-add list's
 * "no memory bodies in any payload" is the line that keeps the second half from becoming the first.
 * A caller that wants the body dials the address, which is one call away and is the point.
 *
 * Ordered newest first: when a caller can only show a few, the few that matter are the recent ones.
 */
function memoriesUnder({ id, scope } = {}) {
  const hit = lookup({ id, scope });
  if (!hit.found) return [];
  const rows = read();
  const mine = incoming(rows, { id: hit.concept.id, scope: hit.concept.scope })
    .filter((e) => e.verb === HOME_EDGE && e.from && e.from.kind === "memory");
  const byAddr = new Map();
  for (const e of mine) {
    const rec = rows.find((r) => r && r.id === e.from.id && r.scope === e.from.scope);
    if (!rec) continue;
    const address = addressOf(rec);
    if (!byAddr.has(address)) byAddr.set(address, { address, label: rec.label || rec.id, at: rec.at || null, by: rec.by || null });
  }
  return [...byAddr.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
}

// ---------------------------------------------------------------------------------------------
// RFC-099 §2 AND §3.5 — THE WRITE GATE'S SECOND AND THIRD LAWS, as pure predicates over the store.
//
// THEY LIVE HERE AND NOT IN THE GATE because both are questions about the REGISTRY: how many memory
// edges already land on a concept, and whether that concept's `docs=` resolves. The gate owns the
// refusal's delivery; the store owns the facts it refuses on.
//
// EACH RETURNS A REFUSAL OR NULL — never a boolean. A law that answered true/false would make the
// caller compose the sentence, and the sentence is the whole point: every refusal in this gate is
// CONSTRUCTIVE, naming what would be accepted, in the shape `remember`'s existing three already use.
// ---------------------------------------------------------------------------------------------

// HOW MANY MEMORIES ARE TIED TO ONE SUBJECT, COUNTED BY EDGE AND NOT BY FILING HOME. The tie is the
// thing being measured: a memory names what it is about, so the count that matters is of the records
// whose stated edges POINT AT this concept. Counting by home would answer with a number that does not
// match what an agent can see hanging off the subject, which is precisely where it would show up.
function memoryEdgesOn({ id, scope } = {}, rows = null) {
  const all = rows || read();
  // DISTINCT RECORDS, NEVER EDGES — and the difference only became reachable at slice 4. `incoming`
  // pushes one hit PER EDGE by design (a reader standing at a concept wants to see each tie), so a
  // memory naming the same subject twice was counted twice here. Before the fold that took a writer
  // stating one subject in both `relations` and `uses`; after it, EVERY memory carries a `filed-under`
  // edge to its home, so any agent that also states a `relates-to` to that same concept — which is
  // the natural thing to write, and exactly what §2's own control does — made the cap fire at six
  // instead of twelve.
  //
  // The cap's own sentence is the authority: "a concept carries a BOUNDED number of MEMORIES". It
  // counts records about a subject, not mentions of it.
  const seen = new Set();
  for (const h of incoming(all, { id, scope }))
    if (h.from && h.from.kind === "memory") seen.add(`${h.from.scope}|${h.from.id}`);
  return seen.size;
}

/**
 * THE SECOND LAW — a memory names ONE OR MORE EDGES, and they are what hold it in place.
 *
 * ONE OR MORE, AND THE WORDING IS LOAD-BEARING: the law is *at least one*, never *one*. A rule
 * written as "the required edge" reads as a cap sitting on a floor, and a floor read as a cap is how
 * a record that genuinely ties three subjects together arrives naming one of them.
 *
 * THE BAR IS DELIBERATELY LOW — an edge to something that ALREADY EXISTS is enough, and `relates-to`
 * is the permitted weak verb. You are asked to say what the thing touches, not to promote its
 * subject. That is why this refuses on the COUNT and never on the verb.
 */
function edgeLaw(record = {}) {
  const stated = list2(record.relations).length + list2(record.uses).length;
  if (stated > 0) return null;
  return {
    law: "edge",
    why:
      "a memory states ONE OR MORE edges to things that already exist — at least one, never exactly " +
      "one — and they are what hold it in place: a memory is a thing learned ABOUT something, so an " +
      "edgeless memory is the observation it replaces",
    accepts:
      'any verb to any concept that already exists, `relates-to` included — e.g. relations: ' +
      '[{ verb: "relates-to", to: "concept:<id>" }]. The bar is what the record TOUCHES, not a claim ' +
      "about its subject",
  };
}

/**
 * THE THIRD LAW — a concept carries a BOUNDED number of memories, and the cap is a CLUE not a quota.
 *
 * THE REFUSAL IS THE FINDING. It arrives at the one moment somebody is already looking at the
 * subject, holding what they just learned about it, rather than waiting for a maintenance pass to
 * notice a number nobody asked for.
 *
 * AND THE QUESTION IT ASKS IS *DOES THE DOCUMENT EXIST YET*, because that decides what the thing in
 * the agent's hand actually IS:
 *   · no document — the memory is the TRIGGER, and the next thing owed is the chapter
 *   · a document  — it was never a memory; it is an UPDATE to that chapter, and the refusal hands
 *                   back the address rather than saying no
 * The second branch is the one a bare cap would miss and it is most of the traffic once a subject
 * has been written up.
 *
 * THE BOUND ITSELF IS A DECISION THE DESIGN LEFT OPEN, and this is the call — recorded here rather
 * than escalated. TWELVE, because the cap has to fire while a subject is still *writable up* and not
 * after it has drowned: the live `system` scope carries ~56 concepts, so twelve memories on one of
 * them is already a fifth of the vocabulary's worth of observation about a single subject, which is
 * the point at which "this wants to be a chapter" is true rather than premature. It is env-overridable
 * for exactly one reason — his approval makes the first week's refusals the evidence deciding whether
 * these laws are law or default, and a bound nobody can move cannot be measured against.
 */
const MEMORY_CAP = Number(process.env.AUTOBOT_MEMORY_CAP) || 12;

function capLaw(record = {}, { cap = MEMORY_CAP } = {}) {
  const rows = read();
  const targets = list2(record.relations)
    .map((r) => resolveRef(r.to, record.scope))
    .concat(list2(record.uses).map((u) => resolveRef(u.ref, record.scope)))
    .filter(Boolean);

  for (const t of targets) {
    const tied = memoryEdgesOn(t, rows);
    if (tied < cap) continue;
    const hit = lookup({ id: t.id, scope: t.scope });
    const docs = hit.found ? list(hit.concept.docs) : [];
    return {
      law: "cap",
      subject: addressOf(t),
      tied,
      cap,
      // THE BRANCH, and it is the whole difference between a clue and a rate limit.
      ...(docs.length
        ? {
            why:
              `${tied} memories are already tied to ${addressOf(t)} and that subject has been WRITTEN UP — ` +
              "so what you are holding was never a memory, it is an update to that chapter",
            document: docs[0],
            accepts: `amend ${docs[0]} — it is reachable verbatim through context(), and the concept's docs= already points at it`,
          }
        : {
            why:
              `${tied} memories are already tied to ${addressOf(t)} and nothing has been written up about it — ` +
              "so that subject is being learned about faster than it is being recorded, and this record is the " +
              "TRIGGER rather than the hundredth after it",
            accepts:
              "write the chapter: fold what is tied to that subject into a corpus document and point the " +
              "concept's docs= at it, and this becomes the last memory before the fold",
          }),
    };
  }
  return null;
}

/** Both laws, in the order a reader would ask them: is it about anything, and is that too much? */
function memoryLaws(record = {}, opts = {}) {
  return edgeLaw(record) || capLaw(record, opts);
}

/**
 * ── THE SWEEP (RFC-099 §2.5) — A MEMORY GOES WHEN ITS LAST SUBJECT GOES ───────────────────────
 *
 * NOT A CLOCK, AND THAT IS THE WHOLE RETENTION ANSWER. Age is never evidence that a measurement
 * stopped being true, so nothing here reads a timestamp. A memory is dropped when it stops being
 * ABOUT anything — when the last concept it named leaves the store.
 *
 * IT RUNS WHERE A CONCEPT IS REMOVED, never on a cadence of its own, so collection is a consequence
 * of the removal rather than a second process that can disagree with the store about what exists.
 *
 * THREE THINGS IT DELIBERATELY DOES NOT DO, each one a way this goes wrong quietly:
 *
 *   · NO CASCADE. One pass over the rows as they stand after the removal. The memories this sweep
 *     collects are never themselves added to `gone`, so a removal cannot travel on through the graph
 *     taking records whose subjects are alive. The design says memories are leaves and nothing is
 *     defined in terms of one; this is the line that makes that true rather than merely intended.
 *   · NO GARBAGE COLLECTION. A memory is collected only if one of its edges pointed at something in
 *     THIS removal. A memory left dangling by some earlier cause is not swept up here — tidying it
 *     would make the sweep a general collector whose trigger nobody can name, and the claim being
 *     kept is that the only thing which removes a record is its subject going.
 *   · NO EDGELESS MEMORY IS TOUCHED. It never pointed at this removal, so it is not its business.
 *     The edge law refuses new ones at the gate; an old one is a harvest question, not a sweep's.
 *
 * AND AN ALIAS IS NOT A DEPARTURE. `merge` retires a concept by putting its name on the survivor's
 * alias list, so a memory tied to the retired name still RESOLVES — its subject moved rather than
 * left, and sweeping there would delete a record about a subject that is still in the store under
 * another name. That is why existence is checked the way `lookup` checks it, aliases included, and
 * why `merge` does not call this. Recorded here rather than escalated: the design names "maintenance
 * retires a cluster" as a trigger and that fold is §4's, which is where a genuine departure happens.
 *
 * Takes the concepts that just LEFT and the rows as they stand AFTER the removal; hands back the
 * rows to write and what it collected. It decides, it does not write — the caller owns the file.
 */
const edgeTargetsOf = (rec) =>
  list2(rec && rec.relations)
    .map((r) => r && r.to)
    .concat(list2(rec && rec.uses).map((u) => u && u.ref))
    .filter((x) => typeof x === "string" && x.trim());

const existsIn = (rows, at) =>
  !!at &&
  rows.some(
    (r) => r && r.scope === at.scope && (r.id === at.id || list(r.aliases).includes(at.id)),
  );

function collect({ gone = [], rows = [] } = {}) {
  const left = new Set(list2(gone).map((g) => `${g.scope}|${g.id}`));
  if (!left.size) return { rows, collected: [], count: 0 };

  const collected = [];
  const keep = rows.filter((rec) => {
    if (!rec) return true;
    // ── RFC-101 §3.2/§3.3 — A COIN IS COLLECTED LIKE A MEMORY; A DOCUMENT'S CONCEPT NEVER IS ──────
    //
    // The sweep used to read `kind !== "memory"` and return early, so a SCOPE-MINTED concept could
    // never be collected however long its last anchor had been gone. RFC-101 §3.2 says a coin is
    // collected when its last anchor leaves "exactly as a memory is" — which was not true, measured
    // 2026-12-27: a coin with one anchor, that anchor removed, came back `collected: []`.
    //
    // `home` IS THE WHOLE PREDICATE and it already existed — `replaceFrom` stamps the declaring
    // document's path on every concept a document declares, so a document's concept carries one and a
    // scope-minted coin carries null. That is §3.3's "only a document is safe" readable off the row
    // with no new field: 143 of the 158 concepts in the live store are document-declared and stay
    // untouchable here; the 15 without a home are the population this governs.
    const homed = !!(rec.home && String(rec.home).trim());
    if (rec.kind !== "memory" && homed) return true;
    const refs = edgeTargetsOf(rec);
    if (!refs.length) return true;
    const at = refs.map((ref) => resolveRef(ref, rec.scope));
    // Did this removal take one of its subjects, and is there a surviving subject left? The first
    // question is what makes the sweep a consequence; the second is what makes the LAST edge the one
    // that collects — a memory about two subjects losing one still resolves the other and stands.
    const touched = at.some((a) => a && left.has(`${a.scope}|${a.id}`));
    if (!touched) return true;
    if (at.some((a) => existsIn(rows, a))) return true;
    collected.push({ id: rec.id, scope: rec.scope });
    return false;
  });

  return { rows: keep, collected, count: collected.length };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * ── THE CLOCK (RFC-101) — SILENCE TAKES A RECORD, AND AGE TAKES NOTHING ────────────────────────
 *
 * IT READS THE LEDGER, NEVER THE BIRTHDAY, and that is the whole reason a clock is admissible here
 * at all. RFC-099 refused one and was right to: the record dialed every week for eight months and the
 * record untouched for eight months are the same AGE and are not the same record. `demandOn().last`
 * is the most recent reach through ANY door; where nothing ever reached it, the record's own `at`
 * stands in, so a record that has never been read is measured from when it was written.
 *
 * ANY DOOR COUNTS, `delivered` INCLUDED (§3.1). A subscribed memory that meets an agent at every
 * compaction is never looked up and is working every day; counting pull-doors alone would expire
 * exactly the records the system chose to push. That is the piece the approval names as most worth
 * rejecting, and it lives in `demandOn` rather than here — this function asks for `last` and does
 * not get to decide which doors made it.
 *
 * WHAT IT GOVERNS IS STORE RECORDS AND NOTHING ELSE (§3.3): memories, and concepts minted into a
 * scope. A concept a DOCUMENT declares carries `home` and is never on the clock — its life is the
 * document's, already owned by the re-index. The same predicate `collect` uses, for the same reason.
 *
 * IT DECIDES AND IT DOES NOT WRITE. The caller owns the file, exactly as `collect` is written, so the
 * arithmetic is testable without a store and the one write stays in one place.
 */
function expiring({ windowDays = 0, now = Date.now(), rows = null, dialRows = null } = {}) {
  const win = Math.max(0, Math.round(Number(windowDays) || 0));
  const all = rows || read();
  const windowMs = win * DAY_MS;

  // ZERO MEANS NO CLOCK (§3.5) — answered before anything else is read, so "he turned it off" costs
  // nothing and can never half-run.
  if (!win) return { ran: false, why: "the window is zero — no clock", expired: [], count: 0, windowDays: win };

  const log = dialRows || dials({});
  // THE HORIZON — the oldest evidence there is. An empty ledger is a horizon of nothing, which must
  // read as "no evidence" and not as "all the evidence is recent": the first branch below is what
  // stops a fresh install deleting the store on its first arrival.
  let oldest = null;
  for (const r of log) if (r && typeof r.ts === "number" && (oldest === null || r.ts < oldest)) oldest = r.ts;
  const horizonMs = oldest === null ? 0 : Math.max(0, now - oldest);

  // ── THE GUARD (§3.4) — THE SWEEP DOES NOT RUN ON EVIDENCE THAT DID NOT EXIST YET ──────────────
  //
  // The ledger spans days where the window is weeks, so an unguarded first run reads "never reached"
  // off a log that simply had not been written yet and collects most of the store. The failure is
  // total and silent, and a refusal somebody can see beats a deletion nobody can undo — so this
  // refuses and SAYS WHICH, rather than running on a shorter record and reporting a successful sweep.
  if (horizonMs < windowMs) {
    return {
      ran: false,
      refused: "horizon",
      why:
        `the sweep stood down: what has been reached only goes back ${Math.floor(horizonMs / DAY_MS)} day(s), ` +
        `and the window is ${win} — a record can look unreached simply because the ledger is younger than the question`,
      horizonDays: Math.floor(horizonMs / DAY_MS),
      windowDays: win,
      expired: [],
      count: 0,
    };
  }

  const expired = [];
  for (const rec of all) {
    if (!rec) continue;
    const homed = !!(rec.home && String(rec.home).trim());
    if (rec.kind !== "memory" && homed) continue; // a document is holding it — §3.3
    const last = demandOn({ id: rec.id, scope: rec.scope }, log).last ?? Number(rec.at || 0);
    if (!(now - last > windowMs)) continue;
    expired.push({
      id: rec.id,
      scope: rec.scope,
      kind: rec.kind === "memory" ? "memory" : "concept",
      address: addressOf(rec) || `concept:${rec.scope}:${rec.id}`,
      silentDays: Math.floor((now - last) / DAY_MS),
    });
  }
  return { ran: true, expired, count: expired.length, windowDays: win, horizonDays: Math.floor(horizonMs / DAY_MS) };
}

/**
 * THE CLOCK'S ONE WRITE — take what `expiring` named, and let `collect` cascade one hop.
 *
 * THE SECOND HALF IS NOT AN EXTRA: a coin going silent is a subject LEAVING, which is the trigger
 * `collect` already exists for (RFC-099 §2.5), so the memories whose last subject was a swept coin go
 * in the same write rather than being left pointing at nothing. One hop and no further — collected
 * rows are never added to `gone`, which is `collect`'s own no-cascade rule and stays intact.
 */
function logSweep(record = {}) {
  try {
    fs.mkdirSync(ROOT(), { recursive: true });
    fs.appendFileSync(SWEEPS(), JSON.stringify(record) + "\n");
    return { ok: true };
  } catch (e) {
    return { ok: false, why: String((e && e.message) || e) };
  }
}

/** Every run of the clock, newest last — what it took or why it stood down. */
function sweeps({ since } = {}) {
  let text = "";
  try { text = fs.readFileSync(SWEEPS(), "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (since && !(row.ts >= since)) continue;
      out.push(row);
    } catch { /* a torn line is skipped, never fatal */ }
  }
  return out;
}

function sweepExpired({ windowDays = 0, now = Date.now() } = {}) {
  const rows = readForWrite();
  const verdict = expiring({ windowDays, now, rows });
  // THE REFUSALS ARE RECORDED TOO, not only the removals. "The sweep stood down because the ledger is
  // younger than the window" is the single most useful line this log can carry — it is the state the
  // store will be in for weeks after the clock is first turned on, and without a record of it the
  // only observable is that nothing happens, which is indistinguishable from the feature being off.
  if (!verdict.ran || !verdict.count) {
    logSweep({ ts: now, ran: !!verdict.ran, refused: verdict.refused || null, why: verdict.why || null, windowDays: verdict.windowDays, horizonDays: verdict.horizonDays ?? null, count: 0, took: [] });
    return { ...verdict, collected: [], wrote: false };
  }

  const goneKeys = new Set(verdict.expired.map((e) => `${e.scope}|${e.id}`));
  const left = rows.filter((r) => !(r && goneKeys.has(`${r.scope}|${r.id}`)));
  const swept = collect({ gone: verdict.expired.map((e) => ({ id: e.id, scope: e.scope })), rows: left });
  write(swept.rows);
  // WRITTEN AFTER THE WRITE, so the log can never claim a removal that did not land. It must never
  // cost the sweep — the rule every other log in this family keeps.
  logSweep({
    ts: now,
    ran: true,
    refused: null,
    windowDays: verdict.windowDays,
    horizonDays: verdict.horizonDays ?? null,
    count: verdict.count,
    took: verdict.expired.map((e) => ({ address: e.address, kind: e.kind, silentDays: e.silentDays })),
    cascaded: swept.collected.map((c) => `concept:${c.scope}:${c.id}`),
  });
  return { ...verdict, collected: swept.collected, wrote: true };
}

/**
 * REMOVE ONE RECORD OUTRIGHT — the third door a concept leaves by (RFC-099 slice 4).
 *
 * `replaceFrom` removes what a document stopped declaring and `merge` MOVES a name onto a survivor.
 * Neither covers the case the fold introduced: a memory superseded by the record that replaces it,
 * which genuinely leaves and has no survivor to alias onto.
 *
 * THE SWEEP RUNS HERE TOO, and that is §2.5's rule applied rather than a new behaviour — "the sweep
 * runs where a concept is REMOVED". One pass, no second hop, exactly as `replaceFrom` calls it: a
 * memory whose last subject was the record being retired is collected in the same write.
 *
 * It does NOT alias, it does NOT cascade, and it refuses to remove something that is not there rather
 * than reporting a removal it did not make.
 */
async function retire({ id, scope } = {}) {
  if (!isId(id)) return { ok: false, why: `id must be a plain identifier — got ${JSON.stringify(id)}` };
  if (!isScope(scope)) return { ok: false, why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(scope)}` };
  const rows = readForWrite();
  const i = rows.findIndex((r) => r && r.id === id && r.scope === scope);
  if (i < 0) return { ok: false, why: `no concept ${addressOf({ id, scope })} to retire` };
  const [gone] = rows.splice(i, 1);
  const swept = collect({ gone: [{ id: gone.id, scope: gone.scope }], rows });
  write(swept.rows);

  let indexed = { ok: true, why: null };
  try {
    await vectors.replaceWhere(COLLECTION(), { concept: gone.id, scope: gone.scope }, []);
    for (const m of swept.collected) await vectors.replaceWhere(COLLECTION(), { concept: m.id, scope: m.scope }, []);
  } catch (e) {
    indexed = { ok: false, why: e && e.message ? e.message : String(e) };
  }
  return {
    ok: true,
    retired: addressOf(gone),
    kind: gone.kind,
    memoriesCollected: swept.count,
    collected: swept.collected.map((m) => addressOf(m)).sort(),
    indexed,
  };
}

/**
 * Retire one concept into another. The retired name lands on the survivor's alias list rather than
 * dying, so somebody reaching for it still arrives.
 */
async function merge({ from, into, scope } = {}) {
  const a = typeof from === "string" && from.startsWith("concept:") ? resolveRef(from, scope) : isId(from) && isScope(scope) ? { id: from, scope } : null;
  const b = typeof into === "string" && into.startsWith("concept:") ? resolveRef(into, scope) : isId(into) && isScope(scope) ? { id: into, scope } : null;
  if (!a) return { ok: false, why: `cannot resolve the concept being retired — got ${JSON.stringify(from)}` };
  if (!b) return { ok: false, why: `cannot resolve the surviving concept — got ${JSON.stringify(into)}` };
  if (a.id === b.id && a.scope === b.scope) return { ok: false, why: "a concept cannot be merged into itself" };

  const rows = readForWrite();
  const ai = rows.findIndex((r) => r && r.id === a.id && r.scope === a.scope);
  const bi = rows.findIndex((r) => r && r.id === b.id && r.scope === b.scope);
  if (ai < 0) return { ok: false, why: `no concept ${addressOf(a)} to retire` };
  if (bi < 0) return { ok: false, why: `no concept ${addressOf(b)} to merge into` };

  const retired = rows[ai];
  const survivor = rows[bi];
  const names = [retired.id].concat(list(retired.aliases));
  survivor.aliases = Array.from(new Set(list(survivor.aliases).concat(names))).filter((n) => n !== survivor.id);
  rows.splice(ai, 1);
  write(rows);

  // The retired concept leaves the space entirely and the survivor is re-indexed, so the retired NAME
  // keeps reaching — as an alias entry vector on the survivor, never as a body of its own.
  let indexed = { ok: false, why: "not attempted" };
  try {
    if (!vectors.modelReady()) indexed = { ok: false, why: "the local embedding model is not on disk — reindex() when it is" };
    else {
      await vectors.replaceWhere(COLLECTION(), { concept: retired.id, scope: retired.scope }, []);
      await indexOne(survivor);
      indexed = { ok: true };
    }
  } catch (err) {
    indexed = { ok: false, why: String((err && err.message) || err).slice(0, 200) };
  }

  return { ok: true, updated: true, survivor, retired: { id: retired.id, scope: retired.scope }, aliases: survivor.aliases, indexed };
}

// ── the dial log ───────────────────────────────────────────────────────────────────────────────
//
// APPEND-ONLY, and that is the whole decision. The note store's own usage ledger carries the reason:
// read-modify-write on one JSON file loses concurrent increments, and the loss is not uniform noise —
// busy agents collide most, so the most-used records undercount and any decay built on the counts
// sinks exactly the wrong ones. One line per dial, O_APPEND, nothing read before writing.
//
// `by` IS STAMPED BY THE CALLER FROM SESSION IDENTITY AND NEVER SENT BY THE MODEL — the same rule as
// `by:` on a note. The store takes it as an argument because only the door knows whose session this
// is; a store that invented it would be guessing.

// HOW A CONCEPT WAS REACHED. `held` joins the original three for RFC-095: a hold being released when
// its run closes is a genuine fourth way an agent met a concept, and it is the one that makes HELD a
// place an entry LIVES and TOUCHED what it BECOMES. Caught by reading this line rather than by
// trusting it — `logDial` refuses an unknown `how` with a well-formed `{ok:false}`, so a release
// passing "held" against the old vocabulary would have reported every entry released while writing
// nothing at all to touch history (`d-held-joins-the-dial-vocabulary`).
//
// RFC-099 SLICE 5 — `delivered` IS THE FIFTH, AND IT EXISTS TO STOP A NUMBER LYING IN ONE DIRECTION.
// A subscribed memory meets an agent at a moment without being dialled at all, so before this a count
// of zero meant either *nobody needed it* or *it worked exactly as designed* — the same number with
// opposite verdicts, read at the one moment somebody is deciding whether the record earns its place.
// §3.5 weighed the cheaper build (exclude subscribed memories from the demand reading) and rejected
// it in its own words: that answers the zero problem by refusing to measure the population at all, so
// a delivered memory carrying its weight becomes indistinguishable from one nothing ever uses, and
// the fork loses its evidence for exactly the records whose delivery somebody deliberately CHOSE.
const HOW = ["lookup", "search", "traverse", "held", "delivered"];
const USAGE = () => path.join(ROOT(), "concept-usage.jsonl");
// Beside the dial log and under the same pinnable root, so a suite that pins the root gets both.
const REFUSALS = () => path.join(ROOT(), "memory-refusals.jsonl");
// The fork's own record (RFC-099 §3.5) — one line per verdict, so a judgment is not re-litigated by
// the next pass over the same stale shelf.
const FORKS = () => path.join(ROOT(), "memory-forks.jsonl");
// RFC-101 §3.4 — THE SWEEP'S OWN RECORD. One line per run of the clock, taken or refused, so a
// removal is never a thing that merely happened: what went, by address, and how long it had been
// silent. A blind pass on this design found the arrival DISCARDS the sweep's return value
// (`sweepDocuments().catch(() => {})`, sessions.cjs), so "the agent is told" was false in
// production — this is the half that makes the record exist at all, and the delivery to an arriving
// agent is the other half and is owed (autobot G-160). A deletion nobody can read about afterwards
// is the exact failure the design's own safety section is about.
const SWEEPS = () => path.join(ROOT(), "store-sweeps.jsonl");

function logDial({ id, scope, how, by, session, contextTokens, at = Date.now() } = {}) {
  if (!isId(id) || !isScope(scope) || !HOW.includes(how)) return { ok: false, why: `a dial is {id, scope, how} with how one of ${HOW.join(" | ")}` };
  // G-121 — WHICH CONVERSATION, not only which agent. `by` is the agent SLOT, so every reading of
  // what an agent absorbed was rounded up to per-AGENT: an agent running two sessions at once had
  // one conversation's rows attributed to the other, and no field anywhere would have let a surface
  // do better. Every sibling record in this family already carries one — the compaction row, a run
  // record, the session store keyed by it.
  //
  // CONDITIONALLY SPREAD, the same discipline G-119 settled two files over: the log is append-only
  // and read by at least one surface today, so a line written before this reads as UNKNOWN session
  // rather than as a wrong one, and a reader can tell those apart. Never a null — `Number(null)` and
  // `"" == false` are how an absence starts passing for a value.
  // G-122 — WHERE IN THE CONVERSATION, not only when. `ts` says when a concept entered a context and
  // can never say how much context has gone past since, which is the measure that actually decays: a
  // concept dialled forty minutes ago in a quiet session is fresher than one dialled five minutes ago
  // in a session that has pushed two hundred thousand tokens past it. Wall-clock age is the wrong
  // ruler and it was the only one on the record.
  //
  // `contextTokens` is the session's live reading at the moment of the dial — the same quantity the
  // `usage` event publishes, named the same way on purpose so a reader can subtract one from the
  // other without wondering whether they measure the same thing.
  //
  // CONDITIONALLY SPREAD, like `session` beside it and the compaction row's two scalars one file
  // over: a dial from a caller with no usage reader writes no key at all, so a line from before this
  // reads as an unknown POSITION rather than as position zero — and `Number(null)` is 0, which is
  // exactly how an absence starts passing for "right at the start of the conversation".
  const line = JSON.stringify({
    id, scope, ts: at, by: by || null, how,
    ...(session ? { session } : {}),
    ...(Number.isFinite(contextTokens) ? { contextTokens } : {}),
  }) + "\n";
  try {
    fs.mkdirSync(ROOT(), { recursive: true });
    fs.appendFileSync(USAGE(), line);
    return { ok: true };
  } catch (err) {
    // A dial that cannot be recorded must never cost the dial itself — telemetry is not the work.
    return { ok: false, why: String((err && err.message) || err).slice(0, 200) };
  }
}

// RFC-099 — THE REFUSALS, RECORDED, BECAUSE THE FIRST WEEK OF THEM IS THE EVIDENCE. His approval on
// RFC-099 names §2 as the piece most worth rejecting: *"the required edge with no fallback will refuse
// real saves in its first week, and the bet is that a refused save is cheaper than a guessed edge. If
// that is wrong… then the edge requirement is not a law but a default, and §2, the gate, and the fold
// of the notes shelf all change shape together."*
//
// THAT MAKES THE LOG INSTRUMENTATION RATHER THAN TELEMETRY. The decision it feeds cannot be made from
// memory — "it refused a few times and they felt legitimate" is the shape of an answer nobody can
// check — and the window to collect it opens the moment the laws go live, which is now, not when
// somebody thinks to look. Each line carries WHICH LAW, the concept the save was filing under and the
// save's own title, so a reader can tell a refusal that taught somebody something from one that cost
// them a real save with nowhere to hang it.
//
// WHAT IT DELIBERATELY DOES NOT CARRY IS THE BODY. The refused text is the agent's content and the
// question being measured is about the LAW, not about what anybody wrote; a title and a concept are
// enough to go back and ask.
function logRefusal({ law, scope, concept, title, why, at = Date.now() } = {}) {
  const line = JSON.stringify({
    law: String(law || "unknown"),
    scope: scope || null,
    concept: concept || null,
    title: String(title || "").slice(0, 120),
    why: String(why || "").slice(0, 300),
    ts: at,
  }) + "\n";
  try {
    fs.mkdirSync(ROOT(), { recursive: true });
    fs.appendFileSync(REFUSALS(), line);
    return { ok: true };
  } catch (err) {
    // A refusal that cannot be recorded must never cost the refusal — the same rule as the dial above.
    return { ok: false, why: String((err && err.message) || err).slice(0, 200) };
  }
}

/** Every refusal, newest last. The reading his approval's decision rests on. */
function refusals({ law, since } = {}) {
  let text = "";
  try { text = fs.readFileSync(REFUSALS(), "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (law && row.law !== law) continue;
    if (since && !(row.ts >= since)) continue;
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// RFC-099 §3.5 — THE FORK: graduate or go away, and THERE IS NO THIRD DOOR where a record simply
// stays a memory. What lives here is the two halves a judgment needs and neither of them judges:
// the EVIDENCE a candidate arrives with, and the VERDICT once somebody has made one.
//
// WHY THE READING AND NOT A TIMER. Age is not evidence that a thing stopped being true — a record
// untouched for eight months and one dialled every week for eight months are the same age and are
// not the same record. So age only OPENS the question; what answers it is what the record has
// actually done, which is why every candidate arrives carrying its dial history rather than its
// birthday. Nothing in here deletes on a clock, and `c-no-record-is-ever-dropped-by-a-clock` is
// the claim that says so.
//
// AND THE VERDICT IS RECORDED SO A JUDGMENT IS MADE ONCE. `graduating` is the one verdict that
// leaves the record standing, and it is a COMMITMENT rather than a third door: the chapter is owed,
// the reading says so, and the next pass over the same stale shelf reads the commitment instead of
// re-litigating a decision somebody already made. `graduated` and `dropped` both retire the record.
// ---------------------------------------------------------------------------------------------

const VERDICTS = ["graduating", "graduated", "dropped"];

/** One verdict, appended. Never read-modify-write, for the dial log's own reason. */
function logFork({ id, scope, verdict, into, why, by, at = Date.now() } = {}) {
  if (!isId(id) || !isScope(scope) || !VERDICTS.includes(verdict))
    return { ok: false, why: `a verdict is {id, scope, verdict} with verdict one of ${VERDICTS.join(" | ")}` };
  const line = JSON.stringify({
    id, scope, verdict, ts: at, by: by || null,
    // CONDITIONALLY SPREAD, the discipline this file settled twice over: a line written without a
    // chapter reads as "no chapter named" rather than as a chapter called null.
    ...(into ? { into: String(into).slice(0, 300) } : {}),
    ...(why ? { why: String(why).slice(0, 500) } : {}),
  }) + "\n";
  try {
    fs.mkdirSync(ROOT(), { recursive: true });
    fs.appendFileSync(FORKS(), line);
    return { ok: true };
  } catch (err) {
    // A verdict that cannot be recorded must never cost the verdict — the dial log's rule.
    return { ok: false, why: String((err && err.message) || err).slice(0, 200) };
  }
}

/** Every verdict, newest last. The reading that keeps a judgment from being made twice. */
function forks({ id, scope, verdict, since } = {}) {
  let text = "";
  try { text = fs.readFileSync(FORKS(), "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (id && row.id !== id) continue;
    if (scope && row.scope !== scope) continue;
    if (verdict && row.verdict !== verdict) continue;
    if (since && !(row.ts >= since)) continue;
    out.push(row);
  }
  return out;
}

/** The LAST verdict on one record, or null. Append-only means the newest line wins. */
function verdictOn({ id, scope } = {}) {
  const rows = forks({ id, scope });
  return rows.length ? rows[rows.length - 1] : null;
}

// THE DEMAND READING, off the dial log. Returns the count, who reached it, through which doors and
// when it was last reached at ALL — which is the set `c-a-record-at-its-fork-arrives-with-its-evidence`
// names, and `delivered` is one of the doors precisely so a subscribed record's zero is not a lie.
function demandOn({ id, scope } = {}, rows = null) {
  const hits = rows ? rows.filter((r) => r.id === id && r.scope === scope) : dials({ id, scope });
  const by = [];
  const how = {};
  let last = null;
  for (const h of hits) {
    if (h.by && !by.includes(h.by)) by.push(h.by);
    if (h.how) how[h.how] = (how[h.how] || 0) + 1;
    if (!last || h.ts > last) last = h.ts;
  }
  // ALWAYS PRESENT, ZERO INCLUDED — a field spread conditionally is ABSENT, and a typed assertion
  // on a missing path is a loud red that proves nothing. `last` is null when nothing ever reached it,
  // which is the one honest answer and is readable as "never" rather than as the epoch.
  return { count: hits.length, by, how, last, delivered: how.delivered || 0 };
}

/**
 * THE FORK'S READING — aged memories with their evidence attached, oldest first.
 *
 * IT SURFACES AND IT DOES NOT DECIDE. Every candidate carries what a judgment needs and no field
 * anywhere says what the answer is: the four readings §3.5 names are a person's or an agent's to
 * make, and three of them (does it still describe the world, is it durable, is it reproducible)
 * cannot be read off a log at all. What a log CAN answer is demand, and what the registry can
 * answer is where a graduation would go — so those two arrive, and the rest is the reader's.
 *
 * `olderThan` IS A CUTOFF ON WHAT COMES UP FOR JUDGMENT, NEVER ON WHAT SURVIVES. Nothing here
 * removes anything; the only removal in this file is the sweep's, and it fires on a subject leaving.
 */
function candidates({ scope, olderThan, limit = 20, includeJudged = false } = {}) {
  const rows = read();
  const dialRows = dials({});
  const out = [];
  for (const r of rows) {
    if (!r || r.kind !== "memory") continue;
    if (scope && r.scope !== scope) continue;
    if (Number.isFinite(olderThan) && !(Number(r.at || 0) <= olderThan)) continue;
    const verdict = verdictOn({ id: r.id, scope: r.scope });
    // A RECORD ALREADY JUDGED IS HELD BACK BY DEFAULT, which is the whole of "so a keep is not
    // re-litigated" — and it is REPORTED rather than silently filtered, because a surfacing that
    // quietly drops rows reads as "nothing to judge" when the truth is "already judged".
    if (verdict && !includeJudged) continue;
    // WHERE A GRADUATION WOULD GO. Each subject this record states, with whether that subject has
    // been written up — the same `docs=` read the cap law branches on, because it answers the same
    // question from the other end: the cap asks it of a save, the fork asks it of a record.
    // DISTINCT SUBJECTS, NOT EDGES — a record reaches its home by two edges since the fold (the tie
    // the agent stated and the `filed-under` appended after the laws), so an un-deduped list shows a
    // reader ONE subject twice at the moment they are judging how many things the record is about.
    // The same distinction `memoryEdgesOn` had to make, from the other end.
    const seenSubject = new Set();
    const subjects = list2(r.relations)
      .map((rel) => resolveRef(rel.to, r.scope))
      .concat(list2(r.uses).map((u) => resolveRef(u.ref, r.scope)))
      .filter(Boolean)
      .filter((t) => {
        const k = `${t.scope}|${t.id}`;
        if (seenSubject.has(k)) return false;
        seenSubject.add(k);
        return true;
      })
      .map((t) => {
        const hit = lookup({ id: t.id, scope: t.scope });
        const docs = hit.found ? list(hit.concept.docs) : [];
        return { address: addressOf(t), docs, tied: memoryEdgesOn(t, rows) };
      });
    out.push({
      id: r.id,
      scope: r.scope,
      label: r.label || r.id,
      at: Number(r.at || 0),
      by: r.by || null,
      pointer: r.pointer || null,
      subjects,
      demand: demandOn({ id: r.id, scope: r.scope }, dialRows),
      // `docs` on the candidate itself: the chapter a graduation would amend, when any subject has
      // one. Named here so a reader is not left joining two lists by hand at the moment of judgment.
      graduatesInto: [...new Set(subjects.map((sj) => sj.docs[0]).filter(Boolean))],
      verdict: verdict || null,
    });
  }
  out.sort((a, b) => a.at - b.at);
  const total = out.length;
  const held = out.slice(limit);
  return {
    ok: true,
    scope: scope || null,
    olderThan: Number.isFinite(olderThan) ? olderThan : null,
    total,
    candidates: out.slice(0, limit),
    // NO SILENT CAP: what the limit left out is counted and named, because a reading that truncates
    // without saying so reads as "that is all of them".
    heldBack: held.length,
    heldBackIds: held.map((c) => `${c.scope}:${c.id}`),
  };
}

/**
 * RECORD A VERDICT, and for the two terminal ones RETIRE the record in the same call.
 *
 * THE RETIREMENT GOES THROUGH `retire` and not through an unlink, so the SWEEP runs with it: a
 * subject whose last memory this was is handled by the same door every other removal goes through.
 */
async function fork({ id, scope, verdict, into, why, by } = {}) {
  if (!VERDICTS.includes(verdict))
    return { ok: false, why: `a verdict is one of ${VERDICTS.join(" | ")} — there is no door where a record simply stays a memory` };
  const hit = lookup({ id, scope });
  if (!hit.found || hit.concept.kind !== "memory")
    return { ok: false, why: `no memory ${scope ? `${scope}:` : ""}${id} — a verdict addresses a record, and nothing was recorded` };
  // GRADUATING INTO NOTHING IS NOT A GRADUATION. The whole point of the verdict is that somebody
  // reading it later knows which chapter took the record; without the address it is a keep wearing
  // a graduation's name, which is the third door this design does not have.
  if ((verdict === "graduating" || verdict === "graduated") && !into)
    return { ok: false, why: "a graduation names the chapter it goes into — `into` is the document or corpus address, and a graduation with no address is a keep by another name" };
  const logged = logFork({ id, scope, verdict, into, why, by });
  if (verdict === "graduating")
    // THE ONE VERDICT THAT LEAVES THE RECORD STANDING, and it owes a chapter. Reported as such so
    // nobody reads the still-present record as an outcome.
    return { ok: true, verdict, id, scope, into, retired: false, owes: `the chapter at ${into}`, logged: !!(logged && logged.ok) };
  const r = await retire({ id, scope });
  return {
    ok: !!(r && r.ok),
    verdict, id, scope, ...(into ? { into } : {}),
    retired: !!(r && r.ok),
    memoriesCollected: (r && r.memoriesCollected) || 0,
    collected: (r && r.collected) || [],
    logged: !!(logged && logged.ok),
  };
}

/** Every dial, newest last, as it was written. A corrupt line is skipped rather than ending the read. */
function dials({ id, scope, since } = {}) {
  let text = "";
  try { text = fs.readFileSync(USAGE(), "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (id && row.id !== id) continue;
    if (scope && row.scope !== scope) continue;
    if (since && !(row.ts >= since)) continue;
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// THE HELD SET (RFC-095) — the concepts an agent has deliberately taken up for the run it is in.
//
// A HOLD TAKES UP AN ADDRESS, NEVER THE WORDS. The record is `{id, scope, run, by, heldAt}` and
// nothing else: the entry an agent is shown is resolved from the registry at COMPOSITION, so a
// concept edited while somebody holds it arrives corrected on the very next prompt. Clipping the body
// once at hold time and carrying the string forward would pass every other claim in RFC-095 while
// rebuilding the exact failure it opens on — an agent working confidently from a dead copy with the
// live correction one dial away.
//
// AND THE SET STARTS EMPTY AND STAYS THAT WAY UNTIL ASKED. Nothing here populates itself; `hold` is
// the only writer, called by the agent. A skill's bottom-of-file ontology is a reading list, and
// walking one is not holding it.
// ---------------------------------------------------------------------------------------------

const HOLDS = () => path.join(ROOT(), "concept-holds.json");

// WHAT COUNTS AS A RUN A HOLD CAN RIDE. These five prefixes are the only ones anything reads — the
// strip draws rows and the chaser chases by them, so a source spelled any other way is written to
// disk and held by nothing, which is exactly the thing a hold must not ride.
const RUN_PREFIXES = ["skill:", "job:", "lane:", "assignment:", "correction:"];
const isSourcedRun = (s) => typeof s === "string" && RUN_PREFIXES.some((p) => s.startsWith(p) && s.length > p.length);

// THE REFUSAL TEACHES, and the second paragraph is the half a correct implementation most wants to
// drop. His words, 2026-12-24: the refusal is "also a reminder — like it says in our system context,
// that we work by the worklist"; and, narrowing it in the same breath, "not everything needs a run —
// if you just quick edit, who cares." A refusal that reads as *you should have opened a run* is wrong
// about most work. What is true is that a HOLD rides one.
const HOLD_NEEDS_A_RUN = [
  "Nothing was held, because a hold rides a worklist and you have no sourced run open.",
  "",
  "We work by the worklist here: open one with `worklist set` carrying a `source` — `skill:<name>` for a procedure you are following, `job:<id>` for one that was given to you, `lane:<branch>` for work isolated on a branch, or `assignment:<name>` for work you picked up. Concepts you then take up stand in front of you for as long as that run is open, and clear themselves when it closes, so nothing you are holding outlives the work that justified it.",
  "",
  "AND PLENTY OF WORK RIGHTLY HAS NO RUN AT ALL — a quick edit, a question answered, one file read. This is not a reason to open ceremony around small work. It is why a HOLD needs something to ride: a set with nothing bounding its life is a set nobody ever clears.",
].join("\n");

function readHoldsFile() {
  try {
    const raw = JSON.parse(fs.readFileSync(HOLDS(), "utf8"));
    return Array.isArray(raw) ? { holds: raw, drops: [] } : raw && typeof raw === "object" ? raw : { holds: [], drops: [] };
  } catch {
    return { holds: [], drops: [] }; // a reader may treat a broken holds file as empty — a hold is ephemeral by design
  }
}

// A WELL-FORMED HOLD IS EITHER SHAPE, and this filter is a THIRD place the both-lists caution
// applies — the one I had not enumerated. `collectFor` wrote chunk rows correctly, `writeHolds` put
// them on disk correctly, `heldSets` was taught to render them, and this read dropped every one of
// them on the way back because a passage hold has no id and no scope. Written, present in the file,
// and read as absent: the exact silent-drop shape slice 1 earned the caution for, two layers below
// where I went looking for it.
const wellFormedHold = (r) => !!r && ((isId(r.id) && isScope(r.scope)) || !!r.chunk);

function readHolds() {
  const f = readHoldsFile();
  const rows = Array.isArray(f.holds) ? f.holds : [];
  return rows.filter(wellFormedHold);
}

// WHAT THE AGENT PRUNED, AND WHY IT HAS TO BE RECORDED (RFC-099 §4). While the set was something an
// agent PICKED, a drop needed no memory: nothing was going to put the concept back. Collection
// inverts that — `attach` re-collects, and the same thing attached twice is one attachment
// re-stamped — so without a tombstone a re-attach silently resurrects every judgment the agent made.
// "The judgment survives and inverts: the agent DROPS" is the whole of §4's answer to his ruling
// against a default set, and a drop that does not survive the next attach is not a judgment.
//
// SCOPED TO THE RUN, like everything else here, and cleared with it: a concept pruned for one piece
// of work must come back for the next one, which is the difference between pruning and forgetting.
function readDrops() {
  const f = readHoldsFile();
  const rows = Array.isArray(f.drops) ? f.drops : [];
  // THE SAME SHAPE RULE, for the same reason: a pruned PASSAGE leaves a tombstone with no id and no
  // scope, and a filter that dropped it would resurrect the pin on the next attach — which is
  // precisely what the tombstone exists to prevent.
  return rows.filter(wellFormedHold);
}

function writeHolds(rows, drops = null) {
  fs.mkdirSync(ROOT(), { recursive: true });
  const keepDrops = drops === null ? readDrops() : drops;
  fs.writeFileSync(HOLDS(), JSON.stringify({ holds: rows, ...(keepDrops.length ? { drops: keepDrops } : {}) }, null, 2));
}

// RFC-100 §2 — IS THIS REF A PASSAGE? One test, shared, because `collectFor` and the composer must
// never disagree about what counts as a corpus address — the same reason `readingOf` exists.
const chunkAddress = (ref) => (/^corpus:[a-zA-Z0-9._-]+:[^#]+#.+$/.test(String(ref || "").trim()) ? String(ref).trim() : null);

const sameHold = (a, b) => a.id === b.id && a.scope === b.scope && a.run === b.run && a.by === b.by;

/**
 * RFC-100 §1 — A DELIVERY IS APPENDED, NEVER REWRITTEN.
 *
 * A hold has always recorded its birth and nothing after, so "has this agent actually SEEN what it
 * is standing on, and when" was unanswerable from disk and staleness was judged by feel. The memory
 * record solved this for itself with a five-door usage ledger precisely because a zero that cannot
 * tell *unused* from *delivered-by-design* lies; a hold had the same blindness and no ledger.
 *
 * `{at, p, moment}` per meeting. `at` is the clock. `p` is window position as a 0..1 fraction —
 * what the gauge reads — and it is `null` where the calling door genuinely does not know it, never
 * a guess: slice 3's gauge has to be able to tell *delivered at an unknown position* from
 * *delivered at the very start of the window*, and a zero standing in for an absence makes a hold
 * look maximally stale forever. `moment` names the door: collection | boundary | worklist | nudge |
 * reabsorb | dial.
 *
 * ONE WRITE FOR N HOLDS, because a single composition delivers a whole set and N writes would be N
 * chances to interleave with another session's hold or drop.
 *
 * @param {Array<{id:string, scope:string, run:string, by?:string|null}>} entries
 */
// RFC-100 §5 — AND AN ENTRY MAY NAME ITS OWN MOMENT, WHICH IS WHAT MAKES `reabsorb` WRITABLE AT ALL.
// One call stamps one door, which is right for a door and wrong for a BLOCK: a single boundary
// composition grades every hold separately, so one delivery can hand one row its heading, another a
// clip, and a third the subject entire. The third of those is a RE-ABSORPTION — §5's own moment, the
// only thing that moves the big clock's origin — and before this there was no way to say so: the
// composer computed the tier, rendered the whole body, and the caller stamped "boundary" over it.
//
// Measured 2026-12-26 across all 102 `.cjs` files under electron/: `reabsorb` appeared in the enum,
// the bar, the tier computation and the origin SCAN, and in no writer anywhere. So past the bar a
// hold re-delivered whole at every moment forever and the origin never moved. The mechanism was
// true, proven, and unreachable — the only `reabsorb` entry in existence was hand-written in a test,
// which is exactly why nothing caught it.
//
// THE CALL'S MOMENT STAYS THE DEFAULT. An entry that names nothing is stamped with the door's name
// as it always was, so every existing caller is unchanged.
function recordDeliveries(entries, { moment, at = Date.now(), p = null } = {}) {
  // A CHUNK-SHAPED ENTRY IS ADMITTED BY ITS OWN SHAPE (RFC-100 §2) — a chunk hold has no id and no
  // scope, so the concept guard would have filtered every chunk delivery out silently and the ledger
  // would have stayed empty for exactly the rows the pinned-passage claim is about.
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && ((isId(e.id) && isScope(e.scope)) || e.chunk));
  if (!list.length) return { ok: true, recorded: 0 };
  if (!moment) return { ok: false, why: `a delivery names the door that made it — ${MOMENTS.join(" | ")}` };
  const named = list.filter((e) => e.moment).map((e) => e.moment).filter((m) => !MOMENTS.includes(m));
  if (named.length)
    return { ok: false, why: `an entry named a moment that is not one — ${[...new Set(named)].join(", ")}; the vocabulary is ${MOMENTS.join(" | ")}` };
  const pos = Number.isFinite(p) ? Math.max(0, Math.min(1, Number(p))) : null;
  const rows = readHolds();
  let recorded = 0;
  for (const e of list) {
    const i = rows.findIndex(
      (r) =>
        String(r.chunk || "") === String(e.chunk || "") &&
        r.id === e.id &&
        r.scope === e.scope &&
        r.run === e.run &&
        (e.by === undefined || r.by === (e.by || null))
    );
    if (i === -1) continue; // the run closed, or it was dropped mid-composition — a delivery to nothing is not an error
    const had = Array.isArray(rows[i].deliveredAt) ? rows[i].deliveredAt : [];
    // A MOMENT THE ENTRY DOES NOT NAME IS THE DOOR'S, and an unknown name is REFUSED rather than
    // written: the origin scan matches on this string, so a typo here would be a big clock that never
    // resets and nothing anywhere reading wrong.
    const mine = e.moment && MOMENTS.includes(e.moment) ? e.moment : moment;
    rows[i] = { ...rows[i], deliveredAt: had.concat([{ at, p: pos, moment: mine }]) };
    recorded += 1;
  }
  if (recorded) writeHolds(rows);
  return { ok: true, recorded };
}

// RFC-100 §1 — A DIAL OF A CONCEPT YOU ALREADY HOLD IS A DELIVERY.
//
// His ruling, pressed into §1 as `9056f3af`: an agent dialing something it holds has just had the
// content in front of it, so the dial writes the ledger like any other door and the hold's bar goes
// back to fresh. The usage log already recorded the reach; this is the same event landing on the
// hold row, where the gauge can read it.
//
// A DIAL IS NOT A REABSORB, and the distinction is load-bearing rather than tidy. `dial` was given
// its own name beside `reabsorb` in the same list, so the SMALL clock resets here and the big clock
// still resets only on a `reabsorb` entry. The reason is `context(question)`: a dial there hands
// back a CLIPPED body, and resetting a big clock on a clipped body is precisely the
// drip-replaces-the-whole failure §5 exists to forbid. (systemview-fc, confirming the reading:
// "your context(question) argument is the load-bearing one".)
//
// TWO `how` VALUES ARE REFUSED BY NAME, because the funnel this is called from carries five:
//   · `held` is a RELEASE — a hold being let go as its run closes. The content was never in front of
//     anybody, and a phantom delivery as a ledger's LAST entry lies at the one place somebody reads
//     it for a post-mortem.
//   · `delivered` belongs to the delivery sites, which append their own entry at their own moment.
//     Writing here too would make every boundary delivery read as two meetings with one concept.
// So `lookup | search | traverse` ripen a hold and nothing else does.
//
// AND IT RECORDS ON EVERY RUN THAT HOLDS IT, not on one. A dial puts the content in front of the
// AGENT, so two runs holding the same concept have both genuinely been re-met — asking the caller to
// name a run would make the answer depend on which worklist it happened to be thinking about. One
// write for N rows, the same reason `recordDeliveries` takes a list.
// THE MOMENT VOCABULARY, NAMED ONCE. It is matched on by the big clock's origin scan, so a second
// spelling of any of these is a clock that never resets with nothing reading wrong.
const MOMENTS = ["collection", "boundary", "worklist", "nudge", "reabsorb", "dial", "fire", "acquaintance"];

const RIPENING = ["lookup", "search", "traverse"];
function recordDial({ id, scope, by, how, at = Date.now(), p = null } = {}) {
  if (!isId(id) || !isScope(scope)) return { ok: false, why: `a dial names a concept by id and scope — got ${JSON.stringify({ id, scope })}` };
  // NOT AN ERROR AND NOT A SILENT PASS: a refused `how` is correct behaviour with a reason attached,
  // so a caller that logs the answer can tell "nothing to ripen" from "this door does not ripen".
  if (!RIPENING.includes(how))
    return { ok: true, recorded: 0, why: `${how} does not ripen a hold — only ${RIPENING.join(" | ")} put the content in front of the agent` };
  const who = by || null;
  const pos = Number.isFinite(p) ? Math.max(0, Math.min(1, Number(p))) : null;
  const rows = readHolds();
  let recorded = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    // A CHUNK HOLD CAN NEVER MATCH — it has no id and no scope — which is right: a concept dial is
    // not a meeting with a passage, even one pinned by the same foot.
    if (!r || r.chunk || r.id !== id || r.scope !== scope || (r.by || null) !== who) continue;
    const had = Array.isArray(r.deliveredAt) ? r.deliveredAt : [];
    rows[i] = { ...r, deliveredAt: had.concat([{ at, p: pos, moment: "dial" }]) };
    recorded += 1;
  }
  if (recorded) writeHolds(rows);
  return { ok: true, recorded };
}

/**
 * Take up a concept for the run in hand.
 *
 * Refuses three ways and each refusal says which: a malformed address, a concept that is not there,
 * and no sourced run to ride. The third is the one carrying his words.
 */
function hold({ id, scope, run, by, session, now = Date.now() } = {}) {
  if (!isId(id) || !isScope(scope))
    return { ok: false, why: `a hold names a concept by id and scope — got ${JSON.stringify({ id, scope })}` };
  if (!isSourcedRun(run))
    return { ok: false, refused: true, why: HOLD_NEEDS_A_RUN, prefixes: RUN_PREFIXES, run: run || null };
  const found = lookup({ id, scope });
  if (!found.found)
    return { ok: false, why: `there is no concept "${id}" at ${scope} to hold — ${found.said || "nothing answers to that address"}`, nearest: found.nearest || [] };

  const rows = readHolds();
  // THE SESSION RIDES THE RECORD so the RELEASE can be attributed too (G-121). A release is caused by
  // the run closing, and the run was opened by the conversation that took the hold — so the honest
  // attribution for the released dial is the session that held it, not whichever one happened to be
  // closing. Deliberately NOT part of `sameHold`: dedupe stays {id, scope, run, by}, because one
  // agent's two sessions sharing a run must not be able to hold the same concept twice.
  const rec = { id, scope, run, by: by || null, ...(session ? { session } : {}), heldAt: now };
  const already = rows.find((r) => sameHold(r, rec));
  if (already) return { ok: true, held: already, already: true, address: addressOf({ id, scope }) };
  rows.push(rec);
  writeHolds(rows);
  return { ok: true, held: rec, already: false, address: addressOf({ id, scope }) };
}

/** Put one down. Dropping something not held is not an error — it is already true. */
function drop({ id, scope, run, by } = {}) {
  if (!isId(id) || !isScope(scope))
    return { ok: false, why: `a drop names a concept by id and scope — got ${JSON.stringify({ id, scope })}` };
  const rows = readHolds();
  const keep = rows.filter((r) => !(r.id === id && r.scope === scope && (run === undefined || r.run === run) && (by === undefined || r.by === by)));
  const dropped = rows.length - keep.length;
  // THE TOMBSTONE IS WRITTEN WHETHER OR NOT A ROW WENT, and that is deliberate: an agent that drops
  // a concept BEFORE the collection reaches it (reading a document's stanza and deciding against one
  // of its concepts) has made the same judgment as one that drops it after, and only a tombstone
  // written on the empty case records it. A drop with no run is a drop from every run, so there is
  // nothing to tombstone against — it stays the plain removal it always was.
  let remembered = false;
  if (isSourcedRun(run)) {
    const drops = readDrops();
    if (!drops.some((d) => d.id === id && d.scope === scope && d.run === run && (by === undefined || d.by === (by || null)))) {
      drops.push({ id, scope, run, by: by === undefined ? null : by || null, at: Date.now() });
      writeHolds(keep, drops);
      remembered = true;
    }
  }
  if (dropped && !remembered) writeHolds(keep);
  return { ok: true, dropped, held: dropped > 0, ...(remembered ? { remembered: true } : {}) };
}

/**
 * RFC-100 §2's HAND DOOR — take up a PASSAGE for the run in hand, by corpus address.
 *
 * His landing, 2026-12-26: "it's not only concepts… there'll be important chunks that I want to
 * point to" — an agent told to remember how we work in a particular portion pins that portion to one
 * of its open runs. Same ledger, same gauge, same clocks as a stanza-pinned chunk: `takeChunk`
 * writes the collected shape, this writes the hand shape (empty `via`, so every surface already
 * renders it "pinned"), and the lifecycle answer that made him reject free injection holds — the
 * pin rides the run, so it knows when to go away.
 *
 * `relationship` is MANDATORY, the same rule `takeChunk` enforces on a foot: the sentence is what
 * lets the next agent prune it. And NO `weight` here, on purpose — weight is authored where the
 * plan is made (RFC-100 §3) and is deliberately not dialable at run time; a hand pin rots at 1.
 *
 * This door does NOT check the passage exists — it writes the ledger. Existence is the caller's to
 * verify where the corpus lives (context.cjs can resolve the address synchronously; this module
 * requiring it back would be a cycle), and delivery states the absence anyway (`chunkEntry`'s
 * "NO LONGER IN THE DOCUMENT" arm) rather than thinning silently.
 */
function holdChunk({ chunk, relationship, run, by, session, now = Date.now() } = {}) {
  const address = chunkAddress(chunk);
  if (!address)
    return { ok: false, why: `a chunk hold names a passage — \`corpus:<name>:<source>#<heading>\` — got ${JSON.stringify(String(chunk || ""))}` };
  if (!isSourcedRun(run))
    return { ok: false, refused: true, why: HOLD_NEEDS_A_RUN, prefixes: RUN_PREFIXES, run: run || null };
  const sentence = String(relationship || "").trim();
  if (!sentence)
    return { ok: false, why: "a pinned passage needs relationship= — the sentence is what lets the next agent prune it. Say what this passage is DOING for the work, in your own words." };
  const who = by || null;
  const rows = readHolds();
  const already = rows.find((r) => r && String(r.chunk || "") === address && r.run === run && (r.by || null) === who);
  if (already) return { ok: true, held: already, already: true, address };
  const rec = { chunk: address, run, by: who, ...(session ? { session } : {}), via: [], as: [{ via: "hand", relationship: sentence }], heldAt: now };
  rows.push(rec);
  writeHolds(rows);
  return { ok: true, held: rec, already: false, address };
}

/**
 * Put a passage down. The same judgment as a concept drop, remembered the same way: the tombstone
 * is what `takeChunk` honours on the next attach (its first check is this exact `{chunk, run}`
 * shape), so pruning a foot-pinned passage survives re-attaching the document that pinned it.
 */
function dropChunk({ chunk, run, by } = {}) {
  const address = chunkAddress(chunk);
  if (!address)
    return { ok: false, why: `a chunk drop names a passage — \`corpus:<name>:<source>#<heading>\` — got ${JSON.stringify(String(chunk || ""))}` };
  const rows = readHolds();
  const keep = rows.filter((r) => !(r && String(r.chunk || "") === address && (run === undefined || r.run === run) && (by === undefined || (r.by || null) === by)));
  const went = rows.length - keep.length;
  let remembered = false;
  if (isSourcedRun(run)) {
    const drops = readDrops();
    if (!drops.some((d) => d && String(d.chunk || "") === address && d.run === run && (by === undefined || (d.by || null) === (by || null)))) {
      drops.push({ chunk: address, run, by: by === undefined ? null : by || null, at: Date.now() });
      writeHolds(keep, drops);
      remembered = true;
    }
  }
  if (went && !remembered) writeHolds(keep);
  return { ok: true, dropped: went, held: went > 0, ...(remembered ? { remembered: true } : {}) };
}

// ═══ THE FIRE — his design, 2026-12-26 ══════════════════════════════════════════════════════════
//
// A held row whose weighted drift crosses Δ FIRES: `w × (p_now − p_foot) × 100 ≥ Δ`. The foot is the
// row's newest positioned delivery (the same foot the chart draws), Δ is the knob's field in the one
// home (staleness.json `maxDelta`), and the weight is the row's max-across-authors (heldSets' rule).
// Fire → re-deliver → restart: the shell emits `hold.fired` at the crossing, the turn-end carrier
// re-delivers the row whole in the chat, and the positioned record of that delivery replants the
// foot — so the inequality is false again until the next Δ of real drift. No time factor anywhere:
// positions only move at measurements, so an idle session cannot fire.
//
// EDGE-TRIGGERED WITH A LATCH. The crossing stamps `fired: {at, p}` on the row, once; a latched row
// is skipped by every later scan, and the latch is consumed by the carrier's delivery. The latch is
// the only state, and it lives on the row — released with the run like everything else here.

/** The row's effective weight — the heaviest claim any author made (heldSets' own rule, one home). */
const rowWeightOf = (r) =>
  Array.isArray(r && r.as) && r.as.length
    ? Math.max(...r.as.map((x) => (Number.isFinite(x && x.weight) && x.weight > 0 ? Math.min(10, Math.max(0.1, x.weight)) : 1)))
    : 1;

/** The row's foot — its newest positioned delivery, or null (no foot, cannot fire — born-on-now's rule). */
const footOf = (r) => {
  const log = Array.isArray(r && r.deliveredAt) ? r.deliveredAt : [];
  for (let i = log.length - 1; i >= 0; i -= 1) if (log[i] && Number.isFinite(log[i].p)) return log[i].p;
  return null;
};

/**
 * PURE — which of these rows cross Δ at this position. No reads, no writes, no clock: the suite
 * proves the arithmetic without a session. Latched rows are skipped (edge-triggering), footless
 * rows are skipped (nothing to measure from), and a position behind the foot is a compaction
 * between the delivery and this read — the window restarted, nothing fires on a wrap.
 */
function crossings({ holds, pNow, delta } = {}) {
  const p = Number(pNow);
  const D = Number(delta);
  if (!Number.isFinite(p) || !Number.isFinite(D) || D <= 0) return [];
  const out = [];
  for (const r of Array.isArray(holds) ? holds : []) {
    if (!r || r.fired) continue;
    const foot = footOf(r);
    if (foot === null || p < foot) continue;
    const w = rowWeightOf(r);
    const drift = (p - foot) * 100;
    if (w * drift >= D) out.push({ row: r, foot, weight: w, drift });
  }
  return out;
}

/**
 * The scan a measurement runs: latch every crossing for `by` at this position, and hand back what
 * fired so the caller can emit it. Δ defaults to the one home's `maxDelta` — the knob he dials.
 */
function fireScan({ pNow, by, delta, now = Date.now() } = {}) {
  const who = by || null;
  if (!who || !Number.isFinite(Number(pNow))) return { ok: true, fired: [] };
  let D = Number(delta);
  if (!Number.isFinite(D)) {
    try { D = require("./staleness.cjs").read().maxDelta; } catch { return { ok: true, fired: [] }; }
  }
  const rows = readHolds();
  const mine = rows.filter((r) => (r.by || null) === who);
  const crossed = crossings({ holds: mine, pNow, delta: D });
  if (!crossed.length) return { ok: true, fired: [] };
  const hit = new Set(crossed.map((c) => c.row));
  const next = rows.map((r) => (hit.has(r) ? { ...r, fired: { at: now, p: Number(pNow) } } : r));
  writeHolds(next);
  return {
    ok: true,
    delta: D,
    fired: crossed.map((c) => ({
      run: c.row.run,
      address: c.row.chunk ? String(c.row.chunk) : addressOf({ id: c.row.id, scope: c.row.scope }),
      weight: c.weight,
      foot: c.foot,
      now: Number(pNow),
      drift: c.drift,
      by: who,
    })),
  };
}

/** The latched rows waiting on the carrier, projected for the composer (one shape with heldSets'). */
function firedPending({ by } = {}) {
  const who = by || null;
  return readHolds()
    .filter((r) => (r.by || null) === (who === null ? r.by || null : who) && r.fired)
    .map((r) => ({
      id: r.id,
      scope: r.scope,
      ...(r.chunk ? { chunk: String(r.chunk) } : {}),
      address: r.chunk ? String(r.chunk) : addressOf({ id: r.id, scope: r.scope }),
      via: Array.isArray(r.via) ? r.via : [],
      as: Array.isArray(r.as) ? r.as.filter((x) => x && x.via && (x.relationship || x.weight)).map((x) => ({ via: x.via, relationship: x.relationship || null, weight: Number.isFinite(x.weight) && x.weight > 0 ? x.weight : 1 })) : [],
      weight: rowWeightOf(r),
      run: r.run,
      by: r.by || null,
      heldAt: r.heldAt || null,
      deliveries: Array.isArray(r.deliveredAt) ? r.deliveredAt.length : 0,
      fired: { at: r.fired.at || null, p: Number.isFinite(r.fired.p) ? r.fired.p : null },
    }));
}

/**
 * The carrier's one write: the fire's delivery, POSITIONED, and the latch consumed — atomically,
 * because a replant without the unlatch refires forever and an unlatch without the replant never
 * restarts the bar. `p` falls back to the latch's own position when the caller cannot observe one:
 * slightly stale and real beats null, which would leave the old foot standing and refire next scan.
 */
function consumeFired({ by, p, at = Date.now() } = {}) {
  const who = by || null;
  const rows = readHolds();
  let consumed = 0;
  const next = rows.map((r) => {
    if (!r || !r.fired || (who !== null && (r.by || null) !== who)) return r;
    const pos = Number.isFinite(p) ? Math.max(0, Math.min(1, Number(p))) : Number.isFinite(r.fired.p) ? r.fired.p : null;
    const had = Array.isArray(r.deliveredAt) ? r.deliveredAt : [];
    const { fired, ...rest } = r;
    consumed += 1;
    return { ...rest, deliveredAt: had.concat([{ at, p: pos, moment: "fire" }]) };
  });
  if (consumed) writeHolds(next);
  return { ok: true, consumed };
}

/**
 * What is held, per run, with how long each has been held.
 *
 * PER RUN and not flat, because the budget is per run and a set with no scope on it cannot answer
 * "what is this agent working from" for an agent with two procedures open.
 */
function heldSets({ by, run, now = Date.now() } = {}) {
  const rows = readHolds().filter((r) => (by === undefined ? true : r.by === by) && (run === undefined ? true : r.run === run));
  const byRun = new Map();
  for (const r of rows) {
    if (!byRun.has(r.run)) byRun.set(r.run, []);
    byRun.get(r.run).push({
      id: r.id,
      scope: r.scope,
      // RFC-100 §2 — A PINNED PASSAGE IS A HOLD, AND IT ANSWERS ON THE SAME ROW SHAPE. `chunk` and
      // `justRead` are named HERE as well as written by the collection, which is the both-lists
      // caution: a field present in only one of the two is written and silently read as absent.
      // `address` is the chunk's own address, so every surface that prints an address keeps working
      // without learning a second field.
      ...(r.chunk ? { chunk: String(r.chunk), justRead: r.justRead === true } : {}),
      address: r.chunk ? String(r.chunk) : addressOf({ id: r.id, scope: r.scope }),
      // WHAT NAMED IT (RFC-099 §4). A collected concept wears the document that declared it; one the
      // agent took up by hand wears nothing, and the empty list is the answer rather than a missing
      // key — a surface has to be able to render "I chose this one myself" without guessing.
      via: Array.isArray(r.via) ? r.via : [],
      // THE AUTHOR'S SENTENCE FOR EACH NAMING (G-139). RFC-095's pressed decision makes
      // `relationship=` the payload an agent is told at hold time, and it was written in every foot
      // and projected by nothing — the half that decision calls the mechanism was pure loss. Per
      // via, because `via` is a list and two documents may name one concept for two reasons.
      // THE FILTER WAS `x.relationship` AND WEIGHT WOULD HAVE DIED IN IT — a via that carries a weight
      // and no sentence is a real shape (`<uses ref= weight=3/>` with no relationship is refused by the
      // stanza rules, but a legacy row predates that), and dropping the entry drops the weight with it.
      // Named in BOTH lists, which is the caution slice 1 earned: this hand-written row shape and the
      // writer above have to agree or a field is written and silently read as absent.
      as: Array.isArray(r.as) ? r.as.filter((x) => x && x.via && (x.relationship || x.weight)).map((x) => ({ via: x.via, relationship: x.relationship || null, weight: Number.isFinite(x.weight) && x.weight > 0 ? x.weight : 1 })) : [],
      // RFC-100 §3 — THE ROW'S EFFECTIVE WEIGHT IS THE HEAVIEST CLAIM ANY DOCUMENT MADE ABOUT IT, and
      // that is a decision rather than an average: weight says how fast this context ROTS, so if one
      // planning author says it rots fast, it rots fast — averaging would let a second document that
      // merely mentioned the concept dilute a deliberate judgment about the first one's work.
      //
      // THE `1` SEED USED TO SIT IN THAT MAX AND IT FLOORED THE ROW AT 1, which made the pressed
      // sub-unit half of §3 unreachable from any real row: the parse admits [0.1, 10] (:2189) and the
      // claim's own note proves `weight 0.5 reads .2816 and earns a pointer`, but a sole author
      // writing 0.5 stored `as[].weight: 0.5` and derived a row weight of 1. Found by the first
      // authored weight in the system (systemview-test, 2026-12-26) and ruled here because §3 is this
      // repo's: THE BAND IS RIGHT AND THE FLOOR WAS WRONG.
      //
      // The seed was never load-bearing. The inner `: 1` already defaults an author who wrote no
      // weight, and the outer `r.as.length` already covers an empty list — so the seed only ever
      // injected a phantom author at 1. Dropping it changes exactly the sole-sub-unit-author case and
      // nothing else: 0.5 alone now reads 0.5, while `0.5 + a weightless author` still reads 1,
      // which is correct under max semantics because writing no weight IS asserting the default.
      weight: Array.isArray(r.as) && r.as.length
        ? Math.max(...r.as.map((x) => (Number.isFinite(x && x.weight) && x.weight > 0 ? x.weight : 1)))
        : 1,
      named: !(Array.isArray(r.via) && r.via.length),
      heldAt: r.heldAt || null,
      heldMs: r.heldAt ? Math.max(0, now - r.heldAt) : null,
      // RFC-100 §1 — THE LEDGER, AND IT IS NAMED HERE BECAUSE THIS LITERAL IS WHERE A NEW FIELD DIES.
      // This row shape is hand-written, so a field added to the record and not added here is written
      // to disk and silently dropped on every read. That failure is measured and mine: `truncated`
      // went in on 2026-12-25, reported success through both halves of it, and only its own test
      // caught it. The slice text carries the warning; this is the half of it that is code.
      deliveredAt: Array.isArray(r.deliveredAt)
        ? r.deliveredAt.filter((d) => d && Number.isFinite(d.at) && d.moment).map((d) => ({ at: d.at, p: Number.isFinite(d.p) ? d.p : null, moment: d.moment }))
        : [],
      // DERIVED FOR THE READER, never stored: the two questions a surface actually asks — how many
      // meetings, and how long since the last one. `null` where there has never been a delivery,
      // which is a different fact from a delivery long ago and must not render as one.
      deliveries: Array.isArray(r.deliveredAt) ? r.deliveredAt.length : 0,
      lastDeliveredAt: Array.isArray(r.deliveredAt) && r.deliveredAt.length ? r.deliveredAt[r.deliveredAt.length - 1].at : null,
      lastDeliveredMs: Array.isArray(r.deliveredAt) && r.deliveredAt.length ? Math.max(0, now - r.deliveredAt[r.deliveredAt.length - 1].at) : null,
    });
  }
  const runs = [...byRun.entries()].map(([r, concepts]) => ({
    run: r,
    count: concepts.length,
    collected: concepts.filter((c) => !c.named).length,
    takenUp: concepts.filter((c) => c.named).length,
    concepts: concepts.sort((a, b) => (b.heldAt || 0) - (a.heldAt || 0)),
  }));
  return { ok: true, runs, total: rows.length };
}

/**
 * The run closed — its holds stop standing, on their own.
 *
 * They do not vanish: each one becomes a TOUCH, which is what makes HELD a place an entry LIVES and
 * TOUCHED what it BECOMES. Another open run's set is untouched, which is the thing that separates
 * clearing this run's holds from clearing everything.
 */
function releaseRun({ run, by, session, how = "held", now = Date.now() } = {}) {
  if (!isSourcedRun(run)) return { ok: false, why: `a run to release is a sourced run — got ${JSON.stringify(run)}` };
  // G-158 — THE SESSION NARROWS A RELEASE WHEN THE CALLER HAS ONE. A hold's `run` field is the
  // SOURCE, not a run id, so two sessions of one agent can stand on the same source at once — and a
  // DELETE of one of them must not release the other's set. The close door releases by (run, by) as
  // it always has (session undefined = every session, the wholesale clear); a row that never
  // recorded a session matches any, because an unattributable row kept forever is the orphan this
  // gap is about.
  const sameSession = (r) => session === undefined || !r.session || r.session === session;
  const rows = readHolds();
  const going = rows.filter((r) => r.run === run && (by === undefined ? true : r.by === by) && sameSession(r));
  const keep = rows.filter((r) => !going.includes(r));
  // AND THE RUN'S PRUNING GOES WITH ITS SET. A tombstone outliving the run it was made in would hold
  // a concept out of the NEXT piece of work for a judgment made about a different one — which is
  // exactly the "set nobody ever clears" this layer's whole lifecycle exists to prevent.
  const allDrops = readDrops();
  const dropsKept = allDrops.filter((d) => !(d.run === run && (by === undefined ? true : d.by === (by || null)) && sameSession(d)));
  const dropsCleared = allDrops.length - dropsKept.length;
  if (going.length || dropsCleared) writeHolds(keep, dropsKept);
  // THE RELEASE REPORTS WHAT LANDED, not what it attempted. `logDial` answers `{ok:false}` for an
  // unknown `how` or an unwritable log, and a release that counted its intentions would read green
  // while touch history stayed empty — the same well-formed-falsy shape that cost a published count
  // earlier in this arc.
  const recorded = [];
  const unrecorded = [];
  for (const r of going) {
    const d = logDial({ id: r.id, scope: r.scope, how, by: r.by || by || null, session: r.session || undefined, at: now });
    (d && d.ok ? recorded : unrecorded).push(addressOf({ id: r.id, scope: r.scope }));
  }
  return {
    ok: true,
    released: going.length,
    remaining: keep.length,
    dropsCleared,
    intoTouchHistory: recorded,
    ...(unrecorded.length ? { notRecorded: unrecorded } : {}),
  };
}

// ── G-158 — NO HOLD OUTLIVES ITS RUN ───────────────────────────────────────────────────────────
//
// Four ways a run stops being open; RFC-095 wired the release to exactly one of them (the close,
// worklist.cjs `if (allDone(items))`). The other endings leak: a DELETE was a bare unlink, an
// ABANDONMENT wrote a status and returned — and the measured population was 8 orphaned holds and 1
// orphaned drop, one of them carrying 1,745 deliveries for a run that no longer existed. The door
// fixes live in worklist.cjs beside the doors; what lives HERE is the detector and the sweep,
// because they are judgments about the HOLDS file and this module owns it.

/**
 * THE DETECTOR — pure, so the gate can aim it at any population: a scratch world, or the real
 * files read without touching them. `standing` is the set of `${source} ${session}` pairs
 * that are still ENTITLED to hold — open, not excused; the caller builds it from the run records,
 * so this module takes no dependency on worklist/nudge shapes.
 *
 * ORPHANHOOD IS JUDGED ON SOURCE + PLACE, NEVER ON THE SESSION ID — measured 2026-12-30, the day
 * the session-qualified predicate took a LIVE run's standing set. A sourced run legitimately
 * outlives the session that opened it (reopening under the same source IS the same run continuing
 * — the worklist's own doctrine), and a long-lived run's holds carry the session that WROTE them
 * while the run record carries the session that last touched it. Session-ID matching therefore
 * read every cross-session survivor's earlier holds as debris: the sweep released an OPEN planning
 * run's four standing concepts, and a closed run's release had been missing its cross-session rows
 * for the same reason. The PLACE (the second segment of "session:<place>:…") is what survives a
 * reopen AND still separates agents — source alone would let one agent's standing run keep another
 * agent's dead holds alive, because sources are global strings and two agents really do run
 * skill:planning at once. A row that never recorded a session is judged on its source alone:
 * unattributable is not a licence to stand forever.
 */
function orphanedHolds({ holds = [], drops = [], standing = new Set() } = {}) {
  const placeOf = (s) => String(s || "").split(":")[1] || "";
  const sources = new Set([...standing].map((k) => String(k).split(" ")[0]));
  const placePairs = new Set([...standing].map((k) => {
    const [src, ...sess] = String(k).split(" ");
    return `${src} ${placeOf(sess.join(" "))}`;
  }));
  // A session that names NO PLACE (the MCP hold door stamps the bare tail, "agent", where run
  // records carry "session:<place>:<id>" — two writers, two formats, measured 2026-12-30) is
  // judged on its source alone, exactly like a session-less row: an unattributable place is not a
  // licence to stand forever, and not a reason to orphan a row whose source still stands.
  const orphan = (r) => {
    if (!isSourcedRun(r.run)) return false;
    const place = placeOf(r.session);
    return r.session && place ? !placePairs.has(`${r.run} ${place}`) : !sources.has(r.run);
  };
  return { holds: holds.filter(orphan), drops: drops.filter(orphan) };
}

/**
 * THE ONE-TIME CLEARING the claim demands and the door fixes do not give: rows already orphaned by
 * past deletes go too, not just future ones. A NAMED VERB somebody calls deliberately — never at
 * module load and never from a read (d-the-sweep-is-a-named-verb-and-never-a-module-load-side-effect):
 * fourteen suites reach this module without pinning the store, and a sweep at load would DELETE
 * live rows from every one of them with nothing red.
 *
 * It releases through `releaseRun` itself, per (run, by, session) group, so the touch history is
 * written for the orphans exactly as it would have been at their close — a read-time filter would
 * hide the rows and permanently lose the absorption record, reporting success.
 */
function releaseOrphans({ now = Date.now() } = {}) {
  let records = [];
  let worklist = null;
  try {
    worklist = require("./worklist.cjs");
    records = worklist.all().filter((r) => String(r.owner || "").startsWith("run:") && r.source);
  } catch (e) {
    return { ok: false, why: `the run records could not be read — ${e && e.message}` };
  }
  let excused = () => false;
  try { excused = require("./nudge.cjs").excusedOf; } catch {}
  const standing = new Set();
  for (const r of records) {
    // A done record stands for nothing (the close already released), and an excused one has ended —
    // abandoned with its account, the chaser's own verdict. Everything else is entitled to hold.
    if (worklist.allDone(r.items)) continue;
    if (excused(r)) continue;
    standing.add(`${r.source} ${r.session || ""}`);
  }
  const found = orphanedHolds({ holds: readHolds(), drops: readDrops(), standing });
  const groups = new Map();
  for (const r of [...found.holds, ...found.drops]) {
    const k = `${r.run} ${r.by || ""} ${r.session || ""}`;
    // A SESSION-LESS ORPHAN BUILDS A GROUP WITH session: undefined, and releaseRun with session
    // undefined releases EVERY row under that (run, by) — which would take live rows with it. It
    // cannot, and the guarantee is the detector's, not this loop's: `orphanedHolds` judges a
    // session-less row on its SOURCE alone (`!sources.has(r.run)`), so if any standing run shares
    // the source, the row was never an orphan and no group exists to over-release. One inference
    // deep and load-bearing — refactor the orphan predicate and this loop inherits the bug
    // silently (the peer verifier's catch, 2026-12-26).
    if (!groups.has(k)) groups.set(k, { run: r.run, by: r.by || undefined, session: r.session || undefined });
  }
  let released = 0;
  let dropsCleared = 0;
  const touched = [];
  for (const g of groups.values()) {
    const out = releaseRun({ ...g, now });
    if (out && out.ok) {
      released += out.released || 0;
      dropsCleared += out.dropsCleared || 0;
      touched.push(...(out.intoTouchHistory || []));
    }
  }
  return { ok: true, groups: groups.size, released, dropsCleared, intoTouchHistory: touched };
}


// ── COLLECTION — THE RELEVANT CONCEPTS COME FROM THE RUN'S OWN DOCUMENTS (RFC-099 §4) ──────────
//
// THE SET IS NO LONGER PICKED, IT IS COLLECTED. A hold was an act: an agent read a reading list and
// took concepts up one at a time, which means the set only ever held what somebody remembered to
// name. §4 inverts it — the run already says what it is about (its attachments, and the procedure
// it is following), those documents already declare their own concepts, so the set is DERIVED from
// the work and the agent's judgment moves to PRUNING a first draft rather than assembling one.
//
// THE DOCUMENTS COME FIRST AND THE PROCEDURE SECOND, which is the design's own ordering and not a
// detail: a skill is not a subject. An agent running `rfc-execution` against RFC-099 is working on
// RFC-099's material; the procedure's concepts (what a claim is, what a run is) are a different and
// smaller thing, and a collector that read only the skill would hand back the vocabulary of the
// method while the subject went unnamed.
//
// IT READS THE STORE, NOT THE FILE — and that is a decision with a cost worth stating. A document's
// stanza is registered by the indexer (`docs.cjs` → `stanzaOf` → `replaceFrom`), so the store holds
// the concept WITH its store-side half: the observations filed under it, the inferred edges, the
// aliases a merge earned. A collector that parsed its own copy would hand an agent records that
// differ from everything else it can dial, which is the one thing a context layer must never do. The
// cost is that an unindexed document collects nothing — so that case is REPORTED by name
// (`declaredNotRegistered`) rather than reading as a document with no concepts.
//
// AND `home` IS THE JOIN. A stanza's records carry `home = "<the document's own path>"` — exactly
// the `path` the documents registry stores for a registered document, and `<name>/SKILL.md` for a
// skill. So resolving an attachment to a home is the whole of the lookup; nothing re-parses.

/** What a run's SOURCE names, when it names a document at all — the §4 table's middle three rows. */
function sourceDocument(source, agent) {
  const s = String(source == null ? "" : source);
  const name = s.slice(s.indexOf(":") + 1).trim();
  if (!name) return null;
  // `runConfig.fileFor` is the one resolver for this and already answers null for a lane, an
  // assignment and a correction — the three rows of the table that have no document of their own.
  // Reusing it is also what makes a PROJECT-LOCAL skill collect: it walks the agent's skill sources,
  // where a bare join on ~/.claude/skills would silently miss a repo's own copy.
  let abs = null;
  try {
    abs = require("./runConfig.cjs").fileFor(s, agent);
  } catch {
    abs = null;
  }
  if (!abs) return null;
  if (s.startsWith("skill:")) return { via: s, home: `${name}/SKILL.md`, abs };
  if (s.startsWith("job:")) return { via: s, home: `${name}/job.md`, abs };
  return null;
}

// THE FOUR REGISTERED KINDS ARE DOCUMENTS; THE OTHER FOUR ARE NOT, AND SAYING SO IS THE POINT. A
// branch is a ref, a card is a fact, a link is a URL — none of them declares concepts, and a
// collector that quietly skipped them would make "this run collected nothing" indistinguishable from
// "this run attached nothing that could carry concepts".
const DOCUMENT_KINDS = ["arc", "rfc", "gap", "report", "document"];

/** An attachment → the document it names, through the registry. */
function attachmentDocument(a = {}) {
  const kind = String(a.kind || "").trim().toLowerCase();
  const ref = String(a.ref || "").trim();
  if (!ref) return { via: `${kind}:`, why: "an attachment with no ref names nothing" };
  const via = `${kind}:${ref}`;
  if (!DOCUMENT_KINDS.includes(kind)) return { via, carriesNoDocument: true };
  let reg = null;
  try {
    reg = require("../markdown/registry.cjs");
  } catch {
    return { via, why: "the documents registry is unreadable from here" };
  }
  // AN ARC ATTACHMENT IS USUALLY AN OBJECTIVE ADDRESS — `ARC-004-O2`, `ARC-003-O-memory-…` — because
  // that is what a run is dispatched against. The objective lives IN the arc document, so the
  // concepts are the arc's; `attach`'s own description says an arc ref is an objective address, and
  // a collector that looked up the literal string would resolve nothing for the commonest arc row
  // there is. The arc id is the leading `ARC-<n>`; anything after it is the leaf.
  let row = reg.get(ref);
  if (!row && kind === "arc") {
    const m = /^(ARC-\d+)/i.exec(ref);
    if (m) row = reg.get(m[1].toUpperCase());
  }
  if (!row) return { via, why: `no registered document answers to "${ref}"` };
  let abs = null;
  try {
    abs = reg.absPathOf(row);
  } catch {
    abs = null;
  }
  return { via, home: String(row.path || ""), abs };
}

/**
 * WHAT THIS DOCUMENT ACTUALLY DECLARES — asked of the PARSER, never of a substring.
 *
 * This replaces `declaresUnregistered`, which was `readFileSync(abs).includes("<ontology")` and had
 * both diseases a substring test has here (G-139). It matched prose that merely MENTIONS the
 * grammar — a teaching document discussing `<ontology>` reads as declaring one — and it answered a
 * single boolean, so three different facts arrived as the same sentence: *this document declares
 * nothing*, *it declares concepts the store has no record of*, and *it only points at concepts that
 * live elsewhere*. The middle one is an indexing failure. The other two are not, and a reader sent
 * after an indexing failure that does not exist loses the session, which is strictly worse than
 * silence.
 *
 * It gathers FACTS and judges nothing — the reading is computed by the caller, which is the only
 * place that knows whether the declared concepts are in the store. Returns `readable: false` for a
 * row whose file has moved: that is a fifth fact, not an exception, and the caller must be able to
 * say so rather than inherit a throw.
 */
async function declarationOf(abs) {
  if (!abs) return { readable: false, why: "the registry row resolved to no path", references: [], scope: null, declares: 0, refused: null };
  let raw = null;
  try {
    raw = fs.readFileSync(abs, "utf8");
  } catch {
    // THE READ IS GUARDED HERE AND NOT BY ITS CALLER. `attach` wraps the whole collection in a bare
    // `try {} catch {}`, so a throw from this read would lose the ENTIRE `relevant` object and
    // produce exactly the bare reply this gap is about — failure mode 1, reintroduced by the fix
    // for failure mode 1. Caught by the blind pass on this gap's claim kinds.
    return { readable: false, why: `the document could not be read at ${abs}`, references: [], scope: null, declares: 0, refused: null };
  }
  let st = null;
  try {
    st = await stanzaOf(raw, { home: abs });
  } catch {
    return { readable: false, why: `the document could not be parsed at ${abs}`, references: [], scope: null, declares: 0, refused: null };
  }
  return {
    readable: true,
    why: "",
    references: Array.isArray(st.references) ? st.references : [],
    scope: st.scope || null,
    declares: (st.concepts || []).length,
    refused: st.refused || null,
  };
}

/**
 * WHY A RUN IS STANDING ON NOTHING — the same five readings `collectFor` reports, with NO WRITE.
 *
 * The claim this serves says bare emptiness is never the answer at EITHER door, and the second door
 * is a read: an agent asking what it is standing on. `collectFor` would answer it, but a read door
 * that writes hold rows to explain itself is the wrong shape — so the reading is separated from the
 * collecting and this is the half both can use. It touches nothing: no holds, no drops, no store.
 */
// WHICH OF THE READINGS AN EMPTY NAME WAS — ONE FUNCTION, because two callers need it and a rule
// stated twice is the "second idea of what counts" this file already has a comment about. The
// collecting door and the read-only door must never disagree about why a document gave nothing.
function readingOf(decl) {
  if (!decl.readable) return "unreadable";
  if (decl.refused) return "stanza-refused";
  if (decl.declares) return "declared-not-registered";
  return decl.references.length ? "points-elsewhere" : "declares-nothing";
}

async function readingsFor({ attachments = [] } = {}) {
  const store = read();
  const out = [];
  for (const a of Array.isArray(attachments) ? attachments.filter(Boolean) : []) {
    const n = attachmentDocument(a);
    if (n.carriesNoDocument) {
      out.push({ via: n.via, reading: "carries-no-document", why: "that attachment kind carries no document to stand on" });
      continue;
    }
    if (!n.home) {
      out.push({ via: n.via, reading: "unresolved", why: n.why || "nothing resolved" });
      continue;
    }
    const mine = store.filter((r) => r && String(r.home || "") === n.home);
    const decl = await declarationOf(n.abs);
    const refs = decl.refused ? [] : decl.references;
    const resolvable = refs.filter((r) => {
      const hit = resolveConcept(r.ref, decl.scope);
      return hit.found && hit.concept;
    }).length;
    if (mine.length || resolvable) {
      out.push({ via: n.via, reading: "has-material", why: "", found: mine.length + resolvable });
      continue;
    }
    out.push({
      via: n.via,
      reading: readingOf(decl),
      why: !decl.readable ? decl.why : decl.refused ? decl.refused.why : "",
    });
  }
  return out;
}

/**
 * Collect the relevant concepts for a run — the documents it attached, then the procedure it follows.
 *
 * Writes hold rows, so everything downstream of a hold is unchanged: `drop` prunes, `releaseRun`
 * clears at the close, `heldSets` reads per run. ONE STORE for one set — a second place to keep a
 * collected concept would be two records of one fact drifting against each other, which is the
 * failure this whole RFC opens on.
 *
 * A collected row carries `via` — WHAT NAMED IT. An agent's own `hold` carries none, so the two are
 * told apart at every surface without a second field saying which: absent reads "I took this up".
 */
// ASYNC SINCE G-139, and the reason is structural rather than incidental: the collection now asks
// the PARSER what a document declares, `parse()` lazily loads remark, and there is no synchronous
// entry point. A substring test is what made it sync and a substring test is the defect. Three
// callers, all adjusted: `attach` (now async, its one caller was already an async handler), the
// run-birth collection (fire-and-forget, so its rejection is swallowed where it always was), and
// the spec door, which was already async.
async function collectFor({ run, source = "", attachments = [], agent = "", by = "", session, now = Date.now() } = {}) {
  const src = String(run || source || "");
  if (!isSourcedRun(src))
    return { ok: false, refused: true, why: HOLD_NEEDS_A_RUN, prefixes: RUN_PREFIXES, run: src || null };

  // THE ORDER IS THE DESIGN'S: documents first, the procedure second.
  const names = [];
  for (const a of Array.isArray(attachments) ? attachments.filter(Boolean) : []) names.push(attachmentDocument(a));
  const own = sourceDocument(src, agent);
  if (own) names.push(own);

  const rows = readHolds();
  const dropped = readDrops().filter((d) => d.run === src && (by ? d.by === by : true));
  const wasDropped = (c) => dropped.some((d) => d.id === c.id && d.scope === c.scope);

  const store = read();
  const collected = [];
  const already = [];
  const from = [];
  const unresolved = [];
  const carriesNoDocument = [];
  const declaredNotRegistered = [];
  const unresolvedReferences = [];
  const empty = [];
  let changed = false;

  // ONE PATH TAKES A CONCEPT, whichever half found it — the `home` join or a `<uses>` reference.
  // The dedup, the drop-honouring and the via-merge are the SAME code for both, because a document
  // that declares a concept AND references it is one subject named twice, and two rows for one
  // address would be counted twice on every surface. A second code path here is how that invariant
  // would have quietly stopped holding.
  // `how` IS RECORDED RATHER THAN INFERRED, and the obvious inference is wrong: a reference whose
  // author wrote no `relationship=` arrives with a null sentence, exactly like a declared concept, so
  // keying the distinction off that field would misreport the one case G-139 exists to name. Measured
  // as a WORDING defect by buapi-3e on G-139 itself — a document that declares nothing was confirmed
  // as "3 concepts this document declares", teaching the distinction backwards to the one reader
  // standing in front of it.
  const take = (c, via, relationship, how, weight = 1) => {
    if (wasDropped(c)) return; // THE AGENT PRUNED THIS. Re-attaching must not undo a judgment —
    // and arriving by reference rather than by declaration must not undo it either.
    const at = rows.findIndex((r) => r.id === c.id && r.scope === c.scope && r.run === src && r.by === (by || null));
    if (at === -1) {
      rows.push({
        id: c.id,
        scope: c.scope,
        run: src,
        by: by || null,
        ...(session ? { session } : {}),
        via: [via],
        // THE AUTHOR'S SENTENCE, PER VIA AND NEVER PER ROW. RFC-095's pressed
        // `d-holds-are-collected-by-the-work` makes `relationship=` the payload the agent is told at
        // hold time — and because `via` is a list, one concept can be named by two documents with
        // two different sentences. A single `relationship` field would have dropped the second
        // author's words on a merge and nobody would have seen it go.
        ...(relationship || weight !== 1 ? { as: [{ via, relationship: relationship || null, ...(weight !== 1 ? { weight } : {}) }] } : {}),
        heldAt: now,
      });
      changed = true;
      collected.push({ id: c.id, scope: c.scope, address: addressOf(c), label: c.label || c.id, via, how, ...(relationship ? { relationship } : {}) });
    } else {
      const v = Array.isArray(rows[at].via) ? rows[at].via : [];
      if (!v.includes(via)) {
        rows[at].via = v.concat(via);
        changed = true;
      }
      if (relationship || weight !== 1) {
        const as = Array.isArray(rows[at].as) ? rows[at].as : [];
        if (!as.some((x) => x && x.via === via)) {
          rows[at].as = as.concat([{ via, relationship: relationship || null, ...(weight !== 1 ? { weight } : {}) }]);
          changed = true;
        }
      }
      // THE ROW, NOT A BARE ADDRESS (RFC-100 §2). This pushed `addressOf(c)` — a string — for as
      // long as the only consumer counted it, and every consumer still only reads `.length`. The
      // ledger cannot live with that: `recordDeliveries` finds a hold by {id, scope, run, by}, so a
      // re-collection reported as a string names no row and `c-a-second-meeting-never-erases-the-first`
      // would have been unprovable at exactly the write path it is about. Same shape as a `collected`
      // entry, so one renderer handles both halves without asking which array it came from.
      already.push({ id: c.id, scope: c.scope, address: addressOf(c), label: c.label || c.id, via, how, ...(relationship ? { relationship } : {}) });
    }
  };

  // ONE PATH FOR A CHUNK, mirroring `take` — the dedupe, the drop-honouring and the via-merge are the
  // same shape, because a passage named by two documents is one pinned passage named twice and two
  // rows for one address would be counted twice on every surface.
  //
  // `relationship` IS MANDATORY ON A CHUNK REF (§2) and the refusal is reported rather than silent:
  // the sentence is what lets the next agent PRUNE a pinned passage, and a passage with no stated
  // reason is a row nobody can judge. It lands in `unresolvedReferences` because that is the channel
  // an author already reads for "fix your foot".
  const takeChunk = (address, via, relationship, weight = 1, home = "") => {
    if (!relationship) {
      unresolvedReferences.push({ via, ref: address, line: 0, why: "a pinned passage needs relationship= — the sentence is what lets the next agent prune it" });
      return;
    }
    if (dropped.some((d) => String(d.chunk || "") === address)) return; // the agent pruned this passage
    const at = rows.findIndex((r) => String(r.chunk || "") === address && r.run === src && r.by === (by || null));
    // A CHUNK OF THE ATTACHED DOCUMENT ITSELF IS MARKED AS JUST-READ (§2's second new row). The agent
    // has this minute read the document the passage is in, so collection owes it the heading and
    // nothing more — recorded on the row rather than decided at render time, because only the
    // collection knows which document the agent was reading when the hold was taken.
    const own = !!home && address.includes(`:${String(home).split("/").pop()}#`);
    if (at === -1) {
      rows.push({
        chunk: address,
        run: src,
        by: by || null,
        ...(session ? { session } : {}),
        via: [via],
        as: [{ via, relationship, ...(weight !== 1 ? { weight } : {}) }],
        ...(own ? { justRead: true } : {}),
        heldAt: now,
      });
      changed = true;
      collected.push({ chunk: address, address, label: address.split("#").pop(), via, how: "passage", relationship });
    } else {
      const v = Array.isArray(rows[at].via) ? rows[at].via : [];
      if (!v.includes(via)) { rows[at].via = v.concat(via); changed = true; }
      const as = Array.isArray(rows[at].as) ? rows[at].as : [];
      if (!as.some((x) => x && x.via === via)) { rows[at].as = as.concat([{ via, relationship, ...(weight !== 1 ? { weight } : {}) }]); changed = true; }
      already.push({ chunk: address, address, label: address.split("#").pop(), via, how: "passage", relationship });
    }
  };

  for (const n of names) {
    if (n.carriesNoDocument) {
      carriesNoDocument.push(n.via);
      continue;
    }
    if (!n.home) {
      unresolved.push({ via: n.via, why: n.why || "nothing resolved" });
      continue;
    }
    const mine = store.filter((r) => r && String(r.home || "") === n.home);
    from.push({ via: n.via, home: n.home, found: mine.length });
    const before = collected.length + already.length;
    for (const c of mine) take(c, n.via, null, "declared");

    // WHAT THE DOCUMENT POINTS AT, which nothing could read until now (G-139). A `<uses ref=>` leaf
    // is an author naming an address explicitly, with a sentence attached — reading it is the
    // opposite of inferring an edge from prose, which is the thing G-133 was filed against and
    // which this deliberately does not do. Resolution goes through `resolveConcept`, never
    // `resolveRef`: the docstring on those two records opposite failures at two call sites from
    // getting exactly this wrong, and a reference is a caller that wants a CONCEPT.
    const decl = await declarationOf(n.abs);
    // A REFUSED STANZA IS NOT READ, AND THAT HAS TO BE TRUE OF ITS LEAVES TOO. Caught by the spec's
    // own output: the refused reading says *nothing in it was read* while the loop below was
    // happily resolving its references and reporting them as dead addresses — the instrument
    // contradicting its own sentence, which is the disease this whole gap is about. The references
    // are still COUNTED on the refusal (that is what the reading names), they are simply not acted
    // on: an author fixes the scope first, and only then do the addresses mean anything.
    for (const r of decl.refused ? [] : decl.references) {
      // ── RFC-100 §2 · A FOOT POINTS AT PASSAGES BESIDE DEFINITIONS ─────────────────────────────
      //
      // His landing, reopening the room: point at the actual DOCTRINE, not only the definition —
      // because the rule broken at 3am is prose, and a `docs=` pointer is only ever dialed by an
      // agent that already knows it needs to. A chunk reference rides the same ledger, gauge and
      // clocks as a concept reference; only its payload ramp differs.
      //
      // BRANCHED BEFORE `resolveConcept`, which is the whole of the bug it avoids: a corpus address
      // handed to the concept resolver answers "that address names no concept" and the leaf lands in
      // `unresolvedReferences` as an author's typo. Correct for a mistyped concept, and exactly wrong
      // for a deliberately pinned passage.
      if (chunkAddress(r.ref)) {
        takeChunk(r.ref, n.via, r.relationship, r.weight, n.home);
        continue;
      }
      const hit = resolveConcept(r.ref, decl.scope);
      if (!hit.found || !hit.concept) {
        // NEVER SKIPPED. A reference that resolves to nothing is a FACT about the document, and the
        // author is the only one who can fix it — silence here is how a typo'd address survives.
        unresolvedReferences.push({ via: n.via, ref: r.ref, line: r.line, why: hit.said || "that address names no concept" });
        continue;
      }
      take(hit.concept, n.via, r.relationship, "referenced", r.weight);
    }

    // AND A DOCUMENT THAT CONTRIBUTED NOTHING SAYS WHICH OF FIVE THINGS IT WAS. The old code
    // answered one boolean for three of these and nothing at all for the rest, so a reader could not
    // tell an indexing failure from a document that declares nothing from one that points somewhere
    // broken. `declared-not-registered` is the only one that means "go index something".
    if (collected.length + already.length === before) {
      const reading = readingOf(decl);
      const why = !decl.readable
        ? decl.why
        : decl.refused
          // AND IT SAYS HOW MUCH WAS BEHIND THE REFUSAL, which is what makes carrying `references`
          // on the refused path load-bearing rather than tidy. Without the count the reading is the
          // same sentence whether the stanza named nothing or named six concepts correctly behind
          // one mistyped word — and an author fixing a scope wants to know a foot is waiting there.
          ? `${decl.refused.why}${
              decl.references.length
                ? ` — ${decl.references.length} reference${decl.references.length === 1 ? " behind it was" : "s behind them were"} not read`
                : ""
            }`
          : decl.declares
            ? `${decl.declares} concept${decl.declares === 1 ? "" : "s"} declared here are not in the store — its corpus needs indexing`
            : decl.references.length
              ? `it points at ${decl.references.length} concept${decl.references.length === 1 ? "" : "s"} that live elsewhere, and none of them resolved`
              : "this document declares no concepts and references none";
      empty.push({ via: n.via, home: n.home, reading, why });
      // THE LEGACY FIELD KEEPS ITS OLD MEANING AND NARROWS TO IT. Its consumer's message says the
      // corpus needs indexing, which is true of exactly one of the five readings.
      if (reading === "declared-not-registered") declaredNotRegistered.push({ via: n.via, home: n.home });
    }
  }
  // THE COLLECTION REPORTS WHAT LANDED, NOT WHAT IT ATTEMPTED — and this was found by falsifying it.
  // With the write disabled, every assertion about the SET went red and the attach reply went on
  // saying "You are now standing on 1 concept this document declares", because `collected` was the
  // list of rows pushed into an in-memory array that was then never persisted. That is the fourth
  // mechanism of the same failure this arc keeps measuring: a caller that discards the answer and
  // reports success. So the rows are READ BACK and `collected` is filtered to what is genuinely
  // standing; a write that did not land now costs the claim rather than the record.
  let standing = rows;
  if (changed) {
    writeHolds(rows);
    standing = readHolds();
  }
  const isStanding = (c) => standing.some((r) => r.id === c.id && r.scope === c.scope && r.run === src && r.by === (by || null));
  const landed = collected.filter(isStanding);
  const lost = collected.filter((c) => !isStanding(c)).map((c) => c.address);
  return {
    ok: true,
    run: src,
    // WHO THE HOLDS WERE WRITTEN AS (RFC-100 §2). The ledger finds a row by {id, scope, run, by}, so
    // a recorder that guessed `by` from anything other than the value the write used would match
    // nothing and report `recorded: 0` — a silent drop in the one mechanism built to stop them. The
    // attach door cannot derive it: the collection is called inside `attach` with the run file's own
    // session, which is not the shape `runToActOn` hands its caller. So the door that knows says so.
    by: by || null,
    collected: landed,
    ...(lost.length ? { notStanding: lost } : {}),
    already,
    from,
    // EACH OF THESE IS A FACT AND NONE OF THEM IS AN ERROR. A run may legitimately stand on nothing;
    // what it may not do is stand on nothing while reading as though it collected.
    ...(unresolved.length ? { unresolved } : {}),
    ...(carriesNoDocument.length ? { carriesNoDocument } : {}),
    ...(declaredNotRegistered.length ? { declaredNotRegistered } : {}),
    ...(unresolvedReferences.length ? { unresolvedReferences } : {}),
    ...(empty.length ? { empty } : {}),
    ...(dropped.length ? { honouredDrops: dropped.length } : {}),
  };
}

// ── the converging reading ─────────────────────────────────────────────────────────────────────
//
// Two concepts whose BODIES sit near each other in the space. The threshold is the note store's
// near-duplicate threshold, because it is the same judgement about the same model.
//
// ALIAS VECTORS ARE EXCLUDED, which is the whole point of them being a separate kind: an alias is a
// way IN, never a thing the geometry compares. An alias written to sit on top of another concept's
// body would otherwise read as a convergence between two concepts when it is one concept and a name.
const CONVERGING = 0.8;

function converging({ scope, scopes, min = CONVERGING, kind = "concept" } = {}) {
  if (scope !== undefined && !isScope(scope)) return { ok: false, why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(scope)}` };
  if (scopes !== undefined && (!Array.isArray(scopes) || !scopes.every(isScope))) return { ok: false, why: `scopes must be a list of real scopes — got ${JSON.stringify(scopes)}` };
  if (kind !== "concept" && kind !== "memory") return { ok: false, why: `kind must be "concept" or "memory" — got ${JSON.stringify(kind)}` };

  // RFC-099 SLICE 6 — ONE COMPARISON ENGINE, TWO READINGS, and `kind` is the whole of the difference.
  // This filter was hard-coded to "concept" and that was correct for every caller it had: the findings
  // pass is a VOCABULARY read, and a memory arriving in it would be a duplicate suspect for existing.
  // §3.6 inverts over the remembered half rather than extending that one — two memories of one fact
  // saved at different times are BOTH TRUE and their closeness is evidence — so the reading is a
  // second call rather than a widened first, and the parameter defaults to the old value so no
  // existing caller changes behaviour by one bit.
  //
  // AND IT IS A PARAMETER RATHER THAN A SECOND FUNCTION because the geometry is identical: pair every
  // row against every other and keep what clears the floor. What differs is the FLOOR and what the
  // closeness MEANS, and neither of those belongs in the comparison.
  const where = { kind };
  if (scopes) where.scope = scopes;
  else if (scope) where.scope = scope;

  const rows = vectors.raw(COLLECTION(), where).filter((r) => Array.isArray(r.vec) || ArrayBuffer.isView(r.vec));
  const pairs = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const score = vectors.similarity(rows[i].vec, rows[j].vec);
      if (score >= min)
        pairs.push({
          score,
          a: { id: rows[i].meta.concept, scope: rows[i].meta.scope, label: rows[i].meta.label || rows[i].meta.concept },
          b: { id: rows[j].meta.concept, scope: rows[j].meta.scope, label: rows[j].meta.label || rows[j].meta.concept },
          crossScope: rows[i].meta.scope !== rows[j].meta.scope,
        });
    }
  pairs.sort((x, y) => y.score - x.score);
  // `kind` is REPORTED, not only accepted. A reading that says "20 bodies compared" without saying
  // WHICH HALF it compared is the shape `findings` already warns about one file over — an empty
  // concept pass and an empty memory pass are different facts and only one of them is a clean store.
  return { ok: true, kind, compared: rows.length, threshold: min, scope: scope || null, scopes: scopes || null, count: pairs.length, pairs };
}

// ---------------------------------------------------------------------------------------------
// THE STANZA READER AND THE SOURCE-SCOPED WRITE (RFC-093)
//
// `stanzaOf` turns a document's own markup into concept records; `replaceFrom` puts a source's
// whole set into the store in one motion. Together they are what makes INDEXING BE REGISTERING:
// the stanza is to the concept store what the leaf is to the documents registry, and there is no
// second verb an author could forget to call.
// ---------------------------------------------------------------------------------------------

const WHY = /^\*\*Why:\*\*\s*/m;

// A CHILD BLOCK'S OWN SOURCE IS NOT PROSE, and leaving it in was a retrieval defect rather than an
// untidiness. `c.src` carries the concept's whole inner text, child directives included — so a
// relation-carrying concept stored `::relation{verb=… relationship="…"}` appended to its `why`, and
// `why` is EMBEDDED (`bodyText` joins body and why). Measured 2026-12-24: 31 of 31 relation-carrying
// concepts in the live store carried it, 0 of the others, and it inflated exactly the pairs a
// duplicate-finder cares about — two concepts carrying the same `relationship` sentence had that
// sentence counted twice toward their similarity. The edges are already parsed into structure
// directly below, so this removes a second copy and never a fact.
const DIRECTIVE = /^::[A-Za-z][\w-]*\{[\s\S]*?\}\s*$/gm;
const proseOnly = (t) => String(t == null ? "" : t).replace(DIRECTIVE, "").replace(/\n{3,}/g, "\n\n").trim();

/** `a|b|c` → ["a","b","c"]; absent → []. The one list shape every stanza attribute uses. */
const listAttr = (v) =>
  String(v == null ? "" : v)
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Read a document's stanza into concept records.
 *
 * A stanza is an `ontology` container declaring the SCOPE once, holding `concept` containers, each
 * holding `relation` and `uses` leaves. No ontology block means the document has no stanza — which
 * is not an error and never a refusal (`c-no-document-is-refused-for-lacking-a-stanza`); it returns
 * an empty list and the caller cuts by headings exactly as before.
 *
 * Nesting is resolved by LINE RANGE rather than by walking a tree, because `parse()` returns a flat
 * list with each block's own `line` and `end`. A relation belongs to the concept whose range
 * contains it.
 */
async function stanzaOf(text, { home = null } = {}) {
  const parse = require("../markdown/parse.cjs");
  let blocks = [];
  try {
    blocks = (await parse.parse(String(text == null ? "" : text))) || [];
  } catch {
    return { scope: null, concepts: [], references: [], refused: null }; // an unparseable document is the cutter's problem, not the store's
  }
  const ontology = blocks.find((b) => b.name === "ontology");
  // NO STANZA AT ALL IS ITS OWN FACT, and `references: []` here is not padding — a reader asking
  // WHY a collection was empty has to tell *this document declares nothing* apart from *it points
  // somewhere that did not resolve*, and both arrive as an empty concepts list (G-139).
  if (!ontology) return { scope: null, concepts: [], references: [], refused: null };

  // THE STANZA'S OWN REFERENCES — the `<uses>` leaves INSIDE `<ontology>` and OUTSIDE every
  // `<concept>` container. Nothing could see these before (G-139): the loop below collects `uses`
  // only `inRange(b, c)` for some concept `c`, so a foot that coins nothing and references
  // everything — the shape `gap-authoring` prescribes, and the shape of every gap foot in this repo
  // — produced zero records and the collection's `home` join had nothing to match.
  //
  // RFC-095's pressed `d-holds-are-collected-by-the-work` names these as THE mechanism and
  // `relationship=` as the payload the agent is told at hold time, so the sentence rides each one.
  const conceptBlocks = blocks.filter((b) => b.name === "concept");
  const referencesOf = () =>
    blocks
      .filter(
        (b) =>
          b.name === "uses" &&
          b.line > ontology.line &&
          b.end <= ontology.end &&
          !conceptBlocks.some((c) => b.line > c.line && b.end <= c.end)
      )
      .map((b) => ({
        ref: String((b.attrs && b.attrs.ref) || "").trim(),
        relationship: (b.attrs && b.attrs.relationship) || null,
        // RFC-100 §3 — WEIGHT IS AUTHORED HERE AND NOWHERE ELSE: a decision about the WORK, made
        // where the plan is made, and deliberately not dialable per concept at run time. Default 1,
        // clamped to a sane band because the foot is hand-written markdown and a weight of 500 would
        // park a row permanently at the re-absorb bar. It multiplies the READING, never the
        // exponent — λ is the shape and stays the dial's; see staleness.cjs.
        weight: (() => {
          const w = Number((b.attrs && b.attrs.weight) || 1);
          return Number.isFinite(w) && w > 0 ? Math.min(10, Math.max(0.1, w)) : 1;
        })(),
        line: b.line,
      }))
      .filter((r) => r.ref);

  // G-123 — TWO FACTS LEFT BY ONE RETURN, AND THE SECOND ONE WAS DESTRUCTIVE. This was
  // `if (!ontology || !isScope(…))`, so *no stanza at all* and *a stanza whose scope the ladder
  // does not accept* answered identically — and `docs.cjs` reads a null scope as a DE-STANZA, so a
  // document edited from a working `project:x` to anything unaccepted had its registrations
  // retired with no signal to anybody. An author saw the save succeed, the registry row appear and
  // the indexer report `concepts: 0`.
  //
  // `scope` STAYS NULL ON A REFUSAL and the new fact rides beside it. Every existing caller guards
  // on `stanza.scope` and a refused document must keep failing those guards — the point is to ADD a
  // fact, not to make a refusal look registered to code that has not been taught about `refused`.
  //
  // THE SENTENCE IS NOT NEWLY WORDED. `validate()` and `enumerate()` above both answer "scope must
  // be system, project:<code> or agent:<slot> — got …", which names the problem AND what would be
  // accepted. A third caller inventing a third wording is how one rule becomes three dialects.
  const declared = String((ontology.attrs && ontology.attrs.scope) !== undefined ? ontology.attrs.scope : "");
  // AND THE REFUSAL CARRIES ITS REFERENCES, which is not symmetry for its own sake. This return
  // fires BEFORE any leaf is walked, so a references-only foot with a mistyped scope came back with
  // zero references and read as *declares nothing* — a silent miss wearing the same face as a
  // correct empty. That is precisely the two-facts-left-by-one-return failure the G-123 comment
  // above calls destructive, and it was about to be rebuilt inside the fix for G-139. Found by the
  // blind pass on this gap's claim kinds, not by me.
  if (!isScope(declared))
    return {
      scope: null,
      concepts: [],
      references: referencesOf(),
      refused: {
        scope: declared,
        why: `scope must be system, project:<code> or agent:<slot> — got ${JSON.stringify(declared)}`,
      },
    };
  const scope = declared;

  const inRange = (b, c) => b.line > c.line && b.end <= c.end;
  const out = [];
  for (const c of conceptBlocks) {
    const id = String((c.attrs && c.attrs.id) || "").trim();
    if (!isId(id)) continue; // a concept with no usable id is not a record; the checker reports the document
    const body = String(c.src || "");
    const m = WHY.exec(body);
    out.push({
      id,
      scope,
      label: c.label || id,
      body: proseOnly(m ? body.slice(0, m.index) : body),
      why: m ? proseOnly(body.slice(m.index).replace(WHY, "")) || null : null,
      docs: listAttr(c.attrs && c.attrs.docs),
      from: listAttr(c.attrs && c.attrs.from),
      aliases: listAttr(c.attrs && c.attrs.aliases),
      relations: blocks
        .filter((b) => b.name === "relation" && inRange(b, c))
        .map((b) => ({
          verb: String((b.attrs && b.attrs.verb) || "").trim(),
          to: String((b.attrs && b.attrs.to) || "").trim(),
          relationship: (b.attrs && b.attrs.relationship) || null,
          why: (b.attrs && b.attrs.why) || null,
        })),
      uses: blocks
        .filter((b) => b.name === "uses" && inRange(b, c))
        .map((b) => ({
          ref: String((b.attrs && b.attrs.ref) || "").trim(),
          relationship: (b.attrs && b.attrs.relationship) || null,
        })),
      ...(home ? { home } : {}),
      at: Date.now(),
      line: c.line,
    });
  }
  return { scope, concepts: out, references: referencesOf(), refused: null };
}

/**
 * Replace everything one SOURCE declared — wholesale, never merged.
 *
 * This mirrors `vectors.replaceWhere(collection, { source }, docs)` on purpose, and the
 * wholesale-not-merge part is the whole point: a concept DROPPED from a stanza has to leave the
 * store, or it survives as an orphan wearing a concept's authority. The measured failure behind
 * that rule is a hand-deleted note's vector entry outranking the fresh chapter 0.84 to 0.77 — a
 * merging write satisfies "a retired document stops answering" while failing "a dropped concept
 * stops answering", which is why RFC-093 keeps those as two claims.
 *
 * Returns `{ ok, source, wrote, removed, indexed }`. The registry write comes FIRST and the derived
 * vectors after, the same order `save` uses: a failure in the derived half must never cost the
 * record.
 */
async function replaceFrom(source, incoming = [], stanza = null) {
  const home = String(source == null ? "" : source);
  if (!home) return { ok: false, why: "replaceFrom needs a source" };
  // ── RFC-100 §6 · THE DOCUMENT'S OWN NODE RIDES THE SAME MOTION ───────────────────────────────
  //
  // Minting here and not at the caller, for the reason the sweep below is here: this is the one
  // place a stanza's registration lands, so it is the one place that can be true without anybody
  // remembering. `stanza` is OPTIONAL and a caller that passes none mints nothing — the retire arms
  // (`replaceFrom(source, [])`) pass none and therefore RETIRE, which is the correct reading of a
  // source that no longer registers anything.
  //
  // KEPT IN ITS OWN FILE, which is also why this is two writes rather than one. The crash window
  // that argument normally loses to does not exist here: an instance is derived from the document
  // and re-minted by the next index, so the worst state a crash leaves is a node whose edges are one
  // pass old — never a record outliving its subject, which is what the memory sweep below guards.
  const instances = (() => { try { return require("./instances.cjs"); } catch { return null; } })();
  const now = Date.now();
  const rows = readForWrite();
  const keep = rows.filter((r) => String(r.home || "") !== home);
  const removed = rows.length - keep.length;
  const wrote = [];
  const recs = [];
  for (const c of incoming || []) {
    if (!isId(c.id) || !isScope(c.scope)) continue;
    // NORMALIZED, exactly as `save` writes — one record shape in the file or none. Hand-building a
    // row here would have put stanza-shaped records (carrying `line`, missing `home`'s null default)
    // beside save's, and the two would read the same until something walked them.
    const rec = normalize({ ...c, home }, now);
    // STORE-SIDE STATE SURVIVES THE AUTHORED REPLACE (RFC-092) — AND "THE STORE'S HALF" WAS THREE
    // THINGS, ONLY TWO OF WHICH HAVE AN AUTHOR. That analogy is what G-133 falsified, and the
    // distinction is the whole of the fix:
    //
    //   - an ALIAS is EARNED — a human pressed a merge and the name moved onto the survivor.
    //   - an OBSERVATION is WRITTEN — an agent filed a note under this concept.
    //   - a `mentions` EDGE WAS GUESSED — by a scan RFC-099 §2 deleted by press, from ordinary
    //     English in a body, by nobody. `mention()` survives with one caller and it is a test.
    //
    // So the observations union STAYS and the relation carry-forward GOES. Relations are now
    // wholesale-authored: a concept ends a re-index carrying exactly what its stanza RESTATES.
    //
    // THE KEY IS AUTHORSHIP, EXPRESSED AS *RESTATED BY THE STANZA NOW BEING INDEXED* — NEVER THE
    // VERB. Keying on `verb === "mentions"` is the obvious implementation and it is wrong: it
    // deletes an author's own stated `mentions` edge, which is a real shape somebody writes. An
    // author who states one keeps it on every pass, forever, because their stanza restates it —
    // and that is also what leaves RFC-093's `c-an-orphaned-edge-survives-and-is-reported`
    // untouched, since an authored edge whose TARGET's home retired is still restated here.
    const prior = rows.find((r) => r && r.id === rec.id && r.scope === rec.scope);
    if (prior)
      rec.observations = list(prior.observations).concat(rec.observations.filter((o) => !list(prior.observations).includes(o)));
    keep.push(rec);
    recs.push(rec);
    wrote.push(`${rec.scope}:${rec.id}`);
  }
  // RFC-099 §2.5 — THE SWEEP RUNS HERE, where concepts genuinely leave the store, and it runs BEFORE
  // the write so one `write` lands the removal and its consequence together. A second write would be
  // a window in which the memories outlive their subjects, which is the state the sweep exists to
  // prevent — and it is on disk, so a crash between the two is not hypothetical.
  //
  // `live` is computed here rather than inside the try below, where it used to live, because the
  // record half now needs it too: a concept this source no longer declares is exactly what left.
  if (instances) {
    try {
      if (stanza && stanza.scope) {
        // TYPED BY THE SELF-CONCEPT ITS FOOT OPENS WITH — the stanza's first `<concept>`, in document
        // order, which is what the grammar means by a self-concept. `of: null` where there is none is
        // the honest answer for a foot of pure `<uses>` leaves: that is the commonest gap shape in
        // this repo, and refusing to mint for it would leave exactly the documents whose EDGES matter
        // most unwalkable, which is the thing §6 exists to fix.
        const self = (incoming || []).find((c) => c && isId(c.id) && isScope(c.scope)) || null;
        instances.mint({
          home,
          scope: stanza.scope,
          of: self ? addressOf({ id: self.id, scope: self.scope }) : null,
          uses: stanza.references || [],
        });
      } else {
        instances.retire(home);
      }
    } catch { /* the concepts are the product; the node is derived and the next index re-mints it */ }
  }
  const live = new Set(wrote);
  const gone = rows.filter((r) => r && String(r.home || "") === home && !live.has(`${r.scope}:${r.id}`));
  const swept = collect({ gone, rows: keep });
  write(swept.rows);

  // The derived half, after the record. Vectors for concepts this source no longer declares are
  // dropped by id, and every current one is re-indexed — the registry is truth and the space is
  // derived, so a rebuild losing nothing is the property being preserved here.
  const indexed = { ok: true, why: null };
  try {
    for (const r of gone) await vectors.replaceWhere(COLLECTION(), { concept: r.id, scope: r.scope }, []);
    // A COLLECTED MEMORY LEAVES THE SPACE TOO. Without this its body keeps answering questions after
    // its subject is gone — the registry is truth and the space is derived, so a derived row that
    // outlives its record is a search hit pointing at nothing.
    for (const m of swept.collected) await vectors.replaceWhere(COLLECTION(), { concept: m.id, scope: m.scope }, []);
    for (const rec of recs) await indexOne(rec);
  } catch (e) {
    indexed.ok = false;
    indexed.why = e && e.message ? e.message : String(e);
  }
  // AND THE REMOVAL TELLS. Whoever retired the concept learns how many memories went in the SAME
  // answer rather than finding a smaller number later — the count and the addresses both, because a
  // number alone cannot be checked by the person reading it.
  return {
    ok: true,
    source: home,
    wrote: wrote.sort(),
    removed,
    retired: gone.map((r) => addressOf(r)).sort(),
    memoriesCollected: swept.count,
    collected: swept.collected.map((m) => addressOf(m)).sort(),
    indexed,
  };
}

/**
 * RFC-092 — file an observation under a concept: append the note id to the concept's
 * observations[] (once), without touching the authored half and without re-embedding anything
 * (docsFor excludes observations by design, so the vectors cannot move).
 */
function observe({ id, scope, noteId } = {}) {
  if (!isId(id) || !isScope(scope) || !noteId) return { ok: false, why: "observe needs {id, scope, noteId}" };
  const rows = readForWrite();
  const i = rows.findIndex((r) => r && r.id === id && r.scope === scope);
  if (i < 0) return { ok: false, why: `no concept ${scope}:${id}` };
  const have = list(rows[i].observations);
  if (!have.includes(String(noteId))) {
    rows[i].observations = have.concat(String(noteId));
    write(rows);
  }
  return { ok: true, count: list(rows[i].observations).length };
}

/**
 * RFC-092 — the inferred edge: a saved body named another concept, so the saved-under concept
 * gains a `mentions` relation to it. Stored once on the source like every relation; `<uses>` stays
 * the authored form and this is the inferred one — no second parameter anywhere.
 */
function mention({ id, scope, to } = {}) {
  if (!isId(id) || !isScope(scope) || !to) return { ok: false, why: "mention needs {id, scope, to}" };
  const rows = readForWrite();
  const i = rows.findIndex((r) => r && r.id === id && r.scope === scope);
  if (i < 0) return { ok: false, why: `no concept ${scope}:${id}` };
  const rel = { verb: "mentions", to: String(to), relationship: "named in an observation filed here", why: null };
  const rels = Array.isArray(rows[i].relations) ? rows[i].relations : [];
  if (!rels.some((r) => r && r.verb === "mentions" && r.to === rel.to)) {
    rows[i].relations = rels.concat(rel);
    write(rows);
  }
  return { ok: true };
}

module.exports = {
  ROOT,
  stanzaOf,
  replaceFrom,
  observe,
  mention,
  FILE,
  read,
  readRaw,
  readForWrite,
  write,
  save,
  lookup,
  enumerate,
  relations,
  memoriesUnder,
  HOME_EDGE,
  merge,
  resolveRef,
  resolveConcept,
  addressOf,
  COLLECTION,
  ask,
  indexOne,
  reindex,
  ladderFor,
  logDial,
  recordDial,
  dials,
  // RFC-099 slice 5 — the fork: the reading, the verdict record, and the demand it rests on
  candidates,
  fork,
  forks,
  verdictOn,
  demandOn,
  logFork,
  VERDICTS,
  converging,
  hold,
  holdChunk, // RFC-100 §2's hand door — his landing 2026-12-26: agents pin PASSAGES to a run, not only concepts
  dropChunk,
  chunkAddress, // the one shared test for "is this ref a passage" — the doors must never disagree with the collection
  crossings, // THE FIRE (his design 2026-12-26) — the pure arithmetic: which rows cross Δ at this position
  fireScan, // the measurement's scan: latch crossings, hand back what fired for the emit
  firedPending, // the latched rows waiting on the turn-end carrier
  consumeFired, // the carrier's one write: positioned fire delivery + latch consumed, atomically
  collectFor,
  readingsFor,
  readDrops,
  drop,
  heldSets,
  MOMENTS,
  recordDeliveries, // RFC-100 §1 — the delivery ledger's writer; the composers call it, this module never composes
  releaseRun,
  orphanedHolds, // G-158 — the pure detector; the gate aims it at scratch worlds and the real files
  releaseOrphans, // G-158 — the one-time sweep, a named verb and never a module-load side effect
  HOLDS,
  HOLD_NEEDS_A_RUN,
  isSourcedRun,
  USAGE,
  CONVERGING,
  HOW,
  isScope,
  isId,
  MEMORY_CAP,
  REFUSALS,
  logRefusal,
  refusals,
  memoryEdgesOn,
  edgeLaw,
  capLaw,
  memoryLaws,
  collect,
  retire,
  expiring,      // RFC-101 — the clock's pure decider: who has gone silent, and whether it may run at all
  sweepExpired,  // RFC-101 — the clock's one write, cascading through collect for one hop
  logSweep,      // RFC-101 §3.4 — the sweep's own record, refusals included
  sweeps,        // RFC-101 §3.4 — read it back; what the arrival's delivery will compose from (G-160)
  SWEEPS,
  DAY_MS,
};
