/**
 * Dev-only: the people mode, end to end, including label quality.
 *
 *   APP_URL=http://localhost:5173/quran-neural-map node check-people.mjs
 */
import { existsSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const exe = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const OUT = "C:/Users/Med/AppData/Local/Temp/claude/s/353890020782/scratchpad";
const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 820 },
  { name: "tablet ", width: 820, height: 1100 },
  { name: "phone  ", width: 390, height: 844 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) bad++;
};

const browser = await puppeteer.launch({ executablePath: exe, headless: "new" });
const page = await browser.newPage();
page.on("pageerror", (e) => {
  console.log("JS EXCEPTION:", e.message);
  bad++;
});

const goto = async (hash, wait) => {
  await page.goto(`${APP_URL}/${hash}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(wait, { timeout: 45000 });
  await page.evaluate(() => document.fonts.ready);
  await sleep(600);
};

// --- the map --------------------------------------------------------------
await page.setViewport(VIEWPORTS[0]);
await goto("#/people", "g.person-node");
const nodes = await page.$$eval("g.person-node", (n) => n.length);
check("every person is on the map", nodes === 44, `${nodes} nodes`);

const shapes = await page.evaluate(() => ({
  circles: document.querySelectorAll(".cat-prophet circle.person-core").length,
  squares: document.querySelectorAll(
    ".cat-person rect.person-core:not([transform])",
  ).length,
  diamonds: document.querySelectorAll(
    '.cat-unseen rect.person-core[transform*="rotate"]',
  ).length,
}));
check("prophets are circles", shapes.circles === 25, `${shapes.circles}`);
check("other people are squares", shapes.squares === 13, `${shapes.squares}`);
check("the unseen are diamonds", shapes.diamonds === 6, `${shapes.diamonds}`);
check(
  "legend shows three shapes",
  (await page.$$eval(".legend-mark", (n) => new Set([...n].map((e) => e.className.match(/shape-\w+/)[0])).size)) === 3,
);
check(
  "the curated-passage caveat is shown",
  (await page.$eval(".panel-note", (e) => e.textContent)).length > 40,
);
writeFileSync(`${OUT}/people-map.png`, Buffer.from(await page.screenshot()));

// --- labels, at three viewports ------------------------------------------
for (const vp of VIEWPORTS) {
  await page.setViewport(vp);
  await goto("#/people", "g.person-node");
  const res = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll("text.person-label")].map((e) => {
      const bb = e.getBBox();
      const m = e
        .closest("g.person-node")
        .getAttribute("transform")
        .match(/translate\(([-\d.]+),([-\d.]+)\)/);
      return { key: e.textContent, x: bb.x + +m[1], y: bb.y + +m[2], w: bb.width, h: bb.height };
    });
    let overlaps = 0;
    const offenders = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const c = boxes[j];
        if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h) {
          overlaps++;
          if (offenders.length < 3) offenders.push(`${a.key}/${c.key}`);
        }
      }
    const inside = (x, y) => ((x - 500) / 444) ** 2 + ((y - 362) / 318) ** 2 <= 1.002;
    const outside = boxes
      .flatMap((l) => [
        [l.x, l.y],
        [l.x + l.w, l.y],
        [l.x, l.y + l.h],
        [l.x + l.w, l.y + l.h],
      ])
      .filter(([x, y]) => !inside(x, y)).length;
    return { labels: boxes.length, overlaps, offenders, outside };
  });
  if (res.overlaps || res.outside) bad++;
  console.log(`${vp.name} labels`.padEnd(18), JSON.stringify(res));
}

// --- one person -----------------------------------------------------------
await page.setViewport(VIEWPORTS[0]);
await goto("#/people/musa", "g.theme-node");
check("a person's roots are drawn as themes",
  (await page.$$eval("g.theme-node", (n) => n.length)) > 0);
check("the person panel names them",
  (await page.$eval(".panel-title", (e) => e.textContent.trim())).length > 0,
  await page.$eval(".panel-title", (e) => e.textContent.trim()));

// --- a person and a root --------------------------------------------------
const firstRoot = await page.$eval("g.theme-node", (e) => e.getAttribute("data-theme"));
await goto(`#/people/musa/root/${encodeURIComponent(firstRoot)}`, ".verse");
const verses = await page.$$eval(".verse .verse-text", (n) => n.length);
check("person+root lists verses from the shards", verses > 0, `${verses} verses`);
check("the URL is the deep link",
  (await page.evaluate(() => location.hash)).includes("/root/"));
writeFileSync(`${OUT}/people-root.png`, Buffer.from(await page.screenshot()));

// --- the strip on a root map ---------------------------------------------
const SABR = "\u0635\u0628\u0631";
await goto(`#/root/${encodeURIComponent(SABR)}`, "g.theme-node");
await sleep(900);
const strip = await page.$$eval(".people-strip-wrap .chip-button", (n) =>
  n.map((e) => e.textContent.trim()),
);
check("root maps carry a People strip", strip.length > 0, strip.join(", "));
if (strip.length) {
  await page.click(".people-strip-wrap .chip-button");
  await page.waitForSelector("g.theme-node", { timeout: 45000 });
  await sleep(500);
  check("the strip links into the people mode",
    (await page.evaluate(() => location.hash)).includes("/people/"),
    await page.evaluate(() => location.hash));
}

// --- drafts ---------------------------------------------------------------
await page.goto(`${APP_URL}/?drafts=1#/people/ayyub`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".panel-title", { timeout: 45000 });
await sleep(900);
const draftScope = await page.$$eval(".stats dd", (n) => n.map((e) => e.textContent));
check("?drafts=1 widens the scope", Number(draftScope[2]) > 4,
  `scope verses: ${draftScope[2]}`);

await browser.close();
console.log(bad ? `\n${bad} FAILURE(S)` : "\nall people checks passed");
process.exit(bad ? 1 : 0);
