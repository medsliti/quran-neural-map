"""Generate pipeline/data/people.yaml from the corpus.

    python -m pipeline.make_people [--out pipeline/data/people.yaml]

The roster of people was approved by a human; this script only fills in what
the data can supply, so nothing is transcribed by hand:

* Arabic names come from the corpus lemma, transliterated through
  pipeline/buckwalter.py, or - for the few people the corpus does not tag as
  a proper noun - lifted word-for-word out of the Tanzil text at an explicit
  verse and word range.
* Occurrence and verse counts are counted from the morphology file.

Re-running it rewrites the file, so edit the ROSTER below rather than the
YAML. Tests check the generated file against the corpus either way.
"""

from __future__ import annotations

import argparse
import re
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from . import config as cfg
from .buckwalter import to_arabic
from .tanzil import load_quran

LOCATION_RE = re.compile(r"^\((\d+):(\d+):(\d+):(\d+)\)$")


@dataclass
class Alias:
    """Another way the same person is named."""

    #: A corpus lemma, when the corpus tags the alias as a proper noun.
    lemma: str | None = None
    #: Restrict a corpus lemma to these locations, "sura:aya:word".
    #: Israil is the lemma for both the person and the people, so the person
    #: is only two specific words in the whole Quran.
    locations: tuple[str, ...] = ()
    #: For aliases the corpus does not tag: where to read the wording from.
    from_verse: str | None = None
    from_words: tuple[int, int] | None = None
    verses: tuple[str, ...] = ()
    note: str = ""


@dataclass
class Person:
    id: str
    translit: str
    category: str
    lemmas: tuple[str, ...] = ()
    #: Verses given by hand, for people the corpus does not tag.
    verses: tuple[str, ...] = ()
    from_verse: str | None = None
    from_words: tuple[int, int] | None = None
    aliases: list[Alias] = field(default_factory=list)
    note: str = ""

    @property
    def source(self) -> str:
        return "corpus" if self.lemmas else "manual"


CATEGORIES = [
    {"id": "prophet", "translit": "Prophets", "shape": "circle"},
    {"id": "person", "translit": "Other named people", "shape": "square"},
    {"id": "unseen", "translit": "Angels and the unseen", "shape": "diamond"},
]

#: Approved roster. Lemmas are corpus lemmas; Arabic is never written here.
ROSTER: list[Person] = [
    # --- prophets ---------------------------------------------------------
    Person("musa", "Musa", "prophet", ("muwsaY`",)),
    Person("ibrahim", "Ibrahim", "prophet", ("<iboraAhiym",)),
    Person("nuh", "Nuh", "prophet", ("nuwH",)),
    Person("yusuf", "Yusuf", "prophet", ("yuwsuf",)),
    Person("lut", "Lut", "prophet", ("luwT",)),
    Person("adam", "Adam", "prophet", ("A^dam",)),
    Person(
        "isa",
        "Isa",
        "prophet",
        ("EiysaY",),
        aliases=[Alias(lemma="masiyH", note="title, al-Masih")],
    ),
    Person("harun", "Harun", "prophet", ("ha`ruwn",)),
    Person("sulayman", "Sulayman", "prophet", ("sulayoma`n",)),
    Person("ishaq", "Ishaq", "prophet", ("<isoHaAq",)),
    Person(
        "yaqub",
        "Yaqub",
        "prophet",
        ("yaEoquwb",),
        aliases=[
            Alias(
                lemma="<isoraA}iyl",
                locations=("3:93:10", "19:58:18"),
                note=(
                    "Israil names the person only in these two places; "
                    "elsewhere Banu Israil is the people, which is excluded"
                ),
            )
        ],
    ),
    Person("dawud", "Dawud", "prophet", ("daAwud",)),
    Person("ismail", "Ismail", "prophet", ("<isomaAEiyl",)),
    Person("shuayb", "Shuayb", "prophet", ("$uEayob",)),
    Person("salih", "Salih", "prophet", ("Sa`liH2",)),
    Person("zakariya", "Zakariya", "prophet", ("zakariy~aA",)),
    Person("hud", "Hud", "prophet", ("huwd",)),
    Person("yahya", "Yahya", "prophet", ("yaHoyaY`",)),
    Person(
        "muhammad",
        "Muhammad",
        "prophet",
        ("muHam~ad",),
        aliases=[Alias(lemma=">aHomad", note="named as Ahmad in 61:6")],
    ),
    Person("ayyub", "Ayyub", "prophet", (">ay~uwb",)),
    Person(
        "yunus",
        "Yunus",
        "prophet",
        ("yuwnus",),
        aliases=[
            Alias(
                from_verse="21:87",
                from_words=(0, 1),
                verses=("21:87",),
                note="Dhu an-Nun, read from the verse itself",
            ),
            Alias(
                from_verse="68:48",
                from_words=(5, 6),
                verses=("68:48",),
                note="the companion of the fish, read from the verse itself",
            ),
        ],
    ),
    Person("ilyas", "Ilyas", "prophet", ("<iloyaAs",)),
    Person("alyasa", "Al-Yasa", "prophet", ("{loyasaEa",)),
    Person("idris", "Idris", "prophet", ("<idoriys",)),
    Person(
        "dhu-al-kifl",
        "Dhu al-Kifl",
        "prophet",
        verses=("21:85", "38:48"),
        from_verse="21:85",
        from_words=(2, 3),
        note="the corpus does not tag this as a proper noun; added by hand",
    ),
    # --- other named people ----------------------------------------------
    Person("maryam", "Maryam", "person", ("maroyam",)),
    Person("firawn", "Firawn", "person", ("firoEawon",)),
    Person("haman", "Haman", "person", ("ha`ma`n",)),
    Person("qarun", "Qarun", "person", ("qa`ruwn",)),
    Person("jalut", "Jalut", "person", ("jaAluwt",)),
    Person(
        "imran",
        "Imran",
        "person",
        ("Eimora`n",),
        note=(
            "ambiguous: scholars differ on whether 3:33/3:35 and 66:12 refer "
            "to the father of Maryam or of Musa and Harun"
        ),
    ),
    Person("samiri", "As-Samiri", "person", ("s~aAmiriY~",)),
    Person("talut", "Talut", "person", ("TaAluwt",)),
    Person("luqman", "Luqman", "person", ("luqoma`n",)),
    Person("azar", "Azar", "person", ("A^zar",)),
    Person("zayd", "Zayd", "person", ("zayod",)),
    Person("uzayr", "Uzayr", "person", ("Euzayor",)),
    Person("tubba", "Tubba", "person", ("tub~aE",)),
    # --- angels and the unseen -------------------------------------------
    Person("jibril", "Jibril", "unseen", ("jiboriyl",)),
    Person("mikal", "Mikal", "unseen", ("miykaY`l",)),
    Person(
        "harut",
        "Harut",
        "unseen",
        ("ha`ruwt",),
        note="discussed by scholars; see 2:102",
    ),
    Person(
        "marut",
        "Marut",
        "unseen",
        ("ma`ruwt",),
        note="discussed by scholars; see 2:102",
    ),
    Person(
        "malik",
        "Malik",
        "unseen",
        ("ma`lik2",),
        note=(
            "the angel of the Fire, 43:77; a separate lemma from the ordinary "
            "noun malik, which is not a proper noun"
        ),
    ),
    Person(
        "iblis",
        "Iblis",
        "unseen",
        ("<iboliys",),
        note="of the jinn, 18:50",
    ),
]


def corpus_counts() -> tuple[dict[str, int], dict[str, set[str]], dict[str, set[str]]]:
    """lemma -> occurrences, verses, and locations, for PN segments."""
    occurrences: dict[str, int] = defaultdict(int)
    verses: dict[str, set[str]] = defaultdict(set)
    locations: dict[str, set[str]] = defaultdict(set)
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
            if feats.get("POS") != "PN":
                continue
            lemma = feats.get("LEM")
            if not lemma:
                continue
            s, a, w = int(m.group(1)), int(m.group(2)), int(m.group(3))
            occurrences[lemma] += 1
            verses[lemma].add(f"{s}:{a}")
            locations[lemma].add(f"{s}:{a}:{w}")
    return occurrences, verses, locations


def words_from(quran, verse: str, span: tuple[int, int]) -> str:
    """Lift a name out of the Tanzil text: never typed, only copied."""
    words = quran.text(verse).split()
    return " ".join(words[span[0] : span[1] + 1])


def build(out: Path) -> dict:
    quran = load_quran(cfg.TANZIL_FILE)
    occurrences, verses, locations = corpus_counts()

    missing = [
        lemma
        for person in ROSTER
        for lemma in person.lemmas
        if lemma not in occurrences
    ]
    missing += [
        a.lemma
        for person in ROSTER
        for a in person.aliases
        if a.lemma and a.lemma not in occurrences
    ]
    if missing:
        raise SystemExit(f"lemmas not found as proper nouns in the corpus: {missing}")

    header = """# People named in the Quran.
#
# GENERATED by `python -m pipeline.make_people` - edit the ROSTER in
# pipeline/make_people.py, not this file.
#
# The roster itself was reviewed by a human. Everything the data can supply is
# filled in from it: Arabic names come from the corpus lemma, or are copied
# word-for-word out of the Tanzil text at the verse and word range given, and
# all counts are counted from the corpus.
#
# Buckwalter lemmas contain characters YAML treats as syntax (> < { $ ~), so
# this file is written with yaml.safe_dump, never by string formatting.
"""

    def sort_key(k: str) -> tuple[int, ...]:
        return tuple(int(x) for x in k.split(":"))

    people_doc = []
    for person in ROSTER:
        if person.lemmas:
            name = to_arabic(person.lemmas[0].rstrip("0123456789"))
            occ = sum(occurrences[l] for l in person.lemmas)
            vs = sorted({v for l in person.lemmas for v in verses[l]}, key=sort_key)
        else:
            assert person.from_verse and person.from_words
            name = words_from(quran, person.from_verse, person.from_words)
            occ = len(person.verses)
            vs = list(person.verses)

        entry: dict = {
            "id": person.id,
            "name": name,
            "translit": person.translit,
            "category": person.category,
            "source": person.source,
        }
        if person.lemmas:
            entry["lemmas"] = list(person.lemmas)
        else:
            entry["from"] = person.from_verse
            entry["words"] = list(person.from_words or ())
        entry["occurrences"] = occ
        entry["verses"] = vs
        if person.note:
            entry["note"] = person.note

        if person.aliases:
            aliases = []
            for a in person.aliases:
                if a.lemma:
                    alias: dict = {
                        "name": to_arabic(a.lemma.rstrip("0123456789")),
                        "source": "corpus",
                        "lemma": a.lemma,
                    }
                    if a.locations:
                        alias["locations"] = sorted(a.locations)
                        alias["verses"] = sorted(
                            {loc.rsplit(":", 1)[0] for loc in a.locations}, key=sort_key
                        )
                    else:
                        alias["verses"] = sorted(verses[a.lemma], key=sort_key)
                else:
                    assert a.from_verse and a.from_words
                    alias = {
                        "name": words_from(quran, a.from_verse, a.from_words),
                        "source": "manual",
                        "from": a.from_verse,
                        "words": list(a.from_words),
                        "verses": list(a.verses),
                    }
                if a.note:
                    alias["note"] = a.note
                aliases.append(alias)
            entry["aliases"] = aliases

        people_doc.append(entry)

    document = {"version": 1, "categories": CATEGORIES, "people": people_doc}

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        header
        + yaml.safe_dump(
            document, allow_unicode=True, sort_keys=False, default_flow_style=False
        ),
        encoding="utf-8",
        newline="\n",
    )
    return {"people": len(people_doc), "path": str(out)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--out", type=Path, default=cfg.ROOT_DIR / "pipeline" / "data" / "people.yaml"
    )
    args = ap.parse_args(argv)
    stats = build(args.out)
    print(f"wrote {stats['people']} people to {stats['path']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
