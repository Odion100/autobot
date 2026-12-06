// RFC-084 slice 4 — the resolution ladder: intent → element, cheapest first.
//
//   memory → container-isolate → structural → vision (last resort)
//
// Every rung REPORTS itself: a resolution says which rung answered (the eye overlay and the
// specs read that), and a miss carries the trail of what each rung tried. The thresholds are
// options, not constants — per-container calibration is the stated direction, so the numbers
// have to be reachable before they can be tuned.
//
// The interface is the two-level query: a CONTAINER described by intent scopes and
// disambiguates; the ITEM described by intent finds within it. A stored selector is the
// container + subSelector + anchors triple — static containers are trusted without re-search,
// dynamic ones re-resolve and SELF-HEAL through whichever anchors still match.
import memoryDefault from "../memory/index.js";

const describe = ({ container, item, intent } = {}) =>
  [container, item || intent].filter(Boolean).join(" → ");

// THE LAST RESORT IS AGENT-NATIVE, NOT AN API. When memory and structure both miss, the honest
// move is not a model call baked into the engine — it is the identify SUB-AGENT (a harness agent
// that holds the Automation tool, looks at the page, and returns a structured identification that
// becomes memory). The engine provides the MECHANISM it uses (label, screenshot, the candidate
// map); it never does the looking itself. So `vision` here is an injected identifier — default
// null, and the ladder reports an honest miss when nothing is mounted. The old build's
// OpenAI-in-a-loop is deliberately not ported; the identify skill is its modern, agent-driven form.
export function createLadder({
  memory = memoryDefault,
  vision = null,
  thresholds = {},
} = {}) {
  // Measured 2026-12-05 over bge-small on short role:name texts: legitimate intent queries
  // score ≥0.73 against their element, nonsense queries ≈0.44 against everything. The floors
  // sit in the gap, not at its edge — and they are options because per-container calibration
  // is the stated direction.
  const T = { memory: 0.62, container: 0.55, item: 0.55, high: 0.75, margin: 0.04, ...thresholds };

  // CONFIDENCE, not just a floor. The eval's worst failures were all the same shape: a borderline
  // hit (just over threshold) trusted when a sibling scored almost the same — repeated listings
  // whose embedded docs are near-identical, so the WRONG one answered confidently and vision never
  // got a look. A clear win (>= T.high) is still trusted even if the runner-up is close; but a
  // BORDERLINE win must separate from the pack by T.margin, or it is not trusted and the ladder
  // falls through — to the next rung, and ultimately to the identify agent that disambiguates by
  // looking. So "two listings score 0.67 and 0.66" stops being a confident wrong answer.
  const confident = (ranked, floor) => {
    const top = ranked && ranked[0] ? ranked[0].score : -1;
    if (top < floor) return false;
    if (top >= T.high) return true; // a clear win is trusted even with a close runner-up
    const next = ranked && ranked[1] ? ranked[1].score : 0;
    // BETWEEN THE FLOOR AND T.high A WIN MUST STAND ON ITS OWN HEIGHT, not only on separation.
    // Measured 2026-12-05: on a broad container (the whole laptop grid) the best item match peaks
    // at ~0.55 — barely over the floor — yet was trusted because the field was spread, so a
    // margin over the runner-up existed. That "vaguely related, and it was there" win is the wrong
    // item, and trusting it is also what starves vision (it never falls through). So require at
    // least the midpoint from the floor to T.high; below it, NOT confident — the ladder falls
    // through to a more specific container (the per-item card) and ultimately to the identify
    // agent. At or above the midpoint, separation still decides: a real runner-up must be cleared
    // by T.margin; a lone candidate that high stands on its own.
    if (top < (floor + T.high) / 2) return false;
    const hasRunnerUp = next >= floor;
    return hasRunnerUp ? top - next >= T.margin : true;
  };

  // THE ITEM HALF, SCORED ON ITS OWN. A stored selector's doc is two-level — "container: purpose
  // → element: purpose" — and searchSelectors scores the whole thing against "container → item".
  // On a listing/nav the CONTAINER phrase can dominate: a sibling's record matches the shared
  // container so strongly the combined score sails past T.high while its ELEMENT half is the wrong
  // item (measured 2026-12-05: quotes "world tag" → learned Einstein-author @0.915; HN "comments"
  // → learned "new" @0.825). The combined score cannot see that mismatch; this scores ONLY the
  // item intent against ONLY the stored element half, so the mismatch becomes visible. Returns
  // null when there is no item intent or no element text to separate on (a container-only target),
  // leaving the combined floor to decide.
  const itemHalfScore = async (domain, hit, target) => {
    const itemIntent = target.item || target.intent || "";
    const elementText = `${hit.meta.elementName || ""}: ${hit.meta.elementFunctionality || ""}`
      .replace(/^:\s*/, "")
      .trim();
    if (!itemIntent || !elementText) return null;
    const res = await memory.searchLive(domain, [{ text: elementText, meta: {} }], itemIntent, 1);
    return res && res[0] ? res[0].score : null;
  };

  // ---- rung 1: memory ----
  const tryMemory = async (driver, domain, target, trail) => {
    const query = describe(target);
    const hits = await memory.searchSelectors(domain, query, 3, target.type ? { type: target.type } : {});
    trail.push({ rung: "memory", query, hits: hits.length, top: hits[0]?.score ?? null, next: hits[1]?.score ?? null });
    // REPEATED-SIBLING GUARD — a dynamic hit must be confident on BOTH halves. On a listing page
    // every per-item record embeds almost identically, so a single learned sibling can answer for
    // another and heal to the WRONG element. Two shapes of that bug, two conditions, and a dynamic
    // hit is trusted only when it clears both:
    //   (a) the COMBINED score reaches T.high. A borderline 0.62–0.75 means "a DIFFERENT item's
    //       record" — measured, a cat intent resolving to the learned dog button at 0.676, with no
    //       runner-up for a margin to catch. Below T.high, abstain.
    //   (b) the ITEM half independently reaches T.item. The container phrase can dominate the
    //       combined score past T.high while the element half is the wrong item (quotes "world
    //       tag" → Einstein-author @0.915 combined; HN "comments" → "new" @0.825). The combined
    //       score is blind to that; itemHalfScore is not.
    // Either miss and memory ABSTAINS, so the live container/structural rungs (and the identify
    // agent) resolve the right sibling fresh. STATIC hits (nav, a fixed control) are unique — a
    // moderate match is fine, so they keep the lower T.memory floor and never reach this guard.
    if (hits[0] && hits[0].meta.positionRefresh !== "static") {
      const combined = hits[0].score;
      const itemScore = await itemHalfScore(domain, hits[0], target);
      const belowCombined = combined < T.high;
      const belowItem = itemScore !== null && itemScore < T.item;
      if (belowCombined || belowItem) {
        trail.push({
          rung: "memory",
          abstain: `dynamic hit not confident on both halves — a sibling's record, resolving live`,
          combined: Number(combined.toFixed(3)),
          item: itemScore === null ? null : Number(itemScore.toFixed(3)),
        });
        return null;
      }
    }
    for (const hit of hits) {
      if (hit.score < T.memory) break;
      const meta = hit.meta;
      // Static is TRUSTED: it exists or it doesn't — no re-search.
      if (meta.positionRefresh === "static") {
        const live = await driver.readDom({ mode: "text", selector: meta.selector });
        if (live !== null) return { ...meta, rung: "memory", healed: false };
        continue;
      }
      // Dynamic: resolution goes THROUGH the anchors, not the last-seen concrete path — on a
      // reordered page the old path can still match SOMETHING, and that something is the wrong
      // element. The anchors+subSelector pair is the real selector; the concrete path is a note.
      if (meta.anchors && meta.subSelector) {
        const healed = await driver.readDom({
          mode: "anchors",
          op: "heal",
          anchors: meta.anchors,
          subSelector: meta.subSelector,
        });
        if (healed && healed.selector) {
          const moved = healed.selector !== meta.selector;
          const repaired = { ...meta, selector: healed.selector, anchors: healed.anchors };
          if (moved) await memory.saveSelectors(domain, [repaired]); // the repair is saved, not re-derived next visit
          else await bumpUsage(domain, repaired, driver);
          trail.push({ rung: "memory", healed: moved, selector: healed.selector });
          return { ...repaired, rung: "memory", healed: moved };
        }
        continue; // anchors all dead — this memory is stale for today's page; let the next rung look
      }
      // No anchors stored: the concrete path is all there is.
      const live = await driver.readDom({ mode: "text", selector: meta.selector });
      if (live !== null) {
        await bumpUsage(domain, meta, driver);
        return { ...meta, rung: "memory", healed: false };
      }
    }
    return null;
  };

  // ---- rung 2: a remembered container isolates its items — deterministic enumeration ----
  const tryContainerMap = async (driver, domain, target, trail) => {
    if (!target.container) return null;
    const containers = await memory.searchContainers(domain, target.container, 2);
    trail.push({ rung: "container", hits: containers.length, top: containers[0]?.score ?? null });
    for (const c of containers) {
      if (c.score < T.container) break;
      const sel = c.meta.selector;
      const live = await driver.readDom({ mode: "text", selector: sel });
      if (live === null) continue;
      // Enumerate the container's LIVE interactive elements and match the item within —
      // scoped search, never the whole page.
      const items = await driver.readDom({
        mode: "interactive",
        containers: [{ selector: sel, containerNumber: 1 }],
        targetType: target.type,
      });
      if (!items.length) continue;
      const hit = await matchItems(domain, items, target, trail, "container");
      if (hit) return { ...hit, container: sel, rung: "container" };
    }
    return null;
  };

  // ---- rung 3: structural — live containers + the a11y tree, text-first, no vision ----
  const tryStructural = async (driver, domain, target, trail) => {
    // 3a: discover containers live and scope by the container description.
    if (target.container) {
      const found = await driver.readDom({ mode: "containers" });
      if (found.length) {
        const ranked = await memory.searchLive(
          domain,
          found.map((c) => ({ text: c.innerText.slice(0, 500), meta: { selector: c.selector, repeatedSibling: !!c.repeatedSibling } })),
          target.container,
          6
        );
        // CONTAINERS BREAK DOWN TO CONTAINERS — his model: a container is supposed to get you
        // DOWN to the element, not stop at a broad group holding three listings. The container
        // script already emits each repeated sub-listing as its own candidate; the ranking is
        // where the descent happens. Within the confidence band, a SPECIFIC sub-container (a
        // repeated sibling, or simply a longer/more-nested selector) is preferred over the broad
        // group it sits in — because the item lives in the one listing, and matching inside the
        // broad group grabs whichever sibling's item comes first. Outside the band, score wins.
        const viable = ranked.filter((r) => r.score >= T.container);
        viable.sort((a, b) => {
          if (Math.abs(a.score - b.score) < 0.08) {
            const sib = (b.meta.repeatedSibling ? 1 : 0) - (a.meta.repeatedSibling ? 1 : 0);
            if (sib) return sib;
            return (b.meta.selector || "").length - (a.meta.selector || "").length; // more specific first
          }
          return b.score - a.score;
        });
        trail.push({ rung: "structural", step: "containers", hits: viable.length, top: viable[0]?.score ?? null, specific: viable[0]?.meta.repeatedSibling || false });
        for (const r of viable) {
          const items = await driver.readDom({
            mode: "interactive",
            containers: [{ selector: r.meta.selector, containerNumber: 1 }],
            targetType: target.type,
          });
          const hit = await matchItems(domain, items, target, trail, "structural");
          if (hit) return { ...hit, container: r.meta.selector, rung: "structural" };
        }
      }
    }
    // 3b: the a11y tree — role/name structure over the whole page.
    const { nodes } = await driver.axTree();
    let actionable;
    if (target.type === "typeable") {
      // Real inputs outrank comboboxes: a <select> answers "combobox" too, and on a page
      // with both, the dropdown beside a search bar can out-embed the bar itself (measured
      // 2026-12-05: eBay's category select beat the search input for a type intent). The
      // combobox is only a candidate when the page offers nothing to type into.
      const inputs = nodes.filter((n) => ["textbox", "searchbox"].includes(n.role));
      actionable = inputs.length ? inputs : nodes.filter((n) => n.role === "combobox");
    } else {
      actionable = nodes.filter(
        (n) =>
          ["button", "link", "checkbox", "radio", "combobox", "slider"].includes(n.role) ||
          !target.type
      );
    }
    if (actionable.length) {
      const ranked = await memory.searchLive(
        domain,
        actionable.map((n) => ({ text: `${n.role}: ${n.name}`, meta: { selector: n.selector, ref: n.ref } })),
        describe(target),
        3
      );
      trail.push({ rung: "structural", step: "axTree", hits: ranked.length, top: ranked[0]?.score ?? null, next: ranked[1]?.score ?? null });
      if (confident(ranked, T.item))
        return { selector: ranked[0].meta.selector, ref: ranked[0].meta.ref, rung: "structural" };
    }
    return null;
  };

  // Item matching WITHIN a scoped container: live content embedded temporarily, searched by
  // the item description — natural-language selection's working embed, not permanent memory.
  const matchItems = async (domain, items, target, trail, rung) => {
    if (!items.length) return null;
    const ranked = await memory.searchLive(
      domain,
      items.map((el, i) => ({
        text: `${el.innerText || ""} ${el.attributes || ""}`.trim() || el.tagName,
        meta: { i },
      })),
      target.item || target.intent || "",
      3
    );
    trail.push({ rung, step: "items", hits: ranked.length, top: ranked[0]?.score ?? null, next: ranked[1]?.score ?? null });
    if (confident(ranked, T.item)) return items[ranked[0].meta.i];
    return null;
  };

  // Usage economics, promoted from the legacy saveIdentifier: a selector that keeps resolving
  // earns STATIC (trusted, never re-searched); young ones keep pruning their anchors.
  const bumpUsage = async (domain, meta, driver) => {
    const usage = (meta.usage || 0) + 1;
    const update = { ...meta, usage };
    if (usage > 3) update.positionRefresh = "static";
    await memory.saveSelectors(domain, [update]);
  };

  return {
    thresholds: T,

    // The PRIMITIVE: intent → element. Runs under every selection; identify is the same path
    // exposed directly.
    async resolve(driver, target = {}) {
      const domain = memory.parseDomain(driver.url());
      if (!domain) throw new Error("ladder: no page to resolve against — goto(url) first");
      const trail = [];

      const rungs = [tryMemory, tryContainerMap, tryStructural];
      for (const rung of rungs) {
        const hit = await rung(driver, domain, target, trail);
        if (hit) {
          await learn(domain, hit, target, driver);
          return { ...hit, trail };
        }
      }

      // Vision, LAST — and only if mounted. The agent doing the work never runs the sweep;
      // it receives the result.
      if (vision) {
        const hit = await vision.identify({ driver, domain, target, trail });
        trail.push({ rung: "vision", hit: !!hit });
        if (hit) {
          await learn(domain, { ...hit, rung: "vision" }, target, driver);
          return { ...hit, rung: "vision", trail };
        }
      }

      const err = new Error(
        `ladder: could not resolve ${JSON.stringify(describe(target))} on ${domain} — rungs tried: ${trail
          .map((t) => `${t.rung}${t.step ? `/${t.step}` : ""}`)
          .join(", ")}`
      );
      err.trail = trail;
      throw err;
    },

    // The direct entry — and it is INTENT-FIRST (his correction, 2026-12-05: "it's about your
    // intent... you are doing something... you're trying to get to something. There might be
    // multiple things you want to click"). The caller is mid-task and hands over what it is
    // trying to do — one intent or several — and the answer is AIMED: ranked candidates per
    // intent, the elements you would act on, not an undirected inventory. The page gets learned
    // along the way (what was identified becomes the domain's memory, next visit is a cheap
    // hit), but the learning rides the task; it is not the point. With NO intent this is the
    // degenerate preload case: learn the page (or one container of it) whole.
    async identify(driver, { intent, intents, container } = {}) {
      const domain = memory.parseDomain(driver.url());
      if (!domain) throw new Error("ladder: no page to identify — goto(url) first");
      const wanted = [...(Array.isArray(intents) ? intents : []), ...(intent ? [intent] : [])].filter(Boolean);

      const containers = container
        ? [{ selector: container, containerNumber: 1 }]
        : await driver.readDom({ mode: "containers" });

      // An element belongs to its MOST SPECIFIC container — the listing, not the grid, not the
      // body. Repeated siblings first, then deepest paths; an element claimed once is not
      // re-saved under an ancestor, or the broad record's doc (carrying every product's text)
      // outranks the precise one and the two-level query stops disambiguating.
      containers.sort(
        (a, b) =>
          (b.repeatedSibling === true) - (a.repeatedSibling === true) ||
          b.selector.length - a.selector.length
      );
      const claimed = new Set();

      const identifications = [];
      // ORPHANS: page-level controls that sit inside no discovered container (a lone search box
      // beside the grid) still exist — they are identified under a page-level pseudo-container,
      // or they would be invisible to memory while perfectly visible to the structural rung.
      const withOrphans = [
        ...containers,
        ...(container ? [] : [{ selector: "body", containerNumber: 0, pseudo: true }]),
      ];
      for (const c of withOrphans) {
        const all = await driver.readDom({
          mode: "interactive",
          containers: [{ selector: c.selector, containerNumber: c.containerNumber || 1 }],
        });
        // A container whose every element was claimed by a more specific child is still a real
        // container — its record keeps its WHOLE interactive map; only the ELEMENT records
        // belong to the most specific holder.
        const items = all.filter((el) => !claimed.has(el.selector));
        if (!items.length && c.pseudo) continue;
        for (const el of items) claimed.add(el.selector);
        const containerName = c.pseudo
          ? "the page"
          : (c.innerText || "").slice(0, 80) || c.selector;
        // Each element leaves with its anchors derived NOW — the resilience the next visit's
        // healing spends. Derived at identify time because this is the moment the page is known good.
        for (const el of items) {
          el.anchors =
            (await driver.readDom({
              mode: "anchors",
              op: "derive",
              container: c.selector,
              subSelector: el.subSelector,
              targetSelector: el.selector,
            })) || "";
        }
        identifications.push({
          container: {
            selector: c.selector,
            containerName,
            containerFunctionality: (c.innerText || "").slice(0, 200),
            positionRefresh: "dynamic",
            interactive: all.map(({ subSelector, innerText, type, tagName }) => ({
              subSelector,
              innerText,
              type,
              tagName,
            })),
          },
          elements: items.map((el) => ({
            elementName: el.innerText || el.tagName,
            elementFunctionality: `${el.type} — ${el.innerText || el.attributes || el.tagName}`,
            containerName,
            containerFunctionality: (c.innerText || "").slice(0, 200),
            container: c.selector,
            subSelector: el.subSelector,
            selector: el.selector,
            anchors: el.anchors || "",
            type: el.type,
            positionRefresh: "dynamic",
          })),
        });
      }

      await memory.saveContainers(domain, identifications.map((i) => i.container));
      await memory.saveSelectors(
        domain,
        identifications.flatMap((i) => i.elements)
      );

      // THE AIMED ANSWER. Each intent is matched against everything just identified — live
      // content, temporarily embedded, searched by what the caller is trying to do — and comes
      // back as ranked CANDIDATES (there may be several things worth clicking; the caller or its
      // agent picks). Matching runs over the identified elements' two-level docs, so a repeated
      // item is already disambiguated by its container.
      let matched;
      if (wanted.length) {
        const elements = identifications.flatMap((i) => i.elements);
        const live = elements.map((e, i) => ({
          text: `${e.containerName}: ${e.containerFunctionality} → ${e.elementName}: ${e.elementFunctionality}`,
          meta: { i },
        }));
        matched = [];
        for (const want of wanted) {
          const hits = await memory.searchLive(domain, live, want, 5);
          matched.push({
            intent: want,
            candidates: hits.map((h) => ({ score: h.score, ...elements[h.meta.i] })),
          });
        }
      }

      return {
        domain,
        containers: identifications.length,
        ...(matched ? { intents: matched } : {}),
        identifications,
      };
    },
  };

  // Save-back: a successful resolution records what resolution learned — the anchors derived
  // at the moment of success are what self-healing spends later.
  async function learn(domain, hit, target, driver) {
    if (!hit.selector || !hit.container || hit.rung === "memory") return;
    let anchors = hit.anchors;
    if (!anchors && hit.subSelector) {
      anchors = await driver.readDom({
        mode: "anchors",
        op: "derive",
        container: hit.container,
        subSelector: hit.subSelector,
        targetSelector: hit.selector,
      });
    }
    // A RICH HIT CARRIES THE INTELLIGENCE — when the identify agent resolved it, the semantic
    // name, what it does, and the static/dynamic judgment come FROM the agent and must be saved,
    // not overwritten by the raw intent and a hard-coded "dynamic". A structural/container hit
    // has none of those, so it falls back to the intent text and dynamic, exactly as before.
    await memory.saveSelectors(domain, [
      {
        elementName: hit.elementName || target.item || target.intent || hit.innerText || hit.selector,
        elementFunctionality: hit.elementFunctionality || target.item || target.intent || "",
        containerName: hit.containerName || target.container || "",
        containerFunctionality: hit.containerFunctionality || target.container || "",
        container: hit.container,
        subSelector: hit.subSelector || "",
        anchors: anchors || "",
        selector: hit.selector,
        type: hit.type || target.type || "",
        positionRefresh: hit.positionRefresh || "dynamic",
        usage: 1,
      },
    ]);
  }
}
