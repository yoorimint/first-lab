// SCNet (small) 계산기: 소리 그림(주파수 x 시간) → 목소리 그림. 라이브러리 없이 WebAssembly SIMD 로 돎.
// 모든 층을 행렬 곱 하나(mul)로 풂. 그림의 순서는 늘 [주파수][시간][채널].
// 짓기: build.sh   가중치 만들기: export.py   검사: tests/test_mr_tool.mjs
#include <wasm_simd128.h>
#ifdef RELAXED // 곱하고 더하기를 한 번에 (지원하는 브라우저만)
#define MADD(a, b, c) wasm_f32x4_relaxed_madd(a, b, c)
#else
#define MADD(a, b, c) wasm_f32x4_add(wasm_f32x4_mul(a, b), c)
#endif
#define API(name) __attribute__((export_name(#name)))
__attribute__((import_module("page"), import_name("tick"))) void tick(float done); // 얼마나 했는지 (0~1) 알림
#define EACH(i, n) for (int i = 0; i < (n); i += 1)
#define LOAD wasm_v128_load
#define SAVE wasm_v128_store
#define ALL wasm_f32x4_splat
typedef v128_t four;

enum { BINS = 2049, TIME = 476, HALF = TIME / 2 + 1, IN = 4, DEPTH = 3, LAYERS = 6, BANDS = 3, PANEL = 8 };
static const int WIDTH[DEPTH + 1] = {IN, 32, 64, 128}, STRIDE[BANDS] = {1, 4, 16}, KERNEL[BANDS] = {3, 4, 16}, BLOCKS[BANDS] = {3, 2, 1};

/* ---------- 메모리: 앞에서부터 떼어 주고, 다 쓰면 표시한 곳까지 되돌림 ---------- */
extern unsigned char __heap_base;
static unsigned long top;
static void *take(unsigned long bytes) {
  if (!top) top = (unsigned long)&__heap_base;
  unsigned long at = (top + 63) & ~63ul;
  top = at + bytes;
  long lack = (long)top - (long)(__builtin_wasm_memory_size(0) << 16);
  if (lack > 0 && __builtin_wasm_memory_grow(0, (lack + 65535) >> 16) == (unsigned long)-1) __builtin_trap();
  return (void *)at;
}
static float *floats(long n) { return take(n * sizeof(float)); }
static void clear(float *x, long n) { __builtin_memset(x, 0, n * sizeof(float)); }
static void copy(float *to, const float *from, long n) { __builtin_memcpy(to, from, n * sizeof(float)); }

/* ---------- 행렬 곱 ---------- */
typedef struct { int k, n; float *p, *bias; } Mat; // k x n 을 PANEL 열씩 묶어 둔 것

static void pack(Mat *m, const float *b, int ldb) {
  float *to = m->p;
  for (int j = 0; j < m->n; j += PANEL) EACH(i, m->k) EACH(c, PANEL) *to++ = j + c < m->n ? b[i * ldb + j + c] : 0;
}

static inline __attribute__((always_inline)) void tile(int rows, int k, const float *a, int lda, const float *p, float *out, int ldo) {
  four lo[6], hi[6];
  EACH(r, rows) lo[r] = hi[r] = ALL(0);
  EACH(i, k) {
    four b0 = LOAD(p + i * PANEL), b1 = LOAD(p + i * PANEL + 4);
    EACH(r, rows) { four v = wasm_v128_load32_splat(a + r * lda + i); lo[r] = MADD(v, b0, lo[r]); hi[r] = MADD(v, b1, hi[r]); }
  }
  EACH(r, rows) { SAVE(out + r * ldo, lo[r]); SAVE(out + r * ldo + 4, hi[r]); }
}
static void tiles(int rows, int k, const float *a, int lda, const float *p, float *out) {
  switch (rows) {
    case 6: tile(6, k, a, lda, p, out, PANEL); break;
    case 5: tile(5, k, a, lda, p, out, PANEL); break;
    case 4: tile(4, k, a, lda, p, out, PANEL); break;
    case 3: tile(3, k, a, lda, p, out, PANEL); break;
    case 2: tile(2, k, a, lda, p, out, PANEL); break;
    default: tile(1, k, a, lda, p, out, PANEL);
  }
}
/** c = a x b (add 면 더함). a 의 줄은 lda, c 의 줄은 ldc 씩 떨어져 있음 */
static void mul(int m, const float *a, int lda, const Mat *b, float *c, int ldc, int add) {
  float part[6 * PANEL];
  for (int j = 0; j < b->n; j += PANEL) {
    int wide = b->n - j < PANEL ? b->n - j : PANEL;
    for (int i = 0; i < m; i += 6) {
      int rows = m - i < 6 ? m - i : 6;
      tiles(rows, b->k, a + (long)i * lda, lda, b->p + (long)j * b->k, part);
      EACH(r, rows) {
        float *to = c + (long)(i + r) * ldc + j;
        if (wide == PANEL && add) { SAVE(to, wasm_f32x4_add(LOAD(to), LOAD(part + r * PANEL))); SAVE(to + 4, wasm_f32x4_add(LOAD(to + 4), LOAD(part + r * PANEL + 4))); }
        else EACH(q, wide) to[q] = part[r * PANEL + q] + (add ? to[q] : 0);
      }
    }
  }
}
static void plus(float *x, long rows, int n, const float *bias) { EACH(r, rows) EACH(i, n) x[r * n + i] += bias[i]; }

/* ---------- 가중치 읽기: 열마다 크기 하나 + 8비트 정수 ---------- */
static const unsigned char *file;
static float *numbers(int n) { float *x = floats(n); copy(x, (const float *)file, n); file += n * 4; return x; }
static Mat matrix(int k, int n, int biased) {
  Mat m = {k, n, floats((long)k * ((n + PANEL - 1) / PANEL * PANEL)), 0};
  unsigned long mark = top;
  float *scale = numbers(n), *b = floats((long)k * n);
  const signed char *q = (const signed char *)file;
  EACH(i, k) EACH(j, n) b[i * n + j] = q[(long)i * n + j] * scale[j];
  file += ((long)k * n + 3) & ~3l;
  pack(&m, b, n);
  top = mark;
  if (biased) m.bias = numbers(n);
  return m;
}

/* ---------- 8비트 행렬 곱: 기억하는 층(계산의 2/3)에 씀 ---------- */
#ifdef RELAXED
// 값은 줄마다 크기 하나 + 7비트(0~127, 64 가 0), 가중치는 열마다 크기 하나 + 8비트. 넷씩 한 번에 곱해 더함
enum { ZERO = 64 };
typedef struct { int k, n; signed char *p; float *scale, *zero, *bias; } Small;
typedef struct { unsigned char *q; float *scale; int n; } Bytes;

static Small small(int k, int n, int biased) {
  Small m = {k, n, take((long)k * n), numbers(n), floats(n), 0};
  const signed char *q = (const signed char *)file; signed char *to = m.p;
  for (int j = 0; j < n; j += PANEL) for (int i = 0; i < k; i += 4) EACH(c, PANEL) EACH(z, 4) *to++ = q[(long)(i + z) * n + j + c];
  EACH(j, n) { int sum = 0; EACH(i, k) sum += q[(long)i * n + j]; m.zero[j] = (float)(sum * ZERO); }
  file += (long)k * n;
  if (biased) m.bias = numbers(n);
  return m;
}
static Bytes bytes(long rows, int n) { Bytes b = {take(rows * n), floats(rows), n}; return b; }
static void round_row(const float *x, Bytes *to, long row) {
  four most = ALL(1e-9f);
  for (int i = 0; i < to->n; i += 4) most = wasm_f32x4_max(most, wasm_f32x4_abs(LOAD(x + i)));
  most = wasm_f32x4_max(most, wasm_i32x4_shuffle(most, most, 2, 3, 0, 1)); most = wasm_f32x4_max(most, wasm_i32x4_shuffle(most, most, 1, 0, 3, 2));
  float scale = wasm_f32x4_extract_lane(most, 0) / 63; four one = ALL(1 / scale), mid = wasm_i32x4_splat(ZERO);
  unsigned char *q = to->q + row * to->n; to->scale[row] = scale;
#define PART(o) wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(LOAD(x + i + o), one))), mid)
  for (int i = 0; i < to->n; i += 16) SAVE(q + i, wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(PART(0), PART(4)), wasm_i16x8_narrow_i32x4(PART(8), PART(12))));
}
static inline __attribute__((always_inline)) void small_tile(int rows, const Small *m, int j, const Bytes *a, long row, float *c, int ldc, int add) {
  four lo[6], hi[6]; const signed char *p = m->p + (long)j * m->k;
  EACH(r, rows) lo[r] = hi[r] = ALL(0);
  for (int i = 0; i < m->k; i += 4) {
    four b0 = LOAD(p + i * PANEL), b1 = LOAD(p + i * PANEL + 16);
    EACH(r, rows) { four v = wasm_v128_load32_splat(a->q + (row + r) * a->n + i); lo[r] = wasm_i32x4_relaxed_dot_i8x16_i7x16_add(b0, v, lo[r]); hi[r] = wasm_i32x4_relaxed_dot_i8x16_i7x16_add(b1, v, hi[r]); }
  }
  EACH(r, rows) {
    float *to = c + (long)r * ldc + j; four s = ALL(a->scale[row + r]);
#define REAL(acc, o) wasm_f32x4_mul(wasm_f32x4_mul(wasm_f32x4_sub(wasm_f32x4_convert_i32x4(acc), LOAD(m->zero + j + o)), LOAD(m->scale + j + o)), s)
    four x = REAL(lo[r], 0), y = REAL(hi[r], 4);
    if (add) { x = wasm_f32x4_add(x, LOAD(to)); y = wasm_f32x4_add(y, LOAD(to + 4)); }
    SAVE(to, x); SAVE(to + 4, y);
  }
}
static void small_mul(int rows, const Bytes *a, long row, const Small *m, float *c, int ldc, int add) {
  for (int j = 0; j < m->n; j += PANEL) {
    int r = 0;
    for (; r + 6 <= rows; r += 6) small_tile(6, m, j, a, row + r, c + (long)r * ldc, ldc, add);
    for (; r < rows; r += 1) small_tile(1, m, j, a, row + r, c + (long)r * ldc, ldc, add);
  }
}
#else
// 위 명령을 모르는 브라우저: 같은 이름으로 보통 곱셈
typedef Mat Small;
typedef struct { float *q; int n; } Bytes;
static Small small(int k, int n, int biased) { return matrix(k, n, biased); }
static Bytes bytes(long rows, int n) { Bytes b = {floats(rows * n), n}; return b; }
static void round_row(const float *x, Bytes *to, long row) { copy(to->q + row * to->n, x, to->n); }
static void small_mul(int rows, const Bytes *a, long row, const Small *m, float *c, int ldc, int add) { mul(rows, a->q + row * a->n, a->n, m, c, ldc, add); }
#endif

/* ---------- 곡선 ---------- */
static inline four curve_exp(four x) {
  x = wasm_f32x4_max(ALL(-87), wasm_f32x4_min(ALL(88), x));
  four n = wasm_f32x4_nearest(wasm_f32x4_mul(x, ALL(1.44269504f)));
  four r = MADD(n, ALL(-1.42860677e-6f), MADD(n, ALL(-0.693145752f), x));
  four y = MADD(ALL(1.f / 720), r, ALL(1.f / 120));
  y = MADD(y, r, ALL(1.f / 24)); y = MADD(y, r, ALL(1.f / 6)); y = MADD(y, r, ALL(.5f)); y = MADD(y, r, ALL(1)); y = MADD(y, r, ALL(1));
  return wasm_f32x4_mul(y, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_splat(127)), 23));
}
static inline four sigmoid(four x) { return wasm_f32x4_div(ALL(1), wasm_f32x4_add(ALL(1), curve_exp(wasm_f32x4_neg(x)))); }
static inline four tanh4(four x) { return wasm_f32x4_sub(ALL(1), wasm_f32x4_div(ALL(2), wasm_f32x4_add(ALL(1), curve_exp(wasm_f32x4_add(x, x))))); }
static inline four gelu4(four x) { // x/2 (1 + erf(x/√2)), erf 는 Abramowitz-Stegun 7.1.26
  four z = wasm_f32x4_mul(wasm_f32x4_abs(x), ALL(.70710678f)), t = wasm_f32x4_div(ALL(1), MADD(z, ALL(.3275911f), ALL(1)));
  four y = MADD(ALL(1.061405429f), t, ALL(-1.453152027f));
  y = MADD(y, t, ALL(1.421413741f)); y = MADD(y, t, ALL(-.284496736f)); y = MADD(y, t, ALL(.254829592f));
  four erf = wasm_f32x4_sub(ALL(1), wasm_f32x4_mul(wasm_f32x4_mul(y, t), curve_exp(wasm_f32x4_neg(wasm_f32x4_mul(z, z)))));
  erf = wasm_v128_or(erf, wasm_v128_and(x, wasm_i32x4_splat(0x80000000)));
  return wasm_f32x4_mul(wasm_f32x4_mul(x, ALL(.5f)), wasm_f32x4_add(ALL(1), erf));
}
#define MAP(name, expr) static void name(float *v, long n) { for (long i = 0; i < n; i += 4) { four x = LOAD(v + i); SAVE(v + i, expr); } }
MAP(gelu, gelu4(x))
MAP(swish, wasm_f32x4_mul(x, sigmoid(x)))
/** 앞 절반에 뒤 절반의 문을 곱해 채널을 반으로 */
static void gate(const float *x, long rows, int n, float *out) {
  EACH(r, rows) for (int i = 0; i < n; i += 4) SAVE(out + r * n + i, wasm_f32x4_mul(LOAD(x + r * 2 * n + i), sigmoid(LOAD(x + r * 2 * n + n + i))));
}

/* ---------- 고르기 (GroupNorm 1묶음) ---------- */
typedef struct { float *scale, *shift; } Norm;
static Norm norm_of(int n) { Norm m; m.scale = numbers(n); m.shift = numbers(n); return m; }
static void normal(float *x, long rows, int n, const Norm *m) {
  double sum = 0, square = 0;
  EACH(r, rows) { // 줄마다 더해 두었다가 합쳐 오차를 줄임
    four s = ALL(0), q = ALL(0);
    for (int i = 0; i < n; i += 4) { four v = LOAD(x + r * n + i); s = wasm_f32x4_add(s, v); q = MADD(v, v, q); }
    EACH(i, 4) { sum += ((float *)&s)[i]; square += ((float *)&q)[i]; }
  }
  double count = (double)rows * n, mean = sum / count;
  float one = 1 / __builtin_sqrtf((float)(square / count - mean * mean) + 1e-5f), mid = (float)mean;
  EACH(r, rows) for (int i = 0; i < n; i += 4) {
    four v = wasm_f32x4_mul(wasm_f32x4_sub(LOAD(x + r * n + i), ALL(mid)), ALL(one));
    SAVE(x + r * n + i, MADD(v, LOAD(m->scale + i), LOAD(m->shift + i)));
  }
}

/* ---------- 합성곱 ---------- */
/** 시간으로 3칸 보는 합성곱. x 앞뒤로 한 칸씩 빈칸을 두어 옆 칸까지 이어진 줄로 곱함 */
static void slide(const float *x, int n, const Mat *w, float *out, int add) {
  unsigned long mark = top;
  float *wide = floats((long)(TIME + 2) * n);
  clear(wide, n); copy(wide + n, x, (long)TIME * n); clear(wide + (long)(TIME + 1) * n, n);
  mul(TIME, wide, n, w, out, w->n, add);
  top = mark;
}
typedef struct { Mat near[3]; } Square; // 3x3: 위·가운데·아래 주파수마다 slide
static Square square_of(int in, int out) { Square s; EACH(i, 3) s.near[i] = matrix(3 * in, out, i == 2); return s; }
/** f 번째 주파수 한 줄 */
static void square(const float *x, int rows, int f, int n, const Square *s, float *to) {
  int wide = s->near[0].n;
  clear(to, (long)TIME * wide);
  EACH(i, 3) if (f + i > 0 && f + i <= rows) slide(x + (long)(f + i - 1) * TIME * n, n, &s->near[i], to, 1);
  plus(to, TIME, wide, s->near[2].bias);
}
typedef struct { Mat w[16]; int kernel, stride; } Comb; // 주파수로만 보는 합성곱
static Comb comb_of(int in, int out, int band) { Comb c = {.kernel = KERNEL[band], .stride = STRIDE[band]}; EACH(i, c.kernel) c.w[i] = matrix(in, out, i == c.kernel - 1); return c; }

typedef struct { Norm before; Mat open; float *each, *eachBias; Norm mid; Mat close; } Block;
static Block block_of(int n) {
  Block b; int h = n / 4;
  b.before = norm_of(n); b.open = matrix(3 * n, 2 * h, 1); b.each = numbers(3 * h); b.eachBias = numbers(h); b.mid = norm_of(h); b.close = matrix(h, n, 1);
  return b;
}
static void block(float *x, int n, const Block *b) { // 주파수 한 줄
  unsigned long mark = top; int h = n / 4;
  float *y = floats((long)TIME * n), *two = floats((long)TIME * 2 * h), *z = floats((long)TIME * h), *w = floats((long)TIME * h);
  copy(y, x, (long)TIME * n); normal(y, TIME, n, &b->before);
  slide(y, n, &b->open, two, 0); plus(two, TIME, 2 * h, b->open.bias); gate(two, TIME, h, z);
  EACH(t, TIME) for (int i = 0; i < h; i += 4) {
    four v = MADD(LOAD(z + t * h + i), LOAD(b->each + h + i), LOAD(b->eachBias + i));
    if (t) v = MADD(LOAD(z + (t - 1) * h + i), LOAD(b->each + i), v);
    if (t + 1 < TIME) v = MADD(LOAD(z + (t + 1) * h + i), LOAD(b->each + 2 * h + i), v);
    SAVE(w + t * h + i, v);
  }
  normal(w, TIME, h, &b->mid); swish(w, (long)TIME * h);
  mul(TIME, w, h, &b->close, y, n, 0); plus(y, TIME, n, b->close.bias);
  for (long i = 0; i < (long)TIME * n; i += 4) SAVE(x + i, wasm_f32x4_add(LOAD(x + i), LOAD(y + i)));
  top = mark;
}

/* ---------- 줄이기·늘리기 ---------- */
typedef struct { Comb comb[BANDS]; Block blocks[BANDS][3]; Square mix; } Down;
typedef struct { Square mix; Comb comb[BANDS]; } Up;
typedef struct { int from[BANDS + 1], small[BANDS + 1]; } Cut; // 주파수를 셋으로 나눈 자리: 줄이기 전, 줄인 뒤
static Cut cut_of(int rows) {
  int low = (int)__builtin_ceil(rows * .175), mid = (int)__builtin_ceil(rows * (.175 + .392));
  Cut c = {{0, low, mid, rows}, {0}};
  EACH(b, BANDS) { int n = c.from[b + 1] - c.from[b]; c.small[b + 1] = c.small[b] + (n + STRIDE[b] - 1) / STRIDE[b]; }
  return c;
}
static void shrink(const float *x, int in, int n, const Cut *c, Down *d, float *out) {
  EACH(b, BANDS) {
    const Comb *m = &d->comb[b]; int rows = c->from[b + 1] - c->from[b];
    int pad = m->stride == 1 ? m->kernel - 1 : (m->stride - rows % m->stride) % m->stride, first = pad / 2;
    EACH(f, c->small[b + 1] - c->small[b]) {
      float *to = out + (long)(c->small[b] + f) * TIME * n;
      clear(to, (long)TIME * n);
      EACH(i, m->kernel) { int at = f * m->stride + i - first; if (at >= 0 && at < rows) mul(TIME, x + (long)(c->from[b] + at) * TIME * in, in, &m->w[i], to, n, 1); }
      plus(to, TIME, n, m->w[m->kernel - 1].bias);
      EACH(i, BLOCKS[b]) block(to, n, &d->blocks[b][i]);
      gelu(to, (long)TIME * n);
    }
  }
}
static void grow(const float *x, int in, int n, const Cut *c, Up *u, float *out) {
  clear(out, (long)c->from[BANDS] * TIME * n);
  EACH(b, BANDS) {
    const Comb *m = &u->comb[b]; int rows = c->from[b + 1] - c->from[b], small = c->small[b + 1] - c->small[b];
    int extra = (small - 1) * m->stride + m->kernel - rows, first = (extra < 0 ? -extra : extra) / 2;
    EACH(f, small) EACH(i, m->kernel) {
      int at = f * m->stride + i - first;
      if (at >= 0 && at < rows) mul(TIME, x + (long)(c->small[b] + f) * TIME * in, in, &m->w[i], out + (long)(c->from[b] + at) * TIME * n, n, 1);
    }
    EACH(f, rows) plus(out + (long)(c->from[b] + f) * TIME * n, TIME, n, m->w[m->kernel - 1].bias);
  }
}

/* ---------- 앞뒤를 기억하며 보기 (양쪽 LSTM) ---------- */
typedef struct { Norm norm; Small in[2], back[2], out[2]; } Memory;
static Memory memory_of(int n) {
  Memory m; m.norm = norm_of(n);
  EACH(d, 2) { m.in[d] = small(n, 4 * n, 1); m.back[d] = small(n, 4 * n, 0); }
  EACH(d, 2) m.out[d] = small(n, n, d);
  return m;
}
/** x: [걸음][줄][n]. 앞에서부터 본 것과 뒤에서부터 본 것을 합쳐 out 에 더함. out 은 더 넓은 배열이어도 됨 (걸음 step, 줄 row 만큼 떨어짐) */
static void remember(const float *x, int steps, int rows, int n, const Memory *m, float *out, long step, long row) {
  unsigned long mark = top;
  float *cell = floats((long)rows * n), *gates = floats((long)rows * 4 * n), *seen = floats(n), *sum = floats((long)rows * n);
  Bytes in = bytes((long)steps * rows, n), now = bytes(rows, n);
  EACH(i, steps * rows) round_row(x + (long)i * n, &in, i);
  EACH(d, 2) {
    const float *bias = m->in[d].bias, *last = m->out[1].bias;
    clear(cell, (long)rows * n);
    EACH(s, steps) {
      int at = d ? steps - 1 - s : s;
      small_mul(rows, &in, (long)at * rows, &m->in[d], gates, 4 * n, 0);
      if (s) small_mul(rows, &now, 0, &m->back[d], gates, 4 * n, 1);
      EACH(r, rows) {
        const float *g = gates + (long)r * 4 * n; float *c = cell + (long)r * n;
        for (int i = 0; i < n; i += 4) {
#define GATE(q) wasm_f32x4_add(LOAD(g + (q) * n + i), LOAD(bias + (q) * n + i))
          four kept = MADD(sigmoid(GATE(1)), LOAD(c + i), wasm_f32x4_mul(sigmoid(GATE(0)), tanh4(GATE(2))));
          SAVE(c + i, kept);
          SAVE(seen + i, wasm_f32x4_mul(sigmoid(GATE(3)), tanh4(kept)));
        }
        round_row(seen, &now, r);
      }
      small_mul(rows, &now, 0, &m->out[d], sum, n, 0);
      EACH(r, rows) {
        float *to = out + at * step + r * row; const float *from = sum + (long)r * n;
        for (int i = 0; i < n; i += 4) { four v = wasm_f32x4_add(LOAD(to + i), LOAD(from + i)); SAVE(to + i, d ? wasm_f32x4_add(v, LOAD(last + i)) : v); }
      }
    }
  }
  top = mark;
}
/** 주파수로 한 번, 시간으로 한 번 */
static void look(float *x, int rows, int time, int n, const Memory *m) {
  unsigned long mark = top; long all = (long)rows * time * n;
  float *y = floats(all);
  copy(y, x, all); normal(y, (long)rows * time, n, &m[0].norm);
  remember(y, rows, time, n, &m[0], x, (long)time * n, n);
  EACH(t, time) EACH(f, rows) copy(y + ((long)t * rows + f) * n, x + ((long)f * time + t) * n, n);
  normal(y, (long)rows * time, n, &m[1].norm);
  remember(y, time, rows, n, &m[1], x, n, (long)time * n);
  top = mark;
}

/* ---------- 시간을 물결로, 물결을 시간으로 ---------- */
static float *waves; // [시간][물결] 의 cos, sin (자바스크립트가 채움): 앞 절반 cos, 뒤 절반 sin
static float *turn;  // 위와 같되 [물결][시간]
static void ripple(const float *x, int rows, int n, int back, float *out) {
  unsigned long mark = top; int from = back ? HALF : TIME, to = back ? TIME : HALF; long half = (long)TIME * HALF;
  Mat m = {from, n, floats((long)from * n), 0};
  EACH(f, rows) {
    if (!back) {
      pack(&m, x + (long)f * TIME * n, n);
      EACH(p, 2) mul(to, turn + p * half, TIME, &m, out + (long)f * HALF * 2 * n + p * n, 2 * n, 0);
    } else EACH(p, 2) { pack(&m, x + (long)f * HALF * 2 * n + p * n, 2 * n); mul(to, waves + p * half, HALF, &m, out + (long)f * TIME * n, n, p); }
  }
  top = mark;
}

/* ---------- 전체 ---------- */
static Down down[DEPTH]; static Up up[DEPTH]; static Memory memory[LAYERS][2];
static float *input, *output; static unsigned long ready;

API(room) void *room(int bytes) { return take(bytes); }
API(waves) float *wave_room(void) { waves = floats(2l * TIME * HALF); turn = floats(2l * TIME * HALF); return waves; }
API(load) void load(const unsigned char *weights) {
  file = weights;
  EACH(p, 2) EACH(t, TIME) EACH(k, HALF) turn[(long)p * TIME * HALF + k * TIME + t] = waves[(long)p * TIME * HALF + t * HALF + k] / (k == 0 || k == HALF - 1 ? 1 : 2);
  EACH(d, DEPTH) {
    int in = WIDTH[d], n = WIDTH[d + 1];
    EACH(b, BANDS) down[d].comb[b] = comb_of(in, n, b);
    EACH(b, BANDS) EACH(i, BLOCKS[b]) down[d].blocks[b][i] = block_of(n);
    down[d].mix = square_of(n, n);
  }
  EACH(l, LAYERS) EACH(w, 2) memory[l][w] = memory_of(WIDTH[DEPTH] * (l % 2 ? 2 : 1));
  EACH(d, DEPTH) { int n = WIDTH[DEPTH - d]; up[d].mix = square_of(n, 2 * n); EACH(b, BANDS) up[d].comb[b] = comb_of(n, WIDTH[DEPTH - d - 1], b); }
  input = floats((long)BINS * TIME * IN); output = floats((long)BINS * TIME * IN);
  ready = top;
}
API(input) float *input_at(void) { return input; }
API(output) float *output_at(void) { return output; }

API(run) void run(void) {
  top = ready;
  Cut cuts[DEPTH]; float *skip[DEPTH], *wide[DEPTH]; const float *x = input; int rows = BINS, last = WIDTH[DEPTH];
  EACH(d, DEPTH) {
    cuts[d] = cut_of(rows); int small = cuts[d].small[BANDS], n = WIDTH[d + 1];
    skip[d] = floats((long)small * TIME * n);
    shrink(x, WIDTH[d], n, &cuts[d], &down[d], skip[d]);
    float *y = floats((long)small * TIME * n);
    EACH(f, small) square(skip[d], small, f, n, &down[d].mix, y + (long)f * TIME * n);
    x = wide[d] = y; rows = small;
  }
  tick(.15f);
  float *now = (float *)x, *wave = floats((long)rows * HALF * 2 * last);
  for (int l = 0; l < LAYERS; l += 2) {
    look(now, rows, TIME, last, memory[l]);
    tick(.15f + .7f * (l + .8f) / LAYERS);
    ripple(now, rows, last, 0, wave);
    look(wave, rows, HALF, 2 * last, memory[l + 1]);
    ripple(wave, rows, last, 1, now);
    tick(.15f + .7f * (l + 2) / LAYERS);
  }
  EACH(i, DEPTH) {
    int d = DEPTH - 1 - i, n = WIDTH[d + 1], small = cuts[d].small[BANDS]; long all = (long)small * TIME * n;
    for (long q = 0; q < all; q += 4) SAVE(now + q, wasm_f32x4_add(LOAD(now + q), LOAD(skip[d] + q)));
    float *two = floats((long)TIME * 2 * n), *one = skip[d]; // 다 쓴 자리를 다시 씀
    EACH(f, small) { square(now, small, f, n, &up[i].mix, two); gate(two, TIME, n, one + (long)f * TIME * n); }
    now = d ? wide[d - 1] : output;
    grow(one, n, WIDTH[d], &cuts[d], &up[i], now);
  }
}
