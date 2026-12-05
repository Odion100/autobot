// smoke:icons — THE PICTURES HE HAS ALREADY SEEN.
//
// "The tabs, sometimes, are missing the name, or the image... I can close the tab, open it back
// up, and then go to the apps on the side, open it back up, and then I might get the image back."
// And: "some images on the side panel don't load properly when you open the app."
//
// One cause under all of it — every image was a live url and nothing was ever kept. This pins the
// policy: what the key is, what is refused, and what survives the cap.
//
// Run: npm run smoke:icons
import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const I = require("../electron/apps/icons.cjs");

let n = 0;
const ok = (w) => { n += 1; console.log("  ok  " + w); };

{
  // ONE ICON PER ORIGIN IS THE WHOLE TRICK. A tab restored deep inside a site has a picture
  // because the fetch that happened on its home page covered it.
  assert.strictEqual(I.keyFor("https://cloud.digitalocean.com/droplets/123"), "https://cloud.digitalocean.com");
  assert.strictEqual(I.keyFor("https://cloud.digitalocean.com/"), "https://cloud.digitalocean.com");
  // ...and a port is part of the origin, because two local apps are two different apps.
  assert.strictEqual(I.keyFor("http://localhost:3000/specs/x"), "http://localhost:3000");
  assert.notStrictEqual(I.keyFor("http://localhost:3000/"), I.keyFor("http://localhost:4000/"));
  ok("the key is the origin, so one fetch covers a whole site and two local ports stay apart");
}

{
  // Nothing with no origin to speak of. `file:` pages and `about:blank` have no icon to cache and
  // would all collide on one key if they were let in.
  for (const u of ["file:///Users/x/home.html", "about:blank", "data:image/png;base64,AAA", "", null, undefined, "not a url"]) {
    assert.strictEqual(I.keyFor(u), null, `${u} should have no key`);
  }
  ok("file, about, data and nonsense get no key rather than sharing one");
}

{
  assert.strictEqual(I.shouldFetch("https://a.com/favicon.ico"), true);
  // ALREADY THE BYTES. A data url is what we are trying to produce, so going to the network for
  // one is a round trip to learn what we were handed.
  assert.strictEqual(I.shouldFetch("data:image/png;base64,AAA"), false);
  assert.strictEqual(I.shouldFetch(""), false);
  ok("only http(s) is worth a fetch — a data url is already the answer");
}

{
  let e = {};
  e = I.write(e, "https://a.com/x", "data:image/png;base64,AAA", 10);
  assert.strictEqual(I.read(e, "https://a.com/deep/elsewhere", 11), "data:image/png;base64,AAA",
    "written on one page, read on another page of the same site");
  assert.strictEqual(I.read(e, "https://b.com/", 11), null, "another site is not this site");
  ok("what is written for one page is readable for every page on that origin");
}

{
  // A BROKEN PICTURE IS WORSE THAN NO PICTURE — it is a visible box that stays empty forever, and
  // once written it would be served from cache rather than re-fetched. So refuse it at the door.
  let e = {};
  e = I.write(e, "https://a.com/", "", 1);
  e = I.write(e, "https://a.com/", null, 1);
  e = I.write(e, "https://a.com/", "<!DOCTYPE html><html>404</html>", 1);
  e = I.write(e, "https://a.com/", "data:text/html;base64,AAA", 1);
  assert.deepStrictEqual(e, {}, "nothing that is not image bytes gets in");
  // ...and a page that served us something enormous instead of an icon.
  e = I.write(e, "https://a.com/", "data:image/png;base64," + "A".repeat(300_000), 1);
  assert.deepStrictEqual(e, {}, "a 300KB 'favicon' is not a favicon");
  ok("only real image bytes of a sane size are stored — a broken picture would be cached forever");
}

{
  // EVICT BY LAST USE. The sites he keeps open must survive the cap; a first-in-first-out cache
  // would throw out his daily tabs to keep a site he visited once.
  let e = {};
  for (let i = 0; i < I.MAX_ENTRIES + 20; i++) e = I.write(e, `https://s${i}.com/`, "data:image/png;base64,A", i);
  assert.strictEqual(Object.keys(e).length, I.MAX_ENTRIES, "the cap holds");
  // s0 was written first and never read; the last ones written are the freshest.
  assert.strictEqual(I.read(e, "https://s0.com/", 999), null, "the oldest unused one was evicted");
  assert.ok(I.read(e, `https://s${I.MAX_ENTRIES + 19}.com/`, 999), "the newest survived");

  // ...and READING counts as use, which is what makes a daily tab immortal.
  let f = {};
  f = I.write(f, "https://daily.com/", "data:image/png;base64,A", 0);
  for (let i = 0; i < I.MAX_ENTRIES; i++) {
    I.read(f, "https://daily.com/", 1000 + i);          // he looks at it constantly
    f = I.write(f, `https://n${i}.com/`, "data:image/png;base64,A", i);
  }
  assert.ok(I.read(f, "https://daily.com/", 9999), "the site he actually uses outlived 300 new ones");
  ok("the cap evicts by last use, so the sites he keeps open outlive the ones he passed through");
}

{
  // A HALF-WRITTEN OR HAND-EDITED FILE MUST NOT POISON A BOOT. This file is read before the window
  // exists; anything that throws here is a browser that does not start.
  assert.deepStrictEqual(I.fromFile(null), {});
  assert.deepStrictEqual(I.fromFile("nope"), {});
  assert.deepStrictEqual(I.fromFile({}), {});
  assert.deepStrictEqual(I.fromFile({ icons: { "https://a.com": { data: "garbage" } } }), {},
    "an entry that is not image bytes is dropped on read, not trusted because it was on disk");
  const good = I.fromFile({ icons: { "https://a.com": { data: "data:image/png;base64,A", used: 5 } } });
  assert.strictEqual(good["https://a.com"].data, "data:image/png;base64,A");
  assert.strictEqual(I.toFile(good).version, 1);
  ok("a corrupt, empty or hand-edited cache file reads as empty instead of throwing at boot");
}

console.log(`\nICONS: PASS — ${n} checks`);
