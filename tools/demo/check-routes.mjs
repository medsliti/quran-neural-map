/**
 * Dev-only: exercise hash routing end to end in a real browser, including
 * the back button. Prints PASS/FAIL per case and exits non-zero on failure.
 *
 *   node check-routes.mjs [--url http://localhost:5173/quran-neural-map]
 */
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const i = process.argv.indexOf("--url");
const BASE = i !== -1 ? process.argv[i + 1] : APP_URL;

// Arabic built from Buckwalter, so no Quranic-looking text is typed here
const AR = { S: "\u0635", b: "\u0628", r: "\u0631", l: "\u0644", w: "\u0648",
             H: "\u062D", m: "\u0645", E: "\u0639", z: "\u0632", j: "\u062C",
             q: "\u0642", a: "\u0627", t: "\u062A" };
const ar = (s) => [...s].map((c) => AR[c] ?? c).join("");
const SABR = ar("Sbr");
const RAHM = ar("rHm");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) failures++;
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  defaultViewport: { width: 1200, height: 800 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => {
  console.log("  page exception:", e.message);
  failures++;
});

const nucleus = () =>
  page.$eval(".nucleus-label", (e) => e.textContent.replace(/\s/g, ""));
const panelKind = () =>
  page.$eval(".panel-eyebrow", (e) => e.textContent.trim()).catch(() => "");
const panelTitle = () =>
  page.$eval(".panel-title", (e) => e.textContent.trim()).catch(() => "");
const hash = () => page.evaluate(() => location.hash);
const selected = () =>
  page.$$eval("g.theme-node.selected", (n) =>
    n.map((e) => e.getAttribute("data-theme")),
  );

async function goto(h) {
  await page.goto(`${BASE}/${h}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("g.theme-node", { timeout: 30000 });
  await sleep(600);
}

// 1. canonical root URL loads the map directly
await goto(`#/root/${encodeURIComponent(SABR)}`);
check("deep link #/root/<root> renders that root", (await nucleus()) === SABR,
  await nucleus());

// 2. legacy #/<root> still works, and is rewritten to the canonical form
await goto(`#/${encodeURIComponent(SABR)}`);
check("legacy #/<root> still loads", (await nucleus()) === SABR);
check("legacy URL is canonicalised",
  (await hash()).includes("/root/"), await hash());

// 3. clicking a theme updates the URL and opens that theme
const firstTheme = await page.$eval("g.theme-node", (e) =>
  e.getAttribute("data-theme"),
);
await page.click("g.theme-node .theme-core");
await sleep(700);
const themeHash = await hash();
check("clicking a theme puts it in the URL",
  themeHash.includes("/theme/") &&
    decodeURIComponent(themeHash).includes(firstTheme),
  themeHash);
check("the theme panel opens", (await panelTitle()) === firstTheme,
  await panelTitle());
check("the theme is pinned on the map",
  (await selected()).includes(firstTheme), JSON.stringify(await selected()));

// 4. a theme deep link, opened cold, restores the same view
await goto(
  `#/root/${encodeURIComponent(SABR)}/theme/${encodeURIComponent(firstTheme)}`,
);
check("deep link to a theme restores the view",
  (await nucleus()) === SABR &&
    (await panelTitle()) === firstTheme &&
    (await selected()).includes(firstTheme));

// 5. back button: root -> theme -> back returns to the root view
await goto(`#/root/${encodeURIComponent(SABR)}`);
await page.click("g.theme-node .theme-core");
await sleep(600);
await page.goBack();
await sleep(700);
check("back from a theme returns to the root view",
  !(await hash()).includes("/theme/") && (await selected()).length === 0,
  await hash());
check("back restores the root panel", (await panelKind()).length > 0,
  await panelKind());

// 6. back across two different roots
await goto(`#/root/${encodeURIComponent(SABR)}`);
await page.evaluate((h) => { location.hash = h; },
  `#/root/${encodeURIComponent(RAHM)}`);
await sleep(900);
check("navigating to another root works", (await nucleus()) === RAHM,
  await nucleus());
await page.goBack();
await sleep(900);
check("back returns to the previous root", (await nucleus()) === SABR,
  await nucleus());
await page.goForward();
await sleep(900);
check("forward works too", (await nucleus()) === RAHM);

// 7. an unknown theme on a real root falls back to the root view
await goto(`#/root/${encodeURIComponent(SABR)}/theme/${encodeURIComponent(ar("zzz"))}`);
check("unknown theme falls back to the root view",
  (await nucleus()) === SABR && !(await hash()).includes("/theme/"),
  await hash());

// 8. unknown root shows an error, not a blank page
await page.goto(`${BASE}/#/root/${encodeURIComponent(ar("qqq"))}`, {
  waitUntil: "domcontentloaded",
});
await sleep(1200);
const statusText = await page.$eval("#status", (e) => e.textContent.trim());
check("unknown root shows an error", statusText.length > 0, statusText);

await browser.close();
console.log(failures ? `\n${failures} FAILURE(S)` : "\nall route checks passed");
process.exit(failures ? 1 : 0);
