// RFC-073 §3.1 — THE GRAMMAR IS THE PLATFORM'S. One parse of interactive markdown, in plain node,
// used by the host and imported by every app that renders it. "Capabilities belong to the browser,
// surfaces belong to the app" (RFC-053): the apps keep their React; the grammar lives here once.
//
// WHY THIS EXISTS AT ALL. `documentUpdate.cjs` grew two regexes to read `::members` and `::arc` off a
// file because the real parser sat inside SystemView's React tree, across a repo seam, as ESM. That
// second dialect was not a smaller copy of the engine — `LINE(name)` matches `::name{…}`, a LEAF,
// and `:::approval` is a CONTAINER, so the host could not see the one block the whole subscribe
// design was argued from. A shared capability that lives inside one app is one every other process
// reaches for a shortcut around. So it moved.
//
// IT MATCHES THE RENDERER'S PARSE OR IT IS WORTHLESS. SystemView runs `remark-gfm → remark-directive
// → remarkSvBlocks` and reads name / kind / attributes / label / line / end / inner source off each
// directive node. This file produces exactly those fields from exactly that pipeline, and
// `directives.js` is to import `walk()` from here rather than carry its own — the claim is one parser,
// and a test in `tests/markdown-parse.js` holds a fixture to the same answers.
//
// The remark packages are ESM-only and this host is CJS, so they are imported lazily and once. The
// parse is therefore async; nothing that needs it is on a hot path, and a sync parser would mean a
// second copy of the grammar, which is the thing being removed.
const { tagsToFences, quoteAngledBagValues, NAMES, INLINE_NAMES } = require("./tagGrammar.cjs");
// `FIRING`/`hasFired` only for the members check below — to say how many decisions have already
// gone into silence on a document that named nobody. blocks.cjs does not require this file back.
const { FIRING, hasFired, registrationsOf } = require("./blocks.cjs");

const TYPES = {
  textDirective: "inline",
  leafDirective: "leaf",
  containerDirective: "container",
};

let pipeline = null;
async function load() {
  if (pipeline) return pipeline;
  const [{ unified }, remarkParse, remarkGfm, remarkDirective, { visit }] = await Promise.all([
    import("unified"),
    import("remark-parse"),
    import("remark-gfm"),
    import("remark-directive"),
    import("unist-util-visit"),
  ]);
  const processor = unified().use(remarkParse.default).use(remarkGfm.default).use(remarkDirective.default);
  pipeline = { processor, visit };
  return pipeline;
}

// The bracketed label (`:ns[Math.add]`) flattened to a plain string — a namespace, a file path.
// INLINE CODE IS TEXT TOO — the renderer's labelOf keeps `inlineCode` values (a claim's statement
// quotes blocks), and this parse matches the renderer or it is worthless.
function labelOf(node, visit) {
  let out = "";
  visit(node, (t) => {
    if (t.type === "text" || t.type === "inlineCode") out += t.value;
  });
  return out;
}

// A container's bracketed label (`:::claim[the statement]{…}`) — remark-directive parses it as a
// first child paragraph marked `directiveLabel`. RFC-075: a container claim is a leaf claim grown a
// body, so the label belongs to the block, not to its inner content — without this, a container
// claim's fire summary would announce an empty statement.
function labelChildOf(node) {
  const first = (node.children || [])[0];
  return first && first.data && first.data.directiveLabel ? first : null;
}

// The text between a container directive's opening and closing fence, verbatim — a `:::run` body is
// instructions to be parsed, not children to be rendered.
function innerSource(source, node) {
  const p = node.position || {};
  if (!source || !p.start || p.start.offset == null || !p.end || p.end.offset == null) return "";
  const whole = source.slice(p.start.offset, p.end.offset);
  const lines = whole.split("\n");
  if (lines.length <= 2) return "";
  return lines.slice(1, lines[lines.length - 1].trim().startsWith(":::") ? -1 : undefined).join("\n");
}

/**
 * Every directive in `source`, in document order, each as
 *   { name, kind: "inline"|"leaf"|"container", attrs, label, line, end, src }
 * — the same seven facts the renderer hangs on its `svblock` element, under the same names minus the
 * `d` prefix. `src` is a container's raw inner source and "" otherwise.
 */
async function parse(source) {
  // EVERY BLOCK ANSWERS TO A TAG — the host's parse seam. Tag-form blocks translate to the one
  // directive grammar before remark sees them; a tagless source comes back IDENTICAL (===), so
  // every existing document parses exactly as it always has. Line-preserving, so every line this
  // parse reports still addresses the file on disk. The window and chat apply the same pre-pass
  // through the byte-identical twin (tests/markdown-taggrammar.js holds them together), which is
  // what keeps "two parses that differ in a pre-pass are two parses" satisfied rather than violated.
  // An unquoted bag value holding an angle bracket is readable by our own tokenizer and NOT by
  // remark-directive, which drops the whole block without a word (G-78). Normalised on the way in,
  // never on the way out — nothing here writes a file.
  const text = tagsToFences(quoteAngledBagValues(String(source == null ? "" : source)));
  const { processor, visit } = await load();
  const tree = processor.parse(text);
  const blocks = [];
  visit(tree, (node) => {
    const kind = TYPES[node.type];
    if (!kind) return;
    blocks.push({
      name: node.name || "",
      kind,
      attrs: { ...(node.attributes || {}) },
      label:
        kind === "container"
          ? (labelChildOf(node) ? labelOf(labelChildOf(node), visit) : "")
          : labelOf(node, visit),
      line: (node.position && node.position.start && node.position.start.line) || 0,
      end: (node.position && node.position.end && node.position.end.line) || 0,
      src: kind === "container" ? innerSource(text, node) : "",
    });
  });
  return blocks;
}

// FENCE NORMALIZER — ported from SystemView's `Markdown.js`, and the platform's to keep from now on
// because it is part of WRITING a document rather than reading one: the one rule of container
// directives is that an outer fence must be LONGER than every fence inside it, and a writer that
// widens only the thread it is adding misses the enclosing containers. Rebuilds every container's
// fence bottom-up (children + 1, min 3). Fences inside code blocks are examples, not structure. An
// unbalanced document comes back untouched — guessing at repair could eat someone's writing.
//
// NOT applied inside `parse()`: the renderer does not normalize on read either, and two parses that
// differ in a pre-pass are two parses.
function normalizeFences(source) {
  const lines = String(source).split("\n");
  let inCode = false;
  const stack = [];
  const roots = [];
  for (let n = 0; n < lines.length; n++) {
    if (/^\s*(```|~~~)/.test(lines[n])) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (/^\s*:{3,}\s*[a-zA-Z]/.test(lines[n])) {
      const node = { open: n, close: -1, children: [] };
      (stack.length ? stack[stack.length - 1].children : roots).push(node);
      stack.push(node);
    } else if (/^\s*:{3,}\s*$/.test(lines[n])) {
      if (!stack.length) return source;
      stack.pop().close = n;
    }
  }
  if (stack.length || inCode) return source;
  const apply = (node) => {
    let maxChild = 0;
    node.children.forEach((c) => {
      maxChild = Math.max(maxChild, apply(c));
    });
    const len = Math.max(3, maxChild + 1);
    lines[node.open] = lines[node.open].replace(/:{3,}/, ":".repeat(len));
    lines[node.close] = lines[node.close].replace(/:{3,}/, ":".repeat(len));
    return len;
  };
  roots.forEach(apply);
  return lines.join("\n");
}


// ── A BLOCK OPENER THAT YIELDS NO BLOCK IS NOT ALLOWED TO BE SILENT ────────────────────────────
//
// AN ATTRIBUTE BAG CAN DELETE ITS OWN BLOCK, AND NOTHING SAYS SO. That is the class, and it is the
// worst failure shape this grammar has: the document reads correct to a person, every surface stays
// internally consistent — a claims bar's numerator and denominator shrink together, so the row still
// reads clean — and the only tell is a count nobody is comparing. Measured across four projects in a
// single day: 19 claims marked `met` unreadable, BOTH of buAPI RFC-053's approval blocks absent (so
// a document everyone read as "awaiting his verdict" had NO PRESS SURFACE AT ALL, and he was sent to
// press it twice), and BUApp ARC-001's `O-effects-engine` objective missing from its own arc while
// sitting at `state=doing`.
//
// FIVE CAUSES KNOWN, each found separately and after the fact:
//   1. a trailing SECOND attribute bag — `…note="…"}{told=x}` (G-53; the writer is fixed, a raw or
//      regex rebuild can still emit one)
//   2. an ANGLE BRACKET in a tag attribute (G-78; the opener is scanned now, so this one is closed)
//   3. a BACKSLASH-ESCAPED QUOTE — this grammar has no escape; the carrier is `&quot;`
//   4. an EMPTY ATTRIBUTE VALUE — `verdict=` with nothing after it. `verdict=""` is fine and a bare
//      key with no `=` is fine; one character apart, in the colon spelling only
//   5. UNBALANCED BRACKETS on the opener — a stray `]` past the closed bag (bisected by BUApp)
//
// WHY THIS LIVES HERE AND NOT IN A TEST — SEVEN INSTRUMENTS WERE POINTED AT THIS CLASS IN ONE DAY
// AND EVERY ONE WAS WRONG, none caught by whoever wrote it:
//   · hunting G-53's SHAPE with `\{[^}]*\}\{[^}]*\}` — a character class that cannot cross a `}`,
//     which is precisely the defect G-53 fixed. Under-reported by more than half.
//   · testing `/^<[a-z]/` — tag openers only — and reporting clean over nine colon-form lines it
//     never examined.
//   · counting opener lines INSIDE FENCED CODE, so systemview RFC-075 ("a claim carries its proof")
//     reported three of its own teaching examples as broken.
//   · matching parsed blocks by an `id=` scraped with a regex that also matches an id inside the
//     claim's quoted LABEL, so RFC-073 L666 was called broken while parsing fine.
//   · counting the INLINE names as block openers, and reporting 61 hits of which 56 were ordinary
//     sentences beginning with a chip.
//   · classifying against the raw line, so prose inside a `note=` describing attributes ("the kind=
//     is deliberately left alone") read as an empty-value hit. A DOCUMENT ABOUT THE GRAMMAR IS THE
//     DOCUMENT MOST LIKELY TO BE MISREAD BY A CHECK ON THE GRAMMAR.
//   · and this file's own first draft wrote `line.trim() !== line.trim()` as its inline guard — a
//     tautology that excluded nothing.
// A blind spot is invisible from inside the detector that has it. Five agents each maintaining their
// own detector is five quiet wrong answers rather than one right one, so the check sits beside the
// parse it checks, reads its vocabulary from `NAMES`, walks fences with the same rule `tagsToFences`
// walks them with, and is called by whoever needs it.
//
// IT IS CAUSE-AGNOSTIC BY CONSTRUCTION, which is the only thing that survives a sixth cause: COUNT
// every opener line in BOTH spellings, PARSE, COMPARE BY LINE. `tagsToFences` is line-preserving, so
// a parsed block's line addresses the file on disk. `classify` is a courtesy to the reader and is
// never how a loss is found.
const BLOCK_NAMES = NAMES.filter((n) => !INLINE_NAMES.has(n));

// An opener in either spelling. The colon form needs `:{2,}` — a single colon is the INLINE
// directive and is legal mid-sentence. The tag form cannot match `</name>`, since `/` is not a name
// character.
const OPEN_COLON = /^\s*:{2,}\s*([A-Za-z][\w-]*)/;
const OPEN_TAG = /^\s*<([A-Za-z][\w-]*)[\s/>]/;

/**
 * Every line that OPENS a block and parsed into nothing — `[{ line, name, text, cause }]`, empty
 * when the document is sound. `parse` is this file's own, so a caller can never disagree with the
 * engine about what a block is.
 *
 * The four INLINE names (`report` `file` `ns` `ui`) count as openers ONLY when the tag or directive
 * is ALONE on its line: `<report id="R" as="planning"/>` is a document's registration leaf and its
 * loss means a document written to nobody, while `<file>path</file>, which also…` is an ordinary
 * sentence that happens to begin with a chip. One rule separates them, and it is not the name.
 */
async function lostBlocks(source, opts = {}) {
  // A WRONGLY-CALLED CHECKER MUST NOT LOOK LIKE A CLEAN DOCUMENT. `String(anObject)` is
  // "[object Object]", which has no openers and therefore reports PERFECTLY SOUND — and a zero from a
  // misused instrument is indistinguishable from a zero from a healthy file, which is the exact
  // disease this whole file exists to catch, one level up in the tooling. Reported by BUStudio
  // 2026-12-13, who read `.blocks` off the Promise `parse()` returns (it is async and resolves to a
  // flat ARRAY), got zero, and nearly concluded the members block was not found at all. Null and
  // undefined stay legal — "no document" is a real thing to ask about — but a non-string that is not
  // nullish is a bug in the caller and says so.
  if (source != null && typeof source !== "string") {
    throw new TypeError(
      `lostBlocks needs the document's TEXT, got ${typeof source} — parse() is async and resolves to a flat array, ` +
        `so a forgotten await (or reading .blocks off the Promise) lands here`
    );
  }
  const src = String(source == null ? "" : source);
  const lines = src.split("\n");
  let inCode = false;
  const openers = [];
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { inCode = !inCode; return; }
    if (inCode) return; // a block inside a fence is an ILLUSTRATION — G-77 and G-78 both carry one
    const m = OPEN_COLON.exec(line) || OPEN_TAG.exec(line);
    if (!m) return;
    const name = m[1];
    // AN INVENTED BLOCK NAME IS THE SAME LOSS WEARING A DIFFERENT COAT, AND IT HIDES FROM A
    // VOCABULARY CHECK BY DEFINITION. `:::gap-claim[…]{id=… kind=contractual}` parses perfectly as a
    // directive named `gap-claim` — and NOTHING implements that name: not the renderer registry, not
    // NAMES, not the claim counters, not the mark door (which matches `claim\b` and so refuses it).
    // Measured 2026-12-13: four documents across two repos carrying claims no claim surface can see,
    // including two on autobot's own G-78. A detector reporting "baseline 0" over those is a
    // detector that lies, which is the failure its own header is about.
    //
    // The rule is narrow on purpose — a name is suspicious only when a REGISTERED name is one of its
    // hyphen-separated parts. `gap-claim` and `rfc-claim` are caught; an arbitrary `:::notes` fence
    // or a word nobody registered is not, because flagging every unregistered directive would cry
    // wolf over ordinary authoring.
    if (!NAMES.includes(name)) {
      // The LAST registered part, not the first: in a hyphenated name the head noun is on the right,
      // so `gap-claim` means a claim on a gap rather than a gap. Reading it the other way told the
      // author to write `<gap>`, which is a registration leaf and not remotely what they meant.
      const borrowed = name.split("-").filter((part) => NAMES.includes(part)).pop();
      if (borrowed) openers.push({ line: i + 1, name, text: line.trim(), invented: borrowed });
      return;
    }
    if (!BLOCK_NAMES.includes(name) && !aloneOnLine(line, name)) return;
    openers.push({ line: i + 1, name, text: line.trim() });
  });
  // A MEMBERS LINE THAT NAMES NOBODY IS A DOCUMENT WHOSE EVERY DECISION REACHES NOBODY, and it is
  // the same class one layer down: not an invented BLOCK name, an invented ATTRIBUTE name. Measured
  // 2026-12-13 — `<members agents="buapp|buapi|bustudio" project="BUApp"/>` on BUApp's ARC-001.
  // `agents=` is read by NOTHING: the host wants `attrs.who`, the renderer's `whoOnLine` defaults to
  // `"who"`, every writer in both repos emits `who=`, and the handbook documents `::members{who=}`
  // throughout. So the line renders, the document looks like it has members, and `audienceOf`
  // resolves an empty list — at which point `firesOf` drops the block ("a block with no audience
  // does not fire and does not error", c15) and nothing anywhere says so.
  //
  // WHAT IT COST: ten objectives at `state=done` on that arc, every one `hasFired=true`, ZERO fires;
  // 36 firing blocks on one BUApp meeting document, zero fires. Every agent that finished an
  // objective believed the members had been told, and §3.5's instruction to read `told=` back as a
  // receipt cannot be followed — an unstamped block and a fully-delivered one look identical.
  //
  // READING `agents=` AS A SECOND SPELLING WOULD BE THE WRONG FIX and is deliberately not done here.
  // A second reader for one idea is the drift this grammar keeps paying for; the line is wrong and
  // should say so rather than being quietly understood.
  const members = (() => {
    let fenced = false;
    for (let k = 0; k < lines.length; k += 1) {
      if (/^\s*(```|~~~)/.test(lines[k])) { fenced = !fenced; continue; }
      if (fenced) continue;
      if (/^\s*(?::{2,}\s*members\b|<members[\s/>])/.test(lines[k])) return { line: k + 1, text: lines[k].trim() };
    }
    return null;
  })();

  if (!openers.length && !members) return [];
  let blocks;
  try {
    blocks = await parse(src);
  } catch (e) {
    return openers.map((o) => ({ ...o, cause: `the document does not parse at all: ${(e && e.message) || e}` }));
  }
  const seen = new Set(blocks.map((b) => b.line));
  // The members line is checked against the PARSE, not the text: a line whose `who=` the parser
  // cannot see is exactly the failure, however the attribute is spelled.
  const out = [];
  if (members) {
    const leaf = blocks.find((b) => b.name === "members" && b.line === members.line);
    const who = String((leaf && leaf.attrs && leaf.attrs.who) || "").trim();
    // THE HARDER HALF, AND IT IS THE ONE THAT NEARLY FOOLED THREE AGENTS IN ONE AFTERNOON: a
    // well-formed `who=` carrying values that resolve to NOBODY. It is identical from the outside —
    // the line parses, the chips draw, `audienceOf` returns a NON-EMPTY list, and then
    // `deliverToMembers` drops every one of them on `if (!named.includes(s.projectCode)) continue`,
    // which is literal and case-sensitive against the session's projectCode, NOT the agent slot.
    // So `who="buapp|buapi|bustudio"` reaches exactly as few people as `agents=` did, and reads
    // exactly as correct. Measured 2026-12-13: BUApp's ARC-001 was repaired from `agents=` to `who=`
    // and STILL reached nobody until the values were changed to `BUApp|buAPI|BUStudio` as well.
    //
    // THE CODES ARE THE CALLER'S TO SUPPLY — `opts.codes`. This module must not read a roster: the
    // grammar is the platform's and the agents are the harness's, and a parser that knows who exists
    // is a parser that cannot be tested on a fixture. With no codes given, only the structural check
    // above runs, which is the honest default.
    //
    // AND IT ONLY APPLIES TO A REGISTERED DOCUMENT. `announceDocument` refuses an unregistered one
    // outright ("not a registered document"), so an audience there means nothing — and the handbook
    // page that DOCUMENTS this block carries a live `::members{who=odion}` to draw the chips for its
    // reader. A document about the grammar is the document most likely to be misread by a check on
    // the grammar; that lesson was paid for twice this morning and is honoured here by construction
    // rather than by an exemption list.
    const codes = Array.isArray(opts.codes) ? opts.codes.filter(Boolean) : null;
    if (leaf && who && codes && codes.length && registrationsOf(blocks).length) {
      const named = who.split(/[|,]/).map((x) => x.trim()).filter(Boolean);
      const reachable = named.filter((x) => codes.includes(x));
      // PARTIAL SILENCE COUNTS TOO. `who="BUApp|buapi"` delivers to one and drops the other without a
      // word, which is the same loss for the member who was dropped — the document just is not
      // ENTIRELY silent, so a "reaches nobody" bar would miss it. Zero instances across 20 documents
      // today, which is exactly when a check is cheapest to get right.
      if (named.length && reachable.length < named.length) {
        const fires = blocks.filter((b) => FIRING[b.name] && hasFired(b)).length;
        const unreachable = named.filter((x) => !codes.includes(x));
        const near = unreachable
          .map((x) => codes.find((c) => c.toLowerCase() === x.toLowerCase()))
          .filter(Boolean);
        out.push({
          line: members.line,
          name: "members",
          text: members.text,
          cause:
            (reachable.length
              ? `this members line silently drops ${JSON.stringify(unreachable.join("|"))} — only ${JSON.stringify(reachable.join("|"))} can be delivered to`
              : `this members line names ${named.length === 1 ? "somebody" : "people"} nobody can deliver to — ${JSON.stringify(named.join("|"))} reaches no one`) +
            `; membership is matched literally and case-sensitively against a session's projectCode, never the agent slot` +
            (near.length ? `. The codes meant here are ${JSON.stringify(near.join("|"))}` : "") +
            (fires && !reachable.length ? ` (${fires} block${fires === 1 ? " on it has" : "s on it have"} already fired into silence)` : ""),
        });
      }
    }
    if (leaf && !who) {
      const fires = blocks.filter((b) => FIRING[b.name] && hasFired(b)).length;
      out.push({
        line: members.line,
        name: "members",
        text: members.text,
        cause:
          `this members line names nobody — the audience is \`who=\`, and nothing anywhere reads any other spelling, ` +
          `so every decision on this document reaches no one` +
          (fires ? ` (${fires} block${fires === 1 ? " on it has" : "s on it have"} already fired into silence)` : ""),
      });
    }
  }
  // An invented name PARSES, so the line-match test can never find it — it is reported on the name
  // alone, with the registered name it borrowed, because that is the block the author meant.
  return out.concat(openers
    .filter((o) => o.invented || !seen.has(o.line))
    .map((o) => ({
      ...o,
      cause: o.invented
        ? `no block is registered under the name "${o.name}" — it parses and nothing renders, counts or marks it; the author meant <${o.invented}>`
        : classify(o.text),
    })));
}

// ALONE means the whole line is this one tag or directive and nothing else — the discriminator
// between a registration leaf and a sentence that starts with a chip.
const aloneOnLine = (line, name) =>
  new RegExp(`^\\s*(?::{2,}${name}(?:\\[[^\\]]*\\])?\\s*(?:\\{.*\\})?|<${name}(?:\\s[^]*?)?(?:/>|>[^<>]*</${name}>))\\s*$`).test(line);

// WHY it is lost, for the reader of the failure — classified against the line with every QUOTED
// VALUE BLANKED, because prose inside a `note=` is the thing most likely to look like the defect it
// is describing. Returns a sentence, or "" when none of the five fits — an unclassified loss is a
// finding (a sixth cause), never a reason to drop the line.
function classify(text) {
  const blanked = text.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  // SEVERAL LEAF DIRECTIVES ON ONE LINE, AND NONE OF THEM PARSES. A leaf directive owns its whole
  // line — `::commit{sha=a} ::commit{sha=b}` is not two chips, it is zero, because the first one's
  // match runs to end-of-line and then fails its own anchor. Measured twice: `::file[a] · ::file[b]`
  // in BUApp reports this morning, and three commit records on one line in a BUApp report written
  // this afternoon. It is the most natural thing in the world to write and the most completely
  // silent — three shas, no chips, no error. Classified first because the line LOOKS fine in every
  // other respect, so every cause below would read as "not it" and the reader would be told nothing.
  const leaves = (blanked.match(/(?:^|\s):{2}(?!:)[A-Za-z][\w-]*/g) || []).length
    + (blanked.match(/(?:^|\s)<[A-Za-z][\w-]*(?=[\s/>])/g) || []).length;
  if (leaves > 1)
    return `${leaves} block openers share this line — a leaf directive owns its whole line, so NONE of them parses; put each on its own line`;
  if (/\\"/.test(text)) return "a backslash-escaped quote — this grammar has no escape; carry it as &quot;";
  if (/\}\s*\{/.test(blanked)) return "a second attribute bag — readers see only the last one, so the id and state are gone";
  if (/[A-Za-z_][\w-]*=(?=[\s}>]|$)/.test(blanked)) return "an attribute written key= with no value — key=\"\" is fine and a bare key is fine";
  // AN OPENER THAT WRAPPED IS NOT A STRAY BRACKET, and the two want opposite fixes. A label that
  // runs onto the next line leaves `[` unclosed here — nothing is stray and nothing is extra, so
  // "a stray ] or [" sends the reader hunting a character that is not in the file. Reported by
  // buAPI 2026-12-18 against two invisible `::decision` openers in one RFC, both of them wraps.
  // More `[` than `]` is the WRAP; more `]` than `[` is the bracket that closes the label early.
  const opens = (text.match(/\[/g) || []).length;
  const closes = (text.match(/\]/g) || []).length;
  if (opens > closes)
    return "the opener does not close on its own line — a [label] that wraps leaves the directive unclosed; keep the whole opener, bag and all, on one line";
  if (closes > opens)
    return "an extra ] on the opener — it closes the label early and the rest of the line becomes prose";
  if (/=\s*`/.test(blanked)) return "a backtick in an unquoted value — quote the value";
  if (/=\s*[^\s"'][^\s}>]*[<>]/.test(blanked)) return "an angle bracket in an unquoted value";
  return "";
}

module.exports = { parse, normalizeFences, lostBlocks, TYPES };
