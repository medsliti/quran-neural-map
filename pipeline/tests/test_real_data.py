"""Integrity tests against the real Tanzil + corpus files.

They skip when data/raw is empty, and are the ones that actually guarantee
the non-negotiable rule: every verse shipped to the UI exists in Tanzil and
matches it character for character.
"""

from __future__ import annotations

import pytest

from pipeline import config as cfg
from pipeline.buckwalter import to_arabic
from pipeline.build import check_stoplist, verify_verses
from pipeline.neural_map import build_root_map

SABR = to_arabic("Sbr")

#: The corpus tags 103 segments with ROOT:Sbr.
SABR_OCCURRENCES = 103
#: Tolerance in case a future corpus revision re-tags a segment or two.
SABR_TOLERANCE = 3

QURAN_VERSES = 6236


def test_quran_has_all_verses(quran):
    assert len(quran) == QURAN_VERSES
    assert "2:153" in quran
    assert "1:1" in quran


def test_sabr_occurrence_count(corpus):
    n = corpus.root_occurrences[SABR]
    assert abs(n - SABR_OCCURRENCES) <= SABR_TOLERANCE, (
        f"root {SABR} has {n} segments in the corpus, expected "
        f"~{SABR_OCCURRENCES}"
    )


def test_sabr_verses_are_consistent(corpus):
    verses = corpus.root_verses[SABR]
    assert "2:153" in verses
    assert len(verses) <= corpus.root_occurrences[SABR]
    # per-verse counts must sum back to the occurrence total
    total = sum(
        corpus.root_verse_counts[(SABR, v)] for v in verses
    )
    assert total == corpus.root_occurrences[SABR]


def test_every_corpus_verse_exists_in_tanzil(corpus, quran):
    assert verify_verses(corpus, quran) == []


def test_output_text_is_byte_for_byte_tanzil(corpus, quran):
    """Build a handful of real maps and compare every emitted verse string
    with the Tanzil source, byte for byte."""
    roots = [SABR] + [
        r
        for r, _ in corpus.root_occurrences.most_common(40)
        if r != SABR
    ][:9]

    checked = 0
    for root in roots:
        payload = build_root_map(root, corpus, quran)
        if payload is None:
            continue
        for key in payload["verseKeys"]:
            assert key in quran
        for theme in payload["themes"]:
            assert theme["root"] in corpus.root_occurrences
            assert theme["root"] not in cfg.STOPLIST_ROOTS
            for verse in theme["verses"]:
                source = quran.text(verse["key"])
                assert verse["text"] == source
                assert verse["text"].encode("utf-8") == source.encode("utf-8")
                # the verse really does contain both roots
                assert root in corpus.verse_roots[verse["key"]]
                assert theme["root"] in corpus.verse_roots[verse["key"]]
                checked += 1

    assert checked > 0, "no verses were checked"


def test_forms_are_derived_from_the_corpus(corpus, quran):
    payload = build_root_map(SABR, corpus, quran)
    assert payload is not None
    assert payload["forms"], "root should expose derived forms"
    assert sum(f["count"] for f in payload["forms"]) <= payload["occurrences"]


# Tanzil's download endpoint prepends the basmala to the first verse of every
# sura except al-Fatiha (where it *is* verse 1) and at-Tawba (which has none).
# The corpus numbers words without that prefix, so word N of such a verse is
# token N + len(basmala) in the Tanzil line. The text itself is left exactly
# as Tanzil published it; only this alignment is adjusted.
NO_BASMALA_SURAS = {1, 9}


def _word_offset(sura: int, aya: int, basmala_words: int) -> int:
    return basmala_words if aya == 1 and sura not in NO_BASMALA_SURAS else 0


def test_transliteration_reproduces_tanzil(corpus_words, quran):
    """The strongest check on buckwalter.py: rebuild every Quranic word from
    its morphological segments, transliterate it, and compare against the word
    in the Tanzil text.

    Tatweel (U+0640) is ignored - it is orthographic filler the corpus drops.

    A small residue of words legitimately differs because the two sources
    spell the same word differently; those classes are enumerated in
    ``test_mismatches_are_only_known_orthographic_variants``. This test pins
    the overall agreement, which is what would collapse if the transliteration
    table were wrong.
    """
    basmala_words = len(quran.text("1:1").split())
    bad: list[tuple[str, str, str]] = []
    total = 0

    for (sura, aya, index), segments in corpus_words.items():
        tokens = quran.text(f"{sura}:{aya}").split()
        i = index - 1 + _word_offset(sura, aya, basmala_words)
        assert i < len(tokens), f"{sura}:{aya}:{index} is past the end of the verse"
        total += 1
        built = to_arabic("".join(segments)).replace("ـ", "")
        actual = tokens[i].replace("ـ", "")
        if built != actual:
            bad.append((f"{sura}:{aya}:{index}", built, actual))

    assert total > 77_000, f"only {total} words compared"
    rate = len(bad) / total
    assert rate < 0.005, (
        f"{len(bad)} of {total} words ({rate:.2%}) do not round-trip, e.g. "
        + "; ".join(f"{loc} built={b!r} tanzil={a!r}" for loc, b, a in bad[:5])
    )


def test_mismatches_are_only_known_orthographic_variants(corpus_words, quran):
    """Every remaining difference must be one the two sources are known to
    disagree on - never an unmapped or mis-mapped symbol.

    1. Hamza on alif: the corpus writes a free-standing hamza (U+0621) plus
       alif, Tanzil writes a combining hamza above (U+0654).
    2. Small yeh: the corpus has one symbol where Tanzil distinguishes
       U+06E6 (small yeh) from U+06E7 (small high yeh) by position.
    3. Alef maksura carrying a dagger alef vs a bare dagger alef.
    4. Word boundaries: a handful of verses where the corpus treats two
       written words as one token, or vice versa. Those verses cannot be
       aligned word-by-word and are counted, not compared.
    """
    basmala_words = len(quran.text("1:1").split())

    # Verses where the two sources disagree on how many words the verse has
    # cannot be aligned word-by-word at all, so they are counted separately
    # instead of reported once per knock-on word.
    corpus_len: dict[tuple[int, int], int] = {}
    for sura, aya, index in corpus_words:
        key = (sura, aya)
        corpus_len[key] = max(corpus_len.get(key, 0), index)

    misaligned = {
        key
        for key, n in corpus_len.items()
        if n + _word_offset(key[0], key[1], basmala_words)
        != len(quran.text(f"{key[0]}:{key[1]}").split())
    }

    unexplained: list[tuple[str, str, str]] = []

    for (sura, aya, index), segments in corpus_words.items():
        if (sura, aya) in misaligned:
            continue
        tokens = quran.text(f"{sura}:{aya}").split()
        i = index - 1 + _word_offset(sura, aya, basmala_words)
        built = to_arabic("".join(segments)).replace("ـ", "")
        actual = tokens[i].replace("ـ", "")
        if built == actual:
            continue
        # fold the two known encoding differences and compare again:
        # free-standing hamza (U+0621) vs combining hamza above (U+0654),
        # small yeh (U+06E6) vs small high yeh (U+06E7), and alef maksura
        # carrying a dagger alef (U+0649 U+0670) vs a bare dagger alef.
        def fold(s: str) -> str:
            return (
                s.replace("ٔ", "ء")
                .replace("ۧ", "ۦ")
                .replace("ىٰ", "ٰ")
            )

        if fold(built) == fold(actual):
            continue
        unexplained.append((f"{sura}:{aya}:{index}", built, actual))

    # Once the two known encodings are folded and the handful of
    # word-boundary verses are set aside, nothing may be left over.
    assert not unexplained, (
        f"{len(unexplained)} unexplained mismatches, e.g. "
        + "; ".join(f"{loc} {b!r} vs {a!r}" for loc, b, a in unexplained[:6])
    )
    assert len(misaligned) <= 10, (
        f"{len(misaligned)} verses disagree on word count: "
        f"{sorted(misaligned)[:12]}"
    )


def test_extension_symbols_match_tanzil(corpus_words, quran):
    """Each corpus-specific symbol must produce exactly the character Tanzil
    uses at that position. These samples are where the mapping came from."""
    samples = {
        ":": ("2:245", 14),
        "@": ("2:5", 1),
        '"': ("2:258", 21),
        "[": ("2:10", 9),
        ";": ("52:37", 7),
        ",": ("2:17", 9),
        ".": ("2:22", 13),
        "!": ("21:88", 7),
        "-": ("11:41", 6),
        "+": ("12:11", 6),
        "%": ("41:44", 9),
        "]": ("2:41", 10),
        "^": ("1:7", 9),
        "#": ("2:31", 10),
    }
    basmala_words = len(quran.text("1:1").split())
    for symbol, (key, index) in samples.items():
        sura, aya = (int(p) for p in key.split(":"))
        segments = corpus_words[(sura, aya, index)]
        assert symbol in "".join(segments), (
            f"sample for {symbol!r} at {key}:{index} no longer contains it"
        )
        tokens = quran.text(key).split()
        i = index - 1 + _word_offset(sura, aya, basmala_words)
        built = to_arabic("".join(segments)).replace("ـ", "")
        actual = tokens[i].replace("ـ", "")
        assert built == actual, (
            f"symbol {symbol!r} at {key}:{index}: built {built!r}, "
            f"Tanzil has {actual!r}"
        )


def test_every_stoplist_entry_matches_a_root(corpus):
    """A stoplist entry that matches nothing is a typo, not a no-op: the root
    it was meant to suppress goes on appearing as a theme neuron.

    This corpus spells hamza-initial roots with a plain alif (Amr, Aty, rAy),
    which is exactly how the first version of the list went wrong.
    """
    assert check_stoplist(corpus) == []


def test_verse_shards_match_tanzil(quran, tmp_path):
    """Every verse in every shard must be the Tanzil string, byte for byte.

    Compare mode reads verse text from these shards rather than from a root's
    own file, so they are held to exactly the same rule as the rest.
    """
    import json

    from pipeline.build import write_verse_shards

    count = write_verse_shards(quran, tmp_path / "verses")
    assert count == 114

    seen = 0
    for sura in range(1, 115):
        shard = json.loads(
            (tmp_path / "verses" / f"{sura}.json").read_text(encoding="utf-8")
        )
        for aya, text in shard.items():
            key = f"{sura}:{aya}"
            source = quran.text(key)
            assert text == source, f"{key} differs from Tanzil"
            assert text.encode("utf-8") == source.encode("utf-8")
            seen += 1
    assert seen == len(quran) == 6236
