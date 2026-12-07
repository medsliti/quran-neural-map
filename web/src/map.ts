import { select, type Selection } from "d3-selection";
import {
  VIEW,
  backgroundNeurons,
  backgroundSynapses,
  gyri,
  FISSURE_PATH,
  HEMISPHERE_LEFT,
  HEMISPHERE_RIGHT,
} from "./brain";
import { UI } from "./i18n";
import { compareLayout, type CompareLayout, type SharedNode } from "./compare-layout";
import { placeLabelsFor } from "./layout";
import { layout, type LayoutOptions, synapse, type Layout, type ThemeNode, type VerseNode } from "./layout";
import type { PeopleIndex, Person, PersonScope, RootMap, SuraMeta } from "./types";
import { FULL_TIMELINE, type TimelineState } from "./timeline";

type SVG = Selection<SVGSVGElement, unknown, null, undefined>;
type G = Selection<SVGGElement, unknown, null, undefined>;

export interface MapCallbacks {
  onVerse(node: VerseNode): void;
  onTheme(node: ThemeNode): void;
  onRoot(root: RootMap): void;
  /** A shared verse in the fissure was activated (compare mode). */
  onShared?(key: string): void;
}

/** Root letters are shown spaced out, the way the corpus writes a root. */
function spacedRoot(root: string): string {
  return Array.from(root).join(" ");
}

export class NeuralMap {
  private svg: SVG;
  private signals: G;
  private content: G;
  private frame = 0;
  private paths: SVGPathElement[] = [];
  /** The layout currently on screen, so a route can address its nodes. */
  private current: Layout | null = null;
  private lastRoot: RootMap | null = null;
  /** sura index -> its metadata, for the revelation timeline. */
  private suras = new Map<number, SuraMeta>();
  private reveal: TimelineState = { ...FULL_TIMELINE };
  /** Theme pinned by the URL; hovering is temporary, this persists. */
  private selected: string | null = null;

  constructor(
    private container: HTMLElement,
    private cb: MapCallbacks,
  ) {
    this.container.replaceChildren();
    this.svg = select(container)
      .append("svg")
      .attr("viewBox", `0 0 ${VIEW.w} ${VIEW.h}`)
      .attr("preserveAspectRatio", "xMidYMid meet")
      .attr("role", "img") as SVG;

    this.defs();
    this.backdrop();
    this.content = this.svg.append("g").attr("class", "content") as G;
    this.signals = this.svg.append("g").attr("class", "signals") as G;
  }

  private defs(): void {
    const defs = this.svg.append("defs");

    const glow = defs.append("filter").attr("id", "glow").attr("x", "-60%")
      .attr("y", "-60%").attr("width", "220%").attr("height", "220%");
    glow.append("feGaussianBlur").attr("stdDeviation", 6).attr("result", "b");
    const merge = glow.append("feMerge");
    merge.append("feMergeNode").attr("in", "b");
    merge.append("feMergeNode").attr("in", "SourceGraphic");

    const nucleus = defs
      .append("radialGradient")
      .attr("id", "nucleus-fill");
    nucleus.append("stop").attr("offset", "0%").attr("stop-color", "#fdf0d5");
    nucleus.append("stop").attr("offset", "70%").attr("stop-color", "#fbe3b4");
    nucleus.append("stop").attr("offset", "100%").attr("stop-color", "#f6d79a");
  }

  private backdrop(): void {
    const g = this.svg.append("g").attr("class", "backdrop");

    g.append("path").attr("class", "hemisphere").attr("d", HEMISPHERE_LEFT);
    g.append("path").attr("class", "hemisphere").attr("d", HEMISPHERE_RIGHT);
    g.append("path").attr("class", "fissure").attr("d", FISSURE_PATH);

    g.selectAll("path.gyrus")
      .data(gyri())
      .join("path")
      .attr("class", "gyrus")
      .attr("d", (d) => d.d);

    // The faint texture is ~300 extra nodes. It is decorative, and on a
    // phone it is both invisible and the bulk of the style/layout cost, so
    // it is not built there at all.
    if (window.matchMedia("(max-width: 700px)").matches) return;

    const nodes = backgroundNeurons();
    g.selectAll("path.bg-synapse")
      .data(backgroundSynapses(nodes))
      .join("path")
      .attr("class", "bg-synapse")
      .attr("d", (d) => d.d);

    g.selectAll("circle.bg-neuron")
      .data(nodes)
      .join("circle")
      .attr("class", "bg-neuron")
      .attr("cx", (d) => d.x)
      .attr("cy", (d) => d.y)
      .attr("r", (d) => d.r);
  }

  render(root: RootMap, opts: LayoutOptions = {}): void {
    this.lastRoot = root;
    const l = layout(root, {
      ...opts,
      labelMetrics: this.measureLabel(),
      labelText: (key) => this.verseLabel(key),
    });
    this.current = l;
    this.selected = null;
    this.svg.attr("aria-label", UI.mapLabel(root.root));
    this.content.selectAll("*").remove();
    this.signals.selectAll("*").remove();

    this.drawThemeSynapses(l);
    this.drawVerseSynapses(l);
    this.drawVerses(l);
    this.drawThemes(l);
    this.drawNucleus(l);
    this.startSignals();
    this.applyReveal(this.reveal);
  }

  private drawThemeSynapses(l: Layout): void {
    this.content
      .append("g")
      .selectAll("path")
      .data(l.themes)
      .join("path")
      .attr("class", "synapse synapse-theme")
      .attr("data-theme", (d) => d.id)
      .attr("d", (d) => synapse(l.cx, l.cy, d.x, d.y, 0.1));
  }

  private drawVerseSynapses(l: Layout): void {
    const edges = l.themes.flatMap((t) => t.verses.map((v) => ({ t, v })));
    this.content
      .append("g")
      .selectAll("path")
      .data(edges)
      .join("path")
      .attr("class", "synapse synapse-verse")
      .attr("data-theme", (d) => d.t.id)
      .attr("data-verse", (d) => d.v.id)
      .attr("d", (d) => synapse(d.t.x, d.t.y, d.v.x, d.v.y, 0.22));
  }

  private drawVerses(l: Layout): void {
    const g = this.content.append("g").attr("class", "verse-layer");
    const nodes = g
      .selectAll("g.verse-node")
      .data(l.themes.flatMap((t) => t.verses))
      .join("g")
      .attr("class", "verse-node")
      .attr("data-verse", (d) => d.id)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => UI.verseLabel(d.verse.key))
      .on("click", (_e, d) => this.cb.onVerse(d))
      .on("keydown", (e: KeyboardEvent, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.cb.onVerse(d);
        }
      })
      .on("mouseenter", (_e, d) => this.highlight(d.theme.root, d.id))
      .on("mouseleave", () => this.applySelection());

    nodes.append("circle").attr("class", "verse-halo").attr("r", 13);
    nodes.append("circle").attr("class", "verse-core").attr("r", 8);
    // Labels are positioned absolutely by the collision pass, so they are
    // placed relative to their node's translate().
    nodes
      .append("text")
      .attr("class", "verse-label")
      .attr("x", (d) => d.labelX - d.x)
      .attr("y", (d) => d.labelY - d.y)
      .attr("text-anchor", (d) => d.labelAnchor)
      .text((d) => this.verseLabel(d.verse.key));
  }

  private drawThemes(l: Layout): void {
    const g = this.content.append("g").attr("class", "theme-layer");
    const nodes = g
      .selectAll("g.theme-node")
      .data(l.themes)
      .join("g")
      .attr("class", "theme-node")
      .attr("data-theme", (d) => d.id)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => UI.themeLabel(d.theme.root))
      .on("click", (_e, d) => this.cb.onTheme(d))
      .on("keydown", (e: KeyboardEvent, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.cb.onTheme(d);
        }
      })
      .on("mouseenter", (_e, d) => this.highlight(d.id, null))
      .on("mouseleave", () => this.applySelection());

    nodes.append("circle").attr("class", "theme-aura").attr("r", 42);
    nodes.append("circle").attr("class", "theme-ring").attr("r", 33);
    nodes.append("circle").attr("class", "theme-core").attr("r", 28);
    nodes
      .append("text")
      .attr("class", "theme-label")
      .attr("dy", "0.34em")
      .text((d) => d.theme.root);
  }

  private drawNucleus(l: Layout): void {
    const g = this.content
      .append("g")
      .attr("class", "nucleus")
      .attr("transform", `translate(${l.cx},${l.cy})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      // the visible glyphs are spaced, so the name must contain that
      // spelling: voice control matches on what is on screen
      .attr("aria-label", UI.rootLabel(spacedRoot(l.root.root)))
      .on("click", () => this.cb.onRoot(l.root));

    g.append("circle").attr("class", "nucleus-breath").attr("r", 86);
    g.append("circle").attr("class", "nucleus-core").attr("r", 70);
    g.append("text")
      .attr("class", "nucleus-label")
      .attr("dy", "0.34em")
      .text(spacedRoot(l.root.root));
  }

  /**
   * Measure a real verse label in viewBox units.
   *
   * Text width is not proportional to font size - hinting and the chosen
   * family both move it - so the collision pass is given what the browser
   * actually draws rather than a formula.
   */
  private measureLabel(cls = "verse-label"):
    | {
        charWidth: number;
        height: number;
        offsetX: number;
        offsetY: number;
        measure?: (text: string) => number;
      }
    | undefined {
    const svg = this.svg.node();
    if (!svg) return undefined;
    // digits only: a colon is narrower than a digit, so measuring one
    // would under-state the width of a key like "42:43" and let a label
    // creep past the silhouette edge
    const sample = "888888";
    const probe = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "text",
    );
    probe.setAttribute("class", cls);
    // must match how real labels are drawn, or the measured offset is wrong
    probe.setAttribute("text-anchor", "middle");
    probe.setAttribute("x", "-9999");
    probe.setAttribute("y", "-9999");
    probe.textContent = sample;
    svg.append(probe);
    const box = probe.getBBox();
    const font = labelFont(probe);
    probe.remove();
    if (!box.width || !box.height) return undefined;
    return {
      measure: textMeasurer(font),
      charWidth: box.width / sample.length,
      height: box.height,
      // SVG text is not centred on its (x, y): the painted box sits a few
      // units away. Clamping the anchor instead of the real box is what let
      // labels creep over the silhouette edge.
      offsetX: box.x + box.width / 2 + 9999,
      offsetY: box.y + box.height / 2 + 9999,
    };
  }

  setSuras(suras: SuraMeta[]): void {
    this.suras = new Map(suras.map((s) => [s.index, s]));
  }

  /**
   * How a verse reads on the map: the sura's Arabic name and the aya number,
   * e.g. "الزخرف 37" rather than "43:37". The name comes from Tanzil's
   * metadata file, never from anything written here. Falls back to the plain
   * key before the metadata has loaded.
   */
  verseLabel(key: string): string {
    const [sura, aya] = key.split(":");
    const meta = this.suras.get(Number(sura));
    return meta ? `${meta.name} ${aya}` : key;
  }

  /** Is this verse revealed at the current point on the timeline? */
  private isRevealed(key: string): boolean {
    const sura = this.suras.get(Number(key.split(":")[0]));
    if (!sura) return true; // no metadata loaded: show everything
    if (this.reveal.filter !== "all" && sura.type !== this.reveal.filter) {
      return false;
    }
    return sura.order <= this.reveal.order;
  }

  /**
   * Apply a timeline position: verse neurons fade in as their sura is
   * reached, and each synapse thickens with the share of that theme's verses
   * revealed so far. Nothing is re-laid-out, so positions never jump.
   */
  applyReveal(state: TimelineState): void {
    this.reveal = { ...state };
    const svg = this.svg.node();
    if (!svg || !this.current) return;

    for (const el of svg.querySelectorAll<SVGElement>("g.verse-node")) {
      const id = el.getAttribute("data-verse") ?? "";
      const key = id.split("|")[1] ?? "";
      el.classList.toggle("unrevealed", !this.isRevealed(key));
    }

    for (const theme of this.current.themes) {
      const all = theme.theme.verses;
      const shown = all.filter((v) => this.isRevealed(v.key)).length;
      const share = all.length ? shown / all.length : 0;

      const node = svg.querySelector<SVGElement>(
        `g.theme-node[data-theme="${cssEscape(theme.id)}"]`,
      );
      node?.classList.toggle("unrevealed", shown === 0);

      for (const path of svg.querySelectorAll<SVGPathElement>(
        `path.synapse-theme[data-theme="${cssEscape(theme.id)}"]`,
      )) {
        // 1.2 at nothing revealed, 7 at everything
        path.style.strokeWidth = `${1.2 + 5.8 * share}`;
        path.classList.toggle("unrevealed", shown === 0);
      }
      for (const path of svg.querySelectorAll<SVGPathElement>(
        `path.synapse-verse[data-theme="${cssEscape(theme.id)}"]`,
      )) {
        const key = path.getAttribute("data-verse")?.split("|")[1] ?? "";
        path.classList.toggle("unrevealed", !this.isRevealed(key));
      }
    }
  }

  /** How many of a root's verses are revealed, split by sura type. */
  countRevealed(verseKeys: string[]): { meccan: number; medinan: number } {
    let meccan = 0;
    let medinan = 0;
    for (const key of verseKeys) {
      if (!this.isRevealed(key)) continue;
      const sura = this.suras.get(Number(key.split(":")[0]));
      if (sura?.type === "Meccan") meccan++;
      else if (sura?.type === "Medinan") medinan++;
    }
    return { meccan, medinan };
  }

  /** Re-lay-out the current map, e.g. after crossing a breakpoint. */
  relayout(opts: LayoutOptions): void {
    if (!this.lastRoot) return;
    const keep = this.selected;
    this.render(this.lastRoot, opts);
    if (keep) this.selectTheme(keep);
  }

  /**
   * Draw two roots, one per hemisphere, with the verses they share running
   * down the fissure between them.
   */
  renderCompare(a: RootMap, b: RootMap, opts: LayoutOptions = {}): CompareLayout {
    this.lastRoot = null;
    this.current = null;
    this.selected = null;
    const l = compareLayout(a, b, {
      ...opts,
      labelMetrics: this.measureLabel(),
      labelText: (key) => this.verseLabel(key),
    });

    this.svg.attr("aria-label", UI.compareAria(a.root, b.root));
    this.content.selectAll("*").remove();
    this.signals.selectAll("*").remove();

    for (const side of [l.a, l.b]) {
      const g = this.content.append("g").attr("class", "cmp-side");

      g.selectAll("path.synapse-theme")
        .data(side.themes)
        .join("path")
        .attr("class", "synapse synapse-theme")
        .attr("data-theme", (d) => d.id)
        .attr("d", (d) => synapse(side.cx, side.cy, d.x, d.y, 0.08));

      const edges = side.themes.flatMap((t) => t.verses.map((v) => ({ t, v })));
      g.selectAll("path.synapse-verse")
        .data(edges)
        .join("path")
        .attr("class", "synapse synapse-verse")
        .attr("data-theme", (d) => d.t.id)
        .attr("data-verse", (d) => d.v.id)
        .attr("d", (d) => synapse(d.t.x, d.t.y, d.v.x, d.v.y, 0.2));

      const verses = g
        .selectAll("g.verse-node")
        .data(side.themes.flatMap((t) => t.verses))
        .join("g")
        .attr("class", "verse-node")
        .attr("data-verse", (d) => d.id)
        .attr("transform", (d) => `translate(${d.x},${d.y})`)
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", (d) => UI.verseLabel(d.verse.key))
        .on("click", (_e, d) => this.cb.onVerse(d));
      verses.append("circle").attr("class", "verse-halo").attr("r", 11);
      verses.append("circle").attr("class", "verse-core").attr("r", 7);
      // no caption: see the note in compare-layout.ts. The accessible name
      // above still carries the reference, and the panel lists them all.

      const themes = g
        .selectAll("g.theme-node")
        .data(side.themes)
        .join("g")
        .attr("class", "theme-node")
        .attr("data-theme", (d) => d.id)
        .attr("transform", (d) => `translate(${d.x},${d.y})`)
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", (d) => UI.themeLabel(d.theme.root))
        .on("click", (_e, d) => this.cb.onTheme(d));
      themes.append("circle").attr("class", "theme-aura").attr("r", 34);
      themes.append("circle").attr("class", "theme-ring").attr("r", 26);
      themes.append("circle").attr("class", "theme-core").attr("r", 22);
      themes
        .append("text")
        .attr("class", "theme-label")
        .attr("dy", "0.34em")
        .text((d) => d.theme.root);

      // nucleus for this side
      const nuc = g
        .append("g")
        .attr("class", `nucleus cmp-nucleus cmp-${side.side === -1 ? "a" : "b"}`)
        .attr("transform", `translate(${side.cx},${side.cy})`)
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", UI.rootLabel(spacedRoot(side.root.root)))
        .on("click", () => this.cb.onRoot(side.root));
      nuc.append("circle").attr("class", "nucleus-breath").attr("r", 66);
      nuc.append("circle").attr("class", "nucleus-core").attr("r", 52);
      nuc
        .append("text")
        .attr("class", "nucleus-label cmp-nucleus-label")
        .attr("dy", "0.34em")
        .text(spacedRoot(side.root.root));
    }

    // the shared verses, down the fissure
    const sharedG = this.content.append("g").attr("class", "shared-layer");
    const nodes = sharedG
      .selectAll("g.shared-node")
      .data(l.shared)
      .join("g")
      .attr("class", "shared-node")
      .attr("data-shared", (d: SharedNode) => d.key)
      .attr("transform", (d: SharedNode) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d: SharedNode) => UI.sharedVerseLabel(d.key))
      .on("click", (_e, d: SharedNode) => this.cb.onShared?.(d.key))
      .on("keydown", (e: KeyboardEvent, d: SharedNode) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.cb.onShared?.(d.key);
        }
      });
    nodes.append("circle").attr("class", "shared-halo").attr("r", 18);
    nodes.append("circle").attr("class", "shared-core").attr("r", 11);
    nodes
      .append("text")
      .attr("class", "verse-label shared-label")
      .attr("x", (d: SharedNode) => d.labelX - d.x)
      .attr("y", (d: SharedNode) => d.labelY - d.y)
      .attr("text-anchor", "middle")
      .text((d: SharedNode) => this.verseLabel(d.key));

    this.startSignals();
    return l;
  }

  /**
   * A verse and its look-alikes: the verse in the middle, each match around
   * it, the synapse thicker the more alike they are.
   */
  renderSimilarity(
    centre: string,
    matches: { other: string; jaccard: number }[],
    onPick: (key: string) => void,
  ): void {
    this.lastRoot = null;
    this.current = null;
    this.selected = null;
    const { cx, cy } = VIEW;

    this.svg.attr("aria-label", UI.similarAria(centre));
    this.content.selectAll("*").remove();
    this.signals.selectAll("*").remove();

    const n = Math.max(matches.length, 1);
    const placed = matches.map((m, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return {
        ...m,
        x: cx + Math.cos(angle) * 250,
        y: cy + Math.sin(angle) * 190,
      };
    });

    const g = this.content.append("g");
    g.selectAll("path")
      .data(placed)
      .join("path")
      .attr("class", "synapse synapse-similar")
      .attr("d", (d) => synapse(cx, cy, d.x, d.y, 0.1))
      // thickness carries the similarity: 0.5 -> thin, 1.0 -> thick
      .style("stroke-width", (d) => 1.5 + 9 * Math.max(0, d.jaccard - 0.45));

    const nodes = g
      .selectAll("g.similar-node")
      .data(placed)
      .join("g")
      .attr("class", "similar-node")
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => UI.verseLabel(d.other))
      .on("click", (_e, d) => onPick(d.other))
      .on("keydown", (e: KeyboardEvent, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPick(d.other);
        }
      });
    nodes.append("circle").attr("class", "verse-halo").attr("r", 26);
    nodes.append("circle").attr("class", "verse-core").attr("r", 18);
    nodes
      .append("text")
      .attr("class", "verse-label")
      .attr("dy", "2.6em")
      .attr("text-anchor", "middle")
      .text((d) => this.verseLabel(d.other));

    const centreNode = this.content
      .append("g")
      .attr("class", "nucleus")
      .attr("transform", `translate(${cx},${cy})`);
    centreNode.append("circle").attr("class", "nucleus-breath").attr("r", 86);
    centreNode.append("circle").attr("class", "nucleus-core").attr("r", 68);
    centreNode
      .append("text")
      .attr("class", "nucleus-label similar-centre-label")
      .attr("dy", "0.34em")
      .text(this.verseLabel(centre));

    this.startSignals();
  }

  /**
   * The people network: one node per person, joined when they share a
   * characteristic root. Category is shown by shape as well as colour.
   */
  renderPeople(
    index: PeopleIndex,
    drafts: boolean,
    onPick: (id: string) => void,
  ): void {
    this.lastRoot = null;
    this.current = null;
    this.selected = null;
    const { cx, cy } = VIEW;

    this.svg.attr("aria-label", UI.peopleAria);
    this.content.selectAll("*").remove();
    this.signals.selectAll("*").remove();

    const shapes = new Map(index.categories.map((c) => [c.id, c.shape]));
    // busiest first, so the people with the most to show sit in the middle
    const people = [...index.people].sort((a, b) => b.mentionCount - a.mentionCount);

    const placed = people.map((person, i) => {
      // two rings: the better-attested people inside
      const ring = i < 12 ? 0 : 1;
      const inRing = ring === 0 ? people.slice(0, 12) : people.slice(12);
      const idx = ring === 0 ? i : i - 12;
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / Math.max(inRing.length, 1);
      const rx = ring === 0 ? 150 : 350;
      const ry = ring === 0 ? 110 : 250;
      return {
        person,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        roots: new Set(drafts ? person.topRootsDraft : person.topRoots),
      };
    });

    // an edge when two people share a characteristic root
    const edges: { a: (typeof placed)[number]; b: (typeof placed)[number] }[] = [];
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const shared = [...placed[i]!.roots].filter((r) => placed[j]!.roots.has(r));
        if (shared.length) edges.push({ a: placed[i]!, b: placed[j]! });
      }
    }

    const g = this.content.append("g");
    g.selectAll("path")
      .data(edges)
      .join("path")
      .attr("class", "synapse synapse-people")
      .attr("d", (d) => synapse(d.a.x, d.a.y, d.b.x, d.b.y, 0.12));

    const nodes = g
      .selectAll("g.person-node")
      .data(placed)
      .join("g")
      .attr("class", (d) => `person-node cat-${d.person.category}`)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => UI.personAria(d.person.name))
      .on("click", (_e, d) => onPick(d.person.id))
      .on("keydown", (e: KeyboardEvent, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPick(d.person.id);
        }
      });

    nodes.each(function (d) {
      const shape = shapes.get(d.person.category) ?? "circle";
      const el = select(this);
      const r = 17;
      if (shape === "circle") {
        el.append("circle").attr("class", "person-core").attr("r", r);
      } else if (shape === "square") {
        el.append("rect")
          .attr("class", "person-core")
          .attr("x", -r)
          .attr("y", -r)
          .attr("width", r * 2)
          .attr("height", r * 2)
          .attr("rx", 3);
      } else {
        el.append("rect")
          .attr("class", "person-core")
          .attr("x", -r)
          .attr("y", -r)
          .attr("width", r * 2)
          .attr("height", r * 2)
          .attr("transform", "rotate(45)")
          .attr("rx", 3);
      }
    });

    // Person names are long and the nodes are packed, so the labels go
    // through the same solver the root maps use: pushed off their own node,
    // off every other node, off each other, and kept inside the head.
    const labels = placed.map((d) => ({
      x: d.x,
      y: d.y,
      key: d.person.name,
      labelX: d.x,
      labelY: d.y,
    }));
    placeLabelsFor(
      [],
      labels.map((node) => ({ node, ox: cx, oy: cy })),
      {
        labelMetrics: this.measureLabel("person-label"),
        labelFontSize: 15,
        verseRadius: 20,
      },
      placed.map((d) => ({ x: d.x, y: d.y, r: 24 })),
    );

    nodes
      .append("text")
      .attr("class", "verse-label person-label")
      .attr("text-anchor", "middle")
      .attr("x", (_d, i) => labels[i]!.labelX - placed[i]!.x)
      .attr("y", (_d, i) => labels[i]!.labelY - placed[i]!.y)
      .text((d) => d.person.name);

    this.startSignals();
  }

  /** One person: them at the centre, their characteristic roots around. */
  renderPerson(
    person: Person,
    scope: PersonScope,
    onRoot: (root: string) => void,
  ): void {
    this.lastRoot = null;
    this.current = null;
    this.selected = null;
    const { cx, cy } = VIEW;

    this.svg.attr("aria-label", UI.personAria(person.name));
    this.content.selectAll("*").remove();
    this.signals.selectAll("*").remove();

    const roots = scope.roots.slice(0, 8);
    const n = Math.max(roots.length, 1);
    const placed = roots.map((r, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return { ...r, x: cx + Math.cos(angle) * 250, y: cy + Math.sin(angle) * 190 };
    });

    const g = this.content.append("g");
    g.selectAll("path")
      .data(placed)
      .join("path")
      .attr("class", "synapse synapse-theme")
      .attr("d", (d) => synapse(cx, cy, d.x, d.y, 0.1))
      .style("stroke-width", (d) => 1.5 + Math.min(6, d.count));

    const nodes = g
      .selectAll("g.theme-node")
      .data(placed)
      .join("g")
      .attr("class", "theme-node")
      .attr("data-theme", (d) => d.root)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => UI.themeLabel(d.root))
      .on("click", (_e, d) => onRoot(d.root))
      .on("keydown", (e: KeyboardEvent, d) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onRoot(d.root);
        }
      });
    nodes.append("circle").attr("class", "theme-aura").attr("r", 42);
    nodes.append("circle").attr("class", "theme-ring").attr("r", 33);
    nodes.append("circle").attr("class", "theme-core").attr("r", 28);
    nodes
      .append("text")
      .attr("class", "theme-label")
      .attr("dy", "0.34em")
      .text((d) => d.root);

    const centre = this.content
      .append("g")
      .attr("class", `nucleus cat-${person.category}`)
      .attr("transform", `translate(${cx},${cy})`);
    centre.append("circle").attr("class", "nucleus-breath").attr("r", 86);
    centre.append("circle").attr("class", "nucleus-core").attr("r", 70);
    centre
      .append("text")
      .attr("class", "nucleus-label person-centre-label")
      .attr("dy", "0.34em")
      .text(person.name);

    this.startSignals();
  }

  /** The root whose map is on screen, if any. */
  renderedRoot(): string | null {
    return this.current?.root.root ?? null;
  }

  /** The theme node for a root name, if this map has one. */
  themeNode(root: string): ThemeNode | null {
    return this.current?.themes.find((t) => t.id === root) ?? null;
  }

  /**
   * Pin a theme (from the URL) or clear the pin. Returns the node so the
   * caller can show it, or null if this map has no such theme.
   */
  selectTheme(root: string | null): ThemeNode | null {
    const node = root ? this.themeNode(root) : null;
    this.selected = node ? node.id : null;
    this.applySelection();
    return node;
  }

  /** Re-apply the pinned theme's highlight (used when a hover ends). */
  private applySelection(): void {
    this.highlight(this.selected, null);
    const svg = this.svg.node();
    if (!svg) return;
    for (const el of svg.querySelectorAll<SVGElement>("g.theme-node")) {
      el.classList.toggle(
        "selected",
        this.selected !== null && el.getAttribute("data-theme") === this.selected,
      );
    }
  }

  /** Dim everything that is not on the hovered branch. */
  private highlight(themeId: string | null, verseId: string | null): void {
    const svg = this.svg.node();
    if (!svg) return;
    svg.classList.toggle("is-focused", themeId !== null);
    for (const el of svg.querySelectorAll<SVGElement>("[data-theme]")) {
      const on = themeId === null || el.getAttribute("data-theme") === themeId;
      el.classList.toggle("dim", !on);
    }
    for (const el of svg.querySelectorAll<SVGElement>("[data-verse]")) {
      const sameTheme =
        themeId === null || el.getAttribute("data-theme") === themeId;
      const isHit = verseId !== null && el.getAttribute("data-verse") === verseId;
      el.classList.toggle("hit", isHit);
      el.classList.toggle("dim", !sameTheme);
    }
  }

  /** Travelling pulses along every synapse - the "firing" texture. */
  private startSignals(): void {
    cancelAnimationFrame(this.frame);
    const svg = this.svg.node();
    if (!svg) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.signals.selectAll("circle").remove();
      return;
    }

    this.paths = Array.from(svg.querySelectorAll<SVGPathElement>("path.synapse"));

    const dots = this.signals
      .selectAll("circle")
      .data(this.paths)
      .join("circle")
      .attr("class", (d) =>
        d.classList.contains("synapse-theme") ? "signal signal-theme" : "signal",
      )
      .attr("r", (d) => (d.classList.contains("synapse-theme") ? 4 : 2.6))
      .nodes() as SVGCircleElement[];

    // Sample each synapse once. getPointAtLength forces a layout, so calling
    // it per path per frame (~40 x 60/s) dominated the main thread and kept
    // the page from ever going idle; sampling up front makes each frame a
    // couple of array lookups.
    const SAMPLES = 96;
    const tracks = this.paths.map((path) => {
      const len = path.getTotalLength();
      const xs = new Float32Array(SAMPLES);
      const ys = new Float32Array(SAMPLES);
      for (let i = 0; i < SAMPLES; i++) {
        const pt = path.getPointAtLength((i / (SAMPLES - 1)) * len);
        xs[i] = pt.x;
        ys[i] = pt.y;
      }
      return { xs, ys };
    });

    const offsets = this.paths.map((_, i) => (i * 0.37) % 1);
    const speed = this.paths.map((_, i) => 0.00006 + (i % 5) * 0.00002);

    const tick = (t: number) => {
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        const dot = dots[i];
        if (!track || !dot) continue;
        const u = (offsets[i]! + t * speed[i]!) % 1;
        const k = Math.min(SAMPLES - 1, (u * (SAMPLES - 1)) | 0);
        dot.setAttribute("cx", String(track.xs[k]));
        dot.setAttribute("cy", String(track.ys[k]));
        dot.style.opacity = String(0.25 + 0.75 * Math.sin(Math.PI * u));
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);

    // Nothing to animate while the tab is hidden.
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
    } else if (this.current) {
      this.startSignals();
    }
  };

  destroy(): void {
    cancelAnimationFrame(this.frame);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }
}


/** CSS.escape with a fallback, for attribute selectors built from roots. */
function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}


/** The font shorthand actually applied to a label, for canvas measurement. */
function labelFont(el: SVGTextElement): string {
  const cs = getComputedStyle(el);
  return `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
}

/**
 * Exact text width in viewBox units.
 *
 * SVG font sizes are in user units, and a 2D canvas measures in the same
 * units for the same font shorthand, so widths transfer directly. This
 * replaced a per-character estimate, which was never right for Arabic.
 */
function textMeasurer(font: string): (text: string) => number {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return (t) => t.length * 6;
  ctx.font = font;
  const cache = new Map<string, number>();
  return (text: string) => {
    let w = cache.get(text);
    if (w === undefined) {
      w = ctx.measureText(text).width;
      cache.set(text, w);
    }
    return w;
  };
}
