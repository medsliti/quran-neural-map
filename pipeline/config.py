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
MAX_VERSES_PER_SURA_IN_SCORE = 2
#: How many derived word forms to list per root.
TOP_FORMS = 24
#: Drop neighbours whose PMI is <= 0 (they co-occur less than chance).
REQUIRE_POSITIVE_PMI = True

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
