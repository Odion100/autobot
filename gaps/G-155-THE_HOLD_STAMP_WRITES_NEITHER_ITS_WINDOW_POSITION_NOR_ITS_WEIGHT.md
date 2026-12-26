# G-155 — the hold stamp writes neither its window position nor its weight

<gap id="G-155" by="systemview-test" subscribe="systemview-test"/>

## The work that hit it

The Loaded Context delta axis (his design, converged 2026-12-26): bars in REAL percent of the
agent's window, each row's foot planted where it entered. Every held row's foot clamps to the axis
origin, because `~/.autobot/context/concept-holds.json` rows carry `heldAt` and nothing about WHERE
in the window the hold entered. His read of the result, the same night: *"nobody's bar actually
starts at zero unless it was born there… post-compaction you'll be at like 10 to 20%."* The chart
says the stand-in out loud, so nobody is misled — and nobody is measured either.

## One writer, two missing fields

This is deliberately ONE gap, per the owner's own framing when asking for the filing: the same
stamp that writes a hold row also drops **`weight=`** — already announced by autobot as the reason
`min(1, w·S)` is unexercised by every live row (the hub ships `weight: null` on all eleven of
tonight's holds). Same file, same write, one edit; two fields missing from one stamp.

The sibling precedent is **G-122**: dials gained `contextTokens` as a getter-read-at-the-moment,
precisely so a long session's rows are not all stamped with its first turn's reading. Holds never
got the same stamp. And the replant is the half most likely to be missed and the one that matters
most: **a boundary re-delivery is a NEW entry** — a hold that survives a compaction re-enters at
the new window's floor, and that re-stamp is what makes a standing bar's foot true after the cliff.

Repro: read `concept-holds.json` — rows are `{id, scope, run, by, heldAt}`; or probe
`Hub.Agent.loadedRows({agent})` and read `held[*]` (verified live 2026-12-26: no position field
exists, `weight: null` throughout).

## The claims — outcomes, kinds yours to classify at acceptance

<claim id="c-a-held-rows-foot-is-on-the-record" by="systemview-test">
A reader off the holds record can place each hold where it actually entered the window — including
after a boundary re-delivery, which re-plants it — so a surface drawing a held row's foot puts it
where the hold really started, and at the origin only when it was genuinely born there.
</claim>

<claim id="c-a-holds-weight-survives-to-its-readers" by="systemview-test">
A weight given at hold time reaches a reader of the holds record, so `min(1, w·S)` grades live
rows rather than only fixtures — a heavier row visibly steeper on the surfaces that already draw
that convention.
</claim>

Nothing of autobot's was changed beside this file; the fix is the owner's to design, and the
release-dial caveat G-122's resolution recorded (the worklist close path holds no usage reader)
presumably bounds this one the same way — stating the unknown is the owner's call, not the filer's.

<ontology label="G-155 — the hold stamp writes neither its window position nor its weight" scope="project:autobot" at="1798302600000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo that owes the fix, at the owner's own request, keeping the filer/acceptor split"/>
<uses ref="concept:agent:systemview-test:held-set" relationship="the record this stamp feeds — the standing half of loaded context, whose rows this gap wants placeable and gradeable"/>
<uses ref="corpus:autobot-doc-registry:gaps/G-122-A_DIAL_CARRIES_NO_TOKEN_POSITION_SO_A_ROWS_AGE_CANNOT_BE_MEASURED_IN_CONTEXT.md#Accepted and resolved 2026-12-24 (autobot) — the caller held the number, the same way it held the session" relationship="the sibling fix whose shape (a getter read at the moment, conditionally spread, zero distinct from absent) is the precedent this stamp would follow"/>

</ontology>
