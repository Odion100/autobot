// Run: node --test tests/sign-in.js
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

// SIGNING IN FROM THE SHELL INSTEAD OF FROM AN EDITOR — his ask 2026-12-17.
//
// There is no `claude` on PATH; the Agent SDK spawns a BUNDLED binary, and that binary carries the
// only login verb (`setup-token`). The old setup page's "sign in" only read ~/.claude.json, so
// nothing on the shell surface could actually sign anybody in.
const here = path.dirname(new URL(import.meta.url).pathname);
const HOST = fs.readFileSync(path.join(here, "..", "electron", "agents", "host.cjs"), "utf8");
const BRIDGE = fs.readFileSync(path.join(here, "..", "electron", "agentsBridge.cjs"), "utf8");
const SETUP = fs.readFileSync(path.join(here, "..", "electron", "setup.html"), "utf8");
const SETUP_PRELOAD = fs.readFileSync(path.join(here, "..", "electron", "setup-preload.cjs"), "utf8");

test("the bundled binary really is there, and it really has setup-token", () => {
  const bin = path.join(here, "..", "node_modules", "@anthropic-ai", "claude-agent-sdk-darwin-arm64", "claude");
  assert.ok(fs.existsSync(bin), "the SDK's bundled claude binary should exist");
  assert.ok(fs.statSync(bin).mode & 0o111, "and be executable");
});

test("reading auth and signing in are SEPARATE verbs", () => {
  assert.match(HOST, /ipcMain\.handle\("agent:auth"/);
  assert.match(HOST, /ipcMain\.handle\("agent:sign-in"/);
  assert.match(BRIDGE, /auth: \(\) => ipcRenderer\.invoke\("agent:auth"\)/);
  assert.match(BRIDGE, /signIn: \(\) => ipcRenderer\.invoke\("agent:sign-in"\)/);
});

// THE LOAD-BEARING ONE. setup-token is interactive — it prints a URL and waits for a pasted code,
// so it needs a PTY whose output something is ATTACHED to. `term:open` wires output to whoever
// called it, so this handler must hand back the command rather than open the session itself:
// opening it here would leave setup-token running with nothing watching, which is the same
// invisible-prompt failure as the button that did nothing.
test("sign-in hands back the command and its own session, and opens nothing itself", () => {
  assert.match(HOST, /setup-token/);
  assert.match(HOST, /sessionId: "sign-in"/, "its own session, never a shell somebody is working in");
  const handler = HOST.match(/ipcMain\.handle\("agent:sign-in"[\s\S]*?\n  \}\);/)[0];
  assert.ok(!/terminal\/sessions|sessions\.open/.test(handler), "it must not open the session itself");
  assert.match(handler, /command:/, "it should return the command for the display surface to open");
});

// A BUTTON THAT CANNOT WORK MUST NOT RENDER AS ONE — the whole complaint about the old page.
test("auth reports whether signing in is even possible", () => {
  assert.match(HOST, /canSignIn: !!bin/);
});

// AND THE PAGE HAS TO READ THE CHANNEL THAT CARRIES IT. The first cut shipped the guard against a
// different channel — `setup:auth-status`, which returns signedIn/email/hasApiKey and no canSignIn —
// so `a.canSignIn === false` could never be true and the guard above was unreachable. The test that
// only checked HOST passed the whole time.
test("the page reads canSignIn from the channel that actually computes it", () => {
  assert.match(SETUP_PRELOAD, /auth: \(\) => ipcRenderer\.invoke\("agent:auth"\)/);
  assert.match(SETUP, /S\.auth\(\)/, "renderAuth must read agent:auth, not a channel without canSignIn");
  assert.ok(!/S\.authStatus\(\)/.test(SETUP), "setup:auth-status does not carry canSignIn");
});

// A REJECTED invoke RENDERS AS THE DEAD BUTTON unless somebody prints it. The shell caches
// main-process code until it restarts, so a page newer than the running main calls a handler that is
// not there yet — and an async onclick with `try/finally` and no `catch` swallows that silently.
test("a sign-in that cannot start says why, instead of going quiet", () => {
  const click = SETUP.match(/claude-signin"\)\.onclick[\s\S]*?\n  \};/)[0];
  assert.match(click, /catch \(e\)/, "the click path must catch a rejected invoke");
  assert.match(click, /out\.textContent = `Sign-in could not start/);
  assert.match(SETUP, /S\.auth\(\)\.catch/, "and reading the state must report its own failure too");
});

test("the binary is resolved across platforms rather than hardcoded to this mac", () => {
  for (const p of ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"]) {
    assert.ok(HOST.includes(p), `sdkClaude should consider ${p}`);
  }
});

// THE BROWSER'S OWN SETTINGS PAGE IS WHERE THIS BELONGS — the login is account-wide, so every app
// and every agent rides it, and it must not live inside one app.
test("the settings page no longer names a command this machine does not have", () => {
  assert.ok(!/claude login/.test(SETUP), "the `claude login` instruction was false — there is no claude on PATH");
  assert.match(SETUP, /id="claude-signin"/, "it should carry a real control");
});

test("the sign-in row is offered even when signedIn is true", () => {
  // An EXPIRED credential leaves oauthAccount in place, so hiding on signedIn hides it exactly when
  // it is needed. This is the case he actually reported.
  assert.ok(!/hint\.style\.display = a\.signedIn/.test(SETUP), "it must not hide when signed in");
  assert.match(SETUP, /hint\.style\.display = "flex"/);
  assert.match(SETUP, /sign in again/);
});

test("the page opens the terminal itself, and listens on the KEYED data channel", () => {
  assert.match(SETUP, /S\.openTerm\(r\)/, "the display surface opens it, so output is wired to this page");
  assert.match(SETUP_PRELOAD, /term:data:\$\{key\}/, "a bare term:data channel hears nothing");
  assert.match(SETUP, /S\.writeTerm\(signInKey/, "and the pasted code goes back to the PTY");
});
