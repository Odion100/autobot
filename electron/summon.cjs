// SUMMON — RFC-083 §1/§2, the overlay half rebuilt per the Stellar-mode plan (d-overlay).
//
// TWO PATHS, DECIDED BY ORIGIN AND NEVER BY THE GESTURE. The right-click is identical and the
// on-screen result is identical; what differs is where the component actually lives:
//
//   · a registered app whose manifest DECLARED `agents`  → in the page, through the bridge it
//     already holds. The origin asked for this; the summon only arrives before the next load would.
//   · anything else                                       → a SHELL-OWNED VIEW layered above the
//     tab, loading the summon transport's frame page directly. The page never receives the bridge,
//     never sees the conversation, cannot script it — and cannot even see that it is there.
//
// THE RULE THE WHOLE FEATURE RESTS ON: a summon never grants an origin a capability it did not
// declare. Without it, one right-click on a hostile page would hand that page the user's live agent
// session — read the whole conversation, send as him. That is not a per-page grant, it is a full
// escalation reachable from any page he happens to be reading.
//
// THE SHAPE'S HISTORY, BECAUSE BOTH OF HIS RULINGS HOLD AT ONCE. The first overlay was a
// shell-owned view that belonged to the WINDOW — it survived every navigation, appeared over the
// next tab, and "I can't get rid of it" was his report; the iframe-in-the-page replaced it so a
// summon died with its page. Then the iframe showed its own costs — injection is sometimes
// impossible and always fragile, and a hostile page can remove the element — and his 2026-12-12
// ruling brought the shell-owned view back deliberately: "everything should be able to pop up
// above the page without being in the page… that proves the hovering agent should be able to pop
// up above the page on any page." So this shape is BOTH: a view the shell owns, layered above the
// page, never injected (d-overlay) — with the iframe's exact tab-bound LIFECYCLE (the teardown
// guarantees that killed the first overlay): summoned over one tab, hidden when that tab is not
// active, dead on its navigation, dead with its close, dismissable from the menu with no help from
// the component. Persistence across tabs, if it ever comes, is an explicit choice of his — not a
// default that rebuilds the reported bug.
//
// THE VIEW IS INJECTED (`makeOverlay`), never constructed here: the origin decision and the whole
// teardown contract are tested in plain node, where `WebContentsView` does not exist. main.cjs
// supplies the real factory; a test supplies a recorder.
const path = require("path");
// REQUIRED LAZILY, so the origin decision below can be tested in plain node. `require("electron")`
// at module scope would make this file unloadable outside a shell, and the one function most worth
// testing — who is entitled to the bridge — needs nothing from Electron at all.
const electron = () => require("electron");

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

module.exports = function summoner({ win, registryCurrent, bounds, server, makeOverlay = null }) {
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

  // WHO MOVES A DRAGGED FRAME — AND THE ANSWER IS "ONLY THE COMPONENT'S OWN DELTAS", BECAUSE THE
  // OBVIOUS SECOND MOVER CANNOT FIRE.
  //
  // This used to install a host-side pointer tracker in our isolated world on `phase:"start"`. The
  // reasoning was that the frame is sized to its component exactly, so a drag faster than the frame
  // puts the pointer OUTSIDE it — and from there the host page would receive the pointer events
  // while the frame received nothing, making the drag stick on a fast flick.
  //
  // MEASURED 2026-12-02, and the premise is false. Press inside the frame and move 320px out of it:
  //
  //     host page (our isolated world) : pointermove 0, pointerdown 0, pointerup 0
  //     the frame's own document       : pointermove 8, ALL EIGHT with coordinates outside its box
  //     control, press on the host page: pointermove 5  (so the listener itself was fine)
  //
  // The browser's mouse capture keeps the WHOLE gesture with the frame that received the mousedown.
  // So the host never sees the drag, the tracker could never run, and the frame keeps emitting
  // deltas for the entire drag — including the part outside itself, which is the only part anyone
  // was worried about. The second mover was dead code defending against an impossible failure.
  //
  // Removing it is also the smaller footprint in a page we were only ever lent: no capture-phase
  // pointermove listener in whatever the user happens to be browsing, and no `__svDrag` global.
  //
  // What `start` and `end` are for now is BOOKKEEPING, which is all the seam ever needed them for:
  // the shell is the single mover, so its record cannot go stale, and `end` is where the frame is
  // settled back inside the viewport after a drag that ran at its edge.
  const place = (f) => {
    const b = bounds();
    f.left = Math.max(0, Math.min(f.left, b.width - f.w));
    f.top = Math.max(0, Math.min(f.top, b.height - f.h));
    // The view lives in WINDOW coordinates; f.left/top stay in the tab area's own space (what the
    // clamp and the drag deltas speak), so the area's origin is added at the one place a bound is
    // actually written. The shell is the single mover — this record cannot go stale.
    try {
      f.view.setBounds({ x: Math.round((b.x || 0) + f.left), y: Math.round((b.y || 0) + f.top), width: f.w, height: f.h });
    } catch {}
    return Promise.resolve(true);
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
  // sv-frame takes what it wraps as an ATTRIBUTE, so the menu's single spec becomes the wrapper's
  // spec without the caller knowing which path it took. Everything else rides through untouched —
  // `agent` stays a top-level attribute, which is both what the transport scopes its agent surface
  // by and what sv-frame passes through to the component it mounts.
  const wrapForFrame = (spec) =>
    spec.tag === "sv-frame"
      ? spec // already wrapped: summoning the frame itself is legitimate and must not double-wrap
      : { tag: "sv-frame", attrs: { ...(spec.attrs || {}), component: spec.tag } };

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

    // WHERE A SUMMON WOULD GO, asked BEFORE the gesture. The context menu needs to know whether to
    // offer the entry at all, and it must not re-derive the decision `summon()` makes — two copies
    // of "can this page host one" is how a menu ends up refusing exactly the pages the mechanism was
    // built for. Which is what happened: the menu gated on `declares` alone, written when the
    // overlay was withdrawn and never reopened once the FRAME replaced it, so a plain web page —
    // the common case, and the whole point of §2 — was told it could not host a summoned component
    // while `summon()` would happily have given it one.
    canSummon(tab) {
      if (!tab || !tab.view || !tab.view.webContents) return { ok: false, why: "there is no page here" };
      // An origin that declared the capability already holds the bridge legitimately, so it gets the
      // component mounted directly and needs no transport at all.
      if (declares(tab)) return { ok: true, where: "in-page" };
      // Everything else gets the cross-origin frame, which is what needs the transport running.
      if (!server) return { ok: false, why: "the summon transport is not running" };
      return { ok: true, where: "frame" };
    },
    isOpen: () => frames.size > 0,

    // The view is placed in window coordinates, so a resize (or the dock/panel opening) moves the
    // ground under it — every frame is re-placed, which also clamps one back that a narrower
    // window left off the right-hand edge.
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
      // THE OVERLAY IS TAB-BOUND: visible over its own tab, hidden the moment he looks elsewhere —
      // the first overlay's "it appeared over the next tab" must not come back. Returning to the
      // tab re-raises the view (a tab view added since would otherwise sit above it) and re-claims
      // the voice: the user is looking at it again.
      for (const [token, f] of frames) {
        const mine = f.tabId === tabId;
        try { f.view.setVisible(mine); } catch {}
        if (mine) {
          try { f.view.raise(); } catch {}
          if (f.voice) lease("claim", [f.voice, `frame-${token}`]);
        }
      }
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
        if (detail.phase === "start") { f.dragging = true; return true; }
        if (detail.phase === "end") {
          // Settle inside the viewport. place() clamps, so a drag that ran off the edge comes back;
          // and because the shell is the only thing that ever moved the element, this agrees with
          // the DOM by construction rather than by reading it back.
          f.dragging = false;
          place(f).catch(() => {});
          return true;
        }
        // EVERY MOVE COUNTS, INCLUDING THE ONES WHOSE POINTER IS OUTSIDE THE FRAME. Mouse capture
        // keeps the gesture with the frame that received the mousedown (measured above), so these
        // keep arriving for the whole drag and are the only mover there is.
        f.left += Math.round(detail.dx || 0);
        f.top += Math.round(detail.dy || 0);
        place(f).catch(() => {});
        return true;
      }
      if (type === "sv:dismiss") return this.dismiss(token);
      return false;
    },

    // REMOVAL, and it has to work without the component's help — see the escape hatch below. This
    // is the whole of it: drop the token (every route dies at once, so a view that somehow
    // survives is inert) and destroy the view.
    dismiss(token) {
      const f = frames.get(token);
      if (!f) return false;
      frames.delete(token);
      try { server && server.drop(token); } catch {}
      drop(`frame-${token}`);
      try { f.view.destroy(); } catch {}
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

      // THE OVERLAY, for every page that did not declare the capability — which is the common case
      // and therefore the one that has to be good. A shell-owned view loads the transport's frame
      // page directly: above the page, never in it — the page cannot see it, cannot remove it,
      // and pages that refuse injection host it exactly as well as any other (d-overlay). The
      // LIFECYCLE stays the iframe's: tab-bound, torn down by the shell on nav/close/menu, so the
      // first overlay's "I can't get rid of it" cannot return (see the header).
      if (!server) return { ok: false, why: "the summon transport is not running" };
      if (!makeOverlay) return { ok: false, why: "no overlay host — the shell did not supply one" };
      const voice = voiceOf(spec);
      // EVERY FRAMED SUMMON IS WRAPPED, so the chrome never depends on the component. Odion's
      // redirect, after summoning the chat and getting a frame sized to its collapsed icon that
      // dragged the bot around INSIDE itself: "The chat shouldn't have to hand it a drag. There
      // needs to be a draggable frame for injection, in general." sv-frame carries the handle, the
      // close and the footprint; the component inside renders and emits nothing.
      //
      // WRAPPED HERE AND NOT IN THE MENU, which is the whole reason this is not one line in the
      // caller: the menu mints ONE spec for both paths, and only this path can consume the seam.
      // sv-frame emits its three events on `window` with no emitter identity in the detail — which
      // is unambiguous in a frame, because the iframe IS the isolation and holds one component per
      // document, and ambiguous in a page, where two summons would be indistinguishable. So the
      // in-page path keeps RFC-080's anchored placement and this one wraps. The decision follows
      // the seam's scope rather than a preference.
      const framed = wrapForFrame(spec);
      const { token, url } = server.mint(framed);
      const b = bounds();
      const left = Math.max(8, Math.min(Math.round(x), b.width - 400));
      const top = Math.max(8, Math.min(Math.round(y), b.height - 300));

      const view = makeOverlay(url);
      const f = { tabId: tab && tab.id, view, left, top, w: 380, h: 520, voice };
      frames.set(token, f);
      // A STARTING SIZE, replaced the moment the component reports its footprint — without one the
      // view would paint at zero and the first frame would be wrong.
      place(f).catch(() => {});
      // An overlay view HAS a focus event, which is the claim edge in-page mounts lack.
      try { if (view.onFocus && voice) view.onFocus(() => lease("claim", [voice, `frame-${token}`])); } catch {}

      if (voice) track(`frame-${token}`, voice, "frame", tab && tab.id);
      return { ok: true, where: "frame", token };
    },

    // THE SHELL'S OWN RECORD of a frame's geometry — the single mover's book, exposed so a smoke
    // can assert where a frame IS without reaching into a page that no longer holds it.
    frameBounds(token) {
      const f = frames.get(token);
      return f ? { left: f.left, top: f.top, w: f.w, h: f.h, tabId: f.tabId } : null;
    },

  };
};
