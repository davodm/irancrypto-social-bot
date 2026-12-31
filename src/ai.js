/** Optional opening line from any OpenAI-compatible API. Returns "" on any problem. */
import { env } from "./env.js";

// X auto-links bare domains and bills posts with links at a much higher rate
const LINK = /https?:\/\/|\b[\w-]+\.[a-z]{2,}\b/i;

export async function openingLine(facts) {
  if (!process.env.AI_API_KEY) return "";
  try {
    const base = env("AI_BASE_URL", "https://api.openai.com/v1").replace(/\/+$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("AI_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env("AI_MODEL", "gpt-4o-mini"),
        messages: [
          {
            role: "system",
            content:
              "Write one short, lively opening sentence in English for a post by IranCrypto, a crypto market monitor in Iran. " +
              "No numbers, links, domain names, hashtags or financial advice. Output only the sentence.",
          },
          { role: "user", content: facts },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);

    const line = (await response.json()).choices?.[0]?.message?.content?.trim().replace(/^["']|["']$/g, "") ?? "";
    return line.length <= 120 && !/[\d#\n*]/.test(line) && !LINK.test(line) ? line : "";
  } catch (error) {
    console.warn(`No AI opening line: ${error.message}`);
    return "";
  }
}
