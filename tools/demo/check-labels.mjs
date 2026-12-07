/**
 * Dev-only: assert that no verse label overlaps another and that nothing
 * escapes the brain silhouette, at every viewport the app lays out for.
 *
 * Geometry is read in SVG user units via getBBox, not screen rectangles, so
 * letterboxing cannot skew the result.
 */
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

import { APP_URL } from "./base.mjs";

const exe = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 820 },
  { name: "tablet ", width: 820, height: 1100 },
  { name: "phone  ", width: 390, height: 844 },
];

const COMPARE = [
  ["صبر", "شكر"], // sabr / shukr
  ["رحم", "غفر"], // rahm / ghfr
  ["علم", "كتب"], // ilm  / ktb
];

const ROOTS = {
  Sbr: "\u0635\u0628\u0631",
  Elm: "\u0639\u0644\u0645",
  rHm: "\u0631\u062D\u0645",
  Alh: "\u0627\u0644\u0647",
  ktb: "\u0643\u062A\u0628",
  hdy: "\u0647\u062F\u064A",
};

const browser = await puppeteer.launch({ executablePath: exe, headless: "new" });
const page = await browser.newPage();
let bad = 0;

for (const vp of VIEWPORTS) {
  await page.setViewport({ width: vp.width, height: vp.height });
  for (const [bw, ar] of Object.entries(ROOTS)) {
    await page.goto(`${APP_URL}/#/root/${encodeURIComponent(ar)}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("g.verse-node");
    // Measure only once the web fonts are in: fallback metrics are wider,
    // so an early read reports phantom overlaps.
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 500));

    const res = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll("text.verse-label")].map((e) => {
        const key = e.textContent;
        const bb = e.getBBox();
        const m = e
          .closest("g.verse-node")
          .getAttribute("transform")
          .match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return { key, x: bb.x + +m[1], y: bb.y + +m[2], w: bb.width, h: bb.height };
      });
      let overlaps = 0;
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const c = boxes[j];
          if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h)
            overlaps++;
        }

      // labels must not cover a neuron either
      const circles = [
        ...document.querySelectorAll(
          "circle.theme-core, circle.nucleus-core, circle.verse-core, circle.shared-core",
        ),
      ].map((c) => {
        const g = c.closest("g");
        const m = g.getAttribute("transform").match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return { x: +m[1], y: +m[2], r: c.r.baseVal.value };
      });
      let onNeuron = 0;
      const covered = [];
      for (const l of boxes) {
        for (const c of circles) {
          const nx = Math.max(l.x, Math.min(c.x, l.x + l.w));
          const ny = Math.max(l.y, Math.min(c.y, l.y + l.h));
          if (Math.hypot(nx - c.x, ny - c.y) < c.r - 0.5) {
            onNeuron++;
            if (covered.length < 4) covered.push(l.key);
            break;
          }
        }
      }
      const inside = (x, y) =>
        ((x - 500) / 444) ** 2 + ((y - 362) / 318) ** 2 <= 1.002;
      const offenders = [];
      let outside = 0;
      for (const l of boxes) {
        const corners = [
          [l.x, l.y],
          [l.x + l.w, l.y],
          [l.x, l.y + l.h],
          [l.x + l.w, l.y + l.h],
        ];
        const bad = corners.filter(([x, y]) => !inside(x, y));
        outside += bad.length;
        if (bad.length) {
          const worst = Math.max(
            ...corners.map(
              ([x, y]) => ((x - 500) / 444) ** 2 + ((y - 362) / 318) ** 2,
            ),
          );
          offenders.push(`${l.key}@${worst.toFixed(3)} w=${l.w.toFixed(1)}`);
        }
      }
      const nodes = [...document.querySelectorAll("g.verse-node")].map((e) => {
        const m = e.getAttribute("transform").match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return [+m[1], +m[2]];
      });
      return {
        labels: boxes.length,
        onNeuron,
        covered,
        overlaps,
        labelCornersOutside: outside,
        offenders,
        nodesOutside: nodes.filter(([x, y]) => !inside(x, y)).length,
      };
    });

    if (res.overlaps || res.labelCornersOutside || res.nodesOutside || res.onNeuron) bad++;
    console.log(vp.name, bw.padEnd(4), JSON.stringify(res));
  }
}

await browser.close();
console.log(bad ? `\nFAIL: ${bad} case(s) with problems` : "\nPASS: no overlaps, nothing outside");
process.exit(bad ? 1 : 0);
