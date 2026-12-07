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

export interface RootIndex {
  verseCount: number;
  rootCount: number;
  roots: IndexEntry[];
}
