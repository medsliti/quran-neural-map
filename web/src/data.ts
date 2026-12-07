import type { RootIndex, RootMap } from "./types";

/**
 * Data access. Nothing here invents content: a missing file is an error that
 * reaches the UI, never a placeholder verse.
 */

export class DataError extends Error {}

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

let indexPromise: Promise<RootIndex> | null = null;
const mapCache = new Map<string, Promise<RootMap>>();

async function getJSON<T>(url: string, what: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch (cause) {
    throw new DataError(`Could not reach the data files (${what}).`, { cause });
  }
  if (!res.ok) {
    throw new DataError(
      res.status === 404
        ? `${what} is not in the generated data. Run \`python -m pipeline.build\`.`
        : `${what} failed to load (HTTP ${res.status}).`,
    );
  }
  try {
    return (await res.json()) as T;
  } catch (cause) {
    throw new DataError(`${what} is not valid JSON.`, { cause });
  }
}

export function loadIndex(): Promise<RootIndex> {
  indexPromise ??= getJSON<RootIndex>(
    `${BASE}/roots/index.json`,
    "The root index",
  );
  return indexPromise;
}

export function loadRoot(root: string): Promise<RootMap> {
  const cached = mapCache.get(root);
  if (cached) return cached;
  const pending = getJSON<RootMap>(
    `${BASE}/roots/${encodeURIComponent(root)}.json`,
    `The map for root ${root}`,
  ).catch((err) => {
    // a failed load must not poison the cache
    mapCache.delete(root);
    throw err;
  });
  mapCache.set(root, pending);
  return pending;
}
