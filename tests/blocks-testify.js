// smoke:blocks-testify — A DROPPED BLOCK MUST TESTIFY (G-78 §4).
//
// THIRTEEN TIMES IN TWO DAYS a matcher or an emitter in this system stopped reading what authors
// actually write, and not one of the thirteen was found by the system. Every one was found by a
// person or an agent noticing by hand: Odion spotting one claim missing in his window by eye; BUApp
// reading nine red commits against an arc whose objectives were all fine; buAPI committing five
// different representations of one record, each correct, each invisible; a peer's independent sweep.
// Each discovery then cost a bisect to locate.
//
// THE REASON NOTHING CAUGHT THEM IS THE SHAPE OF THE FAILURE. A block that cannot be read is not an
// error — it is an ABSENCE, and an absence is indistinguishable from a document that simply has no
// blocks in it. Every suite stayed green. Every surface rendered. The parse returned fewer blocks
// and said nothing about the ones it dropped, because nothing was asking.
//
// So this asks. For every registered project, every document: count the lines that LOOK like a
// block opener and compare against what the parser actually produced. A line that looks like one and
// yields none is a dropped block, and it is named here with its probable cause — because the half of
// each incident that cost the most was not noticing, it was locating.
//
// IT IS A RATCHET, and the baseline is currently ZERO. It was going to be four — two unpressable
// approvals in buAPI's RFC-053, an invisible objective in BUApp's ARC-001, a claim in BUApp's
// RFC-72 — and by the time this ran, all four parsed. Each was a colon-form line carrying an EMPTY
// attribute value (`verdict=`, `needs=`), and the watcher settling every document into the tag form
// repaired them on the way past: a tag attribute carries an empty value fine where a colon bag does
// not. The canonical migration fixed them without anybody filing anything. Zero is therefore the
// honest baseline, and a ratchet is still the right shape — a finding in another repo is that
// repo's document to repair, and a smoke that fails on somebody else's file is a smoke people turn
// off rather than a number they drive down.
//
// AND IT PROVES ITS OWN INSTRUMENT BEFORE IT TRUSTS A ZERO. A detector that cannot detect reports
// exactly what a clean corpus reports — which is this file's entire subject, wearing its own
// clothes. So the sweep runs over fixtures of every shape measured these two days FIRST, and a
// clean sweep is only reported after the thing doing the sweeping has been shown to work.
//
// Run: npm run smoke:blocks-testify
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parse } = require("../electron/markdown/parse.cjs");
const tagGrammar = require("../electron/markdown/tagGrammar.cjs");

// WHAT IS DROPPED TODAY. Raise this ONLY with the finding beside it — a line that says which
// document and why. Lowering it is the point.
const BASELINE = Number(process.env.BLOCKS_TESTIFY_BASELINE ?? 0);

const DIRS = ["RFCs", "gaps", "reports", "arcs", "meetings"];
const NAMES = tagGrammar.NAMES.join("|");
// A LINE THAT LOOKS LIKE A BLOCK OPENER, in either spelling. Deliberately generous on the left and
// strict about the NAME, because the question is "did the author mean a block here" — a line that
// could not possibly have been one is not evidence of anything.
const OPENER = new RegExp(`^\\s*(?::{2,}\\s*(${NAMES})\\b|<(${NAMES})(?=[\\s/>]))`, "i");
const FENCE = /^\s*(```|~~~)/;

// AND THE LINE HAS TO BE A PLAUSIBLE BLOCK, NOT MERELY START LIKE ONE — which is the grammar's own
// rule, not a heuristic. A COLON directive closes its line: `::file[a]{b}` and nothing after it. So
// `::file[src/a.js] · ::file[src/b.js] — the resolver` is prose carrying inert text, and the author's
// mistake there is a different one (those want the one-colon `:file` link form, which is already
// being fixed elsewhere). A TAG opener legitimately carries trailing text, because the translator
// folds a container's lead into its label — `<claim id="x">the statement` is exactly what a person
// writes. Measured: without this the sweep reported eight findings, five of them prose lines in
// reports, and a sweep that cries wolf five times out of eight is one nobody reads twice.
// TWO CONDITIONS, AND THE SECOND ONE IS WHAT KEEPS G-47 IN. A directive ENDS its own line, on `}`
// or `]` — so a line trailing off into prose was never a block. But it may not end on a WELL-FORMED
// bag, because the whole point is to catch the malformed ones: G-47's bag was closed with `]`
// instead of `}`, and a filter demanding `\{.*\}$` threw that shape out as prose. The self-test
// below caught exactly that, which is what the self-test is for.
//
// What separates a real opener from the prose line is then the COUNT: `::file[a] · ::file[b]` holds
// two directives and is a sentence using them as chips, which is a different authoring mistake
// (those want the one-colon link form) and not a dropped block.
const DIRECTIVES = new RegExp(`:{2,}\\s*(?:${NAMES})\\b`, "gi");
const plausible = (row) => {
  if (/^\s*</.test(row)) return true; // a tag opener may legitimately carry trailing text as its label
  if (!/[\}\]]\s*$/.test(row)) return false; // trailing prose — never a block
  return (row.match(DIRECTIVES) || []).length === 1; // one directive, not a sentence built from several
};

// WHY IT WAS DROPPED, from the shapes actually measured. Each entry is a real incident, so the
// output names a cause a reader can act on instead of handing them a bisect.
const CAUSES = [
  [/\b[A-Za-z_][\w:-]*=(\s|\}|$)/, "an EMPTY attribute value (`key=` with nothing after it) — a bare key with no `=` is fine"],
  [/\\+"/, "a BACKSLASH-ESCAPED double quote — this grammar has no escape; use single quotes inside the value"],
  [/=[^\s"'][^\s]*[`<>=]/, "a BARE value holding a backtick, `<`, `>` or `=` — quote it"],
  [/"[^"]*<[A-Za-z][\w-]*\s+[^<>"]*=[^<>"]*>/, "a quoted value holding `<name attr=value>` — a container's bag cannot carry a well-formed HTML open tag"],
];

const causeOf = (line) => {
  const opens = (line.match(/\{/g) || []).length;
  const closes = (line.match(/\}/g) || []).length;
  if (opens !== closes) return `UNBALANCED braces (${opens} open, ${closes} close) — the bag may be closed with \`]\``;
  for (const [re, why] of CAUSES) if (re.test(line)) return why;
  if (/^\s*<[A-Za-z]/.test(line) && !/\/>\s*$/.test(line)) return "an opening tag that may never be closed — an unclosed tag stays visible text, by design";
  return "unclassified — bisect the attributes, one at a time, against parse()";
};

const projects = (() => {
  const raw = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "projects.json"), "utf8"));
  return raw.projects || raw;
})();

/**
 * Every line in one document that LOOKS like a block opener and yielded no block.
 * The whole sweep is this function; the self-test below calls it on fixtures, and the corpus walk
 * calls it on real files, so there is exactly one reading and nobody is proving a different one.
 */
async function inspect(src) {
  const out = [];
  // HAND `parse` THE SOURCE, NOT A PRE-TRANSLATION OF IT — this checker used to translate first and
  // the comment below claimed it read the document "the way the parser does". It did not. `parse`
  // applies `quoteAngledBagValues` BEFORE `tagsToFences`, and that guard exists precisely to protect
  // an angle bracket inside a bag value (G-78); handing it already-fenced text means the guard never
  // sees the tag form, so a legitimate `<claim label="… <code> …">` parses here and not there.
  // Measured 2026-12-25 on systemview RFC-073:772 — `parse(src)` finds the claim, `parse(tagsToFences(src))`
  // does not, and this suite reported a readable document as a dropped block in two project codes.
  // A checker holding its own opinion of what a block is reports a false finding for the same reason
  // one holding a DOTALL regex reports a false clean (note 83yn).
  let parsed = [];
  try { parsed = await parse(src); } catch (e) {
    return { blocks: 0, dropped: [{ line: 0, cause: `the document did not parse at all: ${e.message}` }] };
  }
  const held = new Set(parsed.map((b) => b.line));
  let inCode = false;
  const rows = src.split("\n");
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (FENCE.test(row)) { inCode = !inCode; continue; }
    if (inCode) continue;
    if (!OPENER.test(row)) continue;
    if (!plausible(row)) continue;
    if (held.has(i + 1)) continue;
    if (/^\s*<\//.test(row)) continue; // a closer is not an opener
    out.push({ line: i + 1, cause: causeOf(row), text: row.trim().slice(0, 100) });
  }
  return { blocks: parsed.length, dropped: out };
}

// ── THE INSTRUMENT, PROVEN FIRST ───────────────────────────────────────────────────────────────
// One fixture per shape actually measured, 2026-12-12 and 2026-12-13. If any of these stops being
// caught, the zero below means nothing.
const SHAPES = [
  [':::approval{ask="Approve RFC-053?" verdict=}\nbody\n:::\n', "an empty colon-bag value — two unpressable approvals in buAPI's RFC-053"],
  [':::objective{id=O-effects-engine owner=BUApp state=doing needs=}\nbody\n:::\n', "the same shape in an arc — an invisible objective in BUApp's ARC-001"],
  [':::claim[x]{id=c1 note="context(\\" how do I register an RFC\\") returns it"}\nbody\n:::\n', "a backslash-escaped quote — RFC-073 c51"],
  [':::claim[A reader sees one set three ways]{id=c1 state=met note="MET. results[0].scope=x"]\nbody\n:::\n', "a bag closed with `]` instead of `}` — G-47"],
  [':::decision[x]{id=d1 chose="it rides as <loop-context type=skill> every turn"}\nbody\n:::\n', "a quoted value holding a well-formed HTML open tag — the loop-context plan"],
];
for (const [fixture, what] of SHAPES) {
  const { dropped } = await inspect(fixture);
  assert.ok(dropped.length >= 1, `THE DETECTOR IS BLIND to: ${what}\n  ${fixture.split("\n")[0]}`);
}
// ...and it must not cry wolf on the shapes that are CORRECTLY inert or correctly fine, or nobody
// reads its output twice. The prose line is the one that produced five false findings on the first run.
const QUIET = [
  ["::file[src/a.js] · ::file[src/b.js] — the resolver\n", "inline chips in prose (those want the one-colon link form)"],
  ["```markdown\n:::claim[an example]{id=cEXAMPLE}\n:::\n```\n", "a fenced example — RFC-075 teaches the container form this way"],
  ['<claim id="c1" state="met" note="segmentCount >= 2">\nbody\n</claim>\n', "an angle inside a quoted tag value — reads since c636b3c"],
  ['<objective id="O-website" owner="BUApp" state="doing">\nbody\n</objective>\n', "a plain tag-form objective"],
];
for (const [fixture, what] of QUIET) {
  const { dropped } = await inspect(fixture);
  assert.strictEqual(dropped.length, 0, `FALSE POSITIVE on: ${what}\n  ${JSON.stringify(fixture)}`);
}
console.log(`\n  instrument proven — ${SHAPES.length} broken shapes caught, ${QUIET.length} good shapes left alone`);

const findings = [];
let documents = 0;
let blocks = 0;

for (const [code, root] of Object.entries(projects)) {
  for (const dir of DIRS) {
    let names = [];
    try { names = fs.readdirSync(path.join(root, dir)); } catch { continue; }
    for (const name of names.filter((f) => f.endsWith(".md"))) {
      const rel = path.join(dir, name);
      const abs = path.join(root, rel);
      let src = "";
      try { src = fs.readFileSync(abs, "utf8"); } catch { continue; }
      documents += 1;

      // READ IT THE WAY THE PARSER DOES — inside `inspect`, which is also what the fixtures above
      // ran through. A test that reads raw source while the parser reads translated source is itself
      // instance fourteen: three systemview test files went red at once when the canonical spelling
      // flipped, none of them having changed.
      const r = await inspect(src);
      blocks += r.blocks;
      for (const d of r.dropped) findings.push({ code, rel, ...d });
    }
  }
}

console.log(`\n  ${documents} documents · ${blocks} blocks parsed · ${Object.keys(projects).length} projects\n`);

if (findings.length) {
  console.log("  DROPPED — the line looks like a block and the parser produced none:\n");
  for (const f of findings) {
    console.log(`    ${f.code} · ${f.rel}:${f.line}`);
    console.log(`      ${f.cause}`);
    if (f.text) console.log(`      > ${f.text}`);
  }
  console.log("");
}

// THE ASSERTION IS THE RATCHET. A finding in somebody else's repo is their document to repair, and
// failing on it would make this a smoke people turn off rather than a number they drive down.
assert.ok(
  findings.length <= BASELINE,
  `${findings.length} dropped blocks, baseline ${BASELINE} — a block stopped being readable. ` +
    `Fix it, or raise BASELINE with the finding written beside it.`,
);

// AND THE COVERAGE ITSELF HAS TO BE REAL. A sweep that silently found nothing to read would pass
// forever and prove nothing — the failure this whole file exists to catch, wearing its own clothes.
assert.ok(documents > 50, `only ${documents} documents read — the sweep found nothing to sweep`);
assert.ok(blocks > 500, `only ${blocks} blocks parsed — the parse is answering too little to be trusted`);

console.log(
  findings.length < BASELINE
    ? `  ${findings.length} dropped, under the baseline of ${BASELINE} — lower it.\n`
    : `  ${findings.length} dropped, at the baseline of ${BASELINE}.\n`,
);
