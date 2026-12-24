// EVERY BLOCK ANSWERS TO A TAG — one grammar, two spellings, translated at the seams.
// (The plan: reports/2026-12-11-tags-as-authoring-form-planning.md. RFC-085 stood down on his word.)
//
// `tagsToFences(source)` turns tag-form blocks (`<decision id="x">` … `</decision>`) into the
// directive form every parser already reads; `fencesToTags(source)` is its inverse, kept for the
// sweep that runs on his word alone. Both are pure source→source transforms applied BEFORE any
// parse, so no parser ever learns a second grammar.
//
// TWO BYTE-IDENTICAL COPIES, because three parse seams sit in two trees and CRA will not import
// from outside `src/` while the host must not require into it:
//   - systemview `src/shared/tagGrammar.js` — the window pipeline (Markdown.js) and the chat
//     renderer (chatMessage.js)
//   - autobot `electron/markdown/tagGrammar.cjs` — the host (parse.cjs, the watcher's settle)
// A parity test in autobot's `tests/` asserts the files are IDENTICAL and runs fixtures through
// both — stronger than the shape-compare the runSpec twins settle for, possible here because both
// copies are plain CommonJS.
//
// THE INVARIANTS, each one load-bearing:
//   - LINE-PRESERVING. One tag line becomes one directive line, so every line-addressed consumer
//     (presses, marks, task check-offs) stays correct against the file on disk.
//   - REGISTERED NAMES ONLY. An unknown tag is inert text — this is never a general HTML door.
//   - AND INLINE IS A SHORTER LIST THAN REGISTERED. Only `report`, `file`, `ns` and `ui` have a
//     one-colon form any renderer draws, and all four want a label. A registered name written
//     mid-sentence that is not one of them stays a visible tag rather than becoming a directive
//     nothing can draw — the same refusal, applied to position instead of to spelling.
//   - NO TAGS, NO TOUCH. A source with no registered tag line returns IDENTICAL (===), so every
//     existing document parses exactly as it always has — two parses that differ in a pre-pass are
//     two parses.
//   - COMPUTED FENCES. Named closers make depth derivable, so the translator computes every colon
//     count itself (children + 1, min 3 — the normalizeFences rule) over the WHOLE document after
//     translating, so a tag container wrapping or wrapped by existing colon fences still lands with
//     every outer fence longer than every inner one. A tag-authored document cannot hold a
//     fence-length error.
//   - A JAM STAYS VISIBLE. An unclosed or mismatched tag does not translate — it stays literal
//     text on the page, which is the opposite of the anonymous-closer jam (G-72) that silently
//     swallowed 400 lines.
//   - THE QUOTE TRAP IS REFUSED, NOT SPRUNG. A tag attribute whose value holds a literal `"` (via
//     single quotes) cannot be carried by the directive bag — one such value deleted 22 claim
//     blocks on a later write — so that line is left untranslated rather than written into the trap.

// The registered block names — the window registry's keys, duplicated here because the host has no
// registry to read. The parity test holds this list to `registry.js`; a block added there without
// landing here fails that test by name.
const NAMES = [
  "ns", "ui", "file", "diff", "help", "chart", "test", "image", "members", "run", "cmd", "load",
  "topology", "logs", "question", "ask", "thread", "reply", "arc", "rfc", "report", "gap",
  "objective", "cue", "prompt", "credentials", "objectives", "progress", "claim", "claims",
  // `review` is a COUNTERSIGNING REVIEWER'S ACCOUNT, a child of the claim it signs (G-77). The
  // badge recorded only THAT someone signed, never WHY — which is the whole value of the second
  // mind — and the refusal it returned pointed at a document thread no door can open. RFC-075 made
  // a claim a container that carries its proof, so the reviewer's reasoning is another child of the
  // same container: durable, in the claim's own fold, and it never touches the author's note=.
  // A NAME ABSENT FROM THIS LIST DOES NOT TRANSLATE and renders as visible source text, so this is
  // the step that looks optional and is not.
  "review",

  "approval", "decision", "tasks", "task", "group", "decisions", "commit", "record", "branch",
  "instructions", "step", "walkthrough", "walkstep", "component", "callout", "glance", "details",
  "columns", "col", "tabs", "tab", "carousel", "slide",
  "lifecycle", "state", "edge", "lap",

  // RFC-085 — the concept grammar. Four blocks: `ontology` (the scoped container), `concept` (the
  // unit — a card with a body, a Why, provenance chips and relations), `relation` (a self-closing
  // edge leaf: verb + to= + relationship=), `uses` (the untyped reference leaf). The `(id, scope)`
  // key, the span rule and the address forms live in the meta-ontology corpus (docs/ontology/);
  // autobot's store, cutter and gate build against these names.
  "ontology", "concept", "relation", "uses",
];

// A FENCE WIDTH FLOOR, PER KIND. A thread's is four — not "one deeper to be safe", but the width a
// thread needs to do the one thing a thread is for: hold replies written into it later.
const FLOOR = { thread: 4 };

const CODE_FENCE = /^\s*(```|~~~)/;
const TAG_CLOSE = /^(\s*)<\/([A-Za-z][\w-]*)>\s*$/;

// A CLOSER AT THE END OF A PROSE LINE — `…deliberately not made quietly.</callout>`. By every HTML
// instinct that is a perfectly closed block, and the opener already accepts the mirror of it (text
// trailing `<claim id="x">` becomes the label), so the asymmetry is invisible until a reader meets
// the raw tags on the page. Measured 2026-12-20 on a chat message: both sides trailing, the whole
// block reached the screen as literal source.
//
// The directive closer must own its line, and this translator cannot spend a line it was not
// given — a press writes back BY LINE NUMBER, so an inserted line aims every later press one row
// wrong. The line-safe reading is to spend the BLANK LINE that follows instead: a blank holds no
// content and carries no press, and `:::` needs no blank after it (`:::` then a paragraph is
// already what a normal close emits). The count is unchanged, so every line-addressed consumer
// holds. With no blank line after it the closer stays text, exactly as before.
const TAG_CLOSE_TRAILING = /^(.*\S)\s*<\/([A-Za-z][\w-]*)>\s*$/;
const BLANK_LINE = /^\s*$/;

// THE OPENING TAG IS SCANNED, NOT REGEXED — AND A `>` INSIDE A QUOTED VALUE IS NOT THE END OF IT.
//
// These were four regexes carrying `[^<>]*?` for the attribute section, so the FIRST `>` anywhere
// in the line closed the tag. A note saying `count >= 2`, `Users/<id>/<file>`, `dev:<device_id>` or
// an address in angles therefore ended the tag early, the rest of the line became prose, and the
// block was simply GONE — not rendered, not counted, its proofs not collected, and nothing said so.
// buAPI filed it (G-78) after Odion spotted one claim missing in the window by eye. Measured across
// every registered project: 37 blocks invisible in seven documents, in two repos that had not
// noticed. The values were ordinary technical prose — a bound, a key shape, an address.
//
// AND A SECOND SHAPE WAS BEING DROPPED FOR A DIFFERENT REASON, found the same day in BUApp's RFC-70
// on the claim Odion named. `TAG_OPEN` ended in `>\s*$`, so the body had to start on the NEXT line.
// Our emitter always writes it that way (`label="…"`), but a person — and an agent writing by
// hand — writes `<claim id="x">the statement`, body beginning on the opener, exactly as HTML
// allows. That dropped too, just as silently. Reading what an author would naturally write is the
// whole point of having the tag spelling, so the scanner accepts it and hands the trailing text
// back as the first line of the body.
//
// `scanOpen` walks the line once: it tracks quotes, so a `<` or `>` inside `"…"` or `'…'` is
// ordinary text, and it reports where the tag actually ended. Same technique as `findAttrBag`'s
// walk of a `{…}` bag — one proven approach, used again rather than a fifth clever regex.
const TAG_NAME = /^(\s*)<([A-Za-z][\w-]*)/;

/**
 * Scan one line for an opening (or self-closing) tag.
 * Returns { indent, name, attrsRaw, selfClose, rest } — `rest` is whatever followed the tag on the
 * same line — or null when the line does not open a tag at all (an unterminated `<` included, which
 * stays text, visibly, exactly as a mismatched tag does).
 */
function scanOpen(line) {
  const head = TAG_NAME.exec(line);
  if (!head) return null;
  const start = head[0].length; // first index after the tag name
  let quote = null;
  for (let i = start; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "<") return null; // a second opener before this one closed — not a tag line
    if (c !== ">") continue;
    const raw = line.slice(start, i);
    const selfClose = /\/\s*$/.test(raw);
    return {
      indent: head[1],
      name: head[2],
      attrsRaw: selfClose ? raw.replace(/\/\s*$/, "") : raw,
      selfClose,
      rest: line.slice(i + 1),
    };
  }
  return null; // the tag never closed on this line — text, not a block
}

// THE THREE BROKEN MATCHERS ARE GONE, not merely unused. `TAG_SELF`, `TAG_ONELINE` and `TAG_OPEN`
// sat here declared and called by nothing once `scanOpen` took over — the exact `[^<>]*?` shape
// this file's comments spend forty lines warning about, left in the file as a pattern for the next
// reader to copy. A dead regex that models the bug is worse than no example.
const ATTR = /([A-Za-z_][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

// HTML-style attr string → ordered [{key, val}] (val undefined for a bare key). Null when the
// string holds anything the tokenizer cannot account for — an unparseable bag means the line stays
// text rather than translating into something the author did not write.
const parseTagAttrs = (raw) => {
  const out = [];
  const s = raw || "";
  s.replace(ATTR, (m, key, dq, sq, bare) => {
    out.push({ key, val: dq != null ? dq : sq != null ? sq : bare });
    return m;
  });
  if (s.replace(ATTR, "").trim() !== "") return null;
  return out;
};

// AN UNQUOTED VALUE HOLDING AN ANGLE BRACKET DELETES THE WHOLE BLOCK, SILENTLY — G-78.
//
// Measured 2026-12-06: `{id=x state=met n=a>b}` yields NO block at all, while `{... n="a>b"}`
// reads back perfectly. The key is irrelevant; the bare `>` is the whole cause. remark-directive's
// grammar does not admit it in an unquoted value, so the directive stops being a directive and
// becomes a paragraph — and a claim that is a paragraph is a claim that is not counted, not
// rendered, and not found by anything looking for it. Nothing errors.
//
// OUR OWN TOKENIZER ACCEPTS IT (`BAG_TOKEN`'s bare branch is `[^\s}]+`), which is exactly the
// asymmetry worth closing: the grammar we advertise reads it, so the reader should too. Quoting on
// the way IN costs nothing and changes no file — this is the read path; `write.cjs` owns what
// lands on disk, and `toTagAttrs` already quotes everything it emits.
//
// FENCE-AWARE, because the documents where this matters are full of EXAMPLES of the broken form
// (G-77 and G-78 both carry one), and rewriting inside a fence would silently edit the thing the
// author is pointing at.
const ANGLE_BARE = /(^|\s)([#.]?[A-Za-z_][\w:-]*)\s*=\s*([^\s"'}]*[<>][^\s"'}]*)/g;

const quoteAngledBagValues = (text) => {
  if (!/[<>]/.test(text)) return text; // fast path — most documents carry no angle at all
  let inCode = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) { inCode = !inCode; return line; }
      if (inCode) return line;
      const m = DIR_OPEN.exec(line);
      if (!m || !m[5] || !/[<>]/.test(m[5])) return line;
      const bag = m[5];
      const fixed = bag.replace(ANGLE_BARE, (_all, pre, key, val) => `${pre}${key}="${val}"`);
      return fixed === bag ? line : line.replace(`{${bag}}`, `{${fixed}}`);
    })
    .join("\n");
};

// The directive bag from tag attrs: label= lifts into the bracket label; everything else lands as
// key=value, quoted when it must be. Null refuses the line (the quote trap, a `]` in a label).
const toDirectiveBag = (pairs) => {
  let label = "";
  const parts = [];
  for (const { key, val } of pairs) {
    if (val != null && val.includes('"')) return null; // the deletion trap — refuse, never spring
    if (key === "label") {
      if (val != null && val.includes("]")) return null;
      label = val || "";
      continue;
    }
    if (val == null) parts.push(key);
    // WHEN A VALUE MAY GO BARE — and the list is MEASURED against the real parser, not guessed.
    // A bare bag value carrying a backtick, `<`, `>` or `=` does not degrade: remark-directive
    // fails the WHOLE directive and the block vanishes (parse returns 0 blocks). Measured
    // 2026-12-13 over every punctuation character; those four and whitespace/quotes/braces are the
    // entire set, and the fix is simply to quote instead of going bare.
    //
    // THREE OF THEM BIT THE SAME DAY. A real claim carried note="`speechQueue.test.js`" in RFC-074
    // and had been invisible since; and freeing `<`/`>` in `toTagAttrs` an hour earlier made the
    // emitter able to produce `note=dev:<device_id>` BARE, which is the same deletion arriving from
    // the opposite direction. The settle round-tripped it perfectly — tag → colon → tag — because a
    // fixed-point test never looks at whether the state in the MIDDLE parses. It does now.
    else if (val !== "" && !/[\s"'{}`<>=]/.test(val)) parts.push(`${key}=${val}`);
    else parts.push(`${key}="${val}"`);
  }
  return { label, bag: parts.join(" ") };
};

const leafLine = (indent, name, label, bag) =>
  `${indent}::${name}${label ? `[${label}]` : ""}${bag ? `{${bag}}` : ""}`;

// THE INLINE PASS — a tag INSIDE a sentence becomes the inline directive (one colon): a file
// LINKED in prose, an ns chip, a ui link. Position decides kind exactly as the colon grammar does:
// the same tag alone on its line is the leaf (embed), woven into a sentence it is the link.
// Backtick spans are split out first so an example in inline code stays an example, and only
// registered names translate — bare prose cannot trip it because the match requires real tag
// syntax (`<name …/>` or `<name>body</name>` on one line).
//
// BEING REGISTERED IS NOT THE SAME AS HAVING AN INLINE FORM, AND CONFUSING THE TWO PUT RAW SOURCE
// ON HIS SCREEN. Measured 2026-12-13: three `<commit sha="…"/>` written on one line of a chat
// message came out as the literal text `:commit{sha=c1ecb5fc project=systemview-test}` ×3. The
// gate was `registered.has(name)` — all fifty-odd block names — but only FOUR of them render as a
// one-colon directive anywhere, and the chat's inline matcher is narrower still:
// `/:(report|file|ns|ui)\[…\]/` in chatLinks.js, which also REQUIRES a bracketed label. Everything
// else was being translated into a directive no renderer has, so the source landed as prose.
//
// AND THAT REFUSAL HELD UNTIL THERE WAS SOMETHING BETTER TO DRAW. Its reasoning was A JAM STAYS
// VISIBLE: a `<commit/>` that shows up as `<commit/>` tells the author what went wrong, where
// `:commit{…}` tells them nothing and reads as the engine being broken. True of a directive
// NOTHING renders — and the premise, not the logic, is what changed. Every registered block now has
// a generic inline chip behind it (`src/atoms/Markdown/inlineBlock.js`), drawn by the document
// renderer and the chat's own parser alike, so a block written mid-sentence names itself and what
// it points at instead of breaking. His ask, twice: *"there should be an inline. for. All
// interactive markdowns … that's how a lot of them just break too."*
//
// So the gate is the REGISTRY again, and the four names below keep a narrower job: they are the
// ones whose own component IS the chip — a `:file[…]` navigates, a generic chip does not. autobot's
// `parse.cjs` reads this set as the names that are never a block (`BLOCK_NAMES`), which is the same
// fact from the other side, so it must not grow to the whole vocabulary.
const INLINE_NAMES = new Set(["report", "file", "ns", "ui"]);
const INLINE_PAIR = /<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)>([^<>]*)<\/\1>/g;
const INLINE_SELF = /<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)\s*\/>/g;

const inlineDirective = (name, attrsRaw, body) => {
  const attrs = parseTagAttrs(attrsRaw);
  if (!attrs) return null;
  const d = toDirectiveBag(attrs);
  if (!d) return null;
  const txt = (body || "").trim();
  if (d.label && txt) return null; // two labels is an authoring error — stay text
  const label = txt || d.label;
  if (label && label.includes("]")) return null;
  // A LABEL IS NO LONGER REQUIRED, AND THAT IS THE SELF-CLOSING CASE. `<file src="x"/>` written
  // mid-sentence has no label, so this returned null and the tag reached the page as literal source
  // — one of the two measured breakages (2026-12-18). A chip derives its text from the most
  // identifying attribute it carries when there is no label (`identOf`), and both matchers that read
  // one — `INLINE_DIR` here and `LINKISH` in `chatLinks.js` — now accept a bag with no bracket.
  // What still cannot be carried is NEITHER: `:name` on its own identifies nothing and would be a
  // chip with no subject, so that stays a tag.
  if (!label && !d.bag) return null;
  return `:${name}${label ? `[${label}]` : ""}${d.bag ? `{${d.bag}}` : ""}`;
};

// BRACKETS IN A LABEL ONLY HAVE TO BALANCE — they are not forbidden. The directive parser is
// micromark's, and it reads a label the way it reads a link label: `::callout[a chip :file[x] and
// words]` parses into THREE children — text, a nested `file` textDirective, text — not a label cut
// short at the first `]`. Measured 2026-12-19 against remark-directive itself. So the test is depth,
// never presence; an unbalanced `]` really would end the label early and that one still refuses.
const balanced = (text) => {
  let depth = 0;
  for (const ch of text) {
    if (ch === "[") depth += 1;
    else if (ch === "]" && (depth -= 1) < 0) return false;
  }
  return depth === 0;
};

const translateInline = (line, registered) => {
  const parts = line.split(/(`[^`]*`)/); // inline code is quoted speech, never structure
  let changed = false;
  const swap = (m, name, a, body) => {
    if (!registered.has(name)) return m;
    const t = inlineDirective(name, a, body);
    if (t == null) return m;
    changed = true;
    return t;
  };
  const out = parts
    .map((seg) =>
      seg.startsWith("`")
        ? seg
        : seg.replace(INLINE_PAIR, (m, n2, a, b) => swap(m, n2, a, b)).replace(INLINE_SELF, (m, n2, a) => swap(m, n2, a, ""))
    )
    .join("");
  return changed ? out : null;
};

// Rebuild every container fence bottom-up (children + 1, min 3) — the host's normalizeFences rule,
// run over the translated document so mixing tag containers into existing colon fences cannot leave
// an outer fence at or below an inner one. Unbalanced comes back untouched: guessing at repair
// could eat someone's writing.
const normalizeAllFences = (lines) => {
  let inCode = false;
  const stack = [];
  const roots = [];
  for (let n = 0; n < lines.length; n++) {
    if (CODE_FENCE.test(lines[n])) { inCode = !inCode; continue; }
    if (inCode) continue;
    if (/^\s*:{3,}\s*[a-zA-Z]/.test(lines[n])) {
      // The KIND is carried on the node because the floor below is per kind — `thread` must come
      // out at four whatever is nested inside it.
      const kind = (lines[n].match(/^\s*:{3,}\s*([a-zA-Z][\w-]*)/) || [])[1] || "";
      const node = { open: n, close: -1, children: [], kind };
      (stack.length ? stack[stack.length - 1].children : roots).push(node);
      stack.push(node);
    } else if (/^\s*:{3,}\s*$/.test(lines[n])) {
      if (!stack.length) return lines;
      stack.pop().close = n;
    }
  }
  if (stack.length || inCode) return lines;
  const apply = (node) => {
    let maxChild = 0;
    node.children.forEach((c) => { maxChild = Math.max(maxChild, apply(c)); });
    // THE PER-KIND FLOOR, same as docEdit's — and leaving it out of this half made the tag form of
    // a thread UNREPLYABLE. `api/reports.js` matches `/^(:{4,})thread\{/`, because a thread has to
    // stay wider than the replies that will be written into it later. A `<thread>` with no
    // container child normalised to `:::thread` here, three colons, which that matcher rejects —
    // so `reply` answered "no thread" AND "threads: []", saying the document had none at all.
    // Measured 2026-12-18, while the doctrine was being rewritten to tell every agent to write
    // tags. One definition, exported, so the two halves cannot drift again.
    const len = Math.max(FLOOR[node.kind] || 3, maxChild + 1);
    lines[node.open] = lines[node.open].replace(/:{3,}/, ":".repeat(len));
    lines[node.close] = lines[node.close].replace(/:{3,}/, ":".repeat(len));
    return len;
  };
  roots.forEach(apply);
  return lines;
};

/**
 * Tag-form blocks → directive form. Pure, line-preserving; returns the SAME string when no
 * registered tag line is present.
 */
const tagsToFences = (source, names) => {
  const text = String(source == null ? "" : source);
  const registered = new Set(names || NAMES);
  if (!/<[A-Za-z]/.test(text)) return text; // fast path — most documents
  const lines = text.split("\n");

  // First walk: classify candidate tag lines and match container pairs. A closer that does not
  // match the innermost open, or an open never closed, leaves BOTH sides as text.
  let inCode = false;
  const stack = []; // open tag candidates: { line, name, indent, attrs }
  const edits = new Map(); // lineNo → replacement
  const pairs = []; // matched containers: { open, close, name, indent, attrs }
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    if (CODE_FENCE.test(line)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const close = line.match(TAG_CLOSE);
    const op = close ? null : scanOpen(line);
    // A closer trailing prose is read as one only when three things hold, and the FIRST is what a
    // regression sweep over 252 documents taught: the line must not itself OPEN a registered block.
    // `<claim id="cTRY" …>one statement</claim>` ends in a closer and trails prose, and it is the
    // one-line LEAF form — read as a trailing closer it was stolen to close the container three
    // claims above it, which silently merged two claims in RFC-075.
    // Then: the blank line below it has to be there to spend, and the prose half must close nothing
    // else. That last judgement is made AFTER the inline pass, the same way the leaf case makes it —
    // `See <file …>the file</file> here.</callout>` holds a `</file>` that is a complete pair and
    // carries fine, while `a</inner></outer>` holds a closer with no opener and would need the
    // second line this reading does not have.
    let trail = null;
    if (!close && !(op && registered.has(op.name))) {
      const t = line.match(TAG_CLOSE_TRAILING);
      const top = stack[stack.length - 1];
      if (t && top && top.name === t[2] && BLANK_LINE.test(lines[n + 1] ?? "x")) {
        const carried = translateInline(t[1], registered) ?? t[1];
        if (!/<\/[A-Za-z]/.test(carried)) trail = { name: t[2], text: carried };
      }
    }
    if (close || trail) {
      const name = close ? close[2] : trail.name;
      const top = stack[stack.length - 1];
      if (top && top.name === name) {
        stack.pop();
        pairs.push({ open: top.line, close: n, name: top.name, indent: top.indent, attrs: top.attrs, lead: top.lead, trail: trail ? trail.text : null });
      }
      // no match → the closer stays text, and whatever it failed to close stays text too
    } else if (op && registered.has(op.name)) {
      // A REGISTERED TAG OPENING A LINE IS NOT AUTOMATICALLY A BLOCK, AND FAILING TO BE ONE MUST NOT
      // COST IT THE INLINE READING. Every exit below used to `continue`, which skips the inline pass
      // at the bottom of this loop — so a chip that STARTS a sentence (`<file>path</file>, whose
      // proceedings are…`) was read as a container opener, rejected because its lead holds a `<`,
      // and then never offered to `translateInline` at all. It reached the reader as literal
      // `<file>…</file>` source text. Measured 2026-12-13 by a cause-agnostic sweep: 35 such lines
      // across BUApp and work-manager. The SAME chip mid-sentence was always fine, which is exactly
      // why it survived this long — the bug needed the tag to be first on its line, and nobody
      // reading a document thinks of that as a different case.
      //
      // So each "stay text" exit now falls through to `inline()`, which is gated on the REGISTRY: any
      // registered name gets the inline reading it now has, and an unregistered one stays visibly
      // text. A lead that cannot be a bracket label (it holds a `]`) still stays text — that is a
      // jam with nothing better to draw, which is the one case the old doctrine was really about.
      const inline = () => {
        const t = translateInline(line, registered);
        if (t != null) edits.set(n, t);
      };
      const attrs = parseTagAttrs(op.attrsRaw);
      if (!attrs) { inline(); continue; }
      // Does the rest of the line close this same tag? Then it is the one-line leaf form.
      const shut = op.rest.match(new RegExp(`^([\\s\\S]*)</${op.name}>\\s*$`));
      if (op.selfClose && !op.rest.trim()) {
        const d = toDirectiveBag(attrs);
        if (!d) { inline(); continue; }
        // AN INDENTED LEAF DOES NOT PARSE — the same fact as the bodied case below, and the
        // self-closing half of it. `::commit{sha=…}` under a list item is a lazy paragraph line and
        // the block is simply gone; the inline spelling parses at any indent and now draws a chip
        // for every registered name, so an indent picks it. At column 0 nothing changes.
        if (op.indent) { inline(); continue; }
        edits.set(n, leafLine(op.indent, op.name, d.label, d.bag));
      } else if (op.selfClose) {
        // A SELF-CLOSING TAG IS NEVER A CONTAINER, and without this line it was treated as one.
        //
        // `<commit sha="…" /> — the two seam claims now point at the walk` starts its line and
        // carries text after it, so it misses the leaf branch above (which needs the line to itself)
        // and finds no `</commit>` to close it — and fell through to the container arm, which
        // pushed it onto the open-tag stack to wait for a closer that cannot exist. The stack entry
        // is never matched, the line is never translated, and what reaches the page is the raw
        // source. Measured 2026-12-21 in buAPI's chat: `<commit sha="b53e924" />` on screen as text.
        //
        // His rule, and it is the general one: *"any block that doesn't take content in the middle
        // should be able to work as a self-closing [tag]"* — the slash says there is no body, so the
        // only question left is POSITION. Alone on its line it is the leaf above; anywhere else,
        // including the start of a line with prose after it, it is the inline chip.
        inline();
        continue;
      } else if (shut) {
        const body = shut[1].trim();
        // AN INDENTED LEAF DIRECTIVE DOES NOT PARSE, AND A CHIP UNDER A LIST ITEM IS INDENTED BY
        // DEFINITION. remark-directive reads `::file[x]` only at column 0; at a list item's
        // continuation indent it is a lazy paragraph line and the directive is simply gone —
        // measured 2026-12-13, three chips sitting as literal `<file>…</file>` in BUApp and buAPI
        // reports. The INLINE spelling parses at ANY indent and draws the same chip, so for the four
        // inline names an indent picks `:file[x]` over `::file[x]`. Narrow on purpose: a tag with a
        // BODY only, so a registration leaf (`<report id=… />`, never indented) cannot take this path.
        if (op.indent && body) { inline(); continue; }
        // A ONE-LINE BLOCK MAY HOLD A CHIP, and refusing that put raw `<callout>…</callout>` source
        // on his screen. The body becomes the bracket label, so a nested TAG cannot ride along — but
        // its inline DIRECTIVE can, because the label is parsed and a nested directive inside one is
        // a child node rather than a flattened string. So translate the inner tags first and judge
        // what is left: `<callout>at <file>x</file> here</callout>` carries as `[at :file[x] here]`.
        const carried = translateInline(body, registered) ?? body;
        const d = !balanced(carried) || carried.includes("<") ? null : toDirectiveBag(attrs);
        if (!d || (d.label && carried)) { inline(); continue; } // two labels is an authoring error
        edits.set(n, leafLine(op.indent, op.name, carried || d.label, d.bag));
      } else {
        // A CONTAINER — and text trailing the opener is its LABEL, not a lost line.
        // `<claim id="x">the statement` is what a person writes; the colon form carries that
        // statement in the bracket label, and this translator is LINE-PRESERVING, so the trailing
        // text cannot become a line of its own. Folding it into the label is both the only
        // line-preserving reading and the semantically right one — it is where `:::claim[…]` puts
        // it. A lead that cannot be a label (it holds a `]`), or one competing with an explicit
        // `label=`, stays text rather than being guessed at.
        const lead = op.rest.trim();
        if (lead && (lead.includes("]") || lead.includes("<"))) { inline(); continue; }
        stack.push({ line: n, name: op.name, indent: op.indent, attrs, lead });
      }
    } else if (line.includes("<")) {
      const t = translateInline(line, registered);
      if (t != null) edits.set(n, t);
    }
  }
  // anything still on the stack never closed — it stays text, visibly

  for (const p of pairs) {
    const d = toDirectiveBag(p.attrs);
    if (!d) continue;
    // TEXT THAT TRAILED THE OPENER IS THE LABEL (see scanOpen). An explicit `label=` wins and the
    // lead is then an authoring conflict, so the line stays text rather than silently picking one.
    if (p.lead && d.label) continue;
    const label = d.label || p.lead || "";
    // Three colons is enough everywhere — normalizeAllFences recomputes every container's true
    // depth (children + 1) over the finished document, tag-born and colon-born fences alike.
    const fence = ":::";
    edits.set(p.open, `${p.indent}${fence}${p.name}${label ? `[${label}]` : ""}${d.bag ? `{${d.bag}}` : ""}`);
    if (p.trail == null) edits.set(p.close, `${p.indent}${fence}`);
    else {
      // The prose keeps its own line — already carrying the inline pass from the walk, so a chip in
      // the last sentence survives — and the blank line below it becomes the closer.
      edits.set(p.close, p.trail);
      edits.set(p.close + 1, `${p.indent}${fence}`);
    }
  }

  if (!edits.size) return text;
  const out = lines.map((l, n) => (edits.has(n) ? edits.get(n) : l));
  return normalizeAllFences(out).join("\n");
};

// THE BAG IS THE BRACES THAT CLOSE THE LINE, so it is matched GREEDILY TO THE LAST `}` — never
// `[^}]*`, which stops at the first `}` inside a quoted value and then fails the anchor, leaving the
// whole line unrecognised. Measured 2026-12-13: a decision in the Stellar-mode plan carried
// chose="… hooks match {step: <milestone>} regardless …", so `fencesToTags` could not read its own
// colon form — and the watcher's settle therefore moved that document OUT of tag form on every
// save. Same `[^}]*` disease the claim readers had; `parseBag` below already tokenizes quoted
// values correctly, so widening the span is the whole fix.
const DIR_LEAF = /^(\s*)::(?!:)([A-Za-z][\w-]*)(?:\[([^\]]*)\])?\s*(?:\{(.*)\})?\s*$/;
const DIR_OPEN = /^(\s*)(:{3,})([A-Za-z][\w-]*)(?:\[([^\]]*)\])?\s*(?:\{(.*)\})?\s*$/;
const DIR_CLOSE = /^(\s*)(:{3,})\s*$/;
const BAG_TOKEN = /([#.]?[A-Za-z_][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+)))?/g;

// Directive bag → ordered [{key, val}], with remark-directive's #id/.class shorthand resolved.
const parseBag = (raw) => {
  const out = [];
  const s = raw || "";
  s.replace(BAG_TOKEN, (m, key, dq, sq, bare) => {
    const val = dq != null ? dq : sq != null ? sq : bare;
    if (key.startsWith("#")) out.push({ key: "id", val: key.slice(1) });
    else if (key.startsWith(".")) out.push({ key: "class", val: key.slice(1) });
    else out.push({ key, val });
    return m;
  });
  if (s.replace(BAG_TOKEN, "").trim() !== "") return null;
  return out;
};

// The inline inverse — `:file[notes]{src=x}` in a sentence → `<file src="x">notes</file>`. The
// match demands a label or a bag right after the name (a bare `:word` in prose — a ratio, a time,
// an emoticon — never translates), exactly one leading colon, and backtick spans are left alone.
const INLINE_DIR = /(^|[^:\w]):([a-z][\w-]*)((?:\[[^\]]*\]\{[^}]*\})|(?:\[[^\]]*\])|(?:\{[^}]*\}))/g;

// A line that is NOTHING BUT one inline directive. It renders as a chip today — a one-colon
// directive alone on its line is still a textDirective inside a paragraph — and the tag it converts
// to would be read back as a LEAF, which is a different block at a different weight. See `pinLink`.
// AT COLUMN 0 ONLY. An INDENTED inline directive needs no pin — the forward pass already picks the
// inline reading at an indent, because a leaf directive does not parse there at all. Pinning it too
// would write `render="link"` into every chip under a list item to restate a rule the grammar
// already keeps.
const WHOLE_INLINE = /^:[a-z][\w-]*(?:\[[^\]]*\])?(?:\{[^}]*\})?[ \t]*$/;

const inlineToTag = (line, registered, pinLink) => {
  const parts = line.split(/(`[^`]*`)/);
  let changed = false;
  const out = parts
    .map((seg) => {
      if (seg.startsWith("`")) return seg;
      return seg.replace(INLINE_DIR, (m, pre, name, rest) => {
        // SYMMETRIC WITH THE INLINE PASS, AND THE ROUND TRIP IS WHY. The settle is
        // `fencesToTags(tagsToFences(src))`, so anything this turns into a tag must be something
        // `tagsToFences` will turn back. With the inline vocabulary now gated to four names, a
        // document's existing `:commit{sha=…}` converted to `<commit sha="…"/>` would come back as
        // visible text on the next read — a block that renders today, broken by a sweep. Gated the
        // same way, it stays a colon directive on disk and keeps rendering exactly as it does now.
        if (!registered.has(name)) return m;
        const lm = rest.match(/^\[([^\]]*)\]/);
        const bm = rest.match(/\{([^}]*)\}$/);
        const label = lm ? lm[1] : "";
        const pairs = parseBag(bm ? bm[1] : "");
        if (!pairs) return m;
        // THE PIN, AND IT IS THE ROUND TRIP'S ONE REAL HAZARD. With every registered name now
        // convertible, `:commit{sha=…}` ALONE on its line becomes `<commit sha="…"/>` alone on its
        // line, which the forward pass reads as the LEAF — so a save would quietly promote a chip
        // into a full block. `render="link"` says out loud what position used to say implicitly,
        // and the renderer honours it from any position, so the rendering survives the settle. It
        // is only written where the ambiguity exists: mid-sentence, position already answers.
        const pinned = pinLink && !pairs.some((pr) => pr.key === "render") ? [...pairs, { key: "render", val: "link" }] : pairs;
        const attrs = toTagAttrs(pinned, "", true); // inline: the reader here is still a regex
        if (attrs == null || label.includes("<")) return m;
        changed = true;
        return (
          pre +
          (label
            ? `<${name}${attrs ? ` ${attrs}` : ""}>${label}</${name}>`
            : `<${name}${attrs ? ` ${attrs}` : ""}/>`)
        );
      });
    })
    .join("");
  return changed ? out : null;
};

const toTagAttrs = (pairs, label, inline) => {
  // REFUSE WHAT THE READER CANNOT READ BACK — the emitter's one law, and the list SHRANK the day
  // the reader grew. A `"` still ends a value early and this grammar has no escape for it, so a
  // value holding one can never be carried; that line stays colon — honest residue, both spellings
  // parse, nothing is sprung.
  //
  // `<` AND `>` WERE ON THIS LIST AND ARE NOT ANY MORE, for the block forms. They were refused
  // because `TAG_OPEN` carried `[^<>]*?` and the first `>` closed the tag (measured 2026-12-12, the
  // first boot-sweep migration: four values holding `run:<source>`, `<statement>`,
  // `<Module>.<method>` came out as tags nothing could parse). `scanOpen` walks the opener
  // quote-aware now, so `note="count >= 2"` reads back exactly as written.
  //
  // LEAVING THEM REFUSED AFTER THE READER WAS FIXED WAS NOT CAUTION — IT WAS A MUTATION. The
  // watcher's settle is `fencesToTags(tagsToFences(src))` (sessions.cjs), so a tag the forward pass
  // could suddenly read and the inverse still refused did not stay put: it came back as COLONS, and
  // the save meant to PRESERVE the canonical form is what rewrote it. Measured 2026-12-13, hours
  // after the reader landed: six systemview documents found sitting in colon form that had been
  // written as tags, nobody having edited them. An asymmetric round trip is not a refusal — it is
  // an edit, and it fires on every save of every angle-bearing document.
  //
  // INLINE STAYS STRICT. `INLINE_PAIR`/`INLINE_SELF` are still regexes carrying `[^<>]*?` — the
  // four inline chips are read by a matcher that has not been taught the walk — so an angle in one
  // of their values genuinely cannot be read back, and `inline` says so at the call site.
  const UNREADABLE = inline ? /["<>]/ : /"/;
  const parts = [];
  if (label) {
    if (UNREADABLE.test(label)) return null;
    parts.push(`label="${label}"`);
  }
  for (const { key, val } of pairs) {
    if (val == null) parts.push(key);
    else if (UNREADABLE.test(val)) return null;
    else parts.push(`${key}="${val}"`);
  }
  return parts.join(" ");
};

/**
 * Directive form → tag form — the sweep's instrument, inverse of tagsToFences. Pure and
 * line-preserving the same way. Containers carry their label as label="…"; a leaf's label becomes
 * the tag body (`<task id="t1">label</task>`), a bare leaf self-closes.
 */
const fencesToTags = (source, names) => {
  const text = String(source == null ? "" : source);
  const registered = new Set(names || NAMES);
  const lines = text.split("\n");
  let inCode = false;
  const stack = []; // every open container; translated ones carry their name
  const edits = new Map();
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    if (CODE_FENCE.test(line)) { inCode = !inCode; continue; }
    if (inCode) continue;
    let m;
    if ((m = line.match(DIR_OPEN))) {
      // INDEXED, NOT DESTRUCTURED — sparse elision destructuring (`const [, a, , b] = m`) makes
      // CRA's webpack lose this whole CJS module's exports: every import of it then fails with
      // "does not contain a default export". Bisected to exactly this syntax, 2026-12-12.
      const indent = m[1], name = m[3], label = m[4], bag = m[5];
      if (!registered.has(name)) { stack.push(null); continue; }
      const pairs = parseBag(bag);
      const attrs = pairs && toTagAttrs(pairs, label || "");
      if (attrs == null) { stack.push(null); continue; }
      stack.push({ open: n, name, indent, attrs });
    } else if ((m = line.match(DIR_CLOSE))) {
      const top = stack.pop();
      if (top) {
        edits.set(top.open, `${top.indent}<${top.name}${top.attrs ? ` ${top.attrs}` : ""}>`);
        edits.set(n, `${top.indent}</${top.name}>`);
      }
    } else if ((m = line.match(DIR_LEAF))) {
      const indent = m[1], name = m[2], label = m[3], bag = m[4];
      if (!registered.has(name)) continue;
      const pairs = parseBag(bag);
      if (!pairs) continue;
      const attrs = toTagAttrs(pairs, "");
      if (attrs == null) continue;
      const lbl = label || "";
      if (/[<>]/.test(lbl)) continue; // a label the one-line pair form cannot carry — stays colon
      edits.set(
        n,
        lbl
          ? `${indent}<${name}${attrs ? ` ${attrs}` : ""}>${lbl}</${name}>`
          : `${indent}<${name}${attrs ? ` ${attrs}` : ""}/>`
      );
    } else if (line.includes(":")) {
      const t = inlineToTag(line, registered, WHOLE_INLINE.test(line));
      if (t != null) edits.set(n, t);
    }
  }
  if (!edits.size) return text;
  return lines.map((l, n) => (edits.has(n) ? edits.get(n) : l)).join("\n");
};

// WRITE ONE ATTRIBUTE ONTO A TAG LINE — the press writer's door into the stored form. With the
// canonical flipped to tags (his decision 2026-12-12), the one consumer that WRITES raw lines
// (write.cjs setOne — presses, marks, told= stamps) meets tag-form lines on disk; this is the
// grammar knowledge it borrows rather than growing a second dialect of its own. Returns the
// rebuilt line, or null when the row is not a registered tag line (the caller then takes its
// colon path — order matters there: the colon fallback APPENDS a bag to any line, which on a tag
// line would be corruption, so the tag attempt goes first).
// value null = remove the attribute. A double quote in a value swaps to a single quote — HTML
// attributes have no escape in this grammar either, and losing a character's shape beats losing
// the block (the same rule the bag writer lives by).
// AND IT READS THE LINE WITH `scanOpen`, THE SAME WALK THE READER USES. This was its own regex
// carrying `[^<>]*?`, which made it the costliest instance of the whole family: a press on a claim
// whose note held `count >= 2` did not merely fail — `setOne` takes the colon path on null, and the
// colon path APPENDS a bag to a bagless line, so the press wrote
// `<claim … note="segmentCount >= 2">{0=s 1=t 2=a 3=t 4=e}` onto his document and recorded no mark
// at all. Measured 2026-12-13. Every other site in this family reported an absence; this one
// corrupted the line it could not read.
const setTagLineAttr = (row, key, value, names) => {
  const line = String(row == null ? "" : row);
  const op = scanOpen(line);
  if (!op) return null;
  const indent = op.indent, name = op.name, selfClose = op.selfClose ? "/" : "", rest = op.rest;
  if (!new Set(names || NAMES).has(name)) return null;
  const pairs = parseTagAttrs(op.attrsRaw);
  if (!pairs) return null;
  let next;
  if (value == null) {
    next = pairs.filter((p) => p.key !== key);
    if (next.length === pairs.length) return null; // nothing to remove — a real no-change answer
  } else {
    const safe = String(value).replace(/"/g, "'");
    let replaced = false;
    next = pairs.map((p) => (p.key === key ? ((replaced = true), { key, val: safe }) : p));
    if (!replaced) next.push({ key, val: safe });
  }
  const attrs = next.map((p) => (p.val == null ? p.key : `${p.key}="${p.val}"`)).join(" ");
  return `${indent}<${name}${attrs ? ` ${attrs}` : ""}${selfClose ? "/" : ""}>${rest}`;
};

// READ a tag line's attributes back as a plain object — setTagLineAttr's reading half, for the
// callers (the mark door) that must know what a line already says before deciding what the write
// means. Null when the row is not a registered tag line; values come back unquoted.
const tagLineAttrs = (row, names) => {
  const op = scanOpen(String(row == null ? "" : row));
  if (!op || !new Set(names || NAMES).has(op.name)) return null;
  const pairs = parseTagAttrs(op.attrsRaw);
  if (!pairs) return null;
  const out = {};
  for (const p of pairs) if (p.val != null) out[p.key] = p.val;
  return out;
};

module.exports = { tagsToFences, fencesToTags, setTagLineAttr, tagLineAttrs, quoteAngledBagValues, NAMES, INLINE_NAMES, FLOOR };
