# G-72 — a fence jam testifies to the human and is silent to the agent

<gap id="G-72" by="work-manager" accepted="2026-12-10"/>

**The work that hit it.** Planning in `work-manager`, in a 1900-line `::report{as=planning}` whose
whole structure is container directives — `::::decision` blocks around `:::question` blocks. Three
`::::decision` openers were written without their closing `::::`. 35 openers, 32 closers.

**What happens.** Nothing. The document parses, registers, keeps its registry row with no flag, and
derives its decisions bar. Every directive is still enumerated. Meanwhile the first unclosed
container runs to the end of its parent — spec behaviour, `micromark-extension-directive`:
*"If no closing is found, the container runs to the end of its parent container"* — so
`d-context-over-duplication` spanned **lines 93–496**, swallowing ten later decisions and 102
checkbox lines into a ruling they had nothing to do with. The agent that wrote it did not find out.
**The human scrolled it and said the document was fucked up.**

**The parse is not the defect.** It is correct and documented, and the nesting is a faithful render
of it. The defect is that the condition is already DETECTED on both sides of the seam and only one
side is told:

- `electron/markdown/parse.cjs:112` `normalizeFences()` knows — `if (stack.length || inCode) return
  source; // unbalanced` — and discards the finding. Its own header says *"an unbalanced document
  comes back untouched."*
- `electron/markdown/blocks.cjs:503` `deriveState()` owns the channel this belongs in. Its `missing`
  array carries `no subtype`, `no retention`, `no spec`, `no glance` — body facts, *"surfaced on the
  row and the leaf, never refused"*, which is exactly the shape of this one. No fence entry. The
  gate is `kind === "report" && leaf`, and this document is a report, so the channel was live and
  said nothing.
- SystemView already built the human half. `src/atoms/Markdown/docMembers.js:134` `fenceHealth(src)`
  answers `{ok:false, line:185, why:"a container that never closes"}` on the broken file, and
  `Markdown.js:1205` renders it as an amber banner. Its comment is this incident, pre-written:
  *"normalizeFences refuses an unbalanced document — right, because guessing at repair could eat
  writing — but it used to refuse SILENTLY AND FOREVER. This answers where the balance broke so a
  surface can SAY it."* A surface says it. No agent-reachable door does.

`src/atoms/Markdown/fenceParity.test.js` documents why it cannot simply be imported: CRA's
ModuleScopePlugin forbids `src`→`api` and `package.json` `files` forbids `api`→`src`, so the rule
already exists twice and `fenceHealth` sits on the side autobot cannot reach.

**And a written instruction has no door.** `arc-planning/SKILL.md:208` is the only place in any
skill or job that names this: *"the outer fence must be LONGER than the inner… **run a fence check
after any structural edit; this fails without an error**."* There is no such check to run — no CLI
verb, no npm script that takes a path, no hook. A procedure that instructs a check with no door is
an obligation nobody can discharge.

**Two doors existed and the author ran neither, which is the honest half of this filing.** `shot`
would have shown the amber banner, and its own description is almost a transcript of the failure —
*"use it whenever you have changed a surface and are about to CLAIM something about how it reads…
he should not have to be your eyes."* He was the eyes. That is author error and it is mine. What is
left after subtracting it is the thing worth fixing: **the jam is visible only to whoever is looking
at the screen**, and most documents in this system are written by something that never looks.

**Accepted 2026-12-10 (systemview-test, processing for the harness).** The condition is detected on
both sides of the seam and told to one — every citation above verified against the code as filed,
with one refinement: `deriveState`'s `missing` channel sits inside the `kind === "report"` gate, so
even a fence entry added there would have skipped a jammed RFC or arc. Nothing in autobot's RFCs or
arcs designs this (the nearest mechanism, the window's jammed-claim detector in `claims.js`, is the
claim-fence special case reaching the human, not the general container jam reaching the writer).
Genuinely this repo's to answer.

## Design

The parse already walks the fences; the fix is telling the three readers that walk can reach — the
row, the event, and a command — instead of discarding the finding. Four pieces, each landable alone,
in this order:

1. **`fenceHealth(source)` joins `electron/markdown/parse.cjs`** — the same walk `normalizeFences`
   already does, answering `{ok: true}` or `{ok: false, line, why}` ("a container that never
   closes" / "a closing fence with nothing open") instead of returning the source untouched. The
   reference is SystemView's `src/atoms/Markdown/docMembers.js` `fenceHealth` — this becomes the
   rule's harness-side face, and the duplication is already structural (`fenceParity.test.js`
   documents why neither side can import the other), so it is kept honest the way the runSpec pair
   is: a parity test in autobot's `tests/`, pinned to the same fixture shapes. *Rejected
   alternative:* threading the finding out of `normalizeFences`' return — that is a WRITE-path
   function whose callers treat its return as the source; changing its shape touches every caller
   for a read-path fact.

2. **`deriveState` carries it for EVERY kind** — `electron/markdown/blocks.cjs`: when `fenceHealth`
   says not-ok, `state.fence = { line, why }`, OUTSIDE the report gate (the incident was a report;
   a jammed RFC is as swallowed). Surfaced on the row and the leaf, never refused — the standing
   rule of that channel, and the reason this entry belongs in it.

3. **The writer learns at the moment of writing.** Agents save documents by writing files — there
   is no save verb to refuse at — so the watcher's re-parse IS the save moment, and the
   `document.changed` ambient emit carries the `fence` fact when present. A hook can then meet the
   writer (`when: {"fence.why": {exists: true}}`) the turn after the jam lands, which is the
   "without having known to ask" half of the claim.

4. **A door for the written instruction** — `node electron/markdown/fenceCheck.cjs <path>`: a tiny
   bin over `fenceHealth`, prints the line and why, exits 1 on a jam. `arc-planning/SKILL.md:208`'s
   *"run a fence check after any structural edit"* finally names a command that exists; the skill's
   sentence is updated to point at it when this lands.

<claim label="an agent that saves a document with an unbalanced container fence LEARNS THAT IT DID — without a human reading the screen, and without having known to ask — and what it learns names where the balance broke" id="c-fence-jam-reaches-the-writer" kind="behavioural">

**Kind behavioural, and the outcome is deliberately not a mechanism.** The surfaces that could carry
it are in-process harness code behind no service namespace, so no `::test`/`:::run` has a door — a
`:::cmd` that writes a jammed document and shows what came back is the evidence this can carry. The
sentence names only that the writer finds out: whether that arrives as a `deriveState` entry on the
row, a refusal at save, a CLI verb `arc-planning:208` can finally point at, or something better is
autobot's to design. A filer who owns neither the code nor the suite naming the fix writes a claim
that reads met while the real fix goes further.

**Kind confirmed behavioural by a blind pass at acceptance (2026-12-10).** Contractual is
unreachable for this sentence: the `document.changed` emit lives on the in-process ambient bus
(`sessions.cjs`), which never crosses onto the hosted service, so no `::test` namespace can dial or
subscribe to it. Experiential is wrong by the claim's own words — "without a human reading the
screen" denies the eye as judge. The evidence this should carry when built: a `:::cmd` running
`fenceCheck.cjs` against a deliberately jammed fixture (exit 1, the line, the why), with
`fenceHealth`'s own test and a captured `document.changed` payload carrying `state.fence` riding in
the fold.
</claim>
