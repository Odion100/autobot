// Per-domain credentials: saved encrypted, never read back, substituted at type-time against
// the live domain only. node --test tests/automation-credentials.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import credentials from "../automation/credentials.js";

const D = "cred-test-example.com";
const D2 = "cred-test-other.com";

before(() => {
  credentials.forget(D);
  credentials.forget(D2);
});
after(() => {
  credentials.forget(D);
  credentials.forget(D2);
});

test("set stores a domain's credentials and never writes the plaintext to disk", () => {
  credentials.set(D, { username: "alice", password: "s3cr3t-value-xyz" });
  const raw = fs.readFileSync(path.join(os.homedir(), ".autobot", "automation-credentials.json"), "utf8");
  assert.ok(!raw.includes("s3cr3t-value-xyz"), "the plaintext secret is not on disk");
  assert.ok(!raw.includes("alice"), "the plaintext username is not on disk");
});

test("has and list report WHICH fields are held, never the values", () => {
  const h = credentials.has("https://www.cred-test-example.com/login");
  assert.deepEqual(h, { domain: "cred-test-example.com", username: true, password: true });
  const list = credentials.list();
  const row = list.find((r) => r.domain === "cred-test-example.com");
  assert.ok(row && row.username && row.password);
  assert.ok(!("value" in row) && !("password" in row && typeof row.password === "string"), "no secret field is exposed");
});

test("resolve substitutes the real secret against the LIVE domain, at the point of use", () => {
  const r = credentials.resolve("https://cred-test-example.com/login", "u={{username}} p={{password}}");
  assert.equal(r.text, "u=alice p=s3cr3t-value-xyz");
  assert.equal(r.substituted.length, 2);
});

test("a placeholder for a domain with NO credential is left untouched — never blanked or guessed", () => {
  const r = credentials.resolve("https://cred-test-other.com/login", "p={{password}}");
  assert.equal(r.text, "p={{password}}", "the placeholder survives rather than typing an empty or wrong secret");
  assert.equal(r.substituted.length, 0);
});

test("a cross-domain override resolves against the named domain", () => {
  const r = credentials.resolve("https://cred-test-other.com/", "p={{password:cred-test-example.com}}");
  assert.equal(r.text, "p=s3cr3t-value-xyz");
});

test("plain text with no placeholder passes through untouched and reports no substitution", () => {
  const r = credentials.resolve("https://cred-test-example.com/", "just some text");
  assert.equal(r.text, "just some text");
  assert.equal(r.substituted.length, 0);
});

test("forget removes a domain's credentials", () => {
  credentials.set(D2, { password: "temp" });
  assert.ok(credentials.has(D2).password);
  credentials.forget(D2);
  assert.equal(credentials.has(D2).password, false);
});
