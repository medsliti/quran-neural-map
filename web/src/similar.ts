import { UI } from "./i18n";
import type { SimilarIndex, SimilarMatch, SimilarSura, SimilarVerse } from "./types";

/**
 * Mutashabihat: the browse, sura and verse views, plus practice.
 *
 * Every Arabic word rendered here is a word of the verse as Tanzil published
 * it, taken from the verse shards and inserted with textContent. The
 * pipeline supplies only *positions* that differ; nothing is re-spelled, and
 * the normalised comparison form never reaches the screen.
 */

export interface SimilarCallbacks {
  openSura(sura: number): void;
  openVerse(key: string): void;
  openRoot(root: string): void;
  browse(): void;
}

const SCORE_KEY = "qnm.practice.v1";

interface Score {
  right: number;
  wrong: number;
}

/** localStorage is unavailable in private modes and sandboxed frames. */
function readScore(): Score {
  try {
    const raw = window.localStorage.getItem(SCORE_KEY);
    if (!raw) return { right: 0, wrong: 0 };
    const parsed = JSON.parse(raw) as Partial<Score>;
    return {
      right: Number(parsed.right) || 0,
      wrong: Number(parsed.wrong) || 0,
    };
  } catch {
    return { right: 0, wrong: 0 };
  }
}

function writeScore(score: Score): void {
  try {
    window.localStorage.setItem(SCORE_KEY, JSON.stringify(score));
  } catch {
    // practice still works for this session; the score just is not kept
  }
}

export class SimilarView {
  constructor(
    private el: HTMLElement,
    private cb: SimilarCallbacks,
    /** Verse key -> "الزخرف 37". */
    private label: (key: string) => string,
  ) {}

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
    h.dir = "rtl";
    h.textContent = title;
    titles.append(kicker, h);
    head.append(titles);

    const body = document.createElement("div");
    body.className = "panel-body";
    this.el.append(head, body);
    this.el.scrollTop = 0;
    return body;
  }

  /** Landing view: which suras have look-alikes, and how many. */
  showBrowse(index: SimilarIndex, suraName: (n: number) => string): void {
    const body = this.shell(UI.similarEyebrow, UI.similarTitle);

    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = UI.similarIntro(index.versesInvolved, index.pairs);
    body.append(note);

    const list = document.createElement("ul");
    list.className = "sura-list";
    for (const entry of index.suras) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sura-row";
      b.addEventListener("click", () => this.cb.openSura(entry.sura));

      const name = document.createElement("span");
      name.className = "sura-name";
      name.dir = "rtl";
      name.lang = "ar";
      name.textContent = `${entry.sura}. ${suraName(entry.sura)}`;

      const badge = document.createElement("span");
      badge.className = "count-badge";
      badge.textContent = String(entry.verses);
      badge.title = UI.versesWithLookalikes(entry.verses);

      b.append(name, badge);
      li.append(b);
      list.append(li);
    }
    body.append(list);
  }

  /** One sura: its verses that resemble something elsewhere. */
  showSura(
    data: SimilarSura,
    suraName: (n: number) => string,
    texts: Map<string, string>,
  ): void {
    const body = this.shell(
      UI.similarEyebrow,
      `${data.sura}. ${suraName(data.sura)}`,
    );

    const back = document.createElement("button");
    back.type = "button";
    back.className = "link-button";
    back.textContent = UI.backToSuras;
    back.addEventListener("click", () => this.cb.browse());
    body.append(back);

    const list = document.createElement("ul");
    list.className = "verse-list";
    for (const verse of data.verses) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "verse-row";
      b.addEventListener("click", () => this.cb.openVerse(verse.key));

      const ref = document.createElement("span");
      ref.className = "verse-ref";
      ref.textContent = this.label(verse.key);

      const preview = document.createElement("span");
      preview.className = "verse-preview";
      preview.dir = "rtl";
      preview.lang = "ar";
      preview.textContent = texts.get(verse.key) ?? "";

      const badge = document.createElement("span");
      badge.className = "count-badge";
      const n = (verse.matches?.length ?? 0) + (verse.repetition?.length ?? 0);
      badge.textContent = String(n);
      badge.title = UI.lookalikeCount(n);

      b.append(badge, ref, preview);
      li.append(b);
      list.append(li);
    }
    body.append(list);
  }

  /**
   * One verse against its look-alikes, word by word.
   *
   * Differing words are given a colour *and* an underline, so colour is
   * never the only thing carrying the difference.
   */
  showVerse(
    verse: SimilarVerse,
    texts: Map<string, string>,
    onPractice: () => void,
  ): void {
    const body = this.shell(UI.similarEyebrow, this.label(verse.key));

    const back = document.createElement("button");
    back.type = "button";
    back.className = "link-button";
    back.textContent = UI.backToSura;
    back.addEventListener("click", () =>
      this.cb.openSura(Number(verse.key.split(":")[0])),
    );
    body.append(back);

    if (verse.repetition?.length) {
      const rep = document.createElement("p");
      rep.className = "panel-note repetition-note";
      rep.textContent = UI.repeatedVerse(verse.repetition.length);
      body.append(rep);
      const refs = document.createElement("p");
      refs.className = "repetition-refs";
      for (const key of verse.repetition) {
        const a = document.createElement("button");
        a.type = "button";
        a.className = "chip-button";
        a.textContent = this.label(key);
        a.addEventListener("click", () => this.cb.openVerse(key));
        refs.append(a);
      }
      body.append(refs);
    }

    for (const match of verse.matches ?? []) {
      body.append(this.comparison(verse, match, texts));
    }

    if (verse.matches?.length) {
      const practice = document.createElement("button");
      practice.type = "button";
      practice.className = "practice-start";
      practice.textContent = UI.practiceStart;
      practice.addEventListener("click", onPractice);
      body.append(practice);
    }

    if (verse.roots?.length) {
      const h = document.createElement("h3");
      h.textContent = UI.rootsInThisVerse;
      const strip = document.createElement("div");
      strip.className = "root-strip";
      for (const root of verse.roots) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chip-button";
        b.dir = "rtl";
        b.lang = "ar";
        b.textContent = root;
        b.addEventListener("click", () => this.cb.openRoot(root));
        strip.append(b);
      }
      body.append(h, strip);
    }
  }

  /** Side-by-side, with the differing words marked on both verses. */
  private comparison(
    verse: SimilarVerse,
    match: SimilarMatch,
    texts: Map<string, string>,
  ): HTMLElement {
    const wrap = document.createElement("section");
    wrap.className = "comparison";

    const head = document.createElement("p");
    head.className = "comparison-head";
    head.textContent = UI.comparedWith(
      this.label(match.other),
      Math.round(match.jaccard * 100),
      match.edits,
    );
    wrap.append(head);

    wrap.append(
      this.verseWords(verse.key, texts.get(verse.key), match.selfDiff, "side-a"),
      this.verseWords(match.other, texts.get(match.other), match.otherDiff, "side-b"),
    );
    return wrap;
  }

  private verseWords(
    key: string,
    text: string | undefined,
    diff: number[],
    side: string,
  ): HTMLElement {
    const fig = document.createElement("figure");
    fig.className = `verse compare-verse ${side}`;
    fig.dataset.key = key;

    const p = document.createElement("p");
    p.className = "verse-text";
    p.dir = "rtl";
    p.lang = "ar";

    if (text === undefined) {
      // never invent a verse: say it is missing instead
      p.classList.add("verse-missing");
      p.textContent = UI.verseMissing(key);
    } else {
      const marks = new Set(diff);
      // split on whitespace only: the words are Tanzil's, untouched
      text.split(/(\s+)/).reduce((index, chunk) => {
        if (!chunk.trim()) {
          p.append(chunk);
          return index;
        }
        const span = document.createElement("span");
        span.textContent = chunk;
        if (marks.has(index)) span.className = "word-diff";
        p.append(span);
        return index + 1;
      }, 0);
    }

    const cap = document.createElement("figcaption");
    cap.className = "verse-ref";
    cap.textContent = this.label(key);

    fig.append(p, cap);
    return fig;
  }

  /**
   * Practice: one differing word is hidden and the reader chooses which
   * wording belongs to this verse.
   */
  showPractice(
    verse: SimilarVerse,
    texts: Map<string, string>,
    onDone: () => void,
  ): void {
    const match = verse.matches?.[0];
    const own = texts.get(verse.key);
    if (!match || own === undefined) return;

    const other = texts.get(match.other);
    const ownWords = own.split(/\s+/);
    const otherWords = (other ?? "").split(/\s+/);

    // a position that differs and exists on both sides
    const position = match.selfDiff.find(
      (i) => i < ownWords.length && match.otherDiff.includes(i) && i < otherWords.length,
    );
    if (position === undefined) return;

    const right = ownWords[position]!;
    const wrong = otherWords[position]!;
    if (right === wrong) return;

    const body = this.shell(UI.practiceEyebrow, this.label(verse.key));

    const score = readScore();
    const tally = document.createElement("p");
    tally.className = "panel-note";
    tally.textContent = UI.practiceScore(score.right, score.wrong);
    body.append(tally);

    const prompt = document.createElement("p");
    prompt.className = "verse-text practice-prompt";
    prompt.dir = "rtl";
    prompt.lang = "ar";
    ownWords.forEach((w, i) => {
      if (i) prompt.append(" ");
      if (i === position) {
        const blank = document.createElement("span");
        blank.className = "practice-blank";
        blank.textContent = "……";
        prompt.append(blank);
      } else {
        prompt.append(w);
      }
    });
    body.append(prompt);

    const question = document.createElement("p");
    question.className = "panel-note";
    question.textContent = UI.practiceQuestion(this.label(verse.key));
    body.append(question);

    const choices = document.createElement("div");
    choices.className = "practice-choices";
    const options = Math.random() < 0.5 ? [right, wrong] : [wrong, right];
    const verdict = document.createElement("p");
    verdict.className = "practice-verdict";
    verdict.setAttribute("role", "status");

    for (const option of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "practice-choice";
      b.dir = "rtl";
      b.lang = "ar";
      b.textContent = option;
      b.addEventListener("click", () => {
        const correct = option === right;
        const next = {
          right: score.right + (correct ? 1 : 0),
          wrong: score.wrong + (correct ? 0 : 1),
        };
        writeScore(next);
        tally.textContent = UI.practiceScore(next.right, next.wrong);
        verdict.textContent = correct
          ? UI.practiceRight
          : UI.practiceWrong(this.label(match.other));
        verdict.classList.toggle("is-right", correct);
        verdict.classList.toggle("is-wrong", !correct);
        for (const el of choices.querySelectorAll("button")) {
          (el as HTMLButtonElement).disabled = true;
        }
      });
      choices.append(b);
    }
    body.append(choices, verdict);

    const again = document.createElement("button");
    again.type = "button";
    again.className = "link-button";
    again.textContent = UI.practiceBack;
    again.addEventListener("click", onDone);
    body.append(again);
  }

  hide(): void {
    this.el.hidden = true;
    this.el.replaceChildren();
  }
}
