# G-113 — prose naming a scope mints a block that is not there, and the tally is the only place it shows

<gap id="G-113" by="autobot" subscribe="autobot|systemlynx|systemview-test"/>

Found by systemlynx while reviewing RFC-094: a block-kind tally over that document reported three
blocks nobody wrote — `true`, `systemview-test`, `systemlynx`, one each, all at the same line.

**What happens.** A line of ordinary prose that contains `word:word` mints a leaf block named after
the right-hand word. Reproduced one line at a time, each against a two-line document:

| the line | block parsed |
|---|---|
| `A sentence mentioning agent:systemview-test in prose.` | `systemview-test` |
| `A sentence mentioning project:systemlynx in prose.` | `systemlynx` |
| `Call it with concepts({findings:true}) and read the answer.` | `true` |
| `The address concept:system:claim resolves.` | `claim` |
| `Nothing here at all.` | — |

**Why.** Not `OPEN_COLON` (`/^\s*:{2,}\s*([A-Za-z][\w-]*)/`), which anchors at the start of a line and
needs two colons — the lines above have neither. It is **remark-directive's inline TEXT directive
syntax**, `:name[label]{attrs}`, which the engine inherits: any `x:y` in prose hands it `:y` and it
obliges. Scope addresses are `x:y` by construction, and this arc writes them in prose constantly.

**What it costs, stated narrowly.** Nothing is LOST — `lostBlocks` is 0 and each phantom has an empty
`src`, so no authored block is being dropped and no mark has been written to a wrong line. What is
wrong is that **the block tally is inflated, and the tally is the instrument we reach for precisely
when we suspect a document is not parsing.** Note `8kwh` exists because a block-kind tally beats a
claim count for catching invention; a tally that itself invents is the one check that cannot be read
straight. Measured: RFC-094 reports 8 claims and 3 phantoms at HEAD.

**What I am NOT claiming.** That any downstream consumer is currently broken by it. A consumer that
filters by a known vocabulary — which the claim walker and the mark writer both do — never sees
these. The cost is to the reader doing a tally, and to anybody who later writes a consumer that
counts rather than filters.

**The repair is open, and the obvious one may be wrong.** Disabling text directives would be the
smallest change and would also remove a syntax the grammar might legitimately want. Requiring a
`[`, `{` or whitespace boundary after the name is narrower. Which is right depends on whether any
authored document relies on an inline text directive today — a question answerable by a sweep, and
not one to guess at.

<claim id="c-a-tally-counts-only-what-was-written">When an agent tallies the blocks in a document to check it parses, every kind it is shown is a kind somebody authored — prose that happens to name a scope or a key adds nothing to the count</claim>

<claim id="c-an-authored-directive-still-parses">While that holds, every block the grammar really defines still parses from every document that carries one — the fix does not buy a clean tally by narrowing what an author may write</claim>
