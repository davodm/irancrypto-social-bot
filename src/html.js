/** Render a Handlebars template to a JPEG with headless Chromium */
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Handlebars from "handlebars";
import puppeteer from "puppeteer-core";

const STATIC = new URL("../static/", import.meta.url);

export function renderTemplate(name, data) {
  const template = readFileSync(new URL(`templates/${name}.html`, STATIC), "utf8");
  // Inline local images: setContent has no base URL to resolve them against
  return Handlebars.compile(template)(data).replace(
    /\.\.\/images\/([\w-]+\.png)/g,
    (_, file) => `data:image/png;base64,${readFileSync(new URL(`images/${file}`, STATIC), "base64")}`
  );
}

/** CHROMIUM points to a local browser; on Lambda it comes from the @sparticuz/chromium layer */
async function launch() {
  if (process.env.CHROMIUM) return puppeteer.launch({ executablePath: process.env.CHROMIUM });
  const { default: chromium } = await import("@sparticuz/chromium");
  return puppeteer.launch({
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    headless: "shell",
  });
}

/** @returns {Promise<string>} Path of the written image */
export async function createImage(name, data, fileName) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1024, height: 1024, deviceScaleFactor: 2 });
    await page.setContent(renderTemplate(name, data));
    // Web font text is invisible until loaded, and "load" does not wait for it
    await page.evaluate(() => document.fonts.ready);
    // setContent waits for load, so anything still empty has failed
    const broken = await page.$$eval("img", (all) => all.filter((i) => !i.naturalWidth).map((i) => i.src.slice(0, 100)));
    if (broken.length) throw new Error(`${name}: images failed to load: ${broken.join(", ")}`);
    const path = join(tmpdir(), fileName);
    await page.screenshot({ type: "jpeg", quality: 90, path });
    return path;
  } finally {
    await browser.close();
  }
}
