// EXTERNAL VOICE ENGINES — the configured half of the voice capability (voice-engines plan,
// meetings/2026-11-19-voice-engines.md in systemview).
//
// AN ENGINE IS A ROW IN A CONFIG FILE, NEVER A NAME IN CODE. ~/.autobot/voice-engines.json holds
// `{ engines: [{id, name, url, key, kinds, voices}], transcriber }`; anything serving the
// OpenAI-compatible audio dialect plugs in by address. This module is pure node — no electron —
// so every piece of it is provable from a test the way voice.cjs's worker split is.
//
// DOWN MEANS ABSENT, SILENTLY. A dead engine drops out of the voice list on its probe TTL and
// fails a speak() into the caller's catch; it never throws the capability over, because a cue must
// speak with whatever is standing.
const fs = require("fs");
const path = require("path");
const os = require("os");

const FILE = () => process.env.AUTOBOT_VOICE_ENGINES || path.join(os.homedir(), ".autobot", "voice-engines.json");

// ── the config, mtime-cached ─────────────────────────────────────────────────────────────────────
let _cfg = { engines: [], transcriber: "native" };
let _mtime = -1;
function config() {
  const f = FILE();
  let m = 0;
  try { m = fs.statSync(f).mtimeMs; } catch { m = 0; }
  if (m === _mtime) return _cfg;
  _mtime = m;
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(f, "utf8")); } catch { raw = null; }
  const engines = Array.isArray(raw && raw.engines) ? raw.engines : [];
  _cfg = {
    engines: engines
      .filter((e) => e && typeof e === "object" && String(e.id || "").trim() && /^https?:\/\//i.test(String(e.url || "")))
      .map((e) => ({
        id: String(e.id).trim(),
        name: String(e.name || e.id).trim(),
        url: String(e.url).trim().replace(/\/+$/, ""),
        key: String(e.key || "local"),
        kinds: Array.isArray(e.kinds) && e.kinds.length ? e.kinds.map(String) : ["tts"],
        voices: Array.isArray(e.voices) ? e.voices.map(String).filter(Boolean) : [],
      })),
    transcriber: String((raw && raw.transcriber) || "native"),
  };
  return _cfg;
}

// ── availability, TTL-cached per engine ──────────────────────────────────────────────────────────
// The probe is the engine's health endpoint where one exists (the conventional /health beside the
// /v1 base), else the voices probe itself. 15s of trust per answer: a settings panel or a picker
// opening must not stampede a local daemon, and a dead engine must not cost a network timeout per
// sentence.
const PROBE_TTL = 15000;
const _alive = new Map(); // id -> { at, ok }
async function alive(e, { now = Date.now() } = {}) {
  const hit = _alive.get(e.id);
  if (hit && now - hit.at < PROBE_TTL) return hit.ok;
  let ok = false;
  try {
    const health = e.url.replace(/\/v1$/, "") + "/health";
    const r = await fetch(health, { signal: AbortSignal.timeout(2000) });
    ok = r.ok;
  } catch {
    ok = false;
  }
  _alive.set(e.id, { at: now, ok });
  return ok;
}

// ── the voice list — probed, falling back to the row's own ───────────────────────────────────────
// LISTING IS THE ONE HOLE IN THE LINGUA FRANCA: the OpenAI dialect standardizes synthesis and no
// listing, so two conventional paths are probed and the row's hand-typed ids are the floor. A
// provider that answers neither probe still works through what the human typed.
function normalizeVoices(payload) {
  const list = Array.isArray(payload) ? payload : Array.isArray(payload && payload.voices) ? payload.voices : [];
  return list
    .map((v) =>
      typeof v === "string"
        ? { id: v, name: v }
        : v && typeof v === "object"
          ? { id: String(v.id || v.voice_id || v.voice || v.name || "").trim(), name: String(v.name || v.id || v.voice_id || "").trim() }
          : null,
    )
    .filter((v) => v && v.id);
}

const _voices = new Map(); // id -> { at, list }
const VOICES_TTL = 60000;
async function voicesOf(e, { now = Date.now() } = {}) {
  const hit = _voices.get(e.id);
  if (hit && now - hit.at < VOICES_TTL) return hit.list;
  let list = [];
  for (const p of ["/voices", "/audio/voices"]) {
    try {
      const r = await fetch(e.url + p, {
        headers: { Authorization: `Bearer ${e.key}` },
        signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) continue;
      list = normalizeVoices(await r.json());
      if (list.length) break;
    } catch {
      /* the next probe, then the floor */
    }
  }
  if (!list.length) list = e.voices.map((id) => ({ id, name: id }));
  _voices.set(e.id, { at: now, list });
  return list;
}

/** Every live TTS engine's voices, each row addressed `<engineId>:<voiceId>` and tagged. */
async function externalVoices() {
  const out = [];
  for (const e of config().engines) {
    if (!e.kinds.includes("tts")) continue;
    if (!(await alive(e))) continue; // down means absent, silently
    // `local` is the "nothing leaves the machine" claim, per voice — true only when the engine's
    // address is this machine; a LAN box or a paid API is honestly not local.
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/i.test(e.url);
    for (const v of await voicesOf(e)) {
      out.push({ id: `${e.id}:${v.id}`, name: v.name || v.id, lang: "", gender: "", grade: "", tag: e.name, engine: e.id, local });
    }
  }
  return out;
}

// ── wav → float32 samples ────────────────────────────────────────────────────────────────────────
// The capability's contract is SAMPLES, NOT SOUND (voice.cjs): the renderer owns playback. An
// external engine answers wav bytes, so this is the one conversion — PCM16 and float32 wavs, the
// two shapes real engines emit.
function wavToFloat32(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE")
    throw new Error("not a wav");
  let off = 12;
  let fmt = null;
  let data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "fmt ") fmt = { format: buf.readUInt16LE(off + 8), channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === "data") data = buf.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error("wav missing fmt or data");
  const { format, channels, rate, bits } = fmt;
  let samples;
  if (format === 3 && bits === 32) {
    samples = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  } else if (format === 1 && bits === 16) {
    const n = Math.floor(data.length / 2);
    samples = new Float32Array(n);
    for (let i = 0; i < n; i += 1) samples[i] = data.readInt16LE(i * 2) / 32768;
  } else {
    throw new Error(`unsupported wav format ${format}/${bits}`);
  }
  // Mono is the contract — an engine answering stereo gets its channels averaged, not refused.
  if (channels > 1) {
    const n = Math.floor(samples.length / channels);
    const mono = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      let s = 0;
      for (let c = 0; c < channels; c += 1) s += samples[i * channels + c];
      mono[i] = s / channels;
    }
    samples = mono;
  }
  return { sampleRate: rate, samples };
}

/** True when the address names a configured engine's voice — `<engineId>:<voiceId>`. */
function isExternal(voice) {
  const i = String(voice || "").indexOf(":");
  if (i <= 0) return false;
  const id = String(voice).slice(0, i);
  return config().engines.some((e) => e.id === id);
}

/** Speak through the engine the address names. Same answer shape as the native path. */
async function speak(text, voice) {
  const i = String(voice).indexOf(":");
  const engineId = String(voice).slice(0, i);
  const voiceId = String(voice).slice(i + 1);
  const e = config().engines.find((x) => x.id === engineId);
  if (!e) throw new Error(`no engine "${engineId}" is configured`);
  const r = await fetch(e.url + "/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${e.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "tts-1", voice: voiceId, input: String(text), response_format: "wav" }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error(`${e.name} answered ${r.status}`);
  const { sampleRate, samples } = wavToFloat32(Buffer.from(await r.arrayBuffer()));
  return { sampleRate, audio: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString("base64") };
}

/**
 * Persist a whole config — the settings surface sends the complete object, this validates through
 * the same normalization every reader uses and writes it pretty (the file is user-editable on
 * disk, like apps.json). Returns what a reader now sees, so the surface repaints from the truth.
 */
function write(raw) {
  const f = FILE();
  const engines = Array.isArray(raw && raw.engines) ? raw.engines : [];
  const out = {
    engines: engines
      .filter((e) => e && typeof e === "object" && String(e.id || "").trim())
      .map((e) => ({
        id: String(e.id).trim(),
        name: String(e.name || e.id).trim(),
        url: String(e.url || "").trim().replace(/\/+$/, ""),
        key: String(e.key || "local"),
        kinds: Array.isArray(e.kinds) && e.kinds.length ? e.kinds.map(String) : ["tts"],
        voices: Array.isArray(e.voices) ? e.voices.map(String).filter(Boolean) : [],
      })),
    transcriber: String((raw && raw.transcriber) || "native"),
  };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(out, null, 2) + "\n");
  _mtime = -1; // the next config() re-reads what was just written
  _alive.clear();
  _voices.clear();
  return config();
}

module.exports = { config, write, externalVoices, isExternal, speak, wavToFloat32, normalizeVoices, FILE };
