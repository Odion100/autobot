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

module.exports = function summoner({ win, registryCurrent, bounds }) {
  // One overlay at a time, per window. Summoning again replaces rather than stacks: two floating
  // chats over one page is a thing nobody asked for and a lease race nobody needs.
  let open = null;
  let seq = 0;

  const destroy = () => {
    if (!open) return;
    const { view, instanceId, agentCode } = open;
    open = null;
    if (agentCode) lease("release", [agentCode, instanceId]);
    try { win.contentView.removeChildView(view); } catch {}
    try { view.webContents.destroy(); } catch {}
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
  const place = (view, x, y, w = 420, h = 560) => {
    const b = bounds();
    const left = Math.max(8, Math.min(Math.round(x) + 12, b.width - w - 8));
    const top = Math.max(8, Math.min(Math.round(y) + 12, b.height - h - 8));
    view.setBounds({ x: b.x + left, y: b.y + top, width: w, height: h });
  };

  return {
    declares,
    isOpen: () => !!open,
    close: destroy,

    // Keep the overlay where it belongs when the window changes shape. Without this it stays at the
    // old coordinates and reads as a bug in the component rather than in its host.
    relayout: () => { if (open) place(open.view, open.x, open.y, open.w, open.h); },

    // THE SENSOR HALF OF THE LEASE (§3): the shell reports what it can see — this instance mounted,
    // took focus, lost it, went away — and the hub decides who speaks. Nothing here asserts a
    // holder, and that separation is the reason the arbiter can outlive this process.
    noteMounted: (agentCode) => {
      if (!open || !agentCode) return;
      open.agentCode = agentCode;
      lease("mount", [agentCode, open.instanceId]);
      lease("claim", [agentCode, open.instanceId]); // it was just summoned: the user is looking at it
    },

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
        const js = `(async () => {
          const { loadAndPlace } = await import("/sv-bundle/place.js").catch(() => ({}));
          if (!loadAndPlace) return { ok: false, why: "the library is not loaded in this page" };
          await loadAndPlace(${JSON.stringify(spec.tag)}, { attrs: ${attrs}, floating: true });
          return { ok: true, where: "in-page" };
        })()`;
        return tab.view.webContents
          .executeJavaScript(js, true)
          .then((r) => r || { ok: false, why: "the page did not answer" })
          .catch((e) => ({ ok: false, why: String((e && e.message) || e) }));
      }

      // OVERLAY, for everything else — which is the common case and must therefore be the good one.
      destroy();
      const view = new (electron().WebContentsView)({
        webPreferences: {
          preload: path.join(__dirname, "overlay-preload.cjs"),
          contextIsolation: true,
          sandbox: false,
        },
      });
      const instanceId = `overlay-${++seq}-${Date.now().toString(36)}`;
      // THE SPEC IS SET BEFORE THE LOAD, not after. The overlay page asks for it SYNCHRONOUSLY as
      // its module script runs, so a spec assigned after `loadURL` arrives too late and the page
      // renders its own "nothing was specified" failure — which looks like a broken component.
      open = { view, instanceId, agentCode: null, spec, x, y, w: 420, h: 560 };
      win.contentView.addChildView(view);
      // Transparent so the panel's own rounded corners and shadow sit over the page rather than on
      // an opaque rectangle. (This is a VIEW property — `transparent` is a BrowserWindow option and
      // means nothing in webPreferences.)
      try { view.setBackgroundColor("#00000000"); } catch {}
      place(view, x, y, open.w, open.h);
      view.webContents.loadURL(OVERLAY_URL);
      // Focus and blur are the lease's attention signal. A blur does NOT release — the lease
      // follows attention between OPEN instances, and a chat the user looked away from is still
      // open and still the only one that should speak if nothing else claimed it.
      view.webContents.on("focus", () => { if (open && open.agentCode) lease("claim", [open.agentCode, open.instanceId]); });
      view.webContents.on("destroyed", () => { if (open && open.view === view) destroy(); });
      return { ok: true, where: "overlay", instanceId };
    },

    // The spec the overlay page asks for synchronously as it loads.
    specFor: (wc) => (open && open.view.webContents === wc ? open.spec || null : null),
    setSpec: (spec) => { if (open) open.spec = spec; },
  };
};
