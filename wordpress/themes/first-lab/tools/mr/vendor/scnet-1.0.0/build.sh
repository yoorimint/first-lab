#!/bin/sh
# 필요한 것: pip install ziglang
Z="${ZIG:-python3 -m ziglang}"
for kind in simd relaxed; do
  extra=""; [ $kind = relaxed ] && extra="-mrelaxed-simd -DRELAXED"
  $Z cc -target wasm32-freestanding -O3 -ffast-math -msimd128 $extra -nostdlib -Wl,--no-entry -Wl,--strip-all -o scnet-$kind.wasm scnet.c || exit 1
done
