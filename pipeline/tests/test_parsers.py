"""Parser tests on synthetic fixtures.

The fixture "verse text" is deliberately ASCII placeholder text, not Arabic:
these tests exercise the parsers' mechanics, and no Quranic text is authored
anywhere in this repository.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from pipeline.buckwalter import to_arabic

from pipeline.morphology import load_corpus
from pipeline.tanzil import MissingDataError, load_quran


def write(tmp_path, name, text):
    p = tmp_path / name
    p.write_text(text, encoding="utf-8")
    return p


def test_tanzil_parsing(tmp_path):
    p = write(
        tmp_path,
        "q.txt",
        "# comment\n1|1|TEXT-1-1\n2|153|TEXT-2-153\n\n"
        "--------\nTanzil licence blurb, not a verse\n",
    )
    q = load_quran(p)
    assert len(q) == 2
    assert q.text("2:153") == "TEXT-2-153"
    assert "1:1" in q


def test_tanzil_missing_verse_raises(tmp_path):
    q = load_quran(write(tmp_path, "q.txt", "1|1|TEXT-1-1\n"))
    with pytest.raises(KeyError):
        q.text("9:9")


def test_tanzil_missing_file():
    with pytest.raises(MissingDataError):
        load_quran(Path("nope/quran-uthmani.txt"))


MORPH = """# header comment
LOCATION\tFORM\tTAG\tFEATURES
(2:153:1:1)\tyaA\tV\tSTEM|POS:V|LEM:lmA|ROOT:Sbr
(2:153:1:2)\tyab\tN\tSTEM|POS:N|LEM:lmb|ROOT:Sbr
(2:153:2:1)\tzz\tN\tSTEM|POS:N|LEM:lmt|ROOT:Slw
(2:153:3:1)\tww\tP\tPREFIX|bi+
(3:200:1:1)\tqq\tV\tSTEM|POS:V|LEM:lmA|ROOT:Sbr
"""


def test_morphology_parsing(tmp_path):
    c = load_corpus(write(tmp_path, "m.txt", MORPH))
    sabr = "صبر"
    salw = "صلو"

    assert c.root_occurrences[sabr] == 3
    assert c.root_verses[sabr] == {"2:153", "3:200"}
    assert c.verse_roots["2:153"] == {sabr, salw}
    assert c.root_verse_counts[(sabr, "2:153")] == 2
    assert c.root_buckwalter[sabr] == "Sbr"
    # segments without a ROOT feature are ignored
    assert sum(c.root_occurrences.values()) == 4
    # forms and lemmas are collected per root
    assert sum(c.root_forms[sabr].values()) == 3
    assert c.root_lemmas[sabr][to_arabic("lmA")] == 2
