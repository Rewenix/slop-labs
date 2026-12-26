#!/bin/sh
# Rebuilds ../assets/crab.glb from the sculpt. Needs a C++17 compiler, Node 22+ and, once:
#   npm install --prefix /tmp/crab-tools meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
set -e
cd "$(dirname "$0")"
OUT="${OUT:-/tmp/crab-sculpt}"
TOOLS="${TOOLS:-/tmp/crab-tools}"
mkdir -p "$OUT"
c++ -O3 -march=native -ffast-math -std=c++17 -pthread crab.cpp -o "$OUT/crab"
"$OUT/crab" granules "$OUT"
"$OUT/crab" mesh "$OUT"
cp pack.mjs "$TOOLS/pack.mjs" # so that Node finds the packages installed there
node "$TOOLS/pack.mjs" "$OUT" ../assets/crab.glb
