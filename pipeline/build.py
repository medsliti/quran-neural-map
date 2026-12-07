"""Build the per-root JSON files consumed by the web app.

    python -m pipeline.build [--out DIR] [--only SBR,Slw] [--limit N]
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

from . import config as cfg
from .buckwalter import to_arabic
from .morphology import Corpus, load_corpus
from .neural_map import build_root_map
from .tanzil import MissingDataError, Quran, load_quran

ATTRIBUTION = {
    "quranText": {
        "name": "Tanzil Quran Text (Uthmani)",
        "url": "https://tanzil.net",
        "licence": "Tanzil licence - free for non-commercial use, text unmodified.",
        "notice": "Quran text copyright (C) Tanzil project, https://tanzil.net",
    },
    "morphology": {
        "name": "Quranic Arabic Corpus, morphology v0.4",
        "url": "https://corpus.quran.com",
        "licence": "GNU General Public License",
        "notice": "Morphology copyright (C) Kais Dukes, https://corpus.quran.com",
    },
}


def verify_verses(corpus: Corpus, quran: Quran) -> list[str]:
    """Every verse key the corpus mentions must exist in the Tanzil text."""
    return sorted(k for k in corpus.verse_roots if k not in quran)


def check_stoplist(corpus: Corpus) -> list[str]:
    """Stoplist entries that match no root in the corpus.

    A typo here fails silently - the root simply keeps appearing as a theme
    neuron - so it is surfaced rather than ignored.
    """
    return [
        bw
        for bw in cfg.STOPLIST_BUCKWALTER
        if to_arabic(bw) not in corpus.root_occurrences
    ]


def build(
    out_dir: Path,
    only: set[str] | None = None,
    limit: int | None = None,
    clean: bool = True,
) -> dict:
    quran = load_quran(cfg.TANZIL_FILE)
    corpus = load_corpus(cfg.MORPHOLOGY_FILE)

    missing = verify_verses(corpus, quran)
    if missing:
        raise SystemExit(
            f"{len(missing)} verse key(s) in the morphology file are absent from "
            f"the Tanzil text, e.g. {missing[:5]}. Refusing to build."
        )

    stale = check_stoplist(corpus)
    if stale:
        print(
            f"warning: {len(stale)} stoplist entr"
            f"{'y matches' if len(stale) == 1 else 'ies match'} no root in the "
            f"corpus and do nothing: {', '.join(stale)}",
            file=sys.stderr,
        )

    if clean and out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    roots = sorted(
        corpus.root_occurrences,
        key=lambda r: (-corpus.root_occurrences[r], r),
    )
    if only:
        roots = [r for r in roots if r in only]
    if limit:
        roots = roots[:limit]

    index: list[dict] = []
    written = 0
    for root in roots:
        payload = build_root_map(root, corpus, quran)
        if payload is None:
            continue
        payload["attribution"] = ATTRIBUTION
        (out_dir / f"{root}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        index.append(
            {
                "root": root,
                "buckwalter": payload["buckwalter"],
                "occurrences": payload["occurrences"],
                "verseCount": payload["verseCount"],
            }
        )
        written += 1

    index.sort(key=lambda e: (-e["occurrences"], e["root"]))
    (out_dir / "index.json").write_text(
        json.dumps(
            {
                "generatedFrom": {
                    "tanzil": cfg.TANZIL_FILE.name,
                    "morphology": cfg.MORPHOLOGY_FILE.name,
                },
                "attribution": ATTRIBUTION,
                "verseCount": len(quran),
                "rootCount": len(index),
                "roots": index,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    return {
        "verses": len(quran),
        "rootsInCorpus": len(corpus.root_occurrences),
        "rootsWritten": written,
        "outputDir": str(out_dir),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=cfg.OUTPUT_DIR)
    ap.add_argument(
        "--only",
        help="comma-separated Buckwalter roots to build (e.g. Sbr,Slw)",
    )
    ap.add_argument("--limit", type=int, help="build only the N most frequent roots")
    ap.add_argument("--no-clean", action="store_true")
    args = ap.parse_args(argv)

    only = None
    if args.only:
        only = {to_arabic(r.strip()) for r in args.only.split(",") if r.strip()}

    try:
        stats = build(args.out, only=only, limit=args.limit, clean=not args.no_clean)
    except MissingDataError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    print(
        f"{stats['rootsWritten']} root maps written to {stats['outputDir']} "
        f"({stats['rootsInCorpus']} roots in corpus, {stats['verses']} verses)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
