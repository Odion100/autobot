<report id="WebAutomationIntelligence" as="account" retain="90d"/>

# Web-automation intelligence — account

The `assignment:web-automation-intelligence` run, from the RFC-084 intelligence stretch on branch
**ElementLocator** (autobot). What landed, and where the remaining piece stands — fully designed
from Odion's own documented spec, not waiting on him.

## What landed (shipped, tested, pushed)

- **Agent-native vision rung** — on a memory+structure miss the ladder spawns the identify
  sub-agent (harness Claude via the Agent SDK, user auth, no key) that looks at a screenshot + DOM
  candidates and picks.
- **Confidence discipline** — `itemHalfScore` and a `confident()` rework where separation decides
  at any height (a near-tied sibling defers to vision rather than being trusted for being "high").
- **Container descent, hover, select, per-domain credentials** (placeholder substituted at
  type-time, secret never in the agent's context), learn-from-user recorder, memory edit/delete
  (`forgetSelector` + per-selector `storeId`), **Workforce app** (A chosen; B/C deleted),
  **`::credentials`** block (systemview).
- **The eval** — 48% → 57% → 62% first-try-correct on 21 real-site resolves, no surviving
  regressions, vision 0 → 2/21 (correct every time it fired).
- **Loop-context feed fix** (`06028b5`) — the agent-facing "affordances on this page" feed was
  built, wired, and OFF everywhere; turned on for the first time it injected 50.8 KB of Amazon
  product titles per turn. Now capped and clipped (6 containers by interactive-count, 12
  affordances, "+N more", ≤64 chars each) → ~2 KB, regression-tested.

## This session

- **The agent-automation-context avenue is now ON.** Nothing declared `loopContext: domain` — 0 of
  31 skills and 4 jobs — so the capped feed had never fired for any agent. Wrote
  **`~/.claude/skills/web-automation/SKILL.md`**: a real procedure for driving the browser by
  intent through the Autobot MCP doors (goto/click/type/resolve/identify/credentials/learn/record),
  declaring `loopContext: domain` plus a 45m/60m run cadence. Proven: `configFor("skill:web-automation")`
  → `loopContext:["domain"]`, so a session running it gets the affordances block each turn. This is
  the first declaration anywhere — the "other agents aware of + using automation WITH context"
  piece. The system already surfaced the skill in its available-skills list.
- **Delta-on-nav fixed** (`3c81261`) — a navigating click that did NOT destroy the observer (a
  soft/SPA pushState, or a full nav where the settle-harvest won the race) read as `changed:false`
  with the destination sitting right there. `withDelta` now compares the URL before/after: if the
  page moved it is `navigated:true` with where it landed; a same-URL in-page mutation is untouched.
  8/8 delta tests, 18/18 across delta+spine+recorder.

## The remaining piece — DESIGNED, eval-gated, mine to finish

**Learning policy — stop persisting ephemeral listings as durable memory.** This is NOT an open
question for Odion; it is his already-**documented** design, which the RFC-084 ladder collapsed.
`docs/automation.md` (#The selector store) specifies a TWO-TIER store: long-term `<domain>` for
selectors confirmed stable, cache `<domain>-cache` for elements whose position moves (search
results, recommendations), tier decided by a `positionRefresh` static/dynamic classification, with
**promotion** to long-term once an element survives enough uses. The current `memory/index.js` has
one collection and no cache tier, and the full-page map (`ladder/index.js` ~L377-409) hardcodes
`positionRefresh:"dynamic"` and dumps every container/element durable — the 146/196 on `amazon_com`.

The fix, from that spec:
1. Route writes by `positionRefresh` — dynamic → cache, static → long-term. Full-maps (hardcoded
   dynamic) stop polluting long-term; the targeted `learn()` save-back already carries the agent's
   real judgment.
2. Make every read — `searchSelectors`/`searchContainers`/`getSelectors`/`getContainers` — MERGE
   both tiers, or cache memory becomes invisible to resolve. **This is the correctness constraint.**
3. Promote cache → long-term by usage count (anchors cleared, `positionRefresh`→static).

**Why it was not shipped this turn, and why that is not a blocker:** this changes the core
resolution READ path, and its real contract is resolution *accuracy* — the 21-site eval (~1hr live
driving). Merging two collections can shift which candidate wins, which is exactly what the eval
measures, so unit tests cannot stand in for it. Shipping it un-eval'd would be handing over work
whose contract is unverified. It is the next focused pass, sequenced behind its real gate.

The branch ElementLocator carries the commits. `amazon_com` memory is still polluted (146/196)
pending Odion's explicit word to clear it — clearing durable memory is his call.
