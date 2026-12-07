import type {
  PeopleByRoot,
  PeopleIndex,
  Person,
  RootIndex,
  RootMap,
  SimilarIndex,
  SimilarSura,
} from "./types";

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

const shardCache = new Map<number, Promise<Record<string, string>>>();

/** One sura's verse text, from the shard the pipeline wrote. */
function loadSura(sura: number): Promise<Record<string, string>> {
  const cached = shardCache.get(sura);
  if (cached) return cached;
  const pending = getJSON<Record<string, string>>(
    `${BASE}/verses/${sura}.json`,
    `The text of sura ${sura}`,
  ).catch((err) => {
    shardCache.delete(sura);
    throw err;
  });
  shardCache.set(sura, pending);
  return pending;
}

/**
 * Verse text for arbitrary keys, fetched a sura at a time.
 *
 * A verse shared by two roots is not necessarily attached to a theme in
 * either root's file, so compare mode reads it from the shards. A missing
 * verse throws rather than resolving to a placeholder.
 */
export async function loadVerseTexts(
  keys: string[],
): Promise<Map<string, string>> {
  const suras = [...new Set(keys.map((k) => Number(k.split(":")[0])))];
  const shards = new Map<number, Record<string, string>>();
  await Promise.all(
    suras.map(async (s) => shards.set(s, await loadSura(s))),
  );

  const out = new Map<string, string>();
  for (const key of keys) {
    const [sura, aya] = key.split(":");
    const text = shards.get(Number(sura))?.[aya ?? ""];
    if (text === undefined) {
      throw new DataError(`Verse ${key} is missing from the verse shards.`);
    }
    out.set(key, text);
  }
  return out;
}

let similarIndex: Promise<SimilarIndex> | null = null;
const similarSuras = new Map<number, Promise<SimilarSura>>();

/** The mutashabihat browse index: per-sura counts and the thresholds used. */
export function loadSimilarIndex(): Promise<SimilarIndex> {
  similarIndex ??= getJSON<SimilarIndex>(
    `${BASE}/mutashabihat/index.json`,
    "The similar-verse index",
  );
  return similarIndex;
}

/** One sura's look-alike verses, with the differing word positions. */
export function loadSimilarSura(sura: number): Promise<SimilarSura> {
  const cached = similarSuras.get(sura);
  if (cached) return cached;
  const pending = getJSON<SimilarSura>(
    `${BASE}/mutashabihat/sura/${sura}.json`,
    `Similar verses for sura ${sura}`,
  ).catch((err) => {
    similarSuras.delete(sura);
    throw err;
  });
  similarSuras.set(sura, pending);
  return pending;
}

let peopleIndex: Promise<PeopleIndex> | null = null;
let peopleByRoot: Promise<PeopleByRoot> | null = null;
const personCache = new Map<string, Promise<Person>>();

export function loadPeopleIndex(): Promise<PeopleIndex> {
  peopleIndex ??= getJSON<PeopleIndex>(
    `${BASE}/people/index.json`,
    "The people index",
  );
  return peopleIndex;
}

export function loadPeopleByRoot(): Promise<PeopleByRoot> {
  peopleByRoot ??= getJSON<PeopleByRoot>(
    `${BASE}/people/by-root.json`,
    "The root-to-people table",
  );
  return peopleByRoot;
}

export function loadPerson(id: string): Promise<Person> {
  const cached = personCache.get(id);
  if (cached) return cached;
  const pending = getJSON<Person>(
    `${BASE}/people/${encodeURIComponent(id)}.json`,
    `The entry for ${id}`,
  ).catch((err) => {
    personCache.delete(id);
    throw err;
  });
  personCache.set(id, pending);
  return pending;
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
