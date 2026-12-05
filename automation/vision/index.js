// RFC-084 — THE VISION RUNG, the ladder's last resort, rebuilt from the legacy ElementIdentifier.
//
// memory → structural → VISION. The cheap rungs resolve most things deterministically; when they
// both miss — an unknown page, a redesign, content with no stable structure — this rung looks at
// the page the way a person would: it labels the interactive elements with numbers, screenshots
// the viewport, and asks a vision model which numbered element matches the intent, scrolling the
// page in sections until it finds one or runs out. The model also NAMES the element (semantic
// label + what it does) and judges whether its position is static or dynamic — which is what the
// mechanical rungs could never produce, and what makes the learned record good on the next visit.
//
// It is MOUNTED, not required: createLadder() wires it only when a key exists, so with no key the
// ladder simply reports an honest miss instead of pretending. A model failure is a miss too —
// every error path returns null, never throws, so a down model degrades the ladder, never breaks it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SYS = `You are a web-UI analyst. You are shown a screenshot of a web page with interactive elements outlined in green and numbered in the top-left of each box. Decide which single numbered element best matches the search intent, and describe it.`;

const TOOL = {
  type: "function",
  function: {
    name: "pick",
    description: "Report the best-matching numbered element, or that none match.",
    parameters: {
      type: "object",
      properties: {
        elementNumber: { type: "number", description: "The number of the best-matching element, or 0 if none on this screen match." },
        matchQuality: { type: "string", enum: ["full-match", "partial-match", "no-match"], description: "How well it matches the intent." },
        elementName: { type: "string", description: "A specific, distinguishing name for the chosen element from what is visible, e.g. 'Puree dog food — Add to cart button'. 'n/a' if none." },
        elementFunctionality: { type: "string", description: "What the element does, specific to this page. 'n/a' if none." },
        positionRefresh: { type: "string", enum: ["static", "dynamic"], description: "static = part of the page's permanent structure (nav, header, fixed control); dynamic = may move/change (a listing, a feed item, a search result)." },
      },
      required: ["elementNumber", "matchQuality"],
    },
  },
};

function criteria(target) {
  const lines = [];
  if (target.intent) lines.push(`Intent: ${target.intent}`);
  if (target.item) lines.push(`Item: ${target.item}`);
  if (target.container) lines.push(`Within: ${target.container}`);
  if (target.elementName) lines.push(`Element name: ${target.elementName}`);
  if (target.innerText) lines.push(`Visible text: ${target.innerText}`);
  if (target.type) lines.push(`Kind: ${target.type}`);
  return lines.join("\n") || "the element the user is trying to act on";
}

export function createVision({ model = "gpt-4o", apiKey = process.env.OPENAI_API_KEY, maxSections = 4 } = {}) {
  if (!apiKey) return null; // no key → no rung; the ladder stays honest about the miss
  let _openai = null;
  const client = async () => {
    if (_openai) return _openai;
    const { default: OpenAI } = await import("openai");
    _openai = new OpenAI({ apiKey });
    return _openai;
  };

  // Ask the model to pick a numbered element from one screenshot.
  const askPick = async (b64, target) => {
    try {
      const openai = await client();
      const res = await openai.chat.completions.create({
        model,
        temperature: 0,
        tools: [TOOL],
        tool_choice: { type: "function", function: { name: "pick" } },
        messages: [
          { role: "system", content: SYS },
          {
            role: "user",
            content: [
              { type: "text", text: `Search criteria:\n${criteria(target)}\n\nPick the matching numbered element.` },
              { type: "image_url", image_url: { url: `data:image/png;base64,${b64}`, detail: "high" } },
            ],
          },
        ],
      });
      const call = res.choices?.[0]?.message?.tool_calls?.[0];
      if (!call) return null;
      return JSON.parse(call.function.arguments);
    } catch {
      return null; // a model failure is a miss, never a throw
    }
  };

  const shoot = async (driver) => {
    const file = path.join(os.tmpdir(), `autobot-vision-${process.hrtime.bigint()}.png`);
    try {
      const out = await driver.screenshot({ path: file });
      if (!out) return null;
      const b64 = fs.readFileSync(file, "base64");
      fs.unlink(file, () => {});
      return b64;
    } catch {
      return null;
    }
  };

  return {
    // identify(driver, {domain, target, trail}) → a resolved element record, or null.
    async identify({ driver, domain, target = {}, trail = [] }) {
      // the interactive records (selector + subSelector + anchors + type) the labels paint onto
      const containers = await driver.readDom({ mode: "containers" });
      const items = await driver.readDom({
        mode: "interactive",
        containers: containers.length ? containers : [{ selector: "body", containerNumber: 1 }],
        targetType: target.type,
      });
      if (!items.length) {
        trail.push({ rung: "vision", step: "no-interactive" });
        return null;
      }

      // section by section: label what's on screen, ask, scroll if no match, until found or spent
      let section = 0;
      let lastTop = -1;
      while (section < maxSections) {
        const drawn = (await driver.readDom({ mode: "label", elements: items })).drawn || [];
        if (drawn.length) {
          const b64 = await shoot(driver);
          await driver.readDom({ mode: "label", op: "clear" }).catch(() => {});
          if (b64) {
            const pick = await askPick(b64, target);
            trail.push({ rung: "vision", section, labelled: drawn.length, pick: pick ? { n: pick.elementNumber, q: pick.matchQuality } : null });
            if (pick && pick.elementNumber > 0 && pick.matchQuality !== "no-match") {
              const chosen = drawn.find((d) => d.n === pick.elementNumber);
              if (chosen) {
                // derive resilient anchors for the concrete path, so memory heals next time
                let anchors = "";
                try {
                  const a = await driver.readDom({ mode: "anchors", op: "derive", selector: chosen.selector, subSelector: chosen.subSelector });
                  anchors = (a && a.anchors) || "";
                } catch {}
                return {
                  selector: chosen.selector,
                  subSelector: chosen.subSelector,
                  container: chosen.container,
                  anchors,
                  elementName: pick.elementName && pick.elementName !== "n/a" ? pick.elementName : chosen.innerText || chosen.selector,
                  elementFunctionality: pick.elementFunctionality && pick.elementFunctionality !== "n/a" ? pick.elementFunctionality : `${chosen.type} — ${chosen.innerText || ""}`.trim(),
                  type: chosen.type,
                  positionRefresh: pick.positionRefresh === "static" ? "static" : "dynamic",
                  rung: "vision",
                };
              }
            }
          }
        } else {
          await driver.readDom({ mode: "label", op: "clear" }).catch(() => {});
        }
        // nothing matched here — scroll a section and try again, unless the page cannot move
        const where = await driver.scroll({ direction: "down", multiple: 1.6 });
        section += 1;
        if (!where || where.top == null || where.top === lastTop) break; // bottom reached
        lastTop = where.top;
      }
      trail.push({ rung: "vision", step: "exhausted", sections: section });
      return null;
    },
  };
}

export default createVision;
