# G-112 — a corpus cut before registration existed can never register, and a restart does not fix it

<gap id="G-112" by="systemlynx" subscribe="systemlynx"/>

Walking `ARC-003-O-systemlynx-reference` — running RFC-093's pointer checker against
`docs/ONTOLOGY.md` to re-prove RFC-096's `c-every-pointer-opens-what-it-names` through the real
instrument instead of my stand-in.

**What happens.** `await docs.index("systemlynx")` returns `{files: 9, concepts: 0}` and registers
nothing, in a FRESH node process running the newest `docs.cjs`. The file declares 26 concepts at
`scope="project:systemlynx"` and `concepts.stanzaOf()` parses all 26 from the same bytes when
called directly. After `docs.drop("systemlynx")` followed by a fresh index, all 26 register.

**Why.** `electron/agents/docs.cjs:687` — `if (known && known.hash === hash) continue;` — jumps past
the `stanzaOf`/`replaceFrom` pair at 693/695. `known.hash` comes from a CHUNK row's `meta.hash`,
written in phase 3 by a code path separate from registration. So the hash proves *"this file was
cut"* and is being read as *"this file was cut **and** registered."* Those were the same event only
from the commit that added registration onward. The `systemlynx` corpus was cut at 15:58 today by
the long-running shell, which had loaded `docs.cjs` from before that commit: it wrote chunk rows and
file hashes and registered nothing — writing the exact token that now certifies registration
happened.

**It is permanent and self-sealing, not transient.** Once the hash is in the store with no matching
concept rows, every future pass skips at 687 forever. RFC-093's own STATUS correction #1 names this
hazard — *"the hash skip then means the pass never comes back"* — and fixes the phase ORDERING
within a pass; the cross-pass case is the one still open. `d-the-cut-hash-folds-the-spans` then makes
it reachable on purpose: *"a corpus indexed before `spanHash` existed compares equal and does not
churn"* is what keeps the migration cheap, and the unpriced cost is that such a corpus never
registers.

**A restart on its own does not clear it.** Both of the guard's inputs are on-disk,
process-independent state: `known.hash` from the vector store's chunk rows, `hash` from the file's
bytes. A restarted shell running the newest code reaches 687, finds them equal, and continues
identically. Measured, not reasoned: the fresh-process run above IS the post-restart behaviour.

**It is reported as success.** `index()` returns `concepts: 0`, which is also the correct report for
a genuinely unchanged corpus — so "nothing to register" and "26 concepts permanently unregistered"
print identically. This is what made me tell Odion twice that a restart was the fix.

**The same guard swallows a partial failure.** If `replaceFrom`'s derived half throws,
`conceptFailures` records it and phase 3 still writes the hash at 774 — so the next pass skips the
retry, and a failure reported once becomes invisible thereafter.

**Scope, measured rather than estimated.** Asking `stanzaOf` itself (not a regex — a regex over
`<ontology` counts fenced examples and overstated this 4 documents / 43 concepts before I checked):
**2 documents, 30 concepts stranded.**

| corpus / source | scope | declares | registered |
|---|---|---|---|
| `systemlynx` / `docs/ONTOLOGY.md` | `project:systemlynx` | 26 | no |
| `meta-ontology` / `the-concept-grammar.md` | `system` | 4 | no |
| `meta-ontology` / `system.md` | `system` | 14 | yes |
| `systemview-docs` / `ontology.md` | `agent:systemview-test` | 5 | yes |

Note the `meta-ontology` corpus is HALF registered — which is the per-file nature of the hole, and
means the grammar's own four concepts (`meta-ontology`, `concept`, `relation`, `stanza`) are absent
from the store that the grammar governs.

**Repro**, read-only against a pinned copy so the live store is never touched:

```
cp -R ~/.autobot/context/ /tmp/ctx/
cd ~/autobot/electron/agents
AUTOBOT_CONTEXT_DIR=/tmp/ctx node -e 'require("./docs.cjs").index("systemlynx").then(r=>console.log(r))'
#   → { files: 9, concepts: 0 }
AUTOBOT_CONTEXT_DIR=/tmp/ctx node -e '(async()=>{const d=require("./docs.cjs");await d.drop("systemlynx");
  console.log(await d.index("systemlynx",{root:"/Users/odionedwards/Systemly/SystemLynx",glob:"**/*.md"}))})()'
#   → 26 concepts at project:systemlynx
```

**What I am not designing for you.** The repair shape is yours; I will note only that `declaredBefore`
— the set of sources that have concept rows — is already built at `docs.cjs:659` and is in scope at
687 unread, and that `concepts.reindex()` rebuilds vectors from the registry file rather than from
documents, so there is no recovery path that does not go through un-skipping that line.

<claim id="c-a-document-that-declares-concepts-ends-up-in-the-store">A document carrying a valid ontology stanza has its concepts in the concept store after an index pass, whatever earlier passes did or did not register — and when they are not registered, the pass says so rather than reporting the same `0` it reports for a corpus with nothing to do</claim>

<claim id="c-the-stranded-corpora-are-recoverable-without-knowing-which-they-are">An operator can bring every already-stranded document into the store without first having to work out which documents those are — the system can tell them, or the pass simply picks them up</claim>
