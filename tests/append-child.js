// smoke:append-child — A COUNTERSIGNING REVIEWER CAN SAY WHY (G-77).
//
// THE BADGE RECORDED THAT SOMEBODY SIGNED AND NEVER WHY, WHICH IS THE WHOLE VALUE OF THE SECOND
// MIND. `mark({state:"met"})` on a claim already marked by its author countersigns correctly — `by=`
// gains a name and nothing else moves, which is right and has not changed — but the reviewer's
// `note=` was refused with an advisory pointing at the document's thread, and THAT DOOR DOES NOT
// OPEN: `replyInto` (systemview api/reports.js:150) splices into an existing thread and refuses on
// `if (!at)`, `Comments()` saves a sidecar, nothing seeds a thread, and `THREAD_OPEN` is colon-only
// so on a tag-form document it cannot even see the threads that DO exist. Measured twice,
// independently, by two agents countersigning two different buAPI RFCs — 054 and 047 — each of whom
// then hand-wrote their scope into the document's prose, because the instruction they were given
// was unfollowable. One of those was a cross-repo claim neither signer could verify alone.
//
// THE SLOT ALREADY EXISTED IN SHAPE. RFC-075 made a claim a container that carries its proof, so a
// reviewer's account is another child of the same container — durable, in the claim's own fold, and
// it never touches the author's note=.
//
// WHAT THIS FILE HOLDS: `spliceChild` against every host shape a claim can wear (tag and colon,
// leaf and container, empty and already carrying a proof), and the three things the write must NOT
// disturb — the author's note=, the mark's at=, and the claim's own label.
//
// Run: npm run smoke:append-child
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { spliceChild, appendChild } = require("../electron/markdown/write.cjs");
const { parse, lostBlocks } = require("../electron/markdown/parse.cjs");
const { NAMES } = require("../electron/markdown/tagGrammar.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const CHILD = {
  name: "review",
  attrs: { by: "BUApp", at: "1797191000000" },
  body: "The narrowed claim diverges from §3.3's prose — a client built against this would be built\nagainst a promise the contract no longer makes.",
};

{
  // THE STEP THAT LOOKS OPTIONAL AND IS NOT. A block name absent from NAMES does not translate, so
  // `<review>` would reach the reader as visible source text — the account written and then shown
  // as broken markup, which is worse than the refusal it replaces.
  assert.ok(NAMES.includes("review"), "`review` must be registered in NAMES or it renders as source");
  ok("`review` is a registered block name in both twins");
}

{
  // EVERY HOST SHAPE A CLAIM CAN WEAR. A leaf has no body to splice into and must be GROWN; a
  // container already carrying a proof must take the account BESIDE the proof, not instead of it.
  const HOSTS = [
    ["a tag container with an empty body", '# t\n\n<claim label="L" id="c4" state="met" by="buAPI|BUApp">\n</claim>\n', 3, false],
    ["a tag container already carrying a proof", '# t\n\n<claim label="L" id="c4" state="met">\n<test ns="A.b"/>\n</claim>\n', 3, false],
    ["a self-closing tag leaf", '# t\n\n<claim label="L" id="c4" state="met"/>\n', 3, true],
    ["a one-line tag leaf", '# t\n\n<claim id="c4" state="met">the statement</claim>\n', 3, true],
    ["a colon container", "# t\n\n:::claim[L]{id=c4 state=met}\nbody\n:::\n", 3, false],
    ["a colon leaf", "# t\n\n::claim[L]{id=c4 state=met}\n", 3, true],
  ];
  for (const [what, src, line, shouldGrow] of HOSTS) {
    const r = spliceChild(src, line, CHILD);
    assert.ok(!r.error, `${what}: ${r.error}`);
    assert.strictEqual(r.grown, shouldGrow, `${what} — grown should be ${shouldGrow}`);
    const blocks = await parse(r.text);
    const claims = blocks.filter((b) => b.name === "claim");
    const reviews = blocks.filter((b) => b.name === "review");
    assert.strictEqual(claims.length, 1, `${what} — the claim must survive the splice`);
    assert.strictEqual(claims[0].attrs.state, "met", `${what} — state=met must not move`);
    assert.strictEqual(reviews.length, 1, `${what} — the review must parse as its own block`);
    assert.strictEqual(reviews[0].attrs.by, "BUApp", `${what} — the reviewer's name must land`);
    assert.strictEqual(reviews[0].attrs.at, "1797191000000", `${what} — the moment must land`);
    assert.ok(reviews[0].src.includes("diverges"), `${what} — the reasoning must be the block's body`);
    assert.deepStrictEqual(await lostBlocks(r.text), [], `${what} — the splice must not lose a block`);
  }
  ok(`the account lands in all ${HOSTS.length} host shapes — tag and colon, leaf grown and container spliced`);
}

{
  // A PROOF ALREADY IN THE FOLD IS NOT REPLACED BY THE ACCOUNT. The reviewer's reasoning sits
  // BESIDE the evidence, which is the whole argument for this being a child rather than an attribute.
  const src = '# t\n\n<claim label="L" id="c4" state="met">\n<test ns="A.b"/>\n</claim>\n';
  const r = spliceChild(src, 3, CHILD);
  const blocks = await parse(r.text);
  assert.strictEqual(blocks.filter((b) => b.name === "test").length, 1, "the proof must still be there");
  const names = blocks.map((b) => b.name);
  assert.ok(names.indexOf("test") < names.indexOf("review"), "the account goes after the proof, not over it");
  ok("an account written into a claim that already carries a proof sits beside it");
}

{
  // THE THREE THINGS A COUNTERSIGN MUST NOT DISTURB. The standing note is the AUTHOR'S statement of
  // what THEY saw; `at=` belongs to the decision, which did not change; and the claim's own label is
  // its sentence. Pinned here because the write now touches the same line region.
  const src =
    '# t\n\n<claim label="the statement itself" id="c4" state="met" by="buAPI" at="1797100000000" note="buAPI&apos;s own account">\n</claim>\n';
  const r = spliceChild(src, 3, CHILD);
  const claim = (await parse(r.text)).find((b) => b.name === "claim");
  assert.strictEqual(claim.attrs.note, "buAPI's own account", "the author's note= must be untouched");
  assert.strictEqual(claim.attrs.at, "1797100000000", "the mark's at= must be untouched");
  assert.strictEqual(claim.attrs.by, "buAPI", "by= is the countersign's business, not this write's");
  assert.strictEqual(claim.label, "the statement itself", "the claim's own sentence must survive");
  ok("the author's note=, the mark's at= and the claim's label all survive the account being written");
}

{
  // A ONE-LINE LEAF KEEPS ITS STATEMENT. `<claim id="x">the statement</claim>` carries its sentence
  // as a trailing label, which is where the tag grammar reads one from — growing it must leave the
  // sentence on the opener rather than stranding it in the body.
  const r = spliceChild('# t\n\n<claim id="c4" state="met">the statement</claim>\n', 3, CHILD);
  const claim = (await parse(r.text)).find((b) => b.name === "claim");
  assert.strictEqual(claim.label, "the statement", "a grown one-line leaf must keep its statement as the label");
  ok("growing a one-line leaf keeps its statement where the grammar reads it");
}

{
  // SILENCE IS NOT A REVIEW, and an empty block would read as one. The door refuses rather than
  // writing a block nobody said anything in.
  for (const [what, child] of [
    ["no body", { name: "review", attrs: { by: "x" }, body: "" }],
    ["whitespace only", { name: "review", attrs: { by: "x" }, body: "   \n  " }],
    ["no name", { name: "", body: "something" }],
  ]) {
    const r = spliceChild('<claim id="c" state="met">\n</claim>\n', 1, child);
    assert.ok(r.error, `${what} must be refused, not written`);
  }
  ok("a child with nothing in it is refused — silence is not a review");
}

{
  // A LINE THAT OPENS NOTHING, AND A CONTAINER THAT NEVER CLOSES. Both answer with an error naming
  // the line rather than writing something approximate into somebody's document.
  for (const [what, src, line, expect] of [
    ["ordinary prose", "# t\n\njust a sentence.\n", 3, "opens no block"],
    ["past the end", "# t\n", 99, "outside the document"],
    ["a container never closed", '# t\n\n<claim id="c" state="met">\nbody\n', 3, "never closed"],
  ]) {
    const r = spliceChild(src, line, CHILD);
    assert.ok(r.error && r.error.includes(expect), `${what} — expected an error about "${expect}", got ${JSON.stringify(r.error)}`);
  }
  ok("a line that opens nothing, a line past the end and an unclosed container each answer with an error");
}

{
  // THE FILE DOOR WRITES THE WHOLE FILE OR NONE OF IT — the same atomic write every other door in
  // write.cjs uses, because the settle and the parsers race this file constantly.
  const tmp = path.join(os.tmpdir(), `append-child-${process.pid}.md`);
  fs.writeFileSync(tmp, '# t\n\n<claim label="L" id="c4" state="met" by="buAPI">\n</claim>\n');
  try {
    const r = appendChild(tmp, 3, CHILD);
    assert.strictEqual(r.ok, true, `the file door must succeed: ${r.error}`);
    assert.strictEqual(r.changed, true, "it changed the file, so it must say so");
    const reviews = (await parse(fs.readFileSync(tmp, "utf8"))).filter((b) => b.name === "review");
    assert.strictEqual(reviews.length, 1, "the account must be on disk, not only in the return value");
    const missing = appendChild(path.join(os.tmpdir(), "no-such-document.md"), 3, CHILD);
    assert.strictEqual(missing.ok, false, "a path that cannot be read answers with an error, never a throw");
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
  ok("the file door writes atomically and answers rather than throwing on a path it cannot read");
}

console.log(`\nAPPEND-CHILD: PASS — ${n} checks`);
