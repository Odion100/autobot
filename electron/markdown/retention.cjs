// RFC-076 §4.6 — THE ONE CLOCK-WRITTEN STATE. A report may declare `retain=<window>`, the hub
// stamps the reader's FIRST OPEN into its own ledger (~/.autobot/documents-opened.json — the
// hub's file, read here and never written: the fact is about the reader's attention, and this
// side only asks), and when openedAt + retain elapses the sweep writes
// `retired=<date> retiredAs=expired` INTO THE LEAF — the file stays the single state (RFC-073),
// the write re-fires the parse, and the row follows. Reversible like every report ending: the
// un-retire press clears it, and divert restarts the ledger clock.
//
// `permanent` and an undeclared/unparseable window both mean NO CLOCK — expiry is never guessed.
const fs = require("fs");
const os = require("os");
const path = require("path");

const OPENED = () =>
  process.env.AUTOBOT_DOCUMENTS_OPENED || path.join(os.homedir(), ".autobot", "documents-opened.json");

function openedMap() {
  try {
    const raw = JSON.parse(fs.readFileSync(OPENED(), "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

const UNIT = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
function parseRetain(retain) {
  const r = String(retain || "").trim().toLowerCase();
  if (!r || r === "permanent") return null;
  const m = r.match(/^(\d+(?:\.\d+)?)([smhdw])$/);
  return m ? Number(m[1]) * UNIT[m[2]] : null;
}

/**
 * Walk report rows; write the expiry into each leaf whose declared window has run out since the
 * reader's first open. Returns the ids it retired. The leaf edit is surgical — the first
 * `::report{…}` whose attrs carry the row's id — so an example leaf later in a document is never
 * the one that gets stamped.
 */
// STAMP THE LEAF — IN WHICHEVER FORM THE DOCUMENT ACTUALLY CARRIES IT.
//
// THIS CLOCK WAS DEAD AND NOTHING SAID SO. The rewrite only ever matched `::report{…}`, the
// DIRECTIVE form, and the leaf syntax migrated to the tag form `<report …/>`. Measured 2026-12-28:
// 146 of 146 registered reports carry the tag form and ZERO carry the directive, so `hit` never
// became true and no file was ever written. The corroboration is in the population rather than in
// the reasoning — 13 reports sat OPENED AND PAST THEIR WINDOW, which satisfies even the old
// read-gated rule, and were still standing; only 3 reports have ever been retired at all, and the
// two stamped `retiredAs=expired` are dated 2026-12-13, which is when the leaves were still
// directive-form. So the sweep worked until the migration and has been silently inert since.
//
// Tag form first because it is the only one in use; the directive is kept for any legacy file.
// GLOBAL with a hit-guard, deliberately: a non-global regex only ever considered the FIRST leaf in
// the document, so a file whose own leaf sat below an example leaf could never be stamped at all —
// the opposite of what the comment it replaced promised.
const stampExpired = (text, id, day) => {
  let hit = false;
  const want = String(id);
  let next = text.replace(/<report\b([^>]*?)(\/?)>/g, (whole, attrs, slash) => {
    if (hit || !String(attrs).includes(want) || /\bretired=/.test(attrs)) return whole;
    hit = true;
    return `<report${String(attrs).replace(/\s+$/, "")} retired="${day}" retiredAs="expired"${slash ? "/" : ""}>`;
  });
  if (hit) return { hit, next };
  next = text.replace(/::report\{([^}]*)\}/g, (whole, attrs) => {
    if (hit || !String(attrs).includes(want) || /\bretired=/.test(attrs)) return whole;
    hit = true;
    return `::report{${attrs} retired=${day} retiredAs=expired}`;
  });
  return { hit, next };
};

function retireExpired(rows, { now = Date.now(), absPathOf, opened = openedMap(), dryRun = false } = {}) {
  const out = [];
  for (const row of rows || []) {
    if (!row || row.kind !== "report") continue;
    const st = row.state || {};
    if (st.retired) continue;
    const win = parseRetain(st.retain);
    if (!win) continue; // permanent or undeclared — no clock, never guessed
    const abs = absPathOf ? absPathOf(row) : null;
    if (!abs) continue;

    // ── A REPORT AGES WHETHER OR NOT ANYBODY READ IT ────────────────────────────────────────────
    //
    // HIS RULING, 2026-12-28: *"The system waits for me to read a report before the retention
    // policy kicks in. That needs to also be amended because I'm not gonna look at some reports and
    // reports are just like telemetry data — 30 days out, it doesn't really matter."* And: *"they
    // need to be cleaned up, even if it was never read."*
    //
    // The old rule read `if (!at) continue` — UNREAD NEVER RETIRES — which protected a report from
    // its own declared window on the theory that deleting something unseen is worse than keeping it.
    // That theory assumed every report is destined to be read. Most are telemetry: an account of a
    // run, written so the record exists, aging out on the window its own author chose.
    //
    // THE ANCHOR IS THE FILE'S OWN mtime, AND THE OBVIOUS CANDIDATE IS A TRAP. The registry row
    // carries `at`, which reads like a creation stamp and is not: measured the same day, ALL 146
    // report rows had `at` within the last 24 hours because it is refreshed on every re-parse. A
    // clock anchored there would be reset by every registry rebuild, so nothing would ever expire
    // and the fix would look like it worked. The file is the single state (RFC-073), so its mtime
    // is the one age that no bookkeeping can silently reset.
    //
    // A READ STILL TAKES PRECEDENCE where one exists, which keeps `divert`'s clock-restart working:
    // this widens who is on the clock, it does not move anybody already on it.
    let at = opened[row.id];
    if (!at) {
      try {
        at = fs.statSync(abs).mtimeMs;
      } catch {
        continue; // no read, no file to age — nothing to stand a clock on
      }
    }
    if (!at || at + win > now) continue;
    try {
      const text = fs.readFileSync(abs, "utf8");
      const day = new Date(now).toISOString().slice(0, 10);
      const { hit, next } = stampExpired(text, row.id, day);
      if (dryRun) {
        if (hit && next !== text) out.push(row.id);
        continue;
      }
      if (hit && next !== text) {
        fs.writeFileSync(abs, next);
        out.push(row.id);
      }
    } catch {}
  }
  return out;
}

module.exports = { retireExpired, parseRetain, openedMap, openedFile: OPENED };
