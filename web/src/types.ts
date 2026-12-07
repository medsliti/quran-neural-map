export interface Verse {
  key: string;
  sura: number;
  aya: number;
  /** Copied verbatim from the Tanzil text file by the pipeline. */
  text: string;
}

export interface Theme {
  root: string;
  buckwalter: string;
  /** Co-occurrence used for scoring, after the per-sura cap. */
  cooccurrence: number;
  /** How many verses actually contain both roots. */
  sharedVerseCount: number;
  pmi: number;
  score: number;
  occurrences: number;
  verseCount: number;
  verses: Verse[];
}

export interface Attribution {
  name: string;
  url: string;
  licence: string;
  notice: string;
}

export interface RootMap {
  root: string;
  buckwalter: string;
  occurrences: number;
  verseCount: number;
  verseKeys: string[];
  themes: Theme[];
  forms: { form: string; count: number }[];
  lemmas: { lemma: string; count: number }[];
  attribution: Record<string, Attribution>;
}

export interface IndexEntry {
  root: string;
  buckwalter: string;
  occurrences: number;
  verseCount: number;
}

/** One sura's metadata, from Tanzil's quran-data.xml (CC-BY). */
export interface SuraMeta {
  index: number;
  /** Position in the traditional revelation sequence, 1-114. Sura-level. */
  order: number;
  type: "Meccan" | "Medinan";
  ayas: number;
  name: string;
  tname: string;
  ename: string;
}

export interface RootIndex {
  suras: SuraMeta[];
  verseCount: number;
  rootCount: number;
  roots: IndexEntry[];
}


/** One verse's resemblance to another, as the pipeline measured it. */
export interface SimilarMatch {
  other: string;
  jaccard: number;
  run: number;
  matchedRatio: number;
  edits: number;
  /** Word positions that differ, on this verse and on the other. */
  selfDiff: number[];
  otherDiff: number[];
}

export interface SimilarVerse {
  key: string;
  words: number;
  roots?: string[];
  matches?: SimilarMatch[];
  /** Verses identical to this one, if it belongs to a repetition cluster. */
  repetition?: string[];
}

export interface SimilarSura {
  sura: number;
  verses: SimilarVerse[];
}

export interface SimilarIndex {
  pairs: number;
  clusters: number;
  repetitionClusters: number;
  versesInvolved: number;
  thresholds: {
    ngram: number;
    minJaccard: number;
    minCommonRun: number;
    minMatchedRatio: number;
  };
  suras: { sura: number; verses: number; matches: number }[];
}


/** One person's entry in the people index. */
export interface PersonSummary {
  id: string;
  name: string;
  translit: string;
  category: string;
  occurrences: number;
  mentionCount: number;
  reviewedPassages: number;
  draftPassages: number;
  topRoots: string[];
  topRootsDraft: string[];
}

export interface PeopleIndex {
  categories: { id: string; translit: string; shape: string }[];
  people: PersonSummary[];
  reviewedPassages: number;
  draftPassages: number;
  note: string;
}

export interface PersonRoot {
  root: string;
  count: number;
  pmi: number;
  score: number;
  verses: string[];
}

export interface PersonScope {
  verseCount: number;
  passages: { sura: number; start: number; end: number; status: string; note?: string }[];
  roots: PersonRoot[];
}

export interface Person {
  id: string;
  name: string;
  translit: string;
  category: string;
  source: string;
  occurrences: number;
  mentions: string[];
  aliases: { name: string; source: string; verses: string[] }[];
  note: string;
  scopes: { reviewed: PersonScope; draft: PersonScope };
}

/** root -> the people who carry it most, per scope. */
export type PeopleByRoot = Record<string, Record<string, { person: string; count: number; score: number }[]>>;
