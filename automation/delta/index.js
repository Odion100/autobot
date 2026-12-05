// RFC-084 slice 6 — feedback and replay, engine-side.
//
// withDelta wraps ONE action with the page observer: the isolated change the command caused IS
// the result payload, and "nothing changed" is a first-class answer (a dead button, a wrong
// element). diffDeltas is replay's whole assertion engine: the recorded delta from the first
// run is the expected delta on replay, and a diff of diffs is divergence detection with no
// hand-written assertions.

// A short settle lets the MutationObserver's microtasks and the page's own handlers land
// before harvest — collecting synchronously under-reports the change a click caused.
export async function withDelta(driver, action, { settleMs = 120 } = {}) {
  await driver.observeMutations({ mode: "start" });
  const result = await action();
  await new Promise((r) => setTimeout(r, settleMs));
  let delta;
  try {
    delta = await driver.observeMutations({ mode: "collect" });
  } catch (err) {
    // A DESTROYED CONTEXT IS THE DELTA. The action navigated (or spawned the tab we now
    // follow) and took the observer with it — that is the biggest change a page can report,
    // not a failure. Measured 2026-12-05: a search-button click surfaced as a 500 while the
    // results page it caused sat right there.
    if (/context was destroyed|navigation|Target closed|detached/i.test(err.message || ""))
      return {
        result,
        delta: {
          changed: true,
          navigated: true,
          url: typeof driver.url === "function" ? driver.url() : null,
          signatures: {},
          added: [],
          removed: [],
          mutationCount: 0,
        },
      };
    throw err;
  }
  return { result, delta: summarize(delta) };
}

// The comparable form of a delta: counts by mutation signature, plus the texts that appeared
// and disappeared. Compact enough to store on a recording, stable enough to diff.
export function summarize(raw) {
  if (!raw) return { changed: false, signatures: {}, added: [], removed: [] };
  const signatures = {};
  const added = [];
  const removed = [];
  for (const m of raw.mutations || []) {
    let sig = m.type;
    if (m.type === "attributes") sig = `attributes:${m.attribute}`;
    if (m.type === "childList") {
      for (const a of m.added || []) if (a.text) added.push(a.text);
      for (const r of m.removed || []) if (r.text) removed.push(r.text);
    }
    if (m.type === "characterData" && m.text) added.push(m.text);
    signatures[sig] = (signatures[sig] || 0) + 1;
  }
  return {
    changed: !!raw.changed,
    url: raw.url,
    signatures,
    added,
    removed,
    mutationCount: (raw.mutations || []).length,
  };
}

// The diff of diffs. Structural, deliberately tolerant of noise: what it holds you to is
// WHETHER the page changed, WHICH KINDS of change happened, and what text appeared/vanished —
// not mutation counts, which jitter run to run.
export function diffDeltas(expected, actual) {
  const divergences = [];

  if (!!expected.changed !== !!actual.changed)
    divergences.push({
      kind: "changed",
      expected: expected.changed,
      actual: actual.changed,
      says: expected.changed
        ? "the recorded run changed the page here; this run changed nothing"
        : "the recorded run changed nothing here; this run changed the page",
    });

  const expectedKinds = Object.keys(expected.signatures || {});
  const actualKinds = new Set(Object.keys(actual.signatures || {}));
  for (const kind of expectedKinds)
    if (!actualKinds.has(kind))
      divergences.push({ kind: "missing-mutation", signature: kind });

  const actualAdded = new Set(actual.added || []);
  for (const text of expected.added || [])
    if (!actualAdded.has(text))
      divergences.push({ kind: "missing-text", text });

  return { diverged: divergences.length > 0, divergences };
}

// Replay a recording against the live engine: re-run each step, diff each live delta against
// the recorded one. The recording IS the regression test.
export async function replay(engine, recording, { settleMs } = {}) {
  const steps = [];
  for (const step of recording) {
    if (step.verb === "goto") {
      await engine.goto(step.url);
      steps.push({ verb: "goto", url: step.url, diverged: false });
      continue;
    }
    let live;
    try {
      live =
        step.verb === "click"
          ? await engine.click(step.target, { settleMs })
          : step.verb === "hover"
            ? await engine.hover(step.target, { settleMs })
            : step.verb === "press"
              ? await engine.press(step.key, { settleMs })
              : await engine.type(step.target, step.text, { settleMs });
    } catch (err) {
      steps.push({ verb: step.verb, target: step.target, diverged: true, error: err.message });
      continue;
    }
    const { diverged, divergences } = diffDeltas(step.delta, live.delta);
    steps.push({ verb: step.verb, target: step.target, diverged, divergences });
  }
  return { steps, diverged: steps.some((s) => s.diverged) };
}
