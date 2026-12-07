"""Buckwalter transliteration -> Arabic script.

The Quranic Arabic Corpus stores roots, lemmas and surface forms in
Buckwalter transliteration.  Only the mapping below is used to produce Arabic
letters; no Arabic string in this project is ever authored by hand.
"""

from __future__ import annotations

# Standard Buckwalter + the extensions used by the Quranic Arabic Corpus
# ({ = alif wasla, ` = dagger alif, : = ?, _ = tatweel).
BUCKWALTER_TO_ARABIC: dict[str, str] = {
    "'": "ء",  # hamza
    "|": "آ",  # alif madda
    ">": "أ",  # alif hamza above
    "&": "ؤ",  # waw hamza above
    "<": "إ",  # alif hamza below
    "}": "ئ",  # ya hamza above
    "A": "ا",  # alif
    "b": "ب",
    "p": "ة",  # ta marbuta
    "t": "ت",
    "v": "ث",  # tha
    "j": "ج",
    "H": "ح",
    "x": "خ",
    "d": "د",
    "*": "ذ",  # dhal
    "r": "ر",
    "z": "ز",
    "s": "س",
    "$": "ش",  # shin
    "S": "ص",
    "D": "ض",
    "T": "ط",
    "Z": "ظ",
    "E": "ع",  # ain
    "g": "غ",  # ghain
    "_": "ـ",  # tatweel
    "f": "ف",
    "q": "ق",
    "k": "ك",
    "l": "ل",
    "m": "م",
    "n": "ن",
    "h": "ه",
    "w": "و",
    "Y": "ى",  # alif maqsura
    "y": "ي",
    "F": "ً",  # fathatan
    "N": "ٌ",  # dammatan
    "K": "ٍ",  # kasratan
    "a": "َ",  # fatha
    "u": "ُ",  # damma
    "i": "ِ",  # kasra
    "~": "ّ",  # shadda
    "o": "ْ",  # sukun
    "^": "ٓ",  # maddah above
    "#": "ٔ",  # hamza above
    "`": "ٰ",  # dagger alif
    "{": "ٱ",  # alif wasla
    # --- Quranic Arabic Corpus extensions -------------------------------
    # Every one of these was derived by locating a form that uses the symbol
    # and reading the corresponding character out of the Tanzil Uthmani text
    # (see tests/test_real_data.py::test_transliteration_reproduces_tanzil,
    # which re-checks the whole table against all 77,429 words).
    ":": "ۜ",  # small high seen          (2:245  wayaboS:uTu)
    "@": "۟",  # small high rounded zero  (2:5    >uw@la`^}ika)
    '"': "۠",  # small high upright rectangular zero (2:258 >anaA")
    "[": "ۢ",  # small high meem isolated (2:10   >aliymN[)
    ";": "ۣ",  # small low seen           (52:37  {lomuS;ayoTiruwna)
    ",": "ۥ",  # small waw                (2:17   Hawolahu,)
    ".": "ۦ",  # small yeh                (2:22   bihi.)
    "!": "ۨ",  # small high noon          (21:88  nu!jiY)
    "-": "۪",  # empty centre low stop    (11:41  major-Y`)
    "+": "۫",  # empty centre high stop   (12:11  ta>oma+n~a)
    "%": "۬",  # rounded high stop with fill (41:44 'aA%EojamiY~N)
    "]": "ۭ",  # small low meem           (2:41   kaAfirK])
    " ": " ",        # 37:130 tags two written words as one proper noun
}

ARABIC_TO_BUCKWALTER: dict[str, str] = {
    v: k for k, v in BUCKWALTER_TO_ARABIC.items()
}


class BuckwalterError(ValueError):
    """Raised when a Buckwalter string contains an unmappable character."""


def to_arabic(text: str) -> str:
    """Transliterate a Buckwalter string into Arabic script.

    Raises BuckwalterError on any unknown character, so corrupt corpus input
    fails loudly instead of silently producing a wrong Arabic string.
    """
    out: list[str] = []
    for ch in text:
        try:
            out.append(BUCKWALTER_TO_ARABIC[ch])
        except KeyError as exc:  # pragma: no cover - defensive
            raise BuckwalterError(
                f"unmappable Buckwalter character {ch!r} in {text!r}"
            ) from exc
    return "".join(out)


def to_buckwalter(text: str) -> str:
    """Transliterate an Arabic string back into Buckwalter."""
    out: list[str] = []
    for ch in text:
        try:
            out.append(ARABIC_TO_BUCKWALTER[ch])
        except KeyError as exc:
            raise BuckwalterError(
                f"unmappable Arabic character {ch!r} in {text!r}"
            ) from exc
    return "".join(out)
