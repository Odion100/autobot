# G-52 — the `idle` delivery moment cannot be written through the verb

::gap{id=G-52 by=work-manager subscribe=autobot}

**Terms**

- **the three moments** — a hook's `deliver`: `now` (beside the action), `turn-end` (the turn's
  edge), `idle` (when the session goes genuinely quiet). `deliverAt` in
  `electron/agents/hooks.cjs:388` is the reader.
- **the verb** — `hooksWrite`, the only door an agent has for authoring a hook.

**`idle` is a real, deliberate, implemented third moment, and the verb refuses to write it.**

The comment above `deliverAt` argues for it at length and quotes him on it — *"I knew what I was
doing with idle and if you missed the event, that was okay. That's still a valid thing. But deferring
it is also a valid thing."* — and states the distinction it exists for: a `when` of
`{quietMin: {gte: 10}}` **drops** a match that arrives while you are busy; `deliver: idle` **keeps**
it and hands it over when the quiet comes. *"It is a SCHEDULE, NOT A FILTER."* `deliverAt` accepts
all three values (`hooks.cjs:390`).

**The ambient field documentation tells the author to use it.** `hooks.cjs:148`, printed by
`hooksList` on every call, on `quietMin`: *"It FILTERS: a match arriving mid-turn is dropped, not
held. To hold one until the quiet comes, set the hook's `deliver` to `idle`."*

**`hooksWrite` then refuses that exact value**, and its message says only two exist
(`electron/agents/context.cjs:1745`):

> `deliver` is "now" or "turn-end". Leave it off unless the default for <event> is wrong — hooksList
> prints what each hook resolves to.

## Measured

**2026-12-07, work-manager.** Authoring `closed-run-is-a-skill-candidate` — a `run.finished` hook
pointing at `skill-maintenance`'s growth half, which reads an agent's own closed runs and is
precisely the kind of reflective pass that should not land at the edge of the turn that just closed
the run. `deliver: "idle"` was the correct moment, it was refused by the message above, and the hook
is on disk resolving `turn-end` instead. The hook file says so in its own note.

**One more thing read in the code and deliberately NOT tested.** The hook FILE loader reads
`String(meta.deliver || "").trim()` with no allow-list (`hooks.cjs:504`), so a hand-written hook file
would carry `deliver: idle` straight to `deliverAt`, which accepts it. If that is right, the
capability's availability depends on which door the author came through — and the verb is the only
door an agent has. **It is unverified on purpose:** testing it means hand-editing a hook file to get
around a refusal, which is the one move this role may not make. Verify it from the owning side.

## What has to become true

::::claim[a hook author can choose the `idle` delivery moment through the verb, and the hook reads back as delivering at idle]{id=g1 kind=behavioural}

```
hooksWrite({ name: "<a throwaway>", on: "idle", do: "skill:<any>", deliver: "idle", rate: "once-per-day" })
hooksList()   # the row says delivered idle
```

:::cmd
grep -n 'deliver\` is' ~/autobot/electron/agents/context.cjs
:::
::::

**`kind=behavioural` is declared and not left to silence, deliberately.** The check is an agent
calling a verb and reading the answer back, which is the behavioural tier's own proof. Silence here
would read `contractual`, and a contractual claim owes a `::test` or `:::run` — so an undeclared
claim resting on a `:::cmd` reads met and `no spec` at once, with nothing able to resolve it. If the
validator gets a unit door, re-declare this contractual and point the claim at that instead.

## The judgment that is NOT mine

Whether `idle` should be writable through the verb at all, or whether the refusal is a deliberate
narrowing that the field documentation simply never caught up with. Both readings fit the code. If it
is the second, the fix is one sentence in `hooks.cjs:148` rather than one value in `context.cjs:1745`
— and that is a smaller change than this document assumes.

What is NOT open: the two surfaces disagree today, and an author following the documented advice gets
a refusal that tells them the feature does not exist.
