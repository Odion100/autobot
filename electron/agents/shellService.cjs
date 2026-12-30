// THE SHELL AS A SERVICE — the window's own state, served through the front door.
//
// Everything else in `electron/agents/` is an MCP server: tools for the session running inside this
// shell, carrying that session's identity. This file is the other kind of door, and it exists
// because of a gap the proof doctrine kept hitting: **a saved spec can only call a service method.**
// An agent-facing MCP tool cannot be a claim's living spec — nothing but an agent can press it — so
// every claim about what the WINDOW does had to be defended by jsdom, one altitude below the thing
// it claimed.
//
// So the shell hosts a SystemLynx service IN THIS PROCESS. In-process is the whole point: a separate
// `node` has no `BrowserWindow` and no `webContents`, which is why `systemview/service.js` (ping,
// echo, info) could never grow into this. These methods close over the live window.
//
// AND THE SAME MODULES ARE PUBLISHED AS MCP TOOLS, through SystemLynx's mounted MCP server — one
// artifact, two readers: `::test[AutobotShell.Window.read]` for a claim's defence, and an HTTP MCP
// endpoint for an agent that is not this session (another agent, another machine, eventually a
// visiting one). Publication is DECLARED, never inferred: a method is a tool only when it has a
// schema AND `expose` names it, which is why no evaluation verb is on the MCP face below.
//
// READ-ONLY TOWARD HIS PAGES, DELIBERATELY — with TWO decided exceptions, neither of which touches
// a page he is using. Nothing here clicks, navigates, reloads or writes INTO A PAGE HE IS USING.
// The window is his instrument; a door that could take it is not a proof door.
// `executeJavaScript` is used INTERNALLY to read the page and is never exposed — and every
// selector crosses that boundary as a JSON argument, never interpolated into the script body. The
// exceptions: RFC-084's staging verb (Automation.pane OPENS a new tab in the second pane for the
// automated browser — a surface beside his work) and RFC-105's Console.run, which evaluates agent
// scripts ONLY into shell-owned HIDDEN console contexts — never a tab, never visible, never a page
// he has open. Neither is published as an MCP tool.
const path = require("path");

const docs = require("./docs.cjs");
const concepts = require("./concepts.cjs");
const geometry = require("./geometry.cjs");
const vectors = require("../apps/vectors.cjs");

const PORT = Number(process.env.AUTOBOT_SHELL_SERVICE_PORT) || 6110;
const HUB = process.env.SYSTEMVIEW_HOST || "http://localhost:3000/systemview/api";
const ROOT = path.resolve(__dirname, "..", "..");
const SERVICE_ID = "AutobotShell";

// A reader's answer is capped. A selector that matches `body` should not hand back a megabyte of
// markup — the cap is stated in the answer (`truncated`) rather than silently applied, because a
// truncated read that looks complete is the same lie a stale surface tells.
const MAX_NODES = 40;
const MAX_TEXT = 2000;

/**
 * @param deps.tabsNow  () => the shell's tab list, already in its reporting shape
 * @param deps.webContentsFor (appId) => the live webContents for that app's tab, or null
 */
// THE CONCEPT SET'S PUBLISHED FRONT — G-109. Until this existed, every spec about the concept
// store pressed `Autobot.Test.concept*`: transcription doors that `createRequire` the module
// directly, so a green bought the MODULE's behaviour and the published surface agents actually
// call was covered by a node suite only. The owner's ruling that started it: *"is it legitimate
// that we have to create a wrapper — why aren't we able to reach these methods without one?"*
//
// MOUNTED HERE AND NOT BESIDE, for the reason `Docs` states three definitions up: calls arrive
// through this service's own front door, so whatever middleware and auth apply to an agent apply
// identically to a spec. The precedent is in this file rather than only in systemview's service.
//
// READ-ONLY BY CONSTRUCTION, and that is the whole answer to the identity constraint the gap
// names. On the MCP face `by=` and the scope ladder are stamped by the harness from the SESSION —
// the verb's schema has no `by` parameter at all, which RFC-091 proved at the dial log. A service
// face takes identity as explicit input, so the honest move is not to make identity assertable
// here: it is to put nothing on this face that needs one. Every writer stays off — `save`,
// `merge`, `reindex`, `write`, `logDial`, and both halves of the hold — so there is no `by` to
// assert and no per-agent state to reach. A spec names a SCOPE because a spec asserts about a
// named scope; that is an argument, not an identity.
//
// AND THE NOTES HALF IS NOT HERE AT ALL, same line `Docs` draws: notes are agent-scoped lessons
// and an HTTP endpoint has no session behind it. Concepts are the shared, referenceable half —
// the ladder's own rule is that references flow up — which is what makes them publishable where a
// note is not.
const Concepts = {
  // Existence is a LOOKUP, not a search: a name resolves or it refuses by name.
  async exists({ id, scope } = {}) {
    try {
      const hit = concepts.lookup({ id, scope });
      return { ok: true, found: !!hit.found, said: hit.said || null, nearest: hit.nearest || [], concept: hit.found ? hit.concept : null };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // A scope answers COMPLETE — not a sample and not a ranked subset.
  async inScope({ scope } = {}) {
    try {
      // PASSED THROUGH, NOT RE-SHAPED. `enumerate` already answers `{ok, scope, count, concepts}` and
      // refuses a malformed scope with its own `why` — wrapping that in a second envelope nested the
      // whole answer under `concepts` and dropped its count, which a probe caught before any
      // assertion was written against it. A front re-deriving what the store already states is the
      // same second-implementation fault a harness commits when it recomputes a join.
      return concepts.enumerate({ scope });
    } catch (err) {
      return { ok: false, scope: scope || null, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // One address, with every relation into AND out of it — an edge is written once and reads from both ends.
  async at({ ref } = {}) {
    const given = String(ref || "");
    try {
      // TWO STEPS, AND THE SECOND IS THE ONE THIS DOOR EXISTS FOR. `resolveRef` PARSES an address —
      // it answers `{id, scope}` for anything well-formed and never asks whether a concept is there.
      // The first version of this method returned that address AS the concept, so
      // `concept:system:no-such-thing` came back `resolved: true` carrying an id, a scope and no
      // body: a dead pointer wearing a hit, which is the exact failure the address grammar exists to
      // make impossible. Caught by writing this method's own proof, which is the third time in this
      // arc a claim's spec has turned up the defect the claim was about.
      // `resolveConcept`, not `resolveRef` — the two-step is STRUCTURAL now rather than remembered.
      // This method is where the distinction was learned the expensive way, and a consumer's reading
      // of the same root is why it moved into the store: `resolveRef` had produced a false RED at
      // `pointers.cjs` and a false CLEAN here, from one fact that was written down in a comment and
      // did not reach the next caller. A caller that wants a CONCEPT now asks for one.
      const r = concepts.resolveConcept(given);
      if (!r.found) return { ok: true, resolved: false, ref: given, ...(r.address ? { address: r.address } : {}), said: r.said, nearest: r.nearest || [] };
      const rels = concepts.relations(r.at);
      return { ok: true, resolved: true, ref: given, address: r.address, concept: r.concept, out: rels.out || [], in: rels.in || [] };
    } catch (err) {
      return { ok: false, ref: given, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // Ask the BODIES, never the names.
  async ask({ question, scope, ladder = false, limit = 5 } = {}) {
    if (!question || typeof question !== "string") return { ok: false, error: "question is required" };
    try {
      const out = await concepts.ask({ question, scope, ladder: !!ladder, limit: Math.max(1, Math.min(20, Number(limit) || 5)) });
      return { ok: true, question, ...out };
    } catch (err) {
      // "COULD NOT ASK" IS NOT "NOTHING ANSWERS", the store's own scar — an empty list here would
      // read as a coverage finding and license an agent to go and write a concept that exists.
      return { ok: false, question, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // The INSTRUMENT — named findings rather than pairs to interpret. It decides nothing.
  async findings({ scope, scopes, min } = {}) {
    try {
      return { ok: true, ...geometry.findings({ scope, scopes, ...(min === undefined ? {} : { min }) }) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // The raw converging reading beneath the findings — pairs and their scores.
  async converging({ scope, scopes, min } = {}) {
    try {
      return { ok: true, ...concepts.converging({ scope, scopes, ...(min === undefined ? {} : { min }) }) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // Does an ADDRESS parse, and does anything LIVE THERE — two facts, reported apart, because they
  // are not the same question and the door is named after the one people assume.
  //
  // THERE IS NO `resolved` FIELD ON PURPOSE. `resolveRef` is an address PARSER — it answers
  // well-formed-or-null and never touches the registry — so a door reporting `resolved: !!at` says
  // TRUE for `concept:system:NOSUCHCONCEPT`, which is a false clean of exactly the kind G-108 was
  // filed about. Caught by calling this door's first draft rather than by reading it. A single word
  // covering both facts is the defect; naming them `parsed` and `found` is the fix, and a renamed
  // field is safer than a field whose meaning changed quietly.
  //
  // On a miss it carries what `lookup` carries — the nearest names and the scopes they sit in — so a
  // dead pointer is answered the way `exists` answers one rather than with a bare false.
  async resolve({ ref, scope } = {}) {
    try {
      const at = concepts.resolveRef(ref, scope);
      if (!at) return { ok: true, parsed: false, found: false, ref: ref || null, scope: scope || null, at: null, address: null };
      const hit = concepts.lookup({ id: at.id, scope: at.scope });
      return {
        ok: true,
        parsed: true,
        found: !!hit.found,
        ref: ref || null,
        scope: scope || null,
        at,
        address: concepts.addressOf(at),
        concept: hit.found ? hit.concept : null,
        said: hit.said || null,
        nearest: hit.near || hit.nearest || [],
      };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
  // What is actually IN the derived space — the record kinds and their counts, with no vectors and
  // no judgement about them. The registry is truth and the space is derived, so this is how a reader
  // checks the derivation without being handed the derivation's contents.
  async space() {
    try {
      const inv = vectors.records(concepts.COLLECTION());
      const kinds = {};
      for (const r of inv.records) {
        const k = (r.meta && r.meta.kind) || "none";
        kinds[k] = (kinds[k] || 0) + 1;
      }
      return { ok: true, collection: inv.collection, total: inv.count, kinds, kindsPresent: Object.keys(kinds).sort() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err).slice(0, 300) };
    }
  },
};

// THE EXPOSED NAMES, as DATA rather than as a literal inside the serve call — so a spec can assert
// what this face publishes instead of a reader grepping for it. The property that matters is a
// NEGATIVE one and a list buried in a function call cannot carry it: every writer the store exports
// is absent here because it is absent from the module above, and that absence is the design.
const CONCEPT_FACE = ["exists", "inScope", "at", "ask", "findings", "converging", "resolve", "space"];

module.exports = function startShellService({ tabsNow, webContentsFor, openAutomationPane, consoleRun } = {}) {
  const tabs = typeof tabsNow === "function" ? tabsNow : () => [];
  const wcFor = typeof webContentsFor === "function" ? webContentsFor : () => null;

  // THE ONE PLACE THE PAGE IS TOUCHED. `fn` is a function serialized to source and handed its
  // arguments as JSON — so a selector carrying a quote is data, never code. Returns an honest shape
  // when there is no window rather than throwing into the service.
  async function inPage(app, fn, args = []) {
    const wc = wcFor(app);
    if (!wc || wc.isDestroyed()) return { open: false, app, error: `no open ${app} tab in this shell` };
    try {
      const value = await wc.executeJavaScript(`(${fn.toString()}).apply(null, ${JSON.stringify(args)})`, true);
      return { open: true, app, ...value };
    } catch (err) {
      // The page refusing is a fact about the page, not an outage of this service.
      return { open: true, app, error: String((err && err.message) || err).slice(0, 300) };
    }
  }

  const Window = {
    // What this shell has open right now. The shell is the only thing that can answer honestly —
    // every other surface is reporting what it was last told.
    async tabs() {
      const list = tabs();
      return { ok: true, count: list.length, tabs: list };
    },

    // READ THE LIVE DOM. The defence a window-altitude claim could never have: not jsdom, not a
    // mock — the rendered page in the window he is looking at.
    async read({ selector, app = "systemview", limit = 10 } = {}) {
      if (!selector || typeof selector !== "string") return { ok: false, error: "selector is required" };
      const cap = Math.max(1, Math.min(MAX_NODES, Number(limit) || 10));
      const res = await inPage(
        app,
        (sel, n, maxText) => {
          const found = Array.from(document.querySelectorAll(sel));
          return {
            found: found.length,
            truncated: found.length > n,
            nodes: found.slice(0, n).map((el) => ({
              tag: el.tagName.toLowerCase(),
              className: typeof el.className === "string" ? el.className : "",
              text: (el.textContent || "").trim().slice(0, maxText),
              hidden: !!(el.offsetParent === null && getComputedStyle(el).display === "none"),
            })),
          };
        },
        [selector, cap, MAX_TEXT],
      );
      return { ok: !res.error, selector, ...res };
    },

    // ── THE READ LINE — the one DECLARED exception to read-only (his call, 2026-10-28) ─────────
    // These three speak and never click: they feed the window's own speech queue (`sv:read`,
    // src/molecules/SpeakReply/readLine.js in systemview), where the now-playing item drives the
    // spotlight, the scroll and the bot standing beside what is being read. Built for the
    // how-we-work tour and deliberately general: anything on the page can be read aloud without
    // landing a word in the chat. The text is resolved AT SPEAK TIME in the page, so what is
    // spoken is what the page says at that moment — this door hands over pointers, never copies.
    async enqueueRead({ items, follow, projectCode, app = "systemview" } = {}) {
      if (!Array.isArray(items) || !items.length) return { ok: false, error: "items is required — [{selector}|{text}, …]" };
      const clean = items
        .map((raw) => (typeof raw === "string" ? { selector: raw } : raw || {}))
        .filter((it) => (it.selector && typeof it.selector === "string") || (it.text && typeof it.text === "string"))
        .map((it) => ({ selector: it.selector, text: it.text, say: it.say }));
      if (!clean.length) return { ok: false, error: "no usable items — each needs a selector or a text" };
      const res = await inPage(
        app,
        (detail) => {
          if (!window.__svReadLine) return { queued: 0, error: "the read line is not installed in this page" };
          window.dispatchEvent(new CustomEvent("sv:read", { detail }));
          return { queued: detail.items.length };
        },
        [{ items: clean, follow: follow || undefined, projectCode: projectCode || undefined }],
      );
      return { ok: !res.error, ...res };
    },

    // Where the line stands — who is being read and who is waiting. Poll it to pace a tour:
    // an empty answer is the drain.
    async readState({ app = "systemview" } = {}) {
      const res = await inPage(app, () => {
        if (!window.__svReadLine) return { error: "the read line is not installed in this page" };
        return { line: window.__svReadLine.view() };
      });
      return { ok: !res.error, ...res };
    },

    // Stop everything and empty the line — the brake. He speaks, this fires.
    async stopRead({ app = "systemview" } = {}) {
      const res = await inPage(app, () => {
        if (!window.__svReadLine) return { error: "the read line is not installed in this page" };
        window.__svReadLine.clear();
        return { stopped: true };
      });
      return { ok: !res.error, ...res };
    },

    // Just the number. Cheaper than `read` and it is what most assertions actually want: "is there
    // exactly one `no spec` chip on this document".
    async count({ selector, app = "systemview" } = {}) {
      if (!selector || typeof selector !== "string") return { ok: false, error: "selector is required" };
      const res = await inPage(app, (sel) => ({ found: document.querySelectorAll(sel).length }), [selector]);
      return { ok: !res.error, selector, ...res };
    },

    // IS THE WINDOW RUNNING THE CODE ANYBODY JUST BUILT? The window self-updates but HOLDS the swap
    // until it costs him nothing (a hidden tab, or 90s idle) — correct behaviour that reads exactly
    // like a stale bundle, and the confusion once cost him his tabs six times in one session. This
    // makes the hold OBSERVABLE: what the page is running, what the server is serving, and whether
    // a swap is therefore waiting. Nothing here causes one.
    async bundle({ app = "systemview" } = {}) {
      const res = await inPage(app, async () => {
        const running = {
          js: Array.from(document.querySelectorAll("script[src]")).map((s) => s.src.split("/").pop()),
          css: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.href.split("/").pop()),
        };
        let served = null;
        try {
          const r = await fetch("/asset-manifest.json", { cache: "no-store" });
          const m = await r.json();
          const files = m && m.files ? m.files : {};
          served = {
            js: String(files["main.js"] || "").split("/").pop() || null,
            css: String(files["main.css"] || "").split("/").pop() || null,
          };
        } catch (e) {
          served = { error: String((e && e.message) || e).slice(0, 160) };
        }
        const holding =
          !!served && !served.error && !!served.js && !running.js.includes(served.js);
        return { running, served, holding };
      });
      return { ok: !res.error, ...res };
    },
  };

  // THE DOCUMENTATION HALF OF THE STORE, and only that half. Notes are agent-scoped lessons —
  // `context.search` takes the session's allowed scopes precisely so one agent cannot read
  // another's — and an HTTP endpoint has no session behind it. So an unauthenticated door must
  // never reach them. The corpora are the shared, retrievable half; this is what lets a claim about
  // retrieval ("`context("proof doctrine")` answers with the chapter") carry a real spec instead of
  // a note saying it was checked once by hand.
  const Docs = {
    async search({ q, corpus, source, limit = 5 } = {}) {
      if (!q || typeof q !== "string") return { ok: false, error: "q is required" };
      try {
        const hits = await docs.search({ q, corpus, source, limit: Math.max(1, Math.min(20, Number(limit) || 5)) });
        const list = Array.isArray(hits) ? hits : (hits && hits.results) || [];
        return {
          ok: true,
          q,
          count: list.length,
          hits: list.map((h) => ({
            corpus: h.corpus || h.collection || null,
            source: h.source || null,
            heading: h.heading || h.headingPath || null,
            score: typeof h.score === "number" ? Number(h.score.toFixed(3)) : null,
            text: String(h.text || h.chunk || "").slice(0, 600),
          })),
        };
      } catch (err) {
        // "COULD NOT SEARCH" IS NOT "NO HITS" — the store's own scar, and it applies to every
        // caller. An empty list would read as "nothing is written down", which licenses an agent to
        // proceed on a guess.
        return { ok: false, q, error: String((err && err.message) || err).slice(0, 300) };
      }
    },
    async corpora() {
      try {
        return { ok: true, corpora: docs.corpora().map((c) => ({ name: c.name, kind: c.kind, root: c.root })) };
      } catch (err) {
        return { ok: false, error: String((err && err.message) || err).slice(0, 200) };
      }
    },
  };

  let app = null;
  try {
    const { createApp, createMCPServer } = require("systemlynx");

    // ── G-20: ARBITRARY WRITE THROUGH A NAMESPACE, GATED HERE UNTIL THE FIX SHIPS ──────────────
    // `SystemViewModule.saveDoc` builds its path as `${specs}/docs/${getName(namespace)}.md`, and
    // `utils.getName` returns the caller's `serviceId`/`moduleName`/`methodName` with NO
    // sanitisation — so a namespace of `{ moduleName: "../../../../tmp/PWNED" }` writes outside
    // the root. Reproduced 2026-12-01 against the PUBLISHED 2.24.0 this repo installs; the file
    // landed, intact, no error. `fileProviders.safeResolve` is clean and does not cover this path.
    //
    // THIS MOUNT IS WHY IT IS OURS TO GATE. The plugin is mounted below into the shell's own
    // express app with `root: ROOT` and served on the whitelisted AutobotShell port, so
    // `Plugin.saveDoc` is one localhost POST away from writing anywhere this user can write.
    // (No CORS headers are installed — a custom app opts out — so a page cannot reach it, but any
    // local process can.)
    //
    // PATCHED BEFORE THE PLUGIN IS REQUIRED, deliberately: `SystemViewModule` does
    // `const { getName } = require("./utils")` at load, so the destructure takes whatever is on
    // the exports object at that moment. Patch after, and the module keeps the original.
    //
    // The rule mirrors the real fix (systemview-plugin 2.24.2, source-only at time of writing):
    // every present segment must be a plain identifier, so `Service.Module.method` passes and
    // anything carrying a separator or a dot-dot is refused before a path is built.
    // REMOVE THIS once 2.24.2+ is installed and the reproduction refuses against the real fix.
    const svUtils = require("systemview-plugin/utils.js");
    if (!svUtils.__g20Gated) {
      const SAFE_SEGMENT = /^[A-Za-z0-9_$-]+$/;
      const realGetName = svUtils.getName;
      svUtils.getName = (namespace = {}) => {
        for (const key of ["serviceId", "moduleName", "methodName"]) {
          const v = namespace && namespace[key];
          if (v == null || v === "") continue;
          if (!SAFE_SEGMENT.test(String(v)))
            throw new Error(`autobot: unsafe ${key} in namespace — refused before a path was built (G-20)`);
        }
        return realGetName(namespace);
      };
      svUtils.__g20Gated = true;
    }

    const plugin = require("systemview-plugin");

    app = createApp();
    app.module("Window", Window);
    app.module("Docs", Docs);
    app.module("Concepts", Concepts);
    // RFC-084 slice 7 — the staging write, served but NOT exposed as an MCP tool. The engine's
    // Automation service calls this to put the automated browser in a pane; the engine then
    // attaches to that tab over CDP, and both hands are on one live page.
    if (typeof openAutomationPane === "function")
      app.module("Automation", {
        async pane({ url } = {}) {
          return await openAutomationPane({ url });
        },
      });
    // RFC-105 — THE CONSOLE. Agent scripts run in a shell-owned HIDDEN page context that holds the
    // partition's real sessions: REPL scope between calls, console capture, a stated timeout, a
    // stated cap, and (slice 2) use() clients whose every call is echoed as the wire received it.
    // Served through the service face — the systemview MCP's `console` verb is a thin client to
    // exactly this method — and deliberately NOT exposed on the shell-mcp face below: the
    // no-evaluation rule there is about his window, and the cheapest way to keep that rule
    // readable is to keep every evaluation verb off that face entirely.
    if (typeof consoleRun === "function")
      app.module("Console", {
        async run({ script, origin, fresh, timeout } = {}) {
          return await consoleRun({ script, origin, fresh, timeout });
        },
      });

    // MOUNTED on the service, not standing beside it: calls arrive through this service's own front
    // door, so middleware and auth apply to the agent exactly as to the spec.
    const mcp = createMCPServer(app);
    mcp.schema("Window", {
      tabs: {
        description:
          "What the autobot shell has open right now — every tab's kind, title, URL and loading state. " +
          "Use it to find out whether an app is open at all before trying to read its page.",
        input: {},
        required: [],
      },
      read: {
        description:
          "Read matching elements out of a LIVE app window in the shell — tag, class, trimmed text and whether " +
          "the node is hidden. This is the real rendered page, not a test renderer, so use it to confirm that " +
          "something actually drew: a badge, a row, a chip, an empty state. Read-only.",
        input: {
          selector: { type: "string", description: "a CSS selector, e.g. '.md-claim__owes'" },
          app: { type: "string", description: "which app's tab to read — defaults to 'systemview'" },
          limit: { type: "number", description: "how many matching nodes to return (1-40, default 10)" },
        },
        required: ["selector"],
      },
      count: {
        description:
          "How many elements match a selector in a live app window. Cheaper than `read` and usually what an " +
          "assertion wants: is there exactly one of these on screen right now.",
        input: {
          selector: { type: "string", description: "a CSS selector" },
          app: { type: "string", description: "which app's tab — defaults to 'systemview'" },
        },
        required: ["selector"],
      },
      bundle: {
        description:
          "Which bundle an app window is actually RUNNING versus what its server is now serving, and whether a " +
          "swap is therefore being held. Use this before concluding a fresh build 'did not land': the window " +
          "holds its own swap until it costs the human nothing, and holding is correct. Never forces a reload.",
        input: { app: { type: "string", description: "which app — defaults to 'systemview'" } },
        required: [],
      },
      enqueueRead: {
        description:
          "READ THE PAGE ALOUD — line up items on the window's own speech queue: {selector} items speak the " +
          "element's LIVE text at its turn (never a copy), {text} items speak in your voice between them. While " +
          "an item plays, the page scrolls to it, it is spotlit, and the agent avatar stands beside it — each " +
          "follower declinable via follow:{scroll,avatar}. The human's forward-click skips items and the " +
          "followers move with it. Built for guided tours; good for reading anything on screen without putting " +
          "a word in the chat.",
        input: {
          items: {
            type: "array",
            description: "in speaking order — [{selector:'.hww-intro', say?:'short label'} | {text:'connective line'}]",
          },
          follow: { type: "object", description: "per-batch switches, default both on: {scroll:bool, avatar:bool}" },
          projectCode: { type: "string", description: "whose reading this is — routes the avatar" },
          app: { type: "string", description: "which app's tab — defaults to 'systemview'" },
        },
        required: ["items"],
      },
      readState: {
        description:
          "Where the speech line stands — the item being read and the items waiting. Poll it to pace a tour: " +
          "empty is the drain. Reads the same queue his replies and Listen presses share.",
        input: { app: { type: "string", description: "which app — defaults to 'systemview'" } },
        required: [],
      },
      stopRead: {
        description:
          "Stop the reading and empty the speech line — the brake. The human speaking over a tour means THIS, " +
          "immediately; never leave a tour talking over him.",
        input: { app: { type: "string", description: "which app — defaults to 'systemview'" } },
        required: [],
      },
    });
    mcp.schema("Docs", {
      search: {
        description:
          "Search the indexed DOCUMENTATION corpora (the handbooks and the how-we-work chapters) and get the " +
          "matching sections back with their headings. Use it to check whether something is written down before " +
          "deriving it. This is the documentation half only — agent notes are not reachable here.",
        input: {
          q: { type: "string", description: "the question, in plain language — full sentences match better" },
          corpus: { type: "string", description: "narrow to one corpus by name" },
          source: { type: "string", description: "narrow to one document" },
          limit: { type: "number", description: "how many sections (1-20, default 5)" },
        },
        required: ["q"],
      },
      corpora: {
        description: "Which documentation corpora exist here — name, kind and root folder.",
        input: {},
        required: [],
      },
    });

    mcp.schema("Concepts", {
      exists: {
        description:
          "Does this concept exist? Asked by id and scope you get a DEFINITE answer — the concept, or a " +
          "refusal naming the nearest existing names and the scopes they sit in. The first cheap step before " +
          "defining anything, because it answers 'has this been defined already' with certainty rather than a score.",
        input: {
          id: { type: "string", description: "the concept id — a plain identifier" },
          scope: { type: "string", description: "\"system\", \"project:<code>\" or \"agent:<slot>\"" },
        },
        required: ["id"],
      },
      inScope: {
        description: "Every concept in one scope, COMPLETE, with its edge counts — not a sample and not a ranked subset.",
        input: { scope: { type: "string", description: "the scope to list" } },
        required: ["scope"],
      },
      at: {
        description:
          "The concept at an address plus every relation into AND out of it. An edge is written once and reads from " +
          "both ends, so somebody standing at the far concept sees it too.",
        input: { ref: { type: "string", description: "`concept:<id>` in a scope, or `concept:<scope>:<id>` across the ladder" } },
        required: ["ref"],
      },
      ask: {
        description:
          "Ask the concept BODIES a question, in plain language — never the names. Returns one definition per hit " +
          "instead of a chapter each, so what comes back is the thing rather than writing about it.",
        input: {
          question: { type: "string", description: "what you want to know, in plain language" },
          scope: { type: "string", description: "narrow to one scope" },
          ladder: { type: "boolean", description: "on a project-scoped question, also compare against `system` in the SAME ranking" },
          limit: { type: "number", description: "how many concepts (1-20, default 5)" },
        },
        required: ["question"],
      },
      findings: {
        description:
          "What the concept SET looks like, as NAMED findings rather than scores to interpret: duplicate suspects, " +
          "pairs an author declared distinct on purpose, names that collide while the definitions differ, and " +
          "cross-scope convergences carrying all three ways to read them. It measures; the deciding is yours.",
        input: {
          scope: { type: "string", description: "one scope" },
          scopes: { type: "array", description: "several scopes, compared in one reading" },
          min: { type: "number", description: "lower the threshold to widen the reading" },
        },
        required: [],
      },
      converging: {
        description: "The raw convergence reading beneath the findings — which concept bodies have drifted close together, with their scores.",
        input: {
          scope: { type: "string", description: "one scope" },
          scopes: { type: "array", description: "several scopes" },
          min: { type: "number", description: "the similarity floor" },
        },
        required: [],
      },
      resolve: {
        description:
          "Does this address PARSE, and does anything LIVE THERE? Two separate answers: `parsed` says the address is well-formed, " +
          "`found` says a concept actually exists at it. A well-formed address naming nothing answers parsed true and found false, " +
          "with the nearest names beside it — which is how you tell a stale pointer from a live one.",
        input: {
          ref: { type: "string", description: "a concept address — concept:<id> in a scope, or concept:<scope>:<id>" },
          scope: { type: "string", description: "the scope a bare id is read from" },
        },
        required: ["ref"],
      },
      space: {
        description:
          "What is actually IN the derived space — the record kinds and their counts, with no vectors and no judgement. " +
          "The registry is truth and the space is derived; this reads the derivation without returning its contents.",
        input: {},
        required: [],
      },
    });

    // EXACTLY WHAT IS NAMED, and nothing by accident. There is no evaluation verb in this list:
    // Console.run (RFC-105) evaluates only into shell-owned hidden console contexts — never his
    // pages — and is served through the service face alone. A general code-execution door into his
    // window would not be a proof door, it would be a way to take the window.
    mcp.serve("shell-mcp", {
      expose: [
        "Window.tabs",
        "Window.read",
        "Window.count",
        "Window.bundle",
        "Window.enqueueRead",
        "Window.readState",
        "Window.stopRead",
        "Docs.search",
        "Docs.corpora",
        // G-109 — the concept set's READ half, and only the read half. Every writer is absent from
        // this list because it is absent from the module: there is no `save`, no `merge`, no
        // `reindex`, no `hold` and no `logDial` anywhere above, so the identity question this face
        // cannot answer honestly is one it never has to.
        ...CONCEPT_FACE.map((m) => `Concepts.${m}`),
      ],
    });

    app.use(
      plugin({
        connection: HUB,
        specs: path.join(ROOT, "specs"),
        root: ROOT,
        projectCode: "autobot",
        serviceId: SERVICE_ID,
      }),
    );

    app.startService({ route: "autobotshell/api", port: PORT, host: "localhost" });
    console.log(
      `[autobot] shell service on :${PORT}/autobotshell/api (MCP at /autobotshell/api/shell-mcp) → hub ${HUB}`,
    );
  } catch (err) {
    // THE SHELL MUST NOT DIE FOR THIS. It is a door onto the window, not the window — if systemlynx
    // or the hub is absent, say so once and carry on, because an unopenable door is strictly better
    // than a shell that will not start.
    console.log(`[autobot] shell service did not start: ${(err && err.message) || err}`);
    return { ok: false, error: String((err && err.message) || err) };
  }

  return {
    ok: true,
    port: PORT,
    serviceId: SERVICE_ID,
    stop: () => new Promise((r) => (app && app.close ? app.close(r) : r())),
  };
};

module.exports.Concepts = Concepts;
module.exports.CONCEPT_FACE = CONCEPT_FACE;
