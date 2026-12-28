// smoke:concept-docs-door — the cap law's own remedy is reachable from an agent door.
//
// WHAT THIS EXISTS FOR. The cap law refuses a save when too much is tied to one subject, and its
// no-docs branch tells the author to "fold what is tied to that subject into a corpus document and
// point the concept's `docs=` at it". Until this landed, no agent door could do the second half:
// `remember` exposed no `docs`, `concepts` exposed no `docs`, and the coin path hardcoded
// `docs: []`. The ONLY producer of `docs=` was a document stanza — and a stanza declaring an id that
// already exists from a different source adds a SECOND ROW at that address instead of amending the
// one there, because `replaceFrom` keys on `home` rather than on the address. So the law's own
// remedy forced the one act that corrupts the store.
//
// Relayed by buapp-e3 (the agent the law refused, on BUApp's seat) and verified here before anything
// was built: the mechanism by reading `replaceFrom`, and the live population by counting — 136 of
// 292 concepts in the real store carry no home and could therefore never acquire a chapter.
//
// THE CASE THAT MATTERS IS THE ALREADY-COINED ONE, which is why it is pinned first and separately:
// `docs` settable only at coinage would leave the law unfollowable for every concept that already
// exists, which is the entire refused population.
//
// SANDBOXING is context-gate.js's, for its reasons: AUTOBOT_CONTEXT_DIR pins the registry to a temp
// dir, AUTOBOT_CONCEPTS_COLLECTION pins the vector space to a throwaway collection, and every scope
// used here is a throwaway `agent:docs-door-*`. His concepts.json is never read or written.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "concept-docs-door-"));
process.env.AUTOBOT_CONTEXT_DIR = TMP;
process.env.AUTOBOT_CONCEPTS_COLLECTION = "ctx-concepts-docsdoor";
process.env.AUTOBOT_CORPORA = path.join(TMP, "corpora.json");

const concepts = require("../electron/agents/concepts.cjs");
const ctx = require("../electron/agents/context.cjs");

assert.strictEqual(concepts.ROOT(), TMP, "the env pin must win, or this suite runs against his concept store");

const SLOT = `docs-door-${process.pid}`;
const SCOPE = `agent:${SLOT}`;
const scopes = { allowed: ["system", SCOPE], default: SCOPE, by: SLOT, slot: SLOT };
const CHAPTER = "corpus:how-we-work:measuring.md#1 · The POPULATION you scanned";
const SECOND = "corpus:how-we-work:measuring.md#Say what you did not check";

const rowsAt = (id) => concepts.read().filter((r) => r.id === id && r.scope === SCOPE);
const anchor = () => [{ verb: "relates-to", to: `concept:${SCOPE}:docs-door-anchor`, relationship: "what this fixture record is about — an edge to something that already exists" }];

test("docs lands on a concept that was ALREADY COINED — the case the law needs, with no stanza and no second row", async () => {
  // THE WORLD IS BUILT STORE-SIDE AND THE DOOR IS THE PROBE. A coin states one or more anchors —
  // edges to things that already exist, and an edge back at the concept being coined does not count —
  // so a fresh pinned store needs one concept put there directly before any coin can be about
  // anything. context-gate.js builds its fixture the same way and for the same reason. The thing
  // under test is `remember`'s docs parameter, and every assertion below reads the store rather than
  // this helper's return value.
  await concepts.save({ id: "docs-door-anchor", scope: SCOPE, body: "a pre-existing fixture concept, so a coin in this suite has something real to be about." });
  await ctx.remember(scopes, {
    text: "a body for the fixture concept", title: "docs door thing", concept: "docs-door-thing", coin: true, subscribe: "no",
    relations: [{ verb: "relates-to", to: `concept:${SCOPE}:docs-door-anchor`, relationship: "what this fixture record is about, stated so the coin has an anchor that is not itself" }],
  });

  const before = rowsAt("docs-door-thing");
  assert.strictEqual(before.length, 1, "the fixture coined exactly one row");
  assert.deepStrictEqual(before[0].docs, [], "and the coin path left it with no chapter, which is the refused state");
  assert.strictEqual(before[0].home, null, "a coined concept carries no home — that is what makes a stanza the only other producer");

  await ctx.remember(scopes, {
    text: "a second observation, carrying the chapter for a concept that already exists",
    concept: "docs-door-thing", docs: CHAPTER, subscribe: "no", relations: anchor(),
  });

  const after = rowsAt("docs-door-thing");
  // THE ASSERTION THIS SUITE IS FOR. One row, not two — the whole failure a stanza would have caused.
  assert.strictEqual(after.length, 1, "STILL ONE ROW at that address — a stanza would have made it two");
  assert.deepStrictEqual(after[0].docs, [CHAPTER], "the chapter is on the concept, set from an agent door");
  assert.strictEqual(after[0].home, null, "and home is still null: no document declared it, so replaceFrom owns nothing here");
});

test("the edges survive the update — `save` overwrites wholesale, so a partial record would have dropped them", async () => {
  // This is the check behind a claim I made by READING (`normalize` initialises relations to [] and
  // then pushes them back from its input, so the empty literal is an initialiser and not a reset).
  // Reading is how it was established; this is what keeps it true.
  const row = rowsAt("docs-door-thing")[0];
  assert.ok(row, "the fixture concept is there to check");
  const memories = concepts.read().filter((r) => r.scope === SCOPE && r.kind === "memory");
  assert.ok(memories.length >= 2, "both observations are filed as memories");
  assert.ok(
    memories.every((m) => (m.relations || []).some((e) => e.verb === "filed-under")),
    "each still filed under its concept by edge — the docs save did not strip what normalize re-pushes"
  );
  assert.strictEqual(row.kind, "concept", "and the concept is still a concept, not re-kinded by the update");
});

test("several chapters, and a bare string are both accepted — the union in the schema is real", async () => {
  await ctx.remember(scopes, {
    text: "an observation carrying two chapters at once", concept: "docs-door-thing",
    docs: [CHAPTER, SECOND], subscribe: "no", relations: anchor(),
  });
  const row = rowsAt("docs-door-thing")[0];
  assert.deepStrictEqual(row.docs, [CHAPTER, SECOND], "an array sets several");
  assert.strictEqual(rowsAt("docs-door-thing").length, 1, "and still one row");
});

test("THE LAW ITSELF FLIPS BRANCH — which is the point, not the field", async () => {
  // capLaw reads `list(hit.concept.docs)` and branches on `docs.length`: with none it says "nothing
  // has been written up about it" and asks for the fold; with one it names the chapter to amend.
  // That read is the reason a passage→concept edge would NOT have satisfied the law — it never
  // touches this field — so the branch is what this suite has to pin, not the presence of a value.
  const subject = { id: "docs-door-thing", scope: SCOPE };
  const tied = concepts.read().filter((r) => r.scope === SCOPE && r.kind === "memory").length;

  const withDocs = concepts.capLaw(
    { scope: SCOPE, relations: [{ verb: "relates-to", to: `concept:${SCOPE}:docs-door-thing`, relationship: "the subject carrying a chapter" }] },
    { cap: 0 }
  );
  assert.ok(withDocs, `the cap is reachable with ${tied} tied`);
  assert.ok(withDocs.document, "with a chapter set, the refusal NAMES the document to amend");
  assert.match(withDocs.accepts, /amend /, "and tells the author to amend it");

  // The other branch, from a concept that has no chapter — the state every coined concept starts in.
  await concepts.save({ id: "docs-door-bare", scope: SCOPE, body: "a second fixture concept, deliberately left with no chapter." });
  const bare = concepts.capLaw(
    { scope: SCOPE, relations: [{ verb: "relates-to", to: `concept:${SCOPE}:docs-door-bare`, relationship: "the chapterless subject" }] },
    { cap: 0 }
  );
  assert.ok(bare, "the chapterless concept also reaches the cap at 0");
  assert.strictEqual(bare.document, undefined, "with no chapter there is no document to name");
  assert.match(bare.accepts, /write the chapter/, "so it asks for the fold instead — the branch this door exists to let an author leave");
});

test("the SCHEMA names docs — the half that was invisible for a whole slice last time", () => {
  // Slice 2 added `kind`, `relations` and `uses` to the remember FUNCTION and never to this schema,
  // and nothing caught it: the spec called the handler directly and never went through the SDK's
  // validation, so a field the schema does not name silently does not survive a real agent's call.
  // That comment is in context.cjs above this parameter. This is the check it asked for.
  const tools = ctx.toolsFor({ slot: SLOT, projectCode: null });
  const t = tools.find((x) => (x.name || (x.def && x.def.name)) === "remember") || tools[ctx.TOOL_NAMES.indexOf("remember")];
  assert.ok(t, "the remember tool is offered");
  const shape = (t.inputSchema || (t.def && t.def.inputSchema) || t.schema || (t.def && t.def.schema) || {});
  const keys = Object.keys(shape.shape || shape.properties || shape || {});
  assert.ok(keys.includes("docs"), `the schema names docs — it names: ${keys.join(", ")}`);
});

test("cleanup: the pin held, and the one thing it does NOT cover is dropped by hand", async () => {
  // WHAT THE PIN ACTUALLY GUARANTEES, and it is not what my first version of this check asserted.
  // The REGISTRY is the temp dir — asserted at the top of this file, before any require that could
  // read the real one — so "nothing left in his concepts.json" is structural rather than something a
  // purge achieves, and counting rows at this scope afterwards measures the temp store, not his.
  assert.strictEqual(concepts.ROOT(), TMP, "the registry was pinned for the whole run, which is the real guarantee");

  // THE HOLE THE PIN DOES NOT COVER, carried from G-112's own countersignature: vectors.cjs resolves
  // its ROOT independently and does NOT honour AUTOBOT_CONTEXT_DIR, so pinning the context dir pins
  // concepts.json and NOT the vector store. AUTOBOT_CONCEPTS_COLLECTION is what keeps this suite out
  // of his space — into a throwaway collection — and a throwaway collection still has to be dropped,
  // or every run of this suite leaves one behind in his real vector store.
  const vectors = require("../electron/apps/vectors.cjs");
  assert.strictEqual(concepts.COLLECTION(), "ctx-concepts-docsdoor", "the vector space was pinned to a throwaway name");
  try { await vectors.drop(concepts.COLLECTION()); } catch {}

  try { await ctx.purgeAgent(SLOT); } catch {}
  fs.rmSync(TMP, { recursive: true, force: true });
  assert.ok(!fs.existsSync(TMP), "and the temp registry is gone with everything this suite wrote into it");

  // AND THE WORKER HAS TO BE STOPPED OR THE PROCESS NEVER EXITS — the same line context-gate.js and
  // tests/context.js both end with, and I learned why by leaving it out: every assertion above
  // printed `ok` and the run then sat there forever with its summary block unflushed, because
  // `vectors.drop` leaves a live handle. A suite that passes and never exits reads as a hung gate
  // rather than as a failure, which is strictly worse than a red.
  try { require("../electron/apps/vectors.cjs").stop(); } catch {}
});
