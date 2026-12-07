# Raw source data

Place the two upstream data files here. They are **not** redistributed in this repo.

| File | Source | Format |
|------|--------|--------|
| `quran-uthmani.txt` | <https://tanzil.net/download/> (Uthmani text, "Text only", UTF-8) | `sura|aya|text` per line |
| `quran-data.xml` | <https://tanzil.net/res/text/metadata/quran-data.xml> | sura metadata: revelation order, Meccan/Medinan, names |
| `quranic-corpus-morphology-0.4.txt` | <https://corpus.quran.com/download/> (Quranic Arabic Corpus morphology v0.4) | tab-separated, `(sura:aya:word:segment)` + Buckwalter form/tag/features |

Both files may keep their original header/comment lines (`#...`); the parsers skip them.

`python -m pipeline.fetch_data` downloads both. Notes on the sources:

* **Tanzil** is generated on demand at `tanzil.net/pub/download/index.php`.
  Every variant of that endpoint prepends the basmala to verse 1 of each sura
  (except suras 1 and 9). The text is stored exactly as returned.
* **corpus.quran.com** puts the morphology file behind a form asking for a
  contact e-mail and GPL acceptance, so the fetcher first tries the verbatim
  GPL mirror at `github.com/cltk/arabic_morphology_quranic-corpus`. Pass
  `--email` (or set `QURAN_CORPUS_EMAIL`) to use the official form instead;
  nothing is sent unless you do. Whichever source is used, the test suite
  re-verifies the file against the Tanzil text before it is trusted.

## Licences

* Tanzil Quran text — Copyright (C) Tanzil project, <https://tanzil.net>.
  Provided under the terms published at <https://tanzil.net/docs/text_licence>
  (free for non-commercial use, text must not be modified).
* Quranic Arabic Corpus morphology — Copyright (C) Kais Dukes,
  <https://corpus.quran.com>, released under the GNU General Public License.

These notices are reproduced in the application footer and in the top-level README.
