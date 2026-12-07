import { existsSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const BASE = "https://medsliti.github.io/quran-neural-map";
const OUT = "C:/Users/Med/AppData/Local/Temp/claude/s/353890020782/scratchpad";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AR = { S:"\u0635", b:"\u0628", r:"\u0631", H:"\u062D", m:"\u0645", E:"\u0639", l:"\u0644",
             w:"\u0648", n:"\u0646", q:"\u0642", z:"\u0632" };
const ar = s => [...s].map(c => AR[c] ?? c).join("");
let bad = 0;
const check = (n, ok, d="") => { console.log(`${ok?"PASS":"FAIL"}  ${n}${d?`  — ${d}`:""}`); if(!ok) bad++; };

const b = await puppeteer.launch({ executablePath: exe, headless: "new", defaultViewport:{width:1280,height:820} });
const p = await b.newPage();
p.on("pageerror", e => { console.log("JS EXCEPTION:", e.message); bad++; });
p.on("response", r => { if (r.status() >= 400) console.log("HTTP", r.status(), r.url()); });

const nucleus = () => p.$eval(".nucleus-label", e => e.textContent.replace(/\s/g,""));

// root 1
await p.goto(`${BASE}/#/root/${encodeURIComponent(ar("Sbr"))}`, { waitUntil: "domcontentloaded" });
await p.waitForSelector("g.theme-node", { timeout: 45000 });
await sleep(1500);
check("root صبر loads", await nucleus() === ar("Sbr"));
writeFileSync(`${OUT}/live-sabr.png`, Buffer.from(await p.screenshot()));

// root 2
await p.goto(`${BASE}/#/root/${encodeURIComponent(ar("rHm"))}`, { waitUntil: "domcontentloaded" });
await p.waitForSelector("g.theme-node", { timeout: 45000 });
await sleep(1200);
check("root رحم loads", await nucleus() === ar("rHm"));

// theme deep link + HARD REFRESH on it
const themeUrl = `${BASE}/#/root/${encodeURIComponent(ar("Sbr"))}/theme/${encodeURIComponent(ar("Ewn"))}`;
await p.goto(themeUrl, { waitUntil: "domcontentloaded" });
await p.waitForSelector("g.theme-node.selected", { timeout: 45000 });
await sleep(1200);
check("theme deep link صبر/عون", (await p.$eval(".panel-title", e=>e.textContent.trim())) === ar("Ewn"));
await p.reload({ waitUntil: "domcontentloaded" });
await p.waitForSelector("g.theme-node.selected", { timeout: 45000 });
await sleep(1200);
check("hard refresh on a deep link",
  (await nucleus()) === ar("Sbr") && (await p.$eval(".panel-title", e=>e.textContent.trim())) === ar("Ewn"));
writeFileSync(`${OUT}/live-theme.png`, Buffer.from(await p.screenshot()));

// back / forward on the live site
await p.goto(`${BASE}/#/root/${encodeURIComponent(ar("Sbr"))}`, { waitUntil: "domcontentloaded" });
await p.waitForSelector("g.theme-node", { timeout: 45000 });
await sleep(900);
await p.click("g.theme-node .theme-core");
await sleep(900);
const withTheme = await p.evaluate(() => location.hash);
await p.goBack(); await sleep(1000);
check("Back leaves the theme view", !(await p.evaluate(() => location.hash)).includes("/theme/"));
await p.goForward(); await sleep(1000);
check("Forward returns to it", (await p.evaluate(() => location.hash)) === withTheme);

// meta tags as served
const meta = await p.evaluate(() => ({
  title: document.title,
  canonical: document.querySelector('link[rel=canonical]')?.href,
  ogImage: document.querySelector('meta[property="og:image"]')?.content,
  ogUrl: document.querySelector('meta[property="og:url"]')?.content,
  twitter: document.querySelector('meta[name="twitter:card"]')?.content,
}));
console.log("\nmeta as served live:");
for (const [k,v] of Object.entries(meta)) console.log(`   ${k}: ${v}`);
check("canonical is the live URL", meta.canonical === "https://medsliti.github.io/quran-neural-map/");
check("og:image is absolute + live", meta.ogImage === "https://medsliti.github.io/quran-neural-map/og-image.png");

await b.close();
console.log(bad ? `\n${bad} FAILURE(S)` : "\nall live checks passed");
process.exit(bad ? 1 : 0);
