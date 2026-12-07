"""Download the two raw source files into data/raw.

    python -m pipeline.fetch_data            # fetch whatever is missing
    python -m pipeline.fetch_data --force    # re-fetch even if present
    python -m pipeline.fetch_data --only tanzil

Run this yourself; nothing else in the pipeline touches the network.
Both files stay under their upstream licences (see data/raw/README.md) and
are deliberately kept out of version control.

If a download fails (upstream throttling, a changed form, a captcha), the
script tells you the page to fetch it from by hand and where to put it; it
never falls back to a substitute text.
"""

from __future__ import annotations

import argparse
import http.cookiejar
import io
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from . import config as cfg

UA = "quran-neural-map/0.1 (one-off data fetch; +https://corpus.quran.com)"
TIMEOUT = 120

TANZIL_URL = (
    "https://tanzil.net/pub/download/index.php"
    "?quranType=uthmani&outType=txt-2&agree=true"
)
TANZIL_PAGE = "https://tanzil.net/download/"

#: Sura metadata: revelation order and Meccan/Medinan. Published by Tanzil
#: under CC-BY, which is more permissive than the Quran text's licence.
METADATA_URL = "https://tanzil.net/res/text/metadata/quran-data.xml"

CORPUS_PAGE = "https://corpus.quran.com/download/"
CORPUS_FORM = "https://corpus.quran.com/download/default.jsp"
#: Mirrors that serve the file without the e-mail gate, tried in order.
CORPUS_MIRRORS: tuple[str, ...] = (
    "https://corpus.quran.com/java/quranic-corpus-morphology-0.4.zip",
    # Verbatim GPL copy, kept with its original copyright header. The build's
    # tests re-verify it against Tanzil, so a tampered mirror cannot slip past.
    "https://raw.githubusercontent.com/cltk/arabic_morphology_quranic-corpus"
    "/master/quranic-corpus-morphology-0.4.txt",
)

CORPUS_GATE_HELP = f"""corpus.quran.com puts the morphology file behind a form:
it asks for a contact e-mail address and for you to accept the GNU GPL terms.

Either:
  * open {CORPUS_PAGE} in a browser, enter your address, and save the
    extracted .txt as {{dest}}
  * or re-run with your own address, which posts it to that form:
        set QURAN_CORPUS_EMAIL=you@example.com      (PowerShell: $env:...)
        python -m pipeline.fetch_data --only corpus
    or equivalently: python -m pipeline.fetch_data --only corpus --email you@example.com

No address is ever sent unless you supply one of those yourself."""


class FetchError(RuntimeError):
    pass


def _get(url: str, data: bytes | None = None) -> bytes:
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return resp.read()
    except urllib.error.URLError as exc:
        raise FetchError(f"{url}: {exc}") from exc


def _looks_like_tanzil(text: str) -> bool:
    rows = 0
    for line in text.splitlines():
        parts = line.split("|")
        if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
            rows += 1
            if rows > 100:
                return True
    return False


def fetch_tanzil(dest: Path, force: bool) -> str:
    if dest.exists() and not force:
        return f"skip   {dest.name} (already present)"

    data = _get(TANZIL_URL)
    text = data.decode("utf-8-sig", errors="strict")
    if not _looks_like_tanzil(text):
        raise FetchError(
            "the Tanzil download did not return 'sura|aya|text' rows "
            f"(got {len(data)} bytes). Download the Uthmani text manually "
            f"from {TANZIL_PAGE} and save it as {dest}."
        )
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text, encoding="utf-8", newline="\n")
    verses = sum(
        1
        for line in text.splitlines()
        if len(line.split("|")) == 3 and line.split("|")[0].isdigit()
    )
    return f"wrote  {dest.name} ({verses} verses, {len(data):,} bytes)"


def _unpack_corpus(blob: bytes) -> str | None:
    """Return the morphology text from a download, or None if it is not one."""
    if blob[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(blob)) as zf:
                names = [n for n in zf.namelist() if n.lower().endswith(".txt")]
                if not names:
                    return None
                # the morphology file is by far the largest .txt in the archive
                name = max(names, key=lambda n: zf.getinfo(n).file_size)
                payload = zf.read(name)
        except zipfile.BadZipFile:
            return None
    else:
        payload = blob

    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None
    if "ROOT:" not in text or "\t" not in text:
        return None
    return text


def _submit_gate(email: str) -> str | None:
    """Post the contact address to the corpus download form and follow it.

    The form keeps a session cookie and may answer either with the archive
    itself or with a page linking to it, so both are handled.
    """
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(jar)
    )
    opener.addheaders = [("User-Agent", UA), ("Referer", CORPUS_PAGE)]

    # pick up the session cookie the form expects
    try:
        opener.open(CORPUS_PAGE, timeout=TIMEOUT).read()
    except urllib.error.URLError:
        pass

    payload = urllib.parse.urlencode({"txtEmail": email}).encode("ascii")
    try:
        with opener.open(CORPUS_FORM, data=payload, timeout=TIMEOUT) as resp:
            body = resp.read()
            base = resp.geturl()
    except urllib.error.URLError as exc:
        raise FetchError(f"{CORPUS_FORM}: {exc}") from exc

    text = _unpack_corpus(body)
    if text:
        return text

    # otherwise: find a link to the archive on the response page and follow it
    page = body.decode("utf-8", "replace")
    links = re.findall(r'href="([^"]+\.(?:zip|txt|gz))"', page, flags=re.I)
    for href in links:
        try:
            with opener.open(
                urllib.parse.urljoin(base, href), timeout=TIMEOUT
            ) as resp:
                text = _unpack_corpus(resp.read())
        except urllib.error.URLError:
            continue
        if text:
            return text
    return None


def fetch_metadata(dest: Path, force: bool) -> str:
    """Sura metadata: revelation order and Meccan/Medinan type."""
    if dest.exists() and not force:
        return f"skip   {dest.name} (already present)"

    text = _get(METADATA_URL).decode("utf-8-sig")
    if text.count("<sura ") != 114:
        raise FetchError(
            f"{METADATA_URL} did not return 114 sura entries "
            f"(got {text.count('<sura ')})"
        )
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text, encoding="utf-8", newline="\n")
    return f"wrote  {dest.name} (114 suras, {len(text):,} bytes)"


def fetch_corpus(dest: Path, force: bool, email: str | None = None) -> str:
    if dest.exists() and not force:
        return f"skip   {dest.name} (already present)"

    text: str | None = None
    for url in CORPUS_MIRRORS:
        try:
            text = _unpack_corpus(_get(url))
        except FetchError:
            continue
        if text:
            break

    # Only reached when the user supplied an address themselves, via --email
    # or the QURAN_CORPUS_EMAIL environment variable.
    if not text and email:
        text = _submit_gate(email)

    if not text:
        raise FetchError(CORPUS_GATE_HELP.format(dest=dest))

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text, encoding="utf-8", newline="\n")
    segments = sum(1 for line in text.splitlines() if line.startswith("("))
    return f"wrote  {dest.name} ({segments:,} segments)"


LICENCES = """
Licence notices (also shown in the app footer and the README):
  * Quran text (C) Tanzil project, https://tanzil.net - free for
    non-commercial use, and the text must not be modified.
  * Morphology (C) Kais Dukes, https://corpus.quran.com - GNU GPL.
  * Sura metadata (C) Tanzil.info - CC-BY.
""".strip()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--force", action="store_true", help="re-fetch existing files")
    ap.add_argument(
        "--email",
        default=os.environ.get("QURAN_CORPUS_EMAIL"),
        help=(
            "contact address to post to the corpus.quran.com download form. "
            "Nothing is sent unless you pass this flag or set "
            "QURAN_CORPUS_EMAIL yourself."
        ),
    )
    ap.add_argument(
        "--only",
        choices=["tanzil", "corpus", "metadata"],
        help="fetch just one of the two files",
    )
    args = ap.parse_args(argv)

    jobs: list[tuple[str, object, Path]] = []
    if args.only in (None, "tanzil"):
        jobs.append(("Tanzil Quran text", fetch_tanzil, cfg.TANZIL_FILE))
    if args.only in (None, "metadata"):
        jobs.append(("Sura metadata", fetch_metadata, cfg.METADATA_FILE))
    if args.only in (None, "corpus"):
        jobs.append(("Quranic Arabic Corpus", fetch_corpus, cfg.MORPHOLOGY_FILE))

    failed = False
    for label, fn, dest in jobs:
        print(f"-> {label}")
        try:
            if fn is fetch_corpus:
                print("   " + fetch_corpus(dest, args.force, args.email))
            elif fn is fetch_metadata:
                print("   " + fetch_metadata(dest, args.force))
            else:
                print("   " + fetch_tanzil(dest, args.force))
        except FetchError as exc:
            failed = True
            print(f"   FAILED: {exc}", file=sys.stderr)

    print()
    print(LICENCES)
    if failed:
        print("\nSome files are missing - the build will refuse to run.", file=sys.stderr)
        return 1
    print(f"\nRaw data is in {cfg.RAW_DIR}. Next: python -m pipeline.build")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
