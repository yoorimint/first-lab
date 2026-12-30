// 파일 → 시트들. 일꾼 안에서 돌고, 다른 모듈을 부르지 않음 (일꾼에는 판 번호 붙은 주소가 안 통함)
/** 글자 파일: UTF-8 이 아니면 한국 옛 방식(CP949)으로 */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('euc-kr').decode(bytes); }
}

const MARKS = [',', '\t', ';', '|'];
/** 쉼표·탭·세미콜론으로 나뉜 글 → [[글자]]. by 를 안 주면 나누는 글자를 스스로 찾음 */
export function parseCsv(text, by = null) {
  const body = text.replace(/^\ufeff/, '').replace(/^sep=(.)\r?\n/i, '');
  const lines = body.slice(0, 20000).replace(/"[^"]*"/g, '').split(/[\r\n]+/);
  const first = lines.find((l) => MARKS.some((c) => l.includes(c))) ?? ''; // 맨 위가 제목 한 줄뿐인 파일도 있음
  by ??= MARKS.map((c) => [c, first.split(c).length]).sort((x, y) => y[1] - x[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const next = () => { row.push(cell); cell = ''; };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c !== '"') cell += c; else if (body[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === by) next();
    else if (c === '\n' || c === '\r') { if (c === '\r' && body[i + 1] === '\n') i += 1; next(); rows.push(row); row = []; } else cell += c;
  }
  if (cell || row.length) { next(); rows.push(row); }
  return rows;
}

const has = (bytes, text) => { // 앞쪽 64KB 안에 그 낱말(UTF-16)이 있는지
  const want = [...text].flatMap((c) => [c.charCodeAt(0), 0]);
  const top = Math.min(bytes.length, 65536) - want.length;
  for (let i = 0; i < top; i++) if (want.every((b, k) => bytes[i + k] === b)) return true;
  return false;
};

/** 엑셀이 읽은 시트 → { name, hidden, grid, merges, empty: 계산값이 없는 수식 칸 수 } */
function sheetOf(XLSX, book, name, i, asText) {
  const ws = book.Sheets[name];
  let empty = 0;
  const grid = Array.from(ws?.['!data'] ?? [], (row) => Array.from(row ?? [], (c) => {
    if (!c) return null;
    if (c.t === 'z' || c.v === undefined || c.v === null) { if (c.f) empty += 1; return null; }
    if (c.t === 'e') return c.w ?? '#오류';
    if (c.t === 'b') return Boolean(c.v);
    if (c.t !== 'n') return asText ? { text: String(c.v) } : String(c.v).replace(/\r\n?/g, '\n');
    const z = c.z ?? 'General';
    if (z === 'General') return c.v;
    const d = XLSX.SSF.is_date(z);
    const korean = /^m\/d\/yy|\[\$-F800\]/i.test(z) ? 'yyyy-mm-dd' : z; // 미국식으로 적힌 기본 날짜 모양
    return { v: c.v, z: korean, w: (korean === z ? c.w ?? String(c.v) : XLSX.SSF.format(korean, c.v)).trim().replace(d && Number.isInteger(c.v) ? / 0{1,2}:00(:00)?$/ : /$^/, ''), ...(d ? { d } : {}) };
  }));
  while (grid.length && grid.at(-1).every((c) => c === null || c === '')) grid.pop();
  return { name, hidden: Boolean(book.Workbook?.Sheets?.[i]?.Hidden), grid, merges: (ws?.['!merges'] ?? []).filter(({ s }) => s.r < grid.length).map(({ s, e }) => [s.r, s.c, e.r, e.c]), empty };
}

/** kind: xlsx(원래 모양을 살릴 수 있음) · xls · html · csv. text 칸({text})은 받는 쪽이 숫자로 풂 */
export function openBook(XLSX, bytes, name) {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const old = bytes[0] === 0xd0 && bytes[1] === 0xcf;
  if (old && has(bytes, 'EncryptedPackage')) return { locked: true, can: true }; // unlock.js 로 풀 수 있음
  const read = (data, options) => XLSX.read(data, { cellNF: true, cellText: true, dense: true, dateNF: 'yyyy-mm-dd', sheetStubs: bytes.length < 5e6 /* 계산값이 없는 수식 칸을 세려고 */, ...options });
  if (zip || old || (bytes[0] === 0x09 && bytes[1] <= 0x08)) {
    let book;
    try { book = read(bytes, { type: 'array' }); } catch (e) { if (!zip && /password|encrypt/i.test(e.message)) /* 암호 건 엑셀은 zip 이 아님 */ return { locked: true }; return { damaged: true }; }
    if (!book.SheetNames.length) return { broken: true };
    return { kind: zip && book.bookType !== 'xlsb' && book.bookType !== 'ods' ? 'xlsx' : 'xls', sheets: book.SheetNames.map((n, i) => sheetOf(XLSX, book, n, i)) };
  }
  const text = decode(bytes);
  if (/^\s*(?:<!|<html|<table|<head|<meta|<style|<\?xml)/i.test(text)) {
    if (!/<table|<\?xml/i.test(text)) return { broken: true }; // 표가 없는 웹 문서 (보안메일 등)
    const book = read(text, { type: 'string', raw: true });
    return { kind: 'html', sheets: book.SheetNames.map((n, i) => sheetOf(XLSX, book, n, i, !/<\?xml/.test(text))) };
  }
  if (text.split('\u0000').length > 1 + text.length / 200 /* 한두 개는 글에 섞인 것 */ || /^%PDF|^\u0089PNG/.test(text)) return { broken: true };
  return { kind: 'csv', sheets: [{ name: name.replace(/\.[^.]+$/, ''), hidden: false, merges: [], empty: 0, grid: parseCsv(text.replaceAll('\u0000', '')).map((row) => row.map((t) => ({ text: t }))) }] };
}
