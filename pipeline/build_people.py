"""Write the people data the web app reads.

    python -m pipeline.build_people

Produces, under web/public/people/:

* ``index.json``   - the roster, the categories, and each person's top roots
* ``<id>.json``    - one person: their characteristic roots and the verses
* ``by-root.json`` - root -> the people whose verses carry it most, for the
  "People" strip on a root map

Each person's data is written twice, once for the reviewed scope and once
including drafts, so ``?drafts=1`` needs no second request.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import config as cfg
from .morphology import load_corpus
from .prophets import (
    REVIEWED,
    characteristic_roots,
    load_passages,
    load_people,
    scope_for,
)
from .tanzil import load_quran

#: How many characteristic roots to keep per person.
TOP_ROOTS = 12
#: How many people to list per root in the strip.
TOP_PEOPLE_PER_ROOT = 6


def build(out_dir: Path) -> dict:
    quran = load_quran(cfg.TANZIL_FILE)
    corpus = load_corpus(cfg.MORPHOLOGY_FILE)
    roster = load_people()
    passages = load_passages()

    out_dir.mkdir(parents=True, exist_ok=True)
    total = len(quran.verses)

    index_people = []
    # Two different questions, two different rankings:
    #   characteristic roots  -> count x PMI, what marks a person out
    #   the root-map strip    -> plain count, who carries this root most
    by_root: dict[str, dict[str, list[dict]]] = {"reviewed": {}, "draft": {}}

    for person in roster.people:
        scopes = {}
        for name, drafts in (("reviewed", False), ("draft", True)):
            verses = scope_for(person, passages, include_drafts=drafts)
            roots = characteristic_roots(
                verses,
                corpus.verse_roots,
                corpus.root_verses,
                total,
                cfg.STOPLIST_ROOTS,
                TOP_ROOTS,
            )
            scopes[name] = {
                "verseCount": len(verses),
                "passages": [
                    {
                        "sura": p.sura,
                        "start": p.start,
                        "end": p.end,
                        "status": p.status,
                        **({"note": p.note} if p.note else {}),
                    }
                    for p in passages.passages
                    if p.person == person.id
                    and (drafts or p.status == REVIEWED)
                ],
                "roots": [
                    {
                        "root": r.root,
                        "count": r.count,
                        "pmi": r.pmi,
                        "score": r.score,
                        "verses": list(r.verses),
                    }
                    for r in roots
                ],
            }

            # The strip ranks by count x PMI, like the root maps. Raw counts
            # would just list whoever has the longest story: Musa carries
            # almost every common root simply by volume.
            import math

            tally: dict[str, int] = {}
            for key in verses:
                for root in corpus.verse_roots.get(key, ()):
                    if root in cfg.STOPLIST_ROOTS:
                        continue
                    tally[root] = tally.get(root, 0) + 1
            for root, count in tally.items():
                if count < 2 or not verses:
                    continue
                overall = len(corpus.root_verses.get(root, ()))
                if not overall:
                    continue
                pmi = math.log((count * total) / (len(verses) * overall))
                if pmi <= 0:
                    continue
                by_root[name].setdefault(root, []).append(
                    {
                        "person": person.id,
                        "count": count,
                        "score": round(count * pmi, 3),
                    }
                )

        payload = {
            "id": person.id,
            "name": person.name,
            "translit": person.translit,
            "category": person.category,
            "source": person.source,
            "occurrences": person.occurrences,
            "mentions": list(person.all_verses),
            "aliases": [
                {"name": a.name, "source": a.source, "verses": list(a.verses)}
                for a in person.aliases
            ],
            "note": person.note,
            "scopes": scopes,
        }
        (out_dir / f"{person.id}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

        index_people.append(
            {
                "id": person.id,
                "name": person.name,
                "translit": person.translit,
                "category": person.category,
                "occurrences": person.occurrences,
                "mentionCount": len(person.all_verses),
                "reviewedPassages": len(scopes["reviewed"]["passages"]),
                "draftPassages": len(scopes["draft"]["passages"]),
                # the handful used to link people to one another in the map
                "topRoots": [r["root"] for r in scopes["reviewed"]["roots"][:6]],
                "topRootsDraft": [r["root"] for r in scopes["draft"]["roots"][:6]],
            }
        )

    for scope in by_root.values():
        for entries in scope.values():
            entries.sort(key=lambda e: (-e["score"], e["person"]))
            del entries[TOP_PEOPLE_PER_ROOT:]

    (out_dir / "by-root.json").write_text(
        json.dumps(by_root, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (out_dir / "index.json").write_text(
        json.dumps(
            {
                "categories": [
                    {"id": c.id, "translit": c.translit, "shape": c.shape}
                    for c in roster.categories
                ],
                "people": index_people,
                "reviewedPassages": len(passages.reviewed),
                "draftPassages": len(passages.passages) - len(passages.reviewed),
                "note": (
                    "Passages are curated verse ranges; their boundaries can "
                    "be debated. Only reviewed ranges count by default."
                ),
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    return {
        "people": len(index_people),
        "reviewed": len(passages.reviewed),
        "drafts": len(passages.passages) - len(passages.reviewed),
        "rootsWithPeople": len(by_root["reviewed"]),
        "rootsWithPeopleDraft": len(by_root["draft"]),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=cfg.PEOPLE_DIR)
    args = ap.parse_args(argv)
    stats = build(args.out)
    print(
        f"{stats['people']} people written "
        f"({stats['reviewed']} reviewed passages, {stats['drafts']} drafts, "
        f"{stats['rootsWithPeople']} roots carry a person)"
    )
    if stats["reviewed"] == 0:
        print(
            "\nNote: no passage has been reviewed yet, so the default people "
            "map is built from name mentions alone.\n"
            "Review ranges in pipeline/data/story_passages.yaml, or open the "
            "app with ?drafts=1 to see the drafted passages."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
