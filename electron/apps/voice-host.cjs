// IPC seam for the voice capability. voice.cjs is pure node so it stays testable without electron;
// this half is the only part that knows what a renderer is. Same split as vectors-host.cjs.
const { ipcMain } = require("electron");
const voice = require("./voice.cjs");

const engines = require("./voiceEngines.cjs");

function register() {
  ipcMain.handle("voice:status", () => voice.status());
  ipcMain.handle("voice:voices", () => voice.voices());
  ipcMain.handle("voice:speak", (_e, text, opts) => voice.speak(text, opts));
  ipcMain.handle("voice:stop", () => {
    voice.stop();
    return { ok: true };
  });
  // ONE VOICE WHEREVER THE CHAT MOUNTS — the prefs live in the shell (voice-prefs.json), still
  // keyed by the chat's own scope; localStorage was per-origin and split the same agent's voice
  // across hosts (his catch, 2026-12-12).
  ipcMain.handle("voice:prefs", (_e, scope) => voice.prefs(scope));
  ipcMain.handle("voice:prefs-set", (_e, scope, patch) => voice.setPrefs(scope, patch));
  // The configured engines — the settings surface's door (voice-engines plan). Read answers what
  // every reader sees; write validates through the same normalization and answers the truth back.
  ipcMain.handle("voice-engines:read", () => ({ ok: true, settings: engines.config() }));
  ipcMain.handle("voice-engines:write", (_e, cfg) => {
    try {
      return { ok: true, settings: engines.write(cfg) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
}

module.exports = { register };
