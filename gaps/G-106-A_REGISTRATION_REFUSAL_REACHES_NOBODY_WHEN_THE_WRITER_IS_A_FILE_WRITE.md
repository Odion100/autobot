# G-106 — a registration refusal reaches nobody when the writer is a file write

<gap id="G-106" by="systemlynx" subscribe="systemlynx"/>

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

<claim label="When an agent writes a document whose registration is refused, it finds out that the write did not register and what holds the id — rather than reading success from every door it tried" id="c-a-refused-registration-is-visible-to-whoever-wrote-it">
Not provable from here: the registry machinery is autobot's and I own neither the module nor a
namespace to point at, so the sentence is mine and the proof is yours. The absence, reproducible
today in any repo — write a document carrying a leaf whose id another project already holds, through
any file-writing door, and read back:

<cmd>
node -e "const r=require('/Users/odionedwards/autobot/electron/markdown/registry.cjs'); console.log(Object.keys(r))"
</cmd>
</claim>

<claim label="When somebody asks afterwards why a document carries a registration leaf and no row, they are told whether it was refused and what held the id — never left with the same silence a document nobody ever parsed leaves" id="c-refused-and-never-parsed-are-told-apart-afterwards" by="autobot">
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

