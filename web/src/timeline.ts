import { UI } from "./i18n";
import type { SuraMeta } from "./types";

/**
 * The revelation-order timeline.
 *
 * The slider runs 1..114 over the *traditional order of whole suras* (the
 * Egyptian standard, as Tanzil publishes it). That is sura-level, not
 * verse-level: the note under the control says so, because many suras carry
 * verses revealed at other times and scholars differ on individual cases.
 */

export type RevealFilter = "all" | "Meccan" | "Medinan";

export interface TimelineState {
  /** Show suras whose revelation order is <= this. 114 = everything. */
  order: number;
  filter: RevealFilter;
}

export const FULL_TIMELINE: TimelineState = { order: 114, filter: "all" };

/** Milliseconds per step when playing; 114 steps is about 17 seconds. */
const STEP_MS = 150;

export class Timeline {
  private state: TimelineState = { ...FULL_TIMELINE };
  private byOrder = new Map<number, SuraMeta>();
  private playing = false;
  private timer = 0;

  private slider!: HTMLInputElement;
  private playBtn!: HTMLButtonElement;
  private position!: HTMLElement;
  private counter!: HTMLElement;
  private chips = new Map<RevealFilter, HTMLButtonElement>();

  private reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private el: HTMLElement,
    private onChange: (state: TimelineState) => void,
  ) {
    this.build();
  }

  setSuras(suras: SuraMeta[]): void {
    this.byOrder = new Map(suras.map((s) => [s.order, s]));
    this.syncLabels();
  }

  current(): TimelineState {
    return { ...this.state };
  }

  /** Update the "Meccan: X · Medinan: Y" readout. */
  setCounts(meccan: number, medinan: number): void {
    this.counter.textContent = UI.revealedCount(meccan, medinan);
  }

  private build(): void {
    this.el.replaceChildren();

    const head = document.createElement("div");
    head.className = "tl-head";

    const title = document.createElement("span");
    title.className = "tl-title";
    title.textContent = UI.timelineTitle;

    this.counter = document.createElement("span");
    this.counter.className = "tl-counter";
    this.counter.setAttribute("role", "status");

    head.append(title, this.counter);

    // --- controls ---
    const row = document.createElement("div");
    row.className = "tl-row";

    this.playBtn = document.createElement("button");
    this.playBtn.type = "button";
    this.playBtn.className = "tl-play";
    this.setPlayLabel();
    this.playBtn.addEventListener("click", () => this.toggle());

    this.slider = document.createElement("input");
    this.slider.type = "range";
    this.slider.min = "1";
    this.slider.max = "114";
    this.slider.value = "114";
    this.slider.className = "tl-slider";
    this.slider.setAttribute("aria-label", UI.timelineAria);
    this.slider.addEventListener("input", () => {
      this.stop();
      this.set({ order: Number(this.slider.value) });
    });

    this.position = document.createElement("span");
    this.position.className = "tl-position";

    row.append(this.playBtn, this.slider, this.position);

    // --- filter chips ---
    const chipRow = document.createElement("div");
    chipRow.className = "tl-chips";
    chipRow.setAttribute("role", "group");
    const options: [RevealFilter, string][] = [
      ["all", UI.showAll],
      ["Meccan", UI.meccan],
      ["Medinan", UI.medinan],
    ];
    for (const [value, label] of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tl-chip";
      b.textContent = label;
      b.setAttribute("aria-pressed", String(value === this.state.filter));
      b.addEventListener("click", () => this.set({ filter: value }));
      this.chips.set(value, b);
      chipRow.append(b);
    }

    const note = document.createElement("p");
    note.className = "tl-note";
    note.textContent = UI.timelineNote;

    this.el.append(head, row, chipRow, note);
    this.syncLabels();
  }

  private setPlayLabel(): void {
    const label = this.reduced.matches
      ? UI.stepForward
      : this.playing
        ? UI.pause
        : UI.play;
    this.playBtn.setAttribute("aria-label", label);
    this.playBtn.title = label;
    this.playBtn.textContent = this.reduced.matches
      ? "❯"
      : this.playing
        ? "❚❚"
        : "▶";
    this.playBtn.setAttribute("aria-pressed", String(this.playing));
  }

  private set(patch: Partial<TimelineState>): void {
    this.state = { ...this.state, ...patch };
    this.slider.value = String(this.state.order);
    for (const [value, chip] of this.chips) {
      chip.setAttribute("aria-pressed", String(value === this.state.filter));
    }
    this.syncLabels();
    this.onChange(this.current());
  }

  private syncLabels(): void {
    const sura = this.byOrder.get(this.state.order);
    this.position.textContent = UI.atSura(this.state.order, sura?.name ?? "");
  }

  private toggle(): void {
    if (this.playing) {
      this.stop();
      return;
    }
    this.start();
  }

  private start(): void {
    // Under prefers-reduced-motion the button advances one sura per press
    // instead of running an animation.
    if (this.reduced.matches) {
      const next = this.state.order >= 114 ? 1 : this.state.order + 1;
      this.set({ order: next });
      return;
    }
    if (this.state.order >= 114) this.set({ order: 1 });
    this.playing = true;
    this.setPlayLabel();
    this.timer = window.setInterval(() => {
      if (this.state.order >= 114) {
        this.stop();
        return;
      }
      this.set({ order: this.state.order + 1 });
    }, STEP_MS);
  }

  private stop(): void {
    window.clearInterval(this.timer);
    this.playing = false;
    this.setPlayLabel();
  }

  destroy(): void {
    this.stop();
  }
}
