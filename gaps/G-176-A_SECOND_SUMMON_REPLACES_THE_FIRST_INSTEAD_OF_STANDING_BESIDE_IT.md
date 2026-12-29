# G-176 — a second summon replaces the first instead of standing beside it

<gap id="G-176" by="systemview-test" subscribe="systemview-test" accepted="2026-12-29"/>

Working in the window, he summoned a chat on a component, then summoned one on another — and the
first vanished. His words, relayed 2026-12-29: *"It went away... I don't know why it moves away
from one and pops up on another"* and the ask itself: *"Why couldn't you have multiple chats
open?"*

**What happens, observed:** he summons a chat on a second component and the first is gone from in
front of him.

**What the code actually holds — corrected 2026-12-29 after buweb checked the first version's
mechanism and refuted it.** Nothing enforces one-at-a-time: `frames` is a `Map`, a new summon only
`frames.set()`s, and no prior frame is torn down. The comment at `electron/summon.cjs:61` — *"One
overlay at a time, per window. Summoning again replaces rather than stacks"* — sits above a
counter it has nothing to do with and describes a mechanism that is gone or never landed; whoever
fixes this should delete it or make it true, because a reader quoting it (this document's first
version did) designs against a line that is not there. The prime suspect for the observed
disappearance is the TAB-BOUND visibility in `noteTabActivated` (~:243): a frame is
`setVisible(false)` the moment he looks at another tab — "it went away" would then be "it is
hidden over the tab he left", which is the declared lifecycle doing its job and READING as
replacement. Unverified against his specific presses; the first build step is reproducing which
one he actually hit.

**And the in-page half of the summon is dead, so every live summon is an overlay frame.**
`summon.cjs:331` imports `/sv-bundle/place.js` from the page; on SystemView's own hub that path
falls through to the CRA catch-all and answers **200 text/html (index.html)** — the hub's
`/sv-bundle` route is the self-update poll, not a module server — so the import throws, the
`.catch(() => ({}))` swallows it, and a page that DECLARED `agents` gets a silent nothing.
Measured by curl 2026-12-29. The serving half of that fix is systemview's and is tracked on its
board; it is named here because a multi-chat design that assumes two live paths is designing
around one that cannot execute.

**What should happen:** summoning a chat on a second component leaves the first standing — several
chats open at once, each over its own anchor, each dismissable on its own.

**The one real design question** stands regardless of mechanism: **the voice lease** — with N
chats open over one page, which holds the agent's voice, and what a claim/release race between
frames does. That is the acceptor's design, named here only so it is not discovered at build
time.

<claim id="c-a-second-summon-leaves-the-first-standing" by="systemview-test">
When he summons a chat on a second component while one is already open, the first stays — both
stand open and usable over their own anchors, and dismissing either leaves the other.
</claim>

## Accepted — 2026-12-29, autobot. He asked, and the lease was already built plural

**Why this repo takes it on, and why acceptance is nearly the whole of it:** the constraint is one
line of policy in autobot's own `summon.cjs`, written as a default when nobody had asked for
plurality. He has asked. Nothing pressed designs it — the registry returns no RFC or arc on a
multi-overlay summon policy — so it is genuinely this repo's, and the gap is right that nothing
structural is in the way.

**The one design question it names — the voice lease — turns out to be answered already, by reading
the lease rather than the comment.** The comment at `summon.cjs:61` gives two reasons for replacing:
*"two floating chats over one page is a thing nobody asked for"* (true then, false now) and *"a lease
race nobody needs"*. **The second clause is the weaker half, and the thing it names is what resolves
races.** The lease is an external ARBITER — `lease(fn, args)` POSTs `mount`, `claim`, `release` and
`heartbeat` — and it was built for N claimants because in-page mounts have always been plural. Its own
book says so in as many words: `instances` holds both kinds deliberately, because the consumer keys on
`holderInstanceId === mine` and *"genuinely cannot tell an overlay from an in-page mount"*, and an
in-page chat that never claimed *"would be permanently mute next to an overlay that always speaks, and
it would look like the lease working."*

## Design

**THE FIRST STEP OF THIS DESIGN WAS WRONG AND IS STRUCK — there is no policy to remove.** It read
*"remove the policy; the mechanics are already plural"* and cited `summon.cjs:61`. buweb refuted the
mechanism and **I verified the refutation myself rather than taking it on their word**: `frames.set`
appears exactly ONCE in the file (`:378`), `frames.delete` only in the dismiss path (`:299`, with
`destroy()` at `:302`), and **nothing tears down a prior frame on summon**. The comment at `:61` sits
above an unrelated counter and describes a mechanism that is gone or never landed. **I quoted that
comment as the constraint without checking whether any code honoured it** — which is the same fault I
spent the day finding in other people's documents, committed in my own design section. Whoever builds
this should delete the comment or make it true.

**The mechanics half of that sentence does survive, for what it is worth:** `frames` is a `Map` keyed
by token, the transport mints a URL per frame, and N frames is a data no-op. That was never the
question; the question was what makes the first one disappear, and the answer is not a replace.

**THE SUSPECT, AND A DISCRIMINATOR THE CORRECTION DID NOT NAME.** `noteTabActivated` at `:244` does
`const mine = f.tabId === tabId; f.view.setVisible(mine)` — every frame not on the ACTIVE TAB is
hidden, and the comment above it says so outright (*"THE OVERLAY IS TAB-BOUND: visible over its own
tab, hidden the moment he looks elsewhere"*). **But that only fires ACROSS TABS.** Two components on
one page both satisfy `mine`, so neither is hidden. So the reproduction splits in two and the answer
decides whether anything is even broken:

| what he did | what the code predicts |
|---|---|
| summoned on components in **two different tabs** | the first is hidden by the declared tab-bound lifecycle, working as designed, and READING as replacement — the fix is a policy question about whether a summon should follow him |
| summoned on two components in **one tab** | nothing in this file hides either one, so the disappearance is **unexplained** and the cause is still unfound |

**That is the first build step**, and it is a question for him rather than a code read: which of the
two he actually did.

**The voice needs no new rule, because three already cover it and each is a line that exists:**

| moment | what already happens | why it is right for N |
|---|---|---|
| summon | `lease("claim", …)` at `:160` — *"it was just summoned: the user is looking at it"* | summoning IS an act of attention, so the newest summon taking the voice is the correct default, not a tiebreak to invent |
| focus | `lease("claim", …)` at `:247` / `:237` — *"the user is looking at it again"* | with several open, clicking into one is how he says which speaks. Already per-frame |
| dismiss | `lease("release", …)` at `:167`, keyed on the instance | dismissing one leaves the others' claims untouched, which is the claim's own second half |

So the voice rule is **the one he is looking at holds it**, and every line that implements it is
already written for the plural case. `voiceOf(spec)` also keeps `agent="*"` strips and non-chat
components outside the lease entirely, so widening frames does not widen what is arbitrated.

**What the design DOES owe, and the gap did not name it: geometry.** N overlays over one page can
land on top of each other — each is anchored to its own component, and two components close together
give two overlapping chats. Nothing in the lease or the frames book has an opinion about that. The
honest answer is that it is a placement question, not a lease question, and it should be settled when
the policy is removed rather than after he meets two stacked chats.

### What I did NOT check, named rather than assumed

- **The arbiter itself.** `lease()` POSTs to a service I did not open, so *"it grants to one claimant
  and supersedes on a new claim"* is read off the CALLERS' comments and the TTL churn note at `:137`,
  not off the arbiter's code. If it serializes differently, the summon-claims-immediately line is where
  that would show.
- **Whether two overlays can both be interactive at once** in the window — a frame/hit-testing
  question in the shell that the policy has never allowed anyone to find out.

**The claim stands unchanged** — both standing, each over its own anchor, dismissing either leaves the
other. **Its kind is silent, which reads contractual**, and **the blind pass did not run here**, so
the classification is OWED rather than decided.

<ontology label="G-176 — a second summon replaces the first instead of standing beside it" scope="project:autobot" at="1798574400000">

<uses ref="concept:system:gap" relationship="this document is one — his ask filed into the repo that owns the summon's one-overlay policy, so it survives the conversation that raised it"/>

</ontology>
