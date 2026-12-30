// 붙여 넣은 글 → 장들. 메모·AI 답·엑셀 표를 그대로 받음 (화면 없음)
// 장: { kind, title, sub, items: [{ text, level }], table: [[칸]], note, no }  글 안의 **굵게** 는 그대로 두고 그릴 때 나눔

/** '슬라이드 3: 제목', '[3장]', '3페이지 - 제목' 처럼 인공지능이 붙이는 장 표시 */
const MARK = /^[[(【<]?\s*(?:(?:슬라이드|페이지|장표|slide|page)\s*\d+|\d+\s*(?:장|페이지|번째 ?슬라이드))\s*[\])】>]?\s*(?:[:：.\-–|]\s*|$)/i;
const RULE = /^(?:([-*_=])\1{2,}|```\w*)$/; // 가로줄, 인공지능 답을 감싼 표시
const CHAT = /(?:니다|어요|아요|게요|까요|세요|sure|here)[.!?:~]*$/i; // 인공지능이 답 앞뒤에 붙인 인사
const OFFER = /필요하시면|원하시면|원하신다면|추가로|더 .*드릴|혹시|도움이/;
const isChat = (line) => !line.trim() || RULE.test(line.trim()) || CHAT.test(bare(line).replace(/[^가-힣A-Za-z.!?]+$/, ''));
const LABEL = /^(?:제목|부제목?|소제목|내용|본문|핵심 ?내용|title|subtitle|content|body)\s*[:：]\s*/i;
const NOTE = /^(?:[[(]?\s*(?:발표자?\s*(?:메모|노트|대본|멘트)|발표 ?내용|대본|노트|메모|speaker ?notes?|notes?)\s*[\])]?)\s*[:：]\s*/i;
const BULLET = /^(\s*)(?:[-*•·▪◦○●■□▶※]|–)\s+/;
const NUMBER = /^(\s*)(\d{1,2})[.)]\s+/;
const DIVIDER = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/; // | --- | --- |

/** '제목: ', '**부제:** ' 같은 이름표를 뗌 */
const unlabel = (text) => text.replace(/^\*\*([^*]+[:：])\s*\*\*\s*/, (all, name) => (LABEL.test(name) ? '' : all)).replace(LABEL, '');
const bare = (line) => line.replace(/\*\*|__/g, '').trim();
const depth = (space) => (space.replace(/\t/g, '    ').length >= 2 ? 1 : 0);
/** 표의 한 줄인가 → 칸들. 엑셀(탭)과 마크다운(|) */
function cellsOf(line) {
  if (line.includes('\t') && line.trim().includes('\t')) return line.split('\t').map((c) => c.trim());
  if (/^\s*\|.*\|\s*$/.test(line)) return line.trim().slice(1, -1).split('|').map((c) => bare(c));
  return null;
}

/** 인공지능이 앞뒤에 붙인 인사말 줄을 비움 (줄 번호는 그대로) */
function hush(lines, isHead) {
  const first = lines.findIndex(isHead);
  const out = [...lines];
  if (first > 0 && lines.slice(0, first).every(isChat)) out.fill('', 0, first);
  let last = lines.length;
  while (last > first + 1 && isChat(lines[last - 1]) && !isHead(lines[last - 1]) && !BULLET.test(lines[last - 1]) && !NOTE.test(bare(lines[last - 1]))) last -= 1;
  if (OFFER.test(lines.slice(last).join(' '))) out.fill('', last);
  return out;
}
/** 글을 장 덩어리로 나눔: 제목 표시(#)가 있으면 그것, 없으면 '슬라이드 1', 그것도 없으면 빈 줄 → [{ at: 시작 줄, lines }] */
/** 장을 무엇으로 나눈 글인가 */
function styleOf(lines) {
  if (lines.filter((l) => MARK.test(bare(l.replace(/^#+\s*/, '')))).length > 1) return 'mark';
  return lines.some((l) => /^#{1,2}\s/.test(l)) ? 'head' : 'blank';
}
const isMark = (line) => MARK.test(bare(line.replace(/^#+\s*/, '')));
const isHead = (line) => /^#{1,2}\s/.test(line);
function split(raw) {
  const style = styleOf(raw);
  const lines = style === 'blank' ? raw : hush(raw, style === 'mark' ? isMark : isHead);
  const parts = [{ at: 0, lines: [] }];
  const cut = (at) => { if (parts.at(-1).lines.length) parts.push({ at, lines: [] }); else parts.at(-1).at = at; };
  const add = (line) => parts.at(-1).lines.push(line);
  if (style === 'mark') {
    for (const [i, line] of lines.entries()) {
      const text = bare(line.replace(/^#+\s*/, ''));
      if (MARK.test(text)) { cut(i); const rest = text.replace(MARK, ''); if (rest) add(`# ${rest}`); } else if (!RULE.test(line.trim())) add(line);
    }
  } else if (style === 'head') {
    for (const [i, line] of lines.entries()) { if (/^#{1,2}\s/.test(line)) cut(i); if (!RULE.test(line.trim())) add(line); }
  } else {
    for (const [i, line] of lines.entries()) { if (!line.trim() || RULE.test(line.trim())) cut(i + 1); else add(line); }
  }
  return parts.filter((part) => part.lines.some((l) => l.trim()));
}

function pageOf({ at, lines }) {
  const page = { at, title: '', items: [], table: [], note: '', numbered: false, quote: '' };
  let numbers = 0;
  let noting = false;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    const text = line.trim();
    if (!text) { noting = false; continue; }
    if (NOTE.test(bare(text))) { noting = true; page.note += `${page.note ? '\n' : ''}${bare(text).replace(NOTE, '')}`; continue; }
    if (noting) { page.note += `\n${bare(text)}`; continue; }
    if (DIVIDER.test(text)) continue;
    const cells = cellsOf(line);
    if (cells && page.title) { page.table.push(cells); continue; }
    const head = text.match(/^#{1,6}\s+(.*)$/);
    if (!page.title) { page.title = bare((head?.[1] ?? text).replace(BULLET, '').replace(LABEL, '')); continue; }
    if (/^>\s*/.test(text)) { page.quote += `${page.quote ? ' ' : ''}${bare(text.replace(/^>\s*/, ''))}`; continue; }
    const [dot, no] = [line.match(BULLET), line.match(NUMBER)];
    if (no) numbers += 1;
    const body = unlabel(head ? `**${bare(head[1])}**` : line.replace(dot ? BULLET : no ? NUMBER : /^\s*/, '')).trim();
    if (body) page.items.push({ text: body, level: page.items.length ? depth((dot ?? no)?.[1] ?? '') : 0, ...(no && { no: Number(no[2]) }) });
  }
  const named = lines.find((l) => /^\W*제목\s*[:：]/.test(bare(l)));
  if (named && page.items.length) { // '슬라이드 1: 표지' 아래에 '제목: 환경 보호' 가 따로 있는 글
    const real = bare(named.replace(BULLET, '')).replace(LABEL, '');
    const k = page.items.findIndex((x) => bare(x.text) === real);
    if (k >= 0) { page.items.splice(k, 1); page.title = real; }
  }
  page.numbered = numbers > 1 && numbers === page.items.filter((i) => !i.level).length;
  if (!page.numbered) for (const x of page.items) delete x.no;
  const wide = Math.max(0, ...page.table.map((r) => r.length));
  page.table = page.table.filter((r) => r.some(Boolean)).map((r) => Array.from({ length: wide }, (_, i) => r[i] ?? ''));
  return page;
}

export const numberOf = (text) => { const m = text.replace(/[,\s]/g, '').match(/^[₩$€¥]?(-?\d+(?:\.\d+)?)(%|퍼센트|원|만원|억|억원|명|개|건|회|점|시간|분|초|도|배|kg|km|cm|m|천원|백만원|조|조원|대|권|곳)?$/); return m ? Number(m[1]) : null; };
/** 첫 칸은 이름, 나머지는 모두 숫자인 표 → 막대그래프로 그릴 수 있음 */
export function isNumbers(table) {
  return table.length > 2 && table.length < 14 && table[0].length > 1 && table[0].length < 6 && table[0].slice(1).every((c) => numberOf(c) === null || /^(?:19|20)\d\d년?$/.test(c)) && table.slice(1).every((r) => r.slice(1).every((c) => numberOf(c) !== null));
}
const UNIT = '%p?|퍼센트|배|명|건|개|원|만 ?원|억 ?원|억|조 ?원|시간|분|초|일|개월|주|년|회|번|위|점|곳|대|가지|종류?|마리|그루|잔|장|쪽|권|톤|km|kg';
const HEAD_NUMBER = new RegExp(`^(?:약\\s*)?([+\\-−]?\\d[\\d,.]*\\s?(?:${UNIT})?)\\s*[:：\\-–|]?\\s+(.{2,40})$`);
const TAIL_NUMBER = new RegExp(`^(.{1,40}?)\\s*[:：]?\\s+(?:약\\s*)?([+\\-−]?\\d[\\d,.]*\\s?(?:${UNIT}))$`);
/** 숫자가 주인공인 짧은 줄 → [숫자, 말]. '35% 줄어든 시간', '밥을 줘도 된다 34명', '하루 손님: 150명'. 아니면 null */
export function bigOf(text) {
  const t = bare(text);
  const head = t.match(HEAD_NUMBER);
  if (head) return [head[1], head[2]];
  const tail = t.match(TAIL_NUMBER);
  return tail && !/\d\s*(?:년|월|시|:)$/.test(tail[1]) ? [tail[2], tail[1]] : null; // '5월 6일', '9시 30분' 은 날짜와 시각
}
/** 숫자 줄들이 단위가 같으면 그래프로 그릴 표로. 아니면 null */
export function tableOf(page) {
  if (page.table.length > 1) return page.table;
  const list = page.items.map((x) => bigOf(x.text));
  if (list.length < 2 || list.includes(null)) return null;
  const units = new Set(list.map(([n]) => n.replace(/^[^가-힣A-Za-z%]+/, '')));
  const table = [['', page.title], ...list.map(([n, say]) => [say, n])];
  return units.size === 1 && table.slice(1).every((r) => numberOf(r[1]) !== null) ? table : null;
}

/** 이 장을 무엇으로 그릴까 */
function kindOf(page, i, count) {
  const tops = page.items.filter((x) => !x.level);
  if (page.table.length > 1) return isNumbers(page.table) ? 'chart' : 'table';
  if (page.quote) return 'quote';
  if (i === 0 && page.items.length < 4 && page.items.every((x) => x.text.length < 60)) return 'cover';
  if (i && i === count - 1 && page.items.length < 4 && /감사|끝|질문|Q ?& ?A|thank/i.test(page.title)) return 'end';
  if (!page.items.length) return 'section';
  if (tops.length > 0 && tops.length < 5 && tops.length === page.items.length && page.items.every((x) => bigOf(x.text))) return 'number';
  if (tops.length > 4 && tops.length < 14 && tableOf(page)) return 'chart';
  if (page.numbered && tops.length > 2 && tops.length < 6 && tops.every((x) => x.text.length < 60)) return 'steps';
  const named = tops.filter((x) => /^(?:\*\*)?[^:：]{1,20}(?:\*\*)?\s*[:：]\s*\S/.test(x.text)).length;
  if (tops.length > 1 && tops.length < 7 && named === tops.length && page.items.length === tops.length) return 'cards';
  const parents = tops.filter((x) => page.items[page.items.indexOf(x) + 1]?.level).length;
  if (tops.length === 2 && parents === 2) return 'compare';
  return 'list';
}

const MOST = 7; // 한 장에 이보다 많으면 다음 장으로
/** 글이 너무 많은 장은 '(이어서)'로 나눔 */
function spread(page) {
  if (page.table.length > 11) {
    const [head, ...rows] = page.table;
    return Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => ({ ...page, table: [head, ...rows.slice(i * 10, i * 10 + 10)], items: i ? [] : page.items, note: i ? '' : page.note }));
  }
  const weight = (x) => Math.max(1, Math.ceil(bare(x.text).length / 42));
  if (page.items.reduce((n, x) => n + weight(x), 0) <= MOST + 2) return [page];
  const pages = [[]];
  let n = 0;
  for (const item of page.items) {
    if (n + weight(item) > MOST && !item.level && pages.at(-1).length) { pages.push([]); n = 0; }
    if (n + weight(item) > MOST + 4) { pages.push([]); n = 0; }
    pages.at(-1).push(item);
    n += weight(item);
  }
  return pages.map((items, i) => ({ ...page, items, note: i ? '' : page.note }));
}

const linesOf = (text) => text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').replace(/[\u200b\u00a0]/g, ' ').split('\n');
export function readSlides(text) {
  const parts = split(linesOf(text));
  const pages = parts.map(pageOf).filter((p) => p.title || p.items.length || p.table.length).flatMap(spread);
  return pages.map((page, i) => ({ ...page, kind: kindOf(page, i, pages.length) }));
}
/** 장마다의 글 조각 [{ at, lines }]. at 은 readSlides 의 at 과 같음 */
const pieces = (text) => { const lines = linesOf(text); const starts = split(lines).map((p) => p.at); return starts.map((at, i) => ({ at, text: lines.slice(at, starts[i + 1] ?? lines.length).join('\n').trim() })); };
const join = (list) => list.map((p) => p.text).join('\n\n');
/** 줄 at 에서 시작하는 장을 step 만큼 옮긴 글 */
export function movePage(text, at, step) {
  const list = pieces(text);
  const i = list.findIndex((p) => p.at === at);
  const to = Math.max(0, Math.min(list.length - 1, i + step));
  list.splice(to, 0, ...list.splice(i, 1));
  return join(list);
}
export const dropPage = (text, at) => join(pieces(text).filter((p) => p.at !== at));
/** 그 장 뒤에 새 장. 쓰던 글의 나누는 방식을 따라감 */
export function addPage(text, at) {
  const list = pieces(text);
  const i = list.findIndex((p) => p.at === at);
  const sign = text.match(/^(#+\s*)?.*$/m)?.[1] ?? text.match(/^#+\s*(?=(?:\*\*)?(?:슬라이드|페이지|\d+장))/m)?.[0] ?? '';
  const head = { mark: `${sign}슬라이드 ${i + 2}: 새 장`, head: '## 새 장', blank: '새 장' }[styleOf(linesOf(text))];
  list.splice(i + 1, 0, { text: `${head}\n- 여기에 내용` });
  return join(list);
}
/** 글 한 줄 → [{ text, bold }] */
export const runsOf = (text) => text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) => (/^\*\*.+\*\*$/.test(t) ? { text: t.slice(2, -2), bold: true } : { text: t.replace(/\*\*/g, ''), bold: false }));
/** 지금 고를 수 있는 모양들 (없는 내용으로 그리는 것은 뺌) */
export function kindsFor(page) {
  const list = [];
  if (page.table.length > 1) list.push('table', ...(isNumbers(page.table) ? ['chart', 'line'] : []));
  if (page.items.length) list.push('list', ...(page.items.length < 7 ? ['cards'] : []), ...(page.items.length > 1 && page.items.length < 7 ? ['steps'] : []), ...(page.items.filter((x) => !x.level).length === 2 ? ['compare'] : []), ...(page.items.length < 5 && page.items.every((x) => bigOf(x.text)) ? ['number'] : []), ...(!page.table.length && tableOf(page) ? ['chart', 'line'] : []));
  if (page.quote || page.items.length < 3) list.push('quote');
  if (page.photo) list.push('photo');
  return [...list, 'cover', 'section', 'end'];
}
