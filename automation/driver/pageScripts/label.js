// Numbered element labels — the substrate the vision rung references. Draws a green box with a
// number badge on each given element that is VISIBLE IN THE VIEWPORT right now, under the same
// [data-autobot-overlay] root the delta observer already ignores, and returns which numbers were
// actually drawn (an element off-screen or hidden is not labelled, so the screenshot and the
// model only ever discuss what is on it). op:"clear" removes them.
//
// This is the old build's insertContainerLabels/setLabels, rebuilt single-argument: the engine
// has already discovered the interactive records (selector + subSelector + anchors); this only
// paints numbers on them so "element #3" means something to a model looking at the screenshot.
export default function label({ op = "draw", elements = [] } = {}) {
  const ROOT_ID = "autobot-labels";

  const clear = () => {
    const old = document.getElementById(ROOT_ID);
    if (old) old.remove();
  };

  if (op === "clear") {
    clear();
    return { cleared: true };
  }

  clear();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.setAttribute("data-autobot-overlay", "1");
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483645;";

  const drawn = [];
  let n = 0;
  for (const e of elements) {
    let el = null;
    try {
      el = e.selector ? document.querySelector(e.selector) : null;
    } catch {
      el = null;
    }
    if (!el) continue;
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    // visible AND within the viewport — the screenshot is viewport-bound, so an element below the
    // fold is somebody else's section (the vision rung scrolls and re-labels for those).
    const onScreen = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      el.offsetParent === null ||
      r.width < 1 ||
      r.height < 1 ||
      !onScreen
    )
      continue;
    n += 1;
    const box = document.createElement("div");
    box.style.cssText =
      `position:absolute;left:${Math.max(0, r.left)}px;top:${Math.max(0, r.top)}px;` +
      `width:${Math.min(r.width, vw)}px;height:${Math.min(r.height, vh)}px;` +
      "border:2px solid #16a34a;box-sizing:border-box;";
    const badge = document.createElement("div");
    badge.textContent = String(n);
    badge.style.cssText =
      `position:absolute;left:${Math.max(0, r.left)}px;top:${Math.max(0, r.top - 2)}px;` +
      "transform:translateY(-100%);background:#16a34a;color:#fff;font:700 12px system-ui;" +
      "padding:1px 5px;border-radius:3px 3px 0 0;line-height:1.3;";
    root.append(box, badge);
    drawn.push({ n, selector: e.selector, subSelector: e.subSelector, container: e.container, type: e.type, innerText: e.innerText });
  }
  document.documentElement.appendChild(root);
  return { drawn };
}
