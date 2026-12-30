// AMR 풀기: 프레임(20ms) 하나씩. 브라우저가 메모리에 직접 넣고 꺼냄
#include "interf_dec.h"
#include "dec_if.h"
static unsigned char in[64];
static short out[320];
extern "C" {
__attribute__((export_name("input"))) unsigned char* input() { return in; }
__attribute__((export_name("output"))) short* output() { return out; }
__attribute__((export_name("open"))) void* open_(int wide) { return wide ? D_IF_init() : Decoder_Interface_init(); }
__attribute__((export_name("close"))) void close_(void* one, int wide) { if (wide) D_IF_exit(one); else Decoder_Interface_exit(one); }
__attribute__((export_name("decode"))) void decode(void* one, int wide) { if (wide) D_IF_decode(one, in, out, 0); else Decoder_Interface_Decode(one, in, out, 0); }
}
