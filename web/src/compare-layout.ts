import { VIEW, clampBoxIntoBrain } from "./brain";
import type { LayoutOptions, ThemeNode, VerseNode } from "./layout";
import { placeLabelsFor, synapse } from "./layout";
import type { RootMap, Theme, Verse } from "./types";

/**
 * Compare layout: one root per hemisphere, shared verses down the fissure.
 *
 * Root A owns the left lobe and root B the right, each with its own ring of
 * theme neurons fanned outward from its nucleus. Verses that contain *both*
 * roots are the point of the view, so they sit on the midline between the
 * two and are drawn larger.
 */

export interface SharedNode {
  kind: "shared";
  id: string;
  x: number;
  y: number;
  key: string;
  labelX: number;
  labelY: number;
}

export interface CompareSide {
  root: RootMap;
  /** -1 for the left lobe, +1 for the right. */
  side: -1 | 1;
  cx: number;
  cy: number;
  themes: ThemeNode[];
}

export interface CompareLayout {
  a: CompareSide;
  b: CompareSide;
  shared: SharedNode[];
  /** Every shared verse key, including those not drawn. */
  sharedKeys: string[];
}

/** How far each nucleus sits from the midline. */
const NUCLEUS_OFFSET = 236;
/** Radius of a side's theme ring around its nucleus. */
const THEME_RADIUS = 150;
/** The outward arc the themes occupy, centred on the lobe's direction. */
const THEME_ARC = (150 * Math.PI) / 180;
/** Verse neurons drawn per theme in compare mode, where space is tighter. */
const VERSES_PER_THEME = 2;
const VERSE_GAP = 74;
/** Shared neurons drawn in the fissure; the panel lists them all. */
const MAX_SHARED_DRAWN = 9;

function sideThemes(
  root: RootMap,
  side: -1 | 1,
  nx: number,
  ny: number,
  versesPerTheme: number,
): ThemeNode[] {
  const themes = root.themes.slice(0, 6);
  const n = Math.max(themes.length, 1);

  return themes.map((theme: Theme, i): ThemeNode => {
    // fan outward from the midline: the lobe's direction is `side`
    const base = side === -1 ? Math.PI : 0;
    const t = n === 1 ? 0.5 : i / (n - 1);
    const angle = base - THEME_ARC / 2 + t * THEME_ARC;

    const p = clampBoxIntoBrain(
      nx + Math.cos(angle) * THEME_RADIUS,
      ny + Math.sin(angle) * THEME_RADIUS * 0.82,
      40,
      40,
    );

    const drawn = theme.verses.slice(0, versesPerTheme);
    const verses = drawn.map((verse: Verse, j): VerseNode => {
      const spread = (46 * Math.PI) / 180;
      const a =
        angle - spread / 2 + (drawn.length > 1 ? (j * spread) / (drawn.length - 1) : 0);
      const q = clampBoxIntoBrain(
        p.x + Math.cos(a) * VERSE_GAP,
        p.y + Math.sin(a) * VERSE_GAP,
        24,
        24,
      );
      return {
        kind: "verse",
        id: `${theme.root}|${verse.key}`,
        x: q.x,
        y: q.y,
        verse,
        theme,
        labelX: q.x,
        labelY: q.y,
        labelAnchor: "middle",
      };
    });

    return { kind: "theme", id: theme.root, x: p.x, y: p.y, angle, theme, verses };
  });
}

export function compareLayout(
  a: RootMap,
  b: RootMap,
  opts: LayoutOptions & { sharedDrawn?: number } = {},
): CompareLayout {
  const { cx, cy } = VIEW;
  const versesPerTheme = Math.max(1, opts.versesDrawn ?? VERSES_PER_THEME);

  const ax = cx - NUCLEUS_OFFSET;
  const bx = cx + NUCLEUS_OFFSET;

  const sideA: CompareSide = {
    root: a,
    side: -1,
    cx: ax,
    cy,
    themes: sideThemes(a, -1, ax, cy, versesPerTheme),
  };
  const sideB: CompareSide = {
    root: b,
    side: 1,
    cx: bx,
    cy,
    themes: sideThemes(b, 1, bx, cy, versesPerTheme),
  };

  // verses holding both roots
  const inB = new Set(b.verseKeys);
  const sharedKeys = a.verseKeys
    .filter((k) => inB.has(k))
    .sort((p, q) => {
      const [ps, pa] = p.split(":").map(Number);
      const [qs, qa] = q.split(":").map(Number);
      return ps! - qs! || pa! - qa!;
    });

  const drawnCount = Math.min(
    sharedKeys.length,
    opts.sharedDrawn ?? MAX_SHARED_DRAWN,
  );
  const span = 470;
  const shared: SharedNode[] = sharedKeys.slice(0, drawnCount).map((key, i) => {
    const t = drawnCount === 1 ? 0.5 : i / (drawnCount - 1);
    const y = cy - span / 2 + t * span;
    return {
      kind: "shared",
      id: `shared|${key}`,
      x: cx,
      y,
      key,
      labelX: cx,
      labelY: y,
    };
  });

  // one collision pass over every label on the canvas, both lobes and the
  // fissure together, so nothing overlaps across the midline either
  // Only the shared verses are labelled here.
  //
  // Compare mode splits the canvas into two dense clusters, and labelling
  // every theme's verses as well put ~33 captions among ~47 neurons: they
  // could be packed without overlapping each other only by sitting on top of
  // the neurons. The per-theme verses keep their dots, which still show
  // volume, and the panel lists every one of them. What this view exists to
  // show - the verses holding both roots - stays labelled.
  placeLabelsFor(
    [],
    // A shared neuron sits exactly on the midline, so an origin at the
    // centre would give it no direction at all. Offset the origin one unit
    // to its right and the label is pushed to the left of the fissure,
    // clear of both lobes' nuclei.
    shared.map((node) => ({ node, ox: node.x + 1, oy: node.y })),
    opts,
    // the neurons themselves: a label may sit beside one, never on it
    [
      { x: sideA.cx, y: sideA.cy, r: 58 },
      { x: sideB.cx, y: sideB.cy, r: 58 },
      ...[...sideA.themes, ...sideB.themes].map((t) => ({
        x: t.x,
        y: t.y,
        r: 30,
      })),
      ...[...sideA.themes, ...sideB.themes].flatMap((t) =>
        t.verses.map((v) => ({ x: v.x, y: v.y, r: 11 })),
      ),
      ...shared.map((n) => ({ x: n.x, y: n.y, r: 17 })),
    ],
  );

  return { a: sideA, b: sideB, shared, sharedKeys };
}

export { synapse };
