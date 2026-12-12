// Anchors — promoted from the legacy getAnchors/filterAnchors, one script with two modes.
//
// An anchor is an attribute-built selector for a CONTAINER that still matches after the page
// re-renders — the self-healing half of the stored container+subSelector+anchors triple. derive
// builds candidate anchors from the container's own attributes and keeps only those that still
// reach the target through the subSelector; heal re-resolves a stored identifier through
// whichever of its anchors still matches a live element.
//
// ANCHOR-FROM-ANCHOR (the Stellar-mode plan, d-anchor-from-anchor): "it can be improved looking
// for anchors from an initial anchor." One node's attribute space is a correlated failure — an
// attribute-poor container makes every candidate brittle TOGETHER — so anchoring is a CHAIN
// built at both ends:
//   · derive walks UP: an ancestor's anchor plus the hop down to the container is itself a
//     container anchor (`ancestor > hop`), riding the same anchors string as every other entry.
//   · heal CLIMBS: `^ancestorAnchor` entries are the partial-recovery ladder — when every full
//     anchor is dead but an ancestor is alive, the subSelector is sought WITHIN the live
//     ancestor; a unique match re-derives the container fresh under it instead of cold against
//     the whole document. The `^` prefix keeps old records and every other reader unchanged
//     (present.js tries each entry as a selector and skips what does not parse).
//
// `op` (derive|heal) rather than `mode`, because the adapter's readDom consumes `mode` to pick
// this script — the two names must not collide in one options bag.
export default function anchors({ op, container, subSelector, anchors: stored, targetSelector } = {}) {
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);

  // Candidate anchors from ONE element's own attribute space — id, attribute pairs and triples
  // (they survive redesigns single attributes do not), the class list riding along. All carry
  // the tag. This is the original derive, extracted so the chain can aim it at any node.
  const candidatesOf = (element) => {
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
    return combined;
  };

  // The relative hop from an ancestor down to a descendant, with direct-child combinators.
  const hopPath = (el, ancestor) => {
    const path = [];
    let node = el;
    while (node && node !== ancestor && node.nodeType === Node.ELEMENT_NODE) {
      let sel = node.nodeName.toLowerCase();
      let sib = node;
      let nth = 1;
      while ((sib = sib.previousElementSibling)) if (sib.nodeName.toLowerCase() === sel) nth++;
      path.unshift(`${sel}:nth-of-type(${nth})`);
      node = node.parentNode;
    }
    return node === ancestor ? path.join(" > ") : null;
  };

  const concretePath = (el) => {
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
      while ((sib = sib.previousElementSibling)) if (sib.nodeName.toLowerCase() === sel) nth++;
      path.unshift(`${sel}:nth-of-type(${nth})`);
      node = node.parentNode;
    }
    return path.join(" > ");
  };

  if (op === "derive") {
    const element = document.querySelector(container);
    const target = targetSelector ? document.querySelector(targetSelector) : null;
    if (!element || !target) return null;

    // Keep only anchors that actually reach the target through the subSelector today —
    // an anchor that never matched is noise, not resilience.
    const reaches = (anchor) => {
      try {
        return target.matches(`${anchor} ${subSelector}`.trim());
      } catch {
        return false;
      }
    };
    const kept = candidatesOf(element).filter(reaches);

    // THE CHAIN, upward: each ancestor with an attribute space of its own contributes
    //   · full-chain anchors — `ancestorAnchor > hop` is a container anchor like any other;
    //   · a climb entry — `^ancestorAnchor`, heal's partial-recovery ladder.
    const STOP = new Set(["body", "html"]);
    let node = element.parentElement;
    let depth = 0;
    while (node && node.tagName && !STOP.has(node.tagName.toLowerCase()) && depth < 4) {
      const hop = hopPath(element, node);
      if (hop) {
        let viable = 0;
        for (const a of candidatesOf(node)) {
          if (viable >= 3) break; // enough chain per ancestor — resilience, not an inventory
          let anchorsAncestor = false;
          try {
            anchorsAncestor = node.matches(a);
          } catch {}
          if (!anchorsAncestor) continue;
          const full = `${a} > ${hop}`;
          if (reaches(full)) {
            kept.push(full);
            kept.push(`^${a}`);
            viable++;
          }
        }
      }
      node = node.parentElement;
      depth++;
    }

    return [...new Set(kept)].join(",");
  }

  if (op === "heal") {
    const entries = String(stored || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    // Full anchors first — resolve through whichever still matches a live element. First anchor
    // that reaches something wins; the healed CONCRETE selector comes back with the anchors that
    // still hold, so the caller can save the repair.
    const seen = new Set();
    const alive = [];
    let healed = null;
    for (const anchor of entries) {
      if (anchor.startsWith("^")) continue;
      try {
        const el = document.querySelector(`${anchor} ${subSelector}`.trim());
        if (el && !seen.has(el)) {
          seen.add(el);
          alive.push(anchor);
          if (!healed) healed = concretePath(el);
        }
      } catch {
        /* an anchor that no longer parses is simply dead */
      }
    }
    if (healed) {
      // the climb entries ride along untested — they are the NEXT failure's ladder
      const climbs = entries.filter((e) => e.startsWith("^"));
      return { selector: healed, anchors: [...alive, ...climbs].join(",") };
    }

    // THE CLIMB — every full anchor is dead; is an ancestor alive? A unique subSelector match
    // within a live ancestor is the recovery: the container moved inside its neighborhood. The
    // container re-derives FRESH under the live ancestor — new anchors from the new node's own
    // attributes — instead of cold against the whole document. Ambiguity is a miss: two matches
    // means the climb cannot say which, and a guess here heals to the wrong element.
    const depthOfSub = String(subSelector || "").split(">").length;
    for (const entry of entries) {
      if (!entry.startsWith("^")) continue;
      let ancestor = null;
      try {
        ancestor = document.querySelector(entry.slice(1));
      } catch {}
      if (!ancestor) continue;
      let matches = [];
      try {
        matches = ancestor.querySelectorAll(subSelector);
      } catch {}
      if (matches.length !== 1) continue;
      const el = matches[0];
      let cont = el;
      for (let i = 0; i < depthOfSub && cont.parentElement; i++) cont = cont.parentElement;
      const fresh = candidatesOf(cont).filter((a) => {
        try {
          return el.matches(`${a} ${subSelector}`.trim());
        } catch {
          return false;
        }
      });
      return {
        selector: concretePath(el),
        container: concretePath(cont),
        anchors: [...new Set([...fresh, entry])].join(","),
        climbed: true,
      };
    }
    return null;
  }

  throw new Error(`anchors page script: unknown op "${op}"`);
}
