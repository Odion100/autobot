# G-50 — assign's self-refusal is bypassed during an identity rename

<gap id="G-50" by="systemview-test" subscribe="systemview-test"/>

The `assign` verb refuses a self-assign — *"assigning to yourself is `set`, not `assign`"* — by a
plain string equality: `if (target === me)` at `electron/agents/worklist.cjs:1431`, where `me =
identity.slot` is **frozen at session spawn** (`sessions.cjs:3205`, `slot: agent ? agent.id :
s.projectCode`, closed over and never re-read from tool args). The guard holds only while the
caller's spawn-time slot equals its current effective identity — and a rename is exactly the window
where those two diverge.

**Measured 2026-12-06 (manager-a8, mid-session `manager`→`work-manager`).** After migrating her own
slot across every locus, she assigned a one-item run to `work-manager` to check the self-refusal
still bit. It did not: her live session's `me` was still the old `manager` (frozen at spawn), the
`target` was the new `work-manager`, `target !== me`, so the guard passed and a `correction:` run —
`rmxco0hfu0m` — was created on `work-manager`, which is the same agent. A self-assign laundered
through the rename window. She abandons it with an account at relaunch; the hole is that the verb
created it at all.

The class is wider than rename: any transient divergence between a caller's spawn-time slot and its
current effective slot defeats a frozen-identity equality check. Rename is the known, concrete
instance.

## What a fix must achieve (outcomes, not mechanism)

- A caller cannot open a `correction:` run that is in fact a self-assign, even when its own
  identity is mid-migration — the run `rmxco0hfu0m` would never have been created.
- The honest refusal still fires for the real case (assigning to a genuinely different agent still
  works, and a true self-assign is still told to use `set`).

## Where the fix lives, and the judgment it needs first

`electron/agents/worklist.cjs:1431` (the equality) reading `identity.slot` from `sessions.cjs:3205`
(the frozen caller identity). A fix would resolve `me` and `target` through the SAME lens — e.g.
canonicalising both against the definitions registry so an alias/old-name resolves to the current
identity before the equality — but during a rename window the old id has been removed and the new
one exists, so a naive lookup of `me` (old) may not resolve while `target` (new) does, which is its
own trap.

**So the first question is whether this is worth closing or accepting as a rename-window artifact.**
Renames are rare, deliberate, single-operator events, and the junk run is self-correcting (abandoned
at relaunch). The cheaper win manager-a8 actually asked for is a **probe**: a way to assert the
self-refusal gate holds under normal identity, so a regression in it is caught without needing a
live rename to surface it. Decide that trade before building the canonicalisation.
