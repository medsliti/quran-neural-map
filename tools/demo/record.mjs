/**
 * Records the demo GIF by driving the running dev server in the browser that
 * is already installed on this machine.
 *
 *   npm run record -- [--url <base>] [--out ../../docs/demo.gif]
 *
 * Dev-only tooling: it is not part of the app, and the app does not depend on
 * it. Nothing here touches the Quran data.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import gifenc from "gifenc";
import { PNG } from "pngjs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const { GIFEncoder, applyPalette, quantize } = gifenc;

const HERE = dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const URL_BASE = arg("url", APP_URL);
const OUT = resolve(HERE, arg("out", "../../docs/demo.gif"));
const COLOURS = Number(arg("colours", "160"));
const FPS = Number(arg("fps", "10"));
// The browser is sized to the GIF's exact pixel size, so frames are never
// resampled: text stays as crisp as it is on screen.
const WIDTH = Number(arg("width", "1060"));
const HEIGHT = Number(arg("height", "700"));

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

function findBrowser() {
  const explicit = arg("browser", process.env.CHROME_PATH);
  if (explicit) return explicit;
  const hit = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!hit) throw new Error("No Chrome or Edge found; pass --browser <path>");
  return hit;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Grab one frame at native resolution as {data, width, height} RGBA. */
async function frame(page, clip) {
  const shot = await page.screenshot({ type: "png", clip });
  const png = PNG.sync.read(Buffer.from(shot));
  return { data: png.data, width: png.width, height: png.height };
}

/** Capture `count` frames `delay` ms apart, optionally running a step first. */
let captureClip;

async function capture(page, frames, { count, delay = 1000 / FPS, before }) {
  if (before) await before();
  for (let i = 0; i < count; i++) {
    frames.push(await frame(page, captureClip));
    await sleep(delay);
  }
}

async function main() {
  const executablePath = findBrowser();
  console.log("browser:", executablePath);
  console.log("url:    ", URL_BASE);

  const browser = await puppeteer.launch({
    executablePath,
    headless: "new",
    args: ["--hide-scrollbars", "--force-device-scale-factor=1"],
    defaultViewport: { width: WIDTH, height: HEIGHT },
  });

  const page = await browser.newPage();
  page.on("requestfailed", (r) =>
    console.log("  request failed:", r.url(), r.failure()?.errorText),
  );
  page.on("response", (r) => {
    if (r.status() >= 400) console.log("  HTTP", r.status(), r.url());
  });
  page.on("pageerror", (e) => console.log("  page exception:", e.message));

  const SABR = "\u0635\u0628\u0631"; // derived, not typed as Arabic in source
  const RAHM = "\u0631\u062D\u0645";

  await page.goto(`${URL_BASE}/#/${encodeURIComponent(SABR)}`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForSelector("g.theme-node", { timeout: 30_000 });
  await sleep(900);

  // crop off the footer: the map and panel are what the demo is about
  captureClip = await page.$eval(".stage", (el) => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: 0,
      width: Math.round(r.width),
      height: Math.round(r.bottom),
    };
  });

  const frames = [];

  // 1. the map at rest, pulses travelling along the synapses
  await capture(page, frames, { count: 20 });

  // 2. hover a theme neuron: everything else dims
  await capture(page, frames, {
    count: 18,
    before: async () => {
      const node = await page.$("g.theme-node");
      await node.hover();
    },
  });

  // 3. click a verse neuron: the panel shows the verse text
  await capture(page, frames, {
    count: 22,
    before: async () => {
      const verse = await page.$("g.verse-node .verse-core");
      await verse.hover();
      await sleep(250);
      await verse.click();
    },
  });

  // 4. search a different root
  await capture(page, frames, {
    count: 10,
    before: async () => {
      await page.mouse.move(640, 760);
      await page.click("#search-input", { clickCount: 3 });
      await page.type("#search-input", RAHM, { delay: 160 });
    },
  });
  await capture(page, frames, {
    count: 24,
    before: async () => {
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        (root) => document.querySelector(".nucleus-label")?.textContent?.replace(/\s/g, "") === root,
        { timeout: 20_000 },
        RAHM,
      );
      await page.mouse.move(640, 780);
      await sleep(400);
    },
  });

  await browser.close();

  const { width, height } = frames[0];
  console.log(`encoding ${frames.length} frames at ${width}x${height}`);

  // One palette for the whole animation, built from a spread of frames, so
  // colours never shift between frames and each frame can be diffed against
  // the last.
  const sampleIdx = [0, Math.floor(frames.length / 3), Math.floor((2 * frames.length) / 3)];
  const sample = Buffer.concat(sampleIdx.map((i) => frames[i].data));
  const palette = quantize(sample, COLOURS - 1);
  const transparentIndex = palette.length;
  palette.push([0, 0, 0, 0]);

  const gif = GIFEncoder();
  const delay = Math.round(1000 / FPS);
  let prev = null;
  let skipped = 0;

  for (const f of frames) {
    const index = applyPalette(f.data, palette);
    if (prev) {
      // pixels identical to the previous frame become transparent, which the
      // GIF leaves untouched - most of this page never changes
      for (let p = 0, q = 0; p < index.length; p++, q += 4) {
        if (
          f.data[q] === prev[q] &&
          f.data[q + 1] === prev[q + 1] &&
          f.data[q + 2] === prev[q + 2]
        ) {
          index[p] = transparentIndex;
          skipped++;
        }
      }
    }
    gif.writeFrame(index, width, height, {
      palette,
      delay,
      transparent: true,
      transparentIndex,
      dispose: 1,
    });
    prev = f.data;
  }
  gif.finish();
  const total = frames.length * width * height;
  console.log(`  ${((skipped / total) * 100).toFixed(1)}% of pixels unchanged`);

  mkdirSync(dirname(OUT), { recursive: true });
  const bytes = gif.bytes();
  writeFileSync(OUT, bytes);
  console.log(`wrote ${OUT} (${(bytes.length / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
