from __future__ import annotations

import pytest

from pipeline.buckwalter import (
    BUCKWALTER_TO_ARABIC,
    BuckwalterError,
    to_arabic,
    to_buckwalter,
)

SABR = "صبر"  # S-B-R
QWL = "قول"   # Q-W-L


def test_known_roots():
    assert to_arabic("Sbr") == SABR
    assert to_arabic("qwl") == QWL
    assert to_arabic(">mn") == "أمن"   # hamza-above alif
    assert to_arabic("$kr") == "شكر"


def test_roundtrip_every_symbol():
    for bw, ar in BUCKWALTER_TO_ARABIC.items():
        assert to_arabic(bw) == ar
        assert to_buckwalter(ar) == bw


def test_mapping_is_injective():
    assert len(set(BUCKWALTER_TO_ARABIC.values())) == len(BUCKWALTER_TO_ARABIC)


def test_unknown_character_is_loud():
    with pytest.raises(BuckwalterError):
        to_arabic("Sb=r")
