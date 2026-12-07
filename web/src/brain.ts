/**
 * The static backdrop: two cerebral hemispheres separated by a central
 * fissure, a few faint gyri, and a field of dim background neurons joined by
 * faint synapses. Everything is deterministic (seeded) so the texture never
 * flickers between renders.
 */

import { curveCatmullRom, line } from "d3-shape";

export const VIEW = { w: 1000, h: 720, cx: 500, cy: 362 };

/** Outer extent of the silhouette, used for layout and containment. */
const RX = 444;
const RY = 318;
/** Half-width of the gap between the two hemispheres. */
const FISSURE = 7;

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pt = [number, number];

const smooth = line<Pt>()
  .x((p) => p[0])
  .y((p) => p[1])
  .curve(curveCatmullRom.alpha(0.6));

/**
 * One hemisphere as a closed path: an arc swept from the top of the fissure,
 * out around the side, down to the bottom of the fissure, then back up the
 * fissure itself. `side` is -1 for the left lobe, +1 for the right.
 */
function hemisphere(side: 1 | -1): string {
  const r = rng(side === 1 ? 4517 : 9281);
  const pts: Pt[] = [];
  const STEPS = 26;

  // a frontal lobe that is a little narrower than the occipital one, so the
  // outline reads as a brain rather than an ellipse
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const angle = -Math.PI / 2 + t * Math.PI; // top -> side -> bottom
    const taper = 1 - 0.07 * Math.cos(angle) * Math.cos(angle);
    const wobble = 1 + (r() - 0.5) * 0.022;
    const rx = (RX - 14) * taper * wobble;
    const ry = (RY - 10) * (1 + 0.05 * Math.sin(angle)) * wobble;
    // cos sweeps 0 -> 1 -> 0, so the lobe bulges out and returns to the
    // fissure; sin carries it from the top of the head to the bottom
    pts.push([
      VIEW.cx + side * rx * Math.cos(angle),
      VIEW.cy + ry * Math.sin(angle),
    ]);
  }

  // pull the two ends in to the fissure
  const first = pts[0] as Pt;
  const last = pts[pts.length - 1] as Pt;
  first[0] = VIEW.cx + side * FISSURE;
  last[0] = VIEW.cx + side * FISSURE;

  const d = smooth(pts);
  return `${d} L ${VIEW.cx + side * FISSURE} ${first[1]} Z`;
}

export const HEMISPHERE_RIGHT = hemisphere(1);
export const HEMISPHERE_LEFT = hemisphere(-1);

/** The fissure line itself, drawn between the two lobes. */
export const FISSURE_PATH = [
  `M ${VIEW.cx} ${VIEW.cy - RY + 34}`,
  `C ${VIEW.cx - 10} ${VIEW.cy - 150}`,
  `${VIEW.cx + 10} ${VIEW.cy + 150}`,
  `${VIEW.cx} ${VIEW.cy + RY - 26}`,
].join(" ");

/** Is a point comfortably inside the silhouette? (ellipse approximation) */
export function insideBrain(x: number, y: number, pad = 0): boolean {
  const dx = (x - VIEW.cx) / (RX - pad);
  const dy = (y - VIEW.cy) / (RY - pad);
  return dx * dx + dy * dy <= 1;
}

/**
 * Pull a point back inside the silhouette if it has strayed out, keeping its
 * direction from the centre. Used so no neuron or label escapes the brain.
 */
export function clampIntoBrain(
  x: number,
  y: number,
  pad = 0,
): { x: number; y: number } {
  const rx = RX - pad;
  const ry = RY - pad;
  const dx = (x - VIEW.cx) / rx;
  const dy = (y - VIEW.cy) / ry;
  const d = Math.hypot(dx, dy);
  if (d <= 1) return { x, y };
  return { x: VIEW.cx + (dx / d) * rx, y: VIEW.cy + (dy / d) * ry };
}

/**
 * Pull a *box* fully inside the silhouette, corners included.
 *
 * Shrinking the ellipse by a constant padding is not the same as offsetting
 * its curve, so a label whose centre sits inside the padded ellipse can still
 * poke a corner out. This walks the centre back along its own radius until
 * every corner is in.
 */
export function clampBoxIntoBrain(
  x: number,
  y: number,
  halfW: number,
  halfH: number,
): { x: number; y: number } {
  const outside = (cx: number, cy: number) => {
    let worst = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const dx = (cx + sx * halfW - VIEW.cx) / RX;
        const dy = (cy + sy * halfH - VIEW.cy) / RY;
        worst = Math.max(worst, dx * dx + dy * dy);
      }
    }
    return worst;
  };

  if (outside(x, y) <= 0.99) return { x, y };

  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const cx = VIEW.cx + (x - VIEW.cx) * mid;
    const cy = VIEW.cy + (y - VIEW.cy) * mid;
    if (outside(cx, cy) <= 0.99) lo = mid;
    else hi = mid;
  }
  return {
    x: VIEW.cx + (x - VIEW.cx) * lo,
    y: VIEW.cy + (y - VIEW.cy) * lo,
  };
}

export interface Gyrus {
  d: string;
}

/**
 * Faint folds: four arcs per hemisphere that run roughly parallel to the
 * outline, eight in all.
 */
export function gyri(): Gyrus[] {
  const out: Gyrus[] = [];
  for (const side of [-1, 1] as const) {
    const r = rng(side === 1 ? 1301 : 7723);
    for (let k = 0; k < 4; k++) {
      const scale = 0.78 - k * 0.16;
      const pts: Pt[] = [];
      const from = -Math.PI / 2 + 0.34;
      const to = Math.PI / 2 - 0.34;
      const STEPS = 16;
      for (let i = 0; i <= STEPS; i++) {
        const angle = from + ((to - from) * i) / STEPS;
        const wobble = 1 + (r() - 0.5) * 0.08;
        const rx = (RX - 30) * scale * wobble;
        const ry = (RY - 24) * scale * wobble;
        pts.push([
          VIEW.cx + side * rx * Math.cos(angle),
          VIEW.cy + ry * Math.sin(angle),
        ]);
      }
      const d = smooth(pts);
      if (d) out.push({ d });
    }
  }
  return out;
}

export interface BackgroundNeuron {
  x: number;
  y: number;
  r: number;
}

export function backgroundNeurons(count = 110): BackgroundNeuron[] {
  const r = rng(991);
  const out: BackgroundNeuron[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const x = VIEW.cx + (r() - 0.5) * 2 * (RX - 14);
    const y = VIEW.cy + (r() - 0.5) * 2 * (RY - 8);
    if (!insideBrain(x, y, 22)) continue;
    // keep the middle clear for the nucleus, and the fissure clear
    if (Math.hypot(x - VIEW.cx, y - VIEW.cy) < 120) continue;
    if (Math.abs(x - VIEW.cx) < FISSURE + 6) continue;
    out.push({ x, y, r: 1.6 + r() * 2.2 });
  }
  return out;
}

export interface BackgroundSynapse {
  d: string;
}

/** Join each background neuron to a couple of near neighbours. */
export function backgroundSynapses(
  nodes: BackgroundNeuron[],
): BackgroundSynapse[] {
  const out: BackgroundSynapse[] = [];
  const seen = new Set<string>();
  nodes.forEach((a, i) => {
    const near = nodes
      .map((b, j) => ({ b, j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter((n) => n.j !== i && n.d < 130)
      .sort((p, q) => p.d - q.d)
      .slice(0, 2);
    for (const { b, j } of near) {
      const id = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (seen.has(id)) continue;
      // never let the texture bridge the fissure
      if ((a.x - VIEW.cx) * (b.x - VIEW.cx) < 0) continue;
      seen.add(id);
      const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.12;
      const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.12;
      out.push({ d: `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}` });
    }
  });
  return out;
}
