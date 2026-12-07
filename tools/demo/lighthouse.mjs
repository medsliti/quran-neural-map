/**
 * Dev-only: run Lighthouse against the *production* build.
 *
 *   cd web && npm run build && npm run preview     # one terminal
 *   cd tools/demo && node lighthouse.mjs [--url http://localhost:4173/#/root/...]
 *
 * The dev server is deliberately not used: it ships unminified modules and
 * would understate performance.
 */
import { existsSync, writeFileSync } from "node:fs";
import lighthouse from "lighthouse";
import puppeteer from "puppeteer-core";

import { PREVIEW_URL } from "./base.mjs";

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

const SABR = "\u0635\u0628\u0631";
// not named URL: that would shadow the global URL constructor
const TARGET = arg("url", `${PREVIEW_URL}/#/root/${encodeURIComponent(SABR)}`);
const FORM = arg("form", "desktop"); // desktop | mobile
const REPORT = arg("report", "");

const chromePath = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

// Chrome is launched with puppeteer-core (already a dependency here) rather
// than chrome-launcher, and Lighthouse is handed its debugging port.
const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: "new",
  args: ["--remote-debugging-port=0", "--no-sandbox"],
});
const port = Number(new URL(browser.wsEndpoint()).port);

const desktop = {
  formFactor: "desktop",
  screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
  throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 },
};

const result = await lighthouse(
  TARGET,
  {
    port,
    output: "json",
    logLevel: "error",
    onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
    ...(FORM === "desktop" ? desktop : {}),
  },
);

await browser.close();

const { categories, audits } = result.lhr;
console.log(`\n${URL}  (${FORM})\n`);
let bad = 0;
for (const key of ["performance", "accessibility", "best-practices", "seo"]) {
  const c = categories[key];
  const score = Math.round(c.score * 100);
  const target = key === "performance" || key === "accessibility" ? 90 : 0;
  const ok = score >= target;
  if (!ok) bad++;
  console.log(
    `  ${c.title.padEnd(16)} ${String(score).padStart(3)}  ${
      target ? (ok ? "OK" : `BELOW ${target}`) : ""
    }`,
  );
}

const failed = Object.values(audits).filter(
  (a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== "informative",
);
if (failed.length) {
  console.log("\n  audits below 0.9:");
  for (const a of failed) {
    console.log(
      `    ${(a.score ?? 0).toFixed(2)}  ${a.id}  ${a.title}` +
        (a.displayValue ? `  [${a.displayValue}]` : ""),
    );
  }
}

const m = audits["metrics"]?.details?.items?.[0];
if (m) {
  console.log(
    `\n  FCP ${Math.round(m.firstContentfulPaint)}ms · LCP ${Math.round(
      m.largestContentfulPaint,
    )}ms · TBT ${Math.round(m.totalBlockingTime)}ms · CLS ${(
      audits["cumulative-layout-shift"]?.numericValue ?? 0
    ).toFixed(3)}`,
  );
}

if (REPORT) {
  writeFileSync(REPORT, JSON.stringify(result.lhr, null, 1));
  console.log(`\n  full report: ${REPORT}`);
}
process.exit(bad ? 1 : 0);
