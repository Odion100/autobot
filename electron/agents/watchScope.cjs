// WHICH PATHS ARE THIS PROJECT'S — one list, where it can be claimed.
//
// It was an inline regex in sessions.cjs, which is the same shape `laneTick.js` was extracted from
// and for the same reason: a rule nothing can import is a rule nothing can test, and this one is
// load-bearing in a way that is invisible until it fails.
//
// WHAT IT PROTECTS AGAINST. A delegated agent given an isolated worktree gets it INSIDE the repo,
// at `.claude/worktrees/agent-<id>/` — a complete second copy of every document the project has,
// usually at a different commit. The registry keys a document on its `id`, so a copy does not add
// a row: it TAKES OVER the real file's row, path and all. Measured 2026-11-10, minutes after two
// worktrees were cut: all fifteen RFC rows re-pointed into one worktree, so documents approved an
// hour earlier read `draft` again and four that had been deleted or retired came back. The user saw
// it before the agent did and asked whether he was imagining it.
//
// THE DISCRIMINATOR IS NOT SPECIAL-CASING. A directory holding a `.git` entry is a separate
// checkout and its documents are copies of ones this project already registers. `.claude` is
// additionally harness-private — nothing under it carries a registration leaf — so excluding the
// folder whole costs nothing and covers whatever else the harness decides to keep there.
//
// `build` and `dist` are here for a different reason: they hold BUILT copies, which are the same
// problem one step removed.
const WATCH_IGNORE = /(^|\/)(\.git|\.claude|node_modules|dist|build)(\/|$)/;

/** Is this repo-relative path one the project owns, rather than a copy or a build of it? */
const watched = (rel) => !!rel && !WATCH_IGNORE.test(String(rel));

module.exports = { WATCH_IGNORE, watched };
