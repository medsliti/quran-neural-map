import type { IndexEntry } from "./types";

/** Strip Arabic diacritics so a typed root matches the corpus spelling. */
const MARKS = /[ً-ْٰـ]/g;

function normalise(s: string): string {
  return s.trim().replace(MARKS, "");
}

export class Search {
  private entries: IndexEntry[] = [];
  private active = -1;

  constructor(
    private input: HTMLInputElement,
    private list: HTMLUListElement,
    private onPick: (root: string) => void,
  ) {
    this.input.addEventListener("input", () => this.update());
    this.input.addEventListener("focus", () => this.update());
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.input.addEventListener("blur", () => {
      window.setTimeout(() => this.close(), 120);
    });
  }

  setEntries(entries: IndexEntry[]): void {
    this.entries = entries;
  }

  /** Exact-ish lookup used by the URL hash and by Enter with no selection. */
  resolve(query: string): IndexEntry | undefined {
    const q = normalise(query);
    if (!q) return undefined;
    return (
      this.entries.find((e) => e.root === q) ??
      this.entries.find((e) => e.buckwalter === query.trim()) ??
      this.matches(q)[0]
    );
  }

  private matches(q: string): IndexEntry[] {
    const n = normalise(q);
    if (!n) return [];
    const starts = this.entries.filter(
      (e) => e.root.startsWith(n) || e.buckwalter.startsWith(q.trim()),
    );
    const contains = this.entries.filter(
      (e) => !starts.includes(e) && (e.root.includes(n) || e.buckwalter.includes(q.trim())),
    );
    return [...starts, ...contains].slice(0, 8);
  }

  private update(): void {
    const results = this.matches(this.input.value);
    this.active = -1;
    this.list.replaceChildren();
    if (!results.length) return this.close();

    for (const [i, entry] of results.entries()) {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.dataset.root = entry.root;
      li.dataset.index = String(i);

      const root = document.createElement("span");
      root.className = "s-root";
      root.dir = "rtl";
      root.lang = "ar";
      root.textContent = entry.root;

      const meta = document.createElement("span");
      meta.className = "s-meta";
      meta.textContent = `${entry.buckwalter} · ${entry.occurrences}× · ${entry.verseCount} verses`;

      li.append(root, meta);
      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        this.pick(entry.root);
      });
      this.list.append(li);
    }
    this.list.hidden = false;
  }

  private key(e: KeyboardEvent): void {
    const items = Array.from(this.list.children) as HTMLLIElement[];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      this.active =
        (this.active + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
        items.length;
      items.forEach((li, i) => li.classList.toggle("active", i === this.active));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const chosen = items[this.active]?.dataset.root;
      if (chosen) return this.pick(chosen);
      const hit = this.resolve(this.input.value);
      if (hit) this.pick(hit.root);
      return;
    }
    if (e.key === "Escape") this.close();
  }

  private pick(root: string): void {
    this.input.value = root;
    this.close();
    this.onPick(root);
  }

  private close(): void {
    this.list.hidden = true;
  }
}
