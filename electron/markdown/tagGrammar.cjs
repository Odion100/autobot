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
  "approval", "decision", "tasks", "task", "group", "decisions", "commit", "record", "branch",
  "instructions", "step", "walkthrough", "walkstep", "component", "callout", "glance", "details",
  "columns", "col", "tabs", "tab", "carousel", "slide",
];

const CODE_FENCE = /^\s*(```|~~~)/;
const TAG_CLOSE = /^(\s*)<\/([A-Za-z][\w-]*)>\s*$/;
const TAG_SELF = /^(\s*)<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)\s*\/>\s*$/;
const TAG_ONELINE = /^(\s*)<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)>(.*)<\/\2>\s*$/;
const TAG_OPEN = /^(\s*)<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)>\s*$/;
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
    else if (val !== "" && !/[\s"'{}]/.test(val)) parts.push(`${key}=${val}`);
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
// So the gate is the inline vocabulary, not the registry, and the refusal is the file's own
// doctrine — A JAM STAYS VISIBLE. A `<commit/>` that shows up as `<commit/>` tells the author
// exactly what went wrong; `:commit{…}` tells them nothing and reads as the engine being broken.
// A commit record wants its own line, and leaving the tag intact is what says so.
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
  // THE LABEL IS NOT OPTIONAL INLINE. All four inline forms are a chip for a THING — a path, a
  // namespace, a route, a report — and the matchers that render them require `[…]`. `<file
  // path="x"/>` mid-sentence has no label, so it would translate into `:file{path=x}`, which is
  // again a directive nothing draws. It stays a tag instead.
  if (!label) return null;
  return `:${name}[${label}]${d.bag ? `{${d.bag}}` : ""}`;
};

const translateInline = (line, registered) => {
  const parts = line.split(/(`[^`]*`)/); // inline code is quoted speech, never structure
  let changed = false;
  const swap = (m, name, a, body) => {
    if (!registered.has(name) || !INLINE_NAMES.has(name)) return m;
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
      const node = { open: n, close: -1, children: [] };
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
    const len = Math.max(3, maxChild + 1);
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
    let m;
    if ((m = line.match(TAG_SELF)) && registered.has(m[2])) {
      const attrs = parseTagAttrs(m[3]);
      if (!attrs) continue;
      const d = toDirectiveBag(attrs);
      if (!d) continue;
      edits.set(n, leafLine(m[1], m[2], d.label, d.bag));
    } else if ((m = line.match(TAG_ONELINE)) && registered.has(m[2])) {
      const attrs = parseTagAttrs(m[3]);
      if (!attrs) continue;
      const body = m[4].trim();
      if (body.includes("]") || body.includes("<")) continue; // not carryable as a bracket label
      const d = toDirectiveBag(attrs);
      if (!d || (d.label && body)) continue; // two labels is an authoring error — stay text
      edits.set(n, leafLine(m[1], m[2], body || d.label, d.bag));
    } else if ((m = line.match(TAG_CLOSE))) {
      const top = stack[stack.length - 1];
      if (top && top.name === m[2]) {
        stack.pop();
        pairs.push({ open: top.line, close: n, name: top.name, indent: top.indent, attrs: top.attrs });
      }
      // no match → the closer stays text, and whatever it failed to close stays text too
    } else if ((m = line.match(TAG_OPEN)) && registered.has(m[2])) {
      const attrs = parseTagAttrs(m[3]);
      if (!attrs) continue;
      stack.push({ line: n, name: m[2], indent: m[1], attrs });
    } else if (line.includes("<")) {
      const t = translateInline(line, registered);
      if (t != null) edits.set(n, t);
    }
  }
  // anything still on the stack never closed — it stays text, visibly

  for (const p of pairs) {
    const d = toDirectiveBag(p.attrs);
    if (!d) continue;
    // Three colons is enough everywhere — normalizeAllFences recomputes every container's true
    // depth (children + 1) over the finished document, tag-born and colon-born fences alike.
    const fence = ":::";
    edits.set(p.open, `${p.indent}${fence}${p.name}${d.label ? `[${d.label}]` : ""}${d.bag ? `{${d.bag}}` : ""}`);
    edits.set(p.close, `${p.indent}${fence}`);
  }

  if (!edits.size) return text;
  const out = lines.map((l, n) => (edits.has(n) ? edits.get(n) : l));
  return normalizeAllFences(out).join("\n");
};

const DIR_LEAF = /^(\s*)::(?!:)([A-Za-z][\w-]*)(?:\[([^\]]*)\])?\s*(?:\{([^}]*)\})?\s*$/;
const DIR_OPEN = /^(\s*)(:{3,})([A-Za-z][\w-]*)(?:\[([^\]]*)\])?\s*(?:\{([^}]*)\})?\s*$/;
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

const inlineToTag = (line, registered) => {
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
        if (!registered.has(name) || !INLINE_NAMES.has(name)) return m;
        const lm = rest.match(/^\[([^\]]*)\]/);
        const bm = rest.match(/\{([^}]*)\}$/);
        const label = lm ? lm[1] : "";
        const pairs = parseBag(bm ? bm[1] : "");
        if (!pairs) return m;
        const attrs = toTagAttrs(pairs, "");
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

const toTagAttrs = (pairs, label) => {
  // REFUSE WHAT THE READER CANNOT READ BACK — the emitter's one law. A `"` ends the value early;
  // a `<` or `>` inside any attr value makes the whole tag line unreadable to TAG_OPEN (measured
  // 2026-12-12, the first boot-sweep migration: four lines whose values held `run:<source>`,
  // `<statement>`, `<Module>.<method>` came out as tags nothing could parse — raw text in his
  // window). Such lines STAY COLON: honest residue, both spellings parse, nothing is sprung.
  const UNREADABLE = /["<>]/;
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
      const t = inlineToTag(line, registered);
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
const TAG_WRITE = /^(\s*)<([A-Za-z][\w-]*)((?:\s[^<>]*?)?)\s*(\/?)>(.*)$/;

const setTagLineAttr = (row, key, value, names) => {
  const line = String(row == null ? "" : row);
  const m = line.match(TAG_WRITE);
  if (!m) return null;
  const indent = m[1], name = m[2], attrsRaw = m[3], selfClose = m[4], rest = m[5];
  if (!new Set(names || NAMES).has(name)) return null;
  const pairs = parseTagAttrs(attrsRaw);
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
  const m = String(row == null ? "" : row).match(TAG_WRITE);
  if (!m || !new Set(names || NAMES).has(m[2])) return null;
  const pairs = parseTagAttrs(m[3]);
  if (!pairs) return null;
  const out = {};
  for (const p of pairs) if (p.val != null) out[p.key] = p.val;
  return out;
};

module.exports = { tagsToFences, fencesToTags, setTagLineAttr, tagLineAttrs, NAMES };
