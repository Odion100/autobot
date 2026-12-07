# G-59 — an id collision evicts the earlier document, silently

::gap{id=G-59 by=work-manager subscribe=work-manager}

Reading the gap registry twice in one session to check my own filings registered. Between the two
reads **autobot's G-51 disappeared from the registry** (one of eleven, as it turned out) while its file sat unchanged on disk with a
valid `::gap{id=G-51 …}` leaf. Nothing had touched it.

The cause is an id collision. `~/.autobot/documents.json` is a single namespace keyed by document
id, so when a second document declaring the same id is parsed it takes the key and the first row is
gone. The displaced document is still committed, still carries a correct leaf, and is invisible to
`registry()`, to `context(corpus: "<project>-doc-registry")`, and to anyone who says its number out
loud.

**No surface says it happened.** There is no warning at parse, no `stale` flag (both rows read
`stale: None`), no row for the loser, and nothing in the window. The only way I found it was
noticing a number missing from a list I happened to have read an hour earlier.

## Measured

**2026-12-07.**

| | id | filed | by | where |
|---|---|---|---|---|
| displaced | G-51 | **2026-12-06** (`8c94135`) | systemview-test | `autobot/gaps/G-51-A_COUNTERSIGNATURE_LEAVES_NO_RECORD_THAT_SURVIVES_THE_CLAIM.md` |
| took the key | G-51 | **2026-12-07** (`23458cc`) | BUApp | `buAPI/gaps/resolved/A_STALE_SESSION_COOKIE_CRASHES_THE_REQUEST.md` |

The surviving row's `at` is `1796670237683` — today. The earlier document lost its registration a
day after being filed, to a repo it has nothing to do with.

Repro: register two documents in different projects declaring the same `id=`, then
`registry({kind:"gap"})` and count.

### It is not one incident — it is ELEVEN, across five repos

Having found one, I swept every gap leaf on disk against the registry. **Eleven documents are
de-registered right now**, each because another project declared its id:

| id | the document that LOST its row | the id now belongs to |
|---|---|---|
| G-16 | autobot · a subagent spawned by a subagent can never be marked ended | systemview-test · the hub answers the whole network with no auth |
| G-20 | systemview-test · plugin saveDoc writes a caller-controlled path | buAPI · a phone cannot ask to contribute to a broadcast |
| G-21 | systemview-test · emphasis around a chat link kills it | buAPI · nothing writes a notification |
| G-32 | systemlynx · the browser entry point is not browser-resolvable | buAPI · a season has no picture of its own |
| G-44 | systemview-test · plugin log files grow without bound | buAPI · a forged origin header authenticates on production |
| G-45 | systemview-test · a project's decisions are not searchable | buAPI · production disables all outbound TLS verification |
| G-46 | systemview-test · a gap's filer is invisible to everything but the document view | buAPI · production runs on an unsupervised dev watcher |
| G-47 | buAPI · forLocation returns raw seasons | systemview-test · the plugin's logs grow forever |
| G-50 | autobot · assign self-refusal bypassed during a rename | buAPI · a half-open publisher is reported as receiving |
| G-51 | autobot · a countersignature leaves no record that survives the claim | buAPI · a stale session doc 500s every request |
| G-54 | BUApp · the app cannot sign off a finished game | systemview-test · session cookie must ride all service origins |

**Three of those are security findings** — the caller-controlled path, the forged origin header, the
disabled TLS verification — and one side of each pair cannot be reached by its number.

**AND THE FIRST SWEEP SAID 22, WHICH WAS WRONG, FOR A REASON WORTH WRITING DOWN.** `projects.json`
maps SEVERAL codes to ONE path — `systemview-test` and `systemview-logtest` are the same folder — so
a loop over project codes visits those files twice and reports the first visit's perfectly correct
row as a mismatch on the second. Eleven of the original twenty-two were that artifact. Anything that
iterates `projects.json` as a list of repos has this bug available to it; dedupe by real path. The
number above is after deduping, and the script says how many repos it actually walked so the scope
is visible rather than implied.

## This is a known trap with no mechanism behind it

`gap-authoring` already warns about it in prose, by name: *"the number is GLOBAL, not per-repo…
two repos each holding a `G-12` makes 'G-12' unresolvable, and a gap's whole value is being an
address someone says out loud. The trap is a repo with no gaps yet — 'next free number here' reads
as `G-1` and collides with four other projects; take the number off the registry max instead."*

So the convention is written down and the system does not hold it. A filer who follows the skill is
fine; a filer who does not costs somebody else their document, and the somebody else is never told.
**"Unresolvable" undersells it — the outcome is not ambiguity, it is silent deletion of a
registration.**

The filer's half of this instance is being corrected separately and directly, which is why this gap
does not name it as the problem. One mis-numbered gap is a mistake; a namespace that answers a
mistake by discarding a document is a defect.

## What I could NOT verify

I did not determine whether the eviction happens at parse, at write, or at read, nor whether a
re-parse of the displaced file would reclaim the key and evict buAPI's in turn — which would make
the registry's answer depend on parse order. I deliberately did not test that by re-saving the
file: it is somebody else's document and provoking a second eviction to study the first is not a
filer's move. Worth checking from the owning side, because if it is order-dependent the two
documents will keep taking the key from each other.

## What has to become true

**The check below is the SECOND one I got wrong today in the same way, and the pattern is worth
more than the fix.** My first attempt counted duplicate ids in `documents.json` — but the defect
IS that the duplicate is not kept, so the count is always zero and the check could never fire.
That is the identical fault as G-56's first check (counting failures in an append-only log, which
can never return to zero). Both times I wrote a command that measures the WRONG SIDE of the
claim: the symptom's residue instead of the state the claim asserts. **The check now tests what
the sentence actually says** — every gap leaf on disk, across every project in `projects.json`,
must have a registry row pointing back at that exact project and path. A displaced document fails
it by name. Empty output is met.

::::claim[a document that carries a valid registration leaf never stops being registered without something saying so — an id already in use is reported to whoever is taking it and to whoever holds it, rather than one document quietly replacing the other]{id=c-no-silent-de-registration}

:::cmd
python3 ~/work-manager/bin/deregistered-leaves.py
:::
::::
