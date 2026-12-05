// Anchors — promoted from the legacy getAnchors/filterAnchors, one script with two modes.
//
// An anchor is an attribute-built selector for a CONTAINER that still matches after the page
// re-renders — the self-healing half of the stored container+subSelector+anchors triple. derive
// builds candidate anchors from the container's own attributes and keeps only those that still
// reach the target through the subSelector; heal re-resolves a stored identifier through
// whichever of its anchors still matches a live element.
// `op` (derive|heal) rather than `mode`, because the adapter's readDom consumes `mode` to pick
// this script — the two names must not collide in one options bag.
export default function anchors({ op, container, subSelector, anchors: stored, targetSelector } = {}) {
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);

  if (op === "derive") {
    const element = document.querySelector(container);
    const target = targetSelector ? document.querySelector(targetSelector) : null;
    if (!element || !target) return null;

    const tag = element.tagName.toLowerCase();
    const attributeSelectors = [];
    const combined = [];

    if (element.id) combined.push(`${tag}#${esc(element.id)}`);

    for (const attr of element.attributes) {
      if (attr.name !== "class" && attr.name !== "style")
        attributeSelectors.push(`[${attr.name}="${esc(attr.value)}"]`);
    }

    let classSelector = "";
    if (element.classList.length)
      classSelector = "." + Array.from(element.classList).map(esc).join(".");

    // Pairs and triples of attributes survive redesigns single attributes do not; the class
    // list rides along where it exists. All candidates carry the tag.
    if (classSelector)
      for (const a of attributeSelectors) combined.push(`${tag}${classSelector}${a}`);
    for (let i = 0; i < attributeSelectors.length; i++)
      for (let j = i + 1; j < attributeSelectors.length; j++) {
        combined.push(`${tag}${attributeSelectors[i]}${attributeSelectors[j]}`);
        for (let k = j + 1; k < attributeSelectors.length; k++)
          combined.push(
            `${tag}${attributeSelectors[i]}${attributeSelectors[j]}${attributeSelectors[k]}`
          );
      }
    for (const a of [...attributeSelectors, ...(classSelector ? [classSelector] : [])])
      combined.push(`${tag}${a}`);

    // Keep only anchors that actually reach the target through the subSelector today —
    // an anchor that never matched is noise, not resilience.
    return combined
      .filter((anchor) => {
        try {
          return target.matches(`${anchor} ${subSelector}`.trim());
        } catch {
          return false;
        }
      })
      .join(",");
  }

  if (op === "heal") {
    // Resolve through whichever stored anchor still matches a live element. First anchor that
    // reaches something wins; the healed CONCRETE selector comes back with the anchors that
    // still hold, so the caller can save the repair.
    const seen = new Set();
    const alive = [];
    let healed = null;
    for (const anchor of String(stored || "").split(",")) {
      if (!anchor.trim()) continue;
      try {
        const el = document.querySelector(`${anchor} ${subSelector}`.trim());
        if (el && !seen.has(el)) {
          seen.add(el);
          alive.push(anchor);
          if (!healed) {
            // Rebuild a concrete path for the healed element so the caller can act on it.
            const path = [];
            let node = el;
            while (node && node.nodeType === Node.ELEMENT_NODE) {
              let sel = node.nodeName.toLowerCase();
              if (node.id && /^[a-zA-Z_-][\w-]*$/.test(node.id)) {
                path.unshift(`${sel}#${node.id}`);
                break;
              }
              let sib = node;
              let nth = 1;
              while ((sib = sib.previousElementSibling))
                if (sib.nodeName.toLowerCase() === sel) nth++;
              path.unshift(`${sel}:nth-of-type(${nth})`);
              node = node.parentNode;
            }
            healed = path.join(" > ");
          }
        }
      } catch {
        /* an anchor that no longer parses is simply dead */
      }
    }
    return healed ? { selector: healed, anchors: alive.join(",") } : null;
  }

  throw new Error(`anchors page script: unknown op "${op}"`);
}
