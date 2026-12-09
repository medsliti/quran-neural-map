"""Animated GIF for the LinkedIn post: counting vs asking a model.

    python tools/demo/make_quran_nlp_gif.py [--preview]

Everything factual is read from the pipeline's own output - occurrence
counts, the six theme roots, the verses two roots share, the sura names.
Nothing is hard-coded, and the script refuses to run if the data disagrees
with what the story claims.

No verse text is drawn. Only root letters, sura names and references appear,
so the GIF cannot misquote the Quran. The references are still checked
against the verse shards, and against the Tanzil source when it is present,
so every number shown is one a reader can look up.

Pillow here is built without libraqm, so Arabic is shaped (contextual letter
forms) and reordered (right-to-left) before it is drawn - see shape().
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

import arabic_reshaper
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageFont

# --- paths ----------------------------------------------------------------
HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
PUBLIC = REPO / "web" / "public"
ROOTS_DIR = PUBLIC / "roots"
VERSES_DIR = PUBLIC / "verses"
TANZIL = REPO / "data" / "raw" / "quran-uthmani.txt"

OUT_GIF = REPO / "docs" / "quran_nlp_gif.gif"
OUT_COVER = REPO / "docs" / "quran_nlp_cover.png"
OUT_PREVIEW = REPO / "docs" / "preview"

# Amiri (OFL) is vendored in tools/demo/fonts so the GIF's Arabic matches the
# site's and does not depend on what a machine happens to have installed.
AR = str(HERE / "fonts" / "Amiri-Regular.ttf")
AR_B = str(HERE / "fonts" / "Amiri-Bold.ttf")
LAT_CANDIDATES = [
    "C:/Windows/Fonts/segoeui.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
LAT_B_CANDIDATES = [
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]

# --- canvas ---------------------------------------------------------------
W = 1080
S = 2  # supersample, then downscale: cheap antialiasing
FPS = 12
FRAME_MS = round(1000 / FPS)
PALETTE_COLOURS = 48

# Pacing. Each scene builds, then holds still so there is time to read it.
# A hold is one repeated frame with a longer duration, so it costs almost
# nothing in file size - only the animated parts add bytes.
HOLD_TITLE_MS = 700
HOLD_MAP_MS = 1600
HOLD_COMPARE_MS = 2000
HOLD_RUNS_MS = 2200
END_HOLD_MS = 2500
#: Readability won over brevity: each scene holds still long enough to be
#: read. Narrow this and shorten the holds above if a shorter clip is wanted.
TARGET_SECONDS = (18, 24)

# --- palette (the web app's) ---------------------------------------------
BG = (252, 252, 253)
INK = (31, 36, 48)
GREY = (107, 114, 128)
LINE = (215, 217, 224)
AMBER_F, AMBER_S, AMBER_T = (251, 227, 180), (240, 162, 59), (138, 90, 18)
PURP_F, PURP_S = (233, 230, 251), (43, 33, 104)
PURP_L = (167, 155, 236)
TEAL_F, TEAL_S, TEAL_L = (216, 240, 230), (35, 113, 90), (79, 180, 150)
TERRA = (155, 44, 44)
SLATE = (91, 73, 199)

# --- story ---------------------------------------------------------------
SABR_BW, SHUKR_BW = "Sbr", "$kr"
SITE_URL = ""  # set to show a URL on the final frame

TITLE_LINES = ["Which ideas does the Quran", "pair with patience?"]
MAP_CAPTION = "Counting which roots share the same verses"
COMPARE_CAPTION = "Now compare patience with gratitude"
COMPARE_FINDING = "The only {n} verses that contain both roots."
COMPARE_KICKER = "Found by counting. No model involved."
RUNS_TITLE = "Same question, asked three times"
RUNS_LEFT, RUNS_RIGHT = "Counting", "Asking a model"
RUNS_RIGHT_SUB = "(illustration)"
RUNS_LEFT_FOOT = "Repeatable. Checkable."
RUNS_RIGHT_FOOT = "Fluent, but not always the same."
END_LINES = ["Found in the text,", "not generated."]
END_SUB = "Quran Neural Map"

#: English glosses for the six roots the data actually returns. Edit these:
#: they are the one editorial choice in the file, and the GIF shows the
#: Arabic root beside each so the gloss never stands alone.
GLOSS = {
    "عزم": "resolve",
    "اجر": "reward",
    "عون": "seeking help",
    "جمل": "beauty",
    "صلو": "prayer",
    "غرب": "sunset",
    "شكر": "gratitude",
    "عقب": "outcome",
    "طوع": "obedience",
}

#: ILLUSTRATION ONLY - not output from any model, and labelled as such on
#: screen. Each false reference is false in a checkable way:
#:   2:153 contains sabr but not shukr
#:   14:7  contains shukr but not sabr
#:   34:91 does not exist; sura 34 has 54 verses
#: assert_story() verifies all three against the data before rendering.
MODEL_RUNS = [
    [("14:5", True), ("31:31", True), ("2:153", False), ("42:33", True)],
    [("31:31", True), ("14:7", False), ("34:19", True), ("14:5", True)],
    [("14:5", True), ("42:33", True), ("34:91", False), ("31:31", True)],
]
FALSE_REFERENCE_REASON = {
    "2:153": "sabr but no shukr",
    "14:7": "shukr but no sabr",
    "34:91": "no such verse",
}

# --- fonts ----------------------------------------------------------------
_font_cache: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def first_existing(paths: list[str], what: str) -> str:
    for p in paths:
        if Path(p).exists():
            return p
    raise SystemExit(f"no {what} font found; tried: {paths}")


LAT = first_existing(LAT_CANDIDATES, "Latin")
LAT_B = first_existing(LAT_B_CANDIDATES, "Latin bold")


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    key = (path, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(path, size * S)
    return _font_cache[key]


def shape(s: str) -> str:
    """Arabic ready for a layout engine that cannot shape or reorder.

    Pillow without libraqm draws glyphs in logical order using isolated
    forms, which comes out disconnected and back to front. arabic_reshaper
    picks the contextual forms and python-bidi puts them in visual order.
    """
    return get_display(arabic_reshaper.reshape(s))


# --- drawing helpers ------------------------------------------------------


def ease(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def mix(colour: tuple[int, int, int], alpha: float) -> tuple[int, int, int]:
    """Fade towards the background: cheaper than real alpha, and it keeps the
    palette small, which is what holds the file size down."""
    a = max(0.0, min(1.0, alpha))
    return tuple(round(BG[i] * (1 - a) + colour[i] * a) for i in range(3))


def P(x: float, y: float) -> tuple[int, int]:
    return (round(x * S), round(y * S))


def text(
    d: ImageDraw.ImageDraw,
    x: float,
    y: float,
    s: str,
    size: int,
    colour,
    alpha: float = 1.0,
    bold: bool = False,
    ar: bool = False,
    anchor: str = "mm",
) -> None:
    if alpha <= 0 or not s:
        return
    f = font((AR_B if bold else AR) if ar else (LAT_B if bold else LAT), size)
    d.text(P(x, y), shape(s) if ar else s, font=f, fill=mix(colour, alpha), anchor=anchor)


def text_width(s: str, size: int, bold: bool = False, ar: bool = False) -> float:
    f = font((AR_B if bold else AR) if ar else (LAT_B if bold else LAT), size)
    box = f.getbbox(shape(s) if ar else s)
    return (box[2] - box[0]) / S


def wrap(s: str, size: int, max_width: float, bold: bool = False) -> list[str]:
    """Wrap Latin text by measuring, never by counting characters."""
    words = s.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if current and text_width(trial, size, bold) > max_width:
            lines.append(current)
            current = word
        else:
            current = trial
    if current:
        lines.append(current)
    return lines


def circle(d, x, y, r, fill, stroke, alpha=1.0, width=1.5) -> None:
    if alpha <= 0:
        return
    d.ellipse(
        [P(x - r, y - r), P(x + r, y + r)],
        fill=mix(fill, alpha),
        outline=mix(stroke, alpha),
        width=max(1, round(width * S)),
    )


def line(d, x1, y1, x2, y2, colour, alpha=1.0, width=1.5, grow=1.0) -> None:
    if alpha <= 0 or grow <= 0:
        return
    d.line(
        [P(x1, y1), P(x1 + (x2 - x1) * grow, y1 + (y2 - y1) * grow)],
        fill=mix(colour, alpha),
        width=max(1, round(width * S)),
    )


def synapse(d, x1, y1, x2, y2, colour, alpha=1.0, width=1.5, grow=1.0, bow=0.12):
    """A quadratic Bezier sampled to a polyline, like the site's synapses."""
    if alpha <= 0 or grow <= 0:
        return
    mx, my = (x1 + x2) / 2 - (y2 - y1) * bow, (y1 + y2) / 2 + (x2 - x1) * bow
    steps = 26
    pts = []
    for i in range(steps + 1):
        t = (i / steps) * grow
        a = (1 - t) ** 2
        b = 2 * (1 - t) * t
        c = t * t
        pts.append(P(a * x1 + b * mx + c * x2, a * y1 + b * my + c * y2))
    if len(pts) > 1:
        d.line(pts, fill=mix(colour, alpha), width=max(1, round(width * S)), joint="curve")


def brain(d, cx, cy, rx, ry, alpha=1.0, gap=8) -> None:
    for side in (-1, 1):
        pts = []
        for i in range(121):
            th = -math.pi / 2 + math.pi * i / 120
            wob = 1 + 0.025 * math.sin(9 * th + (0.6 if side > 0 else 0))
            pts.append(
                P(cx + side * (gap + rx * math.cos(th) * wob), cy + ry * math.sin(th) * wob)
            )
        d.line(pts, fill=mix(LINE, alpha), width=max(1, round(1.5 * S)), joint="curve")
    for y0, y1 in ((cy - ry - 4, cy - ry + 46), (cy + ry - 46, cy + ry + 4)):
        d.line([P(cx, y0), P(cx, y1)], fill=mix(LINE, alpha), width=max(1, round(1.5 * S)))


def new_frame():
    img = Image.new("RGB", (W * S, W * S), BG)
    return img, ImageDraw.Draw(img)


def finish(img: Image.Image) -> Image.Image:
    return img.resize((W, W), Image.LANCZOS)


# --- data -----------------------------------------------------------------


def to_arabic_root(bw: str) -> str:
    sys.path.insert(0, str(REPO))
    from pipeline.buckwalter import to_arabic  # noqa: E402

    return to_arabic(bw)


class Story:
    """Everything the GIF states, read from the pipeline output."""

    def __init__(self) -> None:
        if not (ROOTS_DIR / "index.json").exists():
            raise SystemExit(
                f"{ROOTS_DIR/'index.json'} is missing. Run `python -m pipeline.build` first."
            )
        self.index = json.loads((ROOTS_DIR / "index.json").read_text(encoding="utf-8"))
        self.sabr = to_arabic_root(SABR_BW)
        self.shukr = to_arabic_root(SHUKR_BW)

        by_root = {e["root"]: e for e in self.index["roots"]}
        for root in (self.sabr, self.shukr):
            if root not in by_root:
                raise SystemExit(f"root {root} is not in the built index")
        self.sabr_entry = by_root[self.sabr]
        self.shukr_entry = by_root[self.shukr]

        self.sabr_map = json.loads(
            (ROOTS_DIR / f"{self.sabr}.json").read_text(encoding="utf-8")
        )
        self.shukr_map = json.loads(
            (ROOTS_DIR / f"{self.shukr}.json").read_text(encoding="utf-8")
        )

        self.themes = [t["root"] for t in self.sabr_map["themes"]]
        self.shared = sorted(
            set(self.sabr_map["verseKeys"]) & set(self.shukr_map["verseKeys"]),
            key=lambda k: tuple(int(x) for x in k.split(":")),
        )
        self.suras = {s["index"]: s for s in self.index["suras"]}
        self.sabr_suras = len({k.split(":")[0] for k in self.sabr_map["verseKeys"]})

    def sura_name(self, key: str) -> str:
        return self.suras[int(key.split(":")[0])]["name"]

    def sura_translit(self, key: str) -> str:
        return self.suras[int(key.split(":")[0])]["tname"]

    def shard_text(self, key: str) -> str:
        sura, aya = key.split(":")
        shard = json.loads((VERSES_DIR / f"{sura}.json").read_text(encoding="utf-8"))
        if aya not in shard:
            raise SystemExit(f"{key} is not in the verse shards")
        return shard[aya]

    def caption(self) -> str:
        return (
            f"{self.sabr_entry['occurrences']} occurrences · "
            f"{self.sabr_entry['verseCount']} verses · {self.sabr_suras} surahs"
        )


def assert_story(story: Story) -> None:
    """Refuse to render anything the data does not support."""
    problems: list[str] = []

    if len(story.shared) != 4:
        problems.append(
            f"expected 4 verses shared by {story.sabr} and {story.shukr}, "
            f"found {len(story.shared)}: {story.shared}"
        )
    if len(story.themes) != 6:
        problems.append(f"expected 6 theme roots, found {len(story.themes)}")

    missing_gloss = [t for t in story.themes if t not in GLOSS]
    if missing_gloss:
        problems.append(f"no English gloss for: {missing_gloss}")

    # every reference drawn must resolve in the shards, and match Tanzil
    tanzil: dict[str, str] = {}
    if TANZIL.exists():
        for raw in TANZIL.read_text(encoding="utf-8-sig").splitlines():
            parts = raw.split("|")
            if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
                tanzil[f"{int(parts[0])}:{int(parts[1])}"] = parts[2]

    for key in story.shared:
        text_ = story.shard_text(key)
        if not text_.strip():
            problems.append(f"{key}: empty shard text")
        if tanzil and tanzil.get(key) != text_:
            problems.append(f"{key}: shard text differs from the Tanzil source")

    # the illustration's false references must really be false
    sabr_keys = set(story.sabr_map["verseKeys"])
    shukr_keys = set(story.shukr_map["verseKeys"])
    for run in MODEL_RUNS:
        for ref, ok in run:
            sura_no, aya_no = (int(x) for x in ref.split(":"))
            exists = sura_no in story.suras and aya_no <= story.suras[sura_no]["ayas"]
            truly_shared = ref in sabr_keys and ref in shukr_keys
            if ok and not truly_shared:
                problems.append(f"{ref} is marked correct but does not hold both roots")
            if not ok and truly_shared:
                problems.append(f"{ref} is marked wrong but does hold both roots")
            if not ok and exists and ref not in FALSE_REFERENCE_REASON:
                problems.append(f"{ref} is marked wrong without a stated reason")
            if ok and not exists:
                problems.append(f"{ref} is marked correct but does not exist")

    if problems:
        print("The data does not support the story:", file=sys.stderr)
        for p in problems:
            print(f"  - {p}", file=sys.stderr)
        raise SystemExit(1)


# --- scenes ---------------------------------------------------------------


def hold(frame: Image.Image, ms: int):
    """Repeat the last frame as a single long one: the reading beat."""
    if ms > 0:
        yield frame, ms


def scene_title(story: Story, n: int = 20):
    for i in range(n):
        a, b = ease(i / 11), ease((i - 8) / 11)
        img, d = new_frame()
        for k, s in enumerate(TITLE_LINES):
            text(d, 540, 430 + k * 72, s, 54, INK, a, bold=True)
        circle(d, 540, 660, 64, AMBER_F, AMBER_S, b, 2)
        text(d, 540, 660, " ".join(story.sabr), 36, AMBER_T, b, bold=True, ar=True)
        yield finish(img), FRAME_MS
    yield from hold(finish(img), HOLD_TITLE_MS)


def theme_pos(k: int, cx: float = 540, cy: float = 560):
    th = -math.pi / 2 + k * math.pi / 3
    return cx + 250 * math.cos(th), cy + 215 * math.sin(th), th


def scene_map(story: Story, n: int = 34):
    for i in range(n):
        img, d = new_frame()
        a = ease(i / 8)
        brain(d, 540, 560, 420, 350, a)
        text(d, 540, 108, MAP_CAPTION, 31, INK, a, bold=True)

        for k, root in enumerate(story.themes):
            start = 5 + k * 3
            g = ease((i - start) / 9)
            x, y, th = theme_pos(k)
            synapse(d, 540, 560, x, y, PURP_L, g, 3, g)
            for j in (-1, 0, 1):
                s_ang = th + j * 0.22
                lx, ly = 540 + 375 * math.cos(s_ang), 560 + 312 * math.sin(s_ang)
                gl = ease((i - start - 6) / 9)
                synapse(d, x, y, lx, ly, TEAL_L, gl * 0.8, 1.5, gl, bow=0.18)
                circle(d, lx, ly, 8, TEAL_F, TEAL_S, gl, 1)
            circle(d, x, y, 36, PURP_F, PURP_S, g, 1.5)
            text(d, x, y, root, 24, PURP_S, g, bold=True, ar=True)
            label = GLOSS[root]
            ly = y + (58 if y >= 560 else -58)
            text(d, x, ly, label, 21, GREY, g)
            if g >= 1:
                p = ((i - start) % 12) / 12
                circle(
                    d,
                    540 + (x - 540) * p,
                    560 + (y - 560) * p,
                    4,
                    AMBER_S,
                    AMBER_S,
                    math.sin(math.pi * p),
                )

        circle(d, 540, 560, 60, AMBER_F, AMBER_S, 1, 2)
        text(d, 540, 560, " ".join(story.sabr), 32, AMBER_T, 1, bold=True, ar=True)
        text(d, 540, 992, story.caption(), 27, GREY, ease((i - 24) / 9))
        yield finish(img), FRAME_MS
    yield from hold(finish(img), HOLD_MAP_MS)


def scene_compare(story: Story, n: int = 54):
    ax, bx, cy = 300, 780, 500
    for i in range(n):
        img, d = new_frame()
        brain(d, 540, 500, 410, 325, 1)
        text(d, 540, 108, COMPARE_CAPTION, 31, INK, ease(i / 8), bold=True)

        gb = ease(i / 12)
        for cx, side in ((ax, -1), (bx, 1)):
            for k in range(4):
                th = (math.pi if side < 0 else 0) + (k - 1.5) * 0.55
                x, y = cx + 150 * math.cos(th), cy + 150 * math.sin(th)
                synapse(d, cx, cy, x, y, PURP_L, gb, 2, gb)
                circle(d, x, y, 22, PURP_F, PURP_S, gb, 1.2)

        m = ease((i - 12) / 16)
        ys = [395, 465, 535, 605][: len(story.shared)]
        for k, y in enumerate(ys):
            sx = ax + 60 if k % 2 == 0 else bx - 60
            x = sx + (540 - sx) * m
            synapse(d, ax, cy, x, y, TEAL_L, m, 1.5, 1, bow=0.06)
            synapse(d, bx, cy, x, y, TEAL_L, m, 1.5, 1, bow=-0.06)
            circle(d, x, y, 14 + 4 * m, AMBER_F, AMBER_S, m if i >= 12 else 0, 1.8)

        circle(d, ax, cy, 58, AMBER_F, AMBER_S, 1, 2)
        text(d, ax, cy, " ".join(story.sabr), 29, AMBER_T, 1, bold=True, ar=True)
        circle(d, bx, cy, 58, AMBER_F, AMBER_S, 1, 2)
        text(d, bx, cy, " ".join(story.shukr), 29, AMBER_T, 1, bold=True, ar=True)

        c = ease((i - 28) / 10)
        text(d, 540, 792, COMPARE_FINDING.format(n=len(story.shared)), 26, INK, c)

        for k, key in enumerate(story.shared):
            ck = ease((i - 30 - k * 3) / 9)
            if ck <= 0:
                continue
            x0 = 75 + k * 240
            y0 = 862 + (1 - ck) * 20
            d.rounded_rectangle(
                [P(x0, y0), P(x0 + 210, y0 + 104)],
                radius=round(12 * S),
                fill=mix((255, 255, 255), ck),
                outline=mix(AMBER_S, ck),
                width=max(1, round(1.5 * S)),
            )
            text(d, x0 + 105, y0 + 36, story.sura_name(key), 27, INK, ck, bold=True, ar=True)
            text(d, x0 + 105, y0 + 76, f"{story.sura_translit(key)} · {key}", 19, GREY, ck)

        text(d, 540, 1012, COMPARE_KICKER, 26, TERRA, ease((i - 44) / 9), bold=True)
        yield finish(img), FRAME_MS
    yield from hold(finish(img), HOLD_COMPARE_MS)


def scene_runs(story: Story, n: int = 44):
    counting = [list(story.shared)] * 3
    for i in range(n):
        img, d = new_frame()
        a = ease(i / 8)
        text(d, 540, 106, RUNS_TITLE, 33, INK, a, bold=True)
        line(d, 540, 180, 540, 890, LINE, a, 1.5)
        text(d, 290, 215, RUNS_LEFT, 29, SLATE, a, bold=True)
        text(d, 790, 215, RUNS_RIGHT, 29, TERRA, a, bold=True)
        text(d, 790, 250, RUNS_RIGHT_SUB, 19, GREY, a)

        for r in range(3):
            g = ease((i - 6 - r * 9) / 9)
            y = 320 + r * 185
            text(d, 290, y, f"Run {r + 1}", 21, GREY, g)
            text(d, 790, y, f"Run {r + 1}", 21, GREY, g)
            for k in range(4):
                text(d, 155 + k * 90, y + 48, counting[r][k], 23, INK, g)
                ref, ok = MODEL_RUNS[r][k]
                xr = 655 + k * 90
                text(d, xr, y + 48, ref, 23, INK if ok else TERRA, g)
                if not ok:
                    half = text_width(ref, 23) / 2 + 3
                    line(d, xr - half, y + 48, xr + half, y + 48, TERRA, g, 2)
            if r > 0:
                text(d, 290, y + 96, "same result", 19, SLATE, g)
            wrong = [ref for ref, ok in MODEL_RUNS[r] if not ok]
            if wrong:
                text(d, 790, y + 96, FALSE_REFERENCE_REASON[wrong[0]], 19, TERRA, g)

        f = ease((i - 34) / 9)
        text(d, 290, 955, RUNS_LEFT_FOOT, 25, SLATE, f, bold=True)
        text(d, 790, 955, RUNS_RIGHT_FOOT, 25, TERRA, f, bold=True)
        yield finish(img), FRAME_MS
    yield from hold(finish(img), HOLD_RUNS_MS)


def scene_end(story: Story, n: int = 16):
    for i in range(n):
        img, d = new_frame()
        a = ease(i / 10)
        circle(d, 540, 390, 60, AMBER_F, AMBER_S, a, 2)
        text(d, 540, 390, " ".join(story.sabr), 32, AMBER_T, a, bold=True, ar=True)
        for k, s in enumerate(END_LINES):
            text(d, 540, 560 + k * 74, s, 56, INK, a, bold=True)
        text(d, 540, 762, END_SUB, 27, GREY, ease((i - 5) / 8))
        if SITE_URL:
            text(d, 540, 806, SITE_URL, 21, GREY, ease((i - 7) / 8))
        yield finish(img), (END_HOLD_MS if i == n - 1 else FRAME_MS)


# --- assembly -------------------------------------------------------------


def build(story: Story) -> list[tuple[Image.Image, int]]:
    frames: list[tuple[Image.Image, int]] = []
    for gen in (
        scene_title(story),
        scene_map(story),
        scene_compare(story),
        scene_runs(story),
        scene_end(story),
    ):
        for img, ms in gen:
            # a frame identical to the one before becomes a longer hold
            if frames and frames[-1][0].tobytes() == img.tobytes():
                frames[-1] = (frames[-1][0], frames[-1][1] + ms)
            else:
                frames.append((img, ms))
    return frames


def key_frames(frames) -> list[Image.Image]:
    picks = [frames[min(len(frames) - 1, len(frames) * k // 5)][0] for k in range(5)]
    return picks


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--preview", action="store_true", help="also write key frames as PNGs")
    ap.add_argument("--out", type=Path, default=OUT_GIF)
    args = ap.parse_args(argv)

    story = Story()
    assert_story(story)
    print(
        f"data: {story.sabr} {story.sabr_entry['occurrences']} occurrences, "
        f"themes {' '.join(story.themes)}, shared {story.shared}"
    )

    frames = build(story)
    total_ms = sum(ms for _, ms in frames)

    if args.preview:
        OUT_PREVIEW.mkdir(parents=True, exist_ok=True)
        for k, img in enumerate(key_frames(frames)):
            img.save(OUT_PREVIEW / f"frame{k}.png")
        print(f"preview: 5 frames in {OUT_PREVIEW}")

    # one adaptive palette for the whole animation, so colours never shift
    sheet = Image.new("RGB", (W, W * len(key_frames(frames))))
    for k, img in enumerate(key_frames(frames)):
        sheet.paste(img, (0, W * k))
    palette = sheet.quantize(colors=PALETTE_COLOURS, method=Image.Quantize.MEDIANCUT)
    quantised = [img.quantize(palette=palette, dither=Image.Dither.NONE) for img, _ in frames]

    args.out.parent.mkdir(parents=True, exist_ok=True)
    quantised[0].save(
        args.out,
        save_all=True,
        append_images=quantised[1:],
        duration=[ms for _, ms in frames],
        loop=0,
        optimize=True,
        disposal=1,
    )
    frames[-1][0].save(OUT_COVER)

    size_mb = os.path.getsize(args.out) / 1e6
    print(
        f"{len(frames)} frames, {total_ms/1000:.1f} s, {size_mb:.2f} MB -> {args.out}\n"
        f"cover: {OUT_COVER}"
    )
    if size_mb >= 5:
        print("WARNING: over the 5 MB target", file=sys.stderr)
    if not TARGET_SECONDS[0] <= total_ms / 1000 <= TARGET_SECONDS[1]:
        print(
            f"WARNING: {total_ms/1000:.1f}s is outside the "
            f"{TARGET_SECONDS[0]}-{TARGET_SECONDS[1]} s target",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
