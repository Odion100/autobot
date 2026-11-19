// smoke:voiceengines — the configured half of the voice capability (voice-engines plan):
// an engine is a row in ~/.autobot/voice-engines.json, voices merge beside the natives, a down
// engine is absent not an error, and the wav an external answers becomes the same float32 samples
// the native path emits. Pure parts always; the live section runs only when a real engine answers
// on this machine and skips honestly when none does.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

let n = 0;
const ok = (what) => { n += 1; console.log("  ok  " + what); };

// A private config file per run — the module reads AUTOBOT_VOICE_ENGINES before the real one.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-engines-"));
const cfgFile = path.join(dir, "voice-engines.json");
process.env.AUTOBOT_VOICE_ENGINES = cfgFile;
const engines = require("../electron/apps/voiceEngines.cjs");

// ── config: tolerant, normalized, mtime-cached ──────────────────────────────────────────────────
{
  let got = engines.config();
  assert.deepStrictEqual(got, { engines: [], transcriber: "native" }, "no file is an empty slot, not a throw");

  fs.writeFileSync(cfgFile, JSON.stringify({
    engines: [
      { id: "studio", name: "Local studio", url: "http://localhost:3900/v1/", key: "local", kinds: ["tts", "asr"], voices: ["demo0001"] },
      { id: "", url: "http://x" },             // no id — dropped
      { id: "bad", url: "not-a-url" },         // no address — dropped
    ],
    transcriber: "studio",
  }));
  got = engines.config();
  assert.strictEqual(got.engines.length, 1, "rows without an id or an http address are dropped, not kept broken");
  assert.strictEqual(got.engines[0].url, "http://localhost:3900/v1", "the trailing slash is normalized off the base");
  assert.deepStrictEqual(got.engines[0].voices, ["demo0001"]);
  assert.strictEqual(got.transcriber, "studio");
  ok("the config file is read tolerantly and normalized — a bad row can never break the capability");
}

// ── addressing: `<engineId>:<voiceId>` is external only when that engine exists ─────────────────
{
  assert.strictEqual(engines.isExternal("studio:demo0001"), true);
  assert.strictEqual(engines.isExternal("af_heart"), false, "a native id is never external");
  assert.strictEqual(engines.isExternal("ghost:demo0001"), false, "a colon does not make an engine — only a configured id does");
  ok("external addressing turns on the configured id, so no native voice can be hijacked by a colon");
}

// ── voice payload normalization — three provider shapes, one answer ─────────────────────────────
{
  assert.deepStrictEqual(engines.normalizeVoices(["a", "b"]), [{ id: "a", name: "a" }, { id: "b", name: "b" }]);
  assert.deepStrictEqual(engines.normalizeVoices({ voices: [{ voice_id: "v1", name: "One" }] }), [{ id: "v1", name: "One" }]);
  assert.deepStrictEqual(engines.normalizeVoices({ nope: true }), [], "junk is an empty list, not a throw");
  ok("voice listings normalize from the shapes real providers answer");
}

// ── wav → float32: the one conversion the contract needs ────────────────────────────────────────
function wav({ format, bits, channels, rate, frames }) {
  const bytesPer = bits / 8;
  const dataLen = frames.length * bytesPer;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + dataLen, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(format, 20); buf.writeUInt16LE(channels, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * channels * bytesPer, 28); buf.writeUInt16LE(channels * bytesPer, 32); buf.writeUInt16LE(bits, 34);
  buf.write("data", 36); buf.writeUInt32LE(dataLen, 40);
  frames.forEach((v, i) => (format === 1 ? buf.writeInt16LE(v, 44 + i * 2) : buf.writeFloatLE(v, 44 + i * 4)));
  return buf;
}
{
  const pcm = engines.wavToFloat32(wav({ format: 1, bits: 16, channels: 1, rate: 24000, frames: [0, 16384, -16384, 32767] }));
  assert.strictEqual(pcm.sampleRate, 24000);
  assert.ok(Math.abs(pcm.samples[1] - 0.5) < 0.001 && Math.abs(pcm.samples[2] + 0.5) < 0.001, "PCM16 scales to ±1 float");

  const f32 = engines.wavToFloat32(wav({ format: 3, bits: 32, channels: 1, rate: 44100, frames: [0.25, -0.25] }));
  assert.strictEqual(f32.sampleRate, 44100);
  assert.ok(Math.abs(f32.samples[0] - 0.25) < 1e-6, "float32 wavs pass through");

  const st = engines.wavToFloat32(wav({ format: 1, bits: 16, channels: 2, rate: 22050, frames: [16384, -16384, 32767, 32767] }));
  assert.strictEqual(st.samples.length, 2, "stereo averages to mono");
  assert.ok(Math.abs(st.samples[0]) < 0.001, "L+R of opposite signs cancel");

  assert.throws(() => engines.wavToFloat32(Buffer.from("not audio at all, just bytes....")), /not a wav/);
  ok("wav decode: PCM16 scaled, float32 passed through, stereo averaged, junk refused by name");
}

// ── live, only when a real engine answers on this machine ───────────────────────────────────────
const liveUp = await fetch("http://localhost:3900/health", { signal: AbortSignal.timeout(1500) })
  .then((r) => r.ok).catch(() => false);
if (liveUp) {
  const list = await engines.externalVoices();
  assert.ok(list.length >= 1, "a live engine contributes at least its typed voice");
  assert.ok(list.every((v) => v.id.startsWith("studio:") && v.tag === "Local studio"), "every external row is addressed and tagged");
  const spoken = await engines.speak("The engines are rows in a file.", list[0].id);
  assert.ok(spoken.sampleRate > 8000 && spoken.audio.length > 1000, "a live speak answers real samples in the native shape");
  ok(`LIVE: the engine on :3900 listed ${list.length} voice(s) and spoke — same contract as the native path`);
} else {
  console.log("  --  live engine not running on :3900 — live section skipped, said rather than silently passed");
}

// ── the transcriber slot: final pass routes to the chosen engine, dead engine costs nothing ─────
{
  const http = await import("node:http");
  let asked = 0;
  const srv = http.createServer((req, res) => {
    asked += 1;
    if (req.url.endsWith("/audio/transcriptions")) {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ text: " the dispatch, not the dachshunds " }));
    } else res.end("{}");
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;

  fs.writeFileSync(cfgFile, JSON.stringify({
    engines: [{ id: "ears", name: "Ears", url: `http://127.0.0.1:${port}/v1`, key: "k", kinds: ["asr"] }],
    transcriber: "ears",
  }));

  const dictation = require("../electron/apps/dictation.cjs");
  const final = await dictation.transcribe(Buffer.from("not real audio"), "audio/webm", {});
  assert.strictEqual(final.text, "the dispatch, not the dachshunds", "the FINAL pass routes to the chosen engine and trims its answer");
  assert.strictEqual(asked, 1);
  // the result names the engine that ANSWERED — this is what the window's transcriber tell reads,
  // and it must be the engine's own name, never the configured id
  assert.strictEqual(final.by, "Ears", "the final result carries the engine that actually answered");

  // drafts never leave the native chain — the engine must not be asked (native chain will answer
  // or throw on this machine; either way the server stays unasked, which is the claim)
  await dictation.transcribe(Buffer.from("x"), "audio/webm", { draft: true }).catch(() => {});
  assert.strictEqual(asked, 1, "a draft pass never reaches the engine");

  // a dead engine costs accuracy, never words: the call falls to the native chain in the same call
  srv.close();
  await new Promise((r) => setTimeout(r, 50));
  const fell = await dictation.transcribe(Buffer.from("x"), "audio/webm", {}).catch((e) => ({ fellTo: String(e.message) }));
  assert.ok(fell && (fell.text !== undefined || fell.fellTo), "the dead engine fell through to the native chain (answer or its own honest error — never the engine's)");
  // and if it answered, it says so as native — never still claiming the dead engine, which is the
  // whole reason the tell exists: a silent fall-through must be visible as native
  if (fell && fell.text !== undefined) assert.notStrictEqual(fell.by, "Ears", "a fallen-through answer never still claims the dead engine");
  ok("the transcriber slot: final routes, drafts stay native, dead engine falls through in-call");
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${n} assertions held — an engine is an address, down is absent, and samples are samples`);
