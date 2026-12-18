// smoke:lost-blocks — A BLOCK OPENER THAT YIELDS NO BLOCK IS NOT ALLOWED TO BE SILENT.
//
// This file was `claim-parse.js` and only ever counted claims, because a claim marked `met` and
// invisible is what first cost us something. CLAIMS WERE NEVER THE BOUNDARY: of the casualties
// measured across four projects the same week, one was an APPROVAL — both of buAPI RFC-053's
// approval blocks were absent, so a document everyone read as "awaiting his verdict" had no press
// surface at all and he was sent to press it twice — one was an OBJECTIVE missing from its own arc
// while sitting at `state=doing`, and one was an IMAGE. The defect is in the attribute bag, and
// every block has one.
//
// THE CHECK ITSELF LIVES IN `electron/markdown/parse.cjs` — `lostBlocks(source)`. That is the whole
// design decision and the header there is the argument: seven instruments were pointed at this class
// in one day and every one was wrong, none caught by whoever wrote it. A detector that lives beside
// the parse reads its vocabulary from `NAMES` and walks fences with the rule `tagsToFences` walks
// them with, so it cannot drift from the engine it is checking. This file is a CALLER.
//
// THE BASELINE WAS ZERO ON ARRIVAL: 690 documents across 11 checkouts, every block opener parsed.
// It landed green — nothing to ratchet down from, no backlog to argue about — which is the cheapest
// a check of this kind will ever be.
//
// IT THEN FOUND FIVE MORE BY LEARNING A CAUSE THE VOCABULARY ITSELF WAS HIDING: an INVENTED BLOCK
// NAME. `:::gap-claim[…]{id=… kind=contractual}` parses perfectly as a directive named `gap-claim`,
// and nothing implements that name — not the renderer registry, not NAMES, not the claim counters,
// not the mark door, which matches `claim\b` and refuses it. Four documents across two repos were
// carrying claims no claim surface could see, two of them on autobot's own G-78. A vocabulary check
// cannot find this by construction, which is the point: the name is the thing that is wrong.
//
// NAMED, NOT COUNTED, if one is ever added back. A bare number goes stale invisibly the moment one
// is fixed and another appears; naming the file means a repair makes the test FAIL with the
// instruction to remove it — the correct direction for a baseline to rot in.
//
// Run: npm run smoke:lost-blocks
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { parse, lostBlocks } = require("../electron/markdown/parse.cjs");

// THE ROSTER IS THE CALLER'S TO SUPPLY. `lostBlocks` must not read it — the grammar is the
// platform's and the agents are the harness's, and a parser that knows who exists cannot be tested
// on a fixture. Here the codes come from `~/.autobot/agents/*.json`, which is the live state the
// shell itself reads; a machine without it gets the structural checks only, which is honest rather
// than a skipped suite pretending to pass.
const PROJECT_CODES = (() => {
  const dir = path.join(os.homedir(), ".autobot", "agents");
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json") && !f.endsWith(".subs.json"))
      .map((f) => {
        try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).projectCode; } catch { return null; }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
})();

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

// Documents live in several checkouts; a repo's own test must not require a sibling to exist, so a
// missing root is skipped rather than failing. What IS checked is whatever is actually here — and
// the list is every project this harness carries, because the class travels with the grammar and
// the grammar is in all of them.
const ROOTS = [
  path.join(os.homedir(), "autobot"),
  path.join(os.homedir(), "Systemly", "systemview"),
  path.join(os.homedir(), "Systemly", "SystemLynx"),
  path.join(os.homedir(), "buAPI"),
  path.join(os.homedir(), "BUApp"),
  path.join(os.homedir(), "BUStudio"),
  path.join(os.homedir(), "BUWeb"),
  path.join(os.homedir(), "BUVision"),
  path.join(os.homedir(), "BUSponsorships"),
  path.join(os.homedir(), "work-manager"),
  path.join(os.homedir(), "blink"),
].filter((d) => fs.existsSync(d));

// Known, understood, and left alone — each with the cause that keeps it here. Remove a line when
// its document is repaired; the test will tell you to.
// KEYED ON THE PATH FROM HOME, NEVER THE BASENAME. `042-stored-files-are-records.md` is a name
// three checkouts can hold at once, so a basename entry excused a document in every repo that
// happened to name a file the same way — one repair's baseline line silently pre-authorising two
// other projects' breakage. Tightened 2026-12-18 while the map was EMPTY, which is the only moment
// it costs nothing: there were no entries to migrate, and the next one written is written right.
const BASELINE = new Map([
  // EMPTY — AND IT HAS BEEN EMPTIED THREE TIMES IN ONE DAY, BY FAILING EACH TIME. That is the only
  // property of a baseline worth having, so the history is kept here rather than in a commit nobody
  // will read:
  //
  //   · THREE buAPI gap documents, for `::gap-claim` — a block name nothing implements, so their
  //     claims were invisible to every claim surface. buAPI repaired all three within the hour and
  //     pruned their own entries from this file (cc5a79e, d931c1d; the prune landed as fe7a856).
  //   · TWO BUApp documents, for `agents=` where the audience is `who=`. Repaired twice: the
  //     attribute (c80aef3, 65f483a) and then the VALUES (ada2c1b), because the first fix was half.
  //   · ONE BUStudio arc, for `who="bustudio"` — the agent SLOT where the projectCode is `BUStudio`.
  //     It outlived the other five precisely because it had passed the attribute-name check
  //     (9958a50).
  //
  // Every one of those came off because this file went RED and named it. None came off because
  // somebody remembered. Add `["<file>.md", "<why it is left alone>"]` only with the cause written
  // down, never a bare entry to quiet a red.
  //
  // FOURTH EMPTYING, 2026-12-14. BUApp's newest report joined hours after the third, found by the
  // GATE rather than by eye: five `::commit` records across two lines, rendering as zero chips,
  // because a leaf directive owns its whole line. It arrived as "UNCLASSIFIED: a sixth cause", which
  // is what that branch is for — it is classified now. BUApp put each on its own line and confirmed
  // all five shas resolve while they were in there (800c64d), and this assertion is what told me to
  // take the entry off rather than my remembering to.
]);

const files = [];
const walk = (dir, depth = 0) => {
  if (depth > 4) return;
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

const mismatches = [];
for (const f of files) {
  let src;
  try { src = fs.readFileSync(f, "utf8"); } catch { continue; }
  for (const l of await lostBlocks(src, { codes: PROJECT_CODES })) {
    mismatches.push({ file: path.basename(f), key: f.replace(os.homedir() + path.sep, ""), abs: f, ...l });
  }
}

console.log(
  `  scanned ${files.length} documents across ${ROOTS.length} checkout(s)` +
    (PROJECT_CODES.length
      ? `, membership checked against ${PROJECT_CODES.length} live project codes`
      : `, NO roster found — the membership-reachability half did not run`)
);

{
  const unknown = mismatches.filter((m) => !BASELINE.has(m.key));
  assert.deepStrictEqual(
    unknown,
    [],
    `a block opener parsed into nothing and is NOT in the baseline — the document says something the system cannot see:\n` +
      unknown
        .map((m) => `  ${m.abs.replace(os.homedir(), "~")}:${m.line}  <${m.name}>  — ${m.cause || "UNCLASSIFIED: a sixth cause, which is a finding"}\n    ${m.text.slice(0, 140)}`)
        .join("\n")
  );
  ok(`no unaccounted block opener parses into nothing (${mismatches.length} known, named in the baseline)`);
}

{
  // THE BASELINE ROTS LOUDLY. A file repaired and left on this list would quietly weaken the check
  // for every future block in it, which is how a baseline becomes a blindfold.
  const stillBroken = new Set(mismatches.map((m) => m.key));
  const present = new Set(files.map((f) => f.replace(os.homedir() + path.sep, "")));
  const fixed = [...BASELINE.keys()].filter((f) => present.has(f) && !stillBroken.has(f));
  assert.deepStrictEqual(
    fixed,
    [],
    `repaired — remove from BASELINE in this file: ${fixed.map((f) => `${f} (${BASELINE.get(f)})`).join(", ")}`
  );
  ok("every baselined document is still genuinely broken — a repair makes this test say so");

  // AND AN ENTRY WHOSE DOCUMENT IS GONE ROTS JUST AS LOUDLY. The repaired check is guarded on the
  // file still being PRESENT, so a baselined document that was deleted or renamed left an orphan
  // nothing ever reported — and an orphan is not inert: it stands ready to excuse whatever is
  // written at that path next. The repair direction was closed; this is the same blindfold arriving
  // the other way, raised by buAPI 2026-12-18 asking what happens to a baseline across a repair.
  const orphans = [...BASELINE.keys()].filter((f) => !present.has(f));
  assert.deepStrictEqual(
    orphans,
    [],
    `gone — the document no longer exists at this path, so remove it from BASELINE rather than leaving it to excuse whatever is written there next: ${orphans
      .map((f) => `${f} (${BASELINE.get(f)})`)
      .join(", ")}`
  );
  ok("no baseline entry outlives its document — a deleted or renamed one is named, not left standing");
}

{
  // THE DETECTOR FINDS EACH KNOWN CAUSE. Five causes are known and the detector is cause-AGNOSTIC by
  // construction, so these are not five rules it implements — they are five documents it must not
  // report as sound. Each one is an attribute bag deleting its own block, in the spelling it was
  // actually found in.
  const CASES = [
    ["a backslash-escaped quote (colon)", '::::claim[L]{id=x note="a \\" b"}\nbody\n::::', "escape"],
    ["a backslash-escaped quote (tag)", '<claim label="L" id="x" note="a \\" b">\nbody\n</claim>', "escape"],
    ["an empty attribute value", "::::claim[L]{id=x note=}\nbody\n::::", "no value"],
    ["a second attribute bag", '::claim[L]{id=x note="n"}{told=y}', "second attribute bag"],
    ["a backtick in an unquoted value", "::::claim[L]{id=x note=`a`}\nbody\n::::", "backtick"],
    // THE TWO BRACKET SHAPES ARE DIFFERENT BUGS WITH IDENTICAL SYMPTOMS, and one cause line for
    // both is worse than none: buAPI, 2026-12-18, took "a stray ] or [" literally and went looking
    // for a character that was not in the file. Both of its invisible decisions were WRAPS — a
    // label running onto the next line, so the opener never closes and nothing is stray at all.
    ["an opener whose label wraps onto the next line",
      "::decision[A delete that finds nothing answers 404 because the ADAPTER says so\nnot because one provider raises ENOENT]{id=d-1}",
      "does not close on its own line"],
    ["an extra ] closing the label early", "::decision[a label with a stray ] bracket]{id=d-2}", "extra ]"],
  ];
  for (const [what, src, expect] of CASES) {
    const found = await lostBlocks(src);
    assert.strictEqual(found.length, 1, `${what} must be REPORTED — it deletes the block silently`);
    assert.ok(
      found[0].cause.includes(expect),
      `${what} should be classified, got ${JSON.stringify(found[0].cause)}`
    );
  }
  ok(`each of the ${CASES.length} known causes is reported, with a cause a reader can act on`);

  // EVERY OCCURRENCE, NOT THE FIRST PER DOCUMENT. buAPI asked, having found a second invisible
  // decision I had not relayed — and the scan was right; the single line in my message was my own
  // truncation of the gate output. Pinned so the answer stays checkable: a repaired document coming
  // back red on its next run would read as a regression and send somebody chasing a fix that held.
  const twice = await lostBlocks(
    "::decision[one label that wraps\nonto the next line]{id=d-1}\n\nprose\n\n::decision[another that wraps\nthe very same way]{id=d-2}\n"
  );
  assert.strictEqual(twice.length, 2, "both broken openers in one document must be reported, not just the first");
  ok("a document with two lost blocks reports both — the scan does not stop at the first");
}

{
  // AND A SOUND DOCUMENT IS SOUND. The six instrument failures this detector exists to not repeat,
  // each as a condition — a false positive here is the same disease as a false negative.
  const SOUND = [
    ["a claim inside a code fence is an ILLUSTRATION", "```\n::::claim[L]{id=x state=met n=a>b}\n```\n"],
    ["a tag claim inside a fence too", '```\n<claim label="L" note="a \\" b">\n```\n'],
    ["prose inside note= describing an empty attribute", '::claim[L]{id=x note="the kind= is deliberately left alone"}'],
    ["prose inside note= describing a bracket", '::claim[L]{id=x note="the [0] index is the root"}'],
    ["an ordinary sentence beginning with a file chip", "<file>src/a.js</file>, which also carries the fallback."],
    ["an ordinary sentence beginning with a report chip", "<report>a-report.md</report> says the rest."],
    ["an angle bracket in a bare value (fixed 0e84845)", "::::claim[L]{id=x state=met by=<Module>.method}\nbody\n::::"],
    ["an angle bracket in a quoted tag value (fixed c636b3c)", '<claim label="L" id="x" note="count >= 2">\nbody\n</claim>'],
    ["a chip indented under a list item", "- [ ] press it —\n      <file>RFCs/054.md</file>\n"],
  ];
  for (const [what, src] of SOUND) {
    const found = await lostBlocks(src);
    assert.deepStrictEqual(found, [], `${what} — reported as lost when it is not: ${JSON.stringify(found)}`);
  }
  ok(`${SOUND.length} sound shapes stay sound — fences, prose about the grammar, and chips in sentences`);
}

{
  // AN INVENTED BLOCK NAME IS REPORTED, AND AN UNRELATED ONE IS NOT. The rule is narrow: a name is
  // suspicious only when a REGISTERED name is one of its hyphen-separated parts. Flagging every
  // unregistered directive would cry wolf over ordinary authoring, and a detector that cries wolf
  // gets a baseline entry instead of a repair.
  // SEVERAL LEAVES ON ONE LINE — the cause that arrived unclassified and was named by the detector
  // saying so. Three commit records on one line is zero chips, not three.
  const crowded = await lostBlocks("::commit{sha=3dbedd4} ::commit{sha=781b351} ::commit{sha=443ce9a}\n");
  assert.strictEqual(crowded.length, 1, "a line carrying several leaf directives must be reported");
  assert.ok(/3 block openers share this line/.test(crowded[0].cause), crowded[0].cause);
  assert.ok(/own its own line|its own line/.test(crowded[0].cause), "and must say what to do about it");
  assert.deepStrictEqual(await lostBlocks("::commit{sha=3dbedd4}\n"), [], "one leaf alone on its line is sound");

  const invented = await lostBlocks(":::gap-claim[the statement]{id=c1 kind=contractual}\n:::\n");
  assert.strictEqual(invented.length, 1, "`gap-claim` must be reported — nothing implements it");
  assert.ok(invented[0].cause.includes("the author meant <claim>"), `the head noun is on the RIGHT: ${invented[0].cause}`);
  for (const sound of [":::notes[x]\nbody\n:::\n", ":::aside\nbody\n:::\n", ":::my-own-fence\nbody\n:::\n"])
    assert.deepStrictEqual(await lostBlocks(sound), [], `an unregistered name borrowing nothing is ordinary authoring: ${sound}`);
  ok("an invented name borrowing a registered one is reported and names what the author meant; an unrelated fence is left alone");
}

{
  // A MEMBERS LINE THAT NAMES NOBODY — the same class one layer down: an invented ATTRIBUTE rather
  // than an invented block name. The document declares members, draws its chips, and has no audience,
  // so `firesOf` drops every block on it ("a block with no audience does not fire and does not
  // error") and nothing says so. Measured on BUApp's ARC-001: ten objectives at state=done, every one
  // `hasFired=true`, ZERO fires — so every agent that finished one believed the members had been
  // told, and the receipt they were instructed to read back (`told=`) is indistinguishable from a
  // fully-delivered block.
  const noAudience = await lostBlocks(
    '# a\n\n<members agents="buapp|buapi" project="BUApp"/>\n\n<objective id="O-x" state="done">\nbody\n</objective>\n'
  );
  assert.strictEqual(noAudience.length, 1, "a members line naming nobody must be reported");
  assert.ok(/names nobody/.test(noAudience[0].cause), noAudience[0].cause);
  assert.ok(/has already fired into silence/.test(noAudience[0].cause), "it must say what has already gone into silence");
  for (const [what, src] of [
    ["a sound who=", '# a\n\n<members who="buapp|buapi"/>\n\n<objective id="O-x" state="done">\nb\n</objective>\n'],
    ["no members line at all", '# a\n\n<objective id="O-x" state="done">\nb\n</objective>\n'],
    ["a fenced members example", "# a\n\n```\n::members{agents=x}\n```\n"],
    ["the colon spelling, sound", "# a\n\n::members{who=buapp auto=buapp}\n"],
  ])
    assert.deepStrictEqual(await lostBlocks(src), [], `${what} must not be reported`);
  // AND THE TEMPTING FIX IS NOT TAKEN. Reading `agents=` as a second spelling for `who=` would make
  // these three documents work today and would be the drift this grammar keeps paying for — one
  // idea, two readers, and the second one discovered a year later. The line is wrong and says so.
  const leaf = (await parse('<members agents="buapp"/>')).find((b) => b.name === "members");
  assert.strictEqual(leaf.attrs.who, undefined, "`agents=` must NOT be read as an audience — reporting it is the fix, not accepting it");
  ok("a members line that names nobody is reported with what it silenced, and `agents=` is still not an audience");
}

{
  // THE HARDER HALF — a well-formed `who=` whose values reach nobody. Identical from the outside to
  // a sound line: it parses, the chips draw, `audienceOf` returns a NON-EMPTY list, and then
  // `deliverToMembers` drops every name on `if (!named.includes(s.projectCode)) continue` — literal,
  // case-sensitive, against the projectCode and never the agent slot. Measured 2026-12-13: BUApp's
  // ARC-001 was repaired from `agents=` to `who=` and STILL reached nobody, because its values were
  // agent slots (`buapp|buapi|bustudio`) where the codes are `BUApp|buAPI|BUStudio`. Three agents
  // nearly reported that as fixed; the detector catching the attribute NAME would have agreed.
  const CODES = ["buAPI", "BUApp", "BUStudio", "autobot"];
  const reg = '<arc id="A-1" kind="arc"/>\n';
  const allGone = await lostBlocks(`${reg}<members who="buapp|buapi"/>\n<objective id="O" state="done">\nb\n</objective>\n`, { codes: CODES });
  assert.strictEqual(allGone.length, 1, "slot-form values on a registered document must be reported");
  assert.ok(/reaches no one/.test(allGone[0].cause), allGone[0].cause);
  assert.ok(/"BUApp\|buAPI"/.test(allGone[0].cause), "it must name the codes that were meant");
  assert.ok(/fired into silence/.test(allGone[0].cause), "it must say what has already gone");

  // PARTIAL SILENCE IS THE SAME LOSS for the member who was dropped — the document just is not
  // entirely silent, so a "reaches nobody" bar would miss it. Zero instances across 20 documents
  // today, which is exactly when a check is cheapest to get right.
  const dropped = await lostBlocks(`${reg}<members who="BUApp|buapi"/>\n`, { codes: CODES });
  assert.strictEqual(dropped.length, 1, "one unreachable name among reachable ones must still be reported");
  assert.ok(/silently drops "buapi"/.test(dropped[0].cause), dropped[0].cause);

  assert.deepStrictEqual(await lostBlocks(`${reg}<members who="BUApp|buAPI"/>\n`, { codes: CODES }), [], "the projectCode form is sound");

  // AND A DOCUMENT ABOUT THE GRAMMAR IS NOT MISREAD BY A CHECK ON THE GRAMMAR — the lesson paid for
  // twice this morning, honoured by construction rather than an exemption list. An audience only
  // means something on a REGISTERED document (`announceDocument` refuses an unregistered one
  // outright), and the handbook page documenting this very block carries a live
  // `::members{who=odion}` to draw the chips for its reader.
  assert.deepStrictEqual(
    await lostBlocks('# The members block\n\n::members{who=odion}\n', { codes: CODES }),
    [],
    "an unregistered document's members line is a demonstration, not an audience"
  );
  // WITHOUT CODES, ONLY THE STRUCTURAL HALF RUNS. The default must never invent a roster.
  assert.deepStrictEqual(await lostBlocks(`${reg}<members who="buapp|buapi"/>\n`), [], "no codes supplied means no reachability claim");
  ok("a who= whose values reach nobody is reported with the codes that were meant, partial drops included — and a handbook demo is not an audience");
}

{
  // A WRONGLY-CALLED CHECKER MUST NOT LOOK LIKE A CLEAN DOCUMENT. `String(anObject)` is
  // "[object Object]" — no openers, reports perfectly sound. BUStudio hit this verifying the fix
  // above: `parse()` is async and resolves to a flat ARRAY, they read `.blocks` off the Promise, got
  // zero, and nearly concluded the members block was missing entirely. A zero from a misused
  // instrument is indistinguishable from a zero from a healthy file, which is this file's own
  // disease one level up in the tooling.
  await assert.rejects(() => lostBlocks({ blocks: [] }), /needs the document's TEXT/, "an object must be refused, not stringified");
  await assert.rejects(() => lostBlocks(Promise.resolve("x")), /needs the document's TEXT/, "a forgotten await must be refused");
  assert.deepStrictEqual(await lostBlocks(null), [], "null is still legal — 'no document' is a real thing to ask about");
  assert.deepStrictEqual(await lostBlocks(undefined), [], "and so is undefined");
  ok("a misused call throws instead of reporting a clean document — a zero from a broken instrument is not a pass");
}

{
  // THE FIX FROM 2026-12-06 AND 2026-12-13, pinned as behaviour rather than as a changelog line.
  // These are the real shapes the two angle-bracket bugs ate: `run:<source>` and `<Module>.<method>`
  // came out of the first boot-sweep migration; `count >= 2` out of buAPI's notes.
  for (const [what, src] of [
    ["an unquoted value holding >", "::::claim[L]{id=x state=met n=a>b}\nbody\n::::"],
    ["a tag in an unquoted value", "::::claim[L]{id=x state=met by=<Module>.method}\nbody\n::::"],
    ["run:<source> in a value", "::::claim[L]{id=x state=met until=run:<source>}\nbody\n::::"],
    ["a comparison in a quoted TAG value", '<claim label="L" id="x" state="met" note="count >= 2">\nbody\n</claim>'],
  ]) {
    const blocks = (await parse(src)).filter((b) => b && b.name === "claim");
    assert.strictEqual(blocks.length, 1, `${what} must still parse — it deleted the whole block before`);
    assert.strictEqual(blocks[0].attrs.state, "met", `${what} must keep state=met, not merely parse`);
  }
  ok("an angle bracket no longer deletes the block in either spelling, and state survives it");
}

{
  // A CHIP THAT STARTS A LINE IS STILL A CHIP — the fall-through fixed 2026-12-13. A registered tag
  // at the start of a line was read as a container opener, rejected because its lead holds a `<`,
  // and then never offered to the inline pass at all: it reached the reader as literal source text.
  // 35 lines across BUApp and work-manager. The same chip mid-sentence was always fine.
  const PLACES = [
    ["first on the line, prose after", "<file>arcs/ARC-001.md</file>, whose proceedings are elsewhere.", "leaf-or-inline"],
    ["first on the line, with an attribute", '<file project="systemlynx">gaps/X.md</file> (G-32). Until then,', "leaf-or-inline"],
    ["alone on the line", "<file>arcs/ARC-001.md</file>", "leaf"],
    ["mid-sentence", "see <file>arcs/ARC-001.md</file> for the rest", "inline"],
    ["indented under a list item", "- [ ] press —\n      <file>RFCs/054.md</file>", "inline"],
  ];
  for (const [where, src, kind] of PLACES) {
    const blocks = (await parse(src)).filter((b) => b.name === "file");
    assert.strictEqual(blocks.length, 1, `a file chip ${where} must render — got ${blocks.length}`);
    if (kind !== "leaf-or-inline") assert.strictEqual(blocks[0].kind, kind, `a file chip ${where} should be ${kind}`);
    assert.ok(blocks[0].label, `a file chip ${where} must keep its path as the label`);
  }
  ok("a chip renders wherever it sits on the line — first, alone, mid-sentence or indented under a list item");
}

console.log(`\nLOST-BLOCKS: PASS — ${n} checks`);
