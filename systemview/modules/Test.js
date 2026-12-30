// Test doors — RFC-084's claims walk. Every method here is TRANSCRIPTION: it calls the real
// function with the caller's inputs and hands back what it saw, deciding nothing. The subjects
// are plain in-process functions (the nudge arithmetic, the loop-context composition, the
// front-matter reader) — no wire of their own, so a door is the honest rung for them.
import { createRequire } from "module";
import { writeFileSync, mkdtempSync, mkdirSync, rmSync, readdirSync, copyFileSync, existsSync, readFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const require = createRequire(import.meta.url);

// THE WORKLIST STORE IS PINNED BEFORE loopContext IS REQUIRED, and this is a hole that was open
// before RFC-095 needed it: `worklist.cjs` reads `DIR` from the environment ONCE at module load, and
// `loopContext.cjs` requires it at ITS load — so every door in this module that reaches a run has
// been reaching HIS REAL worklists. Nothing was writing one yet; a spec that opened a run would
// have. Same discipline and same reason as the concept and corpus scratch directories below.
const WORKLIST_SCRATCH = mkdtempSync(path.join(tmpdir(), "spec-worklists-"));
process.env.AUTOBOT_WORKLISTS_DIR = WORKLIST_SCRATCH;

// THE DOCUMENTS REGISTRY IS PINNED FOR THE SAME REASON AND IT IS THE SAME HOLE ONE LAYER ALONG
// (RFC-099 §4). Collection resolves an attachment through `markdown/registry.cjs`, whose FILE is
// `~/.autobot/documents.json` unless `AUTOBOT_DOCUMENTS` says otherwise — the registry every surface
// in this system reads, and the one a fixture has already damaged once (three junk rows, and a
// registered RFC's row overwritten). Nothing registered a document from a door before this slice;
// the moment one does, an unpinned run writes his real registry. Resolved per call in that module,
// so pinning it here reaches every later read.
const DOCUMENTS_SCRATCH = path.join(mkdtempSync(path.join(tmpdir(), "spec-documents-")), "documents.json");
// SEEDED FROM A COPY OF THE REAL ONE RATHER THAN EMPTY, because this registry already has READERS
// here: the provenance doors resolve `buAPI:G-91` and `systemview-test:RFC-073` — real rows in his
// registry, and the whole point of those entries is that a cross-repo decision record is reachable.
// Pinning to an empty file turned all three green entries red, each reporting `from-unregistered`,
// which reads as the provenance checker being broken rather than as the fixture having been moved
// out from under it. A COPY gives every reader the same rows and still means no door here can write
// his file. The copy is taken once, at load; a run that registers a document adds to the copy.
try {
  copyFileSync(path.join(process.env.HOME || "", ".autobot", "documents.json"), DOCUMENTS_SCRATCH);
} catch {
  writeFileSync(DOCUMENTS_SCRATCH, "[]");
}
process.env.AUTOBOT_DOCUMENTS = DOCUMENTS_SCRATCH;

const nudge = require("../../electron/agents/nudge.cjs");
const loopContext = require("../../electron/agents/loopContext.cjs");
const runConfig = require("../../electron/agents/runConfig.cjs");

// THE CONCEPT DOORS RIDE A DISPOSABLE SCOPE, pinned before the store is required. Isolation lives in
// the DATA and never in a copy of the subject: these call the real concepts.cjs, doing real writes,
// against a scratch directory and a scratch vector collection. Without the pin a spec run would write
// his live concept store — the same class of accident that once put three junk rows into
// documents.json and overwrote a registered RFC's row with a fixture.
const CONCEPT_SCRATCH = mkdtempSync(path.join(tmpdir(), "spec-concepts-"));
process.env.AUTOBOT_CONTEXT_DIR = CONCEPT_SCRATCH;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-spec";
const concepts = require("../../electron/agents/concepts.cjs");
// RFC-100 — THE GAUGE AND THE INSTANCE STORE, which had no door at all until the claims needed one.
// Both resolve their root per call (`DIR()` is a function in each), so the `AUTOBOT_CONTEXT_DIR` pin
// taken above reaches them without a pin of their own — the lazy case in the three-pin rule, and the
// reason to say so here is that the next module along is the eager one.
const staleness = require("../../electron/agents/staleness.cjs");
const instances = require("../../electron/agents/instances.cjs");
const vectors = require("../../electron/apps/vectors.cjs");
// The instrument reads the store the pins above already redirected, so it needs no pin of its own.
const geometry = require("../../electron/agents/geometry.cjs");
// THE SUNSET STAMP IS PINNED TOO (RFC-090), and it is the one pin the store's own module offers
// rather than one taken: writing his REAL stamp to prove the press is read would silence his live
// store for the length of a run. A scratch path means the spec exercises the production read —
// search() → sunsetAt() → readFileSync — with the press landing nowhere near him.
const SUNSET_SCRATCH = path.join(mkdtempSync(path.join(tmpdir(), "spec-sunset-")), "SUNSET");
process.env.AUTOBOT_SUNSET_STAMP = SUNSET_SCRATCH;

// THE LEDGER IS PINNED BEFORE IT IS REQUIRED, same reason and same shape (G-119). `ledger.cjs` reads
// ROOT from the environment once at module load, and a spec that records a row would otherwise append
// to his real `~/.autobot/logs/calls-<day>.jsonl` — the durable log an audit reads. The door it offers
// is `AUTOBOT_LEDGER_DIR`, so this exercises the production write path with the rows landing nowhere
// near him.
const LEDGER_SCRATCH = mkdtempSync(path.join(tmpdir(), "spec-ledger-"));
process.env.AUTOBOT_LEDGER_DIR = LEDGER_SCRATCH;
const ledger = require("../../electron/agents/ledger.cjs");

// THE GATE DOORS (RFC-092) call the real context.cjs — which resolves ITS root from the real
// homedir on purpose (notes are files his surface edits; the module has no env door). Isolation is
// the same split tests/context-gate.js documents: the CONCEPT half rides the scratch pins above,
// and the NOTE half rides a THROWAWAY SCOPE (agent:spec-gate) that gateReset purges — collections
// and disk both. His scopes are never written.
const ctx = require("../../electron/agents/context.cjs");
// RFC-095's doors act as one agent in one place: a hold is stored under the asker's place and the
// composer renders by the same key, so resolving it once here is what keeps a mismatch from reading
// as a composition bug.
const HELD_PLACE = "spec-held";
const HELD_SESSION = `session:${HELD_PLACE}:1`;

const GATE_SCOPE = "agent:spec-gate";
const GATE_SCOPES = { allowed: [GATE_SCOPE], default: GATE_SCOPE, by: "spec-gate", slot: "spec-gate" };
const gateTool = (name) => {
  const tools = ctx.toolsFor({ slot: "spec-gate", projectCode: null });
  return tools.find((t) => (t.name || (t.def && t.def.name)) === name);
};
const gateSay = async (name, args) => {
  const t = gateTool(name);
  const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
  if (typeof h !== "function") return { error: `no callable handler on tool ${name}` };
  // A THROW IS TRANSCRIBED, not propagated: context()'s dead-store guard throws BY DESIGN, and a
  // spec must be able to assert that as a fact rather than meet it as an opaque wire error.
  try {
    const out = await h(args, {});
    return { text: (out.content || []).map((c) => c.text).join("\n"), isError: !!out.isError };
  } catch (e) {
    return { text: "", isError: true, threw: String(e && e.message) };
  }
};

// THE CORPUS DOORS RIDE A DISPOSABLE CORPORA FILE, pinned before docs.cjs is required — `CONFIG` is
// read once at module load, so a pin set afterwards is a pin that does nothing. Same discipline as
// the concept scratch above and for the same reason: these call the real chunker, the real index
// pass and the real checker, doing real embedding, and without the pin a spec run would register
// fixtures into his live corpora.json and index them into a live collection.
//
// The vector side is isolated by NAME rather than by root, because vectors.cjs resolves its root
// from the home directory as a const with no env door. A corpus's collection is `docs-<name>`
// (docs.cjs:234), so a scratch corpus name IS a scratch collection, and `corpusReset` drops it.
const CORPUS_SCRATCH = mkdtempSync(path.join(tmpdir(), "spec-corpus-"));
process.env.AUTOBOT_CORPORA = path.join(CORPUS_SCRATCH, "corpora.json");
const docsMod = require("../../electron/agents/docs.cjs");
const pointers = require("../../electron/agents/pointers.cjs");

// Every fixture corpus this module may create, so a reset can drop their collections without
// guessing at names. One place, because a name written twice is a collection leaked once.
const FIXTURE_CORPUS = "spec-corpus";
const FIXTURE_ROOT = path.join(CORPUS_SCRATCH, "files");

// ── THE DESTRUCTIVE DOORS REFUSE TO RUN AGAINST A STORE THAT IS NOT THE SCRATCH ONE ────────────
//
// FOUND BY A REVIEWER READING THE PROOF RATHER THAN THE SENTENCE (systemview-ff, 2026-12-25), and
// it is a HAZARD they measured as not having fired — 61 live records, zero rows with a `spec` scope
// or a `stated-` id — rather than a bug. The shape is the one `concepts.cjs:14-18` already records
// in its own words: *"three junk rows into documents.json and RFC-073's row overwritten by a
// fixture."*
//
// WHY THE PIN AT THE TOP OF THIS FILE WAS NOT ENOUGH ON ITS OWN. Every node suite under `tests/`
// pins its stores at module load and then runs in that process, so the pin and the writes are the
// same program. A SPEC DIALS A RUNNING SERVICE — the writes happen in the hub, not in the runner —
// and the only thing making the hub's store a scratch one is that this module happens to set the
// variable while it loads. That is true today and it is an accident of require order away from not
// being: anything that reached these doors in a process where the pin had been cleared, overridden
// or never applied would empty his real registry with a cheerful green result.
//
// SO THE GUARD IS ON THE WRITE AND NOT ON THE CONFIGURATION. A door that can only ever destroy the
// directory this module created cannot destroy anything else, whatever the environment says — and a
// refusal that names both paths tells whoever hits it exactly what went wrong, where "it wrote his
// store" tells nobody anything until somebody notices rows missing.
const SCRATCH_ROOTS = [CONCEPT_SCRATCH, WORKLIST_SCRATCH, path.dirname(DOCUMENTS_SCRATCH), LEDGER_SCRATCH];
const inScratch = (p) => SCRATCH_ROOTS.some((r) => r && path.resolve(String(p || "")).startsWith(path.resolve(r)));

function mustBeScratch(what, target) {
  if (inScratch(target)) return null;
  return {
    refused: true,
    why:
      `${what} refused: the store it resolved to is not this spec module's scratch directory. ` +
      `Resolved ${path.resolve(String(target || ""))}; the scratch root is ${path.resolve(CONCEPT_SCRATCH)}. ` +
      `This door EMPTIES what it is pointed at, so it only ever runs against a directory this module ` +
      `created. Something cleared or overrode AUTOBOT_CONTEXT_DIR in the service process.`,
    resolved: path.resolve(String(target || "")),
    scratch: path.resolve(CONCEPT_SCRATCH),
  };
}

// ── RFC-102 · WHAT EACH ROW OF A COMPOSED BLOCK HANDED OVER ─────────────────────────────
//
// `c-an-agent-is-told-about-a-concept-once` is about the PAYLOAD, not the order, and its sentence has
// two halves: a concept already in front of the agent carries its body once, and the overflow beneath
// covers only what was not listed. Both are READ here, never graded — and the body half is matched
// against the body THE STORE HOLDS for that address rather than against the row's own sentence saying
// the body was withheld. A check that asserted the sentence would be asserting the label: the same row
// text would pass with the whole body printed directly after it.
//
// Shared by `heldOrder` and `momentBoundary` so the two never drift about what a row contained — one
// of them composes without recording and the other walks the production line, and a payload reading
// that disagreed between them would be unresolvable.
function payloadFacts(text, { order: given = null, by } = {}) {
  const lines = String(text || "").split("\n");
  const squashed = (v) => String(v || "").replace(/\s+/g, " ").trim();
  const order = given || [...String(text || "").matchAll(/^[-•*]?\s*((?:concept|corpus):[^\s—]+)/gm)].map((m) => m[1]);
  const bodies = new Map();
  try { for (const r of concepts.read()) bodies.set(concepts.addressOf({ id: r.id, scope: r.scope }), squashed(r.body)); } catch {}
  const bodied = [];
  const pointered = [];
  const reabsorbed = [];
  for (const addr of order) {
    const row = squashed(lines.find((l) => l.trim().startsWith(`- ${addr}`)) || "");
    if (/recently in front of you, so the body is not repeated/.test(row)) pointered.push(addr);
    if (/RE-ABSORB/.test(row)) reabsorbed.push(addr);
    // The opening clause of the stored body — what every payload above the pointer tier starts with
    // (the clip takes from the front, so 60 chars survive a 400-char clip) and what the pointer tier
    // must not contain at all.
    const probe = (bodies.get(addr) || "").slice(0, 60);
    if (probe && row.includes(probe)) bodied.push(addr);
  }
  // THE OVERFLOW'S OWN LINE, AND WHETHER IT DOUBLE-COUNTS. `order` is read off line starts and the
  // overflow line starts with `- …and N more`, so no address named in it can appear there — which is
  // what makes the intersection below a real check rather than a tautology.
  const overflowLine = lines.find((l) => /and \d+ more standing/.test(l)) || "";
  const overflowMatch = overflowLine.match(/and (\d+) more standing/);
  const overflowCount = overflowMatch ? Number(overflowMatch[1]) : null;
  const overflowNames = [...overflowLine.matchAll(/(?:concept|corpus):[^\s]+/g)].map((m) => m[0]);
  let held = null;
  try { held = concepts.heldSets({ by }).total; } catch { held = null; }
  // THE TWO CROSS-READINGS, because a count per tier cannot catch either failure they catch. A row
  // that carries the withheld-body SENTENCE and the body is the exact regression the claim is about
  // and reads green on both counts; a listed address in neither bucket means the composer rendered
  // something no tier accounts for, which is how a silent downgrade hides.
  const bothBodiedAndPointered = bodied.filter((a) => pointered.includes(a));
  const unaccounted = order.filter((a) => !bodied.includes(a) && !pointered.includes(a));
  return {
    listed: order,
    bodied,
    pointered,
    bothBodiedAndPointered,
    unaccounted,
    reabsorbed,
    bodies: bodied.length,
    pointers: pointered.length,
    reabsorbs: reabsorbed.length,
    overflowLine,
    overflowCount,
    overflowNames,
    overflowRepeatsListed: overflowNames.filter((a) => order.includes(a)),
    listedPlusOverflow: order.length + (overflowCount === null ? 0 : overflowCount),
    held,
  };
}


export default {
  // The nudge decision, with the caller's runs and clocks — pickNudge is pure on its inputs.
  async pickNudge({ runs = [], session = "", quietMin = 0, now, settings } = {}) {
    const picked = nudge.pickNudge({
      runs,
      session,
      quietMin,
      now: now || Date.now(),
      settings: nudge.normalizeSettings(settings || {}),
    });
    return { nudged: !!picked, source: picked ? picked.run.source : null };
  },

  // THE IDLE ASK, transcribed — G-173. A DOOR IS TRANSCRIPTION: it calls, reads and hands back what
  // it saw; it does not decide whether the answer is good. So this returns the zone, the sentence's
  // evidence clause and the raw `files` it was handed, and the claim reading it is what judges.
  //
  // Why a door at all: the defect was that an ABSENT file count became a measurement of zero —
  // `Number(null)` is finite zero — which fires an ask asserting "0 files" against a band whose floor
  // is 0. That is a property of the decision function and of nothing a human can press, so without a
  // door the claim rests on a `<cmd>` and reads unproved.
  async idleAsk({ files = null, commits = 0, turns = 7, low = 0 } = {}) {
    const band = { low, high: low + 4, line: low, population: 6, percentile: 20, quantity: "files" };
    const picked = nudge.pickRunAsk({
      runs: [],
      session: "session:gaptest:s1",
      slot: "gaptest",
      band,
      saw: { files, commits, turns },
      lastAskAt: 0,
      quietMin: 99,
      ctxPct: 10,
      settings: nudge.normalizeSettings({ on: true, idleMin: 0, ctxCeilingPct: 100, cooldownMin: 0 }),
    });
    return {
      asked: !!picked,
      zone: picked ? picked.zone : null,
      // The evidence clause exactly as the agent would read it, so a label can be asserted rather
      // than described.
      said: picked ? String(picked.text).split("open: ")[1].split(" since")[0] : null,
      sawFiles: files,
      bandLow: low,
    };
  },

  // The front-matter settings reader, against a document written from the caller's text.
  async runConfigFor({ frontMatter = "" } = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), "spec-rc-"));
    const file = path.join(dir, "SKILL.md");
    writeFileSync(file, `---\n${frontMatter}\n---\n# spec fixture\n`);
    return runConfig.configFor("skill:spec-fixture", { file });
  },

  // The loop-context composition: the caller's domain context + declared types → the standing
  // block, exactly as the loop would deliver it.
  async renderLoopContext({ ctx, types = ["domain"] } = {}) {
    const block = loopContext.renderBlock(ctx || {}, types);
    return { block, standing: block.length > 0 };
  },

  // The objective reminder over the caller's runs — the per-turn line that names the step.
  async objectiveReminder({ runs = [], remind = true } = {}) {
    const block = loopContext.objectiveReminder(runs, () => ({ remindAtObjectives: remind }));
    return { block, fires: block.length > 0 };
  },

  // ── RFC-091, the concept store ──────────────────────────────────────────────────────────────
  //
  // One door per operation the store already exposes, same names, same arguments. EVERY ONE IS
  // TRANSCRIPTION: it calls the real function and hands back what it saw, deciding nothing — no
  // door here judges whether an answer is good, because the moment one does, the judgment has moved
  // inside the thing being judged. The assertions live in the specs, on these real responses.

  // (world) Empty the registry and the derived space — what a Before stands on and an After clears.
  async conceptsReset() {
    const no = mustBeScratch("conceptsReset", concepts.FILE());
    if (no) return no;
    writeFileSync(concepts.FILE(), JSON.stringify({ concepts: [] }));
    try { require("fs").rmSync(concepts.USAGE()); } catch {}
    vectors.drop(concepts.COLLECTION());
    return { store: concepts.FILE(), collection: concepts.COLLECTION(), concepts: concepts.read().length };
  },

  // Declare a concept. Returns the store's own answer, including whether it was an update and
  // whether the derived space took it.
  async conceptsDeclare(record = {}) {
    try {
      return await concepts.save(record || {});
    } catch (err) {
      // A refusal to write over an unreadable registry is a real answer, not an outage.
      return { ok: false, threw: true, why: String((err && err.message) || err) };
    }
  },

  // Does this concept exist? The definite answer or the definite no, as the store words it.
  async conceptsExists({ id, scope } = {}) {
    return concepts.lookup({ id, scope });
  },

  // (measuring read) The refusal, SERIALIZED, so a spec can assert what is ABSENT from it. The claim
  // says a miss is never a ranked list with a score, and an evaluation cannot assert a missing field —
  // so the measurement is taken here and the judgement stays in the spec. `scoreShaped` is a pattern
  // match and nothing more: a red on it means a score key or a decimal fraction appeared in a refusal,
  // which is unambiguous, and the serialized payload rides along so a reader can see it for themselves.
  async conceptsExistsRaw({ id, scope } = {}) {
    const answer = concepts.lookup({ id, scope });
    const serialized = JSON.stringify(answer);
    return { found: !!answer.found, serialized, scoreShaped: /"score"|0\.\d/.test(serialized) };
  },

  // Everything in one scope, complete.
  async conceptsInScope({ scope } = {}) {
    return concepts.enumerate({ scope });
  },

  // The concept at an address, with every relation into and out of it.
  async conceptsAt({ id, scope } = {}) {
    return concepts.relations({ id, scope });
  },

  // One address, resolved — the same function a relation's `to=` and a use's `ref=` both go through.
  async conceptsResolve({ ref, scope } = {}) {
    const at = concepts.resolveRef(ref, scope);
    return { resolved: !!at, ref, scope: scope || null, at: at || null, address: at ? concepts.addressOf(at) : null };
  },

  // RFC-099 §2.5 — THE THIRD REMOVAL DOOR, which slice 3 built and which had no namespace of its
  // own: the stanza arm and the merge each reach the sweep through their own path, and this is the
  // bare one. A transcription — it removes and hands back what the store reported, deciding nothing.
  async conceptsRetire({ id, scope } = {}) {
    return concepts.retire({ id, scope });
  },

  // Retire one concept into another.
  async conceptsMerge({ from, into, scope } = {}) {
    try {
      return await concepts.merge({ from, into, scope });
    } catch (err) {
      return { ok: false, threw: true, why: String((err && err.message) || err) };
    }
  },

  // Ask the concept space a question. `scopes` is the explicit list a ladder ask uses.
  async conceptsAsk({ question, scope, scopes, ladder = false, k = 5, min = 0 } = {}) {
    return concepts.ask({ question, scope, scopes, ladder, k, min });
  },

  // Drop the space and rebuild it from the registry.
  async conceptsReindex() {
    vectors.drop(concepts.COLLECTION());
    const dropped = await concepts.ask({ question: "anything at all", k: 5 });
    const rebuilt = await concepts.reindex();
    return { afterDrop: dropped.results ? dropped.results.length : null, ...rebuilt };
  },

  // (measuring read) What is actually IN the derived space — the record kinds and the counts, with
  // no vectors and no judgement about them.
  async conceptsSpace() {
    const inv = vectors.records(concepts.COLLECTION());
    const kinds = {};
    for (const r of inv.records) kinds[(r.meta && r.meta.kind) || "none"] = (kinds[(r.meta && r.meta.kind) || "none"] || 0) + 1;
    return { collection: inv.collection, total: inv.count, kinds, kindsPresent: Object.keys(kinds).sort() };
  },

  // ---- RFC-093, the corpus doors. TRANSCRIPTION: each calls the real function and hands back what
  // it saw. None of them decides whether an answer is good — the assertions live in the specs.

  // Empty the fixture corpus and its derived collection, so a run starts from a known world.
  async corpusReset() {
    try {
      vectors.drop(docsMod.collectionOf(FIXTURE_CORPUS));
    } catch {}
    try {
      rmSync(FIXTURE_ROOT, { recursive: true, force: true });
    } catch {}
    try {
      docsMod.saveCorpora((docsMod.corpora() || []).filter((c) => c.name !== FIXTURE_CORPUS));
    } catch {}
    return { corpus: FIXTURE_CORPUS, collection: docsMod.collectionOf(FIXTURE_CORPUS), reset: true };
  },

  // Write the caller's markdown into the fixture root. `sources` is { "<rel path>": "<text>" } — the
  // world a spec needs, built from the spec's own text so the fixture is readable where it is used.
  //
  // IT IS `sources` AND NOT `files` BECAUSE `file` AND `files` ARE RESERVED ARGUMENT NAMES. The
  // SystemLynx client scans every top-level argument object for a `file`/`files` key and treats it
  // as an UPLOAD: the value is replaced with the string "__files__" and shipped as multipart
  // (`Client/components/ServiceRequestHandler.js`, extractFilesFromArguments). A door taking
  // `{ files }` therefore dies in the transport before the method is reached, with
  // "foundFile.map is not a function" — an error that names nothing the caller did wrong. Measured
  // through a real probe, 2026-12-24.
  async corpusWrite({ sources = {} } = {}) {
    mkdirSync(FIXTURE_ROOT, { recursive: true });
    const written = [];
    for (const [rel, text] of Object.entries(sources)) {
      const abs = path.join(FIXTURE_ROOT, rel);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, String(text));
      written.push(rel);
    }
    return { root: FIXTURE_ROOT, written: written.sort(), count: written.length };
  },

  // (transcription) G-132 — THE DERIVED ROW OFF A DOCUMENT'S OWN TEXT. The subject of G-132's two
  // claims is what a READER of a gap is shown — `done`, `hasProof`, the claim counts — and until this
  // door existed the only thing that exercised `deriveState` outside the harness was a node suite
  // behind `npm run smoke:markdown-state`: a command somebody runs, with no address, which is the
  // behavioural tier wearing a contractual claim's clothes.
  //
  // IT PARSES AND HANDS BACK AND DECIDES NOTHING. `state` is the module's own answer, untouched, so a
  // reader can see for themselves. Beside it sits one flattened READING, and the reason it is needed
  // is an asymmetry in the row: `deriveState` only puts `hasProof` on the object when it is TRUE, so
  // false and "this document is not a gap" arrive as the same `undefined` — an evaluation cannot
  // assert an absence, and a spec that tried would be asserting the wrong thing. Counting an absence
  // is transcription; judging whether the answer is right is the spec's, and stays there.
  async documentState({ text = "", kind = "gap" } = {}) {
    const parse = require("../../electron/markdown/parse.cjs");
    const blocks = require("../../electron/markdown/blocks.cjs");
    let bs = [];
    try {
      bs = (await parse.parse(String(text == null ? "" : text))) || [];
    } catch (err) {
      return { ok: false, threw: true, why: String((err && err.message) || err) };
    }
    const state = blocks.deriveState(bs, String(kind || "gap"));
    const names = {};
    for (const b of bs) names[`${b.name}:${b.kind}`] = (names[`${b.name}:${b.kind}`] || 0) + 1;
    return {
      ok: true,
      state,
      // the reading, named so nobody mistakes it for the module's answer
      done: state.done === true,
      hasProof: state.hasProof === true,
      claimsTotal: (state.claims && state.claims.total) || 0,
      claimsMet: (state.claims && state.claims.met) || 0,
      blocks: bs.length,
      byKind: names,
    };
  },

  // THE GRAMMAR TWINS, compared as files — RFC-085 c-one-grammar-two-twins. The harness twin is
  // required (its export IS the surface); the window twin is ESM in a CRA tree, so its NAMES array
  // is read off the file text by the same literal shape both files share. Transcription: both
  // lists and their two one-way differences, no verdict.
  // THE THIRD LEG — RFC-086 slice 4. The projection (`docs/ontology/derived-blocks.md`) is a
  // COMMITTED artifact generated from the window registry and this harness grammar, and the
  // projector REFUSES to emit when those two disagree (`tools/project-ontology.mjs`: "the two block
  // sources DISAGREEING about the vocabulary is the same refusal"). So comparing it against the
  // harness is NOT a third opinion about the vocabulary — at the moment it was emitted the two
  // agreed by construction. What it actually answers is STALENESS: is the committed file still
  // current with respect to the harness source as it stands NOW.
  //
  // THAT QUESTION HAS A HOME ONLY HERE, and it is `claimKindTwins`' lesson one repo over — a
  // definition shared across a repo boundary is current for a VERSION, not for a moment. systemview's
  // own regeneration check re-runs the projector and diffs, which catches this perfectly WHEN
  // SOMEBODY RUNS systemview's verify. Nothing in autobot's gate says "the edit you just made
  // invalidated a committed artifact in a sibling repo" — and autobot is where the edit happens.
  // Same direction as the two twins doors above: the consumer reads into the sibling tree.
  //
  // IT CHECKS ALL THREE EXPORTS, which the window leg does not: the projection carries NAMES, the
  // INLINE set (as "true one-colon INLINE form" prose) and the FLOOR map (as "Fence floor N"), so a
  // change to INLINE_NAMES or FLOOR staled the file exactly as a change to NAMES does.
  //
  // READABILITY IS TRANSCRIBED, NOT SWALLOWED. If the file cannot be read every set is empty and
  // every difference reads as agreement — the same false green closed in tests/live-store-guard.cjs
  // this week, where an unreadable pinned store made every leak read as foreign.
  async grammarTwins() {
    const winPath = "/Users/odionedwards/Systemly/systemview/src/shared/tagGrammar.js";
    const winText = readFileSync(winPath, "utf8");
    const m = /const NAMES = \[([\s\S]*?)\]/.exec(winText);
    const windowNames = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
    const grammar = require("../../electron/markdown/tagGrammar.cjs");
    const harnessNames = [...(grammar.NAMES || [])];
    const w = new Set(windowNames), h = new Set(harnessNames);

    const projPath = "/Users/odionedwards/Systemly/systemview/docs/ontology/derived-blocks.md";
    let projectionRead = false, projText = "";
    try { projText = readFileSync(projPath, "utf8"); projectionRead = true; } catch {}
    // One pass over the concepts, so each fact is attributed to the concept carrying it rather than
    // counted loose in the file — a floor line under the wrong concept would otherwise still tally.
    const projNames = [], projInline = [], projFloor = {};
    let current = null;
    for (const line of projText.split("\n")) {
      const idm = /^<concept id="block-([^"]+)"/.exec(line);
      if (idm) { current = idm[1]; projNames.push(current); continue; }
      if (!current) continue;
      if (line.includes("true one-colon INLINE form")) projInline.push(current);
      const fm = /Fence floor (\d+)/.exec(line);
      if (fm) projFloor[current] = Number(fm[1]);
    }
    const p = new Set(projNames);
    const harnessInline = [...(grammar.INLINE_NAMES || [])];
    const pi = new Set(projInline), hi = new Set(harnessInline);
    const harnessFloor = grammar.FLOOR || {};
    const floorKeys = [...new Set([...Object.keys(harnessFloor), ...Object.keys(projFloor)])].sort();

    return {
      windowCount: windowNames.length,
      harnessCount: harnessNames.length,
      windowNames: [...windowNames].sort(),
      harnessNames: [...harnessNames].sort(),
      onlyInWindow: windowNames.filter((n) => !h.has(n)).sort(),
      onlyInHarness: harnessNames.filter((n) => !w.has(n)).sort(),

      // the projection leg — transcription, no verdict, same as the two above
      projectionRead,
      projectionPath: projPath,
      projectionCount: projNames.length,
      projectionNames: [...projNames].sort(),
      onlyInProjection: projNames.filter((n) => !h.has(n)).sort(),
      harnessNotInProjection: harnessNames.filter((n) => !p.has(n)).sort(),

      projectionInline: [...projInline].sort(),
      harnessInline: [...harnessInline].sort(),
      onlyInProjectionInline: projInline.filter((n) => !hi.has(n)).sort(),
      harnessInlineNotInProjection: harnessInline.filter((n) => !pi.has(n)).sort(),

      projectionFloor: projFloor,
      harnessFloor,
      floorDisagreements: floorKeys
        .filter((k) => (harnessFloor[k] ?? null) !== (projFloor[k] ?? null))
        .map((k) => ({ name: k, harness: harnessFloor[k] ?? null, projection: projFloor[k] ?? null })),
    };
  },

  // THE KINDS TABLE'S TWINS — the same question `grammarTwins` asks of the block vocabulary, asked
  // of the thing that decides what proof a claim owes. `systemview-plugin/claimKinds` exists because
  // that rule was typed twice and drifted (the window read `4/7 met` while the row said `2`), and its
  // header states the premise: a definition two modules share belongs to neither, so it lives here.
  //
  // THE PREMISE HOLDS FOR A VERSION, NOT FOR A MOMENT. Autobot consumes that module as a PUBLISHED
  // PACKAGE, so a change landing in systemview's tree is not the definition this host is reading.
  // Measured 2026-12-25 on G-117: source at 2.24.3 carried a fixed `experiential.proof`, the registry
  // and this install both held 2.24.2, and six live claims derived differently on the two sides — the
  // module's own failure, inside the module built to end it, invisible to every suite in both repos.
  //
  // THE CONSUMER IS THE RIGHT PARTY TO ASSERT ITS COPY IS CURRENT, which is why this is autobot's and
  // reads into systemview's tree rather than the other way round — the same direction `grammarTwins`
  // already runs.
  //
  // AND IT REPORTS THE THREE VERSIONS, not only a diff of the accept sets, because a diff says they
  // disagree while the versions say WHOSE WORK IT IS: installed behind source with the registry also
  // behind means an UNPUBLISHED change (systemview's to publish); installed behind source with the
  // registry level with source means a STALE INSTALL (autobot's to repair). Different work, and a
  // reader of a bare diff cannot tell them apart. `registryVersion` is null when the registry cannot
  // be reached, reported rather than defaulted — an unknown is not a match.
  //
  // TRANSCRIPTION ONLY, like its sibling: it reads, compares and hands back what it saw. The spec
  // decides whether a difference is a failure, because a door that judges has moved the judgment
  // inside the thing being judged.
  async claimKindTwins({ source = "/Users/odionedwards/Systemly/systemview/systemview-plugin" } = {}) {
    const read = (base) => {
      try {
        const kinds = require(`${base}/claimKinds`);
        let version = null;
        try { version = require(`${base}/package.json`).version || null; } catch {}
        const names = ["contractual", "behavioural", "experiential"];
        const table = {};
        for (const n of names) {
          const e = kinds.kindOf(n) || {};
          table[n] = {
            proof: [...(e.proof || [])].sort(),
            owes: e.owes ? [...e.owes].sort() : null,
            excludes: e.excludes ? [...e.excludes].sort() : null,
            defended: !!e.defended,
          };
        }
        return { ok: true, version, table };
      } catch (e) {
        return { ok: false, why: String((e && e.message) || e), version: null, table: null };
      }
    };

    const installed = read("systemview-plugin");
    const src = read(source);

    let registryVersion = null;
    try {
      const out = require("child_process")
        .execSync("npm view systemview-plugin version", { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "ignore"] });
      registryVersion = String(out).trim() || null;
    } catch { registryVersion = null; }

    const differences = [];
    if (installed.ok && src.ok) {
      for (const n of Object.keys(src.table)) {
        const a = installed.table[n], b = src.table[n];
        if (JSON.stringify(a) !== JSON.stringify(b)) differences.push({ kind: n, installed: a, source: b });
      }
    }

    return {
      installedVersion: installed.version,
      sourceVersion: src.version,
      registryVersion,
      installedOk: installed.ok,
      sourceOk: src.ok,
      why: installed.why || src.why || null,
      differences,
      differingKinds: differences.map((d) => d.kind).sort(),
      // AND THE ACCEPT SET SEPARATELY FROM THE RECORD, because they are two different facts and only
      // one of them changes a derivation. Measured on the G-117 skew: all three kinds differed, but
      // `contractual` and `behavioural` differed ONLY in `owes`/`excludes` — fields the older copy
      // does not carry at all — while their `proof` arrays were identical. Just `experiential`
      // differed in what it ACCEPTS, and that one alone is why six claims read two ways. A reader
      // handed only `differingKinds` would price a harmless field addition the same as a live
      // divergence in the gate.
      differingProof: differences
        .filter((d) => JSON.stringify(d.installed.proof) !== JSON.stringify(d.source.proof))
        .map((d) => d.kind)
        .sort(),
    };
  },

  // Ask the FIXTURE corpus a question through the real search — the asking half of
  // c-the-grammar-answers-for-itself, against whatever corpusImport/corpusIndex built. Transcription:
  // the hits with their source, heading path and score; the assertions live in the spec.
  async corpusAsk({ question, corpus = FIXTURE_CORPUS, limit = 3 } = {}) {
    const r = await docsMod.search({ q: question, corpus, limit });
    return {
      hits: ((r && r.results) || r.hits || []).map((x) => ({
        source: x.source || null,
        heading: (x.headingPath || []).join(" › ") || x.heading || null,
        score: typeof x.score === "number" ? x.score : null,
      })),
      error: (r && r.error) || null,
    };
  },

  // THE SEED WORLD, one line of a spec: load RFC-089's real seed documents through the REAL index
  // pass into the scratch registry. Composition, not judgment — every line is an existing door
  // (corpusReset, conceptsReset, corpusImport, corpusDeclare, then docsMod.index, the same loader
  // the live store was seeded by), and the return is the loader's own report plus two raw registry
  // counts; nothing in here decides whether the load was good. The assertions live in the spec,
  // and the probes that gather its evidence (conceptsAt, conceptsExists, gateRemember's echo) are
  // separate real steps. It exists as one door so the spec file has a namespace of its own —
  // entries here must not ride Test.corpusIndex's file, whose entries belong to RFC-093.
  async gateSeedLoad({ paths = [] } = {}) {
    await this.corpusReset();
    await this.conceptsReset();
    const imported = await this.corpusImport({ paths });
    await this.corpusDeclare({});
    const r = await docsMod.index(FIXTURE_CORPUS);
    const rows = concepts.read();
    return {
      imported,
      report: r,
      systemCount: rows.filter((c) => c.scope === "system").length,
      agentCount: rows.filter((c) => c.scope === "agent:systemview-test").length,
      total: rows.length,
    };
  },

  // Copy REAL repo documents into the fixture root by absolute path — the world step for specs
  // whose subject is a document that exists (RFC-089's seed), where pasting its whole text into
  // `sources` would make the spec a stale copy of the thing it checks. Transcription only: it
  // copies and reports what it copied; refusing a path that is not there is the one judgment,
  // and it is named so a red here cannot be read as the loader failing.
  async corpusImport({ paths = [] } = {}) {
    mkdirSync(FIXTURE_ROOT, { recursive: true });
    const copied = [];
    const missing = [];
    for (const abs of paths) {
      if (!existsSync(abs)) { missing.push(abs); continue; }
      const rel = path.basename(abs);
      copyFileSync(abs, path.join(FIXTURE_ROOT, rel));
      copied.push(rel);
    }
    return { root: FIXTURE_ROOT, copied: copied.sort(), count: copied.length, missing };
  },

  // Register the fixture corpus over what corpusWrite put down. Separate from the write so a spec
  // can change the files under a registered corpus and re-index, which is the retire case.
  async corpusDeclare({ glob = "**/*.md", exclude } = {}) {
    const rows = (docsMod.corpora() || []).filter((c) => c.name !== FIXTURE_CORPUS);
    rows.push({ name: FIXTURE_CORPUS, root: FIXTURE_ROOT, glob, ...(exclude ? { exclude } : {}), kind: "working", agents: [] });
    docsMod.saveCorpora(rows);
    const c = docsMod.corpusNamed(FIXTURE_CORPUS);
    return { corpus: FIXTURE_CORPUS, root: c && c.root, glob: c && c.glob, files: (docsMod.filesOf(c) || []).length };
  },

  // THE DRY RUN — every cut with its heading path and size, nothing embedded. This is what pays
  // `c-unstanzad-cuts-are-identical`: identical-before-and-after is readable off one call.
  async corpusPlan({ corpus = FIXTURE_CORPUS, maxChars } = {}) {
    const r = docsMod.plan(corpus, maxChars ? { maxChars } : {});
    return {
      corpus: r.corpus,
      files: (r.files || []).map((f) => ({
        source: f.source,
        hash: f.hash,
        // THE CUTTER'S OWN FIELD NAMES, PASSED THROUGH. The first version mapped `c.heading` and
        // `c.path`, neither of which chunkMarkdown returns — it returns `headingPath` (an array),
        // `line` and `part` — so the door reported null for the one thing
        // `c-unstanzad-cuts-are-identical` checks, while looking like it was reporting it. A
        // transcription door that renames its subject's fields is deciding something.
        // The span fields ride through for the same reason: a door that drops `concept` reports a
        // span-aligned corpus as though nothing had aligned, which is the one thing slice 3's claims
        // are about. Null where no concept claimed the chunk, never absent — a spec cannot assert on
        // a field it was never handed.
        chunks: (f.chunks || []).map((c) => ({
          headingPath: c.headingPath || null,
          line: c.line ?? null,
          part: c.part ?? null,
          chars: c.chars,
          concept: c.concept || null,
          span: c.span || null,
        })),
        spanHash: f.spanHash || null,
        spans: f.spans || 0,
      })),
      totals: { files: (r.files || []).length, chunks: (r.files || []).reduce((n, f) => n + (f.chunks || []).length, 0) },
    };
  },

  // The real index pass, embedding and all. Returns its own report unedited plus the store counts,
  // so a spec can assert what landed rather than trusting the report.
  async corpusIndex({ corpus = FIXTURE_CORPUS, maxChars } = {}) {
    const r = await docsMod.index(corpus, maxChars ? { maxChars } : {});
    let records = 0;
    try {
      records = vectors.records(docsMod.collectionOf(corpus)).count;
    } catch {}
    return { report: r, collection: docsMod.collectionOf(corpus), records, concepts: concepts.read().length };
  },

  // Retiring: drop a source from the fixture root and re-index. The source leaving `present` is
  // what the pass reads, so this is the real motion rather than a simulated one.
  async corpusRetire({ corpus = FIXTURE_CORPUS, source } = {}) {
    if (source) {
      try {
        rmSync(path.join(FIXTURE_ROOT, source), { force: true });
      } catch {}
    }
    const r = await docsMod.index(corpus);
    let records = 0;
    try {
      records = vectors.records(docsMod.collectionOf(corpus)).count;
    } catch {}
    return { removed: source || null, report: r, records, concepts: concepts.read().length };
  },

  // The pointer checker, straight through. `findings` is returned whole and in order; `kinds` is a
  // tally so a spec can assert a kind was reported without indexing into an array whose order is
  // the walk's business.
  async corpusCheck({ corpus = FIXTURE_CORPUS, scope } = {}) {
    const r = pointers.check({ corpus, ...(scope ? { scopeOf: () => scope } : {}) });
    const kinds = {};
    for (const f of r.findings || []) kinds[f.kind] = (kinds[f.kind] || 0) + 1;
    return { ...r, kinds, kindsPresent: Object.keys(kinds).sort(), serialized: JSON.stringify(r.findings || []) };
  },

  // THE ABSENCE CLAIM'S ADDRESS. `c-no-separate-registration-door` is about what an agent is OFFERED,
  // so the door hands back the offered tool names and the module exports and COUNTS the ones whose
  // name would register a concept on its own. Counting is transcription — the rule is stated here and
  // the spec does the judging, which is why `registrars` is a list rather than a verdict.
  //
  // The rule: a tool name containing register/declare/define/addConcept. `concepts` itself is in the
  // list of tools and is a READ — asking the store, never writing to it.
  async contextSurface() {
    const ctx = require("../../electron/agents/context.cjs");
    const tools = [...(ctx.TOOL_NAMES || [])].sort();
    const REGISTERS = /(register|declare|define|addconcept|saveconcept)/i;
    return {
      tools,
      toolCount: tools.length,
      registrars: tools.filter((t) => REGISTERS.test(t)),
      contextExports: Object.keys(ctx).sort(),
      exportRegistrars: Object.keys(ctx).filter((k) => REGISTERS.test(k)),
      rule: "a tool or export whose name contains register/declare/define/addConcept/saveConcept",
    };
  },

  // SPAN-ORDERED DELIVERY, straight through. The assembled text is returned whole AND measured, so a
  // spec can assert the subject arrived entire without pinning the prose itself — and `unreachable`
  // rides along, because an address that reached no chunk must not read like a concept with no prose.
  async corpusProse({ id, scope } = {}) {
    const r = docsMod.proseOf({ id, scope });
    return {
      ...r,
      chars: String(r.text || "").length,
      sources: [...new Set((r.parts || []).map((p) => p.source))],
      partsOrder: (r.parts || []).map((p) => p.part),
      headings: (r.parts || []).map((p) => (p.headingPath || []).join(" › ")),
      unreachableSources: (r.unreachable || []).map((u) => u.source),
    };
  },

  // One address, checked on its own — the narrow door, for the kinds whose fixture is a single
  // pointer rather than a corpus. It reports `clean: true` rather than null, because a spec cannot
  // assert on the absence of a field it was never handed.
  async corpusCheckAddress({ address = "" } = {}) {
    const bad = pointers.checkAddress(String(address));
    return bad ? { clean: false, ...bad } : { clean: true, kind: null, detail: null };
  },

  // THE MILESTONE CONTRACT, transcribed — RFC-088's run surface. Two reads in one door because
  // they are one fact: what a source DECLARES, and what the writer does to a list that does not
  // carry it. Neither half means anything alone — a declaration nothing enforces is a comment, and
  // a refusal with nothing declared is unreachable. `source` is a real sourced run string, so the
  // door reads the skill's OWN front matter off disk rather than a fixture's.
  async runMilestones({ source = "", list = [] } = {}) {
    const rc = require("../../electron/agents/runConfig.cjs");
    const wl = require("../../electron/agents/worklist.cjs");
    const cfg = rc.configFor(source) || {};
    const refusal = wl.milestoneRefusal(source, Array.isArray(list) ? list : [], null, "spec-gate");
    return {
      source,
      declared: cfg.milestones || null,
      declaredCount: (cfg.milestones || []).length,
      refused: !!refusal,
      why: refusal ? String(refusal.why || refusal) : null,
    };
  },

  // THE AMBIENT `openRun` CONTRACT — RFC-102 §1, transcribed end to end in ONE door because the three
  // halves are one fact and each is vacuous alone: what counts as LIVE, which one gets named, and
  // what the stamp's SHAPE is when there is none.
  //
  // IT WRITES REAL RUNS through the module's own writers, into the scratch worklists pinned at the
  // top of this file — a fixture that invents the record shape proves only what we already believed,
  // and the shape is what is under test. The scratch pin is why this is safe: an unpinned door here
  // would open runs in his real store.
  //
  // THE ONE SURPRISE THIS EXISTS TO PIN: a DECLARED-ABANDONED run is still OPEN (the chaser has to
  // keep seeing it) and is NOT live. Measured on one real session — fifteen open sourced runs,
  // fourteen abandoned, one live — so a field built on `openRunsFor` would report that session as
  // working under a run on the strength of finished business, inverting the signal the reminder in
  // RFC-102 §§2-7 needs.
  async ambientOpenRun({ session = "session:spec-openrun:1" } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const hooks = require("../../electron/agents/hooks.cjs");
    const open = [
      { text: "step one", state: "done" },
      { text: "step two", state: "active" },
    ];
    const stampOf = (sess) => {
      // THE PRODUCTION EXPRESSION ITSELF, not a copy of it — the blind pass's finding 3. This door
      // re-implemented the stamp by hand, so every assertion below was about the door's own
      // arithmetic: delete the stamp from sessions.cjs and all of them stayed green. `ambientRunFields`
      // is now the one address both the harness and this proof read.
      return wl.ambientRunFields(sess);
    };
    const id = (n) => `spec-openrun-${n}`;

    // Nothing yet — the field must be ABSENT, which is the claim's own wording.
    const none = stampOf(session);

    wl.writeRun(id("live"), session, open, "skill:spec-procedure");
    const oneLive = stampOf(session);

    // Every item done closes a run; it is not live and it is not open.
    wl.writeRun(id("done"), session, [{ text: "only step", state: "done" }], "assignment:spec-finished");
    const afterFinished = stampOf(session);

    // A second open run, then DECLARED abandoned — open to the chaser, not live to this field.
    wl.writeRun(id("dead"), session, open, "assignment:spec-abandoned");
    const openBeforeDeclaring = (wl.openRunsFor(session) || []).length;
    wl.markStatus(id("dead"), { text: "abandoned — waiting on a press", by: "spec-gate" });
    const openAfterDeclaring = (wl.openRunsFor(session) || []).length;
    const afterAbandoning = stampOf(session);

    // And with the LAST live one abandoned too, nothing is live — the reminder's own case.
    wl.markStatus(id("live"), { text: "abandoned — blocked", by: "spec-gate" });
    const allAbandoned = stampOf(session);
    const openWhenNoneLive = (wl.openRunsFor(session) || []).length;

    const ambient = Object.fromEntries((hooks.AMBIENT || []).map((a) => [a.name, String(a.what || "")]));
    return {
      // ABSENT, not empty — a hook asking whether it exists gets a true answer
      absentWhenNoRun: !("openRun" in none),
      absentCountToo: !("openRunCount" in none),
      // the live one is named, by source
      namesTheLiveRun: oneLive.openRun === "skill:spec-procedure",
      countIsOne: oneLive.openRunCount === 1,
      // a finished run is neither live nor named
      finishedRunIsNotNamed: afterFinished.openRun === "skill:spec-procedure" && afterFinished.openRunCount === 1,
      // THE DECISION: open to the chaser, not live to this field
      declaringKeepsItOpenForTheChaser: openBeforeDeclaring === 2 && openAfterDeclaring === 2,
      abandonedRunIsNotLive: afterAbandoning.openRun === "skill:spec-procedure" && afterAbandoning.openRunCount === 1,
      // every run abandoned → nothing live, while two are still open
      nothingLiveWhenAllAbandoned: !("openRun" in allAbandoned),
      andTheyAreStillOpen: openWhenNoneLive === 2,
      // the fields are discoverable, and the declaration names the surprise
      bothFieldsDeclared: !!ambient.openRun && !!ambient.openRunCount,
      declarationNamesTheAbandonedRule: /abandon/i.test(ambient.openRun || ""),
      // another slot sees none of them — resolution is by place, not by session id
      anotherSlotSeesNone: !("openRun" in stampOf("session:spec-elsewhere:1")),
    };
  },

  // WHAT A CLOSING RUN COST — RFC-102 §2, over the wire, against a REAL git repo.
  //
  // The node suite (tests/closing-run-cost.js) proves the same mechanism through the slot's own
  // `cwd`; this door proves it at the rung a claim is walked from, and the two differ on purpose —
  // if the only evidence were the suite, "it works when I point it at a tree" would rest on one
  // reading of one path resolver.
  //
  // A REAL REPO WITH REAL COMMITS, because "counts the files it changed" is a claim about what git
  // answers, not about my arithmetic. Both endings are exercised: the all-done close and the
  // DECLARED ABANDONMENT, which §2's claim names in as many words — and which is the sample the low
  // tail of §3's population is derived off, so a mechanism that quietly skipped it would bias the
  // one number this whole design exists to avoid guessing.
  //
  // THE DEFS DIR IS PINNED FOR THE CALL AND RESTORED IN `finally`. `repoOf` reads it per call (not
  // at module load like the worklists pin above), so a module-level pin would blind every other
  // door in this file that reads a real agent definition. Narrow and restored beats broad.
  async closingRunCost() {
    const wl = require("../../electron/agents/worklist.cjs");
    const { execFileSync } = require("child_process");
    const fs = require("fs");
    const scratch = mkdtempSync(path.join(tmpdir(), "spec-run-cost-"));
    const repo = path.join(scratch, "repo");
    const defs = path.join(scratch, "agents");
    fs.mkdirSync(repo, { recursive: true });
    fs.mkdirSync(defs, { recursive: true });
    const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const was = process.env.AUTOBOT_AGENT_DEFS_DIR;
    try {
      git("init", "-q", "-b", "main");
      git("config", "user.email", "spec@spec");
      git("config", "user.name", "spec");
      fs.writeFileSync(path.join(repo, "seed.txt"), "seed\n");
      git("add", "-A");
      git("commit", "-q", "-m", "seed");
      fs.writeFileSync(path.join(defs, "speccost.json"), JSON.stringify({ id: "speccost", cwd: repo }));
      process.env.AUTOBOT_AGENT_DEFS_DIR = defs;

      // UNIQUE IDS PER PRESS, and this was CAUGHT BY THE DOCUMENT'S OWN PROOF rather than reasoned
      // about: fixed ids made the door non-idempotent — the scratch store lives for the service
      // process, so the second press re-used a run the first press had already CLOSED, and
      // `nothingCostedWhileOpen` correctly went false. A spec that only passes the first time it is
      // ever pressed is the shape of a proof nobody can re-walk, which is the whole point of a run
      // block living in the document. The suffix rides the per-call scratch directory, so it is
      // unique without a clock.
      const tag = path.basename(scratch).replace(/[^a-z0-9]/gi, "").slice(-12);
      const session = `session:speccost:run-cost-${tag}`;
      const read = (id) => (wl.all().find((r) => r.owner === `run:${id}`) || {});
      const raw = (id) => { try { return JSON.parse(fs.readFileSync(path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`), "utf8")); } catch { return {}; } };

      // ── the FINISHED ending ──
      wl.writeRun(`speccost-done-${tag}`, session, [{ text: "a", state: "active" }], "skill:spec-cost", { turns: 100 });
      const bornHead = raw(`speccost-done-${tag}`).costBase && raw(`speccost-done-${tag}`).costBase.head;
      const costedAtBirth = raw(`speccost-done-${tag}`).cost;
      fs.writeFileSync(path.join(repo, "one.txt"), "1\n");
      fs.writeFileSync(path.join(repo, "two.txt"), "2\n");
      git("add", "-A");
      git("commit", "-q", "-m", "two");
      fs.writeFileSync(path.join(repo, "three.txt"), "still in the tree\n");
      wl.writeRun(`speccost-done-${tag}`, session, [{ text: "a", state: "done" }], "skill:spec-cost", { turns: 107 });
      const done = raw(`speccost-done-${tag}`).cost || {};

      // ── the ABANDONED ending ──
      wl.writeRun(`speccost-dead-${tag}`, session, [{ text: "a", state: "done" }, { text: "b", state: "active" }], "assignment:spec-cost", { turns: 200 });
      fs.writeFileSync(path.join(repo, "got-this-far.txt"), "stopped here\n");
      wl.markStatus(`speccost-dead-${tag}`, { text: "abandoned — blocked on a press", by: "spec-gate" });
      const dead = raw(`speccost-dead-${tag}`).cost || {};
      const deadAt = dead.at;
      wl.markStatus(`speccost-dead-${tag}`, { text: "abandoned — still blocked", by: "spec-gate" });
      const afterRedeclaring = (raw(`speccost-dead-${tag}`).cost || {}).at;

      // ── an OPEN run, and a reader's view of all three ──
      wl.writeRun(`speccost-open-${tag}`, session, [{ text: "a", state: "active" }], "skill:spec-cost", { turns: 300 });

      return {
        // the base is taken where it can be, and nothing is costed before the close
        baseStampedAtBirth: bornHead === git("rev-parse", `${bornHead}`) && !!bornHead,
        nothingCostedWhileOpen: costedAtBirth === undefined,
        // the finished ending, all four
        finishedRecordsCommits: done.commits === 1,
        finishedRecordsFiles: done.files === 3,
        finishedRecordsTurns: done.turns === 7,
        finishedRecordsElapsed: typeof done.ms === "number" && done.ms >= 0,
        // the OTHER ending — named by the claim, and the sample the low tail needs
        abandonedRecordsCost: !!dead.at,
        abandonedCountsWorkAlreadyLanded: Number(dead.files) >= 1,
        abandonedRecordsElapsed: typeof dead.ms === "number" && dead.ms >= 0,
        // stamped once: a re-declaration is not a second stop
        redeclaringDoesNotRemeasure: afterRedeclaring === deadAt,
        // and it reaches a reader, with absence readable as null
        readerSeesTheCost: read(`speccost-done-${tag}`).cost && read(`speccost-done-${tag}`).cost.commits === 1,
        openRunReadsNull: read(`speccost-open-${tag}`).cost === null,
      };
    } finally {
      if (was === undefined) delete process.env.AUTOBOT_AGENT_DEFS_DIR;
      else process.env.AUTOBOT_AGENT_DEFS_DIR = was;
    }
  },

  // EVERY ANSWER AND EVERY SILENCE IS A ROW — RFC-102 §6, plus §3's line that every row carries.
  //
  // The record lands BEFORE the asking, which is this slice's whole ordering: an ask with nowhere to
  // land throws its answer away invisibly, and the asking would still look like it worked.
  //
  // THE SCORING IS THE SUBJECT, not the storage. §6 is explicit that the agent answering is the agent
  // that skipped the run — the weakest available witness, for whom "that was just an errand" costs
  // nothing — so the claim is recorded and the FOLLOW-THROUGH is what scores. This door exercises all
  // four outcomes against the real writers: a catch confirmed by a run, a clean no, a silence, and a
  // silence followed by a run (which must also be a catch, or saying nothing pays better than
  // answering).
  //
  // THE STORE IS PINNED PER CALL AND RESTORED, the same discipline as closingRunCost above — runAsks
  // resolves its path per call deliberately, so pinning it here cannot be defeated by require order.
  async answerRecord() {
    const fs = require("fs");
    const scratch = mkdtempSync(path.join(tmpdir(), "spec-answer-record-"));
    const wasAsks = process.env.AUTOBOT_RUN_ASKS;
    try {
      process.env.AUTOBOT_RUN_ASKS = path.join(scratch, "run-asks.json");
      const asks = require("../../electron/agents/runAsks.cjs");
      const wl = require("../../electron/agents/worklist.cjs");
      const tag = path.basename(scratch).replace(/[^a-z0-9]/gi, "").slice(-12);
      const slot = `spec${tag}`.toLowerCase();
      const session = `session:${slot}:answers`;

      // A POPULATION OF MEASURED CLOSED RUNS, through the module's own writer, so §3's line has
      // something real to derive from. The costs are stamped on the records the writer created.
      const sizes = [1, 1, 2, 3, 5, 8, 13, 21];
      sizes.forEach((files, i) => {
        const id = `${slot}-line-${i}`;
        wl.writeRun(id, session, [{ text: "a", state: "active" }], "skill:spec-line");
        const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`);
        const j = JSON.parse(fs.readFileSync(f, "utf8"));
        j.cost = { at: Date.now(), files, commits: 1, turns: 2, ms: 1000 };
        fs.writeFileSync(f, JSON.stringify(j));
      });
      const emptyLine = wl.lineFor(`${slot}-nobody`);
      const line = wl.lineFor(slot);

      // ① answered, then a run opened → CATCH
      const a1 = asks.ask({ session, saw: { files: 4, commits: 0, turns: 3 }, line });
      const rowAtAsk = asks.rowsFor(slot).find((r) => r.id === a1.id);
      asks.answer(a1.id, { text: "that was just an errand" });
      const afterAnswer = asks.rowsFor(slot).find((r) => r.id === a1.id);
      asks.openedRun(a1.id, { source: "assignment:it-was-not-an-errand" });
      const caught = asks.rowsFor(slot).find((r) => r.id === a1.id);

      // ② answered, nothing opened → CLEAN NO
      const a2 = asks.ask({ session, saw: { files: 2, commits: 0, turns: 1 }, line });
      asks.answer(a2.id, { text: "genuinely an errand" });
      const settledClean = asks.settle({ slot });

      // ③ never answered → UNANSWERED, and not before its window
      const a3 = asks.ask({ session, saw: { files: 9, commits: 1, turns: 4 }, line, at: Date.now() - 10 * 60 * 1000 });
      const tooEarly = asks.settle({ slot });
      const late = asks.settle({ slot, now: Date.now() + 3 * 60 * 60 * 1000 });

      // ④ silence then a run → still a CATCH
      const a4 = asks.ask({ session, saw: { files: 6, commits: 2, turns: 2 }, line });
      asks.openedRun(a4.id, { source: "skill:what-it-should-have-opened" });
      const silentCatch = asks.rowsFor(slot).find((r) => r.id === a4.id);

      const tally = asks.tallyFor(slot);
      const onDisk = JSON.parse(fs.readFileSync(process.env.AUTOBOT_RUN_ASKS, "utf8"));

      return {
        // §3 — derived, with what it was derived from
        noLineWithoutAPopulation: emptyLine.line === null && emptyLine.population === 0,
        lineIsALowPercentileOfTheTail: line.line === 1 && line.population === 8,
        lineCarriesItsPercentile: line.percentile === 20,
        lineDeclaresItsQuantity: line.quantity === "files",
        percentileIsAParameter: wl.lineFor(slot, { percentile: 50 }).line === 3,
        // §6 — the row exists at the ask, carrying the facts and the derivation
        rowWrittenWhenAsked: !!rowAtAsk && rowAtAsk.answer === null && rowAtAsk.outcome === null,
        rowCarriesWhatItSaw: !!rowAtAsk && rowAtAsk.saw.files === 4 && rowAtAsk.saw.turns === 3,
        rowCarriesThePopulationAndPercentile: !!rowAtAsk && rowAtAsk.line.population === 8 && rowAtAsk.line.percentile === 20,
        // the follow-through is what scores
        theAnswerScoresNothingOnItsOwn: !!afterAnswer && afterAnswer.answer.text === "that was just an errand" && afterAnswer.outcome === null,
        answeredThenRanIsACatch: caught.outcome === "catch" && caught.followedWith === "assignment:it-was-not-an-errand",
        answeredAndNothingFollowedIsACleanNo: settledClean.length === 1 && settledClean[0].outcome === "clean-no",
        settledRowsAreNotRescored: caught.outcome === "catch",
        // silence is its own row
        notSilentWhileStillMidAnswer: tooEarly.length === 0,
        silenceIsItsOwnRow: late.length === 1 && late[0].outcome === "unanswered" && late[0].id === a3.id,
        silenceThenRunIsStillACatch: silentCatch.outcome === "catch",
        // the tally, and the record really on disk
        tallyCounts: tally.asked === 4 && tally.catches === 2 && tally.cleanNos === 1 && tally.unanswered === 1 && tally.openAsks === 0,
        itIsActuallyPersisted: Array.isArray(onDisk) && onDisk.length === 4,
        anotherAgentsRecordIsItsOwn: asks.tallyFor(`${slot}-nobody`).asked === 0,
      };
    } finally {
      if (wasAsks === undefined) delete process.env.AUTOBOT_RUN_ASKS;
      else process.env.AUTOBOT_RUN_ASKS = wasAsks;
    }
  },

  // THE BAND, THE THREE ZONES AND THE ASK — RFC-102 §§4-5, over the wire.
  //
  // §4's argument is what this defends: a threshold CENSORS ITS OWN SAMPLING, so what answers give is
  // a boundary with a fuzzy region around it rather than an average. The three zones follow from
  // that, and the band narrows as answers accumulate — which is the promise that the asking reduces
  // with nobody switching it off.
  //
  // THE ASK STORE IS PINNED to the same scratch the worklists are (AUTOBOT_RUN_ASKS), set here rather
  // than at module load because runAsks resolves it PER CALL — its own header explains why that
  // matters: a peer pinned the two scratch names this system has and still wrote four rows into the
  // real store, because this one is a third name nobody could have known to look for.
  async runAskBand() {
    const fs = require("fs");
    const asks = require("../../electron/agents/runAsks.cjs");
    const nudge = require("../../electron/agents/nudge.cjs");
    const wl = require("../../electron/agents/worklist.cjs");
    const was = process.env.AUTOBOT_RUN_ASKS;
    const tag = path.basename(mkdtempSync(path.join(tmpdir(), "spec-band-"))).replace(/[^a-z0-9]/gi, "").slice(-12);
    process.env.AUTOBOT_RUN_ASKS = path.join(tmpdir(), `spec-run-asks-${tag}.json`);
    try {
      const slot = `bandspec${tag}`.toLowerCase();
      const session = `session:${slot}:1`;
      const CFG = { on: true, idleMin: 20, cooldownMin: 30, giveUpAfter: 3, ctxCeilingPct: 65, sources: ["skill:", "assignment:"], keepHours: 12 };

      const noPopulation = asks.bandOf(slot);
      const askedWithNoBand = nudge.pickRunAsk({ slot, band: noPopulation, saw: { files: 7 }, quietMin: 99, settings: CFG });

      // a real population of closed runs carrying §2's cost: 1,2,3,4,5,10,20 → 20th pct = 2
      [1, 2, 3, 4, 5, 10, 20].forEach((files, i) => {
        const id = `${slot}-${i}`;
        wl.writeRun(id, session, [{ text: "a", state: "active" }], "skill:x");
        wl.writeRun(id, session, [{ text: "a", state: "done" }], "skill:x");
        const f = path.join(process.env.AUTOBOT_WORKLISTS_DIR, `run-${id}.json`);
        const j = JSON.parse(fs.readFileSync(f, "utf8"));
        j.cost = { at: 1, files, commits: 1, turns: 3, ms: 1000 };
        fs.writeFileSync(f, JSON.stringify(j, null, 2));
      });

      const band = asks.bandOf(slot);
      const pick = (files, extra = {}) => nudge.pickRunAsk({ slot, band, saw: { files, commits: 2, turns: 6 }, quietMin: 99, settings: CFG, ...extra });
      const below = pick(0, { saw: { files: 0, commits: 0, turns: 1 } });
      const inside = pick(3);
      const above = pick(9);

      // the bounds every other nudge obeys
      const inIdle = pick(3, { quietMin: 5 });
      const overCeiling = pick(3, { ctxPct: 90 });
      const inCooldown = pick(3, { now: 100000, lastAskAt: 100000 - 60000 });
      const pastCooldown = pick(3, { now: 100000, lastAskAt: 100000 - 40 * 60000 });

      // not asked twice — and a DECLARED-ABANDONED run must not suppress it (slice 4's 78%)
      const withLiveRun = pick(3, { runs: [{ source: "skill:live", session, done: 1, total: 3 }] });
      const withDeclared = pick(3, { runs: [{ source: "skill:dead", session, done: 1, total: 3, status: { text: "abandoned — blocked" }, attachments: [{ kind: "report", ref: "why" }] }] });

      // the narrowing, and that it counts ANSWERS rather than asks
      const halfBefore = asks.bandOf(slot).half;
      for (let i = 0; i < 20; i++) asks.ask({ session, slot, saw: { files: 3 }, line: { line: 2 }, id: `${slot}-silent-${i}` });
      const halfAfterSilence = asks.bandOf(slot).half;
      for (let i = 0; i < 5; i++) {
        const row = asks.ask({ session, slot, saw: { files: 3 }, line: { line: 2 }, id: `${slot}-answered-${i}` });
        asks.answer((row && row.id) || `${slot}-answered-${i}`, { text: "it was an errand" });
      }
      asks.settle({ slot, now: Date.now() + asks.SILENCE_AFTER_MS + 1000 });
      const narrowed = asks.bandOf(slot);

      return {
        // no population → no band → nothing asked, which is the safe direction
        noLineWithNoPopulation: noPopulation.line === null && noPopulation.low === null,
        nothingAskedWithNoBand: askedWithNoBand === null,
        // the line, off the bottom of a real population, with its provenance
        lineIsTheBottomPercentile: band.line === 2 && band.population === 7 && band.percentile === 20,
        bandOpensAroundIt: band.low === 1 && band.high === 4, // 1, not 0 — the silent zone can never be empty (d-the-silent-zone-can-never-be-empty)
        // the three zones
        belowIsSilent: below === null,
        insideAsks: inside && inside.kind === "ask" && /DID YOU FORGET/.test(inside.text),
        aboveNudgesWithoutAsking: above && above.kind === "nudge" && !/DID YOU FORGET/.test(above.text),
        // it shows what it saw, and the line arrives with what it came off
        namesWhatItSaw: /6 turns/.test(inside.text) && /3 files/.test(inside.text) && /2 commits/.test(inside.text),
        carriesTheLinesProvenance: /derived from 7 closed runs/.test(inside.text) && /20th/.test(inside.text),
        // the bounds already on a nudge
        obeysIdleWindow: inIdle === null,
        obeysContextCeiling: overCeiling === null,
        obeysCooldown: inCooldown === null && !!pastCooldown,
        // not asked twice
        notAskedWithALiveRun: withLiveRun === null,
        declaredAbandonedDoesNotSuppress: !!withDeclared,
        // the narrowing
        silenceDoesNotNarrowIt: halfAfterSilence === halfBefore,
        answersNarrowIt: narrowed.half === halfBefore - 1 && narrowed.settled >= 5,
      };
    } finally {
      if (was === undefined) delete process.env.AUTOBOT_RUN_ASKS;
      else process.env.AUTOBOT_RUN_ASKS = was;
    }
  },

  // RAISE, DROP, FLOOR — RFC-102 §7, over the wire, and the ANTI-SPIRAL is what it is really for.
  //
  // §7 names the failure: the agent never caught is asked less, so is caught less, so is asked even
  // less. The DROUGHT is the answer — a long quiet stretch is itself the trigger to look again, so
  // trust DECAYS rather than compounds. The raise and the floor are the two bounds around that.
  //
  // DRIVEN BY WRITING ROWS AND MOVING THE CLOCK, never by setting a number: §3 forbids a stored line,
  // so the whole mechanism is arithmetic over §6's record and the only way to exercise it is to make
  // the record say something. The clock is passed in for the same reason a timestamp is passed into
  // anything here — a mechanism whose input is TIME cannot be proven against the real one.
  async runAskFeedback() {
    const asks = require("../../electron/agents/runAsks.cjs");
    const wl = require("../../electron/agents/worklist.cjs");
    const was = process.env.AUTOBOT_RUN_ASKS;
    const tag = path.basename(mkdtempSync(path.join(tmpdir(), "spec-fb-"))).replace(/[^a-z0-9]/gi, "").slice(-12);
    process.env.AUTOBOT_RUN_ASKS = path.join(tmpdir(), `spec-ask-fb-${tag}.json`);
    try {
      const DAY = 24 * 60 * 60 * 1000;
      const T0 = 1700000000000;
      const slot = `fbspec${tag}`.toLowerCase();
      const ses = `session:${slot}:1`;
      const askAt = (at, id) => asks.ask({ session: ses, slot, saw: { files: 3 }, line: { line: 2 }, at, id });
      const cleanAt = (at, id) => { askAt(at, id); asks.answer(id, { text: "an errand", at }); asks.settle({ slot, now: at + asks.SILENCE_AFTER_MS + 1 }); };
      const catchAt = (at, id) => { askAt(at, id); asks.openedRun(id, { source: "skill:x", at }); };
      const base = wl.LINE_PERCENTILE;

      const fresh = asks.feedbackOf(slot, { now: T0 });

      // nine clean answers → three steps up
      for (let i = 0; i < 9; i++) cleanAt(T0 + i * 1000, `${slot}-c${i}`);
      const raised = asks.feedbackOf(slot, { now: T0 + 10000 });

      // ...and then four weeks of quiet claws it back past where it started
      const clawedBack = asks.feedbackOf(slot, { now: T0 + 28 * DAY });

      // a catch ends the streak
      catchAt(T0 + 28 * DAY, `${slot}-catch`);
      const afterCatch = asks.feedbackOf(slot, { now: T0 + 28 * DAY + 1000 });

      // silence neither raises nor breaks
      const silentSlot = `${slot}s`;
      const sAsk = (at, id) => asks.ask({ session: `session:${silentSlot}:1`, slot: silentSlot, saw: { files: 3 }, line: { line: 2 }, at, id });
      const sClean = (at, id) => { sAsk(at, id); asks.answer(id, { text: "errand", at }); asks.settle({ slot: silentSlot, now: at + asks.SILENCE_AFTER_MS + 1 }); };
      sClean(T0, `${silentSlot}-1`); sClean(T0 + 1000, `${silentSlot}-2`);
      sAsk(T0 + 2000, `${silentSlot}-q`);
      asks.settle({ slot: silentSlot, now: T0 + 2000 + asks.SILENCE_AFTER_MS + 1 });
      sClean(T0 + 3000, `${silentSlot}-3`);
      const silent = asks.feedbackOf(silentSlot, { now: T0 + 4000 });

      // the floor, and that it says so
      const floored = asks.feedbackOf(slot, { now: T0 + 28 * DAY + 365 * DAY });

      return {
        freshIsTheBase: fresh.percentile === base && fresh.raise === 0 && fresh.drop === 0,
        neverAskedIsNotADrought: fresh.droughtMs === 0,
        cleanAnswersRaiseIt: raised.raise === 15 && raised.percentile === base + 15,
        droughtLowersIt: clawedBack.drop === 20,
        theSpiralIsClosed: clawedBack.percentile < raised.percentile && clawedBack.percentile < base,
        aCatchEndsTheStreak: afterCatch.cleanStreak === 0 && afterCatch.raise === 0,
        silenceNeitherRaisesNorBreaks: silent.cleanStreak === 3,
        itStopsAtTheFloor: floored.percentile === asks.FLOOR_PCT,
        andSaysItWasFloored: floored.floored === true,
        storedNowhere: !JSON.stringify(asks.rowsFor(slot)).includes(`"percentile":${base + 15}`),
      };
    } finally {
      if (was === undefined) delete process.env.AUTOBOT_RUN_ASKS;
      else process.env.AUTOBOT_RUN_ASKS = was;
    }
  },

  // RFC-102 §8 — THE PROCEDURE MOVED UNDER YOU. The ask half's door.
  //
  // WHY A DOOR AND NOT THE SUITE NAMED IN A NOTE: work-manager's correction, 2026-12-28, measured
  // with `claimProved` rather than a detector of their own — a contractual claim owes a `::test` or
  // `:::run` IN ITS FOLD, and a `:::cmd` pays neither. Both §8 claims were marked met with
  // statement-only folds while their notes ran to thousands of characters about suites and red
  // proofs. The note reading as finished is exactly why no chip got written.
  //
  // THE WHOLE JOIN IN ONE CALL, against real files: the ledger's loads, the skill file's own moment,
  // and the pick that fires off them. Both of §8's facts are exercised — that a stale copy under a
  // LIVE run is told, and that absence is never a trigger.
  async skillReload() {
    const fs = require("fs");
    const ledger = require("../../electron/agents/ledger.cjs");
    const rc = require("../../electron/agents/runConfig.cjs");
    const nudge = require("../../electron/agents/nudge.cjs");
    const scratch = mkdtempSync(path.join(tmpdir(), "spec-reload-"));
    const tag = path.basename(scratch).replace(/[^a-z0-9]/gi, "").slice(-10).toLowerCase();
    const slot = `reload${tag}`;
    const wasDefs = process.env.AUTOBOT_AGENT_DEFS_DIR;
    const wasLedger = process.env.AUTOBOT_LEDGER_DIR;
    try {
      fs.mkdirSync(path.join(scratch, "agents"), { recursive: true });
      fs.mkdirSync(path.join(scratch, "logs"), { recursive: true });
      process.env.AUTOBOT_AGENT_DEFS_DIR = path.join(scratch, "agents");
      process.env.AUTOBOT_LEDGER_DIR = path.join(scratch, "logs");
      fs.writeFileSync(path.join(scratch, "agents", `${slot}.json`), JSON.stringify({ id: slot, cwd: scratch }));

      // REAL SKILL FILES, placed where the RESOLVER looks (`<cwd>/.claude/skills/<name>/SKILL.md`) —
      // not where an env var says. The first fixture for this used the env path, the check proved
      // nothing, and an explicit failure is what caught it.
      for (const [name, mt] of Object.entries({ moved: 9000, steady: 500 })) {
        fs.mkdirSync(path.join(scratch, ".claude", "skills", name), { recursive: true });
        const f = path.join(scratch, ".claude", "skills", name, "SKILL.md");
        fs.writeFileSync(f, "body");
        fs.utimesSync(f, new Date(mt), new Date(mt));
      }
      const day = new Date(1798400000000).toISOString().slice(0, 10);
      const rows = [
        { ts: 4000, agent: slot, kind: "skill", name: "moved", ok: true },
        { ts: 4500, agent: slot, kind: "skill", name: "moved", ok: true },
        { ts: 5000, agent: slot, kind: "skill", name: "steady", ok: true },
        { ts: 5000, agent: "another-agent", kind: "skill", name: "theirs", ok: true },
        { ts: 5000, agent: slot, kind: "tool", name: "Bash", ok: true },
      ];
      fs.writeFileSync(path.join(scratch, "logs", `calls-${day}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");

      const loads = ledger.skillLoads({ agent: slot });
      const read = rc.loadedSkills(slot, { now: 20000 });
      const moved = read.find((r) => r.name === "moved") || {};
      const steady = read.find((r) => r.name === "steady") || {};
      const stale = rc.staleSkills(slot, { now: 20000 });

      const CFG = { on: true, idleMin: 20, cooldownMin: 30, giveUpAfter: 3, ctxCeilingPct: 65, sources: ["skill:", "assignment:"], keepHours: 12 };
      const SES = `session:${slot}:1`;
      const live = (source) => ({ source, session: SES, done: 1, total: 3 });
      const ask = (runs, extra = {}) => nudge.pickSkillReload({ runs, session: SES, stale, quietMin: 99, settings: CFG, ...extra });

      const told = ask([live("skill:moved")]);
      const notForAssignment = ask([live("assignment:moved")]);
      const notForSteady = ask([live("skill:steady")]);
      const notForNoRun = ask([]);
      const notForAbandoned = ask([{ source: "skill:moved", session: SES, done: 1, total: 3, status: { text: "abandoned — blocked" }, attachments: [{ kind: "report", ref: "w" }] }]);
      // A FOREIGN LIVE RUN — the case that actually broke in production, and the one shape the four
      // absences above cannot see. `noRunNoTelling` hands in an EMPTY runs array, which is
      // absence-of-population; the caller hands in `worklist.all()`, which is EVERY run on the box,
      // so the live failure was WRONG population rather than none. Measured against this door's own
      // claim on 2026-12-28: a nudge reached autobot twice naming a live `skill:gap-processing` run
      // that belonged to session:buAPI walking G-169 in their own repo. The node suite covers it
      // (tests/skill-reload.js §1.5) and the door did not, so the claim's own contract proof could
      // not see its own counter-example. The second half is the subtle one: a foreign run must not
      // SUPPRESS a real telling either, which is why the pair is asserted together.
      const notForForeignRun = ask([{ source: "skill:moved", session: "session:otherslot:1", done: 1, total: 3 }]);
      const foreignDoesNotSuppress = ask([{ source: "skill:moved", session: "session:otherslot:1", done: 1, total: 3 }, live("skill:moved")]);
      const notInCooldown = ask([live("skill:moved")], { now: 100000, lastToldAt: 100000 - 60000 });
      const notOverCeiling = ask([live("skill:moved")], { ctxPct: 90 });

      return {
        // THE FIXTURE PROVED ITSELF FIRST. Without this, the four "absence is not a trigger" checks
        // below all pass on an EMPTY staleness list — which is exactly what happened on this door's
        // first press, when the ledger's root was still resolved at module load and the pin arrived
        // too late. An absence check over nothing is the vacuous pass wearing a guard's clothes.
        theFixtureProducedAStaleRow: stale.length > 0,
        theFixtureProducedLoads: Object.keys(loads).length > 0,
        // the ledger is the instrument, and it is this agent's SKILL rows alone
        ledgerNamesOnlyThisAgentsSkills: JSON.stringify(Object.keys(loads).sort()) === JSON.stringify(["moved", "steady"]),
        ledgerTakesTheLatestLoad: !!loads.moved && loads.moved.at === 4500 && loads.moved.calls === 2,
        // the join against the real file
        theMovedFileReadsBehind: moved.stale === true && moved.behindMs === 4500,
        theSteadyFileDoesNot: steady.stale === false,
        staleIsTheSharpCaseAlone: stale.length === 1 && stale[0].name === "moved",
        // the ask
        aLiveRunOnAStaleSkillIsTold: !!told && told.skill === "moved",
        andTheTextNamesTheDistanceAndTheFile: !!told && /AFTER your copy was loaded/.test(told.text) && /SKILL\.md/.test(told.text),
        andItSaysItDoesNotGate: !!told && /Nothing is blocked and nothing is gated/.test(told.text),
        // absence is NOT a trigger, four ways
        anAssignmentIsNotAProcedure: notForAssignment === null,
        aFreshCopyIsNotTold: notForSteady === null,
        noRunNoTelling: notForNoRun === null,
        // wrong population, not absent population — see the comment above
        aForeignRunIsNotMine: notForForeignRun === null,
        andAForeignRunDoesNotSuppressARealOne: !!foreignDoesNotSuppress && foreignDoesNotSuppress.skill === "moved",
        anAbandonedRunIsNotFollowing: notForAbandoned === null,
        // the bounds every other nudge obeys
        obeysCooldown: notInCooldown === null,
        obeysContextCeiling: notOverCeiling === null,
      };
    } finally {
      if (wasDefs === undefined) delete process.env.AUTOBOT_AGENT_DEFS_DIR; else process.env.AUTOBOT_AGENT_DEFS_DIR = wasDefs;
      if (wasLedger === undefined) delete process.env.AUTOBOT_LEDGER_DIR; else process.env.AUTOBOT_LEDGER_DIR = wasLedger;
    }
  },

  // One PROVENANCE target, checked on its own — the `from=` half of a concept's sources (G-105).
  // Separate from corpusCheckAddress because they answer about different vocabularies: an address
  // names a corpus chapter, a provenance ref names a REGISTERED DOCUMENT. Transcription: the
  // checker's own finding or `clean: true`.
  async corpusCheckProvenance({ ref = "" } = {}) {
    const bad = pointers.checkProvenance(String(ref));
    return bad ? { clean: false, ...bad } : { clean: true, kind: null, detail: null };
  },

  // Record one dial. `by` and `session` are arguments HERE because this door has no session behind
  // it — in the live path both are closed over from session identity at `context.cjs`'s `scopes` and
  // the model cannot send either. A spec needs to be able to say which conversation it is pretending
  // to be, which is the one thing the production path deliberately refuses the caller.
  async conceptsLogDial({ id, scope, how, by, session, contextTokens, at } = {}) {
    // `at` IS FORWARDED (RFC-101). The module's writer has always taken it; this wrapper dropped it,
    // so a spec could only ever stamp a reach at NOW — and a sweep measured against a window of days
    // needs a ledger that reaches back further than the question, which is unreachable from now.
    return concepts.logDial({ id, scope, how, by, session, contextTokens, at });
  },

  // (transcription) G-121 — THE DIAL AS LIFE MAKES ONE. Presses the PRODUCTION `concepts` tool
  // handler with a session CLOSED OVER in its identity, exactly the way `sessions.cjs` closes one
  // over at `serverFor` — so the session arrives the way it arrives in life and neither the model nor
  // this door's caller can reach past it into the dial.
  //
  // WHY NOT `conceptsLogDial` PLUS A READ. Because both halves of that are a facilitator calling an
  // in-process module directly, which proves the field CAN BE WRITTEN and says nothing about whether
  // it ARRIVES — and arriving is the whole claim. A peer's blind pass named this exact trap: the
  // nearest existing door proves something smaller than the claim, and a stronger-looking kind bought
  // that way is the reaching-down the law warns about. Nothing here is a judgment: it counts the
  // dials the handler made and names the sessions and slots on them.
  //
  // A FRESH IDENTITY rather than the gate's. `spec-gate` and `spec-held` carry no session, and since
  // the field is spread conditionally a dial through them records it ABSENT — a red that is ambiguous
  // between "never plumbed" and "this facilitator passed nothing", which is the one thing a
  // facilitator may not introduce. This door's identity is its own and says what it carries.
  async conceptsDialThroughHandler({ id = "run", scope = "system", session = null, slot = "spec-dial", contextTokens } = {}) {
    // `contextTokens` arrives as a NUMBER here and is handed to the identity as a FUNCTION, which is
    // the shape the production path uses (G-122): the reading changes every assistant message, so the
    // identity closes over a getter. A spec needs to be able to say what the reading IS; the
    // production caller needs it to be live. Wrapping here is what keeps both true at once.
    const tools = ctx.toolsFor({
      slot,
      projectCode: null,
      ...(session ? { session } : {}),
      ...(contextTokens === undefined ? {} : { contextTokens: () => contextTokens }),
    });
    const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "concepts");
    const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    if (typeof h !== "function") return { ok: false, why: "no callable handler on the concepts tool" };
    const before = concepts.dials({ id, scope }).length;
    let said = "";
    try {
      const out = await h({ id, scope }, {});
      said = (out.content || []).map((c) => c.text).join("\n");
    } catch (e) {
      return { ok: false, threw: String((e && e.message) || e).slice(0, 200) };
    }
    const made = concepts.dials({ id, scope }).slice(before);
    return {
      ok: true,
      // the handler ANSWERED — a dial recorded for a lookup that returned nothing would be a dial
      // about a concept nobody reached, and the count below would mean something else entirely
      answeredChars: said.length,
      dialsMade: made.length,
      sessions: Array.from(new Set(made.map((r) => r.session || "unknown"))).sort(),
      whos: Array.from(new Set(made.map((r) => r.by || "null"))).sort(),
      positions: made.filter((r) => "contextTokens" in r).map((r) => r.contextTokens),
      keys: Array.from(new Set(made.flatMap((r) => Object.keys(r)))).sort(),
    };
  },

  // (world) TWO AGENTS DIALLING AT THE SAME MOMENT — said as AGENTS, because this door varies `by`
  // and `by` is a slot. It read "two sessions" until G-121, which is that gap's own conflation
  // sitting in a test's own words: a title asserting something its body does not check. A spec's steps are sequential, so the one
  // thing it cannot express by itself is simultaneity — this fires two real processes, each writing
  // its own dials through the real logDial, and returns only how many it ASKED FOR. Whether they all
  // survived is the spec's assertion against conceptsDials, never this door's answer.
  async conceptsDialStorm({ each = 200, who = ["agent-one", "agent-two"] } = {}) {
    const { execFile } = require("child_process");
    const mod = require("path").resolve("electron/agents/concepts.cjs");
    const script = `
      const c = require(${JSON.stringify("MODPATH")});
      const by = process.argv[process.argv.length - 1];
      for (let i = 0; i < ${each}; i++) {
        const r = c.logDial({ id: "run", scope: "system", how: "lookup", by });
        if (!r.ok) { console.error(r.why); process.exit(1); }
      }
    `.replace("MODPATH", mod);
    await Promise.all(
      who.map(
        (by) =>
          new Promise((res, rej) =>
            execFile(process.execPath, ["-e", script, by], { env: { ...process.env, AUTOBOT_CONTEXT_DIR: CONCEPT_SCRATCH } }, (err) =>
              err ? rej(err) : res(),
            ),
          ),
      ),
    );
    return { sessions: who.length, each, asked: who.length * each };
  },

  // (measuring read) The dial log, as it was written.
  async conceptsDials({ id, scope, since } = {}) {
    const rows = concepts.dials({ id, scope, since });
    const byWho = {};
    for (const r of rows) byWho[r.by || "null"] = (byWho[r.by || "null"] || 0) + 1;
    // G-121 — THE SAME TALLY BY CONVERSATION, which is the reading the record could not support.
    // `unknown` is its own bucket and never folded into a slot: a line written before the field
    // existed is honestly an unknown session, and a reader that cannot tell that from an attributed
    // one is back where the gap started. Counted, never judged — whether the split is right is the
    // spec's assertion.
    const bySession = {};
    for (const r of rows) bySession[r.session || "unknown"] = (bySession[r.session || "unknown"] || 0) + 1;
    // G-122 — WHERE IN THE CONVERSATION. Read with `in` and never with truthiness: a dial at
    // contextTokens 0 is a real position at the very start of a conversation, and `r.contextTokens ||
    // "unknown"` would file it under unknown — an absence passing for a value, which is the one thing
    // the conditional spread exists to prevent at the other end of the same field.
    const positioned = rows.filter((r) => "contextTokens" in r);
    return {
      count: rows.length,
      positioned: positioned.length,
      unpositioned: rows.length - positioned.length,
      // the readings themselves, in the order they were written, so a spec can assert the DELTA
      // between two dials rather than only that a number is present
      positions: positioned.map((r) => r.contextTokens),
      byWho,
      bySession,
      // AND THESE TWO READ `session` BY TRUTHINESS WHILE `positioned` ABOVE READS BY `in` — the
      // asymmetry is deliberate, so do not unify them. A position of 0 is a real reading, which is
      // why that one must use `in`; a session has no meaningful falsy value, and `logDial` spreads
      // it only when truthy, so truthiness is the STRICTER predicate here — it reads a hypothetical
      // `session: null` as unattributed where `in` would count it attributed and name the agent's
      // rows after a conversation that does not exist.
      attributed: rows.filter((r) => r.session).length,
      unattributed: rows.filter((r) => !r.session).length,
      // the field names each line actually carries, so a spec can see an absent key as ABSENT
      // rather than as a null that reads like a value
      keys: Array.from(new Set(rows.flatMap((r) => Object.keys(r)))).sort(),
      hows: Array.from(new Set(rows.map((r) => r.how))).sort(),
      rows: rows.slice(0, 20),
    };
  },

  // The converging reading — the pairs and their scores.
  async conceptsConverging({ scope, scopes, min } = {}) {
    return concepts.converging({ scope, scopes, ...(min === undefined ? {} : { min }) });
  },

  // THE G-112 DRILL, in one door because the STATE is what is hard to reach and the state is three
  // writes deep: index a stanza'd corpus so its chunk hashes land, then remove its concept rows while
  // leaving every chunk row intact — which is exactly the shape a pass that cut without registering
  // left behind — and index again. Composition of existing doors plus one surgical registry write;
  // every number reported is read back from the real store, and the door rules on none of them.
  async corpusStrandDrill({ sources = {} } = {}) {
    await this.corpusReset();
    await this.conceptsReset();
    await this.corpusWrite({ sources });
    await this.corpusDeclare({});
    const first = await docsMod.index(FIXTURE_CORPUS);
    const after = concepts.read();
    const homes = [...new Set(after.map((c) => c.home).filter(Boolean))];

    // STRAND IT: concept rows out, chunk rows and their file hashes untouched.
    concepts.write(after.filter((c) => !homes.includes(c.home)));
    const stranded = concepts.read().length;

    const second = await docsMod.index(FIXTURE_CORPUS);
    const recovered = concepts.read();
    return {
      firstPass: { files: first.files, concepts: first.concepts, chunks: first.indexed },
      registeredFirst: after.length,
      homes,
      strandedTo: stranded,
      secondPass: { files: second.files, changedFiles: second.changedFiles, concepts: second.concepts, conceptsHeld: second.conceptsHeld || [] },
      recovered: recovered.length,
      recoveredIds: recovered.map((c) => `${c.scope}:${c.id}`).sort(),
    };
  },

  // (measuring read) The same corpus indexed a THIRD time with nothing stranded — so a reader can tell
  // "nothing was owed" from "something was owed and skipped", which is the half that made G-112
  // invisible: both printed `concepts: 0`.
  async corpusHeldReport({ corpus = FIXTURE_CORPUS } = {}) {
    const r = await docsMod.index(corpus);
    return { files: r.files, concepts: r.concepts, conceptsHeld: r.conceptsHeld || [], skipped: r.skipped };
  },

  // (measuring read) WHAT THE STANZA READER STORES AS PROSE. Reads one real ontology document and
  // reports, per concept, whether its stored body or why still carries a child directive's own source
  // — and the parsed edge count beside it, so a spec can assert the residue left WITHOUT the facts
  // leaving with it. It counts and reports; the spec decides whether zero is the right answer.
  async conceptsStanzaProse({ path: abs } = {}) {
    if (!existsSync(abs)) return { file: abs, present: false };
    const stanza = await concepts.stanzaOf(require("fs").readFileSync(abs, "utf8"), { home: "prose-probe" });
    const DIRECTIVE = /::[A-Za-z][\w-]*\{/;
    const rows = stanza.concepts.map((c) => ({
      id: c.id,
      relations: (c.relations || []).length + (c.uses || []).length,
      residueInBody: DIRECTIVE.test(String(c.body || "")),
      residueInWhy: DIRECTIVE.test(String(c.why || "")),
    }));
    return {
      file: abs,
      present: true,
      scope: stanza.scope,
      concepts: rows.length,
      withRelations: rows.filter((r) => r.relations > 0).length,
      edgesParsed: rows.reduce((n, r) => n + r.relations, 0),
      withResidue: rows.filter((r) => r.residueInBody || r.residueInWhy).length,
      residueIds: rows.filter((r) => r.residueInBody || r.residueInWhy).map((r) => r.id),
    };
  },

  // ── the held set (RFC-095) ──────────────────────────────────────────────────────────────────
  //
  // Same discipline as every door above: these call the real concepts.cjs, the real loopContext.cjs
  // and the real worklist writer against the scratch stores pinned at the top of this file. The
  // worklist pin is what makes the run half of this reachable at all — without it a spec that opened
  // a run would write his real worklists.
  //
  // THE AGENT'S OWN PLACE. A hold is stored under the asker's place and the composer renders by the
  // same key, so the doors resolve one identity and use it everywhere: a mismatch would show an empty
  // block beside a full set and read as a composition bug.
  async heldIdentity() {
    return { place: HELD_PLACE, session: HELD_SESSION };
  },

  // (world) Register concepts by their REAL bodies and open the runs a hold will ride. Takes bodies
  // in rather than inventing them, because every number in RFC-095's budget was set against the
  // lengths of real ones.
  async heldWorld({ concepts: recs = [], runs: sources = [] } = {}) {
    const reset = await this.conceptsReset();
    if (reset && reset.refused) return reset;
    const noHolds = mustBeScratch("heldWorld (the holds file)", concepts.HOLDS());
    if (noHolds) return noHolds;
    try { require("fs").rmSync(concepts.HOLDS()); } catch {}
    // AND THE RUNS THIS PLACE ALREADY HAS OPEN. A world step BUILDS a world rather than adding to
    // one: without this, each entry's runs survived into the next and the "nothing open" case met
    // seven open runs left by its neighbours — which is a fixture that cannot express its own
    // precondition. Measured on the first run of these specs.
    const wl = require("../../electron/agents/worklist.cjs");
    for (const r of wl.openRunsFor(HELD_SESSION) || []) {
      const rid = String(r.owner || "").slice(4);
      let gone = false;
      try { gone = wl.deleteRun(rid) === true; } catch { gone = false; }
      // AN UNSOURCED RUN CANNOT BE DELETED, AND THAT REFUSAL IS CORRECT — `deleteRun` reads a record
      // with no source as THE PLAN and refuses, which is what stops a session's own list being swept.
      // So a world step closed every sourced run and silently left any unsourced one standing, and the
      // next entry's "how many are still open" read one too many. Found by a spec that needed an
      // unsourced run as its precondition; the leak was invisible until something built one.
      //
      // CLOSED RATHER THAN DELETED, through the real mechanism: a run whose every item is done is
      // closed, and `openRunsFor` stops returning it. No new door, and nothing here could reach a
      // session's genuine plan — this writer is pinned to the scratch worklists dir at module load.
      if (!gone && rid) {
        try { wl.writeRun(rid, HELD_SESSION, [{ text: "the step in hand", state: "done" }], String(r.source || "")); } catch {}
      }
    }
    for (const r of recs) await concepts.save(r);
    const opened = [];
    for (const source of sources) {
      const id = wl.newRunId();
      wl.writeRun(id, HELD_SESSION, [{ text: "the step in hand", state: "active" }], source);
      opened.push({ id, source });
    }
    return { registered: concepts.read().length, opened, place: HELD_PLACE, held: concepts.heldSets({ by: HELD_PLACE }).total };
  },

  // (world) THE LIVE ONTOLOGY'S OWN BODIES, copied into the scratch registry, plus the runs a hold
  // will ride. Same reason `heldWorld` takes bodies in rather than inventing them: every budget number
  // in RFC-095 and every tier boundary in RFC-100 was set against REAL system concepts, so a fixture
  // that wrote its own bodies would be measuring a world nobody tuned against. This builds and clears
  // a world and it is never the probe — no assertion about the claim reads this answer.
  //
  // A MISSING PRECONDITION COMES BACK AS A FIELD, never a throw: a red that says `why` is readable,
  // and a throw here would surface as every later field undefined, which reads as the composer broken.
  async heldWorldSeed({ scope = "system", take = 6, runs: sources = [] } = {}) {
    const file = path.join(process.env.HOME || "", ".autobot", "context", "concepts.json");
    let live = [];
    try { live = (JSON.parse(readFileSync(file, "utf8")).concepts || []).filter((c) => String(c.scope) === scope); } catch { live = []; }
    const recs = live.slice(0, take).map((c) => ({ id: c.id, scope: c.scope, label: c.label, body: c.body, why: c.why, docs: c.docs }));
    const built = await this.heldWorld({ concepts: recs, runs: sources });
    if (built && built.refused) return built;
    const lens = recs.map((c) => String(c.body || "").replace(/\s+/g, " ").trim().length);
    return {
      ...built,
      source: file,
      available: live.length,
      addresses: recs.map((c) => concepts.addressOf({ id: c.id, scope: c.scope })),
      minBody: lens.length ? Math.min(...lens) : 0,
      maxBody: lens.length ? Math.max(...lens) : 0,
      why: live.length >= take ? "" : `only ${live.length} concepts at ${scope} in the live registry, ${take} asked for`,
    };
  },

  // The verb an agent actually meets — hold, drop, held — through the real tool handler.
  async heldVerb(args = {}) {
    const tools = ctx.toolsFor({ slot: "spec-held", projectCode: HELD_PLACE });
    const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "concepts");
    const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    if (typeof h !== "function") return { error: "no callable concepts handler" };
    try {
      const out = await h(args, {});
      return { text: (out.content || []).map((c) => c.text).join("\n"), isError: !!out.isError };
    } catch (e) {
      return { text: "", isError: true, threw: String((e && e.message) || e) };
    }
  },

  // (measuring read) THE COMPOSED BLOCK, plus counts read off it. It renders and reports; whether the
  // block is the right block is the spec's assertion.
  async heldBlock({ runs: sources, loopNote, budget } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const open = (wl.openRunsFor(HELD_SESSION) || []).filter((r) => (sources ? sources.includes(r.source) : true));
    // `budget` IS THE MOMENT'S, AND ITS ABSENCE MEANS NO CAP (RFC-099 §5). The door takes it because
    // the overflow is no longer triggered by a constant this module could read — it is triggered by
    // what the CALLER can carry, so a spec about the overflow has to be able to be that caller.
    const concepted = loopContext.conceptNotes(open, { by: HELD_PLACE, ...(budget === undefined ? {} : { budget }) });
    // WITH A HAND-WRITTEN SECTION BESIDE IT when one is given — composed by the same two functions
    // `current()` composes, in the same order, so a spec can read whether the new block DISPLACED the
    // written one rather than standing beside it.
    const written = loopNote ? loopContext.skillNotes(open, () => ({ loopNote })) : "";
    const composed = [written, concepted].filter(Boolean).join("\n");
    const block = concepted;
    const lines = block.split("\n");
    const entries = lines.filter((l) => l.startsWith("- concept:"));
    const overflow = lines.find((l) => /and \d+ more standing/.test(l)) || "";
    const addressesIn = (t) => [...String(t).matchAll(/concept:[a-z]+(?::[^\s)]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
    return {
      block,
      composed,
      writtenFirst: !!(written && composed.indexOf(written) === 0),
      carriesWrittenText: !!(loopNote && composed.includes(loopNote)),
      carriesWrittenHeading: /<loop-context type="skill" source="/.test(composed),
      carriesConceptBlock: /<loop-context type="concepts"/.test(composed),
      chars: block.length,
      blocks: (block.match(/<loop-context type="concepts"/g) || []).length,
      openRuns: open.map((r) => r.source),
      entries: entries.length,
      entryAddresses: entries.flatMap((l) => addressesIn(l)),
      longestEntry: entries.reduce((n, l) => Math.max(n, l.length), 0),
      clippedEntries: entries.filter((l) => l.includes("…")).length,
      overflow,
      overflowNames: addressesIn(overflow),
      overflowSaysBudget: /did not fit this moment's \d+-character budget/.test(overflow),
      budget: budget === undefined ? null : budget,
      overflowSaysGone: /gone from the store/.test(overflow),
      markedGone: entries.filter((l) => /NO LONGER IN THE STORE/.test(l)).length,
    };
  },

  // (measuring read) The held set as state — per run, with ages.
  async heldState({ run } = {}) {
    const sets = concepts.heldSets({ by: HELD_PLACE, ...(run === undefined ? {} : { run }) });
    return {
      total: sets.total,
      runs: (sets.runs || []).map((r) => ({
        run: r.run,
        count: r.count,
        addresses: r.concepts.map((c) => c.address),
        allHaveAges: r.concepts.every((c) => Number.isFinite(c.heldMs) && c.heldMs >= 0),
      })),
    };
  },

  // Close a run through the real writer — every item done, which is the one place a run closes.
  async heldCloseRun({ run } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const hit = (wl.openRunsFor(HELD_SESSION) || []).find((r) => r.source === run);
    if (!hit) return { ok: false, why: `no open run with source ${JSON.stringify(run)}`, open: (wl.openRunsFor(HELD_SESSION) || []).map((r) => r.source) };
    wl.writeRun(hit.owner.slice(4), HELD_SESSION, (hit.items || []).map((i) => ({ ...i, state: "done" })), run);
    const after = concepts.heldSets({ by: HELD_PLACE });
    return {
      closed: run,
      stillOpen: (wl.openRunsFor(HELD_SESSION) || []).map((r) => r.source),
      heldAfter: after.total,
      runsAfter: (after.runs || []).map((r) => `${r.run}=${r.count}`),
    };
  },

  // (measuring read) Touch history for one concept, so a spec can see HELD become TOUCHED.
  async heldTouches({ id, scope } = {}) {
    const rows = concepts.dials({ id, scope });
    return { total: rows.length, hows: rows.map((r) => r.how), heldTouches: rows.filter((r) => r.how === "held").length };
  },

  // (world) Edit a concept that is already held — the tracks-the-store case.
  async heldEdit(record = {}) {
    return await concepts.save(record || {});
  },

  // (world) Remove a concept from the registry while it is held, leaving the hold in place.
  async heldRemoveConcept({ id, scope } = {}) {
    const rows = concepts.read();
    const keep = rows.filter((r) => !(r.id === id && r.scope === scope));
    concepts.write(keep);
    return { removed: rows.length - keep.length, remaining: keep.length, stillHeld: concepts.heldSets({ by: HELD_PLACE }).total };
  },


  // ── COLLECTION AT A RUN'S BIRTH (RFC-099 §4) ─────────────────────────────────────────────────
  //
  // Same discipline as the held doors above and the same scratch stores: these call the real
  // `collectFor`, the real `attach`, the real worklist tool handlers and the real documents registry,
  // and hand back what they saw. The documents are REAL FILES with REAL STANZAS, registered and read
  // the way the indexer reads them — `stanzaOf` then `replaceFrom`, the same two calls `docs.cjs`
  // makes — because the one thing a spec about collection must not do is invent its own concepts.

  // (world) Write documents, register them, and register the concepts their own markup declares.
  //
  // THE PATHS ARE ABSOLUTE ON PURPOSE. `absPathOf` returns a row's path unchanged when it is
  // absolute and joins the project root otherwise, so an absolute path needs no projects.json pin —
  // and the `home` the concepts are stored under is that same string on both sides, which is the
  // join collection depends on.
  async collectWorld({ documents = [], runs: sources = [], brief = "" } = {}) {
    const reset = await this.conceptsReset();
    if (reset && reset.refused) return reset;
    const noHolds = mustBeScratch("collectWorld (the holds file)", concepts.HOLDS());
    if (noHolds) return noHolds;
    try { rmSync(concepts.HOLDS()); } catch {}
    const reg = require("../../electron/markdown/registry.cjs");
    const wl = require("../../electron/agents/worklist.cjs");
    for (const r of wl.openRunsFor(HELD_SESSION) || []) {
      const rid = String(r.owner || "").slice(4);
      let gone = false;
      try { gone = wl.deleteRun(rid) === true; } catch { gone = false; }
      // AN UNSOURCED RUN CANNOT BE DELETED, AND THAT REFUSAL IS CORRECT — `deleteRun` reads a record
      // with no source as THE PLAN and refuses, which is what stops a session's own list being swept.
      // So a world step closed every sourced run and silently left any unsourced one standing, and the
      // next entry's "how many are still open" read one too many. Found by a spec that needed an
      // unsourced run as its precondition; the leak was invisible until something built one.
      //
      // CLOSED RATHER THAN DELETED, through the real mechanism: a run whose every item is done is
      // closed, and `openRunsFor` stops returning it. No new door, and nothing here could reach a
      // session's genuine plan — this writer is pinned to the scratch worklists dir at module load.
      if (!gone && rid) {
        try { wl.writeRun(rid, HELD_SESSION, [{ text: "the step in hand", state: "done" }], String(r.source || "")); } catch {}
      }
    }
    const dir = mkdtempSync(path.join(tmpdir(), "spec-docs-"));
    const registered = [];
    for (const d of documents) {
      const abs = path.join(dir, String(d.file || `${d.id}.md`));
      writeFileSync(abs, String(d.text || ""));
      const up = reg.upsert({ id: d.id, kind: d.kind || "rfc", path: abs });
      // THE STANZA IS READ FROM THE FILE, NOT HANDED IN — so a document whose concepts sit at the
      // TOP and one whose concepts sit at the FOOT go through exactly the same two calls, and the
      // position claim is answered by the reader rather than by the fixture.
      const stanza = await concepts.stanzaOf(String(d.text || ""), { home: abs });
      // `indexed: false` REGISTERS THE DOCUMENT AND NOT ITS CONCEPTS — the real state of every
      // document whose corpus has not been indexed since its stanza was written, which is 12 of the
      // 14 skills carrying one as this lands. A collection there is honestly empty and must say so
      // rather than reading as a document with no concepts.
      const wrote = stanza.scope && d.indexed !== false ? await concepts.replaceFrom(abs, stanza.concepts) : null;
      registered.push({
        id: d.id,
        abs,
        registered: !!(up && up.ok),
        declaredScope: stanza.scope,
        stanzaLine: (stanza.concepts[0] || {}).line || null,
        concepts: (wrote && wrote.wrote ? wrote.wrote : []).length,
      });
    }
    const opened = [];
    for (const source of sources) {
      const id = wl.newRunId();
      wl.writeRun(id, HELD_SESSION, [{ text: "the step in hand", state: "active" }], source, brief ? { brief } : {});
      opened.push({ id, source });
    }
    return { documents: registered, opened, inStore: concepts.read().length, standing: concepts.heldSets({ by: HELD_PLACE }).total };
  },

  // Attach a document to an open run THROUGH THE REAL WORKLIST TOOL — the door an agent presses, so
  // the reply text is the thing under test and not a function's return value.
  async collectAttach({ run, kind = "rfc", ref = "", project = "", off = false } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const hit = (wl.openRunsFor(HELD_SESSION) || []).find((r) => r.source === run);
    if (!hit) return { error: `no open run with source ${JSON.stringify(run)}`, open: (wl.openRunsFor(HELD_SESSION) || []).map((r) => r.source) };
    const tools = wl.toolsFor(
      () => {},
      () => [],
      null,
      () => "",
      () => ({ id: hit.owner.slice(4), source: hit.source, items: hit.items }),
      null,
      null,
      { slot: HELD_PLACE },
      () => HELD_SESSION
    );
    const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "attach");
    const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    if (typeof h !== "function") return { error: "no callable attach handler" };
    const out = await h({ kind, ref, project, remove: off }, {});
    const text = (out.content || []).map((c) => c.text).join("\n");
    return {
      text,
      saysAttached: /^attached /.test(text),
      // THESE TWO WENT STALE WHEN SLICE 2 REWROTE THE BLOCK, and a stale phrase-flag is worse than no
      // flag: it reads `false` forever beside a block that plainly says the thing, so a spec asserting
      // it would be asserting the wording of a sentence nobody writes any more. Re-aimed at the phrases
      // the composer actually emits, and a spec should lean on the TEXT for anything load-bearing —
      // a boolean cannot say which sentence it was looking for.
      saysStanding: /You have just stood this run on/.test(text),
      saysPrune: /DROP the ones it does not need/.test(text),
      saysUnindexed: /needs indexing before the run can stand on it/.test(text),
      standing: concepts.heldSets({ by: HELD_PLACE, run }),
    };
  },

  // (measuring read) `collectFor` directly — the collection's own report, which is where the facts a
  // reply summarises live: what resolved, what did not, what carries no document at all.
  async collectRead({ run, attachments = [] } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const hit = (wl.openRunsFor(HELD_SESSION) || []).find((r) => r.source === run);
    const r = await concepts.collectFor({
      run,
      // OFF THE RUN'S OWN ROW. `read(owner)` answers items and source only — the attachments ride
      // the rows `all()` builds, which is what `openRunsFor` hands back — so reading them from the
      // wrong shape made a re-collection resolve nothing while reporting `ok`.
      attachments: attachments.length ? attachments : wl.attachmentsOf(hit || {}),
      agent: HELD_PLACE,
      by: HELD_PLACE,
      session: HELD_SESSION,
    });
    if (!r.ok) return { ok: false, refused: !!r.refused, why: String(r.why || "") };
    return {
      ok: true,
      collected: r.collected.length,
      addresses: r.collected.map((c) => c.address),
      vias: r.collected.map((c) => c.via),
      already: r.already.length,
      // WHAT THE WRITE DID NOT KEEP. Empty on every healthy pass, and the one field that tells a
      // reply claiming "you are now standing on N" apart from a set that is actually standing.
      notStanding: r.notStanding || [],
      resolved: (r.from || []).map((f) => `${f.via}=${f.found}`),
      unresolved: (r.unresolved || []).map((u) => u.via),
      unresolvedWhy: (r.unresolved || []).map((u) => u.why).join(" | "),
      carriesNoDocument: r.carriesNoDocument || [],
      declaredNotRegistered: (r.declaredNotRegistered || []).map((d) => d.via),
      // WHICH OF THE FIVE READINGS EACH EMPTY NAME WAS (G-139). `declaredNotRegistered` above is one
      // of them and means "go index something"; the other four do not, and before this they arrived
      // as that one sentence or as no sentence at all.
      empty: (r.empty || []).map((e) => `${e.via}=${e.reading}`),
      emptyWhy: (r.empty || []).map((e) => e.why).join(" | "),
      unresolvedReferences: (r.unresolvedReferences || []).map((u) => `${u.ref}@${u.line}`),
      // THE CONTROL FOR "A REFERENCE NEVER BECOMES A RECORD" — transcription, not judgment: the
      // store's own row count, so a spec can assert collecting by reference minted nothing. Without
      // it the fix is one commit away from satisfying the join by creating the concept.
      inStore: concepts.read().length,
      honouredDrops: r.honouredDrops || 0,
    };
  },

  // (measuring read) WHAT COMES BACK WITH THE LIST — the `get` door's own text, which is the only
  // place claim three can be answered: the question is not whether the set is stored, it is whether
  // an agent reading its worklist after a compaction is handed it.
  async collectGet({ plan = [] } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const tools = wl.toolsFor(
      () => {},
      () => plan,
      null,
      () => "",
      null,
      null,
      null,
      { slot: HELD_PLACE },
      () => HELD_SESSION
    );
    const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "get");
    const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    if (typeof h !== "function") return { error: "no callable get handler" };
    const out = await h({}, {});
    const text = (out.content || []).map((c) => c.text).join("\n");
    const head = (/relevant concepts \((\d+) — (\d+) collected, (\d+) taken up\)/.exec(text) || []).slice(1);
    return {
      text,
      carriesRelevant: /relevant concepts \(/.test(text),
      count: head.length ? Number(head[0]) : 0,
      collected: head.length ? Number(head[1]) : 0,
      takenUp: head.length ? Number(head[2]) : 0,
      addresses: [...text.matchAll(/^ {2}(concept:\S+)/gm)].map((m) => m[1]),
      vias: [...text.matchAll(/← (.+)$/gm)].map((m) => m[1]),
      carriesBrief: /^why: /m.test(text),
      carriesSteps: /the step in hand/.test(text),
      // SILENCE AND FAILURE TOLD APART (systemview-ff's reading, 2026-12-25). An empty tail and an
      // unreadable store are opposite facts, and the second one says so.
      saysUnreadable: /relevant concepts: UNREADABLE/.test(text),
      saysNotTheSame: /not "nothing is standing"|Not the same as nothing standing/.test(text),
    };
  },

  // (measuring read) THE SAME DOOR WITH THE STORE BROKEN — handed a reader that throws, so the one
  // thing under test is whether the absence says which absence it is.
  //
  // THE STORE IS NOT DAMAGED TO PRODUCE THIS. A door that corrupted the file to prove a read failure
  // would be testing the corruption, and the scratch guard above exists precisely so no door here
  // can. The throw is injected at the READER, which is the layer whose failure the claim is about.
  async collectGetBroken({ plan = [] } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const store = require("../../electron/agents/concepts.cjs");
    const real = store.heldSets;
    store.heldSets = () => {
      throw new Error("the concept registry could not be read as records");
    };
    try {
      const tools = wl.toolsFor(() => {}, () => plan, null, () => "", null, null, null, { slot: HELD_PLACE }, () => HELD_SESSION);
      const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "get");
      const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
      if (typeof h !== "function") return { error: "no callable get handler" };
      const out = await h({}, {});
      const text = (out.content || []).map((c) => c.text).join("\n");
      return {
        text,
        saysUnreadable: /relevant concepts: UNREADABLE/.test(text),
        saysNotTheSame: /not "nothing is standing"/.test(text),
        carriesRelevant: /relevant concepts \(/.test(text),
        // THE LIST SURVIVED THE FAILURE — the other half of the same fix: a store that cannot be read
        // must cost the set and never the steps, because this door is the one thing built to survive
        // a compaction.
        carriesSteps: /the step in hand/.test(text),
        carriesBrief: /^why: /m.test(text),
      };
    } finally {
      store.heldSets = real;
    }
  },

  // Drop one through the real verb, and read whether the judgment SURVIVES a re-collection.
  async collectDrop({ run, address = "" } = {}) {
    const target = concepts.resolveRef(String(address).trim(), "system");
    if (!target || !target.id) return { error: `"${address}" is not a concept address` };
    const d = concepts.drop({ id: target.id, scope: target.scope, run, by: HELD_PLACE });
    return { ...d, standingAfter: concepts.heldSets({ by: HELD_PLACE, run }).total, drops: concepts.readDrops().length };
  },


  // ── DELIVERY AT THE MOMENTS (RFC-099 §5) ─────────────────────────────────────────────────────
  //
  // The same scratch stores and the same discipline: these call the real `compactionBlock`,
  // `decisionBlock`, `current` and `nudgeText`, and hand back what they rendered plus counts read
  // off the text. Whether the block is the RIGHT block is the spec's assertion.

  // (measuring read) WHAT A COMPACTION HANDS BACK, and the per-turn channel beside it in one answer —
  // because the claim that the cost moved is only answerable by reading both at once.
  async momentBlocks({ budget, decisionBudget, abandon } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    // (world, when asked) DECLARE A RUN ABANDONED THROUGH THE REAL VERB — the status write the chase
    // reads, not a hand-built row, because the thing under test is whether the moments agree with
    // what the chase already treats as ended.
    if (abandon) {
      const hit = (wl.openRunsFor(HELD_SESSION) || []).find((r) => r.source === abandon);
      if (hit) wl.markStatus(hit.owner.slice(4), { text: "abandoned — nothing further to attach", by: HELD_PLACE });
    }
    const runs = wl.openRunsFor(HELD_SESSION) || [];
    const at = (t) => ({
      chars: t.length,
      blocks: (t.match(/<loop-context type="concepts"/g) || []).length,
      entries: (t.match(/^- concept:/gm) || []).length,
      addresses: [...t.matchAll(/concept:[a-z]+(?::[^\s)\]]+)?:[a-z0-9-]+/g)].map((m) => m[0]),
      overflow: (t.match(/^- …and .*/m) || [""])[0],
      overflowNames: [...((t.match(/^- …and .*/m) || [""])[0]).matchAll(/concept:[a-z]+(?::[^\s)\]]+)?:[a-z0-9-]+/g)].map((m) => m[0]),
      saysBudget: /did not fit this moment's \d+-character budget/.test(t),
      saysDialable: /so they stay dialable/.test(t),
    });
    const lc = require("../../electron/agents/loopContext.cjs");
    const compaction = lc.compactionBlock({ runs, by: HELD_PLACE, ...(budget === undefined ? {} : { budget }) });
    const decision = lc.decisionBlock({ runs, by: HELD_PLACE, ...(decisionBudget === undefined ? {} : { budget: decisionBudget }) });
    // THE PER-TURN CHANNEL, READ IN THE SAME BREATH. A claim that a cost moved OFF every turn cannot
    // be answered by the moment alone: both halves have to be in one look, or "it is delivered" and
    // "it is no longer charged" are two readings a spec could satisfy half of.
    const perTurn = lc.current(`${HELD_SESSION}:loop`, { session: HELD_SESSION });
    return {
      openRuns: runs.map((r) => r.source),
      standing: concepts.heldSets({ by: HELD_PLACE }).total,
      compaction: at(compaction),
      compactionSaysWhy: /a compaction takes the knowledge of what to ask for/.test(compaction),
      decision: at(decision),
      decisionSaysWhy: /about to decide something about it/.test(decision),
      // AN ABANDONED RUN IS STILL OPEN AND STILL STANDING — reported so a spec can read that the
      // delivery excluded it WITHOUT the record having been touched.
      abandonedOpen: runs.filter((r) => /^abandon/i.test(String((r.status || {}).text || ""))).map((r) => r.source),
      compactionNamesEnded: /Not shown: \d+ run/.test(compaction),
      decisionNamesEnded: /Not shown: \d+ run/.test(decision),
      perTurnChars: perTurn.length,
      perTurnCarriesConcepts: /type="concepts"/.test(perTurn),
      perTurnCarriesSkill: /type="skill"/.test(perTurn),
      budgets: { compaction: lc.COMPACTION_BUDGET, decision: lc.DECISION_BUDGET, maxHeld: lc.MAX_HELD === undefined ? "gone" : lc.MAX_HELD },
    };
  },

  // (measuring read) THE BOUNDARY BLOCK AN AGENT ACTUALLY MEETS, at a named window position — the
  // PRODUCTION line and not a composition beside it. `compactionBlock` both composes and RECORDS the
  // meeting (`recordMeeting`, moment "boundary"), which is why this door and not `heldOrder` is what
  // `c-an-agent-is-told-about-a-concept-once` is answerable from: the claim is about the SECOND time
  // a concept comes round, and nothing is the second time until the first one is in the ledger.
  //
  // `p` is the window position the gauge grades against, and it is the reason this exists alongside
  // `momentBlocks` — that door takes no position, so every row it renders reads S=1 and no payload
  // below the clip can ever appear in it.
  //
  // Transcription: it fires the real moment and reports what each row carried. Whether that is the
  // right payload is the spec's assertion.
  async momentBoundary({ p = null, budget, now } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const runs = wl.openRunsFor(HELD_SESSION) || [];
    const lc = require("../../electron/agents/loopContext.cjs");
    const text = String(
      lc.compactionBlock({
        runs,
        by: HELD_PLACE,
        store: concepts,
        p,
        ...(now === undefined ? {} : { now }),
        ...(budget === undefined ? {} : { budget }),
      }) || ""
    );
    const facts = payloadFacts(text, { by: HELD_PLACE });
    // THE LEDGER AS IT STANDS AFTER THE MOMENT — read here because "told once" is a statement about
    // the record, and a spec that only read the text could not tell a withheld body from a row the
    // composer never reached.
    const ledger = await this.heldLedger({ by: HELD_PLACE });
    return {
      p,
      chars: text.length,
      block: text,
      openRuns: runs.map((r) => r.source),
      ...facts,
      deliveriesPerHold: (ledger.holds || []).map((h) => h.deliveries),
      minDeliveries: (ledger.holds || []).reduce((n, h) => Math.min(n, h.deliveries), Infinity),
      undelivered: (ledger.holds || []).filter((h) => h.deliveries === 0).map((h) => h.address),
    };
  },

  // (measuring read) THE NUDGE AN AGENT ACTUALLY MEETS — the real nudgeText over a real run, so the
  // decision-point delivery is read off the message rather than off the function that renders it.
  async momentNudge({ run, finalNotice = false, declared = false } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const hit = (wl.openRunsFor(HELD_SESSION) || []).find((r) => r.source === run);
    if (!hit) return { error: `no open run with source ${JSON.stringify(run)}`, open: (wl.openRunsFor(HELD_SESSION) || []).map((r) => r.source) };
    const row = {
      ...hit,
      ...(finalNotice ? { nudges: { count: 10, at: Date.now() } } : {}),
      ...(declared ? { status: { text: "abandoned — nothing to attach", ts: Date.now() } } : {}),
    };
    const text = nudge.nudgeText(row, nudge.readSettings(), { session: HELD_SESSION });
    return {
      chars: text.length,
      carriesStanding: /WHAT THIS RUN IS STANDING ON/.test(text),
      carriesBlock: /<loop-context type="concepts"/.test(text),
      carriesListInstruction: /BRING THE LIST CURRENT/.test(text),
      // THE BLOCK MUST NOT OUTGROW THE MESSAGE IT RIDES IN — the stated reason for the narrower
      // budget, asserted rather than left as a comment.
      standingShare: (() => {
        const i = text.indexOf("WHAT THIS RUN IS STANDING ON");
        return i === -1 ? 0 : Math.round(((text.length - i) / text.length) * 100);
      })(),
      addresses: [...text.matchAll(/concept:[a-z]+(?::[^\s)\]]+)?:[a-z0-9-]+/g)].map((m) => m[0]),
    };
  },

  async heldConstants() {
    // `maxHeld` IS REPORTED AS GONE RATHER THAN DROPPED FROM THIS DOOR (RFC-099 §5). A removed
    // constant that simply stops being reported reads as a door somebody forgot to update; reported
    // as the string "gone" it is a FACT a spec can pin, and the cap moving from holding to delivery
    // is readable in the same answer as the two budgets that replaced it.
    return {
      maxHeld: loopContext.MAX_HELD === undefined ? "gone" : loopContext.MAX_HELD,
      compactionBudget: loopContext.COMPACTION_BUDGET,
      decisionBudget: loopContext.DECISION_BUDGET,
      bodyCeiling: loopContext.HELD_BODY,
      whyCeiling: loopContext.HELD_WHY,
      runPrefixes: concepts.isSourcedRun("skill:x"),
    };
  },

  // ── the geometry instrument (RFC-094) ───────────────────────────────────────────────────────
  //
  // Findings over the concept SET, as opposed to answers to a question. Same discipline as every
  // door above: these call the real geometry.cjs against the scratch registry and hand back what it
  // returned. Whether a finding is the RIGHT finding is the spec's assertion.

  // (world) Register a REAL ontology document's concepts from its own markup — the stanza reader and
  // the wholesale source write, the same motion the index pass performs. Copying the bodies into a
  // spec would make it a stale copy of the ontology it claims to read.
  async geometryStanzaWorld({ paths = [] } = {}) {
    const reset = await this.conceptsReset();
    if (reset && reset.refused) return reset;
    const loaded = [];
    const missing = [];
    for (const abs of paths) {
      if (!existsSync(abs)) { missing.push(abs); continue; }
      const stanza = await concepts.stanzaOf(require("fs").readFileSync(abs, "utf8"), { home: `fixture:${path.basename(abs)}` });
      const wrote = await concepts.replaceFrom(`fixture:${path.basename(abs)}`, stanza.concepts);
      loaded.push({ source: path.basename(abs), scope: stanza.scope, declared: stanza.concepts.length, wrote: (wrote.wrote || []).length, indexed: wrote.indexed });
    }
    return { loaded, missing, total: concepts.read().length };
  },

  // (world) G-133 — RE-INDEX A STANZA WITHOUT EMPTYING THE STORE FIRST, which is the one motion
  // `geometryStanzaWorld` cannot perform: it opens with `conceptsReset`, so anything the store had
  // ACQUIRED between declarations is gone before the re-index it is meant to survive. That is exactly
  // the state this claim is about — a concept whose record picked up an edge nobody authored, being
  // corrected by its own source.
  //
  // It takes the markdown rather than a path, so the stanza under test is readable IN the spec instead
  // of living in another repo's file. It WRITES, so it carries the scratch guard itself — the guard
  // belongs on the write and not on the configuration, which is how `conceptsReset` could refuse while
  // a door beside it truncated the real store.
  async stanzaReindex({ markdown = "", source = "" } = {}) {
    const no = mustBeScratch("stanzaReindex", concepts.FILE());
    if (no) return no;
    if (!source) return { ok: false, why: "stanzaReindex needs a source — it is the home every row is keyed on" };
    const stanza = await concepts.stanzaOf(String(markdown == null ? "" : markdown), { home: source });
    if (!stanza.scope)
      return { ok: false, declared: 0, refused: stanza.refused || null, why: "no stanza, or a scope the ladder does not accept" };
    const wrote = await concepts.replaceFrom(source, stanza.concepts);
    return {
      ok: true,
      scope: stanza.scope,
      declared: (stanza.concepts || []).length,
      wrote: (wrote.wrote || []).length,
      retired: wrote.retired || [],
      total: concepts.read().length,
    };
  },

  // The findings read itself. The module's whole answer, plus two TRANSCRIPTIONS of it that cost a
  // spec its index gymnastics: a count per kind under a dialable key, and one readable line per
  // finding. Counting and rendering is what a door may do; neither line here judges whether a
  // finding is the right finding, and `findings` is handed back untouched beside them.
  async geometryFindings({ scope, scopes, min } = {}) {
    const res = geometry.findings({ scope, scopes, ...(min === undefined ? {} : { min }) });
    if (!res.ok) return res;
    const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const kinds = { duplicateSuspect: 0, declaredDistinct: 0, crossScopeConvergence: 0, nameCollision: 0 };
    for (const fnd of res.findings) kinds[camel(fnd.kind)] = (kinds[camel(fnd.kind)] || 0) + 1;
    const lines = res.findings.map(
      (fnd) =>
        `${fnd.kind} [${fnd.scopes.join(" + ")}] ${fnd.concepts.map((c) => c.id).join(" ~ ")}` +
        `${fnd.score ? ` @${fnd.score.toFixed(3)}` : ""}${fnd.head ? ` head=${fnd.head}` : ""}` +
        `${fnd.declared ? ` declared=${fnd.declared.verb}` : ""}`,
    );
    return { ...res, kinds, lines, text: lines.join("\n") };
  },

  // (world) G-119 — EMPTY THE SCRATCH LEDGER. The pinned ROOT lives for the whole process, so rows
  // accumulate across calls and across specs — which is how the first run of this spec read 3 and 5
  // compactions instead of 2 and 2, counting a probe fired by hand half an hour earlier. A world step
  // BUILDS a world rather than adding to one; every spec asserting a COUNT here opens with this.
  async ledgerReset() {
    const fs = require("fs");
    let removed = 0;
    try {
      for (const f of fs.readdirSync(ledger.ROOT())) {
        if (/^calls-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)) { fs.unlinkSync(path.join(ledger.ROOT(), f)); removed += 1; }
      }
    } catch {}
    return { ok: true, root: ledger.ROOT(), removed, rows: ledger.rows().length };
  },

  // (transcription) G-120 — THE LOOP BLOCK ON THE WIRE. Composes a real prompt through the production
  // `sendContent` and hands back what each content element actually holds, so a spec can assert that
  // the composed loop-context block survives byte-identical as its OWN element — which is the whole
  // invariant the emit beside it rests on. It COUNTS AND HANDS BACK and rules on nothing.
  //
  // `shelfProbe` IS THE CONTROL, and it is the shelf's own line rather than a second copy of the loop
  // find: `<injected-context moment="every-turn"` is what sessions.cjs tests for one line above the
  // emit, and running it here is how a spec shows the two layers are not interchangeable. Hand it a
  // reminder-only block — `<run-objective …>`, which is what `objectiveReminder` emits and the one
  // part of the four that does not open `<loop-context>` — and a prefix implementation finds nothing
  // while identity finds it. That is the regression this door exists to catch.
  async loopBlockOnTheWire({ text = "", loopBlock = "" } = {}) {
    const sessions = require("../../electron/agents/sessions.cjs");
    const content = sessions.sendContent(
      { projectCode: null, slot: "spec-loop-block" },
      text,
      [],
      { fired: [], loopBlock },
    );
    const texts = content.filter((b) => b.type === "text").map((b) => String(b.text || ""));
    return {
      ok: true,
      blocks: content.length,
      // byte-identical and its own element — not merged into the prompt, not trimmed, not wrapped
      verbatim: loopBlock ? texts.filter((t) => t === loopBlock).length : 0,
      // what the shelf's own prefix test says about this same array — the control, never the subject
      shelfProbe: texts.filter((t) => t.startsWith('<injected-context moment="every-turn"')).length,
      opensWith: loopBlock ? loopBlock.slice(0, loopBlock.indexOf(" ") > 0 ? loopBlock.indexOf(" ") : 14) : "",
      heads: texts.map((t) => t.slice(0, 20)),
    };
  },

  // (transcription) G-120 — AND THE MOMENT IS DECLARED. `context.injected` was emitted since RFC-013
  // and declared by nobody, so `hooks.isEvent` refused it at the writing door: a moment that fires on
  // the feed and that no hook could name. Reads the vocabulary OFF the module rather than restating
  // it, which is the rule a corpus chapter states in its own words — never copy a live vocabulary
  // into a document, ask the verb that reads it from the code.
  async injectionEventDeclared() {
    const hooks = require("../../electron/agents/hooks.cjs");
    const row = (hooks.EVENTS || []).find((e) => e.name === "context.injected") || null;
    return {
      ok: true,
      // counted rather than returned as a bare boolean, because a `boolean` type assertion with no
      // validator beside it passes on `false` — the false green this whole door exists to refuse
      hookable: typeof hooks.isEvent === "function" && hooks.isEvent("context.injected") ? 1 : 0,
      declared: row ? 1 : 0,
      fields: row ? [...(row.fields || [])].sort() : [],
      moments: row && row.values ? [...(row.values.moment || [])].sort() : [],
    };
  },

  // (transcription) G-119 — THE DURABLE COMPACTION ROW. Records real `compaction.after` events through
  // `ledger.record` and reads them back through `ledger.rows`, both the production doors, against the
  // scratch ROOT pinned at module load. It COUNTS AND HANDS BACK; it decides nothing about whether the
  // numbers are right, because the moment a door judges its own subject the judgment has moved inside
  // the thing being judged. `narration` is the control: a `usage` event must not persist at all, which
  // is what keeps the fix from reading as "the ledger became a token store".
  async ledgerCompactionRows({ events = [] } = {}) {
    const who = { id: "session:autobot:spec-ledger", projectCode: "autobot" };
    for (const e of events) ledger.record(who, { kind: e.kind || "compaction.after", ...e });
    const rows = ledger.rows();
    const compactions = rows.filter((r) => r.kind === "compaction");
    return {
      ok: true,
      root: ledger.ROOT(),
      rows: rows.length,
      compactions: compactions.length,
      narration: rows.filter((r) => r.kind === "usage").length,
      // one object per compaction row, carrying only what the row actually holds — an absent field is
      // absent here too, which is the half that says a silent row differs from a pre-fix one
      read: compactions.map((r) => ({
        ...(r.trigger === undefined ? {} : { trigger: r.trigger }),
        ...(r.preTokens === undefined ? {} : { preTokens: r.preTokens }),
        ...(r.postTokens === undefined ? {} : { postTokens: r.postTokens }),
        fields: Object.keys(r).filter((k) => ["trigger", "preTokens", "postTokens"].includes(k)).sort(),
      })),
    };
  },

  // (measuring read) THE NO-WRITE PROBE. Runs the whole instrument against a store double whose every
  // mutating door throws, and reports which of them it reached — the list, never a verdict on the
  // list. A RED on `ok` is unambiguous: either the instrument called a writer (and `attempted` names
  // which) or it failed for an unrelated reason, which arrives as `threw`. The spec asserts that
  // `attempted` is empty AND that the run produced findings, because completing while emitting
  // nothing would satisfy the first half on its own.
  async geometryNoWriteProbe({ scope, scopes } = {}) {
    // RFC-099 COMPLETED THIS LIST, and until it did the claim above was green against a store whose
    // four newest mutating doors were NOT stubbed — `retire` and `collect` (slice 3's sweep), `fork`
    // and `logFork` (slice 5's judgment). The claim's sentence is "every mutating door throws", so
    // completing the list makes it TRUE rather than changing what it says.
    //
    // THE LIST IS HAND-MAINTAINED AND THAT IS THE WEAKNESS: a new writer does not turn this red by
    // existing, only once somebody adds it here. All four of RFC-099's were found by reading the list
    // rather than by it failing, which is why slice 6 touched it at all — this slice added two store
    // READS to an instrument whose whole claim is that it cannot write.
    const WRITERS = ["save", "write", "replaceFrom", "merge", "indexOne", "reindex", "observe", "mention", "logDial", "readForWrite",
      "retire", "collect", "fork", "logFork", "collectFor"];
    const attempted = [];
    const double = { ...concepts };
    for (const w of WRITERS)
      double[w] = (...args) => { attempted.push(w); throw new Error(`the instrument called ${w}(${args.length} args)`); };
    try {
      const res = geometry.findings({ scope, scopes, store: double });
      return { ok: !!res.ok, count: res.count || 0, kinds: res.counts || {}, writersOffered: WRITERS.length, attempted };
    } catch (e) {
      return { ok: false, threw: String((e && e.message) || e), writersOffered: WRITERS.length, attempted };
    }
  },

  // (measuring read) A digest of the registry file as it stands, so a spec can assert for itself that
  // a sequence of reads left it byte-identical. It hashes and reports; it compares nothing.
  async geometryRegistryDigest() {
    const bytes = require("fs").readFileSync(concepts.FILE());
    return {
      store: concepts.FILE(),
      bytes: bytes.length,
      md5: require("crypto").createHash("md5").update(bytes).digest("hex"),
      concepts: concepts.read().length,
    };
  },

  // THE ASKER'S SIDE (RFC-094 slice 3). Both of this slice's claims are written from the asker's
  // point of view — what an agent is TOLD, not what the instrument can emit — so they are pressed
  // through the real read path and not through the instrument's own doors. It is `gateDoorContext`'s
  // call with a namespace of its own, for the reason gateSeedLoad has one: entries here must not ride
  // a spec file whose claims belong to RFC-092.
  async geometryAsked(args = {}) {
    return gateSay("context", args);
  },

  // (measuring read) THE WIRING, read off disk. Does the maintenance pass name the instrument, and
  // in how many places? It reads the skill and reports the lines that matched a NAMED phrase; it does
  // not judge whether the pointer is good. A red is ambiguous between nothing: either the phrase is
  // absent or the file is.
  async geometrySkillPointer({ phrase = "findings: true" } = {}) {
    const file = path.join(process.env.HOME || "", ".claude", "skills", "context-maintenance", "SKILL.md");
    if (!existsSync(file)) return { file, present: false, matches: 0, lines: [] };
    const text = require("fs").readFileSync(file, "utf8");
    const lines = text.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => l.includes(phrase));
    return { file, present: true, phrase, matches: lines.length, lines: lines.map(([n, l]) => `${n}: ${l.trim().slice(0, 140)}`) };
  },

  // (measuring read) And that the pointer resolves to something an agent can actually call — the
  // `concepts` verb's own answer, through the real tool surface the agent meets.
  async geometryVerb(args = {}) {
    return gateSay("concepts", args);
  },

  // (measuring read) The two slice-3 readings called directly, for the halves a text answer cannot
  // show: the gap in figures, and the claimed-versus-unclaimed counts over hits handed in.
  async geometryBoundary({ question, scope, scopes, gap, floor } = {}) {
    return geometry.boundaryFor({ question, scope, scopes, ...(gap === undefined ? {} : { gap }), ...(floor === undefined ? {} : { floor }) });
  },
  async geometryCoverage({ sections = [], question = null } = {}) {
    return geometry.coverageOf(sections, { question });
  },

  // (measuring read) Scan the WHOLE serialized answer for any key that would make a finding into an
  // instruction, and report which of a NAMED list were present. It searches for a fixed list stated
  // here and hands back what it found; the spec asserts the found list is empty. A red here is
  // ambiguous between nothing — it means the answer carries one of these keys.
  async geometryVerdictScan({ scope, scopes, min } = {}) {
    const FORBIDDEN = ["suggested", "suggestion", "recommended", "shouldMerge", "action", "verdict", "fix", "resolution"];
    const res = geometry.findings({ scope, scopes, ...(min === undefined ? {} : { min }) });
    const blob = JSON.stringify(res);
    const found = FORBIDDEN.filter((k) => new RegExp(`"${k}"`, "i").test(blob));
    return { searchedFor: FORBIDDEN, found, ok: !!res.ok, count: res.count || 0, bytes: blob.length };
  },

  // (measuring read) The declared thresholds and the reading table, as the module holds them — so a
  // spec can assert the line that produced a finding without hard-coding a number that moved.
  async geometryConstants() {
    return { duplicateAt: geometry.DUPLICATE_AT, boundaryGap: geometry.BOUNDARY_GAP, readings: geometry.READING_TABLE.map((r) => r.reading) };
  },

  // ── the shared `where` primitive ────────────────────────────────────────────────────────────
  //
  // These two are about vectors.search rather than about concepts, and they are named for that. The
  // list-valued `where` is the piece RFC-091's approval named as most worth rejecting, because it
  // moves a primitive the corpus search and the tool search already run through — so it gets a door
  // of its own rather than riding the concept doors.
  //
  // THE DOORS DECIDE NOTHING. One builds a fixed world, the other reports which ids the live filter
  // selected. Whether that set is the RIGHT set is the spec's assertion, and the expected ids written
  // there are the behaviour from before the change — which is what makes the spec the evidence and
  // not a second copy of the implementation agreeing with itself.
  async vectorsWhereFixture() {
    const FIX = "ctx-where-spec";
    vectors.drop(FIX);
    const records = [
      { id: "f1", text: "The corpus chunker cuts on headings.", meta: { source: "a.md", kind: "chunk", n: 1 } },
      { id: "f2", text: "A second section of the same document.", meta: { source: "a.md", kind: "chunk", n: 2 } },
      { id: "f3", text: "Another document entirely.", meta: { source: "b.md", kind: "chunk", n: 3 } },
      { id: "f4", text: "A tool published on a server.", meta: { server: "systemlynx", kind: "tool" } },
      { id: "f5", text: "A tool on a different server.", meta: { server: "autobotshell", kind: "tool" } },
      { id: "f6", text: "A record whose meta has no source at all.", meta: { kind: "orphan" } },
      { id: "f7", text: "A record whose source is explicitly null.", meta: { source: null, kind: "chunk" } },
      { id: "f8", text: "A record whose meta value is itself a list.", meta: { source: ["a.md", "b.md"], kind: "chunk" } },
    ];
    await vectors.index(FIX, records);
    return { collection: FIX, indexed: vectors.records(FIX).count };
  },

  async vectorsWhereSelect({ where, query = "a document", k = 50 } = {}) {
    const hits = await vectors.search("ctx-where-spec", query, { k, min: 0, ...(where === undefined ? {} : { where }) });
    return { where: where === undefined ? null : where, selected: hits.map((h) => h.id).sort(), count: hits.length };
  },

  // ── THE GATE DOORS — RFC-092's claims walk. Transcription only: each calls the real verb with
  // the caller's inputs against the spec-gate throwaway scope and hands back what it saw. ──────

  // (world) empty the gate's whole world: the throwaway scope's notes on both shelves, its
  // observation collection, and the scratch concept registry the pins above already isolate.
  async gateReset() {
    try { await ctx.purgeAgent("spec-gate"); } catch {}
    const op = ctx.obsPlace(GATE_SCOPE);
    try { if (op) rmSync(op.dir, { recursive: true, force: true }); } catch {}
    try { vectors.drop("obs-agent-spec-gate"); } catch {}
    try { vectors.drop("ctx-agent-spec-gate"); } catch {}
    // RFC-099 SLICE 5 — AND THE APPEND-ONLY LOGS, which a reset that only purges RECORDS leaves
    // standing. The dial log and the fork log are keyed by record id and the gate's ids are
    // deterministic, so a second run in the same hub process reads the first run's dials as this
    // run's demand and the first run's verdict as this run's judgment. Measured as a latent defect
    // in tests/context.js the same day, from the same shape: 114 stale stamps in an append-only
    // ledger put a fresh fixture inside the quiet quarter. Cleared here rather than worked around
    // in each entry, because the only honest fixture is an empty ledger.
    try { rmSync(path.join(CONCEPT_SCRATCH, "concept-usage.jsonl"), { force: true }); } catch {}
    try { rmSync(path.join(CONCEPT_SCRATCH, "memory-forks.jsonl"), { force: true }); } catch {}
    try { rmSync(path.join(CONCEPT_SCRATCH, "memory-refusals.jsonl"), { force: true }); } catch {}
    const r = await this.conceptsReset();
    return { concepts: r.concepts, scope: GATE_SCOPE, logs: "cleared" };
  },

  // remember() through the module — the verb's raw return, decided by nothing here.
  // `reach` widens the scopes the save may SEE (the echo and the ladder search across
  // scopes.allowed) without moving where it FILES — the save still lands in the gate scope. It is
  // how a spec exercises "collisions echo against the seeded store": the seed registers at
  // `system`, and a gate save that cannot see `system` cannot collide with it by construction.
  //
  // RFC-099 SLICE 4 — AND IT FORWARDS `relations`, `uses`, `kind` AND `pointer`, which it did not.
  // A six-field destructure in a pass-through is where optional parameters go to die: the fields were
  // added to `remember` by slice 2 and to the tool schema by slice 4, and this door silently dropped
  // every one of them — so once silence meant memory, every spec driving the MODULE door was refused by
  // the edge law with no way to satisfy it, while the args sat right there in the saved JSON. Third
  // instance of this exact shape in one slice (the tool schema, `gateDoorRemember`'s spread, this).
  // Named explicitly rather than spread, because the two that follow it are deliberately NOT forwarded:
  // `scope` is pinned to the throwaway scope and `reach` is this door's own parameter.
  async gateRemember({ text, title, concept, coin, supersedes, reach, relations, uses, kind, pointer } = {}) {
    const scopes = reach
      ? { ...GATE_SCOPES, allowed: [GATE_SCOPE, ...(Array.isArray(reach) ? reach : [reach])] }
      : GATE_SCOPES;
    return ctx.remember(scopes, { text, title, concept, coin, supersedes, relations, uses, kind, pointer, scope: GATE_SCOPE });
  },

  // The MCP doors — the registered tool handlers, their text handed back whole. What the claim
  // calls "the door relays the whole result" is about THESE, not the module.
  async gateDoorRemember(args = {}) {
    return gateSay("remember", { ...args, scope: GATE_SCOPE, subscribe: args.subscribe || "no" });
  },
  async gateDoorContext(args = {}) {
    return gateSay("context", args);
  },
  async gateDoorList(args = {}) {
    return gateSay("list", { scope: GATE_SCOPE, limit: 50, ...args });
  },
  // RFC-099 SLICE 6 — the `concepts` tool, which is where the findings instrument is actually MET.
  // Every existing findings claim is proved at `Test.geometryFindings`, the module; §3.6's two say
  // "whoever runs the pass IS SHOWN it", and only this door can answer that.
  async gateDoorConcepts(args = {}) {
    return gateSay("concepts", { scope: GATE_SCOPE, ...args });
  },

  // ── RFC-099 SLICE 5 — THE FORK'S DOORS ─────────────────────────────────────────────────────────

  // The real `fork` tool, through its registered handler. BOUND, and it is the same one note `qevk`
  // names: `gateSay` resolves the tool and calls its HANDLER, which skips the SDK's zod validation —
  // so a green here proves the function and not the agent's call. That is why `gateToolSchema` below
  // exists beside it: slice 4 found three fields that were never in the `remember` schema at all,
  // provable only by reading the door's declared shape rather than by pressing its handler.
  async gateDoorFork(args = {}) {
    return gateSay("fork", { scope: GATE_SCOPE, ...args });
  },
  async gateDoorSubscribe(args = {}) {
    return gateSay("subscribe", args);
  },
  async gateDoorForget(args = {}) {
    return gateSay("forget", { scope: GATE_SCOPE, ...args });
  },

  // WHAT A DOOR DECLARES IT TAKES, read off the registered tool rather than off the source. A
  // transcription: it lists the parameter names and nothing about whether they are the right ones.
  async gateToolSchema({ name } = {}) {
    const t = gateTool(name);
    if (!t) return { found: false, name, params: [] };
    const schema = t.inputSchema || (t.def && t.def.inputSchema) || t.parameters || (t.def && t.def.parameters) || {};
    const shape = schema.shape || (schema._def && schema._def.shape && schema._def.shape()) || schema.properties || schema;
    return { found: true, name, params: Object.keys(shape || {}).sort() };
  },

  // (the real composer) DELIVERY, at a moment — `injectedFor` is the production function the harness
  // calls to compose a moment's standing context, and this presses it with the gate's own identity.
  // It is never a facilitator: the subscription was made at the real door, the record was written at
  // the real door, and what comes back is the block an agent would actually have been handed.
  async gateDeliver({ moment = "session-start", session } = {}) {
    const text = ctx.injectedFor({ slot: "spec-gate", projectCode: null }, moment, session ? { session } : {});
    return { moment, delivered: !!text, chars: String(text || "").length, text: String(text || "") };
  },

  // (the real composer, the LIBRARY arm) A CONTENT HOOK'S DELIVERY. `contentDelivery` is the
  // production function the hook runner calls when a hook's `do` names content rather than a skill,
  // and it takes the hook as an ARGUMENT — it reads no definition file — so pressing it here is
  // pressing the real delivery without writing a throwaway agent into his roster.
  //
  // THE HOOK IS THE WORLD AND THE DELIVERY IS THE ACT. A library hook is "a file somebody wrote";
  // handing one in is handing in what somebody wrote, exactly as `gateSeedLegacyNote` hands in a note.
  // Everything the claim is about — resolving the address to the record, composing the block, and
  // recording that the record was reached — happens inside production code this door does not touch.
  //
  // THE SUBSCRIPTION ARM is the other half and it is NOT reachable from here: `subscribe` writes into
  // the agent definition directory, which is his and is not redirected by the scratch pin, and the
  // gate deliberately has no definition there. Probing that refusal is what found the subscribe
  // verb discarding `saveSubscriptions`'s `{ok:false}` — reported as subscribed, written nowhere.
  async gateDeliverHook({ id, scope, note } = {}) {
    const sc = scope || GATE_SCOPE;
    // The short id resolves here, the same measuring read every other by-id door in this file
    // makes: a saved spec can know the deterministic slug and never the random suffix. The
    // ADDRESS handed to the real delivery is the full one, because a subscription address is exact
    // by design — `resolveWhat` requires `via === "id"`, and so does production.
    const ids = concepts.read().filter((r) => r && r.scope === sc && r.kind === "memory").map((r) => r.id);
    const hit = ids.includes(id) ? id : ids.filter((x) => x.includes(id))[0] || id;
    const what = `note:${hit}@${sc}`;
    const text = ctx.contentDelivery(
      { do: what, on: "compaction.after", ...(note ? { note } : {}) },
      { kind: "compaction.after" },
      { slot: "spec-gate", projectCode: null },
    );
    return { what, id: hit, asked: id, delivered: !!text, chars: String(text || "").length, text: String(text || "") };
  },

  // (measuring read) one record's dial history, as the fork's demand reading composes it.
  async gateDials({ id, scope } = {}) {
    const sc = scope || GATE_SCOPE;
    // The short id resolves the same way every by-id verb here resolves one, so a spec can hand in
    // the deterministic prefix and never the random suffix it cannot know.
    const ids = concepts.read().filter((r) => r && r.scope === sc && r.kind === "memory").map((r) => r.id);
    const hit = ids.includes(id) ? id : ids.filter((x) => x.includes(id))[0] || id;
    return { id: hit, asked: id, ...concepts.demandOn({ id: hit, scope: sc }) };
  },

  // WORLD ONLY — dial a record through named doors so a candidate has a demand history to arrive
  // with. It writes through the real `logDial`, which refuses an unknown `how`, so a vocabulary that
  // did not carry `delivered` would make this refuse rather than silently write nothing.
  async gateSeedDials({ id, scope, how = "lookup", count = 1, by = "spec-gate" } = {}) {
    const sc = scope || GATE_SCOPE;
    // THE SHORT ID RESOLVES, like every other by-id door here. Without it this wrote its lines
    // against the slug it was handed while the record carries a random suffix — `wrote: 3` true and
    // the dial log pointing at nothing, which passed its own assertion and left the probe empty.
    // `logDial` cannot catch it: an id that matches no record is still a well-formed id.
    const ids = concepts.read().filter((r) => r && r.scope === sc && r.kind === "memory").map((r) => r.id);
    const hit = ids.includes(id) ? id : ids.filter((x) => x.includes(id))[0] || null;
    if (!hit) return { id, asked: count, wrote: 0, resolved: false, why: `no memory matching "${id}" in ${sc} — nothing was dialled` };
    let wrote = 0;
    for (let i = 0; i < count; i += 1) {
      const r = concepts.logDial({ id: hit, scope: sc, how, by });
      if (r && r.ok) wrote += 1;
    }
    return { id: hit, asked: id, scope: sc, how, resolved: true, asked_count: count, wrote };
  },

  // WORLD ONLY — an AGED memory nobody has ever read, which is the one world
  // `c-no-record-is-ever-dropped-by-a-clock` needs and the only one a live run cannot produce: a
  // record written months ago. `at` is in the normalize whitelist, so the age is real rather than
  // mocked — the ranking and the sweep read exactly the field they read in production.
  //
  // IT BUILDS AND IT DOES NOT MEASURE. No dial is written for it on purpose: never-read is half of
  // what the claim is about, and the probes are the real search and the real shelf count.
  async gateSeedAgedMemory({ id = "the-aged-record", subject, days = 300, text } = {}) {
    if (!subject) return { ok: false, why: "a subject is required — a memory states one or more edges" };
    const at = Date.now() - days * 24 * 3600 * 1000;
    await concepts.save({
      id, scope: GATE_SCOPE, kind: "memory", label: id.replace(/-/g, " "), at,
      body: text || `An aged observation about ${subject}, written long enough ago that any clock would have fired on it, and long enough to be a real record rather than a stub.`,
      relations: [{ verb: "relates-to", to: `concept:${subject}`, relationship: "what this record is about" }],
    });
    const hit = concepts.lookup({ id, scope: GATE_SCOPE });
    return { ok: !!(hit && hit.found), id, at, days, kind: hit && hit.found ? hit.concept.kind : null, ...(await this.gateNoteShelves()) };
  },

  // (measuring read) the fork's own reading, at the module. The DOOR an agent meets is `list`, which
  // is what the claim's spec asserts; this is here so a suite can read the structure behind it.
  async gateCandidates(args = {}) {
    return concepts.candidates({ scope: GATE_SCOPE, ...args });
  },

  // WORLD ONLY (RFC-099 slice 6) — two memories of ONE fact, saved at different times by different
  // authors, which is the world corroboration is about. `at` and `by` are in the normalize whitelist
  // so both are real rather than mocked, and the bodies are near-twins on purpose: the whole claim is
  // that a pair this close is EVIDENCE over the remembered half and a defect over the curated one.
  //
  // IT BUILDS AND IT DOES NOT MEASURE. Whether the pair reads as corroboration rather than as a
  // duplicate is asserted on the real findings door, never on anything handed back here.
  async gateSeedTwinMemories({ subject, fact, aBy = "agent-a", bBy = "agent-b", hours = 48 } = {}) {
    // 48 HOURS BY DEFAULT, because the claim's own sentence is "across these DATES" and a pair saved
    // an hour apart renders one date printed twice. Both cases are real and a caller can ask for
    // either; the default is the one the claim is about.
    if (!subject || !fact) return { ok: false, why: "a subject and a fact are required — corroboration is two records of ONE thing" };
    const T = 1798000000000;
    const second = T + hours * 3600000;
    await concepts.save({
      id: "first-arrival", scope: GATE_SCOPE, kind: "memory", by: aBy, at: T,
      label: "first arrival", body: `${fact} — reached from one side.`,
      relations: [{ verb: "relates-to", to: `concept:${subject}`, relationship: "what this record is about" }],
    });
    await concepts.save({
      id: "second-arrival", scope: GATE_SCOPE, kind: "memory", by: bBy, at: second,
      label: "second arrival", body: `${fact} — reached from the other side.`,
      relations: [{ verb: "relates-to", to: `concept:${subject}`, relationship: "what this record is about" }],
    });
    return { ok: true, first: { id: "first-arrival", at: T, by: aBy }, second: { id: "second-arrival", at: second, by: bBy }, ...(await this.gateNoteShelves()) };
  },

  // WORLD ONLY — the later author READ the earlier record before writing their own, which is the one
  // fact that separates a restatement from a second arrival. Written through the real `logDial`, at a
  // stamp BEFORE the second save, because a read after it is an author re-reading their own neighbour.
  async gateSeedPriorRead({ id = "first-arrival", by = "agent-b", at, how = "search" } = {}) {
    const when = Number.isFinite(at) ? at : 1798000060000;
    const r = concepts.logDial({ id, scope: GATE_SCOPE, how, by, at: when });
    return { ok: !!(r && r.ok), id, by, at: when, how };
  },

  // (the real instrument) THE FINDINGS DOOR at the module, beside the agent-facing one the spec
  // drives. A transcription — it hands back what geometry emitted and judges none of it.
  async gateFindings({ scope } = {}) {
    const geometry = require("../../electron/agents/geometry.cjs");
    return geometry.findings({ scope: scope || GATE_SCOPE });
  },

  // (measuring read) every verdict recorded against one record, newest last.
  async gateForks({ id, scope } = {}) {
    const rows = concepts.forks({ id, scope: scope || GATE_SCOPE });
    return { count: rows.length, rows, last: rows.length ? rows[rows.length - 1] : null };
  },

  // WORLD ONLY (RFC-099 §3.5) — tie `count` memories to one subject so the cap is REACHED, and
  // nothing else. The cap counts memory RECORDS pointing at a subject, and at this slice `remember`
  // still writes its note to the observation store, so a world of twelve cannot be built by
  // remembering twelve things; declaring them is the only route until slice 4 makes the memory shape
  // the default. That is a fact about where the slice boundary falls, not a shortcut around a door.
  //
  // IT BUILDS AND IT DOES NOT MEASURE. The probe is the NEXT save, made at the real `remember` door,
  // and every assertion about the refusal is read off that door's own answer — never off the count
  // handed back here, which says "the world is ready" and nothing more.
  async gateSeedMemories({ subject, count = 12, docs } = {}) {
    if (!subject) return { ok: false, why: "a subject is required — the cap is counted per subject" };
    await concepts.save({
      id: subject,
      scope: GATE_SCOPE,
      label: subject,
      body:
        `${subject} is the subject this world is about, written at enough length to clear the ` +
        "writer's floor and to give the derived space something with real shape in it.",
      ...(docs ? { docs: Array.isArray(docs) ? docs : [docs] } : {}),
    });
    for (let i = 0; i < count; i += 1)
      await concepts.save({
        id: `${subject}-memory-${i}`,
        scope: GATE_SCOPE,
        kind: "memory",
        label: `${subject}-memory-${i}`,
        body:
          `An observation about ${subject}, the ${i + 1}th of this world, written long enough to be ` +
          "a real record rather than a stub the writer would refuse.",
        relations: [{ verb: "relates-to", to: `concept:${subject}`, relationship: "what this record is about" }],
      });
    return { ok: true, subject, seeded: count, tied: concepts.memoryEdgesOn({ id: subject, scope: GATE_SCOPE }) };
  },

  // deleteNote through the module, with the registry's view of the concept handed back beside it —
  // a measuring read, so the spec can assert the reference left with the file.
  async gateDeleteNote({ id, concept } = {}) {
    // The id a spec can store is the deterministic PREFIX (the slug of its chosen title); the
    // random suffix is the one thing a saved spec cannot know. The REAL VERB resolves it — since
    // RFC-099 slice 4 `deleteNote` mirrors `resolveNoteId`'s rule against the memory shelf, so the
    // prefix goes in untouched and the store answers which record it actually removed.
    //
    // AND THE VERB'S OWN ANSWER IS WHAT COMES BACK. The first version of this door reported
    // `deleted: <what was asked for>` and threw the verb's return away, so after the fold it named
    // a prefix no record was ever called while the removal itself was correct — mechanism (a) of
    // note 7xh6, in a door whose only job is transcription.
    const removed = await ctx.deleteNote(GATE_SCOPE, id);
    // The measuring read: after the fold a record's home is an EDGE, so what a removal has to be
    // seen in is the concept's incoming edges — `observations[]` is empty on every concept now and
    // a count off it would read zero whether the delete worked or not.
    const at = concept ? concepts.relations({ id: concept, scope: GATE_SCOPE }) : null;
    const after = concept ? concepts.lookup({ id: concept, scope: GATE_SCOPE }) : null;
    return {
      ...removed,
      deleted: (removed && removed.id) || null,
      edges: at && at.ok ? at.in.length : null,
      observations: after && after.found ? after.concept.observations : null,
    };
  },

  // (measuring read) the registry's record for one gate-scope concept, whole — observations,
  // relations, body — so a spec can assert filing and edges without reaching around the store.
  async gateConceptRead({ id } = {}) {
    const r = concepts.lookup({ id, scope: GATE_SCOPE });
    return { found: !!r.found, concept: r.found ? r.concept : null };
  },

  // ── THE SUNSET DOORS — RFC-090's claims walk. Same discipline: the throwaway scope, real
  // functions, nothing decided here. ──────────────────────────────────────────────────────────

  // (world) put a note ON THE LEGACY SHELF of the throwaway scope — the one thing the gate no
  // longer does anywhere, and the thing a spec about whether that shelf still ANSWERS needs. It
  // calls the store's own two primitives (the pair that wrote every legacy note before the gate),
  // so the world is real; it is never the probe — the probe below is the real search.
  async gateSeedLegacyNote({ id = "legacy-seed", title = "a legacy note", text = "" } = {}) {
    const p = ctx.place(GATE_SCOPE);
    ctx.writeNote(p.dir, { id, title, body: text, by: "spec-gate" });
    await ctx.indexNote(p.collection, p.scope, { id, title, body: text });
    return this.gateNoteShelves();
  },

  // (transcription) the REAL search, across the sunset seam. `sunset` is handed in rather than
  // stamped on disk so the walk runs on both sides of the press without touching his live store;
  // omitting it is what production does, and then the stamp decides.
  async gateSearch({ question, scope, sunset } = {}) {
    const hits = await ctx.search(GATE_SCOPES, { question, scope, k: 10, ...(sunset === undefined ? {} : { sunset }) });
    return {
      count: hits.length,
      ids: hits.map((h) => h.id),
      titles: hits.map((h) => (h.meta && h.meta.title) || ""),
      sunset: hits.sunset || null,
    };
  },

  // (world) LAND THE PRESS — write the stamp the production read actually reads, at the scratch path
  // pinned above. This is what lets a spec walk `search()` with no `sunset` argument at all, which
  // is the only path a real agent ever takes. It REFUSES to write anywhere but a temp directory, so
  // a mis-wired pin fails loudly instead of silencing his live store.
  sunsetPress({ at = "2026-12-24" } = {}) {
    if (!SUNSET_SCRATCH.startsWith(tmpdir())) return { error: `refusing: the stamp path is not scratch (${SUNSET_SCRATCH})` };
    writeFileSync(SUNSET_SCRATCH, String(at) + "\n");
    return { wrote: SUNSET_SCRATCH, read: ctx.sunsetAt() };
  },

  // (world) UNPRESS — remove the stamp. Idempotent, and every press entry ends with one so no
  // later entry inherits a sunset it did not ask for.
  sunsetClear() {
    try { rmSync(SUNSET_SCRATCH, { force: true }); } catch {}
    return { cleared: SUNSET_SCRATCH, read: ctx.sunsetAt() };
  },

  // (transcription) the sunset predicate itself, asserted at its boundaries rather than sampled
  // through behaviour: silence needs BOTH the press and no named scope.
  sunsetPredicate({ scope = null, at = null } = {}) {
    return { silenced: ctx.legacySilenced(scope, at), scope, at, stamp: ctx.SUNSET_STAMP };
  },

  // (measuring read) the stamp as THIS process resolved it, and whether it is pressed right now.
  // Under the spec service that is the scratch path above — this door says nothing about his live
  // store, and a spec that read it as though it did would be asserting a fact about his machine.
  sunsetLive() {
    return { at: ctx.sunsetAt(), stamp: ctx.SUNSET_STAMP, exists: existsSync(ctx.SUNSET_STAMP), scratch: ctx.SUNSET_STAMP === SUNSET_SCRATCH };
  },

  // (transcription) the EDIT door, which is the second way into the legacy shelf and the one claim
  // one's "from anyone" is really about: saveNote writes the legacy dir when the id resolves there,
  // so a spec has to show it cannot CREATE one. Hands back the verb's own refusal.
  async gateEditNote({ id, text, title } = {}) {
    try {
      const r = await ctx.editNote(GATE_SCOPES, { id, scope: GATE_SCOPE, text, title });
      return { ok: true, result: r };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  // (measuring read) both shelves' file counts for the throwaway scope — read-only means
  // structural, and this is how a spec asserts the legacy dir took nothing new.
  async gateNoteShelves() {
    const p = ctx.place(GATE_SCOPE);
    const op = ctx.obsPlace(GATE_SCOPE);
    const count = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith(".md")).length; } catch { return 0; } };
    // RFC-099 slice 4 — THE THIRD SHELF, counted beside the two file ones so a spec reads the whole
    // split in a single call. Without it a reader of this answer learns where records are NOT and has
    // to go somewhere else to learn where they are, which is the shape of a count that proves nothing.
    const memories = concepts.read().filter((r) => r && r.scope === GATE_SCOPE && r.kind === "memory").length;
    return { legacy: count(p.dir), observations: count(op.dir), memories };
  },

  // ── RFC-100 · THE GAUGE ───────────────────────────────────────────────────────────────────────
  // One equation, read through the real module. These exist so a claim about the curve is checked
  // against the arithmetic the scheduler actually grades with, rather than against a number retyped
  // into a document — which is the whole of `c-one-equation-two-surfaces`.

  /** S for one hold. `null` comes back as null and is NOT 1 — the third answer is the point. */
  async stalenessAt({ now, since, lambda, weight } = {}) {
    const S = staleness.staleness({ now, since, lambda, weight });
    return { S, earns: staleness.earns(S), lambda: lambda === undefined ? staleness.read().lambda : lambda, weight: weight === undefined ? 1 : weight };
  },

  /** The knob as it stands on disk, with the defaults it falls back to. */
  async stalenessKnob() {
    return { ...staleness.read(), defaults: staleness.DEFAULTS, file: staleness.FILE() };
  },

  /** Turn the knob — a MERGE, so a writer that cares about one field cannot erase the other. */
  async stalenessTurn({ lambda, reabsorbBar, window } = {}) {
    const wrote = staleness.write({ lambda, reabsorbBar, window });
    return { wrote, nowReads: staleness.read() };
  },

  // ── RFC-101 — THE CLOCK'S TWO DOORS ────────────────────────────────────────────────────────────
  //
  // Split the way the module is: `expiringAt` DECIDES and writes nothing, `expirySweep` writes. A
  // spec that could only call the writer would have to destroy a world to read a verdict, and the
  // refusals are the half most worth asserting.

  /** The verdict — who has gone silent, and whether the sweep may run at all. Writes nothing. */
  async expiringAt({ windowDays, now } = {}) {
    return concepts.expiring({ windowDays, now: now === undefined ? Date.now() : now });
  },

  /** The one write — takes what the verdict named, and cascades through collect for one hop. */
  async expirySweep({ windowDays, now } = {}) {
    return concepts.sweepExpired({ windowDays, now: now === undefined ? Date.now() : now });
  },

  // THE JOIN, and it exists because a blind pass found nothing exercising it. Every other door here
  // takes the window as an ARGUMENT, so a sweep hard-wired to the default would satisfy all of them
  // while ignoring the dial entirely — "the next sweep expires on the number he set" was asserted by
  // handing the sweep the number, which proves the sweep and says nothing about the setting. This is
  // the production line (`sessions.cjs`: sweepExpired({ windowDays: staleness.read().window })) and
  // nothing else: it reads the file and hands what it finds to the clock.
  async expirySweepAtKnob({ now } = {}) {
    const windowDays = staleness.read().window;
    const verdict = concepts.sweepExpired({ windowDays, now: now === undefined ? Date.now() : now });
    return { readFromFile: windowDays, ...verdict };
  },

  /** The sweep's own record — what the clock did, refusals included (RFC-101 §3.4). */
  async expirySweeps({ since } = {}) {
    const rows = concepts.sweeps({ since });
    return { rows, count: rows.length, file: concepts.SWEEPS(), last: rows.length ? rows[rows.length - 1] : null };
  },

  /** The grading, named — three tiers, and `null` earning the whole thing. */
  async stalenessEarns({ S } = {}) {
    return { S: S === undefined ? null : S, tier: staleness.earns(S === undefined ? null : S) };
  },

  // ── RFC-100 · THE HOLD'S LEDGER AND ITS TWO CLOCKS ────────────────────────────────────────────

  /** Take a hold by hand, the way an agent does mid-work. */
  async holdTake({ id, scope, run, by, session } = {}) {
    return concepts.hold({ id, scope, run, by, session });
  },

  /** Append a delivery to N holds in one write, naming the door that made it. */
  async holdDeliver({ entries = [], moment, at, p } = {}) {
    return concepts.recordDeliveries(entries, { moment, ...(at === undefined ? {} : { at }), ...(p === undefined ? {} : { p }) });
  },

  /** A dial of something already held — RFC-100 §1's dial moment, through the store's own writer. */
  async holdDial({ id, scope, by, how, at, p } = {}) {
    return concepts.recordDial({ id, scope, by, how, ...(at === undefined ? {} : { at }), ...(p === undefined ? {} : { p }) });
  },

  /**
   * THE LEDGER AS A SURFACE READS IT — per run, per hold, with the gauge's own inputs beside it.
   *
   * Transcription, and the care is in what it does NOT do: it reports `deliveries`, the ledger
   * itself, both clocks and the row's weight, and it grades nothing. A door that returned "is this
   * stale" would have moved the judgment inside the thing being judged.
   */
  async heldLedger({ by, now } = {}) {
    // `heldSets` answers `{ok, runs, total}` — the sets are UNDER `runs`, not the answer itself.
    // Probed before this door asserted anything, which is how the first shape got caught: reading it
    // as the array returned 0 runs while the composer standing on the same store found three rows.
    const answer = concepts.heldSets({ by, ...(now === undefined ? {} : { now }) }) || {};
    const sets = Array.isArray(answer.runs) ? answer.runs : [];
    const out = [];
    for (const set of sets) {
      for (const c of set.concepts || []) {
        const log = Array.isArray(c.deliveredAt) ? c.deliveredAt : [];
        out.push({
          run: set.run,
          address: c.chunk ? c.chunk : concepts.addressOf({ id: c.id, scope: c.scope }),
          chunk: c.chunk || null,
          heldAt: c.heldAt === undefined ? null : c.heldAt,
          weight: c.weight === undefined ? 1 : c.weight,
          deliveries: log.length,
          moments: log.map((d) => d.moment),
          positions: log.map((d) => (d.p === undefined ? null : d.p)),
          lastMoment: log.length ? log[log.length - 1].moment : null,
          firstPosition: log.length ? (log[0].p === undefined ? null : log[0].p) : null,
          reabsorbedAt: (() => { for (let i = log.length - 1; i >= 0; i -= 1) if (log[i].moment === "reabsorb") return log[i].p === undefined ? null : log[i].p; return null; })(),
        });
      }
    }
    return { ok: answer.ok === true, runs: sets.length, total: answer.total === undefined ? null : answer.total, holds: out };
  },

  /**
   * THE ORDER THE SCHEDULER ACTUALLY COMPOSES — addresses in the sequence they are delivered, with
   * each row's gauge beside it.
   *
   * This is the door `c-the-cliff-never-bursts` needs and the gauge cannot give. The gauge DOES rise
   * at the cliff — measured at λ3, p .99: readings run .49 to .97 and the whole set grades top tier —
   * so a proof resting on "the readings stay low" would be asserting something false. What holds the
   * guarantee is that the ORDER is a CLOCK sort, least-recently-delivered first, and no reading can
   * bribe it. An implementation that sorted by S would look like §4 and have broken it, which is why
   * the order has to be readable from outside rather than inferred from the tiers.
   *
   * Transcription: it runs the real composition and reports the sequence. It does not check it.
   */
  async heldOrder({ by, p = null, budget = null, now } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const runs = wl.openRunsFor(HELD_SESSION) || [];
    const block = loopContext.conceptNotes(runs, {
      store: concepts,
      by,
      ...(now === undefined ? {} : { now }),
      ...(budget === null ? {} : { budget }),
      p,
    });
    const text = String(block || "");
    // The composed block names each row by address on its own line; reading the sequence off the
    // rendered text is deliberate — it is the order an AGENT meets, not an internal array.
    const order = [...text.matchAll(/^[-•*]?\s*((?:concept|corpus):[^\s—]+)/gm)].map((m) => m[1]);
    const gauges = [...text.matchAll(/S (\d\.\d+)/g)].map((m) => Number(m[1]));
    const facts = payloadFacts(text, { order, by });
    return { order, gauges, rows: order.length, chars: text.length, block: text, ...facts };
  },

  // ── RFC-100 · INSTANCES, AND THE CHUNK THAT IS ONE TOO ────────────────────────────────────────

  /**
   * WORLD ONLY — empty the instance store.
   *
   * `conceptsReset` empties the concept registry and its derived space and does NOT reach this file,
   * so chunk rows and document nodes survive it. Two §7 specs asserted "a passage nobody wrote on
   * stores nothing" and went red against an edge an EARLIER spec in the same service process had
   * written — the assertion was right and the world was dirty. Pinned like every other door here, and
   * it refuses outright if the path it is about to empty is not the scratch one.
   */
  async instancesReset() {
    const file = instances.FILE();
    const no = mustBeScratch("instancesReset", file);
    if (no) return no;
    writeFileSync(file, JSON.stringify([]));
    return { file, rows: instances.all().length };
  },

  /** The key a home resolves to — the PATH, with the registry id riding as an attribute. */
  async instanceKey({ home } = {}) {
    return instances.keyFor(home);
  },

  /** Mint (or replace) a document's own node from its stanza. */
  async instanceMint({ home, scope, of, uses, docId } = {}) {
    return instances.mint({ home, scope, of, uses, docId });
  },

  /** Dial an address — a concept, an instance, or a passage — and report what resolved. */
  async instanceResolve({ ref } = {}) {
    // `resolve` answers a WRAPPER — `{found, instance}` — so handing it straight to `addressOf` reads
    // no `key` and returns the empty string. The first version of this door did exactly that and
    // reported `resolved: true` beside `address: ""`, which the spec caught and a reading would not.
    const at = instances.resolve(ref);
    const row = (at && (at.instance || at.chunk || at.concept)) || at || null;
    return {
      ref,
      resolved: !!(at && (at.found === undefined ? at : at.found)),
      at: at || null,
      row,
      // What the foot declared this document IS — read off the node itself, because `about()` answers
      // for a CONCEPT address (who types and references it) and not for an instance's own typing.
      of: (row && Array.isArray(row.of) ? row.of : []),
      uses: (row && Array.isArray(row.uses) ? row.uses : []),
      address: row && row.key ? instances.addressOf(row) : "",
    };
  },

  /** What an address is typed BY and referenced BY, named separately rather than joined. */
  async instanceAbout({ address } = {}) {
    return instances.about(address);
  },

  async instanceRetire({ home } = {}) {
    return instances.retire(home);
  },

  /** A passage's derived position — parent, previous, next — with nothing stored for it. */
  async chunkDial({ address } = {}) {
    const parts = instances.chunkParts(address);
    const row = instances.chunkRow(address);
    const pos = require("../../electron/agents/context.cjs").chunkPosition ? require("../../electron/agents/context.cjs").chunkPosition(address) : null;
    return { address, parts, stored: row || null, position: pos };
  },

  /** Write an edge ON a passage — the act that persists a chunk's record at all. */
  async chunkEdge({ address, ref, relationship, by } = {}) {
    return instances.writeChunkEdge(address, { ref, relationship, by });
  },

  /** Which passages point at this address — the reverse of an authored edge, read for free. */
  async chunksReferencing({ address } = {}) {
    return { address, referencing: instances.chunksReferencing(address) };
  },

  /**
   * DOES A CHUNK EVER APPEAR WHERE A CONCEPT APPEARS? The absence claim, measured rather than
   * asserted — because an absence assertion is satisfied by nothing-happening just as well as by the
   * guard working, so the door reports the POPULATIONS and lets the spec compare them.
   */
  async chunkCrowding({ scope = "system" } = {}) {
    const listed = concepts.enumerate ? concepts.enumerate({ scope }) : null;
    const rows = (listed && (listed.concepts || listed.rows || listed)) || [];
    const names = (Array.isArray(rows) ? rows : []).map((r) => String((r && (r.id || r.key)) || ""));
    const conv = concepts.converging({ scopes: [scope] });
    const pairNames = (conv.pairs || []).flatMap((p) => [String(p.a || ""), String(p.b || "")]);
    const isChunk = (x) => /^corpus:/.test(x) || x.includes("#");
    return {
      scope,
      enumerated: names.length,
      chunksEnumerated: names.filter(isChunk),
      comparedPairs: (conv.pairs || []).length,
      chunksInPairs: pairNames.filter(isChunk),
      instanceRows: instances.all().length,
      // A CHUNK ROW IS `kind: "chunk"` — it does not carry a `chunk` FIELD, which is what the first
      // version of this door counted and why it reported zero while a row plainly existed. Found by the
      // spec rather than by reading, which is the whole argument for writing the spec.
      chunkRowsStored: instances.all().filter((r) => r && r.kind === "chunk").length,
    };
  },

  // WORLD ONLY (RFC-099 slice 4) — write a record onto the OBSERVATION shelf in the pre-fold shape,
  // through the very pair that wrote every one of them (`writeNote` + `indexNote`, exported for this).
  // The sibling above does the same for the legacy shelf and exists for the same reason: a claim about
  // whether a shelf still ANSWERS needs something on it to answer with, and after the fold nothing in
  // production composes one any more.
  //
  // IT BUILDS AND IT DOES NOT MEASURE — it hands back the shelf counts so a spec can see the world is
  // ready, and every assertion about what that record does lives on the real search and list doors.
  async gateSeedObservationNote({ id = "observation-seed", title = "an observation from before the fold", text = "" } = {}) {
    const op = ctx.obsPlace(GATE_SCOPE);
    ctx.writeNote(op.dir, { id, title, body: text, by: "spec-gate" });
    await ctx.indexNote(op.collection, op.scope, { id, title, body: text });
    return this.gateNoteShelves();
  },
  // ── RFC-100 §8 · ONE READ DOOR ────────────────────────────────────────────────────────────────
  //
  // Three doors for three contractual claims, and each is TRANSCRIPTION: it calls the real tool
  // handler the agent calls and reports what came back, split into the counts a spec can assert on.
  // None of them decides whether the answer is right — that is the evaluation's job, and it is the
  // line that keeps the judgment outside the thing being judged.

  // (measuring read) ONE ANSWER, THREE KINDS, COUNTED PER SLOT. Calls `context()` through the real
  // handler and reports which layers answered and how many rows each carried, plus whether a named
  // definition and a named memory both survived into the same answer.
  //
  // THE COUNTS ARE READ OFF THE TEXT because the text IS the product: an agent reads this answer, so
  // a count taken from an internal array would be measuring something the agent never sees. Each kind
  // has a distinct row marker, which is what makes that honest rather than fragile.
  async oneAnswer({ question = "", scope, limit, kind, expectDefinition, expectMemory } = {}) {
    const tools = ctx.toolsFor({ slot: "spec-read", projectCode: HELD_PLACE });
    const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "context");
    const h = t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    if (typeof h !== "function") return { error: "no callable context handler" };
    let out;
    try {
      out = await h({ question, ...(scope === undefined ? {} : { scope }), ...(limit === undefined ? {} : { limit }), ...(kind === undefined ? {} : { kind }) }, {});
    } catch (e) {
      return { threw: String((e && e.message) || e) };
    }
    const text = (out.content || []).map((c) => c.text).join("\n");
    const definitions = [...text.matchAll(/◆ .*?\[(concept:[^\]]+)\] — match/g)].map((m) => m[1]);
    const memories = [...text.matchAll(/^• .*? \[([a-z0-9-]+)\]/gm)].map((m) => m[1]);
    const chunks = [...text.matchAll(/^▸ /gm)].map(() => 1);
    return {
      text,
      isError: !!out.isError,
      hasDefinitionLayer: /LAYER: CONCEPT/.test(text),
      hasMemoryLayer: /LAYER: NOTES/.test(text),
      hasChunkLayer: /LAYER: CHUNKS/.test(text),
      definitions,
      memories,
      definitionRows: definitions.length,
      memoryRows: memories.length,
      chunkRows: chunks.length,
      trueMiss: /TRUE MISS/.test(text),
      // THE DISPLACEMENT QUESTION, ASKED DIRECTLY: did the named definition and the named memory both
      // come back from ONE call? A slot per kind means the answer is yes; one ranked list of k is how
      // it becomes no, and the measurement behind §8 is that it becomes no 57% of the time.
      definitionPresent: expectDefinition ? definitions.includes(expectDefinition) : null,
      memoryPresent: expectMemory ? memories.includes(expectMemory) : null,
      foreignShelfNamed: /MEMORIES are not readable from this session/.test(text),
    };
  },

  // (measuring read) THE SAME ADDRESS THROUGH BOTH DOORS, SECTION BY SECTION. Dials `context()` and
  // `concepts({ref})` on one address and reports which sections each answer carries and whether the
  // shared ones are byte-identical — which is the whole of `c-the-dial-answers-the-node`: not that
  // the dial says something about the node, but that it says the SAME thing the other door says.
  async dialNode({ address = "" } = {}) {
    const tools = ctx.toolsFor({ slot: "spec-read", projectCode: HELD_PLACE });
    const pick = (name) => {
      const t = tools.find((x) => (x.name || (x.def && x.def.name)) === name);
      return t && (t.handler || t.callback || t.run || (t.def && t.def.handler));
    };
    const hc = pick("context"), hk = pick("concepts");
    if (typeof hc !== "function" || typeof hk !== "function") return { error: "no callable handlers" };
    const read = async (h, args) => {
      try { const o = await h(args, {}); return { text: (o.content || []).map((c) => c.text).join("\n"), isError: !!o.isError }; }
      catch (e) { return { text: "", isError: true, threw: String((e && e.message) || e) }; }
    };
    const a = await read(hc, { question: address });
    const b = await read(hk, { ref: address });
    // THE KEYS ARE PLAIN IDENTIFIERS AND THE HEADINGS ARE DATA. A result key of `IN:` cannot be
    // reached by an evaluation namespace — the dot path would break on the colon — so the section
    // heading the answer actually prints stays in the table and the key beside it is what a spec
    // asserts on. Found by writing the spec, which is the whole argument for writing it.
    const SECTIONS = [
      { key: "out", heading: "OUT:" },
      { key: "in", heading: "IN:" },
      { key: "instances", heading: "INSTANCES (documents this concept TYPES):" },
      { key: "referencedBy", heading: "REFERENCED BY:" },
      { key: "passages", heading: "PASSAGES POINTING HERE:" },
      { key: "memories", heading: "MEMORIES FILED HERE" },
    ];
    const HEADINGS = SECTIONS.map((x) => x.heading);
    // A SECTION IS ITS HEADING PLUS ITS ROWS, UP TO THE NEXT HEADING — sliced the same way out of both
    // answers so "identical" means identical content and not identical position. The dial carries the
    // body above the node and the verb carries a different preamble, so a whole-text compare would
    // always be false and would say nothing about the graph.
    const sectionOf = (text, key) => {
      const i = text.indexOf(key);
      if (i < 0) return null;
      const rest = text.slice(i).split("\n");
      const body = [rest[0]];
      for (const line of rest.slice(1)) {
        if (HEADINGS.some((k) => line.startsWith(k)) || /^DOCUMENTS: /.test(line)) break;
        if (!line.startsWith("  ")) break;
        body.push(line);
      }
      return body.join("\n");
    };
    const compare = {};
    for (const { key, heading } of SECTIONS) {
      const x = sectionOf(a.text, heading), y = sectionOf(b.text, heading);
      compare[key] = { heading, onDial: x !== null, onVerb: y !== null, identical: x !== null && y !== null && x === y, rows: x === null ? 0 : x.split("\n").length - 1 };
    }
    return {
      dialText: a.text,
      verbText: b.text,
      dialIsError: a.isError,
      verbIsError: b.isError,
      dialCarriesBody: /the authored concept block, verbatim/.test(a.text),
      sections: compare,
      // THE ONE-NUMBER READ A SPEC CAN ASSERT ON: of the sections BOTH doors carry, how many agree.
      sharedSections: Object.values(compare).filter((c) => c.onDial && c.onVerb).length,
      sharedIdentical: Object.values(compare).filter((c) => c.onDial && c.onVerb && c.identical).length,
      onlyOnVerb: Object.entries(compare).filter(([, c]) => c.onVerb && !c.onDial).map(([k]) => k),
      onlyOnDial: Object.entries(compare).filter(([, c]) => c.onDial && !c.onVerb).map(([k]) => k),
    };
  },

  // (measuring read) THE MEMORY POINTERS ON A HELD CONCEPT'S DELIVERY. Composes the real block for the
  // runs this place has open and reports the `memories=` lines it found — their addresses, the count
  // the line itself declares, and whether any memory BODY leaked into the payload.
  //
  // THE BODY CHECK IS THE HALF THAT MATTERS and it is why this door takes the bodies in: the claim
  // says pointers and never payload, so the door has to be able to look for the actual text of the
  // records and report that it is absent. Asserting "no body" by eye is asserting nothing.
  async heldMemoryPointers({ runs: sources, budget, bodies = [] } = {}) {
    const wl = require("../../electron/agents/worklist.cjs");
    const open = (wl.openRunsFor(HELD_SESSION) || []).filter((r) => (sources ? sources.includes(r.source) : true));
    const block = String(loopContext.conceptNotes(open, { by: HELD_PLACE, ...(budget === undefined ? {} : { budget }) }) || "");
    const lines = block.split("\n");
    const memLines = lines.filter((l) => l.trim().startsWith("memories="));
    const addressesIn = (t) => [...String(t).matchAll(/concept:[a-z]+(?::[^\s)]+)?:[a-z0-9-]+/g)].map((m) => m[0]);
    const declared = memLines.map((l) => {
      const m = /\(\+(\d+) more filed here\)/.exec(l);
      return { line: l.trim(), shown: addressesIn(l.replace(/^\s*memories=/, "")).length, more: m ? Number(m[1]) : 0 };
    });
    return {
      block,
      chars: block.length,
      entries: lines.filter((l) => l.startsWith("- concept:")).length,
      memoryLines: memLines.length,
      memoryAddresses: memLines.flatMap((l) => addressesIn(l)),
      declared,
      saysPointers: memLines.every((l) => /as POINTERS; dial one for its body/.test(l)),
      // EVERY BODY HANDED IN, CHECKED FOR ABSENCE — and the populations both reported, because an
      // absence proved by one number is an absence nobody can audit.
      bodiesChecked: bodies.length,
      bodiesLeaked: bodies.filter((b) => b && block.includes(b)),
    };
  },

  // ── RFC-105: two TRANSCRIPTION doors for what the sequential runner cannot express ────────────
  // Both load AutobotShell through the real client and hand back verbatim what the real doors
  // answered — they decide nothing, which is what keeps the judgment in the spec's evaluations.
  //
  // consoleProbeQueue fires TWO Console.run calls at ONE context AT ONCE. The queue claim's
  // observable: in either arrival order, a's reply is exactly ["a1","a2"] — an interleave would
  // put "b" between them or grow the array. A red here is ambiguous between the queue failing and
  // this probe's own concurrent dispatch; that one sentence is the rung-4 price, stated.
  async consoleProbeQueue({ shellUrl = "http://localhost:6110/autobotshell/api" } = {}) {
    const { createClient } = require("systemlynx");
    const svc = await Promise.race([
      createClient().loadService(shellUrl),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`no shell service answered at ${shellUrl} within 10s`)), 10_000)),
    ]);
    const [a, b] = await Promise.all([
      svc.Console.run({ script: "scope.seq = ['a1']; await new Promise(r => setTimeout(r, 300)); scope.seq.push('a2'); return scope.seq" }),
      // b is defensive about ARRIVAL order (either call may reach the wire first) and assertive
      // about interleaving: a push landing mid-a would surface in a's own reply.
      svc.Console.run({ script: "scope.seq = scope.seq || []; scope.seq.push('b'); return scope.seq" }),
    ]);
    return { a, b };
  },

  // consoleProbeHidden runs a script, then reads the tab strip through the same service's own
  // Window.tabs — the shell-observable half of never-his-window: a console context exists and no
  // tab carries it. The counts are measuring reads; a red is ambiguous between the view leaking
  // into the strip and this probe's url/title match.
  async consoleProbeHidden({ shellUrl = "http://localhost:6110/autobotshell/api" } = {}) {
    const { createClient } = require("systemlynx");
    const svc = await Promise.race([
      createClient().loadService(shellUrl),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`no shell service answered at ${shellUrl} within 10s`)), 10_000)),
    ]);
    const ran = await svc.Console.run({ script: "return 'alive'" });
    const tabs = await svc.Window.tabs();
    const list = (tabs && tabs.tabs) || [];
    return {
      ranOk: !!(ran && ran.ok && ran.result === "alive"),
      tabCount: list.length,
      consoleTabs: list.filter((t) => /console\.html/.test(String(t.url || ""))).length,
      consoleTitled: list.filter((t) => /console context/i.test(String(t.title || ""))).length,
    };
  },
};
