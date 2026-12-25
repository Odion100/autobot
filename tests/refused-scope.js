// smoke:refused-scope — G-123. A REFUSED STANZA SCOPE IS NOT A REMOVED STANZA.
//
// `stanzaOf` answered `{scope: null, concepts: []}` for two different facts — a document with no
// ontology block at all, and a document whose `scope=` the ladder does not accept — and `docs.cjs`
// reads a null scope as a DE-STANZA. So editing a working `scope="project:x"` to anything the gate
// refuses fell into the retire arm and deleted that document's registrations, with no signal of any
// kind: the save succeeded, the row appeared, and the pass reported `concepts: 0`.
//
// THE TWO SYMPTOMS ARE DISJOINT, WHICH IS WHY THIS SUITE PLANTS TWO DOCUMENTS AND NOT ONE. Retiring
// requires `declaredBefore` to hold the source — only a document that previously registered under an
// accepted scope qualifies. The forever-reparse requires it NOT to. No single document exhibits both,
// so a suite that plants one shape and comes back green has covered half of the gap. Both claims are
// here, each with the fixture its own half needs.
//
// AND THE FIRST CLAIM IS PROVED AT THE INDEXER'S REPORT, NOT AT `stanzaOf`. The claim says an AUTHOR
// learns, and what an author meets is `conceptFailures`. Asserting that `stanzaOf` now returns
// distinguishable values would be asserting the verb behind the door rather than what the door
// answers — the third state is the MECHANISM, the report is the CONTRACT, and the assertion pair is
// the contrast rather than either half of it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// EVERY ROOT PINNED BEFORE THE MODULES LOAD. `docs.cjs` resolves `CONFIG` as a const at module load,
// so a pin set afterwards reaches nothing and the suite would register a corpus in his real
// `~/.autobot/corpora.json`. The concept root and collection are read per call and pinned anyway, so
// one rule covers all four rather than two rules and a footnote.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "refused-scope-"));
const docsRoot = path.join(scratch, "docs");
fs.mkdirSync(docsRoot, { recursive: true });
process.env.AUTOBOT_CONTEXT_DIR = path.join(scratch, "context");
process.env.AUTOBOT_CORPORA = path.join(scratch, "corpora.json");
process.env.AUTOBOT_DOCUMENTS = path.join(scratch, "documents.json");
process.env.AUTOBOT_CONCEPTS_COLLECTION = "refused-scope-spec";
fs.mkdirSync(process.env.AUTOBOT_CONTEXT_DIR, { recursive: true });

const docs = require("../electron/agents/docs.cjs");
const concepts = require("../electron/agents/concepts.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const CORPUS = "refused-scope-spec";
const stanza = (scope, id) =>
  `# A document\n\nSome prose long enough to be worth cutting, repeated so the chunker has something ` +
  `to do with it. ${"Prose. ".repeat(40)}\n\n<ontology scope="${scope}" label="Fixture" at="1798200000000">\n\n` +
  `<concept id="${id}" label="${id}">\nA body that states what the thing is, at enough length to be a real record.\n\n` +
  `**Why:** because a concept with no body states nothing and the writer refuses it.\n</concept>\n\n</ontology>\n`;

const write = (rel, text) => fs.writeFileSync(path.join(docsRoot, rel), text);
const inStore = (id, scope) => !!concepts.lookup({ id, scope }).found;
const reindex = () => docs.index(CORPUS, { root: docsRoot, glob: "**/*.md" });

// ── FIXTURE A — the document that REGISTERED FIRST. This is claim 2's shape and only claim 2's:
// `declaredBefore` has to hold the source for the retire arm to be reachable at all.
write("registered.md", stanza("project:scratch", "survivor"));
// ── FIXTURE B — the document that NEVER registered, carrying a refused scope from birth. Claim 1's
// shape, and it can never be claim 2's.
write("never-registered.md", stanza("document", "neverland"));
// ── FIXTURE C — the CONTROL, and the half that makes claim 1 a contrast rather than an assertion:
// a document with no stanza at all must stay SILENT, or "reported" means nothing.
write("no-stanza.md", `# Plain\n\n${"Just prose and no ontology block at all. ".repeat(20)}\n`);

console.log("  ..  indexing the fixture corpus");
let r = await reindex();
assert.equal(r.corpus, CORPUS, `the index pass ran: ${JSON.stringify(r).slice(0, 300)}`);
assert.equal(r.files, 3, "all three fixtures were walked");
assert.ok(inStore("survivor", "project:scratch"), "precondition: the good-scope document registered its concept");
ok("precondition — a document with an accepted scope registers, so the retire arm is reachable at all");

// ── CLAIM 1 · AN AUTHOR LEARNS, AND THE CONTRAST IS THE CLAIM ────────────────────────────────────
const failures = r.conceptFailures || [];
const refused = failures.find((f) => String(f.source || "").includes("never-registered"));
assert.ok(refused, `the refused document is reported: ${JSON.stringify(failures)}`);
assert.match(
  refused.why,
  /scope must be system, project:<code> or agent:<slot>/,
  "the report names what WOULD be accepted, not just that something was wrong",
);
assert.match(refused.why, /"document"/, "and names the scope as the author wrote it, so they can find it");
assert.equal(refused.refusedScope, "document", "the scope as written rides beside the sentence");
ok("A REFUSED SCOPE IS REPORTED — with the scope as written and what would have been accepted");

assert.ok(
  !failures.some((f) => String(f.source || "").includes("no-stanza")),
  `a document with NO stanza is not reported: ${JSON.stringify(failures)}`,
);
ok("and a document with no stanza stays SILENT — the contrast is the claim, not either half of it");

assert.ok(!inStore("neverland", "project:scratch"), "a refused document registers nothing, which was never in doubt");
ok("the refused document still registers nothing — refusing is not the same as accepting quietly");

// ── CLAIM 2 · A REFUSAL DOES NOT RETIRE WHAT WAS REGISTERED ──────────────────────────────────────
// The edit an author would actually make: a working scope changed to one the gate does not accept.
// Before the fix this fell into the de-stanza arm and `replaceFrom(source, [])` deleted the record.
console.log("  ..  editing the registered document's scope to one the ladder refuses");
write("registered.md", stanza("document", "survivor"));
r = await reindex();
assert.equal(r.corpus, CORPUS, "the second pass ran");

assert.ok(
  inStore("survivor", "project:scratch"),
  "THE REGISTRATION SURVIVED a refusal — this is the assertion the gap was filed for",
);
ok("A REFUSAL DOES NOT RETIRE — the concept a document registered is still in the store after one");

assert.equal(r.conceptsRetired || 0, 0, `nothing was retired by the refusal (conceptsRetired=${r.conceptsRetired})`);
ok("and the pass reports retiring NOTHING, so the survival is not an accident of a second write");

const refusedAgain = (r.conceptFailures || []).find((f) => String(f.source || "").includes("registered.md"));
assert.ok(refusedAgain, "the now-refused document is reported too, rather than silently keeping its old rows");
ok("the author is told about THIS one as well — surviving is not the same as being fine");

// ── AND THE REMOVAL THAT STILL MUST RETIRE. The fix narrows the arm; it must not disable it. This is
// RFC-093's `c-removing-the-stanza-reverts-the-cuts`, and a guard that protects a refusal by breaking
// a removal has traded one silent wrong for another.
console.log("  ..  removing the stanza outright, which still has to retire");
write("registered.md", `# A document\n\n${"Prose with the stanza gone entirely. ".repeat(20)}\n`);
// back to a good scope first, so the source is in `declaredBefore` for the removal pass
write("registered.md", stanza("project:scratch", "survivor"));
await reindex();
assert.ok(inStore("survivor", "project:scratch"), "re-registered under a good scope before testing removal");
write("registered.md", `# A document\n\n${"Prose with the stanza gone entirely. ".repeat(20)}\n`);
r = await reindex();
assert.ok(!inStore("survivor", "project:scratch"), "A REMOVED STANZA STILL RETIRES — the narrowing did not disable it");
ok("removal still retires — the arm was narrowed to what it was written for, not switched off");

console.log(`\n${n} assertions, all green — G-123: a refused scope is reported, retires nothing, and removal still retires`);
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
process.exit(0);
