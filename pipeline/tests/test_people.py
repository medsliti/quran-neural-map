"""people.yaml and story_passages.yaml.

These guard a roster a human approved. If the corpus changes under it, or a
hand-written entry drifts from the text it claims to quote, these fail
rather than the map quietly showing something wrong.
"""

from __future__ import annotations

import re
from collections import Counter

import pytest

from pipeline import config as cfg
from pipeline.buckwalter import to_arabic
from pipeline.metadata import load_metadata
from pipeline.prophets import (
    DRAFT,
    REVIEWED,
    load_passages,
    load_people,
    validate_passages,
    verse_key,
)

LOCATION_RE = re.compile(r"^\((\d+):(\d+):(\d+):(\d+)\)$")


@pytest.fixture(scope="module")
def roster():
    if not cfg.PEOPLE_FILE.exists():
        pytest.skip("people.yaml not generated yet")
    return load_people()


@pytest.fixture(scope="module")
def passages():
    if not cfg.STORY_PASSAGES_FILE.exists():
        pytest.skip("story_passages.yaml not generated yet")
    return load_passages()


@pytest.fixture(scope="module")
def pn_lemmas():
    """lemma -> the locations where the corpus tags it as a proper noun."""
    out: dict[str, set[str]] = {}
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
            feats = dict(
                (k, v)
                for k, _, v in (i.partition(":") for i in cols[3].split("|"))
                if v
            )
            if feats.get("POS") != "PN" or not feats.get("LEM"):
                continue
            s, a, w = int(m.group(1)), int(m.group(2)), int(m.group(3))
            out.setdefault(feats["LEM"], set()).add(f"{s}:{a}:{w}")
    return out


# --- the roster -----------------------------------------------------------


def test_ids_and_categories_are_sound(roster):
    ids = [p.id for p in roster.people]
    assert len(ids) == len(set(ids)), "duplicate person id"
    known = {c.id for c in roster.categories}
    assert known == {"prophet", "person", "unseen"}
    assert all(p.category in known for p in roster.people)
    # three categories, three distinct shapes: colour is not the only cue
    shapes = [c.shape for c in roster.categories]
    assert len(set(shapes)) == 3


def test_every_corpus_person_is_a_proper_noun(roster, pn_lemmas):
    """A lemma that is not PN-tagged means the roster and corpus disagree."""
    missing = [
        (p.id, lemma)
        for p in roster.people
        for lemma in p.lemmas
        if lemma not in pn_lemmas
    ]
    assert missing == [], f"not proper nouns in the corpus: {missing}"


def test_alias_lemmas_are_proper_nouns_too(roster, pn_lemmas):
    missing = [
        (p.id, a.lemma)
        for p in roster.people
        for a in p.aliases
        if a.lemma and a.lemma not in pn_lemmas
    ]
    assert missing == []


def test_names_match_their_lemma(roster):
    """The Arabic name must be the transliteration of the corpus lemma, so a
    hand edit to the YAML cannot drift from the data."""
    for p in roster.people:
        if not p.lemmas:
            continue
        assert p.name == to_arabic(p.lemmas[0].rstrip("0123456789")), p.id


def test_manual_entries_declare_themselves(roster, quran):
    """Anything the corpus does not supply must say so and name its verses."""
    for p in roster.people:
        if p.lemmas:
            assert p.source == "corpus"
            continue
        assert p.source == "manual", p.id
        assert p.verses, f"{p.id}: a manual entry must list its verses"
        for key in p.verses:
            assert key in quran, f"{p.id}: {key} is not a verse"


def test_manual_names_are_copied_from_the_text(roster, quran):
    """A manual name must be the words of the verse it points at - not
    something typed. Re-read them from Tanzil and compare."""
    import yaml

    raw = yaml.safe_load(cfg.PEOPLE_FILE.read_text(encoding="utf-8"))
    for entry in raw["people"]:
        for src in [entry, *entry.get("aliases", [])]:
            if src.get("source") != "manual":
                continue
            verse, span = src["from"], src["words"]
            words = quran.text(verse).split()
            assert src["name"] == " ".join(words[span[0] : span[1] + 1]), (
                f"{entry['id']}: name does not match {verse} words {span}"
            )


def test_verses_are_real_and_sorted(roster, quran):
    for p in roster.people:
        assert p.verses, p.id
        for key in p.verses:
            assert key in quran, f"{p.id}: {key}"
        assert list(p.verses) == sorted(p.verses, key=verse_key), p.id


def test_israil_alias_is_restricted_to_two_words(roster):
    """Israil names the people almost everywhere; the person only twice.
    3:93 carries both, so the restriction has to be word-level."""
    yaqub = roster.by_id("yaqub")
    alias = next(a for a in yaqub.aliases if a.lemma == "<isoraA}iyl")
    assert set(alias.locations) == {"3:93:10", "19:58:18"}
    assert set(alias.verses) == {"3:93", "19:58"}


def test_israil_locations_exist_and_are_proper_nouns(roster, pn_lemmas):
    alias = next(
        a for a in roster.by_id("yaqub").aliases if a.lemma == "<isoraA}iyl"
    )
    for loc in alias.locations:
        assert loc in pn_lemmas["<isoraA}iyl"], loc


def test_malik_is_only_the_angel(pn_lemmas):
    """Requested check: the PN lemma must occur exactly once, at 43:77, and
    the ordinary noun must not leak in under the same lemma."""
    locations = pn_lemmas["ma`lik2"]
    assert len(locations) == 1
    assert next(iter(locations)).startswith("43:77:")
    # the common noun is a different lemma, and is not tagged PN at all
    assert "ma`lik" not in pn_lemmas


def test_shaytan_is_excluded(roster):
    """Approved decision: a category, not an individual."""
    assert all("$ayoTa`n" not in p.lemmas for p in roster.people)


def test_imran_carries_its_ambiguity_note(roster):
    note = roster.by_id("imran").note
    assert "ambiguous" in note.lower()


def test_dhu_al_kifl_is_manual_with_the_two_verses(roster):
    p = roster.by_id("dhu-al-kifl")
    assert p.source == "manual"
    assert set(p.verses) == {"21:85", "38:48"}


def test_aliases_merge_the_people_asked_for(roster):
    def alias_names(pid: str) -> set[str]:
        return {a.name for a in roster.by_id(pid).aliases}

    assert alias_names("muhammad")  # Ahmad
    assert alias_names("isa")  # al-Masih
    assert len(roster.by_id("yunus").aliases) == 2  # Dhu an-Nun, sahib al-hut
    assert alias_names("yaqub")  # Israil


# --- story passages -------------------------------------------------------


def test_every_passage_is_valid(passages, roster):
    suras = load_metadata(cfg.METADATA_FILE)
    lengths = {s.index: s.ayas for s in suras.values()}
    assert validate_passages(passages, roster, lengths) == []


def test_passages_have_a_known_status(passages):
    assert {p.status for p in passages.passages} <= {DRAFT, REVIEWED}


def test_no_reviewed_range_is_empty(passages, quran):
    for p in passages.reviewed:
        assert p.length >= 1, f"{p.person} {p.sura}:{p.start}-{p.end} is empty"
        for key in p.verses:
            assert key in quran


def test_drafts_are_not_used_as_production_data(passages):
    """The default view must contain reviewed ranges only."""
    for person in {p.person for p in passages.passages}:
        for p in passages.for_person(person):
            assert p.status == REVIEWED


def test_every_passage_person_is_in_the_roster(passages, roster):
    known = {p.id for p in roster.people}
    unknown = {p.person for p in passages.passages} - known
    assert unknown == set()


def test_draft_covers_the_name_mentions(passages, roster):
    """A draft that does not contain the mention it was built from would be
    a generator bug."""
    by_person: dict[str, list] = {}
    for p in passages.passages:
        by_person.setdefault(p.person, []).append(p)

    for person in roster.people:
        covered = {
            f"{p.sura}:{a}"
            for p in by_person.get(person.id, [])
            for a in range(p.start, p.end + 1)
        }
        missed = [v for v in person.all_verses if v not in covered]
        assert missed == [], f"{person.id}: mentions outside every range: {missed[:5]}"


def test_passage_counts_are_reported(passages):
    counts = Counter(p.status for p in passages.passages)
    assert counts[DRAFT] > 0, "the draft should not be empty before review"


# --- characteristic roots and the built output ----------------------------


def test_scope_always_includes_the_name_mentions(roster, passages):
    """Without this floor the production map would be empty until every
    range has been reviewed."""
    from pipeline.prophets import scope_for

    for person in roster.people:
        scope = scope_for(person, passages, include_drafts=False)
        assert set(person.all_verses) <= scope, person.id


def test_drafts_widen_the_scope(roster, passages):
    from pipeline.prophets import scope_for

    widened = 0
    for person in roster.people:
        reviewed = scope_for(person, passages, include_drafts=False)
        draft = scope_for(person, passages, include_drafts=True)
        assert reviewed <= draft, person.id
        if len(draft) > len(reviewed):
            widened += 1
    assert widened > 0, "drafts should widen at least one person's scope"


def test_characteristic_roots_exclude_the_stoplist(roster, passages, corpus, quran):
    from pipeline.prophets import characteristic_roots, scope_for

    person = roster.by_id("musa")
    roots = characteristic_roots(
        scope_for(person, passages, include_drafts=True),
        corpus.verse_roots,
        corpus.root_verses,
        len(quran.verses),
        cfg.STOPLIST_ROOTS,
        top=12,
    )
    assert roots
    for r in roots:
        assert r.root not in cfg.STOPLIST_ROOTS
        assert r.pmi > 0
        assert r.count >= 2
        assert r.verses


def test_characteristic_root_verses_really_contain_it(roster, passages, corpus, quran):
    from pipeline.prophets import characteristic_roots, scope_for

    person = roster.by_id("yusuf")
    scope = scope_for(person, passages, include_drafts=True)
    for r in characteristic_roots(
        scope,
        corpus.verse_roots,
        corpus.root_verses,
        len(quran.verses),
        cfg.STOPLIST_ROOTS,
        top=6,
    ):
        for key in r.verses:
            assert key in scope
            assert r.root in corpus.verse_roots[key]


def test_built_output_matches_the_roster(roster, tmp_path):
    import json

    from pipeline.build_people import build

    if not cfg.METADATA_FILE.exists():
        pytest.skip("raw data not present")
    stats = build(tmp_path / "people")
    assert stats["people"] == len(roster.people)

    index = json.loads((tmp_path / "people" / "index.json").read_text(encoding="utf-8"))
    assert len(index["people"]) == len(roster.people)
    assert {c["shape"] for c in index["categories"]} == {"circle", "square", "diamond"}

    for entry in index["people"]:
        payload = json.loads(
            (tmp_path / "people" / f"{entry['id']}.json").read_text(encoding="utf-8")
        )
        assert payload["name"] == entry["name"]
        # no verse text may be written into the people files
        assert "text" not in json.dumps(payload)
        for scope in ("reviewed", "draft"):
            assert payload["scopes"][scope]["verseCount"] >= 1


def test_by_root_only_lists_known_people(roster, tmp_path):
    import json

    from pipeline.build_people import build

    if not cfg.METADATA_FILE.exists():
        pytest.skip("raw data not present")
    build(tmp_path / "people")
    by_root = json.loads(
        (tmp_path / "people" / "by-root.json").read_text(encoding="utf-8")
    )
    known = {p.id for p in roster.people}
    for scope in ("reviewed", "draft"):
        for root, entries in by_root[scope].items():
            assert root not in cfg.STOPLIST_ROOTS
            for e in entries:
                assert e["person"] in known
                assert e["count"] >= 2
