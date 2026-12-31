/**
 * Postiz Public API client
 * https://docs.postiz.com/public-api/introduction
 */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { env } from "./env.js";

const CHANNELS = {
  x: { env: "POSTIZ_X_ID", settings: { __type: "x", who_can_reply_post: "everyone" } },
  telegram: { env: "POSTIZ_TELEGRAM_ID", settings: { __type: "telegram" } },
  instagram: { env: "POSTIZ_INSTAGRAM_ID", settings: { __type: "instagram", post_type: "post" } },
};

async function request(path, body, headers = {}) {
  const base = env("POSTIZ_API_URL").replace(/\/+$/, "");
  const response = await fetch(`${base}/public/v1/${path}`, {
    method: "POST",
    headers: { Authorization: env("POSTIZ_API_KEY"), ...headers },
    body,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    throw new Error(`Postiz /${path} failed: ${response.status} ${(await response.text()).slice(0, 500)}`);
  }
  return response.json();
}

export async function uploadMedia(filePath) {
  const form = new FormData();
  form.append("file", new Blob([await readFile(filePath)], { type: "image/jpeg" }), basename(filePath));
  const { id, path } = await request("upload", form);
  return { id, path };
}

/**
 * @param {Object<string, string>} texts - Channel name to post text
 * @param {{id: string, path: string}[]} media
 */
export function buildPayload(texts, media) {
  return {
    // Anything but an explicit "false" stays a draft, so a missing variable cannot publish
    type: env("DRY_RUN", "true").toLowerCase() === "false" ? "now" : "draft",
    date: new Date().toISOString(),
    shortLink: false,
    tags: [],
    posts: Object.entries(texts).map(([channel, content]) => ({
      integration: { id: env(CHANNELS[channel].env) },
      value: [{ content, image: media }],
      settings: CHANNELS[channel].settings,
    })),
  };
}

export function createPost(texts, media) {
  return request("posts", JSON.stringify(buildPayload(texts, media)), {
    "Content-Type": "application/json",
  });
}
