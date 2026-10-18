#!/bin/bash
# Regenerates every custom product page screenshot from the app mirror into docs/app-store/custom-product-pages.
# Needs Google Chrome and Python 3 with Pillow. Usage: scripts/app-store-pages/make.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
work="$root/.context/app-store-pages"; docs="$root/docs/app-store/custom-product-pages"
python3 "$here/build-mirror.py"
rm -rf "$work/raw" "$work/out"
while IFS='|' read -r name route; do echo "en|$name|$route"; echo "fr|$name|$route"; done < "$here/shots.txt" \
    | xargs -P 6 -I{} bash -c 'IFS="|" read -r l n r <<< "{}"; "'"$here"'/capture.sh" "$l" "$n" "$r"' >/dev/null
for f in "$work"/raw/fr/*.missing; do echo "$(basename "$f" .missing): $(cat "$f")"; done > "$work/fr-missing.txt"
python3 "$here/compose.py" >/dev/null
ls "$work"/out/*/*/*.html | xargs -P 6 -n 1 "$here/render.sh" >/dev/null
for dir in "$work"/out/*/*; do
    page=$(basename "$(dirname "$dir")"); lang=$(basename "$dir")
    for size in 1320 1206; do
        dest="$docs/$page/$lang/$size"; rm -rf "$dest"; mkdir -p "$dest"
        for f in "$dir"/*-$size.jpg; do cp "$f" "$dest/$(basename "$f" -$size.jpg).jpg"; done
    done
done
python3 "$here/gallery.py" >/dev/null
echo "Done. Untranslated French text per screen: $work/fr-missing.txt"
