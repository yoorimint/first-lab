// 붙여 넣은 글 → 카드 [{ front, back }]. 엑셀·메모·퀴즐렛·안키에서 복사한 모양을 알아서 나눔 (화면 없음)
const clean = (text) => text.replace(/<br\s*\/?>/gi, ' / ').replace(/<[a-z/][^>]*>/gi, '').replace(/&nbsp;/g, ' ').replace(/\s*\n\s*/g, ' / ').replace(/[ \t\u00a0]+/g, ' ').trim();

/** 탭·쉼표로 나눈 표. 따옴표 안의 줄 바꿈까지 읽음 */
export function readTable(text, mark) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  const end = () => { rows.at(-1).push(cell); cell = ''; };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += c; i += 1; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"' && !cell) quoted = true;
    else if (c === mark) end();
    else if (c === '\n') { end(); rows.push([]); } else cell += c;
  }
  end();
  return quoted ? text.split('\n').map((line) => line.split(mark)) : rows; // 짝 없는 따옴표면 글자로 봄
}

const HANGUL = '가-힣ㄱ-ㅎㅏ-ㅣ';
const TWO_SIDES = new RegExp(`^([^${HANGUL}]*[^\\s${HANGUL}(\\[~])\\s+([(\\[~]*[${HANGUL}].*)$`); // 'apple 사과', '水 물 수'
const first = (mark) => (line) => { const at = line.search(mark); return at > 0 ? [line.slice(0, at), line.slice(at).replace(mark, '')] : null; };
/** 한 줄을 앞뒤로 나누는 방법. 앞에 있을수록 먼저 봄 */
const WAYS = {
  equal: first(/\s*=\s*/),
  colon: first(/\s*[:：]\s*/),
  dash: first(/\s+[-–—]\s+/),
  wide: first(/ {2,}/),
  comma: first(/\s*,\s*/),
  sides: (line) => line.match(TWO_SIDES)?.slice(1) ?? null,
};
/** 'apple 사과' 처럼 이어 적은 글 사이에 섞인, 부호가 분명한 줄 */
const clearCut = (line) => WAYS.equal(line) ?? first(/\s+[:：]\s*|[:：]\s+/)(line) ?? WAYS.dash(line);
const NUMBER = /^(\d+)\s*[.)]\s*(?=\S)/;
/** 줄머리 번호인가: 거의 다 붙었거나, 둘 이상이 차례대로 커짐 */
function isNumbered(lines) {
  const list = lines.map((line) => line.match(NUMBER)).filter(Boolean).map((m) => Number(m[1]));
  return list.length >= lines.length * ENOUGH || (list.length > 1 && list.every((n, i) => !i || n > list[i - 1]));
}
const ENOUGH = 0.7; // 이만큼의 줄이 나뉘면 그 방법이 맞다고 봄

/** → { cards, lost: [짝을 못 찾은 줄], way } */
export function readCards(text) {
  const all = text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').split('\n').filter((line) => !/^#(separator|html|deck|notetype|columns|tags|guid)[ :]/i.test(line)).join('\n').trim();
  if (!all) return { cards: [], lost: [], way: '' };
  let rows = [];
  let way = '';
  const lines = all.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.filter((line) => line.includes('\t')).length >= lines.length * 0.5) {
    way = 'tab';
    rows = readTable(all, '\t').map((row) => (row[0]?.trim() ? row : row.slice(1))); // 앞 칸이 비었으면 다음 칸부터
    const no = rows.filter((row) => row.length > 2 && /^\d+[.)]?$/.test(row[0].trim())).length; // 첫 칸이 번호인 표
    if (no >= rows.length * ENOUGH) rows = rows.map((row) => (/^\d+[.)]?$/.test(row[0].trim()) ? row.slice(1) : row));
    rows = rows.map((row) => row.filter((cell) => cell.trim())).map(([front = '', ...rest]) => [front, rest.join(' / ')]);
  } else {
    const plain = isNumbered(lines) ? lines.map((line) => line.replace(NUMBER, '')) : lines;
    const counts = Object.entries(WAYS).map(([name, cut]) => [name, plain.filter(cut).length]);
    way = counts.find(([, n]) => n >= plain.length * ENOUGH)?.[0] ?? '';
    if (!way && plain.length > 1 && plain.length % 2 === 0 && !counts.some(([, n]) => n > plain.length * 0.3)) way = 'turn'; // 한 줄은 앞, 다음 줄은 뒤
    if (way === 'turn') rows = plain.flatMap((line, i) => (i % 2 ? [] : [[line, plain[i + 1]]]));
    else {
      way ||= counts.reduce((best, now) => (now[1] > best[1] ? now : best))[0];
      rows = plain.map((line) => (way === 'sides' ? clearCut(line) : null) ?? WAYS[way](line) ?? Object.values(WAYS).map((cut) => cut(line)).find(Boolean) ?? [line, '']);
    }
  }
  // 짝 없는 'banana' 바로 다음 줄이 짝 없는 '바나나'면 두 줄을 한 장으로
  const [LATIN, KOREAN] = [/^[A-Za-z][A-Za-z' -]*$/, /^[가-힣][가-힣~, ]*$/];
  const alone = (row, kind) => row && !row[1]?.trim() && kind.test(row[0].trim());
  rows = rows.flatMap((row, i) => {
    if (alone(row, LATIN) && alone(rows[i + 1], KOREAN)) return [[row[0], rows[i + 1][0]]];
    return alone(row, KOREAN) && alone(rows[i - 1], LATIN) ? [] : [row];
  });
  const [cards, lost, seen] = [[], [], new Set()];
  for (const [a, b] of rows) {
    const [front, back] = [clean(a), clean(b)];
    if (!front && !back) continue;
    if (!front || !back || /^[=:：,\s–—-]+$/.test(front)) { lost.push([front, back].filter(Boolean).join(' ')); continue; }
    const id = `${front}\n${back}`;
    if (seen.has(id)) continue; // 똑같은 줄을 두 번 붙여 넣음
    seen.add(id);
    cards.push({ front, back });
  }
  return { cards, lost, way };
}

/** 카드 → 고칠 수 있는 글. '앞 = 뒤' 한 줄에 하나. = 이 들어 있으면 탭으로 */
export function writeCards(cards) {
  const mark = cards.some((c) => c.front.includes('=')) ? '\t' : ' = ';
  return cards.map((c) => c.front + mark + c.back).join('\n');
}
/** 글을 고친 뒤에도 그대로인 카드는 외운 기록을 이어 감. 앞면이 같으면 뒤만 고친 것으로 봄 */
export function keepRecords(before, after) {
  const pool = [...before];
  const take = (same) => { const i = pool.findIndex(same); return i < 0 ? null : pool.splice(i, 1)[0]; };
  const exact = after.map((card) => take((old) => old.front === card.front && old.back === card.back));
  return after.map((card, i) => { const old = exact[i] ?? take((o) => o.front === card.front) ?? take((o) => o.back === card.back); return old ? { ...old, ...card } : card; });
}

/* ---------- 쓴 답 맞춰 보기 ---------- */
const UNITS = [['킬로그램', 'kg'], ['그램', 'g'], ['킬로미터', 'km'], ['센티미터', 'cm'], ['밀리미터', 'mm'], ['미터', 'm'], ['리터', 'l'], ['퍼센트', '%'], ['프로', '%']];
/** 휴대폰 자판에 없는 ×, 말로 쓴 단위(2미터 = 2m)를 같게 봄. 숫자 뒤에 붙은 것만 */
const alike = (text) => UNITS.reduce((t, [word, sign]) => t.replace(new RegExp(`(\\d)\\s*${word}`, 'g'), `$1${sign}`), text).replace(/(\d)\s*(?:[x*×✕✖]|곱하기|곱)\s*(?=\d)/g, '$1×');
const timesOf = (text) => { const m = text.match(/^(\d+)×(\d+)$/); return m && m[1] * m[2]; };
const bare = (text) => alike(text.normalize('NFKC').toLowerCase()).replace(/[\s.,!?'"’‘“”·~\-_/()[\]]/g, '');
/** 뜻이 여럿이면('배, 선박 / 보내다') 하나만 써도 맞음. 괄호 안은 안 써도 됨 */
export function isRight(typed, answer) {
  const got = bare(typed);
  if (!got) return false;
  const full = [answer, answer.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')];
  const all = full.flatMap((t) => [t, ...t.split(/[,;/·]|\s\d\.\s?/)]).map(bare).filter(Boolean);
  if (all.includes(got) || (timesOf(got) !== null && all.some((t) => timesOf(t) === timesOf(got)))) return true; // 6 = 2 × 3 = 3 × 2
  const mine = typed.split(/[,;/]/).map(bare).filter(Boolean);
  return mine.length > 1 && mine.every((m) => all.includes(m));
}

/** 한 글자만 더하거나 빼거나 바꾸면 되는 답인가 (네 글자부터) */
export function isNear(typed, answer) {
  const mine = [...bare(typed)];
  return answer.split(/[,;/]/).map((t) => [...bare(t)]).some((want) => {
    if (want.length < 4 || Math.abs(want.length - mine.length) > 1) return false;
    let i = 0;
    while (i < want.length && want[i] === mine[i]) i += 1;
    const rest = (a, b) => a.join('') === b.join('');
    return rest(want.slice(i + 1), mine.slice(i + 1)) || rest(want.slice(i + 1), mine.slice(i)) || rest(want.slice(i), mine.slice(i + 1));
  });
}

/* ---------- 링크로 나누기 ---------- */
const flow = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const to64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function toLink({ name, cards }) {
  return to64(await flow(new TextEncoder().encode([name, ...cards.map((c) => `${c.front}\t${c.back}`)].join('\n')), new CompressionStream('deflate-raw')));
}
export async function fromLink(text) {
  const [name, ...lines] = new TextDecoder().decode(await flow(from64(text), new DecompressionStream('deflate-raw'))).split('\n');
  return { name: name.slice(0, 60), cards: lines.map((line) => { const [front = '', back = ''] = line.split('\t'); return { front, back }; }).filter((c) => c.front && c.back) };
}
