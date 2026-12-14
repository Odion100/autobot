// smoke:claim-parse — A CLAIM LINE THAT YIELDS NO BLOCK IS NOT ALLOWED TO BE SILENT.
//
// A claim is how a document says what it promises, and `state=met` is how it says the promise was
// kept. When the line fails to parse, none of that happens and NOTHING SAYS SO: the claim is not
// counted on its registry row, not rendered, not found by `::claims`, not walked by anything
// looking for proof. The document reads correct to a human and is empty to the system — which is
// the worst failure shape there is, because every surface agrees with the author.
//
// THREE WAYS IT HAPPENS, all measured 2026-12-06 across 186 documents in both repos:
//
//   1. AN UNQUOTED VALUE HOLDING AN ANGLE BRACKET — `{id=x state=met by=<Module>.method}`.
//      remark-directive's grammar does not admit `>` in a bare value, so the directive stops being
//      a directive. FIXED the same day: `quoteAngledBagValues` normalises it on the READ path
//      (electron/markdown/tagGrammar.cjs), fence-aware so documented examples are left alone.
//   2. AN ESCAPED QUOTE IN A VALUE — `note="... \" ..."`. This grammar has no escape for a quote,
//      so the value ends early and the bag is malformed. Honest residue, documented in
//      `toTagAttrs`: the emitter REFUSES to write one, but a hand-written line can still carry it.
//   3. AN OPENER WRAPPED ACROSS LINES. `DIR_OPEN` is anchored to a single line, so a long label
//      followed by its `{...}` on the next line matches nothing at all.
//
// THE BASELINE IS EMPTY, AND THAT IS A MEASUREMENT RATHER THAN AN ASPIRATION: 285 claim lines
// across 186 documents, 285 parsed. It was written holding two — RFC-073 (cause 2) and G-47
// (cause 3) — and both were repaired WHILE THIS FILE WAS BEING WRITTEN, by the settle converting
// documents to tag form (systemview 3af4a1e6, "triggered by a git checkout, not by an author";
// their mtimes moved 90 seconds before the first run). A baseline that stale inside four minutes
// is not a baseline, so the check asserts ZERO, which is the real contract anyway.
//
// NAMED, NOT COUNTED, if one is ever added back. A bare number goes stale invisibly the moment one
// is fixed and another appears; naming the file means a repair makes the test FAIL with the
// instruction to remove it — the correct direction for a baseline to rot in.
//
// Run: npm run smoke:claim-parse
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { parse } = require("../electron/markdown/parse.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

// Documents live in several checkouts; a repo's own test must not require a sibling to exist, so
// a missing root is skipped rather than failing. What IS checked is whatever is actually here.
const ROOTS = [
  path.join(os.homedir(), "autobot"),
  path.join(os.homedir(), "Systemly", "systemview"),
].filter((d) => fs.existsSync(d));

// Known, understood, and left alone — each with the cause that keeps it here. Remove a line when
// its document is repaired; the test will tell you to.
const BASELINE = new Map([
  // empty on purpose — see the header. Add `["<file>.md", "<why it is left alone>"]` only with the
  // cause written down, never a bare entry to quiet a red.
]);

const files = [];
const walk = (dir, depth = 0) => {
  if (depth > 3) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, depth + 1);
    else if (e.name.endsWith(".md")) files.push(f);
  }
};
for (const r of ROOTS) walk(r);

// CLAIM-LOOKING LINES OUTSIDE FENCES. Inside a fence a claim line is an EXAMPLE — G-77 and G-78
// both carry one, deliberately, and counting those would make the check cry wolf about the two
// documents that exist to describe this very bug.
const claimLines = (src) => {
  let inCode = false;
  const out = [];
  src.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { inCode = !inCode; return; }
    if (inCode) return;
    if (/^\s*(:{2,}claim\b|<claim\b)/.test(line)) out.push({ line: i + 1, text: line });
  });
  return out;
};

const mismatches = [];
let totalLines = 0;
let totalBlocks = 0;

for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const lines = claimLines(src);
  if (!lines.length) continue;
  const res = await parse(src);
  const blocks = Object.values(res.blocks || res).filter((b) => b && b.name === "claim");
  totalLines += lines.length;
  totalBlocks += blocks.length;
  if (blocks.length === lines.length) continue;
  const seen = new Set(blocks.map((b) => b.line));
  for (const l of lines) {
    if (!seen.has(l.line)) mismatches.push({ file: path.basename(f), line: l.line, text: l.text.slice(0, 110) });
  }
}

console.log(`  scanned ${files.length} documents across ${ROOTS.length} checkout(s): ${totalLines} claim lines, ${totalBlocks} parsed`);

{
  const unknown = mismatches.filter((m) => !BASELINE.has(m.file));
  assert.deepStrictEqual(
    unknown,
    [],
    `a claim line parsed into nothing and is NOT in the baseline — the document promises something the system cannot see:\n` +
      unknown.map((m) => `  ${m.file}:${m.line}\n    ${m.text}`).join("\n")
  );
  ok(`no unaccounted claim line parses into nothing (${mismatches.length} known, named in the baseline)`);
}

{
  // THE BASELINE ROTS LOUDLY. A file repaired and left on this list would quietly weaken the check
  // for every future claim in it, which is how a baseline becomes a blindfold.
  const stillBroken = new Set(mismatches.map((m) => m.file));
  const present = new Set(files.map((f) => path.basename(f)));
  const fixed = [...BASELINE.keys()].filter((f) => present.has(f) && !stillBroken.has(f));
  assert.deepStrictEqual(
    fixed,
    [],
    `repaired — remove from BASELINE in this file: ${fixed.map((f) => `${f} (${BASELINE.get(f)})`).join(", ")}`
  );
  ok("every baselined document is still genuinely broken — a repair makes this test say so");
}

{
  // THE FIX FROM 2026-12-06, pinned as behaviour rather than as a changelog line: an angle bracket
  // in an unquoted value used to delete the whole block, and these are the real shapes it ate —
  // `run:<source>` and `<Module>.<method>` came out of the first boot-sweep migration.
  for (const [what, src] of [
    ["an unquoted value holding >", '::::claim[L]{id=x state=met n=a>b}\nbody\n::::'],
    ["a tag in an unquoted value", '::::claim[L]{id=x state=met by=<Module>.method}\nbody\n::::'],
    ["run:<source> in a value", '::::claim[L]{id=x state=met until=run:<source>}\nbody\n::::'],
  ]) {
    const res = await parse(src);
    const blocks = Object.values(res.blocks || res).filter((b) => b && b.name === "claim");
    assert.strictEqual(blocks.length, 1, `${what} must still parse — it deleted the whole block before`);
    assert.strictEqual(blocks[0].attrs.state, "met", `${what} must keep state=met, not merely parse`);
  }
  ok("an angle bracket in an unquoted value no longer deletes the block, and state survives it");
}

{
  // ...AND A FENCED EXAMPLE IS STILL AN EXAMPLE. The normalisation walks fences, because the two
  // documents that describe this bug both show the broken form on purpose.
  const res = await parse("```\n::::claim[L]{id=x state=met n=a>b}\n```\n");
  const blocks = Object.values(res.blocks || res).filter((b) => b && b.name === "claim");
  assert.strictEqual(blocks.length, 0, "a claim inside a code fence is an illustration, never a claim");
  ok("a claim shown inside a fence is left alone — the documents describing this bug stay readable");
}

console.log(`\nCLAIM-PARSE: PASS — ${n} checks`);
