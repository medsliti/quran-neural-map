"""Sura metadata from Tanzil's quran-data.xml.

Supplies, per sura: the revelation order (1-114) and whether it is Meccan or
Medinan, plus the sura's names as the file spells them.

IMPORTANT, and surfaced in the UI as well: revelation order here is
**sura-level**. It is the traditional ordering of whole suras following the
Egyptian standard edition, which Tanzil publishes. Many suras contain verses
revealed at other times, and scholars differ over individual placements, so
nothing in this project claims verse-level chronology.

This file is published by Tanzil under CC-BY (the Quran text itself is under
a different, stricter licence); it is fetched, never edited.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

from .tanzil import MissingDataError

#: The two values Tanzil uses for `type`.
MECCAN = "Meccan"
MEDINAN = "Medinan"


@dataclass(frozen=True)
class Sura:
    index: int
    #: Position in the traditional revelation sequence, 1-114.
    order: int
    #: MECCAN or MEDINAN.
    type: str
    ayas: int
    #: Arabic name, copied from the metadata file.
    name: str
    #: Transliterated and English names, also copied.
    tname: str
    ename: str

    @property
    def meccan(self) -> bool:
        return self.type == MECCAN


def load_metadata(path: Path) -> dict[int, Sura]:
    if not path.exists():
        raise MissingDataError(
            f"Sura metadata not found at {path}. "
            "Run `python -m pipeline.fetch_data`; see data/raw/README.md."
        )

    root = ET.fromstring(path.read_text(encoding="utf-8"))
    suras: dict[int, Sura] = {}
    for el in root.iter("sura"):
        index = int(el.attrib["index"])
        suras[index] = Sura(
            index=index,
            order=int(el.attrib["order"]),
            type=el.attrib["type"],
            ayas=int(el.attrib["ayas"]),
            name=el.attrib["name"],
            tname=el.attrib["tname"],
            ename=el.attrib["ename"],
        )

    if len(suras) != 114:
        raise ValueError(f"expected 114 suras in {path}, found {len(suras)}")

    orders = sorted(s.order for s in suras.values())
    if orders != list(range(1, 115)):
        raise ValueError("revelation orders are not a permutation of 1..114")

    bad = {s.type for s in suras.values()} - {MECCAN, MEDINAN}
    if bad:
        raise ValueError(f"unexpected sura type(s): {sorted(bad)}")

    return suras


def as_payload(suras: dict[int, Sura]) -> list[dict]:
    """The sura table as it is written into index.json, ordered by index."""
    return [
        {
            "index": s.index,
            "order": s.order,
            "type": s.type,
            "ayas": s.ayas,
            "name": s.name,
            "tname": s.tname,
            "ename": s.ename,
        }
        for s in sorted(suras.values(), key=lambda s: s.index)
    ]
