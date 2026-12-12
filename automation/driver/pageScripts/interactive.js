// Interactive-element extraction — promoted from the legacy getInteractiveElements, improved:
// single-argument, and every element comes back as the container + subSelector pair the plan's
// resolution economy rests on (the container scopes the group, the subSelector reaches the
// content inside it; anchors keep that path resilient).
// `of` narrows the answer to the one element matching that selector — identity matched in the
// page (el.matches), because a caller's "#pay" and the sweep's full path name the same element
// and only the DOM can say so.
export default function findInteractive({ containers = [], targetType, of } = {}) {
  const CLICKABLE =
    'a, [onclick], button, input[type="button"], [type="submit"], [type="reset"], [type="image"], [type="file"], [type="checkbox"], [type="radio"], select, [role="button"]';
  const TYPEABLE = "input, textarea";
  const FILTER = `${CLICKABLE}, ${TYPEABLE}`;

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

  const parseContainer = ({ selector, containerNumber, anchors }) => {
    const container = document.querySelector(selector);
    if (!container) return [];
    return Array.from(container.querySelectorAll(FILTER)).reduce((acc, el, i) => {
      if (!isVisible(el)) return acc;
      if (of) {
        try {
          if (!el.matches(of)) return acc;
        } catch {
          return acc;
        }
      }
      const type = elementType(el);
      if (targetType && type !== targetType) return acc;
      const attributes = Array.from(el.attributes)
        .filter((attr) => !["class", "style"].includes(attr.name))
        .map((attr) => attr.value)
        .join(" ");
      acc.push({
        tagName: el.tagName.toLowerCase(),
        selector: cssPath(el),
        subSelector: cssPath(el, container),
        attributes,
        innerText: (el.innerText || el.value || "").replace(/\s+/g, " ").trim(),
        type,
        container: selector,
        number: acc.length + 1,
        containerNumber,
        anchors,
      });
      return acc;
    }, []);
  };

  return containers.reduce((acc, container) => {
    acc.push(...parseContainer(container));
    return acc;
  }, []);
}
