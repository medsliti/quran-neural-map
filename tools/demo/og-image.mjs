/**
 * Dev-only: render the social preview image.
 *
 *   node og-image.mjs [--root Sbr] [--out ../../web/public/og-image.png]
 *
 * Exactly 1200x630, captured from the running dev server at native
 * resolution, with the chrome hidden so the card is just the map.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

const WIDTH = 1200;
const HEIGHT = 630;
const OUT = resolve(HERE, arg("out", "../../web/public/og-image.png"));
const BASE = arg("url", APP_URL);

// Buckwalter -> Arabic, so no Arabic is typed into this file
const BW = { S: "\u0635", b: "\u0628", r: "\u0631", H: "\u062D", m: "\u0645",
             l: "\u0644", w: "\u0648", E: "\u0639", n: "\u0646" };
const root = [...arg("root", "Sbr")].map((c) => BW[c] ?? c).join("");

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--hide-scrollbars", "--force-device-scale-factor=1"],
  defaultViewport: { width: WIDTH, height: HEIGHT },
});
const page = await browser.newPage();
await page.goto(`${BASE}/#/root/${encodeURIComponent(root)}`, {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector("g.theme-node", { timeout: 30000 });

// the card shows the map alone: no panel, no footer, no search box
await page.addStyleTag({
  content: `
    html, body { height: ${HEIGHT}px; overflow: hidden; }
    #panel, .footer, .search, #status, .topbar { display: none !important; }
    #app { height: ${HEIGHT}px; }
    .stage { height: ${HEIGHT}px; min-height: 0; }
    .canvas { height: ${HEIGHT}px; width: 100%; }
    .canvas svg { max-height: none; width: 100%; height: ${HEIGHT}px; }
    .nucleus-breath { animation: none; }
    #og-title {
      position: fixed;
      top: 26px;
      inset-inline-start: 36px;
      display: flex;
      align-items: center;
      gap: 12px;
      font-family: "IBM Plex Sans Arabic", system-ui, sans-serif;
      font-size: 26px;
      font-weight: 600;
      color: #1f2430;
      z-index: 5;
    }
    #og-title i {
      width: 16px; height: 16px; border-radius: 50%;
      background: #f0a23b; box-shadow: 0 0 0 6px rgba(240,162,59,.18);
      display: inline-block;
    }
  `,
});

// the title is re-added as an overlay, since the app chrome is hidden
await page.evaluate((text) => {
  const el = document.createElement("div");
  el.id = "og-title";
  el.dir = "rtl";
  const dot = document.createElement("i");
  const span = document.createElement("span");
  span.textContent = text;
  el.append(dot, span);
  document.body.append(el);
}, await page.title().then((t) => t.split("—").pop().trim()));

await new Promise((r) => setTimeout(r, 1200));

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  Buffer.from(
    await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    }),
  ),
);
await browser.close();
console.log(`wrote ${OUT} (${WIDTH}x${HEIGHT})`);
