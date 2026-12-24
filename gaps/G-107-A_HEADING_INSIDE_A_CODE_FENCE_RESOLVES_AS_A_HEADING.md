# G-107 — a heading inside a code fence resolves as a heading, so a pointer can address text that was never a section

<gap id="G-107" by="autobot" subscribe="autobot" arc="ARC-003-O-chunk-by-concept" accepted="2026-12-24" resolved="2026-12-24" told="autobot"/>

Found designing `ARC-003-O-chunk-by-concept` (RFC-093), while answering how thorough the span
algorithm is. The duplicate-heading edge is already ruled and rowed; this is a different one, in the
same two lines, and it is live today rather than prospective.

## The two halves of the system disagree about what a heading IS

**The chunker is fence-aware, deliberately and with a comment saying so** (`electron/agents/docs.cjs`):

```js
const h = !fence && HEADING.exec(line);
```

with the rule written above it — *"a code fence is never split, and a heading inside one is text, not
a heading"* — and only the same marker closes a fence, so a ``` inside a ~~~ block stays text.

**The resolver is not** (`electron/agents/context.cjs:230`):

```js
const hx = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#{1,6}\s+/, "").trim() === heading.trim());
```

No fence tracking at all. Any line starting with one to six hashes and a space is a heading to it.

## Measured, on a real indexed corpus, read-only

`systemview-docs` is rooted at `~/Systemly/systemview/agents`. `AGENTS.md:435` carries this line
inside a bash fence — a shell comment, not a heading:

```
# all three of these shipped broken bundles or built on red:
```

Handing the resolver the address that names it:

<cmd>
cd ~/autobot && node -e 'const c=require("./electron/agents/context.cjs"); const f="AGENTS"+".md"; const r=c.resolveWhat("corpus:systemview-docs:"+f+"#all three of these shipped broken bundles or built on red:", null); console.log(r ? "RESOLVED: "+r.title+"\n"+r.body.slice(0,140) : "null")'
</cmd>

It **resolves**, and hands back the fenced shell commands as that heading's section body. The chunker
produced no such chunk and never would.

A sweep of that corpus root found one such line; a sweep of the wider `docs/` tree found **19**,
mostly shell comments inside bash fences. None is currently named by a `docs=`, so nothing is broken
in the field — the defect is that nothing stops it, and the shapes that trigger it are ordinary
documentation.

## Why it matters more than one bad pointer

The pointer checker RFC-093 designs reports whether a `docs=` RESOLVES. If it asks the resolver, it
reports **CLEAN** for an address naming a fenced line — a resolving pointer to a heading that was
never a heading, with no chunk behind it. A false clean is the worst answer a checker can give,
because every other instrument then trusts it.

And the same resolver serves injected context and subscriptions, so the fence content can arrive in
an agent's window as though it were a documentation section.

## What should happen

One notion of "heading" across the system: the resolver skips fenced lines the way the chunker
already does, so an address can only ever name something that is genuinely a section.

<claim label="When an agent dials a heading address, it can only ever be handed a real section — a line that merely looks like a heading inside a code fence is not addressable, and the checker that walks those addresses agrees with the chunker about which lines are headings" id="c-one-notion-of-a-heading" kind="contractual" owner="autobot" state="met" by="autobot" at="1798135394725" note="MET, and the gap's own repro is the proof: the fenced shell comment at AGENTS.md:435 now answers null where it used to hand back the fence body as a section, and a real heading in the same file still resolves to 1977 characters. The fix is that context.cjs uses the CUTTER'S OWN FENCE and HEADING rules rather than a looser pair of its own, including the same-marker close so a backtick fence inside a tilde one stays text. THE SECOND HALF WAS NOT OPTIONAL AND IS THE LARGER PART: the pointer checker MODELLED the resolver as fence-blind, with three rows built to report the divergence (heading-is-fence-content, heading-closing-hash, resolver-blind). Leaving them would have made the checker lie — reporting 'it resolves and was never cut' about an address that no longer resolves. All three are now dormant guards asserted at ZERO, kept because they are what fires if the two notions ever come apart again. ONE PLANTED BREAKAGE BECAME A PLANTED PASS: the suite's twelfth address was a heading the cutter always saw and the resolver could not, and the resolver can see it now — 23 checks, and the neighbours hold (context 177, concepts 60, chunk-by-concept 75, geometry 18, context-gate 17, loop-context 11). WHAT IS NOT CLOSED: the 19 hashed lines inside fences found in the wider docs tree are still there and still harmless — none is named by a docs=, and now none could be addressed if it were." told="autobot">
The absence today, as the measurement above: a fenced shell comment resolves and returns fence
content as a section body, while the chunker's own rule says a heading inside a fence is text.
</claim>

## A THIRD disagreement, found 2026-12-24 building the checker — and the checker does NOT close this gap

Measured while writing `electron/agents/pointers.cjs`: the two lines disagree about a heading's TEXT
as well as about where one exists.

- The cutter's regex is `/^(#{1,6})\s+(.*?)\s*#*\s*$/` — it strips a CLOSING run of hashes, so
  `## Foo ##` has the text `Foo`.
- The resolver strips leading hashes only (`line.replace(/^#{1,6}\s+/, "").trim()`), so the same line
  has the text `Foo ##`.

So a `docs=` naming `Foo` resolves against the cutter's view and not the resolver's, and one naming
`Foo ##` does the reverse. **Nothing in the docs tree is written in the closing-hash form today**, so
this is latent rather than live — which is exactly why it is written down: it costs nothing to carry
and it will not announce itself. The checker reports both directions (`heading-closing-hash` and
`resolver-blind`) because it takes its notion of a heading from the cutter and can therefore see the
difference at all.

**AND THE CHECKER DOES NOT RESOLVE THIS GAP — stated so nobody reads slice 1 as closing it.** The
checker WORKS AROUND the resolver's blindness by asking the cutter instead. The resolver itself is
unchanged, and it is the thing that serves `injectedFor`, subscriptions and every address a reader
actually follows. A pointer naming fence content still hands back prose belonging to no chunk; the
checker simply reports it now instead of calling it clean. The fix this gap asks for is in
`context.cjs`, and it is still unstarted.

## Commits

<commit sha="f5b4d22f"/>
<commit sha="301291e7"/>
