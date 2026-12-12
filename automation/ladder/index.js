// RFC-084 slice 4 — the resolution ladder: intent → element, cheapest first.
//
//   memory → container-isolate → structural → page text → vision (last resort)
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
import { searchChunks } from "../pageText.js";

const describe = ({ container, item, intent } = {}) =>
  [container, item || intent].filter(Boolean).join(" → ");

// THE ARRANGEMENT (d-reaches) — "even if the anchor isn't there, maybe you can grab something
// else": containers know their neighbors. Pure geometry over the rects the container script now
// carries, so it is computable (and testable) without a page. relationOf(a, b) says how A stands
// relative to B — inside, above, below, leftOf, rightOf — or null when they merely overlap.
export const relationOf = (a, b) => {
  if (!a || !b) return null;
  const within =
    a.top >= b.top - 2 &&
    a.left >= b.left - 2 &&
    a.top + a.height <= b.top + b.height + 2 &&
    a.left + a.width <= b.left + b.width + 2;
  if (within) return "inside";
  const vOverlap = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  if (vOverlap > Math.min(a.height, b.height) / 2) {
    if (a.left >= b.left + b.width) return "rightOf";
    if (b.left >= a.left + a.width) return "leftOf";
    return null;
  }
  if (a.top >= b.top + b.height) return "below";
  if (b.top >= a.top + a.height) return "above";
  return null;
};

// A container's neighbors: the nearest other container per relation, at most four entries. Each
// entry reads "the neighbor stands <relation> me" — the walk inverts nothing.
export const neighborsOf = (c, all) => {
  if (!c.rect) return [];
  const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const mine = center(c.rect);
  const best = new Map(); // relation -> { selector, d }
  for (const o of all) {
    if (o === c || o.selector === c.selector || !o.rect) continue;
    const rel = relationOf(o.rect, c.rect);
    if (!rel) continue;
    const oc = center(o.rect);
    const d = Math.hypot(oc.x - mine.x, oc.y - mine.y);
    const held = best.get(rel);
    if (!held || d < held.d) best.set(rel, { selector: o.selector, d });
  }
  return [...best.entries()].map(([relation, { selector }]) => ({ selector, relation }));
};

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

  // CONFIDENCE, not just a floor — and SEPARATION decides even at the top of the range. The evals
  // kept finding the same shape: two lexically-near candidates scoring almost the same, the WRONG
  // one on top, trusted because it was "high", and vision never got a look. The first fix trusted
  // any clear win (>= T.high) regardless of the runner-up — and that was exactly wrong for similar
  // siblings: measured 2026-12-05, an axTree match returned "Acer Aspire A315-31-C33J" for an
  // "Acer Aspire 3 Black" intent at 0.776 with a sibling right behind it, and the HN logo @0.796
  // beat the real "new" link because both matched the "navigation bar" container phrase. Two things
  // scoring within T.margin of each other means the query does NOT distinguish them — height does
  // not rescue that. So:
  //   • a real RUNNER-UP (another candidate over the floor) must be cleared by T.margin, at ANY
  //     height — otherwise it is ambiguous and the ladder falls through to the identify agent, which
  //     disambiguates by looking. This is what unstarves vision on the hard cases.
  //   • a LONE candidate separates from nothing, so it stands on its own HEIGHT: it must clear the
  //     midpoint from the floor to T.high. Below that it is "vaguely related, and the only thing
  //     here" — the broad-container weak win (the whole laptop grid peaking at ~0.55) — and defers.
  const confident = (ranked, floor) => {
    const top = ranked && ranked[0] ? ranked[0].score : -1;
    if (top < floor) return false;
    const next = ranked && ranked[1] ? ranked[1].score : 0;
    const hasRunnerUp = next >= floor;
    if (hasRunnerUp) return top - next >= T.margin; // separation decides, even above T.high
    if (top >= T.high) return true; // a lone, clearly strong win stands alone
    return top >= (floor + T.high) / 2; // a lone borderline win must clear the midpoint
  };

  // A TIE IS NOT BROKEN BY A BETTER SCORE — it is broken by a DISTINGUISHING WORD.
  //
  // When two candidates sit within T.margin, the ladder deferred to vision. That is right when the
  // intent is genuinely ambiguous and wrong when it is not: embedding two short, structurally
  // identical strings ("textbox: Email" / "textbox: Password") packs them close together no matter
  // how different they read to a person. Measured on a live Google account chooser the same day:
  // four identical rows, a strong top at 0.957, a margin of 0.038 under a 0.04 threshold — so it
  // deferred, and vision then failed twice. No better picture would have separated them; the
  // account name in the intent would have, instantly.
  //
  // So before deferring: do the intent's distinctive words single one candidate out? Only a UNIQUE
  // winner counts. Four identical rows share every word, nothing is unique, and the tie stands —
  // which is correct, because there the intent really has not said which row it means.
  const STOP = new Set(["the", "a", "an", "my", "this", "that", "of", "for", "to", "in", "on", "and",
    "or", "with", "button", "link", "field", "box", "input", "click", "please", "it", "its"]);
  const distinctive = (phrase) =>
    String(phrase || "").toLowerCase().split(/[^a-z0-9@._-]+/).filter((w) => w.length > 2 && !STOP.has(w));

  const lexicalWinner = (ranked, phrase, floor) => {
    const words = distinctive(phrase);
    if (!words.length || !ranked || !ranked.length) return null;
    const hits = (r) => {
      const text = String(r.text || "").toLowerCase();
      return words.filter((w) => text.includes(w)).length;
    };
    // Word hits are counted over EVERY candidate, so a below-floor rival that the intent names
    // more precisely can still block a pick — but only a candidate the embedding also put above
    // the floor may WIN. Lexical evidence corroborates a semantic result; it never overrides one.
    const scored = ranked.map((r) => ({ r, n: hits(r) }));
    const best = Math.max(...scored.map((x) => x.n));
    if (!best) return null;
    const winners = scored.filter((x) => x.n === best);
    if (winners.length !== 1) return null; // a tie on words is still a tie — four identical rows
    const winner = winners[0];
    return (winner.r.score ?? -1) >= floor ? winner.r : null;
  };

  // confident() OR a unique lexical winner. One door, so every rung breaks ties the same way.
  //
  // This also rescues the LONE BORDERLINE WIN, which confident() sends to vision: one candidate
  // over the floor but under the midpoint between floor and T.high. Measured on a login fixture
  // 2026-12-06 — "textbox: Password" at 0.618 against "textbox: Email" at 0.435, under a 0.65
  // midpoint, so the right answer was already in hand and thrown away. A single candidate the
  // intent names by word is not a borderline guess; it is the answer with a second witness.
  const pick = (ranked, floor, phrase, trail, rung) => {
    if (confident(ranked, floor)) return ranked[0];
    const byWord = lexicalWinner(ranked, phrase, floor);
    if (byWord && trail) trail.push({ rung, step: "lexical-tiebreak", on: String(phrase).slice(0, 60) });
    return byWord || null;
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
        let healed = await driver.readDom({
          mode: "anchors",
          op: "heal",
          anchors: meta.anchors,
          subSelector: meta.subSelector,
        });
        // THE ROUTE (d-reaches): anchors only heal what is IN the DOM — an element behind a
        // hover, a dropdown, a "show more" does not exist until something is done. A record that
        // carries its summoning steps gets them replayed, then the anchors walk again.
        if (!healed && meta.route) {
          let steps = [];
          try {
            steps = JSON.parse(meta.route);
          } catch {}
          if (Array.isArray(steps) && steps.length) {
            trail.push({ rung: "memory", route: steps.length });
            for (const s of steps) {
              try {
                if (s.verb === "click") await driver.click(s.selector);
                else if (s.verb === "hover") await driver.hover(s.selector);
                else if (s.verb === "type") await driver.type(s.selector, s.text || "");
                else if (s.verb === "press") await driver.press(s.key || s.text);
              } catch {}
            }
            healed = await driver.readDom({
              mode: "anchors",
              op: "heal",
              anchors: meta.anchors,
              subSelector: meta.subSelector,
            });
          }
        }
        if (healed && healed.selector) {
          const moved = healed.selector !== meta.selector;
          // A SIGHTING RESETS BOTH EXPIRY SIGNALS — the clock and the miss count. A selector he
          // keeps using can never age out from under him. A CLIMBED heal (anchor-from-anchor:
          // the container re-derived under a live ancestor) repairs the container too.
          const repaired = {
            ...meta,
            // the store key is container::subSelector — a climbed repair moves the container, so
            // the original id rides along or the repair would mint a duplicate beside a corpse
            id: meta.id || (String(hit.id || "").startsWith("sel:") ? String(hit.id).slice(4) : hit.id),
            selector: healed.selector,
            anchors: healed.anchors,
            misses: 0,
            seenAt: Date.now(),
            ...(healed.container ? { container: healed.container } : {}),
          };
          if (moved) await memory.saveSelectors(domain, [repaired]); // the repair is saved, not re-derived next visit
          else await bumpUsage(domain, repaired, driver);
          trail.push({ rung: "memory", healed: moved, climbed: !!healed.climbed, selector: healed.selector });
          return { ...repaired, rung: "memory", healed: moved };
        }
        // ANCHORS ALL DEAD. The record described a listing that is no longer on this page, and
        // nothing used to happen here: the dead record stayed, was scored against every future
        // intent, and the domain's memory only ever grew. One miss is a page half-loaded or a
        // logged-out view; the SECOND removes it.
        const missed = await memory.noteMiss(domain, { ...meta, storeId: hit.id });
        trail.push({ rung: "memory", missed: true, forgotten: !!missed.forgotten, misses: missed.misses });
        continue; // let the next rung look at today's page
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

  // THE WALK (d-reaches): a remembered container whose selector is dead is found again FROM A
  // LIVE LANDMARK — any remembered neighbor that still resolves, plus the remembered relation,
  // narrows the live container map to the candidates standing where the dead one stood; the
  // container's own description picks among them. Null when no landmark lives or nothing fits.
  const walkFromLandmark = async (driver, domain, meta, trail) => {
    let neighbors = [];
    try {
      // searchContainers inflates meta (neighbors already an array); raw meta carries the string
      neighbors = Array.isArray(meta.neighbors) ? meta.neighbors : JSON.parse(meta.neighbors || "[]");
    } catch {}
    if (!neighbors.length) return null;
    const liveMap = await driver.readDom({ mode: "containers" });
    if (!liveMap || !liveMap.length) return null;
    const bySel = new Map(liveMap.map((c) => [c.selector, c]));
    for (const n of neighbors) {
      const landmark = bySel.get(n.selector);
      if (!landmark || !landmark.rect) continue;
      // stored as "the neighbor stands <relation> me" — so the dead container is the candidate
      // the LANDMARK stands in that same relation to
      const cands = liveMap.filter(
        (c) => c.selector !== n.selector && c.rect && relationOf(landmark.rect, c.rect) === n.relation
      );
      if (!cands.length) continue;
      const ranked = await memory.searchLive(
        domain,
        cands.map((c) => ({ text: (c.innerText || c.selector).slice(0, 400), meta: { selector: c.selector } })),
        `${meta.containerName || ""}: ${meta.containerFunctionality || ""}`,
        1
      );
      if (ranked[0] && ranked[0].score >= T.container) {
        trail.push({ rung: "container", walked: true, from: n.selector, relation: n.relation, to: ranked[0].meta.selector });
        return ranked[0].meta.selector;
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
      let sel = c.meta.selector;
      let live = await driver.readDom({ mode: "text", selector: sel });
      if (live === null) {
        sel = await walkFromLandmark(driver, domain, c.meta, trail);
        if (!sel) continue;
        live = await driver.readDom({ mode: "text", selector: sel });
        if (live === null) continue;
      }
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
      const chosen = pick(ranked, T.item, describe(target), trail, "structural");
      if (chosen) {
        // ...AND IT NAMES THE CONTAINER IT WAS FOUND IN. This rung searched the a11y tree over the
        // whole page, so without this the answer is an element belonging to no container — which
        // is the one thing the system does not have ("there is NO finding an element outside a
        // container"). The map answers which container holds it; if none does, the hit is dropped
        // rather than returned as an orphan.
        const holder = await driver.readDom({ mode: "containers", of: chosen.meta.selector });
        const container = holder && holder[0] ? holder[0].selector : null;
        if (!container) {
          trail.push({ rung: "structural", step: "axTree", dropped: "no container holds it" });
          return null;
        }
        return { selector: chosen.meta.selector, ref: chosen.meta.ref, container, rung: "structural" };
      }
    }
    return null;
  };

  // ---- rung 4: page text — what the page SAYS, searched with provenance (d-page-rag) ----
  // Intent phrased nothing like the markup's structure is caught by the page's own words: "the
  // thing about returns" hits the refund paragraph, and the paragraph's chunk knows its element
  // and container. An interactive hit IS the answer; a CONTENT hit found the PLACE — the
  // actionable element is resolved inside that chunk's own container, never page-wide.
  const tryPageText = async (driver, domain, target, trail) => {
    const containers = await driver.readDom({ mode: "containers" });
    const chunks = await driver.readDom({ mode: "chunks", containers });
    if (!chunks || !chunks.length) return null;
    const query = describe(target);
    const found = await searchChunks(domain, chunks, query, {
      k: 5,
      search: (d, items, q, k) => memory.searchLive(d, items, q, k),
    });
    trail.push({ rung: "pageText", chunks: chunks.length, hits: found.length, top: found[0]?.score ?? null, exact: !!found[0]?.exact });
    // One tie door for every rung: scored hits go through pick(); an exact hit of the intent's
    // words is already the lexical winner by construction, so exact-only hits ride as candidates
    // with their presence as the score floor.
    const ranked = found.map((h) => ({ score: h.score ?? T.item, text: h.text, meta: h }));
    const chosen = pick(ranked, T.item, query, trail, "pageText");
    if (!chosen) return null;
    const c = chosen.meta;
    if (c.type !== "content")
      return { selector: c.selector, subSelector: c.subSelector, container: c.container, type: c.type, rung: "pageText" };
    const items = await driver.readDom({
      mode: "interactive",
      containers: [{ selector: c.container, containerNumber: c.containerNumber || 1 }],
      targetType: target.type,
    });
    const hit = await matchItems(domain, items, target, trail, "pageText");
    if (hit) return { ...hit, container: c.container, rung: "pageText" };
    trail.push({ rung: "pageText", dropped: "content hit, no actionable element in its container" });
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
    const chosen = pick(ranked, T.item, target.item || target.intent || "", trail, rung);
    return chosen ? items[chosen.meta.i] : null;
  };

  // Usage economics, promoted from the legacy saveIdentifier: a selector that keeps resolving
  // earns STATIC (trusted, never re-searched); young ones keep pruning their anchors.
  const bumpUsage = async (domain, meta, driver) => {
    const usage = (meta.usage || 0) + 1;
    const update = { ...meta, usage, misses: 0, seenAt: Date.now() };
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

      const rungs = [tryMemory, tryContainerMap, tryStructural, tryPageText];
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

      // INTENT-FIRST: POINT AT THE CONTAINER, THEN DRILL IN — do not learn the whole page. Odion's
      // model (2026-12-06): map the containers (cheap, done above), then narrow to the one(s) the
      // intent fits and enumerate/anchor ONLY inside those. The page is mostly distracting junk you
      // would never click; looking at every element on it is the overwhelm he designed AGAINST. So
      // when the caller handed intents (and did not name an explicit container), scope the per-
      // element work to the containers whose own text matches the intent — searched over the
      // container MAP, which is a handful of coarse groups, not the page's hundreds of elements.
      let scoped = containers;
      if (wanted.length && !container && containers.length > 1) {
        const docs = containers.map((c, i) => ({ text: (c.innerText || c.selector).slice(0, 400), meta: { i } }));
        const pick = new Set();
        for (const want of wanted) {
          const hits = await memory.searchLive(domain, docs, want, 3);
          for (const h of hits) pick.add(h.meta.i);
        }
        if (pick.size) scoped = [...pick].map((i) => containers[i]);
      }

      const identifications = [];
      // ORPHANS: page-level controls that sit inside no discovered container (a lone search box
      // beside the grid) still exist — they are identified under a page-level pseudo-container,
      // or they would be invisible to memory while perfectly visible to the structural rung. The
      // body-pseudo reads EVERY interactive element on the page, so it is the whole-page vacuum —
      // kept ONLY for the bare preload (no intent, no named container), never when we narrowed by
      // intent, or the narrowing it just did would be undone one line later.
      const withOrphans = [
        ...scoped,
        ...(!container && !wanted.length ? [{ selector: "body", containerNumber: 0, pseudo: true }] : []),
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
            // THE ARRANGEMENT rides every sweep: which container stands where, so a dead one is
            // findable again from whichever neighbor still lives.
            neighbors: c.pseudo ? [] : neighborsOf(c, containers),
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
