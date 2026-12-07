"""Mutashabihat: verses that closely resemble one another.

The hard part for someone memorising is not a verse they have never seen, it
is two verses that are nearly the same and differ in one word or in word
order. This module finds those pairs and records exactly where they differ.

Two rules shape everything here:

* **Normalisation is for comparison only.** The forms compared are stripped
  of tashkeel and unified, because otherwise trivial orthographic differences
  would drown the real ones. The original Uthmani text is never modified and
  never shipped from here - the UI reads it from the verse shards.
* **Nothing is generated.** Every word compared comes from the Tanzil file.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from itertools import combinations

from . import config as cfg
from .tanzil import Quran

# --- normalisation --------------------------------------------------------

#: Harakat, sukun, shadda, dagger alif, and the Quranic annotation marks
#: Tanzil carries (small high seen, sajdah signs, pause marks, and so on).
_MARKS = re.compile(
    "["
    "ؐ-ؚ"  # Quranic annotation signs
    "ً-ٟ"  # tashkeel
    "ٰ"         # dagger alif
    "ۖ-ۭ"  # small high/low marks, pause marks, sajdah
    "ـ"         # tatweel
    "]"
)

_ALIFS = str.maketrans({
    "أ": "ا",  # alif hamza above
    "إ": "ا",  # alif hamza below
    "آ": "ا",  # alif madda
    "ٱ": "ا",  # alif wasla
    "ى": "ي",  # alif maqsura -> ya
    "ة": "ه",  # ta marbuta  -> ha
})


def normalise(text: str) -> str:
    """Comparison form of a verse: marks removed, letter shapes unified.

    Used only to decide what resembles what. Never displayed, never written
    to the verse shards.
    """
    return _MARKS.sub("", text).translate(_ALIFS)


def words_of(text: str) -> list[str]:
    return [w for w in normalise(text).split() if w]


# --- pair scoring ---------------------------------------------------------


@dataclass(frozen=True)
class Pair:
    a: str
    b: str
    jaccard: float
    #: Longest run of identical consecutive words.
    common_run: int
    #: Share of the shorter verse's words that match in sequence. Catches
    #: pairs whose clauses are reordered, where common_run stays small.
    matched_ratio: float
    #: Word-level edit counts between the two.
    insertions: int
    deletions: int
    substitutions: int
    #: Indices of words that differ, per side, for highlighting.
    a_diff: tuple[int, ...]
    b_diff: tuple[int, ...]

    @property
    def edits(self) -> int:
        return self.insertions + self.deletions + self.substitutions


def jaccard(a: list[str], b: list[str]) -> float:
    sa, sb = set(a), set(b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def compare(a_key: str, b_key: str, a: list[str], b: list[str]) -> Pair:
    """Score one candidate pair and record which word positions differ."""
    sm = SequenceMatcher(a=a, b=b, autojunk=False)

    longest = sm.find_longest_match(0, len(a), 0, len(b)).size
    matched = sum(m.size for m in sm.get_matching_blocks())
    shorter = min(len(a), len(b)) or 1

    ins = dele = sub = 0
    a_diff: list[int] = []
    b_diff: list[int] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        a_diff.extend(range(i1, i2))
        b_diff.extend(range(j1, j2))
        if tag == "replace":
            sub += max(i2 - i1, j2 - j1)
        elif tag == "delete":
            dele += i2 - i1
        elif tag == "insert":
            ins += j2 - j1

    return Pair(
        a=a_key,
        b=b_key,
        jaccard=round(jaccard(a, b), 4),
        common_run=longest,
        matched_ratio=round(matched / shorter, 4),
        insertions=ins,
        deletions=dele,
        substitutions=sub,
        a_diff=tuple(a_diff),
        b_diff=tuple(b_diff),
    )


def keeps(pair: Pair, a_len: int, b_len: int) -> bool:
    """Does this pair clear the thresholds in config?"""
    if pair.jaccard < cfg.MUTASHABIHAT_MIN_JACCARD:
        return False
    # Either a long identical run, or most of the shorter verse matching in
    # sequence. The second branch is what finds reordered look-alikes, which
    # are exactly the ones a memoriser confuses.
    if (
        pair.common_run < cfg.MUTASHABIHAT_MIN_COMMON_RUN
        and pair.matched_ratio < cfg.MUTASHABIHAT_MIN_MATCHED_RATIO
    ):
        return False
    # Very short verses resemble each other for trivial reasons, so they are
    # only reported when they are word-for-word identical.
    if min(a_len, b_len) < cfg.MUTASHABIHAT_MIN_WORDS and pair.edits > 0:
        return False
    return True


# --- candidate generation -------------------------------------------------


def ngram_index(
    verses: dict[str, list[str]], n: int
) -> dict[tuple[str, ...], list[str]]:
    """Word n-gram -> the verses containing it.

    Comparing all ~19 million verse pairs is wasteful when almost none are
    alike. Two verses can only clear the common-run threshold if they share
    at least one n-gram, so the index gives an exact candidate set, not an
    approximation.
    """
    index: dict[tuple[str, ...], list[str]] = defaultdict(list)
    for key, words in verses.items():
        for i in range(len(words) - n + 1):
            index[tuple(words[i : i + n])].append(key)
    return index


def candidate_pairs(
    verses: dict[str, list[str]], n: int, max_bucket: int
) -> set[tuple[str, str]]:
    """Verse pairs worth scoring."""
    out: set[tuple[str, str]] = set()
    for keys in ngram_index(verses, n).values():
        if len(keys) < 2:
            continue
        # A handful of n-grams (formulaic openings) appear in hundreds of
        # verses; pairing those up would re-create the quadratic blow-up the
        # index exists to avoid, and they are never the interesting ones.
        if len(keys) > max_bucket:
            continue
        for a, b in combinations(sorted(set(keys)), 2):
            out.add((a, b))
    return out


# --- clustering -----------------------------------------------------------


@dataclass
class Cluster:
    members: list[str]
    pairs: list[Pair] = field(default_factory=list)
    #: True when every member is word-for-word identical after normalising.
    repetition: bool = False


def connected_components(pairs: list[Pair]) -> list[list[str]]:
    parent: dict[str, str] = {}

    def find(x: str) -> str:
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x: str, y: str) -> None:
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[rx] = ry

    for p in pairs:
        union(p.a, p.b)

    groups: dict[str, list[str]] = defaultdict(list)
    for key in parent:
        groups[find(key)].append(key)
    return [sorted(v, key=verse_sort_key) for v in groups.values()]


def verse_sort_key(key: str) -> tuple[int, int]:
    s, a = key.split(":")
    return int(s), int(a)


# --- the whole analysis ---------------------------------------------------


@dataclass
class Analysis:
    pairs: list[Pair]
    clusters: list[Cluster]
    #: Normalised text -> the verses that are identical to each other.
    repetitions: dict[str, list[str]]
    words: dict[str, list[str]]

    def for_verse(self, key: str) -> list[Pair]:
        return [p for p in self.pairs if p.a == key or p.b == key]


def analyse(quran: Quran) -> Analysis:
    words = {key: words_of(text) for key, text in quran.verses.items()}

    # Verses repeated word for word collapse into one cluster each. Ar-Rahman's
    # refrain alone would otherwise contribute hundreds of pair edges that say
    # nothing beyond "this line repeats".
    by_text: dict[str, list[str]] = defaultdict(list)
    for key, ws in words.items():
        if len(ws) >= cfg.MUTASHABIHAT_MIN_WORDS:
            by_text[" ".join(ws)].append(key)
    repetitions = {
        text: sorted(keys, key=verse_sort_key)
        for text, keys in by_text.items()
        if len(keys) > 1
    }
    repeated_of: dict[str, str] = {}
    for text, keys in repetitions.items():
        for key in keys:
            repeated_of[key] = text

    candidates = candidate_pairs(
        words, cfg.MUTASHABIHAT_NGRAM, cfg.MUTASHABIHAT_MAX_BUCKET
    )

    pairs: list[Pair] = []
    for a, b in candidates:
        # identical verses are represented by their repetition cluster
        if repeated_of.get(a) is not None and repeated_of.get(a) == repeated_of.get(b):
            continue
        wa, wb = words[a], words[b]
        pair = compare(a, b, wa, wb)
        if keeps(pair, len(wa), len(wb)):
            pairs.append(pair)

    pairs.sort(key=lambda p: (-p.jaccard, verse_sort_key(p.a), verse_sort_key(p.b)))

    by_member: dict[str, list[Pair]] = defaultdict(list)
    for p in pairs:
        by_member[p.a].append(p)
        by_member[p.b].append(p)

    clusters = [
        Cluster(members=members, pairs=sorted(
            {id(p): p for m in members for p in by_member[m]}.values(),
            key=lambda p: -p.jaccard,
        ))
        for members in connected_components(pairs)
    ]
    clusters.extend(
        Cluster(members=keys, repetition=True) for keys in repetitions.values()
    )
    clusters.sort(key=lambda c: (-len(c.members), verse_sort_key(c.members[0])))

    return Analysis(
        pairs=pairs, clusters=clusters, repetitions=repetitions, words=words
    )


def size_distribution(clusters: list[Cluster]) -> Counter:
    return Counter(len(c.members) for c in clusters)


# --- output ---------------------------------------------------------------


def write_output(
    analysis: Analysis,
    quran: Quran,
    out_dir,
    clean: bool = True,
    verse_roots: dict[str, set[str]] | None = None,
) -> dict:
    """Write one file per sura plus a browse index.

    No verse text is written here: the UI pairs these references with the
    Uthmani text from the verse shards. What is stored is *where* two verses
    differ, as word positions.
    """
    import json
    import shutil

    if clean and out_dir.exists():
        shutil.rmtree(out_dir)
    (out_dir / "sura").mkdir(parents=True, exist_ok=True)

    # verse -> the repetition cluster it belongs to, if any
    repetition_of: dict[str, list[str]] = {}
    for keys in analysis.repetitions.values():
        for key in keys:
            repetition_of[key] = keys

    matches: dict[str, list[dict]] = defaultdict(list)
    for p in analysis.pairs:
        matches[p.a].append(
            {
                "other": p.b,
                "jaccard": p.jaccard,
                "run": p.common_run,
                "matchedRatio": p.matched_ratio,
                "edits": p.edits,
                "selfDiff": list(p.a_diff),
                "otherDiff": list(p.b_diff),
            }
        )
        matches[p.b].append(
            {
                "other": p.a,
                "jaccard": p.jaccard,
                "run": p.common_run,
                "matchedRatio": p.matched_ratio,
                "edits": p.edits,
                "selfDiff": list(p.b_diff),
                "otherDiff": list(p.a_diff),
            }
        )
    for v in matches.values():
        v.sort(key=lambda m: -m["jaccard"])

    by_sura: dict[int, dict[str, dict]] = defaultdict(dict)
    for key in set(matches) | set(repetition_of):
        sura = int(key.split(":")[0])
        entry: dict = {"key": key, "words": len(analysis.words[key])}
        # the roots this verse contains, so the UI can link out to their maps
        if verse_roots:
            entry["roots"] = sorted(verse_roots.get(key, ()))
        if key in matches:
            entry["matches"] = matches[key]
        if key in repetition_of:
            entry["repetition"] = [k for k in repetition_of[key] if k != key]
        by_sura[sura][key] = entry

    summary = []
    for sura in sorted(by_sura):
        verses = by_sura[sura]
        (out_dir / "sura" / f"{sura}.json").write_text(
            json.dumps(
                {
                    "sura": sura,
                    "verses": [verses[k] for k in sorted(verses, key=verse_sort_key)],
                },
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
        summary.append(
            {
                "sura": sura,
                "verses": len(verses),
                "matches": sum(len(v.get("matches", [])) for v in verses.values()),
            }
        )

    (out_dir / "index.json").write_text(
        json.dumps(
            {
                "pairs": len(analysis.pairs),
                "clusters": len(analysis.clusters),
                "repetitionClusters": sum(1 for c in analysis.clusters if c.repetition),
                "versesInvolved": len({m for c in analysis.clusters for m in c.members}),
                "thresholds": {
                    "ngram": cfg.MUTASHABIHAT_NGRAM,
                    "minJaccard": cfg.MUTASHABIHAT_MIN_JACCARD,
                    "minCommonRun": cfg.MUTASHABIHAT_MIN_COMMON_RUN,
                    "minMatchedRatio": cfg.MUTASHABIHAT_MIN_MATCHED_RATIO,
                },
                "suras": summary,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    return {"suras": len(summary), "pairs": len(analysis.pairs)}
