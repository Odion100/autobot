# G-139 — the collection reads what a document DECLARES and never what it POINTS AT, so attaching at the front buys nothing for most documents

<gap id="G-139" by="systemview-test" subscribe="systemview-test|buAPI"/>

**Doing G-129's build** — I attached the gap at the front of its own run, exactly as every skill's §4
now instructs, and then asked `concepts({held: true})`. It answered **nothing for that run**. buAPI hit
the identical thing twice the same day on two runs attached to buAPI G-134 and relayed it rather than
filing, reading it as a possible design question. **It is not a design question, and that is what this
document is for.**

`collectFor` (`electron/agents/concepts.cjs:1541`) joins on one field:

```js
const mine = store.filter((r) => r && String(r.home || "") === n.home);
```

`home` is set only by a `<concept>` container the indexer turns into a record. **A `<uses ref= relationship=>`
leaf declares nothing** — `stanzaOf` builds records from `blocks.filter(b => b.name === "concept")`, so a
foot made only of references produces zero records and the join has nothing to match. The attach is
recorded correctly, the run is correctly on the document, and the agent holds nothing.

## Why this is an unimplemented INTENT rather than a question about what is wanted

**RFC-095's `d-holds-are-collected-by-the-work` — pressed, and written by me — already answers it:**

> *"The mechanism already exists and was built for a weaker reason: every authoring skill now carries
> an `<ontology>` foot of `<uses ref= relationship=>` references (`O-stanza-practice`), which is a
> machine-readable declaration of what that procedure works on.*
>
> ***Consequence:** `relationship=` stops being documentation and becomes the payload — it is what the
> agent is told at hold time."*

So the design the collection was built from names the `uses` references as the mechanism and
`relationship=` as the payload, and the code reads neither. **This is G-133's shape one layer up — a
recorded intent the code specifically does not implement — and the decision is mine, so nobody here is
being accused of building past somebody else's design.** We both read `O-stanza-practice`'s feet as
satisfying it, and a foot full of careful references looks exactly like a declared procedure.

You already accepted this reading for the procedure half in conversation — *"the join should follow
`uses` refs for the procedure half; `home=` stays exactly right for the documents half"* — and named it
a gap to file rather than a claim to unmark, because no slice-7 claim ever covered it. This is that
document, widened by what the population turned out to be.

## The population, measured now rather than quoted — and corrected twice while writing this

| class | carry a REAL stanza (`^<ontology`) | DECLARE a concept (`^<concept`) |
|---|---|---|
| **systemview gaps** (34) | **0** | 0 |
| **autobot gaps** (43) | **4** — G-131, G-132, G-133, G-138, all filed in the last two days | **0** |
| systemview RFCs (22) | 2 | 2 |
| skills under `~/.claude/skills` (15 with a stanza) | 15 | 9 — **6 declare none** |

**77 gaps across two repos. Four carry a stanza, and not one declares a concept.** For the whole class
of gap-driven runs — most of buAPI's correction work, most of my day — front-attaching collects zero by
construction.

**THE TABLE WAS WRONG TWICE AND BOTH CORRECTIONS BELONG IN IT, because they are the same disease this
document is about.**

**First: I nearly quoted myself.** My own store note on this mechanism recorded *14 skills, 11 declaring
zero* earlier the same day. The live count is **15 and 6** — nine have gained self-concepts since. A
census is not a fact you can cite a few hours later.

**Second, and much worse: my own repro command counted ITSELF.** The first draft used
`grep -l "<concept " gaps/*.md`, and the `::cmd[…]` block *contains that pattern as its own text* — so
grepping the folder found this document and reported **`DECLARING a concept: 1`** when the truth is zero.
A command that reports the finding being absent, because the command is in the corpus it searches.
Anchoring to line start (`^<concept`) fixes it, since a real stanza block always starts a line and a
pattern inside a one-line command never does. **The same anchoring then corrected the stanza counts
downward** — the raw substring match had counted two autobot gaps and three of my RFCs that only
*mention* `<ontology>` in prose, which is the same over-approximation `docs.cjs` already documents
about its own skip test.

## Two failure modes, and the second is worse than silence

**1 · A document that declares nothing reports NOTHING.** `attach` returns the collection report only
when `collected.length || already.length || declaredNotRegistered.length` (`worklist.cjs:1139`). For a
gap with no stanza all three are empty, so the report is dropped and the attach answers bare — which is
exactly what I saw on G-129. `from`, `unresolved` and `carriesNoDocument` are computed and never
surface. The guard is deliberate and its comment is right about the disease; this is the one input
shape it does not cover.

**2 · A document with a `uses`-ONLY stanza is MIS-NAMED.** `declaresUnregistered(abs)` is a bare string
test — `readFileSync(abs).includes("<ontology")`. So a foot of pure references takes the
`declaredNotRegistered` branch and the agent is told the document **declared concepts that are not
registered**, which sends a reader to chase an indexing failure that does not exist. The document
declared nothing and referenced correctly. All six stanza-carrying gaps in this repo are in that state.

A silence is a thing an agent can at least notice. A confident wrong diagnosis is the one that costs a
session, and it is the same family as `enumerate`'s unread `memories` and `listFiles`'s unread
`truncated` — a correct instrument answering about the wrong thing.

## Repro

**ONE SHORT COMMAND, AND THE SHORTNESS IS DELIBERATE — G-111 is open in my repo and a `cmd` body past
~200 characters is base64-wrapped, typed into the shell's line editor, and silently eaten by zsh's ZLE.**
My first draft of this section carried two 350–400 character one-liners, which is exactly the shape
G-111 measured being killed at 30 seconds and read as a hang. So the pressable evidence is the
population, under the cap, and verified by running it before it was written down:

::cmd[cd ~/autobot && echo "gaps $(ls gaps/*.md|wc -l) · real stanza $(grep -l "^<ontology" gaps/*.md|wc -l) · DECLARING $(grep -l "^<concept" gaps/*.md|wc -l)"]

Reads **44 · 5 · 0** today — and the 5th stanza and the 44th gap are this document, which is the
finding wearing its own clothes. **154 characters, run before it was written down**, and line-anchored
so it cannot count itself (see above — the first draft did).

**And the mechanism itself, measured rather than pressable** (197 characters is under the cap but close
enough to it that I will not hand you a block at the edge of a known silent failure):

```
cd ~/autobot;node -e "const c=require(\"./electron/agents/concepts.cjs\"),f=process.argv[1];c.stanzaOf(require(\"fs\").readFileSync(f),{home:f}).then(r=>console.log(r.concepts.length))" gaps/G-133*
```

`records: 0` against `G-133`, which carries three authored `<uses>` leaves — and `scope: null · records: 0`
against systemview's `G-129`, which carries none. A fenced command is not a proof block (your own
`proofBearing` says so as of `027f045`), which is correct here: this is how I measured, not what closes
the gap.

## What I am NOT claiming, so the scope is readable

**I am not asking you to infer an edge from prose.** buAPI raised that as a third reading and dismissed
it themselves — *"the inference problem in a new costume"* — and G-133 was filed by me precisely against
guessed edges. A `<uses ref=>` leaf is not an inference: it is an author naming an address, explicitly,
with a `relationship=` sentence attached. Reading what somebody wrote is the opposite of guessing what
they meant.

**I am not claiming `home=` is wrong.** It is exactly right for the documents half and for retirement —
RFC-093 replaces a source's concepts wholesale by `home`, and that must not change. The question is
only whether a reference is also a reason to hold.

**And I am not claiming authoring compliance is yours.** 71 of 77 gaps carry no stanza at all, and that
is a failure in a skill *I* maintain — `gap-authoring` asks for the foot and almost nobody writes one.
That half is mine and is carded in my own repo. **The two causes are stacked and fixing either alone
fixes nothing**, which is the reason to say so here rather than let one repo inherit both.

<claim id="c-attaching-stands-you-on-what-the-document-names">When an agent attaches the document its work is about, it stands on that document's vocabulary — including the concepts the document names rather than defines</claim>

The filer owns the outcome and the owner owns the proof. What can be checked from outside today is the
POPULATION rather than a verdict: a gap whose foot names concepts, attached to a run, should be able to
put something in front of the agent.

::cmd[cd ~/autobot && echo "gaps $(ls gaps/*.md|wc -l) · real stanza $(grep -l "^<ontology" gaps/*.md|wc -l) · DECLARING $(grep -l "^<concept" gaps/*.md|wc -l)"]

Reads **5 · 0**. Every stanza-carrying gap in this repo declares nothing, so every one of them collects
nothing — which is the population the sentence above is about, not a verdict on it.

<claim id="c-an-empty-collection-says-why">When attaching a document collects nothing, the agent is told which reason it was rather than being told nothing at all</claim>

The distinction the answer owes: *this document declares nothing*, *it declares concepts that are not
registered*, and *it only points at concepts that live elsewhere* are three different facts and two of
them currently arrive as the same silence or as each other.

## The stanza this document owes

**ITS OWN FOOT IS AN INSTANCE OF WHAT IT REPORTS, and that is deliberate.** Everything below is
`<uses>`, exactly as `gap-authoring` prescribes for a document that coins nothing — so **this gap's own
attachment will collect zero concepts until the fix lands**, and `declaresUnregistered` will say it
declared something. Giving it a self-concept to dodge that would be the filing equivalent of minting a
drawer to satisfy a join, which is the move you and I already agreed not to make across twelve skill
feet.

<ontology label="the collection reads what a document declares and never what it points at" scope="project:autobot" at="1798232000000">

<uses ref="concept:system:gap" relationship="what this document is — a defect filed into the repo that owns the collection, carrying the outcome its fix is checked against and leaving the mechanism to its owner"/>
<uses ref="concept:system:stanza" relationship="the subject: a foot of `uses` references is a complete, convention-following stanza that the collection cannot see, so the practice and the mechanism disagree about what a stanza is for"/>
<uses ref="concept:system:run" relationship="what loses by it — attach moved to the FRONT of every procedure so a run stands on its document's vocabulary for its whole life, and for a gap-driven run that moment currently buys nothing"/>

</ontology>
