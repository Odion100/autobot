// Content-container discovery — promoted from the legacy getContentContainers and improved:
// single-argument (portable across puppeteer/playwright evaluate), no console noise, and the
// size heuristics arrive as CALIBRATABLE options instead of buried constants — the plan's
// "dynamically calibrated per container" direction starts by making the numbers reachable.
//
// Walks the DOM top-down; a node becomes a container when it is visible, holds interactive
// elements, and is small enough to read as ONE GROUP (text under chunkSize, or few enough
// interactive elements). Children of a kept container are not re-walked — the container IS
// the unit; its items are the interactive script's job.
export default function findContainers({ chunkSize, elementLimit, maxInteractive = 250 } = {}) {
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

  const walk = (parent) => {
    const innerText = (parent.innerText || "").replace(/\s+/g, " ").trim();
    const interactive = parent.querySelectorAll(INTERACTIVE);

    if (
      isVisible(parent) &&
      interactive.length &&
      (innerText.length <= chunkSize || interactive.length <= maxInteractive)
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
      if (!SKIP.has(child.tagName.toLowerCase())) walk(child);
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

  walk(document.body);
  return found;
}
