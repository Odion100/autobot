// WHAT A HOOK AUTHOR IS TOLD, AGAINST WHAT THE EVENT ACTUALLY CARRIES.
//
// A hook's `when` clause is written off the PUBLISHED field declarations, and nothing checked those
// declarations against the emitter. Found by the blind pass on RFC-102, 2026-12-28:
// `openRunCount` was published as "0 whenever openRun is absent", while `sessions.cjs` emits both
// keys through ONE spread — `...(openRun ? { openRun, openRunCount } : {})` — so with no run the key
// is ABSENT, never 0. A hook written straight off the declaration as
// `{openRunCount: {equals: 0}}` to mean "nothing is holding this work" could never fire, and
// nothing would have said so: it would simply never match, which is the quietest failure a hook has.
//
// ABSENCE IS THE DESIGN, not an oversight — RFC-102's claim says the stamp is absent rather than
// empty, and `sessions.cjs` says in its own comment that the fields "stay absent rather than
// claiming 0", because a 0 would claim a count nobody took. So the declaration was the wrong half,
// and this guard pins the AGREEMENT rather than either side alone.
//
// Run: node tests/hook-field-declarations.js
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const H = require(path.join(here, "..", "electron", "agents", "hooks.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond, saw) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}${cond ? "" : `   (saw: ${JSON.stringify(saw)})`}`);
};

// Collect every declared field across BOTH halves of the vocabulary. The per-event `fields` are
// what a given moment carries; AMBIENT is stamped onto EVERY session event at the fire choke point.
// `openRunCount` lives in AMBIENT, and reading only EVENTS reported it as undeclared — my own first
// pass at this guard did exactly that, which is the same instrument-aimed-one-field-left shape the
// defect under test belongs to.
const fields = [];
for (const ev of H.EVENTS || []) for (const f of ev.fields || []) if (f && f.name) fields.push(f);
for (const f of H.AMBIENT || []) if (f && f.name) fields.push(f);
const byName = new Map();
for (const f of fields) if (!byName.has(f.name)) byName.set(f.name, f);

// THE POPULATION FIRST — a real vocabulary with real descriptions, or everything below is vacuous.
t(`the vocabulary really declares described fields (${byName.size} distinct)`, byName.size >= 8, byName.size);
t("and every one carries a description a hook author would read", [...byName.values()].every((f) => typeof f.what === "string" && f.what.length > 20));

// ── THE FIELDS THAT RIDE A CONDITIONAL SPREAD ARE ABSENT, AND MUST SAY SO ─────────────────────
// Named explicitly rather than inferred: these are the ones `sessions.cjs` emits only when a value
// exists, so "absent" is their no-value state and a declaration promising 0/empty is a lie.
for (const name of ["openRun", "openRunCount"]) {
  const f = byName.get(name);
  t(`${name} is declared`, !!f);
  if (!f) continue;
  const what = String(f.what || "");
  t(`${name} tells the author its no-value state is ABSENT`, /absent/i.test(what), what.slice(0, 90));
  // The specific lie: promising a zero for a key that is not emitted at all.
  //
  // THIS GUARD CANNOT TELL A PROMISE FROM A QUOTATION, and that is deliberate rather than a
  // limitation. My first correction explained the defect by QUOTING the old wrong phrase inside the
  // new declaration, and this assertion caught it — correctly. A field description is a loaded layer
  // read by somebody writing a `when` clause; the archaeology belongs here and in the commit, not in
  // the sentence the author is matching against.
  t(
    `${name} does not promise a 0 for the no-value case`,
    !/\b0 whenever\b/i.test(what) && !/\bis 0 when\b/i.test(what),
    what.slice(0, 120),
  );
}

// AND THE MATCH THAT ACTUALLY WORKS IS NAMED, because "absent" alone leaves the author to guess the
// operator — `exists:false` is the one that fires and it is not obvious from the word.
t(
  "openRunCount names the operator that actually matches no-run",
  /exists\s*:\s*false/.test(String(byName.get("openRunCount").what || "")),
  String(byName.get("openRunCount").what || "").slice(-140),
);

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
