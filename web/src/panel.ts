import { UI } from "./i18n";
import type { ThemeNode, VerseNode } from "./layout";
import type { RootMap, Verse } from "./types";

/**
 * The reading panel. Verse text is inserted with textContent straight from
 * the loaded JSON - it is never templated, transformed or re-spelled.
 */
export class Panel {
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
    cap.textContent = `${verse.sura}:${verse.aya}`;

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
