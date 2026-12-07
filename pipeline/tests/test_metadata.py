"""Sura metadata: revelation order and Meccan/Medinan type.

These guard the claim the UI makes. If the upstream file changes shape, or a
sura's order or type moves, these fail rather than the timeline silently
showing something wrong.
"""

from __future__ import annotations

import pytest

from pipeline import config as cfg
from pipeline.metadata import MECCAN, MEDINAN, as_payload, load_metadata

#: The standard split of the 114 suras.
MECCAN_COUNT = 86
MEDINAN_COUNT = 28


@pytest.fixture(scope="module")
def suras():
    if not cfg.METADATA_FILE.exists():
        pytest.skip(
            f"raw data not present - put {cfg.METADATA_FILE.name} in data/raw "
            "(see data/raw/README.md) and re-run"
        )
    return load_metadata(cfg.METADATA_FILE)


def test_all_114_suras(suras):
    assert len(suras) == 114
    assert sorted(suras) == list(range(1, 115))


def test_revelation_order_is_a_permutation(suras):
    """Every position 1..114 used exactly once - no gaps, no duplicates."""
    assert sorted(s.order for s in suras.values()) == list(range(1, 115))


def test_types_are_only_meccan_or_medinan(suras):
    assert {s.type for s in suras.values()} == {MECCAN, MEDINAN}
    assert sum(1 for s in suras.values() if s.meccan) == MECCAN_COUNT
    assert sum(1 for s in suras.values() if s.type == MEDINAN) == MEDINAN_COUNT


def test_known_anchors(suras):
    """Points the tradition is unambiguous about, so a mangled file shows up.

    Al-Alaq is first revealed; Al-Faatiha is sura 1 but fifth revealed, which
    is exactly the distinction the timeline exists to show.
    """
    assert suras[96].order == 1
    assert suras[96].tname == "Al-Alaq"
    assert suras[96].meccan
    assert suras[1].index == 1 and suras[1].order == 5
    assert suras[2].type == MEDINAN  # Al-Baqara
    assert suras[9].type == MEDINAN  # At-Tawba, 113th revealed
    assert suras[9].order == 113


def test_aya_counts_match_the_quran_text(suras, quran):
    """The metadata's per-sura verse counts must agree with the Tanzil text,
    or a timeline built from one and verses from the other would drift."""
    from collections import Counter

    counted = Counter(int(k.split(":")[0]) for k in quran.verses)
    mismatched = [
        (i, s.ayas, counted[i]) for i, s in suras.items() if counted[i] != s.ayas
    ]
    assert mismatched == [], f"sura aya counts disagree: {mismatched[:5]}"
    assert sum(s.ayas for s in suras.values()) == 6236


def test_payload_shape(suras):
    payload = as_payload(suras)
    assert len(payload) == 114
    assert [p["index"] for p in payload] == list(range(1, 115))
    for p in payload:
        assert set(p) == {"index", "order", "type", "ayas", "name", "tname", "ename"}
        assert p["name"], "Arabic sura name must come from the metadata file"
        assert 1 <= p["order"] <= 114
