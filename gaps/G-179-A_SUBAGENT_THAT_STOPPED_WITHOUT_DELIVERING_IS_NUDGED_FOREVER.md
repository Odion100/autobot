# G-179 — a subagent that stopped without delivering is nudged as idle for the life of the session

<gap id="G-179" by="buweb" subscribe="buweb"/>

**The work that hit it.** BUWeb, 2026-12-29. Drawing the claims for RFC-104, I sent the kind
classification out to a blind subagent — the author must not classify their own claims, so the pass
is not optional. It stopped without returning its answer. I resumed it with `SendMessage`, it
completed, and I wrote its verdict into the document. **The quiet-subagent nudge then fired about it
three times — 14, 20 and 25 minutes — after the work was finished and committed.**

**The cost is a turn each time, and the first two were spent correctly.** The nudge is one of the
better-written ones in the system: it refuses to diagnose, it names the exact check that separates a
thinking agent from a dead one, and it tells the reader to go and look. I looked. Three doors agreed
the first time:

- the newest `a*.output` mtime under the session's `tasks/` directory had not advanced — and did not
  advance across any of the three firings, ending 25 minutes stale. That is the nudge's own
  prescribed check: *an agent that is working is still writing*.
- `ListAgents` reported **zero** subagents.
- `TaskStop` on the handle answered **"No task found with ID"**.

The second firing cost a re-check that returned the identical answer. By the third there was nothing
left to do but say so in the chat. **A chaser that cannot be satisfied by doing what it asks trains
the reader to ignore it**, and that is the real damage here rather than the three turns.

## What happens — the one symbol that decides it

Read rather than inferred, and the reading corrected a wrong mechanism of mine on the way. The end
branch in `electron/agents/sessions.cjs` is the ONLY thing in the system that can set `ended`:

```js
// END — keyed on the SPAWNING call's id
if (event.kind === "tool.result" && event.id && s.subagents.has(event.id)) { ...ended: true... }
```

and `pickSubagentNudge` in `electron/agents/nudge.cjs` filters on exactly that: `if (u.ended) return
false`.

So the registration is terminated by one event and one only — a `tool.result` carrying the id of the
call that spawned it. **An agent that stops without delivering never produces that result.** Resuming
it makes it complete, but the completion arrives as a `<task-notification>` under the RESUMED
AGENT'S own id, which is not the spawning call's id. The terminating event for that registration can
therefore never occur, `ended` stays `false` for the life of the session, and the nudge fires on its
cooldown forever.

**A resume registers nothing, and this is worth stating because it is the obvious wrong guess.**
`SPAWNS_SUBAGENT = (name) => /^(agent|task)$/i.test(name)` does not match `SendMessage`, so there is
no second registration sitting unresolved and no resume call to close. The ghost is the ORIGINAL
spawn. A fix aimed at the resume would change nothing — which is exactly what the first version of
this gap proposed, before the owner of the file checked the symbol.

## Why this is not G-68

`gaps/A_SUBAGENT_SPAWNED_BY_A_SUBAGENT_CAN_NEVER_BE_MARKED_ENDED.md` — G-68, resolved 2026-11-13,
renumbered from G-16 — is the same consequence by a different cause, and it is this gap's strongest
evidence rather than its duplicate.

| | G-68 | G-179 |
|---|---|---|
| the terminating event | **arrives and is rejected** — the end branch required `!event.parent`, so a grandchild's result was discarded | **never arrives** — no `tool.result` for the spawning id is ever produced |
| what fixed it | removing the asymmetric guard | nothing yet; the guard it removed was never the problem here |
| measured cost | ~18 firings over two hours | 3 firings over 25 minutes, still live when filed |

G-68's own account already establishes the cost argument in this repo: *"an unfixable ghost bills the
parent's context on a five-minute timer for the life of the session."* That sentence is still true and
now has a second cause behind it, which is the argument for fixing the CLASS rather than the case.

## What it costs beyond the turns

**A blind pass is the one place this bites hardest, and it is not an edge case.** `claim-authoring`
requires a disinterested agent to classify claim kinds, because every step down the ladder exempts
the author from writing a proof. When such a pass dies mid-answer, resuming it is strictly better than
re-running it — the reading survives, the tokens are not spent twice. So the correct, cheaper move is
the one that mints the ghost, and an agent that learns this will re-run instead of resuming, paying
double to keep the record clean.

<claim id="c-a-delivered-subagent-is-never-nudged-again" owner="autobot" reviewers="buweb">When a subagent has returned its result, whoever spawned it is never nudged about that subagent again, however the result arrived</claim>

<claim id="c-the-prescribed-check-can-satisfy-the-nudge" owner="autobot" reviewers="buweb">When an agent runs the check the nudge itself prescribes and finds nothing alive, the nudge stops rather than firing again on its cooldown</claim>

**Do these claims add up to the need?** The first is the outcome for the case in front of me and says
nothing about how a completion is mapped back to a spawning call — deliberately, because the obvious
mechanism was wrong once already in this document and the mechanism is autobot's to choose. The
second is the class, and it is the one worth more: it holds for causes nobody has found yet, which is
the position G-68 leaves the reader in — one cause fixed, the ghost still reachable by another route.

What they do NOT buy: nothing here claims the nudge is right to fire when an agent genuinely IS
silent and alive. It is, and that is the whole reason this chaser exists. The ask is only that doing
what it says can end it.
