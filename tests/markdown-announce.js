// smoke:markdown-announce — RFC-073 §3, THE ANNOUNCE DOOR END TO END (no live sessions).
//
// What this pins: one call registers AND fires off one parse; the emitted event points back at the
// thing (project, path, kind, id, block, line); told= is stamped ONLY for who was actually reached —
// nobody live and no writer means no stamp, so the fire stays visible for the sweep (c30/c32) — and
// the WRITER is stamped without being woken, because its own tool call put the answer there (c31).
import assert from "node:assert";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-announce-"));
process.env.AUTOBOT_DOCUMENTS = path.join(tmp, "documents.json");
process.env.AUTOBOT_PROJECTS = path.join(tmp, "projects.json");
process.env.AUTOBOT_CORPORA = path.join(tmp, "corpora.json"); // read at docs.cjs load — must be set before any require
fs.writeFileSync(path.join(tmp, "corpora.json"), "[]"); // empty by default: only the trigger block adds a registry corpus, and it STUBS index so nothing real embeds
const root = path.join(tmp, "systemview");
fs.mkdirSync(path.join(root, "RFCs"), { recursive: true });
fs.writeFileSync(process.env.AUTOBOT_PROJECTS, JSON.stringify({ systemview: root }));

const sessions = require("../electron/agents/sessions.cjs");
const reg = require("../electron/markdown/registry.cjs");
const { parse } = require("../electron/markdown/parse.cjs");

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

const events = [];
const off = sessions.subscribeAmbient((e) => events.push(e));

const file = path.join(root, "RFCs", "RFC-200-announce.md");
const DOC = [
  "# RFC-200",
  "",
  "::rfc{id=RFC-200}",
  // auto=buapi puts the one member on the immediate lane — this block proves the DELIVERY
  // mechanics; the gate itself (held vs immediate) is proven in its own section below.
  "::members{who=buapi auto=buapi}",
  "",
  ':::approval{ask="Approve RFC-200?" verdict=approved}',
  "the ask",
  ":::",
].join("\n");

console.log("one parse — register and fire");
{
  fs.writeFileSync(file, DOC);
  const r = await sessions.announceDocument(file);
  assert.ok(r.ok && r.registered);
  const row = reg.get("RFC-200");
  assert.ok(row && row.kind === "rfc" && row.state.done);
  ok("the announce door registered the document and its derived state in the same parse (c36's mechanism)");

  const e = events.find((x) => x.kind === "document.updated");
  assert.ok(e, "the fire was emitted");
  assert.strictEqual(e.members, "|buapi|");
  assert.strictEqual(e.docKind, "rfc");
  assert.strictEqual(e.docId, "RFC-200");
  assert.strictEqual(e.block, "approval");
  assert.strictEqual(e.line, 6);
  assert.match(e.summary, /approved — Approve RFC-200\?/);
  ok("the event points back at the thing — project, path, kind, id, block, line, and the block's own summary (c28, c29)");

  assert.ok(!/told=/.test(fs.readFileSync(file, "utf8")));
  assert.strictEqual(r.fired, 0);
  ok("nobody live and no writer → told= NOT stamped; the fire stays owed (c30)");

  events.length = 0;
  await sessions.announceDocument(file);
  assert.ok(events.find((x) => x.kind === "document.updated"));
  ok("…and the next parse fires it again — undelivered is visible, not forgotten (c32's input)");
}

console.log("\nthe writer is stamped, never woken");
{
  events.length = 0;
  const r = await sessions.announceDocument(file, { by: "buapi" });
  assert.strictEqual(r.fired, 1);
  assert.match(fs.readFileSync(file, "utf8").split("\n")[5], /told="?buapi"?/); // canonical=tags: the stamp lands in tag spelling
  ok("the writer's own parse stamps it told — its tool call put the answer there (c31)");

  events.length = 0;
  const again = await sessions.announceDocument(file);
  assert.strictEqual(again.fired, 0);
  assert.ok(!events.find((x) => x.kind === "document.updated"));
  ok("told= covering the audience is silence — parse it a hundred times, one delivery ever (c17, c31)");
}

console.log("\nthe registry is the filter");
{
  const plain = path.join(root, "RFCs", "no-leaf.md");
  fs.writeFileSync(plain, ':::approval{ask="Go?" verdict=approved}\nx\n:::\n\n::members{who=buapi}\n');
  events.length = 0;
  const r = await sessions.announceDocument(plain);
  assert.ok(r.ok && r.registered === false);
  assert.ok(!events.find((x) => x.kind === "document.updated"));
  ok("an unregistered document fires nothing — the lookup said no before any routing (c33's shape)");

  const js = await sessions.announceDocument(path.join(root, "x.js"));
  assert.ok(js.ok && js.skipped);
  ok("anything that is not markdown is skipped without a read");

  // A PATH THAT CANNOT BE READ ANSWERS, AND NAMES WHAT IT COULD NOT READ. Announcing is
  // fire-and-forget at every callsite, so the one thing this must never do is throw into the write
  // or the emit that called it — and `ok:false` with the path in it is what lets a caller that DOES
  // look tell "not a document" from "I could not open it". Carried here when registry.cjs's own
  // `noteFile` was removed: that door answered `{ok:true, registered:false}` for the same input,
  // and the difference between the two was the one thing its tests covered that nothing else did.
  const gone = await sessions.announceDocument(path.join(root, "RFCs", "never-existed.md"));
  assert.strictEqual(gone.ok, false);
  assert.match(gone.error, /cannot read .*never-existed\.md/);
  ok("a path that cannot be read answers with the reason instead of throwing into the caller");

  const prose = path.join(root, "RFCs", "notes.md");
  fs.writeFileSync(prose, "# Notes\n\nNo leaf anywhere.\n");
  const cheap = await sessions.announceDocument(prose);
  assert.ok(cheap.ok && cheap.registered === false && cheap.parsed === false);
  ok("an unknown document with no leaf in its head costs a lookup and a head-read — NO parse (c33)");
}

console.log("\nthe sweep re-announces what the registry knows");
{
  // RFC-200 is covered; add a second fire to it (a claim mark) and sweep with a writer nowhere —
  // the sweep emits it, stamps nothing, and a later writer-parse closes it.
  fs.appendFileSync(file, "\n::claim[it registers → a row]{id=c1 state=met by=sv at=1 subscribe=buapi}\n");
  events.length = 0;
  await sessions.sweepDocuments();
  const e = events.find((x) => x.kind === "document.updated" && x.block === "claim");
  assert.ok(e, "the sweep found the new fire off the registry alone");
  assert.match(e.summary, /c1 met/);
  ok("a session-start sweep parses registered documents and emits what is still owed (c32)");
}

console.log("\nthe sweep is shared, skips the unchanged, and cools down (his boot stall, 2026-12-12)");
{
  // Eleven opens at boot used to mean eleven full sweeps — ~2,200 parses on the main process
  // while he waited on the cursor. One sweep per burst; a repeat inside the cooldown says so.
  const again = await sessions.sweepDocuments();
  assert.strictEqual(again.skipped, "cooldown", "a sweep moments after the last is refused, not repeated");
  ok("a second sweep inside the cooldown is skipped — one sweep serves the boot burst");

  // force bypasses the cooldown but the mtime memo still skips every file this process already
  // parsed — the re-init case: later sweeps cost only what actually changed.
  const forced = await sessions.sweepDocuments({ force: true });
  assert.ok(forced.unchanged > 0, "unchanged documents are skipped by the mtime memo");
  assert.strictEqual(forced.parsed, 0, "nothing moved on disk, so nothing re-parses");
  fs.appendFileSync(file, "\n::claim[swept again → parsed again]{id=c2 subscribe=buapi}\n");
  const after = await sessions.sweepDocuments({ force: true });
  assert.strictEqual(after.parsed, 1, "only the file that moved pays a parse");
  ok("a forced sweep re-parses exactly what changed — a re-init stops costing 199 parses");
}

console.log("\nthe gate — a plain member's fires wait for the press");
{
  // His ruling, 2026-11-06: a plain member is the human-gated path. The decision lands in the
  // document either way — delivery is what waits.
  const gated = path.join(root, "RFCs", "RFC-202-managed.md");
  fs.writeFileSync(gated, [
    "# RFC-202",
    "",
    "::rfc{id=RFC-202}",
    "::members{who=buapi}",
    "",
    ':::approval{ask="Ship RFC-202?" verdict=approved}',
    "the ask",
    ":::",
  ].join("\n"));
  events.length = 0;
  const r = await sessions.announceDocument(gated);
  assert.ok(r.ok && r.registered);
  assert.ok(!events.find((x) => x.kind === "document.updated"));
  assert.ok(!/told=/.test(fs.readFileSync(gated, "utf8")));
  ok("a managed document stays QUIET — the decision is recorded, no member is woken, nothing is stamped");

  const held = await sessions.documentFires(gated);
  assert.ok(held.ok && held.fires.length === 1);
  assert.deepStrictEqual(held.fires[0].pending, []);
  assert.deepStrictEqual(held.fires[0].held, ["buapi"]);
  ok("the fires door shows the held lane — what the pin renders, one definition, fetched not re-derived");

  events.length = 0;
  const rel = await sessions.releaseDocumentFires(gated);
  const e = events.find((x) => x.kind === "document.updated");
  assert.ok(e && e.members === "|buapi|" && e.block === "approval");
  assert.ok(rel.ok && rel.released === 0 && rel.held === 1);
  assert.ok(!/told=/.test(fs.readFileSync(gated, "utf8")));
  ok("the press releases: the event goes out to the held member — nobody live, so told= stays unstamped and the fire stays owed");

  const narrow = await sessions.releaseDocumentFires(gated, { member: "nobody-here" });
  assert.ok(narrow.ok && narrow.released === 0 && narrow.held === 0);
  ok("a narrowed release touches only the named member's lane");

  // the writer is never owed its own decision, whichever lane membership put it in
  const byWriter = path.join(root, "RFCs", "RFC-203-writer.md");
  fs.writeFileSync(byWriter, [
    "::rfc{id=RFC-203}",
    "::members{who=buapi}",
    "",
    ':::approval{ask="Go?" verdict=approved}',
    "x",
    ":::",
  ].join("\n"));
  const w = await sessions.announceDocument(byWriter, { by: "buapi" });
  assert.ok(w.ok && w.fired === 1);
  assert.match(fs.readFileSync(byWriter, "utf8"), /told="?buapi"?/);
  ok("the writer's own parse stamps a HELD member told — its tool call put the answer there (c31 crosses the gate)");
}

console.log("\nthe doc-registry keeps itself current off the same parse");
{
  // The registry was chosen as the corpus feed precisely so nobody re-indexes by hand: the one
  // moment a registered document changes is this parse, so a registry-fed corpus covering the
  // project is re-indexed HERE, fire-and-forget. Real embedding needs the model (docs.js swaps a
  // vector double in to assert chunks; this suite does not), so what this pins is the TRIGGER —
  // that the save calls index() for the covering corpus and skips corpora of other projects. The
  // embedding itself is docs.js's 81 assertions.
  const docsEngine = require("../electron/agents/docs.cjs");
  fs.writeFileSync(
    process.env.AUTOBOT_CORPORA,
    JSON.stringify([
      { name: "sv-reg", kind: "working", registry: "systemview" },
      { name: "other-reg", kind: "working", registry: "someone-else" },
    ]),
  );
  const asked = [];
  const realIndex = docsEngine.index;
  docsEngine.index = (name, opts) => { asked.push(name); return Promise.resolve({ ok: true }); };
  // THE TRIGGER IS DEBOUNCED — one trailing pass per project, not one per parse. The startup sweep
  // re-announces every registered row for every resuming session, and the per-parse version was ~27
  // racing hash passes on the main process at the moment he clicks the tab (his report, the hour it
  // armed). So the pin is now TWO assertions: a burst of parses asks ONCE, and it still asks only the
  // covering corpus. The seam shortens the trailing window the way __setIdleTick shortens the tick.
  sessions.__setRegistryReindexMs(20);
  const probe = path.join(root, "RFCs", "RFC-204-current.md");
  fs.writeFileSync(probe, "# RFC-204\n\n::rfc{id=RFC-204}\n\nthe freshly registered design body.\n");
  await sessions.announceDocument(probe);
  await sessions.announceDocument(probe); // the burst — a sweep hits the same rows again
  await sessions.announceDocument(probe);
  assert.equal(asked.length, 0, "nothing indexes inside the burst — the pass is trailing");
  await new Promise((r) => setTimeout(r, 120)); // past the shortened window
  docsEngine.index = realIndex;
  assert.deepEqual(asked, ["sv-reg"], "one pass, for the covering corpus alone — the burst coalesced");
  assert.ok(!asked.includes("other-reg"), "and another project's corpus was left alone");
  ok("a burst of registered saves re-indexes the covering corpus ONCE, trailing — and only that corpus (his design, minus the startup storm)");
  fs.writeFileSync(process.env.AUTOBOT_CORPORA, "[]"); // later announce calls must not spawn a real index with no vector double
}

console.log("\nmarkBlock — the agent's door, with its rules");
{
  const doc = path.join(root, "RFCs", "RFC-201-marks.md");
  fs.writeFileSync(doc, [
    "# RFC-201",
    "",
    "::rfc{id=RFC-201}",
    "::members{who=buapi}",
    "",
    "::claim[open the list → rows]{id=c1}",
    "",
    ":::objective{id=O1 owner=buapi state=open}",
    "the work",
    ":::",
  ].join("\n"));
  await sessions.announceDocument(doc);

  const bare = await sessions.markBlock(doc, 6, { state: "met" }, "buapi");
  assert.ok(!bare.ok && /refused: a claim marked without note=/.test(bare.error));
  assert.ok(!/state="?met"?/.test(fs.readFileSync(doc, "utf8")));
  ok("a claim mark without note= is REFUSED by the verb, and nothing was written (c35)");

  events.length = 0;
  const marked = await sessions.markBlock(doc, 6, { state: "met", note: "ran it; saw the row" }, "buapi");
  assert.ok(marked.ok && marked.marked === "claim");
  const line6 = fs.readFileSync(doc, "utf8").split("\n")[5];
  assert.match(line6, /state="?met"? by="?buapi"? at="?\d+"? note=.ran it; saw the row./);
  assert.match(line6, /told="?buapi"?/);
  ok("a proper mark lands state= by=<caller> at= note= in ONE write, and the fire stamped the writer told (c35)");

  const obj = await sessions.markBlock(doc, 8, { state: "done" }, "buapi");
  assert.ok(obj.ok && obj.marked === "objective");
  assert.match(fs.readFileSync(doc, "utf8").split("\n")[7], /state="?done"?/); // canonical=tags
  ok("an objective moves through the same door — the move IS the announcement");

  // A NEW MARK CLEARS THE RECEIPT — told= is per-decision, not per-block. Without this, whoever
  // heard the first mark could never hear a changed one: the stale stamp read as fully delivered
  // forever (measured live 2026-11-06 — after one release, no press on a block reached anybody).
  const remark = await sessions.markBlock(doc, 6, { state: "unmet", note: "it regressed" }, "systemview");
  assert.ok(remark.ok);
  const reline = fs.readFileSync(doc, "utf8").split("\n")[5];
  assert.match(reline, /state="?unmet"?/);
  assert.ok(!/told="?buapi"?/.test(reline), "the old audience is owed the NEW decision");
  ok("re-marking clears told= — whoever heard the old state is owed the new one (the receipt is per-decision)");

  const prose = await sessions.markBlock(doc, 2, { state: "met", note: "x" }, "buapi");
  assert.ok(!prose.ok && /nothing to mark/.test(prose.error));
  ok("a line holding neither block refuses — the verb cannot write into prose");

  // A CLAIM GROWN A PROOF FOLD IS STILL A CLAIM. The doctrine grows `::claim` to a `::::claim`
  // container the moment it carries evidence — and the two-colon matcher refused exactly those,
  // so the better a claim got, the deader the door (found marking RFC-076's c19/c20/c22, each
  // standing right there with its proof folded in, the verb answering "nothing to mark").
  const grown = path.join(tmp, "grown.md");
  fs.writeFileSync(grown, [
    "# a plan",
    "",
    "::rfc{id=RFC-202}",
    "::members{who=buapi}",
    "",
    "::::claim[the grown one]{id=c1}",
    ":::cmd",
    "echo proof",
    ":::",
    "::::",
  ].join("\n"));
  await sessions.announceDocument(grown);
  const container = await sessions.markBlock(grown, 6, { state: "met", note: "ran it; saw it" }, "buapi");
  assert.ok(container.ok && container.marked === "claim", container.error || "");
  assert.match(fs.readFileSync(grown, "utf8").split("\n")[5], /state="?met"? by="?buapi"?/);
  ok("a ::::claim container marks through the same door — growing the proof fold cannot kill the verb");

  // A REVIEWER AGREEING MUST NOT EAT THE MARKER'S WORDS. by= is a |-list and the press treats a
  // press-on-the-standing-state as a signature; this door wrote by= flat, so a named reviewer
  // agreeing replaced the marker's name, at= and note=. Found 2026-11-08 countersigning RFC-078
  // c13/c14 — the door did not refuse, it would have overwritten.
  const signed = path.join(tmp, "countersign.md");
  fs.writeFileSync(signed, [
    "# a plan",
    "",
    "::rfc{id=RFC-203}",
    "::members{who=buapi}",
    "",
    '::claim[the reviewed one]{id=c1 reviewers=autobot state=met by=buapi at=1700000000000 note="ran it; saw state=met in the row" told=buapi|autobot}',
  ].join("\n"));
  await sessions.announceDocument(signed);
  const before = fs.readFileSync(signed, "utf8").split("\n")[5];

  const cs = await sessions.markBlock(signed, 6, { state: "met" }, "autobot");
  assert.ok(cs.ok && cs.countersigned === true, cs.error || "the agreement was not read as a countersign");
  assert.equal(cs.by, "buapi|autobot");
  const after = fs.readFileSync(signed, "utf8").split("\n")[5];
  assert.match(after, /by="?buapi\|autobot"?/);
  assert.equal(
    after.replace('by="buapi|autobot"', 'by="buapi"').replace("by=buapi|autobot", "by=buapi"),
    before,
    "a countersign moves the by= list and NOTHING else — not at=, not note=, not told=",
  );
  ok("a reviewer agreeing with a standing mark COUNTERSIGNS — by= gains the name, the marker's at=, note= and told= are untouched");

  // The note=-bearing regex trap this door used to be one line away from: the standing note says
  // `state=met` in its prose, so a naive scan of the row would have read the state off the note.
  assert.ok(/note="ran it; saw state=met in the row"/.test(after), "the note survived the write verbatim");
  ok("and the standing note quoting `state=met` did not confuse the reader — the bag is tokenized, never regexed");

  const twice = await sessions.markBlock(signed, 6, { state: "met" }, "autobot");
  assert.ok(twice.ok && twice.changed === false && /already signs/.test(twice.already || ""));
  assert.equal(fs.readFileSync(signed, "utf8").split("\n")[5], after, "signing twice wrote nothing");
  ok("signing a mark you already sign is an idempotent answer, not a second name and not a toggle");

  {
    // RE-SIGNING IS IDEMPOTENT; THE ACCOUNT IS NOT. A `note=` passed with a re-sign used to be
    // dropped on the floor with NOTHING SAID — the tool answered "already signs this mark" and a
    // reviewer's finding evaporated. Reported 2026-12-13 by BUStudio, who caught it only by grepping
    // the file for their own text and getting zero: an EARLIER SESSION of theirs had signed the
    // claim, so the second session's verification, with a real finding in it, had nowhere to go at
    // all. The success line and the silent discard were indistinguishable, which is the same disease
    // G-77 is about — and the slot built for G-77 answers this too.
    const blocksNow = async () => await parse(fs.readFileSync(signed, "utf8"));
    const claimNow = async () => (await blocksNow()).find((b) => b.name === "claim" && b.attrs.id === "c1");
    const reviewsOn = async (who) =>
      (await blocksNow()).filter((b) => b.name === "review" && b.attrs.by === who);
    // THE CONTRACT IS THE CLAIM'S CONTENT, NOT ITS BYTES. This fixture's claim is a ONE-LINE LEAF, so
    // writing a child necessarily GROWS it into a container and rewrites the opener — the statement
    // moves from trailing text into `label=`, which is where the tag grammar reads a label from
    // either way. Asserting the raw line unchanged would therefore forbid the retrofit RFC-075 exists
    // to do. What must not move is every attribute and the statement itself.
    const before = await claimNow();
    const acct = await sessions.markBlock(signed, 6, { state: "met", note: "re-ran it against the live tree; the guard holds" }, "autobot");
    assert.ok(acct.ok && /already signs/.test(acct.already || ""), "the signature is still reported as already standing");
    assert.ok(/written as a review child/.test(acct.reviewWritten || ""), "a re-sign carrying an account must say where it went");
    const after2 = await claimNow();
    for (const k of ["by", "note", "at", "state", "reviewers", "told"])
      assert.strictEqual(after2.attrs[k], before.attrs[k], `a re-sign must not move the claim's ${k}=`);
    assert.strictEqual(after2.label, before.label, "and the claim's own statement must survive the retrofit");
    assert.strictEqual((await reviewsOn("autobot")).length, 1, "the account is in the claim's fold");

    // SAYING THE SAME THING TWICE DOES NOT STACK — matched on signer AND body, so a reviewer who
    // re-runs the same check and reaches the same conclusion is TOLD their account already stands
    // rather than silently no-op'd a second time.
    const again = await sessions.markBlock(signed, 6, { state: "met", note: "re-ran it against the live tree; the guard holds" }, "autobot");
    assert.ok(/already in the claim's fold/.test(again.already || ""), `a repeat must say so: ${JSON.stringify(again)}`);
    assert.strictEqual(again.changed, false, "a repeat writes nothing");
    assert.strictEqual((await reviewsOn("autobot")).length, 1, "and stacks no second identical block");

    // A SECOND, DIFFERENT FINDING IS OWED ITS OWN BLOCK — the match is on what was said, never on
    // "a review by this agent exists".
    await sessions.markBlock(signed, 6, { state: "met", note: "scope NOT covered: the release path" }, "autobot");
    assert.strictEqual((await reviewsOn("autobot")).length, 2, "a different finding gets its own block");

    // AND A RE-SIGN WITH NO NOTE IS STILL THE PLAIN NO-OP. Silence is not a review.
    const quiet = await sessions.markBlock(signed, 6, { state: "met" }, "autobot");
    assert.strictEqual(quiet.changed, false, "no note, no write");
    assert.ok(!quiet.reviewWritten, "and nothing claimed to be written");
    assert.strictEqual((await reviewsOn("autobot")).length, 2, "no empty block appeared");
    ok("a re-sign CARRYING an account writes it, says where it went, never stacks a repeat, and never touches the claim's line");
  }

  {
    // THE SOLE SIGNER IS NOT A SECOND READER OF ITS OWN CLAIM. The rule the branch above enforces —
    // a countersign never rewrites the standing note — exists because that note is SOMEBODY ELSE'S
    // statement. With exactly one signer there is no somebody else, and refusing the refresh left an
    // author who learns more about their own claim with no door at all.
    //
    // Measured 2026-12-18 on BUApp's RFC-54 `c-a-game-survives-a-deleted-player` (experiential, so
    // shown evidence IS the proof): its note read "Device walk with his eye: pending the walkthrough"
    // while four photographs of that walk sat in the claim's own fold. The document UNDER-claimed its
    // own evidence, which nothing judges — no checker looks for a note that is too pessimistic — and
    // `note=` is the half that travels, since the registry row and the claims bar surface it.
    //
    // AND THE DOOR'S ABSENCE IS THE COST RATHER THAN THE AUTHOR'S CARE: the note was eventually
    // repaired with `at=` UNMOVED, and no door writes a note without moving `at=`. That line was
    // hand-edited — the one thing the one-writer rule exists to prevent, reached for because the door
    // refused. A missing door does not stop the write, it relocates it somewhere nothing checks.
    const solo = path.join(tmp, "solo.md");
    fs.writeFileSync(
      solo,
      [
        "# RFC", "", '<rfc id="RFC-SOLO" kind="rfc"/>', "",
        '<claim label="S" id="c-solo" kind="experiential" state="met" by="autobot" at="1700000000000" note="Device walk with his eye: pending the walkthrough.">',
        "</claim>", "",
      ].join("\n"),
    );
    const claimIn = async (f) => (await parse(fs.readFileSync(f, "utf8"))).find((b) => b.name === "claim");

    const r = await sessions.markBlock(solo, 5, { state: "met", note: "DEVICE WALK DONE — four photographs under the walkthrough." }, "autobot");
    assert.ok(r.ok && /only signer/.test(r.refreshed || ""), `the sole signer's own account must refresh: ${JSON.stringify(r)}`);
    assert.ok(!r.reviewWritten, "and it is NOT filed as a review — there is no second reader here");
    const c = await claimIn(solo);
    assert.match(String(c.attrs.note), /DEVICE WALK DONE/, "note= carries the fresh account");
    assert.ok(Number(c.attrs.at) > 1700000000000, "at= moves with it, exactly as a flip already does");
    assert.strictEqual(c.attrs.by, "autobot", "the signature stands and gains no second name");
    assert.strictEqual(c.attrs.state, "met", "and the state does not move");
    assert.ok(!c.attrs.told, "a changed account clears the receipt — whoever heard the old note has not heard this");
    assert.strictEqual((await parse(fs.readFileSync(solo, "utf8"))).filter((b) => b.name === "review").length, 0, "no review child");

    // SEVERAL SIGNERS IS STILL G-15's OPEN QUESTION, and is deliberately untouched: with two names in
    // `by=` nothing in the document says whose account `note=` is, so refreshing it could overwrite
    // the other signer's words. Pinned so a future change to this branch is a DECISION and not a slip.
    const pair = path.join(tmp, "pair.md");
    fs.writeFileSync(solo === pair ? solo : pair, fs.readFileSync(solo, "utf8").replace('by="autobot"', 'by="autobot|buapi"').replace(/note="[^"]*"/, 'note="the standing account."'));
    const r2 = await sessions.markBlock(pair, 5, { state: "met", note: "a second look" }, "autobot");
    assert.ok(/already signs/.test(r2.already || ""), "with a co-signer it is still a countersign");
    assert.ok(r2.reviewWritten, "and the account still goes to the review child");
    assert.match(String((await claimIn(pair)).attrs.note), /the standing account/, "the shared note must NOT move — G-15 owns that call");
    ok("the SOLE signer refreshes its own note= and at=; with a co-signer the shared note is still frozen");
  }

  // A COUNTERSIGNING REVIEWER CAN NOW SAY WHY (G-77). The note is not written into the author's
  // `note=` — that is still theirs and still must not move — it is written as a `review` CHILD of
  // the claim, where a later reader of that claim meets it beside the proof. The old behaviour this
  // replaces was worse than it read: the note was refused with an advisory to "say yours in the
  // document's thread", and no door opens a thread on an RFC. Two agents countersigning two
  // different buAPI RFCs each hit that wall and hand-wrote their scope into the prose instead.
  const withNote = await sessions.markBlock(signed, 6, { state: "met", note: "I checked it too" }, "systemview");
  assert.ok(withNote.ok && withNote.countersigned, withNote.error || "the countersign itself must still work");
  assert.ok(/written as a review child/.test(withNote.reviewWritten || ""), "the door must say where the account went");
  assert.ok(!withNote.noteNotWritten, "the refusal is retired — an account that lands is not an account refused");
  {
    const src = fs.readFileSync(signed, "utf8");
    const blocks = await parse(src);
    // FOUND BY SIGNER, NOT BY POSITION. The claim already carries autobot's re-sign accounts from the
    // block above, and `find(b => b.name === "review")` would hand back the first of those — an
    // assertion that passes or fails on who happened to write earlier in the file is not an
    // assertion about this countersign at all.
    const mine = blocks.filter((b) => b.name === "review" && b.attrs.by === "systemview");
    assert.strictEqual(mine.length, 1, "exactly one account from this countersign, carrying the REVIEWER's name");
    const review = mine[0];
    assert.ok(Number(review.attrs.at) > 0, "the account is stamped with the moment it was written");
    assert.ok(review.src.includes("I checked it too"), "the reasoning is the block's body");
    // AND THE AUTHOR'S ACCOUNT IS STILL THE AUTHOR'S. This was always the right half and is the one
    // thing the new slot must not have cost.
    assert.ok(/note=.ran it; saw state=met in the row./.test(src.split("\n")[5]), "the standing note= must not move");
  }

  // AND THE TOOL MUST SAY IT. The door composed this advisory from the day countersigning worked
  // and the mark tool discarded it, answering "marked the claim on line N met" either way — so an
  // agent that countersigned with a note believed its account landed when nothing was written.
  // Found 2026-11-09 by manager doing exactly that. The answer now carries every field the door
  // returns, asserted from source because the tool's text is composed in another module.
  const toolSrc = fs.readFileSync(new URL("../electron/agents/systemview.cjs", import.meta.url), "utf8");
  const mark = /const r = await markBlock\(abs, line[\s\S]*?return text\(said\.join\(" — "\)\);/.exec(toolSrc);
  assert.ok(mark, "the mark tool composes its answer from the door's result");
  for (const field of ["countersigned", "already", "reviewWritten", "reviewNotWritten", "fired"])
    assert.ok(new RegExp(`r\\.${field}`).test(mark[0]), `the mark tool says r.${field} rather than discarding it`);
  ok("a note passed WITH a countersign lands as a review child of the claim — the author's note= untouched, and the tool says where it went");

  // A FLIP NEVER EATS A SIGNATURE — the press stashes the outgoing state's signers and restores
  // them when that state returns (his: "why did yours go away just because I said unmet?"), and
  // two doors with different signature semantics on one grammar is the drift this mirrors away.
  const flipped = await sessions.markBlock(signed, 6, { state: "unmet", note: "it regressed under me" }, "systemview");
  assert.ok(flipped.ok && !flipped.countersigned, flipped.error || "");
  const fline = fs.readFileSync(signed, "utf8").split("\n")[5];
  assert.match(fline, /state="?unmet"?/);
  assert.match(fline, /by="?systemview\b/);
  assert.match(fline, /metBy="?buapi\|autobot"?/);
  assert.match(fline, /note="it regressed under me"/);
  assert.ok(!/told=/.test(fline), "a flip is a new decision — the receipt clears");
  ok("a FLIP stashes the outgoing state's signers in metBy= and stands under the flipper's name alone — the mark moves, the signatures are kept");

  const back = await sessions.markBlock(signed, 6, { state: "met", note: "fixed, and I watched it pass" }, "systemview");
  assert.ok(back.ok && !back.countersigned, back.error || "");
  const bline = fs.readFileSync(signed, "utf8").split("\n")[5];
  assert.match(bline, /state="?met"?/);
  assert.match(bline, /by="?buapi\|autobot\|systemview"?/);
  assert.ok(!/metBy=/.test(bline), "the stash emptied into by= — leaving it would double every name");
  assert.ok(!/unmetBy=/.test(bline), "the only unmet signature was the caller's own — stashing yourself is not a signature to keep");
  ok("flipping BACK restores the stashed signatures into by= and clears the stash — buapi and autobot never signed anything twice and never lost their names");
}

console.log("a lifted leaf takes its row — THROUGH THIS DOOR, which is where the gate was");
{
  // THE BUG: this door called `registerParsed` only when the parse found a registration, so a file
  // that STOPPED declaring itself never reached the one function that tears its rows down. The
  // teardown was correct and unreachable. Measured 2026-11-10: nine deregistered fixtures answered
  // registry() as real, flagged STALE, with nothing able to finish the job.
  //
  // IT HAS TO BE ASSERTED HERE AND NOT IN tests/registry.js. A case calling `registerParsed`
  // directly passes with the gate restored, because the gate is in THIS function — proved by
  // mutation the same day. The test has to come through the door the shell uses.
  // A FRESH id (RFC-210): RFC-201 is already live from the marks block above and its fixture is
  // still on disk, which is now correctly a COLLISION (G-59) rather than a silent re-registration.
  const lifted = path.join(root, "RFCs", "RFC-210-leaf-lifted.md");
  fs.writeFileSync(lifted, ["# RFC-210", "", "::rfc{id=RFC-210}", "", "body"].join("\n"));
  const on = await sessions.announceDocument(lifted);
  assert.ok(on.ok && on.registered, "with a leaf, the door registers it");
  assert.ok(reg.get("RFC-210"), "and the row is there");

  // Parked off line-start, the way the proof fixtures park theirs, so nothing parses it as a leaf.
  fs.writeFileSync(lifted, ["# RFC-210", "", "<!-- parked: ::rfc{id=RFC-210} -->", "", "body"].join("\n"));
  const off2 = await sessions.announceDocument(lifted);
  assert.ok(off2.ok, "the door still answers for a document that now claims nothing");
  assert.equal(off2.registered, false, "and says it registered nothing");
  assert.equal(reg.get("RFC-210"), undefined, "THE ROW IS GONE — the identity left, so the row did");

  // Reversible: the park is verbatim, so putting the line back restores the document unchanged.
  fs.writeFileSync(lifted, ["# RFC-210", "", "::rfc{id=RFC-210}", "", "body"].join("\n"));
  await sessions.announceDocument(lifted);
  assert.ok(reg.get("RFC-210"), "putting the leaf back re-registers it");
  reg.remove("RFC-210");
  fs.rmSync(lifted, { force: true });
  ok("a lifted leaf takes its row with it through the announce door, and restoring it re-registers");
}

// ─── `document.changed` — THE REGISTRY ANNOUNCES ITSELF (2026-11-13) ───────────────────────────
//
// His design: the hook does not fire because something NEEDS a claim; it fires because something
// CHANGED, and the `when` does the selecting. So one dumb event for every kind, and everything a
// hook wants to ask lives in the condition — which is why the PRIOR state has to travel with the
// new one. Without `was`, every condition is a level test and re-fires forever.
console.log("\ndocument.changed — one dumb event, and the `when` does the selecting");
{
  const gapFile = path.join(root, "gaps", "G-900.md");
  fs.mkdirSync(path.dirname(gapFile), { recursive: true });
  const changed = () => events.filter((x) => x.kind === "document.changed");
  const since = () => { const n = changed().length; return () => changed().slice(n); };

  // FIRST REGISTRATION.
  let next = since();
  fs.writeFileSync(gapFile, "::gap{id=G-900}\n\nthe thing is broken\n");
  await sessions.announceDocument(gapFile, { by: "buapi" });
  let [e] = next();
  assert.ok(e, "a first registration is a change");
  assert.strictEqual(e.first, true, "…and says so, so a hook can ask for new documents only");
  assert.strictEqual(e.docKind, "gap", "the document's kind is on the event — the envelope's own `kind` is taken");
  assert.strictEqual(e.by, "buapi", "and who wrote it travels, so a hook can skip its own writes");
  assert.strictEqual(e.gone, false);
  ok("a document registering for the first time fires, and the event says it is the first");

  // A RE-PARSE THAT MOVED NOTHING IS NOT A CHANGE. This is the one that keeps a cold start from
  // waking every hook in the system: the startup sweep re-announces every registered row for
  // every resuming session.
  next = since();
  await sessions.announceDocument(gapFile, { by: "buapi" });
  assert.strictEqual(next().length, 0, "re-announcing an unchanged document fires nothing");
  ok("an unchanged re-parse is silent — the startup sweep cannot wake every hook in the system");

  // A STATE CHANGE, WITH THE PRIOR BESIDE IT. This is the whole reason the event is usable.
  next = since();
  fs.writeFileSync(
    gapFile,
    "::gap{id=G-900 resolved=2026-11-13}\n\nthe thing is broken\n\n::::claim[it works now]{id=g1}\n\n:::cmd\nnode x.js\n:::\n::::\n",
  );
  await sessions.announceDocument(gapFile, { by: "systemview-test" });
  [e] = next();
  assert.ok(e, "a state change fires");
  assert.strictEqual(e.state.done, true);
  assert.strictEqual(e.was.done, false, "the PRIOR state travels with it — this is what makes a transition expressible");
  assert.match(e.changed, /\|done\|/, "and `changed` names the keys that moved, pipe-wrapped so one matches exactly");
  ok("a state change carries what it WAS, so `{state.done: true, was.done: false}` is 'just became done'");

  // AND THE CONDITION LANGUAGE ALREADY EXPRESSES IT — no new operator, no `rate:` papering over a
  // level test. Asserted through the real matcher rather than by reading the event by eye.
  const hooks = require("../electron/agents/hooks.cjs");
  const transition = { docKind: "gap", "state.done": true, "was.done": false };
  const level = { docKind: "gap", "state.done": true };
  assert.strictEqual(hooks.matchesWhen(transition, e), true, "the transition matches the moment it happened");
  assert.strictEqual(hooks.matchesWhen(level, e), true, "and so does the level test, on this one event");

  // The difference shows on the NEXT write: an unrelated edit to an already-done document.
  next = since();
  fs.writeFileSync(
    gapFile,
    "::gap{id=G-900 resolved=2026-11-13}\n\nthe thing is broken, with more detail\n\n::::claim[it works now]{id=g1}\n\n:::cmd\nnode x.js\n:::\n::::\n\n::claim[and this too]{id=g2}\n",
  );
  await sessions.announceDocument(gapFile, { by: "systemview-test" });
  const later = next()[0];
  assert.ok(later, "the later edit did move the row, so it fires");
  assert.strictEqual(hooks.matchesWhen(level, later), true, "the LEVEL test matches again — it would nudge about a week-old resolution");
  assert.strictEqual(hooks.matchesWhen(transition, later), false, "the TRANSITION does not: it already became done, and it is not becoming done again");
  ok("a transition fires once where a level test fires forever — the reason the prior state travels");

  // DEREGISTRATION: the leaf lifted out. The row goes away and the event says so, rather than the
  // document simply going quiet — which is indistinguishable from nothing happening.
  next = since();
  fs.writeFileSync(gapFile, "just prose now, no leaf\n");
  await sessions.announceDocument(gapFile, { by: "systemview-test" });
  const bye = next()[0];
  assert.ok(bye, "a document that stops declaring itself is a change");
  assert.strictEqual(bye.gone, true, "…and the event says the row went away");
  assert.strictEqual(bye.was.done, true, "…carrying what it was, so a hook can tell a resolved gap being un-filed from an open one");
  ok("deregistration fires too — a row going away is a change, not a silence");
}

off();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${n} assertions held — the announce door`);
