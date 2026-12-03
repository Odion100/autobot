// smoke:summon-menu — WHAT THE RIGHT-CLICK ACTUALLY OFFERS, RFC-083 §1.
//
// These two claims could not be checked by anything until the vocabulary came out of
// `wireContextMenu`: the builder needed a live `context-menu` event, a real WebContents and a
// running shell to produce one item. That is a finding about the design, not about the claims — a
// claim nobody can address is one nobody will ever walk.
//
// AND THE EXTRACTION IMMEDIATELY EARNED ITSELF. With the decision visible, the menu turned out to
// refuse a summon on exactly the pages §2 was built for: it gated on `declares()` alone, written
// when the overlay was withdrawn and a non-declaring page genuinely had nowhere to put a component,
// and never reopened once the cross-origin frame replaced the overlay and served precisely those
// pages. So the whole mechanism was unreachable from the gesture that exists to reach it, and every
// test passed, because every test called `summon()` directly and none of them came through the menu.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const { buildSummonSubmenu } = require("../electron/summonMenu.cjs");
const summoner = require("../electron/summon.cjs");
const summonServer = require("../electron/summonServer.cjs");

const labels = (items) => items.map((i) => i.label || i.type);
const flat = (items) => items.flatMap((i) => (i.submenu ? [i.label, ...labels(i.submenu)] : [i.label || i.type]));

const AGENTS = [
  { id: "a1", name: "autobot", projectCode: "autobot" },
  { id: "a2", name: "systemview-test", projectCode: "systemview-test" },
  { id: "a3", name: "buapi", projectCode: "buAPI" },
];
const COMPONENTS = [{ tag: "sv-agent-chat" }, { tag: "sv-button" }, { tag: "sv-badge" }];

test("the submenu is BUILT, not awaited — a menu that resolves after the click reads as broken", () => {
  // The context menu is assembled synchronously from the event's params, so the whole vocabulary has
  // to be a plain value. If this ever returns a promise the menu appears after the click.
  const out = buildSummonSubmenu({ can: { ok: true, where: "frame" }, agents: AGENTS, components: COMPONENTS });
  assert.ok(Array.isArray(out), "the submenu must be an array, not a promise");
  assert.strictEqual(typeof out.then, "undefined");
  // ...and every live agent is already in it, rather than fetched when the submenu opens.
  const agentEntry = out.find((i) => i.label === "Summon agent");
  assert.deepStrictEqual(labels(agentEntry.submenu), ["autobot", "systemview-test", "buapi"]);
});

test("every agent entry names ONE real agent — there is no all-agents entry to choose", () => {
  // His words killing the one I had invented: "why is there an every agent injection? The tag IS an
  // agent." It was never in the manifest — the multi-agent strip is a capability mentioned in the
  // manifest's PROSE, and the menu turned prose into an option. The absence IS the claim, so it is
  // asserted against a list that deliberately contains the thing that must not appear.
  const out = buildSummonSubmenu({
    can: { ok: true, where: "frame" },
    agents: [...AGENTS, { id: "*", name: "every agent", projectCode: "*" }],
    components: COMPONENTS,
  });
  const everything = flat(out);
  assert.ok(!everything.includes("every agent"), `an all-agents entry is offered: ${JSON.stringify(everything)}`);
  const agentEntry = out.find((i) => i.label === "Summon agent");
  assert.strictEqual(agentEntry.submenu.length, 3, "one entry per real agent and no more");

  // The chat has its own branch, so it must not appear a second time in the component list.
  assert.ok(!everything.includes("sv-agent-chat"), "the chat must not be listed twice");
  assert.ok(everything.includes("sv-button") && everything.includes("sv-badge"));
});

test("a page with nothing installed is told why, rather than offered entries that do nothing", () => {
  const empty = buildSummonSubmenu({ can: { ok: true, where: "frame" }, agents: [], components: [] });
  assert.match(labels(empty).join(" | "), /No agents defined yet/);
  assert.match(labels(empty).join(" | "), /No other components installed/);
  assert.ok(empty.every((i) => i.enabled === false || i.type === "separator"), "nothing dead is clickable");
});

// ---- THE GATE, which is the one that was wrong -------------------------------------------------
const build = (withTransport) => {
  const S = withTransport ? summonServer({}) : null;
  return {
    S,
    sum: summoner({
      win: { contentView: { addChildView() {}, removeChildView() {} } },
      registryCurrent: () => [
        { id: "declared-app", url: "http://localhost:3400/", capabilities: ["agents"] },
        { id: "quiet-app", url: "http://localhost:3500/", capabilities: ["files:read"] },
      ],
      bounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
      server: S,
    }),
  };
};
const tab = (kind, appId, url) => ({ id: 1, kind, appId, view: { webContents: { getURL: () => url } } });

test("AN ORDINARY WEB PAGE CAN BE SUMMONED INTO — this is the case the whole of §2 exists for", async (t) => {
  const { S, sum } = build(true);
  await S.start();
  t.after(() => { try { S.stop(); } catch {} });

  // The regression this pins: the menu used to answer "this page cannot host a summoned component
  // yet" here, while summon() would have given it a frame immediately.
  const plain = sum.canSummon(tab("web", null, "https://example.com/reading"));
  assert.strictEqual(plain.ok, true, "a plain web page must be offered a summon");
  assert.strictEqual(plain.where, "frame", "and it goes in the cross-origin frame");

  const offered = flat(buildSummonSubmenu({ can: plain, agents: AGENTS, components: COMPONENTS }));
  assert.ok(offered.includes("Summon agent"), `the submenu must be live on a plain page: ${JSON.stringify(offered)}`);
  assert.ok(!offered.join(" ").includes("cannot summon"), "no refusal on a page the frame serves");

  // AND THE ORIGIN RULE IS UNTOUCHED BY THAT. A declaring origin is served IN-PAGE because it
  // already holds the bridge legitimately; the plain page gets a frame whose bridge lives on OUR
  // origin and never on the host's window. Opening the menu widens nothing — which is the point.
  assert.deepStrictEqual(sum.canSummon(tab("app", "declared-app", "http://localhost:3400/x")), {
    ok: true, where: "in-page",
  });
  assert.strictEqual(sum.canSummon(tab("app", "quiet-app", "http://localhost:3500/x")).where, "frame",
    "an app that declared something else is not special — it gets the frame like any other origin");
});

test("with no transport, a page that cannot be served is told why instead of being offered nothing", () => {
  const { sum } = build(false);
  const plain = sum.canSummon(tab("web", null, "https://example.com/"));
  assert.strictEqual(plain.ok, false);
  assert.match(plain.why, /transport is not running/);

  const refusal = labels(buildSummonSubmenu({ can: plain, agents: AGENTS, components: COMPONENTS }));
  assert.match(refusal.join(" "), /Cannot summon a component here/);
  assert.match(refusal.join(" "), /transport is not running/, "the refusal must say WHICH reason");

  // A declaring origin still works with no transport at all, because it needs no frame.
  assert.strictEqual(sum.canSummon(tab("app", "declared-app", "http://localhost:3400/x")).where, "in-page");
});
