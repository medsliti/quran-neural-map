"""Scoring tests on a synthetic corpus (no Quranic text involved)."""

from __future__ import annotations

import math

import pytest

from pipeline import config as cfg
from pipeline.buckwalter import to_arabic
from pipeline.morphology import load_corpus
from pipeline.neural_map import build_root_map, capped_cooccurrence, pmi
from pipeline.tanzil import load_quran

SABR = to_arabic("Sbr")
SALW = to_arabic("Slw")
SHKR = to_arabic("$kr")
QWL = to_arabic("qwl")   # stoplisted
ONCE = to_arabic("frd")  # co-occurs only once


def _fixture(tmp_path):
    """4 verses:
    2:153 Sbr Slw $kr qwl
    2:155 Sbr Slw qwl
    3:200 Sbr Slw $kr frd
    4:1   qwl frd
    """
    morph = ["LOCATION\tFORM\tTAG\tFEATURES"]

    def seg(v, w, root):
        morph.append(f"({v}:{w}:1)\tff\tN\tSTEM|POS:N|LEM:lm|ROOT:{root}")

    for w, r in enumerate(["Sbr", "Slw", "$kr", "qwl"], 1):
        seg("2:153", w, r)
    for w, r in enumerate(["Sbr", "Slw", "qwl"], 1):
        seg("2:155", w, r)
    for w, r in enumerate(["Sbr", "Slw", "$kr", "frd"], 1):
        seg("3:200", w, r)
    for w, r in enumerate(["qwl", "frd"], 1):
        seg("4:1", w, r)

    m = tmp_path / "m.txt"
    m.write_text("\n".join(morph) + "\n", encoding="utf-8")
    q = tmp_path / "q.txt"
    q.write_text(
        "".join(
            f"{k.replace(':', '|')}|TEXT-{k}\n"
            for k in ["2:153", "2:155", "3:200", "4:1"]
        ),
        encoding="utf-8",
    )
    return load_corpus(m), load_quran(q)


def test_pmi_matches_definition():
    assert pmi(3, 3, 3, 4) == pytest.approx(math.log((3 * 4) / 9))
    assert pmi(0, 3, 3, 4) == float("-inf")
    # independent events -> 0
    assert pmi(1, 2, 2, 4) == pytest.approx(0.0)


def test_map_structure_and_ranking(tmp_path):
    corpus, quran = _fixture(tmp_path)
    m = build_root_map(SABR, corpus, quran)

    assert m["root"] == SABR
    assert m["buckwalter"] == "Sbr"
    assert m["occurrences"] == 3
    assert m["verseCount"] == 3
    assert m["verseKeys"] == ["2:153", "2:155", "3:200"]

    themes = [t["root"] for t in m["themes"]]
    assert QWL not in themes, "stoplisted root must be excluded"
    assert ONCE not in themes, "co-occurrence of 1 is below MIN_COOCCURRENCE"
    # Slw shares all 3 verses with Sbr and occurs nowhere else -> top neuron
    assert themes[0] == SALW
    assert SHKR in themes

    top = m["themes"][0]
    assert top["cooccurrence"] == 3
    assert top["score"] == pytest.approx(3 * pmi(3, 3, 3, 4), abs=1e-4)
    # all three shared verses, least-diluted first: 2:155 carries only three
    # roots, 2:153 and 3:200 carry four, so 2:155 ranks ahead of them.
    assert [v["key"] for v in top["verses"]] == ["2:155", "2:153", "3:200"]
    assert top["verses"][0]["text"] == "TEXT-2:155"
    assert all(v["text"].startswith("TEXT-") for v in top["verses"])


def test_rare_root_has_no_map(tmp_path):
    corpus, quran = _fixture(tmp_path)
    assert build_root_map(ONCE, corpus, quran) is None


def test_limits_are_respected(tmp_path):
    corpus, quran = _fixture(tmp_path)
    m = build_root_map(SABR, corpus, quran)
    assert len(m["themes"]) <= cfg.TOP_NEIGHBOURS
    for t in m["themes"]:
        # every shared verse is carried; the map, not the data, caps what is
        # drawn at VERSES_PER_NEIGHBOUR
        assert len(t["verses"]) == t["sharedVerseCount"]
        assert t["cooccurrence"] >= cfg.MIN_COOCCURRENCE
        assert t["cooccurrence"] <= t["sharedVerseCount"]


def test_capped_cooccurrence_counts_at_most_n_per_sura():
    shared = ["12:4", "12:5", "12:6", "12:7", "3:200", "7:1"]
    assert capped_cooccurrence(shared, 2) == 2 + 1 + 1
    assert capped_cooccurrence(shared, 1) == 3
    assert capped_cooccurrence(shared, 0) == 6  # cap disabled
    assert capped_cooccurrence([], 2) == 0


def _repeated_sura_fixture(tmp_path):
    """Two rivals for one root:

    * ``Slw`` shares 5 verses, but all of them inside sura 12.
    * ``$kr`` shares 3 verses, spread over three different suras.

    Uncapped, Slw wins on raw count. With the per-sura cap it must not.
    """
    morph = ["LOCATION\tFORM\tTAG\tFEATURES"]

    def seg(v, w, root):
        morph.append(f"({v}:{w}:1)\tff\tN\tSTEM|POS:N|LEM:lm|ROOT:{root}")

    shared_slw = ["12:4", "12:5", "12:6", "12:7", "12:8"]
    shared_shkr = ["3:10", "7:20", "9:30"]
    others = ["20:1", "21:2", "22:3", "23:4", "24:5", "25:6"]

    for v in shared_slw:
        seg(v, 1, "Sbr")
        seg(v, 2, "Slw")
    for v in shared_shkr:
        seg(v, 1, "Sbr")
        seg(v, 2, "$kr")
    for v in others:  # filler verses so the corpus is not degenerate
        seg(v, 1, "frd")

    m = tmp_path / "m.txt"
    m.write_text("\n".join(morph) + "\n", encoding="utf-8")
    q = tmp_path / "q.txt"
    q.write_text(
        "".join(
            f"{k.replace(':', '|')}|TEXT-{k}\n"
            for k in shared_slw + shared_shkr + others
        ),
        encoding="utf-8",
    )
    return load_corpus(m), load_quran(q)


def test_per_sura_cap_stops_one_sura_dominating(tmp_path, monkeypatch):
    corpus, quran = _repeated_sura_fixture(tmp_path)

    monkeypatch.setattr(cfg, "MAX_VERSES_PER_SURA_IN_SCORE", 0)
    uncapped = build_root_map(SABR, corpus, quran)
    by_root = {t["root"]: t for t in uncapped["themes"]}
    assert by_root[SALW]["cooccurrence"] == 5
    assert uncapped["themes"][0]["root"] == SALW, "uncapped, the repeated sura wins"

    monkeypatch.setattr(cfg, "MAX_VERSES_PER_SURA_IN_SCORE", 2)
    capped = build_root_map(SABR, corpus, quran)
    by_root = {t["root"]: t for t in capped["themes"]}
    assert by_root[SALW]["cooccurrence"] == 2, "5 verses in one sura count as 2"
    assert by_root[SHKR]["cooccurrence"] == 3, "3 suras count in full"
    assert capped["themes"][0]["root"] == SHKR, "the spread-out root now wins"


def test_all_shared_verses_are_listed_even_when_capped(tmp_path, monkeypatch):
    corpus, quran = _repeated_sura_fixture(tmp_path)
    monkeypatch.setattr(cfg, "MAX_VERSES_PER_SURA_IN_SCORE", 2)
    m = build_root_map(SABR, corpus, quran)
    slw = next(t for t in m["themes"] if t["root"] == SALW)

    assert slw["cooccurrence"] == 2, "scoring is capped"
    assert slw["sharedVerseCount"] == 5
    assert len(slw["verses"]) == 5, "the panel still gets every shared verse"
    assert {v["key"] for v in slw["verses"]} == {
        "12:4",
        "12:5",
        "12:6",
        "12:7",
        "12:8",
    }
