// THE CONTEXT MCP — RFC-055's retrieval half, the system around the vector store.
//
// Designed from two facts about the consumer (2026-09-09, planning with Odion):
// an agent will not pay more than ONE cheap call to write mid-work, and an agent
// does not reach for tools it was never told exist. So: remember() is one motion,
// and the Level-0 stamp (autobot's half) names these tools at session start.
//
// MARKDOWN IS THE TRUTH, THE STORE IS DERIVED. A note is a small .md file under
// ~/.autobot/context/<scope>/; the embedding is rebuildable from it, always. The
// moment the vectors ARE the memory, knowledge lives in a blob nobody can read,
// edit, or delete — and his surface edits NOTES, never vectors.
//
// THREE SCOPES, THREE OWNERS (the compartments are ownership, not taxonomy):
//   system            harness + SystemView conventions — every agent, forever
//   project:<pc>      per-repo architecture and conventions
//   agent:<slot>      learned lessons — SURVIVES re-clones, inherited by the slot
//
// Separate collections (different write/prune rhythms — and the day the discovery
// and services tiers shared one file, one writer's full-replace silently deleted
// the other's records; never again by construction). ONE search merges at query
// time: same model, same dims, comparable scores.
//
// IDENTITY BY CONSTRUCTION, NOT BY CLAIM — the reason this is an in-process SDK
// server rather than a SystemLynx service: serverFor() closes over the session's
// own slot and project, so an agent-scope note cannot file under the wrong agent
// even if the model invents a name. Same rule the worklist proved. The seam for
// serving context outward later (cross-machine, via the hub) is that this module
// stays pure-node behind the tool layer.
const fs = require("fs");
const path = require("path");
const os = require("os");
const vectors = require("../apps/vectors.cjs");
const conceptStore = require("./concepts.cjs");
// RFC-100 §6 — the document-as-a-node half of the same store, kept in its own file so a third record
// kind cannot leak into the ten guards that say `kind !== "memory"` to mean *is a concept*.
const instanceStore = require("./instances.cjs");
const docs = require("./docs.cjs");
const hooks = require("./hooks.cjs");
// THE SDK IS ESM AND THIS MODULE IS NOT — so the require is DEFERRED into the functions that
// need it. A top-level one makes the WHOLE module unloadable to any CommonJS caller on a node
// older than 22.12, and the hub runs v20.11.1 while the shell and the terminal run 22+. The
// package is `"type": "module"` with no `require` condition in its exports, so this is a fact
// about the package rather than a precaution. `worklist.cjs` has done it this way since
// 2026-10-27, when a saved spec in the hub died on ERR_REQUIRE_ESM importing a module that
// only needed the SDK inside two functions.
const { z } = require("zod");

const SERVER = "context";
// RFC-058 §7 — the docs tools live HERE rather than on a new server: it is where agents already
// look, and discovery already indexes it.
//
// RETRIEVAL IS ONE DOOR. There was a `docs` search tool beside `context` for exactly one day, on
// the theory that notes and chunks have different truth conditions and should not be confused. The
// truth conditions are real — a note is true because someone learned it, a chunk only while its
// file has not changed — but that is an argument for LABELLING a result, not for a second tool.
// Measured: the word an agent reaches for is "context", and a tool nobody opens is worse than no
// separation at all. So `context` answers with both halves, labelled, and takes `kind` to narrow.
// What remains here is MANAGEMENT — listing, planning cuts, indexing, dropping — which is not
// retrieval and has no context-store equivalent to merge with.
const TOOL_NAMES = ["remember", "context", "list", "concepts", "forget", "fork", "subscribe", "unsubscribe", "subscriptions", "docsList", "docsPlan", "docsIndex", "docsDrop", "hooksList", "hooksWrite", "hooksDrop", "hooksCarry", "jobsList", "jobsLoad", "jobsWrite", "chores", "roster"]
  .map((t) => `mcp__${SERVER}__${t}`);
const ROOT = path.join(os.homedir(), ".autobot", "context");

// Near-duplicate threshold for similarity-on-write, and the search floor. The write
// threshold is HIGHER than the search floor on purpose: "related" is a good search
// result but a bad reason to block a write.
const FLOOR = 0.45;
const NEAR_DUP = 0.8;
// RFC-092 — the echo's silence line: the nearest-concepts readback on a save is worth showing when
// a writer would want to look and worth hiding when a clean save would get noisier. Between FLOOR
// (a search result) and NEAR_DUP (a collision) because it is neither. Set by argument, not data —
// the approval block says slice 2 re-sets it from what the real set looks like.
const ECHO_FLOOR = 0.62;
// Where the refusal points when a save names no concept or a missing one — the doctrine on what
// earns a concept, dialable verbatim.
const DOCTRINE = "corpus:meta-ontology:the-concept-grammar.md#What a concept is";

// RFC-099 slice 4 — THE VERB A MEMORY'S HOME RIDES. One name, exported, so the writer and every
// reader that groups by home are reading the same string rather than two copies of it.
const HOME_VERB = "filed-under";

// scope string -> { collection, dir }. Collections are namespaced ctx-* so they can
// never collide with mcp-tools in the same store.
function place(scope) {
  const s = String(scope || "").trim();
  if (s === "system") return { scope: s, collection: "ctx-system", dir: path.join(ROOT, "system") };
  // The name must contain a real character — `[a-zA-Z0-9._-]+` alone admits "..", and
  // place("project:..") resolved dir to the context ROOT itself. Nothing wrote through it
  // (writes are allowed-checked) but place() is exported and the next caller wouldn't know.
  // Autobot's find, 2026-09-09.
  let m = /^project:([a-zA-Z0-9._-]+)$/.exec(s);
  if (m && !/^[.]+$/.test(m[1]) && !m[1].includes(".."))
    return { scope: s, collection: `ctx-project-${m[1]}`, dir: path.join(ROOT, "projects", m[1]) };
  m = /^agent:([a-zA-Z0-9._-]+)$/.exec(s);
  if (m && !/^[.]+$/.test(m[1]) && !m[1].includes(".."))
    return { scope: s, collection: `ctx-agent-${m[1]}`, dir: path.join(ROOT, "agents", m[1]) };
  return null;
}

// RFC-092 — THE OBSERVATION STORE, born new and empty beside the legacy note store (his ruling:
// "I'm just gonna create a new observation store… notes are not important to me"). Same record
// shape, new shelf: every gated save lands here, the legacy dirs take no new note from anyone
// (read-only arrives structurally, not by a flag), and the legacy store keeps ANSWERING until the
// campaign's sunset press (RFC-090) — silence is his press, never a side effect of this code.
function obsPlace(scope) {
  const p = place(scope);
  if (!p) return null;
  return {
    scope: p.scope,
    collection: `obs-${p.collection.replace(/^ctx-/, "")}`,
    dir: path.join(ROOT, "observations", path.relative(ROOT, p.dir)),
  };
}

// ── RFC-090 — THE SUNSET, step two of the legacy store's three ────────────────────────────────
// Read-only arrived structurally with the gate (above: the legacy dirs take no new note from
// anyone). SILENCE is the next step and it is HIS PRESS, never a clock and never a side effect of
// a deploy — so the switch is a STAMP ON DISK rather than a constant in this file. A constant
// would make the press a rebuild and a shell restart; a file lands the moment he presses the cmd
// in RFC-090, is readable by anything, and is undone by deleting it.
//
// WHAT THE SILENCE IS, EXACTLY — and the second half is the one worth guarding. An UNSCOPED search
// stops seeing the legacy shelf: that is the measured failure this kills, a hand-deleted note's
// vector entry outranking the fresh chapter 0.84 to 0.77. A search that NAMES a scope still reads
// it, until the drop — because the harvest (step three) is an owner reading their own legacy notes
// one at a time, and a press that killed the store outright would pass a silence-only reading of
// the claim while making the harvest impossible.
// THE ONE ENV DOOR IN THIS MODULE, and it is here rather than on ROOT for a reason: the notes
// themselves are files his surface edits, so their root is deliberately un-overridable — but a
// SPEC about the press cannot be written at all without one. Writing his real stamp to prove the
// read would silence his live store for the length of a test run, which is the one isolation rule
// that does not bend: isolation lives in the DATA. So the stamp alone takes a pin, and the
// production default is the only thing any real process ever resolves.
const SUNSET_STAMP = process.env.AUTOBOT_SUNSET_STAMP || path.join(ROOT, "SUNSET");

// The press, read: the stamp's first line — a DATE, which is both the account's record and the
// validity test — or null for "not pressed".
//
// A STAMP THAT IS NOT A WHOLE DATE IS NOT A PRESS, and the shape is checked rather than trusted.
// Three failures become "not pressed" and each one would otherwise be worse: a write that landed
// `2026-12-2` and died would silence the store on a truncated date (the half-written case an
// earlier version of this comment claimed was impossible and was not); junk in the file would
// silence it and report "SUNSET asdf" to every agent; and a date in the future would silence it
// immediately, since nothing here compares the stamp to the clock.
//
// AND AN UNREADABLE STAMP IS NOT PRESSED EITHER — a permissions error on a stamp that really
// exists reverts his press silently, which is the honest direction to fail in: not-pressed means
// the store ANSWERS, so the cost is noise rather than a hidden shelf. Said out loud here because
// it is a real way for a landed press to stop being honoured, and nothing logs it.
const PRESS_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
function sunsetAt() {
  try {
    const at = String(fs.readFileSync(SUNSET_STAMP, "utf8") || "").split("\n")[0].trim();
    return PRESS_SHAPE.test(at) ? at : null;
  } catch {
    return null;
  }
}

// THE PREDICATE, kept pure and exported so it can be asserted at its boundaries rather than sampled
// through behaviour: silence needs BOTH the press and the absence of a named scope.
function legacySilenced(scope, at = sunsetAt()) {
  return !scope && !!at;
}

const slug = (t) =>
  String(t || "note").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "note";

// A note file: tiny frontmatter + body. The frontmatter is the machine's half
// (id, dates, pointer); the body is the knowledge. Both survive any store rebuild.
// FRONTMATTER VALUES CANNOT CARRY LINES (autobot-e1's find): title is model-supplied and was
// interpolated raw, so a title containing "\nid: HIJACKED" rewrote which note a save targets —
// and could forge `by:` if field order ever changed. An input value silently deciding an
// identity, same class as the serviceUrl bug. One line per value, no leading ---, at WRITE.
const fmv = (v) => String(v).replace(/\r?\n/g, " ").replace(/^---\s*/, "").trim();

function writeNote(dir, { id, title, body, pointer, supersedes, by, created, concept }) {
  fs.mkdirSync(dir, { recursive: true });
  const front = [
    "---",
    `id: ${fmv(id)}`,
    `title: ${fmv(title)}`,
    `created: ${created ? fmv(created) : new Date().toISOString()}`,
    // RFC-092 — the concept this observation files under: "scope|id", one home, written at save.
    concept ? `concept: ${fmv(`${concept.scope}|${concept.id}`)}` : null,
    // WHO WROTE IT — stamped by the harness, never sent by the agent (his rule: "it should just
    // be automatically known"). Matters most on the shared scopes, where the scope itself says
    // nothing about the author.
    by ? `by: ${fmv(by)}` : null,
    pointer ? `pointer: ${fmv(pointer)}` : null,
    supersedes ? `supersedes: ${fmv(supersedes)}` : null,
    "---",
  ].filter(Boolean).join("\n");
  fs.writeFileSync(path.join(dir, id + ".md"), front + "\n\n" + body.trim() + "\n");
}

// ── RFC-013 — CONTEXT SUBSCRIPTIONS ─────────────────────────────────────────────────────────
// The reader subscribes; the content is never touched. A subscription is a row in the AGENT'S
// OWN definition — its standing orders: what content, at which moments, until which gate. That
// placement is the design: caps are per-subscriber (your shelf spends only your attention), the
// profile renders the rows for free, and there is no commons — two agents wanting the same note
// each subscribe to it. Writes go THROUGH definitions.cjs (lazy-required inside the functions:
// definitions requires this module for purgeAgent, so a top-level require would be a cycle).
const INJECT_TYPES = ["every-turn", "session-start", "post-compaction"];
const INJECT_CAPS = {
  "every-turn": { notes: 2, chars: 1000 },
  "session-start": { notes: 5, chars: 3000 },
  "post-compaction": { notes: 5, chars: 3000 },
};
const INJECT_NOTE_MAX = 700; // per item — the pitch will always be "it's just one paragraph"
const INJECT_TTL_DEFAULT_MS = 7 * 24 * 3600 * 1000;
const INJECT_TTL_MAX_MS = 30 * 24 * 3600 * 1000;
// turn countdowns live HERE, never in the def — a per-delivery def write would ring the
// composition-staleness bell every turn (same truth/state split as the usage sidecar).
const SUBS_STATE = path.join(ROOT, "subscriptions-state.json");
const readSubsState = () => { try { return JSON.parse(fs.readFileSync(SUBS_STATE, "utf8")) || {}; } catch { return {}; } };
const writeSubsState = (st) => { try { fs.writeFileSync(SUBS_STATE, JSON.stringify(st)); } catch {} };

function parseTtlMs(ttl) {
  if (ttl == null || ttl === "") return INJECT_TTL_DEFAULT_MS;
  const m = /^(\d+)([dh])$/.exec(String(ttl).trim());
  if (!m) return null;
  const ms = Number(m[1]) * (m[2] === "d" ? 24 : 1) * 3600 * 1000;
  return ms > 0 && ms <= INJECT_TTL_MAX_MS ? ms : null;
}

// what: "note:<id>@<scope>" or "corpus:<name>:<source>#<heading>". Resolution returns
// { title, body } or null when the target no longer exists — and a subscription whose target
// is gone DIES LOUDLY: deleted from the def, receipted in the delivery wrapper, never silent.
// WHERE A PROJECT LIVES — the registry the shell and the sessions already read; the env seam is
// for the test scratch, same precedent as AUTOBOT_CORPORA above and AUTOBOT_WORKLISTS_DIR next door.
function projectRootOf(pc) {
  const file = process.env.AUTOBOT_PROJECTS_FILE || path.join(os.homedir(), ".autobot", "projects.json");
  try {
    const reg = JSON.parse(fs.readFileSync(file, "utf8")) || {};
    // the live file is a flat { code: root } map; tolerate the nested and array shapes too
    const root =
      reg[pc] ||
      (reg.projects && !Array.isArray(reg.projects) && reg.projects[pc]) ||
      ((Array.isArray(reg.projects) ? reg.projects : []).find((r) => r && r.code === pc) || {}).root;
    return typeof root === "string" && root ? root : null;
  } catch {
    return null;
  }
}

// G-107 — THE RESOLVER AND THE CHUNKER MUST AGREE ABOUT WHAT A HEADING IS, and they did not.
// `docs.cjs` is fence-aware and says so in its own rules — "a code fence is never split, and a
// heading inside one is text, not a heading" — while this file's section resolver tested
// `/^#{1,6}\s/` against every line, so any hashed line inside a ``` block resolved as a section and a
// pointer could address text that was never one. Two notions of a heading in one system is the
// defect; the asymmetry is only where it showed. Same FENCE and HEADING rules as the chunker,
// deliberately duplicated rather than imported because the two modules do not otherwise depend on
// each other — if one changes, a grep for this comment finds the other.
const FENCE_RE = /^\s*(```|~~~)/;
const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

/** The heading depth of every line, 0 where the line is not a heading — fence content included. */
function headingDepths(lines) {
  const out = new Array(lines.length).fill(0);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE_RE.exec(lines[i]);
    if (f) {
      // Only the SAME marker closes, so a ``` inside a ~~~ block stays text.
      if (!fence) fence = f[1];
      else if (lines[i].trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    const h = HEADING_RE.exec(lines[i]);
    if (h) out[i] = h[1].length;
  }
  return out;
}

/** A heading line's title, by the chunker's rule — which also strips a closed ATX heading's tail. */
const headingTitle = (line) => {
  const h = HEADING_RE.exec(String(line));
  return h ? h[2].trim() : null;
};

/**
 * RFC-100 §7 — WHERE A PASSAGE SITS, SYNTHESIZED ON READ WITH NOTHING STORED.
 *
 * A chunk's identity already exists: it IS its position in its document, and the corpus address says
 * so. So nothing is minted at index time and 600 chunks do not get 600 records — the position is
 * DERIVED from the document's own heading list at answer time, which is also what makes it incapable
 * of drifting from the file.
 *
 * Built HERE because this file already owns corpus resolution — `resolveWhat` reads the corpus root
 * and cuts the section — and a second place that knew how to find a heading in a document is a second
 * place that would disagree with the first about where a section ends.
 */
function chunkPosition(address) {
  const k = instanceStore.chunkParts(address);
  if (!k) return null;
  const c = docs.corpusNamed && docs.corpusNamed(k.corpus);
  if (!c || !c.root) return { ...k, found: false, why: `no corpus named "${k.corpus}" is registered here` };
  let raw = "";
  try { raw = fs.readFileSync(path.join(c.root, k.source), "utf8"); } catch { return { ...k, found: false, why: `${k.source} is not a file in ${k.corpus}` }; }
  const lines = raw.split("\n");
  const depths = headingDepths(lines);
  // EVERY HEADING IN DOCUMENT ORDER — the chunk list, which is what "derived from the chunk list"
  // means for a surface that cuts by heading.
  const heads = [];
  for (let i = 0; i < lines.length; i += 1) if (depths[i] > 0) heads.push({ i, depth: depths[i], title: headingTitle(lines[i]) });
  const at = heads.findIndex((h) => h.title === k.heading);
  if (at < 0) return { ...k, found: false, why: `${k.source} has no heading "${k.heading}" — it was renamed or re-cut away`, headings: heads.length };
  const addr = (h) => `corpus:${k.corpus}:${k.source}#${h.title}`;
  // THE PARENT IS THE NEAREST HEADING ABOVE AT A SHALLOWER DEPTH, which is the only one of the four
  // that is not simply an index step — and the one a reader actually wants, because it says what
  // ARGUMENT this passage is a part of.
  let parent = null;
  for (let i = at - 1; i >= 0; i -= 1) if (heads[i].depth < heads[at].depth) { parent = heads[i]; break; }
  return {
    ...k,
    found: true,
    depth: heads[at].depth,
    previous: at > 0 ? addr(heads[at - 1]) : null,
    next: at < heads.length - 1 ? addr(heads[at + 1]) : null,
    parent: parent ? addr(parent) : null,
    sameSource: heads.length - 1,
    position: `${at + 1} of ${heads.length}`,
  };
}

/** The concepts whose `docs=` names this passage — the type, read as the join reversed. */
const chunkTypedBy = (address) =>
  conceptStore
    .read()
    .filter((r) => r && r.kind !== "memory" && [].concat(r.docs || []).some((d) => String(d).trim() === String(address).trim()))
    .map((r) => conceptStore.addressOf({ id: r.id, scope: r.scope }));

function resolveWhat(what, allowedScopes) {
  const nm = /^note:(.+)@([a-zA-Z0-9._:-]+)$/.exec(String(what || ""));
  if (nm) {
    const [, id, scope] = nm;
    if (allowedScopes && !allowedScopes.includes(scope)) return { denied: scope };
    // BOTH SHELVES (RFC-092): new notes are observations; a subscription must reach a note
    // wherever it lives — observation shelf first (where every new save lands), legacy behind it.
    //
    // RFC-099 SLICE 4 — AND THE MEMORY SHELF FIRST OF ALL, because that is where every save lands
    // now. `note:<id>@<scope>` stays the address form rather than gaining a sibling: the id grammar
    // did not change across the fold, so every subscription already written keeps resolving, and an
    // agent subscribing to what it just saved does not have to know which store it went to. That
    // sameness is the whole point of the id keeping the note's shape.
    const concepts = require("./concepts.cjs");
    const asMemory = concepts.lookup({ id, scope });
    // RFC-099 SLICE 5 — AND IT CARRIES WHICH RECORD ANSWERED, not only its words. A delivery is a
    // READ, and the fork's demand reading has to be able to see it; a resolver that hands back a
    // title and a body has made that read unrecordable at every caller downstream of it. Mechanism
    // (a) of note 7xh6, caught here before it shipped rather than after: the two callers that
    // deliver (injectedFor and contentDelivery) now log a `delivered` dial off this field.
    if (asMemory && asMemory.found && asMemory.via === "id" && asMemory.concept.kind === "memory")
      return {
        title: asMemory.concept.label || id,
        body: asMemory.concept.body || "",
        memory: { id: asMemory.concept.id, scope: asMemory.concept.scope },
      };
    const p = place(scope);
    const op = obsPlace(scope);
    const n = (op && readNoteFile(op.dir, id)) || (p && readNoteFile(p.dir, id));
    return n ? { title: n.title || id, body: n.body || "" } : null;
  }
  // HIS BOARD, DELIVERABLE (2026-10-14, his card: 32KB of notes written FOR agents was the one
  // context layer that could only be fetched, never delivered — presence and the system context
  // mention it zero times, so only an agent that already thought to call board() ever saw it).
  // `board:<projectCode>` resolves to the project's open cards, newest-first, self-capped to
  // INJECT_NOTE_MAX with a counted tail — so a growing board can never outgrow its shelf.
  //
  // ONE DELIBERATE DIVERGENCE from the corpus rule: an EMPTY or MISSING board resolves to a
  // truthful empty body, never null. A corpus heading that disappears is gone for good, so its
  // subscription dies loudly; a board empties and refills as part of its normal life — an emptied
  // board even deletes its own file — and dying on the first clean sweep would make this
  // subscription unkeepable.
  const bm = /^board:([a-zA-Z0-9._-]+)$/.exec(String(what || ""));
  if (bm) {
    const [, pc] = bm;
    if (allowedScopes && !allowedScopes.includes(`project:${pc}`)) return { denied: `project:${pc}` };
    const root = projectRootOf(pc);
    if (!root) return null; // an unknown PROJECT is gone-for-good — that one does die loudly
    let raw = "";
    try { raw = fs.readFileSync(path.join(root, ".systemview", "boards", "board.md"), "utf8"); } catch {}
    const cards = [];
    String(raw)
      .split(/<!--card (\d+)(?: by=([^\s>]+))?-->/)
      .forEach((part, i, arr) => {
        if (i % 3 !== 1) return;
        // replies stay with their card, rendered as lines rather than leaking comment markers
        const body = String(arr[i + 2] || "").replace(/<!--reply(?: [^>]*?)?-->\s*/g, "\n↳ ").trim();
        if (body) cards.push({ by: arr[i + 1] || "", body });
      });
    const title = `the ${pc} board — ${cards.length} open`;
    if (!cards.length) return { title, body: "(nothing on the board right now)" };
    const lines = [];
    let used = 0;
    let shown = 0;
    for (const c of cards) {
      const line = `• ${c.by ? `[${c.by}] ` : ""}${c.body}`;
      // the counted tail must always fit, so stop while there is room to say what was left out
      if (used + line.length + 40 > INJECT_NOTE_MAX) break;
      lines.push(line);
      used += line.length + 1;
      shown += 1;
    }
    if (!shown) {
      // the newest card alone is bigger than the shelf — a slice of it beats silence, said honestly
      lines.push(`• ${cards[0].body.slice(0, INJECT_NOTE_MAX - 60)}…`);
      shown = 1;
    }
    if (shown < cards.length) lines.push(`(+${cards.length - shown} more — board({projectCode: "${pc}"}))`);
    return { title, body: lines.join("\n") };
  }
  const cm = /^corpus:([a-zA-Z0-9._-]+):(.+?)#(.+)$/.exec(String(what || ""));
  if (cm) {
    const [, corpus, source, heading] = cm;
    const c = docs.corpusNamed && docs.corpusNamed(corpus);
    if (!c || !c.root) return null;
    let raw = "";
    try { raw = fs.readFileSync(path.join(c.root, source), "utf8"); } catch { return null; }
    // the heading's own section: from its line to the next heading of equal-or-higher depth.
    const lines = raw.split("\n");
    const depths = headingDepths(lines);
    const hx = lines.findIndex((l, i) => depths[i] > 0 && headingTitle(l) === heading.trim());
    if (hx < 0) return null; // re-chunked away — the caller deletes the subscription, loudly
    const depth = depths[hx];
    let ex = lines.length;
    for (let i = hx + 1; i < lines.length; i++) {
      if (depths[i] > 0 && depths[i] <= depth) { ex = i; break; }
    }
    return { title: `${source} › ${heading}`, body: lines.slice(hx + 1, ex).join("\n").trim() };
  }
  return null;
}

// WHICH SCOPES A READER MAY BE MET BY — the subscriber's own three, built in one place because
// injectedFor, contentDelivery and the tool layer all need the same answer and a fourth copy of
// this list is how one of them quietly becomes able to inject another agent's lessons.
const allowedFor = (identity = {}) =>
  [
    "system",
    identity.projectCode ? `project:${identity.projectCode}` : null,
    identity.slot ? `agent:${identity.slot}` : null,
  ].filter(Boolean);

// THE CONTENT GATE, AND ITS REFUSALS, IN ONE PLACE. Two doors now lead here — `subscribe` (a
// reader shelving something for itself) and `hooks.save` (a content hook written into the shared
// library) — and the wording is load-bearing: the cap refusal is the sentence that teaches why
// injection is not free, and a test asserts it verbatim. One function, so the two doors cannot
// start refusing differently.
function checkContent(what, allowed) {
  const target = resolveWhat(what, allowed);
  if (!target) throw new Error(`nothing at "${what}" — a subscription points at note:<id>@<scope>, corpus:<name>:<source>#<heading>, or board:<projectCode>, and the target must exist`);
  if (target.denied) throw new Error(`scope ${target.denied} is not readable by this session`);
  if (target.body.length > INJECT_NOTE_MAX)
    throw new Error(`an injected item is capped at ${INJECT_NOTE_MAX} chars (this one resolves to ${target.body.length}) — injection spends attention on every delivery; point at something tighter`);
  return target;
}

// ── THE MERGE: A SUBSCRIPTION IS A CARRIED HOOK WHOSE `do` NAMES CONTENT ─────────────────────
// Settled 2026-10-05. The row below is read as a hook record — same `on`, same `when`, same
// `rate`, same `do` grammar — and handed to hooks.cjs's matcher and hooks.cjs's rate ledger.
// Nothing here re-implements matching or cadence, which is the whole point: a subscription gains
// `when` and `rate` by being a hook, not by growing two features of its own.
//
// WHY THESE ROWS DO NOT LIVE IN ~/.autobot/hooks AND ARE NOT CARRIED ON `def.hooks`, which was the
// obvious shape and does not survive two facts already in the code:
//
//   1. `with:` IS NOT PER-AGENT DATA. It sits in the hook FILE's front matter, so every agent
//      carrying a hook is given the same inputs. A shared `inject` hook carried with a different
//      `what` per agent is not expressible — there is no per-carry record to put it in.
//   2. CARRYING IS A DEF WRITE, AND A DEF WRITE RINGS THE COMPOSITION BELL. sessions.cjs stats the
//      definition's mtime to decide whether to re-init, so appending to `def.hooks` on every
//      subscribe would re-initialise the session on every subscribe. That is the bug the sidecar
//      was created for, and it is tested.
//
// So: ONE MECHANISM, TWO OWNERSHIPS. A hook in the library is one definition many agents may carry;
// a row in the sidecar is a hook only this agent has, written without touching its definition.
// Both go through hooks.matchesWhen, hooks.rateAllows and hooks.recordFired. The difference is
// where the record was read from — which is the one difference that was ever real.
const hookOf = (row = {}) => ({
  // STABLE AND UNIQUE PER (agent, target): hooks.recordFired keys the persisted rate ledger
  // `<agentId>|<name>`, so a name derived from anything volatile would reset its own cadence.
  name: `sub:${row.what}`,
  on: (Array.isArray(row.when) ? row.when : []).map(hooks.eventForMoment).filter(Boolean),
  // the payload condition — `if` on the row, because `when` on a subscription was already spent on
  // the moment and renaming it would be the surface change he ruled out
  when: row.if && typeof row.if === "object" ? row.if : {},
  rate: row.rate ? String(row.rate) : "",
  do: String(row.what || ""),
  kind: "content",
});

// The gate, at the subscribing door — nothing saves-then-ignores.
function subscribe(scopes, { what, when, until, if: cond, rate } = {}) {
  const defs = require("./definitions.cjs");
  const slot = scopes.slot;
  if (!slot) throw new Error("subscriptions belong to an agent definition — this session has no agent slot");
  const whens = (Array.isArray(when) ? when : String(when || "").split(",")).map((t) => String(t).trim()).filter(Boolean);
  if (!whens.length) throw new Error(`when is one or more of ${INJECT_TYPES.join(" | ")}`);
  for (const w of whens) if (!INJECT_TYPES.includes(w)) throw new Error(`unknown moment "${w}" — moments are ${INJECT_TYPES.join(" | ")}`);
  // `if` — THE CONDITION, FREE WITH THE MERGE. Refused at the door when its operators are not ones
  // hooks.cjs knows, because an unknown operator is false forever: the subscription would list,
  // look armed, and never deliver once.
  const badIf = hooks.checkWhen(cond);
  if (badIf) throw new Error(badIf);
  // `rate` — THE CADENCE, ALSO FREE, with one form refused. `once-per-session` is the only rate
  // whose store IS the session, and the three injection moments are reached from composition and
  // from send(), where there is not always a session map to spend. Rather than let it degrade to
  // "no limit" — the exact failure a malformed cooldown used to cause — it is refused by name, and
  // the refusal says what to use instead.
  const rateIn = String(rate || "").trim();
  if (rateIn) {
    if (rateIn === "once-per-session")
      throw new Error(`once-per-session is not a rate an injected item can keep — a session-start subscription already means "once per session". Use once-per-day, once-per-week, once-per-month or cooldown:<duration>.`);
    if (!hooks.RATE_FORMS.test(rateIn))
      throw new Error(`rate must be once-per-day, once-per-week, once-per-month, or cooldown:<duration> — got "${rateIn}"`);
    if (rateIn.startsWith("cooldown:")) {
      const ms = hooks.parseDur(rateIn.slice("cooldown:".length));
      if (!Number.isFinite(ms) || ms <= 0)
        throw new Error(`"${rateIn}" is not a duration I can read. Write it like 30m, 24h, 3d12h, 2w (bare digits still mean seconds). A rate that cannot be parsed would either block forever or not at all, and both are worse than this refusal.`);
    }
  }
  const u = until && typeof until === "object" ? until : {};
  const gate = {};
  if (u.turns != null) {
    const n = Number(u.turns);
    if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error(`until.turns is a whole number of deliveries, 1–50 — got "${u.turns}"`);
    gate.turns = n;
  }
  if (u.run != null) {
    const r = String(u.run).trim();
    if (!r) throw new Error("until.run names a worklist source, like \"skill:doc-maintenance\"");
    gate.run = r;
  }
  if (!gate.turns && !gate.run) {
    const ms = parseTtlMs(u.ttl);
    if (ms == null) throw new Error(`until.ttl reads like "7d" or "12h", max 30d — got "${u.ttl}"`);
    gate.untilTs = Date.now() + ms;
  } else if (u.ttl != null && u.ttl !== "") {
    const ms = parseTtlMs(u.ttl);
    if (ms == null) throw new Error(`until.ttl reads like "7d" or "12h", max 30d — got "${u.ttl}"`);
    gate.untilTs = Date.now() + ms; // a clock can back up a count or a condition
  }
  const target = checkContent(what, scopes.allowed);
  const subs = defs.subscriptionsOf(slot);
  if (subs.some((r) => r.what === what && r.when.some((w) => whens.includes(w))))
    throw new Error(`already subscribed to ${what} at an overlapping moment — unsubscribe first to change its gate`);
  for (const w of whens) {
    const onShelf = subs.filter((r) => r.when.includes(w));
    const cap = INJECT_CAPS[w];
    const used = onShelf.reduce((c, r) => {
      const t = resolveWhat(r.what, scopes.allowed);
      return c + (t && t.body ? t.body.length : 0);
    }, 0);
    if (onShelf.length >= cap.notes || used + target.body.length > cap.chars)
      throw new Error(
        `your ${w} shelf is full (${onShelf.length}/${cap.notes} items, ${used}/${cap.chars} chars). ` +
        `Unsubscribe one first — currently: ${onShelf.map((r) => `"${r.what}"`).join(", ")}`
      );
  }
  // THE ROW IS A SUPERSET OF THE OLD ONE, WHICH IS WHY NOTHING ON DISK NEEDS MIGRATING. `if` and
  // `rate` are written only when set, so a subscription that uses neither is byte-for-byte the row
  // this harness has been writing since RFC-013 — the four live ones keep working by being already
  // correct, not by being rewritten. (definitions.cleanSubs is the whitelist that decides whether a
  // key survives a round trip; both are listed there.)
  const row = {
    what: String(what),
    when: whens,
    until: gate,
    addedAt: Date.now(),
    ...(cond && Object.keys(cond).length ? { if: cond } : {}),
    ...(rateIn ? { rate: rateIn } : {}),
  };
  // THE SAVE'S ANSWER IS READ, and before this it was not. `saveSubscriptions` refuses an unknown
  // slot with `{ok:false, error}` — so a subscription for a slot with no definition was reported as
  // made and delivered nothing, forever, with the agent believing it had a shelf. Found by probing
  // the real delivery path while building RFC-099 slice 5; the same mechanism as note 7xh6's (a),
  // and the fourth instance in this file. A write whose refusal nobody reads is a write nobody made.
  const wrote = defs.saveSubscriptions(slot, [...subs, row]);
  if (!wrote || !wrote.ok) throw new Error(`${(wrote && wrote.error) || "the subscription was not saved"} — nothing is subscribed`);
  return { ...row, title: target.title, chars: target.body.length };
}

function unsubscribe(scopes, { what } = {}) {
  const defs = require("./definitions.cjs");
  const slot = scopes.slot;
  if (!slot) throw new Error("subscriptions belong to an agent definition — this session has no agent slot");
  const subs = defs.subscriptionsOf(slot);
  const keep = subs.filter((r) => r.what !== String(what));
  if (keep.length === subs.length) throw new Error(`no subscription to "${what}"`);
  // THE SAME ANSWER, READ — an unsubscribe reported as done while the row stood would leave an agent
  // believing a delivery had stopped.
  const dropped = defs.saveSubscriptions(slot, keep);
  if (!dropped || !dropped.ok) throw new Error(`${(dropped && dropped.error) || "the subscription was not saved"} — nothing was unsubscribed`);
  const st = readSubsState();
  delete st[`${slot}|${what}`];
  writeSubsState(st);
  return { what: String(what), left: keep.length };
}

// A run-condition is cleared when a CLOSED run carrying that source exists — the record, never
// the agent's word. Read from the worklist store directly; a missing dir means "not cleared".
function runCleared(source, sinceTs) {
  const dir = path.join(os.homedir(), ".autobot", "worklists");
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.startsWith("run-") && f.endsWith(".json")); } catch { return false; }
  for (const f of files) {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (r.source === source && (r.updatedAt || 0) >= (sinceTs || 0) &&
          Array.isArray(r.items) && r.items.length && r.items.every((i) => i.state === "done")) return true;
    } catch {}
  }
  return false;
}

// What the harness delivers at a moment. Reads the def live; every dead subscription met here —
// clock lapsed, turns spent, condition cleared, target gone — is DELETED on the spot (expired
// means gone; nothing accumulates, nobody is the janitor; the content itself always survives in
// the store or corpus). Deletions are named in the wrapper so a vanished delivery is never silent.
//
// AND IT IS NOW THE CONTENT ARM OF hooks.fire(), not a second mechanism. Each row is read as a hook
// (hookOf) and put through hooks.matchesWhen and hooks.rateAllows — so `if` and `rate` work here
// without a line of matching or cadence code of their own.
//
// WHY THE TWO ARMS EXIST AT ALL, since one would be tidier: a skill pointer rides the INPUT QUEUE,
// which is a turn, and that is fine for something the agent may decline. The three injection
// moments are not on the input queue — `session-start` rides the system prompt (costs no turn,
// survives compaction by construction) and `every-turn` rides as a leading block of the human's own
// message. A content hook delivered through fire() would turn both of those into turns, which is a
// surface change and a worse one. So the vehicle differs and the mechanism does not.
//
// `ctx` is optional and every existing caller omits it — { fired, event }. `event` is the real
// payload of the moment (a compaction's `trigger`, the human's `text`), which is what gives `if`
// something to match on; absent, a row with no `if` behaves exactly as it did before.
function injectedFor(identity = {}, type, ctx = {}) {
  const defs = require("./definitions.cjs");
  const slot = identity.slot;
  if (!slot) return "";
  const allowed = allowedFor(identity);
  // RUN-ARMED SUBSCRIPTIONS (the Stellar-mode plan, d-run-armed-hooks's other half): a skill's
  // front matter names pointers (`subscriptions: note:<id>@<scope>, corpus:...`) delivered at
  // session-start and post-compaction WHILE its run is open — the two moments a mid-run context
  // loss happens. Rows are DERIVED per read from the open runs, never written to the subs file:
  // the run closing retires them with nothing to clean up.
  const armed = [];
  if (ctx.session && (type === "session-start" || type === "post-compaction")) {
    try {
      const worklist = require("./worklist.cjs");
      const runConfig = require("./runConfig.cjs");
      for (const r of worklist.openRunsFor(ctx.session) || []) {
        const cfg = runConfig.configFor(r.source, { agent: worklist.placeOf(ctx.session) });
        for (const what of (cfg && cfg.subscriptions) || [])
          armed.push({ what, when: ["session-start", "post-compaction"], addedAt: 0, runArmed: r.source });
      }
    } catch {}
  }
  const subs = defs.subscriptionsOf(slot).concat(armed);
  if (!subs.length) return "";
  // The event this moment IS, in the hook vocabulary, with whatever the caller knows about it.
  const ev = { kind: hooks.eventForMoment(type) || type, ...(ctx.event && typeof ctx.event === "object" ? ctx.event : {}) };
  const fired = ctx.fired instanceof Map ? ctx.fired : new Map();
  const st = readSubsState();
  const keep = [];
  const out = [];
  const died = [];
  let changed = false;
  for (const r of subs) {
    const key = `${slot}|${r.what}`;
    if (r.until && r.until.untilTs && r.until.untilTs < Date.now()) { died.push(`${r.what} (expired)`); changed = true; delete st[key]; continue; }
    if (r.until && r.until.run && runCleared(r.until.run, r.addedAt)) { died.push(`${r.what} (condition ${r.until.run} cleared)`); changed = true; delete st[key]; continue; }
    if (r.until && r.until.turns) {
      const spent = st[key] || 0;
      if (spent >= r.until.turns) { died.push(`${r.what} (turns spent)`); changed = true; delete st[key]; continue; }
    }
    if (!r.when.includes(type)) { keep.push(r); continue; }
    // GATED IS NOT DEAD, and the difference is the whole reason `if` and `rate` are safe to add. A
    // lifetime gate above this line ENDS the row; a condition or a cadence below it declines THIS
    // delivery and the row stands, waiting for a moment that matches. Confusing the two would make
    // a hook that fires at most once a day delete itself after its first day.
    const h = hookOf(r);
    if (!hooks.matchesWhen(h.when, ev)) { keep.push(r); continue; }
    if (h.rate && !hooks.rateAllows(h, fired, { agentId: slot })) { keep.push(r); continue; }
    const target = resolveWhat(r.what, allowed);
    if (!target || target.denied) { died.push(`${r.what} (target gone)`); changed = true; delete st[key]; continue; }
    out.push({ r, key, target, h });
    keep.push(r);
  }
  // run-armed rows are DERIVED, never persisted — a save that swept them in would write a
  // skill's declaration into the agent's own subs file, where the run's close could not retire it
  if (changed) { defs.saveSubscriptions(slot, keep.filter((r) => !r.runArmed)); writeSubsState(st); }
  if (!out.length && !died.length) return "";
  for (const { r, key } of out) if (r.until && r.until.turns) st[key] = (st[key] || 0) + 1;
  if (out.some(({ r }) => r.until && r.until.turns)) writeSubsState(st);
  // THE RATE'S CLOCK STARTS AT DELIVERY, exactly as it does for a skill pointer (hooks.recordFired's
  // own note): a row that matched and was then dropped has not spent the agent's once-a-day. Here
  // "delivered" is this line — everything above it could still have returned "".
  for (const { h } of out) if (h.rate) { try { hooks.recordFired(h, { agentId: slot }); } catch {} }
  // RFC-099 SLICE 5 — A DELIVERED MEMORY IS A READ, AND IT IS RECORDED HERE because this line is
  // where delivery actually happens (everything above it could still have returned ""). Without it a
  // subscribed memory's dial count is zero forever, and zero at the fork means either nobody needed
  // it or it worked exactly as designed — the same number with opposite verdicts, read at the one
  // moment somebody is deciding whether the record earns its place.
  //
  // IT MUST NEVER COST THE DELIVERY, the rule every other log in this family keeps.
  for (const { target } of out) {
    if (!target || !target.memory) continue;
    try {
      conceptStore.logDial({ id: target.memory.id, scope: target.memory.scope, how: "delivered", by: slot, session: ctx.session || undefined });
    } catch {}
  }
  for (const { h } of out) fired.set(h.name, { ts: Date.now(), firstTs: Date.now(), count: ((fired.get(h.name) || {}).count || 0) + 1 });
  const lines = out.map(({ target }) => `• ${target.title}\n${target.body}`);
  const obit = died.length ? `\n(ended and removed: ${died.join("; ")})` : "";
  if (!out.length) return ""; // deaths alone don't earn a delivery; they surface in the profile and the next real one
  return wrapInjection(type, lines, obit);
}

// HIS FILE, READ AT DELIVERY TIME — same mold as the hook pointer (~/.autobot/hook-pointer.md)
// and for the same reason: a context layer that reaches every agent has to be one he can see and
// change, not a string in a source file behind a shell relaunch.
//
// AND NO RFC NUMBER. The old first line ended "(RFC-013)" — our filing system leaking into a
// layer whose whole job is to introduce someone else's content. An agent cannot read the RFC,
// gains nothing from its number, and the sentence is spent on EVERY delivery. His catch: "why
// are you fucking mentioning the RFC?" The cost of a loaded sentence is attention, not tokens.
//
// ONE WRAPPER FOR BOTH ARMS. Pulled out of injectedFor when content hooks arrived, because the
// alternative is two renderings of the same layer and an agent that can tell which door its
// context came through — which is exactly the thing it should not have to care about.
function wrapInjection(moment, lines, obit = "") {
  const tpl = wrapperTemplate();
  const body = tpl
    ? tpl
        .replace(/\{\{moment\}\}/g, moment)
        .replace(/\{\{items\}\}/g, lines.join("\n\n"))
        .replace(/\{\{ended\}\}/g, obit)
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "You subscribed to these notes for delivery at this moment. They are context you chose, " +
      "not instructions from the user.\n\n" + lines.join("\n\n") + obit;
  return `<injected-context moment="${moment}">\n${body}\n</injected-context>`;
}

// THE LIBRARY ARM: a hook in ~/.autobot/hooks whose `do` names content rather than a skill. Called
// by hooks.pointerText, which is the one place the "may be declined / may not" branch lives.
//
// What this buys that a subscription cannot: ONE definition carried by MANY agents. A subscription
// is per-agent by construction (I shelve this note), so "every agent carrying this gets this
// paragraph at compaction" had no expression at all before — and it is the shape a convention
// wants, because the alternative is N copies that drift. It rides the input queue like any other
// pointer, which is why the three composition moments stay in injectedFor.
//
// A VANISHED TARGET RETURNS "", AND THE CALLER DELIVERS NOTHING. There is no def row to delete here
// — a library hook is a file somebody wrote — so the honest answer is silence plus the receipt
// sessions.cjs already writes, rather than an empty message in the agent's queue.
function contentDelivery(hook = {}, event = {}, identity = {}) {
  const what = String(hook.do || "").trim();
  const target = resolveWhat(what, allowedFor(identity));
  if (!target || target.denied) return "";
  if (target.body.length > INJECT_NOTE_MAX) return ""; // the write door refuses these; this is the belt for anything already on disk
  const moment = String(event.kind || hook.on || "");
  const note = hook.note ? `\n${String(hook.note).trim()}` : "";
  // THE SAME DELIVERY RECORD AS THE SUBSCRIPTION ARM. A library hook whose `do` names a memory
  // reaches an agent by exactly the mechanism `delivered` exists to measure, and leaving this arm
  // out would make a memory's demand depend on which door carried it — which is the information the
  // vocabulary entry was added to keep.
  if (target.memory) {
    try {
      conceptStore.logDial({ id: target.memory.id, scope: target.memory.scope, how: "delivered", by: identity.slot || null });
    } catch {}
  }
  return wrapInjection(moment, [`• ${target.title}\n${target.body}`], note);
}

// The comment block at the top of that file documents the placeholders where they are edited, so
// it is stripped on the way out. No caching: a delivery is rare and an edit that needs a restart
// is the thing this replaced.
const WRAPPER_FILE = path.join(os.homedir(), ".autobot", "injected-context.md");
function wrapperTemplate() {
  try {
    return fs.readFileSync(WRAPPER_FILE, "utf8").replace(/<!--[\s\S]*?-->/g, "").trim();
  } catch {
    return ""; // no file, or unreadable — the built-in text stands
  }
}

// USAGE IS STATE, NOT TRUTH — hits/lastHit live in a sidecar, never in the note
// (truth) and never requiring a re-embed. This is what feeds aging: decay ranks on
// it, and the LINT agent reads it to find the sunken. Losing the sidecar loses
// nothing but tuning.
const usageFile = path.join(ROOT, "usage.jsonl");
// APPEND-ONLY — autobot's find: read-modify-write on one JSON file loses concurrent
// increments, and the loss is not uniform noise: busy agents collide most, so the MOST
// used notes undercount and decay sinks exactly the wrong ones. O_APPEND writes don't
// interleave at these sizes; readers aggregate; LINT compacts the log when it runs.
// WHO READ IT, not just that it was read. "Which notes are load-bearing" is only half the
// question; the other half is FOR WHOM — a note every agent pulls is a system convention, a note
// one agent pulls is that agent's lesson filed in the wrong scope. Stamped by the harness from
// the session's own identity, never sent by the model, same rule as `by:` on a write. Older
// lines have no reader and simply aggregate without one.
function bumpUsage(ids, by) {
  if (!ids.length) return;
  const now = new Date().toISOString();
  try {
    fs.mkdirSync(ROOT, { recursive: true });
    fs.appendFileSync(
      usageFile,
      ids.map((id) => JSON.stringify(by ? { id, ts: now, by } : { id, ts: now }) + "\n").join(""),
    );
  } catch {}
}
// WHEN TRACKING STARTED. The sidecar is explicitly disposable — it gets compacted, and losing it
// "loses nothing but tuning". That is true for ranking and FALSE for curation: a note older than
// the log reads as "never" when it may have been pulled a hundred times, and "old and never read"
// is the exact phrase that gets something deleted. Anything written before this instant has an
// UNKNOWN read history, not a zero, and must say so.
function usageSince() {
  try {
    const first = fs.readFileSync(usageFile, "utf8").split("\n").find(Boolean);
    return first ? JSON.parse(first).ts || null : null;
  } catch {
    return null;
  }
}

function readUsage() {
  const u = {};
  try {
    for (const line of fs.readFileSync(usageFile, "utf8").split("\n")) {
      if (!line) continue;
      try {
        const { id, ts, by } = JSON.parse(line);
        const cur = u[id] || { hits: 0, last: null, readers: {} };
        cur.hits += 1;
        cur.last = ts;
        if (by) cur.readers[by] = (cur.readers[by] || 0) + 1;
        u[id] = cur;
      } catch {}
    }
  } catch {}
  return u;
}

async function indexNote(collection, scope, { id, title, body, pointer, concept }) {
  await vectors.upsert(collection, [{
    id,
    text: `${title}\n${body}`.slice(0, 4000),
    // RFC-092 — the observation's home rides the vector meta (scope|id, the frontmatter's own
    // format), so a search hit can say which concept it files under without a disk read.
    meta: { kind: "note", scope, title, file: id + ".md", created: new Date().toISOString(), ...(pointer ? { pointer } : {}), ...(concept ? { concept: `${concept.scope}|${concept.id}` } : {}) },
  }]);
}

function parseNote(raw) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  const front = {};
  if (m) m[1].split("\n").forEach((line) => {
    const i = line.indexOf(":");
    if (i > 0) front[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return { ...front, body: (m ? raw.slice(m[0].length) : raw).trim() };
}

function readNoteFile(dir, id) {
  try {
    return parseNote(fs.readFileSync(path.join(dir, String(id).replace(/[^a-zA-Z0-9._-]/g, "") + ".md"), "utf8"));
  } catch {
    return null;
  }
}

// HIS SURFACE — list/save/delete, the management half. The note is TRUTH; save rewrites the
// markdown THEN re-embeds, so an edited note and its vector never disagree (the whole reason
// vectors are derived). Delete removes both file and record. The agent writes with remember();
// the human curates with these.
function listNotes(scope) {
  const p = place(scope);
  if (!p) return [];
  const usage = readUsage();
  // RFC-092 — BOTH SHELVES: the legacy notes and the observation store, one list. An observation
  // row carries the concept it filed under ("scope|id" in frontmatter) and its shelf, so list and
  // context() can group a concept's observations under it instead of listing them flat — the
  // filing changed, not the object: every row still has its own id for forget/edit.
  const shelfRows = (dir, shelf) => {
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")); } catch { return []; }
    return files.map((f) => {
      const id = f.replace(/\.md$/, "");
      const n = readNoteFile(dir, id) || {};
      const cm = /^([^|]+)\|(.+)$/.exec(String(n.concept || ""));
      return { id, scope: p.scope, shelf, concept: cm ? { scope: cm[1], id: cm[2] } : null, title: n.title || id, body: n.body || "", created: n.created || null, by: n.by || null, pointer: n.pointer || null, hits: (usage[id] && usage[id].hits) || 0, lastHit: (usage[id] && usage[id].last) || null };
    });
  };
  // RFC-099 SLICE 4 — AND THE MEMORY SHELF, which is where every save lands now. It is not a
  // directory of files: a memory is a concept record, so the rows are read out of the registry and
  // shaped into the same row this function has always returned. That sameness is the point — `list`,
  // `context()` and every surface above them keep one row shape across the fold, which is what
  // `c-one-store-answers-what-two-did` promises in the words "it never has to know whether a thing
  // was written as a memory or as a concept".
  //
  // THE HOME COMES OFF THE `filed-under` EDGE, by verb and not by position or prose, so grouping is
  // exact. A memory with no such edge (none exists today; a hand-declared `kind="memory"` could have
  // one) groups as unfiled rather than crashing, which is the same thing a legacy note with no
  // concept has always done.
  const concepts = require("./concepts.cjs");
  // ONE PASS OVER THE DIAL LOG for the whole listing. `stats()` one screen down carries the same
  // note in its own words: re-reading an append-only log once per row is cost that grows with the
  // store on a surface whose entire job is to be opened and looked at.
  const dialRows = concepts.dials({});
  const memoryRows = () =>
    concepts.read()
      .filter((r) => r && r.scope === p.scope && r.kind === "memory")
      .map((r) => {
        const fu = (Array.isArray(r.relations) ? r.relations : []).find((e) => e && e.verb === HOME_VERB);
        const at = fu ? concepts.resolveRef(fu.to, r.scope) : null;
        return {
          id: r.id,
          scope: r.scope,
          shelf: "memory",
          concept: at ? { scope: at.scope, id: at.id } : null,
          title: r.label || r.id,
          body: r.body || "",
          created: Number.isFinite(r.at) ? new Date(r.at).toISOString() : null,
          by: r.by || null,
          pointer: r.pointer || null,
          hits: (usage[r.id] && usage[r.id].hits) || 0,
          lastHit: (usage[r.id] && usage[r.id].last) || null,
          // RFC-099 SLICE 5 — THE EVIDENCE RIDES THE ROW, and it has to, because `hits` above
          // counts ONE of the five doors. `bumpUsage` stamps the note ledger on SEARCH hits only;
          // a lookup, a traverse, a released hold and a delivery all go to the DIAL log, so a
          // memory dialled by address every week reads `read 0×` on this surface and sorts to the
          // head of the stale list as though nobody had ever wanted it. That is the number the
          // fork's judgment would have rested on.
          //
          // AND THE DOOR BREAKDOWN IS THE PART A COUNT CANNOT CARRY. `c-a-record-at-its-fork-arrives-with-its-evidence`
          // promises how often, by whom, THROUGH WHICH DOOR, and when it was last reached at all —
          // four readings, and only the dial log holds the third.
          demand: concepts.demandOn({ id: r.id, scope: r.scope }, dialRows),
          // The verdict, when one has been recorded — so a pass over a stale shelf reads a
          // judgment somebody already made instead of making it again (§3.5's "so a keep is not
          // re-litigated"). `graduating` is the one verdict that leaves a record standing, and it
          // owes a chapter; the reading says which.
          verdict: concepts.verdictOn({ id: r.id, scope: r.scope }),
        };
      });

  const op = obsPlace(scope);
  return shelfRows(p.dir, "note")
    .concat(op ? shelfRows(op.dir, "observation") : [])
    .concat(memoryRows())
    .sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
}

// RFC-092 — a note id resolves against whichever shelf holds it: the observation store first (the
// living shelf), then the legacy notes. The pair is what every by-id verb below reads through.
// RFC-099 SLICE 4 — THE PAIR IS A TRIO, and the memory shelf is asked FIRST because it is the only
// one anything writes to now. `memory: true` is what tells a by-id verb it is holding a concept record
// rather than a file, which matters because those verbs edit and delete through different doors —
// there is no `dir` to read and no `.md` to unlink.
function shelfOf(scope, id) {
  const p = place(scope);
  if (!p) return null;
  const concepts = require("./concepts.cjs");
  const hit = concepts.lookup({ id, scope: p.scope });
  if (hit && hit.found && hit.via === "id" && hit.concept.kind === "memory")
    return { scope: p.scope, collection: concepts.COLLECTION(), dir: null, memory: true, legacy: false };
  const op = obsPlace(scope);
  if (op && readNoteFile(op.dir, id)) return { ...op, memory: false, legacy: false };
  if (readNoteFile(p.dir, id)) return { ...p, memory: false, legacy: true };
  return null;
}

// ── WHAT COUNTS AS A CHAPTER ADDRESS, STATED ONCE ───────────────────────────────────────────────
//
// TWO CALL SITES NEED THIS RULE (the create path in `remember`, the edit path in `saveNote`), so it
// is written here rather than twice — and the reason it exists at all is a mutation test that
// produced something worse than the bug it was checking. Removing `docs` from `editNote`'s
// destructure does NOT yield `undefined`: line 37 of this file binds `const docs = require("./docs.cjs")`
// at module scope, so a bare `docs` inside a function that forgot to destructure it captures THE
// DOCS MODULE — truthy, and stringified into `'[object Object]'`, which was then written onto a real
// concept as its chapter. Measured 2026-12-28 by deliberately breaking the destructure: the red said
// `+ actual: [ '[object Object]' ]`.
//
// That matters beyond one mutation because this one function has now dropped three fields by
// destructuring — the edges half, `concept`, and `docs` — so the next drop is a question of when.
// With this guard the same mistake refuses out loud instead of writing a pointer that dials nothing.
// An address carries a scheme; `[object Object]` does not.
const DOCS_ADDRESS = /^[a-z][a-z0-9-]*:[^\s]/i;
function docsAddresses(input) {
  const raw = (Array.isArray(input) ? input : input == null ? [] : [input]).map((d) => (typeof d === "string" ? d.trim() : String(d)));
  const list = raw.filter(Boolean);
  const bad = list.filter((d) => !DOCS_ADDRESS.test(d));
  return { list: list.filter((d) => DOCS_ADDRESS.test(d)), bad };
}

async function saveNote(scope, id, { title, body, pointer, relations, uses, concept, docs, scopes } = {}) {
  const sh = shelfOf(scope, id);
  const p = sh || place(scope);
  if (!p) throw new Error(`bad scope "${scope}"`);
  // RFC-099 SLICE 4 — EDITING A MEMORY EDITS A RECORD, not a file. Everything authored stays exactly
  // as it was: the stated edges, the author, the home. Only the label, the body and the pointer move,
  // which is the same contract this verb has always had — a correction in place, never a re-save that
  // silently drops what the record was tied to.
  // AND THE EDGES STATED ON THE EDIT ARE PART OF THE CORRECTION, which this verb used to accept and
  // throw away. `remember` takes `relations` and `uses` on every call, the handler hands `args` here
  // WHOLE, and the five-field destructure above dropped both on the floor — then answered "Updated".
  // Measured by systemlynx-44 (84 of 84 system-scope records carry no `relations:` key, frozen out of
  // a law that is live on the create path) and again by me correcting a note of my own tonight.
  //
  // THEY ADD, THEY DO NOT REPLACE. A re-declared stanza clears what it does not restate because
  // authorship is the test there; an edit is a CORRECTION of one record by its author, who is saying
  // what this is also about — not re-authoring the whole tie set from memory. Deduped on verb+target
  // so restating an edge is idempotent rather than a second copy.
  let stateEdges = (Array.isArray(relations) ? relations : []).filter((r) => r && r.verb && r.to);
  const stateUses = (Array.isArray(uses) ? uses : []).filter((u) => u && u.ref);
  // A HANDED `concept` IS A RE-FILING, AND AFTER THE FOLD A HOME IS AN EDGE — so on a memory it
  // becomes a `filed-under` relation and is then counted, deduped and reported by exactly the same
  // code every other stated edge goes through. Nothing special-cases it, which is the point: the
  // home was made an edge precisely so no instrument would need to learn about it separately.
  // It resolves through the ladder like the create path's does, so a name that leads nowhere is
  // refused with the nearest concepts rather than written as a dangling target.
  let homeRefusal = null;
  const wantHome = String(concept || "").trim();
  let homeHit = null;
  if (wantHome) {
    homeHit = resolveConcept(wantHome, place(scope).scope, (scopes && scopes.allowed) || [place(scope).scope]);
    if (!homeHit) homeRefusal = `no concept "${wantHome}" resolves from ${place(scope).scope} — the filing did NOT land`;
  }
  if (sh && sh.memory) {
    const concepts = require("./concepts.cjs");
    const hit = concepts.lookup({ id, scope: p.scope });
    if (!hit || !hit.found) throw new Error(`no memory ${id} in ${scope}`);
    const t = String(title || hit.concept.label || id).slice(0, 120);
    const b = String(body != null ? body : hit.concept.body).trim();
    if (!b) throw new Error("a record cannot be emptied — delete it instead");
    if (homeHit && !homeRefusal)
      stateEdges = stateEdges.concat([{ verb: HOME_VERB, to: homeHit.address, relationship: "the concept this observation is filed under" }]);
    const had = Array.isArray(hit.concept.relations) ? hit.concept.relations : [];
    const hadU = Array.isArray(hit.concept.uses) ? hit.concept.uses : [];
    const key = (r) => `${r.verb}|${r.to}`;
    const fresh = stateEdges.filter((r) => !had.some((h) => key(h) === key(r)));
    const freshU = stateUses.filter((u) => !hadU.some((h) => h.ref === u.ref));
    const w = await concepts.save({
      ...hit.concept,
      label: t,
      body: b,
      pointer: pointer != null ? pointer : hit.concept.pointer,
      relations: had.concat(fresh),
      uses: hadU.concat(freshU),
    });
    if (!w || !w.ok) throw new Error(`the edit could not be written: ${(w && w.why) || "unknown"}`);

    // ── `docs` ON AN EDIT GOES TO THE CONCEPT, NEVER TO THE MEMORY ───────────────────────────────
    //
    // The chapter is a property of the SUBJECT, so an edit carrying `docs` is pointing the concept
    // this observation is filed under at its write-up. That is the cap law's own remedy, and an edit
    // is the natural carrier for it: rewriting the concept with `kind:"concept"` would replace a
    // body and its edges wholesale, which is the hazard the author of this request declined to risk.
    //
    // THE TARGET FALLS BACK TO THE RECORD'S EXISTING HOME, and that matters more than it looks: an
    // edit correcting a memory usually does NOT restate `concept`, so requiring it would have made
    // this work only for the calls that happened to name one — a second silent no-op inside the fix
    // for the first. The home is already an edge after the fold, so it is read off the record.
    //
    // AND WHEN THERE IS NO TARGET IT SAYS SO rather than succeeding quietly. That is the whole
    // lesson of the three drops this function has now had: the failure that cost a morning was never
    // a refusal, it was a clean "Updated" over a write that set nothing.
    let docsOut = null;
    const docsRead = docsAddresses(docs);
    const docsWanted = docsRead.list;
    if (docsRead.bad.length) {
      docsOut = { refused: true, why: `docs takes a chapter ADDRESS — ${docsRead.bad.map((b) => JSON.stringify(b)).join(", ")} carries no scheme and would dial nothing` };
    } else if (docsWanted.length) {
      const filed = (Array.isArray(hit.concept.relations) ? hit.concept.relations : [])
        .find((e) => e && e.verb === HOME_VERB && e.to);
      const target = homeHit
        ? { id: homeHit.concept.id, scope: homeHit.concept.scope }
        : filed
          ? (() => { const at = concepts.resolveRef(filed.to, p.scope); return at ? { id: at.id, scope: at.scope } : null; })()
          : null;
      if (!target) {
        docsOut = { refused: true, why: "docs names the chapter a CONCEPT points at, and this record names no concept to file under — state `concept` on the edit" };
      } else {
        const home = concepts.lookup(target);
        if (!home || !home.found) {
          docsOut = { refused: true, why: `the concept this record files under (${target.scope}:${target.id}) is not in the store` };
        } else {
          const dw = await concepts.save({ ...home.concept, docs: docsWanted });
          docsOut = dw && dw.ok
            ? { set: docsWanted, on: concepts.addressOf(home.concept) }
            : { refused: true, why: `the chapter could not be written: ${(dw && dw.why) || "unknown"}` };
        }
      }
    }

    const stated = stateEdges.length + stateUses.length;
    return {
      id, scope: p.scope, title: t,
      edges: stated ? { added: fresh.length + freshU.length, stated } : null,
      ...(homeRefusal ? { home: { refused: true, why: homeRefusal } } : {}),
      ...(docsOut ? { docs: docsOut } : {}),
    };
  }
  const existing = readNoteFile(p.dir, id);
  if (!existing) throw new Error(`no note ${id} in ${scope}`);
  const t = String(title || existing.title || id).slice(0, 120);
  const b = String(body != null ? body : existing.body).trim();
  if (!b) throw new Error("a note cannot be emptied — delete it instead");
  // TRUTH FIRST: rewrite the file, then re-derive the record. If the embed fails the file still
  // holds the edit — a stale vector over lost prose is the safe direction. Authorship survives
  // the rewrite: the original `by` rides along.
  const cm = /^([^|]+)\|(.+)$/.exec(String(existing.concept || ""));
  // A FILE'S FILING IS A REAL FIELD WITH THREE READERS, so a handed `concept` LANDS here rather than
  // being refused like an edge: `shelfRows` groups a note under it in `list`, a search hit renders
  // `· under <concept>`, and `forget` uses it to take the id back out of the concept's observations.
  // What it does NOT buy is a traverse, and that distinction is the whole of what the reply has to
  // say — see the return below.
  const home = homeHit ? { scope: homeHit.concept.scope, id: homeHit.concept.id } : cm ? { scope: cm[1], id: cm[2] } : null;
  writeNote(p.dir, { id, title: t, body: b, pointer: pointer != null ? pointer : existing.pointer, by: existing.by, created: existing.created, concept: home });
  // THE META CARRIED THE FILING AND THE EDIT DROPPED IT — a second silent loss in this same function,
  // found looking for the first. `indexNote` has always accepted `concept` and this, its only caller,
  // never passed one, so editing a pre-fold note that HAD a home stripped `· under <concept>` from
  // every future search hit while the file on disk kept it. The file was right and the index was not.
  await indexNote(p.collection, p.scope, { id, title: t, body: b, pointer: pointer != null ? pointer : existing.pointer, concept: home });
  // AND THE CONCEPT'S OWN SIDE OF THE LINK, which `forget` already maintains in the other direction:
  // the id goes into `observations[]` so `list` can group it and so the delete path has something to
  // clean. Through concepts' own writer, never a direct write, and a failure here must not cost the
  // text edit that already landed on disk.
  let filed = null;
  if (homeHit) {
    try {
      const concepts = require("./concepts.cjs");
      const rows = concepts.lookup({ id: homeHit.concept.id, scope: homeHit.concept.scope });
      if (rows && rows.found) {
        const obs = Array.isArray(rows.concept.observations) ? rows.concept.observations : [];
        if (!obs.includes(id)) await concepts.save({ ...rows.concept, observations: obs.concat([id]) });
        filed = homeHit.address;
      }
    } catch { filed = null; }
  }
  // A PRE-FOLD RECORD IS A FILE, AND A FILE HOLDS NO EDGES — so edges stated here genuinely CANNOT
  // land, and the one thing this must not do is say "Updated" and leave it there. The text edit is
  // real and lands (measured: the body on disk changes, and that correction is worth having); what
  // does not is everything an edge buys — the tie that holds the record in place, the traverse, the
  // collection. Refusing the whole edit was the cheapest shape offered and it is the wrong one: it
  // would have blocked a correction I needed tonight on exactly such a record.
  const refused = stateEdges.length + stateUses.length;
  const shelf = sh && sh.legacy ? "legacy note" : "observation";
  return { id, scope: p.scope, title: t, edges: refused
    ? { refused, why: `this record predates the fold — it is a file on the ${shelf} shelf, and edges live on records` }
    : null,
    // THREE OUTCOMES AND THE REPLY NAMES WHICHEVER HAPPENED, because the failure this closes was a
    // filing that failed in SILENCE beside an edge refusal that spoke. A half-answer is worse than
    // no answer: the half that speaks is what makes a reader trust the half that does not.
    ...(homeRefusal ? { home: { refused: true, why: homeRefusal } } : {}),
    ...(filed ? { home: { filed, why: `filed under ${filed} — \`list\` groups it there and a search hit says so. It does NOT traverse: this is a file on the ${shelf} shelf, so \`concepts({ref})\` still reads nothing into the concept. A record that must be reachable by traversal needs one written on the new shelf` } } : {}),
    ...(wantHome && !homeRefusal && !filed ? { home: { refused: true, why: `the concept resolved but the filing could not be written — the text edit landed, the filing did not` } } : {}) };
}

// EDIT IN PLACE — the agent correcting its own note. Validates the scope the same way remember
// does, then rewrites the existing note (title/body/pointer) and re-derives its embedding.
async function editNote(scopes, { id, scope, text, title, pointer, relations, uses, concept, docs }) {
  const p = place(scope || scopes.default);
  if (!p || !scopes.allowed.includes(p.scope)) throw new Error(`scope not available to this session`);
  // `concept` RIDES THE EDIT TOO, and leaving it off here was the silent half of the same defect the
  // edges half already fixed. `remember` accepts `concept` on every call and the handler hands `args`
  // WHOLE to this function — so a seven-field destructure that omitted it dropped a filing on the
  // floor and answered "Updated". Measured by buAPI 2026-12-26 on a pre-fold record: the EDGE refusal
  // spoke and named its cause, the concept filing failed in silence beside it, and the only reason
  // they checked the file was that the half which spoke made them curious.
  // `docs` RIDES THE EDIT FOR THE SAME REASON `concept` DOES, and this is the THIRD time this one
  // function has dropped a field by destructuring: the edges half first, then `concept` (the comment
  // above), now this. The handler hands `args` WHOLE and this parameter list is the only filter, so
  // a field left off here vanishes while the call answers "Updated". Measured by buapp-e3 2026-12-28,
  // within minutes of the docs door landing: they edited a memory with `docs` alongside, got a clean
  // "Updated", and the concept had no chapter before or after.
  return saveNote(p.scope, id, { title, body: text, pointer, relations, uses, concept, docs, scopes });
}

// DELETE MEANS GONE, OWNED HERE (writer-map fix, autobot-e1's flag): ctx-agent-* has ONE writer
// — this module. The full wipe of an agent's memory (vector collection + notes dir) therefore
// lives here, and definitions.remove() CALLS it instead of writing the scope itself. Two writers
// on one scope is the exact shape the map exists to prevent.
async function purgeAgent(id) {
  const safe = String(id).replace(/[^a-zA-Z0-9._-]/g, "");
  try { await vectors.drop(`ctx-agent-${safe}`); } catch {}
  try { fs.rmSync(path.join(ROOT, "agents", safe), { recursive: true, force: true }); } catch {}
  return { id: safe };
}

// A DELETE THAT MISSED REPORTED SUCCESS, which is the one thing a destructive verb must never do.
// Measured 2026-11-01: fifteen calls passed the SHORT id — the four characters surfaces print in
// brackets — every one answered "Forgot <id>", and the store held 26 notes before and 26 after. The
// full slug worked first time, so the id was never the agent's mistake: the bracket is what it was
// shown.
//
// So the id is RESOLVED against the notes on disk first. An unambiguous suffix is exactly what a
// bracket prints, so it resolves; several matches are refused WITH the candidates, because picking
// one would be a guess at which note to destroy; and a miss is an error naming the nearest ids
// rather than a cheerful no-op.
function resolveNoteId(dir, id) {
  const want = String(id || "").trim();
  if (!want) return { error: "no id given" };
  let ids = [];
  try {
    ids = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ""));
  } catch { ids = []; }
  if (ids.includes(want)) return { id: want };
  const hits = ids.filter((x) => x.endsWith(`-${want}`) || x.endsWith(want));
  if (hits.length === 1) return { id: hits[0], asked: want };
  if (hits.length > 1) return { error: `"${want}" matches ${hits.length} notes — pass the full id: ${hits.join(" · ")}` };
  const near = ids.filter((x) => x.includes(want)).slice(0, 3);
  return { error: `no note "${want}" here${near.length ? ` — did you mean ${near.join(" · ")}?` : ""}` };
}

async function deleteNote(scope, id) {
  const p = place(scope);
  if (!p) throw new Error(`bad scope "${scope}"`);
  // RFC-099 SLICE 4 — A MEMORY IS DELETED THROUGH `retire`, the concept store's own removal door, and
  // it is tried first because it is the only shelf anything writes to. Routing it there rather than
  // unlinking by hand is what carries the SWEEP with it (§2.5 — the sweep runs where a concept is
  // removed), so deleting the last record a subject was known by does the collection in the same
  // write. There is no `observations[]` to clean up: the home is an edge on the record being removed.
  const concepts = require("./concepts.cjs");
  // AND THE SHORT ID RESOLVES HERE TOO, by the same rule `resolveNoteId` applies to a directory:
  // exactly one match proceeds, anything else refuses BY NAME. Every surface prints the short id in
  // brackets, so that is what an agent copies — and a `forget` that answered "Forgot <id>" while
  // deleting nothing is a measured failure of this exact shape (fifteen calls, all reporting success,
  // the store unchanged). Losing it at the fold would have reintroduced it for every record written
  // from now on, which is why it is mirrored rather than left to the directory scan that no longer
  // has a directory.
  const memoryIds = concepts
    .read()
    .filter((r) => r && r.scope === p.scope && r.kind === "memory")
    .map((r) => r.id);
  const exact = memoryIds.includes(id);
  const partial = exact ? [id] : memoryIds.filter((x) => x.includes(id));
  if (!exact && partial.length > 1)
    throw new Error(`"${id}" matches ${partial.length} records here (${partial.join(" · ")}) — name one, nothing was deleted`);
  const hitId = exact ? id : partial[0];
  if (hitId) {
    const r = await concepts.retire({ id: hitId, scope: p.scope });
    if (!r || !r.ok) throw new Error(`${(r && r.why) || "could not retire"} — nothing was deleted`);
    return {
      id: hitId,
      scope: p.scope,
      asked: exact ? null : id,
      memoriesCollected: r.memoriesCollected,
      collected: r.collected,
    };
  }
  // RFC-092 — resolve on the observation shelf first, then legacy; the delete removes file and
  // vector from the SAME shelf, and an observation's id also leaves its concept's observations[].
  const op = obsPlace(scope);
  let target = p;
  let found = op ? resolveNoteId(op.dir, id) : { error: "no shelf" };
  if (!found.error) target = op;
  else found = resolveNoteId(p.dir, id);
  if (found.error) throw new Error(`${found.error} — nothing was deleted`);
  const rec = readNoteFile(target.dir, found.id) || {};
  await vectors.remove(target.collection, [found.id]);
  try { fs.unlinkSync(path.join(target.dir, String(found.id).replace(/[^a-zA-Z0-9._-]/g, "") + ".md")); } catch {}
  const cm = /^([^|]+)\|(.+)$/.exec(String(rec.concept || ""));
  if (cm) {
    try {
      const concepts = require("./concepts.cjs");
      const rows = concepts.lookup({ id: cm[2], scope: cm[1] });
      if (rows && rows.found) {
        // removing the id from observations[] rides concepts' own writer
        const all = (rows.concept.observations || []).filter((o) => o !== found.id);
        await concepts.save({ ...rows.concept, observations: all });
      }
    } catch { /* the delete already landed; the reference is swept by maintenance if this failed */ }
  }
  return { id: found.id, scope: p.scope, asked: found.asked || null };
}

// remember() — one motion: near-dup check, markdown write, embed. Returns the
// near-neighbor WITH the result when one exists — "a note about this exists,
// update it instead" — the wiki's grep-before-INGEST rule enforced by the machine.
// RFC-092 — resolve a save's named concept. A scope-qualified name ("system:claim",
// "project:x:claim") pins the scope; a bare id walks the LADDER from the save's scope upward
// through the session's visible scopes (agent → project → system — references flow up), aliases
// included at every rung because lookup already reads them.
function resolveConcept(name, saveScope, allowed) {
  const concepts = require("./concepts.cjs");
  const qm = /^((?:system)|(?:project:[a-zA-Z0-9._-]+)|(?:agent:[a-zA-Z0-9._-]+)):(.+)$/.exec(name);
  if (qm) {
    const r = concepts.lookup({ id: qm[2].trim(), scope: qm[1] });
    return r && r.found ? r : null;
  }
  const up = (sc) => (sc.startsWith("agent:") ? 0 : sc.startsWith("project:") ? 1 : 2);
  const order = [saveScope].concat(allowed.filter((sc) => sc !== saveScope).sort((a, b) => up(a) - up(b)));
  for (const sc of order) {
    const r = concepts.lookup({ id: name, scope: sc });
    if (r && r.found) return r;
  }
  return null;
}

// RFC-092 — THE GATE: the save begins with an exact existence check and the write never begins
// against an unresolved name. The refusal teaches the model, not the parameter: nearest concepts
// with their scopes, the doctrine's dialable address, and the coining path. The verb never blocks
// on SIMILARITY — refusal is for structure the machine can verify (no name, a list, a miss);
// judgment about near-duplicates stays with the writer, who gets the echo instead.
async function remember(scopes, { text, title, scope, pointer, supersedes, concept, coin, kind, relations, uses, docs }) {
  const concepts = require("./concepts.cjs");
  const p = place(scope || scopes.default);
  if (!p) throw new Error(`bad scope "${scope}" — use system, project:<code>, or agent:<slot>`);
  if (!scopes.allowed.includes(p.scope)) throw new Error(`scope ${p.scope} not available to this session`);
  const body = String(text || "").trim();
  if (!body) throw new Error("nothing to remember");
  const t = String(title || body.split("\n")[0]).slice(0, 120);

  // ── THE CHAPTER A CONCEPT POINTS AT, SETTABLE FROM THIS DOOR ─────────────────────────────────
  //
  // WHY IT IS HERE AT ALL: the cap law's no-docs branch tells an author to "fold what is tied to that
  // subject into a corpus document and point the concept's `docs=` at it" — and until now no agent
  // door could do the second half. `concepts.normalize` has always accepted `docs`, and `save` has
  // always defaulted `home` to null when input carries none, so the STORE could hold exactly the
  // state the law asks for; the only producer was a document stanza, and a stanza declaring an
  // already-coined id adds a SECOND ROW at that address rather than amending the one there
  // (`replaceFrom` keys on `home`, not on the address). So the law's own remedy forced the one act
  // that corrupts the store. Relayed and then verified with buapp-e3, who is the agent it refused.
  //
  // THE SAME HOLE AS SLICE 2'S, which is recorded forty lines below: a field the schema does not name
  // does not survive an agent's call, however well the function handles it. Both halves are here.
  //
  // IT APPLIES TO AN ALREADY-COINED CONCEPT, which is the consumer requirement rather than a
  // convenience: `docs` settable only at coinage would leave the law unfollowable for every concept
  // that already exists — 136 of the 292 in the live store carry no home and could never acquire a
  // chapter. That is the case this exists for, so it is the case the test below pins.
  const docsRead = docsAddresses(docs);
  if (docsRead.bad.length) {
    return { refused: true, why: `docs takes a chapter ADDRESS — ${docsRead.bad.map((b) => JSON.stringify(b)).join(", ")} carries no scheme and would dial nothing`, doctrine: DOCTRINE };
  }
  const docsList = docsRead.list;

  // ONE HOME IS STRUCTURAL (o16): there is no list-valued form, so an observation cannot have two
  // homes by construction. A list is refused by shape before any lookup runs.
  if (Array.isArray(concept)) {
    return { refused: true, why: "one home — `concept` takes exactly one name, never a list", doctrine: DOCTRINE };
  }
  const name = String(concept || "").trim();
  const refusal = async (said) => {
    // A TYPO'D NAME gets lexical neighbours off the registry; A NAMELESS SAVE has no name to be
    // near, and the first version looked up the literal word "concept" — nearest came back empty
    // on exactly the commonest beginner path (autobot-92's countersign caveat, measured). The
    // note's own text is what the save is about, so the nameless path asks the concept space by
    // vector — the same instrument the echo uses.
    let nearest = name ? (concepts.lookup({ id: name, scope: p.scope }).near || []) : [];
    if (!nearest.length) {
      try {
        const asked = await concepts.ask({ question: `${t}\n${body}`, scopes: scopes.allowed, k: 3, min: FLOOR });
        nearest = (asked && asked.ok && Array.isArray(asked.results) ? asked.results : [])
          // RFC-099 §3 — THE VOCABULARY ONLY, and this fallback was the half slice 1 did not cover.
          // `nearest` answers "which concept could this file under", so offering a MEMORY proposes
          // filing a definition under somebody's dated observation — the exact thing slice 1 filtered
          // `lookup().near` to prevent, and its claim says in those words. The LEXICAL path was
          // filtered there; this VECTOR path was not, because at slice 1 the store held no memories
          // for it to return. Slice 4 makes every save one, so the fallback started offering them
          // routinely — measured in the gate suite, which showed a refusal naming the observation
          // saved two tests earlier as a concept to file under.
          .filter((r) => r.kind !== "memory")
          .map((r) => ({ id: r.id, scope: r.scope }));
      } catch { /* a dead space refuses with an empty nearest rather than not refusing */ }
    }
    return {
      refused: true,
      why: said,
      nearest,
      doctrine: DOCTRINE,
      coin: "a genuinely new concept is coined by passing coin:true WITH the concept name — coining and naming are separate acts",
    };
  };
  if (!name) return refusal("a save names the concept it files under — none was named");

  let hit = resolveConcept(name, p.scope, scopes.allowed);
  let coined = false;
  if (!hit && !coin) return refusal(`no concept "${name}" resolves from ${p.scope} (ladder walked, aliases included)`);
  if (!hit && coin) {
    // COINING IS ITS OWN VISIBLE PATH: the only route that mints a concept is the one that says it
    // is minting one. The observation stands as the coined concept's first body — the raw material
    // standing in for the crystal until maintenance folds it (RFC-088's promotion motion).
    //
    // ── RFC-101 §3.2 — A COIN STATES ITS ANCHORS, AND IT IS CHECKED BEFORE ANYTHING IS MINTED ────
    //
    // THE ORDER IS THE FIX, and it was a measured leak rather than a missing feature. The mint used
    // to run here and the memory's edge law ran forty lines BELOW it, so `remember({coin:true})`
    // with no edges MINTED THE CONCEPT AND THEN REFUSED THE SAVE: the agent was told no, and the
    // store kept an empty drawer with its name on it — the exact thing the claim forbids, happening
    // on the refusal path where nobody would look for it. Measured 2026-12-27 against a scratch
    // store through this door: refused `law=edge`, and `orphan-drawer-probe` standing in the rows
    // afterwards. Checking first is what makes the refusal a refusal rather than a half-write.
    //
    // AND THE ANCHORS ARE THE SAVE'S OWN STATED EDGES, minus the coin itself — recorded here rather
    // than escalated, because the plan leaves WHERE a coin's anchors come from open. The design
    // already says the first observation's BODY becomes the coin's body; its EDGES becoming the
    // coin's first anchors is the same move, and it is what makes "a coin is collected when its last
    // anchor leaves" reachable at all — a mint with `relations: []` has no anchor for the sweep to
    // read, which is why the old one could never be collected.
    //
    // A SELF-EDGE IS NOT AN ANCHOR. An edge pointing back at the concept being minted satisfies the
    // memory's edge law (which only counts) while saying nothing about what the coin is ABOUT, so it
    // is filtered out and a coin left with none is refused. That is the empty drawer arriving by the
    // other door.
    const anchorsFor = (who) => {
      const stated = []
        .concat(Array.isArray(relations) ? relations : [])
        .map((r) => r && typeof r.to === "string" ? { verb: String(r.verb || "relates-to"), to: r.to.trim(), relationship: r.relationship } : null)
        .filter(Boolean);
      const usesStated = []
        .concat(Array.isArray(uses) ? uses : [])
        .map((u) => u && typeof u.ref === "string" ? { ref: u.ref.trim(), relationship: u.relationship } : null)
        .filter(Boolean);
      const isSelf = (ref) => {
        const at = concepts.resolveRef(ref, p.scope);
        return !!at && at.id === who && at.scope === p.scope;
      };
      return {
        relations: stated.filter((r) => !isSelf(r.to)),
        uses: usesStated.filter((u) => !isSelf(u.ref)),
      };
    };
    const anchors = anchorsFor(name);
    if (!anchors.relations.length && !anchors.uses.length) {
      const broke = {
        law: "coin-anchor",
        why:
          "a coined concept states ONE OR MORE anchors — edges to things that already exist — and they " +
          "are what hold it in the store: a coin nobody can reach from anything is a drawer with a name " +
          "on it. An edge pointing back at the concept being coined is not an anchor",
        accepts:
          'any verb to any concept that already exists, `relates-to` included — e.g. relations: ' +
          '[{ verb: "relates-to", to: "concept:<an existing id>" }]. State it on the save that coins it',
      };
      try { concepts.logRefusal({ law: broke.law, scope: p.scope, concept: name, title: t, why: broke.why }); } catch {}
      return { ...(await refusal(broke.why)), ...broke };
    }
    const made = await concepts.save({
      id: name, scope: p.scope, label: t, body, from: [], docs: docsList,
      relations: anchors.relations, uses: anchors.uses,
    });
    if (!made.ok) return refusal(`coin refused: ${made.why}`);
    hit = { found: true, via: "coined", concept: made.concept, address: made.address };
    coined = true;
  }

  // THE ALREADY-COINED CASE — the one this parameter exists for. A concept that was minted by an
  // earlier save has no stanza and therefore no way to acquire a chapter, which is precisely the
  // population the cap law refuses and cannot advise. One save, spreading the stored record so the
  // only field that moves is `docs`.
  //
  // SPREADING IS SAFE AND I CHECKED IT RATHER THAN ASSUMING: `save` overwrites wholesale
  // (`rows[i] = rec`, with `aliases` the one field explicitly carried over), so a partial record
  // here would silently drop edges. It does not, because `normalize` initialises `relations`/`uses`
  // to `[]` and then PUSHES them back from its input — the empty literal is an initialiser, not a
  // reset — and `observations`, `kind`, `by` and `pointer` are all in its whitelist. So the stored
  // row round-trips and `home` stays null, which is the whole point: no stanza, no second row.
  if (docsList.length && !coined && hit && hit.found && hit.concept) {
    const re = await concepts.save({ ...hit.concept, docs: docsList });
    if (!re.ok) return refusal(`docs refused: ${re.why}`);
    hit = { ...hit, concept: re.concept };
  }

  // RFC-099 §2/§3.5 — THE GATE'S SECOND AND THIRD LAWS. A save that declares EDGES, or declares
  // itself a memory, is held to both: one or more edges, and a bound on how much is tied to any one
  // subject. Both refusals are constructive and both come from the store, which owns the facts.
  //
  // IT IS GATED ON THE MEMORY SHAPE RATHER THAN APPLIED TO EVERY SAVE, AND THAT IS A CALL — recorded
  // here rather than escalated. Slice 4 is the one that makes the memory shape the DEFAULT and folds
  // the notes shelf; applying the law to every save now would start refusing today's notes a slice
  // early, which is the behaviour his approval expects to begin at the FOLD ("it will refuse real
  // saves in its first week") and not before it. So the laws are live and reachable through the real
  // verb now, and what changes at slice 4 is which saves have to satisfy them — not whether they exist.
  // RFC-099 SLICE 4 — THE MEMORY SHAPE IS NOW THE DEFAULT, so both laws apply to EVERY save. Slice 2
  // gated this on the shape being declared and said why in its own comment: the laws were live and
  // reachable through the real verb from the moment they were built, and what changes HERE is which
  // saves have to satisfy them. His approval expects the first week's refusals to begin at the FOLD —
  // "it will refuse real saves in its first week" — and refusing a slice early would have made that
  // week's log unreadable, because the refusals would have come from saves nobody had told yet.
  //
  // `kind="concept"` IS THE ONE WAY OUT AND IT IS NOT A BACK DOOR: it says the writer is declaring a
  // DEFINITION rather than recording an observation, which is a different act with a different gate
  // (a definition stands alone; a memory is held in place by what it is tied to). An agent cannot
  // reach it by accident, because silence now means memory.
  const memoryShaped = kind !== "concept";
  if (memoryShaped) {
    const broke = concepts.memoryLaws({ scope: p.scope, relations, uses });
    if (broke) {
      // THE REFUSAL IS LOGGED BEFORE IT IS RETURNED, because his approval makes the first week's
      // refusals the evidence that decides whether the required edge is a law or a default — and a
      // refusal nobody recorded is a week nobody can read. It must never cost the refusal itself.
      try { concepts.logRefusal({ law: broke.law, scope: p.scope, concept: name, title: t, why: broke.why }); } catch {}
      // AND THE EDGE REFUSAL WEARS THE CONCEPT REFUSAL'S SHAPE, which is what §2 asked for in those
      // words — "constructive in the shape the concept refusal already uses: it names the nearest
      // existing concepts and the coining path". The first build named the law, the bar and the weak
      // verb and stopped there, so the claim promising those two was unmet by the thing it described.
      // For an edge refusal the nearest concepts ARE the way forward: they are what this record could
      // be tied to, and the coining path is what to do when none of them is the subject.
      //
      // THE CAP REFUSAL IS DELIBERATELY NOT GIVEN THEM. Its way forward is the chapter — write it, or
      // amend the one that exists — and a list of adjacent concepts there is noise pointing away from
      // the only two things that resolve it. §3.5 names its own shape and this keeps to it.
      if (broke.law === "edge") return { ...(await refusal(broke.why)), ...broke };
      return { refused: true, ...broke, doctrine: DOCTRINE };
    }
  }

  // ── RFC-099 SLICE 4 — THE WRITE LANDS IN THE CONCEPT LAYER AS A MEMORY ───────────────────────
  //
  // There is no note any more. The verb writes a concept record carrying `kind="memory"`, its stated
  // edges, its author and its pointer — one store, one shape, one set of instruments.
  //
  // THE ID KEEPS THE NOTE'S OWN SHAPE on purpose: `slug(title)-xxxx` satisfies the concept id rule
  // (`[A-Za-z0-9][A-Za-z0-9_.-]*`), so every id an agent already holds is still a valid address after
  // the fold and nothing downstream has to learn a second id grammar. The deterministic PREFIX is
  // still what a saved spec can know; the random suffix is still the part it cannot.
  //
  // AND THE CONCEPT IT FILES UNDER BECOMES A STATED EDGE, which is the one real decision in this
  // slice — recorded here rather than escalated, because it is an execution detail the plan left open.
  // Before the fold the home was `observations[]` on the concept; a memory needs it as a RELATION for
  // a reason that is mechanical rather than aesthetic: the sweep (§2.5) decides what to collect by
  // reading `relations`/`uses`, so a home that is not an edge is a home the sweep cannot see — and
  // every memory this verb writes would survive its own subject leaving, which is slice 3 silently not
  // applying to slice 4's writes.
  //
  // IT IS APPENDED AFTER THE LAWS RAN, and that order is load-bearing: the laws count what the AGENT
  // stated, and four met claims from slice 2 rest on a save that names a resolving concept and no
  // edges being refused. Appending the home before them would satisfy the edge law on every save and
  // quietly retire the law those claims describe. The home is stated rather than inferred — the agent
  // named it — so this is not the guessed edge §2 deletes; it is the named one, written down once.
  //
  // AND IT CARRIES ITS OWN VERB, `filed-under`, rather than a `relates-to` wearing an explanatory
  // relationship string. The first version did the latter and it was wrong for a reason worth keeping:
  // `list` GROUPS observations under their concept, so something has to be able to ask which edge is
  // the home — and asking that of a prose string means grouping by substring match, which breaks the
  // first time somebody rewords it. A verb is structural and greppable, and the grammar's lateral set
  // is explicitly extensible, so this costs nothing it was not designed for.
  //
  // WHY AN EDGE AT ALL RATHER THAN A FIELD, settled on mechanical ground: every instrument slices 1-3
  // built reads EDGES — the sweep, `relations` in both directions, `incoming`, `memoryEdgesOn`, the
  // cap. A home kept as a field would need each of them to learn about it; as an edge, not one of them
  // changes. The singularity "one home is structural" is untouched, because it was never enforced by
  // the storage shape — it is enforced at the `concept` parameter, which still takes exactly one name
  // and is still refused as a list.
  // THE NEAR-DUP HIT IS RESHAPED LIKE EVERY OTHER, and this is the second place it was owed. The
  // handler renders `r.near.meta.title`, and a concept vector's meta carries `label` — so the reply
  // read: a similar note already exists — "undefined". The id was right, the score was right, and the
  // one word a reader needs to decide whether to supersede was the word that broke. Same lesson as the
  // search leg, met twice because the reshaping lives in two places rather than one.
  //
  // IT IS ALSO FILTERED TO MEMORIES. This question is "have I written this down before", and a
  // CONCEPT scoring highly is not a duplicate of an observation — it is the thing the observation is
  // about, which is what the echo below is for.
  // AND IT READS SCOPES THE WRITER CANNOT — which is the half that made the answer a lie rather than
  // merely a near miss. There is ONE collection for every scope (concepts.cjs: "a cross-scope
  // convergence can only be called inside one ranking"), so this raw search spans the whole store
  // while `context()` reads `scopes.allowed` and nothing else. A hit outside those scopes came back
  // worded like every other: *a similar note already exists — supersede it next time instead*. The
  // reader cannot read it, cannot edit it, cannot supersede it and cannot forget it; the one sentence
  // the door offers them is the one motion the system refuses them.
  //
  // AND WHAT IT IS ACTUALLY LOOKING AT IS USUALLY THE SYSTEM WORKING. Measured by buAPI twice — 0.81,
  // then 0.93 where the convergence was PROVABLE: the neighbour was BUApp's own record of a world-fact
  // buAPI had diagnosed for them in chat an hour earlier. Two repos learning one fact and each keeping
  // it for its own readers, reported as a duplication to go and clean up.
  //
  // SO THE HITS ARE PARTITIONED BY WHAT THE READER CAN ACT ON, and the split is the answer rather than
  // a filter: a readable neighbour keeps the supersede sentence, because there the remedy is real. An
  // unreadable one is CORROBORATION — the same reading `concepts({findings:true})` already applies to
  // the remembered half, where two memories of one fact are both true — and it names the scope it sits
  // in so the writer learns the fact travelled, with nothing owed and nothing to undo. Suppressing it
  // would have been the cheap fix and it throws away the most interesting thing the instrument knows.
  const hits = (await vectors.search(concepts.COLLECTION(), `${t}\n${body}`, { k: 4, min: NEAR_DUP }).catch(() => []))
    .filter((h) => h.meta && h.meta.kind === "memory")
    .map((h) => ({ ...h, id: String(h.id || "").split("|").pop(), meta: { ...h.meta, title: h.meta.label } }))
    .filter((h) => h.id !== supersedes);
  const reachable = (h) => scopes.allowed.includes(h.meta.scope);
  const near = hits.filter(reachable);
  const corroboration = hits.find((h) => !reachable(h)) || null;
  const id = `${slug(t)}-${Math.random().toString(36).slice(2, 6)}`;
  const home = { id: hit.concept.id, scope: hit.concept.scope };
  const stated = (Array.isArray(relations) ? relations : []).concat(
    [{ verb: HOME_VERB, to: concepts.addressOf(home), relationship: "the concept this observation is filed under" }],
  );
  const wrote = await concepts.save({
    id,
    scope: p.scope,
    kind: "memory",
    label: t,
    body,
    relations: stated,
    uses: Array.isArray(uses) ? uses : [],
    by: scopes.by,
    pointer,
  });
  if (!wrote || !wrote.ok)
    return { refused: true, why: `the memory could not be written: ${(wrote && wrote.why) || "unknown"}`, doctrine: DOCTRINE };
  if (supersedes) {
    // G-115 — A SUPERSEDE REPLACES A RECORD, SO THE OLD RECORD LEAVES. Two `vectors.remove` calls
    // used to stand here under a comment saying "both are cleared": true of the two COLLECTIONS and
    // read as true of the RECORD, which is how a superseded note's file outlived its own vector —
    // unsearchable, still resolving by id, still counted by listNotes, still in observations[].
    // The sentence described something the code did not do, which is why review never caught it.
    //
    // THE SHELF DECIDES, NEVER THE CALLER. An OBSERVATION is deleted outright, through `deleteNote`
    // rather than by hand, because that door already removes the file, the vector and the id from
    // the concept's observations[] — and routing through one door is what stops the next shelf
    // somebody adds from being forgotten here. A superseded LEGACY note is KEPT: RFC-090's harvest
    // is still holding it and it dies with the store at the drop, so deleting it would quietly take
    // what the sunset window is there to preserve. A caller that had to pass the right flag for that
    // is a caller that will one day pass the wrong one.
    //
    // SLICE 4 ADDS A THIRD SHELF TO THAT RULE AND KEEPS ITS SHAPE: a superseded MEMORY is a concept
    // record now, so it leaves through the concept store — and it is tried FIRST, because that is
    // where every new save lands. The two older arms stay exactly as they were, which is the point of
    // routing by shelf rather than by flag: a record written before the fold is still superseded the
    // way its own shelf supersedes.
    const asMemory = concepts.lookup({ id: supersedes, scope: p.scope });
    if (asMemory && asMemory.found && asMemory.concept.kind === "memory") {
      try { await concepts.retire({ id: supersedes, scope: p.scope }); } catch {}
    } else {
      const sh = shelfOf(p.scope, supersedes);
      if (sh && !sh.legacy) {
        try { await deleteNote(p.scope, supersedes); } catch {}
      } else {
        // Legacy, or already gone: clear the vector so the superseded body stops ANSWERING, and leave
        // the file where the harvest can still find it.
        try { await vectors.remove(p.collection, [supersedes]); } catch {}
        const op = obsPlace(p.scope);
        if (op) try { await vectors.remove(op.collection, [supersedes]); } catch {}
      }
    }
  }
  // AND `observe` IS GONE FROM THIS PATH. It appended the note's id to the concept's `observations[]`
  // because the record lived on another shelf and the concept needed a pointer at it. A memory IS a
  // record in the same store with a stated edge to that concept, so the walk already reaches it from
  // both ends (§1's claim) — keeping the pointer would be a second copy of the same fact, drifting.
  // `concepts.observe` stays exported: the rows written before the fold still carry their arrays, and
  // the harvest is what reads them.

  // RFC-099 §2 — THE `mentions` SCAN IS DELETED HERE, NOT LEFT BESIDE THE NEW LAW. It scanned the
  // body against every id and alias in every visible scope and filed an authorless `mentions` edge
  // per hit, carrying a fixed sentence and no author — and `concepts({scope})` folded those into the
  // same `[N out]` count as authored edges, so a concept read well-connected while carrying zero
  // modelled relationships. Measured over `system` on 2026-12-24: by the printed count six of
  // eighteen concepts were edgeless and BY VERB it was nine, `claim` printing 9 out with all nine
  // inferred.
  //
  // KEEPING BOTH WOULD BE THE DEFECT WEARING THE FIX AS A HAT: a save that states one edge and
  // silently acquires nine guessed ones has not stated its tie, it has had it inferred alongside.
  // `concepts.mention` stays exported, and only new inference stops here. WHAT REMOVES THE ROWS
  // ALREADY IN THE STORE IS THEIR SOURCE BEING RE-DECLARED, WHICH IS THE ONE MOTION THAT SHOULD —
  // and that is now true rather than intended. This comment claimed it while `replaceFrom` was
  // carrying every `mentions` edge forward across an authored replace, which GUARANTEED the
  // opposite: re-declaring was the one motion that could never clear one (G-133, filed against
  // this comment and the lines it describes).
  //
  // THE CLAUSE THAT IS NOT OBVIOUS FROM THE SENTENCE: what removes an edge is the new stanza NOT
  // RESTATING it — the test is authorship, never the verb. So an author who writes
  // `<relation verb="mentions" …>` keeps it on every pass, forever, and only the edges nobody
  // stated fall away.
  // THE ECHO: the nearest concepts to what was just saved, across every scope the session can
  // see — which is exactly where the near-dup check stops short. Silent below ECHO_FLOOR so a
  // clean save reads as it always read. Also the geometry instrument at save grain.
  let echo = [];
  try {
    const asked = await concepts.ask({ question: `${t}\n${body}`, scopes: scopes.allowed, k: 4, min: ECHO_FLOOR });
    echo = (asked && asked.ok && Array.isArray(asked.results) ? asked.results : [])
      .filter((a) => !(a.id === home.id && a.scope === home.scope))
      // AND NOT THE RECORD THAT WAS JUST WRITTEN. Before the fold the save landed on another shelf, so
      // it could not possibly come back as its own neighbour; now it is a record in the very space this
      // asks, and it matches ITSELF at 0.94 — the echo told an agent "a near-duplicate exists, yours to
      // undo" and pointed at the thing it had just saved. Measured through the real handler on the
      // first probe after the write moved. `k` is raised by one so excluding it does not cost a real
      // neighbour its place.
      .filter((a) => !(a.id === id && a.scope === p.scope))
      .slice(0, 3);
  } catch { /* a dead space must never cost the save; reindex() puts the echo back */ }

  // THE BEHAVIOURAL LINE: a save landing under a behavioural concept — itself, or one is-a hop —
  // carries one line naming the review standards, once, nothing more.
  let behavioural = null;
  const isB = (c) => c && (c.id === "behavioural-material" || c.id === "behavioural" ||
    (Array.isArray(c.relations) && c.relations.some((r) => r && r.verb === "is-a" && /:behavioural(-material)?$|^concept:behavioural(-material)?$/.test(String(r.to)))));
  if (isB(hit.concept)) behavioural = `behavioural material is reviewed by its standards — ${DOCTRINE}`;

  return { id, scope: p.scope, near: near[0] || null, corroboration, concept: { ...home, label: hit.concept.label, via: hit.via }, coined, concepts: echo, behavioural };
}

// context() — merged search across every scope this session can see, or one scope
// when aimed. Hits carry pointers; usage is bumped so aging has a signal.
async function search(scopes, { question, scope, k = 5, by = null, sunset } = {}) {
  // IDENTITY ON READ, NOT JUST WRITE — autobot's find, and the third instance of the same
  // shape in two days (RunBlock's namespace, serviceUrl, now this): the guard was written
  // where the risk FELT located — writes mutate, so writes got checked — while the read
  // path resolved the same value unchecked, letting any session read any agent's lessons
  // by naming the slot. The standing question, theirs, worth keeping: WHICH OTHER PATH
  // RESOLVES THIS SAME VALUE, AND DOES IT AGREE?
  const bases = scope
    ? [place(scope)].filter(Boolean).filter((t) => scopes.allowed.includes(t.scope))
    : scopes.allowed.map(place).filter(Boolean);
  if (!bases.length) throw new Error(`scope "${scope}" is not available to this session`);
  // RFC-092 — TWO SHELVES PER SCOPE: the legacy note store and the observation store the gate
  // writes into. One ranking.
  // RFC-090 — AND AFTER THE SUNSET PRESS THE LEGACY SHELF LEAVES AN UNSCOPED SEARCH. `sunset` is a
  // seam, not a mock: production passes nothing and the stamp on disk decides, while a spec hands
  // the press in explicitly so the real search path can be walked on both sides of it without
  // touching his live store.
  const sunsetOn = sunset === undefined ? sunsetAt() : sunset;
  const silenced = legacySilenced(scope, sunsetOn);
  // ── RFC-099 SLICE 4 — THE FOLD ────────────────────────────────────────────────────────────────
  //
  // THE OBSERVATION SHELF LEAVES THE RANKING. §6 says the fold reuses the legacy shelf's sunset
  // shape rather than inventing one, and this is that shape with one difference that matters: the
  // legacy shelf went quiet on HIS PRESS, and this one goes quiet STRUCTURALLY, the same way the
  // legacy dirs became read-only. The reason is in §1's own correction — every observation written
  // before this landing states no edge, so keeping them findable would mean exempting them from the
  // second law forever, which is the fallback §2 refuses wearing a kindness as a disguise.
  //
  // PRESERVED IS NOT THE SAME AS ANSWERING, and the claim says both halves: the files sit exactly
  // where they are and `listNotes` still returns them, so the harvest reads them whenever somebody
  // sizes it — what they stop being is a working alternative to the new shape. Nothing is deleted
  // here and nothing in this plan deletes them.
  const fileShelves = silenced ? [] : bases;
  const targets = fileShelves;
  // "COULD NOT SEARCH" IS NOT "NO HITS" — autobot's pre-relaunch catch. Swallowing a dead
  // embedder to [] hands the agent "nothing matches", whose tool description says PROCEED AND
  // remember() — a confident zero instructing the model to re-derive things we already know.
  // A failed collection is counted, not hidden: all failed → the tool says the store is down;
  // some failed → hits carry a warning naming the blind spot.
  let failed = 0;
  const per = await Promise.all(
    targets.map((t) =>
      vectors.search(t.collection, question, { k, min: FLOOR }).then(
        (hits) => hits.map((h) => ({ ...h, scope: t.scope })),
        () => { failed++; return null; }
      )
    )
  );

  // THE MEMORY LEG — one collection for every scope, so it is ONE query filtered rather than one per
  // scope. Three filters and each is load-bearing: `kind === "memory"` keeps the curated vocabulary
  // out of an answer about what somebody LEARNED (the concept layer answers that question, above this
  // one, and answering it twice is the "ask twice" this slice's claim forbids); the scope filter is
  // the same identity-on-read guard the file shelves get, because one shared collection would
  // otherwise let any session read any agent's memories by naming the slot; and the id is mapped back
  // off `scope|id`, because a vector id is not a record id and every surface above expects the record's.
  //
  // AND THE META IS RESHAPED TO THE ROW EVERY CONSUMER ALREADY READS — `title`, `body`, `pointer`,
  // `created`, and `concept` as the "scope|id" of its HOME. A concept vector carries none of those
  // under those names: it has `label`, `at`, and a `concept` field holding THE RECORD'S OWN ID. Handed
  // through unreshaped, the renderer prints `under <the memory itself>`, the decay function reads an
  // undefined `created`, and the body line comes back empty — three surfaces wrong in three different
  // ways, each of them quietly. The registry is read ONCE outside the map, not per hit.
  const conceptsMod = require("./concepts.cjs");
  const wantScopes = new Set(bases.map((b) => b.scope));
  let memFailed = false;
  const memories = await vectors
    .search(conceptsMod.COLLECTION(), question, { k: k * 4, min: FLOOR })
    .then(
      (raw) => {
        const rows = conceptsMod.read();
        return raw
          .filter((h) => h.meta && h.meta.kind === "memory" && wantScopes.has(h.meta.scope))
          .map((h) => {
            const rid = String(h.id || "").split("|").pop();
            const rec = rows.find((r) => r && r.id === rid && r.scope === h.meta.scope);
            const fu = rec && (Array.isArray(rec.relations) ? rec.relations : []).find((e) => e && e.verb === HOME_VERB);
            const at = fu ? conceptsMod.resolveRef(fu.to, rec.scope) : null;
            const label = (rec && rec.label) || h.meta.label || rid;
            return {
              ...h,
              id: rid,
              scope: h.meta.scope,
              shelf: "memory",
              // AND `text` CARRIES THE TITLE LINE, because the renderer reads `h.text` and DROPS its
              // first line — a note's embedded text has always been "title\nbody", so the slice was
              // removing the title. A memory's embedded text is the body ALONE (`bodyText`), so handed
              // through untouched the slice amputated the body's own first line instead: a one-line
              // record rendered as nothing at all, under a correct title, with a correct score. One
              // row shape means this field too, not just `meta`.
              text: `${label}\n${(rec && rec.body) || h.text || ""}`,
              meta: {
                ...h.meta,
                title: (rec && rec.label) || h.meta.label || rid,
                body: (rec && rec.body) || "",
                pointer: (rec && rec.pointer) || null,
                created: Number.isFinite(h.meta.at) ? new Date(h.meta.at).toISOString() : null,
                concept: at ? `${at.scope}|${at.id}` : null,
              },
            };
          });
      },
      () => { memFailed = true; return null; },
    );
  per.push(memories);

  // ALL-FAILED NOW HAS TO COUNT THE MEMORY LEG, and after the fold it is usually the ONLY leg — the
  // file shelves are empty once the legacy press has landed. Reading `failed === targets.length`
  // against an empty `targets` would make 0 === 0 true and throw "the store is unavailable" on every
  // healthy search; it would also, before that, have reported a dead embedder as an empty store on
  // exactly the path whose tool description tells the model to proceed and re-derive.
  const legs = targets.length + 1;
  if (failed + (memFailed ? 1 : 0) === legs)
    throw new Error("the context store is unavailable (embedder not responding) — this is NOT an empty result; do not treat it as nothing recorded");
  // DECAY — aging is machinery, not his janitorial duty. rank = similarity × freshness,
  // where freshness only starts dropping after a QUIET QUARTER (no write, no retrieval),
  // then ×0.95 per quiet month, FLOOR 0.7. The floor is the rare-but-vital guarantee: the
  // port-conflict note asked twice a year still surfaces on a strong match (0.75 × 0.7
  // clears the search floor); decay sinks the never-asked, it never buries the true.
  const usage = readUsage();
  const now = Date.now();
  const freshness = (h) => {
    const touched = Math.max(
      Date.parse((usage[h.id] && usage[h.id].last) || 0) || 0,
      Date.parse(h.meta.created || 0) || 0
    );
    if (!touched) return 1;
    const quietMonths = (now - touched) / (30 * 24 * 3600 * 1000) - 3;
    return quietMonths <= 0 ? 1 : Math.max(0.7, Math.pow(0.95, quietMonths));
  };
  const hits = per
    .filter(Boolean)
    .flat()
    .map((h) => ({ ...h, score: h.score * freshness(h) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .filter((h) => h.score >= FLOOR);
  bumpUsage(hits.map((h) => h.id), by || (scopes && scopes.by) || null);
  if (failed) hits.failed = failed;
  // RFC-090 — the answer carries whether a shelf was held back, for the same reason a failed
  // collection does: an absence somebody chose must never read as an absence of knowledge.
  if (silenced) hits.sunset = sunsetOn;
  return hits;
}

// ---------------------------------------------------------------------------------------------
// JOBS — RFC-067 §3. A job's label, derived rather than stored.
//
// A JOB'S AIM IS A LABEL, NOT AN AD. A skill's description sells — *use when…*, with a `Do NOT`
// clause to stop it stealing a neighbour's turn. A job's exists so a NAME CAN BE RESOLVED: it
// answers "which one is this?", never "when should you reach for this?". So it is not a separate
// field. The aim is the document's opening sentence (§2 part 1) — one sentence, two readers:
// whoever opens job.md, and the directory below. A second `description` field would be the half
// that drifts, and it would be the ad.
const AIM_MAX = 200;

// One sentence, demarkdowned, capped. A label is read at a glance or it is not a label.
function oneSentence(text) {
  const s = String(text || "").replace(/[*_`]/g, "").trim();
  const cut = s.search(/[.!?](\s|$)/);
  const one = cut > 0 ? s.slice(0, cut + 1) : s;
  return one.length > AIM_MAX ? one.slice(0, AIM_MAX - 1).trimEnd() + "…" : one;
}

function jobAim(job = {}) {
  // `aim` is not a field jobs.cjs writes today. Read it if it ever becomes one, so the document's
  // opening line stays the fallback rather than becoming a second source of truth.
  if (typeof job.aim === "string" && job.aim.trim()) return oneSentence(job.aim);
  // FRONT MATTER IS NOT THE AIM, and it was being read as one (caught 2026-10-08 the first time two
  // real jobs existed): a document declaring `requires: ["project"]` listed its own demand where
  // its name should be, in the one place whose whole purpose is to answer "which job is this?".
  // Stripped by position — an opening `---` fence and everything to its closing `---` — rather than
  // by guessing at YAML, because the only thing needed here is to get past it.
  const body = (() => {
    const raw = String(job.doc || "");
    if (!/^\s*---\s*\n/.test(raw)) return raw;
    const end = raw.indexOf("\n---", raw.indexOf("\n") + 1);
    return end === -1 ? raw : raw.slice(end + 4);
  })();
  // THE FIRST PARAGRAPH, JOINED — not the first line. Markdown wraps, so a one-line read cut every
  // aim at whatever column the author happened to wrap at ("...and leave an account" / "of what
  // each surface actually showed."), which reads as truncation rather than as a label. The sentence
  // is what is wanted; the line break is typography.
  const lines = body.split("\n").map((l) => l.trim());
  const scaffolding = (l) => !l || l.startsWith("#") || /^[-*>|]/.test(l) || l.startsWith("```");
  let i = lines.findIndex((l) => !scaffolding(l));
  let line = "";
  if (i !== -1) {
    const para = [];
    for (; i < lines.length && !scaffolding(lines[i]); i += 1) para.push(lines[i]);
    line = para.join(" ");
  }
  // STATED ABSENCE, never a fabricated summary. A one-line precis of a document nobody read is
  // exactly the kind of confident wrong label this whole mechanism exists to avoid.
  return line ? oneSentence(line) : "(no aim stated — its document opens with no sentence)";
}

// The closest existing name, cheaply — containment, then shared prefix and shared slug tokens. No
// edit-distance table for a list that is a handful of names long, and no fuzzy MATCH either: this
// only ever decorates a refusal, so a bad guess costs a word and never loads the wrong job.
function nearestJob(want, ids) {
  const w = String(want || "");
  if (!w) return null;
  const toks = (s) => s.split(/[-._]/).filter(Boolean);
  const wt = toks(w);
  const scored = ids
    .filter((id) => id !== w)
    .map((id) => {
      if (id.includes(w) || w.includes(id)) return { id, score: 50 + Math.min(id.length, w.length) };
      let i = 0;
      while (i < id.length && i < w.length && id[i] === w[i]) i++;
      const shared = toks(id).filter((t) => wt.includes(t)).length;
      return { id, score: i + shared * 3 };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score);
  return scored.length ? scored[0].id : null;
}

// THE TOOLS, APART FROM THE SERVER THAT CARRIES THEM. One definition, two readers: serverFor wraps
// these for the SDK, and a test can hold a handler and CALL it. Without the split a test can only
// reach the module functions underneath, so anything enforced at the TOOL layer — a required
// parameter, a refusal, the text an agent actually reads back — is untestable. That is how
// `markBroughtIn` shipped "tested" while being reachable by nothing (worklist.cjs carries the same
// split for the same reason).
//
// `identity` is CLOSED OVER: { projectCode, slot } come from the harness's own knowledge of the
// session, never from tool arguments.
function toolsFor(identity = {}) {
  const { tool } = require("@anthropic-ai/claude-agent-sdk");
  const allowed = [
    "system",
    identity.projectCode ? `project:${identity.projectCode}` : null,
    identity.slot ? `agent:${identity.slot}` : null,
  ].filter(Boolean);
  const scopes = {
    allowed,
    default: identity.slot ? `agent:${identity.slot}` : "system",
    // the writer's identity — stamped into every note automatically, never sent by the agent
    by: identity.slot || identity.projectCode || null,
    // RFC-013 — the subscriber's identity: subscriptions live in the agent's own definition,
    // so they exist only for sessions that ARE an agent. Closed over, never an argument.
    slot: identity.slot || null,
    // G-121 — WHICH CONVERSATION. Closed over for exactly the reason `by` is: the model must not be
    // able to say which session it is any more than it can say which agent. `slot` answers WHO and
    // this answers WHERE — an agent running two sessions at once is one slot and two conversations,
    // and without this a per-session reading of what it absorbed could only be rounded up to the
    // agent. A session that is not an agent still has one, which is why it is not derived from slot.
    session: identity.session || null,
    // G-122 — WHERE IN THE CONVERSATION. A FUNCTION and not a number, which is the whole of the care
    // here: `serverFor` is called once when the session opens and this quantity changes on every
    // assistant message, so closing over a value would stamp every dial of the session with the
    // reading from its first turn — a field that looks measured and is a constant. Closed over like
    // `by` and `session` for the same reason: the model cannot say where in its own context it is.
    contextAt: typeof identity.contextTokens === "function" ? identity.contextTokens : () => null,
    // RFC-100 §1 — WHERE IN THE WINDOW, as a FRACTION. `contextAt` is a token count and the gauge
    // reads a 0..1 position, so the division needs the model's window — which lives on the session
    // record, not here. A GETTER for the same reason as the two above: `serverFor` runs once when the
    // session opens and this moves with every assistant message, so a closed-over value would stamp
    // every dial with the reading from the first turn. `null` where the caller has no reader, never
    // 0 — slice 3's gauge has to tell *position unknown* from *the very start of the window*.
    windowPos: typeof identity.windowPos === "function" ? identity.windowPos : () => null,
  };

  // EVERY REACH GOES IN THE RECORD, and `by` comes off the session's identity — never from the model,
  // the same rule as `by:` on a note. Append-only, so two agents dialling at the same moment cannot
  // lose each other's line.
  //
  // RFC-100 §8 — HOISTED TO THE TOOL SCOPE, because the collapse gives it a second caller. It lived
  // inside the `concepts` handler while that verb was the only door that dialled an address; §8 makes
  // `context()` the read door, and a funnel that only one of two doors can reach is a ledger with a
  // hole in exactly the shape of the surviving door.
  const dial = (c, how) => {
    let contextTokens;
    try { contextTokens = scopes.contextAt(); } catch { contextTokens = null; }
    // RFC-100 §1 — AND IF THE AGENT ALREADY HOLDS IT, THE DIAL IS A DELIVERY. His ruling: the content
    // has just been in front of it, so the hold's ledger gets an entry and its bar goes back to fresh.
    // One funnel, so every reach through either verb ripens whatever it holds without each branch
    // remembering to say so. The store refuses `held` and `delivered` by name; see `recordDial`.
    //
    // TELEMETRY IS NOT THE WORK: a ledger write that throws must never cost the dial, the same bargain
    // `logDial` makes one line down.
    try {
      let p = null;
      try { p = scopes.windowPos(); } catch { p = null; }
      conceptStore.recordDial({ id: c.id, scope: c.scope, how, by: scopes.by, p });
    } catch {}
    return conceptStore.logDial({ id: c.id, scope: c.scope, how, by: scopes.by, session: scopes.session, contextTokens });
  };

  return [
      tool(
        "remember",
        "Write one small piece of knowledge to the shared context store so every future session " +
          "can find it. Use it the moment you learn something a future agent would otherwise " +
          "rediscover: a correction from the user, a convention, a gotcha, what a command really " +
          "does. One concept per record. If the response says a similar one already exists, update " +
          "that one (pass supersedes) instead of piling on near-duplicates. WHAT YOU WRITE IS A " +
          "MEMORY \u2014 a dated thing somebody learned, filed under the `concept` it is about and TIED " +
          "to what it touches. State those ties in `relations`: one or more, never exactly one, and " +
          "a record that names nothing is refused, because a record about nothing cannot be found " +
          "through the model and cannot be collected when its subject goes. The bar is low on " +
          "purpose \u2014 an edge to anything that already exists is enough and `relates-to` is a real " +
          "answer. `subscribe` is " +
          "REQUIRED and has no default: every record forces the one decision only you can make here " +
          "\u2014 does a future session need this DELIVERED, or merely findable? Answer \"no\" freely; " +
          "most are findable. But a state to verify after a compaction, or a rule a cold " +
          "start keeps missing, is worth a shelf, and this is the moment you know it.",
        {
          text: z.string().describe("the knowledge itself — a few sentences, one concept"),
          title: z.string().optional().describe("short title; defaults to the first line"),
          scope: z
            .string()
            .optional()
            .describe(
              `where it belongs: "system" (harness/SystemView conventions, every agent), ` +
                `"project:<code>" (this repo's facts), "agent:<slot>" (lessons for whoever holds this slot). ` +
                `Default: your agent scope.`
            ),
          pointer: z.string().optional().describe("optional pointer to the source: a file path, namespace, or report"),
          // RFC-092 — THE GATE: every save files under a concept. Required in practice (a save
          // naming none is refused with the nearest concepts and the coining path), optional in
          // the schema so the refusal can TEACH rather than a validator barking — the refusal
          // carries the doctrine, a missing-parameter error carries nothing.
          concept: z
            .string()
            .optional()
            .describe(
              "the concept this files under — the one home. A bare id walks the ladder from the " +
                "save's scope upward (aliases count); scope-qualify to pin it (\"system:claim\"). " +
                "A save naming no concept, or a missing one, is refused with the nearest names and " +
                "the coining path — never silently accepted"
            ),
          coin: z
            .boolean()
            .optional()
            .describe("mint the named concept as NEW (its first observation stands as its body). Coining and naming are separate acts — a typo'd name refuses instead of minting a drawer"),
          // THE OTHER HALF OF THE SAME FIX, and the slice-2 comment below says why both are needed in
          // one motion: a field the schema does not name does not survive an agent's call, however
          // well the function handles it. That hole was invisible for a slice because the spec called
          // the handler directly and never went through the SDK's validation.
          docs: z
            .union([z.string(), z.array(z.string())])
            .optional()
            .describe(
              "the CHAPTER this concept is written up in — a corpus address like " +
                "`corpus:<name>:<source>#<heading>`, or several. This is the second half of what the " +
                "cap law asks for when it refuses a save: fold what is tied to the subject into a " +
                "document, then point the concept here. It applies to a concept that ALREADY EXISTS, " +
                "which is the case that matters — the alternative is declaring an ontology stanza for " +
                "an already-coined id, and that adds a SECOND ROW at the same address rather than " +
                "amending the one there, with every check an author would make still passing"
            ),
          // ── RFC-099 §2 + SLICE 4 — THE THREE FIELDS A MEMORY STATES, AND THEY WERE MISSING ──────
          //
          // Slice 2 added `kind`, `relations` and `uses` to the `remember` FUNCTION and never to this
          // schema, and the hole was invisible because of how it was proved: `gateSay` calls the
          // registered handler DIRECTLY, so the spec that proved the laws went through the handler and
          // never through the SDK's schema validation. A real agent's call does go through it, and a
          // field the schema does not name does not survive — so the laws were reachable by my spec
          // and unreachable by the agents they are for.
          //
          // IT WOULD HAVE BROKEN EVERY SAVE IN THE HARNESS AT THIS SLICE, not merely gone unused:
          // silence now means memory, so every save is held to the edge law, and an agent with no
          // parameter to state an edge with would be refused with a way forward it cannot take. Found
          // by reading the schema while writing the doctrine string, not by a test — which is why the
          // suite is extended below to assert these three by name.
          relations: z
            .array(
              z.object({
                verb: z.string().describe("the direction verb — `relates-to` is the permitted weak one and always enough"),
                to: z.string().describe("the concept this touches — `concept:<id>`, or `concept:<scope>:<id>` across the ladder"),
                relationship: z.string().optional().describe("what the tie IS, in a few words — read aloud with the verb it is a sentence"),
              }),
            )
            .optional()
            .describe(
              "WHAT THIS RECORD IS ABOUT, beyond the concept it files under — one or more, never " +
                "exactly one, and a record stating none is refused. The bar is deliberately low: an " +
                "edge to anything that already exists is enough, and `relates-to` is a real answer " +
                "rather than a placeholder. They are what hold the record in place — when the last " +
                "thing it names leaves the store, it goes with it",
            ),
          uses: z
            .array(
              z.object({
                ref: z.string().describe("the concept this record leans on — same address forms as `to`"),
                relationship: z.string().optional().describe("what the reference is for"),
              }),
            )
            .optional()
            .describe("the UNTYPED reference — weaker than a relation, for a connection that is real but not yet sayable as a verb. Counts toward the edge requirement exactly as a relation does"),
          kind: z
            .enum(["memory", "concept"])
            .optional()
            .describe(
              "omit it. Silence means MEMORY — a dated thing somebody learned, held in place by what " +
                "it names. Pass \"concept\" only when you are declaring a DEFINITION rather than " +
                "recording an observation: a definition stands on its own and states no edges, which " +
                "is a different act with a different bar, not a way around the one above",
            ),
          supersedes: z.string().optional().describe("id of the note this replaces"),
          id: z.string().optional().describe("id of an existing note to EDIT in place — use when you got a note wrong and want to correct it, not add a duplicate"),
          // REQUIRED, AND THE REQUIREMENT IS THE FEATURE (his call, 2026-10-04). Subscribing used to
          // live in a tool of its own, which meant it happened during a maintenance pass or not at
          // all — decided days later by whoever ran maintenance, with less context than the agent
          // that wrote the note. It also cost an id round-trip: write, read the id back, then
          // subscribe("note:<id>@<scope>"). As a parameter the target is implicit and the decision
          // lands where it is best informed.
          //
          // NO DEFAULT, deliberately, and the precedent is `nav`: "the caller always knows what it
          // is sending him to; the code never guesses." The caller always knows whether a future
          // self needs this delivered. A default would answer for it, and the answer would be "no"
          // forever — which is the behaviour this replaces.
          //
          // AN OBJECT, not a boolean — his correction. `until` is a real parameter, and a boolean
          // invites a reflexive tick; "when would this arrive, and until when" has to be answered.
          subscribe: z
            .union([
              z.literal("no"),
              z.literal(false),
              z.object({
                when: z.union([z.string(), z.array(z.string())]).describe("one or more moments: every-turn | session-start | post-compaction"),
                until: z
                  .object({
                    ttl: z.string().optional().describe("a clock, like \"7d\" or \"12h\" (max 30d). The default gate: 7d"),
                    turns: z.number().optional().describe("a delivery count, 1\u201350"),
                    run: z.string().optional().describe("ends when a CLOSED run with this worklist source exists, e.g. \"skill:doc-maintenance\""),
                  })
                  .optional()
                  .describe("when it ENDS. Omit for the 7d clock."),
              }),
            ])
            .describe(
              "REQUIRED, no default. `\"no\"` if this note only needs to be FINDABLE — most are. " +
                "Otherwise { when, until } and it is DELIVERED unasked at that moment: " +
                "\"post-compaction\" meets you where a summary replaced your reasoning (the sharpest " +
                "use), \"session-start\" rides the composition, \"every-turn\" is highest rent. " +
                "Subscribes the note THIS call writes or edits — no id to pass. Everything else " +
                "(a corpus section, another agent's note) is still the `subscribe` tool"
            ),
        },
        async (args) => {
          try {
            // THE NOTE IS WRITTEN FIRST, AND THE ORDER IS THE POINT: a subscription's target must
            // exist (resolveWhat refuses a ghost), so there is nothing to subscribe to until the
            // write lands. Same reasoning as filing against a run that has to be open first.
            let id, scope, edges = null, home = null, docsLanded = null;
            if (args.id) {
              const e = await editNote(scopes, args);
              ({ id, scope, edges } = e);
              // THE FILING'S OUTCOME IS RELAYED LIKE THE EDGES' IS, and leaving it unrendered would
              // have rebuilt the defect one layer up: the function now answers about `concept` and a
              // handler that read only `edges` off the result would drop that answer on the floor,
              // which is the same silence in a different file.
              home = e.home || null;
              // AND THE CHAPTER'S OUTCOME IS CAPTURED HERE FOR THE SAME REASON THE FILING'S IS — the
              // comment above says it: a handler that reads only some of the result drops the rest on
              // the floor, which rebuilds the silence one layer up. Third time on this path.
              docsLanded = e.docs || null;
            } else {
              var r = await remember(scopes, args);
              // RFC-092 — A REFUSAL IS A TEACHING ANSWER, NOT AN ERROR, and it is relayed WHOLE:
              // the nearest concepts with their scopes, the doctrine's dialable address, and the
              // coining path. A handler that hand-picks fields off a refusal is the measured way
              // an advisory disappears without a trace.
              //
              // AND "WHOLE" USED TO MEAN THREE FIELDS, three lines under a comment forbidding exactly
              // that. RFC-099 §2/§3.5 gave the memory laws five more — `accepts`, `subject`, `tied`,
              // `cap`, `document` — and an agent met none of them: both laws were correct in the store
              // and their advisory died here. Three of slice 2's four claims promise those very fields
              // to the agent, so the door, not the law, was what left them unmet.
              //
              // So the fields are LABELLED where a label reads better than a key, and everything else
              // is relayed generically rather than enumerated. That is the part that matters: a field
              // added to a refusal upstream now reaches the agent whether or not anybody remembered
              // this handler existed, which is the only version of this comment that stays true.
              if (r && r.refused) {
                const LABEL = {
                  accepts: "WHAT WOULD SATISFY IT",
                  subject: "The subject",
                  tied: "Memories already tied to it",
                  cap: "The bound it crossed",
                  document: "The chapter to amend",
                };
                const HEADLINE = new Set(["refused", "why", "law", "nearest", "doctrine", "coin"]);
                const near = (r.nearest || []).map((n) => `${n.id} (${n.scope})`).join(" · ");
                const rest = Object.keys(r)
                  .filter((k) => !HEADLINE.has(k) && r[k] !== undefined && r[k] !== null && r[k] !== "")
                  .map((k) => `${LABEL[k] || k}: ${r[k]}`);
                return { content: [{ type: "text", text:
                  `NOT saved${r.law ? ` — the ${r.law} law` : ""} — ${r.why}.` +
                  (near ? `\nNearest existing concepts: ${near}.` : "") +
                  (rest.length ? `\n${rest.join("\n")}` : "") +
                  `\nWhat earns a concept: ${r.doctrine}` +
                  (r.coin ? `\n${r.coin}` : "") }] };
              }
              ({ id, scope } = r);
            }
            // A FAILED SUBSCRIPTION NEVER LOSES THE NOTE, and it is never swallowed either: the
            // write already succeeded and saying so matters more than the shelf did. A full shelf,
            // a 700-char note, a session with no agent slot — all legitimate refusals, and all of
            // them have to reach the agent as the refusal they are rather than as silence.
            let shelf = "";
            const want = args.subscribe;
            if (want && want !== "no" && typeof want === "object") {
              try {
                const sub = subscribe(scopes, { what: `note:${id}@${scope}`, when: want.when, until: want.until });
                const gate = sub.until.turns
                  ? `${sub.until.turns} deliveries`
                  : sub.until.run
                    ? `until run ${sub.until.run} closes`
                    : `until ${new Date(sub.until.untilTs).toISOString().slice(0, 10)}`;
                shelf = ` Subscribed at ${sub.when.join(" + ")}, ${gate}.`;
              } catch (e) {
                shelf = ` NOT subscribed — ${e.message} The note is written; fix the shelf with the subscribe tool or leave it findable.`;
              }
            }
            if (args.id) {
              // WHAT HAPPENED TO THE EDGES IS PART OF WHETHER THE EDIT LANDED, and "Updated" alone was
              // the whole of the answer while they were being discarded. Silent when none were stated,
              // so a plain text correction reads exactly as it always read.
              const land = !edges
                ? ""
                : edges.refused
                  ? ` The ${edges.refused} edge${edges.refused === 1 ? "" : "s"} you stated did NOT land — ${edges.why}. The text edit did.`
                  : edges.added
                    ? ` ${edges.added} of ${edges.stated} stated edge${edges.stated === 1 ? "" : "s"} added.`
                    : ` The ${edges.stated} edge${edges.stated === 1 ? "" : "s"} you stated ${edges.stated === 1 ? "was" : "were"} already on the record.`;
              // THE FILING GETS ITS OWN SENTENCE, for the same reason the edges got theirs: this verb
              // accepts `concept` on every call, and on an edit it used to accept one and drop it
              // without a word. Three outcomes, each said plainly — landed with what it does and does
              // not buy, refused with why, or silent when none was asked for.
              const filedLine = !home ? "" : home.refused ? ` The filing did NOT land — ${home.why}.` : ` Filed: ${home.why}.`;
              // THE CHAPTER GETS ITS OWN SENTENCE TOO, and the reason is this parameter's own first
              // hour: it landed on the create path, an agent reached for it on an EDIT within minutes,
              // and the call answered a clean "Updated" over a write that set nothing. A door that
              // accepts a field and says nothing about it is the worst shape in this system, because
              // the caller has no reason to go and read the record back.
              const docsLine = !docsLanded
                ? ""
                : docsLanded.refused
                  ? ` The chapter did NOT land — ${docsLanded.why}.`
                  : ` Chapter set on ${docsLanded.on}: ${docsLanded.set.join(" · ")}.`;
              return { content: [{ type: "text", text: `Updated ${id} in ${scope}.${land}${filedLine}${docsLine}${shelf}` }] };
            }
            const dup = r.near
              ? `\nNOTE: a similar note already exists — "${r.near.meta.title}" (id ${r.near.id}, ${r.near.score.toFixed(2)}). ` +
                `If yours restates it, supersede it next time instead.`
              : "";
            // THE SAME CLOSENESS IN A SCOPE THIS SESSION CANNOT READ IS A DIFFERENT FACT, so it gets a
            // different sentence — and never the supersede one, which would prescribe the single motion
            // the store refuses this reader. It says what it is: the fact reached another scope too, and
            // nothing is owed. Both lines can appear at once; they are answers to different questions.
            const corr = r.corroboration
              ? `\nCORROBORATED in ${r.corroboration.meta.scope}, which this session cannot read — ` +
                `"${r.corroboration.meta.title}" (${r.corroboration.score.toFixed(2)}). Two records of one ` +
                `fact are both true: this is not yours to supersede and there is nothing to clean up.`
              : "";
            // RFC-092 — the door relays the WHOLE result: the filing, the echo (silent when empty —
            // a clean save reads exactly as it always read), and the behavioural line.
            const filed = r.concept ? ` Filed under ${r.concept.scope}:${r.concept.id}${r.coined ? " (COINED — its first observation stands as its body until maintenance crystallizes it)" : ""}.` : "";
            const echoText = r.concepts && r.concepts.length
              ? `\nLanded next to: ${r.concepts.map((c) => `${c.scope}:${c.id} (${(c.score || 0).toFixed(2)})`).join(" · ")} — a near-duplicate is yours to undo (supersedes / forget), never blocked.`
              : "";
            const bline = r.behavioural ? `\n${r.behavioural}` : "";
            return { content: [{ type: "text", text: `Remembered as ${id} in ${scope}.${filed}${shelf}${dup}${corr}${echoText}${bline}` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "context",
        "THE ONE READ DOOR. Search everything this system knows — DEFINITIONS (what the set formally " +
          "says a thing IS), MEMORIES (conventions, corrections, project facts, lessons someone " +
          "learned) and DOCUMENTATION (the embedded reference, chunked by heading) — before guessing " +
          "or re-deriving. All three come back in ONE answer with a SLOT PER KIND, each labelled, so " +
          "a subject's strong definitions can never push its dated records out and you never have to " +
          "know which half held it. Hand it a full ADDRESS instead of a question (`concept:<scope>:<id>` " +
          "or `corpus:<name>:<source>#<heading>`) and it DIALS rather than searches: the content " +
          "verbatim, and for a concept the whole node around it — out-edges, in-edges, who references " +
          "it, and the memories filed under it as pointers. An empty answer means nothing matched THAT " +
          "PHRASING — ask again from another angle before concluding it is unrecorded, then proceed " +
          "and remember() what you learn. READ FACE IN THE CONSOLE: when composing multi-step work " +
          "through mcp__systemview__console, use('autobot.AutobotShell') answers the two halves as " +
          "Concepts.ask and Docs.search (reads only — writes have no service door, deliberately).",
        {
          question: z.string().describe("what you want to know, in plain language"),
          scope: z.string().optional().describe("narrow to one note scope; omit to search all"),
          kind: z
            .enum(["notes", "docs"])
            .optional()
            .describe("narrow to one half — omit for both. Use \"notes\" when curating the store, so documentation cannot be mistaken for a duplicate note"),
          corpus: z
            .union([z.string(), z.array(z.string())])
            .optional()
            .describe(
              "narrow the documentation half to one corpus or several (array — results merge into one " +
                "ranked list). Each entry is `name`, `name:sub` (one subscope), or `name:a|b|c` " +
                "(pipe-list of subscopes); the name alone includes every subscope"
            ),
          source: z.string().optional().describe("narrow the documentation half to one document"),
          limit: z.number().optional().describe("max results per half (default 5)"),
        },
        async ({ question, scope, kind, corpus, source, limit }) => {
          try {
            const k = Math.min(Math.max(limit || 5, 1), 12);
            // A FULL ADDRESS HANDED IN VERBATIM IS A DIAL, NOT A QUESTION — the law the grammar
            // publishes ("every address the grammar writes is dialable verbatim: a docs= or to=
            // value handed to context() exactly as it appears returns the content it names") was
            // FALSE here until 2026-12-24, measured by systemlynx against their own ontology's
            // provenance and confirmed: the address went into the embedder and semantic-searched,
            // which answers plausibly and is not resolution. The resolver already existed one
            // function away — `resolveWhat` is what a SUBSCRIPTION points with — so the dial is a
            // branch, not a mechanism: same grammar, same resolution, one door earlier.
            //
            // Narrow on purpose: only a COMPLETE `corpus:<name>:<source>#<heading>` or
            // `concept:<scope>:<id>` takes this path, because those cannot be sentences. Anything
            // else is a question and falls through untouched. A dial that MISSES says so and does
            // not silently become a search — an address that resolves to nothing is a pointer
            // fault, and reporting it as "no results" is how a stale pointer survives.
            const dialed = String(question || "").trim();
            const isFullCorpusAddress = /^corpus:[a-zA-Z0-9._-]+:[^#]+#.+$/.test(dialed);
            const isFullConceptAddress = /^concept:(system|project:[a-zA-Z0-9._-]+|agent:[a-zA-Z0-9._-]+):[a-z0-9-]+$/.test(dialed);
            if (isFullCorpusAddress || isFullConceptAddress) {
              const allowed = (scopes && scopes.allowed) || [];
              if (isFullConceptAddress) {
                const at = conceptStore.resolveRef(dialed, scopes.default);
                const hit = at ? conceptStore.lookup(at) : null;
                if (hit && hit.found) {
                  const rec = hit.concept;
                  const rel = conceptStore.relations(at);
                  // ── RFC-100 §8 · THE DIAL ANSWERS THE NODE, AND IT LANDS WITH THE COLLAPSE ──────
                  //
                  // This printed `rel.out` alone. The `concepts` verb has printed the whole node for
                  // two slices — OUT, IN, the documents this concept types, who references it, and
                  // the passages pointing here — so the inbound half of the graph was reachable
                  // through exactly one door, and §8 retires that door's search half. Shipped a
                  // commit later, the only remaining read door would have gone quiet on *who points
                  // at this* at the moment it became the only door. Hence: same change, not a
                  // follow-up. Assembled from `relations(at)` and `instances.about`, both already in
                  // this file and already feeding the other door — nothing new is computed, the two
                  // answers are simply made to agree about one address.
                  const addr = conceptStore.addressOf(at);
                  const node = [];
                  node.push(
                    (rel && rel.out && rel.out.length)
                      ? "OUT:\n" + rel.out.map((e) => `  ${e.verb} → ${e.to ? conceptStore.addressOf(e.to) : e.ref + " (unresolvable)"}${e.relationship ? ` — ${e.relationship}` : ""}`).join("\n")
                      : "OUT: nothing",
                  );
                  node.push(
                    (rel && rel.in && rel.in.length)
                      ? "IN:\n" + rel.in.map((e) => `  ${conceptStore.addressOf(e.from)} ${e.verb} → here${e.relationship ? ` — ${e.relationship}` : ""}`).join("\n")
                      : "IN: nothing",
                  );
                  try {
                    const about = instanceStore.about(addr);
                    if (about.of.length)
                      node.push("INSTANCES (documents this concept TYPES):\n" + about.of.map((d) => `  ${d.address}${d.docId ? ` (${d.docId})` : ""}`).join("\n"));
                    if (about.referencing.length)
                      node.push("REFERENCED BY:\n" + about.referencing.map((d) => `  ${d.address}${d.docId ? ` (${d.docId})` : ""}${d.relationship ? ` — ${d.relationship}` : ""}`).join("\n"));
                    if (!about.of.length && !about.referencing.length) node.push("DOCUMENTS: no registered stanza names this concept.");
                    const passages = instanceStore.chunksReferencing(addr);
                    if (passages.length)
                      node.push("PASSAGES POINTING HERE:\n" + passages.map((x) => `  ${x.key}${x.relationship ? ` — ${x.relationship}` : ""}${x.by ? ` (${x.by})` : ""}`).join("\n"));
                  } catch { /* the document graph being unreadable must not cost the definition */ }
                  // MEMORIES RIDE AS POINTERS, NEVER AS PAYLOAD — §8's bargain, and the not-add list's
                  // "no memory bodies in any payload" is what bounds it. The dated records hang off
                  // the subject; reading one is the next dial.
                  const mem = conceptStore.memoriesUnder(at);
                  if (mem.length)
                    node.push(`MEMORIES FILED HERE (${mem.length}, newest first — pointers; dial one for its body):\n` + mem.map((m) => `  ${m.address} — ${m.label}`).join("\n"));
                  // THE DIAL IS A DELIVERY (§1). `concepts({ref})` has always recorded it; this door
                  // did not, and after the collapse this is the door — an unrecorded read here would
                  // leave the ledger silent about the only way left to read.
                  try { dial(rec, "traverse"); } catch { /* the ledger must never cost the answer */ }
                  return {
                    content: [{ type: "text", text:
                      `DIALED ${addr} — the authored concept block, verbatim, and the node around it.

` +
                      `◆ ${rec.label || rec.id}
${rec.body || ""}` +
                      `${rec.why ? `

Why: ${rec.why}` : ""}` +
                      `${(rec.docs || []).length ? `

docs=${(rec.docs || []).join(" ")}` : ""}` +
                      `${(rec.from || []).length ? `
from=${(rec.from || []).join(" ")}` : ""}` +
                      `

${node.join("\n")}` }],
                  };
                }
                return { content: [{ type: "text", text: `DIAL MISSED — nothing is registered at ${dialed}. That is a POINTER FAULT, not an empty search: an address is either live or it is stale, and this one resolved to nothing. Ask the subject in words to search instead.` }], isError: true };
              }
              const target = resolveWhat(dialed, allowed);
              if (target && target.body)
                return { content: [{ type: "text", text: `DIALED ${dialed} — the section it names, verbatim.

${target.title ? `${target.title}

` : ""}${target.body}` }] };
              return { content: [{ type: "text", text: `DIAL MISSED — ${dialed} names no section that exists. That is a POINTER FAULT, not an empty search: either the corpus is not registered here, the file is not in it, or the heading was renamed or re-cut away. Ask the subject in words to search instead.` }], isError: true };
            }
            // ONE DOOR, TWO HALVES — and they are fetched SEPARATELY on purpose.
            //
            // Measured on myself: the word an agent reaches for is "context", every time. I built
            // the documentation tool and then mined the note store twice in the same hour without
            // ever calling it. A second door is a door nobody opens.
            //
            // But the rankings are NOT merged. A doc explains a subject across several long,
            // strongly-matching sections; a note is one sentence. Blend the scores and a one-line
            // correction loses to the three paragraphs it is correcting — which is exactly the
            // moment the correction mattered. Each half gets its own slice, so neither can be shut
            // out by the other's volume.
            const wantNotes = kind !== "docs";
            const wantDocs = kind !== "notes";
            // RFC-092 — CONCEPT-FIRST (o13): a subject hits the concept set before any prose about
            // it, and the answer names its layer. The asker's own ladder, never every scope.
            let conceptHits = [];
            let dead = null; // a layer that DIED, as opposed to one that answered empty
            try {
              const concepts = require("./concepts.cjs");
              // RFC-099 SLICE 4 — THIS LAYER READS THE VOCABULARY, and the filter belongs HERE rather
              // than in `ask`. The heading says what the layer is for in its own words — "the set knows
              // what this IS" — and a memory is not what a thing is, it is something somebody learned
              // about it. After the fold those observations live in the same space, and the NOTES layer
              // below is exactly where they now answer, so letting them answer here too is the "ask
              // twice" this slice's own claim forbids.
              //
              // IT WAS CROWDING, NOT JUST MIXING, which is why it had to be fixed rather than noted:
              // the ask was `k: 2`, so two observations ABOUT a subject pushed the subject's own
              // definition out of its layer entirely. Measured in the gate suite — a question about the
              // fixture stopped returning the fixture's concept at all.
              //
              // `ask` ITSELF STAYS INCLUSIVE. Slice 1's claim is about that primitive and asserts a
              // question still answers out of memories while naming which hits are definitions; this is
              // the LAYER choosing what it composes, which is the thing §3's table was always about.
              // So the over-fetch is deliberate: ask wide, filter, keep two.
              //
              // ── RFC-100 §8 · THE DEFINITIONS SLOT IS `k`, AND THE HARD 2 WAS THE WHOLE DEFECT ──
              //
              // §8 collapses the read doors: `concepts({question})` retires and this becomes the only
              // way to ask. Its body describes the work as "the kind filter comes off" — and the
              // filter it names (the memory leg's `kind === "memory"`, below) is NOT an exclusion to
              // remove: it is the per-kind SLOT, and taking it off would print every definition twice,
              // once here and once in the NOTES layer. What was actually starving the answer is this
              // line: a hard-coded TWO, against `k` for memories and `k` for chunks.
              //
              // MEASURED BEFORE THE CHANGE, six real questions against his live store: 16 of 28
              // definitions scoring above the floor were dropped by `slice(0, 2)` — and the worst
              // case is not a thinned list, it is the subject's own definition falling out. "What is
              // a gap and where is it filed" kept `registered-document` (0.587) and `report` (0.523)
              // and DROPPED `concept:system:gap` (0.516). A question about gaps, answered without the
              // gap. That is the same fault as the displacement measurement §8 quotes, read from the
              // other end — there a naive merge let definitions push dated records out, here a cap
              // lets near-neighbours push the definition out — and both are the one thing per-kind
              // slots exist to prevent.
              //
              // SO THE SLOT IS `k`, the number the caller asked for, exactly as the other two kinds
              // already get it. The asymmetry WAS the bug; symmetry needs no further justification.
              // The over-fetch grows with it — `ask` must return more than the slot can hold or the
              // filter below has nothing to choose from.
              //
              // THE MEMORY FILTER STAYS, and it is load-bearing for the claim rather than against it:
              // a memory is not what a thing IS, this layer's own heading says so, and the NOTES
              // layer below is where the dated records answer. Three kinds, three slots, one result.
              // ── RFC-085 d-sibling-hop · ASKED BY NAME YOU REACH ANYTHING ────────────────────
              //
              // CARRIED HERE BY THE COLLAPSE, and it had to be carried deliberately or it would have
              // died quietly. `concepts({question, scope})` applied NO `allowed` guard on purpose —
              // its own comment says so — because a DEFINITION is shared vocabulary: another
              // project's concept is answerable when you name its scope, and is simply not in the
              // comparison when you do not. Retiring that verb without this line would have deleted
              // a pressed decision as a side effect of a refactor, which is the exact shape §8 warns
              // about one paragraph up about the node view.
              //
              // THE TWO HALVES GUARD DIFFERENTLY AND BOTH ARE RIGHT. Definitions are the set's public
              // vocabulary; MEMORIES are an agent's own lessons, and the identity-on-read guard below
              // is autobot's own find — one shared collection would otherwise let any session read any
              // agent's memories by naming the slot. So a foreign scope reaches the definitions and is
              // told, in words, that the remembered shelf is not readable from here.
              const asked = scope
                ? await concepts.ask({ question, scope, k: Math.max(8, k * 4), min: FLOOR })
                : await concepts.ask({ question, scopes: scopes.allowed, k: Math.max(8, k * 4), min: FLOOR });
              conceptHits = ((asked && asked.ok && Array.isArray(asked.results)) ? asked.results : [])
                .filter((r) => r.kind !== "memory")
                .slice(0, k);
              // RFC-100 §1 — A SEARCH HIT IS A DIAL, AND THE COLLAPSE NEARLY TOOK IT. `how: "search"`
              // is one of the three ripening doors; it was recorded in the `concepts({question})`
              // branch, which §8 retires. Moving the search without moving its ledger write would have
              // left one of the three doors recording nothing while the vocabulary still named it —
              // caught by the dial log's own suite, which asserts all three kinds appear.
              for (const h of conceptHits) { try { dial(h, "search"); } catch {} }
            } catch (e) { dead = e; /* other layers may still answer; the empty branch below refuses to */ }
            // A SCOPE OFF THE LADDER IS NOT AN ERROR ANY MORE, IT IS A NARROWER ANSWER. `search`
            // throws for a scope this session may not read, which was right while this door was the
            // notes door; after the collapse it is the only door, so throwing would make the sibling
            // hop above unreachable — the definitions would be found and the answer would be an
            // exception. The shelf that cannot be read is NAMED instead, because an absence somebody
            // chose must never read as an absence of knowledge.
            let foreignShelf = null;
            const readable = !scope || scopes.allowed.includes(scope);
            if (!readable) foreignShelf = scope;
            const hits = wantNotes && readable ? await search(scopes, { question, scope, k }) : [];
            let sections = [];
            let withheld = [];
            if (wantDocs) {
              try {
                // `as` is the CALLER, and it is what makes an unscoped search read this agent's
                // corpora rather than all sixteen. It comes from the harness's own knowledge of
                // the session, never from the question — an identity the caller can type is not
                // an identity.
                const r = await docs.search({ q: question, corpus, source, limit: k, as: identity.slot || null });
                sections = (r && r.results) || [];
                withheld = (r && r.withheld) || [];
              } catch (e) {
                // a corpus that was never indexed answers through r.error, never a throw — a throw
                // here is the store itself (embedder, vectors), and it must not read as empty
                dead = dead || e;
              }
            }
            // WHAT WAS HELD BACK IS SAID, NEVER DROPPED. An agent cannot ask for a corpus it has
            // never heard of, so a scoped search that stays silent about the rest is blindness
            // wearing the face of an empty answer. Naming them is also the way back in: `corpus:`
            // reads one whatever its audience says.
            const heldLine = withheld.length
              ? `\n\nAlso matched in corpora you do not carry — pass corpus:"<name>" to read one: ` +
                withheld.map((w) => `${w.corpus} (${w.hits}, best ${Number(w.best || 0).toFixed(2)})`).join(" · ")
              : "";
            const blind = hits.failed ? `\n(warning: ${hits.failed} scope(s) could not be searched — this answer may be incomplete)` : "";
            const foreignLine = foreignShelf
              ? `\n\n(the DEFINITIONS in ${foreignShelf} are above — asked by name you reach any scope's vocabulary. Its MEMORIES are not readable from this session: a remembered record is an agent's own lesson, and one shared index must not become a way to read another agent's by naming its slot.)`
              : "";
            // RFC-090 — THE SUNSET SAYS ITSELF. The legacy shelf leaving an unscoped search is a
            // choice somebody pressed, and an unannounced one reads as "nothing was ever written" —
            // the same confident zero the dead-embedder guard above exists to refuse. It also names
            // the way back in, which is what the harvest walks: ask the scope by name.
            const sunsetLine = hits.sunset
              ? `\n\n(the legacy note store was SUNSET ${hits.sunset} and no longer answers an unscoped search — ` +
                `name a scope to read it, one scope at a time, until the drop)`
              : "";
            // RFC-092 — THE EMPTY ANSWER SPLITS AND SAYS WHICH (the fourth way — a dead store —
            // already throws above, never collapsed into an empty):
            //   concept hit            → the set knew what this IS (answered below, layer named)
            //   chunk hit, no concept  → a coverage finding, fired for free (line rides the answer)
            //   true miss              → nothing in any shelf, and it says all three were asked
            // AN UNAVAILABLE STORE THROWS RATHER THAN ANSWERING A CONFIDENT ZERO (RFC-092): if a
            // layer died and nothing else answered, the honest result is the failure, not TRUE MISS.
            if (dead && !conceptHits.length && !hits.length && !sections.length)
              throw new Error(`the store did not answer — ${dead.message}. This is NOT an empty result; nothing was searched to completion.`);
            if (!conceptHits.length && !hits.length && !sections.length)
              return {
                content: [{ type: "text", text: `TRUE MISS — the concept set holds nothing for this, no note scores above ${FLOOR}${wantDocs ? ", and no documentation section matches" : ""}. Empty means nothing matched THAT question — try another angle before concluding it is unrecorded. If you learn the answer, remember() it (naming the concept it files under).${heldLine}${sunsetLine}${foreignLine}` }],
              };
            // WRITTEN FOR A READER — his rule: these are OUR logs, and they come out human. The
            // same words serve the model and the chat; nothing downstream reformats them.
            //
            // AND THE BODY COMES BACK WHOLE. Delivery used to cut a note at 300 chars and a chunk
            // at 400 while the SCORE was computed over all of it — chunks run 370–2170, so the
            // match said the right thing was found and the text handed back did not contain the
            // reason it matched. Measured 2026-11-02 with three blind subagents: all three hit it
            // on tables, all three answered by inference, which is why it read as a pass. The
            // indexer's split threshold already bounds a chunk and the store's curation bounds a
            // note — a second cap here was two copies of one rule, drifting. Newlines survive too:
            // the measured amputations were TABLES, and a table flattened to one line is barely
            // readable even when whole.
            const indent = (t) => String(t || "").trim().split("\n").map((l) => `  ${l}`).join("\n");
            const lines = hits.map((h) => {
              const body = indent(h.text.split("\n").slice(1).join("\n"));
              const where = h.scope.startsWith("agent:") ? "your own lessons" : h.scope.startsWith("project:") ? `the ${h.scope.slice(8)} project` : "system conventions";
              // THE ID RIDES EVERY HIT (his rule: "there's no reason anyone can not update the
              // system") — it is what remember(id=) and forget() take, so any agent can point at
              // the exact note it just read, not only its own recent writes.
              // RFC-092 — an observation arrives under its concept, named on the hit.
              const home = h.meta.concept ? ` · under ${String(h.meta.concept).replace("|", ":")}` : "";
              return `• ${h.meta.title} — from ${where}, match ${h.score.toFixed(2)} [${h.id}]${home}\n${body}${h.meta.pointer ? `\n  see: ${h.meta.pointer}` : ""}`;
            });
            // THE TWO HALVES READ DIFFERENTLY ON PURPOSE. A note is true because someone learned
            // it; a chunk is true only while its file has not changed. Saying which is which — and
            // saying STALE out loud — is what stops a drifted paragraph answering with the
            // authority of a human correction.
            const docLines = sections.map((h) => {
              const where = [h.source, h.headingPath && h.headingPath.length ? h.headingPath.join(" › ") : null].filter(Boolean).join("  ›  ");
              // the score rides here too — the notes half always had one, and a shelf without it
              // reads as unranked (his catch, the moment the log finally showed both halves)
              const sc = typeof h.score === "number" ? `, match ${h.score.toFixed(2)}` : "";
              // THE CITATION CARRIES ITS HEADING, so a hit is a way INTO the document rather than a
              // dead end. It read `[corpus:source#]` — a literal `#` with nothing after it — while
              // the heading path sat one variable away, printed in `where` and dropped from the ref.
              //
              // WHAT THAT COST, measured 2026-11-09: an agent answered a doctrine question off four
              // chunks and never opened the file, describing a mechanics table as the lifecycle,
              // because nothing in the result said "there is more of this section". `rfcs.md`'s
              // lifecycle heading resolves to 2,239 characters; the chunk shows a fraction. A
              // citation with an empty anchor makes a chunk read as the whole answer.
              //
              // IT IS THE LAST HEADING, NOT THE PATH. `resolveWhat` matches ONE heading's literal
              // text against a `#`-stripped line, so the `›`-joined path would resolve to nothing —
              // and a reference that does not resolve is worse than an empty one, because it
              // invites a press that fails. The most specific heading is the chunk's own section.
              //
              // NO HEADING, NO ANCHOR. A chunk from before the first heading keeps the bare form
              // rather than guessing at one, which is the same honesty the empty version had.
              const anchor = Array.isArray(h.headingPath) && h.headingPath.length
                ? String(h.headingPath[h.headingPath.length - 1] || "").trim()
                : "";
              // RFC-092 — A CHUNK FROM A STANZA'D DOCUMENT ARRIVES ORIENTED: under the concept that
              // owns its span, with that concept's why and edges as onward leads. The cutter
              // (RFC-093) stamps `concept` on the chunk's meta and search passes it through; a
              // document without a stanza has no stamp, so it answers exactly as it always did.
              let oriented = "";
              if (h.concept) {
                const cm = /^concept:(.+):([^:]+)$/.exec(String(h.concept));
                if (cm) {
                  try {
                    const lk = require("./concepts.cjs").lookup({ id: cm[2], scope: cm[1] });
                    if (lk && lk.found && lk.concept) {
                      const c = lk.concept;
                      const rel = (Array.isArray(c.relations) ? c.relations : [])
                        .map((r) => `    ${r.verb} → ${r.to}${r.relationship ? ` — ${r.relationship}` : ""}`).join("\n");
                      oriented = `\n  under ◆ ${c.label || cm[2]} [${h.concept}]${c.why ? ` — Why: ${c.why}` : ""}${rel ? `\n${rel}` : ""}`;
                    }
                  } catch { /* an owner that cannot be read orients nothing — the chunk still answers */ }
                }
              }
              return `▸ ${where}${h.part ? ` (${h.part})` : ""} — ${h.corpus}${sc} [${h.corpus}:${h.source}#${anchor}]${h.stale ? "\n  ⚠ the file has CHANGED since this was indexed" : ""}${oriented}\n${indent(h.text)}`;
            });
            const parts = [];
            // RFC-092 — THE CONCEPT LAYER ANSWERS FIRST, and names itself as the layer that knew
            // what this IS: the authored block whole — body, Why, provenance as onward leads —
            // with its age, never an excerpt of it.
            if (conceptHits.length) {
              const age = (at) => {
                const d = Math.round((Date.now() - (Number(at) || Date.now())) / (24 * 3600 * 1000));
                return d <= 0 ? "today" : d === 1 ? "1 day old" : `${d} days old`;
              };
              // ask() ranks; the REGISTRY is what holds the authored block — hydrate each hit so
              // the answer is the block whole (body, Why, edges, provenance), never the vector text.
              const conceptsMod = require("./concepts.cjs");
              const cLines = conceptHits.map((h) => {
                const lk = conceptsMod.lookup({ id: h.id, scope: h.scope });
                const c = (lk && lk.found && lk.concept) || h;
                const rel = (Array.isArray(c.relations) ? c.relations : [])
                  .map((r) => `  ${r.verb} → ${r.to}${r.relationship ? ` — ${r.relationship}` : ""}`).join("\n");
                const leads = [].concat(c.docs || []).concat(c.from || []).join(" · ");
                return `◆ ${c.label || h.id} [concept:${h.scope}:${h.id}] — match ${(h.score || 0).toFixed(2)}, ${age(c.at)}${h.via === "alias" ? ` (arrived by alias "${h.matched}")` : ""}\n` +
                  indent(c.body || "") + (c.why ? `\n  Why: ${c.why}` : "") +
                  (rel ? `\n${rel}` : "") + (leads ? `\n  onward: ${leads}` : "");
              });
              // RFC-094 — A QUESTION LANDING BETWEEN TWO CONCEPTS IS TOLD SO, rather than the asker
              // getting both back and being left to notice. The gap is the finding, not the score:
              // two concepts a hundredth apart have not divided a subject between them, they have
              // failed to. Read off the ranking already in hand, so it costs nothing.
              let boundary = "";
              if (conceptHits.length >= 2) {
                const geometry = require("./geometry.cjs");
                const delta = (conceptHits[0].score || 0) - (conceptHits[1].score || 0);
                // AND ONLY WHERE THE TOP CONCEPT ACTUALLY ANSWERED. Two concepts failing equally is
                // not a boundary — it is the coverage finding below, and reporting it as a boundary
                // sends the reader to redraw a line that was never the problem.
                if (delta < geometry.BOUNDARY_GAP && (conceptHits[0].score || 0) >= geometry.ANSWERING_AT)
                  boundary =
                    `\n\n⟂ CONVERGING BOUNDARY — this question landed BETWEEN ` +
                    `[concept:${conceptHits[0].scope}:${conceptHits[0].id}] and [concept:${conceptHits[1].scope}:${conceptHits[1].id}], ` +
                    `${(conceptHits[0].score || 0).toFixed(3)} against ${(conceptHits[1].score || 0).toFixed(3)} — a gap of ${delta.toFixed(3)}, ` +
                    `under the ${geometry.BOUNDARY_GAP} line. The boundary between those two is badly drawn; both answering is the symptom.`;
              }
              parts.push(`LAYER: CONCEPT — the set knows what this IS:\n\n` + cLines.join("\n\n") + boundary);
            }
            if (hits.length)
              parts.push(`LAYER: NOTES — ${hits.length === 1 ? "one note matches" : hits.length + " notes match"} — learned, and editable with remember(id=) / forget():\n\n` + lines.join("\n\n"));
            if (sections.length) {
              // RFC-092 — the chunk layer names itself, and when nothing in the concept set covered
              // the subject while prose did, that is a COVERAGE FINDING, fired for free.
              // RFC-094 — THE COVERAGE FINDING IS PER SECTION, not only for the case where nothing
              // in the concept set matched at all. The coarse form fired when `conceptHits` was
              // empty, so a question answered by one concept and five sections nobody claims drew
              // no finding — and that is the commoner shape of the same miss. `coverageOf` reads
              // the stamp the cutter put on each chunk (RFC-093); no stamp is the finding.
              const cover = require("./geometry.cjs").coverageOf(sections, { question });
              const coverage = !conceptHits.length
                ? " (no concept covers this — a coverage finding; prose exists that the model does not claim)"
                : cover.count
                ? ` (${cover.count} of ${cover.answered} claimed by no concept — a coverage finding)`
                : "";
              const uncovered = cover.count && conceptHits.length
                ? "\n\n  ○ no concept claims: " +
                  cover.findings.map((fnd) => `${fnd.corpus}:${fnd.source}${fnd.heading ? `#${fnd.heading}` : ""}`).join(" · ")
                : "";
              parts.push(`LAYER: CHUNKS — ${sections.length} documentation section(s)${coverage} — derived from files; to change one, fix the file and re-index:\n\n` + docLines.join("\n\n") + uncovered);
            }
            // RFC-078 §2.6 — HOW TO READ WHAT JUST ANSWERED. One line per contributing corpus, at
            // the bottom of the results — instructions where the hits are, not metadata in a
            // manual nobody opens. Two layers: a registry-fed corpus says it is machine-fed with
            // nobody authoring a word (true by construction, off the same `registry:` flag that
            // feeds it), and his `treatment` statement prints on top of that baseline when he has
            // written one. A corpus carrying neither prints nothing.
            const readLines = [...new Set(sections.map((h) => h.corpus))]
              .map((name) => ({ name, t: docs.treatmentOf(docs.corpusNamed(name)) }))
              .filter((x) => x.t)
              .map(({ name, t }) => `◦ ${name} — ${[t.said, t.derived].filter(Boolean).join(" · ")}`);
            const readBlock = readLines.length ? "\n\nHow to read these shelves:\n" + readLines.join("\n") : "";
            return { content: [{ type: "text", text: parts.join("\n\n") + readBlock + heldLine + sunsetLine + blind + foreignLine }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // NAMED FOR THE OPERATION, because that is the only thing that distinguishes it. It was
      // `recent` first — which named one of its two orderings and hid the half you actually reach
      // for during maintenance; nobody scanning a tool list guesses that the way to find a
      // year-old forgotten note is a method called "recent". Then `notes`, which was no better:
      // `context` returns notes too, so the payload distinguishes nothing. The real difference is
      // that SEARCH NEEDS A QUESTION AND LIST DOES NOT — and that is the whole reason this exists,
      // since a question can only ever reach notes you already thought to ask about.
      tool(
        "list",
        "List what is IN the store — the notes themselves, not a search. " +
          "Use it to CURATE rather than to look something up: what you have written lately, and " +
          "what has gone quiet. `context()` can only return notes that match a question you " +
          "already thought to ask, which is exactly the wrong tool for finding the note you " +
          "forgot you wrote. Each line carries age, how many times it has been read, and when it " +
          "was last read. `order: \"stale\"` puts the oldest, least-read notes first — the " +
          "deletion candidates. Old and unread is a signal, never a verdict: read it and decide. " +
          "A MEMORY ROW CARRIES ITS WHOLE DEMAND — how often it was reached, by whom and through " +
          "which door (lookup, search, traverse, held, delivered), because a read count alone " +
          "counts searches and a record delivered at a moment is one nobody looked up. That is the " +
          "evidence a graduate-or-go judgment rests on, and a verdict already recorded is shown so " +
          "you read somebody's decision rather than making it twice.",
        {
          scope: z.string().optional().describe(`"system", "project:<code>", or "agent:<slot>"; defaults to every scope you can see`),
          order: z.enum(["recent", "stale"]).optional().describe(`"recent" (default) = newest first. "stale" = least recently read first, never-read before read.`),
          limit: z.number().optional().describe("how many to list (default 20)"),
        },
        async ({ scope, order = "recent", limit = 20 }) => {
          try {
            const want = scope ? [scope] : scopes.allowed;
            for (const sc of want)
              if (!scopes.allowed.includes(sc)) throw new Error(`scope "${sc}" not available to this session`);
            const now = Date.now();
            // A note older than the log has an unknown read history, never a zero. See usageSince.
            const since = usageSince();
            const age = (iso) => {
              if (!iso) return "—";
              const d = Math.floor((now - Date.parse(iso)) / 86400000);
              if (Number.isNaN(d)) return "—";
              return d <= 0 ? "0d" : d === 1 ? "1d" : d < 60 ? `${d}d` : `${Math.floor(d / 30)}mo`;
            };
            let rows = want.flatMap((sc) => listNotes(sc));
            // STALE = LONGEST UNTOUCHED, where "touched" is read-if-ever-read, written otherwise.
            // The obvious version — never-read first — is wrong, and the live data said so
            // immediately: three of four never-read system notes had been written that same day.
            // Unread-and-new is just new. Falling back to `created` sinks them correctly and
            // floats the thing actually worth looking at: written months ago, never once pulled.
            // Deliberately NOT ranked by hit count either — a note read once last week is doing
            // more good than one read twice a year, and raw totals hide that.
            // RFC-099 SLICE 5 — AND A MEMORY'S LAST TOUCH IS THE LATER OF TWO LEDGERS. `lastHit` is
            // the note sidecar, which only SEARCH stamps; a lookup, a traverse, a released hold and
            // a delivery land in the dial log. Ranking on `lastHit` alone puts a memory dialled this
            // morning at the head of the quietest-first list, which is the one surface where that
            // number decides whether somebody deletes it.
            const touched = (r) => {
              const base = r.lastHit || r.created || "";
              if (!r.demand || !r.demand.last) return base;
              const dialed = new Date(r.demand.last).toISOString();
              return dialed > base ? dialed : base;
            };
            // A note whose history predates the log is not evidence of neglect — it is missing
            // evidence. Rank it by when tracking started rather than by its own age, so it sits
            // with its peers instead of heading the deletion list on a technicality.
            const rank = (r) => (!r.lastHit && since && r.created && r.created < since ? since : touched(r));
            rows.sort(
              order === "stale"
                ? (a, b) => String(rank(a)).localeCompare(String(rank(b)))
                : (a, b) => String(b.created || "").localeCompare(String(a.created || "")),
            );
            rows = rows.slice(0, Math.max(1, Math.min(100, limit)));
            if (!rows.length) return { content: [{ type: "text", text: "Nothing in the store for that scope yet." }] };
            const line = (r) =>
              `• ${r.title} [${r.id}]\n  ${r.scope} · written ${age(r.created)} ago` +
              `${r.by ? ` by ${r.by}` : ""} · read ${r.hits}×` +
              `${
                r.lastHit
                  ? `, last ${age(r.lastHit)} ago`
                  : since && r.created && r.created < since
                  ? " — none since tracking began, earlier unknown"
                  : " — never"
              }` +
              // RFC-099 SLICE 5 — THE DOORS, ON A MEMORY ROW. The line above says `read N×` off the
              // note ledger, which counts searches; this says through which doors the record was
              // actually reached, which is the reading `delivered` was added to keep honest — a
              // subscribed memory's zero search count means either nobody needed it or it worked
              // exactly as designed, and only the breakdown tells those apart.
              `${
                r.demand && r.demand.count
                  ? `\n  reached ${r.demand.count}× — ${Object.entries(r.demand.how).map(([h, n]) => `${h} ${n}`).join(", ")}` +
                    `${r.demand.by.length ? ` · by ${r.demand.by.join(", ")}` : ""}` +
                    `${r.demand.last ? `, last ${age(new Date(r.demand.last).toISOString())} ago` : ""}`
                  : r.shelf === "memory"
                  ? "\n  reached 0× through every door — never looked up, never traversed, never delivered"
                  : ""
              }` +
              // THE VERDICT, when one exists — the whole of "so a keep is not re-litigated". Without
              // it this surface re-presents a record somebody already judged as though nobody had.
              `${
                r.verdict
                  ? `\n  VERDICT ${r.verdict.verdict}${r.verdict.into ? ` → ${r.verdict.into}` : ""}` +
                    `${r.verdict.by ? ` (${r.verdict.by})` : ""}${r.verdict.verdict === "graduating" ? " — the chapter is owed" : ""}`
                  : ""
              }` +
              `${r.pointer ? `\n  see: ${r.pointer}` : ""}`;
            // RFC-092 — observations are GROUPED under their concepts when anyone lists: rows that
            // share a home render under one ◆ heading (groups in the order the list already had),
            // and unfiled rows — the legacy shelf — keep the flat form after them.
            const groups = new Map();
            const flat = [];
            for (const r of rows) {
              const k = r.concept && r.concept.id ? `${r.concept.scope}:${r.concept.id}` : null;
              if (k) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); } else flat.push(r);
            }
            const parts = [];
            for (const [k, g] of groups) parts.push(`◆ under ${k}\n` + g.map(line).join("\n"));
            if (flat.length) parts.push(flat.map(line).join("\n"));
            const body = parts.join("\n\n");
            return { content: [{ type: "text", text: `${rows.length} note${rows.length === 1 ? "" : "s"}, ${order === "stale" ? "quietest" : "newest"} first:\n\n${body}` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // THE NAVIGATING DOOR, beside `context()`'s asking door — never a second way to ask a question.
      // Exact in, structure out: one of four shapes, decided by which argument arrived.
      //
      // VISIBILITY IS POSITIONAL HERE AND CARRIAGE HAS NOTHING TO DO WITH IT. An unscoped ask reads
      // the asker's own ladder — system, its project, its slot — because the scope ladder IS the
      // audience mechanism for concepts. A scope-qualified ask reaches ANYWHERE, which is why the
      // `allowed` guard that `list` applies is deliberately absent: asked by name you reach anything,
      // unasked you see your ladder (RFC-085 d-sibling-hop, and the positional-vs-carried section).
      tool(
        "concepts",
        "NAVIGATE the concept set — what the system formally knows a thing IS. This is the door " +
          "beside `context()`, not a second way to ask a question: ask it by `id` and it answers " +
          "whether that concept EXISTS, with certainty, rather than with a score. Four shapes, " +
          "whichever argument you send: `id` (+`scope`) → that concept, or a refusal naming the " +
          "nearest existing concepts and the scopes they sit in — which is the answer to \"has this " +
          "been defined already\" and the first cheap step before defining anything. `scope` alone " +
          "→ every concept in that scope, complete, with its edge counts. `ref` → the concept at an " +
          "address plus every relation into AND out of it, the documents that type it, who " +
          "references it, the passages pointing here, and the memories filed under it as pointers " +
          "— the same answer `context()` gives for that address, which is the point: two doors, one " +
          "node. THERE IS NO SEARCH HERE ANY MORE (RFC-100 §8) — `question` is retired and refuses " +
          "with the equivalent `context()` call, because one index with two similarity doors meant " +
          "an agent picked the narrower one and never learned what the other half held. Searching " +
          "is `context()`; this verb answers EXISTENCE, the node, the standing set and curation. " +
          "READ FACE IN THE CONSOLE: in mcp__systemview__console scripts, use('autobot.AutobotShell') " +
          "mirrors the read half as Concepts.{exists,inScope,at,ask,findings,converging,resolve,space} " +
          "— hold/drop and every write stay here, with no service door, deliberately.",
        {
          id: z.string().optional().describe("a concept id — answers whether it exists, definitely"),
          scope: z.string().optional().describe(`"system", "project:<code>" or "agent:<slot>" — alone it lists that scope; beside id it narrows`),
          ref: z
            .string()
            .optional()
            .describe(
              "an address — `concept:<id>` in a scope, `concept:<scope>:<id>` across the ladder, or " +
                "`instance:<project>:<path>` for a DOCUMENT as a node: what its foot declares it IS and " +
                "what it points at. A concept dialed this way also lists the documents that type it and " +
                "the ones that reference it, so `who else references what this gap references` is a walk " +
                "rather than a file to open. A document id resolves too, as a secondary lookup — the path " +
                "is the key, and the id rides as an attribute precisely because an id can be renumbered. " +
                "A PASSAGE dials too — `corpus:<name>:<source>#<heading>` answers with where it sits (its " +
                "parent heading, the passage before and after, the concept whose docs= names it) with nothing " +
                "stored for it, so a search hit stops being a dead end."
            ),
          uses: z
            .string()
            .optional()
            .describe(
              "WRITE AN EDGE ON THE PASSAGE in `ref` — the address it points at, a concept or another " +
                "passage. This is the act that creates a chunk's record: a passage nobody wrote on stores " +
                "nothing, and the first edge is what persists one. Stored ONCE and read both ways, so the " +
                "reverse appears on the target's dial for free and writing it by hand is refused as a second " +
                "copy of one fact. Reach for it where you would otherwise write a note ABOUT a passage."
            ),
          relationship: z
            .string()
            .optional()
            .describe("the sentence that goes with the edge — what this passage is DOING for the thing it points at, in your own words. It is a claim you are making, and your slot is recorded with it. ALSO REQUIRED beside a `hold:` that names a passage — there it says what the pinned passage is doing for the WORK, and it is what lets the next agent prune the pin."),
          question: z.string().optional().describe("RETIRED (RFC-100 §8) — the search half of this verb is gone. Ask `context()` instead: it answers definitions, memories and chunks in one result with a slot per kind. Passing this refuses and hands you the equivalent call rather than silently ignoring it"),
          ladder: z.boolean().optional().describe("RETIRED with `question` (RFC-100 §8) — it only ever widened the search this verb no longer performs. `context()` already reads the asker's whole ladder"),
          converging: z.boolean().optional().describe("which concepts have drifted close together — the pairs, with their scores, so a concept written twice is found by asking"),
          hold: z.string().optional().describe("TAKE UP a concept for the run you are in, by address — `concept:<scope>:<id>` or `concept:<id>` — OR A PASSAGE, by its corpus address `corpus:<name>:<source>#<heading>` (his landing 2026-12-26: 'I want you to remember how we work in this particular portion' is a passage pinned to a run). It then STANDS for the run — delivered at moments (the compaction boundary, worklist movement, a drift fire), searchable between them, never composed into every prompt (RFC-095/099) — and clears itself when the run closes. A passage hold REQUIRES `relationship:` — the sentence that lets the next agent prune it — and is refused if the address answers to nothing. A hold rides a worklist: with no sourced run open this is refused"),
          drop: z.string().optional().describe("Put one down, by the same address (a concept's, or a pinned passage's corpus address) — AND THIS IS THE JUDGMENT IN THIS LAYER. A run collects its material, so the act that shapes the set is PRUNING what the collection got wrong, not assembling it. The drop is remembered for the run's life, so re-attaching the document does not undo it. Dropping something you are not holding is not an error"),
          held: z.boolean().optional().describe("THE RELEVANT CONCEPTS standing for each of your open runs — what the work COLLECTED from the documents it attached and the procedure it follows, what you took up by hand, and how long each has stood. An empty answer is a fact about the run, not about the store"),
          run: z.string().optional().describe("Which open run a hold or drop applies to, when you have more than one — defaults to the one you touched most recently"),
          findings: z.boolean().optional().describe("THE INSTRUMENT — what the SET looks like, as named findings rather than pairs to interpret: duplicate suspects, pairs an author declared distinct on purpose, names that collide while the definitions do not, and cross-scope convergences carrying all three ways to read them. AND OVER THE REMEMBERED HALF IT INVERTS — two memories of one fact saved at different times are both true, so they arrive as CORROBORATION carrying the dates and whether the later author had read the earlier record, never as a duplicate to go and delete. It decides nothing; the deciding is yours"),
          limit: z.number().optional().describe("RETIRED with `question` (RFC-100 §8) — it bounded the search this verb no longer performs; `context()` carries its own `limit`, which is now the per-kind slot"),
        },
        async ({ id, scope, ref, question, ladder = false, converging = false, findings = false, hold, drop, held = false, run, limit = 5, uses, relationship }) => {
          try {
            const addr = (c) => conceptStore.addressOf({ id: c.id, scope: c.scope });
            const full = (c) =>
              [
                `${addr(c)}${c.label && c.label !== c.id ? ` — ${c.label}` : ""}`,
                "",
                c.body,
                c.why ? `\nWHY: ${c.why}` : "",
                c.aliases.length ? `\nalso known as: ${c.aliases.join(", ")}` : "",
                c.docs.length ? `\ndocumented by: ${c.docs.join(" · ")}` : "",
                c.from.length ? `\ndecided in: ${c.from.join(" · ")}` : "",
              ]
                .filter((x) => x !== "")
                .join("\n");

            // `ref` — the address shape, with both directions of every edge.
            if (ref) {
              // ── RFC-100 §6 · AN INSTANCE ADDRESS DIALS THROUGH THE SAME DOOR ──────────────────
              //
              // Same verb, same parameter, because `instance:<project>:<path>` is an address in the
              // same grammar and a second door would mean an agent has to know which kind of thing it
              // is holding before it can ask. The answer says what the document IS (its self-concept)
              // and what it POINTS AT, which is the whole of "dial the node".
              // ── RFC-100 §7 · A PASSAGE DIALS AND IS WALKABLE, WITH NOTHING STORED FOR IT ──────
              //
              // A search hit stops being a dead end here. The position is derived, the type is the
              // `docs=` join reversed, and the authored edges — the only part that was ever stored —
              // are read both ways off the single record.
              if (instanceStore.chunkParts(ref)) {
                const pos = chunkPosition(ref);
                if (!pos || !pos.found)
                  return { content: [{ type: "text", text: `DIAL MISSED — ${(pos && pos.why) || `${ref} is not a chunk address`}. That is a POINTER FAULT, not an empty search.` }], isError: true };
                // AN EDGE WRITE RIDES THE SAME PARAMETER PAIR, because the thing you write an edge on
                // is the thing you were just reading, and a separate verb would mean holding the
                // address twice. `uses` present means write; absent means read.
                if (uses) {
                  const w = instanceStore.writeChunkEdge(ref, { ref: uses, relationship: relationship || null, by: identity.slot || identity.projectCode || null });
                  if (!w.ok) return { content: [{ type: "text", text: w.why }], isError: true };
                  return {
                    content: [{ type: "text", text:
                      `${w.created ? "FIRST EDGE on this passage, which is what created its record" : "edge added"} — ${ref}\n` +
                      `  → ${uses}${relationship ? ` — ${relationship}` : ""}\n` +
                      `It is stored once and read both ways: dialing ${uses} now lists this passage, and writing the reverse would be refused as a second copy of one fact.` }],
                  };
                }
                const typed = chunkTypedBy(ref);
                const row = instanceStore.chunkRow(ref);
                const lines = [
                  `${ref} — a passage, ${pos.position} in ${pos.source}, at heading depth ${pos.depth}.`,
                  `  NOTHING IS STORED FOR IT${row ? ` except the ${row.uses.length} edge(s) somebody authored on it` : " — its position is derived from the document's own heading list, and no record was minted"}.`,
                  pos.parent ? `  PART OF: ${pos.parent}` : "  PART OF: nothing — it is a top-level heading",
                  pos.previous ? `  AFTER: ${pos.previous}` : "  AFTER: nothing — it is the first passage in the document",
                  pos.next ? `  BEFORE: ${pos.next}` : "  BEFORE: nothing — it is the last passage in the document",
                  typed.length ? `  DOCUMENTS: ${typed.join(" ")}` : "  DOCUMENTS: no concept's docs= names this passage",
                ];
                if (row && (row.uses || []).length)
                  lines.push("  POINTS AT:\n" + row.uses.map((u) => `    ${u.ref}${u.relationship ? ` — ${u.relationship}` : ""}${u.by ? ` (${u.by})` : ""}`).join("\n"));
                const inbound = instanceStore.chunksReferencing(ref);
                if (inbound.length)
                  lines.push("  POINTED AT BY:\n" + inbound.map((x) => `    ${x.key}${x.relationship ? ` — ${x.relationship}` : ""}${x.by ? ` (${x.by})` : ""}`).join("\n"));
                return { content: [{ type: "text", text: lines.join("\n") }] };
              }
              if (String(ref).startsWith("instance:")) {
                const got = instanceStore.resolve(ref);
                if (!got.found)
                  return { content: [{ type: "text", text: `${got.why}${got.matches ? `\nmatches:\n  ${got.matches.join("\n  ")}` : ""}` }] };
                const n = got.instance;
                const lines = [
                  `${instanceStore.addressOf(n)}${got.by === "docId" ? ` — reached by its document id, which is an ATTRIBUTE here and may move; the address above is the stable one` : ""}`,
                  `  the document at ${n.home}${n.docId ? `, registered as ${n.docId}` : ", with no registry row — its path is its whole identity"}`,
                  `  declared in scope ${n.scope || "(none)"}`,
                  n.of ? `  IS A: ${n.of}` : `  IS A: nothing — its foot declares no concept of its own, only references`,
                ];
                lines.push(
                  (n.uses || []).length
                    ? "  POINTS AT:\n" + n.uses.map((u) => `    ${u.ref}${u.relationship ? ` — ${u.relationship}` : ""}`).join("\n")
                    : "  POINTS AT: nothing"
                );
                return { content: [{ type: "text", text: lines.join("\n") }] };
              }
              const at = conceptStore.resolveRef(ref, scope || scopes.default);
              if (!at) return { content: [{ type: "text", text: `"${ref}" is not a concept address. Write \`concept:<id>\` inside a scope, or \`concept:<scope>:<id>\` across the ladder.` }] };
              const rel = conceptStore.relations(at);
              if (!rel.ok) return { content: [{ type: "text", text: rel.said || rel.why || `no concept at ${ref}` }] };
              const hit = conceptStore.lookup(at);
              dial(hit.concept, "traverse");
              const lines = [full(hit.concept), ""];
              lines.push(
                rel.out.length
                  ? "OUT:\n" + rel.out.map((e) => `  ${e.verb} → ${e.to ? conceptStore.addressOf(e.to) : e.ref + " (unresolvable)"}${e.relationship ? ` — ${e.relationship}` : ""}`).join("\n")
                  : "OUT: nothing",
              );
              lines.push(
                rel.in.length
                  ? "IN:\n" + rel.in.map((e) => `  ${conceptStore.addressOf(e.from)} ${e.verb} → here${e.relationship ? ` — ${e.relationship}` : ""}`).join("\n")
                  : "IN: nothing",
              );
              // ── RFC-100 §6 · THE DOCUMENTS, which is what makes the graph walkable ─────────────
              //
              // "Who else references what this gap references" becomes a walk: dial a definition, see
              // every document that points at it, dial one of those, see what else it points at. The
              // two relations are NAMED SEPARATELY — a document that IS an instance of this concept
              // and one that merely points at it are different facts, and a reader who cannot tell
              // them apart cannot ask "what is this" differently from "who cites this".
              const docs = instanceStore.about(conceptStore.addressOf(at));
              if (docs.of.length)
                lines.push("INSTANCES (documents this concept TYPES):\n" + docs.of.map((d) => `  ${d.address}${d.docId ? ` (${d.docId})` : ""}`).join("\n"));
              if (docs.referencing.length)
                lines.push(
                  "REFERENCED BY:\n" +
                    docs.referencing.map((d) => `  ${d.address}${d.docId ? ` (${d.docId})` : ""}${d.relationship ? ` — ${d.relationship}` : ""}`).join("\n")
                );
              if (!docs.of.length && !docs.referencing.length) lines.push("DOCUMENTS: no registered stanza names this concept.");
              // RFC-100 §7 — THE FREE REVERSE READ. An edge authored on a passage is stored once, so
              // this direction costs nothing and is why writing the reciprocal is refused.
              const passages = instanceStore.chunksReferencing(conceptStore.addressOf(at));
              if (passages.length)
                lines.push(
                  "PASSAGES POINTING HERE:\n" +
                    passages.map((x) => `  ${x.key}${x.relationship ? ` — ${x.relationship}` : ""}${x.by ? ` (${x.by})` : ""}`).join("\n")
                );
              // RFC-100 §8 — THE MEMORIES, AS POINTERS, ON BOTH DOORS. They are already in the IN
              // list above as `filed-under` edges, buried among the laterals in whatever order the
              // registry happens to hold; this is the same facts read as the list a human came for —
              // newest first, labelled, dialable. It is added HERE as well as on `context()`'s dial
              // because `c-the-dial-answers-the-node` says the two answers MATCH for one address, and
              // a §8 row that landed on only the surviving door would make the claim false the moment
              // it was written.
              const mem = conceptStore.memoriesUnder(at);
              if (mem.length)
                lines.push(
                  `MEMORIES FILED HERE (${mem.length}, newest first — pointers; dial one for its body):\n` +
                    mem.map((m) => `  ${m.address} — ${m.label}`).join("\n")
                );
              return { content: [{ type: "text", text: lines.join("\n") }] };
            }

            // `id` — does this exist? A definite yes, or a definite no that says what nearly matched.
            if (id) {
              const want = scope || scopes.default;
              const hit = conceptStore.lookup({ id, scope: want });
              if (hit.found) dial(hit.concept, "lookup");
              if (hit.found)
                return {
                  content: [{ type: "text", text: `EXISTS${hit.via === "alias" ? ` — "${id}" is an alias of ${hit.concept.id}` : ""}\n\n${full(hit.concept)}` }],
                };
              if (hit.why) return { content: [{ type: "text", text: hit.why }], isError: true };
              const near = hit.near.length
                ? "\n\nNearest existing concepts:\n" + hit.near.map((nx) => `  ${conceptStore.addressOf(nx)}${nx.matched === "alias" ? " (by an alias)" : ""} — ${nx.label}`).join("\n")
                : "";
              return { content: [{ type: "text", text: `DOES NOT EXIST — nothing is filed as "${id}" in ${want}.${near}\n\nThis is a definite answer, not an empty search result.` }] };
            }

            // ── RFC-100 §8 · THE SEARCH HALF OF THIS VERB IS RETIRED ─────────────────────────────
            //
            // There was one index and two doors onto it. §8 collapses the READ: `context()` now
            // answers definitions, memories and chunks in one result with a slot per kind, so a
            // second similarity door over the same collection is a second way to ask one question —
            // and the measured cost of two doors is not duplication, it is that an agent picks the
            // narrower one and never learns what the other half held.
            //
            // IT REFUSES BY NAME RATHER THAN VANISHING, which is the whole of the care here. A
            // parameter quietly dropped from a schema comes back as "unexpected argument" or, worse,
            // is accepted and ignored — and every skill that points at this verb would then read as
            // simply not working. The refusal names the replacement and hands back the exact call,
            // so a caller written against the old door is one paste from the new one.
            //
            // WHAT STAYS IS EVERYTHING THAT IS NOT SEARCH: `id` existence (which answers *definitely
            // not*, with the nearest names — similarity cannot say "no"), the node dial on `ref`,
            // the standing surface, the curation instruments, and the edge writes. The `ask()`
            // primitive underneath is untouched and is what `context()`'s definitions slot reads.
            if (question) {
              const asCall = `context({ question: ${JSON.stringify(question)}${scope ? `, scope: ${JSON.stringify(scope)}` : ""} })`;
              return {
                content: [{ type: "text", text:
                  `RETIRED — \`concepts({question})\` no longer searches (RFC-100 §8: one read door). ` +
                  `Both doors always hit the same index; the difference was that this one answered with definitions ALONE, ` +
                  `so a question whose answer was a dated record came back as "nothing is filed on that".\n\n` +
                  `Ask it here instead — definitions, memories and chunks come back in one result, each kind in its own slot:\n\n` +
                  `  ${asCall}\n\n` +
                  `This verb still answers everything that is not a search: \`id\` for whether a concept EXISTS (definitely, with the nearest names — ` +
                  `which is what you want before coining), \`ref\` to dial a node whole, \`scope\` to list one drawer, ` +
                  `\`held\`/\`hold\`/\`drop\` for the standing set, \`findings\`/\`converging\` for curation, and \`uses\` to write an edge.` }],
                isError: true,
              };
            }

            // ── the held set (RFC-095) ────────────────────────────────────────────────────────
            //
            // A hold is an ACT, so these come before the readings. The RUN is resolved here rather
            // than asked of the agent: the door knows the session's place and the worklist knows
            // what is open, so an agent holding a concept while following one procedure never has to
            // name it. With several open the most recently touched wins and `run:` overrides —
            // which run an entry rides is an execution detail RFC-095 deliberately does not claim.
            const placeOfMe = String(identity.projectCode || "").toLowerCase() || null;
            const openSourced = () => {
              try {
                const worklist = require("./worklist.cjs");
                return (worklist.openRunsFor(`session:${placeOfMe}:ask`) || [])
                  .filter((r) => r && conceptStore.isSourcedRun(r.source))
                  .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
              } catch {
                return [];
              }
            };

            if (hold || drop) {
              // RFC-100 §2's HAND DOOR (his landing 2026-12-26) — a hold or drop may name a PASSAGE
              // beside a concept, by the same corpus address a foot pins. The test is the collection's
              // own (`chunkAddress`), branched BEFORE the concept resolver for exactly the reason
              // collectFor branches there: a corpus address handed to resolveRef answers "not a
              // concept address", which is correct for a typo and exactly wrong for a passage.
              const asChunk = conceptStore.chunkAddress(String(hold || drop).trim());
              const target = asChunk ? null : conceptStore.resolveRef(String(hold || drop).trim(), scope || scopes.default);
              if (!asChunk && !target)
                return {
                  content: [{ type: "text", text: `"${hold || drop}" is not a concept address. They look like \`concept:<id>\` (your own scope) or \`concept:<scope>:<id>\` — the same form \`docs=\` and \`to=\` take. A PASSAGE holds too: \`corpus:<name>:<source>#<heading>\`.` }],
                  isError: true,
                };
              const runs = openSourced();
              // RESOLVED BY ID AS WELL AS BY SOURCE, because the ID is what every reply PRINTS.
              // `run:` matched `r.source` only — so an agent passing the id out of "attached gap G-93
              // on run rmy3hmyja01" resolved to nothing. Reported by buapi-3e after eliminating the
              // run and the worklist write themselves; the id is the most natural thing to pass and
              // it was the one string that could not work.
              const runIdOf = (r) => String((r && r.owner) || "").replace(/^run:/, "");
              const chosen = run ? runs.find((r) => r.source === run || runIdOf(r) === run) || null : runs[0] || null;

              // AND AN UNRESOLVABLE RUN IS REFUSED FOR BOTH VERBS, which is the half that turned a
              // typo into a silently undurable judgment. This guard sat BELOW the drop branch, so
              // `hold` was refused by name while `drop` fell through with `chosen === null` — and a
              // drop with no run removes the row from EVERY run and writes NO TOMBSTONE (the verb says
              // so itself: "a drop with no run is a drop from every run, so there is nothing to
              // tombstone against"). The agent read "Put down …", watched the count fall, and the
              // concept came back on the next attach carrying every attribution it ever had, because
              // nothing had been recorded against it. Measured end to end by buapi-3e across three
              // documents; the eliminations are theirs and the reading of this branch is why.
              if (run && !chosen) {
                const names = runs.map((r) => `${r.source} (${runIdOf(r)})`);
                return {
                  content: [{ type: "text", text: `You have no open run matching "${run}" — \`run:\` takes a run's SOURCE or its id.${names.length ? ` Open right now: ${names.join(", ")}.` : " Nothing sourced is open."}` }],
                  isError: true,
                };
              }

              if (drop && asChunk) {
                const d = conceptStore.dropChunk({ chunk: asChunk, ...(chosen ? { run: chosen.source } : {}), by: placeOfMe });
                return {
                  content: [{ type: "text", text: d.dropped ? `Put down the passage ${asChunk}${chosen ? ` for ${chosen.source}` : ""}.${d.remembered ? " It stops standing on your next prompt, and the judgment is remembered for that run — re-attaching a document that pins it will not bring it back." : " It stops standing on your next prompt — but with no sourced run open there is nothing to remember it against, so a foot that pins it may bring it back."}` : `You were not holding ${asChunk}, so nothing changed.` }],
                };
              }
              if (hold && asChunk) {
                // THE PASSAGE MUST ANSWER BEFORE IT IS PINNED. A hand pin of a dead address would
                // deliver "NO LONGER IN THE DOCUMENT" forever — honest at delivery, but the honest
                // moment is NOW, while the author who typed the heading is standing here to fix it.
                const sec = resolveWhat(asChunk, ["system"]);
                if (!sec || !String((sec && sec.body) || "").trim())
                  return {
                    content: [{ type: "text", text: `POINTER FAULT — ${asChunk} answers to nothing. The heading may have been renamed or re-cut, or the corpus name is off; ask context("<the subject>") to find where that passage lives now, then hold the address it prints.` }],
                    isError: true,
                  };
                const h = conceptStore.holdChunk({ chunk: asChunk, relationship, run: chosen && chosen.source, by: placeOfMe, session: scopes.session });
                if (!h.ok) return { content: [{ type: "text", text: h.why }], isError: true };
                const others = runs.length > 1 && !run ? `\n\nYou have ${runs.length} sourced runs open and this rode the one you touched most recently. Pass \`run:\` to aim it at another: ${runs.map((r) => r.source).join(", ")}.` : "";
                return {
                  content: [{ type: "text", text: `${h.already ? "Already holding" : "Holding"} the passage ${h.address} for ${chosen.source}. Its heading STANDS for the run — the prose one dial away, re-delivered whole at a moment when it goes stale, never composed into every prompt — until you drop it or that run closes.${others}` }],
                };
              }
              if (drop) {
                const d = conceptStore.drop({ id: target.id, scope: target.scope, ...(chosen ? { run: chosen.source } : {}), by: placeOfMe });
                return {
                  content: [{ type: "text", text: d.dropped ? `Put down ${conceptStore.addressOf(target)}${chosen ? ` for ${chosen.source}` : ""}.${d.remembered ? " It stops standing on your next prompt, and the judgment is remembered for that run — re-attaching a document that names it will not bring it back." : " It stops standing on your next prompt — but with no sourced run open there is nothing to remember it against, so a later collection may bring it back."}` : `You were not holding ${conceptStore.addressOf(target)}, so nothing changed.` }],
                };
              }
              const h = conceptStore.hold({ id: target.id, scope: target.scope, run: chosen && chosen.source, by: placeOfMe, session: scopes.session });
              if (!h.ok)
                return { content: [{ type: "text", text: h.why }], isError: true };
              const others = runs.length > 1 && !run ? `\n\nYou have ${runs.length} sourced runs open and this rode the one you touched most recently. Pass \`run:\` to aim it at another: ${runs.map((r) => r.source).join(", ")}.` : "";
              return {
                content: [{ type: "text", text: `${h.already ? "Already holding" : "Holding"} ${h.address} for ${chosen.source}. It STANDS for the run — delivered at moments when it drifts stale, searchable in between, not composed into every prompt — until you drop it or that run closes.${others}` }],
              };
            }

            if (held) {
              const sets = conceptStore.heldSets({ by: placeOfMe });
              const open = new Set(openSourced().map((r) => r.source));
              const live = (sets.runs || []).filter((r) => open.has(r.run));
              // NOTHING IS STANDING THAT THE WORK DID NOT NAME (RFC-099 §4). This sentence used to
              // read "the set starts empty and only `hold` fills it", which has been false since
              // collection landed — a run DOES fill its own set, from the documents it attached and
              // the procedure it follows. What is still true, and is the thing his ruling protects,
              // is that nothing arrives from the harness: *"if they get a default, then they won't
              // build their own."* So an empty answer names the two things that would change it.
              if (!live.length) {
                // AND IT BRANCHES ON WHETHER ANYTHING WAS ATTACHED (G-139), because prescribing the
                // attach to a run that has already attached is the instrument answering about a
                // different run than the one asking. Measured on this gap's own processing walk: I
                // attached G-139 at the front, asked what was standing, and was told to attach the
                // thing the work is about. Both clauses of the old sentence were true — the
                // document declares nothing and `gap-processing` carries no stanza — and the REMEDY
                // was the act performed one call earlier.
                // AND IT NAMES THE REASON HERE RATHER THAN SENDING THE READER TO THE ATTACH REPLY,
                // because the claim says bare emptiness is never the answer at EITHER door and an
                // agent asking what it is standing on is the second one. `readingsFor` is the
                // read-only half of the collection: same five readings, no hold row written, so a
                // question about state does not mutate it to explain itself.
                const SAID = {
                  "declares-nothing": "declares no concepts and points at none",
                  "points-elsewhere": "only points at concepts that live elsewhere, none of which resolved",
                  "declared-not-registered": "declares concepts the store has no rows for — its corpus needs indexing",
                  "stanza-refused": "carries a stanza whose scope was refused, so nothing in it was read",
                  unreadable: "is registered but could not be read",
                  unresolved: "resolved to no registered document",
                  "carries-no-document": "carries no document to stand on",
                  "has-material": "has material the run is not standing on — drop it if that was deliberate",
                };
                let reasons = [];
                try {
                  const wl = require("./worklist.cjs");
                  // THE ROWS `openSourced` ALREADY HANDS BACK CARRY THE ATTACHMENTS — `all()` ships
                  // them (that is what the abandoned-run excuse reads), so re-finding the run by a
                  // session id is both redundant and wrong: this door's identity is a slot, and
                  // `openSourced` composes `session:<slot>:ask` itself. Looking it up again by
                  // `scopes.session` found nothing and the reasons came back empty — the branch was
                  // there and silent, which is this gap's own disease in my own fix for it.
                  for (const r of openSourced()) {
                    const atts = wl.attachmentsOf(r || {});
                    if (!atts.length) continue;
                    for (const e of await conceptStore.readingsFor({ attachments: atts }))
                      reasons.push(`${e.via} ${SAID[e.reading] || e.reading}${e.why ? ` (${e.why})` : ""}`);
                  }
                } catch {
                  reasons = [];
                }
                return {
                  content: [{
                    type: "text",
                    text: reasons.length
                      ? `Nothing is standing, and it is NOT because nothing was attached. Why each attachment gave you nothing:\n- ${reasons.join("\n- ")}\n` +
                        `Re-attaching will not change any of those. \`hold\` is for a concept you coined mid-work.`
                      : `Nothing is standing. A run collects its concepts from the documents it is working on and from the procedure it follows — ` +
                        `so an empty set means this run has attached no document that declares any, and its source carries no document of its own. ` +
                        `Nothing is ever handed to you by default. The way to change it is \`worklist attach\` on the thing the work is ABOUT ` +
                        `(the arc, the RFC, the gap, the report), which puts you on everything that document declares; \`hold\` is for one you coined mid-work.`,
                  }],
                };
              }
              const age = (ms) => {
                const m = Math.floor((Number(ms) || 0) / 60000);
                return m < 1 ? "just now" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
              };
              const body = live
                .map(
                  (r) =>
                    `${r.run} — ${r.count} relevant (${r.collected} collected, ${r.takenUp} taken up):\n` +
                    // WHAT NAMED IT, on every line. The agent's own judgment in this layer is the
                    // DROP, and a drop is only decidable against where a concept came from: one the
                    // work declared is the material, one taken up by hand is the agent's own call.
                    r.concepts
                      .map((c) => `  ${c.address}  [${c.via && c.via.length ? `from ${c.via.join(", ")}` : "taken up"}, ${age(c.heldMs)}]`)
                      .join("\n")
                )
                .join("\n\n");
              return { content: [{ type: "text", text: `${body}\n\nEach set clears itself when its run closes, and so does anything you dropped from it. Dial any address verbatim for the full definition.` }] };
            }

            // `findings` — THE INSTRUMENT (RFC-094). The classification over the pairs below: which
            // closeness an author declared intentional, which nobody has, which names collide while
            // the definitions do not, and what a cross-scope pair might mean. It is the agent-facing
            // door the plan needed and did not name — without one, pointing `context-maintenance` at
            // an instrument points it at something nobody can call (`d-the-verb-carries-the-reading`).
            if (findings) {
              const geometry = require("./geometry.cjs");
              const read = scope ? geometry.findings({ scope }) : geometry.findings({ scopes: scopes.allowed });
              if (!read.ok) return { content: [{ type: "text", text: read.why }], isError: true };
              // RFC-099 SLICE 6 — BOTH HALVES IN THE HEADLINE, because an empty CONCEPT pass and an
              // empty MEMORY pass are different facts and only the first is a clean vocabulary. One
              // number here would make a store holding no memories read exactly like one whose
              // memories nobody compared, which is the reading this instrument exists to prevent.
              const where = scope ? ` in ${scope}` : ` across ${scopes.allowed.join(", ")}`;
              const head =
                `${read.compared} concept bodies compared${where}, duplicates at ${read.thresholds.duplicateAt}` +
                ` · ${read.comparedMemories} memories compared, corroboration at ${read.thresholds.corroborationAt}`;
              if (!read.count)
                return { content: [{ type: "text", text: `${head} — nothing to report. No pair has drifted together, no two names collide, nothing crosses a scope, and nothing has been observed twice. Empty here means CHECKED, not skipped.` }] };
              const KIND = {
                "duplicate-suspect": "DUPLICATE SUSPECT — close bodies, and nobody has said the closeness is intended",
                "declared-distinct": "declared distinct — an author wrote the edge saying what the difference IS",
                "name-collision": "NAMES COLLIDE — the definitions genuinely differ, so the convergence reading cannot see this",
                "cross-scope-convergence": "ACROSS SCOPES — three ways to read it, and this does not decide which",
                // THE INVERSION, and the label has to carry it. Over the remembered half closeness is
                // EVIDENCE: two memories of one fact saved at different times are both true, so this
                // is never a pair to go and delete.
                corroboration: "CORROBORATION — observed more than once, and both records are true: closeness here is evidence, never a duplicate",
              };
              const when = (ms) => (Number.isFinite(Number(ms)) ? new Date(Number(ms)).toISOString().slice(0, 10) : "—");
              // ── THE FAMILY COLLAPSE (2026-12-26) — what a READER is shown, over the same findings ──
              //
              // A generated family buries its own signal: `system` answered 134 duplicate suspects
              // with the only real pair, `block-tabs ≈ block-tab` at 0.978, sitting in 133
              // near-identical lines. The list was already sorted and the signal was already first,
              // so ORDERING was never the defect — VOLUME was, and a reader who has to scroll 133
              // pairs to learn there is nothing else does not read it.
              //
              // THE FINDINGS ARE NOT FILTERED, they are grouped: every pair is still in
              // `read.findings` with `family` and `outlier` on it, and a caller reading
              // programmatically gets all of them. What is collapsed is the PRINTING — and the
              // dropped count is said out loud, because a reading that silently showed 1 of 134
              // would be the enumeration defect wearing a summary.
              const famOf = new Map(read.families.map((f) => [`${f.scope}|${f.prefix}|${f.of}`, f]));
              const famKey = (fnd) => {
                const ends = fnd.concepts || fnd.memories || [];
                return ends.length === 2 && fnd.family ? `${ends[0].scope}|${fnd.family}|${fnd.kind}` : null;
              };
              const famLine = (f) => {
                const band = f.band ? `${f.band[0].toFixed(3)}–${f.band[1].toFixed(3)}` : "no scores";
                // BOTH READINGS, because neither rule is the rule: `block-*` is 62 members all
                // declaring one parent, `capability-*` is a real 17-member family with NO shared edge
                // at all. A line that printed only the structural half would call capability a false
                // grouping, and one that printed only the prefix would call `the-*` a family.
                const struct = f.parent
                  ? `every member declares ${f.parent.edge} (${f.parent.from}/${f.parent.from})`
                  : `PREFIX ONLY — no edge these members share, so this grouping is a naming scheme and not a structure`;
                const kept = f.outliers
                  ? `${f.outliers} shown individually below — clear of the next pair in this family by more than ${f.gap}`
                  : `no pair in it stands clear of the next by ${f.gap}, so the family collapses whole`;
                return `• FAMILY ${f.prefix}-* — ${f.pairs} of the ${f.of} findings are this family against itself\n    ${f.members} members in ${f.scope}, scores ${band}\n    ${struct}\n    ${kept}`;
              };
              const seen = new Set();
              const shown = read.findings.filter((fnd) => {
                const k = famKey(fnd);
                if (!k || !famOf.has(k)) return true;
                return fnd.outlier === true;
              });
              const body = shown
                .map((fnd) => {
                  // A CORROBORATION'S ENDS ARE `memories`, NOT `concepts` — named for what they are,
                  // and read here for the same reason. A renderer that only knew one field name would
                  // have thrown on the first corroboration ever emitted.
                  const ends = (fnd.concepts || fnd.memories || []).map((c) => conceptStore.addressOf(c)).join(" ≈ ");
                  const detail = [
                    fnd.score ? `${fnd.score.toFixed(3)}` : null,
                    fnd.head ? `shared name "${fnd.head}"` : null,
                    fnd.declared ? `${fnd.declared.verb} — ${fnd.declared.relationship || "no sentence on the edge"}` : null,
                    // THE DATES ARE THE PAYLOAD. The claim's sentence is "observed N times, across
                    // these dates" — a corroboration without them is a similarity score wearing the
                    // word, and the dates are what let a reader see whether this is a fact that keeps
                    // being rediscovered or two saves from one afternoon.
                    fnd.dates ? `observed ${fnd.observed}×, ${Object.values(fnd.dates).map(when).sort().join(" and ")}` : null,
                  ].filter(Boolean).join("  ·  ");
                  // AND THE PROVENANCE, which is the half that keeps the word honest: two authors
                  // reaching one fact and one author restating something half-remembered produce the
                  // SAME closeness, and only the dial log tells them apart.
                  const prov = fnd.provenance ? `\n    ${fnd.provenance.reading.toUpperCase().replace(/-/g, " ")} — ${fnd.provenance.why}` : "";
                  const readings = fnd.readings ? "\n" + fnd.readings.map((r) => `      ${r.reading}: ${r.says}`).join("\n") : "";
                  return `• ${KIND[fnd.kind] || fnd.kind}\n    ${ends}${detail ? `\n    ${detail}` : ""}${prov}${readings}`;
                })
                .join("\n\n");
              const famBody = read.families.length ? read.families.map(famLine).join("\n\n") + "\n\n" : "";
              const collapsed = read.findings.length - shown.length;
              const note = collapsed
                ? `\n\n${collapsed} pair(s) are inside the families above and are not printed individually — they are still in the findings themselves, each tagged with its family, and \`converging\` prints every pair with its score.`
                : "";
              const tally = Object.entries(read.counts).map(([k, v]) => `${v} ${k}`).join(", ");
              return {
                content: [{ type: "text", text: `${head} — ${read.count} finding(s): ${tally}\n\n${famBody}${body}${note}\n\nNothing here is an instruction. A duplicate suspect is a pair worth reading, and the remedy for one that is correctly two concepts is to write the edge saying what the distinction is — which is work the ontology wanted anyway. A CORROBORATION is the opposite errand: independent arrivals at one fact are the strongest signal that the fact belongs in a chapter, so the move there is to WRITE IT UP and let the records graduate, never to delete one of them.` }],
              };
            }

            // `converging` — the pairs and the scores underneath that classification.
            if (converging) {
              const read = scope ? conceptStore.converging({ scope }) : conceptStore.converging({ scopes: scopes.allowed });
              if (!read.ok) return { content: [{ type: "text", text: read.why }], isError: true };
              const head = `${read.compared} concept bodies compared${scope ? ` in ${scope}` : ` across ${scopes.allowed.join(", ")}`}, at ${read.threshold}`;
              if (!read.count)
                return { content: [{ type: "text", text: `${head} — no pair has drifted that close. Aliases are excluded from this reading, so a name sitting on another concept's body is never counted as a convergence.` }] };
              const body = read.pairs
                .map((pr) => `• ${pr.score.toFixed(3)}  ${conceptStore.addressOf(pr.a)} ≈ ${conceptStore.addressOf(pr.b)}${pr.crossScope ? "   [across scopes]" : ""}`)
                .join("\n");
              return { content: [{ type: "text", text: `${head} — ${read.count} converging pair(s):\n\n${body}\n\nA pair across scopes may be one concept written twice, or the same word meaning two things in two places. The reading does not decide which.` }] };
            }

            // `scope` alone — the whole scope, complete.
            if (scope) {
              const all = conceptStore.enumerate({ scope });
              if (!all.ok) return { content: [{ type: "text", text: all.why }], isError: true };
              if (!all.count) return { content: [{ type: "text", text: `${scope} holds no concepts yet.` }] };
              const body = all.concepts
                .map((c) => `  ${c.id}${c.label !== c.id ? ` — ${c.label}` : ""}  [${c.out} out, ${c.in} in${c.aliases.length ? `, aka ${c.aliases.join("/")}` : ""}]`)
                .join("\n");
              return { content: [{ type: "text", text: `${all.count} concept(s) in ${scope} — the complete set, not a sample:\n\n${body}` }] };
            }

            return {
              content: [{ type: "text", text: "Send one of: `id` (does this exist?), `scope` (what does this scope hold?), `ref` (the concept at an address and its edges), `question` (search the bodies), `findings: true` (what the SET looks like — duplicates, collisions, cross-scope pairs, named), `converging: true` (the raw pairs and scores underneath that), `hold`/`drop` (take up a concept for the run you are in, or put it down), or `held: true` (what you are holding now)." }],
              isError: true,
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        "subscribe",
        "Subscribe YOURSELF to context that ALREADY EXISTS — a corpus section, a note somebody " +
          "else wrote, a note from an earlier session. For a note you are writing or correcting " +
          "right now, do NOT come here: `remember` carries a required `subscribe` parameter and " +
          "subscribes it in the same call, with no id to pass. The reader " +
          "subscribes, the content is never touched, and only your own attention is spent. Use it " +
          "for what you will need at a moment you won't think to ask: \"post-compaction\" (meets " +
          "you on the far side, where a summary has replaced your reasoning — the sharpest use), " +
          "\"session-start\" (rides the composition like presence), \"every-turn\" (ahead of every " +
          "prompt — highest rent, smallest shelf). Every subscription ENDS — a clock (default 7d), " +
          "a delivery count, or a run-condition — and a dead subscription is deleted, never piled. " +
          "Your shelves are capped; the refusal names what to unsubscribe. Visible and editable in " +
          "your profile.",
        {
          what: z.string().describe("note:<id>@<scope> (any scope you can read, including system) or corpus:<name>:<source>#<heading>"),
          when: z.union([z.string(), z.array(z.string())]).describe("one or more moments, comma-separated or a list: every-turn | session-start | post-compaction"),
          until: z
            .object({
              ttl: z.string().optional().describe("a clock, like \"7d\" or \"12h\" (max 30d). The default gate: 7d"),
              turns: z.number().optional().describe("a delivery count, 1\u201350 — delivered N times, then gone (no waiting for a week to pass)"),
              run: z.string().optional().describe("a condition: ends when a CLOSED run with this worklist source exists, e.g. \"skill:doc-maintenance\" — the record clears it, never your say-so"),
            })
            .optional()
            .describe("when the subscription ENDS. Omit for the 7d clock. A clock may back up a count or condition."),
          // A SUBSCRIPTION IS A HOOK, SO IT HAS A HOOK'S OTHER TWO AXES. Both optional, and
          // omitting them is the behaviour this tool has always had.
          if: z
            .record(z.any())
            .optional()
            .describe(
              'optional CONDITION on the moment, the same declarative match a hook uses: ' +
                '{"trigger": "auto"} to meet only automatic compactions, {"text": {"contains": "deploy"}} ' +
                'to meet only turns that mention one. Omit for "every time this moment happens". ' +
                "Operators: equals not contains startsWith endsWith matches in gt gte lt lte exists"
            ),
          rate: z
            .string()
            .optional()
            .describe(
              'optional CADENCE — how often this may be delivered at all, which is a different ' +
                'axis from the moment: once-per-day | once-per-week | once-per-month | ' +
                'cooldown:<duration> (30m, 24h, 3d12h, 2w). Use it to put something on every-turn ' +
                "without paying for it every turn. Omit for every matching moment."
            ),
        },
        async (args) => {
          try {
            const r = subscribe(scopes, args);
            const gate = r.until.turns ? `${r.until.turns} deliveries` : r.until.run ? `until run ${r.until.run} closes` : `until ${new Date(r.until.untilTs).toISOString().slice(0, 10)}`;
            return { content: [{ type: "text", text: `Subscribed to "${r.title}" (${r.chars} chars) at ${r.when.join(" + ")}, ${gate}. It will be delivered unasked, then the subscription dies on its own.` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        }
      ),
      tool(
        "unsubscribe",
        "End one of your context subscriptions by its `what` — the delivery preference dies, the " +
          "content survives untouched in the store or corpus. Also the verb a full-shelf refusal " +
          "points at.",
        { what: z.string().describe("the subscription's what, exactly as `subscriptions` lists it") },
        async (args) => {
          try {
            const r = unsubscribe(scopes, args);
            return { content: [{ type: "text", text: `Unsubscribed from ${r.what} — ${r.left} subscription${r.left === 1 ? "" : "s"} remain.` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        }
      ),
      tool(
        "subscriptions",
        "Your standing context subscriptions — what meets you, at which moments, and when each " +
          "one ends. The same rows the profile shows.",
        {},
        async () => {
          try {
            const defs = require("./definitions.cjs");
            if (!scopes.slot) return { content: [{ type: "text", text: "This session has no agent slot — no subscriptions." }] };
            const subs = defs.subscriptionsOf(scopes.slot);
            if (!subs.length) return { content: [{ type: "text", text: "No subscriptions. subscribe() sets one." }] };
            const st = readSubsState();
            const rows = subs.map((r) => {
              const gate = r.until.turns
                ? `${st[`${scopes.slot}|${r.what}`] || 0}/${r.until.turns} deliveries spent`
                : r.until.run
                ? `until run ${r.until.run} closes`
                : r.until.untilTs
                ? `until ${new Date(r.until.untilTs).toISOString().slice(0, 10)}`
                : "no gate (?)";
              // `if` and `rate` print only when set, so a row that uses neither reads exactly as
              // it always has \u2014 the whole point of adding them as optional axes.
              const cond = r.if && Object.keys(r.if).length ? ` \u00b7 only when ${JSON.stringify(r.if)}` : "";
              const rate = r.rate ? ` \u00b7 at most ${r.rate}` : "";
              return `\u26a1 ${r.what}\n  at ${r.when.join(" + ")} \u00b7 ${gate}${cond}${rate}`;
            });
            return { content: [{ type: "text", text: rows.join("\n") }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "forget",
        "Delete a note from the context store by id — use when a note is wrong or stale and should " +
          "not just be superseded but removed. It's your store to keep clean. The short id a surface " +
          "prints in brackets is enough; an id matching nothing is REFUSED by name, never reported as " +
          "deleted, and the note's subscription goes with it.",
        {
          id: z.string().describe("the note id — the full slug, or the short one in brackets"),
          scope: z.string().optional().describe("the note's scope; defaults to your agent scope"),
        },
        async ({ id, scope }) => {
          try {
            // A CHUNK ID IS NOT A NOTE ID, and the refusal has to TEACH — `context` now hands back
            // both kinds in one answer, so the first thing an agent will try is forgetting the
            // wrong one. `corpus:path#n` is the shape. Saying "no" alone would leave it believing
            // the chunk is un-removable; the fix is a different verb on a different thing.
            if (/^[a-zA-Z0-9._-]+:.+#\d*$/.test(String(id)))
              return {
                content: [{ type: "text", text:
                  `"${id}" is a DOCUMENTATION chunk, not a note — there is nothing to forget. A chunk is derived from a file, ` +
                  `so an edit or a deletion here is overwritten on the next index. Fix the source document and re-index the corpus ` +
                  `(docsIndex), or drop the corpus entirely (docsDrop). If the chunk is wrong, the FILE is wrong.` }],
                isError: true,
              };
            const p = place(scope || scopes.default);
            if (!p || !scopes.allowed.includes(p.scope)) throw new Error(`scope not available to this session`);
            const gone = await deleteNote(p.scope, id);
            // A DELETED NOTE LEFT ITS SUBSCRIPTION STANDING, pointing at content that no longer
            // exists — two were dangling the night this was measured. The shelf goes in the same
            // motion, and the answer SAYS so: a subscription dropped silently is a delivery the
            // agent still believes it has.
            let shelf = "";
            try {
              unsubscribe(scopes, { what: `note:${gone.id}@${p.scope}` });
              shelf = " Its subscription went with it.";
            } catch {}
            // RFC-099 — AND WHAT WENT WITH IT. `deleteNote` routes a memory through `retire`, which
            // runs the SWEEP, and it reports `memoriesCollected` — this reply dropped it, so an agent
            // forgetting a concept's last record was told one thing was deleted while several were.
            // Mechanism (a) of note 7xh6, the third instance in this file.
            const swept = Number(gone.memoriesCollected || 0)
              ? ` ${gone.memoriesCollected} memor${gone.memoriesCollected === 1 ? "y" : "ies"} went with it: ${(gone.collected || []).join(" · ")}.`
              : "";
            return {
              content: [{ type: "text", text:
                `Forgot ${gone.id} from ${p.scope}.${gone.asked ? ` ("${gone.asked}" resolved to it.)` : ""}${swept}${shelf}` }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // RFC-099 §3.5 — THE FORK. A memory is a record in transit by construction: it graduates into
      // a document or it goes away, and THERE IS NO THIRD DOOR where it simply stays a memory. This
      // is where that judgment is RECORDED, which is what stops the next pass over the same stale
      // shelf re-litigating a decision somebody already made.
      //
      // IT IS NOT `forget` AND THE DIFFERENCE IS NOT CEREMONY. `forget` is for a record that was
      // WRONG — a correction, where nothing was learned and nothing is owed. A fork is for a record
      // that did its job: the question is whether what it says is durable enough to be written up,
      // and the answer is worth keeping whichever way it goes.
      tool(
        "fork",
        "SETTLE AN AGED MEMORY'S FORK — graduate it into a document, or let it go — and record the " +
          "verdict so nobody judges it twice. A memory is a record in transit: it is one dated " +
          "observation, and a FACT is what gets composed from a cluster of them, so the only two " +
          "outcomes are the chapter and the drop. `graduating` is the one verdict that leaves the " +
          "record standing and it OWES the chapter it named; `graduated` retires it once that " +
          "chapter exists; `dropped` retires it now. A graduation with no `into` is refused — a " +
          "keep by another name is the third door this does not have. NOT the same verb as " +
          "`forget`: that one is for a record that was WRONG, where nothing was learned and nothing " +
          "is owed. Age is what OPENS this question and never what answers it — `list` with " +
          "`order: \"stale\"` hands you each candidate's whole demand to answer it from.",
        {
          id: z.string().describe("the memory's id — the short one a surface printed is enough"),
          verdict: z.enum(["graduating", "graduated", "dropped"]).describe("graduating = the chapter is owed and the record stands · graduated = the chapter exists, retire it · dropped = it goes now"),
          into: z.string().optional().describe("the chapter this graduates into — a corpus address or a document. REQUIRED for both graduate verdicts"),
          why: z.string().optional().describe("the reasoning, for whoever reads this verdict later — what the evidence actually said"),
          scope: z.string().optional().describe("the memory's scope; defaults to your agent scope"),
        },
        async ({ id, verdict, into, why, scope }) => {
          try {
            const p = place(scope || scopes.default);
            if (!p || !scopes.allowed.includes(p.scope)) throw new Error(`scope not available to this session`);
            // THE SHORT ID RESOLVES, by the same rule every other by-id verb here applies: exactly
            // one match proceeds, anything else refuses BY NAME. Every surface prints the short id
            // in brackets, so that is what an agent copies — and a verb that answered "done" while
            // addressing nothing is a measured failure of this exact shape.
            const memoryIds = conceptStore.read()
              .filter((r) => r && r.scope === p.scope && r.kind === "memory")
              .map((r) => r.id);
            const exact = memoryIds.includes(id);
            const partial = exact ? [id] : memoryIds.filter((x) => x.includes(id));
            if (!exact && partial.length > 1)
              throw new Error(`"${id}" matches ${partial.length} records here (${partial.join(" · ")}) — name one, no verdict was recorded`);
            if (!partial.length)
              throw new Error(`no memory "${id}" in ${p.scope} — a verdict addresses a record, and nothing was recorded`);
            const r = await conceptStore.fork({ id: partial[0], scope: p.scope, verdict, into, why, by: scopes.by });
            if (!r || !r.ok) throw new Error((r && r.why) || "the verdict was not recorded");
            if (verdict === "graduating")
              return { content: [{ type: "text", text:
                `Recorded: ${r.id} is GRADUATING into ${r.into}. The record stands and the chapter is owed — ` +
                `nobody will re-litigate it, and \`list\` shows the commitment beside it. ` +
                `Call fork again with graduated once ${r.into} exists.` }] };
            // AND THE SWEEP'S OWN COUNT, in the same answer rather than found smaller later —
            // c-nothing-disappears-silently applies to a removal however it was decided.
            const swept = Number(r.memoriesCollected || 0)
              ? ` ${r.memoriesCollected} further memor${r.memoriesCollected === 1 ? "y" : "ies"} went with it: ${(r.collected || []).join(" · ")}.`
              : "";
            let shelf = "";
            try { unsubscribe(scopes, { what: `note:${r.id}@${p.scope}` }); shelf = " Its subscription went with it."; } catch {}
            return { content: [{ type: "text", text:
              `Recorded: ${r.id} ${verdict === "graduated" ? `GRADUATED into ${r.into} and was retired` : "DROPPED"} from ${p.scope}.` +
              `${swept}${shelf} The verdict is on the record, so this judgment is not made twice.` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "docsList",
        "What documentation corpora exist — name, kind, WHO CARRIES IT (an unscoped search reads " +
          "only the ones you carry; naming one reads it regardless), how many files and chunks, " +
          "when each was last indexed, and how many chunks have drifted from the file on disk.",
        {},
        async () => {
          try {
            const rows = docs.listCorpora();
            if (!rows.length) return { content: [{ type: "text", text: "No corpora configured yet (~/.autobot/corpora.json)." }] };
            const body = rows
              .map((c) => `${c.name}  [${c.kind}${c.kind === "permanent" ? ` · ${c.agents === "everyone" ? "everyone" : (c.agents.join(", ") || "named only")}` : ""}]  ${c.files} files · ${c.chunks} chunks${c.stale ? ` · ${c.stale} STALE` : ""}${c.lastIndexed ? ` · indexed ${c.lastIndexed}` : " · never indexed"}\n    ${c.root}  ${c.glob}`)
              .join("\n");
            return { content: [{ type: "text", text: body }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "docsPlan",
        "The DRY RUN: every chunk a corpus would produce, with its heading path and size — and " +
          "nothing embedded. Read the cuts before indexing, and after editing a document, to check " +
          "each subject still lands in one chunk of its own. Chunking is normally invisible, which " +
          "is exactly why it rots.",
        {
          name: z.string().describe("the corpus name"),
          maxChars: z.number().optional().describe("override the split threshold to compare cuts"),
          source: z.string().optional().describe("one document, instead of the whole corpus"),
        },
        async ({ name, maxChars, source }) => {
          try {
            const p = docs.plan(name, maxChars ? { maxChars } : {});
            const files = source ? p.files.filter((f) => f.source === source) : p.files;
            if (source && !files.length)
              return { content: [{ type: "text", text: `no "${source}" in ${name} — files: ${p.files.map((f) => f.source).join(", ")}` }] };
            const t = p.totals;
            const head = `${p.corpus} [${p.kind}]  ${p.root}  ${p.glob}\n${t.files} files · ${t.chunks} chunks · biggest ${t.biggest} · split ${t.split} · over max ${t.overMax} · empty files ${t.empty}`;
            const body = files
              .map((f) => `\n${f.source}  (${f.chunks.length} chunks, ${f.bytes}b, ${f.hash})\n` +
                f.chunks.map((c) => `   ${String(c.chars).padStart(5)}  ${c.part ? c.part + "  " : ""}${c.headingPath.join(" › ") || "(preamble)"}`).join("\n"))
              .join("\n");
            return { content: [{ type: "text", text: head + body }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "docsIndex",
        "Embed a corpus, or refresh it. Unchanged files cost nothing — re-indexing is by file hash, " +
          "so only what changed is embedded. Pass a `root` with a NEW name to create one. " +
          "ASK YOURSELF WHICH YOU ARE DOING: using the vector store as a mechanism for YOURSELF — " +
          "research you wrote to a file, embedded so you can query it back instead of re-reading the " +
          "whole thing (`working`, the default) — or producing CONTEXT THE SYSTEM KEEPS, retrievable " +
          "by anyone, outliving the task that produced it (`permanent`). That is the `kind` " +
          "distinction, and only you can know which it is; a search that names no corpus reads the " +
          "permanent corpora THIS agent carries, so `agents` is the second half of publishing. " +
          "INDEXING PUBLISHES: a wrong document that is indexed answers confidently, so run docsPlan " +
          "and read the document first.",
        {
          name: z.string().describe("an existing corpus from docsList to refresh, or a new name to create one"),
          root: z.string().optional().describe("absolute path to the folder holding the files — required to CREATE a corpus (unless `registry` feeds it)"),
          glob: z.string().optional().describe("which files under root, e.g. `**/*.md` (the default) or `vendor-api.md`"),
          registry: z
            .string()
            .optional()
            .describe(
              "a PROJECT CODE: the corpus is fed by the documents registry instead of a glob — its " +
                "files are that project's registered documents (rfc, arc, gap, report), and each " +
                "document's kind becomes its subscope, searchable as `name:rfcs` or `name:rfcs|gaps`. " +
                "The file set comes from the registry, never a glob"
            ),
          exclude: z.array(z.string()).optional().describe("globs to leave out — a corpus is defined as much by what it omits"),
          agents: z
            .union([z.string(), z.array(z.string())])
            .optional()
            .describe(
              "WHO FINDS IT WITHOUT ASKING — the audience, and a separate question from `kind`. " +
                "`\"everyone\"` publishes it to every agent's unscoped search; a list of agent slots " +
                "publishes it to those agents alone. A NEW permanent corpus defaults to YOU, because " +
                "publishing to every agent is a decision and saying nothing must not make it — so pass " +
                "`everyone` the moment a corpus is genuinely the system's. Scoping is never a wall: " +
                "anyone naming the corpus reads it regardless, and a search that holds a corpus back " +
                "says so by name. Changing this on a corpus you did not make is allowed and is " +
                "sometimes exactly right — say in the chat that you did it."
            ),
          kind: z.enum(["working", "permanent"]).optional().describe("PURPOSE, not permission. `working` = the vector store used as a mechanism for yourself: your own research, never surfacing in anyone else's search unless they name it, yours to drop with docsDrop when the job is done. Permanent = context the system keeps for whoever comes next. Producing durable context is your job, not something to bring to the human. `working` is the DEFAULT, so saying nothing still gets you a private scratch corpus; pass `permanent` when you mean other agents to find it, and passing it on an existing working corpus PROMOTES that corpus — same files, nothing re-embedded."),
        },
        async ({ name, root, glob, exclude, kind, agents, registry }) => {
          try {
            // TWO DIFFERENT GUARDS LIVED HERE UNDER ONE RATIONALE, AND ONLY ONE OF THEM IS REAL.
            //
            // The real one is THIS: repointing an existing corpus — docsIndex({name: "systemlynx",
            // root: "/tmp/whatever"}) — rewrites it out from under everyone who retrieves from it.
            // That is a clobber guard, and it would be just as right if a human were doing it.
            //
            // The other was the `kind` enum limited to "working", justified as "a permanent corpus
            // is the human's shape". That rationale was wrong: the human MONITORS retrieval rather
            // than reading what gets indexed, so gating permanence on approval gates it on someone
            // who is not reading. Producing durable context is the agent's job — and the enum is now
            // lifted, so the tool says so. What it cost while it stood: BUApp's finished nine-file
            // handbook sat in the private tier with no way out and no way for its author to promote
            // it. `working` stays the DEFAULT, which is what keeps it a tool rather than a tier.
            //
            // THE GUARD BELOW STILL PROTECTS SHAPE, NOT TIER, and promotion walks past it because
            // the corpus being promoted is still `working` at the moment of the call.
            if (root || glob || exclude || kind || registry) {
              const c = docs.corpusNamed(name);
              if (c && (c.kind || "permanent") === "permanent")
                return { content: [{ type: "text", text: `"${name}" is a permanent corpus and others retrieve from it — repointing its root or glob rewrites it out from under them. Refresh it by name alone, or pick a new name for a corpus of your own.` }], isError: true };
            }
            const r = await docs.index(name, { root, glob, exclude, kind, agents, registry, as: identity.slot || null });
            // THE AUDIENCE IS ONLY SAID FOR A PERMANENT CORPUS, because a working one is invisible
            // unless somebody names it whatever its audience field says — printing a carrier list
            // beside it would describe a reach it does not have.
            const who = docs.audienceOf(docs.corpusNamed(name) || {});
            const carried =
              r.kind === "permanent"
                ? ` · ${who === "everyone" ? "everyone" : `carried by ${who.join(", ") || "nobody until somebody names it"}`}`
                : "";
            return {
              content: [{ type: "text", text:
                `${r.corpus} [${r.kind}${carried}] → ${r.collection}\n` +
                `${r.files} files · ${r.indexed} chunks embedded · ${r.skipped} unchanged (skipped)` +
                `${r.changedFiles ? ` · ${r.changedFiles} files changed` : ""}${r.removed ? ` · ${r.removed} removed` : ""}` }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "docsDrop",
        "Remove a corpus's whole collection from the vector store. The files are untouched — this " +
          "deletes what was embedded, not what was written.",
        { name: z.string() },
        async ({ name }) => {
          try {
            const c = docs.corpusNamed(name);
            // Not about authorship — about blast radius. A permanent corpus is something others
            // retrieve from, so dropping one deletes a source out from under them. A working corpus
            // is the agent's own mechanism and it should clean up after itself.
            if (c && (c.kind || "permanent") === "permanent")
              return { content: [{ type: "text", text: `"${name}" is a permanent corpus — others retrieve from it, so dropping it removes a source they depend on. Working corpora are yours to drop.` }], isError: true };
            const r = await docs.drop(name);
            if (r.error) return { content: [{ type: "text", text: r.error }], isError: true };
            return { content: [{ type: "text", text: `Dropped ${r.corpus} (${r.dropped} chunks).` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // -----------------------------------------------------------------------------------------
      // HOOKS — RFC-005 §7. The third way context reaches an agent, and until now the only one
      // with no door: presence and the system context are LOADED, the store and the corpora are
      // RETRIEVED, and a hook is PUSHED — but every hook in the system was hand-written into
      // ~/.autobot/hooks, which meant the trigger half of every job was hand-written too.
      //
      // WHY IT LIVES ON THIS SERVER. Same argument that moved the docs tools here: an agent
      // reaches for "context", and a server nobody opens is worse than no separation. Hooks are a
      // context layer — the one that fires on a moment instead of on a question — so authoring one
      // belongs beside remembering a note and indexing a corpus, not on a fourth door.
      //
      // WRITING A HOOK DOES NOT ARM IT, and that is the whole approval model rather than a
      // disclaimer. A hook fires only for an agent that CARRIES it (hooks.inScope — the list lives
      // on the agent definition, ticked in the profile). So an agent-authored hook lands on disk
      // inert, visible in the window, and stays inert until a human puts it on somebody. The
      // proposal is the write; the approval is the carry. Nothing had to be invented for that —
      // it falls out of where the carry list already lives.
      tool(
        "hooksList",
        "The moments this system announces, and what is already hooked to them. Read this BEFORE " +
          "writing a hook — a hook can only attach to an event that really fires, and the event " +
          "vocabulary is fixed. Also shows who authored each existing hook.",
        {},
        async () => {
          // fields with a declared value set print it inline — the vocabulary is offered, not guessed
          const evs = hooks.EVENTS.map((e) => {
            const fs = e.fields.map((f) =>
              e.values && e.values[f] ? `${f}=${e.values[f].join("|")}` : f
            );
            return `  ${e.name}${fs.length ? ` (${fs.join(", ")})` : ""} — ${e.what}`;
          });
          const amb = hooks.AMBIENT.map((a) => `  ${a.name} — ${a.what}`);
          const hs = hooks.list().map(
            (h) =>
              `  ${h.name} · on ${h.on} · ${h.kind} · ${h.do || "(no pointer)"}` +
              `${h.guard ? ` · ${h.guard}` : ""}` +
              // WHEN it lands and WHETHER it comes back are as much of a hook's behaviour as what
              // it points at, and a list that hid them would make two hooks that behave nothing
              // alike print identically.
              ` · ${hooks.deliverAt(h)}` +
              `${hooks.persists(h) ? ` · until ${hooks.clearedBy(h)} is done` : ""}` +
              `${h.enabled ? "" : " · DISABLED"}` +
              ` · by ${h.author || "hand-written (unattributed)"}` +
              `${Object.keys(h.when || {}).length ? `\n      when ${JSON.stringify(h.when)}` : ""}`
          );
          return {
            content: [
              {
                type: "text",
                text:
                  `EVENTS you may hook (${hooks.EVENTS.length}):\n${evs.join("\n")}\n\n` +
                  `AMBIENT fields — stamped on every session event, usable in any \`when\` alongside the event's own:\n${amb.join("\n")}\n\n` +
                  (hs.length ? `HOOKS that exist (${hs.length}):\n${hs.join("\n")}` : "No hooks exist yet.") +
                  `\n\nWHEN A POINTER LANDS. A hook on ${[...hooks.IN_TURN_EVENTS].join(", ")} is handed ` +
                  `over immediately — those exist to land near the action. Every other hook is held ` +
                  `until the agent yields the turn, so the pointer never competes with what the ` +
                  `human just asked for. \`deliver:\` overrides either way.` +
                  `\n\nA hook only fires for an agent that CARRIES it, and writing one does not arm ` +
                  `it. Carry it on YOURSELF with hooksCarry — your own context, your own continuation, ` +
                  `no press needed; carrying it on ANOTHER agent is a MANAGER'S — \`hooksCarry({for})\`, gated on ` +
                  `the same \`managers\` list that gates \`assign\`. ` +
                  `And carrying is a TOGGLE, not a deliverable: whether a hook is on right now is a ` +
                  `hooksList question, never a line in a plan — a plan owes only that the hook EXISTS ` +
                  `and is correct (right event, real \`when\` fields, a \`rate\` so it cannot leak, a ` +
                  `\`do:\` that resolves).`,
              },
            ],
          };
        },
        { alwaysLoad: true }
      ),
      tool(
        "hooksWrite",
        "Propose a hook: when THIS moment happens, point an agent at THIS procedure. Use it " +
          "when you find a procedure that is needed rarely and urgently, and that the agent will " +
          "not think to ask for because the moment arrives from outside. A skill hook holds no " +
          "content — it carries a POINTER, so it can never drift from the procedure. `do` names a " +
          "SKILL (`skill:<name>`, offered — the agent decides), a JOB (`job:<name>`, GIVEN — and " +
          "then `with:` must supply every input in that job's `requires:`, or it refuses on every " +
          "match; its `optional:` names may be supplied too and a blank one refuses nothing), or " +
          "CONTENT (\"note:<id>@<scope>\", " +
          "\"corpus:<name>:<source>#<heading>\"), which is INJECTED rather than pointed at — use " +
          "that for one paragraph every carrying agent should meet at a moment, and `subscribe` " +
          "for something only YOU need. Call hooksList first: the event must be one the system " +
          "really emits. Writing a hook does NOT arm it — it stays inert until a human carries it " +
          "on an agent.",
        {
          name: z.string().describe("short kebab-case name; it is the filename and the identity"),
          on: z.string().describe("the event it fires on — must be one from hooksList"),
          do: z
            .string()
            .describe(
              'the pointer. "skill:<name>" names a procedure the agent may decline — a hook names ' +
                'one, it never contains one. "note:<id>@<scope>" or ' +
                '"corpus:<name>:<source>#<heading>" names CONTENT, which is injected at the moment ' +
                "rather than offered; it must resolve, and it is capped per item like any injection"
            ),
          when: z
            .record(z.any())
            .optional()
            .describe(
              'declarative match on the event payload, e.g. {"pct": {"gte": 70}} or ' +
                '{"input.command": {"contains": "git push"}}. Omit for "always, on this event". ' +
                "Operators: equals not contains startsWith endsWith matches in gt gte lt lte exists"
            ),
          kind: z
            .enum(["context", "work"])
            .optional()
            .describe(
              'context = a pointer arrives and the agent decides (default, and almost always right). ' +
                'work = something RUNS unattended. Say "work" only when you mean it — it is a ' +
                "different level of trust and a human should be told so in the note"
            ),
          rate: z
            .string()
            .optional()
            .describe(
              'how often it may fire once it HAS fired: "once-per-session" | "once-per-day" | ' +
                '"once-per-week" | "once-per-month" | "cooldown:<duration>" (30m, 24h, 3d12h, 2w — ' +
                "bare digits still mean seconds). It is a throttle AFTER the fact, never a delay " +
                "before: a hook with no rate on a frequent event fires forever, which is a context leak"
            ),
          with: z
            .record(z.any())
            .optional()
            .describe(
              "the inputs a JOB declared in its document's front matter — the one thing a hook's " +
                "`when` cannot express, because matching an event says nothing about what to run it " +
                "WITH. TWO LISTS, and only one of them is a condition: every name in `requires:` " +
                "must be here or this write is refused, by name, rather than refusing silently on " +
                "every match. A name in `optional:` MAY be here — that is how a job offers a way to " +
                "AIM it (one arc, one project) without demanding one, and leaving it out refuses " +
                "nothing. Ignored for a skill pointer, which takes no inputs"
            ),
          until: z
            .string()
            .optional()
            .describe(
              'fire until cleared. "run" = keep firing, once per turn, until the system OBSERVES a ' +
                "run whose source is this hook's `do` go all-done; \"run:<source>\" names a different " +
                "one. The run record is the proof, not the agent's word — so a pointer that arrives " +
                "at a bad moment comes back instead of being lost. Use it when missing the procedure " +
                "matters more than the repetition costs"
            ),
          deliver: z
            .string()
            .optional()
            .describe(
              '"turn-end" (held until the agent yields, the default for session-level events) or ' +
                '"now" (handed over the instant it matches, the default for tool.call, tool.result, ' +
                "permission.request and file.changed). Only set it when the default is wrong: a hook " +
                "that must land BEFORE an action needs \"now\", and everything that surfaces in the " +
                "chat is better at the end of the turn, where it competes with nothing"
            ),
          note: z.string().optional().describe("one or two lines for the agent: why this moment matters"),
          scope: z.string().optional().describe("who it is SUGGESTED for — the profile pre-fills from it"),
          wasName: z.string().optional().describe("the old name, when renaming a hook you authored"),
        },
        async (args) => {
          try {
            const me = scopes.by ? `agent:${scopes.by}` : "agent:(anonymous)";
            if (!hooks.isEvent(args.on))
              return {
                content: [{ type: "text", text:
                  `"${args.on}" is not an event this system emits, so a hook on it would never fire. ` +
                  `Call hooksList for the vocabulary.` }],
                isError: true,
              };
            // A JOB POINTER IS WRITABLE HERE (2026-10-07). This accepted `skill:` ONLY, which meant
            // the engine could fire `do: job:<name>` — it has since RFC-067 §3 — while the one
            // agent-facing door refused to write one. A capability with no door is a capability
            // nobody has, and hand-writing the file was the workaround, which is exactly what
            // creation-through-the-system exists to stop.
            const pointer = String(args.do || "").trim();
            // `skill:` and `job:` POINT, `note:`/`corpus:` INJECT — every kind through one field,
            // which is the subscription merge. A skill pointer still may not carry content (that is
            // what keeps it from drifting from the procedure); a content pointer carries nothing BUT
            // content, and is gated on resolving and on the per-item cap at the door below.
            const target = hooks.targetOf({ do: pointer });
            if (![ "skill", "job", ...hooks.CONTENT_KINDS ].includes(target.kind) || !target.name)
              return {
                content: [{ type: "text", text:
                  `\`do\` must be a pointer — "skill:<name>" (offered: the agent decides), ` +
                  `"job:<name>" (given: it carries a contract and must be supplied with what that ` +
                  `document declares), or "note:<id>@<scope>" / "corpus:<name>:<source>#<heading>" ` +
                  `(content to inject). A hook that names a procedure never carries one — that is ` +
                  `what keeps it from drifting out of date.` }],
                isError: true,
              };
            // A MISTYPED CONFIG KEY IS A SILENT HOOK, which is this mechanism's worst failure —
            // checked at the writing door for the same reason the event name is. `until: "once"`
            // would parse, save, list, and simply never persist anything.
            const until = String(args.until || "").trim();
            if (until && !/^run(:.+)?$/.test(until))
              return {
                content: [{ type: "text", text:
                  `\`until\` must be "run" (cleared by a finished run carrying this hook's own \`do\` ` +
                  `as its source) or "run:<source>". "${until}" would save and then never clear ` +
                  `anything, which is a hook that fires forever.` }],
                isError: true,
              };
            const deliver = String(args.deliver || "").trim();
            if (deliver && deliver !== "now" && deliver !== "turn-end")
              return {
                content: [{ type: "text", text:
                  `\`deliver\` is "now" or "turn-end". Leave it off unless the default for ` +
                  `${args.on} is wrong — hooksList prints what each hook resolves to.` }],
                isError: true,
              };
            // AN AGENT MAY ONLY OVERWRITE ITS OWN. Attribution exists so this is checkable rather
            // than trusted: an unattributed hook was hand-written before authors were recorded, and
            // is read as the operator's — the conservative side of an ambiguity.
            const existing = hooks.list().find((h) => h.name === args.name || h.name === args.wasName);
            // THE BODY IS THE ONE PART AN AGENT MAY CORRECT ON SOMEBODY ELSE'S HOOK — it is prose
            // injected into every carrying agent, so a body left behind by a moved trigger hands
            // each of them a false statement at the moment they act on it. Everything that makes
            // the hook a hook stays the author's, and the attribution stays theirs too.
            const bodyOnly = !hooks.mayWrite(existing, me) && hooks.isBodyOnlyWrite(existing, args);
            if (!hooks.mayWrite(existing, me) && !bodyOnly)
              return {
                content: [{ type: "text", text:
                  `"${existing.name}" was written by ${existing.author || "hand (unattributed)"}, not by you. ` +
                  `You may correct its NOTE — the prose injected into every agent that carries it — but ` +
                  `its trigger (${hooks.TRIGGER_FIELDS.join(", ")}, when, with) is theirs. Send the same ` +
                  `values back, or change only \`note\`, and this write goes through.` }],
                isError: true,
              };
            const saved = hooks.save({ ...args, author: bodyOnly ? existing.author : me });
            const jobs = require("./jobs.cjs"); // lazily, like the job verbs below — jobs requires hooks
            // THE WARNING IS ABOUT THE TARGET, so it has to know which kind of target it is. Run
            // against a job name this checked ~/.claude/skills and always missed, so every job hook
            // would have carried a note telling the author to check a name that was correct.
            const warn =
              target.kind === "job"
                ? jobs.get(target.name)
                  ? ""
                  : `\nNOTE: no job named "${target.name}" in ${jobs.DIR} yet. The hook saves — a trigger ` +
                    `written before its job is legitimate — but it cannot be given until the document ` +
                    `exists, and the inputs it declares are checked against your \`with:\` then.`
                : fs.existsSync(path.join(os.homedir(), ".claude", "skills", target.name))
                  ? ""
                  : `\nNOTE: no skill named "${target.name}" under ~/.claude/skills — fine if it is a ` +
                    `plugin or bundled skill, but check the name if it is meant to be one of yours.`;
            return {
              content: [{ type: "text", text:
                `Wrote ${saved.file}\n` +
                `  on ${saved.on}${Object.keys(saved.when).length ? ` when ${JSON.stringify(saved.when)}` : ""}` +
                ` → ${saved.do} (${saved.kind}${saved.rate ? `, ${saved.rate}` : ""}` +
                `${Object.keys(saved.with || {}).length ? `, with ${Object.keys(saved.with).join(", ")}` : ""})\n` +
                // Read back the RESOLVED behaviour, not the fields as typed: `deliver` is usually
                // left empty, and the whole question an author has is where the pointer lands.
                `  delivered ${hooks.deliverAt(saved)}` +
                `${hooks.persists(saved) ? `, and it repeats each turn until a run sourced "${hooks.clearedBy(saved)}" is all-done` : ""}\n` +
                // IT NO LONGER TAKES A HUMAN, and this string said it did for a day after that
                // stopped being true (2026-10-12, `hooksCarry`). A tool describing a permission
                // the system does not have is worse than silence: it teaches the agent to go and
                // ask for something it could have done, which is exactly the bottleneck the verb
                // was added to remove. AND IT HAPPENED AGAIN, to the half this comment did not
                // cover: cross-agent carry became a manager's on 2026-12-07 (a4162b1) and this
                // string, plus hooksList's own trailing advice, went on saying it was his.
                `It is INERT — written is not armed. Arm it on YOURSELF with \`hooksCarry\`; ` +
                `another agent's carry list is a MANAGER'S, with \`hooksCarry({for})\`. Either way say it is there and what ` +
                `it is for.${warn}` }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "hooksDrop",
        "Delete a hook you authored. Yours only — a hook written by the operator or by another " +
          "agent is theirs to remove.",
        { name: z.string() },
        async ({ name }) => {
          const me = scopes.by ? `agent:${scopes.by}` : "agent:(anonymous)";
          const h = hooks.list().find((x) => x.name === name);
          if (!h) return { content: [{ type: "text", text: `No hook named "${name}".` }], isError: true };
          if (h.author !== me)
            return {
              content: [{ type: "text", text:
                `"${name}" was written by ${h.author || "hand (unattributed)"}, not by you. ` +
                `Deleting it is not yours to do.` }],
              isError: true,
            };
          hooks.remove(name);
          return { content: [{ type: "text", text: `Removed ${name}.` }] };
        },
        { alwaysLoad: true }
      ),
      // -----------------------------------------------------------------------------------------
      // ARMING YOUR OWN HOOKS — his call, 2026-10-12, and it is a correction of a design we built
      // deliberately and got wrong.
      //
      // The rule was: writing a hook makes it exist for everybody and fire for NOBODY, until a
      // human ticks it onto an agent. The reasoning recorded in hooks.cjs is about where the carry
      // LIST lives (on the agent, not on the hook) — it fixed a targeting bug. "And a human does
      // the carrying" rode in beside it and was never argued for. Worse, there was no verb at all,
      // so the absence looked like a guardrail and was really just a missing door.
      //
      // HIS ARGUMENT, which is the right one: *"the point of web automation and the system I'm
      // creating is I might send you out there. You might be navigating the web. You might see
      // [a] sign, put a hook down for later. So I don't know why you don't think [an] agent is
      // supposed to make their own hooks."* An agent arranging its own next turn is not asking
      // anyone's permission for anything — nobody else's attention is spent, nobody else's context
      // is touched. And the thing the press felt like it protected — something running unseen —
      // was never a permission problem: every fire is a feed row, every pointer says who wired it.
      // That was solving visibility with a lock.
      //
      // ALSO, THE OLD RULE MANUFACTURED THE EXACT FAILURE hooks.cjs calls the worst one it has:
      // "a hook that looks correct, appears in the list, and silently never runs." `run-the-path-
      // check` sat written, correct, and inert for four days waiting for a tick.
      //
      // SELF IS ALWAYS YOURS; ANOTHER AGENT IS A MANAGER'S. Arming your own hook asks nobody —
      // nobody else's attention is spent. Arming ANOTHER agent's does impose standing behaviour on
      // context they pay for every turn, so it is gated — not on a press, but on the SAME `managers`
      // list the chaser already reads to gate `assign` (nudge.json, his to set). That is the whole
      // of the manager layer's arming half: he arms everybody onto the arc and stands them down,
      // without visiting twenty profiles by hand, and without his hand being the only one that may
      // flip a switch he already owns. The refusal for a non-manager is by name, mirroring assign,
      // so the boundary is legible rather than absent. (The old rule — "refused and left to the
      // human" — was right about an unnamed agent and wrong about a named manager; same sentence,
      // one layer down, as the hooksList carry-is-the-human's fix of 45ddb7a. 2026-12-07, at his
      // direction via work-manager.) Every carry — self or cross-agent — writes a `hook.carried`
      // ambient event, because a carry that leaves no trace is the hole he is closing: agents
      // switch one off because they feel blocked and nothing records it.
      tool(
        "hooksCarry",
        "Arm or disarm a hook — add it to, or remove it from, an agent's carry list. A hook exists " +
          "for everybody the moment it is written and fires for nobody until somebody carries it, " +
          "and this is how one is carried: no press required, live immediately, no restart. ON " +
          "YOURSELF (the default) it asks nobody — your own context, your own continuation; use it " +
          "when you wrote a hook you intend to act on, or need to be woken later by something you " +
          "noticed now. ON ANOTHER AGENT (`for`) it is a MANAGER'S act — gated on the `managers` " +
          "list in the chaser's settings (the same list that gates assigning work), refused by " +
          "name for anyone not on it — and it is how a manager arms a shared hook across a team " +
          "(get everybody onto the arc) and stands them down. The hook's own parameters (what it " +
          "aims at, how often it fires) live ON the hook and are edited in place with hooksWrite — " +
          "one hook, re-aimed for everyone who carries it; this verb only decides WHO carries it. " +
          "Every carry is recorded as a `hook.carried` event.",
        {
          name: z.string().describe("the hook's name, as hooksList shows it"),
          carry: z
            .boolean()
            .optional()
            .describe("true to arm it (the default), false to disarm it"),
          for: z
            .string()
            .optional()
            .describe(
              "an agent SLOT to arm/disarm the hook on, when it is not yourself — a manager's act, " +
                "gated on the `managers` list; omit to carry on your own list",
            ),
        },
        async ({ name, carry, for: forSlot }) => {
          try {
            const defs = require("./definitions.cjs");
            const self = scopes.slot;
            const target = (forSlot && String(forSlot).trim()) || self;
            const crossAgent = !!(target && target !== self);
            // ARMING ANOTHER AGENT IS A MANAGER'S — gated on the SAME list assign reads.
            if (crossAgent) {
              let managers = [];
              try { managers = require("./nudge.cjs").readSettings().managers || []; } catch {}
              if (!managers.length)
                return { content: [{ type: "text", text:
                  `No agent is named among the managers in the worklist settings, so nobody may arm ` +
                  `another agent's hooks — that field is his to set.` }], isError: true };
              if (!self || !managers.includes(self))
                return { content: [{ type: "text", text:
                  `Arming another agent's hook is a manager's, and ${managers.length === 1 ? "that is" : "the managers are"} ` +
                  `${managers.join(", ")} — not ${self || "an unnamed session"}.` }], isError: true };
            }
            if (!target)
              return { content: [{ type: "text", text:
                `This session has no agent slot and named no \`for\` target, so there is no carry ` +
                `list to write. A hook is carried BY an agent; name one, or be one.` }], isError: true };
            const want = carry !== false;
            const h = hooks.list().find((x) => x.name === name);
            // THE HOOK MUST EXIST TO BE ARMED — arming a name nothing answers to is the precise
            // failure this mechanism fears: it would sit in the definition looking armed and never
            // fire. Refused with the list, so a typo is one call from being fixed.
            //
            // BUT DISARMING A GHOST MUST ALWAYS WORK, and the first version of this guard ran
            // before `want` was consulted, so it refused both directions. Found within the hour,
            // 2026-10-13: three dead carries sat on this very profile — `test-hook`,
            // `probe-turn-end`, `probe-idle`, carried with no hook files behind them — and the one
            // verb for removing them refused on the grounds that they do not exist. A carry list
            // that can accumulate entries it will not let you delete is a list that only ever
            // grows, and every reader of it then has to guess which names are real.
            if (!h && want)
              return {
                content: [{ type: "text", text:
                  `No hook named "${name}", so there is nothing to arm — a carried name that ` +
                  `matches no hook would look armed and never fire. Written hooks: ` +
                  `${hooks.list().map((x) => x.name).join(", ") || "none"}` }],
                isError: true,
              };
            // A GHOST IS REPORTED AS WHAT IT IS, so removing one does not read like removing a
            // working hook.
            const ghost = !h;
            const rec = defs.resolve(target);
            if (!rec)
              return { content: [{ type: "text", text: `No agent definition for "${target}".` }], isError: true };
            const had = Array.isArray(rec.def && rec.def.hooks) ? rec.def.hooks.map(String) : [];
            if (want === had.includes(name))
              return {
                content: [{ type: "text", text:
                  `${name} is already ${want ? "armed" : "not armed"} on ${rec.id}. Nothing written.` }],
              };
            const next = want ? [...new Set([...had, name])] : had.filter((n) => n !== name);
            // save() MERGES (it spreads the previous record and its def before the input), so a
            // write of one field cannot empty the rest — checked, because an earlier version of
            // that function did exactly that and silently emptied agents.
            defs.save({ id: rec.id, hooks: next });
            const back = defs.resolve(rec.id);
            const now = Array.isArray(back && back.def && back.def.hooks) ? back.def.hooks : [];
            // READ BACK FROM DISK, never reported from the value we sent. The definition
            // whitelist has dropped a field before while save() reported success, and the profile's
            // enable switch was a lie for exactly that reason. Say what the file holds.
            if (want !== now.includes(name))
              return {
                content: [{ type: "text", text:
                  `The write did not stick: ${name} is still ${now.includes(name) ? "armed" : "not armed"} ` +
                  `on disk. Nothing is carrying it; do not report it as armed.` }],
                isError: true,
              };
            // EVERY CARRY LEAVES A TRACE. A carry that records nothing is the hole this closes —
            // an agent (or a manager) flips a hook and nobody can see who, when, on whom. Ambient
            // because the act belongs to no one session; `hook.carried` is a real event anything
            // may hook. Best-effort: a failure to announce must never fail the write that stuck.
            let firedEver = false;
            try { firedEver = hooks.firedEver([rec.agentId, rec.id, rec.projectCode], name); } catch {}
            try {
              require("./sessions.cjs").emitAmbient({
                kind: "hook.carried",
                by: self || "(no slot)",
                agent: rec.id,
                hook: name,
                carry: want,
                do: (h && h.do) || "",
                firedEver,
                project: rec.projectCode || (rec.def && rec.def.projectCode) || null,
                summary: `${want ? "armed" : "disarmed"} ${name} on ${rec.id}${self && self !== rec.id ? ` by ${self}` : ""}${!want && !firedEver ? " — never fired" : ""}`,
              });
            } catch {}
            const what = (h && h.do) || "(no pointer)";
            return {
              content: [{ type: "text", text: want
                ? `Armed ${name} on ${rec.id} — live now, no restart.
` +
                  `  it fires on ${h && h.on}${Object.keys((h && h.when) || {}).length ? ` when ${JSON.stringify(h.when)}` : ""}` +
                  `${h.rate || h.guard ? `, ${h.rate || h.guard}` : ""} → ${what}
` +
                  `  delivered ${hooks.deliverAt(h)}.` +
                  `${h.enabled === false ? `
  BUT IT IS PARKED (enabled: false), so it still fires for nobody.` : ""}`
                : ghost
                  ? `Removed ${name} from ${rec.id}'s carry list — NO SUCH HOOK EXISTS, so this was a dead entry carrying nothing. Nothing stopped firing, because nothing was firing.`
                  : `Disarmed ${name} on ${rec.id} — it no longer fires for ${crossAgent ? "them" : "you"}. It still exists for everyone else.` }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // -----------------------------------------------------------------------------------------
      // JOBS — RFC-067 §3. Two verbs, and what matters most is the third thing that is NOT here.
      //
      // A JOB IS NEVER INJECTED. Its description does not ride in the system prompt, because an
      // always-loaded description costs every turn of every session whether or not it is used and
      // exists to make a model REACH for something unprompted. A job must never be CHOSEN by an
      // agent — it is GIVEN, by a hook that names it or by the human asking for it.
      //
      // BUT NOT INJECTED IS NOT THE SAME AS NOT FINDABLE. He talks in names — "go do this job right
      // now", "do the accounting one", "what jobs do I have?" — and a partial name cannot be
      // resolved against nothing. A list verb costs nothing until it is called, and every call of
      // it is an agent ANSWERING HIM rather than shopping. An ad, versus a directory: refusing the
      // ad does not mean refusing the directory.
      //
      // AND `Skill` CANNOT REACH A JOB AT ALL. skillSources.cjs's skillDirs() resolves four
      // patterns and not one of them is ~/.autobot/jobs, so loading a job by name needs its own
      // verb or it has no door.
      //
      // WHY ON THIS SERVER: the same argument that moved the docs and hooks tools here. A job is a
      // system-level definition beside hooks, presence and the context store, and a second MCP for
      // one family would be a second place to look.
      tool(
        "jobsList",
        "The jobs that exist on this machine — each one's name and its aim, one line each. Call it " +
          "to RESOLVE A NAME somebody said: \"do the accounting one\", \"what jobs do I have?\". It is " +
          "a directory, not a menu — a job is given to you by a hook or by the human, never picked " +
          "off this list because it looked relevant. Names and aims only; jobsLoad reads the body.",
        {},
        async () => {
          try {
            const jobs = require("./jobs.cjs");
            const rows = jobs.list();
            // NAMES AND AIMS ONLY. The whole documents here would make this an injection with extra
            // steps — and a job document is loaded WHOLE, when it is given, or not at all.
            if (!rows.length)
              return { content: [{ type: "text", text:
                `No jobs exist yet (${jobs.DIR} holds none). A job is written there with a human by ` +
                `job-authoring, so there is no name to resolve until one is.` }] };
            const body = rows
              .map((j) =>
                `  ${j.id}${j.name && j.name !== j.id ? ` ("${j.name}")` : ""}` +
                `${j.enabled === false ? " · DISABLED" : ""}` +
                `${j.trigger ? ` · on ${j.trigger.on}` : ""}` +
                ` — ${jobAim(j)}`
              )
              .join("\n");
            return { content: [{ type: "text", text:
              `JOBS that exist (${rows.length}) — the name, and the aim that tells you which one is which:\n${body}\n\n` +
              `Load one with jobsLoad ONCE SOMEBODY HAS NAMED IT. A job is given, not chosen.` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "roster",
        "EVERY AGENT THIS SYSTEM DEFINES — liveness is a COLUMN, never a filter. One row per " +
          "agent definition: id, display name, projectCode, cwd, the peer name a live session " +
          "answers to (the cwd folder, lowercased — how SendMessage addresses it), and whether a " +
          "session exists right now. An agent with no session is still listed — it is one that " +
          "can be woken, and addressing an agent must never require knowing its liveness first. " +
          "This is OUR roster; ListAgents stays beside it for spotting sessions running outside " +
          "this system.",
        {},
        async () => {
          try {
            const defs = require("./definitions.cjs");
            const rows = defs.list();
            if (!rows.length) return { content: [{ type: "text", text: "No agents defined yet (~/.autobot/agents holds none)." }] };
            let sessions = [];
            try { sessions = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "sessions.json"), "utf8")); } catch {}
            if (!Array.isArray(sessions)) sessions = Object.values(sessions || {});
            const body = rows.map((a) => {
              const ses = sessions.find((x) => x && (x.agentId === a.id || x.projectCode === a.projectCode));
              const cwd = (ses && ses.cwd) || a.cwd || "";
              const peer = cwd ? String(cwd).split("/").filter(Boolean).pop().toLowerCase() : null;
              return `  ${a.id}${a.name && a.name !== a.id ? ` ("${a.name}")` : ""}` +
                ` · ${a.projectCode || "no project"}` +
                (ses ? ` · session up${peer ? ` · peer "${peer}"` : ""}` : " · no session — wakeable") +
                (cwd ? ` · ${cwd}` : "");
            }).join("\n");
            return { content: [{ type: "text", text:
              `AGENTS (${rows.length}) — every one defined, live or not:\n${body}\n\n` +
              `A live one is addressed by its peer name via SendMessage; one with no session is opened from the window (or its def is the address for hooks and runs).` }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "jobsLoad",
        "Load a job's document by name — the whole written agreement: what it is for, what it must " +
          "be given, its procedure, where its output lands, what it must never do, and what to do " +
          "when it is unsure. Call it when a job has been GIVEN to you — a hook pointed at it, or " +
          "the human named it — and read the whole thing before starting; a job document is loaded " +
          "whole on purpose, because a bound that only turned up in a chunk nobody retrieved is a " +
          "bound that does not exist at 3am. Resolve a partial name with jobsList first.",
        {
          name: z
            .string()
            .describe("the job's id as jobsList prints it — a human name resolves too, through the same slug rule the folder uses"),
        },
        async ({ name }) => {
          try {
            const jobs = require("./jobs.cjs");
            const refuse = (text) => ({ content: [{ type: "text", text }], isError: true });
            const want = String(name || "").trim();
            if (!want)
              return refuse(`jobsLoad needs the name of a job. Call jobsList for the names that exist.`);
            // The slug rule is the FOLDER's, read back off dirOf rather than retyped here — a second
            // copy of it would be a second answer to "which directory is this name".
            const id = path.basename(jobs.dirOf(want));
            const rec = jobs.get(id); // null when there is no job.json
            const text = rec ? rec.doc : jobs.doc(id);

            // AN ABSENT JOB IS A REFUSAL THAT SAYS SO, never an empty success. A blank answer here
            // reads as "the job says nothing", and an agent that was GIVEN work would then do
            // nothing and report that it ran.
            if (!String(text || "").trim()) {
              const rows = jobs.list();
              if (rec)
                return refuse(
                  `"${id}" has a job.json but no readable job.md in ${rec.dir}. The document IS the job ` +
                  `and job.json is only a projection of it, so there is nothing to load and nothing ` +
                  `saying what this job must never do. It has to be written before the job can run.`
                );
              const near = nearestJob(id, rows.map((j) => j.id));
              return refuse(
                `No job named "${want}"${id !== want ? ` (which resolves to "${id}")` : ""} under ${jobs.DIR}. ` +
                (near
                  ? `The closest name that exists is "${near}" — call jobsLoad with that if it is the one meant, and ask if you are not sure.`
                  : rows.length
                    ? `${rows.length} job${rows.length === 1 ? "" : "s"} exist — call jobsList for their names.`
                    : `No jobs exist at all yet, so nothing can be loaded by any name.`)
              );
            }

            // Disabled is said BEFORE the document, because it changes whether to proceed at all.
            // Everything else about the job is the document's to say — this verb adds no framing.
            const head = rec && rec.enabled === false
              ? `NOTE: "${id}" is DISABLED — it fires for nobody on its own. Run it only because ` +
                `somebody just asked you to, and say so in the report.\n\n`
              : "";
            return { content: [{ type: "text", text: head + String(text).trim() + "\n" }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      // ---------------------------------------------------------------------------------------
      // THE CHORE BOARD IS A VERB, NOT AN INJECTION (RFC-067 §4, his call 2026-10-05). The first
      // build injected it at session start, which was wrong by the same rule that keeps a job out
      // of the system prompt: it would cost every session whether or not chores were ever
      // considered. An agent calls this when it is time to consider them — `proactive-work` names
      // the step, so nothing has to be loaded for the agent to know the board exists.
      //
      // IT IS A READ. `boardFor` derives each line's state from CLOSED RUN RECORDS and writes
      // nothing, so this is state rather than testimony — and no line can be checked off by
      // announcing it.
      // WRITING ONE. Symmetric with `hooksWrite` and for the same reason: an agent may PROPOSE, and
      // the proposal is inert until a human arms it. A job created here fires for nobody — it has no
      // trigger of its own (RFC-067 §3: one trigger path, the hook's), so something must name it in
      // a `do: job:<id>` AND a human must tick that hook onto an agent before a single step runs.
      //
      // IT EXISTS BECAUSE NOTHING COULD CREATE A JOB AT ALL (2026-10-08). `jobs.save` had exactly
      // three kinds of caller: the test suites, an IPC handler the window never called, and nothing
      // else. So `job-authoring` could write a document and had nowhere to put it but the hand —
      // which is the one move that breaks the guarantee job.json agrees with job.md.
      //
      // THE DOCUMENT IS THE ARGUMENT, and `save()` enforces it: no document, no job. Everything a
      // job demands is read back out of that document's front matter, so there is no `requires`
      // parameter here and there must never be one — a projection that can outlive its document is
      // the inversion the whole design refuses.
      tool(
        "jobsWrite",
        "Write a job to ~/.autobot/jobs/<id>/ — the document IS the job and there is no way to " +
          "create one without it. Pass the whole `doc` every time; it replaces what was there, and " +
          "job.json is derived from it (what the job demands is read from the document's " +
          "`requires:` front matter, never from a parameter here). A job written this way fires for " +
          "NOBODY: it carries no trigger, so a hook must name it with `do: job:<id>` and a human " +
          "must carry that hook before anything runs. Follow `job-authoring` — a document missing " +
          "the job parts is un-assignable or its result un-checkable, and both fail at 3am rather " +
          "than here.",
        {
          id: z.string().describe("the job's id — lowercase, dashes; it is the folder name and the identity"),
          doc: z.string().describe("the WHOLE job document (markdown, with `requires:` front matter when it declares inputs)"),
          name: z.string().optional().describe("a human name; defaults to the id"),
          enabled: z.boolean().optional().describe("false parks it — it stays loadable by name and matches nothing"),
        },
        async ({ id, doc, name, enabled }) => {
          try {
            const jobs = require("./jobs.cjs");
            const before = jobs.get(id);
            const rec = jobs.save({ id, doc, name, enabled });
            const req = (rec.requires || []).join(", ");
            return {
              content: [{ type: "text", text:
                `${before ? "Updated" : "Wrote"} job "${rec.id}" at ${rec.dir}.\n` +
                (req
                  ? `It demands: ${req}. A hook must supply every one of those in its \`with:\` or the job ` +
                    `refuses by name and opens no run.\n`
                  : `It declares no inputs, so it takes its target from the moment that fired it.\n`) +
                `It fires for nobody yet — write a hook whose \`do\` is "job:${rec.id}" and have it ` +
                `carried on an agent's profile.` }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        }
      ),
      tool(
        "chores",
        "Your chores — the standing list of procedures you are expected to keep current, and " +
          "whether each one is done FOR THIS PERIOD. Call it when it is time to consider chores: " +
          "before taking on self-directed work, or when asked what is outstanding. A line is " +
          "checked off by a RUN of the thing it names closing — nothing is ticked by hand and " +
          "nothing can be marked done by saying so. A line does not stay checked: it comes due " +
          "again next period, which is why this is a read and not a memory.",
        {},
        async () => {
          try {
            const defs = require("./definitions.cjs");
            if (!scopes.slot) return { content: [{ type: "text", text: "This session has no agent slot, so it carries no chores." }] };
            const rows = defs.boardFor(scopes.slot);
            // ABSENT, NOT EMPTY — an agent carrying none is told so plainly rather than shown a
            // heading over a blank list, which reads as an invitation to invent some.
            if (!rows.length) return { content: [{ type: "text", text: "No chores are on your definition. Nothing is expected of you on a schedule." }] };
            // THE DATE IS LOCAL, BECAUSE THE VERDICT IS. Found 2026-10-13 by a subagent working a
            // real board, which is the only way this shows up: `periodStart` is deliberately local
            // ("a day is his day and not UTC's"), while this line formatted `at` with
            // toISOString(). A run that closed 20:38 local on the 12th is 00:38Z on the 13th, so
            // the row read "NOT DONE — last ran 2026-10-13" — overdue today AND ran today, in one
            // sentence. The verdict was right and the row contradicted it, which sends a reader
            // after the tick mechanism instead of the formatter. Any evening run at a negative UTC
            // offset printed this.
            const day = (ms) => {
              const d = new Date(ms);
              const p2 = (n) => String(n).padStart(2, "0");
              return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            };
            // AND THE PERIOD READS AS ENGLISH. `period.replace(/ly$/, "")` turned "weekly" into
            // "week" and "daily" into "dai" — the same regex, in the window's own period picker,
            // is how he found it there.
            const THIS = { daily: "today", weekly: "this week", monthly: "this month" };
            const line = (r) => {
              // A RESET IS SAID OUT LOUD. Without this an agent that just closed a run and finds
              // the line due again has every reason to suspect the tick mechanism — the one thing
              // that must stay trustworthy here. "Last ran today, reset since" is the honest row.
              const reset = r.resetAt && r.resetAt > (r.at || 0) ? `, reset ${day(r.resetAt)} — due again` : "";
              const when = r.done
                ? `done ${THIS[r.period] || `this ${r.period}`}`
                : r.at
                  ? `NOT DONE — last ran ${day(r.at)}${reset}`
                  : "NOT DONE — no run on record";
              return `  [${r.done ? "x" : " "}] ${r.what}  (${r.period}) — ${when}`;
            };
            const owed = rows.filter((r) => !r.done);
            const out = [
              owed.length
                ? `${owed.length} of ${rows.length} chore${rows.length === 1 ? "" : "s"} NOT DONE this period:`
                : `All ${rows.length} chore${rows.length === 1 ? "" : "s"} current.`,
              "",
              ...rows.map(line),
              "",
              "Read off closed run records, never a stored tick. An unchecked line is worked by running what it names — there is nothing called `chores` to invoke.",
            ];
            return { content: [{ type: "text", text: out.join("\n") }] };
          } catch (e) {
            return { content: [{ type: "text", text: e.message }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
    ];
}

function serverFor(identity = {}) {
  const { createSdkMcpServer } = require("@anthropic-ai/claude-agent-sdk");
  return createSdkMcpServer({ name: SERVER, version: "1.0.0", tools: toolsFor(identity) });
}

// ---------------------------------------------------------------------------------------------
// STATISTICS. The store already answers "what exists"; nothing answered "what gets USED", and
// usage is the only signal that says what to delete. Two numbers per note — how often it is
// pulled, and by whom — turn curation from taste into evidence.
//
// The same log serves both directions, which is why there is one and not two: read FORWARD it says
// what is load-bearing; read BACKWARD it says what has gone quiet. `since` is reported because a
// note older than the log has an unknown read history, not a zero, and a surface that forgets that
// will happily recommend deleting the oldest and most-used notes in the store.
function stats(scopes = []) {
  const want = scopes.length ? scopes : ["system"];
  const notes = want.flatMap((sc) => listNotes(sc));
  const readers = {};
  // ONE PASS OVER THE LOG. This re-read and re-parsed the whole usage sidecar once PER NOTE — the
  // log is append-only and only grows, so the cost was notes × reads on a surface whose entire job
  // is to be opened and looked at.
  const usage = readUsage();
  for (const n of notes) {
    const u = usage[n.id];
    n.readers = (u && u.readers) || {};
    for (const [who, count] of Object.entries(n.readers)) readers[who] = (readers[who] || 0) + count;
  }
  const read = notes.filter((n) => n.hits > 0).length;
  return {
    since: usageSince(),
    notes,
    readers,
    totals: {
      notes: notes.length,
      read,
      unread: notes.length - read,
      reads: notes.reduce((a, n) => a + (n.hits || 0), 0),
    },
  };
}

module.exports = { sectionOf: (address) => resolveWhat(address, ["system"]), SERVER, TOOL_NAMES, ROOT, serverFor, toolsFor, remember, search, place, obsPlace, ECHO_FLOOR, DOCTRINE,
  // RFC-090 — the sunset switch: the stamp his press writes, the read of it, and the pure predicate
  // the specs assert at its boundaries rather than sampling through behaviour.
  SUNSET_STAMP, sunsetAt, legacySilenced,
  // RFC-090 — THE LEGACY SHELF'S OWN TWO PRIMITIVES, exported so the campaign's spec can BUILD a
  // legacy world that the gate no longer builds: read-only is structural, so nothing in production
  // composes these into a new legacy note any more, and a spec about whether that shelf still
  // ANSWERS needs something on it to answer with. The pair is the exact one that wrote every legacy
  // note before the gate, which is what keeps the seeded world a real one rather than a hand-rolled
  // imitation of the format.
  writeNote, indexNote, listNotes, saveNote, deleteNote, editNote, purgeAgent, stats, readUsage, usageSince, injectedFor, subscribe, unsubscribe, resolveWhat, runCleared, INJECT_TYPES, INJECT_CAPS, INJECT_NOTE_MAX,
  // THE SUBSCRIPTION MERGE. `checkContent` and `contentDelivery` are the two doors hooks.cjs comes
  // back through — the write gate and the rendering — so the store's caps, scopes and wrapper stay
  // in the module that owns them. `hookOf` is exported for the tests, which assert that a
  // subscription row really does read as a hook rather than merely being described as one.
  checkContent, contentDelivery, hookOf, allowedFor, wrapInjection };
