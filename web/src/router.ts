/**
 * Hash routing.
 *
 *   #/root/صبر              a root's map
 *   #/root/صبر/theme/صلو    that map with one theme neuron opened
 *
 * Arabic is percent-encoded on the way out and decoded on the way in, so the
 * URL survives copy-paste through clients that mangle raw UTF-8.
 *
 * Navigation goes through the hash in both directions: a click sets the hash
 * and the hashchange handler does the work. That is what makes the browser's
 * back button behave - every view the user reached is a real history entry,
 * and going back simply replays it.
 */

export interface Route {
  root: string | null;
  theme: string | null;
  /** Compare mode: the second root. Set only on #/compare/<a>/<b>. */
  compare: string | null;
}

export const EMPTY_ROUTE: Route = { root: null, theme: null, compare: null };

/** Parse a location hash into a route. Unknown shapes give an empty route. */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  if (!raw) return { ...EMPTY_ROUTE };

  const parts = raw.split("/").filter(Boolean).map(decodeOne);

  // compare: compare/<a>/<b>
  if (parts[0] === "compare" && parts[1] && parts[2]) {
    return { root: parts[1], theme: null, compare: parts[2] };
  }

  // canonical form: root/<root>[/theme/<theme>]
  if (parts[0] === "root" && parts[1]) {
    return {
      root: parts[1],
      theme: parts[2] === "theme" && parts[3] ? parts[3] : null,
      compare: null,
    };
  }

  // tolerated legacy form: #/<root>, from links shared before the change
  if (parts.length === 1 && parts[0]) {
    return { root: parts[0], theme: null, compare: null };
  }

  return { ...EMPTY_ROUTE };
}

function decodeOne(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    // a malformed escape should not take the page down
    return part;
  }
}

/** Fill in the fields a caller left out. */
function complete(route: Partial<Route>): Route {
  return { ...EMPTY_ROUTE, ...route };
}

/** Build the hash for a route. */
export function formatHash(partial: Partial<Route>): string {
  const route = complete(partial);
  if (!route.root) return "#/";
  if (route.compare) {
    return (
      `#/compare/${encodeURIComponent(route.root)}` +
      `/${encodeURIComponent(route.compare)}`
    );
  }
  const base = `#/root/${encodeURIComponent(route.root)}`;
  return route.theme
    ? `${base}/theme/${encodeURIComponent(route.theme)}`
    : base;
}

export function sameRoute(a: Route, b: Route): boolean {
  return a.root === b.root && a.theme === b.theme && a.compare === b.compare;
}

/**
 * Navigate. `replace` rewrites the current entry instead of adding one -
 * used when canonicalising a legacy URL, so Back does not bounce the user
 * between the old and new spelling of the same view.
 */
export function go(route: Partial<Route>, { replace = false } = {}): void {
  const hash = formatHash(route);
  if (hash === window.location.hash) return;
  if (replace) {
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, "", url);
  } else {
    window.location.hash = hash;
  }
}

export function currentRoute(): Route {
  return parseHash(window.location.hash);
}
