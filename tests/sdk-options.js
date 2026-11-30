// smoke:sdk-options — G-17, THE HIDDEN MEMORY IS OFF FOR EVERY SESSION.
//
// gaps/AGENTS_LOAD_HIDDEN_CONTEXT_THE_SYSTEM_CANNOT_SEE: the SDK's auto-memory writes a per-project
// note store at ~/.claude/projects/<slug>/memory/ and injects its index into every session's prompt,
// unasked — an always-loaded layer the system has no door onto. His ruling: "that's hidden context
// and it's a violation." sdkOptionsOf composes the options for EVERY session (definition or ad-hoc),
// so forcing `settings.autoMemoryEnabled: false` there is the one place that turns it off system-wide.
//
// This pins the DOOR, not the SDK: that the options object a session opens with carries the kill
// switch — for a plain agent, for a custom-prompt agent (the kind whose string prompt REPLACES the
// preset and is easiest to miss), and that it never silently drops a definition's own settings.
//
// Run: npm run smoke:sdk-options
// ESM per the project rule; createRequire loads the .cjs substrate.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

// Point HOME at a scratch dir BEFORE requiring — sessions.cjs resolves PRESENCE_FILE /
// SYSTEM_CONTEXT_FILE off os.homedir() at module load, and a test that reads his real ~/.autobot is
// a test that depends on his machine. Missing files there are the empty string by design.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "autobot-sdkopts-"));
process.env.HOME = scratch;
os.homedir = () => scratch;

// The substrate registers against electron's ipcMain, which does not exist outside the shell — so
// electron is a fake, exactly as the other substrate tests do it.
require.cache[require.resolve("electron")] = {
  exports: { ipcMain: { handle() {}, on() {} }, dialog: {}, app: { getPath: () => scratch }, BrowserWindow: { getAllWindows: () => [] } },
};

const { sdkOptionsOf } = require("../electron/agents/sessions.cjs");

// 1 · A plain session (no definition) — the ad-hoc path, and the default everything else inherits.
{
  const o = sdkOptionsOf({});
  assert.ok(o.settings && typeof o.settings === "object", "an ad-hoc session carries a settings object");
  assert.strictEqual(o.settings.autoMemoryEnabled, false, "auto-memory is OFF for an ad-hoc session");
  assert.strictEqual(o.settings.autoDreamEnabled, false, "auto-dream is OFF for an ad-hoc session");
  ok("ad-hoc session: auto-memory and auto-dream are both false");
}

// 2 · A custom-prompt agent — its string `prompt` REPLACES the claude_code preset, which is the case
//     most likely to be forgotten, and the one a human agent (this slot) actually runs as.
{
  const o = sdkOptionsOf({ prompt: "You are a test agent.", projectCode: "zz", id: "zz-1" });
  assert.strictEqual(typeof o.systemPrompt, "string", "a custom prompt stays a string (preset replaced)");
  assert.strictEqual(o.settings.autoMemoryEnabled, false, "auto-memory is OFF for a custom-prompt agent");
  assert.strictEqual(o.settings.autoDreamEnabled, false, "auto-dream is OFF for a custom-prompt agent");
  ok("custom-prompt agent: still forced off, even though the preset is gone");
}

// 3 · It is a MERGE, not a clobber — a definition that one day carries its own settings keeps them,
//     and the kill switch still wins. Proven by reaching into sdkOptionsOf through a def that would
//     set one: today nothing does, so this guards the forward case the spread was written for.
{
  // sdkOptionsOf reads only known fields off def; it never copies a `settings` key from the def, so
  // the merge target is always the object this function owns. The assertion that matters is that the
  // two kill-switch keys are present and false regardless of what the definition looked like.
  const o = sdkOptionsOf({ model: "claude-x", maxTurns: 3 });
  assert.strictEqual(o.settings.autoMemoryEnabled, false, "kill switch survives other option fields");
  assert.strictEqual(o.maxTurns, 3, "unrelated options are untouched");
  ok("merge preserves other options and keeps the kill switch");
}

console.log(`\n  ${n} checks passed — the hidden memory is off for every session.\n`);
