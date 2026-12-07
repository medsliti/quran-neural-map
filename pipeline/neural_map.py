"""Build a root's "neural map": theme neurons, their verses, derived forms."""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, asdict
from typing import Iterable

from . import config as cfg
from .morphology import Corpus
from .tanzil import Quran


def _verse_sort_key(key: str) -> tuple[int, int]:
    sura, aya = key.split(":")
    return int(sura), int(aya)


@dataclass(frozen=True)
class VerseRef:
    key: str
    sura: int
    aya: int
    text: str


@dataclass(frozen=True)
class ThemeNeuron:
    root: str
    buckwalter: str
    cooccurrence: int
    pmi: float
    score: float
    occurrences: int
    verse_count: int
    verses: list[dict]


def pmi(joint: int, count_a: int, count_b: int, total: int) -> float:
    """Pointwise mutual information over verses (natural log)."""
    if joint == 0 or count_a == 0 or count_b == 0:
        return float("-inf")
    return math.log((joint * total) / (count_a * count_b))


def _rank_shared_verses(
    corpus: Corpus, root: str, other: str, shared: Iterable[str]
) -> list[str]:
    """Most "concentrated" verses first: more segments of both roots, and
    fewer competing roots in the verse."""

    def key(v: str) -> tuple:
        density = (
            corpus.root_verse_counts[(root, v)]
            + corpus.root_verse_counts[(other, v)]
        )
        return (-density, len(corpus.verse_roots[v]), *_verse_sort_key(v))

    return sorted(shared, key=key)


def capped_cooccurrence(shared: Iterable[str], max_per_sura: int) -> int:
    """Co-occurrence count with at most ``max_per_sura`` verses per sura.

    Without this, a story retold across a run of verses in one sura (Yusuf,
    the Cave) makes two roots look far more associated than they are.
    ``max_per_sura <= 0`` disables the cap.
    """
    if max_per_sura <= 0:
        return len(list(shared))
    per_sura: Counter = Counter()
    for key in shared:
        per_sura[key.split(":")[0]] += 1
    return sum(min(n, max_per_sura) for n in per_sura.values())


def _verse_payload(quran: Quran, key: str) -> dict:
    sura, aya = key.split(":")
    return {
        "key": key,
        "sura": int(sura),
        "aya": int(aya),
        # copied verbatim from the Tanzil file
        "text": quran.text(key),
    }


def build_root_map(root: str, corpus: Corpus, quran: Quran) -> dict | None:
    """Return the JSON payload for one root, or None if it is too rare."""
    verses = corpus.root_verses.get(root)
    if not verses or len(verses) < cfg.MIN_VERSES_PER_ROOT:
        return None

    total = len(quran.verses)

    shared_by_root: dict[str, set[str]] = {}
    for verse in verses:
        for other in corpus.verse_roots[verse]:
            if other == root or other in cfg.STOPLIST_ROOTS:
                continue
            shared_by_root.setdefault(other, set()).add(verse)

    scored: list[tuple[float, float, int, str]] = []
    for other, shared in shared_by_root.items():
        # PMI is an estimate of how surprising the pairing is, so it uses the
        # true number of shared verses. The per-sura cap applies to the count
        # that multiplies it, which is what lets one sura dominate a score.
        joint = capped_cooccurrence(shared, cfg.MAX_VERSES_PER_SURA_IN_SCORE)
        if joint < cfg.MIN_COOCCURRENCE:
            continue
        value = pmi(len(shared), len(verses), len(corpus.root_verses[other]), total)
        if cfg.REQUIRE_POSITIVE_PMI and value <= 0:
            continue
        scored.append((joint * value, value, joint, other))

    scored.sort(key=lambda t: (-t[0], -t[2], t[3]))

    neurons: list[dict] = []
    for score, value, joint, other in scored[: cfg.TOP_NEIGHBOURS]:
        shared = verses & corpus.root_verses[other]
        ranked = _rank_shared_verses(corpus, root, other, shared)
        neurons.append(
            {
                "root": other,
                "buckwalter": corpus.root_buckwalter[other],
                # score-side count, after the per-sura cap
                "cooccurrence": joint,
                # how many verses actually hold both roots
                "sharedVerseCount": len(shared),
                "pmi": round(value, 4),
                "score": round(score, 4),
                "occurrences": corpus.root_occurrences[other],
                "verseCount": len(corpus.root_verses[other]),
                # every shared verse, best first: the panel lists them all,
                # the map draws only the first VERSES_PER_NEIGHBOUR
                "verses": [_verse_payload(quran, v) for v in ranked],
            }
        )

    forms = [
        {"form": form, "count": count}
        for form, count in corpus.root_forms[root].most_common(cfg.TOP_FORMS)
    ]
    lemmas = [
        {"lemma": lemma, "count": count}
        for lemma, count in corpus.root_lemmas[root].most_common(cfg.TOP_FORMS)
    ]

    return {
        "root": root,
        "buckwalter": corpus.root_buckwalter[root],
        "occurrences": corpus.root_occurrences[root],
        "verseCount": len(verses),
        "verseKeys": sorted(verses, key=_verse_sort_key),
        "themes": neurons,
        "forms": forms,
        "lemmas": lemmas,
    }
