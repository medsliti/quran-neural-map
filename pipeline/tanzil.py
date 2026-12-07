"""Reader for the Tanzil Quran text file (``sura|aya|text``).

Verse text is only ever *copied* out of this file - never generated,
normalised or re-spelled.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


class MissingDataError(FileNotFoundError):
    """A required raw data file is not present."""


@dataclass(frozen=True)
class Quran:
    """Verse key ("2:153") -> verse text, exactly as stored by Tanzil."""

    verses: dict[str, str]

    def __contains__(self, key: str) -> bool:
        return key in self.verses

    def __len__(self) -> int:
        return len(self.verses)

    def text(self, key: str) -> str:
        try:
            return self.verses[key]
        except KeyError as exc:
            raise KeyError(
                f"verse {key!r} is not in the Tanzil text; refusing to invent it"
            ) from exc


def load_quran(path: Path) -> Quran:
    if not path.exists():
        raise MissingDataError(
            f"Tanzil text not found at {path}. "
            "See data/raw/README.md for where to get it."
        )

    verses: dict[str, str] = {}
    with path.open("r", encoding="utf-8-sig") as fh:
        for lineno, raw in enumerate(fh, start=1):
            line = raw.rstrip("\n").rstrip("\r")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            parts = line.split("|")
            if len(parts) != 3:
                # Tanzil appends a free-text licence block after the verses;
                # anything that is not sura|aya|text is not verse data.
                continue
            sura, aya, text = parts
            if not (sura.isdigit() and aya.isdigit()):
                continue
            key = f"{int(sura)}:{int(aya)}"
            if key in verses:
                raise ValueError(f"duplicate verse {key} at line {lineno}")
            verses[key] = text

    if not verses:
        raise ValueError(f"no verses parsed from {path}")
    return Quran(verses=verses)
