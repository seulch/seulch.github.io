#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
dst="$PWD/art/irradiance.webp"
mobile="$PWD/art/irradiance-mobile.webp"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
c++ -std=c++17 -O3 -ffast-math -pthread tools/irradiance.cpp -o "$temp/bake"
node tools/street-probes.mjs > "$temp/lights"
cd "$temp"
./bake < lights
cwebp -quiet -q 84 -alpha_q 50 -m 5 irradiance.pam -o field.webp
cp field.webp "$dst.tmp"
mv "$dst.tmp" "$dst"
cwebp -quiet -resize 1620 1110 -q 86 -alpha_q 55 -m 5 irradiance.pam -o mobile.webp
cp mobile.webp "$mobile.tmp"
mv "$mobile.tmp" "$mobile"
