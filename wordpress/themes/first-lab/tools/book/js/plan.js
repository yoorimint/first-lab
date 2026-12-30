// 토막 목록과 장 나누는 자리 → 장 목록. 화면 없이 검사할 수 있는 것만
import { findHeads } from './text.js';

/**
 * cut: { at: 장이 시작하는 토막, title, level, own: 그 토막 자체가 제목이면 true (본문에 또 안 넣음) }
 * 토막에 off 가 있으면 뺀 줄
 */
export const cutsOf = (blocks, how) => findHeads(blocks, how).map((head) => ({ ...head, own: how.way !== 'gap' || Boolean(head.title) }));

/** 장마다 { title, level, from, to, blocks: [번호, …] }. 첫 제목 앞의 글은 이름 없는 장 */
export function chaptersOf(blocks, cuts) {
  const out = [];
  const add = (cut, from, to) => {
    const inside = [];
    for (let i = from; i < to; i += 1) if (!blocks[i].off && (blocks[i].html || blocks[i].text)) inside.push(i);
    if (cut.title || inside.length) out.push({ ...cut, cut, from, to, blocks: inside });
  };
  add({ title: '', level: 1, at: -1 }, 0, cuts[0]?.at ?? blocks.length);
  cuts.forEach((cut, i) => add(cut, cut.at + (cut.own ? 1 : 0), cuts[i + 1]?.at ?? blocks.length));
  return out;
}
/** 짧은 줄뿐인 글(시·가사)인지: 들여쓰기와 양쪽 맞춤을 끄려고 */
export function isVerse(blocks) {
  const sizes = blocks.map(({ text }) => text.length).filter(Boolean).sort((a, b) => a - b);
  return sizes.length > 5 && sizes[Math.floor(sizes.length / 2)] <= 16 && sizes[Math.floor(sizes.length * 0.9)] <= 30;
}
/** 여러 권을 이은 책: 권마다 장이 여럿이면 '1권' 같은 큰 제목을 앞에 둠. parts: [{ from: 시작 토막, title, cuts }] */
export function withVolumes(parts, shared) {
  const many = parts.length > 1 && parts.every(({ cuts }) => cuts.length > 1);
  return parts.flatMap(({ from, title, cuts }) => {
    if (!many) return cuts;
    const name = title.startsWith(shared) ? title.slice(shared.length).replace(/^[\s\-_.,(]+/, '') : title;
    return [{ at: from, title: name || title, level: 1, own: false }, ...cuts.map((cut) => ({ ...cut, level: Math.min(3, cut.level + 1) }))];
  });
}
/** 장 하나를 제목째 뺌 (줄은 off 로만 표시해 되돌릴 수 있게) → 남은 자리 */
export function dropChapter(blocks, cuts, chapter) {
  const start = chapter.at < 0 ? chapter.from : chapter.at;
  for (let i = start; i < chapter.to; i += 1) blocks[i].off = true;
  return cuts.filter((cut) => cut !== chapter.cut);
}
/** 책 앞머리에 '홍길동 지음'·'지은이: 홍길동'으로 적힌 이름 */
export function authorIn(blocks) {
  for (const { text } of blocks.slice(0, 5)) {
    const found = /^([가-힣]{2,5}|[A-Za-z][A-Za-z. ]{1,24}?)\s*(?:지음|씀|저)$/.exec(text.trim()) ?? /^(?:(?:지은이|글쓴이|작가|저자)\s*[:：|]?\s+|글\s*[:：|]\s*)([가-힣A-Za-z][가-힣A-Za-z. ]{1,19})$/.exec(text.trim());
    if (found) return found[1].trim();
  }
  return '';
}
/** 책 앞머리에 제목·지은이만 적힌 줄은 표지와 겹치니 뺌 */
export function dropTitle(blocks, { title, author }) {
  const bare = (text) => text.replace(/[\s<>《》「」『』[\]()]/g, '');
  const known = new Set([title, author, `${title}${author}`, `지은이${author}`, `지은이:${author}`, `글쓴이${author}`, `저자${author}`, `작가${author}`, `${author}지음`, `${author}씀`, `${author}저`, `글${author}`].filter(Boolean).map(bare));
  for (const block of blocks.slice(0, 4)) { if (!block.text || !known.has(bare(block.text))) break; block.off = true; }
}

/** 장 안의 연결(#이름)을 그 이름이 있는 파일로. 없는 곳을 가리키면 연결만 뗌 */
export function linkUp(chapters, fileOf) {
  const home = new Map();
  chapters.forEach(({ html }, i) => { for (const block of html) for (const [, id] of block.matchAll(/ id="([^"]+)"/g)) home.set(id, i); });
  return chapters.map((chapter, i) => ({
    ...chapter,
    html: chapter.html.map((block) => block.replace(/<a( id="[^"]*")? href="#([^"]+)">([^]*?)<\/a>/g, (all, own = '', id, inner) => (!home.has(id) ? (own ? `<span${own}>${inner}</span>` : inner) : `<a${own} href="${home.get(id) === i ? '' : fileOf(home.get(id))}#${id}">${inner}</a>`))),
  }));
}
export const toText = (chapters) => chapters.map(({ title, lines }) => [title, ...lines].filter(Boolean).join('\r\n\r\n')).join('\r\n\r\n\r\n');
