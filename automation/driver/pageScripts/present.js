// Presence check — "is this learned thing on the page RIGHT NOW." His correction 2026-12-05:
// the standing domain context must insert only what the page actually has, never the domain's
// whole accumulated memory. A domain learns hundreds of elements across all its pages; one page
// holds a handful. So before inserting anything, check the page.
//
// Takes the learned records (each with its concrete selector and, for dynamic ones, anchors +
// subSelector) and returns the subset that resolve HERE, in document order — a nav button that
// lives on every page passes on every page; a page-specific control passes only on its page.
// Dynamic elements are checked THROUGH their anchors so a shifted concrete path still counts as
// present rather than falsely absent.
export default function present({ records = [] } = {}) {
  const seen = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      el.offsetParent === null ||
      r.width < 1 ||
      r.height < 1
    )
      return null;
    return r;
  };

  const out = [];
  for (const rec of records) {
    let el = null;
    // The concrete path first — cheapest, and right for anything static or unmoved.
    if (rec.selector) {
      try {
        el = document.querySelector(rec.selector);
      } catch {
        el = null;
      }
    }
    // Dynamic and the path moved: resolve through the anchors + subSelector, the real address.
    if (!el && rec.anchors && rec.subSelector) {
      for (const a of String(rec.anchors).split(",")) {
        let container = null;
        try {
          container = document.querySelector(a.trim());
        } catch {
          container = null;
        }
        if (!container) continue;
        try {
          el = container.querySelector(rec.subSelector);
        } catch {
          el = null;
        }
        if (el) break;
      }
    }
    const r = seen(el);
    if (r) out.push({ id: rec.id, top: r.top + window.scrollY, left: r.left + window.scrollX });
  }
  // document order — top to bottom, so the inserted list reads the way the page does
  out.sort((a, b) => a.top - b.top || a.left - b.left);
  return out;
}
