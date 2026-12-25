#!/usr/bin/env node
/**
 * G-133 — THE ONE-SHOT CLEARANCE FOR THE EDGES NOBODY AUTHORED. Run once; then delete this file.
 *
 * NOTHING HERE IS STANDING SURFACE, and the folder is named so a reader knows that without asking.
 * The design (gaps/G-133 §2) took a one-shot over a permanent unlink verb for one reason: the
 * population is CLOSED. RFC-099 §2 deleted the scan by press, `mention()` survives with exactly one
 * caller and it is a test, so nothing mints a new inferred edge — 99 rows that cannot grow. A
 * permanent door for a bounded set is a surface that outlives its reason.
 *
 * WHY A ONE-SHOT IS STILL NEEDED AFTER THE RE-INDEX FIX. `replaceFrom` now carries forward only what
 * the stanza RESTATES, so an ordinary re-index clears these — but only for a concept whose source
 * gets re-indexed, and never for the carriers with no `home` at all, which no source selects.
 *
 * THE TEST IS AUTHORSHIP, NEVER THE VERB. A row's `mentions` edge goes only when the stanza that
 * declares it does not restate it. An author who writes `<relation verb="mentions" …>` keeps it,
 * here and on every future pass. Keying on `verb === "mentions"` instead would delete an author's
 * own stated edge and would break RFC-093's `c-an-orphaned-edge-survives-and-is-reported`.
 *
 * AND IT SELECTS ON WHAT A ROW *HAS*, NEVER ON `kind`. Not one record in the store carries that
 * field, so a gate reading it matches zero rows and reports a clean run — which is the one failure
 * shape this pass must not have.
 *
 * It addresses rows BY ID AND SCOPE through `save()`, which is keyed on neither home nor source, so
 * the homeless carriers are reached by the same motion as every other. It never touches a stanza
 * and never calls `collect`, which is what makes it not the drop-and-re-add workaround the gap was
 * filed about: no memory is collected, no vector dropped, nothing destroyed.
 *
 *   node electron/one-shot/g-133-clear-unauthored-edges.cjs            # report only, writes nothing
 *   node electron/one-shot/g-133-clear-unauthored-edges.cjs --write    # perform the clearance
 *
 * AND THE POPULATION IS NOT CLOSED YET — MEASURED, 2026-12-25, AFTER THE FIRST CLEARANCE RAN. The
 * scan was deleted on disk at 11:11:10 (73dd6e3) and the MCP host an agent's `remember()` actually
 * reaches booted BEFORE that, so every note written through the live shell is still minting inferred
 * edges from the pre-press code. Fourteen minutes after this pass cleared 116 edges to zero, a fresh
 * one appeared: `concept:project:buAPI:reaper → concept:project:buAPI:location`, homeless, carrying
 * the inference sentence, at 20:26:12, from another agent's save. Nothing in this tree can produce
 * that — `mention()` has one caller and it is a test — which is what makes the stale host the only
 * explanation and the timing the proof.
 *
 * SO RUN THIS AGAIN AFTER THE SHELL RESTART, and read a non-zero `cleared` on that run as the
 * restart's arrears rather than as a regression. The design's premise — a closed population, which is
 * what justified a one-shot over a standing door — becomes true at the restart and is not true before
 * it. If a future design re-introduces inference, that is the decision to walk back.
 */
const fs = require("fs");
const concepts = require("../agents/concepts.cjs");
const registry = require("../markdown/registry.cjs");

const WRITE = process.argv.includes("--write");

// WHAT EVERY STANZA IN EVERY CORPUS RESTATES, BUILT ONCE — and the join is the ADDRESS, not the path.
//
// `home` is CORPUS-relative (`system.md`, `concept-building/SKILL.md`), several corpora are fed by a
// documents registry rather than a root, and one of them is another repo's. Measured on the live
// store before this was written: a home→file join resolved 6 of 26 carriers and skipped 20, every
// skip a path that exists and is reachable by a different corpus's root. A pass that reads 20
// unresolvable rows as "nothing authored" would delete authored edges; one that skips them silently
// clears almost nothing and reports a clean run. Neither is acceptable, so the question is inverted:
// walk every stanza that exists, ask what it RESTATES, and look the carrier up BY ITS ADDRESS.
//
// That is also truer to the design's own test — *restated by the stanza now being indexed* — because
// a concept whose declaration has MOVED to another document is still authored by somebody.
const authoredIndex = async () => {
  const path = require("path");
  const docs = require("../agents/docs.cjs");
  const raw = docs.corpora();
  const list = Array.isArray(raw) ? raw : raw.corpora || [];
  const byAddress = new Map();
  let files = 0;
  let stanzas = 0;
  const unreadable = [];
  for (const c of list) {
    let entries = [];
    try {
      entries = docs.filesOf(c) || [];
    } catch (e) {
      unreadable.push({ corpus: c.name, why: (e && e.message) || String(e) });
      continue;
    }
    for (const f of entries) {
      const abs = path.isAbsolute(f) ? f : path.join(String(c.root || ""), f);
      let text = "";
      try {
        text = fs.readFileSync(abs, "utf8");
      } catch {
        continue; // a file the corpus lists and the disk does not hold says nothing about authorship
      }
      files += 1;
      if (!text.includes("<ontology")) continue; // the cheap over-approximation the indexer uses
      let stanza = null;
      try {
        stanza = await concepts.stanzaOf(text, { home: f });
      } catch (e) {
        unreadable.push({ file: abs, why: (e && e.message) || String(e) });
        continue;
      }
      if (!stanza || !stanza.scope) continue;
      stanzas += 1;
      for (const d of stanza.concepts || []) {
        const key = `${d.scope}:${d.id}`;
        const mentions = (d.relations || []).filter((r) => r && r.verb === "mentions").map((r) => r.to);
        const prior = byAddress.get(key) || { restates: new Set(), where: [] };
        for (const to of mentions) prior.restates.add(to);
        prior.where.push(f);
        byAddress.set(key, prior);
      }
    }
  }
  return { byAddress, files, stanzas, corpora: list.length, unreadable };
};

(async () => {
  const index = await authoredIndex();
  const rows = concepts.read();
  const carriers = rows.filter((r) => r && (r.relations || []).some((x) => x && x.verb === "mentions"));
  const cleared = [];
  const kept = [];
  const skipped = [];
  let edges = 0;

  for (const row of carriers) {
    const mentions = row.relations.filter((x) => x && x.verb === "mentions");
    const hit = index.byAddress.get(`${row.scope}:${row.id}`);

    // NO STANZA ANYWHERE DECLARES THIS CONCEPT, so there is nothing for an author to have stated an
    // edge IN — every `mentions` edge on it is unauthored. This is the narrower test the design said
    // had to be spoken out loud, and it is now the same sentence for the homeless carriers and for a
    // row whose source stopped declaring it: both are "no author states this today".
    const authored = hit ? hit.restates : new Set();
    const keepThese = row.relations.filter((x) => !x || x.verb !== "mentions" || authored.has(x.to));
    const going = mentions.filter((x) => !authored.has(x.to));
    if (!going.length) {
      kept.push({ address: concepts.addressOf(row), authored: mentions.length, declaredIn: hit ? hit.where : [] });
      continue;
    }
    edges += going.length;
    const entry = {
      address: concepts.addressOf(row),
      home: row.home || null,
      why: hit ? `declared in ${hit.where.join(", ")}, which does not restate these` : "no stanza anywhere declares this concept, so no authored mentions edge is possible",
      dropping: going.map((x) => x.to),
      keeping: keepThese.length,
    };
    if (WRITE) {
      const res = await concepts.save({ ...row, relations: keepThese });
      // THE WRITE'S OWN ANSWER IS REPORTED, NEVER THE INTENTION (note 7xh6, mechanism (d)). A record
      // reported as cleared because the code meant to clear it is the one failure no status check
      // catches — so the status is read back off the save and said per record.
      entry.wrote = !!res.ok;
      if (!res.ok) entry.failed = res.why;
      entry.indexed = !!(res.indexed && res.indexed.ok === true);
    }
    cleared.push(entry);
  }

  const out = {
    mode: WRITE ? "WROTE" : "report only — nothing written",
    records: rows.length,
    carriers: carriers.length,
    stanzasRead: index.stanzas,
    filesWalked: index.files,
    corpora: index.corpora,
    conceptsDeclaredSomewhere: index.byAddress.size,
    cleared: cleared.length,
    edgesDropped: edges,
    alreadyAuthored: kept.length,
    skipped: skipped.length,
  };
  console.log(JSON.stringify(out, null, 2));
  console.log("\nPER RECORD, BY ADDRESS — a clearance nobody can read is the shape this store writes paragraphs to prevent:");
  for (const c of cleared) console.log("  " + JSON.stringify(c));
  if (kept.length) {
    console.log("\nAUTHORED, LEFT ALONE — these are the rows a verb-keyed pass would have destroyed:");
    for (const k of kept) console.log("  " + JSON.stringify(k));
  }
  if (index.unreadable.length) {
    console.log("\nCORPORA OR FILES THAT COULD NOT BE READ — said out loud, because an unread stanza looks exactly like an absent author:");
    for (const u of index.unreadable) console.log("  " + JSON.stringify(u));
  }
  if (skipped.length) {
    console.log("\nSKIPPED:");
    for (const s of skipped) console.log("  " + JSON.stringify(s));
  }
  if (WRITE) {
    const failures = cleared.filter((c) => c.wrote !== true);
    console.log("\nwrites that did not land: " + failures.length);
    process.exitCode = failures.length ? 1 : 0;
  }
})();
