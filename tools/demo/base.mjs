/**
 * Where the app is being served, including its base path.
 *
 * Vite's `base` is "/quran-neural-map/" so GitHub Pages can serve the site
 * from a subdirectory; the dev and preview servers mount it at the same path.
 * Override with APP_URL when checking a different deployment, e.g.
 *
 *   APP_URL=https://<user>.github.io/quran-neural-map node check-routes.mjs
 */
export const APP_URL = (
  process.env.APP_URL || "http://localhost:5173/quran-neural-map"
).replace(/\/$/, "");

/** The preview (production build) server, same base path. */
export const PREVIEW_URL = (
  process.env.PREVIEW_URL || "http://localhost:4173/quran-neural-map"
).replace(/\/$/, "");

/** Build a deep link to a root, or a root+theme. */
export function rootUrl(base, root, theme) {
  const hash = theme
    ? `#/root/${encodeURIComponent(root)}/theme/${encodeURIComponent(theme)}`
    : `#/root/${encodeURIComponent(root)}`;
  return `${base}/${hash}`;
}
