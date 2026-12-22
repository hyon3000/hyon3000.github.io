#!/bin/sh
# Rebuilds ../mine3d-wasm.js from mine3d_core.cpp. Needs clang with the wasm32 target (e.g. emsdk's):
#   CLANG=~/build/emsdk/upstream/bin/clang++ ./build.sh
# After any change run the differential test: node difftest.js ..
set -e
cd "$(dirname "$0")"
CLANG=${CLANG:-clang++}
"$CLANG" --target=wasm32 -O3 -std=c++17 -nostdlib -ffreestanding -fno-exceptions -fno-rtti -mbulk-memory \
  -fuse-ld="$(dirname "$(command -v "$CLANG")")/wasm-ld" \
  -Wl,--no-entry -Wl,--strip-all -z stack-size=16384 -o mine3d_core.wasm mine3d_core.cpp
python3 embed.py
rm mine3d_core.wasm
