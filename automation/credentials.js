// PER-DOMAIN CREDENTIALS — so an agent can sign a user in without the secret ever entering the
// agent's context. The agent types a PLACEHOLDER ({{username}} / {{password}}); the engine swaps
// in the real value at the moment it types, against the domain the browser is actually on. The
// agent's transcript only ever holds the placeholder, and type()'s return carries no secret.
//
// Stored ENCRYPTED AT REST (AES-256-GCM), not a one-way hash — the value has to be replayed into
// a login field, so it is reversible by design; what matters is that it is opaque on disk and
// never handed back to a caller. The Credentials service door exposes set/has/list/forget only —
// there is no get that returns a secret; resolution happens in-process, here, at type-time.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const DIR = path.join(os.homedir(), ".autobot");
const STORE = path.join(DIR, "automation-credentials.json");
const KEYFILE = path.join(DIR, ".automation-credkey");

const parseDomain = (url) => {
  const m = /^(?:https?:\/\/)?(?:[^@\n]+@)?(?:www\.)?([^:/\n?]+)/i.exec(String(url || ""));
  return m && m[1] ? m[1].toLowerCase() : null;
};

// One machine-local key, generated once and kept 0600. Not a vault — it keeps the secrets off
// disk in plaintext and out of anything that reads the JSON, which is the real exposure here.
function key() {
  try {
    return fs.readFileSync(KEYFILE);
  } catch {
    const k = crypto.randomBytes(32);
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(KEYFILE, k, { mode: 0o600 });
    return k;
  }
}

function enc(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const out = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return `${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${out.toString("base64")}`;
}

function dec(blob) {
  try {
    const [iv, tag, data] = String(blob).split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(STORE, "utf8"));
  } catch {
    return {};
  }
}
function writeStore(obj) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify(obj, null, 2), { mode: 0o600 });
}

// SET — add/replace a domain's credentials. Either field may be omitted (a site with only a
// password, say). Values are encrypted immediately; the plaintext is never written.
function set(domain, { username, password } = {}) {
  const d = parseDomain(domain) || String(domain || "").toLowerCase();
  if (!d) throw new Error("credentials.set: a domain is required");
  const store = readStore();
  const row = store[d] || {};
  if (username != null) row.username = enc(username);
  if (password != null) row.password = enc(password);
  row.updated = true; // a date would be nice but Date is not deterministic here; the UI stamps it
  store[d] = row;
  writeStore(store);
  return { domain: d, has: { username: !!row.username, password: !!row.password } };
}

// HAS — what a surface may know: that a domain carries creds and which fields, never the values.
function has(domain) {
  const d = parseDomain(domain) || String(domain || "").toLowerCase();
  const row = readStore()[d];
  return { domain: d, username: !!(row && row.username), password: !!(row && row.password) };
}

// LIST — every domain with stored creds, masked. For the Workforce credentials panel.
function list() {
  const store = readStore();
  return Object.keys(store)
    .sort()
    .map((d) => ({ domain: d, username: !!store[d].username, password: !!store[d].password }));
}

function forget(domain) {
  const d = parseDomain(domain) || String(domain || "").toLowerCase();
  const store = readStore();
  const existed = !!store[d];
  delete store[d];
  writeStore(store);
  return { domain: d, forgot: existed };
}

// RESOLVE — in-process only, the one place a secret is decrypted. Given the live domain and a
// string that may contain {{username}} / {{password}} (optionally {{password:other.com}}),
// return the string with placeholders replaced by the real values. Unknown placeholders are
// left untouched — never guessed, never blanked. Returns { text, substituted:[fields] } so the
// engine can record the PLACEHOLDER form (never the secret) while typing the resolved form.
const TOKEN = /\{\{\s*(username|password)\s*(?::\s*([^}]+?))?\s*\}\}/gi;
function resolve(liveDomain, text) {
  if (typeof text !== "string" || text.indexOf("{{") === -1) return { text, substituted: [] };
  const store = readStore();
  const substituted = [];
  const out = text.replace(TOKEN, (whole, field, domainOverride) => {
    const d = domainOverride ? parseDomain(domainOverride) || domainOverride.toLowerCase() : parseDomain(liveDomain);
    const row = d && store[d];
    const blob = row && row[field.toLowerCase()];
    if (!blob) return whole; // no credential for this domain/field — leave the placeholder as-is
    const val = dec(blob);
    if (val == null) return whole;
    substituted.push({ field: field.toLowerCase(), domain: d });
    return val;
  });
  return { text: out, substituted };
}

export default { parseDomain, set, has, list, forget, resolve };
export { set, has, list, forget, resolve, parseDomain };
