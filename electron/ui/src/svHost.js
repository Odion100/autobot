// RFC-080 slice 3 — THE TRANSPORT HOST autobot hands `<sv-agent-chat>`.
//
// The library's chat is fed by a transport host rather than reaching into the window it happens to
// be in; this builds the harness's one. It is the whole of autobot's side of the contract, which is
// deliberately small — see the measurements below.
//
// WHY THIS FILE EXISTS AT ALL. The component used to find harness agents by reading
// `window.systemview.agent.defs()` — the APP bridge, which SystemView's page gets because it is a
// registered app. The chrome is not an app page: it loads over `file://` with its own preload and
// gets `window.autobot`. So the global read returned nothing here, silently (the hook's guard is a
// bare `return`), and a chat with no agents in it looks exactly like a chat that worked. The fix is
// the component taking its harness surface from the host it was handed (systemview-test's, agreed
// 2026-12-01) and this object being what autobot hands it. Not a second `window.systemview`:
// impersonating the app bridge would have left the next component free to read another global and
// fail the same silent way somewhere else.
//
// WHAT THE CHAT ACTUALLY NEEDS, measured against AgentChat.js rather than assumed:
//
//   REQUIRED — the harness agent list. It is the only dependency whose absence is not handled:
//     `useHarnessAgentProjects` is where the panel's agents come from.
//
//   OPTIONAL, and each one already carries its own declared fallback in the component, so leaving
//   it out degrades a named feature instead of the chat:
//     · `SystemViewService.Agent.documentsRegistry` — report-attachment labels. Its own comment:
//       "an older hub — the composed fallback still draws".
//     · `SystemViewService.SystemView.chatPresence` — the parked-chat presence count; guarded with
//       `if (!SystemView) return undefined`, so absent means the count is not drawn.
//     · `connectedServices` — the legacy webpage model (you "joined" by connecting to a SystemLynx
//       service through the plugin). There is no such thing in the harness, so it is empty.
//
// SO `SystemViewService` CARRIES NO MEMBERS — an empty OBJECT, and the choice has a history worth
// keeping because the obvious answer was wrong twice.
//
// autobot's absent-not-denied rule (`docs/apps.md`) governs the bridge autobot itself PUBLISHES: a
// namespace with no granted members is dropped, because present-but-broken reads as "supported,
// currently failing". Handing `null` here applied that rule to somebody else's context contract.
// `AgentChat.js:1998` destructured the service with no guard, so a null threw "Cannot destructure
// property 'SystemView' of '_' as it is null" and the chat never rendered at all — caught by
// `npm run smoke:svchat` before any of this reached the panel, which is what that check is for.
//
// THAT LINE IS NOW GUARDED (`SystemViewService || {}`, systemview `cc3b165d`), so `null` would work
// again and its author offered to take it back. KEEPING `{}` ANYWAY, deliberately: it is correct
// under both versions of their file, where `null` is correct only while one guard in another repo
// survives. Doctrinal purity is not worth re-coupling this to a line that was missing an hour ago.
//
// AND `{}` IS STILL ABSENCE, EXPRESSED WHERE THE COMPONENT READS IT. Every reach asks per member
// (`SystemViewService && SystemViewService.Agent`, `if (!SystemView) return undefined`), so an
// object with no members takes exactly the fallbacks those guards were written for. What a stub
// must never do is ANSWER — a `documentsRegistry` returning `[]` would make a missing feature look
// answered and wrong, and nothing here returns anything.

/**
 * The ServiceContext value for a chat mounted in the harness chrome.
 * Null when the bridge is missing — the caller renders its own empty state rather than mounting a
 * component with nothing behind it, which is the silent-degradation shape this whole file is about.
 */
export function svHost() {
  const bridge = typeof window !== "undefined" && window.autobot && window.autobot.agents;
  if (!bridge || typeof bridge.defs !== "function") return null;

  return {
    // The harness surface, under the host rather than under a global. `onChange` follows the
    // chrome's own subscribe idiom — it returns its unsubscribe — and is optional: with no
    // subscription the list is read once per mount, which is honest and visible rather than stale
    // and silent.
    harness: {
      defs: () => bridge.defs(),
      onChange: (cb) => {
        if (typeof window === "undefined") return () => {};
        const on = () => cb();
        window.addEventListener("autobot:agent-defs", on);
        return () => window.removeEventListener("autobot:agent-defs", on);
      },
    },
    connectedServices: [],
    SystemViewService: {},
  };
}

export default svHost;
