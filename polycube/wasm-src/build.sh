#!/bin/sh
# Rebuilds ../web/ai-wasm.js from nn.c. Needs clang with the wasm32 target (e.g. emsdk's):
#   CLANG=~/build/emsdk/upstream/bin/clang ./build.sh
set -e
cd "$(dirname "$0")"
CLANG=${CLANG:-clang}
"$CLANG" --target=wasm32 -O3 -msimd128 -mbulk-memory -ffp-contract=off -nostdlib -ffreestanding \
  -fuse-ld="$(dirname "$(command -v "$CLANG")")/wasm-ld" \
  -Wl,--no-entry -Wl,--strip-all -Wl,--export=__heap_base -z stack-size=16384 -o nn.wasm nn.c
python3 embed.py
rm nn.wasm
