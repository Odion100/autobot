// THE SUMMON SUBMENU'S VOCABULARY, as a pure function — RFC-083 §1.
//
// It lived inline in `wireContextMenu`, which meant the two claims about what the menu OFFERS could
// not be checked by anything: the builder needed a live `context-menu` event, a real WebContents and
// a running shell to produce a single item. A claim nothing can address is a finding about the
// design rather than about the claim, and this is the fix — the decision of what to offer is
// separated from the Electron plumbing that shows it.
//
// BUILT SYNCHRONOUSLY, and that is the constraint rather than a style. The context menu is assembled
// from the `context-menu` event's params, so anything awaited here makes the menu appear AFTER the
// click — which reads as the browser being broken rather than as slow. So this takes already-read
// lists and returns plain objects: there is nowhere for an await to hide.
module.exports.buildSummonSubmenu = function buildSummonSubmenu({
  can = { ok: false, why: "summoning is not wired" },
  agents = [],
  components = [],
  onAgent = () => {},
  onComponent = () => {},
} = {}) {
  if (!can.ok)
    return [
      { label: "Cannot summon a component here", enabled: false },
      { label: `— ${can.why}`, enabled: false },
    ];

  // ONE ENTRY PER REAL AGENT, AND NEVER AN ALL-AGENTS ENTRY. His words killing the one I had
  // invented: "why is there an every agent injection? The tag IS an agent." It was never in the
  // manifest — `optionsFrom:"agents"` cannot yield "*"; the multi-agent strip is a capability the
  // component has, mentioned in the manifest's PROSE, and the menu turned prose into an option.
  // Filtered here rather than trusted, because the list comes from somewhere else.
  const agentItems = agents
    .filter((a) => a && (a.projectCode || a.id) && (a.projectCode || a.id) !== "*")
    .map((a) => ({ label: a.name || a.id, click: () => onAgent(a) }));

  // The rest of the library from the build's own manifest, EXCEPT the chat, which has its own
  // branch above. Summoned with no attributes: a component applies its own documented defaults, and
  // inventing values would be this menu having an opinion about components it knows nothing about.
  const others = (components || []).filter((c) => c && c.tag && c.tag !== "sv-agent-chat");

  return [
    ...(agentItems.length
      ? [{ label: "Summon agent", submenu: agentItems }]
      : [{ label: "No agents defined yet", enabled: false }]),
    { type: "separator" },
    ...(others.length
      ? others.map((c) => ({ label: c.tag, click: () => onComponent(c) }))
      : [{ label: "No other components installed — run npm run ui:components", enabled: false }]),
  ];
};
