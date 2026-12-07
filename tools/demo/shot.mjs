/**
 * Dev-only: take one screenshot of the running app.
 *   node shot.mjs <out.png> [--root Sbr] [--state map|hover|verse] [--clip panel|canvas]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const out = process.argv[2];
const state = arg("state", "map");
const clip = arg("clip", "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// roots are given in Buckwalter and transliterated here, so no Arabic is
// typed into this file
const BW = { S: "\u0635", b: "\u0628", r: "\u0631", l: "\u0644", w: "\u0648", H: "\u062D", m: "\u0645", E: "\u0639", n: "\u0646" };
const toArabic = (s) => [...s].map((c) => BW[c] ?? c).join("");
const root = toArabic(arg("root", "Sbr"));
const rawHash = arg("hash", "");

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--hide-scrollbars"],
  defaultViewport: { width: 1280, height: 820 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("page exception:", e.message));
const target = rawHash || `#/root/${encodeURIComponent(root)}`;
await page.goto(`${APP_URL}/${target}`, {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector(arg("wait", "g.theme-node, g.similar-node"), {
  timeout: 45000,
});
await sleep(1100);

if (state === "hover") {
  await (await page.$("g.theme-node")).hover();
  await sleep(600);
}
if (state === "theme") {
  const t = await page.$("g.theme-node .theme-core");
  await t.hover();
  await new Promise((r) => setTimeout(r, 200));
  await t.click();
  await new Promise((r) => setTimeout(r, 700));
  await page.mouse.move(640, 790);
  await new Promise((r) => setTimeout(r, 400));
}
if (state === "verse") {
  const v = await page.$("g.verse-node .verse-core");
  await v.hover();
  await sleep(200);
  await v.click();
  await sleep(700);
  await page.mouse.move(640, 790);
  await sleep(400);
}

let options = { type: "png" };
if (clip === "panel") {
  const box = await page.$eval("#panel", (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 700) };
  });
  options.clip = box;
} else if (clip === "canvas") {
  const box = await page.$eval("#canvas", (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  options.clip = box;
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(await page.screenshot(options)));
await browser.close();
console.log("wrote", out);
