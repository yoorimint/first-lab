// 문서의 글과 명단을 견줘 '어디에 무엇을 넣을지' 짐작함. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)
export const bare = (text) => String(text).normalize('NFC').replace(/[\s_:：*()[\]{}<>«»·.]+/g, '').toLowerCase();
const ALIKE = [['이름', '성명', '성함', '받는사람', '수상자', '수료자', '학생명', '회원명', '고객명', '참가자', '신청인'], ['전화', '전화번호', '연락처', '휴대폰', '휴대전화', '핸드폰', '휴대폰번호'], ['소속', '부서', '부서명', '학교', '학교명', '회사', '회사명', '학과', '학년반'], ['생년월일', '생일', '출생일'], ['금액', '납부금액', '납부할금액', '청구금액', '회비'], ['주소', '배송지', '자택주소', '집주소'], ['날짜', '일자', '수여일', '발급일', '작성일'], ['번호', '연번', '순번', 'no', '호수'], ['직위', '직책', '직급'], ['우편번호', '우편'], ['이메일', '메일', 'email', 'e-mail', '전자우편']];
/** 이 이름과 같은 뜻의 열 (없으면 -1) */
export function columnFor(name, cols) {
  const want = bare(name);
  if (!want) return -1;
  const same = cols.findIndex((col) => bare(col) === want);
  if (same >= 0) return same;
  const group = ALIKE.find((list) => list.includes(want));
  return group ? cols.findIndex((col) => group.includes(bare(col))) : -1;
}

const MARKS = [/\{\{\s*([^{}\n]{1,30}?)\s*\}\}/g, /«\s*([^«»\n]{1,30}?)\s*»/g, /\[\s*([^[\]\n]{1,20}?)\s*\]/g, /<\s*([^<>\n]{1,20}?)\s*>/g, /\{\s*([^{}\n]{1,20}?)\s*\}/g];
const STAND_IN = /[○◯〇]{2,5}|홍\s?길\s?동|김\s?철\s?수|김\s?영\s?희|이\s?영\s?희/g;
const NAMES = ALIKE[0];

/**
 * paras: 문서의 문단들 [{ text, at: 자리, cell: { table, row, col, colSpan } | null }], fields: 누름틀 이름들, list: { cols, rows: [[글]] }
 * → [{ kind: 'word', text } | { kind: 'spot', at, offset, lead, label } | { kind: 'field', text }  + col: 열 이름 또는 '' ]
 */
export function guess(paras, fields, { cols, rows }) {
  const out = [];
  const has = (text) => out.some((one) => one.kind === 'word' && one.text === text);
  const add = (place, c) => out.push({ ...place, col: c >= 0 ? cols[c] : '' });
  const whole = paras.map(({ text }) => text).join('\n');
  for (const name of fields) add({ kind: 'field', text: name }, columnFor(name, cols));
  MARKS.forEach((mark, i) => {
    for (const [text, name] of whole.matchAll(mark)) {
      const c = columnFor(name, cols);
      if (!has(text) && (c >= 0 || i < 2) && !out.some((one) => one.text?.includes(text))) add({ kind: 'word', text }, c);
    }
  });
  if (out.length) return out; // 자리를 표시해 둔 문서

  /* 이미 한 사람 것으로 채워 둔 문서: 명단의 한 줄과 가장 많이 겹치는 사람 */
  const varies = cols.map((_, c) => new Set(rows.map((row) => row[c])).size > 1 || rows.length === 1);
  const worth = (text) => text.length >= 2 && !/^\d{1,3}$/.test(text);
  const best = rows.slice(0, 200).map((row) => row.map((text, c) => (varies[c] && worth(text) && whole.includes(text) ? c : -1)).filter((c) => c >= 0)).map((found, r) => ({ found, r })).sort((a, b) => b.found.length - a.found.length)[0];
  if (best?.found.length) for (const c of best.found) if (!has(rows[best.r][c])) add({ kind: 'word', text: rows[best.r][c] }, c);

  /* ○○○, 홍길동 */
  const who = cols.findIndex((col) => NAMES.includes(bare(col)));
  if (who >= 0 && !out.some(({ col }) => col === cols[who])) for (const [text] of whole.matchAll(STAND_IN)) if (!has(text)) add({ kind: 'word', text }, who);

  /* '성명' 옆의 빈칸, '성명: ' 뒤 */
  for (const para of paras) {
    const taken = (c) => out.some(({ col }) => col === cols[c]);
    const c = columnFor(para.text.replace(/\((?:한글|서명 또는 인|인)\)/, ''), cols);
    if (para.cell && c >= 0 && !taken(c)) {
      const { table, row, col, colSpan } = para.cell;
      const next = paras.filter((one) => one.cell?.table === table && one.cell.row === row && one.cell.col === col + colSpan);
      if (next.length && next.every((one) => !one.text.trim())) { add({ kind: 'spot', at: next[0].at, offset: 0, lead: '', label: para.text.trim() }, c); continue; }
      if (!next.length || next[0].text.trim()) { add({ kind: 'spot', at: para.at, offset: [...para.text].length, lead: '  ', label: para.text.trim() }, c); continue; }
    }
    for (const m of para.text.matchAll(/(^|[\s(])([가-힣][가-힣 ]{0,8}?)\s*[:：](\s*)(?=$|\s{2}|\()/g)) {
      const own = columnFor(m[2], cols);
      if (own >= 0 && !taken(own)) add({ kind: 'spot', at: para.at, offset: [...para.text.slice(0, m.index + m[0].length - m[3].length)].length, lead: ' ', label: m[2].trim() }, own);
    }
  }
  return out;
}
