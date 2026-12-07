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
    measure?: (text: string) => number;
  };
  /** How a verse key is written on the map, e.g. "الزخرف 37". */
  labelText?: (key: string) => string;
  /** Distance from a theme neuron to its ring of verse neurons. */
  verseGap?: number;
  /** Outer radius of a verse neuron, so labels clear their own dot. */
  verseRadius?: number;
  /** Outer radius of a theme neuron, treated as an obstacle for labels. */
  themeRadius?: number;
  /** Outer radius of the central nucleus, likewise. */
  nucleusRadius?: number;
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
  /**
   * Exact width of a label's text in viewBox units. Labels are Arabic sura
   * names now, whose glyph widths vary far too much for a per-character
   * estimate, so the renderer supplies a real measurer.
   */
  measure?: (text: string) => number;
}

function widthOf(text: string, m: LabelMetrics): number {
  return m.measure ? m.measure(text) : text.length * m.charWidth;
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
  placeLabels(themes, cx, cy, metrics, opts.labelText, [
    { x: cx, y: cy, r: (opts.nucleusRadius ?? 70) + 6 },
    ...themes.map((t) => ({ x: t.x, y: t.y, r: (opts.themeRadius ?? 33) + 5 })),
    ...themes.flatMap((t) =>
      t.verses.map((v) => ({ x: v.x, y: v.y, r: (opts.verseRadius ?? 13) + 3 })),
    ),
  ]);
  return { root, cx, cy, themes };
}

/**
 * A label the solver can move: its anchor (the node), the text it carries,
 * and where to write the result back.
 */
export interface LabelBox {
  x: number;
  y: number;
  ax: number;
  ay: number;
  key: string;
  commit(x: number, y: number): void;
}

/**
 * Something a label must not cover: a neuron. Obstacles never move, so a
 * label pushed against one is displaced by the whole overlap.
 */
export interface Obstacle {
  x: number;
  y: number;
  r: number;
}

/** Resolve the label metrics for a set of layout options. */
export function labelMetricsFrom(opts: LayoutOptions): LabelMetrics {
  const fontSize = opts.labelFontSize ?? BASE_LABEL_FONT;
  const base = opts.labelMetrics
    ? { ...metricsFor(fontSize), ...opts.labelMetrics }
    : metricsFor(fontSize);
  return { ...base, gap: gapFor(base.height, opts.verseRadius ?? 13) };
}

/**
 * Place and de-overlap an arbitrary set of labels. Compare mode uses this
 * for both lobes and the fissure at once, so a label on one side can never
 * collide with one on the other.
 */
export function placeLabelsFor(
  verses: { node: VerseNode; ox: number; oy: number }[],
  shared: {
    node: { x: number; y: number; key: string; labelX: number; labelY: number };
    ox: number;
    oy: number;
  }[],
  opts: LayoutOptions,
  obstacles: Obstacle[] = [],
): void {
  const m = labelMetricsFrom(opts);
  const label = (key: string) => (opts.labelText ? opts.labelText(key) : key);
  const boxes: LabelBox[] = [
    ...verses.map(({ node, ox, oy }) =>
      anchored(node.x, node.y, label(node.verse.key), ox, oy, m, (x, y) => {
        node.labelX = x;
        node.labelY = y;
        node.labelAnchor = "middle";
      }),
    ),
    ...shared.map(({ node, ox, oy }) =>
      anchored(node.x, node.y, label(node.key), ox, oy, m, (x, y) => {
        node.labelX = x;
        node.labelY = y;
      }),
    ),
  ];
  if (boxes.length) relax(boxes, m, obstacles);
}

function anchored(
  x: number,
  y: number,
  key: string,
  cx: number,
  cy: number,
  m: LabelMetrics,
  commit: (x: number, y: number) => void,
): LabelBox {
  const dx = x - cx;
  const dy = y - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ax = x + (dx / len) * m.gap;
  const ay = y + (dy / len) * m.gap;
  return { x: ax, y: ay, ax, ay, key, commit };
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
  text?: (key: string) => string,
  obstacles: Obstacle[] = [],
): void {
  const nodes = themes.flatMap((t) => t.verses);
  if (!nodes.length) return;

  const label = (key: string) => (text ? text(key) : key);
  const boxes: LabelBox[] = nodes.map((node) =>
    anchored(node.x, node.y, label(node.verse.key), cx, cy, m, (x, y) => {
      node.labelX = x;
      node.labelY = y;
      // The separation pass reasons about boxes centred on (x, y), so the
      // text must be centred there too - any other anchor shifts the
      // rendered box off the rectangle that was de-overlapped.
      node.labelAnchor = "middle";
    }),
  );
  relax(boxes, m, obstacles);
}

/**
 * Settle a set of labels: separate them, keep them inside the silhouette,
 * and write the result back.
 *
 * Separating and clamping fight each other - pushing a label apart can send
 * it out of the head, and pulling it back in can re-overlap it - so they run
 * alternately rather than one undoing the other. There is no force
 * simulation: the exact rectangle pass is deterministic and the anchors
 * already encode where each label wants to sit.
 */
function relax(
  labels: LabelBox[],
  m: LabelMetrics,
  obstacles: Obstacle[] = [],
): void {
  const contain = (l: LabelBox) => {
    const halfW = widthOf(l.key, m) / 2 + LABEL_PAD;
    const halfH = m.height / 2 + LABEL_PAD;
    // clamp where the text is actually painted, then convert back
    const c = clampBoxIntoBrain(l.x + m.offsetX, l.y + m.offsetY, halfW, halfH);
    return { x: c.x - m.offsetX, y: c.y - m.offsetY };
  };

  // Three forces take turns: keep labels apart, keep them off the neurons,
  // keep them inside the head. Each can undo another, so they alternate
  // until the whole set stops moving.
  for (let round = 0; round < 40; round++) {
    const before = labels.map((l) => `${l.x.toFixed(2)},${l.y.toFixed(2)}`).join("|");
    separateRects(labels, m);
    clearObstacles(labels, m, obstacles);
    for (const l of labels) {
      const p = contain(l);
      l.x = p.x;
      l.y = p.y;
    }
    const after = labels.map((l) => `${l.x.toFixed(2)},${l.y.toFixed(2)}`).join("|");
    if (before === after) break;
  }

  escapeStragglers(labels, m, obstacles, contain);

  // Finish by clearing the neurons and then containing: a label printed over
  // a neuron, or outside the head, reads as a bug, while the last fraction of
  // a pixel of separation does not.
  clearObstacles(labels, m, obstacles);
  for (const l of labels) {
    const p = contain(l);
    l.x = p.x;
    l.y = p.y;
    l.commit(l.x, l.y);
  }
}

/**
 * Last resort for a label the alternating passes cannot settle.
 *
 * Containment and obstacle-clearing can deadlock: pushing a label off a
 * neuron sends it out of the head, and pulling it back in puts it on the
 * neuron again. For those few, search a ring of candidate offsets around the
 * anchor and take the first that is inside, clear of every neuron, and clear
 * of every other label. Deterministic, so the map never changes between
 * renders.
 */
function escapeStragglers(
  labels: LabelBox[],
  m: LabelMetrics,
  obstacles: Obstacle[],
  contain: (l: LabelBox) => { x: number; y: number },
): void {
  if (!obstacles.length) return;

  const halfOf = (l: LabelBox) => ({
    w: widthOf(l.key, m) / 2 + LABEL_PAD,
    h: m.height / 2 + LABEL_PAD,
  });

  const hitsNeuron = (l: LabelBox, x: number, y: number) => {
    const { w, h } = halfOf(l);
    const bx = x + m.offsetX;
    const by = y + m.offsetY;
    return obstacles.some((o) => {
      const nx = Math.max(bx - w, Math.min(o.x, bx + w));
      const ny = Math.max(by - h, Math.min(o.y, by + h));
      return Math.hypot(nx - o.x, ny - o.y) < o.r;
    });
  };

  const hitsLabel = (l: LabelBox, x: number, y: number) => {
    const a = halfOf(l);
    return labels.some((other) => {
      if (other === l) return false;
      const b = halfOf(other);
      return (
        Math.abs(x - other.x) < a.w + b.w && Math.abs(y - other.y) < a.h + b.h
      );
    });
  };

  for (const l of labels) {
    if (!hitsNeuron(l, l.x, l.y)) continue;
    for (const radius of [18, 28, 40, 54, 70, 90, 115, 145, 180]) {
      let placed = false;
      for (let k = 0; k < 24; k++) {
        const angle = (k / 24) * Math.PI * 2;
        const cx = l.ax + Math.cos(angle) * radius;
        const cy = l.ay + Math.sin(angle) * radius;
        const inside = contain({ ...l, x: cx, y: cy });
        if (inside.x !== cx || inside.y !== cy) continue; // would leave the head
        if (hitsNeuron(l, cx, cy) || hitsLabel(l, cx, cy)) continue;
        l.x = cx;
        l.y = cy;
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
}

/**
 * Push labels off the neurons they would otherwise cover.
 *
 * The collision pass only knows about other labels, so without this a label
 * can settle neatly between its neighbours and still sit on top of a theme
 * circle.
 */
function clearObstacles(
  labels: LabelBox[],
  m: LabelMetrics,
  obstacles: Obstacle[],
): void {
  if (!obstacles.length) return;
  for (const l of labels) {
    const halfW = widthOf(l.key, m) / 2 + LABEL_PAD;
    const halfH = m.height / 2 + LABEL_PAD;
    // the painted box, not the anchor: SVG text is not centred on its (x, y)
    const bx = l.x + m.offsetX;
    const by = l.y + m.offsetY;
    for (const o of obstacles) {
      // nearest point on the label box to the neuron's centre
      const nx = Math.max(bx - halfW, Math.min(o.x, bx + halfW));
      const ny = Math.max(by - halfH, Math.min(o.y, by + halfH));
      const dx = nx - o.x;
      const dy = ny - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= o.r) continue;
      const push = o.r - dist + 0.5;
      if (dist < 0.001) {
        // centre-on-centre: shove it straight out sideways
        l.x += bx >= o.x ? push + halfW : -(push + halfW);
        continue;
      }
      l.x += (dx / dist) * push;
      l.y += (dy / dist) * push;
    }
  }
}

/**
 * Labels are wide and short, which a circular collision force cannot pack
 * tightly. This pass treats each as the rectangle it really is and pushes
 * overlapping pairs apart along their smallest separating axis until none
 * overlap (or the iteration budget runs out).
 */
function separateRects(labels: LabelBox[], m: LabelMetrics): void {
  const half = labels.map((l) => ({
    w: widthOf(l.key, m) / 2 + LABEL_PAD,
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
