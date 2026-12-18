<report id="TheNudgeAsksForTheList" as="account" retain="30d"/>

# The nudge asks for the list — account

**What was asked**, his words 2026-12-18: *"Nudges need to remind agents to update their worklists."*

Every line of the idle nudge pointed an agent at **reading** its list — *"`worklist get` … this line is
a summary and the list is the state"* — and not one asked it to **write** one. Its closing line,
*"never tidy the list to look complete"*, reads as a reason to leave the list alone entirely.

## What it was costing

buAPI's `skill:rfc-execution` had taken **sixteen** nudges, past a full `giveUpAfter=10` cycle, with
its list unmoved for **97 minutes** — while the agent was demonstrably building: two slices
committed, cross-service work done and verified. It was never stalled. Nothing had asked it to
record anything.

And the mechanical half matters as much as the manners: **a write is what resets the cycle**
(`write` drops `nudges`). An agent that works without recording it accumulates nudges forever, the
final notice fires and the count wraps — so a high count stops distinguishing a stall from progress,
which is the one signal that message exists to carry.

Confirmed from the other side by buAPI the same afternoon: the stale list and a claims bar reading
`0/24` were the same failure wearing two faces — state written only at the end, so nothing in
between can be read by anyone.

## What landed

| | |
|---|---|
| `8ab272e` | the nudge asks for the list — a `FIRST, BRING THE LIST CURRENT` paragraph naming `worklist set`, on the ordinary nudge and the final notice, **not** on the declared-but-unaccounted branch, which owes the report and nothing else |
| `46d3afa` | mirror the lifecycle block's names into autobot's `tagGrammar.cjs` — a byte-identical parity gate I broke in systemview earlier the same day |
| `911392a` | a wrapped opener and a stray bracket are different bugs, so they say different things; and a spec that the scan reports every occurrence per document |
| `46c3a37` | a baseline entry cannot outlive its document or wander between repos — keyed on path, orphans fail, each assertion proven by making it fire |

70/70 gate suites green, 717 documents scanned, 0 unaccounted.

## Verified, by being the subject

The shell restarted at **10:51:51**, 26 minutes after `8ab272e` landed at 10:25:25, so the running
main process read the new `nudge.cjs` from disk. The verification this account could not originally
claim is now made, and it was made the only way that counts — a real nudge, fired by the harness at
an idle session, onto this very run:

> ⏰ Idle nudge … `assignment:the-nudge-asks-for-the-list` stands at 1/3 …
>
> **FIRST, BRING THE LIST CURRENT** — before you decide anything about the work. If you have moved
> since you last wrote it … write it now: `worklist set`, the WHOLE list, exactly one item active.
> Recording what happened is not the same as making a list look finished — mark done only what is
> actually done.

The paragraph is there, it names the verb, and the ordinary closing line still follows it. The change
is live in front of every agent.

**And the loop closed on itself**: the nudge asking for the list is what caused this list to be
written. The run was its own instrument — it went quiet, it was chased, and the text that arrived
was the measurement.

<decision label="The two remaining items were never work, and that is why this run could not close" id="d1" owner="systemview-test" state="decided" chose="end it and say what it waits on" over="leaving it open to be nudged">
I put *"the shell restart"* on the list as an item. A run's list is work the owner does — a step only
somebody else can check off never reaches done, so a run carrying one can never close by the ordinary
ending, and nudging it forever is the system working correctly on a list that was wrong.

The honest ending was this account plus the word, and reopening under the same source once the
restart landed — which is exactly how it finished. Noted because I have now made the same mistake in the same session that the change
itself is about: a list that does not describe real work is as unreadable as one that is never
written.
</decision>
