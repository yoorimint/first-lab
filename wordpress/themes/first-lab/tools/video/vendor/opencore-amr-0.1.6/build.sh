#!/bin/sh
# 필요한 것: pip install ziglang, opencore-amr 0.1.6 소스(데비안·우분투 저장소의 opencore-amr_0.1.6.orig.tar.gz)를 푼 폴더
# 쓰임: ZIG="python3 -m ziglang" sh build.sh <소스 폴더>
Z="${ZIG:-python3 -m ziglang}"; S="$1"; G=$S/opencore/codecs_v2/audio/gsm_amr
list() { sed -n "/_la_SOURCES/,/^\$/p" "$S/$1/Makefile.am" | grep -oE '\$\((DEC|COMMON)_SRC_DIR\)/[a-z0-9_]+\.cpp' | sort -u | sed "s#\$(DEC_SRC_DIR)#$2#;s#\$(COMMON_SRC_DIR)#$G/amr_nb/common/src#"; }
flags="-target wasm32-wasi -mexec-model=reactor -Oz -flto -fno-exceptions -fno-rtti -std=c++11 -fno-sanitize=undefined -w -I$S/oscl -I$S/amrnb -I$S/amrwb -I$G/common/dec/include"
nb="-DDISABLE_AMRNB_ENCODER -I$G/amr_nb/dec/src -I$G/amr_nb/common/include -I$G/amr_nb/dec/include -I$G/amr_nb/enc/src"
wb="-I$G/amr_wb/dec/src -I$G/amr_wb/dec/include"
mkdir -p obj && rm -f obj/*.o
for f in $S/amrnb/wrapper.cpp $(list amrnb "$G/amr_nb/dec/src"); do $Z c++ $flags $nb -c "$f" -o "obj/nb-$(basename "$f").o" || exit 1; done
for f in $S/amrwb/wrapper.cpp $(list amrwb "$G/amr_wb/dec/src"); do $Z c++ $flags $wb -c "$f" -o "obj/wb-$(basename "$f").o" || exit 1; done
$Z c++ $flags -Wl,--strip-all -o amr.wasm "$(dirname "$0")/api.cpp" obj/*.o
