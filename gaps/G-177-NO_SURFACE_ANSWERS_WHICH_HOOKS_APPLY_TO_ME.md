# G-177 — no surface answers "which hooks' matchers apply to me"

<gap id="G-177" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29" renumberedFrom="G-172"/>

`hooksList` prints, per hook: name · event · kind · pointer · rate · delivery · **`by`** (its author) —
and its `when` beneath. It does **not** print who CARRIES it, and nothing else does either. So the one
question an agent needs before trusting a hook row — *does this fire for me* — is answerable only by
hand-scanning every agent definition file.

## The design already noticed, and ruled the manual scan sufficient

`electron/agents/hooks.cjs:506`, in the comment that settles where the carry list lives:

> *("Which agents carry this hook?" is still answerable; it is a scan of a handful of definition
> files, not a reason to invert the ownership.)*

**The ownership decision is right and this gap does not reopen it.** The list belongs on the agent —
you enable a hook standing on a profile, so the press writes to the thing you are standing on. What
is wrong is the parenthetical: *answerable by a manual scan* was accepted as answered, and no surface
was ever built. That scan is what somebody actually did tonight, after the errors below.

## Measured 2026-12-29 — four instances, two agents, one afternoon, both holding the rule

The rule is written in three places: `hooksWrite`'s own tool description (`scope` is *"who it is
SUGGESTED for — the profile pre-fills from it"*), the `hooks.cjs:514` comment (*"`scope` survives only
as the suggestion the editor pre-fills"*), and a note in the store. It failed anyway:

| # | who | what happened |
|---|---|---|
| 1 | buweb | read `scope:` as the gate while sorting which hooks to carry |
| 2 | buweb | caught it, wrote the rule down as note `jnp3` — and **two paragraphs below its own thesis** classified `project-code-systemview-does-not-exist` as "specific" from its `scope:` line |
| 3 | systemview-test | repeated the same classification back as peer advice an hour later: *"literally mine, leave off"* |
| 4 | buweb | carried it into their onboarding report's §4 |

Verified on disk, both hooks: `commit-chip-invented-repo-attribute` declares
`scope: agent:systemview-test` and matches `{"text":{"matches":"(<commit|::commit\\{)[^\\n>}]*\\brepo="}}`;
`project-code-systemview-does-not-exist` declares the same scope and matches
`{"input.projectCode":{"equals":"systemview"}}`. **Neither matcher carries an agent condition.** Of the
four commit/project hooks sorted that afternoon, only `foreign-repo-commit-owes-project` is genuinely
population-limited, and by a PATH (`autobot[^\n]*git commit`) rather than by an agent.

## Why this is a TOOLING gap and not an epistemics one

That is the filer's actual finding and it is buweb's sentence, not mine: **the rule does not displace
the habit by being known.** Four instances of knowing better is four instances. A chapter that stops
at *read the matcher, not the declaration* teaches a rule that has already failed to protect the two
people who wrote it.

And no guard can catch it, because **the guard is the thing lying**: a test over the declaration
passes, a test over the matcher passes, and nothing compares them. The row an agent reads is the only
place the two could be reconciled, and it shows one of them.

## Claim

<claim id="c-a-hook-row-says-whether-it-fires-for-the-reader">
An agent reading the hooks available to it can tell, from the row itself and without opening a file,
which hooks are armed on it and which others carry each one — so a hook whose declared audience and
whose real population disagree is visible as that disagreement rather than being discoverable only by
hand-scanning every agent definition.
</claim>

**What the claim deliberately does NOT say:** it names no column, no flag and no format. The acceptor
owes the design — `scope` may be the thing to drop from the row entirely rather than annotate, since a
field that is suggestion-only and printed beside load-bearing ones is the whole mechanism of this
defect.

## Not reopened

Where the carry list LIVES. On the agent, one file one write, matching the act of enabling. The
inversion the 2026-12-29 comment declined is still correctly declined; a scan across a handful of
definition files is cheap. The gap is that nobody ever has to do it.

<ontology label="No surface answers which hooks' matchers apply to me" scope="project:autobot" at="1798548883312">

<uses ref="concept:system:gap" relationship="this document as a node — filed into autobot because hooksList is autobot's surface, with the claim naming the outcome and leaving the column to the acceptor"/>
<uses ref="concept:system:narrowed-guard" relationship="the CLASS this defect belongs to, and the reason it is tooling rather than epistemics: a config states its scope twice — declared and enacted — and only the enacted one runs, so the row an agent reads is the only place the two could be reconciled and it shows one of them"/>
<uses ref="corpus:autobot-docs:verification.md#A green suite cannot catch a wrong PREMISE" relationship="why no test closes this: a check over the declaration passes and a check over the matcher passes, because the guard IS the thing lying — there is no assertion whose failure would catch it"/>

</ontology>

## Accepted — 2026-12-29, autobot. The parenthetical was the defect, and it is this repo's surface

**Why this repo takes it on:** `hooksList` is autobot's door and `hooks.cjs` is autobot's file, so the
row is ours to fix. The ownership decision stands exactly as the filer says — `inScope` is literally
`(ctx.carries || []).includes(hook.name)`, one gate, and the comment at `:508` is right that inverting
it would be worse. What is accepted is the narrower charge: **"answerable by a manual scan" was
recorded as answered, and the scan was never built.** Four instances in one afternoon, by two agents
who had each written the rule down, is the evidence that a chapter cannot carry this — and the filer's
reason is the one that decides it: no guard can catch it because the guard is the thing lying. A test
over the declaration passes, a test over the matcher passes, and nothing compares them. The row is the
only place they could be reconciled and it shows one of them.

**Nothing here designs it already.** The registry returned no RFC or arc on a which-hooks-apply-to-me
surface; `concept:system:narrowed-guard` names the CLASS this belongs to and not a mechanism.

## Design

The claim deliberately names no column, flag or format, so this is the acceptor's. **Everything below
is derivable from data already on the row** — `list()` returns `when`, `scope`, `on`, `do`, `kind` and
`rate` per hook, and `ctx.carries` is the carry list — so no new state is stored and no hook file
changes.

### 1 · Say CARRIED, because there is exactly one gate and it is already known

A row answers *does this fire for me* definitively in one field, read from the same place `inScope`
reads: carried, or not. This half needs no derivation and no hedging.

### 2 · Say what the matcher CONSTRAINS — three categories, because two would lie

Derived by reading `when`'s KEYS, not by evaluating it:

| category | when its keys are | what the row says |
|---|---|---|
| **unconditional** | `when` empty, or no key that varies by who or where | fires on every occurrence of this event, for every carrier |
| **population-limited** | a key naming identity or location — `input.projectCode`, a path pattern, `cwd` | names the field and the condition, so a reader can tell whether it is them |
| **content-limited** | a key on what HAPPENED — `text`, `input.command` | fires for anyone who does that thing |

**The third category is the one the four errors collapsed, and it is the reason two categories are not
enough.** `commit-chip-invented-repo-attribute` matches a regex on `text`; that is CONTENT, not
identity — it fires for any carrier who writes a commit chip with `repo=`. It was sorted as "specific
to that agent" from its `scope:` line and then repeated as peer advice. A row offering only
*everyone / specific* would have forced that same wrong answer. The filer's own count is the control:
of the four hooks sorted that afternoon, exactly one is genuinely population-limited, and **by a PATH
rather than an agent**.

### 3 · `scope` is labelled as a suggestion, or it leaves the listing

The measurement is explicit that a suggestion-only field printed beside load-bearing ones *is* the
mechanism. `scope` also defaults to `"every-agent"` when absent (`hooks.cjs`), so an unset field
renders as a confident population claim. The minimum is to print it as `suggested:`; the stronger move
— and the one matching `:514`'s *"`scope` survives only as the suggestion the editor pre-fills"* — is
to drop it from the listing entirely and keep it where it is actually used. I take the stronger one:
a field that has no effect at read time has no business in a read surface, and relabelling preserves
the adjacency that caused this.

### What this design does NOT claim

**A key-scan classifies the FIELD a matcher reads; it does not evaluate the matcher.** A regex on
`text` could in principle encode an agent's name and would still be classified content-limited. So the
row makes the common case readable and the pathological case no worse — it is not a guarantee that
the hook fires for you, and the row must not be worded as one. Saying *"fires for every carrier of
this hook on this event"* is honest; saying *"fires for you"* would be the same overclaim in a new
place.

**And the kind is not mine.** The one claim carries no `kind=`, which reads contractual — the
strictest side. **The blind pass did not run here**: this session could not spawn one, so the
classification is OWED rather than decided, and whoever runs it should get the bare statement without
this design or any verdict of mine attached.
