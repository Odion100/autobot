// RFC-084 slice 2 — the engine facade the Automation service module wraps.
//
// One engine owns one driver (one browser). The verbs act by SELECTOR today; INTENT lands when
// the ladder arrives (slice 4) and plugs in as the resolver — the facade's shape doesn't change,
// the resolution under it deepens. Everything here talks to the driver interface and never to a
// browser library.
import { createDriver } from "./driver/interface.js";
import puppeteerAdapter from "./driver/adapters/puppeteer.js";
import playwrightAdapter from "./driver/adapters/playwright.js";
import attachAdapter from "./driver/adapters/attach.js";
import { createLadder } from "./ladder/index.js";
import { withDelta, replay as replayRecording } from "./delta/index.js";
import credentials from "./credentials.js";

const ADAPTERS = { puppeteer: puppeteerAdapter, playwright: playwrightAdapter, attach: attachAdapter };

export function registerAdapter(name, factory) {
  ADAPTERS[name] = factory;
}

export function createEngine({ adapter = "puppeteer", headless = true, resolver, adapterOptions = {} } = {}) {
  // The ladder is the DEFAULT resolver — resolution runs under every selection. Pass
  // resolver: null to run bare (selectors only, honest refusal on intent).
  if (resolver === undefined) resolver = createLadder();
  let driver = null;
  const state = { adapter, headless, startedAt: null, lastAction: null, eye: false };
  let recording = null; // when set, every verb appends { verb, target, delta } — the regression

  // LEARN FROM THE USER. When on, the driver reports the human's own clicks/types on the co-driven
  // page and the engine learns them — so an agent's wrong resolve, corrected by the person reaching
  // for the right thing, teaches the domain. `acting` is the guard that keeps the engine's OWN acts
  // out: a CDP click is a trusted event the page cannot tell from a human's, so the engine marks
  // itself acting and HOLDS that mark briefly after each act, because the page→Node report is async.
  let acting = false;
  let watchingUser = false;
  const guardActing = async (fn) => {
    acting = true;
    try {
      return await fn();
    } finally {
      // hold past the async report round-trip; engine acts are deliberate and spaced, so a 150ms
      // window never swallows a genuine user action that matters
      setTimeout(() => {
        acting = false;
      }, 150);
    }
  };

  const learnUserAct = async (rec) => {
    if (acting || !driver || !rec || !rec.selector) return; // the engine's own act is not the user's
    try {
      const { default: memory } = await import("./memory/index.js");
      const domain = memory.parseDomain(driver.url());
      if (!domain) return;
      let anchors = "";
      try {
        anchors =
          (await driver.readDom({
            mode: "anchors",
            op: "derive",
            container: rec.containerSel,
            subSelector: rec.subSelector,
            targetSelector: rec.selector,
          })) || "";
      } catch {}
      await memory.saveSelectors(domain, [
        {
          elementName: rec.text || rec.selector,
          elementFunctionality: `${rec.type} — ${rec.text || rec.tag}`.trim(),
          containerName: rec.containerSel,
          containerFunctionality: "",
          container: rec.containerSel,
          subSelector: rec.subSelector || "",
          anchors,
          selector: rec.selector,
          type: rec.type,
          positionRefresh: "dynamic",
          usage: 1,
          source: "user", // learned by watching the human, not by resolving — the honest provenance
        },
      ]);
      state.lastAction = { verb: "learn-from-user", selector: rec.selector, name: rec.text || undefined };
    } catch {}
  };

  // The eye — OFF by default. When on, every acting verb draws what it resolved (box, click
  // point, rung) on the live page before acting. A draw failure never blocks the action.
  const drawEye = async (selector, rung, info) => {
    if (!state.eye || !driver || typeof driver.overlay !== "function") return;
    try {
      // The badge is pressable — the card behind it shows what the engine knows about the
      // pick, so everything the resolution carried rides along with the draw. The container
      // the element resolved WITHIN is drawn too, so the two-level pick is visible.
      await driver.overlay({
        op: "draw",
        selector,
        rung,
        label: rung || "",
        info,
        container: info && info.containerSelector,
      });
    } catch {}
  };

  const ensureDriver = () => {
    if (driver) return driver;
    const factory = ADAPTERS[adapter];
    if (!factory) throw new Error(`engine: unknown adapter "${adapter}" — have: ${Object.keys(ADAPTERS).join(", ")}`);
    driver = createDriver(factory({ headless, ...adapterOptions }), { name: adapter });
    state.startedAt = Date.now();
    return driver;
  };

  // intent → selector (+ which rung answered). Until the ladder plugs in, an intent with no
  // selector is refused honestly rather than guessed at — a refusal is surfaced, never forced past.
  const resolveTarget = async (target = {}) => {
    if (typeof target === "string") return { selector: target, rung: "given" };
    if (target.selector) return { selector: target.selector, rung: "given" };
    if (resolver) {
      const hit = await resolver.resolve(ensureDriver(), target);
      if (hit && hit.selector)
        return {
          selector: hit.selector,
          rung: hit.rung || null,
          // What the resolution knew, carried along for the eye's card — the badge is
          // pressable and this is what it shows.
          info: {
            name: hit.elementName,
            does: hit.elementFunctionality,
            container: hit.containerName,
            containerSelector: hit.container, // the selector the eye boxes (name is for the card)
            usage: hit.usage,
            position: hit.positionRefresh,
          },
        };
      throw new Error(`engine: could not resolve intent ${JSON.stringify(target.intent || target)}`);
    }
    throw new Error("engine: no selector given and no resolver mounted — pass { selector } or mount the ladder");
  };

  return {
    state: () => ({ ...state, url: driver ? driver.url() : null, live: !!driver }),

    setResolver(r) {
      resolver = r;
    },

    driver: () => ensureDriver(),

    async goto(url) {
      const res = await ensureDriver().goto(url);
      state.lastAction = { verb: "goto", url: res.url };
      // THE SWEEP RIDES THE REVISIT, which is the only moment it costs nothing: we are already
      // waiting on a page load, and arriving at a domain is exactly when its dynamic memory is
      // about to be scored against a new intent. A failure here must never break a navigation —
      // expiry is hygiene, not a precondition for going somewhere.
      try {
        // imported here, the way the recorder's learn path does — the module is not a module-scope
        // binding in this file
        const { default: memory } = await import("./memory/index.js");
        const domain = memory.parseDomain(res.url);
        if (domain) {
          const { swept } = await memory.sweepDynamics(domain);
          if (swept) state.lastAction.sweptDynamics = swept;
        }
      } catch {}
      if (recording) recording.push({ verb: "goto", url });
      return res;
    },

    // Acting verbs return THE CHANGE THEY CAUSED — the isolated DOM delta is the result
    // payload, and delta.changed === false is the honest answer for a dead button.
    async click(target, { settleMs } = {}) {
      const { selector, rung, info } = await resolveTarget(target);
      const d = ensureDriver();
      await drawEye(selector, rung, info);
      const { result, delta } = await guardActing(() => withDelta(d, () => d.click(selector), { settleMs }));
      // The adapter REPORTS whether the click physically landed (hit-tested, dispatched, witnessed)
      // — carry that up so a blocked click is a surfaced refusal, not an invisible no-op. An older
      // adapter that returns only { clicked } reads as dispatched (nothing says otherwise).
      const dispatched = result ? result.dispatched !== false : true;
      const landed = result ? result.landed : undefined;
      const reason = result ? result.reason : undefined;
      state.lastAction = { verb: "click", selector, rung, changed: delta.changed, dispatched, landed, reason };
      if (recording) recording.push({ verb: "click", target, selector, delta });
      return { clicked: dispatched ? selector : null, rung, delta, dispatched, landed, reason };
    },

    // HOVER — reveal what only a hover shows. Wrapped in withDelta, so the menu/tooltip it
    // brings up IS the result (delta.added), returned automatically like click and type.
    async hover(target, { settleMs } = {}) {
      const { selector, rung, info } = await resolveTarget(target);
      const d = ensureDriver();
      await drawEye(selector, rung, info);
      const { delta } = await guardActing(() => withDelta(d, () => d.hover(selector), { settleMs }));
      state.lastAction = { verb: "hover", selector, rung, changed: delta.changed };
      if (recording) recording.push({ verb: "hover", target, selector, delta });
      return { hovered: selector, rung, delta };
    },

    async type(target, text, { settleMs } = {}) {
      // A type action IS typeable — the verb declares the kind, so the ladder never hands back
      // a link. Measured 2026-12-05 on the first live drive: an undeclared type intent resolved
      // to HN's login anchor from memory and "typed" into it, a silent no-op.
      if (target && !target.selector && !target.type) target = { ...target, type: "typeable" };
      const { selector, rung, info } = await resolveTarget(target);
      const d = ensureDriver();
      await drawEye(selector, rung, info);
      // CREDENTIAL SUBSTITUTION — a {{username}}/{{password}} placeholder is swapped for the
      // real stored secret HERE, against the live domain, the instant before typing. The secret
      // never entered the caller's context and never leaves this line: the recording keeps the
      // placeholder, the return carries no text, and a substituted type is marked so a watcher
      // knows a credential was used without seeing it.
      const resolved = credentials.resolve(d.url(), text);
      const { delta } = await guardActing(() => withDelta(d, () => d.type(selector, resolved.text), { settleMs }));
      state.lastAction = { verb: "type", selector, rung, changed: delta.changed, credential: resolved.substituted.length > 0 };
      if (recording) recording.push({ verb: "type", target, text, selector, delta }); // placeholder, never the secret
      return { typed: selector, rung, delta, credential: resolved.substituted.length > 0 };
    },

    // SELECT a <select> option by its visible text — resolve the dropdown by intent, then choose
    // within it. Wrapped in withDelta: choosing a sort/filter option usually reloads results, and
    // that change is the returned delta.
    async select(target, option, { settleMs } = {}) {
      const t = target && !target.selector && !target.type ? { ...target, type: "clickable" } : target;
      const { selector, rung, info } = await resolveTarget(t);
      const d = ensureDriver();
      await drawEye(selector, rung, info);
      const { result, delta } = await guardActing(() => withDelta(d, () => d.select(selector, option), { settleMs }));
      state.lastAction = { verb: "select", selector, rung, option, changed: delta.changed };
      if (recording) recording.push({ verb: "select", target, option, selector, delta });
      return { selected: selector, option: result && result.option, rung, delta };
    },

    // A key to the focused element — Enter after type is how a form submits. Recorded like
    // any acting verb: the delta (often a navigation) is the result.
    async press(key, { settleMs } = {}) {
      const d = ensureDriver();
      const { delta } = await guardActing(() => withDelta(d, () => d.press(key), { settleMs }));
      state.lastAction = { verb: "press", key, changed: delta.changed };
      if (recording) recording.push({ verb: "press", key, delta });
      return { pressed: key, delta };
    },

    // Viewport movement — to an intent/selector (resolved and centered, eye drawn), or by
    // half-viewport pages (direction + multiple). Not recorded: where the viewport sat is
    // not an assertion about the page.
    async scroll(options = {}) {
      if (options.intent || options.item || options.container || options.selector) {
        const { selector, rung } = await resolveTarget(options);
        const d = ensureDriver();
        await drawEye(selector, rung);
        const res = await d.scroll({ selector });
        state.lastAction = { verb: "scroll", selector, rung };
        return { ...res, rung };
      }
      const res = await ensureDriver().scroll(options);
      state.lastAction = { verb: "scroll", direction: options.direction || "down" };
      return res;
    },

    // The eye toggle — off by default; turning it off clears any drawn box.
    async eye(on = true) {
      state.eye = !!on;
      if (!on && driver && typeof driver.overlay === "function") {
        try {
          await driver.overlay({ op: "clear" });
        } catch {}
      }
      return { eye: state.eye };
    },

    // THE CONTAINER MAP OVERLAY — draw every container's box on the live page so the human can SEE
    // the page's grouping as the engine maps it, and judge the container dial BY EYE (his ask
    // 2026-12-06: "I want to see what the containers across the page look like"). Reads the
    // containers the same way identify does and hands them to the overlay's `map` op; OFF clears
    // it. Shares the overlay root with the eye — one visual surface, two modes.
    async showContainers(on = true) {
      state.containerMap = !!on;
      if (!on) {
        if (driver && typeof driver.overlay === "function") {
          try {
            await driver.overlay({ op: "clear" });
          } catch {}
        }
        return { map: false };
      }
      const d = ensureDriver();
      if (typeof d.overlay !== "function") return { map: false, reason: "this adapter does not draw an overlay" };
      const containers = await d.readDom({ mode: "containers" });
      const boxes = (containers || []).map((c) => ({
        selector: c.selector,
        label: (c.innerText || c.selector || "").slice(0, 40),
        interactiveCount: c.interactiveCount,
        repeatedSibling: c.repeatedSibling === true,
      }));
      const res = (await d.overlay({ op: "map", boxes })) || {};
      return { map: true, containers: boxes.length, ...res };
    },

    // LEARN FROM THE USER — toggle the recorder. On: the driver reports the human's own
    // clicks/types on the co-driven page and each becomes the domain's memory, guarded from the
    // engine's own acts. This is the fix for "a corrected resolve teaches nothing": when the agent
    // picks wrong and the person reaches for the right thing, the right thing is what gets learned.
    // A bare adapter without the watcher refuses honestly rather than pretending to record.
    async learnFromUser(on = true) {
      if (!on && !watchingUser) return { learning: false }; // nothing to stop — never start a browser to turn OFF
      const d = ensureDriver();
      if (typeof d.watchUserActs !== "function")
        return { learning: false, reason: "this adapter does not carry the user-act watcher" };
      if (on && !watchingUser) {
        await d.watchUserActs(learnUserAct);
        watchingUser = true;
      } else if (!on && watchingUser) {
        if (typeof d.unwatchUserActs === "function") await d.unwatchUserActs();
        watchingUser = false;
      }
      return { learning: watchingUser };
    },

    // ---- replay as regression: the recorded deltas are the expected deltas ----
    record(on = true) {
      recording = on ? [] : null;
      return { recording: !!recording };
    },

    recording() {
      return recording ? [...recording] : null;
    },

    async replay(recorded, options = {}) {
      return await replayRecording(this, recorded, options);
    },

    async read({ selector, mode = "text", ...options } = {}) {
      const res = await ensureDriver().readDom({ mode, selector, ...options });
      state.lastAction = { verb: "read", mode, selector };
      return res;
    },

    async axTree(options) {
      return await ensureDriver().axTree(options);
    },

    // RFC-084 slice 9 — DOMAIN CONTEXT, composed here because Automation owns the content.
    // Where you are (url, domain) and that domain's affordances: REMEMBERED (the container map
    // and learned selectors) by default, or LIVE when a query is given — a search of meaning
    // against the page as it is right now. The loop's part is only the standing delivery.
    async domainContext({ query, k = 6 } = {}) {
      const d = driver; // never lazy-start a browser to answer "where are you" — nowhere is honest
      const url = d ? d.url() : null;
      if (!url) return { onPage: false };
      const { default: memory } = await import("./memory/index.js");
      const domain = memory.parseDomain(url);

      if (query) {
        // LIVE: embed the page's current interactive content temporarily, search the meaning.
        const containers = await d.readDom({ mode: "containers" });
        const items = await d.readDom({
          mode: "interactive",
          containers: containers.length ? containers : [{ selector: "body", containerNumber: 1 }],
        });
        const hits = await memory.searchLive(
          domain,
          items.map((el, i) => ({
            text: `${el.innerText || ""} ${el.attributes || ""}`.trim() || el.tagName,
            meta: { selector: el.selector, container: el.container, type: el.type, i },
          })),
          query,
          k
        );
        return { onPage: true, url, domain, source: "live", query, hits };
      }

      // REMEMBERED, BUT CHECKED AGAINST THE PAGE — his correction 2026-12-05: never insert the
      // domain's whole accumulated memory, only what is ON THIS PAGE right now. A domain learns
      // hundreds across all its pages; one page holds a handful, and that handful — a nav that is
      // on every page, plus whatever is specific to here — is what belongs in the standing
      // context. The page is the filter, which also makes the domain KEY forgiving: a slightly
      // wrong bucket still only surfaces what actually resolves.
      const selectors = await memory.getSelectors(domain);
      const containers = await memory.getContainers(domain);
      const present = await d.readDom({
        mode: "present",
        records: selectors.map((s) => ({ id: s.id || s.selector, selector: s.selector, subSelector: s.subSelector, anchors: s.anchors })),
      });
      const order = new Map(present.map((p, i) => [p.id, i]));
      const here = selectors
        .filter((s) => order.has(s.id || s.selector))
        .sort((a, b) => order.get(a.id || a.selector) - order.get(b.id || b.selector));

      // SELF-MAINTAINING (d-self-maintaining), his original system completed: "if you keep going
      // to the website and it doesn't exist, it will go away, because it filters out based on
      // what's actually on the page before it gives you the context." The read filter above
      // already proves absence; this is the delete that completes it. A DYNAMIC record strikes a
      // miss only when its CONTAINER is live and the element is not — the neighborhood is here,
      // the thing is gone, which is staleness; merely being on a different page of the domain is
      // not evidence. One strike per page per session, so a loop re-reading the same page cannot
      // strike twice; the second strike across visits removes the record (memory.noteMiss, the
      // ladder's own two-strike rule). A record seen again clears its count — presence is the
      // only amnesty, and it is automatic.
      try {
        const liveContainers = new Set(
          (
            await d.readDom({
              mode: "present",
              records: [...new Set(selectors.map((s) => s.container).filter(Boolean))].map((c) => ({ id: c, selector: c })),
            })
          ).map((p) => p.id)
        );
        const struck = (state.missedOn = state.missedOn || {});
        struck[url] = struck[url] || new Set();
        for (const s of selectors) {
          const key = s.id || s.selector;
          if (order.has(key)) {
            if (Number(s.misses) > 0)
              await memory.saveSelectors(domain, [{ ...s, misses: 0, seenAt: Date.now() }]);
            continue;
          }
          if (s.positionRefresh === "static" || !liveContainers.has(s.container) || struck[url].has(key)) continue;
          struck[url].add(key);
          await memory.noteMiss(domain, s);
        }
      } catch {}
      const liveContainers = new Set(here.map((s) => s.containerName).filter(Boolean));
      return {
        onPage: true,
        url,
        domain,
        source: "remembered",
        // only the containers that still have something present on this page
        containers: containers
          .filter((c) => liveContainers.has(c.containerName))
          .map((c) => ({
            name: c.containerName,
            functionality: c.containerFunctionality,
            selector: c.selector,
            interactive: (c.interactive || []).length,
          })),
        // only the affordances the page actually has, in document order
        affordances: here.map((s) => ({
          name: s.elementName,
          does: s.elementFunctionality,
          in: s.containerName,
          type: s.type,
        })),
        // what is on THIS page vs the whole domain's accumulated memory — the surface and the
        // loop both want the honest ratio, never the raw total
        onThisPage: here.length,
        known: { containers: containers.length, selectors: selectors.length },
      };
    },

    // THE AGENT'S SEARCH OF THE PAGE (d-page-rag) — the page's words, chunked with provenance,
    // searched by meaning or exact match. Returns a CATALOG on purpose: "it brings back a catalog
    // of selections — it makes it more likely that the agent can find exactly which one was the
    // match." Every hit carries its element AND its container, so a text hit is a selection the
    // next verb can act on — find → act → save, one motion. The top hit is lit on the live page
    // when the eye is on: type a meaning, watch the element light up.
    async find({ query, k = 5 } = {}) {
      if (!query) throw new Error("engine.find: { query } is required — what you are looking for, in words");
      const d = ensureDriver();
      const url = d.url();
      if (!url) throw new Error("engine.find: no page to search — goto(url) first");
      const { default: memory } = await import("./memory/index.js");
      const { searchChunks } = await import("./pageText.js");
      const domain = memory.parseDomain(url);
      const containers = await d.readDom({ mode: "containers" });
      const chunks = await d.readDom({ mode: "chunks", containers });
      const hits = await searchChunks(domain, chunks, query, { k });
      if (hits[0]) {
        try {
          await d.scroll({ selector: hits[0].selector });
        } catch {}
        await drawEye(hits[0].selector, "find", { containerSelector: hits[0].container, query });
      }
      state.lastAction = { verb: "find", query };
      // CONTAINERS ARE FIRST-CLASS RETRIEVAL (d-reaches): a search for an element nobody has
      // learned yet also matches the LEARNED container descriptions, and answers with the most
      // plausible container to look INSIDE — the memory helps find what it has never seen.
      let lookInside = [];
      try {
        lookInside = (await memory.searchContainers(domain, query, 3)).map((h) => ({
          score: h.score,
          name: h.meta.containerName,
          description: h.meta.containerFunctionality,
          selector: h.meta.selector,
        }));
      } catch {}
      return { query, domain, chunks: chunks.length, hits, lookInside };
    },

    // THE AGENT'S OWN IDENTIFICATION, SAVED (d-agent-identify): "the agents can also search the
    // page on their own… they selected it on their own, and now they're going to save it. But we
    // save the domain context in a certain way: you need a container and an interactive element."
    // The method takes the agent's selection, derives the container the same way the sweep does,
    // and writes the SAME record shape — one memory, whoever the author is.
    //
    // THE SIGNATURE ENFORCES THE DESCRIBING (d-describing, his original schema's design): a
    // container description is a SEARCH TARGET, authored from the asker's side, and it answers
    // three questions — FOR (the group's job on the page), HOLDS (the KINDS of things in it,
    // never instances), BESIDE (one relational clue). No save without answering. A merge improves
    // the description PER FIELD visit by visit instead of piling copies up.
    async save({ selector, name, does, container, for: forWhat, holds, beside, static: isStatic, route } = {}) {
      if (!selector) throw new Error("Automation.save: { selector } is required — the element you found");
      if (!name || !does)
        throw new Error("Automation.save: { name, does } are required — what the element is and what it does, specific to this page");
      const d = ensureDriver();
      const url = d.url();
      if (!url) throw new Error("Automation.save: no page — goto(url) first");
      const { default: memory } = await import("./memory/index.js");
      const domain = memory.parseDomain(url);

      // The container, derived the sweep's way when not given: the map answers which container
      // holds the element. No container = no save — the rule is the memory's shape itself.
      let containerSel = container;
      if (!containerSel) {
        const holder = await d.readDom({ mode: "containers", of: selector });
        containerSel = holder && holder[0] ? holder[0].selector : null;
      }
      if (!containerSel)
        throw new Error(
          `Automation.save: no container holds "${selector}" — in this system there is no element outside a container; pass { container } if you know the group`
        );

      // The element must be one of the container's own interactive elements — the enumeration is
      // the sweep's, so subSelector and type come from the same code every other record got them.
      // Identity is matched IN the page (`of`): the caller's "#pay" and the sweep's full path
      // name the same element, and only the DOM can say so.
      const items = await d.readDom({
        mode: "interactive",
        containers: [{ selector: containerSel, containerNumber: 1 }],
      });
      const el = (
        await d.readDom({
          mode: "interactive",
          containers: [{ selector: containerSel, containerNumber: 1 }],
          of: selector,
        })
      )[0];
      if (!el)
        throw new Error(
          `Automation.save: "${selector}" is not an interactive element inside "${containerSel}" — a record is a container + an INTERACTIVE element`
        );

      const anchors =
        (await d.readDom({
          mode: "anchors",
          op: "derive",
          container: containerSel,
          subSelector: el.subSelector,
          targetSelector: el.selector,
        })) || "";

      // THE MERGE, PER FIELD: one description per container, improved rather than re-piled. The
      // durable layer (FOR/HOLDS/BESIDE) lives as its own fields so the next save refines each
      // answer independently; the composed text is what embeds. NO SAVE WITHOUT ANSWERING — but
      // the questions already answered on the container stand, so a later save may improve one
      // field without retyping the others. What is refused is a question NOBODY has answered.
      const existing = (await memory.getContainers(domain)).find((c) => c.selector === containerSel);
      const merged = {
        for: forWhat || (existing && existing.for) || "",
        holds: holds || (existing && existing.holds) || "",
        beside: beside || (existing && existing.beside) || "",
      };
      const unanswered = ["for", "holds", "beside"].filter((q) => !merged[q]);
      if (unanswered.length)
        throw new Error(
          `Automation.save: the container's description is missing { ${unanswered.join(", ")} } — a description is a ` +
            "search target, authored from the asker's side: FOR = the group's job on the page (purpose, never " +
            "appearance); HOLDS = the KINDS of things in it (never instances — what is still true next visit); " +
            "BESIDE = one relational clue (where it sits)."
        );
      const containerName = merged.for;
      const containerFunctionality = `${merged.for} — holds ${merged.holds}; ${merged.beside}`;
      await memory.saveContainers(domain, [
        {
          selector: containerSel,
          containerName,
          containerFunctionality,
          ...merged,
          positionRefresh: (existing && existing.positionRefresh) || "dynamic",
          neighbors: (existing && existing.neighbors) || [], // the sweep's arrangement survives a merge
          interactive: (items || []).map(({ subSelector, innerText, type, tagName }) => ({ subSelector, innerText, type, tagName })),
        },
      ]);

      const record = {
        elementName: name,
        elementFunctionality: does,
        containerName,
        containerFunctionality,
        container: containerSel,
        subSelector: el.subSelector,
        anchors,
        selector: el.selector, // the sweep's own spelling, like every other record
        type: el.type,
        // STATIC IS THE AGENT'S ASSESSMENT (his design): authored attributes read static,
        // generated ones read dynamic — the agent judged, the record carries it.
        positionRefresh: isStatic === true ? "static" : "dynamic",
        // THE ROUTE (d-reaches): how to MAKE the element exist when it is not in the DOM — the
        // step or two that summon it (a hover, a "show more"), replayed by heal before anchors.
        ...(Array.isArray(route) && route.length ? { route: JSON.stringify(route) } : {}),
        usage: 1,
      };
      const saved = await memory.saveSelectors(domain, [record]);
      state.lastAction = { verb: "save", selector };
      return { domain, container: containerSel, saved: saved.saved, refused: saved.refused, record };
    },

    // The resolve path exposed directly — learn or preload a page. One path, two entries.
    async identify(options = {}) {
      if (!resolver || typeof resolver.identify !== "function")
        throw new Error("engine: no resolver mounted — identify needs the ladder");
      return await resolver.identify(ensureDriver(), options);
    },

    async resolve(target = {}) {
      if (!resolver) throw new Error("engine: no resolver mounted");
      const hit = await resolver.resolve(ensureDriver(), target);
      // A SELECTION IS SHOWN, acted on or not — his correction: "you should automatically
      // scroll on your selections." Centered and boxed, so a co-driver sees what was picked
      // before anything is done with it. Cheap when headless; the watcher is the point.
      if (hit && hit.selector) {
        try {
          await ensureDriver().scroll({ selector: hit.selector });
        } catch {}
        await drawEye(hit.selector, hit.rung);
      }
      return hit;
    },

    async screenshot(options) {
      return await ensureDriver().screenshot(options);
    },

    async close() {
      if (driver) await driver.close();
      driver = null;
      state.startedAt = null;
    },
  };
}
