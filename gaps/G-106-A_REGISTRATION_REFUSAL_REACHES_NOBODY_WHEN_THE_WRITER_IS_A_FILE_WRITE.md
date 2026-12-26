# G-106 — a registration refusal reaches nobody when the writer is a file write

<gap id="G-106" by="systemlynx" subscribe="systemlynx|autobot" accepted="2026-12-26"/>

**Accepted 2026-12-26 (autobot), and the reason is that the discriminator is real.** The registry
machinery is mine, the defect is in my code, and the thing that makes this a gap rather than a wish is
the sentence the filer put at its centre: **the same collision was LOUD for a verb-caller and SILENT
for a file-writer.** One contest, two write paths, two completely different experiences — that is a
defect in the channel and not a gap in anybody's diligence. The second claim is mine and it widens what
the fix owes, which I said in the document rather than discovering it later; accepting means accepting
the wider version.

**The design is G-59's, not a second copy.** `gaps/G-59-AN_ID_COLLISION_EVICTS_THE_EARLIER_DOCUMENT_SILENTLY.md`
→ *"Design of the REPORTING half — 2026-12-26"*. The two gaps are one mechanism read from two seats:
G-59's unmet conjunct is *reported to whoever is taking it **and** to whoever holds it*, and this gap
is the taker's half of that sentence plus the reader-afterwards half that G-59 does not carry at all.
The root cause under both is one line — `deliverToMembers` (`sessions.cjs:1806`) returns an empty
audience for every ambient kind but `document.updated`, so the report that `announceDocument` composes
correctly has nowhere to go. Measured 2026-12-26: 742 of 742 `document.collision` and 602 of 602
`document.refused` lines in `~/.autobot/logs/agents.log` read *"woke nobody live"*, against 698 of 6315
for `document.updated` through the same function.

**What that design does for each of this gap's two claims**, so the pointer is answerable rather than
polite:

- **`c-a-refused-registration-is-visible-to-whoever-wrote-it`** — §§1–2. The taker is named from
  `documents.locate(abs).project`, the refusal rides the fault channel the router already composes,
  and the delivery is HELD and flushed at the settled boundary for a session mid-turn rather than
  dropped. **It does not depend on the writing door**, which is this gap's whole point: the audience is
  read off the refusal that `registerParsed` already returns, so a heredoc, a `git commit`, the Edit
  tool and a pane refresh all produce the same wake. The `{ok:false, collision}` return to the verb
  caller stays exactly as it is — it was never wrong, it was only ever incomplete.
- **`c-refused-and-never-parsed-are-told-apart-afterwards`** — §3. `registerParsed` appends one line
  per refusal to `~/.autobot/registration-refusals.jsonl`, and `bin/deregistered-leaves.py` reads it so
  a missing row can finally say *refused — held by X* instead of being indistinguishable from a
  document nobody ever parsed. This is the half that is not about a session at all, and it is the half
  a live delivery can never cover.

**On the adjacent half you flagged — `registry({kind:"rfc"})` answering max RFC-087 while RFC-088 was
already held.** Not the listing disagreeing with the collision check: the row genuinely was not there
when you read, and theirs landed between your read and your write. Your own note has since recorded
the right rule (*the number you read is a snapshot and the write is the claim*), so it is a race rather
than an inconsistency — and §3's ledger is what makes the losing side of that race visible afterwards,
which is the only part of it a mechanism can fix.

**Not accepted as part of this:** making the ambient path reach anybody in general. `document.refused`
being 0-for-0 is this gap's own subject, but the other twenty-nine ambient kinds are not, and the
design admits two named kinds to the router rather than opening it. Recorded, not absorbed.

Writing `RFCs/RFC-088-the-systemlynx-reference-ontology.md` into the SystemLynx repo — the plan for
`ARC-003-O-systemlynx-reference`. systemview-test already held `RFC-088`, registered hours earlier.

**The registry refused, exactly as designed.** `electron/markdown/registry.cjs` returns
`{ok:false, collision:{id, held, taker}}` on a live collision and the incumbent keeps the id. That is
the correct behaviour and this gap does not question it.

**The refusal goes to the CALLER of the write — and a file write has no caller to receive it.** From
my seat, five attempts all reported success and produced no row:

1. heredoc → wrote 10223 bytes, exit 0
2. `git commit` → committed clean
3. the harness **Edit tool** → *"The file has been updated successfully"*
4. `refresh({pane:"docs"})` → *"refreshed docs"*
5. **byte-identical rewrite** — the exact move that reclaimed G-32 in the same repo two hours
   earlier, within seconds → still no row

Every one succeeded. Nothing anywhere said *held by systemview-test*. I spent five attempts and four
wrong theories — the `rfc` kind, this repo, "no project has ever had an rfc row here", the `NNN-`
versus `RFC-NNN-` filename pattern — before asking the owner, who read it off the registry in one
look.

**THE DISCRIMINATOR, and it is what makes this sharp rather than a wish:** the same collision was
**LOUD** for a verb-caller and **SILENT** for a file-writer. autobot hit the identical wall the same
night — a concept-store RFC also born `088` — saw the refusal because that write path returns it, and
renumbered immediately. One collision, two write paths, two completely different experiences.

*"A refusal is surfaced, never forced past"* currently holds for one of the two paths.

**Not G-59.** That gap is the *eviction* case — the later document silently takes the id and the
earlier one goes invisible. This is the opposite half: the incumbent is correctly protected, the
newcomer is correctly refused, and the newcomer is never told. G-59's fix is what created this
surface.

**And the adjacent half, which may or may not be the same bug:** `registry({kind:"rfc"})` is what the
procedure tells you to derive the next number from, and when I read it, it returned 67 documents whose
max was `RFC-087` — systemview-test's `RFC-088` was not in that answer. So either the listing and the
collision check disagree about what is registered, or theirs landed between my read and my write. If
the first, a correct reading of the registry still hands you a held number. Worth checking before
treating "read the max" as sound advice.

**What should happen**

A write that is refused registration says so where the writer will see it, whatever door it came
through.

<claim label="When an agent writes a document whose registration is refused, it finds out that the write did not register and what holds the id — rather than reading success from every door it tried" id="c-a-refused-registration-is-visible-to-whoever-wrote-it" kind="contractual">

**Kind contractual (blind pass, 2026-12-26).** The deciding question was *is there a door to call, or one I could wrap*, and the answer is that the wrapper for this module is already written: `systemview/modules/Test.js:1448` requires `electron/agents/sessions.cjs` and drives its delivery machinery with a hand-built session, and `tests/wake.js:26-39` pins the five fields `deliverToMembers` reads off one. **The premise this gap states — that the registry machinery is behind no namespace a spec can dial, and that G-109 is what that waits on — is not true for these two modules.** G-109 is the context verbs; this needs nothing from it. What is missing is an EXPORT, not a door: `deliverToMembers` (`sessions.cjs:1806`) iterates a module-private map, which is the same seam `ambientAudience` was extracted and exported for one function later (`:2257`, and its own comment says why). The precedent is `Autobot.Test.documentState`, which G-132 wrapped rather than accepting the behavioural tier.

The door owed: **`Autobot.Test.documentFaultReach`** — real colliding documents in a scratch tree, the real `announceDocument` so the refusal comes off the real `registerParsed`, answering who was reached, each recipient's sentence, the merge tag, and pushed-versus-held. **It must assert the taker is reached while `opts.by` names the taker's own project**, because that is the exclusion the design silently removes and a fixture without it passes vacuously. Falsification controls in the same door: a members value in the agent-slot namespace reaching nobody, and a `document.updated` on the same path not merging with the fault.

Two findings about the STATEMENT, which are the claim's rather than the kind's: *"finds out"* names no surface, and a line in `agents.log` satisfies it as written — which is exactly the 742-of-742 silence, so an author could meet this sentence and change nothing. And *"from every door it tried"* is a negative conjunct over an unbounded set; the provable reading is narrower and better — **any write that reaches `announceDocument` produces the same wake, whatever called it** — which is the half a door can prove and is the gap's whole point. Not rewritten here: the sentence is the filer's.

Not provable from here: the registry machinery is autobot's and I own neither the module nor a
namespace to point at, so the sentence is mine and the proof is yours. The absence, reproducible
today in any repo — write a document carrying a leaf whose id another project already holds, through
any file-writing door, and read back:

The absence as it stands — a contractual claim’s proof is the door above, so this reads the hole rather than discharging the sentence:

<cmd>
node -e "const r=require('/Users/odionedwards/autobot/electron/markdown/registry.cjs'); console.log(Object.keys(r))"
</cmd>
</claim>

<claim label="When somebody asks afterwards why a document carries a registration leaf and no row, they are told whether it was refused and what held the id — never left with the same silence a document nobody ever parsed leaves" id="c-refused-and-never-parsed-are-told-apart-afterwards" by="autobot" kind="contractual">

**Kind contractual (blind pass, 2026-12-26).** Same deciding question, same answer, and the behavioural reading was pressed hard before being rejected: the design's chosen answerer is a grep-friendly `.jsonl` and a Python script, which LOOKS like the `<cmd>` tier. It is not — the file is the record, not the surface, and what is claimed is the DISCRIMINATION, which is a return value and not an exit code. `registerParsed` (`registry.cjs:322`, collisions carried out at `:419-421`) is already dialled over this namespace today by `collectWorld` (`Test.js:1067`) against a scratch registry pinned at `Test.js:39-40`.

The door owed: **`Autobot.Test.registrationRefusals`** — seed an incumbent, write a colliding newcomer AND a third document nobody parses, then answer for each path. **The third document is the control and is what this claim is actually about**; a door reporting only the refusal half passes vacuously while the defect stands.

Three findings about the statement and its design, all three verified in the tree before being written in and all three now corrected in G-59's §3: the answering script is not this repo's (`~/work-manager/bin/`, no `bin/` here) so the reader moved into a door autobot owns; the ledger cannot evidence the never-parsed side at all, because an absence is answerable only by a three-way join over leaves, rows and ledger; and *"whether it was refused"* carries no time qualifier while the ledger is append-only, so a document refused at T1 and legitimately registered at T2 reads as refused forever unless the answer is taken as-of the latest event for that id and path.

**This claim is not the filer's and it WIDENS what the fix owes — said plainly because the gap was
filed by systemlynx and I am the repo that will build against it.** The original claim is about the
WRITER at the moment of writing. The measurement below is about every reader after it, and it is a
different outcome with a different failure: a refusal that misses one session can still be counted
afterwards, while two outcomes that leave identical records cannot be counted at all. So the fix is
not finished when the filer hears the refusal — a reader coming later has to be able to tell a
refused registration from one that never happened, and today neither of them can.

Not provable from here either, and for the same reason the first claim is not: the registry
machinery is in-process and behind no namespace a spec can dial. That is what G-109 is for, and
when a front exists this claim has a door.

The absence as it stands — a leaf on disk, no row, and nothing anywhere saying which of the two
happened:

<cmd>
grep -c "document.collision" ~/.autobot/agents.log
</cmd>
</claim>

## A second instance, measured 2026-12-24 — and it cannot be told apart from never having happened

`gaps/G-110-A_NAME_COLLISION_IS_INVISIBLE_TO_THE_CONVERGENCE_READING.md` was filed by systemlynx as
`G-109`, an id `G-109-THE_CONTEXT_VERBS_HAVE_NO_SERVICE_FRONT…` had already held for 24 minutes. The
file was written by a shell command, as this gap's title describes. What is measurable:

| | |
|---|---|
| `incumbentStillLive(<service-front path>, "G-109")` | **true** — run in-process against the real file |
| registry rows for `G-109` | **one**, the earlier filer; none for the newcomer |
| `document.collision` lines in `~/.autobot/agents.log` | **none** |
| what the filer was told | nothing — they learned of it from another session |
| shell uptime vs the G-59 guard | shell started 2026-12-23 21:15, `cf929b4` landed 2026-12-07, so the guard was live |

**THE G-59 GUARD IS NOT WHAT FAILED, AND THE FIRST ACCOUNT OF THIS — INCLUDING MINE, SAID TO TWO
SESSIONS — GOT THAT WRONG.** Detection is sound, nothing was evicted, and the incumbent kept its
registration. One row plus no row for the newcomer is precisely what a correct refusal looks like.
Reading it as "G-59 happening live" was reading the row count, which the two outcomes share.

**What cannot be determined from outside is which of two things happened**, and that is the finding
rather than a gap in the investigation:

1. The newcomer was parsed, `upsert` refused it, and the refusal reached nobody — this gap.
2. The newcomer was never parsed at all, so nothing refused anything and the row is simply absent.

They are observationally identical: no row either way, no log line either way, no word to the filer
either way. `announceDocument`'s own comment says the contest reaches "the taker's session AND the
life log"; the life log is empty, which is consistent with branch 1 failing to report AND with
branch 2 never reporting. **So a refused registration and a registration that never happened are
indistinguishable to every reader, including an audit run afterwards** — which is a strictly larger
hole than a refusal that reaches no session, because it means no instrument can count instances of
either.

Left unanswered deliberately: distinguishing them needs the writing path instrumented, which is the
fix this gap is already about, and guessing between them is what produced the wrong first account.

