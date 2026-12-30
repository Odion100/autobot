// THE CONSOLE'S COOKIE JAR (RFC-105, c-a-session-sticks) — curl semantics, shell-owned.
//
// WHY THIS EXISTS, measured 2026-12-30 (BUApp's walk, then this seat's CDP read of the jar):
// a SystemLynx service answers signIn with `Set-Cookie: connect.sid=…; SameSite=Lax`, and the
// console page's origin (localhost:3000) is a DIFFERENT SITE from the service's registered host
// (127.0.0.1:…) — hostnames differ, and SameSite ignores ports but not hosts. Chromium refuses to
// STORE a Lax cookie delivered in a cross-site context, so the session cookie never reached the
// partition at all: the session could not stick even within one script, while the identical pair
// through curl with a cookie jar succeeded. `webSecurity: false` disables CORS, not SameSite.
//
// THE FIX IS THE COUNTER-CONTROL, OWNED BY THE SHELL: console traffic gets a jar with curl's
// semantics — store what a response sets, send what matches the next request's host and path,
// never consult SameSite. The jar is PER CONSOLE CONTEXT (per app id) and lives in the main
// process; main.cjs strips Set-Cookie off console responses before Chromium's cookie store sees
// them, so the SHARED PARTITION HIS WINDOWS USE IS NEVER TOUCHED by anything a console script
// signed into — strictly less exposure than letting the cookies land, not more.
//
// This module is the pure half: parse, store, match, expire. No Electron in it, so the node suite
// presses every rule below without a shell.
"use strict";

// One parsed Set-Cookie line → a stored cookie, or null for a line the jar refuses.
// Host-only by default (no Domain attribute), exactly like a browser; a Domain attribute widens
// the match to that suffix. SameSite is read and DISCARDED — ignoring it is this jar's purpose.
function parseSetCookie(line, requestUrl) {
  if (!line || typeof line !== "string") return null;
  const parts = line.split(";").map((s) => s.trim());
  const eq = parts[0].indexOf("=");
  if (eq <= 0) return null;
  const name = parts[0].slice(0, eq).trim();
  const value = parts[0].slice(eq + 1).trim();
  let u;
  try { u = new URL(requestUrl); } catch { return null; }
  const cookie = {
    name,
    value,
    domain: u.hostname, // host-only until a Domain attribute says otherwise
    hostOnly: true,
    path: defaultPath(u.pathname),
    secure: false,
    expires: null, // null = session cookie: lives until the jar is cleared
  };
  for (const attr of parts.slice(1)) {
    const [kRaw, ...vRest] = attr.split("=");
    const k = kRaw.trim().toLowerCase();
    const v = vRest.join("=").trim();
    if (k === "domain" && v) { cookie.domain = v.replace(/^\./, "").toLowerCase(); cookie.hostOnly = false; }
    else if (k === "path" && v.startsWith("/")) cookie.path = v;
    else if (k === "secure") cookie.secure = true;
    else if (k === "max-age" && v !== "") { const n = Number(v); if (Number.isFinite(n)) cookie.expires = Date.now() + n * 1000; }
    else if (k === "expires" && cookie.expires === null && v) { const t = Date.parse(v); if (Number.isFinite(t)) cookie.expires = t; }
    // SameSite, HttpOnly: read and ignored — HttpOnly guards document.cookie, and this jar is not
    // document.cookie; SameSite is the policy this jar exists to not apply.
  }
  // A Domain that does not cover the responding host is a cookie for somebody else — refused,
  // the same rule a browser applies.
  if (!cookie.hostOnly && !domainMatches(u.hostname, cookie.domain)) return null;
  return cookie;
}

// RFC 6265 §5.1.4 — the default path is the request path up to its last slash.
function defaultPath(pathname) {
  if (!pathname || pathname[0] !== "/") return "/";
  const i = pathname.lastIndexOf("/");
  return i <= 0 ? "/" : pathname.slice(0, i);
}

function domainMatches(host, domain) {
  host = String(host).toLowerCase();
  domain = String(domain).toLowerCase();
  return host === domain || host.endsWith("." + domain);
}

function pathMatches(reqPath, cookiePath) {
  if (reqPath === cookiePath) return true;
  if (!reqPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith("/") || reqPath[cookiePath.length] === "/";
}

// Secure cookies ride https — and plain-http localhost, which Chromium itself treats as a
// trustworthy origin; every SystemLynx service here is one.
function secureOk(u) {
  return u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1";
}

module.exports = function createConsoleJar() {
  const jars = new Map(); // appId → Map("name|domain|path" → cookie)

  const jarFor = (appId) => {
    if (!jars.has(appId)) jars.set(appId, new Map());
    return jars.get(appId);
  };

  return {
    // Store every Set-Cookie a console response carried. Returns how many the jar kept.
    store(appId, requestUrl, setCookieLines) {
      const lines = Array.isArray(setCookieLines) ? setCookieLines : [setCookieLines];
      const jar = jarFor(appId);
      let kept = 0;
      for (const line of lines) {
        const c = parseSetCookie(line, requestUrl);
        if (!c) continue;
        const key = `${c.name}|${c.domain}|${c.path}`;
        // An already-expired Set-Cookie is a DELETION — the only way a server evicts a cookie.
        if (c.expires !== null && c.expires <= Date.now()) jar.delete(key);
        else { jar.set(key, c); kept += 1; }
      }
      return kept;
    },

    // The Cookie header fragment this request has earned — "a=1; b=2", or "" when nothing matches.
    cookiesFor(appId, requestUrl) {
      const jar = jars.get(appId);
      if (!jar || !jar.size) return "";
      let u;
      try { u = new URL(requestUrl); } catch { return ""; }
      const now = Date.now();
      const out = [];
      for (const [key, c] of jar) {
        if (c.expires !== null && c.expires <= now) { jar.delete(key); continue; }
        if (c.hostOnly ? u.hostname.toLowerCase() !== c.domain.toLowerCase() : !domainMatches(u.hostname, c.domain)) continue;
        if (!pathMatches(u.pathname || "/", c.path)) continue;
        if (c.secure && !secureOk(u)) continue;
        out.push(`${c.name}=${c.value}`);
      }
      return out.join("; ");
    },

    // fresh:true and a timeout both DESTROY the context — the cookies are part of the world that
    // promise discards, so the jar goes with it.
    clear(appId) { jars.delete(appId); },

    // for the suite
    _size(appId) { const j = jars.get(appId); return j ? j.size : 0; },
  };
};

module.exports._parseSetCookie = parseSetCookie;
module.exports._defaultPath = defaultPath;
