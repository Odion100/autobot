// THE IDENTIFY SUB-AGENT — the ladder's last resort, done the agent-native way (RFC-084's
// d-identify-skill / c-identify-on-miss). When memory and structure both miss, the honest move is
// not a model API baked into the engine — it is a harness agent that LOOKS at the page and picks.
//
// The intelligence extracted from the legacy vision fallback (not its implementation): the old
// build forced everything through pixels-only GPT-in-a-loop because that is all a 2023 vision API
// could do. A modern harness agent is better — so the engine hands it the page's STRUCTURE (the
// interactive candidates, by intent and container) AND a screenshot, and the agent reasons over
// text and pixels together, returns the one match with a real name, what it does, and whether its
// position is static or dynamic. That judgment is saved as memory (learn respects it), so the next
// visit is a cheap deterministic hit. No external API, no key: the harness's own Claude via the
// Agent SDK, on the user's auth, like every other agent here.
//
// It is MOUNTED by the service (createEngine wires it); unit tests leave vision null and get an
// honest miss. Every failure returns null, never throws — a flaky identify degrades the ladder to
// a miss, it never breaks resolution.

export function createIdentifier({ model, maxCandidates = 60 } = {}) {
  return {
    async identify({ driver, domain, target = {}, trail = [] }) {
      let tmpFile = null;
      try {
        const sdk = await import("@anthropic-ai/claude-agent-sdk");
        const { z } = await import("zod");
        const query = sdk.query;
        const tool = sdk.tool;
        const createSdkMcpServer = sdk.createSdkMcpServer;
        if (!query || !tool || !createSdkMcpServer) {
          trail.push({ rung: "vision", step: "sdk-unavailable" });
          return null;
        }

        // STRUCTURE — the candidates the agent reasons over, each with the selector triple the
        // ladder needs to turn a pick back into a real element.
        const containers = await driver.readDom({ mode: "containers" });
        // NO `body` FALLBACK. This used to enumerate the whole document as one container when the
        // map came back empty, which produced exactly the records Odion called out — an element
        // whose container is the page. The map now always answers with something that is not the
        // document (it falls back to a relaxed walk rather than to the root), so an empty answer
        // here means a page with nothing interactive on it, and the honest move is a miss.
        if (!containers.length) {
          trail.push({ rung: "vision", step: "no-containers" });
          return null;
        }
        const items = await driver.readDom({
          mode: "interactive",
          containers,
          targetType: target.type,
        });
        if (!items.length) {
          trail.push({ rung: "vision", step: "no-candidates" });
          return null;
        }
        const candidates = items.slice(0, maxCandidates);

        // PIXELS — a viewport screenshot the agent sees alongside the candidate text.
        let image = null;
        try {
          const os = await import("node:os");
          const path = await import("node:path");
          const fs = await import("node:fs");
          tmpFile = path.join(os.tmpdir(), `autobot-identify-${process.hrtime.bigint()}.png`);
          const out = await driver.screenshot({ path: tmpFile });
          if (out) image = fs.readFileSync(tmpFile, "base64");
        } catch {}

        // The structured pick the agent returns — captured from the in-process tool handler.
        let picked = null;
        const pickTool = tool(
          "pick",
          "Report which candidate element best matches the search intent, or that none do.",
          {
            index: z.number().int().describe("0-based index of the best-matching candidate, or -1 if none match"),
            elementName: z.string().describe("a specific, distinguishing name for the element from what is visible, e.g. 'Puree dog food — Add to cart button'"),
            elementFunctionality: z.string().describe("what the element does, specific to this page"),
            positionRefresh: z.enum(["static", "dynamic"]).describe("static = part of the page's permanent structure (nav, header, fixed control); dynamic = a listing/feed/result that may move or change"),
          },
          async (args) => {
            picked = args;
            return { content: [{ type: "text", text: "picked" }] };
          }
        );
        const server = createSdkMcpServer({ name: "identify", version: "1.0.0", tools: [pickTool] });

        const intent =
          [target.container, target.item || target.intent].filter(Boolean).join(" → ") ||
          target.intent ||
          "the target element";
        const list = candidates
          .map(
            (c, i) =>
              `[${i}] ${c.type} "${(c.innerText || "").replace(/\s+/g, " ").slice(0, 90)}"` +
              (c.container ? ` — in container "${String(c.container).slice(0, 70)}"` : "")
          )
          .join("\n");

        const content = [];
        if (image) content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: image } });
        content.push({
          type: "text",
          text:
            `Identify ONE web element matching this intent: ${intent}\n\n` +
            `Candidates — [index] type "text" — in container:\n${list}\n\n` +
            `Use the screenshot and the candidate list together. The container text disambiguates repeated ` +
            `items (many listings share "Add to cart"; only the container says which one). Call pick with the ` +
            `index of the single best match, or -1 if none match. Also judge whether the element's position is ` +
            `static (permanent structure) or dynamic (a listing/feed/result).`,
        });

        async function* prompt() {
          yield { type: "user", parent_tool_use_id: null, message: { role: "user", content } };
        }

        const q = query({
          prompt: prompt(),
          options: {
            ...(model ? { model } : {}),
            maxTurns: 2,
            mcpServers: { identify: server },
            allowedTools: ["mcp__identify__pick"],
            systemPrompt:
              "You identify the single web element that matches an intent, reasoning over a page screenshot and a candidate list. Always finish by calling pick exactly once.",
          },
        });
        for await (const m of q) {
          if (picked) break;
          if (m && m.type === "result") break;
        }

        trail.push({ rung: "vision", picked: picked ? picked.index : null });
        if (!picked || !Number.isInteger(picked.index) || picked.index < 0 || picked.index >= candidates.length)
          return null;
        const chosen = candidates[picked.index];
        return {
          selector: chosen.selector,
          subSelector: chosen.subSelector,
          container: chosen.container,
          // anchors are derived by learn() from the triple — no need to derive here
          elementName: picked.elementName || chosen.innerText || chosen.selector,
          elementFunctionality: picked.elementFunctionality || `${chosen.type} — ${chosen.innerText || ""}`.trim(),
          type: chosen.type,
          positionRefresh: picked.positionRefresh === "static" ? "static" : "dynamic",
          rung: "vision",
        };
      } catch (e) {
        trail.push({ rung: "vision", error: (e && e.message) || String(e) });
        return null; // a failed identify is an honest miss, never a throw
      } finally {
        if (tmpFile) {
          try {
            const fs = await import("node:fs");
            fs.unlink(tmpFile, () => {});
          } catch {}
        }
      }
    },
  };
}

export default createIdentifier;
