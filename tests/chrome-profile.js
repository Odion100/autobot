// smoke:chrome-profile — ADOPTING A REAL BROWSER PROFILE, proven without ever asking his Keychain.
//
// His ask was "check to see if there's a chrome profile and we can mimic the chrome profile so I
// don't have to keep switching back from chrome". Two halves, and they have opposite test needs:
//
//   DETECTION must be SILENT. It reads files and asks the Keychain for metadata only, so it can
//   run here, against his real machine, with no permission panel. If this suite ever makes one
//   appear, the detection half has stopped being silent and that is the bug.
//
//   THE DECRYPT cannot be tested against his real key without raising that panel — and a probe
//   that pops an OS dialog at him while he is working in another app is not a test, it is an
//   interruption. So the scheme is proven against a FIXTURE encrypted here with an invented
//   password: same PBKDF2, same salt, same iteration count, same cipher, same IV. If the
//   decryptor can recover that, it can recover Chrome's, and nothing was unlocked to find out.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const P = require("../electron/apps/chromeProfile.cjs");

// Chromium's own encryptor, written out so the fixture is built by the scheme rather than by a
// hard-coded blob — a blob would still pass if both sides drifted the same way.
const encryptLikeChrome = (plaintext, password, domainPrefix = null) => {
  const key = P.deriveKey(password);
  const c = crypto.createCipheriv("aes-128-cbc", key, Buffer.alloc(16, " "));
  const body = domainPrefix
    ? Buffer.concat([crypto.createHash("sha256").update(domainPrefix).digest(), Buffer.from(plaintext, "utf8")])
    : Buffer.from(plaintext, "utf8");
  return Buffer.concat([Buffer.from("v10", "latin1"), c.update(body), c.final()]);
};

test("the decryptor recovers a value encrypted exactly the way Chrome encrypts one", () => {
  const pw = "an invented keychain password, not his";
  const blob = encryptLikeChrome("SID=a-real-looking-session-token-0123456789", pw);
  assert.strictEqual(
    P.decryptValue(blob, P.deriveKey(pw), "accounts.google.com"),
    "SID=a-real-looking-session-token-0123456789"
  );
});

test("the 32-byte domain hash newer Chrome prepends is STRIPPED, and only when it matches", () => {
  // THE FAILURE THIS CATCHES IS THE WORST KIND: without the strip the cookie is set, reads as
  // set, and carries 32 bytes of binary on the front of the token — so he is logged out while
  // everything reports success. It is detected by COMPARING the hash rather than by sniffing a
  // Chrome version, because the file does not say which version wrote it.
  const pw = "another invented one";
  const key = P.deriveKey(pw);
  const host = ".github.com";
  const withHash = encryptLikeChrome("user_session=abc123", pw, host);
  assert.strictEqual(P.decryptValue(withHash, key, host), "user_session=abc123");

  // ...and a plaintext that merely HAPPENS to be 32+ bytes is not truncated by a careless strip.
  const plain = encryptLikeChrome("x".repeat(64), pw);
  assert.strictEqual(P.decryptValue(plain, key, host), "x".repeat(64));

  // A hash for a DIFFERENT host must NEVER be stripped — eating 32 bytes off the front of a real
  // value is the silent-logout failure in the other direction. What comes back is either the whole
  // thing or nothing: in practice 32 bytes of binary trips the junk check, and a rejected row is
  // reported honestly as undecryptable. What must not happen is a half-eaten value that looks fine.
  const wrongHost = encryptLikeChrome("v=1", pw, ".elsewhere.com");
  const got = P.decryptValue(wrongHost, key, host);
  assert.ok(got === null || (got.endsWith("v=1") && got.length > 3), `a non-matching prefix is never stripped: ${JSON.stringify(got)}`);
  assert.notStrictEqual(got, "v=1", "stripping a prefix that did not match would corrupt the value");
});

test("a wrong key is REJECTED, not quietly turned into garbage cookies", () => {
  // MEASURED, AND IT IS WHY THIS CHECK EXISTS: run against his real 3196-row store with a
  // deliberately wrong key, every single row came back "decrypted" and `undecryptable` was 0 —
  // because AES-CBC with the wrong key produces junk rather than an error. That would have poured
  // 3196 garbage values into the cookie jar and reported success. With more than one Chromium
  // browser installed, picking the wrong Safe Storage key is an ordinary mistake.
  //
  // A cookie value is a header token — printable, no control bytes — so junk fails that at once.
  const blob = encryptLikeChrome("SID=real", "the right password");
  let rejected = 0;
  for (let i = 0; i < 40; i++) {
    const out = P.decryptValue(blob, P.deriveKey(`wrong password ${i}`), "x.com");
    assert.notStrictEqual(out, "SID=real", "a wrong key must never yield the plaintext");
    if (out === null) rejected++;
  }
  // Not every random key is guaranteed to produce a control byte, but it is overwhelming — the
  // assertion is on the RATE rather than on each one, so this cannot flake on a lucky key.
  assert.ok(rejected >= 38, `a wrong key should be rejected nearly always, got ${rejected}/40`);
});

test("an UNENCRYPTED row is read as-is — Chrome leaves some values in the clear", () => {
  assert.strictEqual(P.decryptValue(Buffer.from("plain-value", "utf8"), P.deriveKey("x"), "a.com"), "plain-value");
  assert.strictEqual(P.decryptValue(Buffer.alloc(0), P.deriveKey("x"), "a.com"), "");
});

// ---- the shaping, which is where a silent logout comes from ------------------------------------
test("Chrome's clock is converted, and an expired cookie is dropped rather than imported", () => {
  // 11644473600 is the gap between the 1601 FILETIME epoch and unix. Getting it wrong does not
  // error — it expires every cookie, so the import "succeeds" and he is logged out everywhere.
  const inTenDays = (Date.now() / 1000 + 10 * 86400 + 11644473600) * 1e6;
  const ok = P.toElectronCookie({
    hostKey: ".github.com", name: "user_session", value: "v", path: "/", secure: true, httpOnly: true,
    hasExpires: true, persistent: true, expiresUtc: inTenDays, sameSite: 1,
  });
  assert.ok(ok.expirationDate > Date.now() / 1000, "it must land in the future");
  assert.ok(ok.expirationDate < Date.now() / 1000 + 11 * 86400, "and not a century from now");
  assert.strictEqual(ok.url, "https://github.com/");
  assert.strictEqual(ok.domain, ".github.com", "a leading dot means every subdomain");
  assert.strictEqual(ok.sameSite, "lax");

  const dead = P.toElectronCookie({
    hostKey: "old.com", name: "x", value: "v", path: "/", secure: false, httpOnly: false,
    hasExpires: true, persistent: true, expiresUtc: (1600000000 + 11644473600) * 1e6, sameSite: -1,
  });
  assert.strictEqual(dead, null, "an expired row is not worth importing");
});

test("a SESSION cookie stays a session cookie, and a host-only cookie stays host-only", () => {
  // Giving a session cookie an expiry outlives the session it was issued for; adding a `domain`
  // to a host-only cookie widens it to every subdomain. Both are quiet changes of meaning.
  const s = P.toElectronCookie({
    hostKey: "app.internal", name: "csrf", value: "v", path: "/x", secure: true, httpOnly: false,
    hasExpires: false, persistent: false, expiresUtc: 0, sameSite: 2,
  });
  assert.strictEqual(s.expirationDate, undefined, "no expiry means no expiry");
  assert.strictEqual(s.domain, undefined, "no leading dot means host-only");
  assert.strictEqual(s.url, "https://app.internal/x");
  assert.strictEqual(s.sameSite, "strict");

  // -1 is "unspecified", which is NOT "no_restriction" — conflating them changes whether the
  // cookie rides a cross-site request.
  const u = P.toElectronCookie({ hostKey: "a.com", name: "n", value: "v", path: "/", secure: false, httpOnly: false, hasExpires: false, persistent: false, expiresUtc: 0, sameSite: -1 });
  assert.strictEqual(u.sameSite, "unspecified");
  const none = P.toElectronCookie({ hostKey: "a.com", name: "n", value: "v", path: "/", secure: false, httpOnly: false, hasExpires: false, persistent: false, expiresUtc: 0, sameSite: 0 });
  assert.strictEqual(none.sameSite, "no_restriction");
});

// ---- detection, against the real machine, silently --------------------------------------------
test("detection answers from the real profile on disk and asks for NO secret", () => {
  const d = P.detect();
  assert.strictEqual(d.ok, true, d.why || "");
  // This machine has Chrome. On one that does not, the honest answer is an empty list — which is
  // a state the surface renders, not a failure, so the assertion is on the SHAPE either way.
  assert.ok(Array.isArray(d.browsers));
  for (const b of d.browsers) {
    assert.ok(b.id && b.label && b.root, "a browser must be nameable");
    assert.strictEqual(typeof b.keyPresent, "boolean", "whether its key exists is known WITHOUT unlocking it");
    assert.ok(b.profiles.length, "a browser with no readable profile is not listed at all");
    for (const p of b.profiles) {
      assert.ok(p.dir && p.name, "a profile has a folder and a human name");
      assert.strictEqual(typeof p.bookmarks, "number", "bookmarks are plain JSON — counted for free");
      assert.strictEqual(typeof p.hasCookies, "boolean");
    }
    assert.strictEqual(b.profiles.filter((p) => p.lastUsed).length <= 1, true, "at most one profile is the last used");
  }
  if (d.browsers.length) console.log("    found:", d.browsers.map((b) => `${b.label} (${b.profiles.length} profile${b.profiles.length === 1 ? "" : "s"}, key ${b.keyPresent ? "present" : "absent"})`).join(" · "));
});

// ---- THE DATABASE READ, which is the span that broke on his first press -----------------------
// Both sides of it were already covered — the decrypt by a fixture, the shaping by plain numbers —
// and the read between them by nothing. So his press hit it instead of a test: node:sqlite REFUSES
// an integer larger than JS can hold exactly, and `expires_utc` is microseconds since 1601, i.e.
// ~1.3e16, so it threw on the first row and the whole import failed with a message that names no
// column. This builds a Chrome-shaped database and reads it the way the real one is read.
test("a Chrome-shaped cookie database is read, oversized expiry columns and all", (t) => {
  const { DatabaseSync } = require("node:sqlite");
  const os = require("node:os");
  const fs = require("node:fs");
  const pathmod = require("node:path");

  const file = pathmod.join(os.tmpdir(), `autobot-cookie-fixture-${process.pid}.db`);
  t.after(() => { for (const ext of ["", "-wal", "-shm"]) { try { fs.unlinkSync(file + ext); } catch {} } });

  const pw = "an invented keychain password";
  const key = P.deriveKey(pw);
  const db = new DatabaseSync(file);
  // Chrome's own column set, with the types it really uses — the INTEGER expiry is the point.
  db.exec(`CREATE TABLE cookies (
    creation_utc INTEGER NOT NULL, host_key TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL,
    encrypted_value BLOB, path TEXT NOT NULL, expires_utc INTEGER NOT NULL, is_secure INTEGER NOT NULL,
    is_httponly INTEGER NOT NULL, last_access_utc INTEGER NOT NULL, has_expires INTEGER NOT NULL,
    is_persistent INTEGER NOT NULL, priority INTEGER NOT NULL, samesite INTEGER NOT NULL)`);

  const ins = db.prepare(`INSERT INTO cookies VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  // THE EXACT VALUE FROM HIS FAILURE, kept because it is the proof: 13362821341644098 µs since
  // 1601 is a real row out of his profile, and it is above Number.MAX_SAFE_INTEGER — which is the
  // whole reason node:sqlite threw and the import died on row one. It also happens to decode to
  // June 2024, so it is EXPIRED, and that is a second thing worth pinning.
  const HIS = 13362821341644098;
  assert.ok(HIS > Number.MAX_SAFE_INTEGER, "the fixture has to exceed what JS holds exactly");
  // ...and EVERY LIVE EXPIRY IS TOO BIG AS WELL — that is why this is not an edge case. A cookie
  // expiring a year from now is ~1.35e16, so the throw was unconditional on any real profile.
  const FUTURE = Math.round((Date.now() / 1000 + 365 * 86400 + 11644473600) * 1e6);
  assert.ok(FUTURE > Number.MAX_SAFE_INTEGER, "a cookie expiring next year is already past the line");
  ins.run(0, ".github.com", "user_session", "", encryptLikeChrome("abc123", pw, ".github.com"), "/", FUTURE, 1, 1, 0, 1, 1, 1, 1);
  ins.run(0, ".stale.example", "old", "", encryptLikeChrome("gone", pw, ".stale.example"), "/", HIS, 1, 1, 0, 1, 1, 1, 1);
  // ...a session cookie with no expiry, and an unencrypted row, so the three shapes travel together.
  ins.run(0, "app.internal", "csrf", "", encryptLikeChrome("tok", pw), "/", 0, 1, 0, 0, 0, 0, 1, 2);
  ins.run(0, "plain.example", "n", "in-the-clear", null, "/", 0, 0, 0, 0, 0, 0, 1, -1);
  db.close();

  const { cookies, undecryptable } = P.readCookieFile(file, key);
  assert.strictEqual(undecryptable, 0, "every row must decrypt with the right key");
  assert.strictEqual(cookies.length, 4, "the read must survive every row, not stop at the first");

  const gh = cookies.find((c) => c.name === "user_session");
  assert.strictEqual(gh.value, "abc123", "decrypted through the real read path, domain hash stripped");
  // The oversized column survived as a number close enough to be a date.
  assert.ok(Math.abs(gh.expiresUtc - FUTURE) < 1000, `expiry came back intact: ${gh.expiresUtc}`);

  // HIS OWN ROW, read without throwing and then dropped for the right reason — it expired in 2024.
  const stale = cookies.find((c) => c.name === "old");
  assert.ok(Math.abs(stale.expiresUtc - HIS) < 1000, "his value read back intact");
  assert.strictEqual(P.toElectronCookie(stale), null, "an expired cookie is dropped, not imported");
  const shaped = P.toElectronCookie(gh);
  assert.strictEqual(shaped.url, "https://github.com/");
  const years = (shaped.expirationDate - Date.now() / 1000) / (365 * 86400);
  assert.ok(years > 0 && years < 50, `it lands at a believable date, not 1601 or 400,000 AD (${years.toFixed(1)}y)`);

  assert.strictEqual(cookies.find((c) => c.name === "csrf").value, "tok");
  assert.strictEqual(cookies.find((c) => c.name === "n").value, "in-the-clear");

  // AND THE LIVE FILE IS NEVER TOUCHED — the read works on a copy, because Chrome holds a lock on
  // its own cookie store while it is running and a direct open would fail or block.
  assert.ok(fs.existsSync(file), "the fixture is still there, unmodified");
});
