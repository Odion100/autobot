// RFC-084 — the identify SUB-AGENT (the ladder's agent-native last resort). The LIVE pick is a
// behavioural claim proven by live smoke (it spawns a harness agent on the user's auth and looks
// at the page — non-deterministic, un-unit-testable on purpose). What IS deterministic, and what
// the whole ladder leans on, is the HONEST-MISS CONTRACT: a failed identify degrades the ladder
// to a miss, it never throws. That is what these specs pin. node --test tests/automation-identify.js
import { test } from "node:test";
import assert from "node:assert/strict";
import createIdentifier from "../automation/identify.js";

// A fake driver — identify's honest-miss contract must not require a real browser to prove.
const fakeDriver = (overrides = {}) => ({
  url: () => "https://example.com/",
  readDom: async ({ mode }) => {
    if (mode === "containers") return [];
    if (mode === "interactive") return [];
    return null;
  },
  screenshot: async () => null,
  ...overrides,
});

test("createIdentifier returns an identify function", () => {
  const id = createIdentifier();
  assert.equal(typeof id.identify, "function");
});

test("no interactive candidates → an honest null, and the trail says why (no agent is consulted)", async () => {
  const id = createIdentifier();
  const trail = [];
  // A CONTAINER BUT NOTHING IN IT. The container map has to answer for this path to be the one
  // under test — with an empty map the run stops earlier now (see the next test), which would
  // make this assertion pass or fail for the wrong reason.
  const out = await id.identify({
    driver: fakeDriver({
      readDom: async ({ mode }) => (mode === "containers" ? [{ selector: "div.card", containerNumber: 1 }] : []),
    }),
    domain: "example_com",
    target: { intent: "anything at all" },
    trail,
  });
  assert.equal(out, null, "nothing to pick from is a miss, not a pick");
  assert.ok(
    trail.some((t) => t.rung === "vision" && t.step === "no-candidates"),
    "the trail records why it missed — no candidates to reason over"
  );
});

// THE `body` FALLBACK IS GONE, and its absence is a behaviour worth pinning. identify used to
// enumerate the whole document as one container when the map came back empty — which is how an
// element came to be stored with the PAGE as its container (Odion's correction, 2026-12-06:
// there is no finding an element outside a container). An empty map is now a miss.
test("an empty container map is a MISS — the page is never enumerated as its own container", async () => {
  const id = createIdentifier();
  const trail = [];
  const asked = [];
  const out = await id.identify({
    driver: fakeDriver({
      readDom: async ({ mode, containers }) => {
        asked.push({ mode, containers: (containers || []).map((c) => c.selector) });
        return [];
      },
    }),
    domain: "example_com",
    target: { intent: "anything at all" },
    trail,
  });
  assert.equal(out, null);
  assert.ok(trail.some((t) => t.rung === "vision" && t.step === "no-containers"), "the trail names the reason");
  // the load-bearing half: nothing was ever asked for with `body` standing in as a container
  assert.ok(
    !asked.some((a) => (a.containers || []).some((c) => /^(body|html)$/i.test(c))),
    `body was offered as a container: ${JSON.stringify(asked)}`
  );
});

test("a driver that throws is caught — identify returns null and records the error, never propagates", async () => {
  const id = createIdentifier();
  const trail = [];
  const boom = fakeDriver({
    readDom: async () => {
      throw new Error("driver exploded");
    },
  });
  const out = await id.identify({ driver: boom, domain: "example_com", target: {}, trail });
  assert.equal(out, null, "a thrown driver degrades to an honest miss, not a crash");
  assert.ok(
    trail.some((t) => t.rung === "vision" && t.error),
    "the failure is recorded on the trail, so the miss is accountable"
  );
});
