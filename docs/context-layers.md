# Context layers — what reaches an agent, and when

Four mechanisms put context in front of an agent, and they differ in **who pulls the trigger**. Getting
the layer wrong is the commonest way knowledge fails to arrive: a fact in the wrong layer is either
paid for every turn forever, or never found at all.

| layer | trigger | cost |
| --- | --- | --- |
| **loaded** — presence, system context, the agent's doc | arrives at session open | every turn, forever |
| **retrieved** — the store, corpora, skills | the agent asks | only when asked |
| **hooked** — a pointer on an event | an event fires | one line, at a moment |
| **subscribed** — content delivered unasked | a moment the READER chose | the reader's own attention |

The loaded layers are files the human edits — `~/.autobot/presence.md` (where you are) and
`~/.autobot/system-context.md` (how to be) — read at session open, injected for every agent, so there
are no copies to drift. An agent's own doc is the third.

## The cost of a loaded sentence is attention, not tokens

A document that says everything aims nothing. The specific failure to know about: a CLAUDE.md that says
"read the handbook before non-trivial work" is **pollution, not a backup** — always-loaded attention
spent instructing an agent to hand-do what retrieval already does on demand. What belongs in an
always-loaded layer is only what must be known **before** acting and cannot live anywhere else.

The sharper version of the same rule: **stale always-loaded text beats a correct on-demand tool, every
time.** A slash command injects its body as a standing order; an MCP tool is a deferred schema nobody is
told to look for. One user-level command taught a retired CLI for four months and kept steering every
agent on the machine while the current interface sat unlisted. So when an interface is retired, the
sweep covers the always-loaded layers — commands, agent prompts, presence, system context, CLAUDE.md —
not just the code.

## Subscriptions — injection is a property of the reader

`subscribe(what, when, until)`. The reader subscribes; **the content is never touched**, so one agent's
delivery preference cannot change what anyone else reads. `what` is `note:<id>@<scope>` or
`corpus:<name>:<source>#<heading>` — any scope the subscriber can read.

Moments: **`post-compaction`** (meets you on the far side, where a summary has replaced your reasoning —
the sharpest use), **`session-start`** (rides the composition like presence), **`every-turn`** (ahead of
every prompt; highest rent, smallest shelf).

**Every subscription ends** — a clock (`{ttl:"7d"}`, the default), a delivery count (`{turns:N}`), or a
run condition (`{run:"skill:x"}`, cleared only by a closed run record). Shelves are capped per moment
and per subscriber, and a refusal names what to unsubscribe rather than silently dropping.

**Dead means deleted, at the first read that finds it** — an expired clock, spent turns, a cleared
condition, or a target that no longer exists. Nothing accumulates and nobody has to sweep. The content
always survives the subscription; only the delivery preference dies.

Storage is a **sidecar**, `~/.autobot/agents/<id>.subs.json`, deliberately not the definition file:
the staleness check for a running session stats the definition's mtime, so writing a subscription into
it would ring the re-init bell every time an agent subscribed to anything.

The wrapper around a delivery is `~/.autobot/injected-context.md` — the human's file, read at delivery
time, same mould as the hook pointer.

## What a delivered block is, to the agent receiving it

Context an **earlier self chose for this exact moment** — the most deliberate thing in the window, and
still a note rather than the world. Anything it claims about code or trees is verified before acting
on it. This matters most post-compaction, which is where an agent is most confident and most wrong.

## Notes and corpora are one pipeline, not two stores

**Notes** are information: written the moment something is learned, cheap, scoped `system` /
`project:<code>` / the agent's own slot. The bar is "would this help anyone this month."

**Corpora** are crystallized knowledge: a folder of markdown indexed for retrieval, distilled
downstream when note-clusters are folded into a handbook — and the notes they absorb are then
**retired**. That is the whole pipeline, and the handbook page you are reading is its output.

Two rules that keep it honest. **Never write state into a note** — what the code does right now is
re-read, never recalled. And **never copy a live vocabulary into a document**: ask the verb that reads
it from the code, because a list of twenty things is wrong the day someone adds the twenty-first.

**AND THE FRESH HALF IS ITSELF TWO SHELVES, which qualifies this section's own title.** Records
written before the fold are files under `~/.autobot/context/system/`; records written since are rows
in `concepts.json`. Counted 2026-12-29: **549 files against 317 rows** — the legacy shelf is the
majority. Both are reached by `list` and by search, and only one of them can do the rest:

| | legacy file | record |
|---|---|---|
| found by `list` / search | yes | yes |
| an EDGE written onto it | **reported as not landed** — the text edit succeeds, the relation does not | lands |
| reachable by `concepts({ref})`, a `memories=` traversal, a fire | **no** | yes |
| a graduate-or-go verdict | **cannot reach it** | yes |

So a queue read off `concepts.json` alone is silently short — measured the same day, a nomination
queue showed **5 of 8**, and the three it omitted were the three OLDEST. And an edge you believe you
wrote may not exist: the door SAYS so rather than refusing, which is easy to read past. The check is
one line — `ls ~/.autobot/context/system/ | grep <id>` — and a hit means a file, which has no edges
however many have been written onto it. (Corroborated independently from buAPI, whose two richest
records are on the legacy shelf: *findable, filed, and not traversable.*)

**AND THERE IS A THIRD ASYMMETRY IN THE SAME FAMILY, ON THE OTHER AXIS: A CONCEPT'S BODY HAS NO
EDIT DOOR AT ALL.** The table above asks what can be written onto a RECORD. This asks what can be
written onto the DEFINITION a record is filed under, and the answer is nothing. `remember(id=…)`
reaches memories only — measured 2026-12-30 from buweb, both `id: "app-shell"` and
`id: "concept:project:buweb:app-shell"` answered *"no note … in project:buweb"*. `concepts()`
offers `hold`, `drop`, `uses` and `docs`, and no body write. Declaring the id again does not amend
the row; it risks a SECOND ROW at the same address.

**WHICH MAKES ONE PARTICULAR MISTAKE ALMOST INVITED.** A search returns the concept body AND the
memories filed under it, together, with nothing marking which is older. So you read a stale
definition, write a correcting memory, and reasonably believe the subject is now right — while the
definition goes on answering every future search exactly as before. Measured the same day, on this
very pass: `concept:project:buweb:app-shell` still said two pages did not wear the shell six hours
after both did, and the maintenance report that "corrected the concept and its note" had only ever
been able to correct one of them.

**The remedy in use is to say it in the memory, in its title, loudly** — *"its own concept body is
stale, read this instead"* — which `project:buweb` now does twice (`i4p6` for
`activity-is-a-side-panel`, `the-app-shell-eyiu` for the shell). It works because the pair always
arrives together; it is a convention rather than a fix.

**The PREVENTION belongs at coinage, and it is the transferable half: a concept body states what is
DURABLE and leaves anything datable to the memories under it.** The buweb body rotted for one
sentence — *"which pages wear it is the OPEN QUESTION"* — a fact with a clock on it, written into
the one record in the store that has no way to be wound.

## Editing the file is not what changes the answer — a doc fix is three steps

*Lifted out of the pipeline section above and promoted to its own `##` deliberately: that section is
big enough to be split by SIZE, which turns every subheading inside it into an unnamed `1/3`, `2/3`
chunk, so this was retrievable only as a generic `› Notes and corpora are one pipeline`. The structure
that survives retrieval is an accident of section size — `docsPlan` is where you see it. Do not tidy
this back under a parent; it silently un-answers the question it exists for. (The same relocation, for
the same reason, was made to systemlynx's `HttpClient` rejection table on 2026-12-30 in `47a20db`.)*

Editing a file in an indexed folder does not change what anybody gets back. The chunk answers from
what was embedded, so until `docsIndex` runs the tree is right and the answer is still wrong — and
nothing about the commit says so. **This is not symmetrical with the notes half**, where a write IS
the publication.

**And it splits again by how the corpus is fed.** A corpus fed by the documents REGISTRY tracks its
documents without anybody asking; one fed by a GLOB only re-embeds when somebody runs the verb. So
the drift lands entirely on glob-fed corpora, and the discipline is on the editor.

Measured 2026-12-29 across three repos in one evening, all glob-fed: `buapi-media` 13 stale chunks
immediately after a doc fix · `buweb-docs` **14 of 26**, so a published handbook spent an hour
answering every agent with dates its author had already corrected · `buapp-docs` **33 of 122**. The
control sat beside them: `buapi-doc-registry`, registry-fed, came back `0 chunks embedded · 1306
unchanged` after an evening of heavy document editing.

**But the STALE column is a PROMPT TO LOOK, not a diagnosis — it can over-report.** Each of the three
above was corroborated by the re-index actually re-embedding that many chunks, which is why they
stand as measurements; a fourth was not. `systemlynx` read **52 STALE** and re-indexing found **two
files changed** (already recorded as note `7vr6`, where the same column read 14 on a corpus
`docsPlan` reproduced exactly). So the column answers *has something moved*, and only the re-index
answers *how much* — quote the index's own output, never the column, when the number is the point.
This is `concept:system:enumeration`'s family seen from the other side: that one is a count that was
silently SHORT, this is one that is silently LONG, and both are believed for the same reason — a number
is believed where an error would be investigated.

**So a doc fix is THREE steps and the third is the one that catches you.** Change the file ·
`docsIndex` · then **ask the corpus the question in the words of somebody who does not already know
the answer**, and read which chunk comes back on top. A grep finds every copy and says nothing about
which one a retrieval SURFACES, and ranking is what decides whose answer is wrong. Measured the same
evening: a phantom field name was corrected in one file and committed as fixed, while a second file
carried the same error in a chunk that **outranked the corrected one** — 0.78 against 0.70 on the
question a caller actually asks. The commit was confidently wrong and the re-query is the only thing
that caught it. The reason the third step cannot be skipped is that you would verify the row YOU
would have read, and you would read it already holding the answer.

**AND THE TIMESTAMP BESIDE THE COLUMN IS ON A DIFFERENT CLOCK FROM THE TREE'S.** `docsList` prints
its index time as a UTC instant; `ls` prints mtime in local time. Both are correct and comparing them
is the defect — a corpus indexed BEFORE an edit reads as indexed after it, by exactly the offset.
Measured as four hours in one timezone and reproduced at five in another. So the freshness question
has three instruments and **all three mislead a reader who takes them at face value**: a column
that cannot tell *nothing moved* from *I did not look*, a timestamp that cannot be compared with
the one beside it, and an index whose population nothing keeps current. They compose, which is why
this is a section rather than three notes — a reader who finds one reaches for the next and is
misled again. The mechanism half is autobot G-153, accepted with its design; the two misreporting
instruments survive that fix, so this stays true after it closes.

**This is one instance of a law this handbook already states for code**, and the two are worth
reading together: `working-across-two-trees.md` opens on exactly this shape — *"the edit lands, the
suite is green, and the running system goes on serving the old code."* Same failure, different
vessel; there the stale copy is a process holding cached code, here it is a collection holding stale
embeddings. The tell is identical and it is the dangerous part: **nothing fails.**

## The pipeline has a GATE, and its refusal is authoritative about the VESSEL only

The cap law is where the pipeline pushes back: a concept at its bound refuses a new memory, says the
subject has been written up, and names the chapter to amend. **That refusal is always right about one
thing and silent about another.** *"This is not a memory"* is true whenever it fires. *"Therefore
amend this chapter"* is an inference the law cannot make — subject saturation cannot tell a LESSON
from a DEFECT. Both land on one concept, both trip one cap, and only one of them is owed a document.

So the refusal hands you a question rather than a destination, and you answer it:

- **Understanding that should SPREAD** → the chapter it named. That is the fold working.
- **Behaviour that should CHANGE** → a gap in the repo that can fix it, and a chapter sentence later
  only if something general survives the fix. Measured 2026-12-29: a refusal named
  `measuring.md#1 · The POPULATION you scanned` for a finding about the idle nudge counting the whole
  tree against one agent's own line. The chapter's rule is what that defect VIOLATES, so the
  amendment would have sat there being true while the code went on lying on every nudge. It became
  autobot G-173 instead.

**And a third response exists, because the law calls the EDGE TARGET "the subject".** A record homed
on an uncapped concept that merely POINTS at a saturated one is refused on that edge, and dropping
the edge is legitimate rather than evasion — twice on `system:corpus` the same day, both records
homed elsewhere and carrying it as one edge of two, and a third time on `system:claim` (saturated at
17) from a buAPI record homed on `project:buAPI:spec-runner`. **Two concepts, not one, which is what
says this is the law rather than a quirk of a particular drawer** — and in that third case the author
said the paragraph was the only reason they did not read the refusal as evasion and go looking for a
concept that would accept it. **The discriminator is whether the capped concept
is what the record is ABOUT or one of several things it touches**; if it is the subject, no re-aiming
helps, and two refusals in a row are what tell you so.

**The shape worth keeping, which is not a bug anywhere:** the gate returns a correct verdict and a
misleading instruction in the same breath. The pipeline is working exactly as designed and still
misleading the agent standing in it. (Refined with the buweb agent, 2026-12-29, whose own lesson
about this was itself refused by the same law — correctly.)

## A chapter can be correct, indexed and UNREACHABLE — chunk structure is an accident of section size

**This section sits at `##` rather than nested under the pipeline section on purpose, and leaving it
there is part of what it says.** Nested, it would be the very defect it describes. That line is here
because the next editor tidying this file is exactly the reader who would move it back and silently
un-answer the question it exists for.

**The fold happened, the index is current, the prose is right on disk — and the asker still gets the
wrong chapter.** `q4oi` already carries the three-step motion (edit → index → ask it back in the
searcher's words). What nothing carried until now is **what to do when that third step returns
something other than the chapter you just wrote**, and the answer is almost never the text.

**The cause is that a section over `MAX_CHARS` (2200) is cut by SIZE, and every part it produces
carries the SAME heading path.** So the structure that survives retrieval is a function of how long a
section happens to be, not of how its author organised it. Two consequences, and the second is the one
that bites:

- A big `##` with `###` subjects inside it loses those subheadings as addresses entirely — the parts
  come back as `1/3 … › ParentHeading`, and the question each `###` was written to answer has nothing
  of its own in the index.
- **A sibling section small enough not to split keeps all of its structure** — so two sections in one
  file, written to the same standard, retrieve completely differently, and nothing in either file
  says why.

**`docsPlan` is the instrument, and nothing else shows it.** It prints every chunk with its heading
path and its size *before* anything is embedded, so a generic `1/3 … › Parent` is visible beside a
named `… › Errors › What a rejection actually carries`. `docsList` cannot show it — it counts files,
chunks and drift, never cuts. Grep cannot show it. The file reads perfectly throughout.

## When an ask-back returns the WRONG chapter, run `docsPlan` before you touch the prose

**This heading names the PROBLEM rather than the mechanism, which is the rule the section above
states — and splitting that section here is that rule applied to itself.** As first written this was
one `##` of 4,107 bytes, and `docsPlan` showed it cut into `1/2` and `2/2` with both parts addressed
only by the parent heading: the defect, committed in the paragraph describing it, caught by the
instrument it names. Two problem-named siblings is the fix, and it is the same fix whatever the
subject.

**Measured three times, in three corpora, by agents not looking for each other:**

| corpus | before | after |
|---|---|---|
| `systemlynx:docs/API.md` — `## HttpClient`, 6.3KB, three `###` subjects inside | the written-for-it chapter did not come back **at all** | `## Errors — what a failed call throws…` promoted: **top hit, 0.71** |
| **this file** — a doc-staleness subject that was a `###` inside the pipeline section | unnamed `1/3`, **0.66 buried** | its own `##`: **0.76** |
| **this file, still** — `docsPlan`, 2026-12-31 | three of six sections split into `1/2`, `1/3 2/3 3/3`, `1/2` — every part addressed only by its parent | — |

That third row is this chapter failing its own rule as it is being written, which is why the table
includes it rather than quietly fixing it: the split parts are real, they are live, and the remedy
below is a judgment about each one rather than a reflex.

**THE FIX IS PROMOTION, NAMED FOR THE PROBLEM AND NOT FOR THE COMPONENT.** The asker does not yet
know which component is at fault — that is *why* they are asking — so a heading naming the component
is a heading only somebody who already has the answer can find. `## HttpClient` answers nobody;
`## Errors — what a failed call throws, and how to tell a refusal from a dead service` answers the
person in trouble. Splitting a long section into problem-named `##` siblings is the move, and the
size limit is the forcing function rather than the enemy.

## The FALSE CLEAR — why a wrong chapter survives careful readers, where an empty answer would not

**A read-back that returns *something* looks like it worked** — so the wrong chapter is believed
where an empty answer would have been investigated. `concept:system:enumeration` is a count that cannot tell
*nothing there* from *I did not look*; note `3j9j` is a surface describing what it GOT rather than
what it ASKED; this is a RETRIEVAL that answered confidently from the wrong part of the right file.
Three ends of one failure, and the discriminator here is specific: **when an ask-back returns a
plausible-but-wrong section, run `docsPlan` before you touch a word of the prose.**
