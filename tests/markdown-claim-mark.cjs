// WHO MARKED A CLAIM MET — and the rule two runtimes disagreed about.
//
// RFC-075's rule: an AGENT's mark (`by=<projectCode>`) with no `note=` counts as UNCHECKED, because
// a human's press is its own evidence and only an agent's mark owes the statement.
//
// MEASURED 2026-12-22 on buAPI RFC-045 `c-sendemail-is-the-one-door` — an EXPERIENTIAL claim Odion
// pressed himself: `state="met" by="you"`, a `<file>` embed in the fold as its shown evidence,
// `claimProved` → true, and `isMarkedMet` → FALSE. The document said met, the proof was recognised,
// and the count called it unproven anyway. His words: *"says there's no proof… and I checked it
// off."*
//
// THE NAME SAID "a project code" AND THE MECHANISM SAID "anything at all" — `return by ? !!note :
// true` demands a note from every signer, and `by="you"` is exactly what the window writes for his
// press. It is not a project code and never was one.
//
// AND THE WINDOW ALREADY HAD IT RIGHT (systemview src/atoms/Markdown/claims.js), which is the part
// worth pinning: these two runtimes drifted on the MARK rule while `claimKinds` holds the KIND rule
// for both. One definition was extracted into the shared package and the one beside it was left
// typed twice. This test is the guard until it joins it there.
const { test } = require("node:test");
const assert = require("node:assert");
const { isMarkedMet } = require("../electron/markdown/blocks.cjs");

const claim = (attrs) => ({ name: "claim", attrs });

test("his own press needs no statement — a human's press is its own evidence", () => {
  assert.equal(isMarkedMet(claim({ state: "met", by: "you" })), true);
});

test("he countersigned alongside an agent — still his press", () => {
  assert.equal(isMarkedMet(claim({ state: "met", by: "buAPI|you" })), true);
  assert.equal(isMarkedMet(claim({ state: "met", by: "you, systemview-test" })), true);
});

test("an AGENT's mark with no note is UNCHECKED — the rule RFC-075 actually bought", () => {
  assert.equal(isMarkedMet(claim({ state: "met", by: "buAPI" })), false);
  assert.equal(isMarkedMet(claim({ state: "met", by: "buAPI|systemview-test" })), false);
});

test("an agent's mark WITH a note is a mark", () => {
  assert.equal(isMarkedMet(claim({ state: "met", by: "buAPI", note: "walked it, 2026-12-22" })), true);
});

test("nobody named at all is a mark — there is no agent to owe a statement", () => {
  assert.equal(isMarkedMet(claim({ state: "met" })), true);
  assert.equal(isMarkedMet(claim({ state: "met", by: "  " })), true);
});

test("anything but met is not met, whoever signed it", () => {
  assert.equal(isMarkedMet(claim({ state: "unmet", by: "you" })), false);
  assert.equal(isMarkedMet(claim({ state: "unchecked", by: "you" })), false);
  assert.equal(isMarkedMet(claim({ by: "you" })), false);
  assert.equal(isMarkedMet(claim({})), false);
});

// A SIGNER WHOSE NAME MERELY CONTAINS "you" IS NOT HIM — the split is on separators, not substrings.
test("a project code containing the word is still an agent", () => {
  assert.equal(isMarkedMet(claim({ state: "met", by: "younited" })), false);
  assert.equal(isMarkedMet(claim({ state: "met", by: "your-project|buAPI" })), false);
});
