// Content-container discovery — promoted from the legacy getContentContainers and improved:
// single-argument (portable across puppeteer/playwright evaluate), no console noise, and the
// size heuristics arrive as CALIBRATABLE options instead of buried constants — the plan's
// "dynamically calibrated per container" direction starts by making the numbers reachable.
//
// Walks the DOM top-down; a node becomes a container when it is visible, holds interactive
// elements, and is small enough to read as ONE GROUP (text under chunkSize, or few enough
// interactive elements). Children of a kept container are not re-walked — the container IS
// the unit; its items are the interactive script's job.
export default function findContainers({
  chunkSize,
  elementLimit,
  // A CEILING, not an alternative. It was the second half of an OR at 250, which on any ordinary
  // page is "yes" — so the text budget was the only real test, and a short page's mount node
  // passed it with the whole app inside. `elementLimit` was computed on the next line and never
  // read; it is the budget that belongs in that OR, and it is small.
  maxInteractive = 250,
  // ONE affordance is enough to be a container — a search box alone in a header is a real
  // section of a real page, and its control has to be reachable. Tried at 2 first, on the
  // reasoning that "a group holds more than one thing": it bought nothing (the repeated-sibling
  // path below emits single-control containers regardless, so the map was inconsistent with
  // itself) and it cost the lone control in a header its only container, making it both
  // unresolvable and unlearnable. The root and swallow rules are what keep the map tight; this
  // number was never what was doing that work.
  minInteractive = 1,
  // ...AND A GROUP IS A PART OF THE PAGE, NOT THE PAGE. Odion's rule, 2026-12-06: there is no
  // finding an element outside a container — which is empty if the container can BE the page.
  // Measured across the live store the same day: 17 of 214 learned selectors carry the page root
  // as their container, concentrated on short pages (cloud.digitalocean.com 11 of 16,
  // dash.cloudflare.com 1 of 1, saucedemo.com 1 of 1) against amazon.com's 4 of 196 — because a
  // short page's root FITS THE SCREEN and so passed every test this function had.
  rootShare = 0.8,
  // Below this the page has nothing to divide and one container legitimately holds all of it —
  // a bare login form is four interactive elements and the form IS its container. Applying the
  // share rule there would leave the page with no container at all.
  dividable = 6,
  // `of: "<selector>"` answers a different question with the same map: which container holds THIS
  // element? The ladder needs it to attach a container to a hit found over the a11y tree, where
  // the answer would otherwise be an element with no container — the thing the rule forbids.
  of = null,
} = {}) {
  const pageLength = document.body.innerText.length;
  if (!chunkSize) chunkSize = Math.max(200, pageLength * 0.27);
  if (!elementLimit) elementLimit = Math.max(3, chunkSize * 0.05);

  const SKIP = new Set(["script", "style", "head", "path", "noscript", "link", "meta", "svg"]);
  const INTERACTIVE =
    'button, input, select, textarea, a, form, img, [onclick], [role="button"]';
  const isValidCSSSelector = (str) => {
    try {
      document.querySelector(str);
      return true;
    } catch {
      return false;
    }
  };

  const fitsScreen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width <= window.innerWidth && r.height <= window.innerHeight;
  };

  const cssPath = (el) => {
    const path = [];
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      let selector = el.nodeName.toLowerCase();
      if (el.id && /^[a-zA-Z_-][\w-]*$/.test(el.id)) {
        path.unshift(`${selector}#${el.id}`);
        break;
      }
      let sib = el;
      let nth = 1;
      while ((sib = sib.previousElementSibling))
        if (sib.nodeName.toLowerCase() === selector) nth++;
      path.unshift(`${selector}:nth-of-type(${nth})`);
      el = el.parentNode;
    }
    return path.join(" > ");
  };

  // aria-label/alt/title carry the names a listing shows only as imagery — they are part of
  // the container's searchable text, which is what the two-level query embeds against.
  const labelledText = (el) => {
    let texts = "";
    el.querySelectorAll("[aria-label], [alt], [title]").forEach((child) => {
      for (const attr of ["aria-label", "alt", "title"]) {
        const t = child.getAttribute(attr);
        if (t) texts += ` ${t}`;
      }
    });
    return texts;
  };

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return !(
      style.display === "none" ||
      style.visibility === "hidden" ||
      el.offsetParent === null ||
      !parseFloat(r.width) ||
      !parseFloat(r.height)
    );
  };

  const found = [];
  let containerNumber = 0;

  // How much of the page one node holds. Counted once: the denominator for "is this a part, or is
  // this the whole thing?"
  const pageInteractive = document.body.querySelectorAll(INTERACTIVE).length;
  const isDocRoot = (el) => el === document.body || el === document.documentElement;
  const swallowsPage = (n) => pageInteractive >= dividable && n >= pageInteractive * rootShare;

  // `relaxed` is the second pass: if the rules above leave a page with NO container, the honest
  // answer is still not "the document" — it is the tightest node that is not the document. A page
  // with one form and three inputs has nothing to divide, and that form is its container.
  const walk = (parent, relaxed) => {
    const innerText = (parent.innerText || "").replace(/\s+/g, " ").trim();
    const interactive = parent.querySelectorAll(INTERACTIVE);

    if (
      isVisible(parent) &&
      !isDocRoot(parent) &&
      interactive.length >= (relaxed ? 1 : minInteractive) &&
      interactive.length <= maxInteractive &&
      (relaxed || !swallowsPage(interactive.length)) &&
      (innerText.length <= chunkSize || interactive.length <= elementLimit)
    ) {
      const selector = cssPath(parent);
      if (isValidCSSSelector(selector) && fitsScreen(parent)) {
        containerNumber++;
        found.push({
          selector,
          innerText: `${innerText} ${labelledText(parent)}`.trim(),
          interactiveCount: interactive.length,
          containerNumber,
        });
        // STRUCTURE-FIRST: repeated siblings are the page's own grouping. A grid of listings
        // reads as one container by the text budget, but its repeated children are the REAL
        // units the two-level query scopes by — each one becomes a container too, so "the
        // puree listing" and "the cat listing" embed apart instead of as one blob.
        emitRepeatedSiblings(parent);
        return; // the container is the unit — do not re-walk its children
      }
    }

    for (const child of Array.from(parent.children)) {
      if (!SKIP.has(child.tagName.toLowerCase())) walk(child, relaxed);
    }
  };

  // Walk DOWN from a kept container looking for groups of ≥2 siblings sharing tag+class, each
  // visible and interactive — the repeated-sibling signature of listings, feed items, rows.
  // Each repeat is emitted as its own container.
  function emitRepeatedSiblings(root) {
    const queue = [root];
    while (queue.length) {
      const node = queue.shift();
      const children = Array.from(node.children).filter(
        (c) => !SKIP.has(c.tagName.toLowerCase())
      );
      const groups = new Map();
      for (const child of children) {
        const sig = `${child.tagName}.${child.className || ""}`;
        if (!groups.has(sig)) groups.set(sig, []);
        groups.get(sig).push(child);
      }
      let emitted = false;
      for (const members of groups.values()) {
        if (members.length < 2) continue;
        const qualifying = members.filter(
          (m) => isVisible(m) && m.querySelectorAll(INTERACTIVE).length
        );
        if (qualifying.length < 2) continue;
        for (const m of qualifying) {
          const sel = cssPath(m);
          if (!isValidCSSSelector(sel)) continue;
          containerNumber++;
          found.push({
            selector: sel,
            innerText: `${(m.innerText || "").replace(/\s+/g, " ").trim()} ${labelledText(m)}`.trim(),
            interactiveCount: m.querySelectorAll(INTERACTIVE).length,
            containerNumber,
            repeatedSibling: true,
          });
        }
        emitted = true;
      }
      // No repetition at this level — look one level deeper for it (a wrapper div between the
      // container and its repeated rows is the commonest page shape there is).
      if (!emitted) queue.push(...children);
    }
  }

  walk(document.body, false);
  // NEVER NOTHING. An empty map is what sent the identify path to the body element as a
  // container, which is the violation arriving by another door.
  if (!found.length) walk(document.body, true);

  // THE FLAT PAGE — and the one bounded place the document may stand in as a container.
  //
  // A page whose controls hang directly off <body> (a two-field form, a minimal app, an error
  // page) has no grouping ancestor to find: a leaf control has no interactive DESCENDANTS, so no
  // walk can promote it or its parents. Left at zero containers the engine cannot resolve
  // anything there at all — which is a worse answer than the honest one.
  //
  // This cannot reintroduce the bug it sits next to, and the bound is the same `dividable` number
  // used above: it applies ONLY below the threshold where a page has enough affordances to divide
  // at all. The login page that started this carries seven and is well over it, so its root stays
  // rejected. And `pageLevel` marks the record for what it is — memory refuses to LEARN a
  // page-level container, so a flat page can be acted on without ever being remembered as one.
  if (!found.length && pageInteractive && pageInteractive < dividable) {
    const all = document.body.querySelectorAll(INTERACTIVE);
    found.push({
      selector: "body",
      innerText: (document.body.innerText || "").replace(/\s+/g, " ").trim(),
      interactiveCount: all.length,
      containerNumber: 1,
      pageLevel: true,
    });
  }

  // Every container leaves with its GEOMETRY — document-space, so the arrangement (which
  // container sits beside/above/inside which) can be computed above this script without a
  // second trip into the page. One site, after every discovery path has pushed.
  for (const f of found) {
    try {
      const el = document.querySelector(f.selector);
      if (el) {
        const r = el.getBoundingClientRect();
        f.rect = { top: r.top + window.scrollY, left: r.left + window.scrollX, width: r.width, height: r.height };
      }
    } catch {}
  }

  if (!of) return found;

  // WHICH CONTAINER HOLDS THIS ELEMENT — the deepest one, so the answer is the tightest true
  // statement rather than the outermost box that happens to contain it.
  let node = null;
  try { node = document.querySelector(of); } catch { node = null; }
  if (!node) return [];
  const holding = found.filter((c) => {
    let host = null;
    try { host = document.querySelector(c.selector); } catch { return false; }
    return host && host !== node && host.contains(node);
  });
  if (!holding.length) return [];
  // deepest = the one contained by all the others
  holding.sort((a, b) => (b.selector.match(/>/g) || []).length - (a.selector.match(/>/g) || []).length);
  return [holding[0]];
}
