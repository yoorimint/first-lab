// 손으로 쓴 글자들 → 11,172자 글꼴
import { COUNT, FIRST, JONG, JUNG, alone, decompose, isSyllable, layout, shapeOf } from './hangul.js';
import { MARKS, SAME } from './marks.js';
import { outline } from './outline.js';
import { boxOf, mover, smooth, even, split } from './split.js';
import { makeTtf } from './ttf.js';

export const PEN = { thin: 17, normal: 24, bold: 34 }; // 펜 굵기의 절반
const SIDE = 45;     // 글자 양옆 틈
const SPACE = 300;   // 띄어쓰기 너비
const FLOOR = 605;   // 받침 있는 글자에서 아래 모음(ㅗㅜㅡ)과 받침이 만나는 높이
const ODD = 300;     // 이보다 크면 다른 글자로 보임

const cache = new WeakMap(); // 쓴 글자 → 나눈 결과 (다시 쓰면 새 것이라 저절로 다시 나눔)
/** letter: { strokes: 획들, inOrder: 쓴 차례를 아나 } */
export function piecesOf(syllable, letter) {
  if (!cache.has(letter)) cache.set(letter, split(syllable, letter.strokes, letter.inOrder));
  return cache.get(letter);
}

/** 제대로 썼나: 빠진 낱자 이름들과, 아주 다르게 생겼나 */
export function check(syllable, letter) {
  if (!isSyllable(syllable)) return { missing: [], odd: false };
  const pieces = piecesOf(syllable, letter);
  return { missing: pieces.filter((p) => !p.strokes.length).map((p) => p.jamo), odd: pieces.cost > ODD };
}

/** 이 자리에 가장 어울리는, 손으로 쓴 낱자 */
function choose(pieces, role, jamo, shape, tail) {
  const lying = shape !== 'side'; // '과'의 ㄱ 은 '가'가 아니라 '고'의 ㄱ (다리가 길면 '좌'로 보임)
  const score = (p) => (p.role === role ? 0 : 20) + ((p.shape !== 'side') === lying ? 0 : 4) + (p.tail === tail ? 0 : 1);
  return pieces.filter((p) => p.jamo === jamo).sort((a, b) => score(a) - score(b))[0];
}

const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 1;

/** 작게 또는 한쪽에 치우쳐 쓴 글씨를 칸에 맞춤: 크기는 모든 글자에 똑같이, 자리는 글자마다 가운데로 */
function levelled(written) {
  const sizes = written.map((w) => ({ mine: boxOf(w.pieces.flatMap((p) => p.strokes.flat())), model: boxOf(w.pieces.flatMap((p) => p.model.flat())) }));
  const zoom = middle(sizes.map(({ mine, model }) => (model[3] - model[1]) / Math.max(60, mine[3] - mine[1])));
  return written.flatMap(({ pieces, ...info }, i) => {
    const { mine, model } = sizes[i];
    const to = (p) => [0, 1].map((k) => (model[k] + model[k + 2]) / 2 + (p[k] - (mine[k] + mine[k + 2]) / 2) * zoom);
    return pieces.map((p) => ({ ...p, ...info, strokes: p.strokes.map((s) => s.map(to)) }));
  });
}

/** 낱자를 다른 자리로 옮김: 모양은 자리 크기만큼 늘이고, 버릇처럼 비켜 쓴 만큼은 그대로 둠 */
function placed(piece, box) {
  const move = mover(piece.box, box);
  const own = boxOf(piece.strokes.flat());
  const mid = [0, 1].map((k) => (own[k] + own[k + 2]) / 2);
  const at = move(mid);
  const flat = [0, 1].map((k) => piece.box[k + 2] - piece.box[k] <= 20); // ㅡ ㅣ 는 비켜난 거리를 늘리지 않음
  const shift = [0, 1].map((k) => (flat[k] ? (box[k] + box[k + 2]) / 2 + mid[k] - (piece.box[k] + piece.box[k + 2]) / 2 - at[k] : 0));
  return piece.strokes.map((s) => s.map((p) => { const q = move(p); return [q[0] + shift[0], q[1] + shift[1]]; }));
}

/** 아래 모음과 받침이 서로 넘어가지 않게 넘친 만큼만 눌러 줌 ('국'의 ㅜ 가 ㄱ 을 뚫으면 ㅋ 으로 보임) */
function apart(strokes, role, shape, tail, r) {
  if (!tail || shape === 'side' || role === 'cho' || !strokes.length) return strokes;
  const [, top, , bottom] = boxOf(strokes.flat());
  const [hold, edge, limit] = role === 'jung' ? [top, bottom, FLOOR - r - 22] : [bottom, top, FLOOR + r + 22];
  const over = role === 'jung' ? edge > limit : edge < limit;
  if (!over || Math.abs(edge - hold) < 1) return strokes;
  const k = Math.max(0.3, (limit - hold) / (edge - hold));
  return strokes.map((s) => s.map(([x, y]) => [x, hold + (y - hold) * k]));
}

/** 화면이 멈추지 않게 가끔 쉼 */
function rester(gap = 40) {
  let last = Date.now();
  return async () => { if (Date.now() - last > gap) { await new Promise((ok) => { setTimeout(ok); }); last = Date.now(); } };
}

/** letters: { 글자: { strokes, inOrder } } → TTF 바이트 */
export async function buildFont(letters, { family, latin, pen = PEN.normal, date }, progress = () => {}) {
  const rest = rester();
  const entries = Object.entries(letters);
  const written = [];
  for (const [i, [text, letter]] of entries.entries()) {
    if (!isSyllable(text)) continue;
    const [, jung, jong] = decompose(text);
    written.push({ pieces: piecesOf(text, letter).filter((p) => p.strokes.length), shape: shapeOf(jung), tail: !!jong });
    progress((i / entries.length) * 0.4);
    await rest();
  }

  const pieces = levelled(written);
  const glyphs = [{ contours: [], advance: 500 }];
  const ink = (strokes, r = pen) => ({ contours: outline(strokes, r), box: boxOf(strokes.flat()) });
  const made = new Map(); // 같은 모양은 한 번만
  const partGlyph = ({ role, jamo, parts }, shape, tail) => {
    const key = `${role}${jamo}${shape !== 'side'}${tail}${parts.map((p) => p[1].map(Math.round)).join('|')}`;
    if (!made.has(key)) {
      const strokes = apart(parts.flatMap(([basic, box]) => {
        const piece = choose(pieces, role, basic, shape, tail);
        return piece ? placed(piece, box) : [];
      }), role, shape, tail, pen);
      made.set(key, glyphs.length);
      glyphs.push({ ...ink(strokes, parts.length > 1 && role !== 'jung' ? pen * 0.86 : pen), advance: 1000 }); // ㅃ·ㄶ 처럼 좁게 붙은 낱자는 조금 가늘게
    }
    return made.get(key);
  };
  const join = (roles, shape, tail) => roles.map((r) => partGlyph(r, shape, tail)).filter((id) => glyphs[id].contours.length);

  const whole = []; // 낱자를 모두 만든 뒤에 붙임
  for (let n = 0; n < COUNT; n += 1) {
    const text = String.fromCodePoint(FIRST + n);
    whole.push({ code: FIRST + n, ids: join(layout(text), shapeOf(JUNG[Math.floor(n / 28) % 21]), n % 28 > 0) });
    if (n % 50 === 0) { progress(0.4 + (n / COUNT) * 0.5); await rest(); }
  }
  for (let code = 0x3131; code <= 0x3163; code += 1) { // ㅋㅋㅋ ㅠㅠ 처럼 낱자만 쓸 때
    const jamo = String.fromCodePoint(code);
    whole.push({ code, ids: join([alone(jamo)], JUNG.includes(jamo) ? shapeOf(jamo) : 'side', false) });
  }
  const spaced = (left, right) => ({ dx: Math.round(SIDE + pen - left), advance: Math.round(right - left + (SIDE + pen) * 2) });
  for (const { code, ids } of whole) {
    if (!ids.length) continue;
    const { dx, advance } = spaced(Math.min(...ids.map((id) => glyphs[id].box[0])), Math.max(...ids.map((id) => glyphs[id].box[2])));
    glyphs.push({ parts: ids.map((id) => [id, dx]), advance, codes: [code] });
  }
  const plain = (strokes, codes) => { // 숫자·영어·부호는 쓴 자리 그대로
    const box = boxOf(strokes.flat());
    const { dx, advance } = spaced(box[0], box[2]);
    glyphs.push({ ...ink(strokes.map((s) => s.map(([x, y]) => [x + dx, y]))), advance, codes });
  };
  for (const [text, letter] of entries) if (!isSyllable(text)) plain(letter.strokes.map((s) => smooth(even(s))), [text.codePointAt(0)]);
  for (const [mark, strokes] of Object.entries(MARKS)) if (!letters[mark]) plain(strokes, [...mark + (SAME[mark] ?? '')].map((c) => c.codePointAt(0)));
  glyphs.push({ contours: [], advance: SPACE, codes: [32, 160] });
  progress(0.95);
  await rest();
  return makeTtf(glyphs, { family, latin, date });
}
