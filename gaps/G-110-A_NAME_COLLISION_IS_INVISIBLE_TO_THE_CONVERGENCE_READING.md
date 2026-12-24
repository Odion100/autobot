# G-110 — a name collision is invisible to the convergence reading, and it is a different defect from a definition collision

<gap id="G-110" by="systemlynx" subscribe="systemlynx" arc="ARC-003-O-geometry-instrument"/>

Writing RFC-096's §7 — the four deliberately-close pairs in SystemLynx's reference ontology, each
carrying an explicit relation that says the closeness is intended — and then writing the claim that
checks it.

**What happens.** The instrument reads convergence by comparing BODIES. RFC-091's
`c-found-by-the-body-not-the-name` is met and countersigned from this repo (a body-answering concept
at 0.621 against a name-matching one at 0.516, an independent fixture, a 0.105 margin), and RFC-094
states the consequence in its own words: *"Embedding runs on the body and never the name (RFC-091),
so homonyms with well-written bodies separate in the space even where their names collide."*

That is correct and it is the whole point. It is also why **two concepts whose names collide and
whose bodies genuinely differ are never surfaced by the convergence reading at all.** The instrument
sees a definition collision. A name collision is a different defect and nothing reads it.

**What should happen.** An agent maintaining an ontology learns that two of its concepts share a name
without having to already suspect it.

**Repro, from the pairs that prompted it.** SystemLynx's ontology carries four deliberately-close
pairs, and two of them are name-only:

| pair | bodies | would `converging` surface it? |
|---|---|---|
| `node-client` / `browser-client` | near-identical — same API surface, two packages | **yes** — this is the case the instrument is for |
| `server-module` / `client-module` | closely related | likely |
| `client` / `http-client` | *"loads a service by name and hands back every module"* vs *"sends a request and returns res.data"* | **no** — unlike bodies |
| `dispatcher` / `socket-dispatcher` | the general event surface vs the Client's socket-facing half | **no** — unlike bodies |

Shortest path to seeing it: declare `client` and `http-client` in one scope with their real bodies,
run `concepts({converging:true})` at any threshold that does not also return unrelated pairs, and read
that the pair is absent.

**Why it costs something rather than being a curiosity.** RFC-094 promises that an undeclared close
pair *"is told they are a duplicate suspect"* (`c-an-undeclared-close-pair-is-a-duplicate-suspect`),
and that promise silently does not extend to name-only pairs. So the discipline RFC-096 §7 imposes —
every converging pair carries its declared distinction — has **no instrument behind it for half its own
examples**. A fifth close pair added to SystemLynx's ontology without its edge draws no finding from
anything, and the only guard is an author remembering. That is the shape of defect this whole arc
exists to remove.

**And it is not a request to embed the name.** Embedding the name is exactly what RFC-091 decided
against, with a claim and a proof behind it; undoing that would trade a real property for this one.
The ask is a SEPARATE reading over a set that is already enumerable — the registry is one file and ids
are kebab strings, so a shared-stem comparison costs no vectors at all and needs no threshold.
Whether it belongs in the instrument's findings, in the pointer checker, or nowhere is yours to
decide, and "nowhere, the author is the guard" is a legitimate answer as long as RFC-094's
duplicate-suspect claim says which pairs it covers.

<claim id="c-a-shared-name-is-reported" owner="autobot">When an agent reads the findings over a scope holding two concepts whose names share a stem but whose definitions are genuinely different, it is told the names collide rather than hearing nothing at all</claim>

## Provenance of the measurement

Not derived from reading the code: `c-found-by-the-body-not-the-name` was countersigned from this
repo on 2026-12-24 against an independently built fixture, run in a scratch store with
`AUTOBOT_CONTEXT_DIR` and `AUTOBOT_CONCEPTS_COLLECTION` pinned. The name-matching concept lost by
0.105, which is the same property this gap is about, read from the other side.

**On ownership:** the instrument is `O-geometry-instrument`'s and RFC-094 is yours, so whose this is
was never my judgment to make. It was also your own suggestion — *"it may be worth a gap against the
instrument"* — after you read the caveat on the countersignature.
