// Test doors — RFC-084's claims walk. Every method here is TRANSCRIPTION: it calls the real
// function with the caller's inputs and hands back what it saw, deciding nothing. The subjects
// are plain in-process functions (the nudge arithmetic, the loop-context composition, the
// front-matter reader) — no wire of their own, so a door is the honest rung for them.
import { createRequire } from "module";
import { writeFileSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const require = createRequire(import.meta.url);
const nudge = require("../../electron/agents/nudge.cjs");
const loopContext = require("../../electron/agents/loopContext.cjs");
const runConfig = require("../../electron/agents/runConfig.cjs");

export default {
  // The nudge decision, with the caller's runs and clocks — pickNudge is pure on its inputs.
  async pickNudge({ runs = [], session = "", quietMin = 0, now, settings } = {}) {
    const picked = nudge.pickNudge({
      runs,
      session,
      quietMin,
      now: now || Date.now(),
      settings: nudge.normalizeSettings(settings || {}),
    });
    return { nudged: !!picked, source: picked ? picked.run.source : null };
  },

  // The front-matter settings reader, against a document written from the caller's text.
  async runConfigFor({ frontMatter = "" } = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), "spec-rc-"));
    const file = path.join(dir, "SKILL.md");
    writeFileSync(file, `---\n${frontMatter}\n---\n# spec fixture\n`);
    return runConfig.configFor("skill:spec-fixture", { file });
  },

  // The loop-context composition: the caller's domain context + declared types → the standing
  // block, exactly as the loop would deliver it.
  async renderLoopContext({ ctx, types = ["domain"] } = {}) {
    const block = loopContext.renderBlock(ctx || {}, types);
    return { block, standing: block.length > 0 };
  },

  // The objective reminder over the caller's runs — the per-turn line that names the step.
  async objectiveReminder({ runs = [], remind = true } = {}) {
    const block = loopContext.objectiveReminder(runs, () => ({ remindAtObjectives: remind }));
    return { block, fires: block.length > 0 };
  },
};
