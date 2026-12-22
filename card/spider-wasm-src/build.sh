#!/bin/sh
# Rebuilds ../spider-wasm.js from spider.c. Needs clang with the wasm32 target (e.g. emsdk's):
#   CLANG=~/build/emsdk/upstream/bin/clang ./build.sh
# After any change run the differential test: node difftest.js ..
set -e
cd "$(dirname "$0")"
CLANG=${CLANG:-clang}
"$CLANG" --target=wasm32 -O3 -ffp-contract=off -nostdlib -ffreestanding -mbulk-memory \
  -fuse-ld="$(dirname "$(command -v "$CLANG")")/wasm-ld" \
  -Wl,--no-entry -Wl,--strip-all -z stack-size=16384 -o spider.wasm spider.c
python3 embed.py
