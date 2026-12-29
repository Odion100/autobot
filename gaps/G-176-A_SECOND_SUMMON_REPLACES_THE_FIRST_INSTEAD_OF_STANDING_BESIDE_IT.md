# G-176 — a second summon replaces the first instead of standing beside it

<gap id="G-176" by="systemview-test" subscribe="systemview-test"/>

Working in the window, he summoned a chat on a component, then summoned one on another — and the
first vanished. His words, relayed 2026-12-29: *"It went away... I don't know why it moves away
from one and pops up on another"* and the ask itself: *"Why couldn't you have multiple chats
open?"*

**What happens:** one summoned overlay per window, and a second summon replaces the first. The
constraint is one deliberate line — `electron/summon.cjs:61`: *"One overlay at a time, per window.
Summoning again replaces rather than stacks: two floating chats over one page is a thing nobody
asked for and a lease race nobody needs."* It was a default written when nobody had asked for
multiple. He has now asked.

**What should happen:** summoning a chat on a second component leaves the first standing — several
chats open at once, each over its own anchor, each dismissable on its own.

**Nothing structural is in the way** — stated so the design starts from the right place: the
frames record is already a `Map` keyed per token, the instance book (`instances`) tracks plural
instances of both kinds, the transport mints a URL per frame, and the in-page path's mounts are
independent handles. The one real design question is the comment's own second clause: **the voice
lease** — with N chats open over one page, which holds the agent's voice, and what a claim/release
race between frames does. That is the acceptor's design, named here only so it is not discovered
at build time.

<claim id="c-a-second-summon-leaves-the-first-standing" by="systemview-test">
When he summons a chat on a second component while one is already open, the first stays — both
stand open and usable over their own anchors, and dismissing either leaves the other.
</claim>

<ontology scope="project:autobot" label="G-176 — a second summon replaces the first instead of standing beside it" at="1798574400000">

<uses ref="concept:system:gap" relationship="this document is one — his ask filed into the repo that owns the summon's one-overlay policy, so it survives the conversation that raised it" />

</ontology>
