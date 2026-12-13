// RFC-073 §1.1 — THE REGISTRY: an arc, an RFC or a report is an IDENTITY and a POINTER, and the
// document is its body. `~/.autobot/documents.json` holds `{ id, kind, path, project, at }` per
// document and NOTHING ELSE — no title, no count, no copy of any prose. The moment it holds
// something the document also holds there are two answers and a sync problem; this file enforces
// that with a whitelist rather than a convention.
//
// It is a LOOKUP, never an authority. Delete the file and nothing is lost — `rebuild()` walks every
// registered project and re-registers from the leaves themselves. Same split hooks already use:
// `hooks/<name>.md` is the definition, `hooks-fired.json` beside it is derived state you can throw
// away.
//
// THAT SENTENCE USED TO END "it rebuilds on the next parse of any registered document", AND IT WAS
// FALSE. Registration happens when a document is SAVED, so a lost row stayed lost until somebody
// happened to edit that exact file. 114 of them sat missing for a week — every arc in the system
// among them — while all their documents lay intact on disk. A promise a file makes about its own
// disposability has to be a function somebody can call, not a hope about the write path.
//
// READ UNCACHED, EVERY TIME — the rule `hooks.cjs` gives for its own directory: premature caching is
// how an edited file stops taking effect and nobody can work out why. The file is small.
//
// FOLDERS DO NOT EXIST HERE. A document is an RFC because it says `::rfc{id=…}` at the top, wherever
// it lives. The path is a pointer the registry keeps so the body can be found; it is never the
// reason the document is a kind.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { parse } = require("./parse.cjs");
const tagGrammar = require("./tagGrammar.cjs");
// One split, not two: `members` here and an audience in fires.cjs must agree about what "a|b" means.
const { splitList } = require("./fires.cjs");
const { registrationsOf, refusalsOf, deriveState, deriveArc, arcOfAddress, specsOf } = require("./blocks.cjs");

const FILE = () => process.env.AUTOBOT_DOCUMENTS || path.join(os.homedir(), ".autobot", "documents.json");
const PROJECTS = () => process.env.AUTOBOT_PROJECTS || path.join(os.homedir(), ".autobot", "projects.json");

// The only fields a row may carry. `arc` is the one relation (an RFC's `arc=`), and it is an id, not
// content. Anything else handed to `upsert` is dropped on the floor, loudly, in the returned row.
// WHO IS ON IT IS IDENTITY, SO IT LIVES ON THE ROW. "Which arcs am I on" could only be asked one
// project at a time, by an agent that already knew which projects to ask — the knowledge the
// question was supposed to supply. Membership was readable only by opening every document, and an
// arc is routinely stored in a project the agent working it does not live in. `members` is the
// document's `::members{who=}`; `owners` is the distinct set of `owner=` on an arc's objectives,
// because being handed one objective is the commonest way to be on an arc without being listed on
// it. Both are ids, like `arc` — never content.
// `by` is a gap's FILER — the sender of the message (G-46). It is identity like `arc`/`owners`, not
// content: an id, carried so "which gaps did <project> file" and "which arrived with no sender" are
// reads rather than a walk of every document. Carried only for kinds whose REGISTRATION `carry`s it.
const FIELDS = ["id", "kind", "path", "project", "arc", "members", "owners", "at", "by"];

// AN UNREADABLE REGISTRY IS NOT AN EMPTY ONE, AND CONFLATING THEM COST 114 ROWS.
//
// Measured 2026-12-13, reproduced in five lines: `read()` answered `[]` for every failure, and
// every mutator here is read-modify-write. So ONE unparseable moment — a torn write, a kill
// mid-save — turned the next ordinary registration into a registry holding exactly that one row.
// Every arc in the system went with it, his ARC-001 among them, and nothing anywhere said a word:
// an empty answer and a wiped store are the same shape. 53 RFCs, 25 gaps, 16 reports, 4 arcs, all
// with their files sitting intact on disk, invisible for a week.
//
// It is self-amplifying, which is why `write` is fixed in the same breath: a non-atomic write is
// what CREATES the unparseable file that read-as-empty then finishes off.
//
// So there are two answers now, and the caller's intent picks one. A reader may treat a broken
// store as empty — a list that comes back short is a bad answer, not a destroyed one. A WRITER may
// never: `readForWrite()` throws, and a mutation that cannot first read what it is merging into
// refuses instead of replacing the world with its own single row.
const MISREAD = "the registry file exists but could not be read as rows — refusing to write over it";

function readRaw() {
  let text;
  try {
    text = fs.readFileSync(FILE(), "utf8");
  } catch (e) {
    // GENUINELY ABSENT IS GENUINELY EMPTY — a first run has no file and that is not a fault.
    if (e && e.code === "ENOENT") return { ok: true, rows: [] };
    return { ok: false, why: `${MISREAD} (${(e && e.code) || "unreadable"})` };
  }
  if (!text.trim()) return { ok: true, rows: [] }; // an empty file is an empty registry, honestly
  try {
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) return { ok: false, why: `${MISREAD} (not an array)` };
    return { ok: true, rows };
  } catch {
    return { ok: false, why: `${MISREAD} (unparseable JSON)` };
  }
}

/** Every row, for READING. A broken store answers empty — a short list beats a thrown surface. */
function read() {
  const r = readRaw();
  if (r.ok) return r.rows;
  console.warn(`[registry] ${r.why} — reads answer empty; writes are refused until it is repaired`);
  return [];
}

/** Every row, for MUTATING. Throws rather than let a write proceed on an assumed-empty registry. */
function readForWrite() {
  const r = readRaw();
  if (!r.ok) {
    // Keep what we could not parse. A store this file cannot read is still the only copy of those
    // rows, and overwriting it is how the loss became permanent the first time.
    try {
      const broken = `${FILE()}.unreadable-${Date.now()}`;
      if (fs.existsSync(FILE()) && !fs.existsSync(broken)) fs.copyFileSync(FILE(), broken);
    } catch {}
    throw new Error(r.why);
  }
  return r.rows;
}

// WRITE THROUGH A TEMP AND RENAME. `writeFileSync` straight at the real path means a crash, a kill,
// or a full disk leaves it half-written — and a half-written registry is exactly the input that
// read-as-empty destroys. Rename is atomic within a filesystem, so the real path only ever holds a
// whole document: the previous one, or the next one.
function write(rows) {
  const file = FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(rows, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

function readProjects() {
  try {
    return JSON.parse(fs.readFileSync(PROJECTS(), "utf8")) || {};
  } catch {
    return {};
  }
}

/**
 * WHICH PROJECT A FILE BELONGS TO — the longest project root that contains it. Longest, because a
 * project can live inside another's folder (a lane worktree under `~/Systemly/lanes/<project>/…`)
 * and the shorter prefix would claim everything beneath it. Returns `{ project, rel }` with `rel`
 * relative to that root, or `{ project: "", rel: abs }` when no project contains the file — which is
 * still registered, because a document outside every project is a document, not an error.
 */
function locate(absPath) {
  const abs = path.resolve(absPath);
  let best = { project: "", root: "" };
  for (const [code, dir] of Object.entries(readProjects())) {
    const root = path.resolve(String(dir || ""));
    if (!root) continue;
    const inside = abs === root || abs.startsWith(root + path.sep);
    if (inside && root.length > best.root.length) best = { project: code, root };
  }
  return best.root ? { project: best.project, rel: path.relative(best.root, abs) } : { project: "", rel: abs };
}

/**
 * Is the incumbent row still a LIVE document that declares this id — as opposed to a stale row left
 * by a file that moved or had its leaf lifted? This is the one question `upsert` could not ask
 * before (G-59), and it is what separates a MOVE from a COLLISION: a renamed file's old path is
 * gone, a real collision has both files on disk still declaring the id. A file that exists but
 * cannot be read is treated as live — reporting a collision that might be real beats evicting a
 * document that is.
 */
// THE INCUMBENT IS READ IN BOTH SPELLINGS, AND READING ONE KILLED THE G-59 GUARD ENTIRELY.
//
// This answers "does a live document still claim this id" — and on `false` the caller treats the
// incumbent as stale and OVERWRITES its row. So a false negative here does not weaken the guard,
// it inverts it: the collision refusal never fires and a live document's registration is silently
// evicted by an unrelated repo's document.
//
// It tested `::\w+\{…id=…` — colon only. Tags became canonical on 2026-12-12 and the watcher
// settles every saved document into them, so from that day this returned false for essentially
// every incumbent. Measured 2026-12-13: autobot's G-78 was filed and evicted systemview-test's
// G-78, whose file was intact on disk carrying `<gap id="G-78" …/>`. Gap ids are PER-REPO by
// convention — buAPI, autobot and systemview-test all number from G-1 — so cross-repo collisions
// are not an edge case, they are guaranteed, and the one guard against them was dead.
//
// Two changes: translate first, and find the id with the quote-aware walker rather than `[^}]*`,
// which cannot cross a `}` inside a quoted attribute (the same defect that hid a braced claim).
function incumbentStillLive(incAbs, id) {
  if (!incAbs || !fs.existsSync(incAbs)) return false; // moved / deleted → stale → not a collision
  const raw = readFile(incAbs);
  if (raw == null) return true; // exists but unreadable → do not silently evict; report it
  const text = tagGrammar.tagsToFences(String(raw));
  const esc = String(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A registration leaf is a line of its own, so this walks LINES and asks each one for its bag —
  // no character class, so a quoted brace anywhere in the document cannot hide the leaf.
  const wanted = new RegExp("\\bid=(\"?)" + esc + "\\1(?=[\\s}])");
  return text.split("\n").some((line) => /^\s*:{2,}(arc|rfc|report|gap)\b/.test(line) && wanted.test(line));
}

/**
 * Add or update one row. THE ID IS THE IDENTITY: a document that moved updates its row's `path`; it
 * is never a second row. ONE id has ONE holder, and that does not change — the number is what
 * everything attaches to, so it cannot be allowed to split.
 *
 * But two DIFFERENT live documents claiming one id is a COLLISION, and the old code resolved it by
 * silent last-write-wins — whichever was parsed last took the key and the other's registration
 * vanished with no warning, no flag, no row (G-59). Having one holder is right; picking it by parse
 * order and telling nobody is the defect. So a collision is now REFUSED and REPORTED: the incumbent
 * keeps its registration, the newcomer is turned away with `collision` naming BOTH sides, and
 * nothing is evicted and nothing is silently blessed. The contest stays visible until a human or an
 * agent renumbers one side onto a free id. A genuine MOVE (the incumbent's file is gone or no longer
 * declares the id) still updates the path in place, exactly as before.
 *
 * Returns the row as written, with `dropped` naming any field that was refused; or
 * `{ ok: false, collision: { id, held, taker } }` when a live document already holds the id.
 */
function upsert(row = {}) {
  const dropped = Object.keys(row).filter((k) => !FIELDS.includes(k));
  const clean = {};
  // `undefined` means "not saying"; explicit `null` means "this is GONE". The distinction exists
  // because a merge cannot otherwise express a removal: a field absent from the new registration
  // was kept by the spread below, so an attribute DELETED from a document never left its row.
  // Detaching a plan from an objective was therefore invisible — the file lost its `arc=`, the row
  // kept it, and the arc went on counting that objective as planned forever. The row has to be
  // able to say a relation ended, and only the parse knows that it did.
  const gone = [];
  for (const k of FIELDS) {
    if (row[k] === null) gone.push(k);
    else if (row[k] != null && row[k] !== "") clean[k] = row[k];
  }
  if (!clean.id || !clean.kind || !clean.path) {
    return { ok: false, error: "a registration needs an id, a kind and a path", dropped };
  }
  clean.at = Date.now();
  const rows = readForWrite();
  const i = rows.findIndex((r) => r.id === clean.id);
  if (i >= 0) {
    const inc = rows[i];
    const incAbs = absPathOf(inc);
    const newAbs = absPathOf(clean);
    const samePlace = incAbs && newAbs && path.resolve(incAbs) === path.resolve(newAbs);
    // A DIFFERENT, STILL-LIVE document already holds this id → collision. Refuse, report both
    // sides, evict nothing (G-59). A move/stale incumbent falls through and updates in place.
    if (!samePlace && incumbentStillLive(incAbs, clean.id)) {
      return {
        ok: false,
        collision: {
          id: clean.id,
          held: { project: inc.project || "", path: inc.path || "" },
          taker: { project: clean.project || "", path: clean.path || "" },
        },
        dropped,
      };
    }
    rows[i] = { ...rows[i], ...clean };
    gone.forEach((k) => delete rows[i][k]);
  } else rows.push(clean);
  write(rows);
  return { ok: true, row: i >= 0 ? rows[i] : clean, updated: i >= 0, dropped };
}

/**
 * EVERY ROW THIS FILE OWNS — a document may carry several leaves, so a path is not one row.
 * `byPath` answers the first; teardown needs all of them.
 */
function rowsAtPath(absPath) {
  const { project, rel } = locate(absPath);
  const abs = path.resolve(absPath);
  return read().filter((r) => (r.project === project && r.path === rel) || r.path === abs);
}

/**
 * A FILE THAT IS GONE IS NOT REGISTERED — reap its rows, and say what was reaped.
 *
 * This is the one file event the registry had no answer for. A leaf TORN DOWN was handled (the
 * parse finds no registration and the row is dropped), and a leaf CHANGED was handled, but a
 * document DELETED hit `cannot read` and returned a refusal — which left its rows standing with
 * their lifecycles still running. Measured 2026-10-30: four report rows outlived their files,
 * silently dropped by every reader at read time rather than removed, so nothing retired them and
 * nothing could. A row is a claim that a document exists; when it does not, the claim goes.
 */
function reapMissing(absPath) {
  const rows = rowsAtPath(absPath);
  if (!rows.length) return { ok: true, registered: false, reaped: [] };
  rows.forEach((r) => remove(r.id));
  return { ok: true, registered: false, reaped: rows.map((r) => r.id) };
}

/**
 * THE SAME RULE OVER THE WHOLE REGISTRY — every row whose document is gone, in one write.
 *
 * `reapMissing` above only ever fires on a path somebody told us about: a write the harness can
 * see produces one parse, the file turns out unreadable, the row goes. A file deleted by a process
 * that is NOT us produces no write and therefore no parse, so nothing ever asks. The hub's janitor
 * is exactly that process — it unlinks retired documents in its own process and may not touch this
 * file (RFC-073 c40) — and the result was measured 2026-11-02: eight of thirty-two rows pointing at
 * documents that no longer existed, every one of them still counted by the drawer, with no event
 * left anywhere that could have retired them.
 *
 * So the sweep stands on its own rule, the way the janitor's second office does: a row is a claim
 * that a document exists, and when it does not, the claim goes — whatever deleted the file and
 * whether or not anybody saw it happen.
 *
 * UNRESOLVABLE IS NOT GONE. `absPathOf` answers "" for a row whose project no longer has a root,
 * and that is a row this sweep cannot judge rather than a row to delete; a document is not missing
 * because its project was renamed out from under it.
 *
 * ONE WRITE, NOT ONE PER ROW. `remove(id)` re-reads and rewrites the file each call, so reaping
 * eight rows that way is eight read-modify-writes a concurrent parse can interleave with. The rows
 * are matched by IDENTITY rather than by id, because one file may hold several leaves and two rows
 * legitimately share a path — the mock fixture carries its own leaf and the leaf it exercises.
 */
function reapGone() {
  const rows = readForWrite();
  const gone = rows.filter((r) => {
    const abs = absPathOf(r);
    return abs ? !fs.existsSync(abs) : false;
  });
  if (!gone.length) return { ok: true, reaped: [] };
  const dead = new Set(gone);
  write(rows.filter((r) => !dead.has(r)));
  return { ok: true, reaped: gone.map((r) => ({ id: r.id, kind: r.kind, path: r.path, project: r.project })) };
}

/** Parse a file, and if it carries a registration leaf, register it. The one door the triggers call. */
async function register(absPath, source) {
  const text = source != null ? String(source) : readFile(absPath);
  if (text == null) return reapMissing(absPath);
  const blocks = await parse(text);
  return registerParsed(absPath, registrationsOf(blocks), blocks, text);
}

/** The same registration off a parse somebody else already did — the fire scan's door (one parse).
 * Takes ONE registration or the whole list: a document may carry several leaves now (his design,
 * 2026-10-29 — the spec fixture holding the mock leaf it exercises), and each leaf gets its own
 * row, deriving state by its own kind out of the one file. */
function registerParsed(absPath, reg, blocks, text) {
  // A MALFORMED LEAF IS A FAULT, NOT AN ABSENCE. The parse already computed why it could not be
  // registered; saying nothing made it indistinguishable from a document that claimed nothing, so
  // the author never learned and no row ever appeared. The refusal rides the answer.
  const refused = refusalsOf(blocks);
  const regs = (Array.isArray(reg) ? reg : reg ? [reg] : []).filter(Boolean);
  const { project, rel } = locate(absPath);
  // A DOCUMENT THAT STOPS SAYING WHAT IT IS STOPS BEING IT. The leaf is the identity (RFC-073),
  // and with several leaves the rule is per-row: a leaf REMOVED from the file takes its row with
  // it and leaves the others standing; a file with no leaves left loses every row it had. Removing
  // the leaf is the honest teardown (his mock-document design needs exactly that), and the rows
  // have to follow the fact.
  const abs = path.resolve(absPath);
  const standing = read().filter((r) => (r.project === project && r.path === rel) || r.path === abs);
  const keep = new Set(regs.map((g) => g.id));
  const dropped = standing.filter((r) => !keep.has(r.id));
  dropped.forEach((r) => remove(r.id));
  if (!regs.length) {
    // NOTHING REGISTERED — and `refused` is what separates "this document claims nothing" from
    // "this document tried and got it wrong". Only the second deserves to reach whoever wrote it.
    return dropped.length
      ? { ok: true, registered: false, removed: dropped.map((r) => r.id).join("|"), refused }
      : { ok: true, registered: false, refused };
  }
  // Read once for the whole file: the members line is the document's, not a leaf's, so every row
  // this file produces carries the same one.
  const membersLine = (blocks || []).find((b) => b.name === "members" && b.kind === "leaf");
  const members = membersLine ? splitList(membersLine.attrs.who) : [];
  const owners = [
    ...new Set(
      (blocks || [])
        .filter((b) => b.name === "objective")
        // ONE OBJECTIVE CAN HAVE SEVERAL HANDS (2026-11-17): `owner=buapi|systemview-test`, the
        // same pipe/comma list `needs` takes — split, so a member lookup finds EVERY owner, not
        // an agent nobody is named "buapi|systemview-test".
        .flatMap((b) => String((b.attrs && b.attrs.owner) || "").split(/[|,]/))
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  let first = null;
  const collisions = [];
  for (const g of regs) {
    // WHAT IT SERVED BEFORE THIS PARSE, read before the row is overwritten — because a DETACH has
    // to move the arc it just left, and after the upsert there is nothing left to say which arc
    // that was.
    const served = String(((get(g.id) || {}).arc) || "").trim();
    // `arc: g.arc || null` — NULL, not undefined, when the leaf no longer carries one. The parse
    // is the only thing that knows a relation was removed, so it has to be able to say so.
    // `|| null` on both, for the same reason `arc` carries it: the parse is the only thing that can
    // say a relation ENDED, and a field merely absent from the new registration would be kept by
    // the merge — so somebody removed from `::members` would stay on the row forever.
    const r = upsert({
      id: g.id,
      kind: g.kind,
      path: rel,
      project,
      arc: g.arc || null,
      members: members.length ? members : null,
      owners: g.kind === "arc" && owners.length ? owners : null,
      // `|| null` for the same reason as the others: the parse is the only thing that can say a
      // filer was REMOVED, and a field merely absent from the new registration is kept by the merge.
      by: g.by || null,
    });
    // A COLLISION is refused, not fatal: this leaf is turned away and reported, the rest of the
    // file's leaves still register, and the incumbent is untouched. G-59.
    if (r.collision) { collisions.push(r.collision); continue; }
    if (!r.ok) return r;
    // RFC-073 §1.4 — identity above is written only by registration; this `state` is derived ONLY
    // here, by the parse that just happened, BY THIS ROW'S OWN KIND — the spec row reads the
    // report leaf, the mock RFC row reads the rfc leaf, one file either way.
    const state = deriveState(blocks, g.kind, text);
    // RFC-076 §4.4 slice 4 — `planned` NEEDS THE REGISTRY, folded in here where both the blocks
    // and the rows are in hand.
    if (g.kind === "arc" && state && state.objectives) {
      const folded = deriveArc(blocks, g.id, read());
      state.objectives = { ...state.objectives, planned: folded.planned, complete: folded.complete };
      // THE ROLLED-UP CLAIMS RIDE THE ARC'S ROW (2026-11-16) — what lets a child arc count toward
      // its parent's bar the way an rfc's own claims already do.
      if (folded.claims && folded.claims.total) state.claims = folded.claims;
    }
    // THE SPEC INVENTORY, recorded by the parse that is already in hand — so that nothing
    // downstream has to parse markdown to find out what a document can run. Per FILE, not per
    // leaf: a two-leaf document's rows carry the same list, and a collector walking rows dedupes
    // by path (api/proofs.js) rather than running one document twice.
    const row = setState(g.id, state, specsOf(blocks)) || r.row;
    if (!first) first = { row, updated: r.updated };
    // AND A PLAN'S OWN PARSE MOVES ITS ARC (§4.4 point 3) — both ends of a move, per leaf.
    // AN ARC IS A PLAN TOO (2026-11-16): a child arc carrying `arc=<PARENT>-O-<name>` moves its
    // parent exactly as an rfc does, so the old `kind !== "arc"` gate is gone. The guard against
    // an arc moving ITSELF lives in `reparseArcOf`, which refuses a cycle by id.
    new Set([String(g.arc || "").trim(), served].filter(Boolean)).forEach((a) => reparseArcOf(a, new Set([g.id.toUpperCase()])));
  }
  // EVERY leaf may have collided — then `first` is null and nothing of this file registered. That
  // is a reported non-registration, not a crash: carry the collisions out so the caller can surface
  // them (announceDocument logs and emits them). A partial file (some leaves registered, some
  // collided) returns its first registered row AND the collisions.
  const collided = collisions.length ? { collisions } : {};
  if (!first) return { ok: true, registered: false, refused, ...collided };
  return { ok: true, registered: true, row: first.row, updated: first.updated, rows: regs.length, refused, ...collided };
}

/**
 * Re-derive the arc an address belongs to, by re-reading its file.
 *
 * It re-READS rather than trusting anything cached, because `planned` is counted against the arc's
 * own `::objective` blocks and those live only in that file. Silent on every failure: a missing or
 * unreadable arc is not a reason to fail the plan's registration, and a stale `planned` is a
 * smaller wrong than a document that would not register.
 */
function reparseArcOf(address, seen = new Set()) {
  const arcId = arcOfAddress(address);
  if (!arcId) return;
  // THE CYCLE GUARD, AND IT REFUSES LOUDLY. Arcs can nest (a child arc is a plan of a parent
  // objective), so a re-derivation CLIMBS: child settles → parent recounts → grandparent recounts.
  // A→B→A would climb forever; a visited set ends it, and the console says so rather than the
  // chain quietly stopping — a cycle is a fact about the documents somebody has to fix.
  if (seen.has(arcId)) {
    console.warn(`[registry] arc cycle refused: ${[...seen].join(" -> ")} -> ${arcId} — derivation stops here`);
    return;
  }
  seen.add(arcId);
  const arcRow = get(arcId);
  if (!arcRow || arcRow.kind !== "arc") return;
  const abs = absPathOf(arcRow);
  if (!abs) return;
  const text = readFile(abs);
  if (text == null) return;
  Promise.resolve(parse(text))
    .then((blocks) => {
      const st = deriveState(blocks, "arc", text);
      if (st && st.objectives) {
        const folded = deriveArc(blocks, arcId, read());
        st.objectives = { ...st.objectives, planned: folded.planned, complete: folded.complete };
        if (folded.claims && folded.claims.total) st.claims = folded.claims;
      }
      setState(arcId, st);
      // AND THE CLIMB — this arc may itself be a plan of a parent objective. Its state just
      // changed, so the parent's `complete` count is stale until it recounts.
      const parent = String((get(arcId) || {}).arc || "").trim();
      if (parent) reparseArcOf(parent, seen);
      return null;
    })
    .catch(() => null);
}

/** Where a row's body is on disk — the project root plus the pointer, or the pointer when absolute. */
function absPathOf(row) {
  const rel = String((row && row.path) || "");
  if (!rel) return "";
  if (path.isAbsolute(rel)) return rel;
  const root = readProjects()[String(row.project || "")];
  return root ? path.join(path.resolve(String(root)), rel) : "";
}

/**
 * Write the DERIVED fields onto a row. The parse is the only caller that should ever hold these.
 *
 * `specs` is the document's runnable-spec inventory (blocks.cjs `specsOf`) and it rides along here
 * rather than in a write of its own, because both come out of the same parse and two writes would
 * mean a row that briefly carries one and not the other.
 *
 * `undefined` specs means "not saying" and leaves whatever stands — `registerParsed` always passes
 * the list (empty included, which is how a document that LOST its last run block stops claiming
 * one), while `reparseArcOf` re-derives only state and must not blank the inventory.
 */
function setState(id, state, specs) {
  const rows = readForWrite();
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0) return null;
  rows[i] = { ...rows[i], state: state || null };
  if (specs !== undefined) {
    if (Array.isArray(specs) && specs.length) rows[i].specs = specs;
    else delete rows[i].specs;
  }
  write(rows);
  return rows[i];
}

function readFile(abs) {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch {
    return null;
  }
}

function list({ kind, project, arc } = {}) {
  // `arc` matches an OBJECTIVE address exactly (`ARC-001-O-storage`) OR an arc id against the arc
  // component of every row's address (`arc: "ARC-001"` → every plan serving any of its objectives).
  // The bare-exact form alone was the whole filter and silently returned nothing for an arc id,
  // because rows store the objective address they serve, never the arc on its own — so the tool's
  // own "this arc or objective" was half true. arcOfAddress("") is "", so a null row.arc never matches.
  return read().filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!project || r.project === project) &&
      (!arc || r.arc === arc || arcOfAddress(r.arc) === arc),
  );
}

const get = (id) => read().find((r) => r.id === id) || null;

/** The row whose pointer is this file — how a `file.changed` finds out whether it cares. */
function byPath(absPath) {
  const { project, rel } = locate(absPath);
  const abs = path.resolve(absPath);
  return read().find((r) => (r.project === project && r.path === rel) || r.path === abs) || null;
}

function remove(id) {
  const rows = readForWrite();
  const next = rows.filter((r) => r.id !== id);
  if (next.length === rows.length) return false;
  write(next);
  return true;
}

// THE DOOR THE TRIGGERS CALL IS `announceDocument`, IN sessions.cjs — not here.
//
// A `noteFile` used to sit at this spot calling itself "the door the triggers call", and no trigger
// called it. Registration-on-write moved to `announceDocument` (RFC-073 §3), which does strictly
// more off ONE parse: the same markdown guard, then the registry-is-the-filter head read, every
// leaf registered, `registerParsed` unconditionally so a LIFTED leaf takes its row with it, and
// each fire routed through the member router with `told=` stamped for exactly who was reached.
//
// The sentence naming the three triggers — the watcher, a tool's schema, his press through
// files:write — was carried over with it, which is how you can tell this was a supersession and
// not a second door somebody forgot to wire.
//
// IT IS A POINTER AND NOT A WRAPPER ON PURPOSE. This file is where the registry lives, so it is
// where somebody adding a new trigger looks — and a function here that registered a row would fire
// nothing, stamp no `told=`, and never reach `registerParsed`: a document that registers silently
// and reaches nobody, which is the fault RFC-073's fire machinery exists to prevent.

/**
 * REBUILD FROM THE DOCUMENTS THEMSELVES — the recovery this file's own header promised and did not
 * have. It says at the top: "Delete the file and nothing is lost — it rebuilds on the next parse of
 * any registered document." The first half is the intent and the second half was false: registration
 * happens when a document is SAVED, so a lost row stays lost until somebody happens to edit that
 * exact file. 114 rows sat missing for a week while every one of their documents lay intact on disk,
 * and recovering them took an agent noticing and walking a week-old backup by hand.
 *
 * So the claim is made true. Walk every registered project for markdown carrying a registration leaf
 * and register what it finds — the leaf in the file is the authority, never a backup row, so this is
 * safe to run at any time and is idempotent (`upsert` merges by id).
 *
 * Bounded deliberately: `.md` only, skipping the folders nobody registers out of, so it is a sweep
 * of documents rather than a crawl of a machine.
 */
const SKIP_DIRS = new Set(["node_modules", ".git", "build", "dist", "coverage", ".next", "components.build", "build.next", "build.check", "vendor"]);

async function rebuild({ projects: only = null, max = 20000 } = {}) {
  const roots = Object.entries(readProjects()).filter(([code]) => !only || only.includes(code));
  const found = [];
  const walk = (dir, depth) => {
    if (found.length >= max || depth > 12) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (found.length >= max) return;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name.startsWith(".")) continue;
        walk(path.join(dir, e.name), depth + 1);
      } else if (e.isFile() && e.name.endsWith(".md")) {
        found.push(path.join(dir, e.name));
      }
    }
  };
  for (const [, dir] of roots) {
    const root = path.resolve(String(dir || ""));
    if (root && fs.existsSync(root)) walk(root, 0);
  }
  const before = read().length;
  let registered = 0, refused = 0, scanned = 0;
  for (const abs of found) {
    scanned += 1;
    // Cheap pre-filter: no leaf token, no parse. A full parse of every markdown file in nine repos
    // is minutes; this makes it seconds, and a leaf is always one of these eight spellings.
    let head;
    try { head = fs.readFileSync(abs, "utf8"); } catch { continue; }
    if (!/(^|\n)\s*(?:::(?:arc|rfc|report|gap)\b|<(?:arc|rfc|report|gap)[\s/>])/.test(head)) continue;
    try {
      const res = await register(abs, head);
      if (res && res.registered) registered += 1;
      else refused += 1;
    } catch { refused += 1; }
  }
  return { ok: true, projects: roots.map(([c]) => c), scanned, registered, refused, before, after: read().length };
}

module.exports = { FIELDS, read, upsert, register, registerParsed, setState, list, get, byPath, rowsAtPath, reapMissing, reapGone, remove, locate, absPathOf, rebuild, file: FILE };
