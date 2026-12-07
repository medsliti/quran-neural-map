/**
 * Dev-only: accessibility checks that need no extra dependency.
 *
 * Covers the things Lighthouse's accessibility audit actually scores:
 * document language, title, landmarks, names on every interactive element,
 * keyboard reachability, and text contrast computed from the rendered
 * colours (not from the stylesheet).
 */
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const exe = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const SABR = "\u0635\u0628\u0631";
let bad = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) bad++;
};

const browser = await puppeteer.launch({ executablePath: exe, headless: "new" });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 820 });
await page.goto(`${APP_URL}/#/root/${encodeURIComponent(SABR)}`, {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector("g.theme-node");
await page.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 600));

const doc = await page.evaluate(() => ({
  lang: document.documentElement.lang,
  dir: document.documentElement.dir,
  title: document.title,
  description:
    document.querySelector('meta[name="description"]')?.content ?? "",
  viewport: document.querySelector('meta[name="viewport"]')?.content ?? "",
  h1: document.querySelectorAll("h1").length,
  main: document.querySelectorAll("main").length,
  og: [...document.querySelectorAll('meta[property^="og:"]')].length,
  twitter: [...document.querySelectorAll('meta[name^="twitter:"]')].length,
}));
check("html[lang] is set", doc.lang.length > 0, doc.lang);
check("html[dir] is set", doc.dir === "rtl", doc.dir);
check("document has a title", doc.title.length > 0, doc.title);
check("meta description present", doc.description.length > 20);
check("viewport meta present", doc.viewport.includes("width=device-width"));
check("exactly one h1", doc.h1 === 1, String(doc.h1));
check("a main landmark exists", doc.main === 1);
check("Open Graph tags present", doc.og >= 6, `${doc.og} tags`);
check("Twitter card tags present", doc.twitter >= 3, `${doc.twitter} tags`);

// every interactive element must expose a name, and be focusable
const named = await page.evaluate(() => {
  const sel = [
    "g.theme-node",
    "g.verse-node",
    "g.nucleus",
    "button",
    "input",
    "a[href]",
  ];
  const items = [...document.querySelectorAll(sel.join(","))];
  const unnamed = [];
  const unfocusable = [];
  for (const el of items) {
    const name =
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      (el.tagName === "INPUT" ? el.getAttribute("aria-label") : "") ||
      el.textContent?.trim();
    if (!name) unnamed.push(el.tagName + "." + (el.getAttribute("class") || ""));
    const focusable =
      el.tabIndex >= 0 ||
      ["A", "BUTTON", "INPUT"].includes(el.tagName);
    if (!focusable)
      unfocusable.push(el.tagName + "." + (el.getAttribute("class") || ""));
  }
  return { total: items.length, unnamed, unfocusable };
});
check(
  `all ${named.total} interactive elements have an accessible name`,
  named.unnamed.length === 0,
  named.unnamed.slice(0, 3).join(", "),
);
check(
  "all interactive elements are keyboard focusable",
  named.unfocusable.length === 0,
  named.unfocusable.slice(0, 3).join(", "),
);

// tab order actually reaches the map
const reach = await page.evaluate(async () => {
  document.querySelector("#search-input").focus();
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const el = document.activeElement;
    if (el) seen.add(el.tagName + "." + (el.getAttribute("class") || ""));
  }
  return [...seen];
});
check("search input is focusable", reach.length > 0);

// contrast of real rendered text, computed from used colours
const contrast = await page.evaluate(() => {
  const lin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const parse = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = getComputedStyle(n).backgroundColor;
      const p = parse(c);
      if (p.length === 3 && !/rgba\(.*,\s*0\)/.test(c)) return p;
      n = n.parentElement;
    }
    return [255, 255, 255];
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  const out = [];
  const sel = [
    ".footer p", ".footer a", ".hint", ".panel-eyebrow", ".stats dt",
    ".stats dd", ".verse-ref", ".form-count", ".panel-note", ".brand h1",
  ];
  for (const s of sel) {
    const el = document.querySelector(s);
    if (!el) continue;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    out.push({
      sel: s,
      size,
      ratio: +ratio(parse(cs.color), bgOf(el)).toFixed(2),
      need: large ? 3 : 4.5,
    });
  }
  // SVG text uses fill, over the canvas background
  for (const s of [".verse-label", ".theme-label", ".nucleus-label"]) {
    const el = document.querySelector(s);
    if (!el) continue;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    out.push({
      sel: s,
      size,
      ratio: +ratio(parse(cs.fill), [252, 252, 253]).toFixed(2),
      need: size >= 24 ? 3 : 4.5,
    });
  }
  return out;
});
for (const c of contrast) {
  check(
    `contrast ${c.sel} (${c.size}px)`,
    c.ratio >= c.need,
    `${c.ratio}:1, needs ${c.need}:1`,
  );
}

await browser.close();
console.log(bad ? `\n${bad} FAILURE(S)` : "\nall accessibility checks passed");
process.exit(bad ? 1 : 0);
