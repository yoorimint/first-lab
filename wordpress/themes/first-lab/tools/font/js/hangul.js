// 한글 글자 → 기본 낱자(자음 14 + 모음 10)와 놓이는 자리. 좌표는 1000×1000 칸, 아래로 갈수록 큰 y

export const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
export const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
export const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
export const FIRST = 0xac00;
export const COUNT = 11172;

/** 겹낱자를 기본 낱자로 */
const SPLIT = {
  ㄲ: 'ㄱㄱ', ㄸ: 'ㄷㄷ', ㅃ: 'ㅂㅂ', ㅆ: 'ㅅㅅ', ㅉ: 'ㅈㅈ',
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
  ㅐ: 'ㅏㅣ', ㅒ: 'ㅑㅣ', ㅔ: 'ㅓㅣ', ㅖ: 'ㅕㅣ', ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅏㅣ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅓㅣ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
};
export const basics = (jamo) => [...(SPLIT[jamo] ?? jamo)];
const isFlat = (v) => 'ㅗㅛㅜㅠㅡ'.includes(v); // 자음 아래에 눕는 모음

export const isSyllable = (text) => text >= '가' && text <= '힣';

export function decompose(syllable) {
  const n = syllable.codePointAt(0) - FIRST;
  return [CHO[Math.floor(n / 588)], JUNG[Math.floor(n / 28) % 21], JONG[n % 28]];
}
export const compose = (cho, jung, jong = '') => String.fromCodePoint(FIRST + (CHO.indexOf(cho) * 21 + JUNG.indexOf(jung)) * 28 + JONG.indexOf(jong));

/** 모음의 생김새: 자음 옆(side), 아래(under), 둘 다(both) */
export function shapeOf(jung) {
  const [a, ...rest] = basics(jung);
  if (!isFlat(a)) return 'side';
  return rest.length ? 'both' : 'under';
}

/* ---------- 본보기 자리 [왼쪽, 위, 오른쪽, 아래] ---------- */
const between = ([x0, y0, x1, y1], a, b) => [x0 + (x1 - x0) * a, y0, x0 + (x1 - x0) * b, y1];
const twin = (box) => [between(box, 0, 0.46), between(box, 0.54, 1)];
const spread = (parts, box) => (parts.length === 1 ? [[parts[0], box]] : twin(box).map((b, i) => [parts[i], b]));

/** 첫소리 자리. 옆 모음의 가지가 왼쪽으로 나오면(ㅓㅕ) 좁아짐 */
function choBox(jung, tail) {
  const [a, b] = basics(jung);
  const shape = shapeOf(jung);
  if (shape === 'under') return 'ㅗㅛ'.includes(a) ? (tail ? [250, 70, 750, 330] : [240, 130, 760, 480]) : (tail ? [250, 70, 750, 350] : [240, 120, 760, 500]);
  if (shape === 'both') return tail ? [130, 80, 540, 330] : [120, 130, 550, 470];
  const wide = b ? 440 : 'ㅓㅕ'.includes(a) ? 490 : 530;
  return tail ? [110, 110, wide, 480] : [100, 200, wide, 740];
}

/** 가운뎃소리: 기본 모음마다 자리 */
function jungBoxes(jung, tail) {
  const parts = basics(jung);
  const [y0, y1] = tail ? [60, 560] : [80, 920];
  const under = (v, x0, x1) => {
    const [top, low] = tail ? [370, 520] : [540, 760];
    return { ㅗ: [x0, top, x1, low], ㅛ: [x0, top, x1, low], ㅜ: [x0, tail ? 420 : 620, x1, tail ? 570 : 880], ㅠ: [x0, tail ? 420 : 620, x1, tail ? 570 : 880], ㅡ: [x0, tail ? 470 : 720, x1, tail ? 470 : 720] }[v];
  };
  const side = (list, x0) => { // 세로 모음 (뒤에 ㅣ 가 붙을 수 있음)
    const [v, extra] = list;
    const left = 'ㅓㅕ'.includes(v);
    const stem = extra ? (left ? x0 + 130 : x0 + 80) : (left ? 760 : v === 'ㅣ' ? 740 : 680);
    const arm = extra ? (left ? 120 : 835 - stem) : 170; // ㅐ 의 가지는 뒤의 ㅣ 에 닿음
    const first = v === 'ㅣ' ? [stem, y0, stem, y1] : left ? [stem - arm, y0 + (extra ? 30 : 0), stem, y1 - (extra ? 30 : 0)] : [stem, y0 + (extra ? 30 : 0), stem + arm, y1 - (extra ? 30 : 0)];
    return extra ? [[v, first], ['ㅣ', [840, y0, 840, y1]]] : [[v, first]];
  };
  const shape = shapeOf(jung);
  if (shape === 'side') return side(parts, 560);
  if (shape === 'under') return [[parts[0], under(parts[0], 100, 900)]];
  const [flat, ...rest] = parts;
  return [[flat, under(flat, 80, rest.length > 1 ? 560 : 620)], ...side(rest, 590)];
}

function jongBox(jong, jung) {
  const top = shapeOf(jung) === 'side' ? 630 : 640;
  const flat = 'ㄴㄱㅋ'.includes(jong) ? 30 : 0;
  return basics(jong).length > 1 ? [170, top, 850, 930] : [240, top + flat, 780, 930];
}

/** 글자 하나의 짜임: [{role, jamo, parts: [[기본 낱자, 자리]…]}] */
export function layout(syllable) {
  const [cho, jung, jong] = decompose(syllable);
  const out = [
    { role: 'cho', jamo: cho, parts: spread(basics(cho), choBox(jung, !!jong)) },
    { role: 'jung', jamo: jung, parts: jungBoxes(jung, !!jong) },
  ];
  if (jong) out.push({ role: 'jong', jamo: jong, parts: spread(basics(jong), jongBox(jong, jung)) });
  return out;
}

/** 낱자만 따로 쓸 때 (ㅋㅋ, ㅠㅠ) */
export const alone = (jamo) => (JUNG.includes(jamo)
  ? { role: 'jung', jamo, parts: jungBoxes(jamo, false) }
  : { role: 'cho', jamo, parts: spread(basics(jamo), [230, 260, 770, 790]) });

/* ---------- 본보기 획 (0~1 칸) ---------- */
const round = (cx, cy, rx, ry, n = 20) => Array.from({ length: n + 1 }, (_, i) => [cx - rx * Math.sin((i / n) * 2 * Math.PI), cy - ry * Math.cos((i / n) * 2 * Math.PI)]);
const STROKES = {
  ㄱ: [[[0, 0.04], [1, 0], [0.9, 0.5], [0.62, 1]]],
  ㄴ: [[[0, 0], [0.02, 0.92], [1, 0.9]]],
  ㄷ: [[[0.02, 0], [0.95, 0]], [[0.02, 0], [0, 1], [1, 0.96]]],
  ㄹ: [[[0, 0], [0.95, 0], [0.93, 0.48]], [[0.02, 0.5], [0.93, 0.48]], [[0.02, 0.5], [0.02, 1], [1, 0.96]]],
  ㅁ: [[[0, 0], [0.04, 1]], [[0, 0], [1, 0], [0.96, 1]], [[0.04, 1], [0.96, 1]]],
  ㅂ: [[[0, 0], [0.04, 1]], [[1, 0], [0.96, 1]], [[0.02, 0.5], [0.98, 0.5]], [[0.04, 1], [0.96, 1]]],
  ㅅ: [[[0.52, 0], [0.4, 0.5], [0, 1]], [[0.45, 0.4], [1, 1]]],
  ㅇ: [round(0.5, 0.5, 0.5, 0.5)],
  ㅈ: [[[0.04, 0], [0.96, 0], [0.5, 0.55], [0, 1]], [[0.52, 0.5], [1, 1]]],
  ㅊ: [[[0.42, 0], [0.6, 0.1]], [[0.04, 0.28], [0.96, 0.28], [0.5, 0.66], [0, 1]], [[0.52, 0.64], [1, 1]]],
  ㅋ: [[[0, 0.04], [1, 0], [0.9, 0.5], [0.62, 1]], [[0.04, 0.46], [0.9, 0.42]]],
  ㅌ: [[[0.02, 0], [0.95, 0]], [[0.02, 0.48], [0.9, 0.48]], [[0.02, 0], [0, 1], [1, 0.96]]],
  ㅍ: [[[0.03, 0.03], [0.97, 0]], [[0.3, 0.05], [0.34, 0.95]], [[0.7, 0.05], [0.66, 0.95]], [[0, 1], [1, 0.96]]],
  ㅎ: [[[0.42, 0], [0.6, 0.08]], [[0.03, 0.27], [0.97, 0.25]], [round(0.5, 0.71, 0.36, 0.29)][0]],
  ㅏ: [[[0, 0], [0, 1]], [[0, 0.46], [1, 0.45]]],
  ㅑ: [[[0, 0], [0, 1]], [[0, 0.36], [1, 0.35]], [[0, 0.57], [1, 0.56]]],
  ㅓ: [[[0, 0.46], [1, 0.45]], [[1, 0], [1, 1]]],
  ㅕ: [[[0, 0.36], [1, 0.35]], [[0, 0.57], [1, 0.56]], [[1, 0], [1, 1]]],
  ㅗ: [[[0.5, 0], [0.5, 1]], [[0, 1], [1, 1]]],
  ㅛ: [[[0.32, 0], [0.33, 1]], [[0.66, 0], [0.65, 1]], [[0, 1], [1, 1]]],
  ㅜ: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  ㅠ: [[[0, 0], [1, 0]], [[0.35, 0], [0.3, 1]], [[0.65, 0], [0.67, 1]]],
  ㅡ: [[[0, 0.5], [1, 0.5]]],
  ㅣ: [[[0.5, 0], [0.5, 1]]],
};

/** 본보기 낱자 획을 자리에 맞춰 놓음 */
export const modelStrokes = (jamo, [x0, y0, x1, y1]) => STROKES[jamo].map((s) => s.map(([x, y]) => [x0 + x * (x1 - x0), y0 + y * (y1 - y0)]));
/** 흐리게 보여 줄 본보기 글자 */
export const modelOf = (syllable) => layout(syllable).flatMap((r) => r.parts.flatMap(([jamo, box]) => modelStrokes(jamo, box)));

/**
 * 손으로 쓸 28자. 자음 14개가 옆 모음·아래 모음과 한 번씩, 모음 10개와 받침 14개가 한 번 넘게 나옴
 * (겹낱자는 이 낱자들로 짜 맞춤)
 */
export const TO_WRITE = [...'같녘더려맛빛샤잊점차켜탁편향곧높들류무봄수요좋춤크통표흡'];
/** 더 쓰고 싶을 때 */
export const MORE = {
  digit: { name: '숫자', list: [...'0123456789'] },
  small: { name: '영어 소문자', list: [...'abcdefghijklmnopqrstuvwxyz'] },
  big: { name: '영어 대문자', list: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] },
};
