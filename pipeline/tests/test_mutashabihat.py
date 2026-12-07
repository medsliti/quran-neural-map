"""Mutashabihat detection.

The riskiest thing here is the normalisation: it decides what counts as
"the same word", and the diff positions it produces are what the UI
highlights over the *original* Uthmani text. If the two ever disagree about
how many words a verse has, the highlighting lands on the wrong word.
"""

from __future__ import annotations

from itertools import combinations

import pytest

from pipeline import config as cfg
from pipeline.mutashabihat import (
    analyse,
    compare,
    jaccard,
    keeps,
    normalise,
    words_of,
)
from pipeline.validate_mutashabihat import KNOWN_GROUPS, check_known


@pytest.fixture(scope="module")
def analysis(quran):
    return analyse(quran)


# --- normalisation --------------------------------------------------------


def test_normalise_strips_marks_but_not_letters():
    # built from codepoints, never pasted: alif + fatha + shadda -> alif
    assert normalise("اَّ") == "ا"
    # tatweel disappears
    assert normalise("بـب") == "بب"


def test_normalise_unifies_letter_shapes():
    alif = "ا"
    for variant in ("أ", "إ", "آ", "ٱ"):
        assert normalise(variant) == alif
    assert normalise("ى") == "ي"  # alif maqsura -> ya
    assert normalise("ة") == "ه"  # ta marbuta  -> ha


def test_normalise_never_changes_word_count(quran):
    """The UI highlights by word index, so the comparison form and the
    displayed form must agree on how many words a verse has."""
    bad = [
        key
        for key, text in quran.verses.items()
        if len(words_of(text)) != len(text.split())
    ]
    assert bad == [], f"{len(bad)} verses change word count, e.g. {bad[:5]}"


def test_normalisation_is_not_destructive(quran):
    """It must not collapse the text to nothing or merge words together."""
    for key in ("2:49", "7:141", "55:13"):
        words = words_of(quran.text(key))
        assert words
        assert all(w.strip() for w in words)


# --- scoring --------------------------------------------------------------


def test_jaccard_bounds():
    assert jaccard(["a", "b"], ["a", "b"]) == 1.0
    assert jaccard(["a"], ["b"]) == 0.0
    assert jaccard([], ["a"]) == 0.0


def test_compare_reports_the_differing_positions():
    a = ["w1", "w2", "w3", "w4", "w5"]
    b = ["w1", "xx", "w3", "w4", "w5"]
    p = compare("1:1", "1:2", a, b)
    assert p.substitutions == 1
    assert p.a_diff == (1,)
    assert p.b_diff == (1,)
    assert p.common_run == 3  # w3 w4 w5
    assert p.matched_ratio == pytest.approx(0.8)


def test_short_verses_need_to_be_identical():
    a = ["w1", "w2", "w3"]
    b = ["w1", "w2", "xx"]
    p = compare("1:1", "1:2", a, b)
    assert not keeps(p, len(a), len(b))
    same = compare("1:1", "1:2", a, a)
    assert keeps(same, len(a), len(a))


# --- the real corpus ------------------------------------------------------


def test_known_groups_are_detected(quran, analysis):
    """The pairs named in the brief must come out as similar.

    2:58 / 7:161 is the reason the matched-ratio branch exists: the same
    clauses in a different order, so its longest identical run is 3 words.
    """
    assert check_known(quran, analysis) == []


def test_every_pair_clears_the_thresholds(analysis):
    for p in analysis.pairs:
        assert p.jaccard >= cfg.MUTASHABIHAT_MIN_JACCARD
        assert (
            p.common_run >= cfg.MUTASHABIHAT_MIN_COMMON_RUN
            or p.matched_ratio >= cfg.MUTASHABIHAT_MIN_MATCHED_RATIO
        )


def test_diff_positions_are_in_range(analysis):
    for p in analysis.pairs:
        assert all(0 <= i < len(analysis.words[p.a]) for i in p.a_diff)
        assert all(0 <= i < len(analysis.words[p.b]) for i in p.b_diff)


def test_identical_verses_become_one_repetition_cluster(analysis):
    """Ar-Rahman's refrain is one node, not hundreds of edges."""
    reps = [c for c in analysis.clusters if c.repetition]
    assert reps
    biggest = max(reps, key=lambda c: len(c.members))
    assert len(biggest.members) == 31
    assert all(m.startswith("55:") for m in biggest.members)

    # and no pair edge is emitted between two members of one repetition
    members = set(biggest.members)
    assert not [p for p in analysis.pairs if p.a in members and p.b in members]


def test_repetition_members_really_are_identical(analysis, quran):
    for keys in analysis.repetitions.values():
        forms = {" ".join(words_of(quran.text(k))) for k in keys}
        assert len(forms) == 1


def test_clusters_cover_every_paired_verse(analysis):
    paired = {p.a for p in analysis.pairs} | {p.b for p in analysis.pairs}
    clustered = {m for c in analysis.clusters if not c.repetition for m in c.members}
    assert paired == clustered


def test_pairs_are_symmetric_and_unique(analysis):
    seen = set()
    for p in analysis.pairs:
        key = frozenset((p.a, p.b))
        assert p.a != p.b
        assert key not in seen, f"{p.a}/{p.b} emitted twice"
        seen.add(key)


def test_every_verse_key_exists(analysis, quran):
    for c in analysis.clusters:
        for key in c.members:
            assert key in quran


def test_output_files_match_the_analysis(analysis, quran, tmp_path):
    import json

    from pipeline.mutashabihat import write_output

    stats = write_output(analysis, quran, tmp_path / "m")
    index = json.loads((tmp_path / "m" / "index.json").read_text(encoding="utf-8"))
    assert index["pairs"] == len(analysis.pairs) == stats["pairs"]

    # no verse text may be written into these files
    total_matches = 0
    for entry in index["suras"]:
        shard = json.loads(
            (tmp_path / "m" / "sura" / f"{entry['sura']}.json").read_text(
                encoding="utf-8"
            )
        )
        for verse in shard["verses"]:
            assert "text" not in verse
            for m in verse.get("matches", []):
                total_matches += 1
                assert m["other"] in quran
                assert set(m) == {
                    "other", "jaccard", "run", "matchedRatio", "edits",
                    "selfDiff", "otherDiff",
                }
    # each pair appears once from each side
    assert total_matches == 2 * len(analysis.pairs)
