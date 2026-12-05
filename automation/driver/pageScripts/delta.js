// DOM delta — the MutationObserver that makes "what changed" the result of a command.
// Two modes: start installs a page-wide observer collecting a compact description of every
// mutation; collect harvests and clears it. "Nothing changed" is a first-class answer — an
// empty collect after an action is a dead button or a wrong element, said plainly.
export default function delta({ mode } = {}) {
  const KEY = "__autobotDelta";

  if (mode === "start") {
    if (window[KEY] && window[KEY].observer) window[KEY].observer.disconnect();
    const state = { mutations: [], observer: null, started: Date.now() };

    const describe = (node) => {
      if (!node) return null;
      if (node.nodeType === Node.TEXT_NODE)
        return { kind: "text", text: (node.textContent || "").slice(0, 200) };
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      return {
        kind: "element",
        tag: node.tagName ? node.tagName.toLowerCase() : "",
        id: node.id || undefined,
        text: (node.innerText || "").replace(/\s+/g, " ").trim().slice(0, 200) || undefined,
      };
    };

    state.observer = new MutationObserver((muts) => {
      for (const m of muts) {
        // The observer's own injected furniture must never read as page change.
        const target = m.target && m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target?.parentElement;
        if (target && target.closest && target.closest("[data-autobot-overlay]")) continue;
        const entry = { type: m.type };
        if (m.type === "childList") {
          entry.added = Array.from(m.addedNodes).map(describe).filter(Boolean);
          entry.removed = Array.from(m.removedNodes).map(describe).filter(Boolean);
          if (!entry.added.length && !entry.removed.length) continue;
        } else if (m.type === "attributes") {
          entry.attribute = m.attributeName;
          entry.target = describe(m.target);
          entry.value = m.target.getAttribute ? m.target.getAttribute(m.attributeName) : null;
          entry.was = m.oldValue;
        } else if (m.type === "characterData") {
          entry.target = describe(m.target.parentElement);
          entry.text = (m.target.textContent || "").slice(0, 200);
          entry.was = (m.oldValue || "").slice(0, 200);
        }
        if (state.mutations.length < 500) state.mutations.push(entry);
      }
    });

    state.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      characterData: true,
      characterDataOldValue: true,
    });
    window[KEY] = state;
    return { observing: true };
  }

  if (mode === "collect") {
    const state = window[KEY];
    if (!state) return { observing: false, url: location.href, mutations: [], changed: false };
    const mutations = state.mutations.splice(0);
    return {
      observing: true,
      url: location.href,
      mutations,
      changed: mutations.length > 0,
    };
  }

  if (mode === "stop") {
    const state = window[KEY];
    if (state && state.observer) state.observer.disconnect();
    delete window[KEY];
    return { observing: false };
  }

  throw new Error(`delta page script: unknown mode "${mode}"`);
}
