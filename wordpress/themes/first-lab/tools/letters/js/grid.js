// 원고지에 옮겨 적기 (화면 없음). 200자 원고지: 가로 20칸, 세로 10줄
export const [COLS, ROWS] = [20, 10];
const CLOSERS = '.,!?。、…)]}”’>》」』~%';
const isPair = (a, b) => (/[0-9]/.test(a) && /[0-9]/.test(b)) || (/[a-z]/.test(a) && /[a-z]/.test(b)); // 숫자·영어 작은 글자는 한 칸에 둘
const isQuote = (c) => c === '“' || c === '‘';

/** "곧은 따옴표"를 여는 것·닫는 것으로 가름 */
export function curly(text) {
  return text.replace(/(^|[\s([{“‘])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s([{“‘])'/g, '$1‘').replace(/'/g, '’');
}

/** 문단 하나 → 줄들. 줄은 칸 20개의 배열 */
function paragraph(text) {
  const talk = isQuote(text[0]);
  const rows = [];
  let row = [''];
  const turn = () => { while (row.length < COLS) row.push(''); rows.push(row); row = talk ? [''] : []; }; // 대화는 이어지는 줄도 한 칸 들임
  const put = (cell) => {
    if (row.length === COLS) {
      if (cell === '') { turn(); return; } // 줄 첫 칸은 비우지 않음
      if (cell.length === 1 && CLOSERS.includes(cell) && row[COLS - 1]) { row[COLS - 1] += cell; return; } // 줄 끝에서는 마지막 글자와 한 칸에
      turn();
    }
    row.push(cell);
  };
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  for (let i = 0; i < chars.length; i += 1) {
    const [c, next] = [chars[i], chars[i + 1]];
    if (c === ' ') { if (!['.', ',', '。', '、'].includes(chars[i - 1])) put(''); continue; } // 온점·반점 뒤는 안 비움
    if (next && isPair(c, next)) { put(c + next); i += 1; continue; }
    if ('.,'.includes(c) && (next === '”' || next === '’')) { put(c + next); i += 1; continue; } // 온점과 닫는 따옴표는 한 칸
    put(c);
  }
  if (row.some(Boolean)) turn();
  return rows;
}

/** 글 → 장들. 장은 줄 10개. 제목은 첫 장 둘째 줄 가운데, 학교와 이름은 그 아래 오른쪽 */
export function gridOf(text, { title = '', school = '', name = '' } = {}) {
  const blank = () => Array(COLS).fill('');
  const rows = [];
  const pairs = (t) => { const list = [...curly(t.trim())]; const out = []; for (let i = 0; i < list.length; i += 1) { if (list[i + 1] && isPair(list[i], list[i + 1])) { out.push(list[i] + list[i + 1]); i += 1; } else out.push(list[i] === ' ' ? '' : list[i]); } return out; };
  if (title.trim()) {
    rows.push(blank());
    const cells = pairs(title);
    for (let i = 0; i < cells.length; i += COLS - 4) { const part = cells.slice(i, i + COLS - 4); const row = blank(); const from = Math.floor((COLS - part.length) / 2); part.forEach((c, k) => { row[from + k] = c; }); rows.push(row); }
  }
  if (school.trim() || name.trim()) rows.push(blank());
  for (const who of [school, name]) {
    if (!who.trim()) continue;
    const part = pairs(who).slice(0, COLS - 2);
    const row = blank();
    part.forEach((c, k) => { row[COLS - 2 - part.length + k] = c; });
    rows.push(row);
  }
  if (rows.length) rows.push(blank());
  for (const line of curly(text).split(/\r?\n/)) if (line.trim()) rows.push(...paragraph(line.trim()));
  while (rows.length % ROWS) rows.push(blank());
  return Array.from({ length: rows.length / ROWS }, (_, i) => rows.slice(i * ROWS, (i + 1) * ROWS));
}
