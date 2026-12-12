// SystemLynx service that connects autobot to the SystemView hub.
// Run from the repo root: `npm run hub` (SystemView must be running — see SYSTEMVIEW_HOST).
import "dotenv/config";
import { App, createMCPServer } from "systemlynx";
import SystemViewPlugin from "systemview-plugin";
import Autobot from "./modules/Autobot.js";
import Automation from "./modules/Automation.js";
import Credentials from "./modules/Credentials.js";
import Test from "./modules/Test.js";
import fixture from "./modules/fixture.js";

const route = "autobot/api";
const port = process.env.AUTOBOT_SERVICE_PORT || 6100;
const connection = process.env.SYSTEMVIEW_HOST || "http://localhost:3000/systemview/api";

App.startService({ route, port })
  .module("Autobot", Autobot)
  .module("Automation", Automation)
  .module("Credentials", Credentials)
  .module("Test", Test);

// THE AUTOMATION MODULE AS TYPED MCP TOOLS — mounted on this service, so an agent's call goes
// through the same front door a spec presses. A schema'd call is validated BEFORE the wire:
// without it a wrong shape runs the method with undefined args and the refusal blames the one
// thing the caller got right. One artifact, two readers — the module stays ::test-addressable
// and publishes as tools, no second copy.
const mcp = createMCPServer(App);
mcp.schema("Automation", {
  goto: {
    description: "Drive the automation browser to a url. Lazy-starts headless; in interactive mode it moves the staged tab.",
    input: { url: { type: "string", description: "the absolute url" } },
    required: ["url"],
  },
  click: {
    description:
      "Click an element. Pass { selector } when you know it, or resolve by meaning: { intent } for one thing " +
      "('press the search button'), or { container, item } to scope ('the top navigation bar' + 'the new link'). " +
      "Scrolls the element into view first; returns the rung that resolved it and the DOM delta the click caused — " +
      "delta.changed false is a dead button, delta.navigated true means the page moved.",
    input: {
      selector: { type: "string", description: "a CSS selector, when known" },
      intent: { type: "string", description: "what you are trying to do, in plain language" },
      container: { type: "string", description: "the region of the page, described" },
      item: { type: "string", description: "the thing inside that region — echo its visible words" },
    },
    required: [],
  },
  type: {
    description:
      "Type text into an element — same targeting as click ({ selector } or { intent }/{ container, item }); " +
      "resolution only considers typeable elements. Enter is NOT implied: follow with press('Enter') to submit.",
    input: {
      text: { type: "string", description: "what to type" },
      selector: { type: "string" },
      intent: { type: "string" },
      container: { type: "string" },
      item: { type: "string" },
    },
    required: ["text"],
  },
  hover: {
    description:
      "Hover an element to reveal what only a hover shows — a dropdown menu, a tooltip, a control that appears on mouseover. Same targeting as click ({ selector } or { intent }/{ container, item }). The delta is whatever it brought up, so hover then read/click what appeared.",
    input: {
      selector: { type: "string" },
      intent: { type: "string" },
      container: { type: "string" },
      item: { type: "string" },
    },
    required: [],
  },
  select: {
    description:
      "Choose an option from a native <select> dropdown by its visible text. Target the dropdown ({ selector } or { intent }), and { option } is the option's visible text (exact match, then contains). Returns the chosen option, or the available options if none matched.",
    input: {
      option: { type: "string", description: "the option's visible text, e.g. 'Price: Low to High'" },
      selector: { type: "string" },
      intent: { type: "string" },
      container: { type: "string" },
      item: { type: "string" },
    },
    required: ["option"],
  },
  press: {
    description: "Send a key to the focused element — 'Enter' after a type is how a form submits. Returns the delta (often a navigation).",
    input: { key: { type: "string", description: "e.g. 'Enter', 'Escape', 'Tab', 'ArrowDown'" } },
    required: ["key"],
  },
  scroll: {
    description:
      "Move the viewport — { intent } or { selector } centers that element (eye drawn); { direction: 'down'|'up', multiple } " +
      "pages by half-viewports and answers where it landed.",
    input: {
      intent: { type: "string" },
      selector: { type: "string" },
      direction: { type: "string", description: "'down' (default) or 'up'" },
      multiple: { type: "number", description: "how many half-viewport pages (default 1)" },
    },
    required: [],
  },
  read: {
    description: "Read the live page — mode 'text' (default) or 'html', optionally scoped to { selector }; mode 'containers' or 'interactive' for the structural maps.",
    input: {
      mode: { type: "string", description: "text | html | containers | interactive" },
      selector: { type: "string" },
    },
    required: [],
  },
  identify: {
    description:
      "INTENT-FIRST identification: you are mid-task — pass { intent } or { intents: [...] } and ranked candidate " +
      "elements come back per intent, learned into the domain's memory along the way. No intent = learn the page whole.",
    input: {
      intent: { type: "string", description: "what you are trying to get to" },
      intents: { type: "array", description: "several intents in one pass" },
      container: { type: "string", description: "scope the learning to one region" },
    },
    required: [],
  },
  resolve: {
    description: "Resolve an intent to an element WITHOUT acting — the ladder exposed directly; returns selector, rung and the trail.",
    input: {
      intent: { type: "string" },
      container: { type: "string" },
      item: { type: "string" },
      type: { type: "string", description: "'clickable' or 'typeable' to constrain the kind" },
    },
    required: [],
  },
  find: {
    description:
      "Search the page's own WORDS — by meaning or exact match. Returns a catalog of ranked hits, each carrying its " +
      "element and container (type, selector, subSelector), so a text hit is a selection you can act on. The top hit " +
      "lights up on the live page when the eye is on.",
    input: {
      query: { type: "string", description: "what you are looking for, in words" },
      k: { type: "number", description: "how many hits (default 5)" },
    },
    required: ["query"],
  },
  save: {
    description:
      "Save an element YOU identified into domain memory — the same record shape the sweep writes. The container is " +
      "derived if not given; the element must be interactive inside it. The describing is the signature: name + does " +
      "for the element (specific to this page); for / holds / beside for the container (FOR = the group's job, " +
      "HOLDS = the kinds of things in it — never instances, BESIDE = one relational clue). Optional: { static: true } " +
      "when the element is permanent structure (your assessment: authored attributes read static, generated ones " +
      "dynamic); { route: [{verb, selector|text}] } when steps summon it into the DOM (a hover, a 'show more'). " +
      "for/holds/beside already answered on the container stand — improve one without retyping the rest; a question " +
      "nobody has answered refuses the save.",
    input: {
      selector: { type: "string", description: "the element's concrete selector" },
      name: { type: "string", description: "a specific, distinguishing name for the element" },
      does: { type: "string", description: "what the element does, specific to this page" },
      for: { type: "string", description: "the container's job on the page — purpose, never appearance" },
      holds: { type: "string", description: "the KINDS of things the container holds — never instances" },
      beside: { type: "string", description: "one relational clue — where the container sits" },
      container: { type: "string", description: "the container's selector, if you already know the group" },
      static: { type: "boolean", description: "true when the element is permanent page structure" },
      route: { type: "array", description: "steps that summon the element into the DOM, e.g. [{verb:'hover', selector:'#menu'}]" },
    },
    required: ["selector", "name", "does"],
  },
  screenshot: {
    description: "Photograph the driven page — the whole viewport, { fullPage: true }, or one { selector }. Returns the file path.",
    input: { fullPage: { type: "boolean" }, selector: { type: "string" }, path: { type: "string" } },
    required: [],
  },
  domainContext: {
    description:
      "Where the browser is and what that domain affords — remembered shape by default, or pass { query } to search " +
      "meaning against the live page. Never starts a browser to answer; off the page it says so.",
    input: { query: { type: "string" }, k: { type: "number" } },
    required: [],
  },
  eye: {
    description: "The action-visibility overlay — when on, every act draws the resolved element's box, click point and rung on the live page. Carries across pane swaps.",
    input: { on: { type: "boolean", description: "default true" } },
    required: [],
  },
  showContainers: {
    description: "The container-map overlay — when on, draws every container's box across the live page (chrome groups and repeated-sibling listing cards, each labelled with its interactive count), so the page's grouping is visible and the container dial can be judged by eye. Off clears it.",
    input: { on: { type: "boolean", description: "default true" } },
    required: [],
  },
  record: {
    description: "Start (or stop, { on: false }) recording the run — each verb's target and delta become the replayable expectation.",
    input: { on: { type: "boolean" } },
    required: [],
  },
  learnFromUser: {
    description:
      "Toggle the LEARN-FROM-USER recorder: while on, the human's own clicks/types on the co-driven (pane) page are learned as the domain's memory, so a resolve the agent got wrong — corrected by the person reaching for the right thing — teaches the domain. The engine's own acts are excluded. { on: false } stops it.",
    input: { on: { type: "boolean", description: "default true" } },
    required: [],
  },
  recording: { description: "The current recording, if any.", input: {}, required: [] },
  replay: {
    description: "Replay a recording as the regression — each live delta diffed against the recorded one. Defaults to the current recording.",
    input: { recording: { type: "array", description: "a recording from record(); omit to replay the current one" } },
    required: [],
  },
  adapter: {
    description: "Swap the headless hands — 'puppeteer' or 'playwright'. The verbs never change shape.",
    input: { name: { type: "string" } },
    required: ["name"],
  },
  pane: {
    description:
      "INTERACTIVE MODE — stage the url as a real tab in the shell's second pane and co-drive it: the user keeps " +
      "their pane and watches this one. Reuses an already-staged tab; the eye carries across.",
    input: { url: { type: "string" } },
    required: ["url"],
  },
  headless: { description: "Back to the headless floor — disconnects from the shell tab (never closes it).", input: {}, required: [] },
  status: { description: "Where the automation stands — adapter, mode, url, eye, last action.", input: {}, required: [] },
  domains: {
    description: "The learned world — which domains carry automation memory, with selector/container counts.",
    input: {},
    required: [],
  },
  memory: {
    description: "One domain's learned shape whole — its remembered containers (with their interactive maps) and selectors (each carrying a storeId for per-selector deletion, and usage). What the automation sees, inspectable.",
    input: { domain: { type: "string", description: "e.g. 'news.ycombinator.com' or 'news_ycombinator_com'" } },
    required: ["domain"],
  },
  forgetSelector: {
    description: "Drop ONE learned selector by its storeId (from memory()'s selector list) — pruning a single wrong thing the engine learned without forgetting the whole domain. Both { domain } and { id } are required.",
    input: {
      domain: { type: "string", description: "the domain the selector was learned on" },
      id: { type: "string", description: "the selector's storeId, as memory() returns it" },
    },
    required: ["domain", "id"],
  },
});
mcp.schema("Credentials", {
  set: {
    description: "Save a domain's login credentials (encrypted at rest). An agent never needs this — it types the {{username}}/{{password}} placeholder and the engine substitutes the real value at type-time. This door is for the user's credentials panel.",
    input: {
      domain: { type: "string", description: "e.g. 'github.com'" },
      username: { type: "string" },
      password: { type: "string" },
    },
    required: ["domain"],
  },
  has: {
    description: "Whether a domain carries stored credentials, and which fields — never the values.",
    input: { domain: { type: "string" } },
    required: ["domain"],
  },
  list: {
    description: "Every domain with stored credentials, masked (which fields are held, never the secrets).",
    input: {},
    required: [],
  },
  forget: {
    description: "Delete a domain's stored credentials.",
    input: { domain: { type: "string" } },
    required: ["domain"],
  },
});
// EXACTLY WHAT IS NAMED — forget (memory destruction) and close (kills the browser) stay off
// the tool surface; they remain reachable by wire and specs, on purpose rather than by accident.
mcp.serve("autobot-mcp", {
  expose: [
    "Automation.goto",
    "Automation.click",
    "Automation.hover",
    "Automation.type",
    "Automation.select",
    "Automation.press",
    "Automation.scroll",
    "Automation.read",
    "Automation.identify",
    "Automation.resolve",
    "Automation.find",
    "Automation.save",
    "Automation.screenshot",
    "Automation.domainContext",
    "Automation.eye",
    "Automation.showContainers",
    "Automation.learnFromUser",
    "Automation.record",
    "Automation.recording",
    "Automation.replay",
    "Automation.adapter",
    "Automation.pane",
    "Automation.headless",
    "Automation.status",
    "Automation.domains",
    "Automation.memory",
    "Automation.forgetSelector",
    "Credentials.set",
    "Credentials.has",
    "Credentials.list",
    "Credentials.forget",
  ],
});

App.use(
  SystemViewPlugin({
    connection,
    specs: "./specs",
    projectCode: "autobot",
    serviceId: "Autobot",
    // Test-side logic, EXTENDED onto the Plugin module — the fixture server a spec's Before
    // stands its page on (what a user cannot do goes here, per the spec doctrine).
    module: fixture,
  })
);

console.log(`[autobot] SystemLynx service on :${port}/${route} → hub at ${connection}`);
