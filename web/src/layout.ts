import { VIEW, clampBoxIntoBrain, clampIntoBrain, insideBrain } from "./brain";
import type { RootMap, Theme, Verse } from "./types";

export interface VerseNode {
  kind: "verse";
  id: string;
  x: number;
  y: number;
  verse: Verse;
  theme: Theme;
  /** Absolute label position, after the collision pass. */
  labelX: number;
  labelY: number;
  labelAnchor: "start" | "middle" | "end";
}

export interface ThemeNode {
  kind: "theme";
  id: string;
  x: number;
  y: number;
  angle: number;
  theme: Theme;
  verses: VerseNode[];
}

export interface Layout {
  root: RootMap;
  cx: number;
  cy: number;
  themes: ThemeNode[];
}

/** How many of a theme's verses are drawn as neurons. The panel lists all. */
const VERSES_DRAWN = 6;

export interface LayoutOptions {
  /** Verse neurons per theme; fewer on a phone, where space is scarce. */
  versesDrawn?: number;
  /** Label font size in viewBox units. Only a fallback: text width does not
   *  scale linearly with it, so prefer measured metrics. */
  labelFontSize?: number;
  /** Real label metrics measured from the DOM, in viewBox units. Supplying
   *  these is what keeps the collision pass honest across breakpoints and
   *  font swaps. */
  labelMetrics?: {
    charWidth: number;
    height: number;
    offsetX: number;
    offsetY: number;
  };
  /** Distance from a theme neuron to its ring of verse neurons. */
  verseGap?: number;
  /** Outer radius of a verse neuron, so labels clear their own dot. */
  verseRadius?: number;
  /** Degrees between neighbouring verse neurons on that ring. */
  stepDegrees?: number;
}

const THEME_RX = 0.47;
const THEME_RY = 0.5;

/** Radial distance from a theme neuron to its ring of verse neurons. */
const VERSE_GAP = 104;
/** Minimum angle between two neighbouring verse neurons. */
const MIN_STEP = (12 * Math.PI) / 180;
/** The arc never wraps further than this, however many verses there are. */
const MAX_SPREAD = (165 * Math.PI) / 180;

/** How far a label sits beyond its neuron, along the radius from the centre. */
const LABEL_GAP = 19;
/** Measured from the rendered labels at the desktop size: a 12.5-unit label
 *  is 19.5 units tall and ~5.8 units per character. Both scale linearly with
 *  the font size, which the phone layout raises. */
const BASE_LABEL_FONT = 12.5;
const LABEL_HEIGHT_RATIO = 19.5 / BASE_LABEL_FONT;
const CHAR_WIDTH_RATIO = 5.8 / BASE_LABEL_FONT;
/** Extra clearance so labels never touch. */
const LABEL_PAD = 3;

interface LabelMetrics {
  charWidth: number;
  height: number;
  gap: number;
  /** Where the painted box sits relative to the text's (x, y). */
  offsetX: number;
  offsetY: number;
}

function metricsFor(fontSize: number): LabelMetrics {
  return {
    charWidth: fontSize * CHAR_WIDTH_RATIO,
    height: fontSize * LABEL_HEIGHT_RATIO,
    gap: LABEL_GAP,
    offsetX: 0,
    offsetY: 0,
  };
}

/** A label must clear its own neuron, so the gap grows with both. */
function gapFor(height: number, verseRadius: number): number {
  return verseRadius + height / 2 + 6;
}


/** Quadratic Bézier with a perpendicular bow, as an SVG path string. */
export function synapse(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bow = 0.18,
): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  return `M ${x1} ${y1} Q ${mx - dy * bow} ${my + dx * bow} ${x2} ${y2}`;
}

/**
 * The arc a theme's verses are spread over: wider when there are more.
 *
 * `step` must leave neighbouring *labels* room, not just neighbouring dots -
 * at a radius of r, a step of s radians puts their anchors r·s apart, so a
 * phone's larger labels need a wider fan as well as a longer radius.
 */
function spreadFor(count: number, step: number): number {
  if (count < 2) return 0;
  return Math.min(MAX_SPREAD, (count - 1) * Math.max(MIN_STEP, step));
}

export function layout(root: RootMap, opts: LayoutOptions = {}): Layout {
  const versesDrawn = opts.versesDrawn ?? VERSES_DRAWN;
  const verseGap = opts.verseGap ?? VERSE_GAP;
  const step = ((opts.stepDegrees ?? 17) * Math.PI) / 180;
  const { cx, cy } = VIEW;
  const n = Math.max(root.themes.length, 1);

  const themes = root.themes.map((theme, i): ThemeNode => {
    // start at the top and go clockwise, like the reference sketch
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = cx + Math.cos(angle) * (444 * THEME_RX);
    const y = cy + Math.sin(angle) * (318 * THEME_RY);

    const drawn = theme.verses.slice(0, versesDrawn);
    const count = drawn.length;
    const spread = spreadFor(count, step);

    const verses = drawn.map((verse, j): VerseNode => {
      const a =
        angle - spread / 2 + (count > 1 ? (j * spread) / (count - 1) : 0);
      // stagger the radius so neighbouring labels are never side by side
      const gap = verseGap + (j % 2 === 0 ? 0 : verseGap * 0.22);
      const p = clampIntoBrain(x + Math.cos(a) * gap, y + Math.sin(a) * gap, 30);
      return {
        kind: "verse",
        id: `${theme.root}|${verse.key}`,
        x: p.x,
        y: p.y,
        verse,
        theme,
        labelX: p.x,
        labelY: p.y,
        labelAnchor: "middle",
      };
    });

    return { kind: "theme", id: theme.root, x, y, angle, theme, verses };
  });

  const fontSize = opts.labelFontSize ?? BASE_LABEL_FONT;
  const measured = opts.labelMetrics;
  const base = measured ? { ...metricsFor(fontSize), ...measured } : metricsFor(fontSize);
  const metrics: LabelMetrics = {
    ...base,
    gap: gapFor(base.height, opts.verseRadius ?? 13),
  };
  placeLabels(themes, cx, cy, metrics);
  return { root, cx, cy, themes };
}

/**
 * Put each label just outside its neuron, along the radius from the centre of
 * the brain, then relax the labels against each other with a collision pass.
 * Only the labels move - the neurons stay where the layout put them.
 */
function placeLabels(
  themes: ThemeNode[],
  cx: number,
  cy: number,
  m: LabelMetrics,
): void {
  const nodes = themes.flatMap((t) => t.verses);
  if (!nodes.length) return;

  type L = { x: number; y: number; ax: number; ay: number; node: VerseNode };
  const labels: L[] = nodes.map((node) => {
    const dx = node.x - cx;
    const dy = node.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const ax = node.x + (dx / len) * m.gap;
    const ay = node.y + (dy / len) * m.gap;
    return { x: ax, y: ay, ax, ay, node };
  });

  // No force simulation here: the exact rectangle pass below resolves
  // overlaps deterministically, and the anchors already encode where each
  // label wants to be. Running a 200-tick sim first only burned main-thread
  // time before first paint.
  // Separating and clamping fight each other: pushing a label apart can send
  // it out of the silhouette, and pulling it back in can re-overlap it. Run
  // them alternately so they settle together rather than one undoing the
  // other. The pad keeps the label's whole box inside, not just its centre.
  for (let round = 0; round < 20; round++) {
    separateRects(labels, m);
    let moved = false;
    for (const l of labels) {
      const halfW = (l.node.verse.key.length * m.charWidth) / 2 + LABEL_PAD;
      const halfH = m.height / 2 + LABEL_PAD;
      // clamp where the text is actually painted, then convert back
      const c = clampBoxIntoBrain(l.x + m.offsetX, l.y + m.offsetY, halfW, halfH);
      const nx = c.x - m.offsetX;
      const ny = c.y - m.offsetY;
      if (nx !== l.x || ny !== l.y) moved = true;
      l.x = nx;
      l.y = ny;
    }
    if (!moved) break;
  }

  // End on containment: a label that pokes out of the head looks broken,
  // whereas the last fraction of a pixel of separation does not.
  for (const l of labels) {
    const halfW = (l.node.verse.key.length * m.charWidth) / 2 + LABEL_PAD;
    const halfH = m.height / 2 + LABEL_PAD;
    const c = clampBoxIntoBrain(l.x + m.offsetX, l.y + m.offsetY, halfW, halfH);
    l.x = c.x - m.offsetX;
    l.y = c.y - m.offsetY;
  }

  for (const l of labels) {
    l.node.labelX = l.x;
    l.node.labelY = l.y;
    // The separation pass reasons about boxes centred on (x, y), so the text
    // must be centred there too - any other anchor shifts the rendered box
    // off the rectangle that was de-overlapped.
    l.node.labelAnchor = "middle";
  }
}

/**
 * Labels are wide and short, which a circular collision force cannot pack
 * tightly. This pass treats each as the rectangle it really is and pushes
 * overlapping pairs apart along their smallest separating axis until none
 * overlap (or the iteration budget runs out).
 */
function separateRects(
  labels: { x: number; y: number; node: VerseNode }[],
  m: LabelMetrics,
): void {
  const half = labels.map((l) => ({
    w: (l.node.verse.key.length * m.charWidth) / 2 + LABEL_PAD,
    h: m.height / 2 + LABEL_PAD,
  }));

  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i]!;
        const b = labels[j]!;
        const ha = half[i]!;
        const hb = half[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = ha.w + hb.w - Math.abs(dx);
        const oy = ha.h + hb.h - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;

        moved = true;
        if (ox < oy) {
          const push = (ox / 2 + 0.5) * (dx < 0 ? -1 : 1);
          a.x -= push;
          b.x += push;
        } else {
          const push = (oy / 2 + 0.5) * (dy < 0 ? -1 : 1);
          a.y -= push;
          b.y += push;
        }
      }
    }
    if (!moved) break;
  }
}

export { insideBrain };
