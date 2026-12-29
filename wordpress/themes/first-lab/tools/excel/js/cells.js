// 칸 하나: null(빈칸) · 글자 · 숫자 · 참거짓 · { v: 숫자, z: 표시 형식, w: 보이는 글자, d: 날짜면 true }
const DAY = 86400000;
const START = Date.UTC(1899, 11, 30); // 엑셀 날짜 0

export const isBlank = (cell) => cell === null || cell === undefined || (typeof cell === 'string' && !cell.trim());
export const textOf = (cell) => (cell === null || cell === undefined ? '' : typeof cell === 'object' ? cell.w : typeof cell === 'boolean' ? (cell ? 'TRUE' : 'FALSE') : String(cell));
export const numberOf = (cell) => (typeof cell === 'number' ? cell : cell && typeof cell === 'object' ? cell.v : null);
export const isDate = (cell) => Boolean(cell && typeof cell === 'object' && cell.d);

const two = (n) => String(n).padStart(2, '0');
export function dateCell(y, m, d) {
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null; // 2월 30일
  return { v: Math.round((at - START) / DAY), z: 'yyyy-mm-dd', w: `${y}-${two(m)}-${two(d)}`, d: true };
}
export const dayText = (serial) => new Date(START + Math.floor(serial) * DAY).toISOString().slice(0, 10);

/** '2026.1.5', '26/01/05', '2026년 1월 5일', '20260105' → 날짜 칸. 날짜가 아니면 null */
export function dateOf(text) {
  const t = String(text).trim().replace(/\s*\((?:월|화|수|목|금|토|일)\)$/, '');
  const m = /^(\d{4}|\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?$/.exec(t) ?? /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(t);
  if (!m) return null;
  const y = Number(m[1]);
  return dateCell(m[1].length === 2 ? (y > 40 ? 1900 : 2000) + y : y, Number(m[2]), Number(m[3]));
}

/** '1012345678'·'010 1234 5678' → '010-1234-5678'. 전화번호가 아니면 null */
export function phoneOf(cell) {
  const raw = textOf(cell).trim();
  if (!raw || /[^\d\s().+-]/.test(raw)) return null;
  let n = raw.replace(/^\+82/, '0').replace(/\D/g, '').replace(/^00/, '0');
  if (/^1[016789]\d{7,8}$/.test(n) && (typeof cell === 'number' || n.length === raw.length)) n = `0${n}`; // 엑셀이 앞의 0 을 지운 것
  const m = /^(01[016789])(\d{3,4})(\d{4})$/.exec(n) ?? /^(02)(\d{3,4})(\d{4})$/.exec(n) ?? /^(0[3-6]\d|070|080|050\d)(\d{3,4})(\d{4})$/.exec(n) ?? /^(1[568]\d{2})(\d{4})$/.exec(n);
  return m ? m.slice(1).join('-') : null;
}

/** 두 표를 맞출 때 쓰는 이름. 띄어쓰기·대소문자·숫자와 글자·전화번호 모양·날짜 모양이 달라도 같은 값이면 같음 */
export function keyOf(cell) {
  if (isBlank(cell)) return '';
  if (isDate(cell)) return dayText(cell.v) + (cell.v % 1 ? ` ${(cell.v % 1).toFixed(5)}` : '');
  const text = (typeof cell === 'object' ? String(cell.v) : textOf(cell)).normalize('NFC').replace(/[\s\u00a0\u200b]+/g, ' ').trim().toLowerCase();
  const digits = text.replace(/[-\s]/g, '');
  if (/^\d{9,}$/.test(digits)) return /^1[016789]\d{7,8}$/.test(digits) ? `0${digits}` : digits;
  if (/^-?\d[\d,]*(\.\d+)?$/.test(text) && !/^0\d/.test(text)) return String(Number(text.replace(/,/g, '')));
  return dateOf(text)?.w ?? text;
}

/** CSV·웹 표의 글자를 칸으로. 0 으로 시작하는 번호와 긴 번호는 글자 그대로 */
export function cellOf(text) {
  const t = text.trim();
  if (!t) return null;
  const form = /^-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,10})(?:\.(\d{1,10}))?(%?)$/.exec(t);
  if (!form) return text;
  const [, tail = '', percent] = form;
  const v = Number(t.replace(/[,%]/g, ''));
  if (!tail && !percent && !t.includes(',')) return v;
  return { v: percent ? Number((v / 100).toPrecision(15)) : v, z: `${t.includes(',') ? '#,##0' : '0'}${tail ? `.${'0'.repeat(tail.length)}` : ''}${percent}`, w: t };
}
