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
      // ── THE SETTINGS SHEET ──
      // It lives in the same shared control as the bar, so all three landing versions get it from
      // one implementation and none of them has to know it exists. Its palette is the bar's own,
      // for the same reason: it must stay legible over whatever scenery a version paints.
      "  #sf-settings {",
      "    position: fixed; inset: 0; z-index: 2147483001; display: none;",
      "    align-items: center; justify-content: center; padding: 24px;",
      '    font: 12.5px/1.5 -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif;',
      "    background: rgba(6, 8, 12, 0.55); backdrop-filter: blur(3px);",
      "  }",
      "  #sf-settings[data-open] { display: flex; }",
      "  #sf-settings .sheet {",
      "    --sf-ink: #e8ebf2; --sf-skin: rgba(20, 24, 32, 0.96);",
      "    color: var(--sf-ink); background: var(--sf-skin);",
      "    width: min(620px, 100%); max-height: 100%; overflow: auto;",
      "    border: 1px solid color-mix(in srgb, var(--sf-ink) 16%, transparent);",
      "    border-radius: 14px; padding: 18px 20px 20px;",
      "  }",
      '  :root[data-theme="light"] #sf-settings .sheet { --sf-ink: #1d2430; --sf-skin: rgba(255,255,255,0.98); }',
      "  @media (prefers-color-scheme: light) {",
      "    :root:not([data-theme]) #sf-settings .sheet { --sf-ink: #1d2430; --sf-skin: rgba(255,255,255,0.98); }",
      "  }",
      "  #sf-settings h2 { margin: 0; font-size: 15px; letter-spacing: .01em; }",
      "  #sf-settings .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 4px; }",
      "  #sf-settings .head .x { margin-left: auto; }",
      "  #sf-settings section { padding: 14px 0 0; border-top: 1px solid color-mix(in srgb, var(--sf-ink) 12%, transparent); margin-top: 14px; }",
      "  #sf-settings h3 { margin: 0 0 2px; font-size: 9.5px; letter-spacing: .14em; text-transform: uppercase;",
      "    color: color-mix(in srgb, var(--sf-ink) 45%, transparent); font-weight: 600; }",
      "  #sf-settings p { margin: 4px 0 0; color: color-mix(in srgb, var(--sf-ink) 62%, transparent); }",
      "  #sf-settings .row { display: flex; align-items: center; gap: 8px; margin-top: 9px; flex-wrap: wrap; }",
      "  #sf-settings .row .grow { flex: 1; min-width: 120px; }",
      "  #sf-settings button {",
      "    appearance: none; cursor: pointer; font: inherit; font-size: 11.5px;",
      "    padding: 4px 11px; border-radius: 7px; color: inherit;",
      "    background: color-mix(in srgb, var(--sf-ink) 6%, transparent);",
      "    border: 1px solid color-mix(in srgb, var(--sf-ink) 18%, transparent);",
      "  }",
      "  #sf-settings button:hover { background: color-mix(in srgb, var(--sf-ink) 13%, transparent); }",
      '  #sf-settings button[aria-pressed="true"] { background: color-mix(in srgb, var(--sf-ink) 20%, transparent); font-weight: 600; }',
      "  #sf-settings button.go { background: color-mix(in srgb, #4a9eff 85%, transparent); border-color: transparent; color: #fff; }",
      "  #sf-settings button.go:hover { background: #4a9eff; }",
      "  #sf-settings button[disabled] { opacity: .5; cursor: default; }",
      "  #sf-settings .profile { display: flex; align-items: center; gap: 9px; padding: 8px 10px; margin-top: 8px;",
      "    border-radius: 9px; border: 1px solid color-mix(in srgb, var(--sf-ink) 14%, transparent); }",
      "  #sf-settings .profile b { font-weight: 600; }",
      "  #sf-settings .profile .meta { color: color-mix(in srgb, var(--sf-ink) 55%, transparent); font-size: 11.5px; }",
      "  #sf-settings .note { margin-top: 9px; font-size: 11.5px; padding: 8px 10px; border-radius: 8px;",
      "    background: color-mix(in srgb, var(--sf-ink) 7%, transparent); white-space: pre-wrap; }",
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

    // THE DOOR TO SETTINGS, where he put it: "There needs to be a settings area... this is where it
    // could live for now. On the new tab, right?" The bar is already the new tab's own control, so
    // the area opens from it rather than becoming a fourth place to look.
    const sep2 = document.createElement("span");
    sep2.className = "sf-sep";
    bar.appendChild(sep2);
    const cog = document.createElement("button");
    cog.type = "button";
    cog.textContent = "⚙ settings";
    cog.title = "settings — appearance, the new tab, apps, and this browser's profile";
    cog.addEventListener("click", () => openSettings({ remember, paintPref, modeButton: mode, label }));
    bar.appendChild(cog);

    document.body.appendChild(bar);
  };

  // ---- THE SETTINGS AREA ----------------------------------------------------------------------
  // Built once, lazily, on the first press — a sheet nobody opened should cost the new tab nothing,
  // and the new tab is the page he opens most.
  let sheetEl = null;
  function openSettings(ctx) {
    if (!sheetEl) sheetEl = buildSettings(ctx);
    sheetEl.setAttribute("data-open", "");
    refreshProfiles();
  }
  const closeSettings = () => sheetEl && sheetEl.removeAttribute("data-open");

  let refreshProfiles = () => {};

  function buildSettings(ctx) {
    const api = typeof window !== "undefined" ? window.autobotHome : null;
    const wrap = document.createElement("div");
    wrap.id = "sf-settings";
    // The backdrop closes it; a click inside must not.
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeSettings(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSettings(); });

    const sheet = document.createElement("div");
    sheet.className = "sheet";
    wrap.appendChild(sheet);

    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const button = (text, fn, cls) => {
      const b = el("button", cls, text);
      b.type = "button";
      b.addEventListener("click", fn);
      return b;
    };
    const section = (title, blurb) => {
      const sec = el("section");
      sec.appendChild(el("h3", null, title));
      if (blurb) sec.appendChild(el("p", null, blurb));
      sheet.appendChild(sec);
      return sec;
    };

    const head = el("div", "head");
    head.appendChild(el("h2", null, "Settings"));
    const x = button("done", closeSettings, "x");
    head.appendChild(x);
    sheet.appendChild(head);
    sheet.appendChild(el("p", null, "The browser's own settings. More will land here — for now this is the whole of it."));

    // ── appearance ──────────────────────────────────────────────────────────────────────────
    // Three positions, not a toggle: auto is a real state and the one the page ships in, so it has
    // to stay reachable. The bar's own button and these share one `choice`, so pressing either
    // moves both — two controls for one fact that disagreed would be worse than one control.
    {
      // THIS IS THE WHOLE BROWSER'S LIGHT/DARK NOW, not this page's. His report: "we have our own
      // toggle... but then they got the system's, and websites respond to the system's. I want
      // them to respond to ours." They do — the shell sets what Chromium reports to every page —
      // so the control that decides it belongs here rather than in a page-local preference.
      const sec = section(
        "appearance",
        "Every page follows this, including websites. “System” hands the decision back to macOS."
      );
      const row = el("div", "row");
      const opts = [["dark", "☾ dark"], ["light", "☀︎ light"], ["system", "◐ system"]];
      const marks = [];
      let current = "dark";
      let alsoSystem = false;

      const paint = () => {
        for (const m of marks) m.el.setAttribute("aria-pressed", String(m.val === current));
        sysBox.checked = alsoSystem;
        sysLabel.style.opacity = current === "system" ? ".45" : "1";
        sysBox.disabled = current === "system";
      };
      const push = async (next) => {
        current = next;
        paint();
        try { await api.appearance.set(current, alsoSystem); } catch {}
        // the page's own palette follows the shell again rather than a stored override
        try { localStorage.removeItem(KEY); } catch {}
        choice = "";
        setAttr(resolve());
        try { ctx.modeButton.textContent = ctx.label(); } catch {}
      };

      for (const [val, label] of opts) {
        const b = button(label, () => push(val));
        marks.push({ el: b, val });
        row.appendChild(b);
      }
      sec.appendChild(row);

      // ...AND macOS ITSELF, OPT-IN. "Maybe even toggle the system, optionally." It is optional
      // because flipping it changes every other app he has open, which is a thing to offer and
      // never a thing to assume. Meaningless while the choice IS the system, so it greys out.
      const sysLabel = el("label", "row");
      sysLabel.style.cursor = "pointer";
      const sysBox = el("input");
      sysBox.type = "checkbox";
      sysBox.addEventListener("change", async () => {
        alsoSystem = sysBox.checked;
        try { await api.appearance.set(current, alsoSystem); } catch {}
      });
      sysLabel.append(sysBox, el("span", null, "Also switch macOS when I change this"));
      sec.appendChild(sysLabel);

      // Read what the shell is actually in, rather than assuming this page knows.
      (async () => {
        try {
          const a = await api.appearance.get();
          if (a && a.choice) { current = a.choice; alsoSystem = !!a.alsoSwitchSystem; }
        } catch {}
        paint();
      })();
    }

    // ── the new tab ─────────────────────────────────────────────────────────────────────────
    {
      const sec = section("new tab", "Which landing page opens. Random rolls again on every new tab.");
      const row = el("div", "row");
      const marks = [];
      const opts = [...PAGES.map((p) => [p.id, p.label]), ["random", "Random"]];
      for (const [val, label] of opts) {
        const b = button(label, () => {
          ctx.remember(val);
          for (const m of marks) m.el.setAttribute("aria-pressed", String(m.val === pref));
          ctx.paintPref();
        });
        b.setAttribute("aria-pressed", String(val === pref));
        marks.push({ el: b, val });
        row.appendChild(b);
      }
      sec.appendChild(row);
    }

    // ── apps ────────────────────────────────────────────────────────────────────────────────
    {
      const sec = section("apps", "Status, CPU and memory, and each app's whole lifecycle.");
      const row = el("div", "row");
      row.appendChild(button("Manage apps →", () => { closeSettings(); try { api.openManage(); } catch {} }));
      row.appendChild(button("Account & projects →", () => { closeSettings(); try { api.openSetup(); } catch {} }));
      sec.appendChild(row);
    }

    // ── this browser's profile ──────────────────────────────────────────────────────────────
    // His ask, and the reason the import is a BUTTON rather than something that happens on open:
    // taking the cookies needs the Keychain key, and asking for that raises an OS permission panel.
    // A panel he pressed for is a feature; one that appears while he is working in another app is
    // an interruption.
    {
      const sec = section(
        "this browser's profile",
        "Chrome keeps your logins in its own cookie store. Adopting a profile copies those cookies into this browser, so the pages you are already signed into stay signed in here."
      );
      const list = el("div");
      const note = el("div", "note");
      note.style.display = "none";
      sec.append(list, note);

      const say = (text) => { note.textContent = text; note.style.display = text ? "block" : "none"; };

      refreshProfiles = async () => {
        if (!api || !api.browserProfile) { list.replaceChildren(el("p", null, "No shell bridge here, so there is nothing to read.")); return; }
        list.replaceChildren(el("p", null, "looking…"));
        let d;
        try { d = await api.browserProfile.detect(); } catch (e) { d = { ok: false, why: String(e.message || e) }; }
        list.replaceChildren();
        if (!d || !d.ok) { list.appendChild(el("p", null, (d && d.why) || "could not look")); return; }
        if (!d.browsers.length) { list.appendChild(el("p", null, "No Chrome or Chromium profile found on this machine.")); return; }
        for (const b of d.browsers) {
          for (const p of b.profiles) {
            const row = el("div", "profile");
            const who = el("div", "grow");
            const name = el("div");
            name.append(el("b", null, `${b.label} — ${p.name}`));
            if (p.lastUsed) name.append(" ", el("span", "meta", "· last used"));
            who.appendChild(name);
            who.appendChild(
              el("div", "meta", [
                p.account || "no account signed in",
                `${p.bookmarks} bookmark${p.bookmarks === 1 ? "" : "s"}`,
                p.hasCookies ? `${Math.max(1, Math.round(p.cookieBytes / 1024))} KB of cookies` : "no cookie store",
                p.extensions ? `${p.extensions} extension${p.extensions === 1 ? "" : "s"}` : null,
              ].filter(Boolean).join(" · ")
            ));
            row.appendChild(who);
            const go = button("Use this profile", async () => {
              go.disabled = true;
              go.textContent = "asking…";
              // THE ONE READ THAT RAISES THE OS PANEL, and it happens here because he pressed here.
              say(`macOS will ask whether this browser may read ${b.label}'s saved key. It is asking for the key your cookies are encrypted with — press Allow, or Deny to stop.`);
              let r;
              try { r = await api.browserProfile.adopt({ browserId: b.id, profileDir: p.dir }); }
              catch (e) { r = { ok: false, why: String(e.message || e) }; }
              go.disabled = false;
              go.textContent = "Use this profile";
              if (!r || !r.ok) { say(r && r.denied ? `Not adopted — ${r.why}. Nothing was changed.` : `Not adopted — ${(r && r.why) || "unknown"}`); return; }
              const c = r.cookies;
              say(
                `Adopted ${r.browser} · ${r.profileDir}.\n` +
                `${c.set} cookies are now in this browser` +
                (c.expired ? `, ${c.expired} were already expired` : "") +
                (c.undecryptable ? `, ${c.undecryptable} could not be decrypted` : "") +
                (c.failed ? `, ${c.failed} were refused` : "") +
                `.\n${typeof r.bookmarks === "number" ? `${r.bookmarks} bookmarks saved.` : ""}\n` +
                `Open a site you are signed into in Chrome — it should already know you.`
              );
            }, "go");
            if (!b.keyPresent) {
              go.disabled = true;
              go.title = `${b.label}'s saved key is not in the Keychain, so its cookies cannot be decrypted`;
            }
            row.appendChild(go);
            list.appendChild(row);
          }
        }
      };
    }

    document.body.appendChild(wrap);
    return wrap;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
