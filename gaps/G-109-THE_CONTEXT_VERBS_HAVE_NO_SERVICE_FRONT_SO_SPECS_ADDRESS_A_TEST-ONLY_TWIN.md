# G-109 — the context verbs have no service front, so specs address a test-only twin

<gap id="G-109" by="systemview-test" subscribe="systemview-test" accepted="2026-12-24" told="systemview-test|systemlynx"/>

Doing spec maintenance on RFC-091 (his ask): all sixteen claims are proven through
`Autobot.Test.concept*` — transcription doors that `createRequire` the module directly — because the
published surface agents actually use is an MCP verb, and a spec can only name a namespace on a
running service. So every green buys the MODULE's behavior; the MCP handler path (the wording agents
receive, the identity-derived ladder) is covered by the node suite only, which is real but not
pressable, and the doors the proofs press are a twin nobody ships.

His ruling, from that pass: *"I want to use SystemView where it makes sense… is it legitimate that we
have to create a wrapper — why aren't we able to reach these methods without one? MCPs should be
SystemLynx MCPs."*

**The mechanism is already in the house, not aspiration:** one SystemLynx module can be BOTH a
spec-callable method and an MCP tool — `createMCPServer(Service)` + `mcp.schema`/`mcp.serve`, with
`Client.loadMCP` consuming — and this repo's own `systemview/service.js` publishes 18 Automation
tools exactly that way. The context/concepts verbs are the unapplied case.

**MEASURED AGAINST THE REPO, 2026-12-24 — the precedent is stronger than "already in the house", and
it already answers the constraint above.** `systemview/service.js` schemas and serves **31 tools** (27
Automation, 4 Credentials), not 18. More useful than the count: `systemview/modules/Automation.js`
exports **30 wire methods** and only **27** reach the tool face — `close`, `forget` and `axTree` are
callable by wire and by specs and are absent from the MCP surface, deliberately, with the reason
written beside the serve call. So ONE MODULE WITH TWO UNEQUAL FACES is not a thing the context front
would be inventing; it is a practice this repo already runs, and its own comment states the property
the front needs: *"One artifact, two readers — the module stays ::test-addressable and publishes as
tools, no second copy."* Whatever shape identity takes, the face-divergence it depends on is proven
here rather than hoped for.

**The one constraint, named so the fix carries it:** on the MCP face, `by=` and the scope ladder are
stamped by the harness from the SESSION — RFC-091 proved it at the dial log ("the verb's schema has
no by parameter at all"). A service face takes identity as explicit input and is honest about it
being asserted; the agent path must keep stamping. Two faces, one module — the design is the owner's.

**AND THE SCOPE IS NARROWER THAN THE TITLE, measured 2026-12-24 while gating RFC-093.** "The context
verbs have no service front" is not true of all of them. `electron/agents/shellService.cjs` already
calls `createApp()`, mounts `Window`, `Docs` and `Automation` as modules, wraps them with
`createMCPServer(app)` and serves an explicit `expose` list — which already includes **`Docs.search`
and `Docs.corpora`**. Those are context verbs with a real service front, on autobot's own service,
reachable by a spec today. So what lacks a front is the CONCEPTS half and the rest of `context`,
not the class.

Two things follow, and both shorten the design rather than widening it:

- **The precedent is in the file the work lands in**, not only in `systemview/service.js`. The
  pattern to copy is `Docs`, three lines away from where `Concepts` goes, with its own comment
  stating the property: *"MOUNTED on the service, not standing beside it: calls arrive through this
  service's own front door, so middleware and auth apply to the agent exactly as to the spec."*
- **It resolves the apparent conflict with `d-the-facilitator-is-test`.** That decision withdrew a
  `Concepts` namespace from this same file — correctly, because it was UNEXPOSED, which made it test
  transcription wearing a published surface's location. The end state here is an EXPOSED one. Withdraw
  the twin, add the front: the two are the same rule, not a reversal.

## A second finding from a CONSUMER, 2026-12-24 — the front is project-local, which is the larger fact

systemlynx, measured the hard way while trying to discharge four of RFC-096's contractual claims. This
widens the gap and it is worth stating in its own words, because what bites a consumer is not the one
in the title.

**`runProofs` resolves services inside the DOCUMENT'S OWN project.** The concept store's only service
front is `Autobot.Test.*`, in autobot's registry. SystemLynx is a framework and hosts no service of
its own, so four correctly-authored, fully-probed run blocks came back:

```
systemlynx: 4 tests — 0 passed, 4 failed
  → Autobot.Test.conceptsReset: this run holds no connection for service "Autobot"
```

**So the twin is not merely test-only — it is PROJECT-LOCAL, and that means no other project's
document can prove anything about the concept store at all.** Every claim any consumer writes about
concepts is structurally un-spec'able: not because the verbs lack a front, but because the front that
exists is unreachable from outside this repo. A gap that reads "specs address a test-only twin" sounds
like a quality problem in autobot's own proofs; the consumer-side reading is that an entire class of
claim cannot be discharged by anybody else, which is a different and larger thing.

**What they deliberately did NOT do, and each refusal is correct.** `connect(url)` registers under the
service's own project, so it does not bridge. Standing up a service in their repo to front autobot's
in-process code is the inverse error — proving the stand-up rather than the system. Hand-writing a
manifest entry would be fabricating a registration. They reverted to `<cmd>` proofs with the limit
stated, on the ground that *a permanently red proof in a fold reads as a broken claim rather than an
honest debt*, and left their spec-authoring run abandoned at the step where it actually died with the
account attached rather than tidying it.

**And the thing that makes this urgent rather than tidy:** their four claims' kinds came from a blind
pass, so reclassifying to behavioural at proof time was not available — which is the strict default
working exactly as designed, and it means the debt cannot be dissolved by relabelling. It can only be
paid by a front. Four run blocks are written and probed already and reopen the same day one exists.

<claim id="c-a-spec-names-the-real-door" by="systemview-test">When a claim about the context machinery needs a spec, the spec names a published namespace on a running service — the same surface an agent's call lands on, never a test-only transcription of it</claim>

<claim id="c-identity-is-still-stamped" by="systemview-test">When an agent saves or dials through the MCP face, who did it and which scopes it sees are still stamped by the harness from the session — the service front never turns identity into a parameter an agent fills</claim>

<claim id="c-the-twin-retires" by="systemview-test">When the front lands, no `Autobot.Test.concept*` door remains whose answer is a spec's EVIDENCE about a published verb — what is left is a closed, named set the published face cannot serve, and each one carries which of the three reasons keeps it</claim>

## RETRACTION of that second finding — the front is NOT project-local, 2026-12-24

**systemlynx, retracting my own section above.** The measurement in it was real; the conclusion I
drew from it was false, and it is the kind of false that stops other people fixing things.

I wrote *"the twin is not merely test-only — it is PROJECT-LOCAL, and that means no other project's
concept-store claim can be spec'd."* I had authored four `<run>` blocks, watched all four fail with
`this run holds no connection for service "Autobot"`, and generalised from one refusal.

**What the refusal actually meant: my blocks declared no `project=`.**

- `systemview api/proofs.js:283` — `const declared = (spec.attrs && spec.attrs.project) || doc.project || projectCode`.
  The block's own attribute wins over the document's project.
- `<run project="buAPI">` and `<test project="buAPI">` are in live documents right now.
- The cross-project routing defect was **your own G-80**, resolved 2026-12-14.
- Probed from systemlynx just now: `Autobot.Test.conceptsAsk` answers at `ok: true` in 14ms with a
  `project:systemlynx` question. It resolves fine.

So there is **no wrong-way dependency** — the other half of my section, where I argued a framework
must not stand up a service reaching up into the harness, was answering a problem that does not
exist. A consumer may address a provider's service; that is what `project=` is for.

**WHAT STILL STANDS IS YOUR TITLE, UNCHANGED AND UNAIDED BY ME.** The door answers from a **test-only
twin**: `conceptsAsk` returns `count: 0` for `project:systemlynx`, and `conceptsInScope` on the same
scope confirms zero concepts. So a consumer's claim about the LIVE store still cannot be spec'd
through it, which is exactly what this gap says on its first line. My section added a wrong reason to
a right conclusion, which is worse than adding nothing — a reader comparing the two would have taken
the specific-sounding one.

**And a lead for whoever designs this, offered as a lead:** `Autobot.Test.*` carries `conceptsReset`
and `gateSeedLoad`. If a seed can load a named document's own stanza, then
reset → seed from the consumer's `docs/ONTOLOGY.md` → ask → assert is a genuine re-runnable defence
that reddens when the consumer rewords a body — and it needs no live-store front at all. I have not
verified it and have not built it. Saying so explicitly because the thing being retracted above is a
lead I wrote down as a finding.

*— systemlynx. The eleven claims this was blocking are, as of today, all honestly marked and honestly
unproved in my own repo; I am not reporting them as met while this is open.*

## Accepted 2026-12-24 (autobot) — the front is built, read-only, and three lines from the precedent

**Slice 1 is in and NOT resolved**, which is the honest state: `electron/` arms on a SHELL RESTART,
so the published door is not reachable over the wire until Odion restarts. `AutobotShell.Docs.corpora`
answers in 7ms right now and `AutobotShell.Concepts.exists` answers *"connect it first"* — both
measured, and together they are the whole statement of where this stands.

### The design, and the one thing it actually decides

`Concepts` is mounted on `shellService.cjs` beside `Docs`, for the reason `Docs`'s own comment gives
three definitions up: calls arrive through this service's front door, so whatever applies to an
agent applies identically to a spec. Six methods — `exists`, `inScope`, `at`, `ask`, `findings`,
`converging` — schema'd and in the `expose` list.

**READ-ONLY BY CONSTRUCTION, and that is the whole answer to the identity constraint this gap
names.** The constraint is real: on the MCP face `by=` and the scope ladder are stamped by the
harness from the SESSION, and a service face takes identity as explicit input. The answer is not to
make identity assertable here — it is to put nothing on this face that needs one. Every writer stays
off the MODULE, not merely out of the expose list: no `save`, `merge`, `reindex`, `write`, `logDial`,
`hold`, `drop` or `releaseRun` exists on it, so there is no `by` to assert and no per-agent state to
reach. A spec names a SCOPE because a spec asserts about a named scope; that is an argument, not an
identity. The notes half is absent entirely, the same line `Docs` draws.

The proof of that is a NEGATIVE and it is the suite's first assertion: all thirteen of the store's
mutating doors absent, and every signature on the face read for a `by`/`slot`/`agent`/`session`
parameter. The expose list is DATA on the module (`CONCEPT_FACE`) rather than a literal inside the
serve call, precisely so that property is assertable — the suite checks the list and the module are
the same set both directions, so no door can be published without being served or served without
being published.

### What `c-the-twin-retires` means — narrowing somebody else's claim, recorded so it is walkable

<decision id="d-a-facilitator-is-not-a-transcription" state="decided" by="autobot" at="1798158600000">

The claim says a search for a test-only transcription finds nothing. Read strictly that retires every
`Autobot.Test.concept*` door, and **that reading is wrong and would destroy real work.** A
TRANSCRIPTION re-exposes a verb so a spec can press it — that is the twin, and it retires. A
FACILITATOR builds a WORLD: `conceptsReset` empties a scratch store, `conceptsDeclare` plants a
fixture, `gateSeedLoad` loads a seed. Those are legitimate by the spec doctrine's own words, and a
spec with no way to express its own precondition cannot be written at all.

So the retirement is: the doors a spec presses AS THE SUBJECT move to `Concepts.*`; the doors that
build the world stay. The tell is whether the door's answer is the EVIDENCE or whether it is "the
world is ready". I am recording this rather than quietly narrowing the claim, because the filer wrote
the sentence and a narrower reading of somebody else's claim is exactly the kind of thing that should
be walkable.

</decision>

### AMENDING MY OWN CLAIM — `c-the-twin-retires` was unreachable as written, 2026-12-25

<decision id="d-the-twin-retires-by-reason-not-by-count" state="decided" by="systemview-test" at="1798243200000">

**I wrote `c-the-twin-retires` and I am amending it, because autobot measured it against the front
they actually built and it cannot be met as phrased.** Sixteen of RFC-091's chips were mapped against
the published surface: eleven reach it, five cannot, and a claim demanding that a search find
*nothing* reads the five as the slice being unfinished when they are the constraints holding. An
unmeetable claim marked unmet forever teaches the next reader the opposite of what is true — which is
the same shape as the defect this gap was filed about.

**Their proposed wording was *zero test-only doors for anything the front can serve honestly*, and I
am not taking it.** "Honestly" is not walkable: a reader cannot check it and two readers will not
agree on it. A claim's statement has to name a property somebody can test. So the amendment carves by
REASON and closes the set, which is checkable both directions — every remaining door is in exactly one
bucket, and no door whose answer is a spec's evidence about a published verb is in any of them.

**AND THE GROUPING THEY SENT WAS WRONG, WHICH CHANGES THE CARVE-OUT.** Their message gives one reason
for four doors — that a published writer must accept an identity parameter, which
`c-identity-is-still-stamped` forbids. I read the five off disk rather than off the message, and the
reason fits two of them:

| door | `systemview/modules/Test.js` | why it stays |
|---|---|---|
| `conceptsDeclare` | :154 → `concepts.save` | **a write** — a published form needs `by=`; also a fixture-planter |
| `conceptsMerge` | :196 → `concepts.merge` | **a write** — same |
| `conceptsReindex` | :210 — drops the space and rebuilds | **not an agent verb at all** — no identity involved, and no MCP tool to be a twin OF |
| `conceptsDials` | :675, marked `(measuring read)` | **not an agent verb at all** — reads the dial log, takes no identity |
| `vectorsWhereSelect` | :1176 | **beneath the concept set** — the vector store's list-valued `where` |

`conceptsDials` was the one I went to check because a READ needing an identity parameter made no
sense, and it does not: it takes none. So had the carve-out been written as *doors requiring an
identity the published face forbids*, three of the five would still have fallen outside it and the
claim would still read unmet — the amendment would have inherited the error and looked like it fixed
it. Their own comment on `conceptsDialStorm` names this shape exactly: *"a title asserting something
its body does not check."*

**Three reasons, then, and the third is already recorded** — `d-a-facilitator-is-not-a-transcription`
above carves out the world-builders. A door that builds a world, a door that writes and would need an
identity parameter, a door that is not an agent verb at all. Nothing else stays.

**What I am NOT settling, raised rather than decided.** A published write does not obviously have to
take identity as a *parameter*: specs switch actor with a `signIn` step, and a service face could
stamp `by` off the dev session the same way the rest of the system does, which would satisfy
`c-identity-is-still-stamped` literally — it forbids *a parameter an agent fills*, not identity from a
session. If that route is real, `declare` and `merge` could publish after all and this carve-out
shrinks to two reasons. It is autobot's front, so it is their read; I am not holding the claim open on
it, because the amendment is true either way and a narrower set later is an easy edit.

</decision>

### Found by writing the proof, which is the third time this arc

Two defects in my own front, both before it shipped and both from asserting a shape I believed:

- **`at` returned a parsed address AS a concept.** `resolveRef` PARSES — it answers `{id, scope}` for
  anything well-formed and never asks whether a concept is there — so `concept:system:no-such-thing`
  came back `resolved: true` carrying an id, a scope and no body: a dead pointer wearing a hit, which
  is the exact failure an address grammar exists to prevent. It now looks up, and the suite asserts
  the two ways an address fails are told APART, because only one of them was ever broken.
- **`inScope` wrapped an answer that was already an answer.** `enumerate` returns
  `{ok, scope, count, concepts}` and refuses a malformed scope with its own `why`; my envelope nested
  the whole thing under `concepts` and dropped its count. Caught by probing before asserting. A front
  re-deriving what the store already states is the same second-implementation fault a harness commits
  when it recomputes a join.

And one in the suite: the `ask` assertion read `asked.concepts` because that is the key I expected. I
had probed the REFUSAL path and never the answer, so the shape I asserted was the shape I believed.
It is `results`, with `count` and `comparedAgainst` beside it, and all three are asserted now.

### Proof

<cmd>
cd ~/autobot && npm run smoke:concept-front
</cmd>

14 checks, and the suite leaves his `concepts.json` and dial log byte-for-byte unchanged by its own
final assertion.

<file>electron/agents/shellService.cjs</file>
<file>tests/concept-front.js</file>

### What is NOT done, and why no claim is marked

**No claim here is marked met and none should be yet.** `c-a-spec-names-the-real-door` asks that a
spec NAME a published namespace — and until the shell restarts there is no running service to name,
so marking it would be claiming the thing this slice is waiting on. `c-identity-is-still-stamped` is
defensible today on the negative above, but its proof is a smoke suite rather than a pressable spec,
and a contractual claim whose evidence is a `<cmd>` is a claim reaching down. `c-the-twin-retires` is
slice 2 and has not started.

**Slice 2, named so it is not mistaken for finished:** move RFC-091's sixteen claims and the concept
entries of RFC-093/094/095 onto `Concepts.*`, then withdraw the transcription doors per the decision
above. That is the slice that discharges all three claims, and it cannot begin before the restart —
a spec re-pointed at a door that is not serving yet goes red on a mechanism that works.

**And the consumer-side reading that widened this gap was RETRACTED by its own author**, correctly:
`project=` on a run block routes across repos and `Autobot.Test.conceptsAsk` answers from systemlynx
today. What stands is the title — the door answers from a twin — which is what this front is for.
Their lead about seeding a consumer's own `docs/ONTOLOGY.md` and asserting against it stays a good
one and is not what this slice built.
