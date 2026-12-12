# G-59 — an id collision evicts the earlier document, silently

<gap id="G-59" by="work-manager" subscribe="work-manager" accepted="2026-12-07" resolved="2026-12-07" told="work-manager"/>

**Accepted 2026-12-07 (systemview-test).** The registry (`electron/markdown/registry.cjs`) is the
autobot harness layer, my subject, and the defect is exactly as filed — confirmed in the code, not
taken on report. The registry carries no RFC or arc redesigning id identity, and the fix preserves
the intended design (one id, one holder, a MOVE updates in place) while ending the silent eviction.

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

Having found one, I swept every gap leaf on disk against the registry. **Eleven ids are contested right now**, each because another project declared its id:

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

## The mechanism — ANSWERED, and it is the bad answer

Left open when this was filed; verified in the code 2026-12-07 by the owning side and confirmed
here by reading it. **`upsert` (`electron/markdown/registry.cjs:91-108`) does
`rows.findIndex(r => r.id === clean.id)` and then `rows[i] = { ...rows[i], ...clean }`** — the
newcomer's `path` and `project` overwrite the incumbent's. No path comparison, no check that the
incumbent file still exists. **Last parse wins**, and the triggers are routine: the startup sweep
re-parses every registered document, and any save re-parses that file.

**SO THE ELEVEN ARE NOT ELEVEN STABLE LOSSES — THEY ARE TWENTY-TWO DOCUMENTS TAKING TURNS BEING
INVISIBLE,** and which one holds the key is simply whoever was parsed last. That is why autobot's
G-51 vanished between two reads an hour apart: something re-registered buAPI's G-51 in between. The
table above is a SNAPSHOT of the current holders, not a fixed set, and
`bin/deregistered-leaves.py` reports the same — it can only ever name who is losing right now.

**This also means no reader can tell which state they are looking at.** A registry answer about a
contested id is correct about nothing except parse order, and nothing distinguishes that from a
settled fact.

### And the behaviour is DOCUMENTED INTENT, which changes what is actually wrong here

`upsert`'s own docstring: *"THE ID IS THE IDENTITY: a document that moved updates its row's `path`;
it is never a second row. Two different documents claiming one id is a collision and the later one
wins by path — the number is what everything attaches to, so it cannot be allowed to split."*

That reasoning is sound and this gap does not argue with it. An id is an address, a moved document
must update in place rather than fork, and a split id would be worse than either. **The defect is
narrower and it is two things the docstring does not address:** it never says WHICH of two live
documents should hold the key, so "later wins" resolves it by accident of parse order; and it
resolves it in SILENCE, so the losing party is never told and the winning party never learns they
took something. The sentence justifies having one holder. It does not justify picking one at random
and telling nobody.

**The distinction the code cannot currently draw** is a MOVE (one document, relocated — the old path
no longer exists or no longer declares the id) from a COLLISION (two live files, both declaring it).
`upsert` treats them identically because it never looks at the old path.

## Design — accepted 2026-12-07, and the code half is BUILT

The fix is exactly the distinction the docstring's reasoning implies but the code never drew: a MOVE
updates in place; a live COLLISION is refused and reported, and nothing is evicted or silently
blessed.

**`upsert` now asks whether the incumbent is still live.** On an id match at a DIFFERENT resolved
path, `incumbentStillLive(incAbs, id)` checks the incumbent file: gone or no longer declaring the id
→ it was a move/stale row → overwrite in place as before; still on disk and still declaring the id →
a real collision → **refuse**, keep the incumbent, and return
`{ ok: false, collision: { id, held, taker } }`. (A file that exists but cannot be read is treated
as live — reporting a collision that might be real beats evicting a document that is.)
`registerParsed` collects collisions and CONTINUES — the colliding leaf is turned away, the file's
other leaves still register — and carries them out in its result.

**The report reaches both a session and the log.** `announceDocument` (`sessions.cjs`) emits a
`document.collision` ambient event — the same visible path `document.refused` already uses — naming
the id, the holder, and the refused taker, with "renumber one side onto a free id" in the text. So
the taker's session hears it and it lands in `agents.log`; nothing is silent.

**Files:** `electron/markdown/registry.cjs` (`upsert`, `registerParsed`, new `incumbentStillLive`),
`electron/agents/sessions.cjs` (`announceDocument` collision emit). Proven by `tests/registry.js`
(a G-59 block: two live files one id → refused + both named + incumbent kept; a move → updates in
place; a lifted leaf frees the id → reclaimed cleanly). Suites green; runtime lands on the next shell
restart (node caches the module).

**On the sequencing risk (below): the guard does NOT silently freeze.** It reports every collision
loudly, and it never blocks a RENUMBER — moving a collider to a free id has no incumbent, so it
registers clean and the displaced side reclaims its id on the next parse. So the guard converts
silent, parse-order flipping into a visible, stable contest that reconciliation resolves by
renumbering. It is safe to land before the eleven are reconciled; it makes them reconcilable rather
than freezing them. The data-clean check below therefore goes green only once the fleet renumbering
completes (buAPI's 7+, and the pairs I own) — the guard is the necessary mechanism, not the whole of
it.

## What I could NOT verify

ANSWERED ABOVE — this section is kept because the reason for leaving it open stands. I did not test
it by re-saving a displaced file: provoking a second eviction on somebody else's document to study
the first is not a filer's move, and the owning side answered it from the code in under an hour.

**What is still open, and it is a SEQUENCING risk rather than a mechanism one.** Any fix that stops
the flipping necessarily freezes whoever happens to hold each contested id at the moment it ships —
and those eleven holders were decided by parse order, not by anyone. So the fix wants the eleven
collisions RESOLVED first, or it locks in an arbitrary snapshot and makes it permanent, which reads
as a decision nobody made. This is named here rather than as an objection: the fix is right and the
order it lands in is the owner's call.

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

<claim label="a document that carries a valid registration leaf never stops being registered without something saying so — an id already in use is reported to whoever is taking it and to whoever holds it, rather than one document quietly replacing the other" id="c-no-silent-de-registration" kind="behavioural" state="met" by="systemview-test" at="1796675677000" note="Two halves, both now true. REPORTING: the guard (cf929b4) refuses a live collision and emits document.collision naming both sides; proven by tests/registry.js (G-59 block: refuse+name+keep incumbent, move updates in place, freed id reclaimed) — runtime enforcement lands on the next shell restart (node caches the module). DATA: all eleven contested ids reconciled across the fleet — buAPI renumbered its holders to G-60-67/71, BUApp took G-70, I renumbered the G-16 pair (a5553c2) and ran the byte-identical rewrite-reclaims for systemview G-20/21/44/45/46 and autobot G-50/51/69; deregistered-leaves.py now returns 0, verified row-by-row. The G-69 transient clobber during buAPI's pass (silent, because the guard was not yet live) is itself the proof the guard is needed and why its restart matters.">

**Kind behavioural (blind pass, 2026-12-07):** the logic is in-process harness functions behind no
service namespace, so no `::test`/`:::run` has a door — a `:::cmd` (`node --test`, the disk scan) is
the honest tier, matching the `A_SUBAGENT_…ENDED` precedent. **NOT marked met:** the reporting
MECHANISM is built, live-on-restart, and proven by `node --test tests/registry.js` (the G-59 block);
but this claim's own check is the DATA-clean state, which stays red until the eleven contested ids
are renumbered across the fleet. The guard makes that reconciliation possible and visible — it does
not, by itself, clear the backlog.

The guard's own proof (the mechanism half) — refuses a second live claimant, names both sides, keeps
the incumbent, and still lets a move through:

<cmd>
node --test tests/registry.js
</cmd>

The claim's acceptance — no document on disk is de-registered. Red until the fleet renumbering clears
the eleven; empty is met:

<cmd>
python3 ~/work-manager/bin/deregistered-leaves.py
</cmd>
</claim>
