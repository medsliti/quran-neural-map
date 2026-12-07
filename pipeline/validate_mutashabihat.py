"""Validation report for mutashabihat detection.

    python -m pipeline.validate_mutashabihat

Checks that well-known look-alike verses are actually found, prints their
word-level diffs for review, and reports how many pairs and clusters the
thresholds produce.

The expected verses are named by reference only. Nothing here hard-codes
their text: every word printed is read from the Tanzil file.
"""

from __future__ import annotations

import sys
from itertools import combinations

from . import config as cfg
from .mutashabihat import Analysis, analyse, compare, size_distribution, words_of
from .tanzil import Quran, load_quran

#: Groups the tradition treats as mutashabihat. Each group should come out as
#: mutually similar; the diffs are printed for a human to judge.
KNOWN_GROUPS: list[tuple[str, ...]] = [
    ("2:49", "7:141", "14:6"),
    ("2:35", "7:19"),
    ("2:58", "7:161"),
]


def diff_lines(quran: Quran, a_key: str, b_key: str) -> list[str]:
    """A readable word-level diff of two verses, from the Tanzil text."""
    wa = words_of(quran.text(a_key))
    wb = words_of(quran.text(b_key))
    pair = compare(a_key, b_key, wa, wb)

    a_marked = " ".join(
        f"[{w}]" if i in set(pair.a_diff) else w for i, w in enumerate(wa)
    )
    b_marked = " ".join(
        f"[{w}]" if i in set(pair.b_diff) else w for i, w in enumerate(wb)
    )
    return [
        f"    {a_key:8} {a_marked}",
        f"    {b_key:8} {b_marked}",
        f"             jaccard={pair.jaccard:.3f}  run={pair.common_run}  "
        f"edits={pair.edits} (sub={pair.substitutions} ins={pair.insertions} "
        f"del={pair.deletions})",
    ]


def check_known(quran: Quran, analysis: Analysis) -> list[str]:
    """Which expected pairs the thresholds failed to find."""
    found = {(p.a, p.b) for p in analysis.pairs}
    missing: list[str] = []
    for group in KNOWN_GROUPS:
        for a, b in combinations(group, 2):
            key = (a, b) if (a, b) in found else (b, a)
            if key not in found:
                missing.append(f"{a} / {b}")
    return missing


def main(argv: list[str] | None = None) -> int:
    quran = load_quran(cfg.TANZIL_FILE)
    analysis = analyse(quran)

    print("Thresholds")
    print(f"  n-gram                {cfg.MUTASHABIHAT_NGRAM}")
    print(f"  min jaccard           {cfg.MUTASHABIHAT_MIN_JACCARD}")
    print(f"  min common run        {cfg.MUTASHABIHAT_MIN_COMMON_RUN} words")
    print(f"  min verse length      {cfg.MUTASHABIHAT_MIN_WORDS} words")
    print(f"  max n-gram bucket     {cfg.MUTASHABIHAT_MAX_BUCKET} verses")

    reps = [c for c in analysis.clusters if c.repetition]
    print("\nTotals")
    print(f"  pairs                 {len(analysis.pairs)}")
    print(f"  clusters              {len(analysis.clusters)}")
    print(f"    of which repetition {len(reps)}")
    print(f"  verses involved       "
          f"{len({m for c in analysis.clusters for m in c.members})}")

    print("\nCluster size distribution (size: count)")
    dist = size_distribution(analysis.clusters)
    print("  " + ", ".join(f"{k}: {v}" for k, v in sorted(dist.items())))

    print("\nLargest repetition clusters")
    for c in sorted(reps, key=lambda c: -len(c.members))[:5]:
        print(f"  {len(c.members):3} x  {c.members[0]} .. {c.members[-1]}")

    print("\nKnown groups (diffs shown for review)")
    for group in KNOWN_GROUPS:
        print(f"\n  {' / '.join(group)}")
        for a, b in combinations(group, 2):
            for line in diff_lines(quran, a, b):
                print(line)

    missing = check_known(quran, analysis)
    if missing:
        print("\nNOT DETECTED at the current thresholds:", file=sys.stderr)
        for m in missing:
            print(f"  {m}", file=sys.stderr)
        return 1
    print("\nAll known groups were detected.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
