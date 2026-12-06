#!/usr/bin/env bash
# Downloads the free FreeDict English-Hindi dictionary (GPL-2.0-or-later), verifies its checksum and extracts
# eng-hin.tei. Then import it with the API's CLI (API stopped) or the admin "Content" tab (API running):
#   ./get-freedict.sh /opt/seekho/freedict
#   cd <api publish folder> && ./EnglishLearning.API import-freedict /opt/seekho/freedict/eng-hin/eng-hin.tei
set -euo pipefail
OUT="${1:-$(dirname "$0")/freedict}"
URL="https://download.freedict.org/dictionaries/eng-hin/1.6/freedict-eng-hin-1.6.src.tar.xz"
SHA512="3e2d30fa5b7bdb67f076362113491f87c119ca6b1542f455aec69411dafe3003e80ab1775a9df188ecaae3373a8ec61a61e93c05eace31844493c467b6f22ec4"

mkdir -p "$OUT"
ARCHIVE="$OUT/freedict-eng-hin-1.6.src.tar.xz"
echo "Downloading $URL"
curl -fsSL "$URL" -o "$ARCHIVE"
echo "$SHA512  $ARCHIVE" | sha512sum -c - || { rm -f "$ARCHIVE"; echo "Checksum mismatch" >&2; exit 1; }
tar -xJf "$ARCHIVE" -C "$OUT"
test -f "$OUT/eng-hin/eng-hin.tei"
echo "Ready: $OUT/eng-hin/eng-hin.tei"
echo "Licence: GPL-2.0-or-later (see $OUT/eng-hin/COPYING). The portal shows this attribution on the dictionary's Sources page."
