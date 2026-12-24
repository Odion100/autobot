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
