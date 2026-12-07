"""The validation sweep, as tests.

These run only when data/raw is populated (the fixtures skip otherwise), and
they do not touch the data rules enforced by test_real_data.py.
"""

from __future__ import annotations

import pytest

from pipeline import config as cfg
from pipeline.buckwalter import to_arabic
from pipeline.validate import (
    EXPECTED,
    SURA_DOMINANCE,
    VALIDATION_ROOTS,
    check_expected,
    compare_occurrences,
    recount_occurrences,
    report_for,
    suras_of,
    validate,
)


@pytest.fixture(scope="module")
def reports(corpus, quran):
    return validate(corpus, quran)


def test_every_validation_root_exists(corpus):
    """A root in the watch-list that the corpus does not have is a typo in
    the list, not a reason to skip it quietly.

    (The requested list named تقو, which this corpus does not carry: it
    derives تقوى from وقي. VALIDATION_ROOTS records wqy for that reason.)
    """
    missing = [
        bw for bw in VALIDATION_ROOTS if to_arabic(bw) not in corpus.root_occurrences
    ]
    assert missing == []


def test_occurrences_match_an_independent_parse(corpus):
    """The pipeline's parse of the morphology file must agree, segment for
    segment, with a separate parser reading the same file."""
    assert compare_occurrences(corpus, cfg.MORPHOLOGY_FILE) == []


def test_independent_recount_is_not_vacuous(corpus):
    """Guard the guard: the independent counter must actually find roots."""
    counts = recount_occurrences(cfg.MORPHOLOGY_FILE)
    assert len(counts) == len(corpus.root_occurrences)
    assert sum(counts.values()) == sum(corpus.root_occurrences.values())
    # 49,968 of the corpus's 128,219 segments carry a ROOT feature; the rest
    # are prefixes and particles that have none.
    assert sum(counts.values()) == 49_968
    assert len(counts) == 1_642


def test_known_figures_hold(reports):
    """صبر: 103 occurrences, 93 verses, 45 suras."""
    assert check_expected(reports) == []
    sabr = next(r for r in reports if r.buckwalter == "Sbr")
    assert (sabr.occurrences, sabr.verse_count, sabr.sura_count) == EXPECTED["Sbr"]


def test_every_root_has_a_full_set_of_themes(reports):
    for r in reports:
        assert r.themes, f"{r.root} produced no theme neurons"
        assert len(r.themes) <= cfg.TOP_NEIGHBOURS
        assert all(t.verse_count > 0 for t in r.themes)
        assert all(t.score > 0 for t in r.themes)


def test_theme_scores_are_ordered(reports):
    for r in reports:
        scores = [t.score for t in r.themes]
        assert scores == sorted(scores, reverse=True), r.root


def test_sura_counts_are_consistent(reports, corpus):
    for r in reports:
        verses = corpus.root_verses[to_arabic(r.buckwalter)]
        assert r.verse_count == len(verses)
        assert r.sura_count == len(suras_of(verses))
        assert 1 <= r.sura_count <= min(114, r.verse_count)


def test_no_theme_is_dominated_by_a_single_sura(reports):
    """With MAX_VERSES_PER_SURA_IN_SCORE in force, no theme on the watch-list
    should draw more than half its verses from one sura.

    If this fails the report is still correct - it means a genuinely
    sura-heavy association got through, and the flag is the point.
    """
    flagged = [
        f"{r.root}/{t.root}: {t.top_sura_count}/{t.verse_count} from sura {t.top_sura}"
        for r in reports
        for t in r.flags
    ]
    assert flagged == [], (
        f"{len(flagged)} theme(s) over {SURA_DOMINANCE:.0%} from one sura: {flagged}"
    )


def test_dominance_flag_actually_fires(corpus, quran, monkeypatch):
    """Guard the flag: with the per-sura cap disabled, صبر/طوع is drawn
    largely from the Cave narrative and must be flagged."""
    monkeypatch.setattr(cfg, "MAX_VERSES_PER_SURA_IN_SCORE", 0)
    rep = report_for(to_arabic("Sbr"), corpus, quran)
    dominated = {t.root for t in rep.flags}
    assert dominated, "expected at least one sura-dominated theme without the cap"
    assert to_arabic("TwE") in dominated
