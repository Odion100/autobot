// smoke:appearance — WHOSE LIGHT/DARK DECISION REACHES A WEBSITE.
//
// "We have our own toggle for light and dark mode. But then they got the system's light and dark
// mode. Now you visit websites and they respond to the system's... but I want them to respond to
// ours." Two things were both called "the theme": our own pages, told over IPC, which always
// worked — and `prefers-color-scheme`, which Chromium answered from macOS no matter what the
// window's toggle said.
//
// Run: npm run smoke:appearance
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const A = require("../electron/appearance.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

{
  assert.strictEqual(A.themeSourceFor("dark"), "dark");
  assert.strictEqual(A.themeSourceFor("light"), "light");
  // "SYSTEM" IS A REAL POSITION, not an absence — it hands the decision back to macOS, which is
  // what someone who likes their machine's schedule actually wants. Collapsing it to a default
  // would make the third choice silently mean "dark".
  assert.strictEqual(A.themeSourceFor("system"), "system");
  assert.strictEqual(A.themeSourceFor(undefined), "dark", "an unknown choice falls to the shell's own default");
  ok("every position maps to what Chromium should report, including handing it back");
}

{
  // Our own pages take a boolean, so "system" has to be RESOLVED rather than passed along — a page
  // handed the string would be deciding for itself what it means.
  assert.strictEqual(A.darkFor("dark", false), true);
  assert.strictEqual(A.darkFor("light", true), false);
  assert.strictEqual(A.darkFor("system", true), true);
  assert.strictEqual(A.darkFor("system", false), false);
  ok("on 'system', our own pages follow what the OS actually says rather than a guess");
}

{
  // THE ONE THING THAT LEAVES THE WINDOW IS CHECKED WITHOUT BEING RUN. Calling it for real would
  // flip his actual desktop — every other app he has open changes with it — which is the same
  // mistake as probing a Keychain read to find out whether it works.
  const cmd = A.systemAppearanceCommand(true);
  assert.strictEqual(cmd.bin, "/usr/bin/osascript");
  assert.match(cmd.args[1], /set dark mode to true$/);
  assert.match(A.systemAppearanceCommand(false).args[1], /set dark mode to false$/);
  assert.match(cmd.args[1], /^tell application "System Events" to tell appearance preferences/);
  ok("the system flip is built as a command that can be read, so proving it changes nothing");

  // ...and the call path reports a refusal rather than throwing: it CAN be denied (no automation
  // permission) and by then the window's own theme has already changed.
  let got = "not called";
  const fakeExec = (bin, args, opts, done) => { got = bin; done(new Error("not permitted")); };
  const err = await new Promise((r) => A.setSystemAppearance(true, r, fakeExec));
  if (process.platform === "darwin") {
    assert.strictEqual(got, "/usr/bin/osascript");
    assert.ok(err instanceof Error && /not permitted/.test(err.message));
  } else {
    assert.ok(err instanceof Error, "off macOS it refuses rather than pretending");
  }
  ok("a refusal is reported, never thrown — the in-window theme is already set by then");
}

console.log(`\n  ${n} checks passed — one toggle, and websites answer to it.\n`);
