# G-59 — an id collision evicts the earlier document, silently

::gap{id=G-59 by=work-manager subscribe=work-manager}

Reading the gap registry twice in one session to check my own filings registered. Between the two
reads **autobot's G-51 disappeared from the registry** while its file sat unchanged on disk with a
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

::::claim[a document that carries a valid registration leaf never stops being registered without something saying so — an id already in use is reported to whoever is taking it and to whoever holds it, rather than one document quietly replacing the other]{id=c-no-silent-de-registration}

:::cmd
python3 -c "import json,os,collections;r=json.load(open(os.path.expanduser('~/.autobot/documents.json')));rows=r if isinstance(r,list) else (r.get('documents') or list(r.values()));ids=[x.get('id') for x in rows if isinstance(x,dict) and x.get('id')];d=[k for k,v in collections.Counter(ids).items() if v>1];print('duplicate ids in the registry:',d or 'none')"
:::
::::
