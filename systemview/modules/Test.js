// Test doors — RFC-084's claims walk. Every method here is TRANSCRIPTION: it calls the real
// function with the caller's inputs and hands back what it saw, deciding nothing. The subjects
// are plain in-process functions (the nudge arithmetic, the loop-context composition, the
// front-matter reader) — no wire of their own, so a door is the honest rung for them.
import { createRequire } from "module";
import { writeFileSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const require = createRequire(import.meta.url);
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
const vectors = require("../../electron/apps/vectors.cjs");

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

  // Record one dial. `by` is an argument here because this door has no session behind it — in the
  // live path the harness stamps it from session identity and the model cannot send it.
  async conceptsLogDial({ id, scope, how, by } = {}) {
    return concepts.logDial({ id, scope, how, by });
  },

  // (world) TWO SESSIONS DIALLING AT THE SAME MOMENT. A spec's steps are sequential, so the one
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
    return { count: rows.length, byWho, hows: Array.from(new Set(rows.map((r) => r.how))).sort(), rows: rows.slice(0, 20) };
  },

  // The converging reading — the pairs and their scores.
  async conceptsConverging({ scope, scopes, min } = {}) {
    return concepts.converging({ scope, scopes, ...(min === undefined ? {} : { min }) });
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
};
