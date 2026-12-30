// 깨진 한글 이름 되살리기: 맥의 자모 분리(ㅎㅏㄴㄱㅡㄹ), 압축을 풀다 깨진 이름(ÇÑ±Û, 한글)
const strict = (label) => new TextDecoder(label, { fatal: true });
const HANGUL = /[가-힣]/g;
const count = (text, shape) => text.match(shape)?.length ?? 0;

/** 자모로 풀린 이름인가 */
export const isApart = (text) => /[\u1100-\u11ff]/.test(text) && text !== text.normalize('NFC');

const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const LAST = [...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** 풀린 이름을 풀린 대로 보이게 (브라우저는 붙여서 그려 줘서 무엇이 깨졌는지 안 보임) */
export const spell = (text) => (isApart(text) ? text.replace(/[\u1100-\u11ff]/g, (c) => {
  const code = c.charCodeAt(0);
  return FIRST[code - 0x1100] ?? LAST[code - 0x11a8] ?? (code >= 0x1161 && code <= 0x1175 ? String.fromCharCode(code - 0x1161 + 0x314f) : c);
}) : text);

let table = null;
/** 글자 → CP949 두 바이트. 브라우저가 거꾸로 하는 표를 안 줘서 한 번 만듦 */
function cp949() {
  if (table) return table;
  table = new Map();
  const reader = new TextDecoder('euc-kr');
  for (let a = 0x81; a <= 0xfe; a += 1) for (let b = 0x41; b <= 0xfe; b += 1) {
    const letter = reader.decode(new Uint8Array([a, b]));
    if (letter.length === 1 && letter !== '\ufffd') table.set(letter, [a, b]);
  }
  return table;
}
/* 윈도우 서유럽 글자표에서 0x80~0x9f 자리 */
const WEST = new Map([...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'].map((c, i) => [c, 0x80 + i]));
function bytesOf(text, kind) {
  const out = [];
  for (const c of text) {
    const code = c.codePointAt(0);
    if (code < 0x80) out.push(code);
    else if (kind === 'west' && (WEST.has(c) || code <= 0xff)) out.push(WEST.get(c) ?? code);
    else if (kind === 'korean' && cp949().has(c)) out.push(...cp949().get(c));
    else return null;
  }
  return new Uint8Array(out);
}
/** 글을 옛 한글 바이트(CP949)로. 못 적는 글자가 있으면 null */
export const cp949Of = (text) => bytesOf(text, 'korean');
const TRIES = [['west', 'utf-8'], ['west', 'euc-kr'], ['korean', 'utf-8']];
/** 이름 하나를 되살림. 확실하지 않으면 그대로 */
export function mend(name) {
  const now = name.normalize('NFC');
  if (/^[\x00-\x7f]*$/.test(now)) return now;
  for (const [kind, label] of TRIES) {
    if (kind === 'west' && count(now, HANGUL)) continue;
    const bytes = bytesOf(now, kind);
    if (!bytes) continue;
    let back = '';
    try { back = strict(label).decode(bytes).normalize('NFC'); } catch { continue; }
    const strange = [...back].filter((c) => c.codePointAt(0) > 0x7f);
    if (strange.length && count(back, HANGUL) >= strange.length * 0.6) return back; // 우연히 맞은 것은 한글이 드문드문함
  }
  return now;
}
/** ZIP 안의 이름(바이트) → 글자. 표시가 없으면 UTF-8 → CP949 차례로 봄 */
export function zipName(bytes, flags) {
  for (const label of flags & 0x800 ? ['utf-8'] : ['utf-8', 'euc-kr']) {
    try { return mend(strict(label).decode(bytes)); } catch { /* 다음 글자표로 */ }
  }
  return new TextDecoder('euc-kr').decode(bytes).normalize('NFC');
}
