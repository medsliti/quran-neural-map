import "./style.css";
import { DataError, loadIndex, loadRoot } from "./data";
import { UI } from "./i18n";
import { NeuralMap } from "./map";
import { Panel } from "./panel";
import {
  currentRoute,
  formatHash,
  go,
  type Route,
} from "./router";
import { Search } from "./search";
import type { RootIndex, RootMap } from "./types";

const canvas = document.getElementById("canvas") as HTMLElement;
const statusEl = document.getElementById("status") as HTMLElement;
const panelEl = document.getElementById("panel") as HTMLElement;
const input = document.getElementById("search-input") as HTMLInputElement;
const suggestions = document.getElementById("suggestions") as HTMLUListElement;

/** The root whose JSON is on screen, so a theme change need not re-render. */
let shown: RootMap | null = null;

/** Phones get a sparser map: six verse neurons per theme is unreadable at
 *  390px wide, where the whole 1000-unit map is scaled to about 0.39. */
const SMALL = window.matchMedia("(max-width: 700px)");
const layoutOpts = () =>
  SMALL.matches
    ? {
        versesDrawn: 3,
        labelFontSize: 30,
        verseGap: 150,
        stepDegrees: 40,
        verseRadius: 26,
      }
    : {
        versesDrawn: 6,
        labelFontSize: 12.5,
        verseGap: 104,
        stepDegrees: 17,
        verseRadius: 13,
      };

const panel = new Panel(panelEl, () => {
  // closing the panel leaves the theme view, so the URL stops pointing at it
  const route = currentRoute();
  if (route.theme) go({ root: route.root, theme: null });
});

const map = new NeuralMap(canvas, {
  onVerse: (n) => panel.showVerse(n),
  // theme and root clicks navigate; the hashchange handler renders. That
  // keeps every view in history, so Back returns to the previous one.
  onTheme: (n) => go({ root: map.renderedRoot(), theme: n.theme.root }),
  onRoot: (r) => go({ root: r.root, theme: null }),
});

type StatusKind = "info" | "error" | "loading" | "";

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
  go({ root, theme: null });
});

function setTitle(route: Route): void {
  document.title = route.root
    ? `${route.root}${route.theme ? ` · ${route.theme}` : ""} — ${UI.title}`
    : UI.title;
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

async function applyRoute(index: RootIndex): Promise<void> {
  const route = currentRoute();
  setTitle(route);

  if (!route.root) {
    status(UI.prompt);
    return;
  }

  const hit = search.resolve(route.root);
  if (!hit) {
    panel.hide();
    statusUnknownRoot(route.root, index);
    return;
  }
  input.value = hit.root;

  // canonicalise a legacy or loosely-spelled URL without adding history
  const canonical: Route = { root: hit.root, theme: route.theme };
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
    go({ root: hit.root, theme: null }, { replace: true });
  }

  map.selectTheme(null);
  panel.showRoot(shown!);
  setTitle({ root: hit.root, theme: null });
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
  window.addEventListener("hashchange", () => void applyRoute(index));
  // crossing the phone breakpoint changes how much the map can show
  SMALL.addEventListener("change", () => map.relayout(layoutOpts()));
  // Web fonts change text metrics, which changes how labels pack; lay out
  // once more when they arrive.
  void document.fonts?.ready.then(() => map.relayout(layoutOpts()));
  await applyRoute(index);
}

void boot();
