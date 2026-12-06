::report{id="WebAutomationIntelligence" as=account retain=90d}

# Web-automation intelligence — account

The `assignment:web-automation-intelligence` run, from the RFC-084 intelligence stretch on branch
**ElementLocator** (autobot). This accounts for what landed and why the two remaining items stopped
where they did — they are Odion's calls, not mechanical work left undone.

## What landed (shipped, tested, pushed)

- **Agent-native vision rung** — on a memory+structure miss the ladder spawns the identify
  sub-agent (harness Claude via the Agent SDK, user auth, no OpenAI/key) that looks at a screenshot
  + DOM candidates and picks. Smoked live; honest-miss + success-path specced.
- **Confidence discipline** — `itemHalfScore` (score the item half independently of the container
  half) and a `confident()` rework where **separation decides at any height** (a near-tied sibling
  defers to vision instead of being trusted because it is "high"). Fixed the measured cross-matches
  and unstarved vision.
- **Container descent, hover, select, per-domain credentials** (placeholder substituted at
  type-time, secret never in the agent's context), **container-in-the-eye**, context-loop
  page-check.
- **Learn-from-user recorder** — the human's own clicks/types on the co-driven page become memory
  (`source:"user"`), the engine's own acts guarded out. `Automation.learnFromUser({on})`.
- **Memory edit/delete** — `Automation.forgetSelector` + per-selector `storeId`, wired to a
  per-selector forget on the Workforce panel.
- **Workforce app** — renamed from `workers`; automation panel verified live; he chose panel A, so
  B and C were deleted.
- **`::credentials`** interactive markdown block (systemview).

## The eval — tool quality, measured three times

48% → 57% → 62% first-try-correct on 21 real-site resolves, **no surviving regressions**, vision
0 → 2/21 (correct every time it fired). Detail in note
`rfc-084-ladder-re-eval-48-books-fixed-two-residual-cross-mat-7z5s`.

## The loop-context finding (the significant one)

The agent-facing half — the "affordances on this page" feed that would give an agent its bearings
in-loop — was **built, wired, and off everywhere**: 0 of 31 skills and 4 jobs declared
`loopContext: domain`, so it had never fired for any agent. Turned on for the first time, it
injected a **50.8 KB wall of Amazon product titles every turn** (122 containers enumerated in full).

- **Fixed:** the feed is now capped and clipped (6 containers sorted by interactive-count so chrome
  floats above listing cards, 12 affordances, "+N more" summaries, every entry ≤64 chars) →
  ~2 KB on that same page, regression-tested. Commit `06028b5`.
- **Not fixed (by design — Odion's call):** the engine persists ephemeral listing cards as durable
  memory (146 containers / 196 selectors on `amazon_com` from one drive). His principle "dynamic
  listings shouldn't be memorized" is not enforced in the learn path. Changing what `identify`
  writes to disk is his design territory, so the feed was fixed and the learner left alone.

## Why this run stopped — the two open items are his calls

1. **Learning policy** — don't memorize ephemeral listings. A design decision on what the engine
   persists, with nuance he has corrected twice; executing it on a guess risks the wrong hierarchy.
2. **Ladder accuracy tail** — three remaining mechanisms (memory prefix/template cross-match, lone
   broad-container win, HN subtext-row descent), eval-gated at ~1hr/cycle and diminishing. Whether
   62% + a working vision fallback is enough, or worth more cycles, is a priority call.

Reopen by writing the list again under `assignment:web-automation-intelligence`. The branch
ElementLocator carries the commits; `amazon_com` memory is still polluted with test driving (146/196)
pending his word to clear it.
