# MCP servers — how a tool reaches an agent here

An agent's tools arrive from three different places, and which place a tool came from decides how
much of its output survives, whether it knows who is calling, and what you have to touch to add
another one. Nothing in the tool name says which tier it is on.

## Three tiers, and the one thing that differs between them

| tier | built where | identity |
|---|---|---|
| **internal** — the harness's own servers | per session, in `electron/agents/sessions.cjs` | **closed over** at wiring; no tool takes a caller argument |
| **bridged SystemLynx services** | attach themselves if whitelisted | per-agent call sessions, each agent's own cookies |
| **external** — anything else | the definition's own `mcpServers` record | whatever that server does |

The practical difference is the second column. An internal tool cannot be told who is asking,
which is why none of them takes an `as` or `by` argument — and why one cannot be made to act as a
different agent by a model that invents a name.

## Identity is CLOSED OVER at wiring, never taken from arguments

`sessions.cjs` builds the internal servers once per session and hands each one the session's
identity at construction:

```js
const contextServer = context.serverFor({ projectCode, slot: agent ? agent.id : null });
```

The comment above it is the rule: *"Identity is CLOSED OVER here and never taken from tool
arguments: `slot` is the agent DEFINITION id, so a note filed to agent scope follows the slot
across re-clones and cannot be misfiled by a model inventing a name."*

**Two consequences that bite.** A session with no definition has no slot at all — it gets `system`
and project scope and no agent scope, which is the honest degradation rather than a default. And
**editing a definition on disk does not retarget a running session's servers**: the slot was
captured at wiring, so a rename lands on the files while the live server keeps writing to the old
one, with nothing reporting the split. Anything keyed to "which agent" uses the definition's id,
never the display name.

## The five internal servers, and what each one answers

- **`context`** — shared memory: notes, documentation corpora, hooks, jobs, the roster.
- **`worklist`** — the plan, the open runs, the whiteboard, `assign`.
- **`systemview`** — the agent face of the window: tests, probes, logs, the board, the registry,
  navigation.
- **`discovery`** — `findTool`: describe what you want in plain language and get the callable name
  back, instead of reading every server's tool list.
- **`systemlynx`** — the bridge to whitelisted SystemLynx services (the module is
  `services.cjs`; its `SERVER` constant is `"systemlynx"`, which is why the file name and the tool
  prefix differ).

Do not record tool counts here. They change; read the module's own `TOOL_NAMES`.

## Adding an internal server — two membership lists, in two repos, and nothing links them

A new internal server is not finished when it works. It has to be **named in two places, in two
different repositories**, or it behaves as an external one:

| list | where | what it controls |
|---|---|---|
| `HARNESS_MCP` | autobot `electron/agents/sessions.cjs` | the result budget (below) |
| `INTERNAL_MCP` | systemview `src/organisms/AgentProfile/AgentProfile.js` | the profile's internal-server badge |

Both currently read the same five names. Nothing derives one from the other and nothing fails if
they disagree — which makes this a drift hazard rather than a build error, and the reason it is
written down here rather than left to whoever reads `sessions.cjs` next.

**The feed's colour is no longer a third list.** It used to be a per-server map; the feed now
derives the class from the server name — `` `…__sv-kind--mcp-${row.mcp.server}` `` in
`src/organisms/AgentWorkbench/Feed.js` — and there are **zero** per-server stylesheet rules, so the
generic `--mcp` class carries the styling and a new server needs nothing. Noted because the older
guidance said three lists; it is two.

## The result budget — 6000 or 400, and why missing it reads as a broken tool

```js
const HARNESS_MCP = /^mcp__(context|discovery|systemlynx|systemview|worklist)__/;
const resultBudget = (toolName) => (HARNESS_MCP.test(String(toolName || "")) ? 6000 : 400);
```

An unlisted server's output is truncated to **400 characters** by `brief()` instead of 6000. The
failure mode is the point: a tool that works perfectly returns a chopped answer, and that reads as
a broken tool rather than as a missing regex entry. Every failure in this area is silent and
disguises itself as a different bug.

## `systemview`'s run results are HANDLES, never files

A test run's results live in hub memory — the `RUNS` map plus `CLI.getRun({id})`, capped at 20 —
and are never written to a file or sent through the plugin. The tool returns a `runId`; the chat row
fetches by id only when somebody opens it.

So there is nothing on disk to clean up, and nothing to find on disk either: a `runId` older than
the last twenty runs is gone. If a result matters beyond that window, it belongs in a document.

## The SystemLynx bridge — the capability is real, `workbench` is a demo

`mcp__systemlynx__*` loads whitelisted SystemLynx services as MCP tools, so a service method
becomes a direct call instead of a shelled command.

**`workbench` is not project tooling.** `Repo.findRfc`, `Repo.readRfc`, `Repo.reconcile`,
`Repo.runTests`, `Codebase.grep`, `Codebase.attach` are an EXAMPLE service that lives in the
systemlynx repo and runs for testing. Treating its methods as real capability is the mistake this
paragraph exists to prevent.

The real capability is the pattern: any properly whitelisted service can be attached this way. A
service that is down and then comes up is re-read with `loadService` — attachment is automatic, so
that verb is for a changed or recovered service, not for first use.

## External servers — the definition's own record, and the shape it is stored in

A definition stores `mcpServers` as an **array** of specs because that is what a human edits and
orders; the SDK's query options want a **record keyed by name**. `sessions.cjs` maps between them at
wiring rather than making either side wear the other's shape, and it does not interpret the
connection half — an unknown transport is the SDK's business.

A nameless spec is keyed positionally (`mcp-0`) rather than dropped, so a missing name is visible
instead of silently absent.

## Subagents

A spawned subagent inherits the parent's tools, including these servers, but none of its context
layers — see [agent-sessions.md](agent-sessions.md#subagents-inherit-tools-not-context). The brief
is its entire world.
