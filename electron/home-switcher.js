// THE LANDING PAGE'S OWN CONTROL BAR — which version you get, and which scheme it is in.
//
// IT IS NOT TEMPORARY ANY MORE. It began as a bake-off strip for comparing three candidates, and
// his call ended that: "original goes the fuck away, nobody wants original — it's just different
// versions, so whatever users want they can set it to and it remains. You could also set it on
// random switching, all from the bottom tab control." And then, plainly: "all you gotta do is
// switch original with random and keep the shit down here."
//
// So Original's slot became Random, the bar stayed, and the thing it writes is now a STANDING
// PREFERENCE rather than a page-local toggle.
//
// WHERE THAT PREFERENCE LIVES, AND WHY NOT HERE. localStorage is the obvious shelf and the wrong
// one: the shell has to know which file to open before a page exists to be asked, so the choice
// goes through `autobotHome.version` into `~/.autobot/home.json` and main reads it at tab
// creation. A page that loaded and then redirected itself would cost a flash of the wrong design
// and a junk history entry on every single new tab. The scheme choice below is different — it is
// page-local on purpose, because the shell's own toggle is its source of truth.
//
// THE CONTRACT EVERY VERSION STYLES AGAINST:
//   :root[data-theme="dark"]   — dark, whether chosen here or handed over by the shell
//   :root[data-theme="light"]  — light, likewise
//   neither attribute present  — no bridge and no choice: follow the OS via
//                                `@media (prefers-color-scheme: light)`
// Applied synchronously, before first paint, so there is no flash of the wrong palette.
(() => {
  const KEY = "starfleet-theme"; // "" = auto, else "light" | "dark"
  const PAGES = [
    { file: "home-a.html", label: "A", id: "a" },
    { file: "home-b.html", label: "B", id: "b" },
    { file: "home-c.html", label: "C", id: "c" },
  ];

  const here = (location.pathname.split("/").pop() || "").toLowerCase();
  const bridge = typeof window !== "undefined" && window.autobotHome && window.autobotHome.theme;
  const versions = typeof window !== "undefined" && window.autobotHome && window.autobotHome.version;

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

  // The STANDING choice — "a" | "b" | "c" | "random" — distinct from which page is on screen right
  // now, and the two differ constantly once random is on. Read synchronously for the same reason
  // the theme is: the bar must mark the right button on its first frame.
  let pref = "c";
  try { if (versions) pref = versions.current() || "c"; } catch {}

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
      // version paints, and must not be mistaken for part of any design.
      //
      // It does NOT use the `canvas` / `canvastext` system colours, and that is a defect fixed
      // rather than a preference: those resolve off the PAGE's own colour-scheme declaration, so a
      // version that never set one rendered this as a white pill on a black page. A shared control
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
      "    appearance: none; border: 0; cursor: pointer; position: relative;",
      "    padding: 6px 13px; border-radius: 999px;",
      "    font: inherit; letter-spacing: inherit; background: transparent;",
      "    color: color-mix(in srgb, var(--sf-ink) 55%, transparent);",
      "  }",
      "  #sf-switcher button:hover { color: var(--sf-ink); background: color-mix(in srgb, var(--sf-ink) 8%, transparent); }",
      // TWO MARKS, BECAUSE THERE ARE TWO FACTS. `aria-current="page"` is the version you are
      // LOOKING AT; the dot is the one that is SET. On random they are different buttons almost
      // every time, and collapsing them into one highlight would make random look broken.
      '  #sf-switcher button[aria-current="page"] { color: var(--sf-ink); background: color-mix(in srgb, var(--sf-ink) 14%, transparent); }',
      '  #sf-switcher button[data-pref="yes"]::after {',
      '    content: ""; position: absolute; left: 50%; bottom: 2px; transform: translateX(-50%);',
      "    width: 3px; height: 3px; border-radius: 50%; background: var(--sf-ink); opacity: .75;",
      "  }",
      "  #sf-switcher .sf-sep { width: 1px; align-self: stretch; margin: 2px 3px; background: color-mix(in srgb, var(--sf-ink) 16%, transparent); }",
      "  #sf-switcher .sf-tag { padding-left: 8px; padding-right: 2px; font-size: 9px; letter-spacing: .14em;",
      "    text-transform: uppercase; color: color-mix(in srgb, var(--sf-ink) 38%, transparent); }",
      "</style>",
      '<span class="sf-tag">view</span>',
    ].join("\n");

    // Writing the preference is the POINT of a press now, not a side effect of navigating — so it
    // happens even when the press does not move the page.
    const remember = (v) => {
      pref = v;
      try { if (versions) pref = versions.set(v) || v; } catch {}
    };

    // RANDOM SITS WHERE ORIGINAL SAT. Pressing it has to visibly do something, so it rolls
    // immediately rather than waiting for the next new tab to show its first effect.
    const rand = document.createElement("button");
    rand.type = "button";
    rand.textContent = "Random";
    rand.title = "a different version every time a new tab opens";
    rand.addEventListener("click", () => {
      remember("random");
      const others = PAGES.filter((p) => p.file !== here);
      const pick = (others.length ? others : PAGES)[Math.floor(Math.random() * (others.length || PAGES.length))];
      location.href = pick.file;
    });
    bar.appendChild(rand);

    const marks = [];
    for (const p of PAGES) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = p.label;
      b.title = `keep opening ${p.label}`;
      if (p.file === here) b.setAttribute("aria-current", "page");
      // A plain navigation between sibling files. This page is a document he opened; moving
      // between versions is him pressing a tab, not anything driving his window.
      b.addEventListener("click", () => {
        remember(p.id);
        if (p.file !== here) location.href = p.file;
        else paintPref();
      });
      marks.push({ el: b, id: p.id });
      bar.appendChild(b);
    }
    marks.push({ el: rand, id: "random" });

    const paintPref = () => {
      for (const m of marks) {
        if (m.id === pref) m.el.setAttribute("data-pref", "yes");
        else m.el.removeAttribute("data-pref");
      }
    };
    paintPref();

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
