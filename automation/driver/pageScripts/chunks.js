// The Stellar-mode plan (d-page-rag) — PAGE-TEXT EXTRACTION WITH PROVENANCE. His original
// htmlVectorSearch chunked the page: "I grab all the context, keeping where they came from, but
// extracting them out from the tags — and searched against just the words on the page." This is
// that extraction rebuilt into the current architecture: the page's words, each chunk knowing
// its ELEMENT and its CONTAINER, so a text hit is a SELECTION and not just a sentence.
//
// A chunk is an element that SAYS something on its own: its direct text nodes, plus the wordy
// attributes (placeholder, aria-label, title, alt, href — class/style excluded, his original's
// rule). Interactive elements are chunks even when textless — an icon button's words live in its
// attributes. Content elements are chunks too, which is the point: "the thing about returns"
// matches a refund PARAGRAPH, and the paragraph's container is where the link lives.
export default function extractChunks({ containers = [], maxChars = 300 } = {}) {
  const SKIP = new Set(["script", "style", "noscript", "svg", "path", "meta", "link", "head"]);

  const cssPath = (el, container) => {
    const path = [];
    while (el && el.nodeType === Node.ELEMENT_NODE && el !== container) {
      let selector = el.nodeName.toLowerCase();
      if (!container && el.id && /^[a-zA-Z_-][\w-]*$/.test(el.id)) {
        path.unshift(`${selector}#${el.id}`);
        break;
      }
      const parent = el.parentNode;
      const siblings = parent ? parent.querySelectorAll(`:scope > ${selector}`) : [];
      if (siblings.length > 1) {
        const index = Array.from(siblings).indexOf(el) + 1;
        selector += `:nth-of-type(${index})`;
      }
      path.unshift(selector);
      el = el.parentNode;
    }
    return path.join(" > ");
  };

  const elementType = (el) => {
    const tag = el.tagName.toLowerCase();
    const inputType = el.getAttribute("type") || "";
    if (
      el.hasAttribute("onclick") ||
      el.getAttribute("role") === "button" ||
      ["a", "button", "select"].includes(tag) ||
      ["submit", "reset", "image", "file", "checkbox", "radio"].includes(inputType)
    )
      return "clickable";
    if (tag === "input" || tag === "textarea") return "typeable";
    return "content";
  };

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return !(
      style.display === "none" ||
      style.visibility === "hidden" ||
      el.offsetParent === null ||
      parseFloat(r.width) < 1 ||
      parseFloat(r.height) < 1
    );
  };

  // The element's OWN words — direct text nodes only, so a wrapper div does not swallow every
  // child's text into one blob (his original's one roughness; the provenance is the fix).
  const ownText = (el) =>
    Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  const WORDY = ["placeholder", "aria-label", "title", "alt", "name", "href", "value"];
  const attrText = (el) =>
    WORDY.map((a) => el.getAttribute(a))
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  // Most specific container claims first — repeated siblings, then deeper paths — so a listing's
  // words belong to the listing, never re-emitted for the grid that holds it.
  const sorted = [...containers].sort(
    (a, b) =>
      (b.repeatedSibling === true) - (a.repeatedSibling === true) ||
      (b.selector || "").length - (a.selector || "").length
  );
  const roots = sorted.length ? sorted : [{ selector: "body", containerNumber: 0 }];

  const claimed = new Set();
  const chunks = [];
  for (const c of roots) {
    let host;
    try {
      host = document.querySelector(c.selector);
    } catch {
      continue;
    }
    if (!host) continue;
    const walk = (el) => {
      const tag = el.tagName ? el.tagName.toLowerCase() : "";
      if (SKIP.has(tag) || el.hasAttribute("data-autobot-overlay")) return;
      const type = elementType(el);
      // Attributes count for every kind — his original's rule. An icon button's words live in
      // aria-label; an image's in alt; a bare link's in its href.
      const text = `${ownText(el)} ${attrText(el)}`.replace(/\s+/g, " ").trim();
      if (text && isVisible(el)) {
        const selector = cssPath(el);
        if (!claimed.has(selector)) {
          claimed.add(selector);
          chunks.push({
            text: text.slice(0, maxChars),
            selector,
            subSelector: cssPath(el, host),
            container: c.selector,
            containerNumber: c.containerNumber || 1,
            type,
            tagName: tag,
          });
        }
      }
      // An interactive element is a LEAF chunk — its inner spans are presentation, not places.
      if (type === "content") for (const child of Array.from(el.children)) walk(child);
    };
    for (const child of Array.from(host.children)) walk(child);
  }
  return chunks;
}
