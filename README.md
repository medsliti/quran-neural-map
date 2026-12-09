# Quran Neural Map · خريطة القرآن الذهنية

**Live: <https://medsliti.github.io/quran-neural-map/>**

Type an Arabic root (e.g. `صبر`) and see a brain-like neural network of the
concepts and verses it connects to in the Quran.

Try it: [صبر](https://medsliti.github.io/quran-neural-map/#/root/%D8%B5%D8%A8%D8%B1) ·
[رحم](https://medsliti.github.io/quran-neural-map/#/root/%D8%B1%D8%AD%D9%85) ·
[علم](https://medsliti.github.io/quran-neural-map/#/root/%D8%B9%D9%84%D9%85)

![Demo: the root sabr, hovering a theme neuron, opening a verse, then switching to rahm](docs/demo.gif)

The interface is in Arabic and lays out right-to-left; its strings live in
[`web/src/i18n.ts`](web/src/i18n.ts). They are ordinary UI labels, not
Quranic text.

* **`pipeline/`** — Python preprocessing: parses the Quranic Arabic Corpus
  morphology and the Tanzil Quran text, scores root co-occurrence, and emits
  one JSON per root.
* **`web/`** — Vite + TypeScript + D3 front end. No backend: it fetches the
  static JSON the pipeline produced.

## The one rule

**No Quranic text is ever generated, paraphrased or typed by hand.** Every
Arabic verse string in the UI is copied byte-for-byte out of
`data/raw/quran-uthmani.txt` by the pipeline, and every Arabic *root* is
transliterated from the corpus's Buckwalter spelling through a single mapping
(`pipeline/buckwalter.py`). If a verse is missing, the app shows an error —
never a placeholder.

The pipeline's stoplist is written in Buckwalter, not Arabic, for the same
reason: a hand-typed Arabic spelling could silently fail to match the corpus.

## Quick start

```bash
# 1. raw data (the only step that touches the network)
python -m pipeline.fetch_data          # --force to re-fetch, --only tanzil|corpus
#    or download by hand — see data/raw/README.md

# 2. build the JSON
pip install -r pipeline/requirements.txt
python -m pytest pipeline/tests -q
python -m pipeline.build               # --only Sbr  --limit 200

# 3. run the app
cd web && npm install && npm run dev
```

`python -m pipeline.build` writes `web/public/roots/<root>.json` plus
`web/public/roots/index.json` (root, occurrence count, verse count) for search
and autocomplete.

Current output: **1024 root maps** from 1642 roots in the corpus (128,219
tagged segments over 6236 verses). Roots with fewer than 3 verses get no map.

## How a map is built

For every root **R** with at least 3 distinct verses:

1. Candidate neighbours **X** = roots appearing in the same verse as R.
2. Drop X with fewer than 2 shared verses, and anything on the stoplist in
   [`pipeline/config.py`](pipeline/config.py).
3. Score = `cooccurrence × PMI(R, X)`, where PMI is computed over verses
   (`log( joint·N / (|R|·|X|) )`, N = 6236). Non-positive PMI is dropped.
   The co-occurrence that multiplies PMI counts at most
   `MAX_VERSES_PER_SURA_IN_SCORE` (default 2) verses from any one sura, so a
   story retold inside a single sura cannot dominate. PMI itself uses the
   true count, since it estimates how surprising the pairing is.
4. Keep the top 6 as **theme neurons**. Every shared verse is carried into
   the JSON (the panel lists them all); the map draws the first 6, ranked by
   how concentrated the verse is (more segments of both roots, fewer
   competing roots).
5. List R's derived forms and lemmas from the corpus, with counts.

All thresholds live in `pipeline/config.py`.

## Visual language

| Element | Meaning |
|---|---|
| Amber nucleus, breathing | the searched root |
| Purple neurons, 6 around the centre | theme neurons (co-occurring roots) |
| Teal outer neurons, `sura:aya` | verses containing both roots |
| Thick purple / thin teal curves | synapses (quadratic Bézier) |
| Faint grey dots, lines, gyri | background texture inside the brain silhouette |

Travelling pulses along the synapses are disabled under
`prefers-reduced-motion`.

Theme neurons are labelled with the **co-occurring root itself** (e.g. `صلو`),
not an interpretive concept name — the corpus supplies roots, and naming a
theme would mean writing Arabic that is not in the sources.

## Tests

```bash
python -m pytest pipeline/tests -q
```

* `test_buckwalter.py` — the transliteration table, round-trip and injectivity.
* `test_parsers.py`, `test_neural_map.py` — parsing and scoring on synthetic
  fixtures (ASCII placeholder text; no Quranic text in the test suite).
* `test_real_data.py` — runs only when `data/raw` is populated: root `صبر` has
  103 tagged segments across 93 verses, all 6236 verses parse, every corpus
  verse key exists in Tanzil, every verse string emitted for a sample of real
  roots matches the Tanzil source byte for byte, all 77,429 words round-trip
  through the transliteration table, and no stoplist entry is a dead letter.

All 22 tests pass against the real data.

## Two quirks of the upstream data

Both were found by the tests, and both are handled without touching the source
text.

**1. The corpus normalises hamza in roots.** It spells أمر as `Amr`, not
`>mr` — plain alif. The first version of the stoplist used the `>` spellings,
so seven of eighteen entries silently matched nothing and the roots they were
meant to suppress kept showing up as theme neurons. `pipeline.build` now warns
about any entry that matches no root, and a test fails on it.

**2. Tanzil's download endpoint prepends the basmala** to verse 1 of every
sura except al-Fatiha (where it *is* verse 1) and at-Tawba (which has none).
So `2:1` reads as the basmala followed by الٓمٓ. The text is left exactly as
Tanzil published it — their licence forbids modifying it, and this project
does not rewrite source text — but the word-alignment tests offset by the
basmala's length when checking sura-initial verses.

A third, smaller one: the corpus and Tanzil spell the same word differently in
about 0.4% of cases (free-standing vs combining hamza, small yeh vs small high
yeh, alef maksura with dagger alef). Those classes are enumerated and folded in
`test_mismatches_are_only_known_orthographic_variants`; anything outside them
fails the suite.

## The transliteration table

`pipeline/buckwalter.py` covers standard Buckwalter plus fourteen symbols the
Quranic Arabic Corpus adds for Quranic orthography (`: @ " [ ; , . ! - + % ] ^ #`).
Each of those fourteen was **derived, not guessed**: find a form that uses the
symbol, look up that word in the Tanzil text, read off the character. Six of
the fourteen were wrong when guessed from memory, which is why
`test_extension_symbols_match_tanzil` pins every one to its sample verse and
`test_transliteration_reproduces_tanzil` rebuilds all 77,429 words of the Quran
from their segments and compares them against Tanzil.

## Shareable URLs

```
#/root/صبر               a root's map
#/root/صبر/theme/صلو     that map with one theme opened
#/compare/صبر/شكر        two roots side by side
```

Clicks set the hash; a `hashchange` handler renders. Navigation flows one
way, so every view is a real history entry and Back needs no special case.
Links shared before this change (`#/صبر`) still work and are rewritten to the
canonical form with `replaceState`, so Back does not bounce between the two
spellings of one view.

`node tools/demo/check-routes.mjs` drives all of this in a real browser,
Back and Forward included.

## Revelation timeline

A slider runs 1 → 114 in revelation order, with play and Meccan/Medinan
filters. As it advances, verse neurons appear and each synapse thickens with
the share of that theme's verses revealed. A counter reads
"مكية: X · مدنية: Y".

The order is **sura-level**: the traditional sequence of whole suras
(Egyptian standard) as published by Tanzil in `quran-data.xml` (CC-BY).
Many suras contain verses revealed at other times and scholars differ on
individual placements, so this is not verse-level chronology — the UI says
so under the control.

Under `prefers-reduced-motion` the play button becomes a step button and the
reveal transitions are switched off.

## Compare mode

`#/compare/<a>/<b>` puts one root in each hemisphere with its own theme
neurons, and the verses containing **both** roots down the central fissure.
The panel gives each root's counts, how many verses they share, and every
shared verse in full.

Shared verse text comes from the per-sura shards in `web/public/verses/`,
because a verse two roots share often belongs to no theme in either root's
file. Those shards are checked against Tanzil byte-for-byte by the tests.

Only the shared verses are labelled on the canvas: labelling both lobes'
theme verses as well put about 33 captions among 47 neurons, which can only
be packed by printing them over the neurons. The dots remain, the references
stay in the accessible names, and the panel lists them all.

## People and story passages

`#/people` maps the 44 people named in the Quran — 25 prophets, 13 other
named people, 6 angels and the unseen — each shown by **shape as well as
colour** (circle, square, diamond). Clicking one opens their map: the person
at the centre, their characteristic roots around them. `#/people/<id>/root/<root>`
shows the verses where the two meet, and every root map carries a "People"
strip.

Two reviewed data files back it, both under `pipeline/data/`:

* **`people.yaml`** — the roster. Generated by `python -m pipeline.make_people`
  from the corpus, so no name is transcribed by hand: each comes from its
  corpus lemma, or is copied word-for-word from Tanzil at an explicit verse
  and word range. Edit the ROSTER in `make_people.py`, not the YAML.
* **`story_passages.yaml`** — verse ranges belonging to each story, because
  name mentions alone miss most of one (12:18 is Ya'qub speaking without his
  name). `python -m pipeline.make_story_passages` drafts them by widening
  each mention; **every range starts as `status: draft`**.

### Reviewing a passage

1. Read the range and adjust `start`/`end` so it holds the story and no more.
2. Change `status: draft` to `status: reviewed`.
3. Add a `note:` if the boundary is debatable.

Only `reviewed` ranges count in the production build. Drafts are visible with
`?drafts=1`. Re-running the generator never touches a reviewed range. Until a
range is reviewed, a person's scope is their name mentions alone — which is a
corpus fact, not a judgement.

**TODO — a peoples map.** عاد، ثمود، قوم لوط، بنو إسرائيل and the other
communities are excluded from `people.yaml` on purpose; a separate map
linking each to its prophet is worth building.

## Deploying

Pushing to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
it fetches the raw data, runs the tests, builds the JSON and the site, and
publishes `web/dist` to GitHub Pages. **If the tests fail the deploy does not
run** and the live site keeps its previous version.

Neither source file is committed — the Tanzil text may not be modified and the
corpus is GPL — so the workflow fetches both at build time and caches them.

The public URL lives in [`web/.env`](web/.env) (`VITE_SITE_URL=https://medsliti.github.io/quran-neural-map/`) and is
substituted into the canonical link and the Open Graph and Twitter tags at
build time. Vite's `base` is `/quran-neural-map/`, matching the Pages path.

Regenerate the social card after any visual change:

```bash
cd web && npm run dev
cd tools/demo && node og-image.mjs       # web/public/og-image.png, 1200x630
```

## Checks

| Command | What it asserts |
|---|---|
| `python -m pytest pipeline/tests -q` | the data rules, the scoring, the validation sweep |
| `python -m pipeline.validate` | the watch-list report; non-zero exit on a mismatch |
| `node tools/demo/check-labels.mjs` | no verse label overlaps another, covers a neuron, or leaves the silhouette, at desktop/tablet/phone |
| `node tools/demo/compare-labels.mjs` | the same three guarantees for compare mode, at the same three viewports |
| `node tools/demo/check-timeline.mjs` | the revelation slider, play, filters and counter |
| `node tools/demo/check-routes.mjs` | deep links, theme links, Back/Forward, error cases |
| `node tools/demo/check-a11y.mjs` | lang/dir, landmarks, names on every interactive element, measured contrast |
| `node tools/demo/lighthouse.mjs` | Lighthouse against the production build (`npm run preview` first) |

## The NLP explainer GIF

`tools/demo/make_quran_nlp_gif.py` renders `docs/quran_nlp_gif.gif`: a
1080x1080 clip contrasting counting with asking a model, built entirely from
the pipeline's own output.

```bash
python -m pip install -r tools/demo/requirements.txt
python tools/demo/make_quran_nlp_gif.py --preview
```

No verse text is drawn - only root letters, sura names and references - so
the clip cannot misquote. `assert_story()` refuses to render if the data
disagrees with the story: if the two roots no longer share exactly four
verses, if a theme has no English gloss, if a shard differs from the Tanzil
source, or if one of the illustration's "wrong" references turns out to be
right.

Pillow is used without libraqm here, so Arabic is shaped and reordered before
drawing (arabic-reshaper + python-bidi). Amiri is vendored under
`tools/demo/fonts/` with its OFL licence, so the clip's Arabic matches the
site's rather than depending on the machine's fonts.

## Recording the demo

`tools/demo` is dev-only tooling, separate from the app and its dependencies.
It drives the running dev server in whatever Chrome or Edge is already
installed (via `puppeteer-core`, so no browser is downloaded) and encodes the
GIF in pure JS, so no ffmpeg or ImageMagick is needed.

```bash
cd web && npm run dev          # in one terminal
cd tools/demo && npm install && npm run record
# options: -- --url ... --out ... --width 1060 --height 700 --fps 10
#          --colours 160 --browser <path>
```

The browser is sized to the GIF's exact pixel size, so frames are never
resampled and the text stays sharp. Size is kept down by a single palette for
the whole animation plus transparent inter-frame diffing - on a mostly static
page about 97% of pixels are unchanged from one frame to the next, so the file
lands near 0.8 MB rather than several MB.

`node shot.mjs <out.png> [--root Sbr] [--state map|hover|theme|verse]
[--clip panel|canvas]` takes a single still, and `node check-labels.mjs`
asserts that no verse label overlaps another or escapes the silhouette.

## Licence

This project is released under the **GNU General Public License v3.0**
(see [LICENSE](LICENSE)), because it is derived from the Quranic Arabic
Corpus, which is GPL.

## Licences and attribution

* **Quran text** — Tanzil Quran Text (Uthmani), copyright © [Tanzil
  project](https://tanzil.net), used unmodified under the
  [Tanzil licence](https://tanzil.net/docs/text_licence) (free for
  non-commercial use).
* **Morphology** — [Quranic Arabic Corpus](https://corpus.quran.com) v0.4,
  copyright © Kais Dukes, released under the GNU General Public License.

Both notices are reproduced in the application footer and in every generated
JSON file. Neither source file is redistributed in this repository.
