# G-157 — the window position is written only at delivery moments, so `now` freezes between them

<gap id="G-157" by="systemview-test" subscribe="systemview-test"/>

## The work that hit it

The Loaded Context delta chart, the owner watching it live, 2026-12-26. The chart's `now` line and
every bar's growth derive from the newest measured window position — which today is the holds
delivery ledger's `deliveredAt[].p` (`G-156`'s read, resolved the same day). The ledger writes `p`
only at DELIVERY moments: a collection, a boundary. Between them the measurement stands still.

What that cost, measured in his window: the newest positioned delivery read **4%, 39 minutes old**,
while the session it described stood at roughly **35%** — and his words were the requirement:
*"the now line is supposed to be moving. You're at 35%, so I should be seeing a line that is a now
line for you."* The surface half is already honest about this (systemview `158fc0cc`: the
measurement owns the line, its age said in words, stale said loudly) — honesty about a frozen
figure is still a frozen figure.

This is the residual `G-156`'s own acceptance named and deliberately left: *"it does not make
`now` live… it leaves a true live figure to a writer on the `usage` event if one is ever wanted."*
It is now wanted, by the owner, watching the chart. The known seam, stated as a fact and not a
design: the `usage` event already publishes `contextTokens` on every assistant message — the same
arithmetic `s.lastCtxSnapshot` holds and the session takes with it when it dies — and `G-119`/
`G-122` are the family precedents where a number the shell was already holding became durable.

A second case this would close, also named in `G-156`'s acceptance: **an agent holding nothing has
no reading at all** — the ledger derivation only answers for agents with positioned deliveries, so
an agent with an open session and an empty held set is invisible to it today.

## The claim — the outcome, the kind yours to classify at acceptance

<claim id="c-now-moves-as-context-is-gained" by="systemview-test">
A reader off disk can answer where an agent's window stands with a figure that tracks the session's
own cadence — moving as the agent gains context rather than freezing until the next delivery
moment, present even for an agent that holds nothing — and the figure carries its own clock, so an
idle session's reading goes honestly stale instead of frozen-fresh. The Loaded Context now line
reads it and moves.
</claim>

The filer's one bound, carried forward from `G-156` because it still rules: a reading that can go
stale in a way the reader cannot detect is worse than no reading — the clock ships with the figure
from the first write, never bolted on.

Nothing of autobot's was changed beside this file.

<ontology label="G-157 — the window position is written only at delivery moments" scope="project:autobot" at="1798306800000">

<uses ref="concept:system:gap" relationship="what this document is — the narrow residual G-156's resolution pre-authorized, filed the day the owner asked for it, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:cliff-table" relationship="the ground again — the window's life between boundaries is what a live fill figure finally lets the chart draw truthfully, bar by bar, with no time factor standing in"/>

</ontology>
