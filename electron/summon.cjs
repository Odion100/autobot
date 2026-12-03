// SUMMON — RFC-083 §1/§2. Put a catalogued component at the cursor, in any window.
//
// TWO PATHS, DECIDED BY ORIGIN AND NEVER BY THE GESTURE. The right-click is identical and the
// on-screen result is identical; what differs is where the component actually lives:
//
//   · a registered app whose manifest DECLARED `agents`  → in the page, through the bridge it
//     already holds. The origin asked for this; the summon only arrives before the next load would.
//   · anything else                                       → a shell-owned OVERLAY over the tab. The
//     page never receives the bridge, never sees the conversation, and cannot script it.
//
// THE RULE THE WHOLE FEATURE RESTS ON: a summon never grants an origin a capability it did not
// declare. Without it, one right-click on a hostile page would hand that page the user's live agent
// session — read the whole conversation, send as him. That is not a per-page grant, it is a full
// escalation reachable from any page he happens to be reading. The overlay is what buys "anywhere"
// without it.
//
// Why an overlay rather than injecting a preload on demand: `webPreferences` is fixed at
// `WebContentsView` construction and a plain web tab is built with `{}` — there is no object in
// that page to expose through, and recreating the view would reload the page under the cursor and
// lose whatever the user was doing. Measured, not assumed.
const path = require("path");
// REQUIRED LAZILY, so the origin decision below can be tested in plain node. `require("electron")`
// at module scope would make this file unloadable outside a shell, and the one function most worth
// testing — who is entitled to the bridge — needs nothing from Electron at all.
const electron = () => require("electron");

const OVERLAY_URL = `file://${path.join(__dirname, "overlay.html")}`;
const HUB = () => `http://localhost:${process.env.SV_PORT || 3000}/systemview/api`;

// THE LEASE IS A SENSOR CALL AND MUST NEVER BREAK A SUMMON. If the hub is down or predates the
// Presence module, the component still mounts and everything speaks — which is exactly the
// pre-ship behaviour the chat consumer degrades to, so the two halves agree about the absent case
// instead of each inventing one.
async function lease(fn, args) {
  try {
    const res = await fetch(`${HUB()}/Presence/${fn}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ __arguments: args }),
    });
    const raw = await res.text();
    return raw.trimStart().startsWith("{") ? JSON.parse(raw) : null;
  } catch {
    return null; // deliberately silent: a missing arbiter is a degraded feature, not a failed summon
  }
}

// OUR OWN ISOLATED WORLD IN THE HOST PAGE. Measured: an isolated world shares the DOM with the
// page but not its globals, so the frame element can be created and moved from here while the
// page's JS cannot see the code doing it. (It CAN see the element — the DOM is shared — but an
// element it can remove is a nuisance, not an escalation; what it must never reach is inside.)
const WORLD = 0x5f;

module.exports = function summoner({ win, registryCurrent, bounds, server }) {
  // One overlay at a time, per window. Summoning again replaces rather than stacks: two floating
  // chats over one page is a thing nobody asked for and a lease race nobody needs.
  let seq = 0;

  // EVERY LIVE INSTANCE, BOTH KINDS, IN ONE BOOK — and that is the point rather than tidiness. The
  // consumer keys on `holderInstanceId === mine` and genuinely cannot tell an overlay from an
  // in-page mount; it only stays that way if the SHELL reports both the same. An in-page chat that
  // never claimed would be permanently mute next to an overlay that always speaks, and it would
  // look like the lease working.
  const instances = new Map(); // instanceId -> { agentCode, kind, tabId }
  // Every live summoned frame, by token. The token is both the capability and the handle: dropping
  // it at the server and removing the element here are the two halves of one removal.
  const frames = new Map();

  const inWorld = (wc, code) => {
    try { return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]); } catch { return Promise.resolve(null); }
  };

  // THE SHELL CLAMPS WHAT IT GRANTS, never what the component measures. The frame's own document is
  // deliberately unconstrained so the footprint it reports is NATURAL; if the clamp were applied
  // there instead, the shell's ceiling would feed back into the number it is reading and the frame
  // would settle a resize late on every open, or oscillate.
  // NO MINIMUM SIZE, and that is a correction rather than an omission. The first version floored the
  // frame at 80x60, which made a 101x31 button sit in a 101x60 frame — 29px of TRANSPARENT IFRAME
  // below it, lying over the host page and swallowing every click that landed there. An invisible
  // rectangle intercepting input is exactly the bug he reported about the overlay, in miniature, so
  // the frame fits the component exactly and anything else is a floor on his page's usability.
  //
  // The ceiling stays: the shell clamps what it GRANTS so no component can cover a page it was
  // summoned into. It is deliberately not applied where the component measures — see the frame's
  // own stylesheet — or the shell's limit would feed back into the number it is reading.
  const clamp = (f, w, h) => {
    const b = bounds();
    return {
      w: Math.max(0, Math.min(Math.round(w) || 0, b.width - 16)),
      h: Math.max(0, Math.min(Math.round(h) || 0, b.height - 16)),
    };
  };

  // THE HOST-SIDE TRACKER. The frame is sized to its component, so a drag that moves faster than
  // the frame does puts the pointer OUTSIDE it — and from that moment the host page receives the
  // pointer events, not the frame. Without this the drag sticks after a few pixels, intermittently,
  // worse on a fast flick: the kind of bug that reads as jank rather than as a boundary.
  const startDrag = (f) =>
    inWorld(f.wc, `(() => {
      const el = document.getElementById(${JSON.stringify(f.frameId)});
      if (!el) return false;
      if (window.__svDrag) window.__svDrag();
      let off = null;
      const move = (ev) => {
        const r = el.getBoundingClientRect();
        if (!off) off = { x: ev.clientX - r.left, y: ev.clientY - r.top };
        el.style.left = Math.round(ev.clientX - off.x) + "px";
        el.style.top = Math.round(ev.clientY - off.y) + "px";
      };
      // POINTERUP AND BLUR BOTH END IT. A drag that ends because the window lost focus must still
      // tear the tracker down, or the page keeps a listener nobody owns.
      const stop = () => { if (window.__svDrag) window.__svDrag(); };
      addEventListener("pointermove", move, true);
      addEventListener("pointerup", stop, true);
      addEventListener("pointercancel", stop, true);
      addEventListener("blur", stop, true);
      window.__svDrag = () => {
        removeEventListener("pointermove", move, true);
        removeEventListener("pointerup", stop, true);
        removeEventListener("pointercancel", stop, true);
        removeEventListener("blur", stop, true);
        window.__svDrag = null;
      };
      return true;
    })()`).catch(() => {});

  // On end, read the position BACK out of the DOM rather than trusting our own arithmetic: the host
  // tracker moved the element directly, so the shell's record is stale by exactly the part of the
  // drag that happened outside the frame.
  const endDrag = (f) =>
    inWorld(f.wc, `(() => {
      if (window.__svDrag) window.__svDrag();
      const el = document.getElementById(${JSON.stringify(f.frameId)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top) };
    })()`)
      .then((r) => { if (r && typeof r.left === "number") { f.left = r.left; f.top = r.top; place(f).catch(() => {}); } })
      .catch(() => {});

  const place = (f) => {
    const b = bounds();
    f.left = Math.max(0, Math.min(f.left, b.width - f.w));
    f.top = Math.max(0, Math.min(f.top, b.height - f.h));
    return inWorld(f.wc, `(() => {
      const el = document.getElementById(${JSON.stringify(f.frameId)});
      if (!el) return false;
      el.style.left = ${f.left} + "px"; el.style.top = ${f.top} + "px";
      el.style.width = ${f.w} + "px"; el.style.height = ${f.h} + "px";
      return true;
    })()`);
  };
  let beat = null;

  // A LEASE WITHOUT A HEARTBEAT IS A LEASE THAT REAPS ITSELF. The hub promotes away from a holder
  // that goes quiet (that is how a crashed window stops muting everyone), so a live instance that
  // never says anything is indistinguishable from a dead one — after the TTL the lease would churn
  // between instances that are all perfectly fine. Well inside the hub's 45s.
  const startBeat = () => {
    if (beat) return;
    beat = setInterval(() => {
      for (const [id, rec] of instances) if (rec.agentCode) lease("heartbeat", [rec.agentCode, id]);
    }, 15000);
    beat.unref?.();
  };

  // Only a chat pointed at ONE agent has a voice to arbitrate. The multi-agent strip (agent="*")
  // and every non-chat component are outside the lease entirely — claiming for them would invent
  // holders for things that never speak.
  const voiceOf = (spec) => {
    const a = spec && spec.attrs && spec.attrs.agent;
    return typeof a === "string" && a && a !== "*" ? a : null;
  };

  const track = (instanceId, agentCode, kind, tabId = null) => {
    instances.set(instanceId, { agentCode, kind, tabId });
    if (!agentCode) return;
    startBeat();
    lease("mount", [agentCode, instanceId]);
    lease("claim", [agentCode, instanceId]); // it was just summoned: the user is looking at it
  };

  const drop = (instanceId) => {
    const rec = instances.get(instanceId);
    if (!rec) return;
    instances.delete(instanceId);
    if (rec.agentCode) lease("release", [rec.agentCode, instanceId]);
  };


  // DOES THIS ORIGIN ALREADY HOLD THE CAPABILITY? Mirrors the `app:grants` resolver deliberately —
  // same registry, same live read, same origin comparison — so there is one answer to "is this page
  // entitled", not two that can disagree. Absent capabilities mean NONE (RFC-004 §2.1), which is
  // what makes the overlay the default rather than the exception.
  const declares = (tab, cap = "agents") => {
    try {
      if (!tab || tab.kind !== "app" || !tab.appId) return false;
      const app = (registryCurrent() || []).find((a) => a.id === tab.appId);
      if (!app || !app.url) return false;
      const asking = new URL(tab.view.webContents.getURL() || "about:blank");
      if (asking.origin !== new URL(app.url).origin) return false;
      return (Array.isArray(app.capabilities) ? app.capabilities : []).includes(cap);
    } catch {
      return false;
    }
  };

  // Place the overlay near the cursor but never off the edge — a panel half outside the window is
  // one the user cannot read or close.

  return {
    declares,
    isOpen: () => frames.size > 0,

    // A frame lives in the PAGE, so the page's own layout carries it — nothing to reposition when
    // the window resizes. What does need re-checking is that it is still on screen: a window made
    // narrower can leave a frame off the right-hand edge, and `place` clamps it back.
    relayout: () => { for (const f of frames.values()) place(f).catch(() => {}); },

    // THE SENSOR HALF OF THE LEASE (§3): the shell reports what it can see — this instance mounted,
    // took focus, lost it, went away — and the hub decides who speaks. Nothing here asserts a
    // holder, and that separation is the reason the arbiter can outlive this process.

    // THE TRANSFER EDGE, FOR IN-PAGE MOUNTS. An overlay reports its own focus because it is a view
    // with a focus event; a component living inside an app page has none the shell can see — what
    // the shell CAN see is which tab the user switched to. So tab activation is the in-page
    // equivalent of focus, and routing it through the same `claim` is what makes the two kinds
    // indistinguishable downstream.
    noteTabActivated: (tabId) => {
      for (const [id, rec] of instances)
        if (rec.kind === "in-page" && rec.tabId === tabId && rec.agentCode) lease("claim", [rec.agentCode, id]);
    },

    // A closed tab takes its in-page instances with it. Without this the hub would hold them until
    // the TTL expired — correct eventually, and wrong for 45 seconds, which is long enough for the
    // user to open another chat and find it mute.
    noteTabClosed: (tabId) => {
      for (const [id, rec] of [...instances]) if (rec.kind === "in-page" && rec.tabId === tabId) drop(id);
    },

    // ---- THE THREE LOCKED EVENTS (RFC-083 §2.2), arriving over the token'd channel --------------
    // The shim relays them without interpreting; this is where they mean something. A component the
    // shell has never heard of goes through exactly this path.
    onFrameEvent(token, type, detail = {}) {
      const f = frames.get(token);
      if (!f) return false; // idempotent: a dropped frame's last gasp is not an error
      if (type === "sv:footprint") {
        const { w, h } = clamp(f, detail.width, detail.height);
        f.w = w; f.h = h;
        place(f).catch(() => {});
        return true;
      }
      if (type === "sv:drag") {
        if (detail.phase === "start") return void startDrag(f) || true;
        if (detail.phase === "end") return void endDrag(f) || true;
        // A MOVE ONLY COUNTS WHILE THE POINTER IS STILL INSIDE THE FRAME. Once it leaves, the host
        // page receives the pointer events and the host-side tracker takes over — the two are
        // mutually exclusive by construction, which is why they can both write the same style.
        f.left += Math.round(detail.dx || 0);
        f.top += Math.round(detail.dy || 0);
        place(f).catch(() => {});
        return true;
      }
      if (type === "sv:dismiss") return this.dismiss(token);
      return false;
    },

    // REMOVAL, and it has to work without the component's help — see the escape hatch below. This
    // is the whole of it: drop the token (every route dies at once, so a frame that somehow
    // survives is inert) and take the element out of the page.
    dismiss(token) {
      const f = frames.get(token);
      if (!f) return false;
      frames.delete(token);
      try { server && server.drop(token); } catch {}
      drop(`frame-${token}`);
      inWorld(f.wc, `(() => {
        const el = document.getElementById(${JSON.stringify(f.frameId)});
        if (el) el.remove();
        if (window.__svDrag) window.__svDrag();
        return true;
      })()`).catch(() => {});
      return true;
    },

    // THE SHELL'S OWN WAY OUT, which never asks the component anything. `sv:dismiss` is the
    // component REQUESTING removal, so it cannot be the only exit: a component that throws before
    // wiring its handler, or never implements the event, would otherwise be unremovable — which is
    // the bug he actually reported, rebuilt with ceremony.
    dismissForTab(tabId) {
      let n = 0;
      for (const [token, f] of [...frames]) if (f.tabId === tabId) { this.dismiss(token); n += 1; }
      return n;
    },
    liveForTab: (tabId) => [...frames.values()].filter((f) => f.tabId === tabId).length,

    /**
     * @param tab   the tab under the cursor (for the origin decision)
     * @param spec  { tag, attrs } — the catalogued component and its attribute surface
     */
    summon(tab, spec, x = 0, y = 0) {
      if (!spec || !spec.tag) return { ok: false, why: "nothing to summon" };

      if (declares(tab)) {
        // IN-PAGE, for an origin that asked for this. The page already carries svPreload and the
        // library, so placement is RFC-080's own primitive rather than anything invented here —
        // if it cannot do what the summon needs, that is a finding against RFC-080, not new scope.
        const attrs = JSON.stringify(spec.attrs || {});
        const instanceId = `in-page-${++seq}-${Date.now().toString(36)}`;
        const js = `(async () => {
          const { loadAndPlace } = await import("/sv-bundle/place.js").catch(() => ({}));
          if (!loadAndPlace) return { ok: false, why: "the library is not loaded in this page" };
          await loadAndPlace(${JSON.stringify(spec.tag)}, { attrs: ${attrs}, floating: true });
          return { ok: true, where: "in-page" };
        })()`;
        return tab.view.webContents
          .executeJavaScript(js, true)
          .then((r) => {
            // TRACKED ONLY IF IT ACTUALLY MOUNTED. A lease created for a component that failed to
            // place is the stuck-holder case the hub has to reap afterwards — and it would mute a
            // working chat in another window in the meantime.
            if (r && r.ok) track(instanceId, voiceOf(spec), "in-page", tab.id);
            return r || { ok: false, why: "the page did not answer" };
          })
          .catch((e) => ({ ok: false, why: String((e && e.message) || e) }));
      }

      // THE FRAME, for every page that did not declare the capability — which is the common case
      // and therefore the one that has to be good. The component goes into the PAGE'S OWN DOM as a
      // cross-origin iframe: it scrolls with the page, moves when we move it, and dies with the
      // page. The overlay it replaces was a shell-owned view, which is why it outlived every page
      // and belonged to none — his report, and the thing this shape exists to fix.
      if (!server) return { ok: false, why: "the summon transport is not running" };
      const voice = voiceOf(spec);
      const { token, url } = server.mint(spec);
      const frameId = `sv-summoned-${token.slice(0, 8)}`;
      const b = bounds();
      const left = Math.max(8, Math.min(Math.round(x), b.width - 400));
      const top = Math.max(8, Math.min(Math.round(y), b.height - 300));

      frames.set(token, { tabId: tab && tab.id, frameId, wc: tab.view.webContents, left, top, w: 380, h: 520, voice });
      inWorld(tab.view.webContents, `(() => {
        const f = document.createElement("iframe");
        f.id = ${JSON.stringify(frameId)};
        f.src = ${JSON.stringify(url)};
        f.setAttribute("title", "summoned component");
        // A STARTING SIZE, replaced the moment the component reports its footprint. Without one the
        // frame would be 300x150 (the UA default) for a frame and the first paint would be wrong.
        f.style.cssText = "position:fixed;left:${left}px;top:${top}px;width:380px;height:520px;" +
          "border:0;z-index:2147483000;background:transparent;color-scheme:normal;";
        (document.body || document.documentElement).appendChild(f);
        return true;
      })()`).catch(() => {});

      if (voice) track(`frame-${token}`, voice, "frame", tab && tab.id);
      return { ok: true, where: "frame", token, frameId };
    },

  };
};
