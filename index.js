import { JOBS } from "./src/content.js";
import { uploadMedia, createPost } from "./src/postiz.js";

/** Jobs due on the given instant, judged by the Tehran calendar */
export function jobsFor(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tehran", weekday: "short", day: "numeric" })
    .formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;

  return [
    "daily",
    "rate",
    ...(part("weekday") === "Sat" ? ["weekly"] : []),
    ...(part("day") === "1" ? ["monthly"] : []),
  ];
}

async function publish(job) {
  const { images, texts } = await JOBS[job]();
  const media = await Promise.all(images.map(uploadMedia));
  await createPost(texts, media);
  console.log({ job, status: "sent", channels: Object.keys(texts) });
}

/** Scheduled by EventBridge. Invoke with {"job": "daily"} to run a single job. */
export async function handler(event = {}) {
  if (event.job && !Object.hasOwn(JOBS, event.job)) {
    throw new Error(`Unknown job "${event.job}". Use one of: ${Object.keys(JOBS).join(", ")}`);
  }

  const failures = [];
  // ponytail: one job at a time so only one Chromium runs in 1024 MB; parallelise if the timeout gets tight
  for (const job of event.job ? [event.job] : jobsFor()) {
    try {
      await publish(job);
    } catch (error) {
      // .stack, because an Error nested in an object serialises as {}
      console.error({ job, status: "failed", error: error.stack });
      failures.push(job);
    }
  }

  // Throwing marks the invocation as failed in the Lambda Errors metric
  if (failures.length) throw new Error(`Failed jobs: ${failures.join(", ")}`);
}
