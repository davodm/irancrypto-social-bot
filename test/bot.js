import { test } from "node:test";
import assert from "node:assert";
import { jobsFor } from "../index.js";
import { openingLine } from "../src/ai.js";
import { getPopular } from "../src/api.js";
import { renderTemplate } from "../src/html.js";
import { buildPayload } from "../src/postiz.js";

const reply = (body) => async () => Response.json(body);

test("jobsFor follows the Tehran calendar", () => {
  // Friday 21:00 UTC is already Saturday in Tehran
  assert.deepStrictEqual(jobsFor(new Date("2027-01-08T21:00:00Z")), ["daily", "rate", "weekly"]);
  assert.deepStrictEqual(jobsFor(new Date("2027-02-01T05:30:00Z")), ["daily", "rate", "monthly"]);
  assert.deepStrictEqual(jobsFor(new Date("2027-01-06T05:30:00Z")), ["daily", "rate"]);
});

test("buildPayload creates one post per channel and drafts unless DRY_RUN is false", () => {
  Object.assign(process.env, { POSTIZ_X_ID: "x1", POSTIZ_TELEGRAM_ID: "t1", POSTIZ_INSTAGRAM_ID: "i1" });
  delete process.env.DRY_RUN;
  const payload = buildPayload({ x: "a", telegram: "b", instagram: "c" }, []);

  assert.strictEqual(payload.type, "draft");
  assert.deepStrictEqual(
    payload.posts.map((p) => [p.integration.id, p.value[0].content, p.settings.__type]),
    [["x1", "a", "x"], ["t1", "b", "telegram"], ["i1", "c", "instagram"]]
  );
  process.env.DRY_RUN = "false";
  assert.strictEqual(buildPayload({ x: "a" }, []).type, "now");
});

test("stale or empty API data is rejected", async (t) => {
  process.env.IRANCRYPTO_API_KEY = "k";
  t.mock.method(globalThis, "fetch", reply([{ last_update: { date: "2000-01-01T00:00:00Z" } }]));
  await assert.rejects(getPopular(), /stale/);
  t.mock.method(globalThis, "fetch", reply([]));
  await assert.rejects(getPopular(), /no data/);
});

test("AI line is dropped when it carries numbers or links", async (t) => {
  process.env.AI_API_KEY = "k";
  const say = (content) => t.mock.method(globalThis, "fetch", reply({ choices: [{ message: { content } }] }));
  say('"Markets are busy today"');
  assert.strictEqual(await openingLine("x"), "Markets are busy today");
  say("Up 5% on example.com");
  assert.strictEqual(await openingLine("x"), "");
});

test("local images are inlined", () => {
  const html = renderTemplate("table-coin", { theme: { logo: "logo-footer-dark.png" }, tokens: [] });
  assert.doesNotMatch(html, /\.\.\/images/);
});

test("recap slide renders bars and price table", () => {
  const html = renderTemplate("slide", { bars: [{ name: "Saraf", width: 50 }], prices: [{ name: "Bitcoin", range: "7.4%" }] });
  assert.match(html, /width: 50%/);
  assert.match(html, /7\.4%/);
});
