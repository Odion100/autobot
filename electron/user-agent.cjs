// WHO THIS BROWSER SAYS IT IS.
//
// Electron's default user agent carries its own name and the app's: something like
//   Mozilla/5.0 (Macintosh; ...) AppleWebKit/537.36 (KHTML, like Gecko) autobot/0.1.0
//   Chrome/142.0.0.0 Electron/43.4.1 Safari/537.36
//
// WHY IT MATTERS HERE, measured 2026-12-04: he adopted a signed-in profile out of Chrome 158, the
// cookies imported and survived a restart — the real session cookie is in the jar with the right
// flags — and DigitalOcean made him sign in again anyway. A valid session presented by a browser
// the site has never seen is a re-auth trigger; that is a feature on their side, not a fault on
// ours. But it makes adoption look broken, and Google is stricter about it than most.
//
// SO WE PRESENT THE BROWSER WE ADOPTED FROM. The Electron and app tokens come out and the Chrome
// version is the INSTALLED Chrome's, not Chromium's, because that is the browser whose session we
// are carrying. With no Chrome installed the embedded Chromium version is the honest answer.
//
// This is not a disguise for its own sake: this IS a Chromium browser, and the tokens it adds say
// which wrapper is around it — a distinction no website has any use for and several penalise.
const fs = require("fs");

/**
 * @param {string} defaultUA     Electron's own `app.userAgentFallback`
 * @param {string|null} chromeVersion  the installed Chrome's version, e.g. "158.0.8127.108"
 */
function chromeLikeUA(defaultUA, chromeVersion) {
  let ua = String(defaultUA || "");
  // Drop the two tokens that name the wrapper: `Electron/x.y.z` and the app's own `name/version`.
  // The app token is whatever sits immediately before `Chrome/`, which is where Electron puts it.
  ua = ua.replace(/\sElectron\/[\d.]+/i, "");
  ua = ua.replace(/\s[^\s/]+\/[\d.]+\s(?=Chrome\/)/i, " ");
  if (chromeVersion) ua = ua.replace(/Chrome\/[\d.]+/i, `Chrome/${chromeVersion}`);
  // A UA with doubled spaces is itself a fingerprint.
  return ua.replace(/\s{2,}/g, " ").trim();
}

/** The installed Chrome's version, read from its bundle. Null when it is not there. */
function installedChromeVersion(plist = "/Applications/Google Chrome.app/Contents/Info.plist") {
  try {
    const raw = fs.readFileSync(plist, "utf8");
    const m = raw.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([\d.]+)<\/string>/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

module.exports = { chromeLikeUA, installedChromeVersion };
