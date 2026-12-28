// WHAT THE FEED SHOWS OF A TOOL RESULT — and that a clip says so.
//
// HIS REPORT, made from the outside twice before anybody measured it: "they used to show me what
// was coming from Notes… now I only see one", and then "even for one part, I was only seeing two
// results, when I know you get five per section."
//
// MEASURED over nine of one session's own `context()` results: 21,802 chars → 72% lost and
// 25,736 → 77% lost, with the CHUNKS layer surviving the cut exactly ONCE IN NINE. The cut is a
// POSITIONAL slice and a context() answer is ordered CONCEPT → NOTES → CHUNKS, so the LAST LAYER
// ALWAYS DIES — which is why he also saw one part of two back when there were only two parts, long
// before the concept layer existed. Nothing marked it, so a 72%-amputated answer read as complete.
//
// TWO FAULTS, AND THE SECOND IS THE ONE THAT OUTLIVES ANY NUMBER: the budget was 6.7x under the
// source's own bound, and a clip was SILENT. Raising a budget fixes today's sizes; saying so is
// what stops the next growth in output from re-creating this quietly.
//
// Run: node tests/feed-clip.js
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const S = require(path.join(here, "..", "electron", "agents", "sessions.cjs"));

let pass = 0,
  fail = 0;
const t = (name, cond) => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}`);
};

// ── THE BUDGET ───────────────────────────────────────────────────────────────────────────────
t("a harness MCP tool gets the source's own 40KB bound", S.resultBudget("mcp__context__context") === 40000);
t("…and so does worklist, which was added after a whiteboard was amputated at 400", S.resultBudget("mcp__worklist__get") === 40000);
t("an ordinary tool keeps the small budget", S.resultBudget("Bash") === 400);
t("an unnamed tool does not get the big one", S.resultBudget("") === 400);
t("the budget is not below the bound the source already enforces (40000)", S.HARNESS_RESULT_BUDGET >= 40000);

// ── THE REAL SHAPE: a layered answer whose last layer sits past a small budget ────────────────
const layered =
  "LAYER: CONCEPT\n" + "c".repeat(3000) + "\nLAYER: NOTES\n" + "n".repeat(3000) + "\nLAYER: CHUNKS\n" + "k".repeat(3000);

// THE POPULATION FIRST — all three layers really are in the input, or "the last one is missing"
// below would be measuring a fixture that never had it.
t("the fixture really carries all three layers", ["LAYER: CONCEPT", "LAYER: NOTES", "LAYER: CHUNKS"].every((l) => layered.includes(l)));

const atOldBudget = S.brief([{ type: "text", text: layered }], 6000);
t("at the OLD 6000 the last layer is genuinely gone", !atOldBudget.includes("LAYER: CHUNKS"));
t("…and now it SAYS so rather than reading as complete", /CLIPPED/.test(atOldBudget));
t("…naming how much is missing, as a percentage", /\d+% of this result/.test(atOldBudget));
t("…and the true size, so the number is checkable", atOldBudget.includes(String(layered.length.toLocaleString())));

const atNewBudget = S.brief([{ type: "text", text: layered }], S.resultBudget("mcp__context__context"));
t("at the new budget all three layers survive", ["LAYER: CONCEPT", "LAYER: NOTES", "LAYER: CHUNKS"].every((l) => atNewBudget.includes(l)));
t("…and nothing is marked clipped when nothing was", !/CLIPPED/.test(atNewBudget));

// ── IT DOES NOT CRY WOLF ─────────────────────────────────────────────────────────────────────
t("a short result is returned verbatim", S.brief("hello", 400) === "hello");
t("a result exactly at the budget is not marked", S.brief("x".repeat(400), 400) === "x".repeat(400));
t("one character over IS marked", /CLIPPED/.test(S.brief("x".repeat(401), 400)));

// ── THE SHAPES brief() HAS TO SURVIVE ────────────────────────────────────────────────────────
t("a non-text block still renders as its type", S.brief([{ type: "image" }], 400) === "[image]");
t("mixed blocks join on newlines", S.brief([{ type: "text", text: "a" }, { type: "image" }], 400) === "a\n[image]");
t("a garbage shape is empty, not a throw", S.brief(null, 400) === "" && S.brief(undefined, 400) === "");

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
