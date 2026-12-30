// 화면 묶기: 문서 넣기 → 한국어로 옮기기 → 원문과 견줘 고치기 → 원래 모양대로 저장
import { xlsx } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf } from '../../pdf/js/shelf.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { openPdf, renderPage } from '../../pdf/js/view.js';
import { forget, keep, keptFile, keptWork, refill } from './keep.js';
import { sample, toFetch, toSimple, translators } from './libs.js';
import { ACCEPT, openFile, openPaste } from './open.js';
import { putAll, translate } from './talk.js';
import { LANGUAGES, languageOf, worthSaying } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const EDITABLE = (() => { try { const p = document.createElement('p'); p.contentEditable = 'plaintext-only'; return 'plaintext-only'; } catch { return 'true'; } })();
const PASTED = '붙여 넣은 글.txt';
const PAGE = 40; // 한 번에 펼칠 토막 수
const FEW = 12; // 토막이 이보다 적으면 찾기 칸 없이 번역부터 보임
const RARE = '们这国会说对为时个来电东'; // 번체에는 없는 글자

let doc = null; // openFile 이 돌려준 문서 + { file, pasted, stored }
let lang = 'en';
let round = 0; // 새 문서를 열거나 그만둘 때마다 하나씩. 앞의 일이 뒤늦게 끝나도 섞이지 않게
let running = false;
let safe = true; // 저장하거나 복사했는지 (창을 닫을 때 물어봄)
let shown = PAGE;
let undo = null;

const SCREENS = ['start', 'paste', 'work'];
function screen(name) {
  for (const id of SCREENS) $(id).hidden = id !== name;
  $('bar').hidden = name === 'start';
  $('why').hidden = true;
  if (name !== 'work') doc = null;
  if (name === 'paste') { Object.assign($('go'), { textContent: '한국어로 번역하기', disabled: false }); $('second').hidden = true; }
}
const say = (message) => { screen('start'); $('why').textContent = message; $('why').hidden = false; $('why').scrollIntoView({ block: 'center' }); };

/* ---------- 넣기 ---------- */
const done = () => (doc?.units ?? []).filter((u) => u.ko);
const untouched = () => doc.units.every((u) => u.ko === undefined);
const finished = () => doc.units.every((u) => u.ko !== undefined);

async function take(file, more = {}) {
  $('why').hidden = true;
  let failed;
  const opened = await busy('문서를 여는 중', () => openFile(file, { askPassword, progress }).catch((e) => { console.warn(e); failed = reason(e); }));
  if (failed) { say(failed); return false; }
  if (opened) show(Object.assign(opened, { file, pasted: file.name === PASTED, ...more }));
  return Boolean(opened);
}

function show(next) {
  round += 1;
  screen('work');
  doc = next;
  shown = PAGE;
  [running, safe, undo] = [false, true, null];
  $('find').value = '';
  $('name').textContent = doc.pasted ? '붙여 넣은 글' : doc.name;
  const all = doc.units.map((u) => u.text).join('\n');
  const found = languageOf(all);
  lang = doc.lang ?? (LANGUAGES[found] ? found : 'en');
  $('tongue').value = lang;
  warn(found, all);
  draw();
  $('work').scrollIntoView({ block: 'start' });
}
function warn(found, all) {
  const notes = [
    found === 'ko' && '이미 한국어인 것 같아요. 이 도구는 영어·일본어·중국어를 한국어로만 옮겨요.',
    found === 'other' && '영어가 아닌 다른 나라 말인 것 같아요. 뜻이 많이 틀릴 수 있어요.',
    found === 'zh' && ![...RARE].some((c) => all.includes(c)) && /[們這國會說對為時個來電東]/.test(all) && '번체 중국어예요. 간체보다 틀리는 곳이 더 많아요.',
    doc.scanned && '사진으로 된 PDF라 글자를 읽어서 옮겨요. 흐린 글자는 틀리게 읽을 수 있어요.',
    doc.held?.length && `수식이 찾아 쓰는 말(${doc.held.slice(0, 5).join(', ')}${doc.held.length > 5 ? ` 등 ${doc.held.length}가지` : ''})은 바꾸면 계산이 깨져서 원문 그대로 둬요.`,
  ].filter(Boolean);
  $('warn').textContent = notes.join(' ');
  $('warn').hidden = !notes.length;
}

/* ---------- 옮기기 ---------- */
/** 번역 부품 (처음 한 번은 내려받음). 그만두면 null */
async function ready() {
  const quit = new AbortController();
  const stopped = new Promise((ok) => { quit.signal.onabort = () => ok(null); });
  return busy('준비하는 중', async () => {
    const size = Math.round(await toFetch(lang) / 1e6);
    return Promise.race([stopped, translators(lang, (r) => progress(r, r >= 1 ? '거의 준비됐어요' : size ? `번역 프로그램을 받는 중 (처음 한 번만 ${size}MB)` : '준비하는 중'), quit.signal)]);
  }, { stop: () => quit.abort() });
}

async function start() {
  const mine = round;
  if (!doc.units.some((u) => u.ko === undefined && worthSaying(u.text, lang))) { // 받을 것 없이 바로 알림
    toast(languageOf(doc.units.map((u) => u.text).join('\n')) === 'ko' ? '이미 한국어라 옮길 글이 없어요' : `${LANGUAGES[lang]}로 된 글이 없어요. '원문'이 맞는지 봐 주세요`, false, 9000);
    return;
  }
  const team = await ready();
  if (!team || mine !== round) return;
  running = true;
  const began = performance.now();
  const dropped = () => mine !== round;
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // 화면이 꺼지면 멈추므로
  $('ratio').value = 0;
  draw();
  try {
    await translate(doc.units, lang, team, {
      dropped, talky: doc.kind === 'srt', ready: lang === 'zh' ? await toSimple() : undefined,
      onPart: (ratio) => {
        if (dropped()) return;
        $('ratio').value = ratio;
        const left = ratio > 0.03 ? ((performance.now() - began) / 1000) * (1 / ratio - 1) : 0;
        $('info').textContent = `옮기는 중 ${Math.round(ratio * 100)}%${left > 10 ? `, ${left > 90 ? `${Math.round(left / 60)}분` : `${Math.ceil(left / 10) * 10}초`}쯤 남음` : ''}`;
        list();
      },
    });
    if (dropped()) return;
    if (some()) safe = false; else {
      doc.units.forEach((u) => { u.ko = undefined; });
      toast(`${LANGUAGES[lang]}로 된 글이 없어요. '원문'이 맞는지 봐 주세요`, false, 9000);
    }
  } catch (e) { if (dropped()) return; console.warn(e); toast(reason(e), false, 9000); } finally { awake?.release().catch(() => {}); }
  running = false;
  draw();
  remember();
}
function halt() {
  round += 1; // 돌고 있는 일의 답을 버림
  running = false;
  safe = !done().length;
  draw();
  remember();
}

/* ---------- 화면 ---------- */
function draw() {
  const some = done().length > 0;
  const all = finished();
  const length = (units) => units.reduce((n, u) => n + u.text.length, 0);
  const letters = length(doc.units);
  const part = Math.min(99, Math.round((length(doc.units.filter((u) => u.ko !== undefined)) / letters) * 100));
  if (!running) $('info').textContent = `${doc.count ? `${doc.count}쪽, ` : ''}원문 ${letters.toLocaleString()}자${all ? '를 모두 옮겼어요' : some ? ` 가운데 ${part}%만 옮겼어요` : ''}`;
  $('making').hidden = !running;
  $('tongue').disabled = running;
  $('result').hidden = !some;
  $('tools').hidden = doc.units.length < FEW;
  $('list').classList.toggle('is-pasted', Boolean(doc.pasted));
  $('look').hidden = doc.kind !== 'pdf' || running;
  const copy = doc.pasted && some;
  Object.assign($('go'), { textContent: !some ? '한국어로 번역하기' : copy ? '번역한 글 복사하기' : '저장하기', disabled: running });
  $('second').hidden = !some || running || (all && !copy);
  $('second').textContent = all ? '파일로 저장하기' : '이어서 번역하기';
  list();
  if (untouched() && !running) toFetch(lang).then((n) => { if (n && doc && untouched() && !running) $('info').textContent += `. 처음 한 번만 번역 프로그램 ${Math.round(n / 1e6)}MB를 받아요. 와이파이가 좋아요`; }, () => {});
}

const wanted = () => $('find').value.trim().toLowerCase();
function rows() {
  const word = wanted();
  return done().filter((u) => !word || u.text.toLowerCase().includes(word) || u.ko.toLowerCase().includes(word));
}
/** 옮긴 토막들. 고치고 있는 줄은 다시 그리지 않음 */
function list() {
  const all = rows();
  const now = new Map([...$('list').children].map((li) => [li.unit, li]));
  const next = all.slice(0, shown).map((unit, i, list) => { const old = now.get(unit); const place = i && list[i - 1].place === unit.place ? '' : unit.place ?? ''; return old?.ko === unit.ko && old.word === wanted() && old.place === place ? old : row(unit, place); });
  if (next.length !== $('list').children.length || next.some((li, i) => li !== $('list').children[i])) $('list').replaceChildren(...next);
  $('more').hidden = all.length <= shown;
  $('more').textContent = `${(all.length - shown).toLocaleString()}개 더 있어요. 더 보기`;
  if (some() && !all.length) $('list').replaceChildren(make('li', { textContent: '찾는 말이 없어요' }));
}
const some = () => done().length > 0;
function row(unit, place) {
  const to = make('p', { className: 'tl-to', contentEditable: EDITABLE, textContent: unit.ko, spellcheck: false });
  to.setAttribute('role', 'textbox');
  to.setAttribute('aria-label', `번역: ${unit.text.slice(0, 60)}`);
  to.oninput = () => { unit.ko = li.ko = to.textContent.replace(/\n+$/, ''); if (!unit.ko) to.replaceChildren(); safe = false; remember(); };
  const li = make('li', {}, ...(place ? [make('p', { className: 'tl-place', textContent: place })] : []), make('p', { className: 'tl-from' }, ...marked(unit.text)), to);
  return Object.assign(li, { unit, ko: unit.ko, place, word: wanted() });
}
function marked(text) {
  const word = wanted();
  const at = word ? text.toLowerCase().indexOf(word) : -1;
  return at < 0 ? [text] : [text.slice(0, at), make('mark', { textContent: text.slice(at, at + word.length) }), text.slice(at + word.length)];
}

function swap() {
  askOptions({
    name: '낱말 한꺼번에 바꾸기', hint: '번역에 나온 말을 모두 바꿔요. 이름이나 회사에서 쓰는 말을 맞출 때 쓰세요.', button: '모두 바꾸기',
    fields: [{ type: 'text', name: 'from', label: '지금 나온 말', start: wanted() ? $('find').value.trim() : '', need: '바꿀 말을 적어 주세요', placeholder: '예: 협정' }, { type: 'text', name: 'to', label: '바꿀 말', start: '', placeholder: '예: 계약서' }],
  }, ({ from, to }) => {
    const word = from.trim();
    const hits = done().filter((u) => u.ko.includes(word));
    if (!hits.length) { toast(`번역에 '${word}'${/[가-힣]$/.test(word) && (word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '이' : '가'} 없어요`); return; }
    const old = hits.map((u) => [u, u.ko]);
    undo = () => { old.forEach(([u, ko]) => { u.ko = ko; }); list(); remember(); };
    const count = hits.reduce((n, u) => n + u.ko.split(word).length - 1, 0);
    hits.forEach((u) => { u.ko = u.ko.split(word).join(to.trim()); });
    safe = false;
    list();
    remember();
    toast(`${count}곳을 바꿨어요`, true);
  });
}

/* ---------- 저장 ---------- */
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function save() {
  const [{ id }] = doc.ways;
  askOptions({ name: '어떻게 저장할까요?', button: '저장하기', fields: [{ type: 'radio', name: 'way', label: '저장 방법', options: doc.ways.map((w) => [w.id, w.label]), start: id }] }, async ({ way }) => {
    const chosen = doc.ways.find((w) => w.id === way);
    const base = safeName(doc.name.replace(/\.\w+$/, ''));
    const file = await busy('저장할 파일을 만드는 중', async () => (way === 'table'
      ? { name: `${base}_${chosen.tag}.xlsx`, blob: new Blob([await xlsx([{ name: '원문과 번역', plain: true, rows: [['원문', '한국어'], ...done().map((u) => [u.text.trim(), u.ko || u.text.trim()])] }])], { type: XLSX }) }
      : { name: `${base}_${chosen.tag ?? '한국어'}.${doc.extension(chosen)}`, blob: await build(chosen) }));
    if (!file) return;
    if (way !== 'table' && !doc.pasted) await freshen(); // 저장하며 문서 속 글을 갈아 끼웠으므로, 다시 저장할 때를 위해 새로 엶
    showResult([{ ...file, words: { title: '한국어 문서를 만들었어요' } }], { save: true });
  });
}
const build = (way) => doc.save(() => putAll(doc.units), way, progress);
async function freshen() {
  if (doc.kind === 'pdf' || doc.kind === 'srt' || doc.kind === 'txt') return; // 이들은 저장해도 연 문서가 그대로
  const again = await openFile(doc.file, { askPassword, progress });
  doc.units.forEach((unit, i) => { unit.put = again.units[i].put; });
  doc.save = again.save;
}
async function copy() {
  const text = (await (await build({})).text()).replace(/^\ufeff/, '');
  const ok = await navigator.clipboard?.writeText(text).then(() => true, () => false) || copyOldWay(text);
  if (ok) { safe = true; toast('번역한 글을 복사했어요. 붙여 넣을 곳에 붙이세요'); } else showResult([{ name: '번역.txt', blob: new Blob(['\ufeff', text], { type: 'text/plain' }), text }]);
}

/** 앱 속 브라우저처럼 복사를 막아 둔 곳에서 */
function copyOldWay(text) {
  const box = make('textarea', { value: text, readOnly: true, className: 'tl-hand' });
  root.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}

/* ---------- 옮긴 PDF 를 저장 전에 보기 ---------- */
let sheet = null; // { source, at }
async function look() {
  const source = await busy('문서를 만드는 중', async () => openPdf(new Uint8Array(await (await build({})).arrayBuffer()), doc.name));
  if (!source) return;
  sheet = { source, at: 0 };
  $('sheet').showModal();
  turn(0);
}
async function turn(step) {
  const mine = sheet;
  sheet.at = Math.min(Math.max(sheet.at + step, 0), sheet.source.count - 1);
  const index = sheet.at;
  $('sheetNow').textContent = `${index + 1} / ${sheet.source.count}쪽`;
  $('back').disabled = !index;
  $('next').disabled = index === sheet.source.count - 1;
  const alive = () => sheet === mine && mine.at === index;
  await renderPage(sheet.source, { index, rotate: 0 }, { width: Math.min(1600, $('page').parentElement.clientWidth * 2), canvas: $('page'), alive });
  if (alive()) $('page').setAttribute('aria-label', `옮긴 문서 ${index + 1}쪽`);
}

/* ---------- 이어 하기 ---------- */
let waiting = 0;
function remember() {
  clearTimeout(waiting);
  const mine = doc;
  waiting = setTimeout(async () => { if (doc === mine && !mine.example && some()) mine.stored = await keep({ ...mine, lang }); }, 800);
}
async function showLast() {
  const work = await keptWork();
  $('last').hidden = $('lastNote').hidden = !work;
  if (work) $('lastName').textContent = `${work.name} · ${dayOf(work.day)}`;
}
async function goOn() {
  const work = await keptWork();
  const file = work && await keptFile(work.name);
  if (!file) { showLast(); return; }
  if (!await take(file, { lang: work.lang, stored: true })) return;
  if (!refill(doc.units, work.done)) return;
  draw();
}

/* ---------- 단추 ---------- */
setupUi({ undo: () => undo?.(), saved: () => { safe = true; } });
root.addEventListener('click', ({ target }) => {
  const pick = target.closest('[data-pick]')?.dataset.pick;
  if (pick) { $('file').accept = ACCEPT[pick]; $('file').click(); }
});
$('file').onchange = () => { const [file] = $('file').files; $('file').value = ''; if (file) take(file); };
$('openPaste').onclick = () => { screen('paste'); $('pasteText').focus(); $('paste').scrollIntoView({ block: 'start' }); };
$('trySample').onclick = async () => {
  const blob = await busy('예시를 여는 중', sample);
  if (blob) take(new File([blob], '예시_가습기 설명서.pdf', { type: 'application/pdf' }), { example: true });
};
$('last').onclick = goOn;
$('forget').onclick = async () => { await forget(); showLast(); toast('하던 번역을 지웠어요'); };
$('home').onclick = () => { if (doc?.pasted && some()) $('pasteText').value = ''; round += 1; running = false; screen('start'); showLast(); root.scrollIntoView({ block: 'start' }); }; // 하던 번역은 '이어서 하기'에 남음
$('go').onclick = () => {
  if (!$('paste').hidden) {
    const text = $('pasteText').value;
    if (!text.trim()) { toast('옮길 글을 먼저 붙여 넣어 주세요'); $('pasteText').focus(); return; }
    let opened;
    try { opened = openPaste(text); } catch (e) { toast(reason(e)); return; }
    show(Object.assign(opened, { pasted: true, file: new File([text], PASTED, { type: 'text/plain' }) }));
    start();
    return;
  }
  if (!some()) start(); else if (doc.pasted) copy(); else save();
};
$('second').onclick = () => (finished() ? save() : start());
$('halt').onclick = halt;
$('more').onclick = () => { shown += PAGE * 2; list(); };
$('find').oninput = () => { shown = PAGE; list(); };
$('swap').onclick = swap;
$('look').onclick = look;
$('back').onclick = () => turn(-1);
$('next').onclick = () => turn(1);
$('sheetClose').onclick = () => $('sheet').close();
$('sheet').onclose = () => { sheet = null; };
$('tongue').onchange = () => {
  const old = lang;
  lang = $('tongue').value;
  if (!done().length) { draw(); return; }
  const kept = doc.units.map(({ ko, first, said, whole }) => ({ ko, first, said, whole }));
  doc.units.forEach((u) => { u.ko = undefined; });
  undo = () => { doc.units.forEach((u, i) => Object.assign(u, kept[i])); lang = old; $('tongue').value = old; draw(); };
  draw();
  toast(`${LANGUAGES[lang]}로 바꿨어요. 다시 번역해 주세요`, true);
};

for (const kind of ['dragover', 'drop']) root.addEventListener(kind, (e) => {
  if (![...e.dataTransfer?.types ?? []].includes('Files')) return;
  e.preventDefault();
  if (kind !== 'drop' || running) return;
  const [file, ...rest] = e.dataTransfer.files;
  if (rest.length) toast('한 번에 하나씩 옮겨요. 첫 파일만 열었어요');
  if (file) take(file);
});
addEventListener('paste', (e) => {
  if ($('start').hidden || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea')) return;
  const [file] = e.clipboardData.files;
  const text = e.clipboardData.getData('text/plain');
  if (file) take(file); else if (text.trim()) { $('openPaste').click(); $('pasteText').value = text; }
});
addEventListener('beforeunload', (e) => { if (doc && (running || !safe) && !doc.stored) e.preventDefault(); });
showLast();
root.classList.add('is-ready');
