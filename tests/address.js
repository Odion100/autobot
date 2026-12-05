// smoke:address — WHAT HE TYPED, AND WHERE IT ACTUALLY GOES.
//
// "Also when you do split you don't have a URL box for the other tabs." Giving the second area
// its own box is what made this worth testing: the rule that turns typed text into a url used to
// live inside the chrome's submit handler, reachable by exactly one box and by no test at all.
// Two boxes running two copies of a guess is a guess that drifts, so it moved to one module.
//
// Run: npm run smoke:address
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { toUrl } = require("../electron/address.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

{
  // An address that already says what it is is left ALONE. The old rule tested `^[a-z]+://`,
  // which is nearly right and drops the schemes carrying digits or a plus.
  assert.strictEqual(toUrl("https://example.com"), "https://example.com");
  assert.strictEqual(toUrl("http://localhost:3000/specs/x"), "http://localhost:3000/specs/x");
  assert.strictEqual(toUrl("file:///Users/x/home.html"), "file:///Users/x/home.html");
  assert.strictEqual(toUrl("view-source:https://a.com"), "view-source:https://a.com");
  assert.strictEqual(toUrl("about:blank"), "about:blank", "no slashes, still an address");
  assert.strictEqual(toUrl("mailto:odionedwards@gmail.com"), "mailto:odionedwards@gmail.com");
  ok("anything already addressed is passed through untouched");
}

{
  // THE WHOLE POINT OF THIS BROWSER, and the old rule searched for it. `localhost:3000` has no
  // dot, so `!url.includes(".")` sent it to Google — in a harness whose every app is on
  // localhost. Measured against the old expression before replacing it.
  assert.strictEqual(toUrl("localhost:3000"), "http://localhost:3000");
  assert.strictEqual(toUrl("localhost"), "http://localhost");
  assert.strictEqual(toUrl("localhost:3000/specs/systemview-test"), "http://localhost:3000/specs/systemview-test");
  assert.strictEqual(toUrl(":4000"), "http://localhost:4000", "a bare port means this machine");
  assert.strictEqual(toUrl("127.0.0.1:9223/json"), "http://127.0.0.1:9223/json");
  ok("localhost, a bare port and an ip go to http on this machine instead of to a search");
}

{
  assert.strictEqual(toUrl("example.com"), "https://example.com");
  assert.strictEqual(toUrl("cloud.digitalocean.com/droplets"), "https://cloud.digitalocean.com/droplets");
  assert.strictEqual(toUrl("example.com:8443"), "https://example.com:8443");
  assert.strictEqual(toUrl("example.co.uk?q=1"), "https://example.co.uk?q=1");
  ok("a bare host becomes https, with its path, port and query intact");
}

{
  // A SPACE IS THE ONE SIGNAL THAT NEVER NEEDS A GUESS — no host has one.
  assert.strictEqual(toUrl("how do i split a tab"), "https://www.google.com/search?q=how%20do%20i%20split%20a%20tab");
  assert.strictEqual(toUrl("electron webcontentsview"), "https://www.google.com/search?q=electron%20webcontentsview");
  // ...and a dotted word he is clearly LOOKING FOR rather than visiting. A trailing dot is a
  // sentence ending and a leading one is a filename; both used to be opened as hosts.
  assert.strictEqual(toUrl("etc."), "https://www.google.com/search?q=etc.");
  assert.strictEqual(toUrl(".bashrc"), "https://www.google.com/search?q=.bashrc");
  assert.strictEqual(toUrl("node.js vs deno"), "https://www.google.com/search?q=node.js%20vs%20deno");
  ok("anything with a space, and a dot that is punctuation rather than a host, is searched for");
}

{
  // NOTHING TYPED IS NOT A NAVIGATION. The chrome used to send an empty string through, which
  // searched Google for "" — pressing Enter in a box you have just cleared should do nothing.
  assert.strictEqual(toUrl(""), null);
  assert.strictEqual(toUrl("   "), null);
  assert.strictEqual(toUrl(null), null);
  assert.strictEqual(toUrl(undefined), null);
  ok("an empty box navigates nowhere rather than searching for nothing");
}

{
  assert.strictEqual(toUrl("  example.com  "), "https://example.com", "surrounding space is not a search");
  ok("the text is trimmed before it is judged");
}

console.log(`\nADDRESS: PASS — ${n} checks`);
