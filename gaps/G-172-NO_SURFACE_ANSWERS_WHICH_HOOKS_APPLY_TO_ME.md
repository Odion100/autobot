# G-172 — no surface answers "which hooks' matchers apply to me"

<gap id="G-172" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29"/>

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
