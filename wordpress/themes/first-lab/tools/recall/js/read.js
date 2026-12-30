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
    const numbered = lines.filter((line) => /^\d+\s*[.)]\s*\S/.test(line)).length >= lines.length * ENOUGH;
    const plain = numbered ? lines.map((line) => line.replace(/^\d+\s*[.)]\s*/, '')) : lines;
    const counts = Object.entries(WAYS).map(([name, cut]) => [name, plain.filter(cut).length]);
    way = counts.find(([, n]) => n >= plain.length * ENOUGH)?.[0] ?? '';
    if (!way && plain.length > 1 && plain.length % 2 === 0 && !counts.some(([, n]) => n > plain.length * 0.3)) way = 'turn'; // 한 줄은 앞, 다음 줄은 뒤
    if (way === 'turn') rows = plain.flatMap((line, i) => (i % 2 ? [] : [[line, plain[i + 1]]]));
    else {
      way ||= counts.reduce((best, now) => (now[1] > best[1] ? now : best))[0];
      rows = plain.map((line) => WAYS[way](line) ?? Object.values(WAYS).map((cut) => cut(line)).find(Boolean) ?? [line, '']);
    }
  }
  const [cards, lost, seen] = [[], [], new Set()];
  for (const [a, b] of rows) {
    const [front, back] = [clean(a), clean(b)];
    if (!front && !back) continue;
    if (!front || !back) { lost.push(front || back); continue; }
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
const bare = (text) => text.normalize('NFKC').toLowerCase().replace(/[\s.,!?'"’‘“”·~\-_/()[\]]/g, '');
/** 뜻이 여럿이면('배, 선박 / 보내다') 하나만 써도 맞음. 괄호 안은 안 써도 됨 */
export function isRight(typed, answer) {
  const got = bare(typed);
  if (!got) return false;
  const full = [answer, answer.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')];
  const all = full.flatMap((t) => [t, ...t.split(/[,;/·]|\s\d\.\s?/)]).map(bare).filter(Boolean);
  if (all.includes(got)) return true;
  const mine = typed.split(/[,;/]/).map(bare).filter(Boolean);
  return mine.length > 1 && mine.every((m) => all.includes(m));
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
