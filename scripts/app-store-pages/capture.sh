#!/bin/bash
# capture.sh <lang> <name> <route>  -> raw/<lang>/<name>.png (1206x2622) and raw/<lang>/<name>.missing
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root/.context/app-store-pages"
lang=$1; name=$2; route=$3
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [ "$lang" = fr ]; then page="file://$PWD/app-fr.html"; else page="file://$PWD/app-en.html"; fi
mkdir -p raw/$lang
prof=$(mktemp -d)
timeout 90 "$CH" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$prof" --force-device-scale-factor=3 --window-size=402,874 --virtual-time-budget=6000 --screenshot="raw/$lang/$name.png" "$page?shot=1$route" >/dev/null 2>&1
if [ "$lang" = fr ]; then
    timeout 90 "$CH" --headless=new --disable-gpu --user-data-dir="$prof" --window-size=402,874 --virtual-time-budget=6000 --dump-dom "$page?shot=1$route" 2>/dev/null | grep -o '<title>FRMISSING[^<]*' | sed 's/<title>FRMISSING//' > "raw/$lang/$name.missing"
fi
rm -rf "$prof"
echo "$lang/$name done"
