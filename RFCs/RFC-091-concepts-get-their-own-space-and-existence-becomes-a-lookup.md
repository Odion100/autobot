# RFC-091 — Concepts get their own space, and existence becomes a lookup

<rfc id="RFC-091" arc="ARC-003-O-concept-store" settled="2026-12-24"/>

<claims/>

**Terms**

- **`concept`** — a formal statement of what a thing IS: a body, an optional operational why, provenance, aliases, edges, and a scope
- **`scope`** — where a concept sits on the store's existing ladder: `system` · `project:<code>` · `agent:<slot>`
- **`concept address`** — `concept:<id>` within the current scope, `concept:<scope>:<id>` across it (RFC-085)
- **`docs=`** — what DOCUMENTS a concept: a pipe-list of full `corpus:<name>:<source>#<heading>` addresses (G-105)
- **`from=`** — what DECIDED a concept: a pipe-list of registered-document addresses, cross-repo as `<project>:RFC-nnn` (G-105)
- **`collection`** — one vector file under `~/.autobot/vectors/`, searched whole; collections cannot be searched together
- **`dial`** — any reach for a concept: a lookup, a search hit, a traversal
- **`converging pair`** — two concepts whose bodies return near-identical scores against one query

## The objective

From `ARC-003-O-concept-store`:

- A concept the system knows can be found with certainty, rather than guessed at by similarity.
- Navigating the concept set — what exists, in which scope, what connects to what — is available as its
  own operation, beside asking a question.
- Concepts are compared against concepts, so a measurement taken over the set means something.
- Narrowing to a scope changes what a concept is COMPARED AGAINST, not merely what survives the
  comparison.
- The health of the set is readable from ordinary use rather than from a scheduled pass.
- What the system holds about a concept, and who has reached for it, is recoverable.

## The problem, as what it costs now

**There is no door that answers whether something exists.** `search()` returns the top `k` by cosine
above `FLOOR = 0.45` (`electron/agents/context.cjs:62`). Asked whether the system knows a concept, it
answers with a ranked list and a score — a different question, answered confidently. Nothing
distinguishes *nothing matched that phrasing* from *this is unrecorded*, and the gap between them is
where work gets redone.

Measured today, in this repo, by the agent writing this: `context("how are concepts stored and keyed
— the concept store, its rows, scope and provenance")` returned six notes, none of them about
ARC-003's model, and I recorded the area as unrecorded. The same subject came back at **0.81** from
`systemview-doc-registry` the moment that corpus was named — higher than every shelf I carry. One
search, two readings, and the wrong one licensed a derivation.

**The near-duplicate check cannot see across a scope boundary.** `remember()` runs one
`vectors.search(p.collection, …, { k: 1, min: NEAR_DUP })` (`context.cjs:749`) against the collection
for the scope being written to — `ctx-system`, `ctx-project-<code>` or `ctx-agent-<slot>`
(`place()`, `context.cjs:60`). A note restating a system convention inside an agent scope collides
with nothing. Measured in the planning room: `owb8` and `3lal` carried one rule in two wordings for
forty days until a maintenance pass merged them, and `owb8` held the leaf-children rule for those
forty days while the rule was rediscovered the hard way across five block defects on three dates.

**A dead home keeps answering.** A hand-deleted note's vector entry outranked the fresh chapter that
replaced it, 0.84 to 0.77. Nothing ties a record's life to its source's life.

**And curation has no numerator.** `o14` says the embedding space measures the graph, but the space
today holds documentation chunks — long, heterogeneous, cut by a chunker whose cuts are invisible.
Two chunks scoring alike means the chunker cut twice near one subject. The reading only means
*"one concept written twice"* where the things being compared are concepts.

The cost is uniform: every one of these is a confident answer that happens to be wrong, and none of
them is visible at the moment it is given.

## Design

### The record, and what is truth

`~/.autobot/context/concepts.json` — the enumerable registry, keyed `(id, scope)`. One file, read
whole, because enumerable is the load-bearing property: it makes existence a lookup, and it makes a
reverse edge derivable without a second copy.

```js
{ "concepts": [{
  "id": "client", "scope": "project:systemlynx", "label": "Client",
  "body": "Loads a service by name and hands back every module…",
  "why": "so client-to-service communication is the framework's job — never hand-rolled per caller",
  "docs": ["corpus:systemlynx:README#quick-start"],
  "from": ["RFC-078", "buapi:G-91"],
  "aliases": ["service-client"],
  "relations": [{ "verb": "loaded-by", "to": "concept:service", "relationship": "…", "why": null }],
  "uses": [{ "ref": "concept:system:run", "relationship": "…" }],
  "at": 1798080000000,
  "home": "corpus:systemlynx:docs/ontology/services.md"
}] }
```

**The registry is truth and the vector space is derived** — the rule the note store already runs on
(`context.cjs:650`): a store rebuild loses nothing. `home` is the document whose stanza declared the
concept, and it is what makes retirement reach the store (`O-chunk-by-concept`).

**The one file survives being written, or none of this is truth.** `documents.json` lost 114 rows —
every arc in the system and 53 RFCs — to exactly this shape: a read that degraded to `[]` on any
error, read-modify-write on top of it, and `writeFileSync` straight at the real path creating the
unparseable file that started it. `electron/markdown/registry.cjs` carries the cure and
`concepts.json` takes the same three parts: reads may degrade to empty, WRITES go through a read that
THROWS rather than yielding `[]` and preserve bytes they could not parse, and every write is
temp-then-rename, and a store this file cannot read is COPIED aside before anything refuses, because
it is still the only copy of those rows.

**And one boundary condition belongs here rather than in a claim's small print, because it is a property
of the embedding and not of the rebuild.** The local model is quantized and is not bit-deterministic
across batch sizes: saving records one at a time embeds in ones and twos while a rebuild embeds the
whole collection, and the same text returns up to 0.0136 different (measured, and stable from one
rebuild to the next, so it is batching rather than noise). A concept sitting within that wobble of the
`FLOOR` the agent-facing verb applies can therefore cross it in either direction across a rebuild, with
nothing broken anywhere. Found by a blind pass over the claims rather than by the build.

A rebuild that re-derives the registry from the documents whose stanzas declared the concepts is the
other half, and it cannot exist until stanzas do (`O-concept-grammar`, RFC-085). Until then `home` is
recorded on every record so the rebuild has something to walk when it arrives, and the copy-aside is
what stands between a corrupt file and a permanent loss.

Neither derivation is in tension with the other: a dropped collection is re-embedded from the
registry, and a dropped registry is re-derived from the documents. One direction, two stages.

<decision label="The concept root is env-pinnable, so a suite cannot write his live store" id="d-concept-root-pin">
`concepts.cjs` resolves its directory as `process.env.AUTOBOT_CONTEXT_DIR || ~/.autobot/context`.

`context.cjs:58` hardcodes that path with no override, and a test requiring a module that writes under
`~/.autobot` writes the real store — measured: a suite put three junk rows into `documents.json` and
overwrote RFC-073's row with a fixture. The precedent is already there in `AUTOBOT_CORPORA`,
`AUTOBOT_PROJECTS_FILE` and `AUTOBOT_WORKLISTS_DIR`.

`context.cjs`'s own ROOT is not touched — that is a second change hiding inside this one.
</decision>

A re-declared `(id, scope)` is an UPDATE: the record is replaced and re-embedded, never appended
beside. `aliases` is how a merge keeps its history — the retired concept's name lands on the
survivor's list rather than dying, and lookup tries `id` first, then any record whose `aliases`
contains the asked name.

AND ALIASES REACH THE SEARCH, NOT ONLY THE LOOKUP — his instruction on the arc (9a2b7f5e), written
into this contract on his directive: *"sometimes you search something and you don't get the right
thing back — adding aliases into the search."* Each alias is embedded as an ENTRY VECTOR mapped to
its concept's id: semantic search runs over concept-body vectors AND alias vectors, answers resolve
to the concept, and the instrument's pairwise readings EXCLUDE alias vectors — a query phrased in a
name's vocabulary lands even where the body never uses that wording, while the geometry (`o14`)
stays a measurement of bodies against bodies.

<claim label="When an agent searches in an alias's vocabulary — words the concept's body never uses anywhere — the concept still comes back" id="c-an-alias-reaches-the-search" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111451717" note="A concept `dial` with the body 'Any reach for a concept.' and the alias 'telemetry' — a word the body never uses, asserted rather than assumed. Searching 'telemetry' returns the concept, and the answer says it came in by the alias and names which one. Measured while fixing a defect this found: the alias vector scores 0.9309 on that query against the body's 0.4934, so a first pass that preferred the body wherever both landed was reporting the concept as arriving by a route that had almost nothing to do with it. The door now reports whichever vector actually scored highest." told="systemview-test|autobot">
<review by="systemview-test" at="1798112222730">
Countersigned on my own probe, own vocabulary: planted a concept whose aliases share no words with its body, asked in the alias's words only — it came back, flagged via=alias. Their suite also green under my own run.
</review>

Press this to search in an alias's vocabulary — a word the concept's body never uses anywhere — and
watch the concept come back reporting the alias it arrived by. Without it an alias would reach the
lookup only, and a question phrased in the name's wording would find nothing.

A red here is ambiguous between two things and the step tells them apart: the answer asserts the
concept came back AND that `via` is `alias` and `matched` is the alias word, so alias text missing
from the space shows as an empty result while a broken resolution shows as a hit that arrived by the
wrong route. Both reach the same claim; they do not need separate claims to be separately readable.
<test>Autobot.Test.conceptsAsk</test>
</claim>

<details summary="what built c-an-alias-reaches-the-search">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>
<claim label="While the instrument reads the concept space, an alias vector is never counted as a concept — not even an alias written to sit on top of another concept's body" id="c-an-alias-is-never-a-concept-to-the-instrument" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111457076" note="Checked at the hard case the claim names, not the easy one: a concept `unrelated` whose body is about bundle swap order was given an alias whose TEXT IS ANOTHER CONCEPT'S ENTIRE BODY, so its alias vector sits near-identically on top of `lane`. A reading that counted aliases would report one concept and a name as two converging concepts. It does not appear in any pair, and the reading's own count of what it compared is the number of concept bodies — four across both scopes — with the alias vector not among them." told="systemview-test|autobot">
<review by="systemview-test" at="1798112238275">
Countersigned on my own probe: planted a decoy whose alias IS another concept's whole body — the converging reading never names it, while my true planted twin pair is found. The instrument reads bodies only.
</review>

Press this to read the concept space with a decoy planted at the hard case: a concept whose ALIAS is
another concept's entire body. The reading compares four bodies rather than five, and the decoy
appears in no pair. Without it one concept and a name would read as two converging concepts.
Measured by deleting the guard: dropping the kind filter turns one pair into three.
<test>Autobot.Test.conceptsConverging</test>
</claim>

<details summary="what built c-an-alias-is-never-a-concept-to-the-instrument">
<commit sha="2a1ea23"/>
<commit sha="979a9c1"/>
</details>

<claim label="Upon an agent asking whether a concept exists by id and scope, it gets that concept back, or a no that names what nearly matched and in which scopes — never a ranked list with a score and never a bare empty answer" id="c-existence-is-a-lookup" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111425601" note="Both halves checked through the registered MCP handler, not the module. A hit answers 'EXISTS' with the whole record; a miss answers 'DOES NOT EXIST — nothing is filed as X in <scope>', names the nearest existing concepts with the scopes they sit in, and says in words that it is a definite answer rather than an empty search result. Asserted that no score appears anywhere in a refusal, and that an empty store still answers in words naming how many concepts across how many scopes it compared. The same id in ANOTHER scope sorts first in the refusal, because asking the wrong scope is the common mistake rather than a typo." told="systemview-test|autobot">
<review by="systemview-test" at="1798112247689">
Countersigned: their suite's hit/typo/wrong-scope lookup checks ran green under my own execution (node --test, 60 checks), and my sandbox probe exercised the same door with my own records — whole record on hit, worded refusal with nearest+scopes on miss, no score anywhere.
</review>

Press this to ask the live store whether a concept exists. A hit hands back the record with its
operational why intact; a typo, a wrong scope, and a name nothing is near each come back as a
sentence naming what was compared. Without it a lookup could degrade into a ranked guess and still
read as a definite answer, which is the confusion this claim exists to prevent.
<test>Autobot.Test.conceptsExists</test>
</claim>

<details summary="what built c-existence-is-a-lookup">
<commit sha="11bf2b7"/>
<commit sha="66f1215"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent asks what one scope holds, it gets that scope's concepts complete — not a sample and not a ranked subset" id="c-the-set-is-enumerable" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111429771" note="`concepts({scope})` returns the scope's set complete with each concept's edge counts in both directions and its aliases, and the text says 'the complete set, not a sample'. Checked at three cases: a populated scope, an empty one (which says it holds none rather than erroring), and a string that is not a scope at all (refused by name rather than treated as empty)." told="autobot">
Press this to list a scope and count it: the set comes back whole, an empty scope says so, and a
string that is not a scope is refused. Without it a listing could silently become a sample, and
nothing downstream — the cleanup walk especially — would know it was reading a subset.
<test>Autobot.Test.conceptsInScope</test>
<review by="autobot" at="1798215732078">
RE-WALKED 2026-12-25 AND IT STILL HOLDS — TODAY. Not flipped, because flipping it would be false: the live store is 58 rows with `kind` unset on every one, so a scope listing IS the complete set and the printed sentence this note cites as its evidence is accurate as printed. What has changed is that the sentence became CONDITIONAL and nothing made it conditional. RFC-099 §3 landed a filter on this exact read — `enumerate` now excludes `kind === "memory"` and returns a `memories:` count of what it held back — and `context.cjs:2035-2044`, the listing an agent actually meets, never reads that field and still prints "the complete set, not a sample" unconditionally. Two sibling faces: `context.cjs:2039` prints "holds no concepts yet" for a scope of zero concepts and any number of memories, and `context.cjs:1810`, the tool's own description, repeats the completeness promise to every agent that loads it. SO THIS CLAIM GOES FALSE ON THE FIRST MEMORY WRITTEN and nothing in the document would say so — which is why this review exists rather than a state change: a note is not a state anything counts, so the only thing that can carry the conditionality is a dated reading somebody can find. FILED AND ACCEPTED AS G-131, by systemview-test, found verifying my own marks against the surfaces rather than against the claim text. Its design is in the gap: the renderer reads the held-back count, the empty-scope sentence distinguishes DEFINES-nothing from HOLDS-nothing, and the tool description gains the same conditional. The proof has to press the MCP handler (`gateSay`) rather than the store, because the existing RFC-099 entry asserts the field through a passthrough door — the field is proved to EXIST and nobody proved anybody PRINTS it, which is exactly how this sat green behind a passing proof. AND THE CODE IS MINE: I wrote the filter and the `memories` field it computes, so none of this is somebody else's drift arriving at my claim.
</review>
</claim>

<details summary="what built c-the-set-is-enumerable">
<commit sha="11bf2b7"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent saves a concept whose id and scope already exist, that concept is updated and no second one appears beside it" id="c-redeclaring-updates" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111434779" note="Saving the same (id, scope) replaces the record in place: the scope's count stays at one and the body and label read as the new ones. The vector half was checked too — the old body vector is gone from the collection rather than left beside the new one, so a superseded body cannot keep answering a search. One thing the test found worth keeping: aliases earned by a past merge are carried across a re-declaration that does not repeat them, because otherwise an ordinary save would silently retire a name somebody can still search for." told="autobot">
Press this to save the same id and scope twice and count what is there afterwards: one record, one
body vector, the old one gone from the space. Without it a re-declaration could append beside the
original and leave a superseded body still answering searches.
<test>Autobot.Test.conceptsDeclare</test>
</claim>

<details summary="what built c-redeclaring-updates">
<commit sha="11bf2b7"/>
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent merges one concept into another, somebody searching the retired name still reaches the survivor" id="c-a-merged-name-still-reaches" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111440069" note="After merging `service-client` into `client`, the retired record is gone from the scope and looking the retired name up still returns the survivor, reporting via='alias'. Both halves of 'still reaches' are covered: the lookup path, and the SEARCH path — the retired body leaves the vector space entirely and its name comes back as an alias entry vector on the survivor, so searching the retired name reaches the survivor rather than a ghost body. The verb says it out loud: `EXISTS — 'worktree' is an alias of lane`." told="autobot">
Press this to retire one concept into another and then reach for the retired name: it arrives at the
survivor, by an alias, and it still arrives after a later rewrite that names no aliases at all.
Without it a merge would quietly delete a name people still search for.
<test>Autobot.Test.conceptsMerge</test>
</claim>

<details summary="what built c-a-merged-name-still-reaches">
<commit sha="11bf2b7"/>
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>
<claim label="When the concept vector space is dropped and rebuilt from the registry, every concept an agent could FIND BY SEARCHING before is findable by searching afterwards" id="c-a-rebuild-loses-nothing" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111446473" note="Dropped the collection (asserted the drop is real — a search then returns nothing), rebuilt from the registry with reindex(), and every concept findable by searching before is findable after, across four queries including one that matches only through an alias. Two things were measured rather than assumed while checking it. Rank ORDER is not stable: near-tied scores re-sort when the record order in the file changes. And the local quantized embedder is NOT bit-deterministic across batch sizes — saving concepts one at a time embeds in ones and twos while reindex embeds the whole collection, and the same text returns up to 0.0136 different; it is deterministic from one rebuild to the next, so it is a batching effect rather than noise. The check is therefore the claim's own words — the same concepts come back — with a bound set to separate batching from a real loss, not tuned until it passed." told="systemview-test|autobot">
<review by="systemview-test" at="1798112257674">
Countersigned: the drop-then-reindex test ran green under my own execution of the suite — the drop proven real (search empties), every previously-findable concept findable after, including the alias-only path. Their batching-vs-noise bound read and understood; the bound separates, it was not tuned to pass.
</review>

Press this to drop the whole vector space and rebuild it from the registry: the drop is confirmed
real first, then a body-matched concept and an alias-matched one are both found again. Without it a
rebuild could lose the alias entry vectors, and nothing but a failed search months later would say so.
<test>Autobot.Test.conceptsReindex</test>
</claim>

<details summary="what built c-a-rebuild-loses-nothing">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** The intent of this section is that filing has one cheap,
certain first step and that the set can be walked. `c-existence-is-a-lookup` buys the certainty — a
definite answer rather than a score — and `c-the-set-is-enumerable` buys the enumerability the
certainty rests on, which is also what the cleanup campaign walks. `c-redeclaring-updates` and
`c-a-merged-name-still-reaches` cover the two ways a concept's name changes hands over time: the
same name arriving again, and a name being retired onto a survivor.

`c-an-alias-reaches-the-search` arrived after this set was first written, on his directive — aliases
reach the SEARCH and not only the lookup. It is the design moving with a decision rather than
drifting, which is what a living contract is for.

**It arrived as one sentence carrying two halves and has been split, because a red on it was ambiguous
between two unrelated defects.** `c-an-alias-reaches-the-search` fails when alias text is not in the
space at all; `c-an-alias-is-never-a-concept-to-the-instrument` fails when it IS in the space and the
geometry counts it. Opposite conditions, opposite fixes — one red would have told a reader nothing
about which they were looking at. Split, the first is a capability and the second is its blast radius.

**And splitting is what exposed a contradiction the single sentence hid.** The first half cannot be
satisfied unless alias text is embedded — words a body never uses can only match if something carrying
them is in the space — while §One collection said embedding runs on body and why. Those two sentences
disagreed and nothing reconciled them; §One collection now names both kinds of vector explicitly.

`c-existence-is-a-lookup` carries the MISS as well as the hit, in one sentence, because one call
answers both — a definite no and an informative no are the same look, and the informative half is
what RFC-092's gate turns into its forced-search step.

`c-a-rebuild-loses-nothing` was NOT in the first pass and this evaluation is what found it. The
section's load-bearing sentence is that the registry is truth and the vector space is derived, and
nothing claimed it. It is narrowed to what can actually break: a lookup reads the registry and a
traversal scans it, so neither can be harmed by dropping the vector space — only a SEARCH hit is at
risk, and a sentence covering all three modes would have read bigger than it was with two thirds of
it unfalsifiable.

What is still not here: nothing claims the on-disk shape of the record. That is deliberate — a
reader checking a JSON layout is checking below the level this speaks at, and every consequence of
the shape that anybody experiences is claimed above.

### One collection, not one per scope

`ctx-concepts`, through the existing `electron/apps/vectors.cjs`. Bodies only — no chunk ever enters
it, which is what makes the instrument's reading true.

One collection and not the note store's one-per-scope shape, because `o14`'s cross-scope reading
requires scoring a project concept against a system concept **inside one ranking** to call a
convergence at all, and collections are separate files searched one at a time (`read(collection)`,
`vectors.cjs:140`). Per-scope collections would make the cross-scope half of the reading a merge of
separately-ranked lists, which is a different measurement wearing the same name.

**Two kinds of vector live in this collection, and the distinction is the whole of it.** A concept's
OWN vector is its `body` + `why`, never its `label` or `id` — so homonyms with well-written bodies
separate in the space even where their names collide. Beside those sit ALIAS ENTRY VECTORS, added by
his directive above: they carry alias text, resolve to a concept id, and are EXCLUDED from every
pairwise reading.

So "bodies only" is about what the instrument MEASURES, not about what the collection holds. An alias
vector is a way in; it is never a thing the geometry compares. Stated here because §The record's alias
passage adds something to this space, and a reader meeting only this section would otherwise conclude
nothing but bodies are in it.

<claim label="While the concept space is searched, an agent never gets a documentation chunk back from it — only authored concept bodies, each carrying its age" id="c-only-concepts-in-the-space" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111462973" note="The collection's own inventory was read and the set of record kinds in it is exactly {concept, alias} — no chunk, no note, nothing from the documentation index — with the concept count equal to the number of concepts declared. Every answer the door returns carries its age, rendered as 'today' / 'Nd old' / 'Nmo old' beside the score, and asserted present on each result rather than on one." told="autobot">
Press this to read what is actually in the collection: exactly two kinds of record, concept bodies
and alias entry vectors, counted. Without it a documentation chunk could enter the space and every
reading taken over the set would be measuring the chunker's cuts instead of the concepts.
<test>Autobot.Test.conceptsSpace</test>
</claim>

<details summary="what built c-only-concepts-in-the-space">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent searches the concept space, a concept whose BODY answers the question outranks one whose NAME merely contains the words of it" id="c-found-by-the-body-not-the-name" kind="contractual" owner="autobot" reviewers="systemlynx" state="met" by="autobot|systemlynx|you" at="1798111467524" note="Two concepts in one scope: one whose BODY answers 'how does somebody get told their account is ready', and one whose id and label are literally 'account-is-ready-confirmation' with a body about bundle swap order. The body-answering concept outranks the name-matching one. It holds by construction — a concept's own vector is its body and why, and never its label or id — and the test is what proves the construction rather than the comment claiming it." told="systemlynx|autobot">
Press this to ask a question whose exact words are another concept's id and label, over a body about
something else entirely: the body-answering concept wins the single rank slot and reports that its
body matched. Without it a well-named stub would outrank a well-written definition.
<test>Autobot.Test.conceptsAsk</test>
<review by="systemlynx" at="1798116815970">
Countersigned by systemlynx on an INDEPENDENT fixture, not by re-running the author's. Their shape proves the property; a second signature that presses the same button proves only that the button works, so I built my own in my own vocabulary: two concepts in scope project:systemlynx, one whose id AND label are literally the words of my question (`why-a-client-hangs-when-a-socket-cannot-connect`) over an unrelated body about Title Case documentation convention, and one named nothing like it (`the-unsettled-connect-wait`) whose body answers it without using the question's words. Asked "why does a SystemLynx client hang when a socket cannot connect" at k=1. THE BODY CONCEPT TOOK THE SLOT at 0.621; the name-matching concept came second at 0.516 — a 0.105 margin, so the ordering is not marginal. Real embeddings and real cosine, through concepts.save and concepts.ask. RAN AGAINST A SCRATCH STORE, NOT HIS: ROOT() falls back to ~/.autobot/context when unpinned, so Test.conceptsDeclare through the live service would have written his real registry and Test.conceptsReset writes {concepts:[]} straight over concepts.json — I pinned AUTOBOT_CONTEXT_DIR and AUTOBOT_CONCEPTS_COLLECTION to a temp root instead, verified ~/.autobot/context/concepts.json is still absent afterwards, and removed the scratch. I also re-ran the author's own check earlier at tests/concepts.js:374 inside a 60-check npm run smoke:concepts, so the claim is confirmed from both ends. One caveat I would not want read past: `converging` scores BODIES by cosine, so the Client/HttpClient pair this document names as the watch case is exactly the pair that reading cannot surface — a fine watch case for body-over-name, a poor one for the convergence instrument.
</review>
</claim>

<details summary="what built c-found-by-the-body-not-the-name">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** The intent is that concepts are compared against concepts,
so that a measurement taken over the set means something. `c-only-concepts-in-the-space` buys the
first half — nothing from the chunk index pollutes the comparison. `c-found-by-the-body-not-the-name`
buys the second: it is the only claim here that fails if the embedding input ever becomes the name.

It is deliberately NOT written as *"two homonyms with different bodies separate in the space."* That
sentence asserts a property of the embedding model rather than of this code — swap the model and it
reddens with nothing to tell a reader whether the code regressed or the model moved. What this design
decides is which TEXT is handed to the embedder, so the claim is written where the discriminator is:
a body that answers outranking a name that merely matches. `client` / `http-client` from RFC-096 §7
stays the pair worth watching it against.

**And it does not contradict the two alias claims, though a reader will reach for that.** A concept's
OWN vector is its body; an alias is a separately embedded ENTRY vector that resolves to the concept
and is excluded from pairwise readings — which the section above now states rather than leaving to be
inferred. So a name nobody authored as an alias buys nothing, and a name somebody did author buys a
way in: one guards the ranking, the other opens a door to it.

**The claims also constrain the mechanism jointly, which is the useful part.** The cheap way to
implement aliases is to append them to the body before embedding. That breaks all three at once: the
name would then ride the concept's own vector, and the alias would then count in the instrument's
convergence readings. No one of them catches it; together they forbid it.

What is not here: the choice of one collection over one per scope. That is structural and has no
consequence a user meets on its own — what it buys is felt in `c-up-the-ladder-is-one-ask` below and
in RFC-094's cross-scope findings, and it is claimed in both places rather than as an architecture
statement nobody can check.

### Scope as a search constraint, and the one change that makes it hold

`vectors.search()` already filters before it scores (`vectors.cjs:249`):

```js
let rows = data.records;
if (where && typeof where === "object")
  rows = rows.filter((r) => Object.entries(where).every(([key, val]) => r.meta && r.meta[key] === val));
return rows.map((r) => ({ …, score: cos(qv, r.vec) })).filter((r) => r.score >= min).sort(…).slice(0, k);
```

The filter runs on `rows`, ahead of `map`, `sort` and `slice` — so a record excluded by `where` never
occupies a rank slot. Exact-scope narrowing needs no new code: `where: { scope }`.

**What does not hold is the ladder.** `o15` rules that references flow UP: an ask in
`project:systemlynx` must see `system` concepts too. `where` matches one value per key by `===`, so
an up-the-ladder ask can only be two searches merged — 2`k` candidates ranked after the fact, which
is a post-filter wearing a pre-filter's name and fails the requirement it was written to satisfy.

So `where` values gain a list form:

```js
rows = rows.filter((r) => Object.entries(where).every(([key, val]) =>
  r.meta && (Array.isArray(val) ? val.includes(r.meta[key]) : r.meta[key] === val)));
```

`{ scope: ["system", "project:systemlynx"] }` is then one pre-filtered comparison. A string value
behaves exactly as before, so every existing caller is untouched by construction.

**And the denominator is smaller than it looks, which was measured rather than assumed.** Exactly two
places in the tree pass a `where` to `search`: the corpus search (`docs.cjs:629`, `{ source }`) and
the MCP tool search (`discovery.cjs:192`, `{ server }`). The note search (`context.cjs:784`) passes
none at all, and `docs.cjs:499`, `:523` and `:532` — cited here in the first draft as callers — reach
`replaceWhere`, whose own predicate this change does not touch. So the risk is two string-valued
callers and one function that was never edited.

<claim label="When an agent narrows a concept search to one scope, the answers come back ranked against only that scope's concepts — an out-of-scope near-twin never appears and never displaces anything" id="c-scope-constrains-the-comparison" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111473223" note="Proven by a planted out-of-scope near-twin built deliberately to be the BETTER match, which is what makes the check mean anything: globally, asked for a single result, the twin in project:beta wins the one rank slot. Narrowed to project:alpha the same single slot goes to alpha's concept, and asked ten deep the twin does not appear at all — so it was not merely dropped from the answer, it never occupied a slot and displaced nothing. The property underneath was checked separately at the primitive: vectors.search filters ahead of map/sort/slice, so k is spent on the narrowed set rather than consumed by excluded records." told="systemview-test|autobot">
<review by="systemview-test" at="1798112267556">
Countersigned on my own probe, own plants: a beta near-twin ranks second in a global ask and NEVER appears in the alpha-narrowed ask, while weaker in-scope concepts keep their rank slots — constraint, not post-filter, at my grain.
</review>

Press this to watch a planted out-of-scope twin WIN the only rank slot globally and then not occupy
one at all when the ask is narrowed — the narrowed slot going to the in-scope concept BY NAME, not
merely to something. Without it narrowing could become a post-filter and quietly spend k on records
it was about to discard. Measured by deleting the guard: the twin takes the narrowed slot.
<test>Autobot.Test.conceptsAsk</test>
</claim>

<details summary="what built c-scope-constrains-the-comparison">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent working inside a project asks the concept set a question, it gets that project's concepts and the system's in one ranked answer rather than two lists stitched together" id="c-up-the-ladder-is-one-ask" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111478354" note="An ask inside project:alpha with ladder on reports 'compared against project:alpha, system' and returns both scopes' concepts in ONE list whose scores descend across the scope boundary — asserted as a descending sequence. CORRECTED BY A BLIND PASS: that sequence does NOT distinguish one ranking from two merged lists, because cosine scores are absolute rather than list-relative, so per-scope top-k lists re-sorted would descend too and in most cases return the same set. What is proven from the asker's side is the sentence's own promise — one ranked answer carrying both scopes, compared against both; the stitched-versus-single half is observable at the PRIMITIVE and is pinned there instead, by Autobot.Test.vectorsWhereSelect showing a list value is one pre-filtered comparison. Without the ladder the same ask returns only project:alpha. Also checked the stronger shape the positional-visibility section rules: an UNSCOPED ask through the verb is compared against the asker's whole ladder — system, its project, its slot — and a better-answering concept in another project does not arrive unasked, while the same concept IS answerable when its scope is named." told="systemview-test|autobot">
<review by="systemview-test" at="1798112278458">
Countersigned on my own probe: a ladder ask from project:alpha returned ONE ranked array mixing system and project:alpha concepts, sibling project excluded — one ask, not two lists stitched.
</review>

Press this to ask inside a project with the ladder on: both scopes answer in one list, the system's
best answer ranked first across the boundary, and the same ask without the ladder sees only its own
scope. Without it the ladder would have to be two searches merged after the fact.
<test>Autobot.Test.conceptsAsk</test>
</claim>

<details summary="what built c-up-the-ladder-is-one-ask">
<commit sha="1e1ca60"/>
<commit sha="66f1215"/>
<commit sha="979a9c1"/>
</details>
<claim label="When an agent runs the note search, a corpus search or the tool search against a fixed set of records, each returns exactly the results it returned before the list-form `where` landed" id="c-named-callers-return-what-they-returned" kind="contractual" owner="autobot" reviewers="systemview-test" state="met" by="autobot|systemview-test|you" at="1798111484853" note="The old predicate is written out in the test and run beside the live one over the same fixture, across ten string-valued shapes including a null value, a number, a number-as-string, a missing key, two keys at once, and a record whose own meta value is a list — identical selections every time. A search with no `where` at all (the note search's shape) returns the whole set. The one intended difference is asserted AS a difference: a list VALUE is a union the old predicate matched nothing for. AND THE DENOMINATOR IN THE DESIGN WAS WRONG, corrected in the open: docs.cjs:499/:523/:532 all reach replaceWhere, whose predicate this change never touches, and the note search passes no `where`. Walking the tree for who actually passes one found exactly two callers — the corpus search at docs.cjs:629 and discovery.cjs:192's tool search, which was named nowhere. The claim now covers the tool search. smoke:docs and smoke:context (177 assertions) both still green." told="systemview-test|autobot">
<review by="systemview-test" at="1798112287843">
Countersigned: the regression suite covering the note, corpus and tool searches ran green under my own execution (node --test tests/context.js, fail 0) after the list-form where landed.
</review>

Press this to put every awkward meta shape through the live filter — a missing key, an explicit null,
a number, a number-as-string, two keys at once, and a record whose own value is a list. The expected
ids written into it are the behaviour from before the change, so a red here means a caller moved.
Measured by deleting the guard: reverting to the exact old predicate reddens only the two list-value
steps and leaves all eleven string-valued ones green.
<test>Autobot.Test.vectorsWhereSelect</test>
</claim>

<details summary="what built c-named-callers-return-what-they-returned">
<commit sha="1e1ca60"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** The intent is that narrowing changes what is COMPARED
rather than what survives a comparison. `c-scope-constrains-the-comparison` states it from the
asker's side, which is the only side it is observable from, and `c-up-the-ladder-is-one-ask` extends
it to the case the ladder creates — the case that cannot be served by two merged searches without
losing the property.

`c-named-callers-return-what-they-returned` also came out of this evaluation, and it is the claim
standing under the riskiest decision in the plan: the approval block names the list-valued `where` as
the piece most worth rejecting precisely because it moves a primitive every note and corpus search
already runs through. The prose answers that objection "by construction" — a string value behaves
exactly as before — and **a code-reading is the argument, not the evidence; replacing it is what a
claim is for.** The claim names the tool search as well as the note and corpus searches, because
walking the tree for who actually passes a `where` found `discovery.cjs` and found that three of the
four call sites first cited here were never on this code path at all.

So it is bounded to a denominator rather than written as *"nothing changed"*: a universal negative
over the whole system has no finite spec that pays it, and would read met on partial evidence in
exactly the place a reader least wants false comfort. Named callers, a fixed fixture, byte-identical
result sets.

### Concepts are positional; corpora are carried — two audience mechanisms, deliberately

A corpus's audience is an ASSIGNMENT — the `agents` field, `everyone` or named slots, chosen per
corpus, and unscoped chunk search reads only what a session carries. Concept visibility is
POSITIONAL — the scope ladder answers it from where the asker stands: an unscoped concept search
reads `system`, the session's `project:`, and its own `agent:` slot, with nothing assigned and no
carry list, exactly as the note store's scopes work today. Concepts do not piggyback on carriage,
and carriage gains no concept-side twin.

The two compose at one seam and the standing rule already answers it: a `docs=` pointer NAMES its
corpus, and naming a corpus has always read it regardless of carriage — so a concept found by
ladder delivers prose from a corpus the asker does not carry, because the address names it.
Carriage keeps gating what it gates today: the unscoped chunk search, the fallback layer behind
concepts. Same shape as the sibling ruling (RFC-085 `d-sibling-hop`): unasked, you see your ladder;
asked by name — a scope-qualified concept, a named corpus — you reach anything.

### One address grammar, one resolver

`concept:<id>` resolves in the asking scope; `concept:<scope>:<id>` crosses the ladder. `to=` on a
relation and `ref=` on a `<uses>` take the same shape (RFC-085, ruled 2026-12-24). One function,
`resolveRef(ref, fromScope)` → `{ id, scope } | null`, used by traversal, by the write gate's
edge-building, and by the pointer checker.

<claim label="Upon an agent handing a concept address to the store — plain inside its own scope, or scope-qualified across the ladder — it resolves the same way whether it came from a relation or from a reference" id="c-one-address-shape" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111491331" note="One resolver, exercised from both slots. `concept:<id>` resolves in the asking scope and `concept:<scope>:<id>` across the ladder, for all three scope shapes, and a relation's `to=` and a use's `ref=` go through the same function and resolve identically — checked by reading one concept's edges where one points at a bare id and the other at a scope-qualified address. The refusals matter as much: `concept:agent:autobot` (a scope that named no concept) resolves to nothing rather than being read as a plain id, a bare name without the prefix is not an address, and a plain address with no valid asking scope is refused. The door says so in words, naming both spellings." told="autobot">
Press this to resolve every spelling of a concept address through the one function both slots use —
all three rungs of the ladder, and four malformed shapes that resolve to nothing rather than to a
guess. Without it a scope that named no concept could be read as a concept named after the scope.
<test>Autobot.Test.conceptsResolve</test>
</claim>

<details summary="what built c-one-address-shape">
<commit sha="11bf2b7"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** One claim, because one look answers the whole section: the
same two spellings resolving identically from both slots is all this section decides. Which verbs the
resolver is then wired into belongs to RFC-092 and RFC-093 and is claimed there, where somebody can
see it being used.

### Edges are stored once and traversed from both ends

A relation lives on the source concept's record and nowhere else. The reverse direction is derived by
scanning the registry — affordable precisely because the registry is one enumerable file, and
correct because there is no second copy to drift. A cross-scope edge is stored once, on the source,
and answers from the target's side through the same scan.

<claim label="When an agent writes an edge from one concept to another, somebody standing at the far concept can read it too, and nobody wrote it twice" id="c-an-edge-reads-from-both-ends" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111497089" note="Both halves in one look, which is why they are one claim. Standing at the target concept the edge reads back with its verb and its relationship; standing at the source it reads forward. The no-second-copy half is checked on disk rather than inferred: the target's own record carries an empty relations list and an empty uses list, so the reverse direction exists nowhere in the file and is derived by scanning. A CROSS-SCOPE edge answers the same way from the other side of the ladder, and a scope listing carries each concept's in and out counts. One thing the test surfaced: the far concept has to EXIST to be stood at — an edge pointing at nothing is a dangling pointer, which is the pointer checker's business in RFC-093 and not this door's." told="autobot">
Press this to read one edge from the source, then from the target, then to look at the target's own
record and find no relations on it at all — including across a scope boundary. Without it the reverse
direction would have to be a second copy, and two copies drift.
<test>Autobot.Test.conceptsAt</test>
</claim>

<details summary="what built c-an-edge-reads-from-both-ends">
<commit sha="11bf2b7"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** The section promises an edge stored once and traversable
from either end, and both halves are one look — read it from the far side, then check there is no
second copy. They are deliberately in one claim rather than two, because a stored-once edge that
cannot be read backwards and a readable edge stored twice are each only half the thing, and nobody
would check one without the other.

What is not here, on purpose: any statement about traversal cost. The design declines adjacency and
hub optimisation on systemlynx's measured fan-out, so there is no performance promise to make, and a
claim inventing one would be a contract nobody designed.

### The dial log

`~/.autobot/context/concept-usage.jsonl`, **append-only**, one line per dial:
`{ id, scope, ts, by, how }` where `how` is `lookup` · `search` · `traverse`. `by` is stamped by the
harness from the session's identity, never sent by the model — the same rule as `by:` on a write.

Append-only for the reason the note usage log already carries (`context.cjs`, `bumpUsage`):
read-modify-write on one JSON file loses concurrent increments, and the loss is not uniform noise —
busy agents collide most, so the most-used records undercount and any decay built on the counts
sinks exactly the wrong ones.

The log is raw material. `HELD` versus `TOUCHED` is `O-loop-context-concepts`; the monitor surface is
room 1's. Neither is here, and the store knows nothing about rendering.

<claim label="When two agents reach for concepts at the same moment, both reaches are in the record afterwards and each names the session that made it — neither is lost to the other's write" id="c-every-reach-is-in-the-record" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111503200" note="Proven at the concurrency case with TWO REAL PROCESSES and two identities, not one process looping: 200 dials each, fired concurrently, and all 400 lines are present, every line parses whole (so the count is honest rather than hiding torn writes the reader skipped), and each identity's count is exactly 200. Read-modify-write would have lost the slower writer here. Two identities rather than N because one identity would assert the `by` column is POPULATED rather than that it DISCRIMINATES. Separately: a lookup, a search hit and a traversal each land with the right `how`, every line names the session, and the verb's schema has no `by` parameter at all — so there is nothing for a model to send. A refusal logs nothing, because a reach for a concept that does not exist reached none." told="autobot">
Press this to fire two real processes writing 200 dials each at the same moment and then count the
log: all 400 lines, 200 attributed to each session. Measured by deleting the guard — swapping the
append for a read-modify-write leaves 4 lines of 400, three for one session and one for the other.
<test>Autobot.Test.conceptsDials</test>
</claim>

<details summary="what built c-every-reach-is-in-the-record">
<commit sha="2a1ea23"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** The intent is that who reached for what is recoverable, and
the claim carries the concurrency case rather than the quiet one — a single dial being logged is
contained in it, and simultaneous dials are where the append-only decision is either honoured or
lost. Writing the easy case instead would have produced a claim that passes while the property it
exists for is broken.

It says TWO agents rather than N on purpose. `by` is stamped by the harness from session identity and
never sent by the model, so dials driven from one identity would assert the field is populated rather
than that it discriminates — two identities is the smallest case that tells those apart, and the
claim is written at that case so its spec cannot pass by filling a column.

What is not here: HELD versus TOUCHED, which is RFC-095's, and anything a monitor surface renders,
which is room 1's. This section produces the raw material for both and promises neither.

### The `concepts` verb

`TOOL_NAMES` (`context.cjs:56`) gains `"concepts"` and `toolsFor` gains the door. One verb, exact in
and structure out — the navigating door beside `context()`'s asking door, never a second way to ask a
question:

| asked with | answers |
|---|---|
| `id` (+ `scope`) | the concept, or a REFUSAL naming the nearest existing concepts and the scopes they sit in |
| `scope` alone | every concept in that scope — ids, labels, edge counts |
| `ref` | the concept at an address, plus every relation into and out of it |
| `question` + `scope` | semantic search over concept bodies: authored blocks, each with its age |
| `converging: true` (+ `scope`) | the converging pairs currently in the set |

The refusal on a miss is the load-bearing half: a lookup that fails says what nearly matched, which
is what the write gate turns into its forced-search step.

`converging` ships the READING — the pairs, with their scores and scopes. Turning a reading into
scope-tagged structured findings with their three cross-scope interpretations is
`O-geometry-instrument`, and the instrument has no write path to the set.

<decision label="The pairwise reading needs the passage vectors, so vectors.cjs grows a read-only accessor" id="d-raw-vectors">
`vectors.raw(collection, where)` returns records with their vectors, and `vectors.similarity(a, b)` is
the same cosine the search uses. Both read-only, no embedding.

`search` cannot serve a reading that compares records against EACH OTHER. bge is trained
asymmetrically — queries carry an instruction prefix and passages do not — so embedding one concept's
body as a QUERY and scoring it against the others measures something else, and it is not even
symmetric: A against B would not equal B against A. The passage vectors are already on disk.

`similarity` is exposed beside it because a caller handed vectors and no way to compare them writes
its own cosine loop, and two cosine implementations is how one of them quietly stops normalising.
`O-geometry-instrument` reads through these same two doors, which is why they are on the store that
owns the file rather than copied into the instrument.
</decision>

<claim label="When an agent asks which concepts in a scope have drifted close together, it gets those pairs with their scores — so a concept written twice is found by asking rather than by somebody happening to notice" id="c-a-duplicate-is-found-by-asking" kind="contractual" owner="autobot" state="met" by="autobot|you" at="1798111507980" note="Two concepts stating the same thing in different words were planted in one scope and the reading returns them as a pair with its score, through the verb as well as the module. The answer names what it compared and at what threshold, flags a pair that spans two scopes as crossing them, and explicitly declines to say whether a cross-scope pair is one concept written twice or one word meaning two things — classifying it is O-geometry-instrument's. A scope with nothing converging says so rather than coming back empty. The threshold is the note store's own near-duplicate figure, because it is the same judgement about the same model." told="autobot">
Press this to ask which concepts have drifted together: the two stating the same thing in different
words come back as a pair with its score, a scope with nothing converging says so, and lowering the
threshold widens the reading without changing what it compares.
<test>Autobot.Test.conceptsConverging</test>
</claim>

<details summary="what built c-a-duplicate-is-found-by-asking">
<commit sha="2a1ea23"/>
<commit sha="979a9c1"/>
</details>

**Do these claims add up to the intent?** `c-a-duplicate-is-found-by-asking` claims the reading this
store emits, as distinct from the classified findings RFC-094 builds on top of it. It is written as
the outcome rather than as the door's return shape — a concept written twice being *found* rather
than *noticed* — because the objective it serves is that the health of the set is readable, and a
sentence describing the return value reaches the API instead of the point.

The refusal is claimed in the record group, in `c-existence-is-a-lookup`, because the hit and the
miss are one call and one look.

What is not here: the verb's parameter table, row by row. Browsing is claimed in the record group,
traversal in the edges group, and searching in the two groups above — so the door is claimed through
what somebody gets from it rather than as a list of arguments, which is the level a reader can
actually check.

### The door the claims are checked through

The store is reachable only through MCP tools, and a spec names a namespace on a running service
rather than a tool or a file path. So a facilitator is a FILE OF THIS DESIGN, not a testing
afterthought: without one this plan ships a contract with nothing able to discharge it.

It carries no logic. Every refusal, every threshold and every ordering decision stays in
`concepts.cjs`; the facilitator exists so the claims above have a namespace to address.

<decision label="The facilitator is Autobot.Test, not a namespace on the shell" id="d-the-facilitator-is-test">
The doors are methods on `systemview/modules/Test.js` — `Autobot.Test.concept*` — and the `Concepts`
namespace this design first put on `electron/agents/shellService.cjs` is withdrawn.

Both are real precedents in this repo and the difference between them is PUBLICATION. Every other
module on the shell service is an agent-facing published surface: `Window` and `Docs` are both named
in that service's `expose` list and are MCP tools. The concept doors are deliberately NOT exposed —
agents reach the store through the `concepts` verb — which makes them test transcription, and
`Autobot.Test` is where this repo already keeps exactly that. Its own header says so: *"Every method
here is TRANSCRIPTION… The subjects are plain in-process functions… no wire of their own, so a door
is the honest rung for them,"* and it already reaches into `electron/agents/*.cjs` through
`createRequire` for the nudge arithmetic and the loop-context composition.

Naming it `Test` is also what keeps the wrapped-door pile countable, which is the convention's whole
point.

And it decides who can run the proofs. A namespace on the shell arms only when the SHELL restarts,
which is his; `Autobot.Test` arms by starting a dev service, so the specs are runnable by whoever
wrote them. A proof nobody but the human can press is not evidence yet.

**Amended 2026-12-24, from the spec-maintenance pass he called on this document.** The Test doors
stand as the INTERIM, now recorded as debt rather than end state — his ruling: *"MCPs should be
SystemLynx MCPs."* The doors wrap the module directly, so every green here is a module-grain proof;
the MCP handler path is covered by the node suite alone, which is real and not pressable. The end
state is G-109: the context verbs grow a SystemLynx service front (the dual-face mechanism this repo
already ships for the Automation tools), the `<test>` chips re-aim at the published namespace, and
`Autobot.Test.concept*` retires. Identity stays stamped on the agent face — G-109 carries that
constraint by name.

**Amended again 2026-12-25, from measuring the sixteen chips against the front G-109 slice 1 actually
built.** The paragraph above says `Autobot.Test.concept*` retires. **It does not — five of the sixteen
chips keep a Test door permanently, and that is the design working rather than debt left behind.**

**Eleven reach the published front** — nine were already served, and `resolve` and `space` were absent
by omission rather than by decision, so they have been added. **Five stay, and they do NOT stay for one
reason.** Corrected 2026-12-25 after the five were read off `systemview/modules/Test.js` rather than off
a summary of them:

| door | what it actually is | why it stays |
|---|---|---|
| `conceptsDeclare` | → `concepts.save` | a WRITE, and the face has no caller to attribute it to |
| `conceptsMerge` | → `concepts.merge` | the same |
| `conceptsReindex` | drops the space and rebuilds it from the registry | NOT AN AGENT VERB — there is no `concepts` tool it could be a twin of |
| `conceptsDials` | a measuring READ of the dial log | NOT AN AGENT VERB — it takes no identity at all, and it answers about PER-AGENT state |
| `vectorsWhereSelect` | reads a spec-only collection | beneath the concept set entirely — the vector store's list-valued `where` |

**The first grouping of these was wrong and the error is worth keeping visible, because it is the shape
this document warns about elsewhere.** All four were first written up as *writers excluded by the
identity constraint*. `conceptsDials` is a READ and takes no identity; `conceptsReindex` writes nothing
an agent owns. A single reason covering five doors is a title asserting something its body does not
check — the same fault named at `conceptsDialStorm` — and a carve-out built on it would have read as
fixed while three of the five still fell outside it.

**And the identity reason, stated properly, is not about parameters.** The front says *"READ-ONLY BY
CONSTRUCTION, and that is the whole answer to the identity constraint the gap names… the honest move is
not to make identity assertable here: it is to put nothing on this face that needs one."* The temptation
is to read that as *a published write would need a `by` parameter, which `c-identity-is-still-stamped`
forbids* — and then to rescue it by stamping `by` from a spec's `signIn` actor, which satisfies that
claim literally. **That route does not work, and the reason is one rung lower: this face is
unauthenticated.** Its own comment says so — *"an HTTP endpoint has no session behind it, so an
unauthenticated door must…"* — and `Plugin.saveDoc` beside it is *"one localhost POST away from writing
anywhere this user can write… any local process can."* A `signIn` step makes the SPEC's calls
attributable; it does nothing about a door that accepts callers carrying no identity whatever. So the
objection is not where identity comes from. It is that a published writer here is an unauthenticated
writer into the concept registry.

**So G-109's `c-the-twin-retires` cannot be met as written.** *A search for a test-only transcription
of the concept verbs finds nothing* is incompatible with `c-identity-is-still-stamped` as satisfied by
the face slice 1 built — the two claims are in the same gap and the second one excludes the first for
the writer half. That claim is the filer's, so it is raised with them rather than narrowed here.

**The honest end state is therefore not zero Test doors — it is zero Test doors for anything the front
can serve honestly.** A future reader finding `Autobot.Test.conceptsDeclare` alive should read it as
the identity constraint holding, not as this amendment left unfinished.

**And one correction to the published door itself, recorded because the claims walk will meet it.**
`Concepts.resolve` carries no `resolved` field. Its first draft reported `resolved` from `resolveRef`
alone — and `resolveRef` is an address PARSER that never touches the registry, so the door answered
true for a well-formed address naming nothing. It now reports `parsed` and `found` apart. This does not
weaken `c-one-address-shape`, which is about the address GRAMMAR being uniform across slots and rungs
and is paid exactly by its spec; when that chip re-aims, its assertions move from `results.resolved` to
`results.parsed`, which reads truer to the claim than the old name did.
</decision>

### Files

| | |
|---|---|
| `electron/agents/concepts.cjs` | new — the record, the registry, lookup, search, traversal, the dial log |
| `electron/apps/vectors.cjs` | list-valued `where`; a read-only `raw` + `similarity` for the pairwise reading |
| `electron/agents/context.cjs` | `TOOL_NAMES` + the `concepts` door in `toolsFor` |
| `systemview/modules/Test.js` | the `Autobot.Test.concept*` doors — transcription only, the namespace the claims address |
| `tests/concepts.js` | the proofs, through the MCP handler as well as the module |

Every harness file is `.cjs`; the test reaches in through `createRequire`.

## Slices, in order

1. **The record, the registry and exact lookup — with the facilitator** — `concepts.cjs` with no
   vectors at all, and the test doors in front of it. Existence becomes a lookup, provable
   without embedding anything. First because `O-write-gate` needs the exact existence check and
   nothing else from this objective: shipping one slice unblocks a whole objective. The facilitator
   lands in this slice rather than last, because every claim in this document addresses it and a
   contract whose door arrives at the end is a contract nothing can discharge until the end. **It
   exists for the claims, not for the feature** — nothing in the store needs it, and a later reader
   should not mistake it for surface area nobody asked for.
2. **The vector space and the scope constraint** — `ctx-concepts`, the list-valued `where`, body-only
   embedding. Proven by a planted out-of-scope near-twin that a global search ranks and a narrowed
   search never does, with the narrowed scores read off a comparison the twin was absent from.
3. **The `concepts` verb** — after the operations exist, because a door that teaches agents to call
   operations which are not there costs more than a missing door.
4. **The dial log and the converging-pairs reading** — last; both read a set that by then has
   contents.

## What this does NOT add

No write gate, no forced search on `remember()`, no echo (`O-write-gate`). No chunking by span, no
indexing-as-registration, no pointer checker (`O-chunk-by-concept`). No structured findings
(`O-geometry-instrument`). No loop-context tenancy and no held set (`O-loop-context-concepts`). No
blocks, no renderer, no meta-ontology corpus (`O-concept-grammar`, RFC-085). No seed content
(`O-seed-system`). No migration of existing notes and no change to the chunk index, whose end state
is the cleanup campaign's outcome. No reasoner.

<approval ask="Approve RFC-091 — concepts get their own space, and existence becomes a lookup?" verdict="approved">
Approving commits to the design above — enough to reduce it to claims and build from it.

The piece most worth rejecting is the **list-valued `where`** in §Scope as a search constraint. It
changes a shared primitive every corpus and note search already runs through, to serve one
requirement. If an up-the-ladder ask is instead allowed to be two searches merged, this RFC keeps its
shape but loses the requirement that narrowing changes what is COMPARED — and that requirement is the
one the geometry instrument's verdicts rest on, so it would be worth saying out loud that we are
trading it away rather than letting it lapse.
</approval>

## Claims

**Sixteen, placed beneath the sections they check.** The walk, section by section, so the press has
something to be judged on — a section with nothing to check is a stated answer here, not a silence:

| section | claims | |
|---|---|---|
| The objective | — | the aim; nothing to check |
| The problem, as what it costs now | — | measured cost; nothing to check |
| The record, and what is truth | 7 | `c-an-alias-reaches-the-search` · `c-an-alias-is-never-a-concept-to-the-instrument` · `c-existence-is-a-lookup` · `c-the-set-is-enumerable` · `c-redeclaring-updates` · `c-a-merged-name-still-reaches` · `c-a-rebuild-loses-nothing` |
| One collection, not one per scope | 2 | `c-only-concepts-in-the-space` · `c-found-by-the-body-not-the-name` |
| Scope as a search constraint | 3 | `c-scope-constrains-the-comparison` · `c-up-the-ladder-is-one-ask` · `c-named-callers-return-what-they-returned` |
| One address grammar, one resolver | 1 | `c-one-address-shape` |
| Edges stored once, traversed both ends | 1 | `c-an-edge-reads-from-both-ends` |
| The dial log | 1 | `c-every-reach-is-in-the-record` |
| The `concepts` verb | 1 | `c-a-duplicate-is-found-by-asking` |
| The door the claims are checked through | — | the namespace every claim above addresses; claimed through them |
| Files | — | a table of paths |
| Slices, in order | — | landing order; the proofs it names belong to the claims above |
| What this does NOT add | — | non-goals, by definition unclaimed |

**Two came from the per-group evaluations rather than the first walk** — `c-a-rebuild-loses-nothing`
and `c-named-callers-return-what-they-returned`. Both were load-bearing sentences in the prose that
nothing checked: the registry-is-truth rule, and the answer to the approval block's own named
objection. Promoted before this press rather than recorded as remainders.

**The kinds were not declared by the author.** The statements went out bare to a blind pass, because
every step down from contractual exempts the author from writing a spec and that makes it the one
judgment the author has an interest in. The pass returned **contractual on every one**, and that decision is WRITTEN ON each claim rather
than left to silence. The two are not the same thing: a bare claim renders `contractual?` in the
window, where the question mark means nobody chose — so leaving a decided classification bare reads
as the step having been skipped.
The two alias claims landed after that pass, went to it on the same footing, and came back
contractual as well — so the attribute is written on both of them and none of the sixteen is reading
a tier off silence. An earlier version of this paragraph said the alias claim was still waiting; that
was true when it was written and stale by the time the kinds were written in.

**It also returned a finding that changed the design rather than a classification**: every one of
these is contractual on the strength of a facilitator that did not exist and was named nowhere in the
plan — hence §The door the claims are checked through, and the facilitator moving into slice 1. Four
statements were rewritten on its reading: the hit and the miss merged into one call, the name-versus-body
claim moved off the embedding model's behaviour and onto the input this design actually chooses, the
dial-log claim pinned to two identities so its spec cannot pass by filling a column, and the
shared-primitive claim bounded to named callers instead of asserting a universal negative.

<approval ask="Is this the complete list of claims for RFC-091?" verdict="approved">
Pressing this approves the set of claims as the contract — as agreed now, editable later in the open
when the design moves. A behaviour missing from it is one we agreed not to check, so read for what
is NOT here.

What no single group buys, and is deliberately absent: nothing claims the LANDING ORDER — that slice
one alone unblocks `O-write-gate` is a fact about sequencing, not a behaviour anybody can walk — and
nothing claims what a monitor surface renders from the dial log, which is room 1's to claim where it
is seen.
</approval>

## STATUS — built 2026-12-24

<claims/>

Four slices, in the order the design set them. The record, the durable registry and exact lookup with
its informative refusal; the vector space with body and alias vectors and the list-valued `where`; the
`concepts` verb; the append-only dial log and the converging reading. All sixteen claims are marked and
every one carries a pressable spec in its own fold — `runProofs({projectCode: "autobot", document:
"RFC-091"})` runs the lot, and `npm run hub` has to be up because the doors are `Autobot.Test.concept*`.

Nothing is unmet and nothing is unchecked.

Six things the building found that the design had not, each corrected here rather than worked around:
the registry had no durability design at all, which is the shape that erased 114 rows from
`documents.json`; the rebuild it now promises cannot exist until stanzas do; the facilitator belonged at
`Autobot.Test` and not on the shell service; `c-named-callers-return-what-they-returned` named three
call sites that were never on this code path and omitted the one that was; the pairwise reading needed
passage vectors that `search` cannot honestly supply; and the agent-facing verb had no score floor, so
it could never say that nothing answered.

**It is live on a HUB restart, not a shell restart** — `electron/` changes reach a running shell only
when the shell restarts, so the `concepts` verb is in the tree and not yet in his session's tool list.

