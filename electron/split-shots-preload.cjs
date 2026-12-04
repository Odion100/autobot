// A STUBBED BRIDGE, so the REAL chrome can be photographed without a shell.
//
// The surfaces that only exist while a split is live — a rail above each area, the pictures of the
// pages painted under a drag — cannot be seen in a second concurrent shell: with another shell
// holding the ports, the new instance's chrome renderer never loads and its main-process timers
// stop (traced, see the surface smoke). And they must not be checked by driving HIS window, which
// he is working in.
//
// So this feeds the real `electron/ui/dist` bundle a crafted state and photographs what it draws.
// It proves LAYOUT AND RENDER — that the rails land on their own areas, that the backdrop fills
// them, that the top strip collapses to the way back — and it proves nothing about the verbs,
// which is what tests/panes.js is for. Saying which half an instrument answers is the point of
// having two.
const { contextBridge, ipcRenderer } = require("electron");

const noop = () => {};
const off = () => noop;

contextBridge.exposeInMainWorld("autobot", {
  // The scene is handed in by the main side of this script, so one file can photograph several.
  // `dragMode` is the one verb that answers with more than state: main photographs each pane
  // BEFORE hiding it and returns the pictures with their rectangles. The stub returns the same
  // shape so the chrome's backdrop can be driven and SEEN — it is the whole of his complaint
  // ("while you drag it, you can't see the page") and it renders from this reply, not from state.
  tabs: async (action, payload) => {
    const st = ipcRenderer.sendSync("shot:state");
    if (action === "dragMode" && payload && payload.on) return { ...st, shots: ipcRenderer.sendSync("shot:shots") };
    return st;
  },
  onState: off,
  onAppForm: off,
  find: { onOpen: off, onClose: off, onResult: off },
  profile: { detect: async () => ({ ok: true, browsers: [] }), adopt: async () => ({ ok: false }) },
  dictation: { available: async () => false, start: noop, stop: noop, onText: off, onState: off },
  agents: {
    list: async () => [],
    sessions: async () => [],
    open: async () => ({ ok: false }),
    history: async () => [],
    onEvent: off,
    onSessions: off,
  },
});
