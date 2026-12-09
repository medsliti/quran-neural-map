"""Tunable configuration for the Quran Neural Map pipeline."""

from __future__ import annotations

from pathlib import Path

from .buckwalter import to_arabic

# --- paths ---------------------------------------------------------------
ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"
TANZIL_FILE = RAW_DIR / "quran-uthmani.txt"
MORPHOLOGY_FILE = RAW_DIR / "quranic-corpus-morphology-0.4.txt"
METADATA_FILE = RAW_DIR / "quran-data.xml"
OUTPUT_DIR = ROOT_DIR / "web" / "public" / "roots"
#: One shard of verse text per sura, for views that need an arbitrary
#: verse (compare mode) rather than one attached to a theme.
VERSES_DIR = ROOT_DIR / "web" / "public" / "verses"

# --- neural map parameters ----------------------------------------------
#: A root needs at least this many distinct verses to get a map of its own.
MIN_VERSES_PER_ROOT = 3
#: A neighbour root must co-occur with R in at least this many verses.
MIN_COOCCURRENCE = 2
#: How many neighbour roots ("theme neurons") to keep per root.
TOP_NEIGHBOURS = 6
#: How many verse neurons to draw around each theme neuron. The JSON carries
#: every shared verse; this is only how many the map renders.
VERSES_PER_NEIGHBOUR = 6
#: When scoring a neighbour, count at most this many of its shared verses from
#: any one sura, so a single story retold within one sura cannot dominate the
#: co-occurrence count. Set to 0 to disable the cap.
#:
#: 3 rather than 2: at 2 the cap also suppressed صبر/صلاة, whose verses cluster
#: in al-Baqara (2:45, 2:153, 2:177) without being one retold story. At 3 that
#: pairing returns and طوع - the Cave narrative the cap exists to damp - stays
#: out. Measured, not guessed; see the note in the README.
MAX_VERSES_PER_SURA_IN_SCORE = 3
#: How many derived word forms to list per root.
TOP_FORMS = 24
#: Drop neighbours whose PMI is <= 0 (they co-occur less than chance).
REQUIRE_POSITIVE_PMI = True

# --- people and story passages ------------------------------------------
DATA_DIR = ROOT_DIR / "pipeline" / "data"
PEOPLE_FILE = DATA_DIR / "people.yaml"
STORY_PASSAGES_FILE = DATA_DIR / "story_passages.yaml"
#: Verses to include either side of a name mention when drafting a passage.
#: A draft is a starting point for review, not an answer.
STORY_WINDOW = 4
#: Draft ranges closer than this are merged into one.
STORY_MERGE_GAP = 3
#: Where the people output is written.
PEOPLE_DIR = ROOT_DIR / "web" / "public" / "people"

# --- mutashabihat (similar verses) --------------------------------------
#: Word n-gram length used to find candidate pairs. Two verses can only reach
#: MUTASHABIHAT_MIN_COMMON_RUN identical consecutive words if they share an
#: n-gram of this length, so the index loses no real pair.
MUTASHABIHAT_NGRAM = 3
#: Minimum word-level Jaccard similarity for a pair to be kept.
MUTASHABIHAT_MIN_JACCARD = 0.5
#: Minimum run of identical consecutive words.
MUTASHABIHAT_MIN_COMMON_RUN = 4
#: Alternative to the run rule, for verses that say the same things in a
#: different order: the share of the shorter verse's words that match in
#: sequence. 2:58 / 7:161 is the textbook case - the same clauses, reordered,
#: so its longest identical run is only 3 words. Between 0.50 and 0.60 this
#: admits the same 136 pairs, so the exact value is not load-bearing.
MUTASHABIHAT_MIN_MATCHED_RATIO = 0.55
#: Verses shorter than this are reported only when word-for-word identical.
MUTASHABIHAT_MIN_WORDS = 4
#: Skip n-grams shared by more than this many verses: formulaic openings that
#: would re-create the quadratic comparison the index exists to avoid.
MUTASHABIHAT_MAX_BUCKET = 60
#: Where the per-sura similarity files are written.
MUTASHABIHAT_DIR = ROOT_DIR / "web" / "public" / "mutashabihat"

# --- stoplist -------------------------------------------------------------
#: Very frequent / grammatically ubiquitous roots.  They co-occur with almost
#: everything, so they carry no thematic signal and are excluded from the
#: neighbour candidates.
#:
#: They are listed in **Buckwalter** - exactly the notation the corpus uses -
#: and transliterated with the project's single mapping, so an entry can never
#: silently fail to match because of a hand-typed Arabic spelling.
#: NOTE: this corpus normalises hamza-carrying roots to a plain alif -
#: it spells them Amr, Aty, rAy (not >mr, >ty, r>y). An entry matching
#: no root is reported by pipeline.build and fails
#: tests/test_real_data.py::test_every_stoplist_entry_matches_a_root.
#: Edit this list freely: it is the main tuning knob.
STOPLIST_BUCKWALTER: tuple[str, ...] = (
    "qwl",   # to say
    "kwn",   # to be
    "Alh",   # god
    "rbb",   # lord
    "Elm",   # to know
    "Aty",   # to come / to bring
    "jEl",   # to make
    "$yA",   # thing
    "kll",   # all
    "Amr",   # to command / matter
    "nfs",   # soul / self
    "fEl",   # to do
    "jyA",   # to come
    "Ax*",   # to take
    "Awl",   # first
    "byn",   # between
    "rAy",   # to see
    "ywm",   # day
)

#: The same stoplist in Arabic script, derived - never typed.
STOPLIST_ROOTS: frozenset[str] = frozenset(
    to_arabic(r) for r in STOPLIST_BUCKWALTER
)

#: Roots that must be built even if they are stoplisted (the stoplist only
#: removes a root from *other* roots' neighbour candidates; a stoplisted root
#: still gets its own page unless it is listed here).
SKIP_OWN_MAP: frozenset[str] = frozenset()
