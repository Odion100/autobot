// smoke:origin-rule — A SUMMON NEVER GRANTS AN ORIGIN A CAPABILITY IT DID NOT DECLARE.
//
// This is RFC-083's load-bearing claim and the one that matters most if we got it wrong. Everything
// else in the feature is convenience; this is the difference between "pull your chat up anywhere"
// and "any page you right-click on can read your whole conversation and send messages as you".
//
// The decision is made by `summoner.declares(tab)`: true means the component goes INTO the page
// through the bridge it already holds, false means it goes into a shell-owned overlay and the page
// gets nothing. So every case below is really asking: which pages can talk to my agent?
//
// It mirrors `app:grants` in main.cjs deliberately — same registry, same live read, same origin
// comparison — because two answers to "is this page entitled" that can disagree is itself the bug.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const summoner = require("../electron/summon.cjs");

const REGISTRY = [
  { id: "declared", url: "http://localhost:3400", capabilities: ["agents", "components"] },
  { id: "empty-caps", url: "http://localhost:3500", capabilities: [] },
  { id: "no-caps-key", url: "http://localhost:3600" },
];

const S = summoner({
  win: { contentView: { addChildView() {}, removeChildView() {} } },
  registryCurrent: () => REGISTRY,
  bounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
});

// A tab as `declares` reads one: its kind, its appId, and the URL it is ACTUALLY on right now.
const tab = (kind, appId, url) => ({
  kind,
  appId,
  view: { webContents: { getURL: () => url, isDestroyed: () => false } },
});

test("an app that declared `agents`, on its own origin, gets the component in its page", () => {
  assert.strictEqual(S.declares(tab("app", "declared", "http://localhost:3400/anything")), true);
});

test("ABSENT CAPABILITIES MEAN NONE — a manifest with no capabilities key is not a wildcard", () => {
  // RFC-004 §2.1. The opposite default would preserve a total-grant hole forever and nothing would
  // look broken, because everything would keep working.
  assert.strictEqual(S.declares(tab("app", "no-caps-key", "http://localhost:3600/x")), false);
  assert.strictEqual(S.declares(tab("app", "empty-caps", "http://localhost:3500/x")), false);
});

test("A PLAIN WEB PAGE NEVER QUALIFIES — this is the case the overlay exists for", () => {
  assert.strictEqual(S.declares(tab("web", null, "https://example.com/")), false);
  assert.strictEqual(S.declares(tab("web", null, "https://localhost:3400/")), false);
});

test("AN APP TAB THAT NAVIGATED AWAY LOSES IT — the grant belongs to the origin, not to the tab", () => {
  // The dangerous shape: a tab opened as a trusted app, then navigated somewhere else. If the
  // decision were made on `appId` alone, any page reachable from a registered app would inherit
  // that app's capability — a link away from it would be an escalation.
  assert.strictEqual(S.declares(tab("app", "declared", "https://evil.example/")), false);
  // ...including a same-host different-PORT origin, which is a different origin and reads as one
  assert.strictEqual(S.declares(tab("app", "declared", "http://localhost:3999/")), false);
  // ...and a scheme change, which is the one people forget
  assert.strictEqual(S.declares(tab("app", "declared", "https://localhost:3400/")), false);
});

test("an appId with no registry row is not entitled — a stale tab cannot out-live its app", () => {
  assert.strictEqual(S.declares(tab("app", "was-removed", "http://localhost:3400/")), false);
});

test("a capability the app did NOT declare is refused even though it declared others", () => {
  // `declared` holds agents + components. Asking about something it never claimed must be false,
  // or the check would be "is this app trusted" rather than "did it ask for this".
  assert.strictEqual(S.declares(tab("app", "declared", "http://localhost:3400/"), "terminal"), false);
  assert.strictEqual(S.declares(tab("app", "declared", "http://localhost:3400/"), "components"), true);
});

test("nothing malformed throws — a refusal is the answer, never a crash", () => {
  // A throw here would surface as a right-click that does nothing, which is the worst shape: it
  // looks like the menu is broken rather than like the page was refused.
  for (const bad of [null, undefined, {}, tab("app", "declared", "not a url"), tab("app", "declared", "")])
    assert.strictEqual(S.declares(bad), false);
});
