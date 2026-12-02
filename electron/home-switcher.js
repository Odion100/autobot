// TEMPORARY — the version switcher for the Star Fleet landing-page bake-off.
//
// His ask: "have at the bottom of the page a temporary bar that I can switch tabs between the
// versions." This is that bar, written ONCE and included by all four pages, so the four do not
// drift into four slightly different bars and so removing the whole experiment later is deleting
// this file and four one-line script tags.
//
// IT CARRIES A LIGHT / DARK / AUTO CONTROL, AND AUTO MEANS THE BROWSER. His correction, and the
// reason this file reads the way it does: the control was never the problem — auto followed the OS
// when it should have followed the shell. The light/dark toggle at the top of the window is where
// that decision lives, every hosted app already obeys it, and this page was the one surface it
// never reached (`broadcastTheme` skipped every tab that was not an app, and the home preload had
// no theme surface at all). Both are fixed; auto asks the shell now.
//
// The explicit light and dark positions stay, because this is a BAKE-OFF: judging four designs in
// two schemes means pinning a scheme while flipping between versions, without disturbing the
// window's own setting. The choice is remembered so it survives the navigation between variants.
//
// THE CONTRACT EVERY VARIANT STYLES AGAINST:
//   :root[data-theme="dark"]   — dark, whether chosen here or handed over by the shell
//   :root[data-theme="light"]  — light, likewise
//   neither attribute present  — no bridge and no choice: follow the OS via
//                                `@media (prefers-color-scheme: light)`
// Applied synchronously, before first paint, so there is no flash of the wrong palette.
(() => {
  const KEY = "starfleet-theme"; // "" = auto, else "light" | "dark"
  const PAGES = [
    { file: "home.html", label: "Original" },
    { file: "home-a.html", label: "A" },
    { file: "home-b.html", label: "B" },
    { file: "home-c.html", label: "C" },
  ];

  const here = (location.pathname.split("/").pop() || "home.html").toLowerCase();
  const bridge = typeof window !== "undefined" && window.autobotHome && window.autobotHome.theme;

  let choice = "";
  try { choice = localStorage.getItem(KEY) || ""; } catch {}

  const setAttr = (dark) => {
    if (dark === null) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  };

  // AUTO ASKS THE SHELL. The read is synchronous because a page must paint in the right theme on
  // its FIRST frame — an awaited answer is a flash of the wrong palette on every open. With no
  // bridge (opened outside the shell) auto leaves the attribute off and hands the decision to the
  // OS media query, which is honest rather than guessing dark.
  const shellDark = () => {
    if (!bridge) return null;
    try { return bridge.current().dark !== false; } catch { return null; }
  };
  const resolve = () => (choice === "light" ? false : choice === "dark" ? true : shellDark());
  setAttr(resolve());

  // And keep obeying it while the page is open — but only on auto, because an explicit choice is
  // the human overriding exactly this.
  if (bridge) {
    try { bridge.onChange(() => { if (choice === "") setAttr(resolve()); }); } catch {}
  }

  const build = () => {
    const bar = document.createElement("div");
    bar.id = "sf-switcher";
    bar.innerHTML = [
      "<style>",
      "  #sf-switcher {",
      "    position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%);",
      "    display: flex; align-items: center; gap: 4px; z-index: 2147483000;",
      "    padding: 5px; border-radius: 999px;",
      '    font: 11px/1 -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif;',
      "    letter-spacing: .04em;",
      // Its own palette, deliberately NEUTRAL: the bar must stay legible over whatever scenery a
      // variant paints, and must not be mistaken for part of any design.
      //
      // It does NOT use the `canvas` / `canvastext` system colours, and that is a defect fixed
      // rather than a preference: those resolve off the PAGE's own colour-scheme declaration, so a
      // variant that never set one rendered this as a white pill on a black page. A shared control
      // cannot depend on every host remembering an unrelated property, so it carries both palettes.
      "    --sf-ink: #e8ebf2;",
      "    --sf-skin: rgba(18, 22, 30, 0.72);",
      "    background: var(--sf-skin);",
      "    border: 1px solid color-mix(in srgb, var(--sf-ink) 18%, transparent);",
      "    backdrop-filter: blur(10px) saturate(1.2);",
      "    -webkit-backdrop-filter: blur(10px) saturate(1.2);",
      "    color: var(--sf-ink);",
      "  }",
      '  :root[data-theme="light"] #sf-switcher { --sf-ink: #1d2430; --sf-skin: rgba(255,255,255,0.72); }',
      "  @media (prefers-color-scheme: light) {",
      "    :root:not([data-theme]) #sf-switcher { --sf-ink: #1d2430; --sf-skin: rgba(255,255,255,0.72); }",
      "  }",
      "  #sf-switcher button {",
      "    appearance: none; border: 0; cursor: pointer;",
      "    padding: 6px 13px; border-radius: 999px;",
      "    font: inherit; letter-spacing: inherit; background: transparent;",
      "    color: color-mix(in srgb, var(--sf-ink) 55%, transparent);",
      "  }",
      "  #sf-switcher button:hover { color: var(--sf-ink); background: color-mix(in srgb, var(--sf-ink) 8%, transparent); }",
      '  #sf-switcher button[aria-current="page"] { color: var(--sf-ink); background: color-mix(in srgb, var(--sf-ink) 14%, transparent); }',
      "  #sf-switcher .sf-sep { width: 1px; align-self: stretch; margin: 2px 3px; background: color-mix(in srgb, var(--sf-ink) 16%, transparent); }",
      "  #sf-switcher .sf-tag { padding-left: 8px; padding-right: 2px; font-size: 9px; letter-spacing: .14em;",
      "    text-transform: uppercase; color: color-mix(in srgb, var(--sf-ink) 38%, transparent); }",
      "</style>",
      '<span class="sf-tag">bake-off</span>',
    ].join("\n");

    for (const p of PAGES) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = p.label;
      if (p.file === here) b.setAttribute("aria-current", "page");
      // A plain navigation between sibling files. This page is a document he opened; moving
      // between versions is him pressing a tab, not anything driving his window.
      b.addEventListener("click", () => {
        if (p.file !== here) location.href = p.file;
      });
      bar.appendChild(b);
    }

    const sep = document.createElement("span");
    sep.className = "sf-sep";
    bar.appendChild(sep);

    // THREE-STATE, not a toggle — auto is a real position and the one the page ships in, so it has
    // to be reachable rather than lost the first time the button is pressed. The label says when
    // there is no shell to follow, so "auto" never silently means something else.
    const mode = document.createElement("button");
    mode.type = "button";
    const label = () =>
      choice === "light" ? "☀︎ light" : choice === "dark" ? "☾ dark" : bridge ? "◐ auto" : "◐ auto · no shell";
    mode.textContent = label();
    mode.title =
      "light / dark / auto — auto follows the window's own toggle; a choice here is kept as you switch versions";
    mode.addEventListener("click", () => {
      choice = choice === "" ? "light" : choice === "light" ? "dark" : "";
      try { localStorage.setItem(KEY, choice); } catch {}
      setAttr(resolve());
      mode.textContent = label();
    });
    bar.appendChild(mode);

    document.body.appendChild(bar);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
