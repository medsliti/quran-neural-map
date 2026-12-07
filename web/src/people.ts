import { UI } from "./i18n";
import type { PeopleIndex, Person, PersonScope, PersonSummary } from "./types";

/**
 * The people views: the map's panel content, one person, and a person's
 * verses for a single root.
 *
 * Verse text always comes from the Tanzil shards, passed in by the caller.
 * Names come from people.yaml, which is generated from the corpus.
 */

export interface PeopleCallbacks {
  openPerson(id: string): void;
  openPersonRoot(id: string, root: string): void;
  openRoot(root: string): void;
  back(): void;
}

/** Which passages count: reviewed only, or drafts too (?drafts=1). */
export function scopeOf(person: Person, drafts: boolean): PersonScope {
  return drafts ? person.scopes.draft : person.scopes.reviewed;
}

export class PeopleView {
  constructor(
    private el: HTMLElement,
    private cb: PeopleCallbacks,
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

  /** The caveat the brief asks for, shown wherever passages are used. */
  private passageNote(drafts: boolean): HTMLElement {
    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = drafts ? UI.passageNoteDrafts : UI.passageNote;
    return note;
  }

  private legend(index: PeopleIndex): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "people-legend";
    for (const c of index.categories) {
      const item = document.createElement("span");
      item.className = "legend-item";
      const mark = document.createElement("span");
      // shape as well as colour, so colour is never the only cue
      mark.className = `legend-mark shape-${c.shape} cat-${c.id}`;
      const text = document.createElement("span");
      text.textContent = UI.categoryLabel(c.id);
      item.append(mark, text);
      wrap.append(item);
    }
    return wrap;
  }

  showIndex(index: PeopleIndex, drafts: boolean): void {
    const body = this.shell(UI.peopleEyebrow, UI.peopleTitle);
    body.append(this.legend(index), this.passageNote(drafts));

    if (!drafts && index.reviewedPassages === 0) {
      const warn = document.createElement("p");
      warn.className = "panel-note warn-note";
      warn.textContent = UI.noReviewedPassages(index.draftPassages);
      body.append(warn);
    }

    for (const category of index.categories) {
      const people = index.people.filter((p) => p.category === category.id);
      if (!people.length) continue;
      const h = document.createElement("h3");
      h.textContent = UI.categoryLabel(category.id);
      const list = document.createElement("ul");
      list.className = "people-list";
      for (const person of people) {
        list.append(this.personRow(person, category.shape));
      }
      body.append(h, list);
    }
  }

  private personRow(person: PersonSummary, shape: string): HTMLElement {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "person-row";
    b.addEventListener("click", () => this.cb.openPerson(person.id));

    const mark = document.createElement("span");
    mark.className = `legend-mark shape-${shape} cat-${person.category}`;

    const name = document.createElement("span");
    name.className = "person-name";
    name.dir = "rtl";
    name.lang = "ar";
    name.textContent = person.name;

    const translit = document.createElement("span");
    translit.className = "person-translit";
    translit.textContent = person.translit;

    const badge = document.createElement("span");
    badge.className = "count-badge";
    badge.textContent = String(person.mentionCount);
    badge.title = UI.mentionCount(person.mentionCount);

    b.append(mark, name, translit, badge);
    li.append(b);
    return li;
  }

  showPerson(person: Person, drafts: boolean): void {
    const scope = scopeOf(person, drafts);
    const body = this.shell(UI.peopleEyebrow, person.name);

    const back = document.createElement("button");
    back.type = "button";
    back.className = "link-button";
    back.textContent = UI.backToPeople;
    back.addEventListener("click", () => this.cb.back());
    body.append(back);

    const stats = document.createElement("dl");
    stats.className = "stats";
    const rows: [string, string][] = [
      [UI.translitLabel, person.translit],
      [UI.mentionsLabel, String(person.mentions.length)],
      [UI.scopeVerses, String(scope.verseCount)],
      [UI.passagesLabel, String(scope.passages.length)],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      stats.append(dt, dd);
    }
    body.append(stats);

    if (person.note) {
      const note = document.createElement("p");
      note.className = "panel-note warn-note";
      note.textContent = person.note;
      body.append(note);
    }
    if (person.aliases.length) {
      const h = document.createElement("h3");
      h.textContent = UI.aliasesLabel;
      const strip = document.createElement("div");
      strip.className = "root-strip";
      for (const a of person.aliases) {
        const chip = document.createElement("span");
        chip.className = "chip-static";
        chip.dir = "rtl";
        chip.lang = "ar";
        chip.textContent = a.name;
        strip.append(chip);
      }
      body.append(h, strip);
    }

    body.append(this.passageNote(drafts));

    if (!scope.roots.length) {
      const none = document.createElement("p");
      none.className = "panel-note";
      none.textContent = UI.noCharacteristicRoots;
      body.append(none);
      return;
    }

    const h = document.createElement("h3");
    h.textContent = UI.characteristicRoots;
    body.append(h);

    const list = document.createElement("ul");
    list.className = "verse-list";
    for (const r of scope.roots) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "verse-row";
      b.addEventListener("click", () => this.cb.openPersonRoot(person.id, r.root));

      const badge = document.createElement("span");
      badge.className = "count-badge";
      badge.textContent = String(r.count);

      const root = document.createElement("span");
      root.className = "person-name";
      root.dir = "rtl";
      root.lang = "ar";
      root.textContent = r.root;

      const score = document.createElement("span");
      score.className = "person-translit";
      score.textContent = UI.scoreLabel(r.score);

      b.append(badge, root, score);
      li.append(b);
      list.append(li);
    }
    body.append(list);
  }

  /** One person and one root: the verses where they meet. */
  showPersonRoot(
    person: Person,
    root: string,
    drafts: boolean,
    texts: Map<string, string>,
  ): void {
    const scope = scopeOf(person, drafts);
    const entry = scope.roots.find((r) => r.root === root);
    const body = this.shell(UI.peopleEyebrow, `${person.name} · ${root}`);

    const back = document.createElement("button");
    back.type = "button";
    back.className = "link-button";
    back.textContent = UI.backToPerson(person.name);
    back.addEventListener("click", () => this.cb.openPerson(person.id));
    body.append(back);

    const open = document.createElement("button");
    open.type = "button";
    open.className = "chip-button";
    open.dir = "rtl";
    open.lang = "ar";
    open.textContent = UI.openRootMap(root);
    open.addEventListener("click", () => this.cb.openRoot(root));
    body.append(open);

    if (!entry) {
      const none = document.createElement("p");
      none.className = "panel-note";
      none.textContent = UI.rootNotInScope(root, person.name);
      body.append(none);
      return;
    }

    const h = document.createElement("h3");
    h.textContent = UI.versesWithRoot(entry.verses.length);
    body.append(h, this.passageNote(drafts));

    for (const key of entry.verses) {
      const text = texts.get(key);
      if (text === undefined) continue; // never invent a verse
      const fig = document.createElement("figure");
      fig.className = "verse";
      fig.dataset.key = key;
      const p = document.createElement("p");
      p.className = "verse-text";
      p.dir = "rtl";
      p.lang = "ar";
      p.textContent = text;
      const cap = document.createElement("figcaption");
      cap.className = "verse-ref";
      cap.textContent = this.label(key);
      fig.append(p, cap);
      body.append(fig);
    }
  }

  hide(): void {
    this.el.hidden = true;
    this.el.replaceChildren();
  }
}
