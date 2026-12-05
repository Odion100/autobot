// THE ICON CACHE — so a picture he has already seen is never fetched again to be shown.
//
// Four complaints, 2026-12-05, all one root cause: "the tabs, sometimes, are missing the name or
// the image"; "I can close the tab, open it back up... and then I might get the image back";
// "some images on the side panel don't load properly when you open the app."
//
// EVERY IMAGE IN THIS BROWSER WAS A LIVE URL AND NOTHING WAS EVER KEPT:
//   · a tab's favicon existed only as whatever `page-favicon-updated` last handed over, so it was
//     null for every tab after a restart and for every asleep tab that had not been looked at;
//   · an app's dock image is `http://localhost:3000/icon.png` — its OWN server — so the picture
//     is missing exactly when the app is not running, which is when he is looking for the button
//     that starts it;
//   · and reopening a tab "brought the image back" because reopening reloaded the page, which
//     re-fired the event. The image was never lost; it had simply never been written down.
//
// So: fetch the bytes ONCE, keep them as a data url keyed by ORIGIN, and draw from that. An
// origin key rather than a full url on purpose — every page on a host shares its icon, so one
// fetch covers the whole site and a saved tab deep inside it still has a picture.
//
// Pure policy here, IO in `main`: the cap, the eviction order, the key, and the question of
// whether a url is even worth fetching are the parts that can be wrong, so they are the parts a
// test can reach.

// Small enough that the whole file stays a quick read at boot, large enough to cover a real
// session's worth of sites. A favicon data url is ~1-6KB, so this is a few hundred KB at worst.
const MAX_ENTRIES = 300;

/**
 * THE KEY. Everything on one origin shares one icon, so `https://cloud.digitalocean.com/droplets`
 * and `https://cloud.digitalocean.com/` are the same entry — which is what lets a restored tab
 * deep inside a site show the picture fetched when he was somewhere else on it.
 * Returns null for anything with no origin to speak of (file:, about:, data:).
 */
function keyFor(url) {
  if (!url || typeof url !== "string") return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  return u.origin;
}

/** Is this worth going to the network for? A data url is already the bytes. */
function shouldFetch(url) {
  if (!url || typeof url !== "string") return false;
  if (url.startsWith("data:")) return false;
  return /^https?:\/\//i.test(url);
}

/**
 * EVICT BY LAST USE, NOT BY AGE. The sites he keeps open are the ones whose pictures must survive
 * the cap, and those are the ones read most recently — a first-in-first-out cache would throw out
 * his daily tabs to keep a site he visited once.
 */
function prune(entries, max = MAX_ENTRIES) {
  const keys = Object.keys(entries || {});
  if (keys.length <= max) return entries || {};
  const byUse = keys.sort((a, b) => (entries[b].used || 0) - (entries[a].used || 0)).slice(0, max);
  const out = {};
  for (const k of byUse) out[k] = entries[k];
  return out;
}

/** Read one, stamping it as used so the prune above can tell what is alive. */
function read(entries, url, now) {
  const k = keyFor(url);
  if (!k || !entries || !entries[k]) return null;
  entries[k].used = now;
  return entries[k].data || null;
}

/** Write one. A falsy or absurd payload is REFUSED rather than stored as a broken picture. */
function write(entries, url, dataUrl, now) {
  const k = keyFor(url);
  if (!k || !dataUrl || typeof dataUrl !== "string") return entries || {};
  if (!dataUrl.startsWith("data:image/")) return entries || {};
  // A favicon is kilobytes. Anything past this is a page that served us HTML, or a 2MB PNG
  // somebody uses as a logo — either way not something to carry in a json file forever.
  if (dataUrl.length > 200_000) return entries || {};
  const next = { ...(entries || {}) };
  next[k] = { data: dataUrl, used: now };
  return prune(next);
}

/** The shape written to disk, so a corrupt or half-written file cannot poison a boot. */
function fromFile(raw) {
  if (!raw || typeof raw !== "object") return {};
  const src = raw.icons && typeof raw.icons === "object" ? raw.icons : {};
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v.data === "string" && v.data.startsWith("data:image/")) {
      out[k] = { data: v.data, used: Number(v.used) || 0 };
    }
  }
  return out;
}

const toFile = (entries) => ({ version: 1, icons: prune(entries || {}) });

module.exports = { MAX_ENTRIES, keyFor, shouldFetch, prune, read, write, fromFile, toFile };
