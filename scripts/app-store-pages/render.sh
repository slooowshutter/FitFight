#!/bin/bash
# render.sh <html> : writes <name>-1320.jpg (1320x2868) and <name>-1206.jpg (1206x2622) next to it
f="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; b=${f%.html}
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for size in 1320x2868 1206x2622; do
    w=${size%x*}; h=${size#*x}; prof=$(mktemp -d)
    timeout 90 "$CH" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --user-data-dir="$prof" --force-device-scale-factor=1 --window-size=$w,$h --virtual-time-budget=3000 --screenshot="$b-$w.png" "file://$f" >/dev/null 2>&1
    rm -rf "$prof"
    sips -s format jpeg -s formatOptions 92 "$b-$w.png" --out "$b-$w.jpg" >/dev/null && rm "$b-$w.png"
done
echo "$b"
