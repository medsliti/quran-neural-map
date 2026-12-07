import { UI } from "./i18n";
import type { ThemeNode, VerseNode } from "./layout";
import type { RootMap, Verse } from "./types";

/**
 * The reading panel. Verse text is inserted with textContent straight from
 * the loaded JSON - it is never templated, transformed or re-spelled.
 */
export class Panel {
  /** Verse key -> how it reads ("الزخرف 37"); set by the app once the sura
   *  metadata has loaded. */
  private label: (key: string) => string = (key) => key;

  setVerseLabeller(fn: (key: string) => string): void {
    this.label = fn;
  }

  constructor(
    private el: HTMLElement,
    private onClose: () => void = () => {},
  ) {
    this.el.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest(".panel-close")) {
        this.hide();
        this.onClose();
      }
    });
  }

  hide(): void {
    this.el.hidden = true;
    this.el.replaceChildren();
  }

  private shell(eyebrow: string, title: string): HTMLDivElement {
    this.el.hidden = false;
    this.el.replaceChildren();

    const head = document.createElement("div");
    head.className = "panel-head";

    const titles = document.createElement("div");
    const kicker = document.createElement("p");
    kicker.className = "panel-eyebrow";
    kicker.textContent = eyebrow;
    const h = document.createElement("h2");
    h.className = "panel-title";
    h.textContent = title;
    h.dir = "rtl";
    titles.append(kicker, h);

    const close = document.createElement("button");
    close.className = "panel-close";
    close.type = "button";
    // The visible glyph is decorative; the real name is the text beside it,
    // hidden visually but present for assistive tech. Using aria-label on a
    // button whose visible text is "x" trips label/name mismatch checks.
    const glyph = document.createElement("span");
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = "×";
    const label = document.createElement("span");
    label.className = "sr-only";
    label.textContent = UI.close;
    close.append(glyph, label);

    head.append(titles, close);
    const body = document.createElement("div");
    body.className = "panel-body";
    this.el.append(head, body);
    this.el.scrollTop = 0;
    return body;
  }

  private verseBlock(verse: Verse): HTMLElement {
    const fig = document.createElement("figure");
    fig.className = "verse";

    const p = document.createElement("p");
    p.className = "verse-text";
    p.dir = "rtl";
    p.lang = "ar";
    // verbatim from the Tanzil file
    p.textContent = verse.text;

    const cap = document.createElement("figcaption");
    cap.className = "verse-ref";
    cap.textContent = this.label(verse.key);

    // the machine-readable key, so lookups never parse the caption
    fig.dataset.key = verse.key;
    fig.append(p, cap);
    return fig;
  }

  showVerse(node: VerseNode): void {
    const body = this.shell(
      UI.verseEyebrow(node.theme.root),
      node.verse.key,
    );
    body.append(this.verseBlock(node.verse));

    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = UI.tanzilNote;
    body.append(note);
  }

  showTheme(node: ThemeNode): void {
    const t = node.theme;
    const body = this.shell(UI.themeEyebrow, t.root);

    const stats = document.createElement("dl");
    stats.className = "stats";
    const rows: [string, string][] = [
      [UI.sharedVerses, String(t.sharedVerseCount ?? t.verses.length)],
      [UI.scoreCount, String(t.cooccurrence)],
      [UI.occurrences, String(t.occurrences)],
      [UI.versesTotal, String(t.verseCount)],
      [UI.pmi, t.pmi.toFixed(2)],
      [UI.score, t.score.toFixed(1)],
      [UI.buckwalter, t.buckwalter],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      stats.append(dt, dd);
    }
    body.append(stats);

    const h = document.createElement("h3");
    h.textContent = UI.versesWithBothRoots(t.verses.length);
    body.append(h);
    for (const verse of t.verses) body.append(this.verseBlock(verse));
  }

  /**
   * Compare mode: counts for each root, how many verses they share, and the
   * shared verses themselves. Verse text comes from the Tanzil shards and is
   * inserted with textContent, exactly like everywhere else.
   */
  showCompare(
    a: RootMap,
    b: RootMap,
    sharedKeys: string[],
    texts: Map<string, string>,
  ): void {
    const body = this.shell(UI.compareEyebrow, UI.compareTitle(a.root, b.root));

    const stats = document.createElement("dl");
    stats.className = "stats";
    const rows: [string, string][] = [
      [UI.occurrencesOf(a.root), String(a.occurrences)],
      [UI.versesOf(a.root), String(a.verseCount)],
      [UI.occurrencesOf(b.root), String(b.occurrences)],
      [UI.versesOf(b.root), String(b.verseCount)],
      [UI.sharedVerses, String(sharedKeys.length)],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      stats.append(dt, dd);
    }
    body.append(stats);

    const h = document.createElement("h3");
    h.textContent = UI.sharedVersesCount(sharedKeys.length);
    body.append(h);

    if (!sharedKeys.length) {
      const none = document.createElement("p");
      none.className = "panel-note";
      none.textContent = UI.noShared;
      body.append(none);
      return;
    }

    for (const key of sharedKeys) {
      const text = texts.get(key);
      if (text === undefined) continue; // never invent a verse
      const [sura, aya] = key.split(":");
      body.append(
        this.verseBlock({
          key,
          sura: Number(sura),
          aya: Number(aya),
          text,
        }),
      );
    }

    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = UI.tanzilNote;
    body.append(note);
  }

  /**
   * Append a "People" strip to whatever the panel is showing: the people
   * whose verses carry this root most.
   */
  showPeopleStrip(
    entries: { person: { id: string; name: string; category: string }; count: number }[],
    onPick: (id: string) => void,
  ): void {
    const body = this.el.querySelector(".panel-body");
    if (!body || !entries.length) return;
    body.querySelector(".people-strip-wrap")?.remove();

    const wrap = document.createElement("div");
    wrap.className = "people-strip-wrap";
    const h = document.createElement("h3");
    h.textContent = UI.peopleStrip;
    const strip = document.createElement("div");
    strip.className = "root-strip";
    for (const { person, count } of entries) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `chip-button cat-${person.category}`;
      b.dir = "rtl";
      b.lang = "ar";
      b.textContent = `${person.name} (${count})`;
      b.addEventListener("click", () => onPick(person.id));
      strip.append(b);
    }
    wrap.append(h, strip);
    body.append(wrap);
  }

  /** Scroll a shared verse into view and flash it. */
  highlightVerse(key: string): void {
    for (const el of this.el.querySelectorAll<HTMLElement>(".verse")) {
      const match = el.dataset.key === key;
      el.classList.toggle("flash", match);
      if (match) el.scrollIntoView({ block: "center" });
    }
  }

  showRoot(root: RootMap): void {
    const body = this.shell(UI.rootEyebrow, root.root);

    const stats = document.createElement("dl");
    stats.className = "stats";
    const rows: [string, string][] = [
      [UI.occurrences, String(root.occurrences)],
      [UI.verses, String(root.verseCount)],
      [UI.themeNeurons, String(root.themes.length)],
      [UI.buckwalter, root.buckwalter],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      stats.append(dt, dd);
    }
    body.append(stats);

    if (root.forms.length) {
      const h = document.createElement("h3");
      h.textContent = UI.derivedForms;
      const list = document.createElement("ul");
      list.className = "forms";
      list.dir = "rtl";
      for (const f of root.forms) {
        const li = document.createElement("li");
        const word = document.createElement("span");
        word.className = "form-word";
        word.lang = "ar";
        word.textContent = f.form;
        const count = document.createElement("span");
        count.className = "form-count";
        count.textContent = String(f.count);
        // count first so the grid lays out count | form left-to-right
        li.append(count, word);
        list.append(li);
      }
      body.append(h, list);
    }
  }
}
