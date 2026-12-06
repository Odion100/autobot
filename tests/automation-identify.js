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
  const out = await id.identify({
    driver: fakeDriver(),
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
