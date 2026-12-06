// LEARN FROM THE USER — the page half. Injected into the live page (interactive/attach mode), it
// installs capture-phase listeners that, on a real click or input-commit, report the acted element
// to window.__sv_onUserAct — the Node side exposes that function. The engine ignores any report
// that lands while IT is acting, so only the HUMAN's own actions become learned memory: a resolve
// the agent got wrong, corrected by the person reaching for the right thing, teaches the domain.
//
// Single-argument and idempotent like every page script. __sv_captureOff removes the listeners.
export default function captureUser() {
  if (window.__sv_capturing) return { installed: true };

  const SKIP = new Set(["script", "style", "head", "svg", "path", "meta", "link", "noscript"]);
  const INTERACTIVE = 'a,button,input,select,textarea,[role="button"],[onclick]';

  const cssPath = (el) => {
    const path = [];
    while (el && el.nodeType === 1 && el !== document.documentElement) {
      let seg = el.nodeName.toLowerCase();
      if (el.id && /^[a-zA-Z_-][\w-]*$/.test(el.id)) {
        path.unshift(`${seg}#${el.id}`);
        break;
      }
      let sib = el;
      let nth = 1;
      while ((sib = sib.previousElementSibling)) if (sib.nodeName.toLowerCase() === seg) nth++;
      path.unshift(`${seg}:nth-of-type(${nth})`);
      el = el.parentElement;
    }
    return path.join(" > ");
  };

  // The nearest ancestor that holds a GROUP of affordances is the element's container — the same
  // two-level shape the ladder learns by.
  //
  // IT NO LONGER FALLS BACK TO `body`. That fallback made every click on a lone control teach the
  // engine an element whose container is THE PAGE — one of the four paths that produced the
  // root-as-container records in the live store (Odion's rule, 2026-12-06: there is no finding an
  // element outside a container). When no ancestor groups affordances, the tightest real ancestor
  // is still a better container than the document; only an element whose parent IS the body has
  // none, and that click is not learned rather than learned wrongly.
  const containerOf = (el) => {
    let n = el.parentElement;
    let nearest = null;
    while (n && n !== document.body && n !== document.documentElement) {
      if (n.querySelectorAll(INTERACTIVE).length >= 2) return n;
      if (!nearest) nearest = n;
      n = n.parentElement;
    }
    return nearest; // null when the element hangs directly off <body>
  };

  const relative = (full, containerSel) =>
    containerSel && containerSel !== "body" && full.startsWith(containerSel + " > ")
      ? full.slice(containerSel.length + 3)
      : full;

  const report = (e) => {
    try {
      const el = (e.target && e.target.closest && e.target.closest(INTERACTIVE)) || e.target;
      if (!el || el.nodeType !== 1 || SKIP.has(el.nodeName.toLowerCase())) return;
      if (!(el.matches && el.matches(INTERACTIVE))) return; // only real affordances become memory
      const container = containerOf(el);
      if (!container) return; // no container, nothing to teach — see containerOf
      const selector = cssPath(el);
      const containerSel = container === document.body ? "body" : cssPath(container);
      const tag = el.nodeName.toLowerCase();
      const type = tag === "input" || tag === "textarea" ? "typeable" : "clickable";
      const text = (
        el.innerText ||
        el.value ||
        el.getAttribute("aria-label") ||
        el.getAttribute("placeholder") ||
        el.getAttribute("title") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 90);
      if (window.__sv_onUserAct)
        window.__sv_onUserAct({ selector, containerSel, subSelector: relative(selector, containerSel), text, type, tag });
    } catch {}
  };

  document.addEventListener("click", report, true);
  document.addEventListener("change", report, true);
  window.__sv_capturing = true;
  window.__sv_captureOff = () => {
    document.removeEventListener("click", report, true);
    document.removeEventListener("change", report, true);
    window.__sv_capturing = false;
  };
  return { installed: true };
}
