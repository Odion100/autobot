// The Stellar-mode plan (d-page-rag) — PAGE RAG's search half: one index, built live from the
// page's provenance chunks (readDom mode "chunks"), searched through TWO DOORS. His design:
// "You could search by meaning or just for matching, and you select the item on the page."
//
//   · MEANING — the chunks embedded into the scratch collection (memory.searchLive: embed once,
//     search, drop) and ranked against the query.
//   · MATCHING — a literal, case-insensitive contains. An exact hit is its own kind of evidence:
//     the page SAYS these words, no embedding needed — so exact hits are included even when the
//     embedding ranked them out, and flagged so a reader can tell which door answered.
//
// Provenance is the load-bearing part: every hit carries its element (selector, subSelector,
// type) and its container, which is what turns a text hit into a SELECTION.
import memory from "./memory/index.js";

export async function searchChunks(domain, chunks, query, { k = 5, search = memory.searchLive } = {}) {
  const list = (Array.isArray(chunks) ? chunks : []).filter((c) => c && c.text);
  if (!list.length || !query) return [];

  const ranked = await search(
    domain,
    list.map((c, i) => ({ text: c.text, meta: { i } })),
    query,
    Math.max(k, 5)
  );
  const scoreOf = new Map(ranked.map((r) => [r.meta.i, r.score]));

  const needle = String(query).toLowerCase();
  const hits = list
    .map((c, i) => ({
      ...c,
      score: scoreOf.has(i) ? scoreOf.get(i) : null,
      exact: c.text.toLowerCase().includes(needle),
    }))
    .filter((h) => h.exact || h.score !== null);

  // Exact-and-scored first, then exact alone, then meaning by score — both doors answer, and
  // the literal one outranks a paraphrase because the page's own words are the stronger witness.
  hits.sort(
    (a, b) => (b.exact === true) - (a.exact === true) || (b.score ?? -1) - (a.score ?? -1)
  );
  return hits.slice(0, k);
}

export default { searchChunks };
