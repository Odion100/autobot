# Working across two trees — which process holds your change, and how to know it armed

One session routinely edits two repos — `~/autobot` and `~/Systemly/systemview` — and the code it
writes is executed by three long-lived processes that cache it differently. Nothing fails when you
get this wrong. The edit lands, the suite is green, and the running system goes on serving the old
code, so the next thing you report is about a world that does not exist yet.

This chapter is for the agent that works in both trees. It answers three questions in order: which
process holds what you just wrote, how to arm it, and — the half that is usually skipped — how to
tell the arming actually took.

## The arming table — every path, across both repos

| you edited | held by | arms on |
|---|---|---|
| `systemview/src/` | the served bundle | a **build**, and nothing else. The window self-updates: `src/App.js` polls the served js/css hashes and swaps itself — but it HOLDS the swap until the tab is hidden or 90s idle. A fresh build not appearing in a window somebody is using is the hold WORKING |
| `systemview/api/`, `systemview/cli/` | the **hub** | a **hub restart**. A plain `node` process, no nodemon — the edit sits unread until the PID is replaced |
| `autobot/electron/*.cjs` | the **shell** | a **shell restart**. Nothing short of it. Node caches the module at boot, and that includes MCP tool definitions, tool DESCRIPTIONS, capability grants, and the event vocabulary a hook can be written against |
| `systemview/src/components/` (the `<sv-*>` library) | the consuming shell's vendor copy | a **component build AND an install**, because both outputs are gitignored: `yarn build:components` in systemview writes `components.build/` + `catalogue.json`, then `npm run ui:components` in autobot copies it to `electron/ui/vendor/sv-components`. A clean checkout has no components until it runs |
| `autobot/electron/ui/` (the chrome) | the shell's renderer | `npm run ui:build` then reload — or `npm run ui:dev` for hot reload |
| `~/.autobot/*.json` (apps, agents, projects) | nothing — re-read live | **immediately**. This row is why registering an app takes effect at once while a capability change in `capabilities.cjs` does not |

## The two restarts are independent, and only one of them is cheap

**Restarting the shell does NOT restart the hub.** `apps/launcher.cjs` health-checks the port before
spawning, so it ADOPTS a live hub rather than replacing it. So "I restarted everything" is usually
one restart, and the `api/` change is still unread.

A hub restart is the agent's (see below). A shell restart closes the windows somebody is working in,
which is why it is asked for rather than taken — and why three `electron/` changes can sit dormant
behind one press.

**And the freeze reaches context, not only code.** The layers composed into an agent session —
presence, the system context, the agent doc, the CLAUDE.md stack — are assembled once when the
session opens. Editing any of them changes nothing for a session already running, and a compaction
does not help. A re-init does.

## Restarting the hub — every clause here was learned by getting it wrong

```
cd ~/autobot && /usr/local/bin/systemview stop
cd ~/autobot && /usr/local/bin/systemview start 3000
```

- **The absolute path, always.** Two `systemview` binaries are on PATH, and bare `systemview`
  resolves to a stale nvm global whose `start` only ATTACHES: it prints *"the hub is not running;
  the IDE hosts it"*, exits, and hosts nothing. `/usr/local/bin/systemview` is the symlink to this
  repo's `cli/index.js`, and it is the one the shell itself launches.
- **From `~/autobot`, because the cwd is load-bearing** — see the next section. Started from the
  systemview repo, the chat rooms buffer into a different store, silently.
- **`stop` first — and if you reach for `nohup` instead, kill the LISTENER.** Two notes disagreed
  here and the reconciliation is the useful part: *without* a kill, the new process cannot bind 3000
  and dies silently while the old one keeps serving — but `kill <listener pid>` plus
  `nohup /usr/local/bin/systemview start 3000 &` does work, measured four times on 2026-12-27, each
  serving new code within seconds, and one such hub survived a full shell restart. The cost is
  parentage: `nohup` reparents it to pid 1, outside the harness's supervision. **So prefer `stop`
  because the shell's hub has the durable parent, use the kill-plus-nohup when you are mid-change,
  and never `pkill`** — which is how the wrong process gets killed (see the `lsof` clause below).
- **`stop` prints a wall of ECONNREFUSED and that is not a failure.** It is the stop command's own
  client failing to reconnect *after* the shutdown succeeded. It ends with "shutdown successful"
  and exit 0.
- **Never `lsof -ti :3000 | head -1`.** That lists every process holding a socket on the port,
  CLIENTS INCLUDED, and the first row is often the Electron shell's own network helper — killing it
  leaves the real hub serving while the new start idles, unable to bind. If you must find it by
  port: `lsof -nP -iTCP:3000 -sTCP:LISTEN -t`.

**Hesitating is not caution here.** Restarting the hub is the agent's to do; telling the connected
sessions discharges the courtesy, waiting does not. Measured 2026-12-02: a finished deliverable sat
inert for a day on the reasoning that other agents were connected — and the restart, when it finally
happened, revealed that the module being protected had never served a single call. The restart was
the only instrument that could show that, so the day of waiting was a day of not finding it.

## The hub's rooms live in the directory it was LAUNCHED from

`Chats.dirFor()` is `process.cwd()/.systemview/chats`, read at module load — so every hub-side room,
drain cursor, visitor file and buffered outbox lives under the launch directory, which for the
shell-started hub is `~/autobot/.systemview/chats`. The systemview repo's own `.systemview/chats`
holds something else entirely (57 files against 30, measured 2026-10-19).

Two separate bugs came from assuming the repo: a flush fixture wrote its outbox where the hub never
looks (`moved: 0, served: true`), and a cleanup aimed at the repo left probe rooms behind in the
real directory.

**So check the process rather than reasoning about the path:**

```
lsof -a -p $(pgrep -f "systemview start") -d cwd
```

## Every path after a `cd` is relative to somewhere else

A `cd` PERSISTS across the rest of a compound command, and a failed one does not reliably stop the
chain. Both halves of that have cost real work, and the quieter half has no destruction in it at all.

- **The write failure, 2026-10-19.** `cd <renamed-worktree> && git reset --hard && … && git add -A
  && git commit` ran with a stale directory name: the `cd` failed, a heredoc broke the `&&` chain,
  and the add-and-commit executed in the owner's repo — committing 41 files of somebody's
  uncommitted work under another message. (Recovery is `git reset --mixed HEAD~1`, never `--soft`,
  when the files were unstaged. And renaming a branch does not rename its worktree directory.)
- **The read failure, 2026-11-06.** `cd ~/other && git log` followed later in the same command by
  another `git log` answers about `~/other` both times. Autobot's commits were published as
  systemview's, with the second half labelled "systemview side".
- **And it is not a git problem, which is the sharpest instance.** 2026-11-08:
  `cd ~/autobot && node … && grep -c state=met RFCs/RFC-078*.md` answered `met: 0 of` — the glob ran
  in autobot, where that file does not exist, and a 38-claim document was nearly reported as having
  lost every mark. It happened twice in one session.

**So: pass absolute paths, or `git -C <tree>`.** The rule is not about destructive commands. It is
that a wrong path becomes an ERROR instead of a confident answer about nowhere.

## How to tell the arming took — the half that gets skipped

An arming you did not verify is an arming you are about to cite as evidence.

| question | the reading |
|---|---|
| is the hub running my `api/` change? | **ask `armed`, do not read `ps`** — `Agent.armed({projectCode, paths})` is a purpose-built door (`api/armed.js`) that compares the hub's start against the commits touching the paths you name |
| is this the right hub at all? | `lsof -a -p <pid> -d cwd` must say `~/autobot`, and `ps -o ppid= -p <pid>` should not be 1 |
| did the shell pick up my `electron/` change? | the boot time against the commit — and better, ask a door for something only the new code can answer |
| did the component install land? | `catalogue.json` lists the new tag, and the tag appears in one of the `chunk-*.js` files `lib.entry.js` imports — not in `lib.entry.js` itself, which is a thin re-export |
| did the bundle swap? | gate on the ARTIFACT (`ls build.next/static/js/main.*.js`), never on a pipeline's exit status — a pipeline's status is the pager's, and that has shipped a window with no JS |

### Using `armed` without being misled by it

**SCOPE IT, OR THE VERDICT IS ABOUT THE WHOLE REPO**, and read `outside` beside `live`:
`outside.commits` / `uncommitted` / `unknown` are what your scope excluded, so nothing shrinks in
silence — and an `unknown` (a commit with no file list) BLOCKS `live` rather than reading as a no.
Two more things it will not tell you unless you know them: **no baseline is a REFUSAL, not a zero**,
and it compares COMMITTER times, so an `--amend` after a restart makes a commit read newer than a hub
running its exact bytes. Amend before, never after. **It answers for `api/`, `cli/` and
`testing-utilities/` — the `electron/` half is unbuilt**, so the shell still needs its boot time and
a probed door.

**And the strongest reading of all is not a timestamp — it is asking a door for something only the new
code can produce.** A response string the old branch cannot emit is positive evidence the new branch
ran, where a PID dance is circumstantial. After any restart, probe a door rather than trusting the
restart.

**One disagreement this chapter resolves rather than inherits.** Two notes prescribe
`node ~/Systemly/systemview/cli/index.js start 3000` where this chapter says
`/usr/local/bin/systemview`. They are the same code: that symlink resolves to
`~/.config/yarn/link/systemview/cli/index.js`, which is this repo. The thing both are warning about
is the BARE name — nvm's copy sits first on an agent's PATH, and `which -a systemview` prints it
above the working one.

**And a live read is not a check on host-side code you just changed.** Reading
`~/.autobot/documents.json` tests whatever the shell loaded at boot, not your edit — and your own
writes make it worse, because they re-derive through the stale module. Measured 2026-10-28: marking
claims drove a document's registry row BACKWARDS to the exact defect the change had just fixed,
while a fresh derive in a new node process gave the right answer.

## Say which restart AT THE MOMENT you write into that layer

Not when the work is finished. Measured 2026-10-19: twice in one session somebody pressed a surface,
got nothing, and asked whether a restart was needed — both times the answer was yes, and both times
the `electron/` write had happened several steps earlier without being mentioned. *"So when were you
gonna call out the shell restart?"*

An arming requirement announced after somebody has already tried the thing is a debugging session
they paid for.

<ontology scope="project:autobot" label="Working across two trees" at="1798550000000">

<uses ref="concept:agent:systemview-test:the-hub" relationship="the chapter's second and third sections ARE this concept's mechanism written out — the restart flow, the cwd that decides where rooms live, and the readings that tell a right hub from a wrong one" />
<uses ref="concept:agent:systemview-test:the-window" relationship="the first row of the arming table: a build is the only thing that puts code in there, and the swap HOLDS until it costs him nothing — which is why a stale-looking window is usually the design working" />
<uses ref="concept:agent:systemview-test:the-shared-tree" relationship="why this chapter is about two trees rather than one path: several sessions write these repos at once, so a command whose cwd slipped lands in work that is not the subject of the commit" />
<uses ref="corpus:autobot-docs:verification.md#And the surface can lie about WHICH CODE it is running" relationship="the consequence the verify section rests on — a live read tests what the shell loaded at boot, so it cannot be cited as evidence for host-side code you just wrote" />

</ontology>
