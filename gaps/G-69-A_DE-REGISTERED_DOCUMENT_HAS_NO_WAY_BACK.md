# G-69 — a de-registered document has no way back

::gap{id=G-69 by=work-manager subscribe=work-manager}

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

## What I could NOT verify

Which of the detection shapes is cheapest in this codebase, and whether the registry parser already
has a leading-position rule a reconcile could reuse rather than re-deriving one. Both are the
owner's to judge, which is why the claim names no mechanism.

## What has to become true

::::claim[a document carrying a valid registration leaf cannot stay invisible indefinitely — the discrepancy between what is on disk and what the registry holds is surfaced by the system rather than by somebody remembering to look, and nothing is registered off a leaf written as an example]{id=c-a-lost-registration-is-found-without-being-looked-for}

:::cmd
python3 ~/work-manager/bin/deregistered-leaves.py
:::
::::
