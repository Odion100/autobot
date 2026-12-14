// RFC-073 §3.1 — WRITE.CJS: set this attribute on this line of this file. The third file of the
// markdown capability, beside parse.cjs (read) and blocks.cjs (what the grammar means).
//
// This is the write that puts `verdict=`, `state=`, `sha=`, `told=` and a claim's
// `state= by= at= note=` into a document, and it must not have two implementations. It is ported
// from SystemView's `setDirectiveAttr` (Markdown.js) VERBATIM in behaviour — same null-removes,
// same empty-value-quoting, same no-op answers — and `tests/markdown-write.js` holds both to the
// same fixture answers until the package seam (RFC-053 §4) lets the renderer import this file and
// retire its copy. Until that seam exists there are, honestly, two copies; the test is what keeps
// them one in behaviour.
//
// IT IS ALSO THE AGENT'S DOOR: an agent marks a claim or moves an objective through a verb over
// this function, not by hand-editing the line — one writer, so a mark written by an agent is the
// same write a press makes. The verb enforces what the block cannot (a claim mark from an agent
// without `note=` is refused); this file only writes.
const fs = require("fs");

// WRITE THE WHOLE FILE OR NONE OF IT. `fs.writeFileSync` TRUNCATES and then writes, so any reader
// landing inside that window sees a SHORT file — and the readers here are parsers, so a short file
// is a document with fewer claims rather than an error. Measured as a mechanism 2026-12-06 while
// chasing a registry row that read total 5 / met 0 against a direct parse of the same document
// reading total 6 / met 1: both document writers in this system were in-place, and the settle
// rewrites files unprompted (triggered by a git checkout, not by an author), so the two races
// constantly.
//
// tmp + rename IS the fix and it is cheap: rename is atomic within a filesystem, and the temp file
// is created BESIDE the target so it is never on a different one. A reader sees the old bytes or
// the new bytes, never half of either.
function writeAtomic(absPath, text) {
  const tmp = `${absPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, absPath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}


/**
 * Rewrite one or several attributes inside a directive's `{…}` on a given source LINE (1-based).
 * `pairs` is `{ key: value }` — a null value REMOVES the attribute (un-answering a question has to
 * leave the document looking unanswered), an empty or whitespace-carrying value is QUOTED
 * (`members=""` parses as present-and-empty; `members=` is not a directive at all).
 * Returns the new source, or null when nothing changed.
 */
function setAttr(source, line, pairs) {
  const entries = Object.entries(pairs || {});
  if (!entries.length) return null;
  let next = String(source == null ? "" : source);
  let changed = false;
  for (const [key, value] of entries) {
    const n = setOne(next, line, key, value);
    if (n != null) {
      next = n;
      changed = true;
    }
  }
  return changed ? next : null;
}

// THE BAG IS TOKENIZED, NEVER REGEXED THROUGH. A naive `(^|\s)key=` scan matches inside a QUOTED
// VALUE — measured 2026-10-25: five claims whose `note="…told= is the baseline…"` had the told=
// stamp written INTO THE NOTE'S PROSE, no real attribute landed, and the blocks re-fired forever.
// So the inner bag is split into real pairs (quotes respected) and rebuilt.
function parseBag(inner) {
  const pairs = [];
  const re = /([A-Za-z_][\w-]*)=("[^"]*"|'[^']*'|[^\s}]*)|(\S+)/g;
  let m;
  while ((m = re.exec(inner))) {
    if (m[1]) pairs.push({ key: m[1], val: m[2] });
    else pairs.push({ key: null, val: m[3] }); // a bare word (a class shorthand) — kept verbatim
  }
  return pairs;
}
const bagToString = (pairs) => pairs.map((p) => (p.key ? `${p.key}=${p.val}` : p.val)).join(" ");

// FIND THE TRAILING ATTRIBUTE BAG — quote- AND label-aware, the ported twin of SystemView's shared
// findAttrBag (src/shared/docHash.js). A character class `/\{([^}]*)\}\s*$/` used to FIND the bag,
// and it cannot cross a `}`: so a note that already carries one — written by another door, or by
// hand — made the match FAIL, and the next write appended a second bag (`…note="…}…"}{told=x}`),
// after which the claim lost its id/state/by and a countersignature landed in the orphan block
// (G-53, measured on BUApp RFC-74 line 229). sanitizeValue keeps THIS writer from adding a raw
// brace; the finder is what lets it still read back a line some other door braced. Two copies
// until the RFC-053 §4 package seam retires this one; tests/markdown-write.js holds them to one
// behaviour. The bag is the top-level `{` whose `}` closes the line; a `{`/`}` inside a quoted
// value or a directive label is not it.
function findBag(row) {
  const line = String(row == null ? "" : row);
  const lastNonSpace = line.replace(/\s+$/, "").length - 1;
  if (lastNonSpace < 0 || line[lastNonSpace] !== "}") return null;
  let labelDepth = 0;
  let quote = null;
  let bagStart = -1;
  let start = -1;
  let close = -1;
  for (let i = 0; i <= lastNonSpace; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (bagStart >= 0) {
      if (c === '"' || c === "'") quote = c;
      else if (c === "}") {
        start = bagStart;
        close = i;
        bagStart = -1;
      }
      continue;
    }
    if (c === "[") labelDepth += 1;
    else if (c === "]" && labelDepth > 0) labelDepth -= 1;
    else if (c === "{" && labelDepth === 0) bagStart = i;
  }
  if (close !== lastNonSpace) return null;
  return { index: start, inner: line.slice(start + 1, close), full: line.slice(start) };
}

// One attribute on one line — the ported body.
// The three characters the attribute grammar cannot round-trip, and what they become. `"` would
// terminate the value early; `{`/`}` would confuse the end-of-line bag matcher.
const UNWRITABLE = /["{}]/;
const SWAP = { '"': "'", "{": "(", "}": ")" };
const sanitizeValue = (v) => String(v).replace(/["{}]/g, (c) => SWAP[c]);
const wouldSanitize = (v) => v != null && UNWRITABLE.test(String(v));

function setOne(source, line, key, value) {
  const lines = String(source).split("\n");
  const i = line - 1;
  if (i < 0 || i >= lines.length) return null;
  const row = lines[i];
  // THE TAG BRANCH GOES FIRST (canonical = tags, his decision 2026-12-12). The colon fallback
  // below APPENDS a bag to a bagless line — on a tag-form line that is corruption, not a write.
  // setTagLineAttr answers null for anything that is not a registered tag line, so every colon
  // line still takes the path it always took.
  {
    const tagged = require("./tagGrammar.cjs").setTagLineAttr(row, key, value);
    if (tagged != null) {
      if (tagged === row) return null;
      lines[i] = tagged;
      return lines.join("\n");
    }
  }
  // THE ATTR BAG IS THE BRACES AT THE END OF THE LINE — never the first on it. A claim's label may
  // quote a block (`::claim[Write \`::rfc{id=…}\` …]{id=c8}`), and matching the first braces wrote
  // the told= stamp INTO THE EXAMPLE (measured 2026-10-25, RFC-073 c8/c9). A directive's own
  // attributes always close the line.
  const braces = findBag(row);
  if (value == null) {
    if (!braces) return null;
    const pairs = parseBag(braces.inner);
    const kept = pairs.filter((p) => p.key !== key);
    if (kept.length === pairs.length) return null;
    const rebuilt = kept.length ? `{${bagToString(kept)}}` : "";
    const next = row.slice(0, braces.index) + rebuilt + row.slice(braces.index + braces.full.length).replace(/\s+$/, "");
    if (next === row) return null;
    lines[i] = next;
    return lines.join("\n");
  }
  // THE GRAMMAR HAS NO ESCAPE, so a character the bag cannot represent must never reach the line.
  // Measured 2026-10-25 (systemview-test, marking RFC-076): a `"` inside a note= value was escaped
  // by JSON.stringify as \", the grammar read the backslash as data and the quote as the
  // terminator, and the WHOLE ::claim BLOCK stopped parsing — 22 of 41 claims silently deleted
  // while every write reported success. Braces are the same class: a `{` in a value defeats the
  // end-of-line bag matcher above, so the NEXT write appends a second bag instead of extending the
  // first. Both reproduce in one line and neither is visible in the receipt.
  //
  // SUBSTITUTE RATHER THAN REFUSE. A note is required on a claim mark and notes legitimately quote
  // people, so refusing would block honest writes and push callers back to hand-editing — which is
  // what the one-writer rule exists to prevent. The swap costs a character's shape; losing the
  // block costs the claim. Never silent: writeAttr reports which keys were touched.
  const encoded = (() => {
    const safe = sanitizeValue(value);
    return safe === "" || /[\s"']/.test(safe) ? JSON.stringify(safe) : safe;
  })();
  let next;
  if (!braces) {
    next = `${row}{${key}=${encoded}}`;
  } else {
    const pairs = parseBag(braces.inner);
    const hit = pairs.find((p) => p.key === key);
    if (hit) hit.val = encoded;
    else pairs.push({ key, val: encoded });
    next = row.slice(0, braces.index) + `{${bagToString(pairs)}}` + row.slice(braces.index + braces.full.length);
  }
  if (next === row) return null;
  lines[i] = next;
  return lines.join("\n");
}

/**
 * The FILE door — read, setAttr, write back. `{ ok, changed }`, and `changed: false` is a real
 * answer (stamping `told=` that is already there must not rewrite the file and fire the watcher).
 * Never throws into a caller's emit: a path that cannot be read answers with an error.
 */
function writeAttr(absPath, line, pairs) {
  let text;
  try {
    text = fs.readFileSync(absPath, "utf8");
  } catch {
    return { ok: false, error: `cannot read ${absPath}` };
  }
  const next = setAttr(text, line, pairs);
  if (next == null) return { ok: true, changed: false };
  try {
    writeAtomic(absPath, next);
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
  // Say what was altered. A caller that quoted somebody deserves to know its quote became an
  // apostrophe — silence here would just be a quieter version of the bug this closes.
  const sanitized = Object.entries(pairs || {})
    .filter(([, v]) => wouldSanitize(v))
    .map(([k]) => k);
  return { ok: true, changed: true, ...(sanitized.length ? { sanitized } : {}) };
}

/**
 * READ the end-of-line bag back as an object — the SAME tokenizer `setOne` writes through, which
 * is the whole reason it lives here. A caller that needs to know what a directive already says
 * (the mark door, deciding whether it is countersigning or flipping) must not regex the row: a
 * `note="…state=met…"` matches a naive scan and the door then acts on prose. Values come back
 * unquoted; a bare word is ignored.
 */
function attrsOf(row) {
  // a TAG line's attributes read through the same grammar module the writer uses — one reader,
  // whichever spelling the line wears (canonical = tags, his decision 2026-12-12)
  const tagged = require("./tagGrammar.cjs").tagLineAttrs(row);
  if (tagged != null) return tagged;
  const braces = findBag(row);
  if (!braces) return {};
  const out = {};
  for (const p of parseBag(braces.inner)) {
    if (!p.key) continue;
    const v = String(p.val == null ? "" : p.val);
    out[p.key] = /^"[\s\S]*"$|^'[\s\S]*'$/.test(v) ? v.slice(1, -1) : v;
  }
  return out;
}

module.exports = { writeAtomic, setAttr, writeAttr, sanitizeValue, attrsOf };
