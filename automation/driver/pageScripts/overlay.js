// RFC-084 slice 8 — the action-visibility overlay (the "eye"). Draws what the engine is acting
// on AS it acts: the resolved element's box, the click point, and which ladder rung resolved it.
// Everything lives under one [data-autobot-overlay] root, which the delta observer already
// excludes — the eye never reads as page change.
//
// THE BOX IS ON THE ELEMENT, NOT ON THE VIEWPORT — his correction 2026-12-05: a fixed overlay
// floats where the element WAS the moment you scroll, which reads as a lie. So the root lives
// in document space (it scrolls with the page), a light tracker re-seats it while the element
// moves and REMOVES it when the element leaves the document — a box with nothing under it just
// goes away. The box and point are click-through (the element stays usable); the BADGE is the
// one interactive piece: pressing it opens a card with what the engine knows about the pick.
export default function overlay({ op = "draw", selector, rung, label, info, container, boxes } = {}) {
  const ROOT_ID = "autobot-eye";
  const state = (window.__autobotEye = window.__autobotEye || {});

  const clear = () => {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    const old = document.getElementById(ROOT_ID);
    if (old) old.remove();
  };

  if (op === "clear") {
    clear();
    return { cleared: true };
  }

  // THE CONTAINER MAP — draw EVERY container's box at once, so the whole page's grouping is
  // visible as the engine sees it. His ask, 2026-12-06: "I want to see what the containers across
  // the page look like" — this is how the container dial is judged BY EYE on a real page (too many
  // boxes = grabbing junk; a tight set of meaningful groups = calibrated right). Same document-space
  // re-seat as `draw`, so the boxes ride the scroll and drop when their element leaves the page.
  if (op === "map") {
    clear();
    const list = Array.isArray(boxes) ? boxes : [];
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("data-autobot-overlay", "1");
    root.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483646;";
    const drawn = [];
    list.forEach((b, i) => {
      let el = null;
      try {
        el = b && b.selector ? document.querySelector(b.selector) : null;
      } catch {
        el = null;
      }
      if (!el) return;
      // repeated-sibling (listing) boxes in a cooler hue so the chrome groups read apart from cards
      const hue = b.repeatedSibling ? "#a78bfa" : "#38bdf8";
      const box = document.createElement("div");
      box.style.cssText =
        `position:absolute;border:2px dashed ${hue};border-radius:6px;pointer-events:none;background:${b.repeatedSibling ? "rgba(167,139,250,.05)" : "rgba(56,189,248,.06)"};`;
      const lab = document.createElement("div");
      lab.textContent = `${b.label || b.selector}${b.interactiveCount != null ? ` · ${b.interactiveCount}` : ""}`;
      lab.style.cssText =
        `position:absolute;background:${hue};color:#06283a;font:600 10px system-ui;padding:1px 6px;` +
        "border-radius:4px;white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;";
      root.append(box, lab);
      drawn.push({ el, box, lab });
    });
    const place = () => {
      for (const d of drawn) {
        if (!d.el.isConnected) {
          d.box.style.display = "none";
          d.lab.style.display = "none";
          continue;
        }
        const r = d.el.getBoundingClientRect();
        const x = r.left + window.scrollX;
        const y = r.top + window.scrollY;
        d.box.style.display = "";
        d.lab.style.display = "";
        d.box.style.left = `${x - 2}px`;
        d.box.style.top = `${y - 2}px`;
        d.box.style.width = `${r.width + 4}px`;
        d.box.style.height = `${r.height + 4}px`;
        d.lab.style.left = `${x}px`;
        d.lab.style.top = `${Math.max(2, y)}px`;
      }
    };
    place();
    state.timer = setInterval(place, 300);
    document.documentElement.appendChild(root);
    return { drawn: drawn.length, asked: list.length };
  }

  if (op === "draw") {
    const el = selector ? document.querySelector(selector) : null;
    if (!el) return { drawn: false, reason: `no element at ${selector}` };
    clear();

    // Document space, not viewport space — absolute children at page coordinates ride the
    // scroll for free, which is most of "attached to the element".
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("data-autobot-overlay", "1");
    root.style.cssText =
      "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483646;";

    // THE CONTAINER the element resolved WITHIN — drawn as an outer dashed box so the two-level
    // resolution is visible: the ladder picks the container first, then the element inside it.
    // His correction 2026-12-05: "I've never seen a container selected, only an element."
    let containerEl = null;
    if (container) {
      try {
        containerEl = document.querySelector(container);
      } catch {
        containerEl = null;
      }
    }
    const cbox = document.createElement("div");
    cbox.style.cssText =
      "position:absolute;border:2px dashed #38bdf8;border-radius:6px;pointer-events:none;" +
      (containerEl ? "" : "display:none;");
    const clabel = document.createElement("div");
    clabel.textContent = "container";
    clabel.style.cssText =
      "position:absolute;background:#38bdf8;color:#06283a;font:600 10px system-ui;" +
      "padding:1px 6px;border-radius:4px;white-space:nowrap;pointer-events:none;" +
      (containerEl ? "" : "display:none;");

    const box = document.createElement("div");
    box.style.cssText =
      "position:absolute;border:2px solid #22c55e;border-radius:4px;" +
      "box-shadow:0 0 0 2px rgba(34,197,94,.25);pointer-events:none;";

    const badge = document.createElement("div");
    badge.textContent = label || rung || "";
    badge.style.cssText =
      "position:absolute;background:#22c55e;color:#06220f;font:600 11px system-ui;" +
      "padding:2px 8px;border-radius:4px;white-space:nowrap;pointer-events:auto;cursor:pointer;";

    const point = document.createElement("div");
    point.style.cssText =
      "position:absolute;width:8px;height:8px;border-radius:50%;background:#22c55e;" +
      "box-shadow:0 0 6px #22c55e;pointer-events:none;";

    // The card — what the engine knows about this pick, opened from the badge, closed the
    // same way. Everything it shows arrived with the draw; nothing is fetched from the page.
    const card = document.createElement("div");
    card.style.cssText =
      "position:absolute;display:none;background:#0b1220;color:#d1e7dd;max-width:380px;" +
      "font:12px/1.5 ui-monospace,monospace;padding:10px 12px;border-radius:8px;" +
      "border:1px solid #22c55e;box-shadow:0 4px 18px rgba(0,0,0,.45);pointer-events:auto;z-index:1;";
    const rows = [];
    const add = (k, v) => {
      if (v !== undefined && v !== null && v !== "") rows.push(`<b style="color:#22c55e">${k}</b> ${String(v).replace(/</g, "&lt;")}`);
    };
    add("rung", rung);
    if (info) {
      add("element", info.name);
      add("does", info.does);
      add("container", info.container);
      add("usage", info.usage);
      add("position", info.position);
    }
    add("selector", selector);
    card.innerHTML = rows.join("<br>");
    badge.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      card.style.display = card.style.display === "none" ? "block" : "none";
    });

    const place = () => {
      // The element left the document — a box with nothing under it just goes away.
      if (!el.isConnected) {
        clear();
        return;
      }
      const r = el.getBoundingClientRect();
      const x = r.left + window.scrollX;
      const y = r.top + window.scrollY;
      box.style.left = `${x - 3}px`;
      box.style.top = `${y - 3}px`;
      box.style.width = `${r.width + 6}px`;
      box.style.height = `${r.height + 6}px`;
      // the container box, when the element resolved within one that is still on the page
      if (containerEl && containerEl.isConnected) {
        const cr = containerEl.getBoundingClientRect();
        const cx = cr.left + window.scrollX;
        const cy = cr.top + window.scrollY;
        cbox.style.display = "";
        clabel.style.display = "";
        cbox.style.left = `${cx - 5}px`;
        cbox.style.top = `${cy - 5}px`;
        cbox.style.width = `${cr.width + 10}px`;
        cbox.style.height = `${cr.height + 10}px`;
        clabel.style.left = `${cx - 5}px`;
        clabel.style.top = `${Math.max(2, cy - 5)}px`;
      } else {
        cbox.style.display = "none";
        clabel.style.display = "none";
      }
      // THE BADGE IS INTERACTIVE (press it for the card) so it must NEVER sit over the
      // element's own body — the engine clicks the element's CENTER, and a badge overlapping
      // that center steals the programmatic click (measured 2026-12-05: a top-of-page button
      // never fired because its label covered its own middle). Above when there is room in
      // the viewport, otherwise below — either way entirely outside [y, y+height].
      const above = r.top - 24 >= 2;
      const badgeY = above ? y - 24 : y + r.height + 4;
      badge.style.left = `${x - 3}px`;
      badge.style.top = `${badgeY}px`;
      point.style.left = `${x + r.width / 2 - 4}px`;
      point.style.top = `${y + r.height / 2 - 4}px`;
      card.style.left = `${x - 3}px`;
      card.style.top = `${(above ? y - 24 : y + r.height + 4) + 20}px`;
    };
    place();
    // A light re-seat keeps the box on an element that MOVES within the document (layout
    // shifts, async content above it) — scrolling alone is already free.
    state.timer = setInterval(place, 300);

    root.append(cbox, clabel, box, badge, point, card);
    document.documentElement.appendChild(root);
    const r0 = el.getBoundingClientRect();
    return { drawn: true, rung: rung || null, box: { x: r0.left, y: r0.top, w: r0.width, h: r0.height } };
  }

  throw new Error(`overlay page script: unknown op "${op}"`);
}
