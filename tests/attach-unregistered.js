// ATTACHING A REF THAT NAMES NO REGISTERED DOCUMENT — the sixth reading.
//
// REPORTED BY BUAPP 2026-12-28, measured in BUWeb: a report written through a bash heredoc never
// reached the registry (bash is not a door the harness watches), `attach` answered
// "attached report … on run …", and `concepts({held:true})` showed the run holding NOTHING. Their
// words, and they are the finding: "a success line and a silent zero-collection are
// indistinguishable from a working attach."
//
// WHY THE FIVE EXISTING READINGS COULD NOT COVER IT. The reply already explains an empty collection
// five ways — declares-nothing, points-elsewhere, declared-not-registered, stanza-refused,
// unreadable — and every one of them presupposes a document that WAS found. With no registry row
// there is nothing for `collectFor` to read, so `relevant` comes back absent and every reading is
// skipped. Reproduced here for EVERY document kind, not only the `report` BUApp hit.
//
// AND IT SAYS SO RATHER THAN REFUSING, which is the decision this pins: attaching the document a
// run is about to write is the front-of-procedure move the skills ask for, so a refusal would force
// agents to re-order their work. The attachment was never the fault — the silence was.
//
// Run: node tests/attach-unregistered.js
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const W = require(path.join(here, "..", "electron", "agents", "worklist.cjs"));
const REG = require(path.join(here, "..", "electron", "markdown", "registry.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}`);
};

const id = `test${Date.now().toString(36)}`;
const owner = W.runOwner(id);

const run = async () => {
  W.write(owner, [{ text: "probe", state: "active" }], "assignment:attach-unregistered-probe");

  // THE POPULATION FIRST — a real registry with real rows, or a pass below proves only that the
  // registry was empty and everything looks unregistered.
  const rows = REG.list({}) || [];
  t(`the registry really has rows to miss against (${rows.length})`, rows.length > 10);
  const live = rows.find((r) => r && r.id && String(r.kind || "").toLowerCase() === "rfc");
  t("and at least one registered RFC to use as the positive case", !!live);

  // EVERY DOCUMENT KIND, because the report BUApp hit was not special.
  for (const kind of ["rfc", "report", "gap", "arc", "document"]) {
    const r = await W.attach(id, { kind, ref: "A Document That Does Not Exist At All", project: "buweb", by: "test" });
    t(`${kind}: an unregistered ref is reported, not swallowed`, !!(r && r.notRegistered));
    t(`${kind}: and it names the ref back`, !!(r && r.notRegistered && r.notRegistered.ref === "A Document That Does Not Exist At All"));
    // IT SAYS, IT DOES NOT REFUSE — the attachment is still recorded.
    t(`${kind}: the attachment is still recorded, because this says rather than refuses`, !(r && r.error));
  }

  // THE POSITIVE CASE, which is what stops this from being a guard that flags everything: a
  // genuinely registered document must NOT be accused.
  if (live) {
    const ok = await W.attach(id, { kind: "rfc", ref: live.id, project: live.project || "", by: "test" });
    t(`a registered document ("${live.id}") is not accused`, !(ok && ok.notRegistered));
  }

  // ── THE RENAME CASE: `near` IS EMPTY EXACTLY WHEN IT MATTERS MOST ───────────────────────────
  //
  // BUApp's SECOND finding, measured 2026-12-28 against a scratch registry: renaming a document's
  // `id=` moves the registry row and leaves the run carrying the OLD literal ref, with nothing
  // re-resolving it — the orphan is silent until the next attach on that run. Re-attaching the old
  // id then lands in the notRegistered branch with `near` EMPTY, because a rename deliberately
  // produces a title sharing no words with the old one. Substring matching is useless in precisely
  // the case that needs it, so the fallback lists the project's documents of that kind — which, for
  // a rename, contains the answer.
  const renamed = rows.find((r) => r && r.id && String(r.kind || "").toLowerCase() === "report");
  if (renamed) {
    const r2 = await W.attach(id, { kind: "report", ref: "A Title No Document Here Has Ever Carried", project: renamed.project || "", by: "test" });
    const n2 = r2 && r2.notRegistered;
    t("an unresolvable report is reported", !!n2);
    if (n2) {
      t("…and when nothing is SIMILAR, the project's reports are listed instead", Array.isArray(n2.alsoInProject) && n2.alsoInProject.length > 0);
      t("…so the reply is never a dead end with no next step", (n2.near || []).length > 0 || (n2.alsoInProject || []).length > 0);
    }
  }

  // A REMOVAL NEVER SCOLDS — taking off an attachment whose document has gone is the ordinary way
  // to fix this very mistake.
  const offRes = W.removeAttachment(id, { kind: "rfc", ref: "A Document That Does Not Exist At All", project: "buweb" });
  t("removing the bad attachment is accepted", !(offRes && offRes.error));

  try {
    fs.rmSync(path.join(W.DIR(), `${owner}.json`), { force: true });
  } catch {}
  try {
    W.deleteRun && W.deleteRun(id);
  } catch {}

  console.log(`\n  ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
};

run().catch((e) => {
  console.error("  THREW:", e && e.message);
  process.exit(1);
});
