// THE VOICE LEASE'S BROADCAST, RELAYED INTO EVERY PAGE THAT CAN HOLD A CHAT — RFC-083 §3.
//
// THE CLAIM PATH AND THE BROADCAST PATH ARE DIFFERENT WIRES, and that asymmetry is what this file
// exists for. Claims go shell → hub (summon.cjs POSTs them). The broadcast goes hub → whoever is
// rendering a chat, and SystemView's own window gets it by having the hub service loaded in its
// ServiceContext. A summoned overlay has no such thing: it carries the narrow agent bridge, not a
// SystemLynx client. Without a relay its consumer would never hear a holder, fall into its
// never-heard degrade, and SPEAK — so two windows would double-voice in exactly the case the
// feature was built for, while every unit test on both sides still passed.
//
// ONE CLIENT IN THE SHELL, NOT ONE PER PAGE. The alternative was loading the hub service inside
// every summoned page, which would put a SystemLynx client and the hub's connection data into
// arbitrary pages — the precise surface the narrow bridge exists to avoid. The shell already talks
// to the hub for claims, so relaying the return direction is the same wire.
//
// IT MUST SURVIVE THE HUB RESTARTING, and that is not hypothetical: the hub deliberately outlives
// the shell, so it is restarted on its own schedule and a module added to `api/index.js` only
// appears after one. A relay that gave up on the first failed load would stay dead through exactly
// the event it most needs to notice.
const { Client } = require("systemlynx");

const HUB = () => `http://localhost:${process.env.SV_PORT || 3000}/systemview/api`;

module.exports = function presenceRelay({ deliver, log = () => {} }) {
  let presence = null; // the live hub module, once it exists
  let timer = null;
  let attempts = 0;

  async function attach() {
    try {
      const svc = await Client.loadService(HUB());
      // ABSENT IS THE NORMAL STATE, NOT AN ERROR. A hub that predates this module answers happily
      // and simply has no Presence on it — which is what the live hub does today. Saying so once
      // is worth more than a stack trace, because the symptom downstream ("everything speaks") has
      // nothing in it that points here.
      if (!svc || !svc.Presence || typeof svc.Presence.on !== "function") {
        presence = null;
        if (attempts === 1) log("[presence] the hub has no Presence module yet — the voice lease is inert until it restarts");
        return false;
      }
      svc.Presence.on("holder", (m) => { if (m && m.agentCode) deliver(m); });
      presence = svc.Presence;
      log("[presence] attached to the hub's voice lease");
      return true;
    } catch (e) {
      presence = null;
      if (attempts === 1) log(`[presence] hub not reachable yet (${(e && e.message) || e})`);
      return false;
    }
  }

  return {
    attached: () => !!presence,

    // Keep trying until it is there, then stop. The interval is unref'd so it can never be the
    // reason the process stays alive.
    start() {
      if (timer) return;
      const tick = async () => {
        attempts += 1;
        if (await attach()) { clearInterval(timer); timer = null; }
      };
      timer = setInterval(tick, 20000);
      timer.unref?.();
      tick();
    },

    // A chat that mounts mid-flight reads the current holder once rather than assuming
    // muted-until-told — otherwise a lone summoned instance sits silent until something else moves.
    // Null when the module is absent, which the consumer reads as never-heard and speaks: the
    // correct pre-ship behaviour, and the same answer both halves agree on.
    async holder(agentCode) {
      if (!presence || !agentCode) return null;
      try { return (await presence.holder(agentCode)) || null; } catch { return null; }
    },
  };
};
