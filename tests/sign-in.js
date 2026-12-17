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

// THE LOAD-BEARING ONE. setup-token is interactive — it prints a URL and waits for a pasted code.
// Spawned headless it hangs with its prompt invisible, which is the failure that reads as "sign in
// does nothing". It must get a real PTY.
test("sign-in runs setup-token in a PTY, in its own session, not headless", () => {
  assert.match(HOST, /terminal\/sessions\.cjs/, "it should go through the terminal module");
  assert.match(HOST, /setup-token/);
  assert.match(HOST, /sessionId: "sign-in"/, "its own session, never a shell somebody is working in");
});

// A BUTTON THAT CANNOT WORK MUST NOT RENDER AS ONE — the whole complaint about the old page.
test("auth reports whether signing in is even possible", () => {
  assert.match(HOST, /canSignIn: !!bin/);
});

test("the binary is resolved across platforms rather than hardcoded to this mac", () => {
  for (const p of ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"]) {
    assert.ok(HOST.includes(p), `sdkClaude should consider ${p}`);
  }
});
