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

<claim id="c-a-spec-names-the-real-door" by="systemview-test">When a claim about the context machinery needs a spec, the spec names a published namespace on a running service — the same surface an agent's call lands on, never a test-only transcription of it</claim>

<claim id="c-identity-is-still-stamped" by="systemview-test">When an agent saves or dials through the MCP face, who did it and which scopes it sees are still stamped by the harness from the session — the service front never turns identity into a parameter an agent fills</claim>

<claim id="c-the-twin-retires" by="systemview-test">When the front lands, a search for a test-only transcription of the concept verbs finds nothing — the doors that exist are the published ones, and RFC-091's claims address them</claim>
