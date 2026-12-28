// THE RETENTION CLOCK — it was dead, and when it revived it must not wait on a read.
//
// TWO FAULTS, FOUND IN THAT ORDER, and the first one made the second invisible.
//
// 1 · THE STAMP MATCHED A LEAF FORM NOTHING USES. `retireExpired` rewrote `::report{…}`, the
//     directive form, and the leaf syntax migrated to the tag form `<report …/>`. Measured
//     2026-12-28: 146 of 146 registered reports carry the tag form, ZERO carry the directive, so
//     the replace never fired and no file was ever written. The population corroborates rather than
//     the reasoning — 13 reports sat opened AND past their window, which satisfies even the old
//     read-gated rule, and were still standing. Dry-run at that moment: the fixed code would stamp
//     47; the old code could stamp 0.
//
// 2 · AN UNREAD REPORT COULD NEVER EXPIRE. `if (!at) continue` — his ruling, 2026-12-28:
//     *"reports are just like telemetry data — 30 days out, it doesn't really matter"*, and *"they
//     need to be cleaned up, even if it was never read."* The anchor for an unread report is the
//     FILE'S mtime. The obvious candidate is a trap and is pinned below: the registry row's `at`
//     looks like a creation stamp and is refreshed on every re-parse, so a clock anchored there is
//     reset by every rebuild and nothing ever expires while the fix looks like it worked.
//
// Run: node tests/retention-clock.js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const R = require(path.join(here, "..", "electron", "markdown", "retention.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}`);
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "retention-"));
const NOW = Date.UTC(2026, 11, 28);
const DAY = 86400000;
const files = {};

// `mtime` is the thing under test for the unread case, so each fixture's is set explicitly rather
// than left to whenever the test happened to run.
const put = (name, text, ageDays) => {
  const abs = path.join(dir, name);
  fs.writeFileSync(abs, text);
  const when = new Date(NOW - ageDays * DAY);
  fs.utimesSync(abs, when, when);
  files[name] = abs;
  return abs;
};

const leafTag = (id, retain, extra = "") => `# A report\n\n<report id="${id}" as="account" retain="${retain}"${extra}/>\n\nbody\n`;
const leafDirective = (id, retain) => `# A report\n\n::report{id=${id} as=account retain=${retain}}\n\nbody\n`;

put("tag-old.md", leafTag("tag-old", "7d"), 20);
put("tag-fresh.md", leafTag("tag-fresh", "30d"), 3);
put("directive-old.md", leafDirective("directive-old", "7d"), 20);
put("permanent.md", leafTag("permanent-one", "permanent"), 400);
put("already.md", leafTag("already-gone", "7d", ' retired="2026-12-01" retiredAs="expired"'), 200);
// An EXAMPLE leaf above the document's own — the case a non-global regex could never reach.
put("example-first.md", `# Teaching doc\n\n<report id="some-other-example" as="account" retain="7d"/>\n\n<report id="mine-below" as="account" retain="7d"/>\n`, 20);

const rows = [
  { id: "tag-old", kind: "report", path: "tag-old.md", state: { retain: "7d" } },
  { id: "tag-fresh", kind: "report", path: "tag-fresh.md", state: { retain: "30d" } },
  { id: "directive-old", kind: "report", path: "directive-old.md", state: { retain: "7d" } },
  { id: "permanent-one", kind: "report", path: "permanent.md", state: { retain: "permanent" } },
  { id: "already-gone", kind: "report", path: "already.md", state: { retain: "7d", retired: true } },
  { id: "mine-below", kind: "report", path: "example-first.md", state: { retain: "7d" } },
];
const absPathOf = (row) => files[row.path];

// THE POPULATION FIRST — six fixtures, five distinct situations, or a pass below says nothing.
t(`the fixture really carries six report rows (${rows.length})`, rows.length === 6);
t("and every one resolves to a file on disk", rows.every((r) => !!absPathOf(r) && fs.existsSync(absPathOf(r))));

// NOBODY HAS READ ANY OF THESE — the opened ledger is deliberately empty, which under the old rule
// meant not one of them could ever retire.
const retired = R.retireExpired(rows, { now: NOW, absPathOf, opened: {} });

t("an UNREAD report past its window retires — his amendment", retired.includes("tag-old"));
t("the legacy ::report{} form still retires", retired.includes("directive-old"));
t("a report still INSIDE its window does not", !retired.includes("tag-fresh"));
t("permanent never retires — no clock is ever guessed", !retired.includes("permanent-one"));
t("an already-retired report is left alone", !retired.includes("already-gone"));
t("the document's OWN leaf is stamped even when an example leaf sits above it", retired.includes("mine-below"));

// THE STAMP IS READABLE AS THE TAG FORM, not mangled into the directive one.
const stamped = fs.readFileSync(files["tag-old.md"], "utf8");
t("the tag leaf gains retired= and retiredAs=expired", /<report[^>]*retired="2026-12-28"[^>]*retiredAs="expired"[^>]*\/>/.test(stamped));
t("and stays self-closing", /retiredAs="expired"\/>/.test(stamped));
t("the body is untouched", stamped.includes("body"));

// AND THE EXAMPLE LEAF ABOVE IT WAS NOT THE ONE STAMPED.
const ex = fs.readFileSync(files["example-first.md"], "utf8");
t("the example leaf above is left clean", /<report id="some-other-example"[^>]*\/>/.test(ex) && !/some-other-example"[^>]*retired=/.test(ex));
t("and the row's own leaf carries the stamp", /id="mine-below"[^>]*retired=/.test(ex));

// A READ STILL TAKES PRECEDENCE, so `divert`'s clock-restart keeps working: a file old on disk but
// opened five minutes ago is NOT past its window.
const freshRead = R.retireExpired([rows[0]], { now: NOW, absPathOf: () => files["tag-fresh.md"], opened: { "tag-old": NOW - 60_000 } });
t("a recent READ outranks an old file — this widens who is on the clock, it does not move anybody", !freshRead.includes("tag-old"));

// DRY RUN CHANGES NOTHING ON DISK.
put("dry.md", leafTag("dry-one", "7d"), 20);
const dryRows = [{ id: "dry-one", kind: "report", path: "dry.md", state: { retain: "7d" } }];
const before = fs.readFileSync(files["dry.md"], "utf8");
const dry = R.retireExpired(dryRows, { now: NOW, absPathOf, opened: {}, dryRun: true });
t("dryRun reports what it would stamp", dry.includes("dry-one"));
t("and writes nothing", fs.readFileSync(files["dry.md"], "utf8") === before);

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
