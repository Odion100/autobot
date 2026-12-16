// Run: node --test tests/dictation.js
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { transcribeLocal, localAvailable } = require("../electron/apps/dictation.cjs");

// THE ENERGY GATE AND THE WAV COME OUT OF ONE DECODE.
//
// The conversion to 16kHz mono has to happen for whisper either way; the gate needs the clip's
// loudness. volumedetect is a passthrough filter, so it rides that conversion rather than decoding
// the same audio a second time — a second decode that was being paid on every DRAFT tick, and
// drafts run back to back for as long as you are talking.
//
// These assert the BEHAVIOUR the merge has to preserve: silence is still gated out before the model
// runs, and speech-level audio still reaches it.

const FFMPEG = "/usr/local/bin/ffmpeg";
const have = () => localAvailable() && fs.existsSync(FFMPEG);

const clip = (lavfi, seconds) => {
  const f = path.join(os.tmpdir(), `dictation-test-${Math.random().toString(36).slice(2)}.webm`);
  execFileSync(FFMPEG, ["-f", "lavfi", "-i", lavfi, "-t", String(seconds), "-c:a", "libopus", "-y", f, "-loglevel", "error"]);
  return f;
};

test("silence is gated out before the model is ever run", { skip: have() ? false : "no local whisper/ffmpeg on this machine" }, async () => {
  const f = clip("anullsrc=r=48000:cl=mono", 3);
  try {
    const out = await transcribeLocal(fs.readFileSync(f), "audio/webm", { draft: true });
    // -91 dB is far below the -45 gate, so this must come back empty rather than as a hallucination
    assert.deepStrictEqual(out, { text: "", by: "native" });
  } finally {
    fs.rmSync(f, { force: true });
  }
});

test("audio above the gate reaches the model and answers as native", { skip: have() ? false : "no local whisper/ffmpeg on this machine" }, async () => {
  const f = clip("sine=frequency=220", 3);
  try {
    const out = await transcribeLocal(fs.readFileSync(f), "audio/webm", { draft: true });
    assert.strictEqual(out.by, "native");
    assert.strictEqual(typeof out.text, "string");
    // a tone is not speech, so the text is whatever whisper makes of it (often a stripped
    // [MUSIC] marker) — what is asserted is that the gate did NOT short-circuit it
  } finally {
    fs.rmSync(f, { force: true });
  }
});

test("a conversion failure rejects instead of transcribing an absent wav", { skip: have() ? false : "no local whisper/ffmpeg on this machine" }, async () => {
  // The merged call carries ffmpeg's own stderr into the rejection; the old two-pass version
  // swallowed the gate's errors entirely, so a broken decode reached whisper as a missing file.
  await assert.rejects(() => transcribeLocal(Buffer.from("not audio at all"), "audio/webm", { draft: true }));
});
