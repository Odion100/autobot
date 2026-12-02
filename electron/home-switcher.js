// TEMPORARY — the version switcher for the Star Fleet landing-page bake-off.
//
// His ask: "have at the bottom of the page a temporary bar that I can switch tabs between the
// versions." This is that bar, written ONCE and included by all four pages, so the four do not
// drift into four slightly different bars and so removing the whole experiment later is deleting
// this file and four one-line script tags.
//
// IT APPLIES THE SHELL'S THEME, IT DOES NOT OWN ONE. The light/dark decision belongs to the toggle
// at the top of the window — the browser owns it the way it owns the mic and the filesystem, and
// every hosted app already follows it. This page was the one surface it never reached, which read
// as the landing page ignoring the control that governs everything around it. So there is no
// toggle here: the bar switches VERSIONS, and the theme comes from `autobotHome.theme`.
//
// THE CONTRACT EVERY VARIANT STYLES AGAINST is unchanged, only its source moved:
//   :root[data-theme="dark"]   — the shell says dark
//   :root[data-theme="light"]  — the shell says light
//   neither attribute present  — no bridge (opened outside the shell): follow the OS via
//                                `@media (prefers-color-scheme: light)`
// Applied synchronously, before first paint, so there is no flash of the wrong palette.
(() => {
  const PAGES = [
    { file: "home.html", label: "Original" },
    { file: "home-a.html", label: "A" },
    { file: "home-b.html", label: "B" },
    { file: "home-c.html", label: "C" },
  ];

  const here = (location.pathname.split("/").pop() || "home.html").toLowerCase();

  // APPLIED BEFORE PAINT WHERE POSSIBLE — the pages include this in <head>, so the attribute is on
  // <html> before the body renders and there is no flash of the wrong palette.
  const apply = (dark) => {
    if (dark === null) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  };

  // ASK THE SHELL, THEN KEEP LISTENING. The synchronous read is what makes the first frame right;
  // the subscription is what makes the toggle live while the page is open. With no bridge the
  // attribute is left off entirely, which hands the decision to the OS media query rather than
  // guessing dark — a page opened outside the shell should look like the machine it is on.
  const bridge = typeof window !== "undefined" && window.autobotHome && window.autobotHome.theme;
  if (bridge) {
    try { apply(bridge.current().dark !== false); } catch { apply(null); }
    try { bridge.onChange((t) => apply(t && t.dark !== false)); } catch {}
  } else {
    apply(null);
  }

  const build = () => {
    const bar = document.createElement("div");
    bar.id = "sf-switcher";
    bar.innerHTML = `
      <style>
        #sf-switcher {
          position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%);
          display: flex; align-items: center; gap: 4px; z-index: 2147483000;
          padding: 5px; border-radius: 999px;
          font: 11px/1 -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif;
          letter-spacing: .04em;
          /* Its own palette, deliberately NEUTRAL: the bar must stay legible on top of whatever
             scenery a variant paints, and must not be mistaken for part of any design. */
          background: color-mix(in srgb, canvas 72%, transparent);
          border: 1px solid color-mix(in srgb, canvastext 18%, transparent);
          backdrop-filter: blur(10px) saturate(1.2);
          -webkit-backdrop-filter: blur(10px) saturate(1.2);
          color: canvastext;
        }
        #sf-switcher button {
          appearance: none; border: 0; cursor: pointer;
          padding: 6px 13px; border-radius: 999px;
          font: inherit; letter-spacing: inherit;
          background: transparent;
          color: color-mix(in srgb, canvastext 55%, transparent);
        }
        #sf-switcher button:hover { color: canvastext; background: color-mix(in srgb, canvastext 8%, transparent); }
        #sf-switcher button[aria-current="page"] {
          color: canvastext;
          background: color-mix(in srgb, canvastext 14%, transparent);
        }
        #sf-switcher .sf-tag {
          padding-left: 8px; padding-right: 2px;
          color: color-mix(in srgb, canvastext 38%, transparent);
          text-transform: uppercase; font-size: 9px; letter-spacing: .14em;
        }
      </style>
      <span class="sf-tag">bake-off</span>
    `;

    for (const p of PAGES) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = p.label;
      if (p.file === here) b.setAttribute("aria-current", "page");
      // A plain navigation between sibling files. This page is a file:// document the human
      // opened; moving between versions is him pressing a tab, not anything driving his window.
      b.addEventListener("click", () => {
        if (p.file !== here) location.href = p.file;
      });
      bar.appendChild(b);
    }

    document.body.appendChild(bar);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
