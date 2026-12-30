// 외국어 논문·보고서 PDF → 책 토막. 문단은 이어 붙이고, 그림·표·수식은 그 자리를 잘라 그림으로 넣음
import { esc } from '../../pdf/js/office.js';
import { canvasBytes, renderPage, tick } from '../../pdf/js/view.js';
import { chain, glue, isFormula, tokenIndex, TOKENS } from '../../translate/js/blocks.js';
import { readPaper } from '../../translate/js/paper.js';
import { para, picture } from './blocks.js';

/** 한글이 거의 없는 글인지 */
export function isForeign(paras) {
  const text = paras.join('').slice(0, 60000);
  const count = (kind) => text.match(kind)?.length ?? 0;
  return count(/[A-Za-z]/g) > 400 && count(/[가-힣]/g) < count(/[A-Za-z]/g) * 0.05;
}

const NAMED = /^(?:abstract|introduction|conclusions?|references|bibliography|acknowledge?ments?|appendix(?: [A-Z])?|discussion|related work|background|methods?|results|preface|contents|summary)\.?$/i;
const NUMBERED = /^((?:\d{1,2}|[A-Z])(?:\.\d{1,2}){0,3})\.?\s+(?=[A-Z“"])/;
const CAPTION = /^(?:fig(?:ure)?\.?|table|algorithm|chart|listing)\s*\d+/i;
const letters = (text) => text.replace(/\s/g, '').length;
const foot = (block) => block.y + block.h;

const REFERENCE = /^\s*\[\d+\]\s/;
/** 참고 문헌의 다음 줄인지 (숫자가 많아 수식처럼 보이는 줄도 있음) */
function continues(before, block) {
  if (block.lines.length > 1 || REFERENCE.test(block.text)) return false;
  const last = foot(before) - foot(block);
  if (Math.abs(last) < block.size * 0.3) return block.x > before.x; // 같은 줄에서 넓게 벌어진 조각
  return last < 0 && block.y - foot(before) < block.size * 0.6 && Math.abs(block.x - before.x) < block.size * 3;
}
function join(before, block) {
  before.text = glue(before.text, block.text.replace(TOKENS, (one) => block.tokens[tokenIndex(one)]?.text ?? ''));
  before.h = foot(block) - before.y;
  before.w = Math.max(before.w, block.x + block.w - before.x);
}

/** 쪽마다 문단 상자를 나눔: body 본문·제목·그림 설명, notes 각주, 나머지는 그림으로 뜰 자리 */
export function sortOut(pages) {
  const all = pages.flatMap((page) => page.blocks);
  const sizes = new Map();
  for (const { size, text } of all) { const key = Math.round(size * 2) / 2; sizes.set(key, (sizes.get(key) ?? 0) + letters(text)); }
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0][0]; // 본문 글씨 크기
  const seen = new Map(); // 쪽마다 같은 자리에 되풀이되는 머리말
  for (const { blocks } of pages) for (const key of new Set(blocks.map((b) => `${Math.round(b.y / 4)}|${b.text.replace(/\d+/g, '#')}`))) seen.set(key, (seen.get(key) ?? 0) + 1);
  return { usual, pages: pages.map((page) => {
    const [body, notes, running] = [[], [], []];
    const [kept, joined] = [new Set(), new Set()];
    for (const block of page.blocks) {
      const text = block.text.trim();
      const edge = block.y < page.height * 0.09 || foot(block) > page.height * 0.91;
      const alone = block.lines.every(({ beside }) => beside < 3) || (block.w > page.width * 0.25 && (text.match(/[A-Za-z]{3,}/g) ?? []).length > 3); // 옆 단의 표와 나란해도 글줄이면 본문
      const big = block.size > usual * 1.12;
      const before = body.at(-1);
      if (before && REFERENCE.test(before.text) && continues(before, block)) { join(before, block); joined.add(block); kept.add(block); }
      else if (edge && (/^[-–—\s]*(?:\d{1,4}|[ivxl]{1,6})[-–—\s]*$/.test(text) || seen.get(`${Math.round(block.y / 4)}|${block.text.replace(/\d+/g, '#')}`) > 2)) running.push(block);
      else if (block.size < usual * 0.94 && block.y > page.height * 0.5 && block.lines.length && /^(?:[\d*†‡§¶∗]|[a-z]\s)/.test(text.replace(TOKENS, '*')) && letters(text) > 25 && block.w > page.width * 0.2) notes.push(block);
      else if (CAPTION.test(text) && letters(text) > 8) body.push(Object.assign(block, { caption: true }));
      else if (REFERENCE.test(text)) body.push(block); // 참고 문헌
      else if (isFormula(block.text)) continue;
      else if (headOf(block, usual) || (alone && (big || block.size > usual * 0.84) && (block.lines.length > 1 || block.w > page.width * 0.3 || /[.!?:]$/.test(text)))) body.push(block);
    }
    for (const block of [...body, ...notes, ...running]) kept.add(block);
    const loose = page.blocks.filter((block) => !kept.has(block));
    const few = (block) => loose.reduce((n, b) => n + (Math.abs(b.y - block.y) < block.size * 6 ? b.lines.length : 0), 0) < 3;
    const lone = loose.filter((block) => block.lines.every(({ beside }) => beside === 1) && !isFormula(block.text) && letters(block.text) > 7 && few(block)); // 그림 속 낱말이 아니라 홀로 선 짧은 줄 (지은이 이름)
    return { ...page, blocks: page.blocks.filter((block) => !joined.has(block)), body: page.blocks.filter((block) => body.includes(block) || lone.includes(block)), notes, running };
  }) };
}
/** 제목이면 깊이(1~3), 아니면 0 */
export function headOf(block, usual) {
  const text = block.text.trim();
  if (block.lines.length > 2 || letters(text) > 90 || letters(text) < 3 || /[,;]$/.test(text)) return 0;
  const strong = block.bold || block.size > usual * 1.08;
  const number = text.match(NUMBERED);
  if (number && strong && !/\.$/.test(text)) return Math.min(3, number[1].split('.').length);
  if (NAMED.test(text) && (strong || text === text.toUpperCase())) return 1;
  return block.bold && block.size > usual * 1.12 && block.lines[0].beside === 1 && /^[A-Z][a-z]/.test(text) && !/[.:]$/.test(text) ? 1 : 0;
}

/** 한 단에서 본문 상자 사이의 빈 자리 [{ x, y, w, h, before: 그 뒤의 상자 }] */
export function holesIn({ body, notes, running, blocks, width, height }) {
  const kept = [...body, ...notes, ...running];
  const loose = blocks.filter((block) => !kept.includes(block));
  const column = (b) => (b.x + b.w < width * 0.53 ? 0 : b.x > width * 0.47 ? 1 : 2);
  const two = [0, 1].every((side) => body.filter((b) => column(b) === side && b.lines.length > 2).length);
  const holes = [];
  const margin = Math.min(width * 0.12, ...kept.map(({ x }) => x));
  const across = loose.filter((b) => two && column(b) === 2); // 두 단에 걸친 표·그림은 가르지 않음
  for (const side of two ? [...(across.length ? [2] : []), 0, 1] : [2]) {
    const [x0, x1] = side === 2 ? [margin, width - margin] : side ? [width * 0.505, width - margin] : [margin, width * 0.495];
    const mine = kept.filter((b) => side === 2 || [side, 2].includes(column(b))).sort((a, b) => a.y - b.y);
    const inside = loose.filter((b) => (!two || column(b) === side));
    let from = height * 0.05;
    for (const block of [...mine, null]) {
      const to = block ? block.y : height * 0.93;
      const some = inside.filter((b) => b.y + b.h / 2 > from && b.y + b.h / 2 < to);
      const wide = two && side === 2;
      const taken = holes.some((h) => h.w > x1 - x0 && h.y < to && h.y + h.h > from);
      if (to - from > 14 && !taken && (some.length || (!wide && to - from > 40))) holes.push({ x: x0, y: from, w: x1 - x0, h: to - from, before: body.includes(block) ? block : null, side });
      from = Math.max(from, block ? foot(block) : from);
    }
  }
  return holes;
}

/** 문장 속 수식: 위아래로 작게 붙은 글자는 첨자로 */
function mathOf({ text, parts = [] }) {
  if (!parts.length) return esc(text);
  const base = parts.reduce((a, b) => (b.size > a.size * 1.05 ? b : a));
  return parts.map((part) => { const off = part.y - base.y; const tag = part.size > base.size * 0.85 || Math.abs(off) < base.size * 0.08 ? '' : off < 0 ? 'sup' : 'sub'; const word = esc(part.text.trim()); return tag && word ? `<${tag}>${word}</${tag}>` : word; }).join('').replace(/<\/(su[bp])><\1>/g, '');
}
/** 위아래로 쌓인 수식(분수·합·루트)인지. 글자로 펴면 뜻이 달라짐 */
export const isStacked = ({ text, parts = [] }) => /[√∑∏∫]/.test(text) || parts.some((a, i) => parts.slice(i + 1).some((b) => Math.abs(a.y - b.y) > Math.max(a.size, b.size) * 0.55 && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > Math.min(a.w, b.w) * 0.5 && Math.min(a.size, b.size) > Math.max(a.size, b.size) * 0.85));

/** 줄 끝에서 갈려 붙은 말 가운데 원래 붙임표가 있던 것 → Map(붙은 꼴 → 붙임표 꼴). 같은 글에 쓰인 꼴을 보고 가림 */
export function hyphensOf(blocks) {
  const lines = blocks.flatMap((block) => block.lines.map((line, i, all) => [line.text?.trim() ?? '', all[i + 1]?.text?.trim() ?? '']));
  const words = new Set(lines.flatMap(([line], i) => (/-$/.test(lines[i - 1]?.[0]) ? line.replace(/^\S+/, '') : line).replace(/\S+-$/, '').split(/[^A-Za-z-]+/)).map((word) => word.toLowerCase()));
  const plain = new Set([...words].flatMap((word) => [word, ...word.split('-')]));
  const out = new Map();
  for (const [line, next] of lines) {
    const [, before] = line.match(/([A-Za-z][A-Za-z-]*)-$/) ?? [];
    const [after] = next.match(/^[a-z]+(?:-[A-Za-z]+)*/) ?? [];
    if (!before || !after) continue;
    const [left, right] = [before.split('-').at(-1), after.split('-')[0]].map((word) => word.toLowerCase());
    if (words.has(`${before}-${after}`.toLowerCase()) || (!plain.has(left + right) && left.length > 1 && right.length > 1 && plain.has(left) && plain.has(right))) out.set(before + after, `${before}-${after}`);
  }
  return out;
}

const NONE = new Map();
/** drawn: 그림으로 뜬 수식, hyphens: 붙임표를 되살릴 말 */
function written(boxes, { drawn = NONE, hyphens = NONE } = {}) {
  const tokens = [];
  const raw = boxes.map((b) => b.text.replace(TOKENS, (one) => String.fromCharCode(0xe000 + tokens.push(b.tokens[tokenIndex(one)]) - 1))).reduce(glue).trim().replace(/[A-Za-z][A-Za-z-]+/g, (word) => hyphens.get(word) ?? word);
  const fill = (how) => (one) => { const token = tokens[tokenIndex(one)]; return token ? how(token) : ''; };
  return { text: raw.replace(TOKENS, fill(({ text }) => text)), html: esc(raw).replace(TOKENS, fill((token) => drawn.get(token) ?? mathOf(token))) };
}

const DPI = 170;
/** 쪽에서 한 자리를 잘라 냄. 빈 종이면 null */
function cutOut(canvas, scale, { x, y, w, h }, least = 6) {
  const [left, top, wide, tall] = [x, y, w, h].map((v) => Math.max(0, Math.round(v * scale)));
  const width = Math.min(wide, canvas.width - left);
  const height = Math.min(tall, canvas.height - top);
  if (width < 8 || height < 8) return null;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(left, top, width, height);
  const dark = (j) => { for (let i = 0; i < width; i += 1) { const p = (j * width + i) * 4; if (data[p] + data[p + 1] + data[p + 2] < 690) return true; } return false; };
  let [from, to] = [0, height]; // 가장자리에 닿은 잉크는 위아래 글줄에서 삐져나온 것
  for (const most = 5 * scale; from < most && dark(from);) from += 1;
  for (const most = 5 * scale; height - to < most && to > from && dark(to - 1);) to -= 1;
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let j = from; j < to; j += 1) for (let i = 0; i < width; i += 1) { const p = (j * width + i) * 4; if (data[p] + data[p + 1] + data[p + 2] < 690) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; } }
  if (x1 - x0 < least * scale || y1 - y0 < 4 * scale) return null; // 줄 하나나 점은 그림이 아님
  const pad = Math.round(3 * scale);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1 + pad * 2; out.height = y1 - y0 + 1 + pad * 2;
  const paint = out.getContext('2d');
  paint.fillStyle = '#fff'; paint.fillRect(0, 0, out.width, out.height);
  Object.assign(out, { top: (top + y0 - pad) / scale }); // 쪽에서의 위쪽 자리
  paint.drawImage(canvas, left + x0, top + y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1);
  return out;
}

export async function fromPaper(bytes, shelf, { name, askPassword, progress }) {
  const { source, pages: raw, scanned } = await readPaper(bytes, { name, askPassword, progress });
  const { usual, pages } = sortOut(raw);
  if (scanned) for (const page of pages) page.body = page.blocks.filter((block) => !page.running.includes(block)); // 사진에서 읽은 글자는 크기가 들쭉날쭉해 본문과 표를 가를 수 없음. 글만 옮김
  /* 그림과 그림 설명은 문단 사이에 둠. 쪽을 넘어 이어지는 문단이면 그 문단이 끝난 뒤에 */
  const beside = new Map(); // 본문 상자 → 그 앞에 온 그림·설명
  const ends = []; // 쪽 끝에 남은 것
  const more = { drawn: new Map(), hyphens: hyphensOf(raw.flatMap(({ blocks }) => blocks)) };
  const add = async (cut) => shelf.add(await canvasBytes(cut, 'image/png'));
  for (const [i, page] of pages.entries()) {
    const holes = scanned ? [] : holesIn(page);
    const stacked = scanned ? [] : [...page.body, ...page.notes].flatMap(({ tokens }) => tokens.filter(isStacked));
    const canvas = holes.length || stacked.length ? await renderPage(source, { index: i, rotate: page.turn }, { dpi: DPI }) : null;
    const kept = [...page.body, ...page.notes, ...page.running];
    const covered = (b) => holes.some((h) => b.y + b.h / 2 > h.y && b.y + b.h / 2 < h.y + h.h && b.x + b.w / 2 > h.x && b.x + b.w / 2 < h.x + h.w);
    page.body = page.blocks.filter((block) => page.body.includes(block) || (!kept.includes(block) && !covered(block))); // 그림에도 못 들어간 글은 빠지지 않게 본문으로
    for (const token of stacked) {
      const root = (p) => /√/.test(p.text) && p.y < token.y - p.size * 0.3; // 큰 루트는 제자리가 글자 위쪽
      const [up, down] = [Math.min(...token.parts.map((p) => p.y - p.size * (root(p) ? 0.12 : 1.05))), Math.max(...token.parts.map((p) => p.y + p.size * (root(p) ? 1 : 0.35)))];
      const cut = cutOut(canvas, canvas.width / page.width, { x: token.x - 1, y: up, w: token.w + 1.5, h: down - up }, 2);
      if (!cut) continue;
      const tall = (cut.height * page.width) / canvas.width;
      more.drawn.set(token, `<img src="images/${await add(cut)}" alt="${esc(token.text)}" style="height:${(tall / usual).toFixed(2)}em;vertical-align:${(-(cut.top + tall - token.y) / usual).toFixed(2)}em"/>`);
    }
    const pics = new Map();
    for (const hole of holes) {
      const cut = cutOut(canvas, canvas.width / page.width, hole);
      if (!cut) continue;
      pics.set(hole.before, [...(pics.get(hole.before) ?? []), picture(await add(cut))]);
    }
    let wait = [];
    for (const block of page.body) {
      wait.push(...(pics.get(block) ?? []));
      if (block.caption) { const { text, html } = written([block], more); wait.push(para(text, { html })); } else { beside.set(block, wait); wait = []; }
    }
    ends.push([...wait, ...(pics.get(null) ?? [])]);
    progress((i + 1) / pages.length, '그림과 표를 옮기는 중');
    await tick();
  }

  /* 가장 큰 글씨가 책 제목 */
  const top = pages[0].body.filter((b) => b.y < pages[0].height * 0.5 && b.size > usual * 1.2).sort((a, b) => b.size - a.size)[0];
  const blocks = [];
  let page = 0;
  for (const boxes of chain(pages.map(({ body }) => body.filter((block) => !block.caption)))) {
    while (page < boxes[0].page) { blocks.push(...ends[page]); page += 1; }
    const [first, ...rest] = boxes;
    const { text, html } = written(boxes, more);
    const level = !rest.length && first !== top ? headOf(first, usual) : 0;
    blocks.push(...beside.get(first), { ...para(text, { html }), ...(level ? { level, head: true } : {}), ...(first === top ? { off: true } : {}) });
    for (const box of rest) { while (page < box.page) { blocks.push(...ends[page]); page += 1; } blocks.push(...beside.get(box)); }
  }
  blocks.push(...ends.slice(page).flat());
  const notes = (scanned ? [] : pages).flatMap((page) => page.notes.map((block) => written([block], more)));
  if (notes.length) blocks.push({ ...para('Notes'), level: 1, head: true }, ...notes.map(({ text, html }) => para(text, { html })));
  return { blocks, ...(top ? { title: written([top]).text } : {}), note: scanned ? '사진으로 된 PDF 라 글자를 읽어서 옮겼어요. 잘못 읽은 글자가 있을 수 있으니 미리보기에서 확인해 주세요.' : '그림·표·수식은 원래 모양 그대로 그림으로 넣었어요.' };
}
