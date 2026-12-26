// THE LIVE-STORE GUARD — "did THIS SUITE write into his store", asked so that a peer cannot answer it.
//
// Several suites pin `AUTOBOT_CONTEXT_DIR` at a temp directory and then prove the pin held by hashing
// his real files before and after. The intent is right and was earned: three silent writers into his
// live store were found by exactly this measurement, and nothing else establishes that a pin held.
//
// WHAT WENT WRONG IS THE QUESTION THE HASH ACTUALLY ASKS. It asks "did his store change", and his
// store is written by every agent's `remember`, through the same module, from eleven concurrent
// sessions — plus `~/.autobot/worklists`, which every session writes on every worklist call. So the
// guard reds for a peer doing its job. Measured 2026-12-26: a 90-suite gate went red in
// `smoke:concepts` with every pin holding, because buapi saved three memories at 05:50:15, 05:53:20
// and 05:54:00, inside the 236 seconds the gate ran; `smoke:held` reds the same way off a run file.
// A check that cries wolf gets deleted, which would cost the detection that found the three writers.
//
// SO THE HASHES STAY AS A TRIPWIRE and the snapshot carries what answers the real question: the store
// PER RECORD, with its author, and the directory listings. A trip then asks "is any of this MINE",
// and the PINNED store answers exactly — it holds everything the suite wrote and nothing else, so a
// leak is a record present in BOTH stores. No fixture list to maintain, and it reads arrivals,
// in-place changes and disappearances where a hash reported their union as one opaque difference.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const md5 = (x) => crypto.createHash("md5").update(x).digest("hex");
const HOME = () => path.join(os.homedir(), ".autobot");

// READABILITY IS REPORTED, NOT SWALLOWED — and this is the guard's own false-green door, closed.
// The attribution rests entirely on reading the pinned store; if that read fails the intersection is
// empty, every leak reads as foreign, and the suite passes while reporting a peer. A silent catch
// here would make the strongest guard in these suites the easiest one to disarm by renaming a file.
const conceptsIn = (dir, file = "concepts.json") => {
  const out = new Map();
  let read = false;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    read = true;
    for (const r of raw && Array.isArray(raw.concepts) ? raw.concepts : []) {
      if (r && r.id) out.set(`${r.scope || "?"}:${r.id}`, { hash: md5(JSON.stringify(r)), by: r.by || "-" });
    }
  } catch {}
  out.read = read;
  return out;
};

/**
 * Snapshot his store.
 *
 * @param {{files?: string[], dirs?: string[]}} watch paths RELATIVE to ~/.autobot — the caller names
 *        what its own module could reach, the same narrowing the suites already made by hand.
 */
function snapshot({ files = ["context/concepts.json"], dirs = ["context", "vectors"] } = {}) {
  const home = HOME();
  const snap = { records: conceptsIn(path.join(home, "context")), files: {}, dirs: {} };
  for (const f of files) {
    const p = path.join(home, f);
    try { snap.files[p] = md5(fs.readFileSync(p)); } catch { snap.files[p] = "absent"; }
  }
  for (const d of dirs) {
    const p = path.join(home, d);
    try { snap.dirs[p] = fs.readdirSync(p).sort(); } catch { snap.dirs[p] = []; }
  }
  return snap;
}

/**
 * Compare, and ATTRIBUTE. Returns `{leaked, foreign, myFiles, arrived, report}` — `leaked` and
 * `myFiles` are the only two a suite should fail on, and `report` is the sentence to print so the
 * foreign movement is said out loud rather than swallowed. A silent filter is how a guard stops
 * being evidence: the next reader needs to see that the store DID move and why it was not them.
 *
 * `pinned` is the suite's temp dir. Everything it wrote is in there; the intersection is the leak.
 */
function compare(before, after, pinned, { mine = (n) => /smoketest|smoke-/.test(n) } = {}) {
  const moved = [];
  for (const [k, v] of after.records) if ((before.records.get(k) || {}).hash !== v.hash) moved.push(k);
  for (const k of before.records.keys()) if (!after.records.has(k)) moved.push(k);

  const pinnedRecords = conceptsIn(pinned);
  // A SUITE THAT WROTE NO CONCEPTS IS FINE — nothing of its could leak. A suite whose pinned store
  // could not be READ is not fine, and the two are different facts: the first is an empty file that
  // parsed, the second is no answer at all. Only the second is unattributable.
  if (!pinnedRecords.read && moved.length)
    throw new Error(
      `THE GUARD CANNOT ATTRIBUTE ITS OWN TRIP — the pinned store at ${pinned} could not be read, so ` +
        `${moved.length} change(s) in his store cannot be told from this suite's own writes: ${moved.slice(0, 4).join(", ")}`
    );
  const ours = new Set(pinnedRecords.keys());
  const leaked = moved.filter((k) => ours.has(k)).sort();
  const foreign = moved.filter((k) => !ours.has(k)).sort();

  const arrived = [];
  for (const d of Object.keys(after.dirs)) for (const n of after.dirs[d]) if (!(before.dirs[d] || []).includes(n)) arrived.push({ dir: d, name: n });
  const myFiles = arrived.filter((f) => mine(f.name)).map((f) => path.join(f.dir, f.name)).sort();

  let report = "";
  if (foreign.length || arrived.length) {
    const who = [...new Set(foreign.map((k) => (after.records.get(k) || {}).by || "-"))].join(", ");
    report =
      `      (his store moved under the suite while it ran — ${foreign.length} record(s)` +
      `${who ? ` by ${who}` : ""}${arrived.length ? ` and ${arrived.length} new file(s)` : ""}, none of them this suite's` +
      `${foreign.length ? `: ${foreign.slice(0, 4).join(" · ")}${foreign.length > 4 ? " · …" : ""}` : ""})`;
  }
  return { leaked, foreign, arrived, myFiles, report };
}

// THE HOLDS FILE NEEDS THE SAME QUESTION ASKED OF IT, AND A BARE HASH ASKS THE WRONG ONE.
// `~/.autobot/context/concept-holds.json` is the most contended file in the store after the
// worklists: every session that attaches a document collects concepts into it, so a suite that
// md5s it and compares is asking *did his holds file change* when it means *did I change it*.
// Measured 2026-12-26: smoke:dialmoment went red on exactly that, reporting "the pin did not hold"
// about rows another session of mine had just legitimately collected. The pin had held perfectly.
//
// A hold row is attributable by construction — it carries `by` and `run` — so the leak is any row in
// HIS file whose `by` is this suite's place. Everything else is somebody working, and it is REPORTED
// rather than swallowed, for the same reason the concept half reports foreign movement: a guard that
// hides the movement stops being evidence that the store moved at all.
const holdsIn = (dir, file = "concept-holds.json") => {
  const out = new Map();
  let read = false;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    read = true;
    for (const half of ["holds", "drops"]) {
      for (const r of Array.isArray(raw && raw[half]) ? raw[half] : []) {
        if (!r) continue;
        const key = `${half}|${r.by || "-"}|${r.run || "-"}|${r.scope || "?"}:${r.id || r.chunk || "?"}`;
        out.set(key, { hash: md5(JSON.stringify(r)), by: r.by || "-" });
      }
    }
  } catch {}
  out.read = read;
  return out;
};

/**
 * Did THIS suite write into his holds file? `mine` names the suite's own `by` — the place its holds
 * were taken under — and anything else that moved is reported, never failed on.
 *
 * Returns `{leaked, foreign, report}`. Only `leaked` is a failure.
 */
function holdsCompare(before, after, { mine }) {
  const who = String(mine || "");
  if (!who) throw new Error("holdsCompare needs the suite's own `by` — without it nothing can be attributed and every change reads as a leak");
  const moved = [];
  for (const [k, v] of after) if ((before.get(k) || {}).hash !== v.hash) moved.push(k);
  for (const k of before.keys()) if (!after.has(k)) moved.push(k);
  const leaked = moved.filter((k) => k.split("|")[1] === who).sort();
  const foreign = moved.filter((k) => k.split("|")[1] !== who).sort();
  let report = "";
  if (foreign.length) {
    const by = [...new Set(foreign.map((k) => k.split("|")[1]))].join(", ");
    report =
      `      (his holds file moved under the suite while it ran — ${foreign.length} row(s) by ${by}, ` +
      `none of them this suite's: ${foreign.slice(0, 3).join(" · ")}${foreign.length > 3 ? " · …" : ""})`;
  }
  return { leaked, foreign, report };
}

const liveHolds = () => holdsIn(path.join(HOME(), "context"));

module.exports = { snapshot, compare, holdsIn, holdsCompare, liveHolds };
