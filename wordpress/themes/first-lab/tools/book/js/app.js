// 화면 묶기: 글 넣기 → 장·제목·표지 고치기 → EPUB 저장
import { canvasBlob, tick } from '../../pdf/js/view.js';
import { zipLib } from '../../pdf/js/libs.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawCover, LOOKS } from './cover.js';
import { bookFiles, colophonRows, cssOf, LOOK } from './epub.js';
import { authorIn, chaptersOf, cutsOf, dropChapter, dropTitle, isVerse, toText, withVolumes } from './plan.js';
import { ACCEPT, extOf, fromText, lighten, readBook } from './read.js';
import { SAMPLE } from './sample.js';
import { WAYS } from './text.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const NO_COVER = -1;
const PHOTO = -2; // 사진만
const PHOTO_TITLE = -3; // 사진 아래에 제목·이름
const AT_ONCE = 24000; // 미리보기에 한 번에 그리는 글자 수

let book = null; // { blocks, cuts, images, look: 표지 모양, photo: 표지 사진, shape, info }
let chapters = [];
let here = 0; // 보고 있는 장
let spot = -1; // 누른 토막
let undo = null; // 되돌릴 일
let adding = false; // '파일 더 넣기'로 연 창인지

/* ---------- 넣기 ---------- */
function say(text = '') { $('why').textContent = text; $('why').hidden = !text; }

async function take(files) {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
  if (!list.length) return;
  say();
  const more = adding && book;
  adding = false;
  if (list.length === 1 || more) { await open(list, more); return; }
  askOptions({ name: `파일 ${list.length}개를 넣었어요`, button: '계속하기', fields: [{ name: 'how', type: 'radio', label: '어떻게 만들까요?', start: 'one', options: [['one', '이름 차례로 이어서 한 권으로'], ['each', '파일마다 한 권씩, 바로 만들기']] }] }, ({ how }) => (how === 'one' ? open(list) : each(list)));
}
async function read(list) {
  const [got, failed] = [[], []];
  for (const [i, file] of list.entries()) {
    progress(i / list.length, list.length > 1 ? `글을 읽는 중 (${i + 1}/${list.length})` : '글을 읽는 중');
    await tick();
    try { got.push(await readBook(file, { progress, askPassword })); } catch (e) { console.warn(e); if (!e.stopped) failed.push(`${file.name}: ${reason(e).replace(`${file.name}: `, '')}`); }
  }
  return { got, failed };
}
async function open(list, more) {
  const { got, failed } = await busy('글을 읽는 중', () => read(list)) ?? { got: [], failed: [] };
  if (failed.length) { if (book) toast(failed.join('\n')); else say(failed.join('\n')); }
  if (!got.length) return;
  if (more) await append(got); else await begin(got);
  if (failed.length) warn([...failed, ...got.map(({ note }) => note)]);
}
/** 여러 파일: 파일마다 장이 하나도 없으면 파일 이름을 장 제목으로 */
function joined(parts, alone) {
  const blocks = [];
  const each = [];
  for (const part of parts) {
    part.author ||= authorIn(part.blocks);
    dropTitle(part.blocks, part);
    const own = cutsOf(part.blocks.map((block) => (block.off ? { ...block, text: '', level: 0, big: 0 } : block)), { way: 'auto' });
    const from = blocks.length;
    each.push({ from, title: part.title, cuts: !alone && !own.length ? [{ at: from, title: part.title, level: 1, own: false }] : own.map((cut) => ({ ...cut, at: cut.at + from })) });
    for (const block of part.blocks) blocks.push(block);
  }
  return { blocks, cuts: withVolumes(each, sharedName(parts.map(({ title }) => title))) };
}
function begun(parts) {
  const [first] = parts;
  const images = new Map(parts.flatMap((part) => [...part.images]));
  const body = joined(parts, parts.length === 1); // 지은이를 여기서 찾아 채움
  return { ...body, images, title: parts.length > 1 ? sharedName(parts.map(({ title }) => title)) : first.title, author: first.author, look: first.cover ? PHOTO : 0, photo: null, photoBytes: first.cover, shape: isVerse(body.blocks) ? { ...LOOK, indent: false, both: false } : { ...LOOK }, info: { colophon: false, publisher: '', price: '', day: today(), isbn: '', ...(parts.length === 1 ? first.info : {}) }, id: crypto.randomUUID(), raw: parts.length === 1 ? first.raw : undefined };
}
const sharedName = (names) => { let n = 0; while (names.every((name) => name[n] && name[n] === names[0][n])) n += 1; const text = names[0].slice(0, n).replace(/[\s\-_(\[제]+$/, '').trim(); return text.length > 1 ? text : names[0]; };
async function begin(parts) {
  book = begun(parts);
  if (book.photoBytes) try { book.photo = await createImageBitmap(new Blob([book.photoBytes])); } catch { book.look = 0; }
  $('title').value = book.title;
  $('author').value = book.author;
  $('way').value = book.way = 'auto';
  $('word').value = '';
  $('other').textContent = '처음으로';
  $('toc').classList.remove('is-all');
  $('wordBox').hidden = $('covers').hidden = true;
  $('cover').setAttribute('aria-expanded', 'false');
  chapters = chaptersOf(book.blocks, book.cuts);
  here = Math.max(0, chapters.findIndex((chapter) => lettersIn(chapter) > 0)); // 제목만 있는 '1부' 대신 글이 있는 첫 장부터
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  warn(parts.map(({ note }) => note));
  refresh();
  showCover();
  root.scrollIntoView();
}
async function append(parts) {
  const more = joined(parts, false);
  const from = book.blocks.length;
  for (const block of more.blocks) book.blocks.push(block);
  book.cuts.push(...more.cuts.map((cut) => ({ ...cut, at: cut.at + from })));
  for (const part of parts) for (const [name, bytes] of part.images) book.images.set(name, bytes);
  book.raw = undefined;
  refresh();
  toast(`뒤에 이어 붙였어요. 이제 ${chapters.length}장이에요`);
}
function warn(notes) { const text = notes.filter(Boolean).join('\n'); $('warn').textContent = text; $('warn').hidden = !text; }
const today = () => { const now = new Date(); return `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`; };
const ACTS = { gap: '빈 줄이 두 번 넘게 이어진 곳이 없어요', number: '숫자로 시작하는 짧은 줄이 없어요', word: '그 말로 시작하는 줄이 없어요', auto: '장 제목을 못 찾았어요' };

/* ---------- 목차 ---------- */
function refresh() {
  chapters = chaptersOf(book.blocks, book.cuts);
  here = Math.max(0, Math.min(here, chapters.length - 1));
  const named = chapters.filter(({ title }) => title).length;
  $('count').textContent = named ? `목차 ${named}개${named < chapters.length ? ' + 앞 글' : ''}` : '나누지 않은 한 편';
  $('toc').replaceChildren(...chapters.map((chapter, i) => make('li', { className: ['is-top', 'is-top', 'is-deep', 'is-deeper'][deepest() > 1 ? chapter.level : 0] ?? '' }, make('button', { type: 'button', onclick: () => go(i) }, chapter.title || (chapters.length > 1 ? '(맨 앞 글)' : '(책 전체)'), ' ', make('small', { textContent: sizeOf(chapter) })))));
  $('tocAll').hidden = $('toc').scrollHeight <= $('toc').clientHeight + 4 && !$('toc').classList.contains('is-all');
  unfold($('toc').classList.contains('is-all'));
  showPage();
}
/** 휴대폰에서는 목차를 몇 줄만 보이고, 누르면 모두 */
function unfold(all) {
  $('toc').classList.toggle('is-all', all);
  $('tocAll').setAttribute('aria-expanded', String(all));
  $('tocAll').textContent = all ? '목차 접기' : `목차 모두 펼치기 (${chapters.length}줄)`;
}
const deepest = () => Math.max(1, ...chapters.map(({ level }) => level));
const lettersIn = (chapter) => chapter.blocks.reduce((sum, i) => sum + book.blocks[i].text.length, 0);
const sizeOf = (chapter) => { const n = lettersIn(chapter); return n ? `${n.toLocaleString()}자` : ''; };
function go(i) { here = i; showPage(); if (matchMedia('(max-width:820px)').matches) document.querySelector('.bk-read').scrollIntoView(); }

let shadow;
const urls = new Map(); // 그림 이름 → 주소
function showPage(limit = AT_ONCE) {
  spot = -1;
  $('spot').hidden = true;
  const chapter = chapters[here];
  [...$('toc').children].forEach((li, i) => { li.firstChild.setAttribute('aria-current', i === here); });
  const now = $('toc').children[here];
  if (now) $('toc').scrollTop = Math.max(0, now.offsetTop - $('toc').offsetTop - 90);
  $('prev').hidden = $('next').hidden = $('merge').hidden = $('dropAll').hidden = chapters.length < 2;
  $('prev').disabled = here < 1;
  $('next').disabled = here >= chapters.length - 1;
  $('merge').disabled = !chapter?.title || here < 1;
  $('rename').textContent = chapter?.title ? '제목 고치기' : '제목 붙이기';
  shadow ??= $('page').attachShadow({ mode: 'open' }); // 사이트의 글 모양이 섞이지 않게
  const css = cssOf(book.shape).replace(/^body\{/, '.book{');
  const count = shownIn(chapter, limit);
  const html = (chapter?.blocks.slice(0, count) ?? []).map((i) => `<div data-i="${i}">${previewOf(book.blocks[i])}</div>`).join('');
  shadow.innerHTML = `<style>${css}.book{padding:22px 0 170px;font:17px/1.75 "Nanum Myeongjo",Batang,serif;color:#222;max-width:36em;margin:0 auto;width:88%}[data-i]{cursor:pointer}@media(hover:hover){[data-i]:hover{background:#f3efe0}}[data-i].is-on{background:#ffe14d}h1,h2,h3{margin-top:.6em!important}button{font:600 16px sans-serif;padding:12px 18px;margin:20px 0;border:1px solid #999;background:#fff;border-radius:4px}</style><div class="book"></div>`;
  const page = shadow.querySelector('.book');
  if (chapter?.title) page.append(make(`h${Math.min(3, chapter.level)}`, { textContent: chapter.title }));
  page.insertAdjacentHTML('beforeend', html);
  for (const img of page.querySelectorAll('img')) { const name = img.getAttribute('src').replace('images/', ''); if (!urls.has(name) && book.images.has(name)) urls.set(name, URL.createObjectURL(new Blob([book.images.get(name)]))); img.src = urls.get(name) ?? ''; }
  if (chapter && chapter.blocks.length > count) page.append(make('button', { type: 'button', textContent: '이어서 보기', onclick: () => { const top = $('page').scrollTop; showPage(limit + AT_ONCE * 3); $('page').scrollTop = top; } }));
  $('page').scrollTop = 0;
}
/** 미리보기에 그릴 토막 수. 그림·빈 줄도 조금씩은 셈 */
function shownIn(chapter, limit) {
  let left = limit;
  let count = 0;
  for (const i of chapter?.blocks ?? []) { if (left <= 0) break; left -= 40 + book.blocks[i].text.length; count += 1; }
  return count;
}
/** 한 문단이 책 한 권만큼 길면 앞부분만 (저장은 다 됨) */
function previewOf({ html, text }) {
  if (text.length <= AT_ONCE) return html;
  return make('p', { textContent: `${text.slice(0, AT_ONCE)}… (문단이 길어서 여기까지만 보여요. 저장은 다 돼요)` }).outerHTML;
}
function pick(e) {
  if (e.composedPath().some((x) => /^H[1-3]$/.test(x.tagName) && !x.closest('[data-i]'))) { rename(); return; } // 장 제목을 누르면 바로 고치기
  if (e.composedPath().some((x) => x.localName === 'a')) e.preventDefault();
  const el = e.composedPath().find((x) => x.dataset?.i);
  for (const on of shadow.querySelectorAll('.is-on')) on.classList.remove('is-on');
  if (!el || Number(el.dataset.i) === spot) { spot = -1; $('spot').hidden = true; return; }
  spot = Number(el.dataset.i);
  el.classList.add('is-on');
  $('spot').hidden = false;
  $('page').scrollTop += Math.max(0, el.getBoundingClientRect().bottom + 8 - $('spot').getBoundingClientRect().top); // 누른 줄이 단추에 안 가리게
}

/** 고치고, 되돌릴 수 있게 알림 */
function change(message, act) {
  const before = { way: book.way, cuts: book.cuts.map((cut) => ({ ...cut })), off: book.blocks.map(({ off }) => off), here };
  act();
  refresh();
  undo = () => { book.cuts = before.cuts; $('way').value = book.way = before.way; $('wordBox').hidden = book.way !== 'word'; before.off.forEach((off, i) => { if (book.blocks[i]) book.blocks[i].off = off; }); here = before.here; refresh(); };
  toast(message, true);
}
const cutAt = (chapter) => book.cuts.indexOf(chapter.cut);
function cutHere() {
  const at = spot;
  const { text } = book.blocks[at];
  const short = text && text.length <= 60;
  askOptions({ name: '여기서 새 장 시작', button: '장 나누기', fields: [
    { name: 'title', type: 'text', label: '장 제목', start: short ? text : `${chapters.filter(({ title }) => title).length + 1}장`, need: '장 제목을 적어 주세요' },
    ...(short ? [{ name: 'own', type: 'check', label: '누른 줄이 제목이에요 (본문에서는 빼기)', start: true }] : []),
  ] }, ({ title, own = false }) => change('장을 나눴어요', () => {
    book.cuts = [...book.cuts, { at, title: title.trim(), level: chapters[here]?.title ? chapters[here].level : 1, own }].sort((a, b) => a.at - b.at);
    here += chaptersOf(book.blocks, book.cuts).length > chapters.length ? 1 : 0;
  }));
}
function rename() {
  const chapter = chapters[here];
  if (!chapter) return;
  askOptions({ name: chapter.title ? '장 제목 고치기' : '제목 붙이기', button: '바꾸기', fields: [
    { name: 'title', type: 'text', label: '장 제목', start: chapter.title, need: '장 제목을 적어 주세요' },
    { name: 'level', type: 'select', label: '목차에서 어디에 둘까요?', start: String(chapter.level), options: [['1', '큰 제목으로'], ['2', '한 칸 안쪽 (앞 제목에 딸린 장)'], ['3', '두 칸 안쪽']] },
  ] }, ({ title, level }) => change('바꿨어요', () => {
    if (chapter.title) Object.assign(book.cuts[cutAt(chapter)], { title: title.trim(), level: Number(level) });
    else book.cuts.unshift({ at: chapter.from, title: title.trim(), level: Number(level), own: false });
  }));
}
function merge() {
  const chapter = chapters[here];
  change('앞 장에 붙였어요', () => { book.cuts.splice(cutAt(chapter), 1); here -= 1; });
}
function dropAll() {
  const chapter = chapters[here];
  change(`${chapter.title ? `'${chapter.title}'` : '이 장'}을 뺐어요`, () => { book.cuts = dropChapter(book.blocks, book.cuts, chapter); });
}
function redo() {
  const how = { way: $('way').value, word: $('word').value };
  $('wordBox').hidden = how.way !== 'word';
  if (how.way === 'word' && !how.word.trim()) { $('word').focus(); return; }
  const cuts = cutsOf(book.blocks.map((block) => (block.off ? { ...block, text: '', level: 0, big: 0 } : block)), how);
  cuts.forEach((cut, i) => { if (!cut.title) cut.title = `${i + 1}장`; });
  if (!cuts.length && how.way !== 'none') {
    toast(`${ACTS[how.way]}. 목차는 그대로 뒀어요`);
    if (how.way !== 'word') $('way').value = book.way; // 고른 방법과 목차가 어긋나지 않게
    return;
  }
  here = 0;
  change(cuts.length ? `${cuts.length}개로 나눴어요` : '한 덩어리로 이었어요', () => { book.cuts = cuts; book.way = how.way; });
}

/* ---------- 표지 ---------- */
const photoOf = ({ photo }, look) => ({ photo: look <= PHOTO ? photo : null, words: look === PHOTO_TITLE });
const coverOf = (look, width) => drawCover({ title: $('title').value.trim(), author: $('author').value.trim(), publisher: book.info.colophon ? book.info.publisher : '', look: Math.max(0, look), ...photoOf(book, look) }, width);
let drawing = 0;
async function showCover() {
  drawing += 1;
  const mine = drawing;
  const ctx = $('coverShow').getContext('2d');
  if (book.look === NO_COVER) { ctx.fillStyle = '#eef1f7'; ctx.fillRect(0, 0, 480, 768); ctx.fillStyle = '#5b606b'; ctx.font = '52px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('표지 없음', 240, 400); } else {
    const canvas = await coverOf(book.look, 480);
    if (mine === drawing) ctx.drawImage(canvas, 0, 0, 480, 768);
  }
  if (!$('covers').hidden) await showLooks(mine);
}
async function showLooks(mine) {
  const kinds = [...LOOKS.map(({ name }, i) => [i, name]), ...(book.photo ? [[PHOTO_TITLE, '내 사진 + 제목'], [PHOTO, '내 사진만']] : [])];
  const buttons = [];
  for (const [look, name] of kinds) buttons.push(make('button', { type: 'button', onclick: () => { book.look = look; closeCovers(); } }, await coverOf(look, 160), name));
  if (mine !== drawing) return;
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', kinds[i][0] === book.look));
  $('covers').replaceChildren(...buttons,
    make('button', { type: 'button', textContent: book.photo ? '다른 사진 넣기' : '내 사진 넣기', onclick: () => $('coverFile').click() }),
    make('button', { type: 'button', textContent: '표지 없이', ariaPressed: String(book.look === NO_COVER), onclick: () => { book.look = NO_COVER; closeCovers(); } }));
}
/** 고르면 접고 목차로 */
function closeCovers() { $('covers').hidden = true; $('cover').setAttribute('aria-expanded', 'false'); showCover(); $('cover').focus({ preventScroll: true }); }
async function takeCover(file) {
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    book.photoBytes = null; // 받은 표지 대신
    book.photo = await createImageBitmap(new Blob([bytes]));
    book.look = book.photo.width / book.photo.height < 0.7 ? PHOTO : PHOTO_TITLE; // 표지처럼 길쭉하면 이미 다 만든 표지로 봄
    closeCovers();
  } catch { toast('사진을 열지 못했어요. JPG나 PNG 사진을 골라 주세요'); }
}

/* ---------- 저장 ---------- */
function shape() {
  const { shape: now, info } = book;
  askOptions({ name: '책 모양과 판권', hint: '글꼴과 글씨 크기는 읽는 기기에서 고르는 대로 보여요.', button: '이렇게 하기', fields: [
    { name: 'indent', type: 'check', label: '문단 첫 줄 들여쓰기', start: now.indent },
    { name: 'gap', type: 'check', label: '문단 사이 띄우기', start: now.gap },
    { name: 'both', type: 'check', label: '양쪽 끝 맞추기', start: now.both },
    { name: 'colophon', type: 'check', label: '판권 쪽 넣기 (펴낸곳·정가·ISBN, 서점에 낼 책)', start: info.colophon },
    { name: 'publisher', type: 'text', label: '펴낸곳', start: info.publisher, when: (v) => v.colophon },
    { name: 'day', type: 'text', label: '펴낸날', start: info.day, when: (v) => v.colophon },
    { name: 'price', type: 'text', label: '정가', start: info.price, placeholder: '9,000원', when: (v) => v.colophon },
    { name: 'isbn', type: 'text', label: 'ISBN (있으면)', start: info.isbn, placeholder: '979-11-', check: (text) => (text.trim() && !goodIsbn(text) ? 'ISBN 숫자가 맞지 않아요. 13자리를 다시 확인하거나 비워 주세요' : ''), when: (v) => v.colophon },
  ] }, ({ indent, gap, both, colophon, publisher, day, price, isbn }) => {
    Object.assign(book, { shape: { indent, gap, both }, info: { colophon, publisher: publisher.trim(), day: day.trim(), price: price.trim().replace(/^[\d,]+$/, '$&원'), isbn: isbn.trim() } });
    showPage();
    showCover();
  });
}
/** 978·979 로 시작하는 13자리와 마지막 확인 숫자. 뒤에 붙는 부가기호 다섯 자리는 있어도 됨 */
function goodIsbn(text) {
  const n = text.replace(/[\s-]/g, '');
  return /^97[89]\d{10}(\d{5})?$/.test(n) && [...n.slice(0, 13)].reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
}
const EPUB = 'application/epub+zip';
const COVERS = { jpg: 'jpg', png: 'png' };
async function epubOf(one, { title, author }) {
  const { zipSync, strToU8 } = await zipLib();
  const list = chaptersOf(one.blocks, one.cuts);
  const { info } = one;
  const used = new Set(list.flatMap(({ blocks }) => blocks.flatMap((i) => [...one.blocks[i].html.matchAll(/src="images\/([^"]+)"/g)].map((m) => m[1]))));
  const kept = one.look === PHOTO && one.photoBytes && COVERS[extOf(one.photoBytes)]; // 받은 표지를 그대로 쓰면 다시 줄이지 않음
  const cover = one.look === NO_COVER ? null : kept ? { ext: kept, bytes: one.photoBytes } : { ext: 'jpg', bytes: new Uint8Array(await (await canvasBlob(await drawCover({ title, author, publisher: info.colophon ? info.publisher : '', look: Math.max(0, one.look), ...photoOf(one, one.look) }), 'image/jpeg', 0.9)).arrayBuffer()) };
  const files = bookFiles({ title, author, ...info, id: one.id, date: new Date(), look: one.shape, cover, chapters: list.map((chapter) => ({ ...chapter, html: chapter.blocks.map((i) => one.blocks[i].html).filter(Boolean) })), images: new Map([...one.images].filter(([name]) => used.has(name))) });
  await tick();
  const bytes = zipSync(Object.fromEntries(files.map(([path, body], i) => [path, [typeof body === 'string' ? strToU8(body) : body, { level: i && !/\.(jpg|png|gif)$/.test(path) ? 6 : 0 }]])));
  return { blob: new Blob([bytes], { type: EPUB }), count: list.filter(({ title: t }) => t).length };
}
const nameOf = (title, author, end) => `${safeName([title, author].filter(Boolean).join(' - ')) || '전자책'}.${end}`;
function save() {
  const title = $('title').value.trim();
  const author = $('author').value.trim();
  if (!title) { toast('책 제목을 적어 주세요'); $('title').focus(); return; }
  if (!chapters.length) { toast('남은 글이 없어요'); return; }
  askOptions({ name: '어떤 파일로 저장할까요?', button: '저장하기', fields: [{ name: 'kind', type: 'radio', label: '파일 종류', start: 'epub', options: [['epub', '전자책 (EPUB): 전자책 앱과 단말기에서 읽는 책'], ['txt', '글 파일 (TXT): 문단 사이를 한 줄씩 띄움']] }] }, async ({ kind }) => {
    const file = await busy('책을 묶는 중', async () => {
      if (kind === 'txt') return { name: nameOf(title, author, 'txt'), blob: new Blob(['\ufeff', toText(chapters.map(({ title: t, blocks }) => ({ title: t, lines: blocks.map((i) => book.blocks[i].text).filter(Boolean) })).concat(book.info.colophon ? [{ title: '판권', lines: [title, ...colophonRows({ author, date: new Date(), ...book.info })] }] : []))], { type: 'text/plain' }) };
      const { blob, count } = await epubOf(book, { title, author });
      return { name: nameOf(title, author, 'epub'), blob, note: `${count ? `목차 ${count}개, ` : ''}${sizeText(blob.size)}\n${whereToRead()}` };
    });
    if (file) showResult([file], { save: true });
  });
}
/** 받은 책을 어디서 읽는지 (쓰는 기기에 맞게) */
function whereToRead() {
  if (/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "'파일' 앱에서 이 책을 누르면 '도서' 앱으로 열려요";
  if (/Android/.test(navigator.userAgent)) return "읽는 법: '내 파일' 앱의 다운로드에서 이 책을 누르고 'Play 북'을 골라요. 'Play 북'이 안 보이면 그 앱의 설정에서 'PDF 업로드 사용'을 켜요";
  return "휴대폰으로 보내서 아이폰은 '도서', 안드로이드는 'Google Play 북' 앱으로 읽어요. 전자책 단말기는 컴퓨터에 선으로 이어 책 폴더에 넣어요";
}
const sizeText = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))}KB` : `${(n / 1e6).toFixed(1)}MB`);
/** 파일마다 한 권씩 */
async function each(list) {
  const made = await busy('책을 만드는 중', async () => {
    const { got, failed } = await read(list);
    const pieces = [];
    const names = new Set();
    for (const part of got) {
      progress(pieces.length / got.length, `책을 만드는 중 (${pieces.length + 1}/${got.length})`);
      const one = begun([part]);
      if (one.photoBytes) try { one.photo = await createImageBitmap(new Blob([one.photoBytes])); } catch { one.look = 0; }
      const { blob } = await epubOf(one, { title: one.title || '제목 없음', author: one.author });
      let name = nameOf(one.title, one.author, 'epub');
      for (let n = 2; names.has(name); n += 1) name = nameOf(`${one.title} ${n}`, one.author, 'epub');
      names.add(name);
      pieces.push({ name, blob });
    }
    if (!pieces.length) return { failed };
    const { zipSync } = await zipLib();
    const bytes = zipSync(Object.fromEntries(await Promise.all(pieces.map(async ({ name, blob }) => [name, new Uint8Array(await blob.arrayBuffer())]))), { level: 0 });
    return { failed, pieces, zip: { name: '전자책_모음.zip', blob: new Blob([bytes], { type: 'application/zip' }), pieces, note: `전자책 ${pieces.length}권을 묶었어요` } };
  });
  if (!made) return;
  say(made.failed.join('\n'));
  if (made.zip) showResult(made.pieces.length > 1 ? [made.zip] : made.pieces);
}

/* ---------- 단추 ---------- */
const choose = (more = false) => { adding = more; $('file').click(); };
const pasted = (text, name = '붙여 넣은 글') => begin([{ title: name, author: '', cover: null, blocks: fromText(text), images: new Map(), note: '' }]);
function leave() {
  book = null;
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  $('work').hidden = $('bar').hidden = true;
  $('start').hidden = false;
  root.scrollIntoView();
}
$('file').accept = ACCEPT;
$('way').append(...Object.entries(WAYS).map(([value, textContent]) => make('option', { value, textContent })));
$('open').addEventListener('click', () => choose());
$('more').addEventListener('click', () => choose(!book.sample));
$('file').addEventListener('change', () => { const files = [...$('file').files]; $('file').value = ''; take(files); }); // 같은 파일을 또 고를 수 있게 비움
$('sample').addEventListener('click', async () => { await pasted(SAMPLE.text, SAMPLE.name.replace(/\.txt$/, '')); book.sample = true; $('other').textContent = '내 글로 만들기'; });
$('paste').addEventListener('click', () => askOptions({ name: '글 붙여 넣기', button: '책으로 만들기', fields: [{ name: 'title', type: 'text', label: '책 제목', start: '', need: '책 제목을 적어 주세요' }, { name: 'text', type: 'area', label: '글', start: '', need: '글을 붙여 넣어 주세요' }] }, ({ title, text }) => pasted(text, title.trim())));
$('tocAll').addEventListener('click', () => unfold(!$('toc').classList.contains('is-all')));
$('other').addEventListener('click', () => (book.sample ? leave() : askOptions({ name: '처음으로 돌아갈까요?', hint: '저장한 파일은 그대로 있고, 저장하지 않은 것만 사라져요.', button: '처음으로' }, leave)));
$('cover').addEventListener('click', async () => { $('covers').hidden = !$('covers').hidden; $('cover').setAttribute('aria-expanded', String(!$('covers').hidden)); await showCover(); if (!$('covers').hidden) $('covers').scrollIntoView({ block: 'nearest' }); });
$('coverFile').addEventListener('change', () => { takeCover($('coverFile').files[0]); $('coverFile').value = ''; });
let typing;
for (const id of ['title', 'author']) $(id).addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(showCover, 250); });
$('way').addEventListener('change', redo);
$('word').addEventListener('change', redo);
$('prev').addEventListener('click', () => { here -= 1; showPage(); });
$('next').addEventListener('click', () => { here += 1; showPage(); });
$('rename').addEventListener('click', rename);
$('merge').addEventListener('click', merge);
$('dropAll').addEventListener('click', dropAll);
$('page').addEventListener('click', pick);
$('cutHere').addEventListener('click', cutHere);
$('dropHere').addEventListener('click', () => { const at = spot; const top = $('page').scrollTop; change('한 줄을 뺐어요', () => { book.blocks[at].off = true; }); $('page').scrollTop = top; });
$('spotClose').addEventListener('click', () => showPage());
$('shape').addEventListener('click', shape);
$('save').addEventListener('click', save);
for (const kind of ['dragover', 'dragleave', 'drop']) root.addEventListener(kind, (e) => { e.preventDefault(); root.classList.toggle('is-over', kind === 'dragover'); if (kind === 'drop') { adding = Boolean(book); take(e.dataTransfer.files); } });
setupUi({ undo: () => { undo?.(); undo = null; } });
addEventListener('beforeunload', (e) => { if (book && !book.sample) e.preventDefault(); });
root.classList.add('is-ready');
