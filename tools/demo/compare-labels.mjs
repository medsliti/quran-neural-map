/**
 * Dev-only: the label-layout guarantee for COMPARE mode.
 *
 * Same contract as check-labels.mjs, applied to #/compare/<a>/<b>: no label
 * may overlap another — including across the midline, where one lobe's
 * labels meet the other's and the shared verses sit — and nothing may leave
 * the brain silhouette. Checked at three viewports.
 *
 *   APP_URL=http://localhost:5173/quran-neural-map node compare-labels.mjs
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

// Buckwalter -> Arabic, so no Arabic is typed into this file
const BW = {
  S: "\u0635", b: "\u0628", r: "\u0631", $: "\u0634", k: "\u0643",
  H: "\u062D", m: "\u0645", g: "\u063A", f: "\u0641", E: "\u0639",
  l: "\u0644", t: "\u062A", h: "\u0647", d: "\u062F", y: "\u064A",
};
const ar = (s) => [...s].map((c) => BW[c] ?? c).join("");

const PAIRS = [
  ["Sbr", "$kr"],
  ["rHm", "gfr"],
  ["Elm", "ktb"],
];

const browser = await puppeteer.launch({ executablePath: exe, headless: "new" });
const page = await browser.newPage();
let bad = 0;

for (const vp of VIEWPORTS) {
  await page.setViewport({ width: vp.width, height: vp.height });
  for (const [abw, bbw] of PAIRS) {
    const a = ar(abw);
    const b = ar(bbw);
    await page.goto(
      `${APP_URL}/#/compare/${encodeURIComponent(a)}/${encodeURIComponent(b)}`,
      { waitUntil: "domcontentloaded" },
    );
    await page.waitForSelector("g.shared-node, g.theme-node", { timeout: 45000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 700));

    const res = await page.evaluate(() => {
      const boxes = [
        ...document.querySelectorAll("text.verse-label, text.shared-label"),
      ].map((e) => {
        const bb = e.getBBox();
        const g = e.closest("g.verse-node, g.shared-node");
        const m = g
          .getAttribute("transform")
          .match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return {
          key: e.textContent,
          x: bb.x + +m[1],
          y: bb.y + +m[2],
          w: bb.width,
          h: bb.height,
        };
      });

      let overlaps = 0;
      const offenders = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const p = boxes[i];
          const q = boxes[j];
          if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) {
            overlaps++;
            if (offenders.length < 4) offenders.push(`${p.key}/${q.key}`);
          }
        }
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
      const outside = boxes
        .flatMap((l) => [
          [l.x, l.y],
          [l.x + l.w, l.y],
          [l.x, l.y + l.h],
          [l.x + l.w, l.y + l.h],
        ])
        .filter(([x, y]) => !inside(x, y)).length;

      const nodes = [
        ...document.querySelectorAll("g.verse-node, g.theme-node, g.shared-node"),
      ].map((e) => {
        const m = e.getAttribute("transform").match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return [+m[1], +m[2]];
      });

      return {
        labels: boxes.length,
        onNeuron,
        covered,
        shared: document.querySelectorAll("g.shared-node").length,
        overlaps,
        offenders,
        labelCornersOutside: outside,
        nodesOutside: nodes.filter(([x, y]) => !inside(x, y)).length,
      };
    });

    if (res.overlaps || res.labelCornersOutside || res.nodesOutside || res.onNeuron) bad++;
    console.log(`${vp.name} ${abw}/${bbw}`.padEnd(24), JSON.stringify(res));
  }
}

await browser.close();
console.log(
  bad
    ? `\nFAIL: ${bad} compare case(s) with problems`
    : "\nPASS: compare mode has no overlaps and nothing outside",
);
process.exit(bad ? 1 : 0);
