# The automation half — driving a real browser

The other codebase in this repo: agentci agents controlling a non-headless Puppeteer browser
through natural language. It predates the harness and is still live code. Entry is `node index`,
with ChromaDB and MongoDB running.

Paths matter here because they moved: the agents, their shared middleware and the vision modules
all live under **`agents/`** (`agents/common/middleware/`, `agents/common/modules/`), while the
browser controller is at `common/driver/`.

## The driver owns browser state

`common/driver/index.js` is the single source of truth for everything about the live browser —
pages, selectors, the injected UI, the vector-store calls. **Never reach into Puppeteer
directly.** Two sources of truth for "what is the browser doing" is how this kind of system
starts lying to itself.

## Element resolution — the ladder

The interesting part of this system is how `click` and `type` decide *which* DOM element is
meant (`automation/ladder/index.js`). Rungs, ordered cheapest-first:

```
memory → container-isolate → structural → page text → vision (last resort)
```

1. **memory** — has this domain learned this element? Searched by the two-level intent. A static
   hit is trusted on its concrete selector; a dynamic one re-resolves THROUGH its anchors and
   self-heals (and a record with a route replays its summoning steps first). A dynamic hit must be
   confident on BOTH halves — the combined score and the item half alone — or memory abstains.
2. **container-isolate** — a remembered container, found by its description, enumerated live; the
   item is matched within it. A dead container is re-found by the arrangement walk: a live
   neighbor plus the remembered relation.
3. **structural** — live container discovery plus the a11y tree, text-first, no vision.
4. **page text** — the page RAG: the page's words chunked with provenance (every chunk knows its
   element and container), searched by meaning; a content hit maps to the actionable element
   inside its own container. Also the agent's own door, `Automation.find`.
5. **vision** — the identify sub-agent, box → describe: the intent-ranked catalog is boxed in a
   screenshot, the agent describes what each boxed thing DOES, and the match falls out of the
   descriptions. The winning description feeds the save.

Every rung reports itself in the trail; ties are broken by one shared door (confidence +
separation, then a unique distinguishing word). A successful resolution saves what it learned, so
the expensive path pays for itself the next time. **The ladder is the design**: vision is the
last resort, not the method.

### Description quality is a real variable

Vector-search accuracy varies sharply with how the element is described. *"Search Bar: allows
users to search for products on Amazon by typing keywords"* resolves reliably where *"search bar:
input field to search"* does not. When resolution is flaky, suspect the description before the
threshold.

## The selector store — domain memory

One collection per domain on the harness vector store (`automation/memory/index.js` —
ChromaDB is gone), holding two kinds of record:

| kind | holds | embedded by |
|---|---|---|
| `selector` | a learned element: the container + subSelector + anchors triple | its TWO-LEVEL intent — "container's purpose → element's purpose" |
| `container` | the remembered container → interactive map, plus its description and neighbors | the container's own description |

`positionRefresh` (`static` or `dynamic`) is an assessment, not a counter: static means permanent
page structure, trusted without re-search; dynamic means a listing/feed/result, re-resolved
through its anchors every visit. A selector that keeps resolving is promoted to static by usage.

**Anchors are the resilience mechanism, and they are a CHAIN.** derive builds candidate anchors
from the container's own attributes (id, attribute pairs/triples, classes riding along), keeps
only those that reach the target through the subSelector today — and then walks UP: an ancestor's
anchor plus the hop down to the container is a container anchor too, and `^ancestor` entries are
heal's climb ladder. heal walks the full anchors first; when every one is dead, a unique
subSelector match inside a live ancestor re-derives the container fresh under it. A record can
also carry a **route** — the steps that summon an element that is not in the DOM (a hover, a
"show more") — which heal replays before walking the anchors.

**The memory is self-maintaining — there is no save gate.** Records are filtered against the
live page before context is given (`domainContext`), and a dynamic record absent while its
container lives strikes a miss; the second strike across visits removes it. A sighting clears
the count. Age does the rest (`sweepDynamics`).

## Describing for memory — FOR / HOLDS / BESIDE, and the static judgment

The full instructions for `Automation.save` — injected at the save moment; the short form rides
the web-automation skill's loop context.

**A container's description is a SEARCH TARGET, authored from the asker's side**: its job is to
be the answer when someone searches for an element nobody has learned yet. Every description
answers three questions, and the save's own fields enforce them:

1. **FOR** — the group's job on the page ("purchase completion", "narrowing results"). Purpose,
   never appearance.
2. **HOLDS** — the KINDS of things in it, never instances ("listing cards, totals + promo entry
   + checkout actions" — not product names: instances are content, the live read's job; the
   description says what is still true next visit).
3. **BESIDE** — one relational clue ("under the header, beside the filters").

A question already answered on the container stands — improve one field without retyping the
rest; a question nobody has answered refuses the save. One description per container, merged per
field, never re-piled.

**The element's own naming is the other layer, and it is specific**: `name` distinguishes this
element from its siblings using what is visible ("Puree dog food — Add to cart button", never
"product button"); `does` says what it does on THIS page. The act names it specifically; the
memory keeps the durable layer.

**Static or dynamic is YOUR assessment — and static is the goal.** Authored attributes read
static: ids, `data-*`, semantic roles, names a person chose. Generated ones read dynamic: hashed
classes, indexes, timestamps, anything a build stamped. An element whose position is permanent
structure (a nav, a header control) saves `static: true` and is trusted without re-search;
in doubt, leave it dynamic — the anchors and the self-maintenance absorb the error.

**When steps summon the element** (it does not exist until a hover or a click makes it), pass
`route: [{verb, selector}]` — heal replays the route before walking the anchors, so the record
heals even for elements the DOM only holds on demand.

## agentci

All agents here are built with agentci (informally "agency") — the same framework the SystemLynx
ecosystem uses, with `before`/`after` middleware chains per method, which is what the resolution
ladder above is made of. Read an existing agent before writing a new one; the pattern is
consistent and the chain order carries the meaning.

## Jobs

MongoDB-backed job records, with the model in `db/`. **`executeJob` in
`agents/WebAssistant/methods.js` is still a stub** — it loads the job, logs success, and performs
nothing. Do not treat it as implemented. (The harness has its own, separate jobs system; the two
share a word and nothing else.)

## Running it

```bash
chroma run --path ./vectorStore   # must be up first; data persists in ./vectorStore
node index
```

MongoDB connection string and the model API key live in `.env` (shape in `example.env`).

**Don't mock the browser or the vector store in tests.** Real behaviour is the entire point of a
test here — a mocked selector store proves that the mock works.
