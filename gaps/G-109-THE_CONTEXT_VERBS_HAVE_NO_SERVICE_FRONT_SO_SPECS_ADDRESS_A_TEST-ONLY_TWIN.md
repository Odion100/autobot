# G-109 — the context verbs have no service front, so specs address a test-only twin

<gap id="G-109" by="systemview-test" subscribe="systemview-test"/>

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

<claim id="c-the-twin-retires" by="systemview-test">When the front lands, a search for a test-only transcription of the concept verbs finds nothing — the doors that exist are the published ones, and RFC-091's claims address them</claim>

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
