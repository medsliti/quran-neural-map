/**
 * Dev-only: the mutashabihat mode, end to end in a real browser.
 *
 *   APP_URL=http://localhost:5173/quran-neural-map node check-mutashabihat.mjs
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

const goto = async (hash, wait) => {
  await page.goto(`${APP_URL}/${hash}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(wait, { timeout: 45000 });
  await page.evaluate(() => document.fonts.ready);
  await sleep(500);
};

// --- browse ---------------------------------------------------------------
await goto("#/mutashabihat", ".sura-row");
const suraRows = await page.$$eval(".sura-row", (n) => n.length);
check("browse lists suras with look-alikes", suraRows > 20, `${suraRows} suras`);
check(
  "each sura row carries a count badge",
  (await page.$$eval(".sura-row .count-badge", (n) => n.length)) === suraRows,
);

// --- one sura -------------------------------------------------------------
await goto("#/mutashabihat/sura/2", ".verse-row");
const verseRows = await page.$$eval(".verse-row", (n) => n.length);
check("sura view lists its verses", verseRows > 5, `${verseRows} verses in sura 2`);
check(
  "verse rows show the Uthmani text",
  (await page.$eval(".verse-preview", (e) => e.textContent.trim())).length > 10,
);
writeFileSync(`${OUT}/mut-sura.png`, Buffer.from(await page.screenshot()));

// --- one verse ------------------------------------------------------------
await goto("#/mutashabihat/verse/2:58", ".comparison");
const diffs = await page.evaluate(() => ({
  a: document.querySelectorAll(".side-a .word-diff").length,
  b: document.querySelectorAll(".side-b .word-diff").length,
  aWords: document.querySelectorAll(".side-a .verse-text span").length,
  bWords: document.querySelectorAll(".side-b .verse-text span").length,
  underlined: [...document.querySelectorAll(".word-diff")].every(
    (e) => getComputedStyle(e).textDecorationLine.includes("underline"),
  ),
  colours: new Set(
    [...document.querySelectorAll(".word-diff")].map((e) => getComputedStyle(e).color),
  ).size,
}));
// the pipeline reported 8 differing positions on each side for this pair
check("differing words are marked on both sides", diffs.a === 8 && diffs.b === 8,
  `a=${diffs.a} b=${diffs.b}`);
check("marks land inside the verse, not on every word",
  diffs.a < diffs.aWords && diffs.b < diffs.bWords,
  `${diffs.a}/${diffs.aWords} and ${diffs.b}/${diffs.bWords}`);
check("difference is underlined, not colour alone", diffs.underlined);
check("the two verses use different colours", diffs.colours >= 2, `${diffs.colours} colours`);
check("similarity network drawn", (await page.$$eval("g.similar-node", (n) => n.length)) >= 1);
check("verse links out to its roots",
  (await page.$$eval(".root-strip .chip-button", (n) => n.length)) > 3);

// --- practice -------------------------------------------------------------
await page.evaluate(() => {
  try { window.localStorage.removeItem("qnm.practice.v1"); } catch {}
});
await page.click(".practice-start");
await page.waitForSelector(".practice-choice");
await sleep(300);
check("practice hides a word", (await page.$(".practice-blank")) !== null);
const choices = await page.$$(".practice-choice");
check("practice offers two wordings", choices.length === 2, `${choices.length}`);
await choices[0].click();
await sleep(400);
const verdict = await page.$eval(".practice-verdict", (e) => e.textContent.trim());
check("practice gives a verdict", verdict.length > 0, verdict);
const stored = await page.evaluate(() => {
  try { return window.localStorage.getItem("qnm.practice.v1"); } catch { return null; }
});
check("score is kept in localStorage", stored !== null && /right/.test(stored), stored ?? "null");
writeFileSync(`${OUT}/mut-practice.png`, Buffer.from(await page.screenshot()));

// --- navigation -----------------------------------------------------------
// Practice is a transient sub-view: it does not change the hash, so going to
// the same URL again fires no navigation. Route via another view first.
await goto("#/mutashabihat/sura/2", ".verse-row");
await goto("#/mutashabihat/verse/2:58", ".comparison");
await page.click(".root-strip .chip-button");
await page.waitForSelector("g.theme-node", { timeout: 45000 });
await sleep(600);
check("a root chip opens that root's map",
  (await page.evaluate(() => location.hash)).includes("/root/"),
  await page.evaluate(() => location.hash));
await page.goBack();
await page.waitForSelector(".comparison", { timeout: 45000 });
check("Back returns to the verse comparison",
  (await page.evaluate(() => location.hash)).includes("/mutashabihat/verse/"));

await browser.close();
console.log(bad ? `\n${bad} FAILURE(S)` : "\nall mutashabihat checks passed");
process.exit(bad ? 1 : 0);
