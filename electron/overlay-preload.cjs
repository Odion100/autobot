// THE SUMMON OVERLAY'S BRIDGE — RFC-083 §2, the "any other page" path.
//
// The overlay is a SHELL-OWNED page floating over whatever the user is browsing. That ownership is
// the entire security argument: because this page is ours and not theirs, it can hold the agent
// capability while the page underneath holds nothing. A summon never grants an origin a capability
// it did not declare, and this is how "pull up your chat anywhere" is bought without doing that.
//
// It carries exactly two things: the agent surface the chat component needs, and the little it
// needs to know about being an overlay. No tabs, no find, no navigation — if this page is ever
// reached in a way nobody predicted, what it can reach is a chat, not the browser.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("autobot", {
  // The same factory the chrome uses, so the chat mounts through the exact path already proven by
  // `smoke:svchat` rather than a second bridge that merely looks like it.
  agents: require("./agentsBridge.cjs")(ipcRenderer),
});

// AND THE HOSTED CONTRACT THE COMPONENT ACTUALLY GATES ON. `window.autobot.agents` above is what
// builds the transport; this is a different question — systemview's `hasAgentHost()` asks
// specifically whether `typeof window.systemview.agent.open === "function"`, and nothing else.
// Measured: with the narrow bridge alone the chat mounted, painted, and then reported "this window
// isn't running inside the browser, so there's nothing to attach to" — a true statement about a
// gate I had not passed, which read like a transport failure.
//
// `open` clears the gate and joins the conversation; `sessions` is what auto-attach matches a
// projectCode against to decide whether to JOIN a live session rather than start a new one. A
// subset passes neither, so this is the whole contract — the same object an app tab gets, minus the
// capability filter, because this page is the shell's rather than the user's.
contextBridge.exposeInMainWorld("systemview", {
  agent: require("./apps/agentHostBridge.cjs")(ipcRenderer),
});

contextBridge.exposeInMainWorld("autobotOverlay", {
  // WHAT TO MOUNT, READ SYNCHRONOUSLY. The overlay has exactly one job and it is decided before the
  // window exists; an awaited answer would mean a frame of empty overlay on every summon.
  spec: () => {
    try { return ipcRenderer.sendSync("overlay:spec"); } catch { return null; }
  },
  close: () => { try { ipcRenderer.send("overlay:close"); } catch {} },

  // THE LEASE SENSOR, RFC-083 §3. The shell SENSES and the hub decides — so these report what this
  // instance is doing and never assert who should speak. `mounted` is sent once the component is
  // actually in the DOM rather than when the window opens: a lease held by something that failed to
  // render is the stuck-holder case the hub's reaper exists to clean up, and not creating it is
  // better than cleaning it up.
  mounted: (agentCode) => { try { ipcRenderer.send("overlay:mounted", agentCode); } catch {} },
});
