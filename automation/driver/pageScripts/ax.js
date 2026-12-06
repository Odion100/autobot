// a11y snapshot — the structural rung's observation, computed IN the page so it is identical
// under every adapter. Returns a flat list of nodes with stable refs, ARIA role/name, and a
// concrete selector, so structure (role + name + nesting) resolves an element with no vision
// call and the ladder can act on what it found.
export default function axTree({ maxNodes = 1500 } = {}) {
  const ROLE_BY_TAG = {
    a: "link",
    button: "button",
    select: "combobox",
    textarea: "textbox",
    img: "img",
    nav: "navigation",
    main: "main",
    header: "banner",
    footer: "contentinfo",
    form: "form",
    table: "table",
    ul: "list",
    ol: "list",
    li: "listitem",
    h1: "heading",
    h2: "heading",
    h3: "heading",
    h4: "heading",
    h5: "heading",
    h6: "heading",
  };
  const INPUT_ROLE = {
    button: "button",
    submit: "button",
    reset: "button",
    checkbox: "checkbox",
    radio: "radio",
    range: "slider",
    search: "searchbox",
  };

  const roleOf = (el) => {
    const explicit = el.getAttribute("role");
    if (explicit) return explicit;
    const tag = el.tagName.toLowerCase();
    if (tag === "input") return INPUT_ROLE[el.getAttribute("type") || "text"] || "textbox";
    return ROLE_BY_TAG[tag] || null;
  };

  const nameOf = (el) => {
    const aria = el.getAttribute("aria-label");
    if (aria) return aria;
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const ref = document.getElementById(labelledBy.split(/\s+/)[0]);
      if (ref) return (ref.innerText || "").replace(/\s+/g, " ").trim();
    }
    if (el.tagName.toLowerCase() === "img") return el.getAttribute("alt") || "";
    if (["input", "textarea", "select"].includes(el.tagName.toLowerCase())) {
      if (el.id) {
        const label = document.querySelector(`label[for="${el.id}"]`);
        if (label) return (label.innerText || "").replace(/\s+/g, " ").trim();
      }
      // THE IMPLICIT LABEL — `<label>Email<input></label>`, standard HTML and not covered by the
      // `for=` lookup above. Without it a labelled field is NAMELESS, and a nameless field cannot
      // be told from the one beside it: measured 2026-12-06 on a login fixture, both inputs
      // embedded as the identical string "textbox: " and scored identically (0.448), so the rung
      // could not separate them at any threshold and every login deferred to vision.
      const wrapping = el.closest("label");
      if (wrapping) {
        const text = (wrapping.innerText || "").replace(/\s+/g, " ").trim();
        if (text) return text;
      }
      const attr = el.getAttribute("placeholder") || el.getAttribute("name") || el.getAttribute("id") || "";
      // A name/id is machine text ("user_password"), so make it read like a name — it is being
      // embedded against a person's words.
      const humanised = attr.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
      // ...and the TYPE is itself a name when nothing else is: a password field says what it is.
      const type = el.getAttribute("type");
      return humanised || (type && type !== "text" ? type : "") || el.value || "";
    }
    return (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 120);
  };

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return !(
      style.display === "none" ||
      style.visibility === "hidden" ||
      parseFloat(r.width) < 1 ||
      parseFloat(r.height) < 1
    );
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

  const nodes = [];
  let ref = 0;
  const walk = (el, depth) => {
    if (nodes.length >= maxNodes) return;
    if (el.nodeType !== Node.ELEMENT_NODE) return;
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "svg", "path", "meta", "link", "head"].includes(tag))
      return;
    const role = roleOf(el);
    if (role && isVisible(el)) {
      ref++;
      nodes.push({
        ref: `ax${ref}`,
        role,
        name: nameOf(el),
        tag,
        depth,
        selector: cssPath(el),
      });
    }
    for (const child of Array.from(el.children)) walk(child, depth + 1);
  };

  walk(document.body, 0);
  return { url: location.href, nodes };
}
