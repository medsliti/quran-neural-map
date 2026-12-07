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
import { layout, type LayoutOptions, synapse, type Layout, type ThemeNode, type VerseNode } from "./layout";
import type { RootMap } from "./types";

type SVG = Selection<SVGSVGElement, unknown, null, undefined>;
type G = Selection<SVGGElement, unknown, null, undefined>;

export interface MapCallbacks {
  onVerse(node: VerseNode): void;
  onTheme(node: ThemeNode): void;
  onRoot(root: RootMap): void;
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
    const l = layout(root, { ...opts, labelMetrics: this.measureLabel() });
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
      .text((d) => d.verse.key);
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
  private measureLabel():
    | { charWidth: number; height: number; offsetX: number; offsetY: number }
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
    probe.setAttribute("class", "verse-label");
    // must match how real labels are drawn, or the measured offset is wrong
    probe.setAttribute("text-anchor", "middle");
    probe.setAttribute("x", "-9999");
    probe.setAttribute("y", "-9999");
    probe.textContent = sample;
    svg.append(probe);
    const box = probe.getBBox();
    probe.remove();
    if (!box.width || !box.height) return undefined;
    return {
      charWidth: box.width / sample.length,
      height: box.height,
      // SVG text is not centred on its (x, y): the painted box sits a few
      // units away. Clamping the anchor instead of the real box is what let
      // labels creep over the silhouette edge.
      offsetX: box.x + box.width / 2 + 9999,
      offsetY: box.y + box.height / 2 + 9999,
    };
  }

  /** Re-lay-out the current map, e.g. after crossing a breakpoint. */
  relayout(opts: LayoutOptions): void {
    if (!this.lastRoot) return;
    const keep = this.selected;
    this.render(this.lastRoot, opts);
    if (keep) this.selectTheme(keep);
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
