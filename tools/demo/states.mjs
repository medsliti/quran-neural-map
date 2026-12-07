import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const OUT = "C:/Users/Med/AppData/Local/Temp/claude/s/353890020782/scratchpad";
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SABR = "\u0635\u0628\u0631";
const b = await puppeteer.launch({ executablePath: exe, headless: "new", args: ["--hide-scrollbars"] });

// mobile
const m = await b.newPage();
await m.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await m.goto(`${APP_URL}/#/root/${encodeURIComponent(SABR)}`, { waitUntil: "domcontentloaded" });
await m.waitForSelector("g.theme-node");
await sleep(1500);
writeFileSync(`${OUT}/s3-mobile.png`, Buffer.from(await m.screenshot({ fullPage: false })));
const geo = await m.evaluate(() => {
  const c = document.querySelector("#canvas").getBoundingClientRect();
  const p = document.querySelector("#panel").getBoundingClientRect();
  const svg = document.querySelector(".canvas svg").getBoundingClientRect();
  return { canvas: [Math.round(c.width), Math.round(c.height)],
           svg: [Math.round(svg.width), Math.round(svg.height)],
           panelBelowMap: p.top >= c.bottom - 2, panelTop: Math.round(p.top), canvasBottom: Math.round(c.bottom) };
});
console.log("mobile:", JSON.stringify(geo));

// unknown root
const e = await b.newPage();
await e.setViewport({ width: 1200, height: 800 });
await e.goto(`${APP_URL}/#/root/${encodeURIComponent("\u0642\u0642\u0642")}`, { waitUntil: "domcontentloaded" });
await sleep(1500);
writeFileSync(`${OUT}/s3-unknown.png`, Buffer.from(await e.screenshot({
  clip: { x: 150, y: 60, width: 900, height: 220 } })));
console.log("suggestions offered:", await e.$$eval(".suggest-line button", n => n.map(x => x.textContent)));

// loading state (throttled so it is actually visible)
const l = await b.newPage();
await l.setViewport({ width: 1200, height: 800 });
const cdp = await l.createCDPSession();
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", {
  offline: false, latency: 1200, downloadThroughput: 20000, uploadThroughput: 20000 });
l.goto(`${APP_URL}/#/root/${encodeURIComponent(SABR)}`, { waitUntil: "domcontentloaded" }).catch(()=>{});
await l.waitForSelector(".status-loading", { timeout: 25000 });
await sleep(250);
writeFileSync(`${OUT}/s3-loading.png`, Buffer.from(await l.screenshot({
  clip: { x: 200, y: 60, width: 800, height: 140 } })));
console.log("loading state rendered:", await l.$eval("#status", x => x.textContent.trim()));
await b.close();
