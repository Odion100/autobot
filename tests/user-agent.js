// smoke:ua — THE BROWSER SAYS IT IS A BROWSER.
//
// Measured 2026-12-04: he adopted a signed-in DigitalOcean session out of Chrome 158, the cookies
// imported correctly and survived a restart — the session cookie is in the jar with flags matching
// Chrome's exactly — and he was made to sign in again. A valid session arriving from a browser the
// site has never seen is a re-auth trigger, and Electron's user agent announces itself twice over.
//
// Run: npm run smoke:ua
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromeLikeUA, installedChromeVersion } = require("../electron/user-agent.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

const ELECTRON_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "autobot/0.1.0 Chrome/142.0.0.0 Electron/43.4.1 Safari/537.36";

{
  const ua = chromeLikeUA(ELECTRON_UA, "158.0.8127.108");
  assert.ok(!/Electron/i.test(ua), `the wrapper must not be named: ${ua}`);
  assert.ok(!/autobot/i.test(ua), `nor the app: ${ua}`);
  assert.match(ua, /Chrome\/158\.0\.8127\.108/, "it claims the version of the Chrome whose session it carries");
  assert.match(ua, /^Mozilla\/5\.0 \(Macintosh; Intel Mac OS X 10_15_7\) AppleWebKit\/537\.36 \(KHTML, like Gecko\)/);
  assert.match(ua, /Safari\/537\.36$/, "and still ends the way every Chromium UA ends");
  assert.ok(!/\s{2}/.test(ua), "a doubled space is itself a fingerprint");
  ok("the Electron and app tokens come out, and the Chrome version becomes the installed one");

  // It must be EXACTLY what Chrome sends, not merely close — a near-miss is its own signature.
  assert.strictEqual(
    ua,
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.108 Safari/537.36"
  );
  ok("the result is byte-for-byte a stock Chrome user agent");
}

// NO CHROME INSTALLED is not a reason to lie about a version. The embedded Chromium's number is
// the honest answer and still carries no wrapper tokens.
{
  const ua = chromeLikeUA(ELECTRON_UA, null);
  assert.match(ua, /Chrome\/142\.0\.0\.0/, "the embedded version is kept when there is nothing to copy");
  assert.ok(!/Electron|autobot/i.test(ua));
  ok("with no Chrome installed it keeps the embedded version and still drops the wrapper");
}

// Defensive: a UA that does not look like Electron's comes back unharmed rather than mangled.
{
  const already = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  assert.strictEqual(chromeLikeUA(already, "158.0.0.0"), already, "running it twice changes nothing");
  assert.strictEqual(chromeLikeUA("", "158"), "");
  assert.strictEqual(chromeLikeUA(null, null), "");
  ok("an already-clean agent is left alone, and empties do not throw");
}

// The version reader, against the real machine.
{
  const v = installedChromeVersion();
  if (v) {
    assert.match(v, /^\d+(\.\d+)+$/, "a version, not a sentence");
    console.log("    this machine's Chrome:", v);
  } else {
    console.log("    no Chrome on this machine — the embedded version would be used");
  }
  assert.strictEqual(installedChromeVersion("/nope/missing.plist"), null, "a missing bundle is null, not a throw");
  ok("the installed Chrome version is read from its bundle, and absence is answered rather than thrown");
}

console.log(`\n  ${n} checks passed — the browser presents itself as the browser it is.\n`);
