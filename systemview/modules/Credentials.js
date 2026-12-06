// PER-DOMAIN CREDENTIALS — the front door the Workforce automation tab writes through, and the
// one place they are managed. The store encrypts at rest and this module NEVER returns a secret:
// set/has/list/forget only. Resolution — swapping a {{password}} placeholder for the real value —
// happens in-process inside the engine at type-time (automation/credentials.resolve), never over
// this wire. So a credential can be SAVED and USED, and never READ back out.
import credentials from "../../automation/credentials.js";

export default {
  // Save (or replace) a domain's credentials. Either field may be omitted. The plaintext is
  // encrypted immediately and the response says only which fields are now held.
  async set({ domain, username, password } = {}) {
    if (!domain) throw new Error("Credentials.set: { domain } is required");
    if (username == null && password == null)
      throw new Error("Credentials.set: give a username and/or password");
    return credentials.set(domain, { username, password });
  },

  // Does this domain carry credentials, and which fields — never the values.
  async has({ domain } = {}) {
    if (!domain) throw new Error("Credentials.has: { domain } is required");
    return credentials.has(domain);
  },

  // Every domain with stored credentials, masked — for the panel's list.
  async list() {
    return { credentials: credentials.list() };
  },

  async forget({ domain } = {}) {
    if (!domain) throw new Error("Credentials.forget: { domain } is required");
    return credentials.forget(domain);
  },
};
