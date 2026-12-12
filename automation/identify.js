// THE IDENTIFY SUB-AGENT — the ladder's last resort, done the agent-native way (RFC-084's
// d-identify-skill / c-identify-on-miss). When memory and structure both miss, the honest move is
// not a model API baked into the engine — it is a harness agent that LOOKS at the page.
//
// THE PICTURE STEP IS BOX → DESCRIBE (the Stellar-mode plan, d-page-rag). The old shape — a clean
// screenshot beside a text list, the agent picking an index — left the correlation in the model's
// head and the evidence nowhere. His design: the CATALOG's candidates are BOXED in the screenshot,
// and vision is asked one thing — describe what each boxed thing DOES, in its container. Not
// "pick one". Then both consumers eat the same act:
//   · the MATCH falls out of the descriptions — the candidate whose described function fits the
//     intent wins, and the description is the evidence in the trail, auditable where a bare index
//     is not (a description that misfits the intent is visibly wrong; a wrong number says nothing);
//   · the SAVE is fed for free — what vision just said IS elementName/elementFunctionality, the
//     describing the record demands already happened, no second pass.
//
// No external API, no key: the harness's own Claude via the Agent SDK, on the user's auth. It is
// MOUNTED by the service (createEngine wires it); unit tests leave vision null and get an honest
// miss. Every failure returns null, never throws — a flaky identify degrades the ladder to a
// miss, it never breaks resolution.

export function createIdentifier({ model, maxCandidates = 60, catalogSize = 8 } = {}) {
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
        const { default: memory } = await import("./memory/index.js");

        // STRUCTURE — the candidates, each with the selector triple the ladder needs to turn a
        // description back into a real element.
        const containers = await driver.readDom({ mode: "containers" });
        // NO `body` FALLBACK. This used to enumerate the whole document as one container when the
        // map came back empty, which produced exactly the records Odion called out — an element
        // whose container is the page. An empty answer here means a page with nothing interactive
        // on it, and the honest move is a miss.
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

        const intent =
          [target.container, target.item || target.intent].filter(Boolean).join(" → ") ||
          target.intent ||
          "the target element";

        // THE CATALOG — the search returns multiple candidates on purpose ("it makes it more
        // likely that the agent can find exactly which one was the match"). Rank everything
        // against the intent, box the top of the list; sixty boxes is noise, eight is a catalog.
        const pool = items.slice(0, maxCandidates);
        const ranked = await memory.searchLive(
          domain,
          pool.map((c, i) => ({
            text: `${String(c.container || "").slice(0, 70)} → ${c.type} ${c.innerText || c.attributes || c.tagName}`,
            meta: { i },
          })),
          intent,
          Math.min(catalogSize, pool.length)
        );
        const catalog = ranked.map((r) => pool[r.meta.i]);
        if (!catalog.length) {
          trail.push({ rung: "vision", step: "empty-catalog" });
          return null;
        }

        // PIXELS — the candidates BOXED in the shot, numbers matching the list. The boxes are
        // burned into the screenshot and cleared after; the delta observer never sees them.
        let image = null;
        try {
          if (typeof driver.overlay === "function")
            await driver.overlay({
              op: "map",
              boxes: catalog.map((c, i) => ({ selector: c.selector, label: `${i}` })),
            });
          const os = await import("node:os");
          const path = await import("node:path");
          const fs = await import("node:fs");
          tmpFile = path.join(os.tmpdir(), `autobot-identify-${process.hrtime.bigint()}.png`);
          const out = await driver.screenshot({ path: tmpFile });
          if (out) image = fs.readFileSync(tmpFile, "base64");
        } catch {}
        try {
          if (typeof driver.overlay === "function") await driver.overlay({ op: "clear" });
        } catch {}

        // DESCRIBE — the one act selection and memory share. The agent is never asked to pick.
        let described = null;
        const describeTool = tool(
          "describe",
          "Describe what each boxed candidate element does, from what is visible.",
          {
            descriptions: z
              .array(
                z.object({
                  index: z.number().int().describe("the candidate's number — the box label and list index"),
                  name: z.string().describe("a specific, distinguishing name from what is visible, e.g. 'Puree dog food — Add to cart button'"),
                  does: z.string().describe("what the element does, specific to this page and its container"),
                  positionRefresh: z
                    .enum(["static", "dynamic"])
                    .describe("static = permanent page structure (nav, header, fixed control); dynamic = a listing/feed/result that may move or change"),
                })
              )
              .describe("one entry per boxed candidate you can account for"),
          },
          async (args) => {
            described = args.descriptions;
            return { content: [{ type: "text", text: "described" }] };
          }
        );
        const server = createSdkMcpServer({ name: "identify", version: "1.0.0", tools: [describeTool] });

        const list = catalog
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
            `The page's candidate elements are BOXED in the screenshot, each box numbered to match this list:\n${list}\n\n` +
            `Describe what each boxed element DOES — a specific name from what is visible, its function in its ` +
            `container, and whether its position is static (permanent structure) or dynamic (a listing/feed/result). ` +
            `Do not choose between them; the descriptions are the answer. Call describe exactly once, with an entry ` +
            `per candidate you can account for.\n\n(For orientation only — the task that got stuck here: ${intent})`,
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
            allowedTools: ["mcp__identify__describe"],
            systemPrompt:
              "You describe boxed web elements from a screenshot and a candidate list — what each IS and DOES, specifically. Always finish by calling describe exactly once.",
          },
        });
        for await (const m of q) {
          if (described) break;
          if (m && m.type === "result") break;
        }

        if (!Array.isArray(described) || !described.length) {
          trail.push({ rung: "vision", described: 0 });
          return null;
        }

        // THE MATCH FALLS OUT OF THE DESCRIPTIONS — the described functions are embedded and the
        // intent picks among them. The winning description rides the trail as the evidence.
        const valid = described.filter(
          (d) => Number.isInteger(d.index) && d.index >= 0 && d.index < catalog.length
        );
        if (!valid.length) {
          trail.push({ rung: "vision", described: described.length, step: "no-valid-indexes" });
          return null;
        }
        const match = await memory.searchLive(
          domain,
          valid.map((d, i) => ({ text: `${d.name}: ${d.does}`, meta: { i } })),
          intent,
          1
        );
        const FLOOR = 0.5; // below this no described function fits the intent — an honest miss
        if (!match[0] || match[0].score < FLOOR) {
          trail.push({ rung: "vision", described: valid.length, match: null });
          return null;
        }
        const winner = valid[match[0].meta.i];
        const chosen = catalog[winner.index];
        trail.push({
          rung: "vision",
          described: valid.length,
          match: { index: winner.index, score: Number(match[0].score.toFixed(3)), name: winner.name, does: winner.does },
        });
        return {
          selector: chosen.selector,
          subSelector: chosen.subSelector,
          container: chosen.container,
          // anchors are derived by learn() from the triple — no need to derive here
          elementName: winner.name || chosen.innerText || chosen.selector,
          elementFunctionality: winner.does || `${chosen.type} — ${chosen.innerText || ""}`.trim(),
          type: chosen.type,
          positionRefresh: winner.positionRefresh === "static" ? "static" : "dynamic",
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
