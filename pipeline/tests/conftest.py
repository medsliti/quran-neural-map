from __future__ import annotations

import re
from collections import defaultdict

import pytest

from pipeline import config as cfg
from pipeline.morphology import load_corpus
from pipeline.tanzil import load_quran

_RAW_HINT = (
    "raw data not present - put {} in data/raw (see data/raw/README.md) "
    "and re-run"
)

LOCATION_RE = re.compile(r"^\((\d+):(\d+):(\d+):(\d+)\)$")


@pytest.fixture(scope="session")
def quran():
    if not cfg.TANZIL_FILE.exists():
        pytest.skip(_RAW_HINT.format(cfg.TANZIL_FILE.name))
    return load_quran(cfg.TANZIL_FILE)


@pytest.fixture(scope="session")
def corpus():
    if not cfg.MORPHOLOGY_FILE.exists():
        pytest.skip(_RAW_HINT.format(cfg.MORPHOLOGY_FILE.name))
    return load_corpus(cfg.MORPHOLOGY_FILE)


@pytest.fixture(scope="session")
def corpus_words():
    """(sura, aya, word) -> that word's Buckwalter segments, in order."""
    if not cfg.MORPHOLOGY_FILE.exists():
        pytest.skip(_RAW_HINT.format(cfg.MORPHOLOGY_FILE.name))

    words: dict[tuple[int, int, int], list[str]] = defaultdict(list)
    with cfg.MORPHOLOGY_FILE.open(encoding="utf-8-sig") as fh:
        for line in fh:
            if not line.startswith("("):
                continue
            cols = line.rstrip("\n").split("\t")
            if len(cols) < 4:
                continue
            m = LOCATION_RE.match(cols[0])
            if not m:
                continue
            sura, aya, word, _segment = (int(g) for g in m.groups())
            words[(sura, aya, word)].append(cols[1])
    return dict(words)
