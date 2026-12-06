// RFC-084 slice 3 — domain memory on the HARNESS vector store.
//
// ChromaDB is gone. Selector and container memory ride electron/apps/vectors.cjs — the same
// local-embedding JSON store agent context uses: one store, two readers. A domain's memory is
// one collection holding two kinds of record:
//
//   kind: "selector"  — a learned element: container + subSelector + anchors triple, embedded
//                       by its TWO-LEVEL intent (container's purpose → element's purpose), which
//                       is what makes "the puree listing → its add-to-cart" a one-hit search.
//   kind: "container" — the remembered container→interactive map, one record per container,
//                       embedded by the container's own intent, carrying its interactive
//                       elements so a known container resolves by enumeration, not search.
//
// There is also a TEMPORARY working embed (searchLive): live page content embedded into a
// scratch collection, searched once, dropped — natural-language selection's mechanism, distinct
// from the permanent memory above.
import vectors from "../../electron/apps/vectors.cjs";

const collectionOf = (domain) => `automation-${String(domain).replace(/\./g, "_")}`;

export const parseDomain = (url) => {
  const m = /^(?:https?:\/\/)?(?:[^@\n]+@)?(?:www\.)?([^:/\n?]+)/i.exec(String(url || ""));
  return m && m[1] ? m[1].replace(/\./g, "_") : null;
};

// The embedded text IS the retrieval contract: both levels of intent, container first.
const selectorDoc = (s) =>
  [
    s.containerName && `${s.containerName}: ${s.containerFunctionality || ""}`,
    `${s.elementName || s.selector}: ${s.elementFunctionality || ""}`,
  ]
    .filter(Boolean)
    .join(" → ");

const containerDoc = (c) => `${c.containerName || c.selector}: ${c.containerFunctionality || ""}`;

const id = (prefix, key) => `${prefix}:${key}`;

// A CONTAINER, AND NOT THE PAGE. These names are the mount points every SPA uses; the rule they
// stand for — a container is a PART of the page — is enforced structurally in
// pageScripts/containers.js, where the DOM is actually visible. Here there is only a string, so
// the names are what can be checked, and they are what the bad records actually held.
const ROOT_CONTAINER = /^\s*(html|body|:root|div#root|#root|div#app|#app|div#react-app|#react-app|main|\[data-reactroot\])\s*$/i;
const isContained = (s) => {
  const c = String((s && s.container) || "").trim();
  return !!c && !ROOT_CONTAINER.test(c);
};

export function createMemory({ store = vectors } = {}) {
  return {
    collectionOf,
    parseDomain,

    // The learned WORLD, not one domain — which domains carry memory and how much. This is a
    // surface's door (the workforce app reads it): the store itself has no notion of "domain",
    // so the prefix convention is translated back here, scratch embeds excluded.
    async domains() {
      return store
        .collections()
        .filter((c) => c.collection.startsWith("automation-") && !c.collection.endsWith("-live"))
        .map((c) => {
          const { records } = store.records(c.collection);
          return {
            domain: c.collection.replace(/^automation-/, ""),
            selectors: records.filter((r) => r.meta.kind === "selector").length,
            containers: records.filter((r) => r.meta.kind === "container").length,
            indexed: c.indexed || null,
          };
        });
    },

    // ---- selectors (the learned elements) ----
    // THE DOOR REFUSES A CONTAINERLESS ELEMENT. Odion's rule, 2026-12-06: in this system there is
    // no finding an element outside a container — so there is no STORING one either, and the
    // guarantee belongs here rather than in each caller. Every write path (the ladder's learn, the
    // identify sweep, a usage bump) comes through this one function, and a rule enforced at the
    // door cannot be forgotten by the next path somebody adds.
    //
    // Measured before this existed: 17 of 214 learned selectors across the live store carried the
    // page ROOT as their container — cloud.digitalocean.com 11 of 16, dash.cloudflare.com 1 of 1,
    // saucedemo.com 1 of 1, against amazon.com's 4 of 196.
    async saveSelectors(domain, identifiers) {
      const all = (Array.isArray(identifiers) ? identifiers : [identifiers]).filter(Boolean);
      const list = all.filter(isContained);
      const refused = all.length - list.length;
      if (refused) {
        // LOUD, NEVER SILENT. A refusal means some rung resolved an element without a container,
        // which is a bug upstream — and a quiet drop would hide the very thing this rule exists
        // to catch, leaving the engine looking like it simply failed to learn.
        console.warn(
          `[automation/memory] refused ${refused} containerless selector(s) on ${domain}: ` +
            all.filter((x) => !isContained(x)).map((x) => x.selector || x.elementName || "?").join(", ")
        );
      }
      if (!list.length) return { saved: 0, refused };
      const docs = list.map((s) => ({
        id: id("sel", s.id || `${s.container}::${s.subSelector || s.selector}`),
        text: selectorDoc(s),
        meta: { ...s, kind: "selector" },
      }));
      const out = await store.upsert(collectionOf(domain), docs);
      return { saved: docs.length, refused, count: out.count };
    },

    async searchSelectors(domain, description, k = 5, where = {}) {
      return await store.search(collectionOf(domain), description, {
        k,
        where: { ...where, kind: "selector" },
      });
    },

    async getSelectors(domain) {
      const { records } = store.records(collectionOf(domain));
      // storeId is the record's address in the store (`sel:<container>::<subSelector>`), carried
      // out so a surface can delete ONE learned selector by name — removeSelectors takes it back
      // verbatim. The meta keeps its own fields; storeId is additive, never overwriting one.
      return records
        .filter((r) => r.meta.kind === "selector")
        .map((r) => ({ ...r.meta, storeId: r.id }));
    },

    async removeSelectors(domain, ids) {
      return store.remove(
        collectionOf(domain),
        ids.map((x) => (String(x).startsWith("sel:") ? x : id("sel", x)))
      );
    },

    // ---- containers (the remembered container→interactive map) ----
    async saveContainers(domain, containers) {
      const list = (Array.isArray(containers) ? containers : [containers]).filter(Boolean);
      if (!list.length) return { saved: 0 };
      const docs = list.map((c) => ({
        id: id("con", c.selector),
        text: containerDoc(c),
        meta: { ...c, interactive: JSON.stringify(c.interactive || []), kind: "container" },
      }));
      const out = await store.upsert(collectionOf(domain), docs);
      return { saved: docs.length, count: out.count };
    },

    async searchContainers(domain, description, k = 3) {
      const hits = await store.search(collectionOf(domain), description, {
        k,
        where: { kind: "container" },
      });
      return hits.map((h) => ({ ...h, meta: inflate(h.meta) }));
    },

    async getContainers(domain) {
      const { records } = store.records(collectionOf(domain));
      return records.filter((r) => r.meta.kind === "container").map((r) => inflate(r.meta));
    },

    // ---- the working embed: live content, searched once, dropped ----
    async searchLive(domain, items, description, k = 5) {
      const scratch = `${collectionOf(domain)}-live`;
      try {
        await store.index(
          scratch,
          items.map((item, i) => ({
            id: `live${i}`,
            text: item.text,
            meta: item.meta || {},
          }))
        );
        return await store.search(scratch, description, { k });
      } finally {
        store.drop(scratch);
      }
    },

    async clear(domain) {
      return store.drop(collectionOf(domain));
    },
  };
}

const inflate = (meta) => {
  const out = { ...meta };
  try {
    out.interactive = JSON.parse(meta.interactive || "[]");
  } catch {
    out.interactive = [];
  }
  return out;
};

export default createMemory();
