// MIMICKING A REAL CHROME PROFILE — what is actually on offer, and what each piece costs.
//
// His ask: "can we have the system check to see if there's a chrome profile and we can mimic the
// chrome profile so I don't have to keep switching back from chrome in my application."
//
// WHAT HE IS ACTUALLY SWITCHING BACK FOR is being logged in, so cookies are the feature and
// everything else is garnish. Five things sit in a profile and they are not equally reachable:
//
//   cookies    ENCRYPTED. The key is a macOS Keychain password the browser owns, so taking them
//              raises an OS permission panel — which is why `adopt()` is the only thing in this
//              file that ever asks for it, and why it is called from a press and never on load.
//   bookmarks  plain JSON. Free.
//   history     plain SQLite. Free, and large (36 MB), so it is counted rather than copied.
//   passwords  encrypted the same way, and there is nowhere in this shell to put them. Not taken.
//   extensions on disk, but Electron supports a subset of the extension APIs — a loaded extension
//              that half works is worse than one that is absent. Reported, not taken.
//
// THE DETECTION HALF IS SILENT AND STAYS SILENT. `detect()` reads files and asks the Keychain only
// for METADATA (`security find-generic-password` with no -w), which answers "the key exists"
// without ever unlocking it. So the dock can say a profile is there, with no prompt at all.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

// Every Chromium browser keeps the same shapes in the same places under a different name, and the
// Keychain service string is the only per-browser secret. Chrome is the one he asked for; the rest
// cost a line each and mean the answer is "no Chromium browser here" rather than "no Chrome".
const BROWSERS = [
  { id: "chrome", label: "Google Chrome", dir: "Google/Chrome", service: "Chrome Safe Storage", account: "Chrome" },
  { id: "chrome-beta", label: "Chrome Beta", dir: "Google/Chrome Beta", service: "Chrome Safe Storage", account: "Chrome" },
  { id: "chrome-canary", label: "Chrome Canary", dir: "Google/Chrome Canary", service: "Chrome Safe Storage", account: "Chrome" },
  { id: "brave", label: "Brave", dir: "BraveSoftware/Brave-Browser", service: "Brave Safe Storage", account: "Brave" },
  { id: "edge", label: "Microsoft Edge", dir: "Microsoft Edge", service: "Microsoft Edge Safe Storage", account: "Microsoft Edge" },
  { id: "chromium", label: "Chromium", dir: "Chromium", service: "Chromium Safe Storage", account: "Chromium" },
];

const support = () => path.join(os.homedir(), "Library", "Application Support");
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };

// Chrome counts time in MICROSECONDS SINCE 1601-01-01 (the Windows FILETIME epoch) in some columns
// and plain unix seconds in others. 11644473600 is the gap between the two epochs, and getting it
// wrong silently expires every cookie you import — the import "succeeds" and he is logged out.
const WEBKIT_EPOCH_OFFSET = 11644473600;
const fromWebkit = (micro) => (!micro ? 0 : micro / 1e6 - WEBKIT_EPOCH_OFFSET);

function countBookmarks(file) {
  const d = readJson(file);
  // A PROFILE WITH NO BOOKMARKS FILE HAS NO BOOKMARKS — zero, not unknown. `null` here reached the
  // surface as "object" and would have rendered as a blank where a number belongs; his second
  // profile is exactly that case (created, never bookmarked).
  if (!d) return 0;
  let n = 0;
  const walk = (node) => {
    for (const c of node.children || []) {
      if (c.type === "url") n++;
      else walk(c);
    }
  };
  for (const r of Object.values(d.roots || {})) if (r && typeof r === "object") walk(r);
  return n;
}

// THE KEYCHAIN, METADATA ONLY — no secret, no panel. This is what lets the dock say "Chrome is
// here and its key is where we expect" without asking him for anything.
function keyPresent(service) {
  try {
    execFileSync("/usr/bin/security", ["find-generic-password", "-s", service], { stdio: ["ignore", "ignore", "ignore"] });
    return true;
  } catch {
    return false;
  }
}

// WHAT WAS ALREADY TAKEN. Without this the dock offers the same import forever and he has no way
// to tell whether his press did anything — the cookies are in the jar, invisibly. Kept on the same
// shelf as apps.json and home.json, because it is user state rather than anything the repo owns.
const RECORD = path.join(os.homedir(), ".autobot", "profile.json");
const adoptedRecord = () => readJson(RECORD);
function recordAdoption(entry) {
  try {
    fs.mkdirSync(path.dirname(RECORD), { recursive: true });
    fs.writeFileSync(RECORD, JSON.stringify(entry, null, 2));
  } catch { /* the import still happened — a missing record must not undo it */ }
}

function detect() {
  if (process.platform !== "darwin")
    return { ok: false, why: "profile adoption is written against the macOS Keychain", browsers: [] };

  const browsers = [];
  for (const b of BROWSERS) {
    const root = path.join(support(), b.dir);
    const localState = readJson(path.join(root, "Local State"));
    if (!localState) continue; // not installed, or never run

    const info = localState.profile || {};
    const cache = info.info_cache || {};
    const order = info.profiles_order || Object.keys(cache);
    const profiles = [];
    for (const dir of order) {
      const meta = cache[dir];
      const pdir = path.join(root, dir);
      if (!meta || !fs.existsSync(pdir)) continue;
      const cookieFile = path.join(pdir, "Cookies");
      profiles.push({
        dir,
        name: meta.name || dir,
        // The signed-in account is the thing that makes a profile recognisable at a glance —
        // "Person 1" tells him nothing, his own address tells him everything.
        account: meta.user_name || meta.gaia_name || null,
        lastUsed: dir === info.last_used,
        activeAt: meta.active_time ? Math.round(meta.active_time) : null,
        hasCookies: fs.existsSync(cookieFile),
        cookieBytes: (() => { try { return fs.statSync(cookieFile).size; } catch { return 0; } })(),
        bookmarks: countBookmarks(path.join(pdir, "Bookmarks")),
        extensions: (() => { try { return fs.readdirSync(path.join(pdir, "Extensions")).filter((x) => !x.startsWith(".")).length; } catch { return 0; } })(),
      });
    }
    if (!profiles.length) continue;
    browsers.push({ id: b.id, label: b.label, root, keyPresent: keyPresent(b.service), profiles });
  }
  return { ok: true, browsers, adopted: adoptedRecord() };
}

// ---- the encrypted half -------------------------------------------------------------------
// Chromium's macOS scheme, and every constant here is theirs rather than a choice: PBKDF2-SHA1 of
// the Keychain password with the literal salt "saltysalt" over 1003 iterations for a 16-byte key,
// AES-128-CBC, and an IV of sixteen SPACES. Exported so a fixture can prove the decryptor with an
// invented password and ask the Keychain nothing.
const deriveKey = (password) => crypto.pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");

function decryptValue(encrypted, key, hostKey) {
  if (!encrypted || !encrypted.length) return "";
  const prefix = encrypted.subarray(0, 3).toString("latin1");
  // An UNENCRYPTED row is normal, not a failure — Chrome leaves some values in the clear.
  if (prefix !== "v10" && prefix !== "v11") return encrypted.toString("utf8");
  const d = crypto.createDecipheriv("aes-128-cbc", key, Buffer.alloc(16, " "));
  d.setAutoPadding(false); // Chromium's padding is PKCS7 but a wrong key produces junk that node
                           // would throw on — strip it ourselves so a bad key is a clean failure.
  let out;
  try {
    out = Buffer.concat([d.update(encrypted.subarray(3)), d.final()]);
  } catch {
    return null;
  }
  const pad = out[out.length - 1];
  if (pad > 0 && pad <= 16) out = out.subarray(0, out.length - pad);
  // NEWER CHROME PREFIXES THE PLAINTEXT WITH SHA256(host_key) — 32 bytes of binary that would
  // otherwise be pasted onto the front of every session token, so the cookie is set, looks set,
  // and logs him out. Verified by comparing rather than assumed by version, because the version
  // this started in is not something the file tells us.
  if (hostKey && out.length > 32) {
    const h = crypto.createHash("sha256").update(hostKey).digest();
    if (out.subarray(0, 32).equals(h)) out = out.subarray(32);
  }
  const text = out.toString("utf8");
  // A WRONG KEY DOES NOT ERROR — IT DECRYPTS TO JUNK, and that is the failure mode this catches.
  // Measured against his real store with a deliberately wrong key: every one of 3196 rows came
  // back "successfully", so `undecryptable` was 0 and garbage would have been written into the
  // cookie jar as if it were his session. With more than one Chromium browser installed, picking
  // the wrong Safe Storage key is an ordinary mistake rather than an exotic one.
  //
  // A cookie value is a header token: printable ASCII, no control bytes, no U+FFFD from a bad
  // UTF-8 sequence. Junk fails that within the first few bytes, essentially always.
  if (/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(text)) return null;
  return text;
}

// THE ONLY FUNCTION THAT ASKS FOR THE SECRET. It raises the macOS keychain panel, so it belongs
// behind a press he made and nowhere else — not on detection, not on load, and not in a test.
function safeStorageKey(browserId) {
  const b = BROWSERS.find((x) => x.id === browserId);
  if (!b) throw new Error(`unknown browser "${browserId}"`);
  const pw = execFileSync("/usr/bin/security", ["find-generic-password", "-wa", b.account, "-s", b.service], {
    encoding: "utf8",
  }).trim();
  if (!pw) throw new Error("the Keychain answered with nothing");
  return deriveKey(pw);
}

// Chrome holds a LOCK on the live Cookies file while it is running, so it is copied first. The
// copy also means a half-read never leaves his real profile touched — everything here is
// read-only with respect to Chrome.
function copyForReading(file) {
  const tmp = path.join(os.tmpdir(), `autobot-profile-${process.pid}-${path.basename(file)}`);
  fs.copyFileSync(file, tmp);
  // -wal holds writes that have not been folded into the main file yet; without it a recently
  // active profile reads as stale.
  for (const ext of ["-wal", "-shm"]) {
    try { if (fs.existsSync(file + ext)) fs.copyFileSync(file + ext, tmp + ext); } catch {}
  }
  return tmp;
}

function readCookies(browserId, profileDir, key) {
  const b = BROWSERS.find((x) => x.id === browserId);
  return readCookieFile(path.join(support(), b.dir, profileDir, "Cookies"), key);
}

// SPLIT OUT FROM THE PATH-RESOLVING HALF so a test can drive it against a Chrome-shaped database
// it built itself. That seam is not tidiness — the first version of this file had the decrypt and
// the shaping each covered by a passing test and the DATABASE READ BETWEEN THEM covered by
// nothing, and the thing that broke on his first press lived exactly there.
function readCookieFile(file, key) {
  const tmp = copyForReading(file);
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(tmp, { readOnly: true });
  const out = [];
  let undecryptable = 0;
  try {
    const rows = db
      .prepare(
        // CAST(expires_utc AS REAL) IS THE WHOLE FIX, and it is not a style choice. Chrome stores
        // expiry as MICROSECONDS since 1601, which is ~1.3e16 — larger than JS can hold exactly, so
        // node:sqlite refuses it outright: "Value is too large to be represented as a JavaScript
        // number". That throws on the FIRST ROW, so the import fails completely rather than
        // degrading, and the message gives no hint that a date column is the culprit. A double
        // holds it to within a couple of microseconds, which is irrelevant to a date in seconds.
        `SELECT host_key, name, value, encrypted_value, path,
                CAST(expires_utc AS REAL) AS expires_utc,
                is_secure, is_httponly, has_expires, is_persistent, samesite FROM cookies`
      )
      .all();
    for (const r of rows) {
      const value = r.value || decryptValue(Buffer.from(r.encrypted_value || []), key, r.host_key);
      if (value === null) { undecryptable++; continue; }
      out.push({
        hostKey: r.host_key,
        name: r.name,
        value,
        path: r.path || "/",
        secure: !!r.is_secure,
        httpOnly: !!r.is_httponly,
        hasExpires: !!r.has_expires,
        persistent: !!r.is_persistent,
        expiresUtc: Number(r.expires_utc || 0),
        sameSite: r.samesite,
      });
    }
  } finally {
    try { db.close(); } catch {}
    for (const ext of ["", "-wal", "-shm"]) { try { fs.unlinkSync(tmp + ext); } catch {} }
  }
  return { cookies: out, undecryptable };
}

// Chromium's samesite column is an enum of its own; Electron wants words. -1 is "unspecified",
// which is NOT the same as "no_restriction" — mapping it wrong changes whether a cookie is sent
// on a cross-site request, which is exactly the kind of thing that silently logs him out of one
// site in ten.
const SAMESITE = { "-1": "unspecified", 0: "no_restriction", 1: "lax", 2: "strict" };

// Shape a Chrome row into what Electron's cookie jar takes. Pure, so a test can check the epoch
// maths and the host-only rule without a session.
function toElectronCookie(c) {
  const host = c.hostKey.replace(/^\./, "");
  const url = `${c.secure ? "https" : "http"}://${host}${c.path}`;
  const out = {
    url,
    name: c.name,
    value: c.value,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: SAMESITE[String(c.sameSite)] || "unspecified",
  };
  // A LEADING DOT MEANS "and every subdomain". Setting `domain` is what makes a cookie
  // host-wide; omitting it makes it host-only, which is the right answer for a row with no dot.
  if (c.hostKey.startsWith(".")) out.domain = c.hostKey;
  // A session cookie has no expiry and must not be given one — a session cookie turned into a
  // persistent one outlives the session it was issued for.
  if (c.hasExpires && c.persistent && c.expiresUtc) {
    const secs = fromWebkit(c.expiresUtc);
    if (secs > Date.now() / 1000) out.expirationDate = secs;
    else return null; // already expired — importing it is a no-op at best
  }
  return out;
}

function readBookmarks(browserId, profileDir) {
  const b = BROWSERS.find((x) => x.id === browserId);
  const d = readJson(path.join(support(), b.dir, profileDir, "Bookmarks"));
  if (!d) return [];
  const out = [];
  const walk = (node, trail) => {
    for (const c of node.children || []) {
      if (c.type === "url") out.push({ title: c.name || c.url, url: c.url, folder: trail.join(" / ") });
      else walk(c, [...trail, c.name || ""]);
    }
  };
  for (const [slot, r] of Object.entries(d.roots || {})) if (r && typeof r === "object") walk(r, [r.name || slot]);
  return out;
}

// ADOPT — the press. Asks the Keychain, reads the profile, and pours the cookies into the shell's
// own session so the next page load is already logged in. Returns an ACCOUNT of what happened
// rather than a boolean: "it worked" is not useful when 4000 cookies went in and 12 did not.
async function adopt({ browserId = "chrome", profileDir = "Default", session, bookmarksTo = null } = {}) {
  const b = BROWSERS.find((x) => x.id === browserId);
  if (!b) return { ok: false, why: `unknown browser "${browserId}"` };
  if (process.platform !== "darwin") return { ok: false, why: "macOS only" };

  let key;
  try {
    key = safeStorageKey(browserId);
  } catch (e) {
    // A DENIAL IS A NORMAL ANSWER, not a crash — he can press Deny on the panel, and the feature
    // has to say what happened rather than looking broken.
    return { ok: false, why: `the Keychain did not hand over ${b.label}'s key (${String(e.message || e).split("\n")[0]})`, denied: true };
  }

  let read;
  try {
    read = readCookies(browserId, profileDir, key);
  } catch (e) {
    return { ok: false, why: `could not read the cookie store: ${e.message}` };
  }

  let set = 0;
  let expired = 0;
  const failed = [];
  for (const c of read.cookies) {
    const shaped = toElectronCookie(c);
    if (!shaped) { expired++; continue; }
    try {
      await session.cookies.set(shaped);
      set++;
    } catch (e) {
      if (failed.length < 20) failed.push({ host: c.hostKey, name: c.name, why: String(e.message || e) });
    }
  }

  let bookmarks = null;
  if (bookmarksTo) {
    const marks = readBookmarks(browserId, profileDir);
    try {
      fs.mkdirSync(path.dirname(bookmarksTo), { recursive: true });
      fs.writeFileSync(bookmarksTo, JSON.stringify({ from: `${b.label} · ${profileDir}`, at: new Date().toISOString(), bookmarks: marks }, null, 2));
      bookmarks = marks.length;
    } catch (e) {
      bookmarks = { error: e.message };
    }
  }

  const result = {
    ok: true,
    browser: b.label,
    browserId: b.id,
    profileDir,
    at: new Date().toISOString(),
    cookies: { read: read.cookies.length, set, expired, undecryptable: read.undecryptable, failed: failed.length, examples: failed.slice(0, 5) },
    bookmarks,
  };
  recordAdoption({ browserId: b.id, browser: b.label, profileDir, at: result.at, cookies: set, bookmarks });
  return result;
}

module.exports = { BROWSERS, RECORD, detect, adopt, adoptedRecord, readCookieFile, decryptValue, deriveKey, toElectronCookie, fromWebkit, readBookmarks, keyPresent };
