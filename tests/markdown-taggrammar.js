// EVERY BLOCK ANSWERS TO A TAG — the twins' keeper and the equivalence proof.
// (The plan: systemview reports/2026-12-11-tags-as-authoring-form-planning.md.)
//
// Three parse seams sit in two trees, so `tagGrammar` exists twice: systemview's
// `src/shared/tagGrammar.js` (window + chat) and this repo's `electron/markdown/tagGrammar.cjs`
// (host). Both are plain CommonJS, so this file can do what the runSpec twins could not: assert the
// copies are BYTE-IDENTICAL, run the same fixtures through both, and then prove the translation's
// whole point — that a tag-authored document parses to EXACTLY the blocks its colon twin does,
// through the real parser (`parse.cjs`), not a fixture of it.
import test from "node:test";
import assert from "node:assert";
import fs from "fs";
import path from "path";
import os from "os";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const HOST_PATH = path.join(__dirname, "..", "electron", "markdown", "tagGrammar.cjs");
const WINDOW_PATH = path.join(os.homedir(), "Systemly", "systemview", "src", "shared", "tagGrammar.js");

const host = require(HOST_PATH);
const { parse } = require(path.join(__dirname, "..", "electron", "markdown", "parse.cjs"));

const TAG_DOC = [
  "# Title",
  "",
  '<report id="R" as="planning"/>',
  "",
  '<decision label="The pick" id="d-1" state="decided" by="odion">',
  "Why it landed.",
  '<question label="open fork" id="q-1">',
  "body",
  "</question>",
  "</decision>",
  "",
  '<task id="t1">Wire the counts</task>',
].join("\n");

const COLON_DOC = [
  "# Title",
  "",
  "::report{id=R as=planning}",
  "",
  "::::decision[The pick]{id=d-1 state=decided by=odion}",
  "Why it landed.",
  ":::question[open fork]{id=q-1}",
  "body",
  ":::",
  "::::",
  "",
  "::task[Wire the counts]{id=t1}",
].join("\n");

test("the two copies are byte-identical — the strongest parity there is", () => {
  const a = fs.readFileSync(HOST_PATH, "utf8");
  const b = fs.readFileSync(WINDOW_PATH, "utf8");
  assert.strictEqual(a, b, "edit one copy and the other goes with it, same bytes, same commit");
});

test("both copies translate the fixture the same way", () => {
  const win = require(WINDOW_PATH);
  assert.strictEqual(host.tagsToFences(TAG_DOC), win.tagsToFences(TAG_DOC));
  assert.strictEqual(host.fencesToTags(COLON_DOC), win.fencesToTags(COLON_DOC));
  assert.deepStrictEqual(host.NAMES, win.NAMES);
});

test("EQUIVALENCE through the real parser: a tag-authored document parses to exactly the colon twin's blocks", async () => {
  const fromTags = await parse(host.tagsToFences(TAG_DOC));
  const fromColons = await parse(COLON_DOC);
  assert.deepStrictEqual(
    fromTags,
    fromColons,
    "same blocks, same attributes, same labels, same LINES — the line math is what presses stand on"
  );
  assert.strictEqual(fromColons.length, 4, "the fixture parses to its four blocks");
});

test("the inline pass rides every seam — a tag in a sentence is the link form, both copies agree", () => {
  const win = require(WINDOW_PATH);
  const prose = 'See the <file src="notes.md">spec</file> and the <ns ref="Math.add"/> chip.';
  const expected = "See the :file[spec]{src=notes.md} and the :ns{ref=Math.add} chip.";
  assert.strictEqual(host.tagsToFences(prose), expected);
  assert.strictEqual(win.tagsToFences(prose), expected);
});

test("a source with no tags is returned IDENTICAL — two parses that differ in a pre-pass are two parses", () => {
  assert.strictEqual(host.tagsToFences(COLON_DOC), COLON_DOC);
});

test("an unclosed tag stays visible text — the anonymous-closer jam (G-72) has no tag twin", async () => {
  const jam = '<decision label="never closes" id="d-9">\nten later decisions\n';
  assert.strictEqual(host.tagsToFences(jam), jam);
  const blocks = await parse(host.tagsToFences(jam));
  assert.strictEqual(blocks.length, 0, "nothing swallowed — the broken opener is prose the reader can see");
});
