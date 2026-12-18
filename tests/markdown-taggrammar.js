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
  const prose = 'See the <file src="notes.md">spec</file> and the <ns>Math.add</ns> chip.';
  const expected = "See the :file[spec]{src=notes.md} and the :ns[Math.add] chip.";
  assert.strictEqual(host.tagsToFences(prose), expected);
  assert.strictEqual(win.tagsToFences(prose), expected);
});

// MEASURED ON HIS SCREEN, 2026-12-13. Three commit records written as tags on one line of a chat
// message rendered as the literal text `:commit{sha=…}` ×3, because the inline gate was "is this
// name registered" while only four names had an inline form.
//
// THESE THREE ASSERTIONS PINNED THAT REFUSAL, AND THE REFUSAL IS GONE — rewritten 2026-12-18, not
// merely re-expected. The premise was that a directive nothing renders is worse than visible
// source, which was true while nothing rendered one. Every registered block now degrades to a
// generic chip (systemview `src/atoms/Markdown/inlineBlock.js`), drawn by the document renderer and
// the chat alike, so the gate is the registry again and what each of these measures is the NEW
// contract: translated, and the forced reading carried through the settle.
test("every registered name translates mid-sentence — the chip is what it degrades to, not raw source", () => {
  const win = require(WINDOW_PATH);
  const prose = 'Three landed: <commit sha="c1ecb5fc" project="systemview-test"/> and <commit sha="ba12b8f9"/>.';
  const expected = "Three landed: :commit{sha=c1ecb5fc project=systemview-test} and :commit{sha=ba12b8f9}.";
  assert.strictEqual(host.tagsToFences(prose), expected, "both commits become inline directives");
  assert.strictEqual(win.tagsToFences(prose), expected, "and the window's copy agrees");
  // and the same tag ALONE on its line is still the leaf it has always been — position still decides
  assert.strictEqual(
    host.tagsToFences('<commit sha="c1ecb5fc" project="systemview-test"/>'),
    "::commit{sha=c1ecb5fc project=systemview-test}",
  );
});

test("a self-closing tag mid-sentence translates — the chip takes its text from the bag when there is no label", () => {
  assert.strictEqual(host.tagsToFences('See <file path="src/x.js"/> please.'), "See :file{path=src/x.js} please.");
  // NEITHER a label nor a bag identifies nothing, so that one still stays a tag — a chip with no
  // subject is the blank this whole seam exists to replace.
  assert.strictEqual(host.tagsToFences("A bare <task/> here."), "A bare <task/> here.");
});

// THE ROUND TRIP IS THE SETTLE: sessions.cjs writes `fencesToTags(tagsToFences(src))`. Anything the
// inverse turns into a tag must be something the forward pass turns back — and now that EVERY name
// converts, the hazard moved: a one-colon directive ALONE on its line renders as a chip, and the tag
// it becomes would be read back as the LEAF. `render="link"` is written onto exactly that case so
// the rendering, not just the spelling, survives the save.
test("the settle round-trips, and a whole-line chip is pinned rather than promoted to a leaf", () => {
  const doc = "Three landed: :commit{sha=c1ecb5fc} and :file[src/x.js] too.\n";
  const settled = host.fencesToTags(host.tagsToFences(doc));
  assert.ok(settled.includes('<commit sha="c1ecb5fc"/>'), "mid-sentence needs no pin — position answers");
  assert.ok(!settled.includes("render="), "and nothing is pinned that position already reads correctly");
  assert.strictEqual(host.tagsToFences(settled), host.tagsToFences(doc), "a second settle is a fixed point");

  const alone = ":commit{sha=c1ecb5fc}\n";
  const pinned = host.fencesToTags(host.tagsToFences(alone));
  assert.strictEqual(pinned, '<commit sha="c1ecb5fc" render="link"/>\n', "alone on its line, the chip reading is pinned");
  assert.strictEqual(
    host.fencesToTags(host.tagsToFences(pinned)),
    pinned,
    "and the pin is a fixed point — it is not re-pinned on every save",
  );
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

// ── A `<` OR `>` IN A QUOTED VALUE IS NOT THE END OF THE TAG (G-78) ───────────────────────────
// buAPI filed it after Odion spotted one claim missing in the window by eye. The four matchers
// carried `[^<>]*?` for the attribute section, so the first `>` anywhere closed the tag, the rest
// of the line became prose, and the block was GONE — unrendered, uncounted, proofs uncollected,
// silently. Measured across every registered project: 37 blocks invisible in seven documents in
// two repos. The values are the real ones that broke.
test("a raw < or > inside a quoted attribute value no longer deletes the block", () => {
  const win = require(WINDOW_PATH);
  for (const note of [
    "playlistEntries === segmentCount >= 2",
    "the key is a path (Users/<id>/<dest>/<file>)",
    "the bucket is keyed dev:<device_id>",
    "From equals 'Ballers United <accounts@ballersunited.global>'",
    "session SHORT (<14d)",
  ]) {
    const src = `<claim id="c1" state="met" note="${note}">\nbody\n</claim>`;
    const out = host.tagsToFences(src);
    assert.notStrictEqual(out, src, `still untranslated: ${note}`);
    assert.match(out, /^:{3,}claim\{/, `did not become a container: ${note}`);
    assert.ok(out.includes(note), "and the value survives the trip whole");
    assert.strictEqual(win.tagsToFences(src), out, "both copies agree");
  }
});

// THE SECOND SHAPE, found the same day on the claim Odion named in BUApp's RFC-70. `TAG_OPEN` ended
// in `>\s*$`, so a body had to begin on the NEXT line. Our emitter always writes it that way, but a
// person writes `<claim id="x">the statement` — HTML allows it, and it dropped just as silently.
test("a container whose body begins on the opening line reads, and the lead becomes the label", () => {
  const out = host.tagsToFences('<claim id="c1" state="met">A reader sees one set three ways\nmore\n</claim>');
  assert.match(out, /^:{3,}claim\[A reader sees one set three ways\]\{/, "the lead is the label");
  assert.ok(out.includes("\nmore\n"), "and the rest of the body is untouched");
});

test("a lead that cannot be a label, or one competing with label=, stays text rather than being guessed", () => {
  const brackets = '<claim id="c1">a [bracketed] lead\n</claim>';
  assert.strictEqual(host.tagsToFences(brackets), brackets, "a `]` in the lead is not carryable");
  const both = '<claim id="c1" label="declared">a trailing lead\n</claim>';
  assert.strictEqual(host.tagsToFences(both), both, "two labels is an authoring error — stay text");
});

test("every other tag shape still reads exactly as before — self-closing, one-line, body-next-line", () => {
  assert.strictEqual(host.tagsToFences('<gap id="G-9" by="x"/>'), "::gap{id=G-9 by=x}");
  assert.strictEqual(host.tagsToFences("<task id=\"t1\">Wire it</task>"), "::task[Wire it]{id=t1}");
  assert.match(host.tagsToFences('<claim id="c1">\nbody\n</claim>'), /^:{3,}claim\{id=c1\}/);
});

// ── THE SETTLE MUST BE A FIXED POINT, OR THE SAVE IS AN EDIT (found 2026-12-13) ────────────────
// The reader was taught the quote-aware walk and the EMITTER was left refusing `<`/`>` — so
// `tagsToFences` could now translate a tag the inverse still would not write back, and the settle
// (`fencesToTags(tagsToFences(src))`, sessions.cjs) silently moved documents out of the canonical
// tag form into colons. Six systemview documents were found that way, hours after the reader
// landed, with nobody having edited them. The round trip being asymmetric IS the bug; these assert
// the symmetry directly rather than asserting either half.
test("a tag whose attribute holds an angle survives the settle unchanged — the round trip is a fixed point", () => {
  const win = require(WINDOW_PATH);
  for (const src of [
    '<claim id="c1" state="met" note="playlistEntries === segmentCount >= 2">\nbody\n</claim>\n',
    '<claim label="the key is a path (Users/<id>/<dest>/<file>)" id="c2" state="unchecked">\nbody\n</claim>\n',
    '<gap id="G-58" by="work-manager" note="the bucket is keyed dev:<device_id>"/>\n',
    '<task id="t1" note="session SHORT (<14d)">Wire the counts</task>\n',
  ]) {
    assert.strictEqual(host.fencesToTags(host.tagsToFences(src)), src, `the settle edited: ${src.split("\n")[0]}`);
    assert.strictEqual(win.fencesToTags(win.tagsToFences(src)), src, "and both copies agree");
  }
});

test("a literal double quote is STILL refused both ways — the one residue that must stay colon", () => {
  const dq = ":::claim[x]{id=c9 note='he said \"no\"'}\nbody\n:::\n";
  assert.strictEqual(host.fencesToTags(dq), dq, "no escape exists for it, so the line stays as written");
});

test("an inline chip keeps the strict refusal — its reader is still a regex, not the walk", () => {
  const inline = "See :file[spec]{src=Users/<id>/x.md} here.";
  assert.strictEqual(host.fencesToTags(inline), inline, "INLINE_PAIR/INLINE_SELF carry [^<>] — emitting would break it");
});

// THE COSTLIEST INSTANCE OF THE FAMILY, because this one WRITES. `setTagLineAttr` carried its own
// `[^<>]*?` regex, so a press on a claim whose note held `count >= 2` answered null — and
// write.cjs's `setOne` then takes the COLON path, which appends a bag to a bagless line. Measured
// 2026-12-13 against the pre-fix file: pressing met wrote
// `<claim … note="segmentCount >= 2">{state=met by=you}` and recorded no mark anywhere a reader
// looks. Every other site in this family reported an absence; this one corrupted the line.
test("a press on a claim whose value holds an angle writes the attribute, not a bag onto the tag", () => {
  const win = require(WINDOW_PATH);
  const row = '<claim id="c1" state="unchecked" note="segmentCount >= 2">';
  const want = '<claim id="c1" state="met" note="segmentCount >= 2">';
  assert.strictEqual(host.setTagLineAttr(row, "state", "met"), want);
  assert.strictEqual(win.setTagLineAttr(row, "state", "met"), want, "both copies agree");
  const attrs = host.tagLineAttrs(row);
  assert.ok(attrs, "and the READING half sees the line at all");
  assert.strictEqual(attrs.note, "segmentCount >= 2", "with the value whole");
});

test("the press reaches write.cjs's real door — no appended bag on a tag line", async () => {
  const { setAttr } = require(path.join(__dirname, "..", "electron", "markdown", "write.cjs"));
  const doc = ['# D', '', '<claim id="c1" state="unchecked" note="segmentCount >= 2">', 'body', '</claim>', ''].join("\n");
  const out = setAttr(doc, 3, { state: "met", by: "you" });
  assert.ok(out, "the write happens");
  assert.strictEqual(out.split("\n")[2], '<claim id="c1" state="met" note="segmentCount >= 2" by="you">');
  assert.ok(!out.includes("{state=met"), "and nothing appended a directive bag to a tag line");
});

// ── A BARE BAG VALUE CANNOT CARRY FOUR CHARACTERS, AND THE BLOCK DOES NOT DEGRADE — IT VANISHES ──
// `toDirectiveBag` went bare whenever a value held none of /[\s"'{}]/. Measured 2026-12-13 against
// the real parser, character by character: a BARE value holding a backtick, `<`, `>` or `=` makes
// remark-directive fail the WHOLE directive, so `parse` returns zero blocks. Those four plus
// whitespace, quotes and braces are the entire set.
//
// IT BIT FROM BOTH DIRECTIONS THE SAME DAY. A real claim in systemview's RFC-074 carried
// note="`speechQueue.test.js`" and had been invisible ever since; and freeing `<`/`>` in
// `toTagAttrs` an hour earlier let the emitter write `note=dev:<device_id>` BARE, which is the same
// deletion arriving from the opposite side. The settle round-tripped that perfectly, tag → colon →
// tag, because a fixed-point test never inspects whether the state in the MIDDLE parses.
test("a value the colon bag would have to quote is quoted — four characters, measured, not guessed", () => {
  const win = require(WINDOW_PATH);
  for (const value of ["dev:<device_id>", "count>=2", "`speechQueue.test.js`", "a=b", "x>y"]) {
    const out = host.tagsToFences(`<claim id="c1" state="met" note="${value}">\nbody\n</claim>\n`);
    assert.match(out, /note="/, `went bare and would delete the block: ${value}`);
    assert.ok(out.includes(value), "and the value survives whole");
    assert.strictEqual(win.tagsToFences(`<claim id="c1" state="met" note="${value}">\nbody\n</claim>\n`), out);
  }
});

test("THE TRANSLATED FORM PARSES — the middle of the round trip, which a fixed-point test cannot see", async () => {
  for (const value of ["dev:<device_id>", "count>=2", "`speechQueue.test.js`", "a=b", "segmentCount >= 2"]) {
    const blocks = await parse(host.tagsToFences(`<claim id="c1" state="met" note="${value}">\nbody\n</claim>\n`));
    assert.strictEqual(blocks.length, 1, `the block vanished in the colon form: ${value}`);
    assert.strictEqual(blocks[0].attrs.note, value, "with its note intact");
  }
});

// THE SHAPE THAT DELETES A BLOCK AND LOOKS LIKE NOTHING AT ALL. `verdict=` / `needs=` — a key with
// an `=` and no value — takes the whole directive down. Found 2026-12-13 across four documents in
// two other repos, including two unpressable approvals on buAPI's RFC-053 and one invisible
// objective in his own ARC-001. A bare key with NO `=` is fine, which is what makes the typo so
// cheap to make and so expensive to have.
test("an empty attribute value deletes the whole block, and a bare key does not — the difference is one character", async () => {
  assert.strictEqual((await parse(':::approval{ask="x" verdict=}\nbody\n:::\n')).length, 0, "this is the shape to catch");
  assert.strictEqual((await parse(':::approval{ask="x" verdict}\nbody\n:::\n')).length, 1, "a bare key is legitimate");
  assert.strictEqual((await parse(':::approval{ask="x"}\nbody\n:::\n')).length, 1, "and so is leaving it off");
});
