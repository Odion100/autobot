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

// `agent` is injected rather than required here so the transport can be tested without a live
// session substrate — and so the ONE place that decides what a summoned frame may reach is this
// file, not a module it happens to import.
module.exports = function summonServer({ onEvent = () => {}, agent = null, dictation = null, voice = null } = {}) {
  const live = new Map(); // token -> { tag, attrs }
  let server = null;
  let port = 0;

  const html = (token, spec) => `<!doctype html>
<html><head><meta charset="utf-8"><title>summoned</title>
<style>
  /* UNCONSTRAINED DURING MEASUREMENT, which is the whole reason the footprint loop does not close.
     The component renders at its NATURAL size here; the shell then decides what to grant, clamping
     at the viewport. A clamp applied HERE would feed the shell's own ceiling back into the number
     it is reading, and the frame would settle one resize late on every open — or oscillate.

     EXCEPT A FILL FRAME. A host that owns the frame's size outright (the Stellar page's chat
     column) mints with { fill: true }: the component FILLS the document instead of being
     measured — max-content there parked the chat at natural width in the frame's left corner
     while the column stood empty (seen in the shot, 2026-12-12). The footprint observer still
     runs and reports the fill size; a fill host simply ignores it. */
  html, body { margin: 0; padding: 0; ${spec && spec.fill ? "width: 100%; height: 100%;" : "width: max-content; height: max-content;"} background: transparent; }
  ${spec && spec.fill ? "body > * { width: 100%; height: 100%; }" : ""}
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

  // THE BRIDGE, SYNTHESISED OVER HTTP — because this frame has no preload and never can: a preload
  // belongs to the WebContents, and the tab that owns this page has none. Measured before it was
  // written. The chat gates on typeof window.systemview.agent.open === "function" and nothing else,
  // so this is the shape that matters.
  const call = (method, ...args) =>
    fetch("/a/" + TOKEN, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method, args }),
    })
      .then((r) => r.json())
      .then((r) => { if (r.error) throw new Error(r.error); return r.value; });

  // ONE STREAM FOR THE FRAME, fanned out by key here. SSE is the only push a plain document already
  // has — no preload, no socket library, no polling — and the chat needs a live transcript or it is
  // a screenshot of a conversation.
  const listeners = new Map(); // key -> Set<cb>
  const stream = new EventSource("/s/" + TOKEN);
  stream.onmessage = (m) => {
    let msg = null;
    try { msg = JSON.parse(m.data); } catch { return; }
    const set = listeners.get(msg && msg.key);
    if (set) for (const cb of set) { try { cb(msg.event); } catch {} }
  };

  // WHAT open() RETURNS IS THE TRANSPORT ITSELF, and this shape is read off the consumer rather
  // than agreed in prose. openAgent, in the installed bundle, does this in order:
  //
  //     let g = await bridge.open({...});   -- g IS the transport, not a descriptor of one
  //     let p = g.initialEvents;            -- the backlog, an ARRAY
  //     if (!Array.isArray(p) && typeof g.history === "function") p = await g.history();
  //
  // So a history ARRAY field matches NEITHER branch and the transcript seeds empty, which is
  // exactly the blank backlog measured here on 2026-12-02. electron/agentsBridge.cjs (the app
  // tab's own bridge, and the reference implementation) says it in one line: initialEvents: history.
  //
  // AND dispose IS THE ONLY UNGUARDED CALL ON IT. Everything optional is reached as
  // t && t.wipeWhiteboard && t.wipeWhiteboard(), but the attach effect's cleanup calls
  // x.current.dispose() flat, so a transport without it throws during teardown, on every
  // dependency change, where nothing is watching.
  //
  // (NO BACKTICKS IN THIS COMMENT. It lives inside the frame document's template literal, and one
  // backtick closes the literal with an error that points somewhere else entirely.)
  const transportFor = (key, initialEvents) => ({
    key,
    initialEvents: Array.isArray(initialEvents) ? initialEvents : [],
    onEvent(cb) {
      let set = listeners.get(key);
      if (!set) listeners.set(key, (set = new Set()));
      set.add(cb);
      return () => set.delete(cb);
    },
    send: (text, images) => call("send", key, text, images),
    interrupt: () => call("interrupt", key),
    answerPermission: (id, allow, message) => call("answerPermission", key, id, allow, message),
    // Read-only, and the chat probes it the moment it attaches so a compaction already counting
    // down is visible rather than arriving as a surprise mid-sentence.
    compactionState: () => call("compactionState", key),
    // The runs the band shows — read-only pair; the mutating run verbs stay off this bridge.
    stripRuns: () => call("stripRuns", key),
    laneRuns: () => call("laneRuns", key),
    // DETACH THIS VIEW. NEVER KILL THE SESSION — the conversation outlives any frame looking at
    // it, and a frame dismissed by the host page must not end a session the user is also holding
    // open in a tab.
    dispose() {
      listeners.delete(key);
      call("dispose", key).catch(() => {});
    },
  });

  window.systemview = {
    agent: {
      sessions: () => call("sessions"),
      async open(opts) {
        const r = await call("open", opts || {});
        return transportFor(r.key, r.initialEvents);
      },
      // The lease rides this frame too, once the hub has the module. Until then null is the honest
      // answer and the consumer's never-heard degrade speaks, which is what both halves agreed.
      presence: { on: () => () => {}, holder: async () => null },
    },
    // DICTATION — the mic works wherever the chat goes. The frame records its own audio (the
    // iframe/overlay is granted the microphone) and the shell transcribes the bytes, same door
    // the chrome uses. Base64 across this bridge because it speaks JSON. The chat's own
    // hostDictation recorder supplies drafts and segment commits on top of this one verb.
    dictation: {
      transcribe: async (bytes, mimeType, opts) => {
        const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
        let b = "";
        for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
        return call("transcribe", btoa(b), mimeType, opts || {});
      },
    },
    // Speech OUT rides the same wire: samples come back base64 (voiceBridge's own shape) and the
    // chat's player decodes them — the frame never does inference.
    voice: {
      status: () => call("voiceStatus"),
      voices: () => call("voiceVoices"),
      speak: (text, opts) => call("voiceSpeak", text, opts || {}),
      stop: () => call("voiceStop"),
      // shared prefs — same voice/speed for a chat scope in every host (shell-persisted)
      prefs: (scope) => call("voicePrefs", scope),
      setPrefs: (scope, patch) => call("voicePrefsSet", scope, patch || {}),
    },
  };

  try {
    await import("/b/" + TOKEN + "/lib.entry.js");
  } catch (e) {
    relay("sv:error", { why: "the component library did not load: " + ((e && e.message) || e) });
    throw e;
  }

  const el = document.createElement(SPEC.tag);
  // 'hosted' is the boundary's system prop: the component renders IN FLOW and delegates position to
  // its host, which is what makes "the frame is the draggable unit" coherent instead of the
  // component and the shell fighting over one position. A FILL frame is the opposite contract —
  // the host owns the size outright and the component fills it — and hosted's natural-box sizing
  // (the chat's 400x560) is exactly what parked the Stellar chat small in a full column, so a
  // fill frame does not set it.
  if (!SPEC.fill) el.setAttribute("hosted", "");
  for (const [k, v] of Object.entries(SPEC.attrs || {}))
    if (v === true) el.setAttribute(k, ""); else if (v != null && v !== false) el.setAttribute(k, String(v));
  document.body.appendChild(el);

  // THE FRAME FOLLOWS ITS DOCUMENT, AND DOES NOT WAIT TO BE TOLD.
  //
  // This measured ONCE, on the first animation frame after mounting. That is correct only for a
  // component whose final size exists by then, and it is the bug Odion reported from the live
  // summon: the chat mounted collapsed, the frame was sized to the little icon, and the panel was
  // clipped with no way to see the conversation. Nothing re-measured, because nothing had to.
  //
  // Measured again later the same way, from the other end: a wrapper added to a live frame grew the
  // document to 164x106 while the only footprint the shell had ever been told was 64x31. One
  // reading, taken at the earliest possible moment, then held forever.
  //
  // So the frame document observes ITSELF. Any component — one that implements the seam, one that
  // does not, one written next year by somebody who never read this — gets a frame that fits,
  // because the measurement is of the document rather than of anyone's cooperation. A component
  // that DOES emit its own footprint still wins: its report is a later event and the shell applies
  // whichever arrived last.
  //
  // NO FEEDBACK LOOP, and this is the reason the stylesheet above is deliberately unconstrained:
  // body is at max-content, which is an INTRINSIC size. The width the shell grants the iframe does
  // not change it, so reading it back cannot feed the shell's own ceiling into the number it is
  // reading. Constrain the body and this observer would oscillate.
  const report = () => {
    const r = document.body.getBoundingClientRect();
    const w = Math.ceil(r.width);
    const h = Math.ceil(r.height);
    if (w === report.w && h === report.h) return; // only on change, or every scroll is a resize
    report.w = w;
    report.h = h;
    relay("sv:footprint", { width: w, height: h });
  };
  requestAnimationFrame(report);
  try {
    // Coalesced to one report per frame: a mount can fire several mutations in a row, and the shell
    // repositioning per mutation is visible as a stutter on open.
    let queued = false;
    new ResizeObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; report(); });
    }).observe(document.body);
  } catch {}

  window.__summoned = { tag: SPEC.tag, token: TOKEN };
</script>
</body></html>`;

  // WHAT A SUMMONED FRAME MAY REACH, and it is deliberately NARROWER than what an app tab gets.
  // A tab's bridge answers about every agent in the shell; a summon was made for ONE, named in its
  // own spec, so this surface only ever answers about that one. A token leaking would leak a single
  // conversation rather than the whole session substrate — and more usefully, a bug here cannot
  // quietly widen into "any frame can read any agent", because the agent is not a parameter.
  const agentOf = (entry) => (entry.spec && entry.spec.attrs && entry.spec.attrs.agent) || null;

  // ONE SUBSCRIPTION PER SESSION KEY, KEYED — not a list of unsubscribe functions.
  //
  // A list looks equivalent and is not. The chat's attach effect re-runs whenever its dependencies
  // change (the permission mode toggling is enough), and each run opens again. With an unkeyed list
  // the old subscription stays live beside the new one and every event arrives twice, then three
  // times — a corruption of the transcript that reads as the agent repeating itself rather than as a
  // leak. Keying makes re-opening idempotent, and gives `dispose` something precise to detach.
  const subscribeKey = (entry, key) => {
    if (!agent.subscribe || !key) return;
    entry.offs = entry.offs || new Map();
    const prev = entry.offs.get(key);
    if (prev) { try { prev(); } catch {} }
    entry.offs.set(key, agent.subscribe(key, (ev) => entry.pushEvent && entry.pushEvent({ key, event: ev })));
  };
  const unsubscribeKey = (entry, key) => {
    const off = entry.offs && entry.offs.get(key);
    if (off) { try { off(); } catch {} entry.offs.delete(key); }
  };

  const callAgent = async (entry, method, args) => {
    if (!agent) throw new Error("no agent substrate");
    const code = agentOf(entry);
    if (!code || code === "*") throw new Error("this frame was not summoned for a single agent");
    entry.keys = entry.keys || new Set();

    if (method === "sessions") {
      // Only this agent's rows. The chat matches projectCode against a live sessionId to decide
      // whether to JOIN rather than start, so this is exactly what it needs and nothing more.
      return (agent.list() || []).filter((r) => r && r.projectCode === code);
    }
    if (method === "open") {
      // THE AGENT IS NOT A PARAMETER. Whatever the frame asks for, it gets the agent its token was
      // minted for — so a compromised frame cannot pivot to another conversation.
      const opts = { ...(args[0] || {}), projectCode: code };
      const s = await agent.open(opts);
      entry.keys.add(s.key);
      // SUBSCRIBE BEFORE READING THE BACKLOG, and the order is the whole point. Subscribing after
      // `history()` leaves a window in which an event is emitted, reaches no stream, and is not yet
      // in the backlog either — it is simply gone, invisibly. This way the worst case is an event
      // that arrives twice (a visible duplicate line) instead of one that arrives never.
      subscribeKey(entry, s.key);
      return { key: s.key, initialEvents: agent.history(s.key) };
    }
    // DICTATION — a capability, not a session verb, so it is not key-gated. The frame recorded
    // its own mic; the shell turns the bytes into text (the same transcriber the chrome's ipc
    // door uses). Absent substrate answers null and the mic reads as absent, never as broken.
    if (method === "transcribe") {
      if (!dictation) return null;
      return dictation(Buffer.from(String(args[0] || ""), "base64"), args[1], args[2] || {});
    }
    // SPEECH OUT, same standing: the shell generates samples, the frame plays them. Absent
    // substrate answers null and the chat's voice reads as unavailable rather than broken.
    if (method === "voiceStatus") return voice ? voice.status() : null;
    if (method === "voiceVoices") return voice ? voice.voices() : [];
    if (method === "voiceSpeak") return voice ? voice.speak(args[0], args[1] || {}) : null;
    if (method === "voiceStop") return voice ? voice.stop() : null;
    if (method === "voicePrefs") return voice && voice.prefs ? voice.prefs(args[0]) : null;
    if (method === "voicePrefsSet") return voice && voice.setPrefs ? voice.setPrefs(args[0], args[1] || {}) : null;
    // Everything else acts on a key, and only on a key THIS frame opened.
    const key = args[0];
    if (!entry.keys.has(key)) throw new Error("not this frame's session");
    if (method === "send") return void agent.send(key, args[1], args[2]) || { ok: true };
    if (method === "interrupt") return agent.interrupt(key);
    if (method === "answerPermission") return agent.answerPermission(key, args[1], args[2], args[3]);
    if (method === "compactionState")
      return agent.compactionState ? agent.compactionState(key) : { ok: false, pending: null };
    // THE RUNS DOOR, read-only — the chat's band reads runs off its transport, and without these a
    // summoned chat wears a permanent amber "runs aren't available on this bridge". Absent on the
    // substrate (a fake, an older shell) answers null, which the band reports honestly.
    if (method === "stripRuns") return agent.stripRuns ? agent.stripRuns(key) : null;
    if (method === "laneRuns") return agent.laneRuns ? agent.laneRuns(key) : null;
    // DETACHING IS NOT KILLING, and this surface has no `kill` on purpose — a frame summoned into
    // an arbitrary page may read and answer a conversation, not end one. The refusal below is what
    // keeps that true: `kill` falls through to "unknown method" like anything else unnamed here.
    if (method === "dispose") { unsubscribeKey(entry, key); return { ok: true }; }
    throw new Error(`unknown method ${method}`);
  };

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

        // THE EVENT STREAM. A chat is useless without one, and SSE is the only push a plain
        // document already has — no preload, no socket library, no polling. One stream per frame;
        // it carries events for the sessions THAT FRAME opened and nothing else.
        if (kind === "s") {
          res.writeHead(200, {
            "content-type": "text/event-stream",
            "cache-control": "no-store",
            connection: "keep-alive",
          });
          res.write(": open\n\n");
          entry.stream = res;
          entry.offs = entry.offs || new Map();
          const push = (ev) => {
            try { res.write(`data: ${JSON.stringify(ev)}\n\n`); } catch {}
          };
          entry.pushEvent = push;
          // A client that goes away must take its subscriptions with it, or the substrate keeps
          // feeding a dead socket for the life of the shell.
          req.on("close", () => {
            for (const off of (entry.offs || new Map()).values()) { try { off(); } catch {} }
            entry.offs = new Map();
            entry.stream = null;
            entry.pushEvent = null;
          });
          return;
        }

        if (kind === "a" && req.method === "POST") {
          let body = "";
          // 12MB, because dictation rides this endpoint now: a spoken segment's audio arrives
          // base64 (~1.3x), and a 256k cap silently killed any clip past a few seconds.
          req.on("data", (c) => { body += c; if (body.length > 12_000_000) req.destroy(); });
          req.on("end", async () => {
            let msg = null;
            try { msg = JSON.parse(body); } catch {}
            if (!msg || !msg.method) return send(res, 400, "application/json", JSON.stringify({ error: "no method" }));
            try {
              // Subscribing is the shell's job and it happens INSIDE the open branch, before the
              // backlog is read — see subscribeKey. It used to happen out here, after callAgent had
              // already returned the history, which left a window where an event belonged to
              // neither the stream nor the backlog.
              const value = await callAgent(entry, msg.method, msg.args || []);
              send(res, 200, "application/json", JSON.stringify({ value }));
            } catch (e) {
              send(res, 200, "application/json", JSON.stringify({ error: String((e && e.message) || e) }));
            }
          });
          return;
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
