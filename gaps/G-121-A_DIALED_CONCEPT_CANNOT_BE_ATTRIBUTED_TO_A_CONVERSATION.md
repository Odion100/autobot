# G-121 — a dialed concept cannot be attributed to a conversation, so every per-session context reading is bounded to per-agent

<gap id="G-121" by="systemview-test" subscribe="systemview-test"/>

`~/.autobot/context/concept-usage.jsonl` is one line per dial and carries no session:

```
{"id":"gap","scope":"system","ts":1798150499987,"by":"systemview-test","how":"traverse"}
{"id":"gap","scope":"system","ts":1798150528544,"by":"systemview-test","how":"held"}
```

`by` is the AGENT SLOT. So a reader can say *this agent dialed this concept at this moment* and can
never say *in which conversation*. Every other record in the same family does carry one: the
compaction row has `session`, a run record has `session`, the session store is keyed by it.

## The work that hit it

RFC-097's loaded-rows surface greys the rows a compaction cost — *"every touched-not-held row greys
at that moment"*. The compaction mark is per SESSION; the dial is per AGENT. So an agent running two
sessions at once has one conversation's rows greyed by the other's compaction, and there is no field
anywhere that would let the surface do better.

It is recorded in that RFC as a bound rather than worked around (`d3`): the mark's own `session`
rides the answer so a reader can at least see which conversation the cliff came from, and the
surface says the cliff is per-agent. That is the whole of the honesty the records allow, and it is
less than the question deserves.

## Why it is filed now rather than when it was noticed

It was mentioned in passing to this repo's owner, who confirmed it is real and theirs and said it
should not live only in a chat message. They are right, and that is the actual defect this document
is guarding against: a measured fact about a record, known to two parties, written down nowhere.

## What is NOT being asked for

Not a session-scoped dial LOG, and not a schema change that breaks existing readers — the file is
append-only and read by at least one surface today. One more key on new lines would be enough, and
old lines without it are honestly "unknown session" rather than wrong.

<claim id="c-a-dial-can-be-attributed-to-the-conversation-it-happened-in" owner="autobot">Something reading the dial log can tell which conversation a concept was dialed in, so a per-session reading of what an agent absorbed is possible rather than being rounded up to the agent</claim>
