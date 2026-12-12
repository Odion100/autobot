// THE AGENT DOOR, PUBLISHED WHERE THE LIBRARY'S CHAT LOOKS.
//
// `<sv-agent-chat>` drives a live conversation through `window.systemview.agent` — autobot's OWN
// published contract (RFC-002/046: open() → transport, sessions(), transcripts()). Every host the
// chat runs in supplies that surface: SystemView's window gets it as an app grant, a summoned frame
// gets it injected by the transport, and the chrome — which is a host too, its side panel now mounts
// the same component — gets it here, adapted from the preload's agents bridge.
//
// This is NOT the svHost question. `svHost()` (the ServiceContext value) deliberately refused to
// impersonate the APP bridge for the defs read, and that stands. The conversation door is different:
// it is the contract itself, the same shape main serves every other host, and the chrome handing its
// own renderer its own door is how the hovering agent converses here at all.
const bridge = () =>
  (typeof window !== "undefined" && window.autobot && window.autobot.agents) || null;

export function installAgentHost() {
  const b = bridge();
  if (!b || typeof b.open !== "function") return;
  if (window.systemview && window.systemview.agent) return; // a real grant already stands — never shadow it
  window.systemview = Object.assign(window.systemview || {}, {
    agent: {
      open: (opts) => b.open(opts),
      sessions: () => b.list(),
      // the session key is main's `${projectCode}:${sessionId}` (sessions.cjs keyOf)
      killSession: (pc, sid) => b.kill(`${pc}:${sid || "agent"}`),
      transcripts: (pc) => b.transcripts(pc),
      transcript: (pc, sid, opts) => b.transcript(pc, sid, opts),
      defs: () => b.defs(),
    },
    // VOICE — the chat's mic rides the host's dictation (hostDictation.js: webkitSpeechRecognition
    // constructs in Electron and never answers, so the chat only offers a mic a HOST backs). The
    // chrome's own bridge IS the full listen() implementation; hand it over as-is.
    ...(window.autobot && window.autobot.dictation ? { dictation: window.autobot.dictation } : {}),
    // THE SHELL'S LIGHT — the library's appTheme module adopts the host's truth at load when this
    // is published, instead of stomping the chrome's sv-dark with its own localStorage default
    // (the panel-boots-light-in-dark-mode bug).
    ...(window.autobot && window.autobot.theme ? { theme: window.autobot.theme } : {}),
    // SPEECH OUT — harnessVoice.js reads window.systemview.voice; the shell generates the
    // samples (kokoro child process), the chat plays them. "Voice should be coming from autobot."
    ...(window.autobot && window.autobot.voice ? { voice: window.autobot.voice } : {}),
  });
}

export default installAgentHost;
