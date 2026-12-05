import React, { useEffect, useRef, useState } from "react";
import sendIcon from "./assets/send.png";
import { marked } from "marked";

// Chat markdown, SystemView-style: escape raw HTML, then let marked draw the rest.
function MdHtml({ text }) {
  const html = React.useMemo(() => {
    const esc = String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return marked.parse(esc, { breaks: true, async: false });
  }, [text]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

// ```bars fences render as REAL bars — the meter language, not console art (his
// call: "you're in the HTML browser"). One row per line: label|percent|note.
// Same weather as everything else: green, amber past 75, red past 90.
function Bars({ src }) {
  const rows = src.trim().split("\n").map((l) => {
    const [label, pct, note] = l.split("|").map((s) => s?.trim());
    return { label, pct: Math.max(0, Math.min(100, parseFloat(pct))), note };
  }).filter((r) => r.label && !isNaN(r.pct));
  if (!rows.length) return null;
  return (
    <div className="chat-bars">
      {rows.map((r, i) => (
        <div key={i} className="chat-bar-row">
          <span className="chat-bar-label" title={r.label}>{r.label}</span>
          <span className="chat-bar-track">
            <span
              className={`chat-bar-fill${r.pct > 90 ? " due" : r.pct > 75 ? " warn" : ""}`}
              style={{ width: `${r.pct}%` }}
            />
          </span>
          <span className="chat-bar-pct">{Math.round(r.pct)}%</span>
          {r.note && <span className="chat-bar-note">{r.note}</span>}
        </div>
      ))}
    </div>
  );
}

function Md({ text }) {
  const parts = React.useMemo(() => String(text).split(/```bars\n([\s\S]*?)```/g), [text]);
  return (
    <div className="chat-md">
      {parts.map((p, i) => (i % 2 ? <Bars key={i} src={p} /> : p.trim() ? <MdHtml key={i} text={p} /> : null))}
    </div>
  );
}

// The shell chrome. Left corner = the app you're IN (logo + name, click to open the
// switcher). Arrows, then the address as subtle text. Brand rides the far right.
// Web content renders in native views the main process positions beside the chrome.
// FIND IN PAGE — the bar is the chrome's, the matches are the active tab's. Opened by ⌘F from
// anywhere (main sends find-open whichever surface had focus), closed by Escape the same way.
// Find-as-you-type, Enter walks forward, ⇧Enter back, and the count is the tab's own answer via
// found-in-page. Switching tabs closes it: a query aimed at one page has no meaning on the next.
function FindBar({ activeId }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hit, setHit] = useState(null); // {matches, active}
  const inputRef = useRef(null);
  const close = React.useCallback(() => {
    setOpen(false); setQ(""); setHit(null);
    window.autobot.tabs("findStop", { keep: false });
  }, []);
  useEffect(() => {
    const offOpen = window.autobot.find.onOpen(() => {
      setOpen(true);
      // two beats: at mount, and after main's delayed focus-claim has landed
      for (const ms of [0, 120]) setTimeout(() => { window.focus(); inputRef.current?.focus(); inputRef.current?.select(); }, ms);
    });
    const offClose = window.autobot.find.onClose(() => close());
    const offResult = window.autobot.find.onResult((r) => setHit(r));
    return () => { offOpen(); offClose(); offResult(); };
  }, [close]);
  // the query belongs to the page it was typed over
  useEffect(() => { if (open) close(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [activeId]);
  // find as you type, lightly debounced so a fast typist is one search, not eight
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      if (q) window.autobot.tabs("find", { text: q });
      else { setHit(null); window.autobot.tabs("findStop", { keep: false }); }
    }, 120);
    return () => clearTimeout(t);
  }, [q, open]);
  if (!open) return null;
  const step = (forward) => q && window.autobot.tabs("find", { text: q, forward, findNext: true });
  // A click is not enough: with WebContentsViews present, keyboard focus stays on the page view
  // until the window's own webContents claims it — so pressing into the bar asks main to hand the
  // chrome focus, then the input takes it.
  const claimFocus = () => {
    window.autobot.tabs("focusChrome", {});
    for (const ms of [0, 120]) setTimeout(() => { window.focus(); inputRef.current?.focus(); }, ms);
  };
  return (
    <div className="findbar" onPointerDown={claimFocus}>
      <input
        ref={inputRef}
        value={q}
        placeholder="find in page"
        onFocus={() => window.autobot.tabs("chromeEditing", { on: true })}
        onBlur={() => window.autobot.tabs("chromeEditing", { on: false })}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); step(!e.shiftKey); }
          if (e.key === "Escape") { e.preventDefault(); close(); }
        }}
      />
      <span className="findbar-count">{q ? (hit ? `${hit.active}/${hit.matches}` : "…") : ""}</span>
      <button type="button" onClick={() => step(false)} title="previous (⇧↵)">‹</button>
      <button type="button" onClick={() => step(true)} title="next (↵)">›</button>
      <button type="button" className="findbar-x" onClick={close} title="close (esc)">✕</button>
    </div>
  );
}

// THE PICTURE ON A TAB CHIP, from whatever is actually available: the page's own favicon (which
// main now serves from the icon cache, so it survives a restart and an asleep tab), then the app's
// declared face, then a dot. A failing src steps to the next one instead of drawing an empty box.
function ChipFace({ tab, app }) {
  const sources = [tab?.favicon, app?.iconData, app?.icon].filter(Boolean);
  const [i, setI] = React.useState(0);
  React.useEffect(() => { setI(0); }, [sources.join("|")]);
  if (i >= sources.length) return <span className={tab?.kind === "app" ? "app-dot mini" : "web-dot"} />;
  return <img className="tab-favicon" src={sources[i]} onError={() => setI(i + 1)} alt="" />;
}

// A STACK WITH A +, so it reads as "another set" among the other icons rather than as a bare plus
// that could mean anything in a row which also makes tabs.
const SetIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <rect x="1.2" y="3.2" width="8.6" height="7.6" rx="1.4" />
    <path d="M4 1.6h6.2a1.4 1.4 0 0 1 1.4 1.4v6" opacity=".55" />
    <path d="M12.6 10.4v4M10.6 12.4h4" strokeLinecap="round" />
  </svg>
);

// AN APP'S FACE, FROM WHATEVER IS ACTUALLY AVAILABLE. Kept bytes, then the live url, then the
// dot — and a src that FAILS falls through to the next thing rather than leaving the empty box
// that a bare <img> leaves behind. ("Some images on the side panel don't load properly.")
function AppFace({ app, className = "card-logo" }) {
  const sources = [app?.iconData, app?.icon, app?.favicon].filter(Boolean);
  const [i, setI] = React.useState(0);
  React.useEffect(() => { setI(0); }, [sources.join("|")]);
  if (i >= sources.length) return <span className="app-dot" />;
  return <img className={className} src={sources[i]} onError={() => setI(i + 1)} alt="" />;
}

export default function App() {
  const [state, setState] = useState({ tabs: [], apps: [], activeId: null, agentsOpen: false });
  // ONE DRAFT PER AREA, keyed by pane. A single draft was fine while there was one address box;
  // with a box above each area it would mean typing in the right-hand one and watching the
  // left-hand one change, which is the same bug as the split that promoted tabs between slots.
  const [urlDraft, setUrlDraft] = useState({});
  const [dockOpen, setDockOpen] = useState(false);
  const [agentCount, setAgentCount] = useState(0);

  useEffect(() => {
    const off = window.autobot.onState(setState);
    window.autobot.tabs("state").then(setState);
    return off;
  }, []);

  // theme — SystemView's convention: sv-dark stamped on the root, one override block.
  // THE SHELL OWNS THE DECISION NOW, not this component: it is what Chromium reports to every page
  // ("websites respond to the system's light and dark mode, but I want them to respond to ours"),
  // and it has three positions rather than two because "follow the system" is a real choice. So
  // the chrome READS it from state and stops keeping a localStorage copy that could disagree with
  // the settings area.
  const dark = state.theme ? state.theme.dark !== false : true;
  const themeChoice = (state.theme && state.theme.choice) || "dark";
  // SPLIT VIEW. Dragging a chip hides every native view (main's dragMode) so the window is pure
  // chrome — the only way drop zones over the content area can hear the pointer, because a
  // WebContentsView takes OS input inside its bounds. Zones: right half / bottom half.
  const [dragTab, setDragTab] = useState(null);   // tab id being dragged
  const [dropAt, setDropAt] = useState(null);     // {kind:"split",side} | {kind:"pane",pane,at} | null
  const dragArm = useRef(null);                   // {id, x, y} armed on pointerdown
  // WHAT HE SEES INSTEAD OF A HOLE. Every native view has to hide for the chrome to hear the
  // pointer at all, so main photographs them first and we paint the pictures where they were:
  // "while you drag it, you can't see the page" — now he does.
  const [shots, setShots] = useState([]);
  const [renaming, setRenaming] = useState(null); // which set chip is being renamed

  const beginChipDrag = (id, e) => { dragArm.current = { id, x: e.clientX, y: e.clientY }; };

  // WHERE A DROP WOULD LAND. With no split, the old right/bottom zones. With one, the two areas
  // are real targets — dropping on an area's RAIL puts the tab in that rail at that position,
  // which is the "drag from tab to tab" half.
  const dropTargetAt = (x, y) => {
    const r = state.rects;
    const inside = (q) => q && x >= q.x && x <= q.x + q.width && y >= q.y && y <= q.y + q.height;
    // A SET CHIP WINS OVER EVERYTHING — it sits in the top row, above both areas, and dropping a
    // tab on it is how a page leaves the workspace he is working in without being closed.
    const over = document.elementFromPoint(x, y);
    const chip = over && over.closest ? over.closest("[data-setid]") : null;
    if (chip) return { kind: "set", set: Number(chip.dataset.setid) };
    if (state.split && r) {
      // a rail hit carries a POSITION — the chip under the pointer is where it goes
      const el = document.elementFromPoint(x, y);
      const chip = el && el.closest ? el.closest("[data-railindex]") : null;
      if (chip) return { kind: "pane", pane: Number(chip.dataset.railpane), at: Number(chip.dataset.railindex) };
      const rail = el && el.closest ? el.closest("[data-railpane]") : null;
      if (rail) return { kind: "pane", pane: Number(rail.dataset.railpane), at: null };
      if (inside(r.b)) return { kind: "pane", pane: 1, at: null };
      if (inside(r.a)) return { kind: "pane", pane: 0, at: null };
      return null;
    }
    const w = window.innerWidth, h = window.innerHeight;
    // bottom third wins when the pointer is low; otherwise the right half
    const side = y > h * 0.66 ? "bottom" : x > w * 0.5 ? "right" : null;
    return side ? { kind: "split", side } : null;
  };

  useEffect(() => {
    const move = (e) => {
      const arm = dragArm.current;
      if (arm && dragTab === null && Math.hypot(e.clientX - arm.x, e.clientY - arm.y) > 10) {
        setDragTab(arm.id);
        // The pictures come back WITH the acknowledgement, because they are taken before the
        // views are hidden — asking for them afterwards photographs nothing.
        window.autobot.tabs("dragMode", { on: true }).then((r) => setShots((r && r.shots) || []));
      }
      if (dragTab !== null || (arm && Math.hypot(e.clientX - arm.x, e.clientY - arm.y) > 10))
        setDropAt(dropTargetAt(e.clientX, e.clientY));
    };
    const up = () => {
      if (dragTab !== null && dropAt) {
        if (dropAt.kind === "split") window.autobot.tabs("split", { id: dragTab, side: dropAt.side });
        else if (dropAt.kind === "set") window.autobot.tabs("moveTabToSet", { id: dragTab, set: dropAt.set });
        else window.autobot.tabs("moveToPane", { id: dragTab, pane: dropAt.pane, at: dropAt.at });
      }
      if (dragTab !== null) { window.autobot.tabs("dragMode", { on: false }); setShots([]); }
      dragArm.current = null;
      setDragTab(null); setDropAt(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [dragTab, dropAt, state.split, state.rects]);

  // The divider lives in the 6px gutter the panes leave uncovered. Dragging it also hides the
  // views (same reason), shows a ghost preview, and applies the ratio on release.
  const [divDrag, setDivDrag] = useState(null); // live ratio while dragging
  const startDivider = (e) => {
    e.preventDefault();
    // "ANY TIME YOU TRY TO ADJUST IT" — resizing blanks the views for the same reason a chip drag
    // does, so it gets the same pictures. The ghost then resizes over real pages rather than over
    // a hole, which is the whole difference between smooth and clunky here.
    window.autobot.tabs("dragMode", { on: true }).then((r) => setShots((r && r.shots) || []));
    const sp = state.split;
    const move = (ev) => {
      const dockW = dockOpen ? 188 : 0;
      const rightInset = state.agentsOpen ? (state.agentsWidth || 380) : 0;
      const ratio = sp.side === "right"
        ? (ev.clientX - dockW) / (window.innerWidth - dockW - rightInset)
        : (ev.clientY - 44) / (window.innerHeight - 44);
      setDivDrag(Math.min(0.85, Math.max(0.15, ratio)));
    };
    const up = (ev) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const dockW = dockOpen ? 188 : 0;
      const rightInset = state.agentsOpen ? (state.agentsWidth || 380) : 0;
      const ratio = sp.side === "right"
        ? (ev.clientX - dockW) / (window.innerWidth - dockW - rightInset)
        : (ev.clientY - 44) / (window.innerHeight - 44);
      window.autobot.tabs("splitRatio", { ratio });
      window.autobot.tabs("dragMode", { on: false });
      setShots([]);
      setDivDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // Only paints. Telling the shell is what the BUTTON does — doing it here too meant every
  // broadcast echoed a theme write back at main, which is a loop waiting for a slow disk.
  useEffect(() => {
    document.documentElement.classList.toggle("sv-dark", dark);
  }, [dark]);

  // THE BUTTON CYCLES ALL THREE, because a two-state control cannot reach "system" and a position
  // you can leave but never return to is a trap. The settings area shows the same three with their
  // names on; this is the quick one.
  const cycleTheme = () => {
    const next = themeChoice === "dark" ? "light" : themeChoice === "light" ? "system" : "dark";
    window.autobot.tabs("theme", { choice: next });
  };

  // the strip light: how many agents are alive, whether or not the panel is open
  useEffect(() => {
    const poll = () => window.autobot.agents.list().then((l) => setAgentCount(l.length)).catch(() => {});
    poll();
    const t = setInterval(poll, 5000);
    return () => clearInterval(t);
  }, []);

  const toggleDock = (open = !dockOpen) => {
    setDockOpen(open);
    window.autobot.tabs("dock", { open });
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "b") { e.preventDefault(); toggleDock(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const active = state.tabs.find((t) => t.id === state.activeId);
  const webs = state.tabs.filter((t) => t.kind !== "app");

  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const isHome = (url) => url?.startsWith("file:") && url?.endsWith("home.html");
  const cornerName = !active ? "autobot" : active.kind === "app" ? active.title : isHome(active.url) ? "autobot" : host(active.url) || active.title;

  // WHAT EACH AREA IS SHOWING. Pane 1 only means anything while the split is live; asking for it
  // otherwise answers undefined rather than borrowing pane 0's tab.
  const tabInPane = (pane) => state.tabs.find((t) => t.id === (pane === 1 ? state.activeIdB : state.activeId));

  const setDraft = (pane, v) => setUrlDraft((d) => ({ ...d, [pane]: v }));
  const clearDraft = (pane) => setUrlDraft((d) => {
    if (pane == null) return {};
    const n = { ...d }; delete n[pane]; return n;
  });

  // The box posts WHAT HE TYPED and main decides what it means — `electron/address.cjs`, tested,
  // and shared by both boxes rather than copied into each. It used to be guessed at here, where
  // `localhost:3000` has no dot and was therefore searched for on Google.
  const go = (pane) => (e) => {
    e.preventDefault();
    const t = tabInPane(pane);
    const text = urlDraft[pane];
    if (text == null || !t) return;
    window.autobot.tabs("navigate", { id: t.id, text });
    clearDraft(pane);
    e.target.querySelector("input")?.blur();
  };

  const pick = (fn) => { fn(); clearDraft(); toggleDock(false); };

  // + ADD APP IS POINTING, never installing (voice-engines plan §2.6) — whatever the app is, it
  // was installed and licensed in its own world; this form points the browser at it. Point at an
  // address and the form OFFERS what it found there — the page's own title, its favicon, a
  // conventional /health — typed over freely. A local app that needs launching takes a start
  // command, and opening it is what runs it (apps are available, not running). Errors come BACK
  // and get shown; cancel is a no-op.
  const [addDraft, setAddDraft] = useState(null);
  const probeApp = async (url) => {
    if (!/^https?:\/\//i.test(url)) return;
    setAddDraft((d) => d && { ...d, probing: true });
    const r = await window.autobot.tabs("probeApp", { url });
    setAddDraft((d) => {
      if (!d) return d;
      const next = { ...d, probing: false };
      if (r && !r.error) {
        if (r.title && !d.title) next.title = r.title;
        if (r.icon) next.icon = r.icon;
        if (r.health) next.health = r.health;
      }
      return next;
    });
  };
  const submitApp = async () => {
    const d = addDraft;
    if (!d || !d.title.trim() || !/^https?:\/\//i.test(d.url)) return;
    const start = String(d.start || "").trim();
    const r = await window.autobot.tabs("addApp", {
      title: d.title.trim(),
      url: d.url.trim(),
      icon: d.icon || undefined,
      health: d.health || undefined,
      // a start command is whitespace-split — the same shape the built-ins carry
      start: start ? start.split(/\s+/) : undefined,
      autostart: !!d.autostart,
    });
    if (r?.error) alert(r.error);
    else {
      setAddDraft(null);
      toggleDock(true);
    }
  };
  const addApp = () => setAddDraft({ url: "http://localhost:", title: "", icon: "", health: "", start: "", autostart: false, probing: false });

  // THE MODAL LIVES IN THE DOM; APP PAGES ARE NATIVE VIEWS LAYERED ABOVE IT. So the veil covered
  // the dock and the title bar — the DOM — and stopped at the app's page, which floats on top of
  // the whole DOM regardless of z-index (his report: "it covers the side and the top but not the
  // page the app is on"). Same cure as a tab drag: blank every native view while the modal is open,
  // so the chrome and the form on it are all there is. layout() restores the views on close.
  // THE APPS PAGE IS NO LONGER HERE. It was DOM over blanked native views — the only way a full
  // chrome surface can cover an app's page, since a WebContentsView floats above the whole chrome
  // whatever its z-index. That made managing apps modal to the entire browser, and his words ended
  // it: "it pops up as some sort of overlay — why isn't it its own page?" It is electron/manage.html
  // in a tab now, so the metrics poll, the lifecycle buttons and the blanking all left with it.

  const addOpen = !!addDraft;
  // THE ADD FORM STILL BLANKS THE NATIVE VIEWS, for the reason above: it is DOM, and an app's page
  // would otherwise cover the form he is typing in ("it covers the side and the top but not the
  // page the app is on"). Keyed on the boolean so it fires on open/close, not per keystroke.
  useEffect(() => { window.autobot.tabs("dragMode", { on: addOpen }); }, [addOpen]);

  // IS THERE A BROWSER PROFILE TO ADOPT? His ask: "in the apps area on the side panel can we have
  // the system check to see if there's a chrome profile and we can mimic the chrome profile so I
  // don't have to keep switching back from chrome."
  //
  // THE LOOK IS SILENT AND THE TAKE IS NOT, which is why they are two different things. `detect`
  // reads Chrome's own files and asks the Keychain only whether the key EXISTS, so it can run on
  // mount with no permission panel. `adopt` unlocks the cookie key, and macOS raises a panel for
  // that — so it only ever happens under a press.
  const [profile, setProfile] = useState(null);
  const [adopting, setAdopting] = useState(null);
  const lookForProfile = () => window.autobot.profile.detect().then(setProfile).catch(() => {});
  useEffect(() => { lookForProfile(); }, []);
  const adoptProfile = async (browserId, profileDir) => {
    setAdopting("asking…");
    const r = await window.autobot.profile.adopt({ browserId, profileDir }).catch((e) => ({ ok: false, why: String(e) }));
    setAdopting(r && r.ok ? null : (r && r.why) || "could not adopt");
    if (r && r.ok) { setAdopting(null); lookForProfile(); }
  };

  // THE APP LIFECYCLE MENU — right-click an app in the dock to start/stop/restart/reconfigure/remove
  // it, and to turn its auto-open off (his ask: an app you can only add was half a feature). Holds
  // the clicked app's live flags so the menu offers only what applies: no "remove" on a built-in,
  // no "stop" label when it is not running.
  const [appMenu, setAppMenu] = useState(null); // { app, x, y }
  useEffect(() => {
    if (!appMenu) return undefined;
    const close = () => setAppMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("resize", close); };
  }, [appMenu]);
  const reconfigure = async (id) => {
    const r = await window.autobot.tabs("appConfig", { id });
    if (r && !r.error) setAddDraft({ ...r, probing: false }); // the add form IS the editor (upsert by id)
  };

  // THE APPS PAGE ASKS FOR THIS FORM rather than growing a second copy of it. It is a page in a
  // tab now and this form is part of the chrome, so "+ add an app" and "Reconfigure" over there
  // arrive here — and the editor stays the one editor, which is what stops the two drifting.
  useEffect(() => window.autobot.onAppForm(({ id }) => (id ? reconfigure(id) : addApp())), []);

  // THE DIVIDER SITS IN THE GUTTER THE TWO AREAS LEAVE, taken from the rects main ships rather
  // than re-derived here from dock widths and panel insets. That second copy of the arithmetic is
  // exactly what drifts: open the dock, or the agents panel, and a divider computed independently
  // stops lining up with the gap it is supposed to be in.
  const dividerStyle = (() => {
    const sp = state.split, r = state.rects;
    if (!sp || !r || !r.a || !r.b) return null;
    const g = r.gutter || 6;
    if (sp.side === "right") {
      // while dragging, the ghost ratio moves the divider live
      const x = divDrag == null ? r.a.x + r.a.width : Math.round(r.a.x + (r.a.width + g + r.b.width - g) * divDrag);
      return { left: x, top: r.a.y, width: g, height: r.a.height, cursor: "col-resize" };
    }
    const y = divDrag == null ? r.a.y + r.a.height : Math.round(r.a.y + (r.a.height + g + r.b.height - g) * divDrag);
    return { left: r.a.x, top: y, width: r.a.width, height: g, cursor: "row-resize" };
  })();

  const activeTab = state.tabs.find((t) => t.id === state.activeId);

  // ONE CHIP, DRAWN ONCE. The top strip and both pane rails use it, so a tab looks and behaves
  // the same wherever it is — and `data-railpane` / `data-railindex` are what let a drag land on
  // a POSITION in a rail rather than merely on the rail.
  const tabChip = (t, pane, index) => {
    const activeHere = pane === 1 ? t.id === state.activeIdB : t.id === state.activeId;
    return (
      <span
        key={t.id}
        data-railpane={pane}
        data-railindex={index}
        className={`strip-tab ${activeHere ? "active" : ""} ${dragTab === t.id ? "dragging" : ""}`}
        onPointerDown={(e) => beginChipDrag(t.id, e)}
        onClick={() => { clearDraft(pane); window.autobot.tabs("switch", { id: t.id }); }}
        title={t.url}
      >
        {/* AN APP TAB WEARS ITS APP'S FACE. It used to show a bare dot unless the page happened
            to emit a favicon, which is half of "sometimes the image is gone" — the app has had a
            declared icon the whole time and the chip was not asking for it. */}
        <ChipFace tab={t} app={t.appId != null ? state.apps.find((a) => a.id === t.appId) : null} />
        <span className="tab-title">{t.kind === "app" ? t.title : isHome(t.url) ? "new tab" : host(t.url) || t.title || "…"}</span>
        {/* CLOSE WHERE THE TAB IS — it only existed in the dock, so the crowded copy was the one
            you couldn't act on. "No way to get new tabs out of the way." */}
        <span
          className="tab-close"
          title="close"
          onClick={(e) => { e.stopPropagation(); window.autobot.tabs("close", { id: t.id }); }}
        >✕</span>
      </span>
    );
  };

  // ONE NAV UNIT, DRAWN ONCE — "when you do split you don't have a URL box for the other tabs."
  //
  // It was bound to `state.activeId`, which is PANE A's tab, so the second area had chips and a
  // + and no way to go anywhere: no address, no back, no reload. Worse in the picture than in
  // the code — the one box sits window-wide at the top left, so it reads as the window's address
  // while it is in fact only the left area's.
  //
  // So the unit takes a PANE and addresses whatever that area is showing. The verbs were already
  // id-addressed (`navigate`/`back`/`forward`/`reload` all take `{id}`), which is why giving the
  // second area a working one costs no main-process plumbing at all.
  //
  // `compact` is the in-rail form: same unit, shorter, sharing a 32px row with the tabs rather
  // than owning a 44px row of its own. One row per area, because an area that needed two rows of
  // chrome to be a browser would eat the space the split exists to give him.
  const navUnit = (pane, compact) => {
    const t = tabInPane(pane);
    return (
      <div className={`navbar ${compact ? "compact" : ""} ${t?.loading ? "loading" : ""}`} data-navpane={pane}>
        <button type="button" disabled={!t?.canGoBack} onClick={() => window.autobot.tabs("back", { id: t.id })} title="back"><ArrowIcon /></button>
        <button type="button" disabled={!t?.canGoForward} onClick={() => window.autobot.tabs("forward", { id: t.id })} title="forward"><ArrowIcon flip /></button>
        <button type="button" disabled={!t} onClick={() => window.autobot.tabs("reload", { id: t.id })} title="reload"><ReloadIcon /></button>
        <form className="url-form" onSubmit={go(pane)}>
          <input
            className="url-input"
            value={urlDraft[pane] ?? (isHome(t?.url) ? "" : t?.url ?? "")}
            onChange={(e) => setDraft(pane, e.target.value)}
            /* MAIN CANNOT SEE WHICH ELEMENT HOLDS THE CARET — it sees one renderer. So the chrome
               says so, and an edit verb can then tell "he is typing a url" from "the chrome just
               happens to own the window". Without it ⌘A in here would select the WEBSITE. */
            onBlur={() => { clearDraft(pane); window.autobot.tabs("chromeEditing", { on: false }); }}
            onFocus={(e) => { e.target.select(); window.autobot.tabs("chromeEditing", { on: true }); }}
            placeholder="search or enter address"
            spellCheck={false}
            disabled={!t}
          />
        </form>
      </div>
    );
  };

  // A ROW THAT SCROLLS MUST STILL SHOW HIM THE TAB HE IS ON. Switching with the keyboard, closing
  // one, or restoring a crowded set can all leave the active chip past the edge — and a tab you
  // cannot see is the same as a tab you cannot reach. Runs after paint, on whichever rows exist.
  useEffect(() => {
    for (const chip of document.querySelectorAll(".strip-tab.active")) {
      const row = chip.parentElement;
      if (!row || row.scrollWidth <= row.clientWidth) continue;
      const r = chip.getBoundingClientRect(), b = row.getBoundingClientRect();
      if (r.left < b.left) row.scrollLeft -= b.left - r.left + 8;
      else if (r.right > b.right) row.scrollLeft += r.right - b.right + 8;
    }
  }, [state.activeId, state.activeIdB, state.activeSet, state.split, state.tabs.length]);

  // A RAIL ABOVE EACH AREA. Positioned from the rects main ships, which is the same arithmetic
  // that reserved the room — compute it a second time here and the first resize puts the rail
  // over the page it belongs to.
  const paneRail = (pane) => {
    const r = pane === 1 ? state.rects?.b : state.rects?.a;
    if (!r) return null;
    const mine = state.tabs.filter((t) => t.set === state.activeSet && (t.pane || 0) === pane);
    const hot = dragTab !== null && dropAt?.kind === "pane" && dropAt.pane === pane;
    return (
      <div
        className={`pane-rail ${hot ? "hot" : ""}`}
        data-railpane={pane}
        style={{ left: r.x, top: r.y, width: r.width, height: state.rects.railH }}
      >
        {/* EACH AREA IS A WHOLE LITTLE BROWSER: where it is, then its tabs, then its +. Same
            order as the top strip, so nothing has to be relearned when the window splits. */}
        {navUnit(pane, true)}
        <span className="pane-rail-tabs">{mine.map((t, i) => tabChip(t, pane, i))}</span>
        <button type="button" className="pane-rail-new" title="new tab in this area"
                onClick={() => window.autobot.tabs("create", { openerId: (mine[mine.length - 1] || {}).id })}>+</button>
      </div>
    );
  };

  return (
    <div className={`chrome ${dockOpen ? "" : "dock-closed"} ${state.fullScreen ? "fullscreen" : ""}`}>
      <FindBar activeId={state.activeId} />
      {activeTab && activeTab.zoom && activeTab.zoom !== 100 ? (
        <button type="button" className="zoom-chip" title="⌘0 resets"
                onClick={() => window.autobot.tabs("zoom", { dir: "reset" })}>
          {activeTab.zoom}%
        </button>
      ) : null}
      {/* THE PAGES, AS PICTURES, WHILE EVERY VIEW IS HIDDEN. Underneath the drop zones and the
          ghost, so what he is aiming at is still on screen. Taken by main before it hid them —
          a view already hidden has no surface left to photograph. */}
      {shots.length > 0 && (
        <div className="drag-backdrop">
          {shots.map((sh, k) => (
            <img key={k} src={sh.src} alt=""
                 style={{ left: sh.rect.x, top: sh.rect.y, width: sh.rect.width, height: sh.rect.height }} />
          ))}
        </div>
      )}
      {dragTab !== null && !state.split && (
        <div className="split-overlay">
          <div className={`drop-zone right ${dropAt?.side === "right" ? "hot" : ""}`}>◨ side by side</div>
          <div className={`drop-zone bottom ${dropAt?.side === "bottom" ? "hot" : ""}`}>⬓ stacked</div>
          <div className="drop-hint">drop to split · release anywhere else to cancel</div>
        </div>
      )}
      {/* ALREADY SPLIT: the targets are the two AREAS, so the hint marks the one he is over
          rather than covering both with a chooser he does not need. */}
      {dragTab !== null && state.split && state.rects && (() => {
        const r = dropAt?.kind === "pane" ? (dropAt.pane === 1 ? state.rects.b : state.rects.a) : null;
        return r ? <div className="pane-drop" style={{ left: r.x, top: r.y, width: r.width, height: r.height }} /> : null;
      })()}
      {state.split && state.rects && (<>{paneRail(0)}{paneRail(1)}</>)}
      {dividerStyle && (
        <div className="split-divider" style={dividerStyle}
             onPointerDown={startDivider}
             onDoubleClick={() => window.autobot.tabs("unsplit", {})}
             title="drag to resize · double-click to unsplit" />
      )}
      {divDrag !== null && <div className="split-ghost" style={
        state.split.side === "right"
          ? { left: (dockOpen ? 188 : 0), top: 44, width: dividerStyle.left - (dockOpen ? 188 : 0), bottom: 0 }
          : { left: (dockOpen ? 188 : 0), right: (state.agentsOpen ? (state.agentsWidth || 380) : 0), top: 44, height: dividerStyle.top - 44 }
      } />}
      {/* THE DOCK IS APPS NOW, NOT TABS. Tabs lived here AND in the strip — and the copy
          with close buttons was the one behind a toggle, so the crowded copy was the one you
          couldn't act on. Tabs belong in the strip (his call: you shouldn't open a sidebar to
          navigate tabs). This is the door to apps, and where a new one gets added. */}
      <div className="dock">
        <div className="dock-label">
          apps
          <button type="button" className="dock-manage" title="manage apps — status, CPU, memory"
                  onClick={() => window.autobot.tabs("openManage")}>manage</button>
        </div>
        {state.apps.map((a) => (
          <div
            key={a.id}
            className={`card app ${a.tabId != null && a.tabId === state.activeId ? "active" : ""} ${a.tabId == null ? "closed" : ""}`}
            onClick={() => pick(() => window.autobot.tabs("openApp", { appId: a.id }))}
            onContextMenu={(e) => { e.preventDefault(); setAppMenu({ app: a, x: e.clientX, y: e.clientY }); }}
          >
            {/* THE KEPT BYTES FIRST. `a.icon` is a url on the app's OWN server, so it cannot load
                while the app is down — which is exactly when he is looking at this row to start
                it. `onError` matters as much as the order: a src that fails leaves a silent empty
                box, and an empty box is what "the images don't load properly" looks like. */}
            <AppFace app={a} />
            <span className="card-title">{a.title}</span>
            {a.tabId == null && <span className="card-hint">open</span>}
            {a.tabId != null && (
              <span className="card-close" onClick={(e) => { e.stopPropagation(); window.autobot.tabs("close", { id: a.tabId }); }}>✕</span>
            )}
          </div>
        ))}
        {/* ADDING AN APP IS A FIRST-CLASS DOOR, not something you find in settings — this is
            where the next app lands. */}
        <div className="card new" onClick={addApp}>
          + add app
        </div>

        {/* THE BROWSER PROFILE, in the apps area because that is where he asked for it. One row,
            and it says which of three things is true: nothing found, found and offered, or taken.
            Offered forever with no way to tell whether a press landed is the version that is
            useless, which is why `detect` reports what was already adopted. */}
        {profile && profile.browsers && profile.browsers.length > 0 && (() => {
          const b = profile.browsers[0];
          const p = b.profiles.find((x) => x.lastUsed) || b.profiles[0];
          const taken = profile.adopted;
          return (
            <>
              <div className="dock-label dock-label-sub">browser profile</div>
              <div
                className={`card profile-card ${taken ? "taken" : ""}`}
                title={taken
                  ? `${taken.cookies} cookies came from ${taken.browser} — ${taken.profileDir}`
                  : `take ${b.label}'s cookies so the sites you are signed into there are signed in here · macOS will ask to read its saved key`}
                onClick={() => (taken ? undefined : adoptProfile(b.id, p.dir))}
              >
                <span className={`app-dot ${taken ? "up" : ""}`} />
                <span className="card-title">{taken ? `${taken.browser} · in use` : `${b.label} found`}</span>
                {!taken && <span className="card-hint">{adopting || "use"}</span>}
              </div>
              {!taken && <div className="profile-sub">{p.account || p.name} · {p.bookmarks} bookmarks</div>}
            </>
          );
        })()}
      </div>

      {/* THE APP LIFECYCLE MENU — right-click on an app card. Runs at the pointer; the window-level
          pointerdown listener closes it. Only the actions that apply to this app are shown. */}
      {appMenu && (() => {
        const a = appMenu.app;
        const run = (fn) => { fn(); setAppMenu(null); };
        return (
          <div className="app-menu" style={{ left: appMenu.x, top: appMenu.y }}
               onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <div className="app-menu-head">{a.title}</div>
            {a.tabId == null
              ? <button type="button" onClick={() => run(() => window.autobot.tabs("openApp", { appId: a.id }))}>Start</button>
              : <button type="button" onClick={() => run(() => window.autobot.tabs("close", { id: a.tabId }))}>Close tab</button>}
            {a.shellRan && (
              <button type="button" onClick={() => run(() => window.autobot.tabs("stopApp", { id: a.id }))}>Stop service</button>
            )}
            {a.launchable && (
              <button type="button" onClick={() => run(() => window.autobot.tabs("restartApp", { id: a.id }))}>Restart</button>
            )}
            {!a.builtin && (
              <>
                <div className="app-menu-sep" />
                <label className="app-menu-check">
                  <input type="checkbox" checked={a.autoOpen}
                         onChange={(e) => run(() => window.autobot.tabs("setAutoOpen", { id: a.id, on: e.target.checked }))} />
                  Open automatically
                </label>
                <button type="button" onClick={() => run(() => reconfigure(a.id))}>Reconfigure…</button>
                <button type="button" className="danger" onClick={() => run(() => window.autobot.tabs("removeApp", { id: a.id }))}>Remove app</button>
              </>
            )}
          </div>
        );
      })()}

      {/* THE POINTING FORM — point at an address, it offers what it found, boom: the row pops up
          in the dock (the registry broadcasts on the write). */}
      {addDraft && (
        <div className="add-app-veil" onClick={() => setAddDraft(null)}>
          <div className="add-app" onClick={(e) => e.stopPropagation()}>
            <div className="add-app-head">
              {addDraft.icon ? <img src={addDraft.icon} alt="" /> : <span className="app-dot" />}
              <b>add an app</b>
              {addDraft.probing && <em>asking the page…</em>}
            </div>
            <label>
              address
              <input
                type="text"
                autoFocus
                value={addDraft.url}
                onChange={(e) => setAddDraft({ ...addDraft, url: e.target.value })}
                onBlur={(e) => probeApp(e.target.value.trim())}
                onKeyDown={(e) => e.key === "Enter" && probeApp(addDraft.url.trim())}
              />
            </label>
            <label>
              name <small>offered from the page — type over it freely</small>
              <input type="text" value={addDraft.title} placeholder="the app's name"
                     onChange={(e) => setAddDraft({ ...addDraft, title: e.target.value })} />
            </label>
            <label>
              start command <small>optional — how the shell launches it when you open the app</small>
              <input type="text" value={addDraft.start} placeholder="/usr/local/bin/thing start 3900"
                     onChange={(e) => setAddDraft({ ...addDraft, start: e.target.value })} />
            </label>
            <label>
              health <small>offered when /health answered — how the shell tells up from down</small>
              <input type="text" value={addDraft.health} placeholder="http://localhost:3900/health"
                     onChange={(e) => setAddDraft({ ...addDraft, health: e.target.value })} />
            </label>
            <label className="add-app-row">
              <input type="checkbox" checked={addDraft.autostart}
                     onChange={(e) => setAddDraft({ ...addDraft, autostart: e.target.checked })} />
              start it when the shell starts
            </label>
            <div className="add-app-actions">
              <button type="button" onClick={() => setAddDraft(null)}>cancel</button>
              <button type="button" className="primary" disabled={!addDraft.title.trim() || !/^https?:\/\//i.test(addDraft.url)}
                      onClick={submitApp}>
                add app
              </button>
            </div>
          </div>
        </div>
      )}

      {/* THE STRIP, REDESIGNED (his mandate, 2026-09-09: none of it was written in stone —
          it was scaffolding to host SystemView). Measured first: of 1728px, tabs got 156px
          while an EMPTY spacer took 514px and a decorative wordmark 85px. Three things were
          pure cost and are gone — the app corner (the tab already names the app), the brand
          mark, and the theme toggle (a preference, not chrome).

          HIS ONE STRUCTURAL STEER: back / forward / reload and "where you are" are ONE UNIT.
          They're now a single pill — the address is the unit's body, not a separate widget
          competing with tabs for the row. */}
      <div className="top-strip">
        <button
          className={`apps-btn ${dockOpen ? "active" : ""}`}
          title="apps (⌘B)"
          onClick={() => toggleDock()}
        ><AppsIcon /></button>

        {/* one unit: move through history, reload, and see/edit where you are.

            AND IT STANDS DOWN WHEN THERE ARE TWO AREAS. Keeping it would leave pane A with two
            address boxes — this one and its own rail's — while this one goes on looking
            window-wide above a window that is no longer one thing. Split, every area carries its
            own; whole, this is it. (A decision made while building rather than asked about: it
            is reversible in one line, and two boxes for one page is the worse of the two.) */}
        {!state.split && navUnit(0)}

        {/* WITH ONE AREA the top strip IS the rail, exactly as before. With two, the tabs move
            down into a rail above each area — "two tab areas, just like how we do the document
            tabs" — and this row keeps only the way back to one set, because a third copy of the
            tab list up here is the clutter the dock already got rid of once.
            Tabs SHRINK rather than push: a long title used to keep its full width forever, which
            is what made the row feel like it was overflowing no matter how much room it had. */}
        {!state.split ? (
          <span className="strip-tabs">
            {state.tabs.filter((t) => t.set === state.activeSet).map((t, i) => tabChip(t, 0, i))}
          </span>
        ) : (
          /* NOT `strip-tabs` — that row exists to SHRINK AND CLIP tab chips, and a control that
             borrows it inherits exactly that: measured at 28px wide with its label spilling out
             from under the + beside it. Its own class, its own rules. */
          <span className="split-note">
            <span className="split-note-label">two areas</span>
            {/* "one set" would now be a lie — a SET is a workspace. This folds the two AREAS. */}
            <button type="button" className="unsplit-btn" title="put every tab back in one rail"
                    onClick={() => window.autobot.tabs("unsplit", {})}>⧉ one area</button>
          </span>
        )}

        {/* NEW TAB SITS APART from the list (his call) — inside it, it scrolled with the tabs
            and read as one of them. It's an action, not a tab. */}
        {/* AND IT GOES WHEN THE TABS GO. "There shouldn't be a plus button up top if it splits to
            the bottom" — while split, every tab lives in a rail and each rail has its own +, so a
            + up here makes a tab in an area he did not point at. */}
        {!state.split && (
          <button className="new-tab" title="new tab" onClick={() => window.autobot.tabs("create", {})}>+</button>
        )}

        {/* SETS LIVE AWAY FROM THE TABS, AT THE FAR RIGHT, AND LOOK NOTHING LIKE THEM.
            His report after the first version: "the sets are hard to distinguish from tabs... why
            does it say main 5? Is that a tab to click on? Oh, that's the tab itself, I see... and
            then when you click on a set, the same row changes. It's just so hard to follow." All
            three faults were one decision — putting them IN the tab row as pills.
            So: pushed right behind a divider ("maybe if they were on the other side, pushed away
            from the tabs"), square rather than pill, led by a stack glyph, and the count is small
            and muted instead of a badge that reads as another chip. The tabs change under him when
            he switches; the sets do not move, because they are not in that row any more. */}
        {/* the slack, so the tabs keep their + and the sets keep their icons */}
        <span className="strip-spacer" />

        <span className={`set-bar ${(state.sets || []).length < 2 ? "solo" : ""}`}
              title="sets of tabs — each keeps its own tabs and its own split">
          {/* WITH ONE SET THERE IS NOTHING TO INDICATE. "Why would there be an indication of a set
              when there's only one set? Why would it say main three if you only have one set?
              That's another confusing shit. Looks like something to click on." Dead right: a
              chooser with one option is not a chooser, and a count beside it reads as a tab. So
              until a second set exists this collapses to the one thing that is not noise — the
              door to making one. */}
          {(state.sets || []).length > 1 && <span className="set-bar-label">sets</span>}
          {((state.sets || []).length > 1 ? state.sets : []).map((st) => (
            <span
              key={st.id}
              data-setid={st.id}
              className={`set-chip ${st.id === state.activeSet ? "active" : ""} ${dropAt?.kind === "set" && dropAt.set === st.id ? "hot" : ""}`}
              title={`${st.name} — ${st.count} tab${st.count === 1 ? "" : "s"} · double-click to rename · drag a tab here to move it`}
              onClick={() => { if (renaming !== st.id) window.autobot.tabs("switchSet", { id: st.id }); }}
              onDoubleClick={() => setRenaming(st.id)}
            >
              {renaming === st.id ? (
                <input
                  className="set-rename"
                  autoFocus
                  defaultValue={st.name}
                  onClick={(e) => e.stopPropagation()}
                  onFocus={() => window.autobot.tabs("chromeEditing", { on: true })}
                  onBlur={(e) => {
                    window.autobot.tabs("chromeEditing", { on: false });
                    window.autobot.tabs("renameSet", { id: st.id, name: e.target.value });
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.target.blur();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              ) : (
                <>
                  <span className="set-name">{st.name}</span>
                  <em className="set-count">{st.count}</em>
                  {/* CLOSING A SET DOES NOT CLOSE ITS TABS — they move to the set that remains.
                      Offered only when there is somewhere for them to go. */}
                  {(state.sets || []).length > 1 && (
                    <span className="set-close" title="close this set — its tabs move, they are not lost"
                          onClick={(e) => { e.stopPropagation(); window.autobot.tabs("closeSet", { id: st.id }); }}>✕</span>
                  )}
                </>
              )}
            </span>
          ))}
        </span>

        {/* MAKING A SET IS AN ACTION, SO IT SITS WITH THE ACTIONS — "the plus button for a new set
            should be at the end among the icons." Beside agents and the theme toggle rather than
            inside the set list, where it read as one more set-shaped thing to decode. */}
        <button type="button" className="set-new" title="new set of tabs"
                onClick={() => window.autobot.tabs("newSet", {})}><SetIcon /></button>

        <button
          className={`agents-btn ${state.agentsOpen ? "active" : ""} ${agentCount ? "lit" : ""}`}
          title={agentCount ? `${agentCount} agents running` : "agents"}
          onClick={() => window.autobot.tabs("agents", { open: !state.agentsOpen })}
        ><AgentsIcon />{agentCount ? <span className="agents-count">{agentCount}</span> : null}</button>

        {/* THEME, BACK IN THE CORNER (his call, 2026-09-14). The redesign cut it as "a preference,
            not chrome" and that was wrong twice over: the state stayed (`dark` above, read from the shell),
            so the only way to change theme became editing localStorage by hand, and a browser you
            live in at night is not a browser where light/dark is a settings-screen decision. It
            costs 28px at the far right, past the tabs, which is the one place nothing competes. */}
        <button
          className="theme-btn"
          title={`light / dark / system — now: ${themeChoice}${themeChoice === "system" ? ` (${dark ? "dark" : "light"})` : ""}. Websites follow this too.`}
          onClick={cycleTheme}
        >{themeChoice === "system" ? "◐" : themeChoice === "light" ? "☀" : "☾"}</button>
      </div>

      {state.agentsOpen && <AgentsPanel width={state.agentsWidth || 380} />}
    </div>
  );
}

// SystemView's cooking words, verbatim (siblings share): a SPECIFIC status shows
// as-is — truth over theater — and only the generic wait earns the show.
const COOKING = [
  "thinking", "cooking", "in the lab", "stirring the pot", "working on it",
  "chewing on it", "letting it simmer", "crunching", "putting it together",
  "still at it", "almost plated",
];

// Long text folds — his ask: no big-ass blocks in the scrollback. Anything over
// ~420 chars shows its head with "show more"; the toggle is per message.
function Clamp({ text, at = 420 }) {
  const [open, setOpen] = useState(false);
  const t = String(text ?? "");
  if (t.length <= at) return t;
  return (
    <>
      {open ? t : t.slice(0, at).replace(/\S*$/, "") + "…"}
      <span className="show-more" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {open ? "show less" : "show more"}
      </span>
    </>
  );
}

// "2m" / "3h" / "aug 21" — the cue that separates today's conversation from last week's
function relTime(ms) {
  if (!ms) return "";
  const d = Date.now() - ms;
  if (d < 90e3) return "now";
  if (d < 3600e3) return `${Math.round(d / 60e3)}m`;
  if (d < 86400e3) return `${Math.round(d / 3600e3)}h`;
  return new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" }).toLowerCase();
}

// One tool call as a receipt line — a thing that HAPPENED, not something said.
// Click opens the raw input and result. (The component the blank-panel crash was
// missing: the render referenced it before it existed.)
// The WORK, on screen by default — the code that changed, the command that ran,
// the file that was read ("in my previous experience, I will see a display. I
// want that"). Click the summary line to collapse; click again to reopen — the
// set tracks COLLAPSED cards. Raw JSON is the last resort, not the display.
function ToolCard({ ev, res, open, toggle }) {
  const inp = ev.input || {};
  const detail = () => {
    switch (ev.name) {
      case "Edit":
        return (
          <>
            {inp.old_string && <pre className="code del">{String(inp.old_string).slice(0, 900)}</pre>}
            {inp.new_string && <pre className="code add">{String(inp.new_string).slice(0, 900)}</pre>}
          </>
        );
      case "Write":
        return <pre className="code add">{String(inp.content || "").slice(0, 1200)}</pre>;
      case "Bash":
        return (
          <>
            <pre className="code">$ {String(inp.command || "")}</pre>
            {res?.detail && <pre className="code out">{String(res.detail).slice(0, 900)}</pre>}
          </>
        );
      case "Read":
      case "Grep":
      case "Glob":
        return res?.detail ? <pre className="code out">{String(res.detail).slice(0, 1200)}</pre> : null;
      default:
        return (
          <>
            {Object.keys(inp).length > 0 && <pre className="code">{JSON.stringify(inp, null, 2).slice(0, 900)}</pre>}
            {res?.detail && <pre className="code out">{String(res.detail).slice(0, 900)}</pre>}
          </>
        );
    }
  };
  return (
    <div className={`act tool-card ${res ? (res.ok ? "" : "failed") : "running"}`} onClick={toggle}>
      <span className="tool-summary">{ev.summary || ev.name}</span>
      <span className="tool-state">{res ? (res.ok ? "" : "✕") : "…"}</span>
      {open && (
        <div className="tool-detail" onClick={(e) => e.stopPropagation()}>
          {/* A TOOL THAT FILED A PICTURE SHOWS THE PICTURE. It sits above the text because the
              picture IS the result — the text beside it only says where it was filed and how big
              it was. Every tool, not just the screenshot one: anything that files an image and
              says so gets this for free. */}
          {res?.image && (
            <img
              className="tool-shot"
              src={`file://${res.image}`}
              alt="what the tool photographed"
              onClick={() => window.open(`file://${res.image}`)}
              title="open full size"
            />
          )}
          {detail()}
        </div>
      )}
    </div>
  );
}

function ArrowIcon({ flip = false }) {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M10.2 3 L5 8 L10.2 13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ReloadIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14">
      <path d="M13 8 A5 5 0 1 1 11.6 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11.2 1.6 L11.9 4.8 L8.7 5.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The Stellar spark — Odion's mark from the Stellar Assistant days, in the shell's blue.
// APPS — a grid, because that's what a launcher is everywhere. Replaces the corner
// that spent 130px telling you the name of the app the active tab already names.
function AppsIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="1" y="1" width="5.5" height="5.5" rx="1.6" />
      <rect x="9.5" y="1" width="5.5" height="5.5" rx="1.6" />
      <rect x="1" y="9.5" width="5.5" height="5.5" rx="1.6" />
      <rect x="9.5" y="9.5" width="5.5" height="5.5" rx="1.6" />
    </svg>
  );
}

// AGENTS — his "stupid dumb looking thing" was the ◍ glyph. A node with two others
// orbiting it: several minds, one place. Draws in currentColor so the lit state is
// a colour change, not a second icon.
function AgentsIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <circle cx="8" cy="8" r="2.4" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="5.6" opacity="0.5" />
      <circle cx="13.2" cy="4.4" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="3" cy="11.4" r="1.2" fill="currentColor" stroke="none" opacity="0.75" />
    </svg>
  );
}

function StellarMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 100 100" className="stellar-mark">
      <g fill="#7cc4ff" transform="rotate(18 50 50)">
        <path d="M50 2 C56 36 64 44 98 50 C64 56 56 64 50 98 C44 64 36 56 2 50 C36 44 44 36 50 2 Z" />
        <path d="M78 6 C80 16 84 20 94 22 C84 24 80 28 78 38 C76 28 72 24 62 22 C72 20 76 16 78 6 Z" opacity="0.85" />
        <path d="M20 68 C21.5 74 24 76.5 30 78 C24 79.5 21.5 82 20 88 C18.5 82 16 79.5 10 78 C16 76.5 18.5 74 20 68 Z" opacity="0.7" />
      </g>
    </svg>
  );
}

// The browser's own agent surface — real sessions on the harness (RFC-002). A fixed
// right column: the main process INSETS the native tab views around it (tabs draw
// over the chrome, so floating chrome below the strip is invisible — the lesson of
// the old bubble). Every project the shell can host, live sessions with what
// they're doing, sticky ones from previous runs, and a working conversation.
// The fold icon: two chevrons pressing toward a center line — the conversation
// compressed onto its boundary. Drawn, not a unicode glyph (his call, 2026-08-24).
function CompactIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 1.5 L8 5 L12 1.5" />
      <path d="M2.5 8 H13.5" />
      <path d="M4 14.5 L8 11 L12 14.5" />
    </svg>
  );
}

// Model switcher (his ask, 2026-08-24). The menu is the SDK's own list — never a
// hardcoded one drifting across repos. setModel is a REQUEST: truth arrives as the
// next turn's re-init (same-sdk-id session.started), so the select trusts the feed
// and holds the choice only as a pending hint until the feed confirms it.
function ModelPick({ tr, model }) {
  const [menu, setMenu] = useState(null);
  const [pending, setPending] = useState(null);
  useEffect(() => {
    setPending(null);
    if (tr.models) tr.models().then(setMenu).catch(() => setMenu(null));
    else setMenu(null); // transport predates the wire (stale preload) — hide, don't break
  }, [tr]);
  useEffect(() => { if (pending && model === pending) setPending(null); }, [model, pending]);
  if (!menu?.length) return null;
  const items = menu.map((m) => typeof m === "string"
    ? { id: m, label: m }
    : { id: m.model || m.id || m.value, label: m.displayName || m.name || m.model || m.id });
  const value = pending || model || "";
  return (
    <select
      className="model-pick"
      title={pending ? "switching — takes effect next turn" : "switch model — takes effect next turn"}
      value={value}
      onChange={(e) => { const v = e.target.value; setPending(v); tr.setModel(v).catch(() => setPending(null)); }}
    >
      {value && !items.some((i) => i.id === value) && <option value={value}>{value}</option>}
      {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
    </select>
  );
}

function AgentsPanel({ width }) {
  const [live, setLive] = useState([]);
  // drag-to-resize: local width follows the pointer, the main process re-insets
  // the native views to match; double-click the edge resets
  const [w, setW] = useState(width);
  const dragW = React.useRef(null);
  const startResize = (e) => {
    dragW.current = { x: e.clientX, w };
    e.target.setPointerCapture(e.pointerId);
  };
  const moveResize = (e) => {
    if (!dragW.current) return;
    // no invented ceiling — drag it wherever you want; the window edge is the only limit
    const next = Math.max(180, Math.min(window.innerWidth - 160, dragW.current.w + (dragW.current.x - e.clientX)));
    setW(next);
    if (!moveResize.pending) {
      moveResize.pending = true;
      requestAnimationFrame(() => {
        moveResize.pending = false;
        window.autobot.tabs("agents", { open: true, width: next });
      });
    }
  };
  const endResize = () => { dragW.current = null; };
  const resetResize = () => { setW(380); window.autobot.tabs("agents", { open: true, width: 380 }); };

  // the SystemView voice flow: words paint while you talk, pauses commit into the
  // input, the mic stays hot across sends
  const [micOn, setMicOn] = useState(false);
  const [preview, setPreview] = useState("");
  const micRef = React.useRef(null);
  const toggleMic = async () => {
    if (micRef.current) {
      const ctl = micRef.current;
      micRef.current = null;
      setMicOn(false); setPreview("");
      await ctl.stop().catch?.(() => {});
      return;
    }
    const ctl = await window.autobot.dictation.listen({
      onDraft: (t) => setPreview(t),
      onSegment: (t) => { setDraft((d) => (d ? d.replace(/\s+$/, "") + " " : "") + t); setPreview(""); },
    });
    micRef.current = ctl;
    setMicOn(true);
  };
  useEffect(() => () => { micRef.current?.cancel(); }, []);
  const [resumable, setResumable] = useState([]);
  const [current, setCurrent] = useState(null); // { projectCode, tr }
  const [feed, setFeed] = useState([]); // RFC-048 events for the current session
  const [draft, setDraft] = useState("");
  const feedRef = React.useRef(null);
  const offRef = React.useRef(null);

  const [onDisk, setOnDisk] = useState([]);
  const [defs, setDefs] = useState([]); // RFC-003 agent definitions (not runs)
  // HIS CALL, 2026-08-25: "it should just be open and could be open further."
  // The configuration is not a secret behind a chevron — it is what the row IS.
  // So: always shown, and `expanded` reveals the FULL lists instead of the first
  // few, because 28 tools in a 380px rail is a wall, not information.
  const [expanded, setExpanded] = useState(null); // agent id whose lists are shown in full
  // the strip above the chat: one row by default, expandable to see them all, and
  // the expanded height is his to drag ("resizable to show more if necessary").
  // Both remembered — a control you re-open every time is a control you resent.
  const [stripOpen, setStripOpen] = useState(() => localStorage.getItem("agent:strip") === "open");
  const [stripH, setStripH] = useState(() => +localStorage.getItem("agent:stripH") || 108);
  const dragS = React.useRef(null);
  const startStripResize = (e) => {
    dragS.current = { y: e.clientY, h: stripH };
    e.target.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const moveStripResize = (e) => {
    if (!dragS.current) return;
    const next = Math.max(44, Math.min(420, dragS.current.h + (e.clientY - dragS.current.y)));
    setStripH(next);
  };
  const endStripResize = () => {
    if (!dragS.current) return;
    dragS.current = null;
    try { localStorage.setItem("agent:stripH", String(stripH)); } catch {}
  };
  const toggleStrip = () => {
    const next = !stripOpen;
    setStripOpen(next);
    try { localStorage.setItem("agent:strip", next ? "open" : "shut"); } catch {}
  };
  const refresh = async () => {
    const l = await window.autobot.agents.list();
    const r = await window.autobot.agents.resumable();
    setLive(l);
    setResumable(r);
    try { setDefs(await window.autobot.agents.defs()); } catch {}
    // conversations saved on disk — including ones OTHER apps or a terminal started.
    // The newest few per project that aren't already live or sticky here.
    try {
      const projects = await window.autobot.agents.projects();
      const seen = new Set([...l, ...r].flatMap((s) => [s.sessionId, s.sdkSessionId]).filter(Boolean));
      const per = await Promise.all(
        projects.map((pc) =>
          window.autobot.agents.transcripts(pc)
            .then((ts) => ts.filter((t) => !seen.has(t.sessionId)).slice(0, 2).map((t) => ({ ...t, projectCode: pc })))
            .catch(() => [])
        )
      );
      setOnDisk(per.flat().sort((a, b) => b.lastActive - a.lastActive).slice(0, 8));
    } catch {}
  };
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, []);

  // sticky scroll — the solved behavior: the feed only follows the bottom if
  // you're AT the bottom. Scroll up to read and it leaves you alone; come back
  // down and it follows again. Nothing yanks.
  const stickRef = React.useRef(true);
  useEffect(() => {
    if (stickRef.current) feedRef.current?.scrollTo(0, feedRef.current.scrollHeight);
  }, [feed]);

  const attach = async (projectCode, sessionId, resume, agentId) => {
    offRef.current?.();
    // agentId opens a RUN OF A DEFINITION (RFC-003): the definition supplies the
    // assignment, tools, skills and gating; anything passed here still wins.
    const tr = await window.autobot.agents.open({ projectCode, ...(sessionId ? { sessionId } : {}), ...(resume ? { resume } : {}), ...(agentId ? { agentId } : {}) });
    setCurrent({ projectCode, tr });
    stickRef.current = true;
    setFeed(tr.initialEvents || []);
    offRef.current = tr.onEvent((ev) => setFeed((es) => [...es.slice(-600), ev]));
    // a shell restart (the dev runner restarts on backend saves) must not cost
    // the conversation — remember where he is; only a deliberate leave clears it
    try { localStorage.setItem("agent:last", JSON.stringify({ projectCode, sessionId })); } catch {}
    refresh();
  };

  // …and when the shell comes back, walk him right back in, replay on screen
  useEffect(() => {
    try {
      const last = JSON.parse(localStorage.getItem("agent:last") || "null");
      if (last?.projectCode && last?.sessionId) attach(last.projectCode, last.sessionId);
    } catch {}
  }, []);

  const taRef = React.useRef(null);
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 110) + "px";
  }, [draft]);

  const send = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !current) return;
    current.tr.send(text);
    setDraft("");
    setPreview("");
    // SEND STOPS THE RECORDER — the solved behavior: the message goes, the mic goes
    // quiet, and any words still in the air land in the input for next time.
    if (micRef.current) {
      const ctl = micRef.current;
      micRef.current = null;
      setMicOn(false);
      ctl.stop();
    }
  };

  // the way BACK — detaches the view only; the session keeps running and its row
  // stays in the list to re-attach. Nothing about opening a chat is one-way.
  const detach = () => {
    if (!current) return;
    if (micRef.current) { micRef.current.cancel(); micRef.current = null; setMicOn(false); setPreview(""); }
    offRef.current?.();
    current.tr.dispose();
    setCurrent(null);
    setFeed([]);
    try { localStorage.removeItem("agent:last"); } catch {} // deliberate leave — don't walk him back in
    refresh();
  };

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") detach(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const endSession = async (key, s) => {
    if (current && key === current.tr.key) { offRef.current?.(); setCurrent(null); setFeed([]); }
    await window.autobot.agents.kill(key);
    // one ✕ means GONE: a non-live session's transcript row must not resurface
    // in "saved conversations" after the sticky record is forgotten
    if (s && !live.some((l) => l.key === key))
      await window.autobot.agents.dismiss?.(s.projectCode, s.sessionId).catch?.(() => {});
    refresh();
  };

  // remove a saved conversation from the list — the transcript on disk is Claude
  // Code's history, not ours to burn; dismissal is a list decision, not a delete
  const dismiss = async (projectCode, sessionId) => {
    await window.autobot.agents.dismiss?.(projectCode, sessionId);
    refresh();
  };

  // What the feed shows: the conversation, with activity woven between the turns.
  // working = a prompt is in flight and nothing has closed the turn yet.
  const lastIdx = (pred) => { for (let i = feed.length - 1; i >= 0; i--) if (pred(feed[i])) return i; return -1; };
  // a turn closes on the run RECEIPT (usage without snapshot) / session end — a
  // snapshot:true usage is a mid-turn ruler tick and must not read as finished,
  // or the cooking line dies while the agent is still working — or on a
  // compaction verdict, which
  // arrives with no result message (a failed compact must not leave "working" stuck)
  const working = current &&
    lastIdx((e) => e.kind === "user.prompt" && !e.replay) >
    lastIdx((e) => (e.kind === "usage" && !e.snapshot) || e.kind === "session.ended" || (e.kind === "status" && e.compactResult));
  const typing = (() => {
    let t = "";
    for (let i = feed.length - 1; i >= 0; i--) {
      const ev = feed[i];
      if (ev.kind === "assistant.text" && ev.done) break;
      if (ev.kind === "user.prompt") break;
      if (ev.kind === "assistant.text") t = ev.delta + t;
    }
    return t;
  })();
  // their cooking rule: a specific status (the tool at work) shows verbatim; the
  // generic wait cycles the cooking words so a working agent never reads as dead
  const [cookIdx, setCookIdx] = useState(0);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => setCookIdx((i) => i + 1), 2600);
    return () => clearInterval(t);
  }, [working]);
  const cooking = (() => {
    if (!working) return null;
    for (let i = feed.length - 1; i >= 0; i--) {
      const ev = feed[i];
      if (ev.kind === "tool.call") return ev.summary;
      // compaction narrates itself — the SDK's own status signal, not a guess
      // from the prompt text ("a cooking message not really connected to anything")
      if (ev.kind === "status" && ev.status === "compacting") return "compacting";
      if (ev.kind === "user.prompt") return ev.text?.trim().startsWith("/compact") ? "compacting" : COOKING[cookIdx % COOKING.length];
    }
    return COOKING[cookIdx % COOKING.length];
  })();
  const [openTools, setOpenTools] = useState(() => new Set());
  const toggleTool = (id) =>
    setOpenTools((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const resultOf = (id) => feed.find((e) => e.kind === "tool.result" && e.id === id);
  const stamp = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

  const rows = feed.filter((ev) =>
    ev.kind === "user.prompt" || (ev.kind === "assistant.text" && ev.done) ||
    (ev.kind === "assistant.thinking" && ev.done && ev.text) ||
    ev.kind === "tool.call" || ev.kind === "permission.request" ||
    ev.kind === "compaction" || (ev.kind === "status" && ev.compactResult === "failed") ||
    ev.kind === "session.ended"
  );
  // the fill: last turn's real context (fresh + cached input) — or, right after a
  // compaction, the post-compaction number the harness itself reported.
  // A compaction ALWAYS stops the walk: everything before the boundary is the old
  // conversation, and showing its number is how the meter kept screaming "full"
  // at a freshly-compacted session. No postTokens yet → no number (honest fresh),
  // until the first real usage after the boundary fills it in.
  const lastCtx = (() => {
    for (let i = feed.length - 1; i >= 0; i--) {
      const e = feed[i];
      if (e.kind === "usage" && e.contextTokens) return e.contextTokens;
      if (e.kind === "compaction") return e.postTokens || null;
    }
    return null;
  })();
  // the ruler: the model's REAL window, learned from the session itself. The
  // 200k-era guess pegged red at 457k of real context on a 1M-window model and
  // screamed "compact" at a healthy conversation — the bar grew 5× too fast.
  // fable/opus/sonnet 5-family = 1M; haiku and pre-4.6 = 200k. Unknown model:
  // fall back to a ruler that grows past anything already sailed past.
  const model = (() => { for (let i = feed.length - 1; i >= 0; i--) if (feed[i].model) return feed[i].model; return null; })();
  const maxSeen = feed.reduce((m, e) => Math.max(m, e.contextTokens || e.preTokens || 0), 0);
  // the harness now ships contextWindow on session.started + usage — that number
  // wins (single source of truth; d2 reads it too). The regex stays only as the
  // fallback for replayed feeds recorded before the harness shipped it.
  const shippedWindow = (() => { for (let i = feed.length - 1; i >= 0; i--) if (feed[i].contextWindow) return feed[i].contextWindow; return null; })();
  // Unknown model: assume the BIG window, never a grown one. The old grow-past-
  // maxSeen ruler (×1.15) capped the fill ratio at 1/1.15 = 0.87 — structurally
  // below the 0.90 red line, a gauge that could warn but never alarm (d2 shipped
  // the same shape and caught it). max(1M, seen) can actually reach red, and a
  // too-big guess under-warns instead of crying wolf — same call as the 200k fix.
  const ctxWindow = shippedWindow ?? (model
    ? (/haiku|-3-|sonnet-4-5|opus-4-5/.test(model) ? 200000 : 1000000)
    : Math.max(1000000, maxSeen));
  const ctxPct = lastCtx != null ? Math.min(100, Math.round((lastCtx / ctxWindow) * 100)) : null;

  // ONE LIST, TWO PLACES. His ask: "when I go into a conversation I don't want to
  // have to go back to switch." The list view and the chat view were mutually
  // exclusive — {!current && list} / {current && chat} — so switching meant leaving.
  // Same rows, derived once here, rendered as a strip above the chat too. attach()
  // already swaps a live view cleanly (it detaches first), so switching in place
  // needs no new machinery — only somewhere to click that isn't behind a back button.
  // what a session is ABOUT: the transcript list already carries the ai-title, and
  // a resumed session's sessionId IS its transcript id — so the name is a lookup,
  // not something we have to invent or store.
  const aboutOf = (s) => {
    const t = onDisk.find((d) => d.sessionId === s.sessionId || d.sessionId === s.sdkSessionId);
    return t?.about ? t.about.slice(0, 26) : "";
  };
  const sameProject = (s) =>
    [...live, ...resumable].filter((x) => x.projectCode === s.projectCode).length > 1;
  // ONE LIST. His correction, 2026-08-25: "there are no more conversations" —
  // that category only existed to carry the transfer off the old harness. Every
  // conversation IS an agent; the six running right now are agents SystemView
  // defined implicitly, which is why a separate "definitions" section sat empty
  // while six real agents ran below it. State (running / idle / saved) is a
  // PROPERTY of an agent, not a section it lives in.
  //
  // Nothing is hidden: a defined agent with no run, a run with no definition, and
  // a transcript on disk are all agents here, each saying which it is.
  const byAgentId = new Map(defs.map((d) => [d.id, d]));
  const runs = [...live, ...resumable];
  const seenSession = new Set();
  const agentList = [];

  for (const s2 of runs) {
    seenSession.add(s2.sessionId);
    const d = s2.agentId ? byAgentId.get(s2.agentId) : null;
    agentList.push({
      id: s2.key,
      kind: "run",
      state: live.some((l) => l.key === s2.key) ? "running" : "idle",
      name: d?.name || (s2.projectCode === "browser"
        ? `browser · ${new Date(s2.startedAt || s2.lastActive).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : s2.projectCode),
      projectCode: s2.projectCode,
      cwd: s2.cwd,
      sessionId: s2.sessionId,
      resume: null,
      agentId: s2.agentId || null,
      def: d?.def || null,
      // an implicit agent is one nothing here configured — SystemView started it.
      // It is REAL and must show as real; what it lacks is a definition we hold.
      implicit: !s2.agentId,
      permissionMode: s2.permissionMode,
      capabilities: s2.capabilities || null,
      worklist: s2.worklist || [],
      usedBy: s2.usedBy || [],
      about: "",
      lastActive: s2.startedAt || s2.lastActive || 0,
      sessionKey: s2.key,
    });
  }
  // defined agents with nothing running — the ones you can start
  for (const d of defs) {
    if (runs.some((r) => r.agentId === d.id)) continue;
    agentList.push({
      id: `def:${d.id}`,
      kind: "def",
      state: "defined",
      name: d.name,
      projectCode: d.projectCode,
      cwd: d.cwd,
      sessionId: null,
      resume: null,
      agentId: d.id,
      def: d.def || {},
      implicit: false,
      permissionMode: d.permissionMode,
      about: d.def?.description || "",
      lastActive: d.updatedAt || 0,
    });
  }
  // conversations on disk that aren't running here — history, still resumable
  for (const t of onDisk) {
    if (seenSession.has(t.sessionId)) continue;
    agentList.push({
      id: `disk:${t.projectCode}:${t.sessionId}`,
      kind: "disk",
      state: "saved",
      name: t.projectCode,
      projectCode: t.projectCode,
      cwd: null,
      sessionId: t.sessionId,
      resume: t.sessionId,
      agentId: null,
      def: null,
      implicit: true,
      permissionMode: null,
      about: t.about || "",
      lastActive: t.lastActive || 0,
    });
  }
  const RANK = { running: 0, idle: 1, defined: 2, saved: 3 };
  agentList.sort((a, b) => (RANK[a.state] - RANK[b.state]) || (b.lastActive - a.lastActive));

  // the strip above the chat rides the SAME list — one derivation, two places
  const convs = agentList.map((a) => ({
    id: a.id,
    projectCode: a.projectCode || "browser",
    sessionId: a.sessionId,
    resume: a.resume,
    agentId: a.kind === "def" ? a.agentId : null,
    live: a.state === "running",
    disk: a.state === "saved",
    label: a.name,
  }));

  // the chip that is ON must be findable after a resume, when the row's id was a
  // disk id and the session's key is now projectCode:sessionId
  const isCurrentConv = (c) =>
    current?.tr?.key === c.id ||
    (current && current.projectCode === c.projectCode && current.tr?.key === `${c.projectCode}:${c.sessionId}`);

  return (
    <div className="agent-column" style={{ width: w }}>
      <div
        className="agent-resize"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onDoubleClick={resetResize}
        title="drag to resize · double-click to reset"
      />
      <div className="agent-panel-title">
        agents
        <span className="agent-panel-sub">{live.length ? `${live.length} running` : "none running"}</span>
        <span className="spacer" />
        <span
          className="agent-setup"
          title="setup — sign-in, keys, projects"
          onClick={() => window.autobot.tabs("openSetup", {})}
        >⚙</span>
      </div>

          {!current && <div className="agent-sessions">
            {/* ONE LIST — every agent, whatever state it is in. Sections used to
                split "conversations" from "runs" from "definitions", which put
                six real agents under three headings and left the heading called
                "agents" empty. State is a dot and a word, not a category. */}
            <div className="agent-section-label">
              agents
              <span className="agent-section-note">{agentList.filter((a) => a.state === "running").length} running · {agentList.length} total</span>
            </div>

            {agentList.map((a) => {
              const t = a.def || {};
              const axes = [
                t.tools?.length ? `${t.tools.length} tools` : t.disallowedTools?.length ? "limited tools" : "",
                t.skills?.length ? `${t.skills.length} skills` : "",
                t.mcpServers?.length ? `${t.mcpServers.length} mcp` : "",
              ].filter(Boolean);
              const isFull = expanded === a.id;
              const cap = a.capabilities;
              const show = (arr, n) => (isFull ? arr : arr.slice(0, n));
              const active = a.worklist?.find((i) => i.state === "active");
              const done = a.worklist?.filter((i) => i.state === "done").length || 0;
              return (
                <div key={a.id} className={`agent-card${isFull ? " full" : ""}${current?.tr?.key === a.id ? " current" : ""}`}>
                  {/* THE HEAD. The card does NOT open a conversation — his call:
                      "I don't want to click into the conversation in the row, I
                      want to click an icon." So the whole card is safe to touch,
                      read and manage; only ▸ enters. */}
                  <div className="card-head">
                    <span className={`agent-state ${a.state === "running" ? "on" : a.state === "idle" ? "sticky" : a.state === "defined" ? "def" : ""}`} />
                    <span className="card-name">{a.name}</span>
                    <span className={`card-state ${a.state}`}>{a.state}</span>
                    <span className="spacer" />
                    <span
                      className="card-enter"
                      title="open this conversation"
                      onClick={() => attach(a.projectCode || "browser",
                        a.kind === "def" ? `${a.agentId}-${Date.now().toString(36)}` : a.sessionId,
                        a.resume,
                        a.kind === "def" ? a.agentId : null)}
                    >▸</span>
                    <span
                      className="card-x"
                      title={a.kind === "def" ? "forget this agent — its conversations are untouched"
                        : a.kind === "disk" ? "remove from this list — the transcript stays on disk"
                        : "end this agent"}
                      onClick={() => {
                        if (a.kind === "def") window.autobot.agents.removeDef(a.agentId).then(refresh);
                        else if (a.kind === "disk") dismiss(a.projectCode, a.sessionId);
                        else endSession(a.sessionKey, a);
                      }}
                    >✕</span>
                  </div>

                  {/* USED BY — the line he actually asked for. Not where it runs:
                      WHICH APPLICATION in this browser is using it. An agent can
                      work on the autobot repo while being used by SystemView, and
                      that sentence was unsayable before. */}
                  <div className="card-usedby">
                    {a.usedBy?.length ? (
                      <>used in {a.usedBy.map((u) => <span key={u.id} className="app-chip">{u.title}</span>)}</>
                    ) : (
                      <span className="cfg-none">not open in any application</span>
                    )}
                  </div>

                  {/* the worklist, on the face of the card */}
                  {a.worklist?.length > 0 && (
                    <div className="card-work">
                      <span className="work-count">{done}/{a.worklist.length}</span>
                      <span className="work-now">{active ? active.text : "no active step"}</span>
                    </div>
                  )}

                  <div className="card-facts">
                    <span className="fact"><b>on</b> {a.projectCode || "—"}</span>
                    <span className="fact"><b>in</b> {a.cwd ? a.cwd.replace(/^\/Users\/[^/]+/, "~") : "—"}</span>
                    <span className="fact"><b>gating</b> {a.permissionMode === "default" ? "asks" : "open"}</span>
                    {(a.def?.model || a.model) && <span className="fact"><b>model</b> {a.def?.model || a.model}</span>}
                  </div>

                  {cap ? (
                    <>
                      <div className="card-list">
                        <div className="card-list-k">skills <b>{cap.skills.length}</b></div>
                        <div className="card-list-v">
                          {cap.skills.length === 0 ? <span className="cfg-none">none</span> : <>
                            {show(cap.skills, 6).map((t) => <span key={t} className="chip skill">{t}</span>)}
                            {!isFull && cap.skills.length > 6 && <span className="chip more">+{cap.skills.length - 6}</span>}
                          </>}
                        </div>
                      </div>
                      <div className="card-list">
                        <div className="card-list-k">tools <b>{cap.tools.length}</b></div>
                        <div className="card-list-v">
                          {show(cap.tools, 6).map((t) => (
                            <span key={t} className={`chip${t.startsWith("mcp__") ? " mcp" : ""}`}>{t.replace(/^mcp__/, "")}</span>
                          ))}
                          {!isFull && cap.tools.length > 6 && <span className="chip more">+{cap.tools.length - 6}</span>}
                        </div>
                      </div>
                      <div className="card-list">
                        <div className="card-list-k">mcp <b>{cap.mcpServers.length}</b></div>
                        <div className="card-list-v">
                          {cap.mcpServers.length === 0 ? <span className="cfg-none">none</span> :
                            cap.mcpServers.map((m) => (
                              <span key={m.name} className={`chip ${m.status === "connected" ? "ok" : "bad"}`} title={m.status}>{m.name}</span>
                            ))}
                        </div>
                      </div>
                      {isFull && cap.agents?.length > 0 && (
                        <div className="card-list">
                          <div className="card-list-k">subagents <b>{cap.agents.length}</b></div>
                          <div className="card-list-v">{cap.agents.map((t) => <span key={t} className="chip">{t}</span>)}</div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="card-list">
                      <div className="card-list-k">tools</div>
                      <div className="card-list-v cfg-none">not reported yet — an agent lists what it has when it starts</div>
                    </div>
                  )}

                  <div className="cfg-more" onClick={() => setExpanded(isFull ? null : a.id)}>
                    {isFull ? "less" : "open further"}
                  </div>
                </div>
              );
            })}

            {agentList.length === 0 && (
              <div className="agent-row muted-row">no agents yet — start one below</div>
            )}
            <div className="agent-row new" onClick={() => attach("browser", `chat-${Date.now().toString(36)}`)}>
              <span className="agent-state" />
              <span className="agent-name">+ new agent</span>
            </div>
          </div>}

          {current && (
            <div className="agent-chat">
              {/* THE OTHER CONVERSATIONS, WITHOUT LEAVING THIS ONE. Collapsed it is one
                  scrollable row; open it wraps and the height drags. Clicking a chip
                  swaps the view in place — the session you came from keeps running,
                  exactly as it does behind the back button. */}
              <div className={`conv-strip${stripOpen ? " open" : ""}`}>
                <div className="conv-strip-rows" style={stripOpen ? { height: stripH } : undefined}>
                  {convs.map((c) => (
                    <span
                      key={c.id}
                      className={`conv-chip${isCurrentConv(c) ? " on" : ""}${c.live ? " live" : c.disk ? " disk" : " sticky"}`}
                      title={`${c.projectCode}${c.disk ? " — saved conversation" : c.live ? " — running" : " — idle"}\nclick to switch; this one keeps running`}
                      onClick={() => { if (!isCurrentConv(c)) attach(c.projectCode, c.sessionId, c.resume); }}
                    >
                      <span className={`agent-state ${c.live ? "on" : c.disk ? "" : "sticky"}`} />
                      {c.label}
                    </span>
                  ))}
                  <span
                    className="conv-chip new"
                    title="start another conversation"
                    onClick={() => attach("browser", `chat-${Date.now().toString(36)}`)}
                  >+ new</span>
                </div>
                <button
                  className="conv-strip-more"
                  title={stripOpen ? "show fewer" : `show all ${convs.length} conversations`}
                  onClick={toggleStrip}
                >{stripOpen ? "⌃" : "⌄"}{!stripOpen && convs.length > 1 ? <span className="conv-count">{convs.length}</span> : null}</button>
                {stripOpen && (
                  <div
                    className="conv-strip-grip"
                    title="drag to show more"
                    onPointerDown={startStripResize}
                    onPointerMove={moveStripResize}
                    onPointerUp={endStripResize}
                  />
                )}
              </div>
              <div className="agent-chat-head">
                <button className="chat-back" title="back to the list — the session keeps running (Esc)" onClick={detach}>←</button>
                <span>{current.projectCode}</span>
                <span className="agent-cwd" title="where this session lives">{(([...live, ...resumable].find((l) => l.key === current.tr.key) || {}).cwd || "").replace(/^\/Users\/[^/]+/, "~")}</span>
                <span className="spacer" />
                {/* SAVE AS AGENT — the authoring path that isn't a blank form
                    (RFC-003 §4). The run already knows where it lives and how it
                    is gated; he supplies the name and, later, the assignment. */}
                <button
                  className="save-agent"
                  title="save this conversation's setup as an agent you can run again"
                  onClick={async () => {
                    const name = prompt("Name this agent", current.projectCode);
                    if (!name) return;
                    await window.autobot.agents.defFromSession(current.tr.key, { name });
                    refresh();
                  }}
                >save as agent</button>
                <ModelPick tr={current.tr} model={model} />
                {ctxPct != null && (
                  <button
                    className={`compact-btn${ctxPct > 90 ? " due" : ctxPct > 75 ? " warn" : ""}${cooking === "compacting" ? " busy" : ""}`}
                    title={cooking === "compacting" ? "compacting…" : `compact — ${ctxPct}% full`}
                    disabled={cooking === "compacting"}
                    onClick={() => current.tr.send("/compact")}
                  ><CompactIcon /></button>
                )}
                {!working && <span className="idle-tag">idle</span>}
                {working && <button className="stop" onClick={() => current.tr.interrupt()} title="stop">■</button>}
              </div>
              {/* SystemView's fullness meter, verbatim shape — a hairline under the header:
                  how close this conversation is to the context mark. Amber = compact soon,
                  red = compact now. */}
              {ctxPct != null && (
                <div className="meter" title={`context ${Math.round(lastCtx / 1000)}k of ~${Math.round(ctxWindow / 1000)}k — ${ctxPct > 90 ? "compact NOW" : ctxPct > 75 ? "compact soon" : "healthy"}`}>
                  <div
                    className={`meter-fill${ctxPct > 90 ? " due" : ctxPct > 75 ? " warn" : ""}`}
                    style={{ width: `${ctxPct}%` }}
                  />
                </div>
              )}
              <div
                className="agent-feed"
                ref={feedRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
                }}
              >
                {rows.map((ev, i) => {
                  // WHO SAID THIS is three answers, not two (his call: a subscribed
                  // visitor "looks like it's coming from you"). A visitor's line
                  // arrives as a user turn stamped "[name]: …" by the hub, so it
                  // rendered in the human's own bubble — indistinguishable from him
                  // typing. Parse the stamp: the name becomes the attribution and
                  // only the remainder is the message. `from` on the event still
                  // wins when the emitter sets it.
                  const stamped = ev.kind === "user.prompt" && /^\s*\[([^\]\n]{1,40})\]:\s/.exec(ev.text || "");
                  const speaker = ev.from || (stamped ? stamped[1] : null);
                  const vis = speaker && speaker !== "you" && speaker !== current.projectCode;
                  if (ev.kind === "user.prompt") return (
                    <div key={i} className={`msg ${vis ? "msg--agent msg--visitor" : "msg--you"}`}>
                      {vis && <span className="visitor-tag">{speaker}</span>}
                      <Clamp text={stamped ? ev.text.slice(stamped[0].length) : ev.text} />
                      <span className="msg-time">{stamp(ev.ts)}</span>
                    </div>
                  );
                  if (ev.kind === "assistant.text") return (
                    <div key={i} className={`msg msg--agent ${vis ? "msg--visitor" : ""}`}>
                      {vis && <span className="visitor-tag">{ev.from}</span>}
                      <Md text={ev.text} />
                      <span className="msg-time">{stamp(ev.ts)}</span>
                    </div>
                  );
                  if (ev.kind === "assistant.thinking") return (
                    <div key={i} className={`thought ${openTools.has("t" + i) ? "open" : ""}`} onClick={() => toggleTool("t" + i)}>
                      <span className="thought-mark">✳</span>
                      {openTools.has("t" + i) ? ev.text : ev.text.split("\n").find(Boolean)?.slice(0, 90) + "…"}
                    </div>
                  );
                  if (ev.kind === "tool.call") return (
                    <ToolCard key={i} ev={ev} res={resultOf(ev.id)} open={!openTools.has(ev.id)} toggle={() => toggleTool(ev.id)} />
                  );
                  if (ev.kind === "permission.request") return (
                    <div key={i} className="perm">
                      {ev.title}
                      <button onClick={() => current.tr.answerPermission(ev.id, true)}>allow</button>
                      <button onClick={() => current.tr.answerPermission(ev.id, false)}>deny</button>
                    </div>
                  );
                  {/* compaction is a visible event with a receipt — the harness's own
                      numbers, so "did it work?" is never a mystery again */}
                  if (ev.kind === "compaction") {
                    // no postTokens in the metadata → the receipt stays OPEN
                    // ("compacted — from 908k") and the first usage after the
                    // boundary finishes it — the same number the meter snaps to.
                    // "fresh" was a guess; this is the measurement.
                    const post = ev.postTokens ?? (() => {
                      const fi = feed.indexOf(ev);
                      for (let j = fi + 1; j < feed.length; j++)
                        if (feed[j].kind === "usage" && feed[j].contextTokens) return feed[j].contextTokens;
                      return null;
                    })();
                    return (
                      <div key={i} className="compact-mark">
                        <span className="compact-line" />
                        <span className="compact-chip">
                          <CompactIcon />
                          {post != null
                            ? `compacted · ${Math.round((ev.preTokens || 0) / 1000)}k → ${Math.round(post / 1000)}k`
                            : `compacted · from ${Math.round((ev.preTokens || 0) / 1000)}k`}
                          <span className="compact-time">{stamp(ev.ts)}</span>
                        </span>
                        <span className="compact-line" />
                      </div>
                    );
                  }
                  {/* a failed compaction says WHY, in the feed — never a silent drop */}
                  if (ev.kind === "status") return (
                    <div key={i} className="compact-mark failed">
                      <span className="compact-line" />
                      <span className="compact-chip"><CompactIcon /> compaction failed — {ev.compactError || "unknown reason"}</span>
                      <span className="compact-line" />
                    </div>
                  );
                  if (ev.kind === "session.ended") return <div key={i} className="act end">session {ev.reason}</div>;
                  return null;
                })}
                {typing && <div className="msg msg--agent typing"><Md text={typing} /></div>}
                {working && (
                  <div className="sv-status">
                    {cooking || "cooking"}
                    <span className="sv-dots"><i /><i /><i /></span>
                  </div>
                )}
              </div>
              {micOn && (
                <div className="interim">
                  <span className="interim-dot" />
                  {preview || "listening…"}
                </div>
              )}
              <form className="agent-input" onSubmit={send}>
                <textarea
                  ref={taRef}
                  className="agent-textarea"
                  rows={1}
                  value={draft}
                  placeholder={`ask the ${current.projectCode} agent`}
                  spellCheck={false}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(e); }
                  }}
                />
                <button
                  type="button"
                  className={`mic-btn ${micOn ? "on" : ""}`}
                  title={micOn ? "Stop listening" : "Dictate — speech goes into the input"}
                  onClick={toggleMic}
                >🎙</button>
                <button type="submit" className="send-btn" title="Send" disabled={!draft.trim() && !micOn}>
                  <img src={sendIcon} alt="send" />
                </button>
              </form>
            </div>
          )}
    </div>
  );
}
