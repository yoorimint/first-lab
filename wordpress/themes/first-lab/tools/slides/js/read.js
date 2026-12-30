// 붙여 넣은 글 → 장들. 메모·AI 답·엑셀 표를 그대로 받음 (화면 없음)
// 장: { kind, title, sub, items: [{ text, level }], table: [[칸]], note, no }  글 안의 **굵게** 는 그대로 두고 그릴 때 나눔

/** '슬라이드 3: 제목', '[3장]', '3페이지 - 제목' 처럼 인공지능이 붙이는 장 표시 */
const MARK = /^[[(【<]?\s*(?:(?:슬라이드|페이지|장표|slide|page)\s*\d+|\d+\s*(?:장|페이지|번째 ?슬라이드))\s*[\])】>]?\s*(?:[:：.\-–|]\s*|$)/i;
const RULE = /^([-*_=])\1{2,}$/;
const LABEL = /^(?:제목|부제목?|소제목|내용|본문|핵심 ?내용|title|subtitle|content|body)\s*[:：]\s*/i;
const NOTE = /^(?:[[(]?\s*(?:발표자?\s*(?:메모|노트|대본|멘트)|발표 ?내용|대본|노트|메모|speaker ?notes?|notes?)\s*[\])]?)\s*[:：]\s*/i;
const BULLET = /^(\s*)(?:[-*•·▪◦○●■□▶※]|–)\s+/;
const NUMBER = /^(\s*)(\d{1,2})[.)]\s+/;
const DIVIDER = /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/; // | --- | --- |

const bare = (line) => line.replace(/\*\*|__/g, '').trim();
const depth = (space) => (space.replace(/\t/g, '    ').length >= 2 ? 1 : 0);
/** 표의 한 줄인가 → 칸들. 엑셀(탭)과 마크다운(|) */
function cellsOf(line) {
  if (line.includes('\t') && line.trim().includes('\t')) return line.split('\t').map((c) => c.trim());
  if (/^\s*\|.*\|\s*$/.test(line)) return line.trim().slice(1, -1).split('|').map((c) => bare(c));
  return null;
}

/** 글을 장 덩어리로 나눔: 제목 표시(#)가 있으면 그것, 없으면 '슬라이드 1', 그것도 없으면 빈 줄 */
function split(lines) {
  const heads = lines.filter((l) => /^#{1,2}\s/.test(l)).length;
  const marks = lines.filter((l) => MARK.test(bare(l.replace(/^#+\s*/, '')))).length;
  const parts = [[]];
  const cut = () => { if (parts.at(-1).length) parts.push([]); };
  if (marks > 1) {
    for (const line of lines) {
      const text = bare(line.replace(/^#+\s*/, ''));
      if (MARK.test(text)) { cut(); const rest = text.replace(MARK, ''); if (rest) parts.at(-1).push(`# ${rest}`); } else if (!RULE.test(line.trim())) parts.at(-1).push(line);
    }
  } else if (heads) {
    for (const line of lines) { if (/^#{1,2}\s/.test(line)) cut(); if (!RULE.test(line.trim())) parts.at(-1).push(line); }
  } else {
    for (const line of lines) { if (!line.trim() || RULE.test(line.trim())) cut(); else parts.at(-1).push(line); }
  }
  return parts.filter((part) => part.some((l) => l.trim()));
}

function pageOf(lines) {
  const page = { title: '', items: [], table: [], note: '', numbered: false, quote: '' };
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
    const body = (head ? `**${bare(head[1])}**` : line.replace(dot ? BULLET : no ? NUMBER : /^\s*/, '')).replace(LABEL, '').trim();
    if (body) page.items.push({ text: body, level: page.items.length ? depth((dot ?? no)?.[1] ?? '') : 0 });
  }
  page.numbered = numbers > 1 && numbers === page.items.filter((i) => !i.level).length;
  const wide = Math.max(0, ...page.table.map((r) => r.length));
  page.table = page.table.filter((r) => r.some(Boolean)).map((r) => Array.from({ length: wide }, (_, i) => r[i] ?? ''));
  return page;
}

export const numberOf = (text) => { const m = text.replace(/[,\s]/g, '').match(/^[₩$€¥]?(-?\d+(?:\.\d+)?)(%|퍼센트|원|만원|억|억원|명|개|건|회|점|시간|분|초|도|배|kg|km|cm|m|천원|백만원|조|조원|대|권|곳)?$/); return m ? Number(m[1]) : null; };
/** 첫 칸은 이름, 나머지는 모두 숫자인 표 → 막대그래프로 그릴 수 있음 */
export function isNumbers(table) {
  return table.length > 2 && table.length < 14 && table[0].length > 1 && table[0].length < 6 && table[0].slice(1).every((c) => numberOf(c) === null || /^(?:19|20)\d\d년?$/.test(c)) && table.slice(1).every((r) => r.slice(1).every((c) => numberOf(c) !== null));
}
/** '35% 주문 시간이 줄었습니다', '하루 150명' 처럼 숫자가 주인공인 짧은 줄 */
export const BIG = /^(?:약\s*)?([+\-−]?\d[\d,.]*\s?(?:%p?|퍼센트|배|명|건|개|원|만 ?원|억 ?원|억|조 ?원|시간|분|초|일|개월|년|회|위|점|곳|대|km|kg)?)\s*[:：\-–|]?\s+(.{2,40})$/;

/** 이 장을 무엇으로 그릴까 */
function kindOf(page, i, count) {
  const tops = page.items.filter((x) => !x.level);
  if (page.table.length > 1) return isNumbers(page.table) ? 'chart' : 'table';
  if (page.quote) return 'quote';
  if (i === 0 && page.items.length < 4 && page.items.every((x) => x.text.length < 60)) return 'cover';
  if (!page.items.length) return i === count - 1 && /감사|끝|질문|Q ?& ?A|thank/i.test(page.title) ? 'end' : 'section';
  if (tops.length > 0 && tops.length < 5 && tops.length === page.items.length && page.items.every((x) => BIG.test(bare(x.text)))) return 'number';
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

export function readSlides(text) {
  const parts = split(text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').replace(/[\u200b\u00a0]/g, ' ').split('\n'));
  const pages = parts.map(pageOf).filter((p) => p.title || p.items.length || p.table.length).flatMap(spread);
  return pages.map((page, i) => ({ ...page, kind: kindOf(page, i, pages.length) }));
}
/** 글 한 줄 → [{ text, bold }] */
export const runsOf = (text) => text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) => (/^\*\*.+\*\*$/.test(t) ? { text: t.slice(2, -2), bold: true } : { text: t.replace(/\*\*/g, ''), bold: false }));
/** 지금 고를 수 있는 모양들 (없는 내용으로 그리는 것은 뺌) */
export function kindsFor(page) {
  const list = [];
  if (page.table.length > 1) list.push('table', ...(isNumbers(page.table) ? ['chart', 'line'] : []));
  if (page.items.length) list.push('list', ...(page.items.length < 7 ? ['cards'] : []), ...(page.items.length > 1 && page.items.length < 7 ? ['steps'] : []), ...(page.items.filter((x) => !x.level).length === 2 ? ['compare'] : []), ...(page.items.length < 5 && page.items.every((x) => BIG.test(bare(x.text))) ? ['number'] : []));
  if (page.quote || page.items.length < 3) list.push('quote');
  return [...list, 'cover', 'section'];
}
