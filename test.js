/**
 * Renders jobs with real API data and prints their text. Posts nothing.
 * Usage: npm run test:functional -- [daily|rate|weekly|monthly]
 */
import { JOBS } from "./src/content.js";

for (const job of process.argv[2] ? [process.argv[2]] : Object.keys(JOBS)) {
  try {
    const { images, texts } = await JOBS[job]();
    console.log(`\n=== ${job} ===\nImages: ${images.join(", ")}`);
    for (const [channel, text] of Object.entries(texts)) {
      console.log(`\n--- ${channel} (${text.length} chars) ---\n${text}`);
    }
  } catch (error) {
    console.error(`${job} failed:`, error.message);
    process.exitCode = 1;
  }
}
