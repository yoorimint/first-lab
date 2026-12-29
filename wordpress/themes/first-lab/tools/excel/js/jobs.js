// 하는 일마다: 처음 설정, 결과 만들기, 결과를 한두 줄로 말하기 (화면은 app.js)
import { isDate, numberOf, textOf } from './cells.js';
import { alike, arrange, compare, dedupe, dedupeColumns, join, lookup, matchColumns, renamer, split, splitColumn, tidy } from './tasks.js';
import { same } from './table.js';

const MOST_PIECES = 1000; // 시트가 더 많으면 엑셀이 열다 멈춤
export const num = (n) => n.toLocaleString('ko-KR');
const at = (table, name) => table.cols.findIndex((c) => same(c) === same(name ?? ''));
const spots = (table, names) => names.map((n) => at(table, n)).filter((i) => i >= 0);
const stem = (name) => name.replace(/\.[^.]+$/, '');
/** 받침이 있으면 앞의 글자, 없으면 뒤의 글자: josa('이름', '은는') → '은' */
const josa = (word, pair) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return pair[code >= 0 && code < 11172 && code % 28 ? 0 : 1]; };
/** 긴 목록은 앞의 몇 개만 */
const some = (names, most = 4) => names.slice(0, most).join(', ') + (names.length > most ? ` 외 ${names.length - most}개` : '');

export const SOURCE = '파일';
/** 넣은 것을 한 표로 이음 (하나뿐이어도 바꾼 열 이름을 여기서 씀) */
const whole = (parts, set) => join(parts, { source: set.source && parts.length > 1 ? SOURCE : '', rename: set.rename });

const NO_SUM = /단가|가격|번호|코드|전화|연락처|나이|연령|순번|순위|점수|평균|율$|률$|%|년도?$|월$|일$|^no\.?$|^id$/i;
/** 더할 만한 열의 합 → [[열 이름, 합]] */
export const totals = ({ cols, rows }) => cols.flatMap((name, c) => {
  if (NO_SUM.test(name.trim())) return [];
  const some = rows.map((r) => r[c]).filter((v) => textOf(v).trim());
  const numbers = some.filter((v) => numberOf(v) !== null && !isDate(v));
  return numbers.length && numbers.length >= some.length * 0.9 ? [[name, Number(numbers.reduce((n, v) => n + numberOf(v), 0).toPrecision(15))]] : [];
});

export const JOBS = {
  join: {
    label: '여러 파일을 한 표로', how: '합칠 파일을 한꺼번에 고르세요. 열 차례가 서로 달라도 이름을 보고 맞춥니다.', file: '합친표',
    start: () => ({ source: true, rename: {} }),
    run(parts, set) {
      const table = whole(parts, set);
      const pairs = alike(parts.map((p) => ({ cols: p.cols.map(renamer(set.rename)) })));
      const notes = pairs.map(({ from, to }) => ({ text: `'${from}'${josa(from, '과와')} '${to}'${josa(to, '은는')} 같은 내용인가요?`, button: '한 열로 합치기', act: { rename: { ...set.rename, [from]: to } } }));
      const lack = (table.missing ?? []).filter(({ col, files }) => files.length < parts.length && !pairs.some((p) => p.from === col || p.to === col));
      if (lack.length) notes.push({ text: `이름이 안 맞아 빈칸이 생긴 열이 있어요. ${some(lack.map(({ col, files }) => `'${col}' 열은 ${some(files, 2)}에 없음`), 3)}` });
      return { table, say: `${num(parts.length)}개를 합쳐 ${num(table.rows.length)}줄이 됐어요.`, notes };
    },
  },
  split: {
    label: '한 표를 나누기', how: '나눌 파일을 고르세요. 담당자나 지점처럼 나눌 기준을 고르면 시트나 파일로 나눕니다.', file: '나눈표',
    start: ([part]) => ({ by: part.cols[splitColumn(part)], every: 0, form: 'sheets', rename: {} }),
    run(parts, set) {
      const table = whole(parts, set);
      const by = Math.max(0, at(table, set.by));
      const pieces = split(table, set.every ? { every: set.every } : { by });
      const many = pieces.length > MOST_PIECES;
      return { table, pieces: many ? pieces.slice(0, 200) : pieces, broken: many, say: `${num(table.rows.length)}줄을 ${num(pieces.length)}개로 나눠요.`, notes: many ? [{ text: `너무 잘게 나뉘어요. ${num(MOST_PIECES)}개까지만 돼요. 나눌 기준을 다른 것으로 골라 주세요.` }] : [] };
    },
  },
  lookup: {
    label: '다른 표에서 찾아 넣기', how: '파일 두 개를 고르세요. 채울 표와, 찾아볼 표입니다. 예를 들면 주문 목록과 단가표입니다.', file: '찾아넣은표', two: ['채울 표', '찾아볼 표'],
    start([a, b]) {
      const on = matchColumns(a, b) ?? [0, 0];
      const have = new Set(a.cols.map(same));
      return { left: a.cols[on[0]], right: b.cols[on[1]], take: b.cols.filter((c, i) => i !== on[1] && !have.has(same(c))) };
    },
    run([a, b], set) {
      const on = [Math.max(0, at(a, set.left)), Math.max(0, at(b, set.right))];
      const take = spots(b, set.take);
      const table = lookup(a, b, { on, take });
      const notes = [];
      if (!take.length) return { table, say: `'${b.name}'에서 가져올 열을 하나 이상 골라 주세요.`, notes };
      if (table.missed) notes.push({ text: `'${b.name}'에 없는 ${a.cols[on[0]]}: ${some([...table.absent].map(([v, n]) => `${v || '빈칸'}${n > 1 ? ` (${n}줄)` : ''}`), 8)}` });
      if (table.doubled) notes.push({ text: `찾아볼 표에 같은 값이 여러 줄인 것이 있어, ${num(table.doubled)}줄은 그중 첫 줄을 넣었어요.` });
      return { table, say: `${num(a.rows.length)}줄 중 ${num(a.rows.length - table.missed)}줄을 찾아 넣었어요.${table.missed ? ` 못 찾은 ${num(table.missed)}줄은 노란 칸이에요.` : ''}`, notes };
    },
  },
  dedupe: {
    label: '겹친 줄 지우기', how: '파일을 고르세요. 전화번호는 하이픈이 있든 없든 같은 번호로 봅니다.', file: '겹친줄지운표',
    start: ([part]) => ({ by: dedupeColumns(part).map((c) => part.cols[c]), last: false, source: true, rename: {} }),
    run(parts, set) {
      const base = whole(parts, set);
      const by = spots(base, set.by);
      const table = dedupe(base, { by, last: set.last });
      const all = by.length === base.cols.length;
      const notes = by.length && table.differ.length && !all ? [{ text: `겹친 줄끼리 내용이 다른 칸이 있어요 (${some(table.differ)}). 지금은 ${set.last ? '나중에' : '먼저'} 나온 줄을 남겼어요.`, button: `${set.last ? '먼저' : '나중에'} 나온 줄 남기기`, act: { last: !set.last } }] : [];
      return { table, notes, show: true, extra: table.dropped.length ? [{ name: '지운 줄', cols: base.cols, rows: table.dropped }] : [], say: !by.length ? '무엇이 같으면 겹친 줄로 볼지 골라 주세요.' : table.dropped.length ? `${num(base.rows.length)}줄에서 겹친 ${num(table.dropped.length)}줄을 지워 ${num(table.rows.length)}줄이 남았어요.` : `${all ? '모든 칸이 똑같은' : '겹친'} 줄이 없어요.` };
    },
  },
  compare: {
    label: '두 파일 견주기', how: '예전 파일과 새 파일을 고르세요. 새로 생긴 줄, 없어진 줄, 바뀐 칸을 찾습니다.', file: '달라진곳', two: ['예전 표', '새 표'],
    start([a, b]) { const on = matchColumns(a, b) ?? [0, 0]; return { left: a.cols[on[0]], right: b.cols[on[1]], only: true }; },
    run([a, b], set) {
      const got = compare(a, b, { on: [Math.max(0, at(a, set.left)), Math.max(0, at(b, set.right))] });
      const { 새로생김: more, 바뀜: changed, 없어짐: gone } = got.count;
      const table = { ...got };
      if (set.only) {
        const keep = got.rows.flatMap((r, i) => (r[0] ? [i] : []));
        Object.assign(table, { rows: keep.map((i) => got.rows[i]), marks: new Map(keep.map((i, n) => [n, got.marks.get(i)])) });
      }
      const right = Math.max(0, at(b, set.right)) + 1;
      const notes = got.again ? [{ text: `'${b.cols[right - 1]}' 값이 같은 줄이 여러 개라 나온 차례대로 짝을 지었어요. 번호처럼 한 번만 나오는 열이 있으면 그것을 고르세요.` }] : [];
      return { table, notes, was: (row, c) => (row[0] === '바뀜' ? got.was.get(`${textOf(row[right])}\u0001${table.cols[c]}`) : undefined), extra: got.changes.rows.length ? [{ name: '바뀐 칸', ...got.changes }] : [], say: more + changed + gone ? `바뀐 줄 ${num(changed)}개, 새로 생긴 줄 ${num(more)}개, 없어진 줄 ${num(gone)}개예요.` : '달라진 곳이 없어요.' };
    },
  },
  tidy: {
    label: '표 깔끔하게 정리', how: '파일을 고르세요. 제각각인 전화번호와 날짜, 글자로 된 숫자를 한 모양으로 맞춥니다.', file: '정리한표',
    start: () => ({ use: ['space', 'phone', 'date', 'number'], source: true, rename: {} }),
    run(parts, set) {
      const table = tidy(whole(parts, set), set.use);
      const n = set.use.reduce((sum, k) => sum + table.count[k], 0);
      return { table, plainMarks: true, say: n ? `${num(n)}칸을 고쳤어요. 모양이 바뀐 칸은 미리보기에서만 노랗게 보여요.` : '고칠 칸이 없어요. 이미 깔끔한 표예요.' };
    },
  },
  gather: { label: '한 파일에 시트로 모으기', how: '모을 파일을 한꺼번에 고르세요. 색, 글꼴, 병합, 차트가 그대로 옮겨집니다.', file: '모은파일', raw: true, start: () => ({}) },
  convert: { label: 'CSV·XLS 바꾸기', how: 'CSV나 옛 엑셀(XLS) 파일을 고르세요. 여러 개도 한꺼번에 됩니다.', file: '바꾼파일', raw: true, start: (_, files) => ({ type: files.every((f) => f.kind === 'xlsx' || f.kind === 'made') ? 'csv' : 'xlsx' }) },
};

export { arrange, stem };
