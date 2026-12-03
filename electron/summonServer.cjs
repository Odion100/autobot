// THE SUMMON TRANSPORT — RFC-083 §2. A tiny local origin the shell owns, so a summoned component
// can live IN the page's DOM without the page ever getting near it.
//
// WHY A SERVER AND NOT A PRELOAD. Measured, twice, before this existed:
//   · a plain tab is constructed with `webPreferences: {}` and that is fixed at construction, so a
//     bridge cannot be injected into a page the shell never prepared for;
//   · an Electron isolated world has NO `customElements`, so the component cannot even be defined
//     there — and `<sv-agent-chat>` is a custom element;
//   · an iframe CAN define custom elements, but its frame has no `require`/`process`/`ipcRenderer`
//     either, because a preload belongs to the WebContents and the tab has none.
// So the frame has to reach the shell over something a plain document already has: HTTP.
//
// THE ORIGIN IS THE SECURITY, NOT THE IFRAME — and this is the part that fails silently, so it is
// made structural rather than remembered. This server listens on its OWN EPHEMERAL PORT, which
// makes it a different origin from any page by construction: there is no code path where a summoned
// frame accidentally ends up same-origin with its host, because the host would have to be served
// from this exact port. (The probe showed a same-origin iframe is fully readable by its host, with
// everything still rendering — the failure leaves no trace at all.)
//
// A TOKEN PER SUMMON. The frame's URL carries an unguessable token; every route refuses without a
// live one. The host page cannot read the token because it cannot read into a cross-origin frame,
// so it cannot impersonate the frame even though it can see that a frame exists.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const VENDOR = path.join(__dirname, "ui", "vendor", "sv-components");
const MIME = { ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".map": "application/json" };

module.exports = function summonServer({ onEvent = () => {} } = {}) {
  const live = new Map(); // token -> { tag, attrs }
  let server = null;
  let port = 0;

  const html = (token, spec) => `<!doctype html>
<html><head><meta charset="utf-8"><title>summoned</title>
<style>
  /* UNCONSTRAINED DURING MEASUREMENT, which is the whole reason the footprint loop does not close.
     The component renders at its NATURAL size here; the shell then decides what to grant, clamping
     at the viewport. A clamp applied HERE would feed the shell's own ceiling back into the number
     it is reading, and the frame would settle one resize late on every open — or oscillate. */
  html, body { margin: 0; padding: 0; width: max-content; height: max-content; background: transparent; }
</style></head>
<body>
<script type="module">
  const TOKEN = ${JSON.stringify(token)};
  const SPEC = ${JSON.stringify(spec)};

  // HOME IS THE SERVER, NEVER 'parent'. A message posted to the parent window is readable by the
  // host page's own JS, which would hand back exactly what the cross-origin boundary is protecting.
  const relay = (type, detail) =>
    fetch("/e/" + TOKEN, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, detail: detail || {} }),
      keepalive: true,
    }).catch(() => {});

  // The three frame-local events the seam is locked on (RFC-083 §2.2). The shim does not interpret
  // them — it carries them. A component the shell has never heard of works the same way.
  for (const type of ["sv:footprint", "sv:drag", "sv:dismiss"])
    addEventListener(type, (e) => relay(type, e.detail), true);

  try {
    await import("/b/" + TOKEN + "/lib.entry.js");
  } catch (e) {
    relay("sv:error", { why: "the component library did not load: " + ((e && e.message) || e) });
    throw e;
  }

  const el = document.createElement(SPEC.tag);
  // 'hosted' is the boundary's system prop: the component renders IN FLOW and delegates position to
  // its host, which is what makes "the frame is the draggable unit" coherent instead of the
  // component and the shell fighting over one position.
  el.setAttribute("hosted", "");
  for (const [k, v] of Object.entries(SPEC.attrs || {}))
    if (v === true) el.setAttribute(k, ""); else if (v != null && v !== false) el.setAttribute(k, String(v));
  document.body.appendChild(el);

  // A FIRST FOOTPRINT WITHOUT WAITING FOR A RESIZE. The boundary emits on change; a component that
  // renders once and never changes would otherwise never report, and the frame would sit at
  // whatever the shell guessed.
  requestAnimationFrame(() => {
    const r = document.body.getBoundingClientRect();
    relay("sv:footprint", { width: Math.ceil(r.width), height: Math.ceil(r.height) });
  });

  window.__summoned = { tag: SPEC.tag, token: TOKEN };
</script>
</body></html>`;

  const send = (res, code, type, body) => {
    res.writeHead(code, {
      "content-type": type,
      // The frame is for the page WE put it in. Nothing here should ever be cached across summons:
      // a token is single-use state, not an asset.
      "cache-control": "no-store",
    });
    res.end(body);
  };

  return {
    async start() {
      if (server) return port;
      server = http.createServer((req, res) => {
        const [, kind, token, ...rest] = (req.url || "").split("?")[0].split("/");
        const entry = token && live.get(token);
        // ONE REFUSAL FOR EVERY BAD CASE — unknown token, dead token, unknown route. A 404 that
        // distinguishes them would be a probe oracle.
        if (!entry) return send(res, 404, "text/plain", "no");

        if (kind === "f") return send(res, 200, "text/html; charset=utf-8", html(token, entry.spec));

        if (kind === "b") {
          // The bundle, served SAME-ORIGIN TO THE FRAME. It lives on disk as file://, which an http
          // document cannot import at all — measured, not assumed.
          const rel = rest.join("/");
          const abs = path.join(VENDOR, rel);
          // Never let a path climb out of the bundle directory.
          if (!abs.startsWith(VENDOR + path.sep)) return send(res, 404, "text/plain", "no");
          return fs.promises
            .readFile(abs)
            .then((buf) => send(res, 200, MIME[path.extname(abs)] || "application/octet-stream", buf))
            .catch(() => send(res, 404, "text/plain", "no"));
        }

        if (kind === "e" && req.method === "POST") {
          let body = "";
          req.on("data", (c) => { body += c; if (body.length > 64_000) req.destroy(); });
          req.on("end", () => {
            let msg = null;
            try { msg = JSON.parse(body); } catch {}
            if (msg && msg.type) { try { onEvent(token, msg.type, msg.detail || {}); } catch {} }
            send(res, 204, "text/plain", "");
          });
          return;
        }

        return send(res, 404, "text/plain", "no");
      });
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      port = server.address().port;
      return port;
    },

    // A summon gets a token; the token IS the capability. Unguessable, and unreadable by the host
    // page because it cannot see into the frame.
    mint(spec) {
      const token = crypto.randomBytes(16).toString("hex");
      live.set(token, { spec });
      return { token, url: `http://127.0.0.1:${port}/f/${token}` };
    },

    // Dropping the token is what makes removal real: the frame's document, its bundle and its event
    // channel all stop answering at once, so a frame that somehow survives in the DOM is inert.
    drop: (token) => live.delete(token),
    has: (token) => live.has(token),
    port: () => port,
    count: () => live.size,
    stop() { try { server && server.close(); } catch {} server = null; },
  };
};
