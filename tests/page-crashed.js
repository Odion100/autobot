// THE BLACK WINDOW HAS A RECORD NOW — this pins the agreement between what a hook author is told
// and what the shell actually emits when a renderer dies.
//
// Measured 2026-12-29: his SystemView window went completely black twice in one night, an hour
// apart, and NOTHING on the machine recorded either — no crash report, no crashpad dump, no
// `app.exited` (the hub was alive), no `perf.hot`, and the served bundle a day old so not a bad
// swap. `main.cjs` listened for `focus`, `did-finish-load` and `did-fail-load` on the tab's
// webContents and for neither of the two events that fire when the process behind it stops
// answering — while two throwaway probes in the same repo both listen for `render-process-gone`.
// So the human was the only instrument and his sentence the only evidence.
//
// WHAT THIS GUARDS, and it is the agreement rather than either side: a hook written off the
// published vocabulary must actually fire on the event the emitter sends. The quietest failure a
// hook has is never matching, and nothing says so when it happens.
//
// Run: node tests/page-crashed.js
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const H = require(path.join(here, "..", "electron", "agents", "hooks.cjs"));
const MAIN = fs.readFileSync(path.join(here, "..", "electron", "main.cjs"), "utf8");

let pass = 0, fail = 0;
const t = (name, cond, saw) => { cond ? pass++ : fail++; console.log(`  ${cond ? "ok  " : "FAIL"}  ${name}${cond ? "" : `   (saw: ${JSON.stringify(saw)})`}`); };

console.log("\nTHE EVENT EXISTS AND DECLARES WHAT IT CARRIES");
const ev = (H.EVENTS || []).find((e) => e.name === "page.crashed");
t("page.crashed is in the published vocabulary", !!ev);
if (!ev) { console.log("\nnothing further can be checked"); process.exit(1); }
for (const f of ["reason", "exitCode", "url", "title", "tabId", "chrome"])
  t(`declares the field \`${f}\``, (ev.fields || []).includes(f), ev.fields);
t("oom is a declared reason — the one that would settle the leak", (ev.values?.reason || []).includes("oom"), ev.values?.reason);
t("unresponsive is a declared reason — a hang reads black too", (ev.values?.reason || []).includes("unresponsive"), ev.values?.reason);
t("responsive is declared, so a recovery is readable and not a second death", (ev.values?.reason || []).includes("responsive"), ev.values?.reason);

console.log("\nA HOOK WRITTEN OFF THAT DECLARATION ACTUALLY MATCHES THE EMITTED SHAPE");
// The exact payload main.cjs builds, so the when-clause is tested against the emitter and not a guess.
const oom      = { reason: "oom", exitCode: 9, url: "http://localhost:3000/specs/x", title: "SystemView", tabId: 7, chrome: false };
const hung     = { reason: "unresponsive", url: "http://localhost:3000/specs/x", title: "SystemView", tabId: 7, chrome: false };
const recovered= { reason: "responsive", url: "http://localhost:3000/specs/x", title: "SystemView", tabId: 7, chrome: false };
const chromeDied = { reason: "crashed", url: "chrome", title: "autobot chrome", tabId: null, chrome: true };

t("{reason:'oom'} fires on an oom", H.matchesWhen({ reason: { equals: "oom" } }, oom));
t("…and does NOT fire on a recovery", !H.matchesWhen({ reason: { equals: "oom" } }, recovered));
t("any death OR hang, excluding the recovery", H.matchesWhen({ reason: { not: "responsive" } }, hung));
t("…which correctly excludes the recovery itself", !H.matchesWhen({ reason: { not: "responsive" } }, recovered));
t("{chrome:true} catches the shell's own frame", H.matchesWhen({ chrome: { equals: true } }, chromeDied));
t("…and not a page inside it", !H.matchesWhen({ chrome: { equals: true } }, oom));
t("a tab crash is addressable by its page", H.matchesWhen({ url: { contains: "localhost:3000" } }, oom));

console.log("\nTHE EMITTER IS WIRED — both surfaces, not just the tab");
t("the tab's webContents listens for render-process-gone", /wc\.on\("render-process-gone"/.test(MAIN));
t("the tab listens for unresponsive", /wc\.on\("unresponsive"/.test(MAIN));
t("the tab reports the RECOVERY too", /wc\.on\("responsive"/.test(MAIN));
t("the CHROME is wired as well — the worse black screen", /win\.webContents\.on\(ev,/.test(MAIN) && /chrome: true/.test(MAIN));
t("the emit goes through emitAmbient, which logs even when it reaches nobody live", /emitAmbient\(\{[\s\S]{0,200}kind: "page\.crashed"/.test(MAIN));
t("Electron's own reason rides through verbatim rather than being re-coded", /details\.reason/.test(MAIN));

console.log("\nTHE CAUSE LEAVES AN ARTIFACT — the other half, and it was absent by configuration");
t("crashReporter is started", /crashReporter\.start\(/.test(MAIN));
t("dumps stay on THIS machine — uploadToServer false", /uploadToServer:\s*false/.test(MAIN));
t("…and no submit URL is configured either", /submitURL:\s*""/.test(MAIN));
t("it is required from electron", /crashReporter[,\s}]/.test(MAIN.split("\n").find((l) => l.includes('require("electron")')) || ""));
t("started BEFORE the CDP switch, i.e. early enough to catch a boot-time crash",
  MAIN.indexOf("crashReporter.start(") < MAIN.indexOf('appendSwitch("remote-debugging-port"'),
  { reporter: MAIN.indexOf("crashReporter.start("), cdp: MAIN.indexOf('appendSwitch("remote-debugging-port"') });

console.log(`\n${pass} of ${pass + fail}`);
process.exit(fail ? 1 : 0);
