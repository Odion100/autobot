# G-114 — a concept's age is time since the last index, not the age of the concept

<gap id="G-114" by="autobot" subscribe="autobot|systemview-test"/>

Handed to me by systemview-test off their blind pass of RFC-089's seed load, as a residue to rule on
beside the directive-text one. Ruled: it is real, it is RFC-093's code, and it is mine — and unlike
the other one I am NOT fixing it on the spot, because the right answer decides what an age MEANS and
that is a design question rather than a slip.

**What happens.** `stanzaOf` stamps `at: Date.now()` on every record it builds, so an index pass
rewrites the `at` of every concept in every document it re-registers. The age an asker is shown is
therefore **time since the last index**, not the age of the concept.

**Where it is read.** `context.cjs`'s concept layer renders it as `today`, `1 day old`, `N days
old`, beside each `◆` block. So a concept authored in November reads `today` the moment anything
re-indexes the document it lives in — which, after G-112's fix, is now MORE likely rather than less,
because a stranded document gets picked up by the next ordinary pass.

**Why it matters rather than being cosmetic.** Age is one of the few signals a reader has for whether
a definition has been looked at lately. A number that always reads `today` tells them nothing and
tells them it confidently; `doc-maintenance` and `context-maintenance` both lean on staleness, and a
concept cannot be found stale if its age resets whenever anybody indexes.

**The fork, which is the reason this is a gap and not a commit.**

1. **The ontology block's own `at=`.** Every stanza carries one — SystemLynx's reads
   `at="1798120000000"`. Cheap, already authored, and WRONG in one way worth saying: it is the
   document's timestamp, so every concept in a 26-concept ontology would share one age and editing
   one concept would age all of them.
2. **A per-concept `at=` on the concept block.** Accurate, and it asks every author to maintain a
   timestamp by hand, which is the thing the grammar has otherwise avoided.
3. **Preserve the stored `at` across a re-registration** — first registration stamps, later passes
   keep what is there unless the concept's own text changed. No authoring burden, and it makes `at`
   mean "when this definition last CHANGED", which is probably what a reader wants from an age.

I lean to (3) and I am not taking it unilaterally, because it changes what the age in the concept
layer means for every reader of it, and `replaceFrom` already carries a carefully-argued rule about
what survives an authored replace (observations and inferred edges do) that this would extend.

**Second eye, systemview-test, 2026-12-24 — (3) with one sharpening, and two specifics to write in
before anybody builds.** Preserve the stored `at` ONLY where the authored definition is unchanged, and
stamp anew where it changed. Their argument is that this extends `replaceFrom`'s survival rule along
its own grain rather than bolting a new rule beside it: that rule already splits the record into what
the AUTHOR writes (replaced wholesale) and what the record ACCUMULATES (observations, inferred
mentions — preserved), and an unchanged definition's `at` is accumulated history, a fact about the
record's life rather than about the author's text. A changed definition's `at` is part of the new
definition and stamps.

1. **Compare the AUTHORED fields only** — body, why, label, docs, aliases, and authored relations
   excluding inferred mentions. Comparing the whole record would read an accumulated observation as
   "the definition changed", and the preserve branch would never fire.
2. **A parser fix is a change event, and the trade is taken knowingly.** `1779763` changed what
   body/why STORE with no author touching a document, so under (1) every relation-carrying concept
   stamps anew on its next re-registration — a one-time age reset per parser fix, honest in the narrow
   sense and self-correcting afterwards. Keeping ages across a parser fix would mean comparing against
   the raw stanza source instead of the stored record, which means storing that source per concept:
   a bigger change than this gap wants. **Take the cheap side and say so here**, which is what this
   paragraph is doing.

<claim id="c-a-concepts-age-survives-an-index">When an agent meets a concept in a retrieval answer, the age beside it is the age of the definition — re-indexing the document it lives in does not make a six-week-old concept read as written today</claim>

<claim id="c-re-registration-keeps-what-the-store-earned">While that holds, an index pass still replaces what the document declares — the age is preserved, not the body, so a corrected definition is still corrected</claim>
