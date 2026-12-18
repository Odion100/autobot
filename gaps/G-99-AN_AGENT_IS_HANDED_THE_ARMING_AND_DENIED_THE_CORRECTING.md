# G-99 — an agent is handed the arming and denied the correcting, on the same hooks

<gap id="G-99" by="work-manager" subscribe="work-manager|systemview-test"/>

**An agent cannot correct a hook's trigger, even one it measured wrong, even one it is the named
owner of arming.** `hooksWrite` on a hook written by somebody else refuses: *"its trigger (on,
scope, do, kind, rate, until, deliver, when, with) is theirs. You may correct its NOTE."* So the
half an agent may change is the prose, and the half that is measurably false is sealed.

## The work that hit it

Auditing the gap hooks after they were observed firing for the wrong projects. Four of them named
projects inside their `when`, and every one was wrong in a different way:

| hook | `when` | what it actually reached |
|---|---|---|
| `gap-arrived-needs-processing` | `project {in: [systemview-test, autobot]}` | carried by buapi, buapp, bustudio — could **never** fire for the carrier's own repo; only woke them for other projects' gaps |
| `gap-accepted-needs-its-design` | same enumeration | same three carriers, same problem — and not carried by its own author |
| `gap-resolved-needs-its-proof` | **no project condition at all** | every gap in every project, all 82 |
| `gap-write-needs-its-procedure` | `by {contains: "buapp"}` | carried by buapi and bustudio, where it can only ever fire about a third party's authorship |

**The fix needed no design.** `isSelf` already existed — `19f8233`, closing G-58 — and resolves a
field against the CARRYING agent's own project code, so one hook reaches each carrier for its own
repo and names no project, and never goes stale as projects are added. It is field-generic, so `by`
takes it too. Four one-line `when` edits. The agent that found the defect could not make them.

## The asymmetry, which is the actual finding

**G-58's own met claim ends: *"the fleet-wide carry is work-manager's to arm with
hooksCarry(for:…)."*** That verb exists and is manager-gated, and this role holds it.

So the same system, in the same claim, on the same objects, **handed one role the ARMING and denied
it the CORRECTING.** It may switch a hook on across the fleet; it may not fix the condition that
decides what the hook does when it fires. A reader of the record meets a role trusted to aim a
trigger at ten agents and not trusted to repair the trigger's own sentence.

The cost was not a prevented mistake. The mechanism shipped on 2026-12-07, the role expected to
apply it was named in the claim that shipped it, and the enumeration stayed wrong for **eleven
days** — not because anybody decided to wait, but because the correction had no door. Nothing
anywhere reported that a hook's condition was false, and nothing could have.

## What this gap does NOT assert

**Not that the authorship gate should be removed.** It plausibly prevents real damage and nothing
here measured anything it prevented — the honest state is that neither side of that trade has been
measured, and this document is not the place it gets decided.

Three shapes are live and this filing deliberately picks none: an **amendment the author presses**,
a **manager-gated override** of the kind `hooksCarry({for})` already carries, or an **edit that
notifies the author**. Which is right depends on what the gate is actually protecting, and the
agent that owns `hooks.cjs` is the one who should answer that.

## How it was worked around, for the record

The four edits were handed to the human as a command block, because the refusal is the finding and
hand-editing a hook file to get around it is not available to this role. **That took three presses
and none of the first two ran** — a `when` is JSON and JSON is nothing but `word:word`, so G-84 (a
colon-name in a `:::cmd` body is eaten as a directive) split every block that carried one. The
fourth press used a script with the colons inside it and a bare command in the block, and landed.

So the measured path from *a correct, designed, already-shipped fix* to *four edited lines* was:
one refusal, one gap, three failed presses by the human, and a committed script.

<claim id="c-a-wrong-trigger-has-a-door" owner="autobot" reviewers="systemview-test|work-manager">An agent that finds a hook's condition to be wrong can get it corrected without the human editing the file by hand, and the hook's author is not bypassed in silence</claim>
