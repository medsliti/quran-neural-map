import "./style.css";
import {
  DataError,
  loadIndex,
  loadPeopleByRoot,
  loadPeopleIndex,
  loadPerson,
  loadRoot,
  loadSimilarIndex,
  loadSimilarSura,
  loadVerseTexts,
} from "./data";
import { UI } from "./i18n";
import { NeuralMap } from "./map";
import { Panel } from "./panel";
import {
  currentRoute,
  EMPTY_ROUTE,
  formatHash,
  go,
  type Route,
} from "./router";
import { Search } from "./search";
import { PeopleView, scopeOf } from "./people";
import { SimilarView } from "./similar";
import { Timeline, type TimelineState } from "./timeline";
import type { RootIndex, RootMap } from "./types";

const canvas = document.getElementById("canvas") as HTMLElement;
const statusEl = document.getElementById("status") as HTMLElement;
const panelEl = document.getElementById("panel") as HTMLElement;
const input = document.getElementById("search-input") as HTMLInputElement;
const suggestions = document.getElementById("suggestions") as HTMLUListElement;
const timelineEl = document.getElementById("timeline") as HTMLElement;
const compareInput = document.getElementById("compare-input") as HTMLInputElement;
const compareSuggestions = document.getElementById(
  "compare-suggestions",
) as HTMLUListElement;

/** The root whose JSON is on screen, so a theme change need not re-render. */
let shown: RootMap | null = null;

/** Phones get a sparser map: six verse neurons per theme is unreadable at
 *  390px wide, where the whole 1000-unit map is scaled to about 0.39. */
const SMALL = window.matchMedia("(max-width: 700px)");
/** Compare mode splits the canvas in two, so each side gets far less room:
 *  two verse neurons per theme instead of six. */
const compareOpts = () =>
  SMALL.matches
    ? { versesDrawn: 1, labelFontSize: 30, verseRadius: 20, sharedDrawn: 5 }
    : { versesDrawn: 2, labelFontSize: 12.5, verseRadius: 11, sharedDrawn: 9 };

const layoutOpts = () =>
  SMALL.matches
    ? {
        versesDrawn: 2,
        labelFontSize: 28,
        verseGap: 155,
        stepDegrees: 40,
        verseRadius: 26,
        themeRadius: 50,
        nucleusRadius: 112,
      }
    : {
        // Labels carry the sura's name now, not "43:37", so they are two to
        // three times wider: six per theme no longer fit without sitting on
        // the neurons. The panel still lists every verse.
        versesDrawn: 4,
        labelFontSize: 12.5,
        verseGap: 120,
        stepDegrees: 22,
        verseRadius: 13,
        themeRadius: 33,
        nucleusRadius: 70,
      };

const panel = new Panel(panelEl, () => {
  // closing the panel leaves the theme view, so the URL stops pointing at it
  const route = currentRoute();
  if (route.theme) go({ root: route.root, theme: null });
});

const similar = new SimilarView(
  panelEl,
  {
    openSura: (sura) => go({ similar: { sura, verse: null } }),
    openVerse: (verse) => go({ similar: { sura: null, verse } }),
    openRoot: (root) => go({ root }),
    browse: () => go({ similar: { sura: null, verse: null } }),
  },
  (key) => map.verseLabel(key),
);

/** ?drafts=1 widens every people view to the unreviewed passages. */
const DRAFTS = new URLSearchParams(window.location.search).get("drafts") === "1";

const people = new PeopleView(
  panelEl,
  {
    openPerson: (id) => go({ people: { person: id, root: null } }),
    openPersonRoot: (id, root) => go({ people: { person: id, root } }),
    openRoot: (root) => go({ root }),
    back: () => go({ people: { person: null, root: null } }),
  },
  (key) => map.verseLabel(key),
);

const map = new NeuralMap(canvas, {
  onVerse: (n) => panel.showVerse(n),
  // theme and root clicks navigate; the hashchange handler renders. That
  // keeps every view in history, so Back returns to the previous one.
  onTheme: (n) => go({ root: map.renderedRoot(), theme: n.theme.root }),
  onRoot: (r) => go({ root: r.root, theme: null }),
  onShared: (key) => panel.highlightVerse(key),
});

type StatusKind = "info" | "error" | "loading" | "";

const timeline = new Timeline(timelineEl, (state) => applyReveal(state));

/** Push a timeline position into the map and refresh the counter. */
function applyReveal(state: TimelineState): void {
  map.applyReveal(state);
  if (!shown) return;
  const { meccan, medinan } = map.countRevealed(shown.verseKeys);
  timeline.setCounts(meccan, medinan);
}

function status(message: string, kind: StatusKind = "info"): void {
  statusEl.replaceChildren();
  statusEl.className = `status${kind ? ` status-${kind}` : ""}`;
  statusEl.hidden = message === "";
  canvas.classList.toggle("is-loading", kind === "loading");
  if (!message) return;

  if (kind === "loading") {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    statusEl.append(spinner);
  }
  const text = document.createElement("span");
  text.textContent = message;
  statusEl.append(text);
}

/** Unknown root: say so, and offer the closest roots we do have. */
function statusUnknownRoot(wanted: string, index: RootIndex): void {
  status(UI.notInIndex(wanted, index.rootCount), "error");

  const near = nearestRoots(wanted, index);
  const line = document.createElement("div");
  line.className = "suggest-line";
  const label = document.createElement("span");
  label.textContent = near.length ? UI.didYouMean : UI.tryAnother;
  line.append(label);
  for (const entry of near) {
    const b = document.createElement("button");
    b.type = "button";
    b.lang = "ar";
    b.textContent = entry.root;
    b.addEventListener("click", () => go({ root: entry.root, theme: null }));
    line.append(b);
  }
  statusEl.append(line);
}

/** Roots sharing the most letters with what was typed, most frequent first. */
function nearestRoots(wanted: string, index: RootIndex) {
  const letters = new Set(wanted);
  return index.roots
    .map((e) => ({
      e,
      shared: [...new Set(e.root)].filter((c) => letters.has(c)).length,
    }))
    .filter((x) => x.shared >= Math.min(2, letters.size))
    .sort((a, b) => b.shared - a.shared || b.e.occurrences - a.e.occurrences)
    .slice(0, 5)
    .map((x) => x.e);
}

const search = new Search(input, suggestions, (root) => {
  const current = currentRoute();
  // typing in the first box while comparing swaps side A, keeping side B
  go({ root, theme: null, compare: current.compare });
});

const compareSearch = new Search(compareInput, compareSuggestions, (other) => {
  const current = currentRoute();
  if (!current.root || other === current.root) return;
  go({ root: current.root, compare: other });
});

function setTitle(route: Route): void {
  if (route.people) {
    const what = route.people.person ?? UI.peopleTitle;
    document.title = `${what} — ${UI.peopleNav} — ${UI.title}`;
    return;
  }
  if (route.similar) {
    const what = route.similar.verse ?? UI.similarTitle;
    document.title = `${what} — ${UI.similarNav} — ${UI.title}`;
    return;
  }
  if (!route.root) {
    document.title = UI.title;
    return;
  }
  const subject = route.compare
    ? `${route.root} · ${route.compare}`
    : `${route.root}${route.theme ? ` · ${route.theme}` : ""}`;
  document.title = `${subject} — ${UI.title}`;
}

/** Load and draw a root's map. Returns false if it could not be shown. */
async function showRoot(root: string): Promise<boolean> {
  if (shown?.root === root) return true;

  status(UI.loading(root), "loading");
  try {
    const data = await loadRoot(root);
    if (!data.themes.length) {
      shown = null;
      panel.hide();
      status(UI.noNeighbours(root), "error");
      return false;
    }
    map.render(data, layoutOpts());
    shown = data;
    applyReveal(timeline.current());
    void attachPeopleStrip(data.root);
    status("");
    return true;
  } catch (err) {
    shown = null;
    panel.hide();
    status(
      err instanceof DataError ? err.message : UI.cannotShow(root, String(err)),
      "error",
    );
    return false;
  }
}

async function showCompare(a: string, b: string): Promise<void> {
  status(UI.loading(`${a} · ${b}`), "loading");
  try {
    const [left, right] = await Promise.all([loadRoot(a), loadRoot(b)]);
    const l = map.renderCompare(left, right, compareOpts());
    shown = null;
    // Verse text for the shared list comes from the per-sura shards, since a
    // shared verse need not belong to a theme in either root.
    const texts = await loadVerseTexts(l.sharedKeys);
    panel.showCompare(left, right, l.sharedKeys, texts);
    status("");
  } catch (err) {
    panel.hide();
    status(
      err instanceof DataError ? err.message : UI.cannotShow(`${a} · ${b}`, String(err)),
      "error",
    );
  }
}

/** The mutashabihat views: browse, one sura, one verse. */
async function showSimilar(
  index: RootIndex,
  where: { sura: number | null; verse: string | null },
): Promise<void> {
  const suraName = (n: number) =>
    index.suras.find((s) => s.index === n)?.name ?? String(n);
  try {
    if (where.verse) {
      const sura = Number(where.verse.split(":")[0]);
      status(UI.loading(where.verse), "loading");
      const data = await loadSimilarSura(sura);
      const verse = data.verses.find((v) => v.key === where.verse);
      if (!verse) {
        status(UI.noLookalikes(where.verse), "error");
        similar.hide();
        return;
      }
      const keys = [
        verse.key,
        ...(verse.matches ?? []).map((m) => m.other),
        ...(verse.repetition ?? []),
      ];
      const texts = await loadVerseTexts(keys);
      map.renderSimilarity(
        verse.key,
        (verse.matches ?? []).map((m) => ({ other: m.other, jaccard: m.jaccard })),
        (key) => go({ similar: { sura: null, verse: key } }),
      );
      const render = () =>
        similar.showVerse(verse, texts, () =>
          similar.showPractice(verse, texts, render),
        );
      render();
      status("");
      return;
    }

    if (where.sura !== null) {
      status(UI.loading(suraName(where.sura)), "loading");
      const data = await loadSimilarSura(where.sura);
      const texts = await loadVerseTexts(data.verses.map((v) => v.key));
      map.renderSimilarity(
        `${where.sura}:1`,
        data.verses
          .slice(0, 8)
          .map((v) => ({ other: v.key, jaccard: v.matches?.[0]?.jaccard ?? 0.6 })),
        (key) => go({ similar: { sura: null, verse: key } }),
      );
      similar.showSura(data, suraName, texts);
      status("");
      return;
    }

    status(UI.loading(UI.similarTitle), "loading");
    const browse = await loadSimilarIndex();
    map.renderSimilarity(
      "1:1",
      browse.suras
        .slice()
        .sort((a, b) => b.verses - a.verses)
        .slice(0, 8)
        .map((s) => ({ other: `${s.sura}:1`, jaccard: 0.6 })),
      (key) => go({ similar: { sura: Number(key.split(":")[0]), verse: null } }),
    );
    similar.showBrowse(browse, suraName);
    status("");
  } catch (err) {
    similar.hide();
    status(
      err instanceof DataError ? err.message : String(err),
      "error",
    );
  }
}

/** The people views: the network, one person, or a person's root. */
async function showPeople(where: {
  person: string | null;
  root: string | null;
}): Promise<void> {
  try {
    if (!where.person) {
      status(UI.loading(UI.peopleTitle), "loading");
      const index = await loadPeopleIndex();
      map.renderPeople(index, DRAFTS, (id) =>
        go({ people: { person: id, root: null } }),
      );
      people.showIndex(index, DRAFTS);
      status("");
      return;
    }

    status(UI.loading(where.person), "loading");
    const person = await loadPerson(where.person);
    const scope = scopeOf(person, DRAFTS);
    map.renderPerson(person, scope, (root) =>
      go({ people: { person: person.id, root } }),
    );

    if (where.root) {
      const entry = scope.roots.find((r) => r.root === where.root);
      const texts = entry
        ? await loadVerseTexts(entry.verses)
        : new Map<string, string>();
      people.showPersonRoot(person, where.root, DRAFTS, texts);
    } else {
      people.showPerson(person, DRAFTS);
    }
    status("");
  } catch (err) {
    people.hide();
    status(err instanceof DataError ? err.message : String(err), "error");
  }
}

async function applyRoute(index: RootIndex): Promise<void> {
  const route = currentRoute();
  setTitle(route);

  if (route.people) {
    shown = null;
    compareInput.value = "";
    await showPeople(route.people);
    return;
  }

  if (route.similar) {
    shown = null;
    compareInput.value = "";
    await showSimilar(index, route.similar);
    return;
  }

  if (!route.root) {
    status(UI.prompt);
    return;
  }

  if (route.compare) {
    const left = search.resolve(route.root);
    const right = search.resolve(route.compare);
    if (!left || !right) {
      panel.hide();
      statusUnknownRoot(left ? route.compare : route.root, index);
      return;
    }
    input.value = left.root;
    compareInput.value = right.root;
    await showCompare(left.root, right.root);
    return;
  }
  compareInput.value = "";

  const hit = search.resolve(route.root);
  if (!hit) {
    panel.hide();
    statusUnknownRoot(route.root, index);
    return;
  }
  input.value = hit.root;

  // canonicalise a legacy or loosely-spelled URL without adding history
  const canonical: Route = {
    ...EMPTY_ROUTE,
    root: hit.root,
    theme: route.theme,
  };
  if (formatHash(canonical) !== window.location.hash) {
    go(canonical, { replace: true });
  }

  if (!(await showRoot(hit.root))) return;

  if (canonical.theme) {
    const node = map.selectTheme(canonical.theme);
    if (node) {
      panel.showTheme(node);
      setTitle(canonical);
      return;
    }
    // the root is real but has no such theme: show the root and drop it
    go({ root: hit.root, theme: null, compare: null }, { replace: true });
  }

  map.selectTheme(null);
  panel.showRoot(shown!);
  void attachPeopleStrip(shown!.root);
  setTitle({ ...EMPTY_ROUTE, root: hit.root });
}

/**
 * The "People" strip on a root map: who carries this root most.
 *
 * Loaded after the panel is drawn so a slow table never delays the map.
 */
async function attachPeopleStrip(root: string): Promise<void> {
  try {
    const [byRoot, index] = await Promise.all([
      loadPeopleByRoot(),
      loadPeopleIndex(),
    ]);
    const entries = byRoot[DRAFTS ? "draft" : "reviewed"]?.[root] ?? [];
    if (!entries.length) return;
    const names = new Map(index.people.map((p) => [p.id, p]));
    panel.showPeopleStrip(
      entries
        .map((e) => ({ person: names.get(e.person), count: e.count }))
        .filter((e): e is { person: (typeof index.people)[number]; count: number } =>
          Boolean(e.person),
        ),
      (id) => go({ people: { person: id, root: null } }),
    );
  } catch {
    // the strip is an extra; a root map is fine without it
  }
}

async function boot(): Promise<void> {
  // Draw a deep-linked map as soon as its own JSON lands, without waiting
  // for the index. The index is only needed for search, suggestions and
  // validating an unknown root - none of which the first paint depends on.
  // Previously the browser went HTML -> JS -> index -> root before drawing
  // anything, and the index is by far the larger file.
  const first = currentRoute().root;
  const early = first
    ? loadRoot(first)
        .then((data) => {
          if (shown || !data.themes.length) return;
          map.render(data, layoutOpts());
          shown = data;
          panel.showRoot(data);
          applyReveal(timeline.current());
          status("");
        })
        .catch(() => {
          // an unknown root is reported once the index says so
        })
    : Promise.resolve();

  let index: RootIndex;
  try {
    index = await loadIndex();
  } catch (err) {
    status(
      err instanceof DataError ? `${err.message} ${UI.noData}` : String(err),
      "error",
    );
    return;
  }
  await early;
  search.setEntries(index.roots);
  compareSearch.setEntries(index.roots);
  map.setSuras(index.suras);
  panel.setVerseLabeller((key) => map.verseLabel(key));
  timeline.setSuras(index.suras);
  applyReveal(timeline.current());
  window.addEventListener("hashchange", () => void applyRoute(index));
  // crossing the phone breakpoint changes how much the map can show
  SMALL.addEventListener("change", () => map.relayout(layoutOpts()));
  // Web fonts change text metrics, which changes how labels pack; lay out
  // once more when they arrive.
  void document.fonts?.ready.then(() => map.relayout(layoutOpts()));
  await applyRoute(index);
}

void boot();
