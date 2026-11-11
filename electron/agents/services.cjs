// THE THIRD TIER — SystemLynx services, attachable at runtime.
//
// His model, and the distinction is real rather than cosmetic:
//
//   tools           fixed at build time      the harness's own
//   MCP servers     fixed at session start   anyone's, standard, shallow
//   services        ATTACHABLE ANY TIME      ours, catalog + schemas + reach
//
// Only the third row can change mid-session, and it is the only one where we own both
// ends. That is why it gets its own tier instead of being folded into MCP.
//
// WHY THIS DOESN'T NEED `notifications/tools/list_changed` (uneven client support, a bet
// we would rather not place): THE TOOL LIST NEVER CHANGES. It is always attach/list/call.
// What changes is what is INDEXED and what `call` can reach — so an agent gains real reach
// mid-session while the protocol surface sits perfectly still. Dynamic where it matters,
// static where the standard is brittle.
//
// NAMING: `loadService`, the framework's own verb, and deliberately so. The first pass
// avoided it to keep the wrapper from claiming to BE `Client.loadService` — but naming the
// SERVER `systemlynx` already solved that: `mcp__systemlynx__loadService` reads as the
// SystemLynx tier's load verb, not as the client method. His call, and the reasoning is
// that in this context it is not lying — attaching a handle IS loading the service.
// Familiarity wins: anyone in this ecosystem already knows the word.
const fs = require("fs");
const path = require("path");
const os = require("os");
const vectors = require("../apps/vectors.cjs");
// THE SDK IS ESM AND THIS MODULE IS NOT — so the require is DEFERRED into the functions that
// need it. A top-level one makes the WHOLE module unloadable to any CommonJS caller on a node
// older than 22.12, and the hub runs v20.11.1 while the shell and the terminal run 22+. The
// package is `"type": "module"` with no `require` condition in its exports, so this is a fact
// about the package rather than a precaution. `worklist.cjs` has done it this way since
// 2026-10-27, when a saved spec in the hub died on ERR_REQUIRE_ESM importing a module that
// only needed the SDK inside two functions.
const { z } = require("zod");

// NAMED FOR THE PROTOCOL IT SPEAKS, not the generic thing it resembles. "services" would
// promise any service and deliver one framework — this tier reads `connectionData`, sends
// `__arguments`, and assumes SystemLynx's route shape, so nothing else can be attached
// through it. It also has to survive the dogfood's own finding: this harness hands the model
// tool NAMES before descriptions, so `mcp__services__loadService` says nothing while
// `mcp__systemlynx__loadService` says exactly which protocol is about to be spoken.
// No collision with SystemLynx's own MCP servers — those are named per service in the
// whitelist (workbench, wb-repo), never this.
const SERVER = "systemlynx";
const TOOL_NAME = (t) => `mcp__${SERVER}__${t}`;
const COLLECTION = "mcp-tools"; // ONE index — discovery searches services and MCP servers together
const WHITELIST = path.join(os.homedir(), ".autobot", "services.json");

// THE WHITELIST IS THE WHOLE SECURITY MODEL, and it is a file so it is trivial to edit —
// his requirement: "just make it easy for me to whitelist. Very easy."
//
//   [{ "name": "workbench", "url": "http://localhost:6420/workbench" }]
//
// AGENTS PASS A NAME, NEVER A URL. `loadService(anyUrl)` would be a privilege-escalation
// primitive — an agent granting itself reach to anything routable — and it is the same
// concern SystemLynx refused a remote `serve()` over. A name can only resolve to something
// he already approved, so the worst an agent can do is attach a service he chose to list.
function whitelist() {
  try {
    const raw = JSON.parse(fs.readFileSync(WHITELIST, "utf8"));
    const list = Array.isArray(raw) ? raw : raw.services || [];
    return list.filter((s) => s && s.name && s.url).map((s) => ({ name: String(s.name), url: String(s.url) }));
  } catch {
    return [];
  }
}

const attached = new Map(); // name -> { url, modules, indexed, mcp }
const errors = new Map(); // name -> why its last attach failed, so a refusal can say so

// ─── WHITELISTED IS ATTACHED ───────────────────────────────────────────────────────────────────
//
// His call: *"I don't think you should be blocking the ability for agents to connect. The
// whitelist should just automatically load whatever is whitelisted."*
//
// And he is right about where the gate was. The whitelist is the security model and it stays
// exactly as it is — agents pass a NAME, never a URL. But NOTHING was protected by also making an
// agent discover and call `loadService` first: he had already approved the service by listing it,
// and the second step only ever produced `"X" is not attached — attach it first`, which blames
// the caller for a step that protects nobody.
//
// SO EVERY WHITELISTED SERVICE ATTACHES ITSELF, and these three rules are what keep that from
// being worse than the manual step was:
//
//   1. NEVER BLOCKING. The warm-up is kicked off, not awaited, when a session's server is built;
//      every door that needs it awaits the same memoised promise. A service that is down cannot
//      delay a session's start, and reading a catalog over HTTP is exactly the kind of thing that
//      hangs rather than fails.
//   2. A FAILURE IS CARRIED, NEVER SWALLOWED. One dead port must not stop the others attaching,
//      and the reason it died is kept so the refusal can name it instead of inventing a cause.
//   3. RETRIED, because a service he starts after the session is the common case. A missing one is
//      tried again on the next ask, no more often than every 30s so a tight loop cannot hammer a
//      dead port.
const RETRY_MS = 30000;
let warm = null;
let warmAt = 0;
let warming = false;

/**
 * THE REFUSAL, AS A PURE FUNCTION — because the three cases it distinguishes are the whole point
 * of this change and they must never collapse back into one sentence. Not whitelisted is HIS
 * decision to change; whitelisted and down is the SERVICE's problem and says which; whitelisted
 * and not warm yet is nobody's fault and is about to fix itself.
 */
function whyNot(service, { list = [], errs = new Map() } = {}) {
  if (!list.some((x) => x.name === service)) {
    const names = list.map((x) => x.name).join(", ");
    return `"${service}" is not whitelisted — ${names ? `whitelisted: ${names}` : "nothing is"} (${WHITELIST})`;
  }
  const why = errs.get(service);
  if (why) return `"${service}" is whitelisted but did not come up — ${why}`;
  return `"${service}" is whitelisted and has not finished attaching — ask again, or loadService to read it now`;
}

/** Attach everything whitelisted that is not attached yet. Never throws; reports what failed. */
async function attachAll() {
  const list = whitelist();
  const done = [];
  const failed = [];
  await Promise.all(
    list.map(async (entry) => {
      if (attached.has(entry.name)) return;
      try {
        await attach(entry.name);
        errors.delete(entry.name);
        done.push(entry.name);
      } catch (e) {
        // CARRIED, NOT SWALLOWED — one dead port must not stop the others, and the reason is what
        // lets a later refusal say what actually happened.
        errors.set(entry.name, e.message);
        failed.push({ name: entry.name, why: e.message });
      }
    }),
  );
  return { attached: done, failed, whitelisted: list.length };
}

/**
 * The memoised warm-up. Await it before answering anything about what is attached.
 *
 * THE CLOCK IS A PARAMETER so the retry window can be PROVED WITHOUT WAITING FOR IT. A test that
 * sleeps 30 real seconds to watch a 30-second window expire is a test nobody runs twice, and the
 * window is a rule about elapsed time rather than about sleeping. Production calls `ready()`.
 */
function ready({ now = Date.now(), retryMs = RETRY_MS } = {}) {
  if (warming) return warm;
  const missing = whitelist().filter((x) => !attached.has(x.name));
  if (warm && (!missing.length || now - warmAt < retryMs)) return warm;
  warmAt = now;
  warming = true;
  warm = attachAll().finally(() => {
    warming = false;
  });
  return warm;
}

async function getJSON(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  const body = text.trimStart().startsWith("{")
    ? text
    : (text.match(/^data:\s*(.+)$/gm) || []).map((l) => l.replace(/^data:\s*/, "")).pop();
  if (!body) throw new Error(`no JSON from ${url}`);
  return JSON.parse(body);
}

const rpc = (url, method, params, id) =>
  getJSON(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params: params || {} }),
  }).then((m) => {
    if (m.error) throw new Error(m.error.message || "rpc error");
    return m.result;
  });

// TWO READS, ONE ATTACH — and his correction is the reason for the second one:
// connectionData gives 661 method NAMES and nothing about how to use them. Schemas and
// descriptions live on the MCP surface. Indexing the manifest alone would produce a
// searchable list of names with nothing behind them.
function sameOrigin(candidate, trusted) {
  if (!candidate || typeof candidate !== "string") return false;
  try {
    const a = new URL(candidate);
    const b = new URL(trusted);
    return a.protocol === b.protocol && a.hostname === b.hostname && a.port === b.port;
  } catch {
    return false;
  }
}

async function attach(name) {
  const entry = whitelist().find((s) => s.name === name);
  if (!entry) throw new Error(`"${name}" is not a whitelisted service`);

  // 1 — the catalog, and the reach. Every SystemLynx service publishes this by construction.
  const conn = await getJSON(entry.url);
  // SAME-ORIGIN OR NOTHING. `conn.serviceUrl` arrives in the RESPONSE BODY, and it becomes the
  // base for every MCP handshake and every later `call()`. Trusting it means the whitelist pins
  // the door and not the destination: a compromised or simply mistaken entry could redirect all
  // subsequent traffic to an arbitrary host, and nothing would look wrong.
  //
  // This is the SAME CLASS as the Host-header SSRF found in SystemLynx's MCP during the dogfood —
  // a value off the wire deciding where the next request goes. Caught there, then written here.
  // Found by autobot on review, 2026-09-08.
  //
  // A service may still refine its own URL (a path, a port it actually bound); it may not move
  // to another origin. Mismatch is not an error — we simply keep the address he whitelisted.
  const serviceUrl = sameOrigin(conn.serviceUrl, entry.url) ? conn.serviceUrl : entry.url;
  const modules = (conn.modules || []).map((m) => ({
    name: m.name,
    route: m.route,
    methods: (m.methods || []).map((x) => x.fn).filter(Boolean),
  }));

  // 2 — the schemas. `mcp` is published in connectionData (SystemLynx added it during the
  // MCP pass) so this is discovered, never configured. `kind: "served"` is a CURATED surface
  // and `kind: "module"` is the mechanical per-module one — prefer the curated route when a
  // service offers both, which is the exposure-filter distinction the field exists for.
  const routes = Array.isArray(conn.mcp) ? conn.mcp : [];
  const preferred = routes.filter((r) => r.kind === "served");
  const use = preferred.length ? preferred : routes;
  const schemas = new Map();
  for (const r of use) {
    const url = `${serviceUrl.replace(/\/+$/, "")}/${String(r.path).replace(/^\/+/, "")}`;
    try {
      await rpc(url, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "autobot", version: "1.0.0" } }, 1).catch(() => {});
      for (const t of (await rpc(url, "tools/list", {}, 2))?.tools || []) schemas.set(t.name, t);
    } catch {}
  }

  // 3 — index. EVERY method is indexed, whether or not it has a schema; a method with no
  // MCP entry is still findable by name and module, it just carries less. Schemas are the
  // spine, prose is enrichment — absence degrades a hit, it never breaks the index.
  const docs = [];
  for (const m of modules)
    for (const fn of m.methods) {
      const ns = `${m.name}.${fn}`;
      const t = schemas.get(ns) || schemas.get(fn);
      const props = t?.inputSchema?.properties || {};
      const req = new Set(t?.inputSchema?.required || []);
      const params = Object.entries(props).map(([k, v]) => {
        const type = Array.isArray(v?.type) ? v.type.join("|") : v?.type || "any";
        return `${k} (${type}${req.has(k) ? ", required" : ""})${v?.description ? " — " + v.description : ""}`;
      });
      docs.push({
        id: `${name}::${ns}`,
        text: [
          `${ns} on the ${name} service — ${t?.description || "no description"}`,
          params.length ? `Parameters: ${params.join("; ")}` : t ? "Takes no parameters." : "",
        ].filter(Boolean).join("\n"),
        // THE POINTER IS WHAT MAKES A HIT USABLE: everything `callService` needs, so a
        // found method is callable without a second lookup.
        meta: {
          kind: "service",
          service: name,
          serviceUrl,
          module: m.name,
          fn,
          namespace: ns,
          route: m.route,
          callable: `${TOOL_NAME("call")} with service="${name}", namespace="${ns}"`,
          described: !!t,
          description: t?.description || "",
        },
      });
    }

  // Replace this service's records only — attaching one service must not blow away another's.
  // Scoped to THIS service: a method removed upstream vanishes because it is absent from
  // the replacement, and no other service's records are touched.
  await vectors.replaceWhere(COLLECTION, { kind: "service", service: name }, docs);
  const rec = {
    url: serviceUrl,
    modules: modules.map((m) => m.name),
    methods: docs.length,
    methodList: docs.map((d) => ({ namespace: d.meta.namespace, module: d.meta.module, described: !!d.meta.described })),
    described: docs.filter((d) => d.meta.described).length,
    mcpRoutes: use.map((r) => r.path),
    indexed: new Date().toISOString(),
  };
  attached.set(name, rec);
  return { service: name, ...rec };
}

// THE INVOKER. One tool routes every method on every attached service, which is the whole
// context argument: two tool names, flat, whether the estate is 6 methods or 661. It is also
// the single place per-method policy, call recording and audit can ever live — 661 declared
// tools would be 661 places.
//
// SESSIONS ARE NATIVE NOW (RFC-056, his correction on the audit: "don't sit there and think that
// call should just be raw" — the CLI's separate cookie jar only existed because it wasn't in the
// browser). Each AGENT gets its own jar per service (his Q3 answer: per agent, real isolation):
// a sign-in's Set-Cookie is captured and rides every later call from that agent, so auth works
// the way it does in a browser — sign in once, be signed in.
const jars = new Map(); // "<who>::<service>" -> Map(cookieName -> value)
function jarFor(who, service) {
  const k = `${who || "anon"}::${service}`;
  if (!jars.has(k)) jars.set(k, new Map());
  return jars.get(k);
}

async function call(service, namespace, args, { headers = {}, who = null } = {}) {
  // WARM FIRST. Nothing asks an agent to attach anything any more, so a call on a cold server
  // waits for the warm-up rather than refusing and sending it off to run a verb.
  await ready().catch(() => {});
  const rec = attached.get(service);
  if (!rec) throw new Error(whyNot(service, { list: whitelist(), errs: errors }));
  const [moduleName, fn] = String(namespace).split(".");
  if (!moduleName || !fn) throw new Error(`namespace must be Module.method, got "${namespace}"`);
  const url = `${rec.url.replace(/\/+$/, "")}/${moduleName}/${fn}`;
  // SystemLynx methods are VARIADIC and `req.arguments` is an ARRAY — a caller that sends one
  // object as the whole shape mislabels every multi-arg method. Accept either, send an array.
  //
  // AND A JSON STRING IS THE SAME OBJECT, because that is how it actually arrives. The tool's
  // schema is `z.any()`, and a model passing `{"selector": ".md-arc"}` often has it serialised to
  // a STRING on the way in — which then wraps as `["{\"selector\":…}"]`, so the method destructures
  // its parameters off a string and every one of them is undefined. The service's own guard then
  // answers `selector is required` to a caller who sent a selector, which is the most misleading
  // error shape there is: it blames the caller for the tier's mistake. Measured 2026-10-28 against
  // `Window.read` — identical call, 200 and a result over raw HTTP, "selector is required" through
  // the tool.
  const parsed =
    typeof args === "string" && /^\s*[[{]/.test(args)
      ? (() => {
          try {
            return JSON.parse(args);
          } catch {
            return args; // not JSON after all — pass the string through as the argument it is
          }
        })()
      : args;
  const list = Array.isArray(parsed) ? parsed : parsed === undefined ? [] : [parsed];
  const jar = jarFor(who, service);
  const cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  // THE JAR IS THE IDENTITY, NOT A DEFAULT (autobot-c5's find): caller headers merged last let an
  // agent send its own `cookie` and ride another session — and `Cookie`/`COOKIE` spellings survive
  // an object spread, so only a case-insensitive strip closes it. Every other header (Origin is the
  // legitimate use this param exists for) still passes through untouched.
  const passthrough = Object.fromEntries(
    Object.entries(headers).filter(([k]) => !/^cookie$/i.test(k)),
  );
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...passthrough,
      ...(cookie ? { cookie } : {}), // the jar wins by position too, belt and suspenders
    },
    body: JSON.stringify({ __arguments: list }),
  });
  // capture the session: every Set-Cookie lands in this agent's jar for this service
  try {
    const set = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of set) {
      const m = /^([^=;]+)=([^;]*)/.exec(String(line));
      if (m) jar.set(m[1].trim(), m[2]);
    }
  } catch {}
  const text = await res.text();
  const body = text.trimStart().startsWith("{")
    ? text
    : (text.match(/^data:\s*(.+)$/gm) || []).map((l) => l.replace(/^data:\s*/, "")).pop();
  if (!body) throw new Error(`no JSON from ${url}`);
  return JSON.parse(body);
}

function serverFor(identity = {}) {
  const { createSdkMcpServer, tool } = require("@anthropic-ai/claude-agent-sdk");
  // the jar key: the agent's slot when defined, else the project — per-agent isolation (his call)
  const who = identity.slot || identity.projectCode || null;
  // KICKED, NOT AWAITED. By the time the agent asks anything the index is usually already warm,
  // and a service that hangs on its catalog read cannot delay a session coming up.
  ready().catch(() => {});
  return createSdkMcpServer({
    name: SERVER,
    version: "1.0.0",
    tools: [
      tool(
        "services",
        "List the SystemLynx services on this machine and what happened to each one. Every " +
          "whitelisted service is attached automatically, so their methods are already searchable " +
          "through findTool and callable through call — there is nothing to load first. A service " +
          "that did not come up says why here.",
        {},
        async () => {
          const wl = whitelist();
          if (!wl.length)
            return { content: [{ type: "text", text: `No services are whitelisted. They are listed in ${WHITELIST}.` }] };
          // ASK THE WARM-UP FIRST — a listing that said "available" about a service that is
          // actually down would be the old lie wearing a new word.
          await ready().catch(() => {});
          const lines = wl.map((s) => {
            const a = attached.get(s.name);
            if (a)
              return `  ${s.name} — ATTACHED · ${a.methods} methods across ${a.modules.join(", ")} (${a.described} with schemas)`;
            const why = errors.get(s.name);
            return why
              ? `  ${s.name} — DID NOT COME UP · ${s.url} · ${why}`
              : `  ${s.name} — attaching · ${s.url}`;
          });
          return { content: [{ type: "text", text: `Services:\n${lines.join("\n")}` }] };
        },
        { alwaysLoad: true }
      ),
      tool(
        "loadService",
        "RE-READ a whitelisted SystemLynx service's catalog and MCP schemas. You do not need " +
          "this to use a service: everything whitelisted attaches itself. Reach for it when a " +
          "service was down and is now up, or when its methods changed while this session has " +
          "been running. Takes a service NAME, never a URL.",
        { name: z.string().describe("the service name, as listed by the services tool") },
        async ({ name }) => {
          try {
            const r = await attach(name);
            return {
              content: [{
                type: "text",
                text:
                  `Attached ${r.service}: ${r.methods} methods across ${r.modules.join(", ")} (${r.described} carry schemas).\n\n` +
                  (r.methodList || []).map((m) => `${m.namespace}${m.described ? " [schema]" : ""}`).join("\n"),
              }],
            };
          } catch (e) {
            return { content: [{ type: "text", text: `Could not attach "${name}": ${e.message}` }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
      tool(
        "call",
        "Call a method on an attached SystemLynx service. Use findTool first to find the " +
          "right namespace. Returns the service's own response, including its status.",
        {
          service: z.string().describe("the attached service name"),
          namespace: z.string().describe("Module.method, e.g. Repo.findRfc"),
          // RENAMED from `arguments` (the reserved-word name never passed through — every
          // arg-taking call 400'd; noted in the store). `arguments` stays accepted as an alias
          // so an agent mid-transition isn't wrong twice.
          input: z.any().optional().describe("one object for an object-shaped method, or an array for a variadic one"),
          arguments: z.any().optional().describe("deprecated alias of input"),
          headers: z.record(z.string()).optional().describe('extra request headers, e.g. {"Origin": "http://localhost:3000"}'),
        },
        async ({ service, namespace, input, arguments: legacy, headers }) => {
          try {
            const args = input !== undefined ? input : legacy;
            const r = await call(service, namespace, args, { headers: headers || {}, who });
            // WRITTEN FOR A READER — status first as a sentence (never flattened to ok/failed: an
            // in-method 400 usually means THE CALLER SENT THE WRONG SHAPE, which is the finding),
            // then the return value alone. The envelope's plumbing fields stay out of the log.
            const head = `${namespace} returned ${r.status}${r.status >= 400 && r.message ? ` — ${r.message}` : ""}`;
            const payload = r.returnValue !== undefined ? JSON.stringify(r.returnValue, null, 2) : JSON.stringify(r, null, 2);
            return { content: [{ type: "text", text: `${head}\n\n${payload}`.slice(0, 40000) }] };
          } catch (e) {
            return { content: [{ type: "text", text: `${namespace} failed: ${e.message}` }], isError: true };
          }
        },
        { alwaysLoad: true }
      ),
    ],
  });
}

module.exports = { SERVER, COLLECTION, WHITELIST, serverFor, attach, attachAll, ready, whyNot, call, whitelist, attached, errors, RETRY_MS, TOOL_NAMES: ["services", "loadService", "call"].map(TOOL_NAME) };
