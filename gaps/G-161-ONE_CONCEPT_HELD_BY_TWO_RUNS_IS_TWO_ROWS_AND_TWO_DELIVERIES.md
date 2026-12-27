# G-161 — one concept held by two runs is two rows and two deliveries, the skills list is a call log, and the budget's leftovers draw as if they were new

<gap id="G-161" by="systemview-test" subscribe="systemview-test"/>

Three findings off the Loaded Context surface, read live 2026-12-27. Two are defects; the third is
behaviour working exactly as specified and reading as a defect, which is recorded here because that
is its own problem.

## 1 — One concept held by two runs draws two rows, and is delivered twice

Measured on the live holds file, 10 rows:

```
stanza  x2   runs = [skill:planning, skill:rfc-authoring]
run     x2   runs = [skill:planning, skill:rfc-authoring]
rfc     x2   runs = [skill:planning, skill:rfc-authoring]
```

**The per-run keying is deliberate** — RFC-095: *per run, not flat — an agent with two procedures
open is working from two sets* — and that is right for ownership, because the hold has to clear
when its own run closes.

**But the COST is delivery, and delivery is what duplicates.** `rfc` carries `deliveries: 2` and
`press` carries `deliveries: 2`; the same body was composed into the agent's prompt twice because
two runs each collected it. The budget is spent twice to tell the agent one thing.

Odion's reading, and it is the fix: the second collection should AMEND the standing row and restart
its clock rather than add a second one — *shouldn't it replace the existing one and start it over
on its timer? It's just going to be injected again.*

So: one row per concept, owned by every run that collected it, released when the LAST of those runs
closes. Ownership stays plural; the row and the delivery go singular.

**It is visible in the collection block too.** Attaching RFC-102 printed `concept:system:rfc` and
`concept:system:press` in the detailed list AND again in the `…and 4 more` overflow line — so the
overflow counts things it has already shown, and "4 more" was really 2.

## 2 — LOADED SKILLS is a call log, and he is not asking for one

The surface reads **240 skill runs**, off `~/.autobot/worklists`. One row per RUN, so a skill walked
twenty times is twenty rows, and nearly all of them read `lost`.

His words: *they should be updating their row — there shouldn't be multiple rows with the same
skill. I'm not tracking skill calls here.* The panel answers **what procedure is loaded**, which is
a question about the present; a row per historical invocation answers a different question nobody
asked, and buries the few live ones under hundreds of dead ones.

One row per skill, updated — its clock restarting on the latest run, the way §1 asks for concepts.

## 3 — The row that plants at NOW is the one the DELIVERY BUDGET dropped

He first read it as the last line in the list, then corrected himself: *it's not the last line in
the row — it's the last line in an entry, because two runs are doing it now.* That correction is
what turns an observation into a cause.

It is the **last row of each run's group**, and both of them check out: `claim` is last under
`skill:rfc-authoring`, `rfc` is last under `skill:planning`, and both read `pos: null,
deliveries: 0`.

**They are the concepts the 4000-character delivery budget cut off.** Every collection block ends
with *…and N more now standing under this run, whose bodies did not fit this moment's budget —
shown by address*. Those overflow rows are delivered by ADDRESS and not by body, so nothing
measures a position for them — and a row with no position correctly plants a width-zero mark at
now (G-159's rule, which is right: the alternative is lying at the origin).

So the chain is: **budget overflow → never delivered → no position → draws at now → reads as
just-started.** It is systematic rather than incidental, and it means the rows most likely to look
freshly-held are exactly the ones that were never delivered at all — the inverse of the truth.

Two rows from one run, both `held 1h 40m`, draw completely differently with nothing on either
saying why. The rule is right; the row does not disclose that it is applying it.

**Related and already carded:** a hold squeezed out by the delivery budget never gets a foot.

## 4 — The WEIGHT is not on the row, and he needs it to judge the behaviour

Every row in the live file reads `weight: null`, and the surface does not draw it at all. His ask:
put it in the right-hand metadata beside `held 2m`, where there is room — *the weight should be able
to show, because I need to be able to look at it and see if it makes sense what it's doing.*

Weight steepens a hold's own reading (RFC-100), so it is the single number that explains why two
rows of the same age are drifting at different rates. Without it on the row, the drift is
unexplainable from the surface — which is the whole reason he is looking at it.

## 5 — A corrected foot never reaches a hold that is already standing

Found 2026-12-27 while closing a `skill:claim-authoring` run on RFC-102. The run's collection block
delivered `concept:system:press` with this sentence:

```
as=the verdict here decides one question the body cannot: whether a knob in this system may set
   itself, when every other one is a number he sets
```

That sentence had been **corrected in the document 23 minutes earlier** — it described a verdict as
pending after his press had landed, which is exactly the rot the close-the-document step exists to
catch. The delivery carried the pre-correction text anyway.

**It is not indexer latency, and the code says so.** `concepts.cjs:2321` writes the sentence onto the
hold row at collection time, in `as: [{ via, relationship }]`. The amend branch at 2332 guards on the
VIA: `if (!as.some((x) => x && x.via === via))`. So a re-collection through the same via appends
nothing and refreshes nothing — the stored sentence stands for the life of the hold, and the only
thing that clears it is the run closing.

**Why that is worse than cosmetic.** The foot is reviewed at close precisely because
`relationship=` sentences are prose wearing metadata's clothes and rot exactly like body text. That
review is the one mechanism in the system for fixing a rotten sentence — and it cannot reach the
agents currently standing on it. An author corrects the document; every run already holding that
concept goes on being told the wrong thing until it closes, with nothing on either side disclosing
the divergence.

**The fix is NOT overwrite-always, and the code explains why** (the comment at 2317): two different
vias legitimately carry two different sentences about one concept, and a single `relationship` field
would have dropped the second. So the narrow fix is per-via: when the same via re-collects and the
document's sentence has changed, that via's sentence is refreshed, and the others are left alone.

**This is the sentence half of §1's row half.** §1 says a second collection should amend the standing
ROW; this says the amend has to reach the SENTENCE ON it, which the present guard specifically
prevents.

<claim id="c-a-corrected-relationship-reaches-a-standing-hold" by="systemview-test">
When an author corrects what a document says a concept is doing for the work, an agent already
holding that concept through that document is told the corrected sentence rather than the one it was
first collected with.
</claim>

<claim id="c-one-concept-is-one-row-and-one-delivery" by="systemview-test">
When two of an agent's open runs collect the same concept, the agent is told about it once and sees
one row for it, and that row only goes away when the last run holding it closes.
</claim>

<claim id="c-a-loaded-skill-has-one-row" by="systemview-test">
When somebody looks at which procedures an agent has loaded, they see each skill once with its
current state, rather than one row per time it was ever walked.
</claim>

<claim id="c-a-row-says-when-it-is-standing-in-for-a-missing-measurement" by="systemview-test">
When a row is drawn at the now-line because the delivery budget cut it off and nothing ever
measured it, the person looking can tell that from the row itself, without comparing it against its
neighbours.
</claim>

<claim id="c-a-held-row-shows-its-weight" by="systemview-test">
When somebody looks at a held row, they can see the weight it is drifting at, beside how long it
has been held — so a row moving faster than its neighbour explains itself.
</claim>

<ontology label="G-161 — one concept held by two runs is two rows and two deliveries" scope="project:autobot" at="1798396500000">

<uses ref="concept:system:gap" relationship="what this document is — defects found on a live surface and filed into the repo whose code owns the holds file and the worklist records"/>
<uses ref="concept:agent:systemview-test:held-set" relationship="the thing being measured: the set is per-run by design, and this gap says the ROW and the DELIVERY should be per-concept while ownership stays per-run"/>

</ontology>
