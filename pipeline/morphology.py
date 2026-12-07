"""Reader for the Quranic Arabic Corpus morphology file (v0.4).

The file is tab separated with four columns::

    LOCATION          FORM   TAG   FEATURES
    (2:153:7:1)       {lS~a  N     STEM|POS:N|LEM:Sal~apo|ROOT:Slw|F|NOM

``FEATURES`` is a ``|``-separated bag; we care about ``ROOT:`` and ``LEM:``.
Every Arabic string produced here is transliterated from this file.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from .buckwalter import to_arabic
from .tanzil import MissingDataError

LOCATION_RE = re.compile(r"^\((\d+):(\d+):(\d+):(\d+)\)$")


@dataclass
class Corpus:
    """Everything the neural map needs out of the morphology file."""

    #: Arabic root -> set of verse keys it occurs in.
    root_verses: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    #: Verse key -> set of Arabic roots occurring in it.
    verse_roots: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    #: (Arabic root, verse key) -> number of segments of that root in that verse.
    root_verse_counts: Counter = field(default_factory=Counter)
    #: Arabic root -> number of morphological segments carrying it.
    root_occurrences: Counter = field(default_factory=Counter)
    #: Arabic root -> Counter of derived surface forms (Arabic).
    root_forms: dict[str, Counter] = field(default_factory=lambda: defaultdict(Counter))
    #: Arabic root -> Counter of lemmas (Arabic).
    root_lemmas: dict[str, Counter] = field(default_factory=lambda: defaultdict(Counter))
    #: Arabic root -> its Buckwalter spelling in the corpus.
    root_buckwalter: dict[str, str] = field(default_factory=dict)

    @property
    def total_verses(self) -> int:
        return len(self.verse_roots)


def _features(blob: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for item in blob.split("|"):
        key, sep, value = item.partition(":")
        if sep:
            out.setdefault(key, value)
    return out


def load_corpus(path: Path) -> Corpus:
    if not path.exists():
        raise MissingDataError(
            f"Morphology file not found at {path}. "
            "See data/raw/README.md for where to get it."
        )

    corpus = Corpus()
    with path.open("r", encoding="utf-8-sig") as fh:
        for raw in fh:
            line = raw.rstrip("\n").rstrip("\r")
            if not line or line.startswith("#"):
                continue
            cols = line.split("\t")
            if len(cols) < 4:
                continue
            location, form, _tag, feature_blob = cols[0], cols[1], cols[2], cols[3]
            m = LOCATION_RE.match(location.strip())
            if not m:
                # the header row ("LOCATION\tFORM\tTAG\tFEATURES")
                continue
            feats = _features(feature_blob)
            root_bw = feats.get("ROOT")
            if not root_bw:
                continue

            root = to_arabic(root_bw)
            sura, aya = int(m.group(1)), int(m.group(2))
            verse_key = f"{sura}:{aya}"

            corpus.root_buckwalter.setdefault(root, root_bw)
            corpus.root_occurrences[root] += 1
            corpus.root_verses[root].add(verse_key)
            corpus.verse_roots[verse_key].add(root)
            corpus.root_verse_counts[(root, verse_key)] += 1
            if form:
                corpus.root_forms[root][to_arabic(form)] += 1
            lemma = feats.get("LEM")
            if lemma:
                # The corpus appends a digit to disambiguate homograph lemmas
                # (LEM:maE2); it is an index, not a letter, so it is dropped
                # rather than transliterated.
                corpus.root_lemmas[root][to_arabic(lemma.rstrip("0123456789"))] += 1

    if not corpus.root_occurrences:
        raise ValueError(f"no ROOT features parsed from {path}")
    return corpus
