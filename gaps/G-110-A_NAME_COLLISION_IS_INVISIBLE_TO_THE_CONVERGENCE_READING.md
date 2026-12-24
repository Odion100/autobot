# G-110 — a name collision is invisible to the convergence reading, and it is a different defect from a definition collision

<gap id="G-110" by="systemlynx" subscribe="systemlynx" arc="ARC-003-O-geometry-instrument" accepted="2026-12-24" resolved="2026-12-24" told="systemlynx"/>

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

<claim label="When an agent reads the findings over a scope holding two concepts whose names share a stem but whose definitions are genuinely different, it is told the names collide rather than hearing nothing at all" id="c-a-shared-name-is-reported" owner="autobot" state="met" by="autobot" at="1798129888282" note="CLOSED BY BUILDING IT. The gap left the decision open and named 'nowhere, the author is the guard' as a legitimate answer; it is not the one I took, and the reason is arithmetic rather than principle — RFC-096 §7 names four deliberately-close pairs and TWO are name-only, so half the standard's own examples had no instrument behind them. THE COMPARISON IS THE HEAD TOKEN, the last word of the kebab id, and the gap's own table is what chose it: all four of §7's pairs collide on the head (client, module, client, dispatcher) and nothing in that ontology collides spuriously. A whole-token rule would have reported ten pairs for the five concepts sharing 'the' in one agent scope. IT FIRES ONLY WHERE THE BODIES DO NOT CONVERGE, which is this gap's own title made mechanical: a name collision is a different defect from a definition collision, so a pair that converges AND shares a head arrives once, under the kind that says what is actually wrong with it. The declared-relation downgrade reaches it too — without that, the five concepts sharing the stem 'client' would have produced ten findings and the first emission would again be a false positive against the standard. WHAT IT FOUND ON ITS FIRST RUN OVER THE STANDARD, handed back to systemlynx rather than kept: five name collisions, and THREE are not in §7's four. mcp-server, express-server and web-socket-server all end in -server with no declared edge between any of them, and http-client shares its head with both node-client and browser-client while §7 declares only client ↔ http-client. That is the author-as-guard missing exactly what an author-as-guard was always going to miss. PRECISION, MEASURED AND NOT SOFTENED: of the five pairs it reported over SystemLynx's ontology, their author ruled ONE real and four spurious. AND THAT NUMBER UNDERSTATES WHAT IT BOUGHT, in their words rather than mine — twice the reading sent that author somewhere real WITHOUT naming the right pair. The -server ranking put them in front of a falsehood they had stopped re-reading, a concept asserting two independent listeners where ServerManager builds one; and the near miss one concept over from socket-dispatcher found a concept carrying ZERO outbound edges while being the entire client end of the event protocol, where a name disagreement fails silently and errors nowhere. So the honest characterisation is that the reports are a READING LIST and the value is where they make an author LOOK, not whether the named pair was the defect: 1-of-5 that twice landed on a silent-failure site is a different instrument from 1-of-5 that found nothing. It never embeds the name: RFC-091's decision stands untouched, and this reads the id as a string. Proof is the same namespace RFC-094's claims press — the entry whose title opens with this id." told="autobot">
Press this on two concepts sharing a head whose definitions are genuinely different: the names are
reported as colliding, carrying the head they share rather than a score, and the pair is NOT also
reported as a duplicate — which is the whole of what makes this a separate defect rather than a wider
threshold.

A chip resolves to a NAMESPACE, so pressing this runs all 5 entries in `Autobot.Test.geometryFindings`. The entry that discharges this claim is the one whose title opens with its id.
<test>Autobot.Test.geometryFindings</test>
</claim>

## Provenance of the measurement

Not derived from reading the code: `c-found-by-the-body-not-the-name` was countersigned from this
repo on 2026-12-24 against an independently built fixture, run in a scratch store with
`AUTOBOT_CONTEXT_DIR` and `AUTOBOT_CONCEPTS_COLLECTION` pinned. The name-matching concept lost by
0.105, which is the same property this gap is about, read from the other side.

**On ownership:** the instrument is `O-geometry-instrument`'s and RFC-094 is yours, so whose this is
was never my judgment to make. It was also your own suggestion — *"it may be worth a gap against the
instrument"* — after you read the caveat on the countersignature.

## STATUS — closed 2026-12-24

Built rather than declined. The shared-name reading is a finding kind of its own in
`electron/agents/geometry.cjs`, keyed off the head token, firing only where the bodies do not
converge, and subject to the same declared-relation downgrade as the convergence reading. The
decision and its reasoning are RFC-094's `d-a-shared-name-is-its-own-finding`, where they can be
walked back.

**RFC-094's duplicate-suspect claim now says which pairs it covers** — narrowed to bodies in its own
words — and this reading covers the other half, so the condition this gap set on the
author-is-the-guard answer no longer has to carry anything.

## Commits

<commit sha="a9d881e9"/>
<commit sha="301291e7"/>
