// 문서 속 글을 문단 목록으로. 화면 없이 검사할 수 있는 것만
import { toCells, toParagraphs } from '../../pdf/js/text.js';
import { CELL, headOf, WRAP } from './rows.js';

export const tidy = (paras) => paras.map((text) => text.normalize('NFC').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
export const plain = (raw) => tidy(raw.split(/\r\n|\r|\n/));
/** 사진에서 읽은 글: 숫자와 단위 사이가 제멋대로 벌어진 것을 붙임 ('2 년' → '2년') */
export const closeUnits = (text) => text.replace(/(\d) (?=(?:년|월|일|명|원|회|개월|개|시간|시|분|건|부|쪽|층|퍼센트|%)(?:$|[\s.,)~을를은는이가의에로으과와만도씩간부까마안전후]))/g, '$1');

/* ---------- 표 ---------- */
const PER_CELL = 3; // 칸 하나의 문단 수
const PER_ROW = 300; // 줄 하나의 글자 수
/** 표의 줄 하나로 이어 견줄 만한지. cells: 칸마다 [글, …]. 칸으로 쪽을 짠 문서는 아님 */
export function isRow(cells) {
  const full = cells.map((cell) => cell.filter((text) => text.trim())).filter((cell) => cell.length);
  return full.length > 1 && full.every((cell) => cell.length <= PER_CELL) && full.flat().join('').length <= PER_ROW;
}
const joined = (cells) => cells.map((cell) => cell.filter((text) => text.trim()).join('\n')).filter(Boolean).join(CELL);
export const rowText = (cells) => (isRow(cells) ? [joined(cells)] : cells.flat());
/** 글 파일·붙여 넣은 글: 탭의 수가 같은 줄이 이어지면 표 (엑셀이나 한글에서 표를 복사하면 이렇게 됨) */
export function typed(raw) {
  const lines = raw.split(/\r\n|\r|\n/).map((line) => line.trimEnd());
  const tabs = lines.map((line) => line.split('\t').length - 1);
  return tidy(lines.flatMap((line, i) => (tabs[i] && (tabs[i] === tabs[i - 1] || tabs[i] === tabs[i + 1]) ? rowText(line.split('\t').map((cell) => [cell.trim()])) : [line])));
}
/** 칸마다 한 문단으로 풀린 글을 표의 줄로 이음. 글이 똑같이 이어진 데를 찾았을 때만 */
export function joinCells(paras, rows) {
  const bare = (text) => text.replace(/\s/g, '');
  const texts = paras.map(bare);
  const at = new Map();
  texts.forEach((text, i) => { if (at.has(text)) at.get(text).push(i); else at.set(text, [i]); });
  const [from, out] = [new Map(), []];
  let next = 0;
  for (const cells of rows) {
    if (!isRow(cells)) continue;
    const want = cells.flat().map(bare).filter(Boolean);
    const start = (at.get(want[0]) ?? []).find((i) => i >= next && want.every((text, k) => texts[i + k] === text));
    if (start === undefined) continue;
    next = start + want.length;
    from.set(start, { text: joined(cells.map((cell) => cell.map((text) => text.trim()))).normalize('NFC'), n: want.length });
  }
  for (let i = 0; i < paras.length;) { const row = from.get(i); out.push(row ? row.text : paras[i]); i += row?.n ?? 1; }
  return out;
}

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
/** 표의 칸 안에서 줄이 넘어간 것: 윗줄 칸과 왼쪽 끝이 같고, 윗줄 칸이 다 찼고, 옆 칸을 안 넘으면 그 칸에 이음. 숫자 아래의 숫자는 다음 줄의 값 */
const isNumber = (text) => /^[-+−]?[\d.,]+%?$/.test(text.trim());
const wrapped = (right) => (out, one) => {
  const above = out.at(-1)?.cells ?? [];
  const { size } = one;
  const homeOf = ({ x, w, text }) => {
    const i = above.findIndex((cell) => Math.abs(cell.x - x) < size * 0.4);
    const edge = above[i + 1]?.x ?? right + 1;
    const word = (w * text.search(/\s|$/)) / Math.max(1, text.length); // 첫 낱말의 너비
    if (i >= 0 && isNumber(text) && isNumber(above[i].text.split(WRAP).at(-1))) return null;
    return i >= 0 && x + w < edge && edge - above[i].x - above[i].w < word + size * 2.5 ? above[i] : null;
  };
  const homes = above.length > 1 && one.cells.length < above.length && one.gap < size * 2.1 && !headOf(one.cells[0].text) ? one.cells.map(homeOf) : [];
  if (homes.length && homes.every(Boolean)) homes.forEach((cell, i) => { Object.assign(cell, { text: cell.text + WRAP + one.cells[i].text, w: one.cells[i].w }); }); else out.push(one);
  return out;
};
const edgeOf = (lines) => Math.max(...lines.map(({ runs }) => runs.at(-1).x + runs.at(-1).w));
/** 한 쪽의 줄 → [{ cells: [{ x, w, text }], size, gap }]. 문장과 칸 안에서 넘어간 줄은 WRAP 으로 이음 */
export const rowsOf = (lines) => toParagraphs(lines, { glue: WRAP, starts }).reduce(wrapped(edgeOf(lines)), []);
/** 쪽마다의 줄 → 문단. 줄이 끊긴 자리에는 WRAP 을 남김 (붙는지 띄는지는 견줄 때 정함) */
export function fromPages(pages) {
  const out = [];
  let open = false; // 앞쪽의 마지막 문단이 아직 안 끝났는지
  for (const lines of bodyOnly(pages)) {
    if (!lines.length) continue;
    const right = edgeOf(lines);
    const paras = rowsOf(lines).map(({ cells }) => cells.map(({ text }) => text).join(CELL));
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
