// 문서 속 글을 문단 목록으로. 화면 없이 검사할 수 있는 것만
import { toCells, toParagraphs } from '../../pdf/js/text.js';
import { headOf, WRAP } from './rows.js';

export const tidy = (paras) => paras.map((text) => text.normalize('NFC').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
export const plain = (raw) => tidy(raw.split(/\r\n|\r|\n/));

/* ---------- PDF ---------- */
const EDGE = 2; // 머리말·꼬리말을 찾아볼 위아래 줄 수
const LONGEST = 60; // 이보다 긴 줄은 머리말이 아님
const NUMBER_ONLY = /^[-–—<[(]*#[-–—>\])]*(?:[/|]#)?(?:쪽|페이지)?$/;
/** 쪽마다 되풀이되는 머리말·꼬리말과 쪽번호 줄을 뺌. 본문을 빼면 안 되니, 같은 높이에서 글이 똑같거나 숫자가 쪽마다 하나씩 느는 것만 */
export function bodyOnly(pages) {
  const seen = new Map(); // 모양 → 나온 쪽 수
  const edges = pages.map((lines, page) => [...lines.slice(0, EDGE), ...lines.slice(Math.max(EDGE, lines.length - EDGE))].map((line) => {
    const text = toCells(line).map((cell) => cell.text).join(' ').replace(/\s/g, '');
    const same = `${Math.round(line.y / 4)} ${text}`;
    const counts = `${Math.round(line.y / 4)} ${text.replace(/\d+/, (n) => `#${Number(n) - page}`)}`; // 쪽번호만 다른 줄은 모두 같은 글이 됨
    const bare = NUMBER_ONLY.test(text.replace(/\d+/g, '#')) && Number(text.match(/\d+/)?.[0]) === page + 1;
    return { line, bare, keys: text.length > LONGEST ? [] : [...new Set([same, counts])] };
  }));
  for (const page of edges) for (const key of new Set(page.flatMap(({ keys }) => keys))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const often = (key) => seen.get(key) >= Math.max(2, pages.length * 0.5);
  return pages.map((lines, page) => {
    const out = new Set(edges[page].filter(({ bare, keys }) => bare || keys.some(often)).map(({ line }) => line));
    return lines.filter((line) => !out.has(line));
  });
}
/** 앞 글이 끝났고 '제3조', '①' 처럼 시작하면 새 문단. ('제36조, / 제43조에 따라' 처럼 넘어온 것은 아님) */
const starts = (text, before) => Boolean(headOf(text)) && /(?:[.!?:;>」)\]]|음|함|임|것)$/.test(before);
/** 쪽마다의 줄 → 문단. 줄이 끊긴 자리에는 WRAP 을 남김 (붙는지 띄는지는 견줄 때 정함) */
export function fromPages(pages) {
  const out = [];
  let open = false; // 앞쪽의 마지막 문단이 아직 안 끝났는지
  for (const lines of bodyOnly(pages)) {
    if (!lines.length) continue;
    const right = Math.max(...lines.map(({ runs }) => runs.at(-1).x + runs.at(-1).w));
    const paras = toParagraphs(lines, { glue: WRAP, starts }).flatMap(({ cells }) => cells.map(({ text }) => text));
    if (open && paras.length && !starts(paras[0], out.at(-1))) out.push(out.pop() + WRAP + paras.shift());
    out.push(...paras);
    const last = lines.at(-1).runs.at(-1);
    open = last.x + last.w > right - lines.at(-1).size * 2.5 && !/[.!?。]$/.test(last.text.trim());
  }
  return out.map((text) => text.normalize('NFC').trim()).filter(Boolean);
}

/* ---------- 워드의 자동 번호 ---------- */
const HANGUL = '가나다라마바사아자차카타파하';
const JAMO = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ';
const turn = (letters) => (n) => letters[(n - 1) % letters.length].repeat(Math.ceil(n / letters.length));
const roman = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce(([out, left], [size, sign]) => [out + sign.repeat(Math.floor(left / size)), left % size], ['', n])[0];
const COUNT = {
  ganada: turn(HANGUL), chosung: turn(JAMO), upperLetter: turn('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), lowerLetter: turn('abcdefghijklmnopqrstuvwxyz'),
  upperRoman: roman, lowerRoman: (n) => roman(n).toLowerCase(), decimalZero: (n) => String(n).padStart(2, '0'),
  decimalEnclosedCircle: (n) => (n <= 20 ? String.fromCharCode(0x245f + n) : `(${n})`), decimalEnclosedCircleChinese: (n) => (n <= 20 ? String.fromCharCode(0x245f + n) : `(${n})`),
};
/** counts: 단계마다 지금 번호, levels: 단계마다 { format, text } → '제3조', '1.2.', '가.' */
export function numberText(level, counts, levels) {
  const { format, text } = levels[level] ?? {};
  if (format === 'bullet' || format === 'none' || !text) return '';
  return text.replace(/%(\d)/g, (_, k) => (COUNT[levels[k - 1]?.format] ?? String)(counts[k - 1] ?? levels[k - 1]?.start ?? 1));
}
