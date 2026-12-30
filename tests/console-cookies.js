// THE CONSOLE JAR'S RULES (RFC-105, c-a-session-sticks) — the pure half pressed without a shell.
// The jar exists because Chromium refuses to store a SameSite=Lax cookie arriving cross-site
// (localhost page → 127.0.0.1 service), so every rule here is curl's, not the browser's.
import { test } from "node:test";
import assert from "node:assert";
import createConsoleJar from "../electron/agents/consoleCookies.cjs";

const SVC = "http://127.0.0.1:4100/bu/api/profiles/Users/signIn";

test("the measured case end to end: a SameSite=Lax session cookie set cross-site is stored and rides the next call to the same host", () => {
  const jar = createConsoleJar();
  jar.store("systemview", SVC, ["connect.sid=abc123; Path=/; HttpOnly; SameSite=Lax"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/bu/api/profiles/Users/signOut"), "connect.sid=abc123");
});

test("host-only: a cookie set by 127.0.0.1 never rides to localhost, and never to another port's host… same host any port DOES ride (cookies ignore ports)", () => {
  const jar = createConsoleJar();
  jar.store("systemview", SVC, ["connect.sid=abc; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://localhost:4100/bu/api/profiles/Users/signOut"), "");
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:9999/x"), "connect.sid=abc");
});

test("a Domain attribute widens to the suffix — and a Domain not covering the responder is refused, like a browser", () => {
  const jar = createConsoleJar();
  jar.store("systemview", "http://api.example.com/a", ["a=1; Domain=example.com; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://www.example.com/b"), "a=1");
  const kept = jar.store("systemview", "http://api.example.com/a", ["b=2; Domain=evil.com; Path=/"]);
  assert.strictEqual(kept, 0);
});

test("path rules are RFC 6265's: default path is the request's directory, and prefix-match needs a boundary", () => {
  const jar = createConsoleJar();
  jar.store("systemview", "http://127.0.0.1:4100/bu/api/profiles/Users/signIn", ["p=1"]); // default path /bu/api/profiles/Users
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/bu/api/profiles/Users/signOut"), "p=1");
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/bu/api/other"), "");
  jar.store("systemview", "http://127.0.0.1:4100/", ["q=2; Path=/bu"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/business"), "", "/bu must not prefix-match /business");
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/bu/x"), "q=2");
});

test("expiry: Max-Age wins over Expires, an expired cookie is evicted on read, and an already-expired Set-Cookie is the server DELETING it", () => {
  const jar = createConsoleJar();
  jar.store("systemview", SVC, ["short=1; Max-Age=0; Expires=Wed, 01 Jan 2031 00:00:00 GMT"]);
  assert.strictEqual(jar.cookiesFor("systemview", SVC), "", "Max-Age=0 deletes despite a future Expires");
  jar.store("systemview", SVC, ["sid=live; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", SVC), "sid=live");
  jar.store("systemview", SVC, ["sid=dead; Path=/; Max-Age=0"]);
  assert.strictEqual(jar.cookiesFor("systemview", SVC), "", "a signOut's deletion Set-Cookie evicts the session");
});

test("a replayed Set-Cookie REPLACES — one key per name|domain|path, never a duplicate pair in the header", () => {
  const jar = createConsoleJar();
  jar.store("systemview", SVC, ["connect.sid=first; Path=/"]);
  jar.store("systemview", SVC, ["connect.sid=second; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", SVC), "connect.sid=second");
});

test("Secure rides https and plain-http loopback (trustworthy origins), and nowhere else", () => {
  const jar = createConsoleJar();
  jar.store("systemview", "http://127.0.0.1:4100/", ["s=1; Secure; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/x"), "s=1");
  jar.store("systemview", "http://api.example.com/", ["t=2; Secure; Path=/"]);
  assert.strictEqual(jar.cookiesFor("systemview", "http://api.example.com/x"), "");
  assert.strictEqual(jar.cookiesFor("systemview", "https://api.example.com/x"), "t=2");
});

test("jars are PER CONTEXT and clear() discards the world — one console's session never reaches another origin's context", () => {
  const jar = createConsoleJar();
  jar.store("systemview", SVC, ["connect.sid=mine; Path=/"]);
  assert.strictEqual(jar.cookiesFor("other-app", SVC), "");
  jar.clear("systemview");
  assert.strictEqual(jar.cookiesFor("systemview", SVC), "");
  assert.strictEqual(jar._size("systemview"), 0);
});

test("multiple Set-Cookie lines in one response all land; garbage lines are refused without taking the batch down", () => {
  const jar = createConsoleJar();
  const kept = jar.store("systemview", SVC, ["a=1; Path=/", "no-equals-sign", "b=2; Path=/", "", null]);
  assert.strictEqual(kept, 2);
  assert.strictEqual(jar.cookiesFor("systemview", "http://127.0.0.1:4100/"), "a=1; b=2");
});
