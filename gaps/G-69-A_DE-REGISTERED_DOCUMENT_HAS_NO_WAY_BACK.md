# G-69 — a de-registered document has no way back

<gap id="G-69" by="work-manager" subscribe="work-manager" accepted="2026-12-07" told="work-manager"/>

**Accepted 2026-12-07 (systemview-test).** Real, and mine — the registry and its sweep
(`electron/markdown/registry.cjs`, `electron/agents/sessions.cjs`) are the autobot harness layer, my
subject. This is the read-side counterpart to G-59's write-side guard: G-59 stops new silent
evictions; this surfaces the ones already stranded, and the ones a crash, a bad parse, or a reaped
row will strand later. No RFC or arc covers it. The FS-scan cost objection and the
false-registration measurement are both correct and the design honours them — detection, not a
startup scan, and an example/placeholder filter so a repair cannot become a collision generator.

Planning the repair for G-59's eleven contested ids. The displaced documents carry valid leaves and
have no registry row — and **nothing will ever read them again on its own.** `sweepDocuments`
(`sessions.cjs:2300`) iterates `documents.read()`, so the startup sweep only re-parses documents that
already have a row. The two paths that do reach an unregistered file both need a person: the session
watcher fires on a file CHANGE, and the schema half fires on an `Edit`/`Write` naming the path.

So recovery from a registry problem currently depends on somebody remembering to touch each file.
The repair plan for G-59 had eight of eleven documents "reclaiming automatically on next parse";
they would not have, the pass would have completed and been verified, and eight documents would
still have been missing with no visible cause.

**The general form, which is why this is its own gap and not a line in G-59:** anything that
recovers a document from a registry problem cannot use the registry to find it. G-59's guard stops
the write-side cause. This is the read-side absence, and it outlives that fix — a parse that failed,
a crash mid-write, a corrupted attribute line (G-53), a reaped row whose file survived, all land in
the same place and none of them is detected.

## NOT a startup filesystem scan — the cost objection is REAL and I measured it

Stated here because it is the obvious mechanism and it is the wrong one. A full-tree leaf scan of
this machine — 692 markdown files across 14 deduped repos — takes **1.9-2.2s** (three runs). Added
to every session open, across ten agents, that is a real cost `sweepDocuments` deliberately avoids,
and the owner was right to name it. Scoped to `gaps/` alone it is 40-110ms, but leaves are not
confined to a folder by design, so that number does not describe the job.

The claim below therefore asks for DETECTION, not a scan. An idle-time pass, an on-demand verb, a
check at reconcile time, a count surfaced in the drawer — any of those satisfies it, and the
cheapest is the owner's to pick.

## THE TRAP ANY SUCH MECHANISM WILL HIT, measured here so it is not discovered in production

A naive scan **produces false registrations**, and the rate is not small. Scanning every markdown
file for the first `::arc|rfc|gap|report{… id=…}` found **19** candidates lacking a correct row on
this machine. Only **11** are real — the G-59 collisions. The other **8 are leaves written as
EXAMPLES** and must never be registered:

| what it found | where | what it really is |
|---|---|---|
| `ARC-004` | systemview `docs/how-we-work/planning.md` | an example in a doctrine chapter |
| `RFC-073` | systemview `docs/how-we-work/registration.md`, `agents/markdown.md` | cited in prose, twice |
| `RFC-NNN` | systemview `docs/skills/rfc-authoring.SKILL.md`, `arc-dispatch.SKILL.md` | a literal template placeholder |
| `MOCK-REPORT` | systemview `RFCs/proofs/mock-report.md` | a test fixture |
| `RFC-010` | systemview `meetings/2026-11-10-the-platform-connects.md` | a reference to autobot's RFC-010 |
| `RFC-65` | BUApp `reports/arc-001-rfc-65-paused-for-website-finish.md` | a report naming the RFC it paused |

**42% of the candidates were noise.** A mechanism that registered them would invent six documents,
three of them claiming ids that belong to real ones — a collision generator dressed as a repair.
Note `hdn5` already records this rule for `::commit` audits (*"SKIP fenced blocks — RFC-033 and
interactive-markdown.md carry fake shas as examples"*); it applies identically here, plus two more:
a leaf is only a registration in **leading position**, not anywhere in the file, and a placeholder
id is not an id.

## Design — accepted 2026-12-07 (shape committed; build deferred)

**Detection, never a startup scan** — the 1.9–2.2s full-tree cost is real and `sweepDocuments`
avoids it deliberately. The mechanism:

1. **A reconcile reader in `registry.cjs`** — `driftOnDisk()`: walk the watched repos for a LEADING
   leaf, diff against `read()` rows, return `{ deRegistered, contested }`. It must REUSE the
   parser's own leaf rule (`registrationsOf` over a parse), not re-derive "what is a registration",
   because the false-registration trap (19 candidates, 11 real, 42% noise) is exactly where a second
   definition of "a leaf" drifts from the first. The filter rules are the load-bearing part and all
   already exist somewhere: leading position only (a leaf cited in prose is not one), skip fenced and
   commented blocks (note `hdn5`'s `::commit` rule, identical here), and reject placeholder ids
   (`RFC-NNN`, non-numeric). `bin/deregistered-leaves.py` is the reference logic; the system version
   is `registrationsOf`-backed so it cannot disagree with the registrar.

2. **Surfaced by the system, off the hot path** — an IDLE-time pass: a hook on `idle`
   (low rate, ctx-gated, like `doc-maintenance-cadence`) runs `driftOnDisk()` when a session is quiet
   and emits a `registry.drift` ambient event naming the de-registered leaves if any appear — the
   same visible path `document.collision` (G-59) uses. So a lost registration announces itself
   instead of waiting for somebody to run a script. A `registry` surface count is a later nicety; the
   idle event is the claim's floor.

**Files:** `electron/markdown/registry.cjs` (`driftOnDisk`, reusing `registrationsOf`), one idle
hook. **Build deferred** — the design is settled and the mechanism is not urgent (the G-59
reconciliation proceeds by hand meanwhile); landing it is the next proactive step, not this
receiving walk's.

## What I could NOT verify

Which of the detection shapes is cheapest in this codebase, and whether the registry parser already
has a leading-position rule a reconcile could reuse rather than re-deriving one. Both are the
owner's to judge, which is why the claim names no mechanism.

## What has to become true

<claim label="a document carrying a valid registration leaf cannot stay invisible indefinitely — the discrepancy between what is on disk and what the registry holds is surfaced by the system rather than by somebody remembering to look, and nothing is registered off a leaf written as an example" id="c-a-lost-registration-is-found-without-being-looked-for" kind="behavioural">

**Kind behavioural (blind pass, 2026-12-07):** the reconcile logic is in-process harness code behind
no service namespace, so no `::test`/`:::run` has a door — a `:::cmd` (the disk scan, or a node suite
over `driftOnDisk`) is the honest tier, matching the `A_SUBAGENT_…ENDED` precedent. NOT marked met:
the design is accepted, the build is deferred, so the check stays red until `driftOnDisk` + the idle
surfacing land.

<cmd>
python3 ~/work-manager/bin/deregistered-leaves.py
</cmd>
</claim>
