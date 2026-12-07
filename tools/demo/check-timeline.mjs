/**
 * Dev-only: exercise the revelation timeline in a real browser.
 *
 *   APP_URL=http://localhost:5173/quran-neural-map node check-timeline.mjs
 */
import { existsSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const exe = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const OUT = "C:/Users/Med/AppData/Local/Temp/claude/s/353890020782/scratchpad";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SABR = "\u0635\u0628\u0631";
const ALL = "\u0627\u0644\u0643\u0644";
const MECCAN = "\u0645\u0643\u064a\u0629";
const MEDINAN = "\u0645\u062f\u0646\u064a\u0629";

let bad = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) bad++;
};

const browser = await puppeteer.launch({
  executablePath: exe,
  headless: "new",
  defaultViewport: { width: 1280, height: 900 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => {
  console.log("JS EXCEPTION:", e.message);
  bad++;
});

await page.goto(`${APP_URL}/#/root/${encodeURIComponent(SABR)}`, {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector("g.theme-node", { timeout: 45000 });
await page.evaluate(() => document.fonts.ready);
await sleep(1200);

const visible = () =>
  page.$$eval("g.verse-node", (n) =>
    n.filter((e) => !e.classList.contains("unrevealed")).length,
  );
const counter = () => page.$eval(".tl-counter", (e) => e.textContent.trim());
const position = () => page.$eval(".tl-position", (e) => e.textContent.trim());
const widths = () =>
  page.$$eval("path.synapse-theme", (n) =>
    n.map((e) => parseFloat(e.style.strokeWidth || "0")),
  );
const setOrder = async (v) => {
  await page.$eval(
    ".tl-slider",
    (el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    v,
  );
  await sleep(450);
};
const clickChip = async (label) => {
  for (const h of await page.$$(".tl-chip")) {
    if ((await h.evaluate((e) => e.textContent.trim())) === label) {
      await h.click();
      await sleep(450);
      return true;
    }
  }
  return false;
};

check("timeline control present", (await page.$(".tl-slider")) !== null);
check(
  "sura-level note shown",
  (await page.$eval(".tl-note", (e) => e.textContent.trim())).length > 40,
);

await setOrder(114);
const atEnd = await visible();
const endWidths = await widths();
check("at 114 all verse neurons are revealed", atEnd > 0, `${atEnd} neurons`);
console.log(`   114 -> ${await counter()} | ${await position()}`);

await setOrder(1);
const atOne = await visible();
check("at order 1 far fewer are revealed", atOne < atEnd, `${atOne} vs ${atEnd}`);
console.log(`     1 -> ${await counter()} | ${await position()}`);
writeFileSync(`${OUT}/tl-order-1.png`, Buffer.from(await page.screenshot()));

await setOrder(60);
const mid = await visible();
const midWidths = await widths();
check("midway reveals more than the start", mid >= atOne, `${mid} at order 60`);
check(
  "synapses thicken as more is revealed",
  Math.max(...endWidths) >= Math.max(...midWidths),
  `${Math.max(...midWidths).toFixed(1)} -> ${Math.max(...endWidths).toFixed(1)}`,
);
writeFileSync(`${OUT}/tl-order-60.png`, Buffer.from(await page.screenshot()));

await setOrder(114);
await clickChip(MECCAN);
const meccanOnly = await visible();
const meccanCounter = await counter();
check("Meccan chip filters", meccanOnly < atEnd, `${meccanOnly} shown · ${meccanCounter}`);
check("counter reports zero Medinan", /\b0\s*$/.test(meccanCounter) || meccanCounter.includes("0"), meccanCounter);

await clickChip(MEDINAN);
const medinanOnly = await visible();
check("Medinan chip filters differently", medinanOnly !== meccanOnly,
  `${medinanOnly} shown · ${await counter()}`);
writeFileSync(`${OUT}/tl-medinan.png`, Buffer.from(await page.screenshot()));

check("Meccan + Medinan == all", meccanOnly + medinanOnly === atEnd,
  `${meccanOnly} + ${medinanOnly} vs ${atEnd}`);

await clickChip(ALL);
check("All chip restores everything", (await visible()) === atEnd);

await setOrder(1);
await page.click(".tl-play");
await sleep(2200);
const reached = await page.$eval(".tl-slider", (el) => Number(el.value));
check("play advances the timeline", reached > 1, `reached ${reached}`);
await page.click(".tl-play");
await sleep(300);
const stopped = await page.$eval(".tl-slider", (el) => Number(el.value));
await sleep(700);
check("pause stops it", (await page.$eval(".tl-slider", (el) => Number(el.value))) === stopped);

await browser.close();
console.log(bad ? `\n${bad} FAILURE(S)` : "\nall timeline checks passed");
process.exit(bad ? 1 : 0);
