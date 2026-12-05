// RFC-084 slice 8 — the action-visibility overlay (the "eye"). Draws what the engine is acting
// on AS it acts: the resolved element's box, the click point, and which ladder rung resolved it.
// Everything lives under one [data-autobot-overlay] root, which the delta observer already
// excludes — the eye never reads as page change.
export default function overlay({ op = "draw", selector, rung, label } = {}) {
  const ROOT_ID = "autobot-eye";

  const clear = () => {
    const old = document.getElementById(ROOT_ID);
    if (old) old.remove();
  };

  if (op === "clear") {
    clear();
    return { cleared: true };
  }

  if (op === "draw") {
    const el = selector ? document.querySelector(selector) : null;
    if (!el) return { drawn: false, reason: `no element at ${selector}` };
    clear();

    const r = el.getBoundingClientRect();
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("data-autobot-overlay", "1");
    root.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:2147483646;";

    const box = document.createElement("div");
    box.style.cssText =
      `position:absolute;left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;` +
      `height:${r.height + 6}px;border:2px solid #22c55e;border-radius:4px;` +
      "box-shadow:0 0 0 2px rgba(34,197,94,.25);transition:opacity .4s;";

    const badge = document.createElement("div");
    badge.textContent = label || rung || "";
    badge.style.cssText =
      `position:absolute;left:${r.left - 3}px;top:${Math.max(2, r.top - 24)}px;` +
      "background:#22c55e;color:#06220f;font:600 11px system-ui;padding:2px 8px;" +
      "border-radius:4px;white-space:nowrap;";

    const point = document.createElement("div");
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    point.style.cssText =
      `position:absolute;left:${cx - 4}px;top:${cy - 4}px;width:8px;height:8px;` +
      "border-radius:50%;background:#22c55e;box-shadow:0 0 6px #22c55e;";

    root.append(box, badge, point);
    document.documentElement.appendChild(root);
    return { drawn: true, rung: rung || null, box: { x: r.left, y: r.top, w: r.width, h: r.height } };
  }

  throw new Error(`overlay page script: unknown op "${op}"`);
}
