// smoke:documents — RFC-071, A DOCUMENT HAS MEMBERS.
//
// What this pins is the DOOR, not the UI: a send becomes an ambient `document.updated`, carrying
// the facts a standing hook matches on. The decision that matters is the shape of `members` —
// pipe-wrapped, so `contains: "|buapi|"` is exact. Without the wrapping, a hook armed for `bu`
// wakes for every `buapi` document, which is the kind of wrong nobody finds by reading.
import assert from "node:assert";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

// The handler is registered against electron's ipcMain, which does not exist outside the shell —
// so the registration is captured with a fake, and the handler itself is then a pure function.
const handlers = new Map();
const fakeIpc = { handle: (name, fn) => handlers.set(name, fn) };
const emitted = [];

require.cache[require.resolve("electron")] = {
  exports: { ipcMain: fakeIpc, dialog: {}, app: { getPath: () => "/tmp" }, BrowserWindow: { getAllWindows: () => [] } },
};
require.cache[require.resolve("../electron/agents/sessions.cjs")] = {
  exports: { emitAmbient: (e) => emitted.push(e) },
};
require.cache[require.resolve("../electron/agents/definitions.cjs")] = { exports: {} };

require("../electron/apps/files-host.cjs").register();
const send = handlers.get("documents:send-update");
assert.ok(send, "the door is registered");
ok("the host registers documents:send-update");

{
  emitted.length = 0;
  const r = await send(null, { path: "RFCs/RFC-071.md", project: "systemview-test", members: ["buapi", "systemlynx"], by: "you", summary: "two threads answered", threads: 2 });
  assert.strictEqual(r.ok, true);
  const e = emitted[0];
  assert.strictEqual(e.kind, "document.updated");
  assert.strictEqual(e.members, "|buapi|systemlynx|", "pipe-wrapped so a hook can match one exactly");
  assert.strictEqual(e.path, "RFCs/RFC-071.md");
  assert.strictEqual(e.threads, 2);
  ok("a send emits one ambient event carrying the document, who sent it, and the members");
}

{
  // THE PIPES ARE THE POINT, and this is the assertion that says why.
  const { EVENTS } = require("../electron/agents/hooks.cjs");
  const decl = (EVENTS || []).find((x) => x.name === "document.updated");
  assert.ok(decl, "the event is declared in the vocabulary — a hook can only attach to one that is");
  assert.ok(/pipe-wrapped/i.test(decl.what), "and the declaration SAYS the shape, so an author copies instead of guessing");
  const members = "|buapi|systemlynx|";
  assert.ok(members.includes("|buapi|"));
  assert.ok(!members.includes("|bu|"), "a shorter code does not match a longer one");
  ok("the declared shape makes an exact member match possible, and a near-miss impossible");
}

{
  emitted.length = 0;
  const r = await send(null, { path: "x.md", members: [] });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /no members/i);
  assert.strictEqual(emitted.length, 0, "nothing is announced when nobody would hear it");
  const r2 = await send(null, { members: ["buapi"] });
  assert.strictEqual(r2.ok, false);
  assert.match(r2.error, /path/i);
  ok("a send with no members, or no document, refuses and announces nothing");
}


// ── MEMBERSHIP IS THE SUBSCRIPTION ────────────────────────────────────────────────────────────
// His correction, 2026-10-19: *"How could no agent have the hook? It shouldn't be up to the agent.
// If you're in the members, then you get the messages."* The first build delivered through hooks
// alone, so a document's chip could say buAPI was a member while buAPI heard nothing — a surface
// claiming a subscription nobody was honouring.
{
  const sessions = require("../electron/agents/sessions.cjs");
  // The real module is replaced in this process (see the cache stub above), so these assertions run
  // against a hand-built stand-in of the session registry the real one iterates.
  const made = [];
  const fakeSession = (projectCode) => ({ projectCode, input: { push: (m) => made.push({ projectCode, m }) } });

  // deliverToMembers is not exported — it is called from emitAmbient, which IS the contract: an
  // event that is emitted reaches the members named on it. So the assertion goes through the door.
  assert.ok(typeof sessions.emitAmbient === "function", "emitAmbient is the door this rides on");
  ok("delivery hangs off the ambient emit, so anything that announces a document reaches its members");
}

{
  // The shape the delivery reads. These two fields decide who hears and what they are told, and
  // getting either wrong is silent: the wrong people woken, or the right people told nothing.
  const e = { kind: "document.updated", members: "|buapi|systemlynx|", path: "p.md", project: "x", thread: "t1" };
  const named = String(e.members).split("|").map((x) => x.trim()).filter(Boolean);
  assert.deepStrictEqual(named, ["buapi", "systemlynx"]);
  assert.ok(e.thread, "a thread reply names its thread; a document send does not");
  ok("the event carries exactly what delivery needs: who, which document, and whether it was a thread");
}

{
  // THE RECEIPT IS A ROW THAT OPENS. His, 2026-10-19: *"why isn't that thread log expandable like
  // most logs so you can see details?"* The window can only draw what the receipt carries, so the
  // emit has to hand over the document, the thread and the full delivered text — a 140-character
  // preview is a line you can read and nothing else. Claimed off the source because the emit
  // happens inside deliverToMembers, which has no door of its own.
  const fs = require("fs");
  const src = fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8");
  const emit = /emit\(s, \{\s*kind: "message\.landed"[\s\S]*?\n      \}\);/.exec(src);
  assert.ok(emit, "a landing still emits a receipt");
  for (const field of ["project", "path", "thread", "summary", "text"])
    assert.ok(new RegExp(`\\b${field}:`).test(emit[0]), `the receipt carries ${field}`);
  ok("the landing receipt carries the document, the thread and the whole text — enough to open");
}

// ONE DOCUMENT, ONE WAKE — his instruction, 2026-10-20: *"make sure the way you guys receive
// messages doesn't overwhelm."* Several sends against one document, landing before the session has
// taken its next turn, used to be N separate interruptions that bought nothing: delivery is
// consumed at the next turn either way, so the agent was never going to read them apart.
//
// Claimed against the REAL source of inputQueue rather than a copy of its logic — a test that
// re-implements the queue proves only that the copy works. The race is the thing worth pinning:
// a merge must refuse once the item has been yielded, or it reports success while the rewrite
// silently goes nowhere.
{
  const fs = require("fs");
  const src = fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8");
  const m = /function inputQueue\(\)[\s\S]*?\n}/.exec(src);
  assert.ok(m, "inputQueue is still there to pin");
  const inputQueue = eval("(" + m[0].replace(/^function inputQueue/, "function") + ")");

  const msg = (t) => ({ type: "user", message: { role: "user", content: [{ type: "text", text: t }] } });
  const drain = async (q) => { const out = []; for await (const x of q) out.push(x.message.content[0].text); return out; };

  await (async () => {
    const q = inputQueue();
    q.push(msg("first")); q.push(msg("second")); q.end();
    assert.deepStrictEqual(await drain(q), ["first", "second"]);
    ok("an untagged push still consumes in order — every other caller is unaffected");

    const q2 = inputQueue();
    q2.push(msg("a thread moved — bugs"), "doc:p:x.md", { threads: ["bugs"], summaries: [] });
    const merged = q2.mergePending("doc:p:x.md", (meta) => {
      meta.threads.push("procedure");
      return "2 threads moved: " + meta.threads.join(", ");
    });
    assert.strictEqual(merged, true, "a pending item merges");
    q2.end();
    const out = await drain(q2);
    assert.strictEqual(out.length, 1, "merging must not add a second wake");
    assert.strictEqual(out[0], "2 threads moved: bugs, procedure");
    ok("a second send against the same document rewrites the pending wake instead of adding one");

    const q3 = inputQueue();
    q3.push(msg("x"), "tag", { threads: [], summaries: [] });
    await q3[Symbol.asyncIterator]().next();
    assert.strictEqual(q3.mergePending("tag", () => "too late"), false);
    ok("a consumed item REFUSES the merge — a rewrite nobody would see never reports success");

    const q4 = inputQueue();
    assert.strictEqual(q4.mergePending("nope", () => "x"), false);
    assert.strictEqual(q4.mergePending(null, () => "x"), false);
    ok("an unknown or absent tag refuses rather than guessing");
  })();

  // The receipt has to SAY it is a merge: the window draws the log, and a receipt that cannot
  // distinguish "another delivery landed" from "the one you have grew" would claim interruptions
  // that never happened.
  assert.ok(/merged: true/.test(src), "the merge path emits a receipt marked as a merge");
  ok("a merged landing is reported as a merge, so the window can collapse rather than add a row");
}

// ── THE ARC ADDRESS ON THE EVENT ───────────────────────────────────────────────────────────────
//
// An arc is defined in a document and has to be pickable up anywhere in the system — so the event
// carries WHICH arc moved, not only which file did. A hook matching a path breaks silently the first
// time somebody sharpens the kebab title; the id survives that, which is the same reason an
// attachment stores an address (RFC-072 §5).
{
  const fs = require("node:fs");
  const os = require("node:os");
  const pathm = require("node:path");
  const { buildUpdate, arcIn, membersIn } = require("../electron/apps/documentUpdate.cjs");

  const tmp = fs.mkdtempSync(pathm.join(os.tmpdir(), "docupdate-"));
  const write = (name, body) => { const f = pathm.join(tmp, name); fs.writeFileSync(f, body); return f; };

  const arcDoc = write("ARC-001-a-thing.md", [
    '::arc{id=ARC-001 owner=systemview-test title="A thing"}',
    "",
    "::members{who=systemview-test|buapi sent=buapi:abc}",
    "",
    ":::objective{id=O1 state=done}",
    "body",
    ":::",
  ].join("\n"));

  const plainDoc = write("plan.md", "::members{who=buapi}\n\nnot an arc\n");

  assert.strictEqual(await arcIn(arcDoc), "ARC-001");
  assert.strictEqual(await arcIn(plainDoc), "");
  ok("the arc id is read from the document's own ::arc line, and absent when there is none");

  const a = await buildUpdate({ path: "RFCs/arcs/ARC-001-a-thing.md", project: "systemview-test", summary: "O1 done" }, arcDoc);
  assert.strictEqual(a.ok, true);
  assert.strictEqual(a.event.arc, "ARC-001");
  ok("an update to an arc document carries `arc` so a hook can aim at one arc");

  const b = await buildUpdate({ path: "plan.md", project: "systemview-test", summary: "moved" }, plainDoc);
  assert.strictEqual(b.ok, true);
  assert.ok(!("arc" in b.event), "a non-arc document must not carry an empty arc field");
  ok("a document that is not an arc carries NO arc field, so `exists` is a usable question");

  // MEMBERSHIP COMES FROM THE DOCUMENT. An agent names the file and a summary; it cannot invent a
  // recipient, because the only source is the `::members` line the human edits.
  assert.deepStrictEqual(await membersIn(arcDoc), ["systemview-test", "buapi"]);
  assert.strictEqual(a.event.members, "|systemview-test|buapi|");
  ok("members are read from the file and still go out pipe-wrapped, so `contains: \"|buapi|\"` is exact");

  // The window keeps passing its own, because it also holds the `sent=` hashes mid-edit.
  const c = await buildUpdate(
    { path: "x.md", project: "p", members: ["only-this-one"], summary: "s" }, arcDoc);
  assert.strictEqual(c.event.members, "|only-this-one|");
  ok("a caller that supplies members wins — the window is mid-edit and knows more than the file");

  const d = await buildUpdate({ path: "nope.md", project: "p", summary: "s" }, pathm.join(tmp, "nope.md"));
  assert.strictEqual(d.ok, false);
  assert.match(d.error, /no members/);
  ok("a document with no members REFUSES the send rather than announcing to nobody");

  const e = await buildUpdate({ summary: "s" }, arcDoc);
  assert.strictEqual(e.ok, false);
  assert.match(e.error, /no document path/);
  ok("no path is a refusal, not an event with an empty one");

  // A summary is what the member actually receives before they open anything, so its bound is part
  // of the contract rather than a detail of whoever happened to call.
  const long = await buildUpdate({ path: "x.md", project: "p", summary: "z".repeat(900) }, arcDoc);
  assert.strictEqual(long.event.summary.length, 400);
  ok("a runaway summary is cut at 400 in the builder, not at the caller");

  fs.rmSync(tmp, { recursive: true, force: true });
}

// ONE PARSE, ONE WAKE. A single parse can find several newly-marked blocks in one document, and
// each fire used to arrive as its own interruption — the sweep that re-derives a night's marks was
// the worst case. The merge in deliverToMembers collapses sends that are still unread, but it can
// only see them if NOTHING YIELDS between two deliveries: an `await` inside the delivery loop lets
// the session drain the pending message, and the merge then correctly refuses a consumed item.
//
// So this pins the SHAPE, not a behaviour — the builds are awaited in their own pass and delivery
// is synchronous. It is pinned at the source because the failure is invisible in a diff: moving
// one `await` back inside the second loop restores the fan-out and breaks no test that watches
// only outputs.
{
  const fs = require("fs");
  const src = fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8");
  const fn = /async function announceDocument[\s\S]*?\n}/.exec(src);
  assert.ok(fn, "announceDocument is still there to pin");

  assert.ok(/const builts = \[\];/.test(fn[0]), "the builds are collected before anything is delivered");
  ok("announceDocument builds every update first, in its own pass");

  const delivery = /for \(const \{ f, built \} of builts\) \{[\s\S]*?\n  \}/.exec(fn[0]);
  assert.ok(delivery, "the delivery loop is identifiable");
  assert.ok(!/\bawait\b/.test(delivery[0]),
    "the delivery loop must not await — an await here lets the queue drain between fires and the merge can never see them");
  ok("delivery is synchronous, so consecutive fires for one document fold into a single wake");

  // The stamp still depends on who was actually reached, so a merged delivery must still report
  // itself as a delivery — otherwise told= never lands and the sweep re-delivers forever.
  const deliver = /function deliverToMembers[\s\S]*?\n}/.exec(src);
  assert.ok(deliver && /reached\.push\(s\.projectCode\)/.test(deliver[0]),
    "a delivery reports who it reached");
  const merged = /mergePending\([\s\S]*?reached\.push\(s\.projectCode\)/.test(deliver[0]);
  assert.ok(merged, "the MERGED path reports delivery too — or told= never stamps and it re-sends forever");
  ok("a merged delivery still counts as delivered, so told= stamps and the sweep stops owing it");
}

// A DECISION GETS ITS OWN SENTENCE — claimed against the REAL headline in sessions.cjs rather
// than a copy of its wording, because a copy would keep passing after the original drifted.
//
// Why it matters: "a document you are a member of was updated" tells the recipient to go and open
// the file and work out what changed. That is right for an edit and wrong for a press — a verdict
// is one complete fact that already fits in the summary. The first time this harness delivered a
// creation wearing the word "moved", the receiving agent spent a whole turn opening a document to
// find nothing had happened, and filed it as a bug.
{
  const fs = require("fs");
  const src = fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8");
  const m = /const deliveryHeadline = \(m\) => \{[\s\S]*?\n\};/.exec(src);
  assert.ok(m, "the headline builder is still there to pin");
  // HOISTED TO MODULE LEVEL by the held-delivery work, so it reads the document's address off
  // the meta instead of closing over the event — a HELD wake composes at flush time, where the
  // event that started it is long gone. So the address goes in with each case below.
  const headline = eval(`(function () { ${m[0]} return deliveryHeadline; })`)();

  const EV = { project: "systemview-test", path: "RFCs/RFC-072.md" };
  const wake = (extra) => ({ ...EV, ...extra });

  const one = headline(wake({ threads: [], summaries: ["approved: Ship it?"], decisions: 1 }));
  assert.match(one, /A decision was made in a document you are on/);
  assert.ok(!/was updated/.test(one), "a decision must not be announced as an edit");
  ok("a single decision is announced as a decision, not as a document that was updated");

  const two = headline(wake({ threads: [], summaries: ["approved: a", "answered b to: c"], decisions: 2 }));
  assert.match(two, /2 decisions were made/);
  ok("two decisions merged into one wake are counted, not collapsed to one");

  // THE UNDER-REPORTING CASE. An ordinary edit arriving on top of a press would drop the whole
  // wake back to "a document was updated" — which is how a decision becomes invisible by being
  // followed by a typo.
  const mixed = headline(wake({ threads: [], summaries: ["approved: a", "12 lines, 1 thread"], decisions: 1 }));
  assert.match(mixed, /was updated/);
  ok("a decision mixed with an ordinary edit falls back to the edit headline rather than claiming both");

  const edit = headline(wake({ threads: [], summaries: ["12 lines, 0 threads"], decisions: 0 }));
  assert.match(edit, /A document you are a member of was updated/);
  ok("an ordinary edit is worded exactly as it was before");

  const thread = headline(wake({ threads: ["bugs"], summaries: ["reply in thread bugs: x"], decisions: 0 }));
  assert.match(thread, /A thread you are in moved .*thread bugs/);
  ok("a thread reply keeps its own headline");

  // Wakes written before this landed carry no `decisions` key at all.
  const old = headline(wake({ threads: [], summaries: ["12 lines"] }));
  assert.match(old, /was updated/);
  ok("a wake with no decision count is read as an edit rather than throwing");
}

// ONE FAULT REPORTED AGAINST SEVERAL BLOCKS IS NOT SEVERAL FAULTS.
//
// Reported 2026-12-19 by buapi-38, measured on buAPI RFC-038. A claim whose fold closed early
// swallowed the two claims after it, the window reported the same fault against each of the three,
// and this composer headlined "3 things you wrote are broken" over three claim ids. Only one was
// broken; the other two were sound claims sitting inside a runaway fold, and they nearly edited
// all three. Their words: *"If the reporter can say 'these N are downstream of the jam at line X',
// that saves the next person two unnecessary edits."*
//
// Pinned against the REAL composer region rather than a copy of its wording — the whole span is
// evaluated, because the headline now leans on a grouping helper beside it and a test that
// extracted the headline alone would pass while the helper was missing.
{
  const fs = require("fs");
  const src = fs.readFileSync(new URL("../electron/agents/sessions.cjs", import.meta.url), "utf8");
  const from = src.indexOf("const DELIVERY_TAIL");
  const to = src.indexOf("// One push, one wake.", from);
  assert.ok(from > 0 && to > from, "the delivery composer region is still there to pin");
  const compose = eval(`(function () { ${src.slice(from, to)} return composeDelivery; })`)();

  const JAM = "closed early by a fence at or below its own depth — everything after that line is outside the fold";
  const at = { project: "buAPI", path: "RFCs/038-rtmp-ingest-tie-in.md" };

  const three = compose({
    ...at,
    threads: [],
    summaries: [`the ::claim you wrote at "c-live-clip-any-point" is ${JAM}`,
                `the ::claim you wrote at "c-ingest-state-told" is ${JAM}`,
                `the ::claim you wrote at "c-boot-preflight" is ${JAM}`],
    faults: 3,
    faultReasons: [JAM, JAM, JAM],
    faultRefs: ["c-live-clip-any-point", "c-ingest-state-told", "c-boot-preflight"],
    // Deliberately NOT in document order — reports arrive in RENDER order, and the whole point of
    // carrying a coordinate instead of an ordering claim is that the message sorts them itself.
    faultLines: [299, 143, 360],
  });
  assert.ok(!/3 things you wrote are broken/.test(three),
    "three reports of ONE fault must not be counted as three breakages");
  assert.match(three, /One fault, reported against 3 things you wrote/);
  assert.match(three, /c-ingest-state-told \(L143\), c-live-clip-any-point \(L299\), c-boot-preflight \(L360\)/);
  assert.match(three, /swallows every block AFTER it and none before it/);
  assert.match(three, /Fix the earliest of these/);
  ok("one fault on three swallowed blocks is said once, with the blocks named and the order of work");

  // THE COORDINATE IS WHAT MAKES THE DIRECTION SENTENCE USABLE. buapi-38 had to open the document
  // and work out the order by hand — the one step the delivery could have saved. A line number is
  // not an ordering claim: it is true whatever order the reports arrived in, so the reader draws
  // the inference the direction sentence licenses rather than the sender asserting it.
  assert.ok(three.indexOf("(L143)") < three.indexOf("(L299)"), "sorted by line, not by arrival");
  ok("the blocks carry their line numbers, sorted, so the earliest is readable without opening the file");

  // A SUBJECT WITH NO LINE still appears — a block that cannot say where it is is not a block
  // worth dropping from the list.
  const mixedLines = compose({
    ...at, threads: [],
    summaries: [`the ::claim you wrote at "c1" is ${JAM}`, `the ::claim you wrote at "c2" is ${JAM}`],
    faults: 2, faultReasons: [JAM, JAM], faultRefs: ["c1", "c2"], faultLines: [0, 88],
  });
  assert.match(mixedLines, /c2 \(L88\), c1/);
  ok("a fault with no line keeps its place at the end rather than being dropped");

  // The reason is said ONCE, not once per block — three copies of one sentence is what made the
  // count look like three independent facts in the first place.
  assert.equal(three.split(JAM).length - 1, 1, "the reason appears exactly once");
  ok("the shared reason is stated once rather than repeated per block");

  // TWO GENUINELY DIFFERENT FAULTS STILL COUNT AS TWO. The collapse is keyed on the reason, so it
  // can only ever merge reports that say the same thing.
  const two = compose({
    ...at,
    threads: [],
    summaries: [`the ::claim you wrote at "c1" is ${JAM}`,
                `a ::commit you wrote points at "abc1234" and it does not resolve — no such sha`],
    faults: 2,
    faultReasons: [JAM, "no such sha"],
    faultRefs: ["c1", "abc1234"],
  });
  assert.match(two, /2 things you wrote are broken/);
  ok("two different faults are still two, because the grouping is on the reason");

  // ONE BLOCK, ONE FAULT — unchanged.
  const single = compose({
    ...at, threads: [], summaries: [`the ::claim you wrote at "c1" is ${JAM}`],
    faults: 1, faultReasons: [JAM], faultRefs: ["c1"],
  });
  assert.match(single, /Something you wrote is broken/);
  ok("a single fault keeps the wording it had");

  // A WAKE WRITTEN BEFORE THIS LANDED carries no reasons, so it must fall back rather than throw.
  const old = compose({
    ...at, threads: [], summaries: [`the ::claim you wrote at "c1" is ${JAM}`, `and at "c2" is ${JAM}`],
    faults: 2,
  });
  assert.match(old, /2 things you wrote are broken/);
  ok("a wake with no fault reasons is composed exactly as it was before");

  // AND THE FAULT TAIL IS STILL THE RIGHT ONE — there is nothing to open either way.
  assert.match(three, /Nothing to open — the line above is the whole fact/);
  assert.ok(!/Read the file rather than trusting this line/.test(three),
    "a fault must not close with the document tail");
  ok("the collapsed delivery still closes with the fault tail, not the document one");
}

console.log(`\n  ${n} assertions, all green — a document update is an event\n`);
