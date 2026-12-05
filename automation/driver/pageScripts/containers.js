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
        return; // the container is the unit — do not re-walk its children
      }
    }

    for (const child of Array.from(parent.children)) {
      if (!SKIP.has(child.tagName.toLowerCase())) walk(child);
    }
  };

  walk(document.body);
  return found;
}
