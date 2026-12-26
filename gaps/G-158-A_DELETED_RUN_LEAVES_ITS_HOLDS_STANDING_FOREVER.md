# G-158 — a deleted run leaves its holds standing forever

<gap id="G-158" by="systemview-test" subscribe="systemview-test"/>

## The work that hit it

The owner, working the Loaded Context page, 2026-12-26: he DELETED a run from the window (the
planning run `rmy493gc611`, `skill:planning`, 7 held concepts) and expected its standing rows to
go. They did not — he refreshed, they stood. Measured immediately in
`~/.autobot/context/concept-holds.json`: **all 7 of that run's hold rows still in the file after
the delete**, orphaned — standing concepts for a run that no longer exists, rows on the chart that
nothing will ever remove.

The asymmetry is the defect: a run that CLOSES releases its holds (`releaseRun`,
`concepts.cjs:1594` — the same function whose delivery-deletion G-157 measured), and the holds'
own doctrine says the set "clears itself when the run closes." A run that is DELETED exits by a
different door, and that door never releases. The hold rows keep the dead run's name in their
`run` field, so they are not even reachable by opening the run again — there is no run to open.

Repro: delete any run with held concepts from the window; read `concept-holds.json` — the rows
remain, `run` pointing at the deleted id, and the loaded-context door ships them as held rows
indefinitely.

## The claim — the outcome, the kind yours to classify at acceptance

<claim id="c-no-hold-outlives-its-run" by="systemview-test">
However a run ends — completed, abandoned, or deleted — the concepts it held stop standing: the
record carries no hold row whose run no longer exists, and a reader off the holds file (the chart
included) never shows a standing row for work that is gone. Rows already orphaned by past deletes
are gone too, not just future ones.
</claim>

Nothing of autobot's was changed beside this file.

<ontology label="G-158 — a deleted run leaves its holds standing forever" scope="project:autobot" at="1798310000000">

<uses ref="concept:system:gap" relationship="what this document is — a defect the owner hit live, filed into the repo that owns both the delete door and the release"/>
<uses ref="concept:agent:systemview-test:held-set" relationship="the record this orphan pollutes — the set's own doctrine says it clears when the run closes, and a deleted run is the ending that doctrine never met"/>

</ontology>
