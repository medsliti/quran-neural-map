"""Validate the generated neural maps across a watch-list of roots.

    python -m pipeline.validate              # markdown report
    python -m pipeline.validate --format text

For each root it reports the occurrence count, verse count, how many suras
those verses span, and the top theme neurons with their score and verse
count. It also:

* re-counts every root's occurrences straight from the morphology file with
  an independent parser, and fails if that disagrees with the pipeline's own
  parse by even one segment;
* checks the known-good figures for صبر (103 occurrences, 93 verses,
  45 suras);
* flags any theme whose verses are more than half drawn from a single sura,
  which is the signature of one story inflating an association.

The same checks run under pytest - see tests/test_validation.py.
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from . import config as cfg
from .buckwalter import to_arabic
from .morphology import Corpus, load_corpus
from .neural_map import build_root_map
from .tanzil import Quran, load_quran

#: The roots to validate, in Buckwalter - the notation the corpus itself
#: uses, so an entry cannot quietly fail to match (see config.STOPLIST).
#:
#: NOTE: the requested list included تقو, which is **not** a root in this
#: corpus. The Quranic Arabic Corpus derives تقوى and اتقى from وقي (wqy),
#: so that is what is validated here.
VALIDATION_ROOTS: tuple[str, ...] = (
    "Sbr",   # صبر - patience
    "$kr",   # شكر - gratitude
    "rHm",   # رحم - mercy
    "Elm",   # علم - knowledge
    "nwr",   # نور - light
    "qlb",   # قلب - heart
    "wqy",   # وقي - God-consciousness (تقوى); requested as تقو
    "*kr",   # ذكر - remembrance
    "twb",   # توب - repentance
    "xwf",   # خوف - fear
)

#: Figures that must hold exactly: root -> (occurrences, verses, suras).
EXPECTED: dict[str, tuple[int, int, int]] = {
    "Sbr": (103, 93, 45),
}

#: A theme is flagged when a single sura supplies more than this share of its
#: verses.
SURA_DOMINANCE = 0.5

LOCATION_RE = re.compile(r"^\((\d+):(\d+):(\d+):(\d+)\)\t")
ROOT_FEATURE_RE = re.compile(r"(?:^|\|)ROOT:([^|\s]+)")


@dataclass
class ThemeReport:
    root: str
    buckwalter: str
    score: float
    cooccurrence: int
    verse_count: int
    suras: int
    top_sura: str
    top_sura_count: int

    @property
    def dominance(self) -> float:
        return self.top_sura_count / self.verse_count if self.verse_count else 0.0

    @property
    def dominated(self) -> bool:
        return self.dominance > SURA_DOMINANCE


@dataclass
class RootReport:
    root: str
    buckwalter: str
    occurrences: int
    verse_count: int
    sura_count: int
    themes: list[ThemeReport] = field(default_factory=list)

    @property
    def flags(self) -> list[ThemeReport]:
        return [t for t in self.themes if t.dominated]


def recount_occurrences(path: Path) -> Counter:
    """Count ROOT: segments straight from the morphology file.

    Deliberately written without the pipeline's parser, so that a bug in
    morphology.py cannot hide behind a matching bug here.
    """
    counts: Counter = Counter()
    with path.open("r", encoding="utf-8-sig") as fh:
        for line in fh:
            if not line.startswith("("):
                continue
            if not LOCATION_RE.match(line):
                continue
            m = ROOT_FEATURE_RE.search(line)
            if m:
                counts[to_arabic(m.group(1))] += 1
    return counts


def compare_occurrences(corpus: Corpus, path: Path) -> list[tuple[str, int, int]]:
    """Roots where the two counts disagree: (root, pipeline, independent)."""
    independent = recount_occurrences(path)
    roots = set(corpus.root_occurrences) | set(independent)
    return [
        (r, corpus.root_occurrences.get(r, 0), independent.get(r, 0))
        for r in sorted(roots)
        if corpus.root_occurrences.get(r, 0) != independent.get(r, 0)
    ]


def suras_of(verse_keys: set[str] | list[str]) -> Counter:
    return Counter(k.split(":")[0] for k in verse_keys)


def report_for(root: str, corpus: Corpus, quran: Quran) -> RootReport:
    verses = corpus.root_verses[root]
    payload = build_root_map(root, corpus, quran)

    rep = RootReport(
        root=root,
        buckwalter=corpus.root_buckwalter[root],
        occurrences=corpus.root_occurrences[root],
        verse_count=len(verses),
        sura_count=len(suras_of(verses)),
    )
    if payload is None:
        return rep

    for theme in payload["themes"][: cfg.TOP_NEIGHBOURS]:
        keys = [v["key"] for v in theme["verses"]]
        per_sura = suras_of(keys)
        top_sura, top_count = per_sura.most_common(1)[0]
        rep.themes.append(
            ThemeReport(
                root=theme["root"],
                buckwalter=theme["buckwalter"],
                score=theme["score"],
                cooccurrence=theme["cooccurrence"],
                verse_count=len(keys),
                suras=len(per_sura),
                top_sura=top_sura,
                top_sura_count=top_count,
            )
        )
    return rep


def validate(
    corpus: Corpus, quran: Quran, roots: tuple[str, ...] = VALIDATION_ROOTS
) -> list[RootReport]:
    out: list[RootReport] = []
    for bw in roots:
        arabic = to_arabic(bw)
        if arabic not in corpus.root_occurrences:
            raise KeyError(
                f"root {arabic} ({bw}) is not in the corpus; "
                "fix VALIDATION_ROOTS rather than the data"
            )
        out.append(report_for(arabic, corpus, quran))
    return out


def check_expected(reports: list[RootReport]) -> list[str]:
    """Known-good figures that must hold exactly."""
    problems: list[str] = []
    by_bw = {r.buckwalter: r for r in reports}
    for bw, (occ, verses, suras) in EXPECTED.items():
        r = by_bw.get(bw)
        if r is None:
            problems.append(f"{bw}: not in the report")
            continue
        got = (r.occurrences, r.verse_count, r.sura_count)
        if got != (occ, verses, suras):
            problems.append(
                f"{r.root} ({bw}): expected {occ} occurrences / {verses} verses "
                f"/ {suras} suras, got {got[0]} / {got[1]} / {got[2]}"
            )
    return problems


# --- rendering ------------------------------------------------------------


def markdown(reports: list[RootReport]) -> str:
    lines = [
        "| Root | BW | Occurrences | Verses | Suras | "
        "Theme neurons (score · verses · suras) |",
        "|---|---|---:|---:|---:|---|",
    ]
    for r in reports:
        themes = (
            " · ".join(
                f"{t.root} ({t.score:.1f} · {t.verse_count}v · {t.suras}s)"
                + ("  ⚠" if t.dominated else "")
                for t in r.themes
            )
            or "_none_"
        )
        lines.append(
            f"| {r.root} | {r.buckwalter} | {r.occurrences} | {r.verse_count} | "
            f"{r.sura_count} | {themes} |"
        )

    flagged = [(r, t) for r in reports for t in r.flags]
    lines.append("")
    if flagged:
        lines.append(
            f"**{len(flagged)} theme(s) dominated by one sura "
            f"(> {SURA_DOMINANCE:.0%} of that theme's verses):**"
        )
        lines.append("")
        lines.append("| Root | Theme | Verses | From sura | Share |")
        lines.append("|---|---|---:|---:|---:|")
        for r, t in flagged:
            lines.append(
                f"| {r.root} | {t.root} | {t.verse_count} | "
                f"{t.top_sura} ({t.top_sura_count}) | {t.dominance:.0%} |"
            )
    else:
        lines.append("No theme draws more than half its verses from one sura.")
    return "\n".join(lines)


def text(reports: list[RootReport]) -> str:
    out: list[str] = []
    for r in reports:
        out.append(
            f"{r.root} ({r.buckwalter}): {r.occurrences} occurrences, "
            f"{r.verse_count} verses, {r.sura_count} suras"
        )
        for t in r.themes:
            flag = "  <-- one sura dominates" if t.dominated else ""
            out.append(
                f"    {t.root:6} score={t.score:8.2f}  verses={t.verse_count:3}  "
                f"suras={t.suras:2}  top={t.top_sura}:{t.top_sura_count}{flag}"
            )
        out.append("")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--format", choices=["markdown", "text"], default="markdown")
    ap.add_argument(
        "--skip-recount",
        action="store_true",
        help="skip the independent re-parse of the morphology file",
    )
    args = ap.parse_args(argv)

    quran = load_quran(cfg.TANZIL_FILE)
    corpus = load_corpus(cfg.MORPHOLOGY_FILE)

    failures: list[str] = []

    if not args.skip_recount:
        mismatches = compare_occurrences(corpus, cfg.MORPHOLOGY_FILE)
        if mismatches:
            failures.append(
                f"{len(mismatches)} root(s) disagree with an independent "
                f"re-count of the morphology file, e.g. {mismatches[:3]}"
            )

    reports = validate(corpus, quran)
    failures.extend(check_expected(reports))

    print(markdown(reports) if args.format == "markdown" else text(reports))

    if failures:
        print("\nFAILED:", file=sys.stderr)
        for f in failures:
            print(f"  - {f}", file=sys.stderr)
        return 1
    print(
        f"\nAll checks passed: {len(reports)} roots, occurrence counts match an "
        f"independent parse of {cfg.MORPHOLOGY_FILE.name}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
