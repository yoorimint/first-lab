// 화면 묶기: 할 일 → 폴더·파일 고르기 → 새 이름 미리 보기 → 그 자리에서 바꾸거나 사본(ZIP)으로 받기
import { toXlsx } from '../../excel/js/write.js';
import { button, choice, head, keepFocus, line, make, tick } from '../../excel/js/parts.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { dayOf } from '../../pdf/js/shelf.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { apply, canUseFolder, forgetLog, keptLog, pickFolder, restore, scan } from './disk.js';
import { spell, zipName } from './hangul.js';
import { isIdle, JOBS, newStep, orders, stepKinds, STEPS } from './jobs.js';
import { BANNED, clean, DAYS, dayOfTime, isJunk, parts, settle, TWICE, UNKNOWN } from './names.js';
import { SAMPLE_LIST, SAMPLES } from './sample.js';
import { isMedia, whenTaken } from './when.js';
import { bundles, listZip, rezip } from './zip.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const num = (n) => n.toLocaleString('ko-KR');
const DIRECT = canUseFolder(); // 폴더에서 바로 바꿀 수 있는 브라우저인지
const PHONE = /Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

let job = null;
let set = {}; // 고른 설정
let items = []; // 넣은 파일
let disk = null; // 고른 폴더 (바로 바꿀 때)
let from = ''; // 어디서 온 파일인지
let sample = false;
let deep = false; // 안쪽 폴더의 파일까지
let own = new Map(); // 손으로 고친 이름
let plan = [];

/* ---------- 파일 넣기 ---------- */
/** 크기와 날짜를 읽음. 여러 개를 나란히 */
async function details(list, needsDate) {
  let [next, done] = [0, 0];
  const worker = async () => {
    while (next < list.length) {
      const item = list[next];
      next += 1;
      if (!item.file) { item.file = await item.handle.getFile().catch(() => null); Object.assign(item, { size: item.file?.size ?? 0, time: item.file?.lastModified }); }
      if (needsDate && item.date === undefined && item.file) item.date = await whenTaken(item.file, item.name);
      done += 1;
      if (done % 20 === 0) progress(done / list.length, `파일을 읽는 중 ${num(done)}/${num(list.length)}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (list.every((item) => item.handle)) for (const item of list) delete item.file; // 폴더에서 온 것은 필요할 때 다시 읽음
}
function show(list, where, { folder = null, example = false } = {}) {
  [items, from, disk, sample] = [list, where, folder, example];
  own = new Map();
  deep = !items.some((item) => !item.folder); // 바로 아래에 파일이 없으면 안쪽까지
  set = JOBS[job].start(items);
  if (job === 'list' && example) set.text = SAMPLE_LIST;
  if (job === 'rename' && example) set.steps[0].word = '제주여행';
  only('work', 'bar');
  draw();
  root.scrollIntoView({ block: 'start' });
}
async function openFolder(again = null) {
  const picked = again ?? await pickFolder().catch((e) => { toast(e.message, false, 9000); return null; });
  if (!picked) return;
  const list = await busy('폴더를 읽는 중', async () => { const all = await scan(picked); await details(all, JOBS[job].needsDate); return all; });
  if (list && !list.length) toast('폴더가 비어 있어요. 다른 폴더를 골라 주세요');
  else if (list) show(list, `'${picked.name}' 폴더`, { folder: picked });
}
async function openFiles(files) {
  const zips = files.filter((f) => /\.zip$/i.test(f.name));
  if (job === 'mend' && zips.length) { mendZips(zips); return; }
  const list = files.filter((f) => !isJunk(f.name)).map((file) => {
    const path = (file.webkitRelativePath || file.name).split('/');
    return { name: path.at(-1), folder: path.slice(1, -1).join('/'), file, size: file.size, time: file.lastModified };
  });
  if (!list.length) { toast('파일이 없어요. 다시 골라 주세요'); return; }
  if (await busy('파일을 읽는 중', async () => { await details(list, JOBS[job].needsDate); return true; })) show(list, `고른 파일 ${num(list.length)}개`);
}
/** 압축 파일은 풀지 않고 이름만 고쳐서 돌려줌 */
async function mendZips(zips) {
  const files = await busy('압축 파일 속 이름을 고치는 중', async () => {
    const out = [];
    for (const file of zips) {
      const entries = (await listZip(file)).map((entry) => ({ ...entry, name: zipName(entry.bytes, entry.flags) }));
      const kept = entries.filter(({ name }) => !/(^|\/)(__MACOSX\/|\.DS_Store$)/.test(name));
      const names = kept.filter(({ name }) => /[가-힣]/.test(name)).slice(0, 5).map(({ name }) => name.split('/').filter(Boolean).at(-1));
      out.push({ name: `${clean(parts(file.name)[0]) || '압축'}_이름고침.zip`, blob: await rezip(file, kept), note: `파일 ${num(kept.length)}개의 이름을 고쳤어요${names.length ? `: ${names.join(', ')}${kept.length > names.length ? ' …' : ''}` : ''}${kept.length < entries.length ? '. 맥이 넣은 숨은 파일은 뺐어요' : ''}` });
    }
    return out;
  });
  if (files) showResult(files);
}

/* ---------- 새 이름 정하기 ---------- */
const using = () => items.filter((item) => (deep || !item.folder) && (JOBS[job].use?.(item) ?? true));
function compute() {
  const use = using();
  const result = JOBS[job].plan(use, set);
  const others = new Set(use);
  const taken = disk ? new Set(items.filter((item) => !others.has(item)).map((item) => `${item.folder}/${item.name}`)) : new Set();
  const list = result.list.map((one) => (own.has(one.item) ? { ...one, stem: own.get(one.item) } : one));
  plan = settle(list, taken);
  return { ...result, skipped: items.filter((item) => deep || !item.folder).length - use.length };
}

const ROWS = 300;
const A_FOLDER = 3; // 날짜 폴더마다 미리 보여 줄 수
const plainRow = (cells) => line(cells);
function newName(p) {
  const cell = button(p.name, () => edit(p, cell), 'fr-new');
  cell.setAttribute('aria-label', `${p.name}, 눌러서 고치기`);
  return cell;
}
function edit(p, cell) {
  const [stem, ext] = parts(p.name);
  const box = make('input', { type: 'text', value: stem, ariaLabel: '새 이름' });
  const finish = () => { const value = clean(box.value, ext); if (value && value !== stem) own.set(p.item, value); draw(); };
  box.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); box.blur(); } if (e.key === 'Escape') { box.value = stem; box.blur(); } };
  cell.replaceWith(box);
  box.focus();
  box.select();
  box.onblur = finish;
}
function row(p) {
  const tr = plainRow([spell(p.item.folder && deep ? `${p.item.folder}/${p.item.name}` : p.item.name), newName(p)]);
  tr.children[0].className = 'is-old';
  if (p.name === p.item.name) tr.children[1].className = 'is-same';
  else if (p.bumped) tr.children[1].className = 'is-marked';
  return tr;
}
const DATED = { inside: '', name: ' (이름에서)', file: '' };
const showDay = (d) => (d ? DAYS.dash[1](d) : '');
function drawTable() {
  const body = make('tbody');
  let shown = 0;
  $('table').className = job === 'table' ? '' : 'is-names';
  if (job === 'dates') {
    const both = plan.some((p) => p.name !== p.item.name); // 이름은 그대로면 한 칸만
    const show = (p) => { const tr = row(p); if (!both) tr.children[0].remove(); return tr; };
    const groups = plan.reduce((map, p) => map.set(p.folder, [...(map.get(p.folder) ?? []), p]), new Map());
    const last = (name) => (name === UNKNOWN ? 1 : name === TWICE ? 2 : 0);
    for (const [folder, list] of [...groups].sort(([a], [b]) => last(a) - last(b) || a.localeCompare(b))) {
      if (shown > ROWS) break;
      body.append(make('tr', { className: 'fr-folder' }, make('td', { colSpan: both ? 2 : 1, textContent: `${folder} — ${num(list.length)}개` })), ...list.slice(0, A_FOLDER).map(show));
      if (list.length > A_FOLDER) body.append(make('tr', {}, make('td', { colSpan: both ? 2 : 1, className: 'is-old', textContent: `… ${num(list.length - A_FOLDER)}개 더` })));
      shown += Math.min(A_FOLDER, list.length);
    }
    $('table').replaceChildren(head(both ? ['지금 이름', '새 이름'] : ['폴더마다 들어갈 파일']), body);
    $('rest').textContent = '';
    return;
  }
  if (job === 'table') body.append(...plan.slice(0, ROWS).map(({ item }) => line([item.folder || '-', item.name, fileSize(item.size), showDay(item.date) + (DATED[item.date?.from] ?? ''), item.time ? showDay(dayOfTime(item.time)) : ''])));
  else body.append(...plan.slice(0, ROWS).map(row));
  $('table').replaceChildren(head(job === 'table' ? ['폴더', '이름', '크기', '찍은 날', '고친 날'] : ['지금 이름', '새 이름']), body);
  $('rest').textContent = plan.length > ROWS ? `처음 ${ROWS}개만 보여요. 모두 ${num(plan.length)}개예요.` : '';
}

/* ---------- 설정 칸 ---------- */
const typing = (label, value, onchange, { type = 'text', placeholder = '' } = {}) => make('label', { className: 'pt-field' }, label, make('input', { type: 'text', inputMode: type === 'number' ? 'numeric' : 'text', value, placeholder, autocomplete: 'off', oninput: (e) => onchange(type === 'number' ? e.target.value.replace(/\D/g, '') : e.target.value) }));
/** 글을 적는 동안에는 설정 칸을 다시 그리지 않음 (자판이 닫히고 자리를 잃음) */
const change = (key, light = false) => (value) => { set[key] = value; own = new Map(); draw(light); };

function stepBox(step, i) {
  const put = (name, light) => (value) => { step[name] = value; own = new Map(); draw(light); };
  const fields = STEPS[step.kind].fields.map(([name, label, kind, , more]) => (kind === 'select' ? choice(label, more, step[name], put(name, false)) : typing(label, step[name], put(name, true), { type: kind, placeholder: more })));
  const box = make('div', { className: 'fr-step' }, make('div', { className: 'xl-row' }, make('b', { textContent: set.steps.length > 1 ? `${i + 1}번째로` : '바꾸는 방법' }), ...(set.steps.length > 1 ? [button('빼기', () => { set.steps.splice(i, 1); own = new Map(); draw(); }, 'fr-link')] : [])));
  const kind = choice('', stepKinds, step.kind, (value) => { set.steps[i] = newStep(value); own = new Map(); draw(); });
  kind.lastChild.setAttribute('aria-label', '바꾸는 방법');
  box.append(kind.lastChild, make('div', { className: 'fr-pair' }, ...fields));
  return box;
}
const OPTIONS = {
  dates: () => [
    choice('폴더 나누기', JOBS.dates.folders, set.folder, change('folder')),
    choice('파일 이름', JOBS.dates.shapes, set.shape, change('shape')),
    tick('찍은 날을 모르는 것은 파일 날짜로', set.loose, change('loose'), '내려받은 날일 수 있어요'),
    tick('똑같은 파일은 따로 모으기', set.twice, async (yes) => { if (yes && !(await findTwice())) { draw(); return; } change('twice')(yes); }, '지우지는 않아요'),
  ],
  rename: () => [
    ...set.steps.map(stepBox),
    ...(set.steps.some((s) => s.kind === 'number') ? [choice('번호 매기는 순서', orders, set.order, change('order'))] : []),
    ...(set.steps.length < 5 ? [button('한 가지 더 바꾸기', () => { set.steps.push(newStep('swap')); draw(); })] : []),
  ],
  list: () => [
    button('지금 이름 복사하기', () => copy([...using()].map((item) => item.name).join('\n'))),
    make('label', { className: 'pt-field' }, "엑셀에서 '지금 이름'과 '새 이름' 두 칸을 복사해 붙여 넣으세요", make('textarea', { value: set.text, spellcheck: false, placeholder: '1.jpg\t김민준\n2.jpg\t이서연', oninput: (e) => change('text', true)(e.target.value) })),
    make('p', { className: 'pt-hint', textContent: '새 이름만 한 칸 붙여 넣으면 보이는 순서대로 바꿔요.' }),
  ],
  mend: () => [make('p', { className: 'pt-hint', textContent: '고친 것만 진하게 보여요. 잘못 고친 이름은 눌러서 바로잡으세요.' })],
  table: () => [choice('순서', orders, set.order, change('order')), button('이름만 복사하기', () => copy(plan.map((p) => p.item.name).join('\n')))],
};
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('복사했어요. 엑셀에 붙여 넣으세요'); } catch { showResult([{ name: '파일 이름.txt', text, blob: new Blob([text], { type: 'text/plain' }) }]); }
}
/** 크기가 같은 것끼리만 속을 견줌 */
async function findTwice() {
  if (items.every((item) => item.twice !== undefined)) return true;
  return busy('똑같은 파일을 찾는 중', async () => {
    const groups = new Map();
    for (const item of items) { item.twice = false; groups.set(item.size, [...(groups.get(item.size) ?? []), item]); }
    const rivals = [...groups.entries()].filter(([size, list]) => size && list.length > 1).flatMap(([, list]) => list);
    const seen = new Set();
    for (const [i, item] of rivals.entries()) {
      const file = item.file ?? await item.handle.getFile();
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].join();
      item.twice = seen.has(hash);
      seen.add(hash);
      progress((i + 1) / rivals.length);
    }
    return true;
  });
}

const few = (names) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` 외 ${num(names.length - 5)}개` : ''}`;
function drawNotes(result) {
  const notes = [];
  const unknown = plan.filter((p) => p.folder === UNKNOWN).length;
  if (job === 'dates' && unknown) notes.push(`찍은 날을 알 수 없는 ${num(unknown)}개는 '${UNKNOWN}' 폴더에 넣어요. 사진 속에도 파일 이름에도 날짜가 없는 것이에요.`);
  if (job === 'dates' && deep && plan.some((p) => p.item.folder && p.changed)) notes.push('안쪽 폴더에 있던 것도 날짜 폴더로 옮겨요. 원래 폴더 이름은 남지 않아요.');
  if (job === 'rename' && set.steps.some((s) => s.kind === 'taken' || (s.kind === 'day' && s.what === 'taken'))) { const none = plan.filter((p) => !p.item.date); if (none.length) notes.push(`찍은 날을 모르는 ${num(none.length)}개에는 날짜를 붙이지 않아요: ${few(none.map((p) => p.item.name))}`); }
  const named = plan.filter((p) => p.item.date?.from === 'name').length;
  if (named && (job === 'dates' || (job === 'rename' && set.steps.some((s) => s.kind === 'taken')))) notes.push(`${num(named)}개는 사진 속에 찍은 날이 없어 파일 이름에 적힌 날짜를 썼어요.`);
  if (result.missed?.length) notes.push(`${result.paired ? '이런 파일은 없어요' : '파일보다 이름이 많아요. 남은 이름'}: ${few(result.missed)}`);
  if (job === 'list' && result.count && result.count < plan.length) { const out = result.list.filter((x) => !result.picked.has(x.item)).map((x) => x.item.name); notes.push(`목록에 없는 ${num(out.length)}개는 그대로 둬요: ${few(out)}`); }
  if (BANNED.test([...own.values(), ...(set.steps ?? []).flatMap((s) => [s.word, s.put, s.front, s.back]), ...(result.picked?.values() ?? [])].join(''))) notes.push('\\ / : * ? " < > | 는 파일 이름에 쓸 수 없는 글자라 _ 로 바꿔요.');
  const bumped = plan.filter((p) => p.bumped).length;
  if (bumped) notes.push(`이름이 겹치는 ${num(bumped)}개에는 (2)처럼 번호를 붙여요.`);
  if (sample) notes.unshift('예시 파일이에요. 설정을 바꿔 보고, 처음으로 돌아가 내 파일을 넣어 보세요.');
  $('notes').replaceChildren(...notes.map((text) => make('p', { className: 'fr-note', textContent: text })));
}

/** 설정이 바뀔 때마다. light: 설정 칸은 그대로 두고 결과만 */
function draw(light = false) {
  const result = compute();
  const { name, go, say, readOnly } = JOBS[job];
  const count = plan.filter((p) => p.changed).length;
  const inner = items.filter((item) => item.folder).length;
  $('job').value = job;
  $('from').textContent = from;
  $('sum').textContent = say?.(plan, result) ?? (isIdle(job, set) ? '바꿀 내용을 적으면 새 이름이 바로 보여요' : `${num(plan.length)}개 가운데 ${num(count)}개의 이름이 바뀌어요`);
  drawNotes(result);
  drawTable();
  if (!light) {
    const kids = OPTIONS[job]();
    if (inner && inner < items.length) kids.push(tick(`안쪽 폴더의 파일 ${num(inner)}개도 함께`, deep, (yes) => { deep = yes; own = new Map(); draw(); }));
    keepFocus([$('options')], $('go'), () => $('options').replaceChildren(...kids));
  }
  $('go').textContent = readOnly ? go : disk ? `이 폴더에서 ${go}` : job === 'dates' ? '폴더로 나눠서 받기' : '새 이름으로 받기';
  $('go').disabled = readOnly ? !plan.length : !count;
  $('zip').hidden = readOnly || !disk;
  $('zip').disabled = !plan.length;
  root.dataset.name = name;
}

/* ---------- 하기 ---------- */
const FAILED = { NoModificationAllowedError: '다른 프로그램에서 열려 있어요', NotFoundError: '그사이 없어졌어요', NotAllowedError: '브라우저가 막았어요', InvalidModificationError: '같은 이름이 이미 있어요' };
const failNote = (failed) => failed.slice(0, 3).map((f) => `${f.name}: ${FAILED[f.why] ?? '바꾸지 못했어요'}`).join('\n');

/** 끝난 뒤: 무엇이 어떻게 됐는지 남겨 둠 */
function finish(title, say, rows, { heads = ['예전 이름', '지금 이름'], log = null } = {}) {
  only('finish');
  $('finishTitle').textContent = title;
  $('finishSay').textContent = say;
  $('finishBox').hidden = !rows.length;
  $('finishTable').replaceChildren(head(heads), make('tbody', {}, ...rows.slice(0, ROWS).map(line)));
  $('undo').hidden = !log;
  $('undo').onclick = () => undoLog(log);
  root.scrollIntoView({ block: 'start' });
  $('finishTitle').focus({ preventScroll: true });
}
async function changeHere() {
  const result = await busy('바꾸는 중', () => apply(disk, plan, (x) => progress(x, `바꾸는 중 ${Math.round(x * 100)}%\n창을 닫지 마세요`)));
  if (!result) return;
  const { log, done, failed } = result;
  const lines = [`'${disk.name}' 폴더에서 ${num(done)}개를 ${job === 'dates' ? '옮겼어요' : '바꿨어요'}. 지운 파일은 없어요.`, ...(failed.length ? [`못 바꾼 것 ${num(failed.length)}개는 그대로 있어요.`, failNote(failed)] : [])];
  const counts = new Map();
  for (const { to } of log.moves) counts.set(to.folder, (counts.get(to.folder) ?? 0) + 1);
  const rows = job === 'dates' ? [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([folder, n]) => [folder, `${num(n)}개`]) : log.moves.map(({ folder, name, to }) => [spell(folder ? `${folder}/${name}` : name), to.name]);
  finish(done ? '다 됐어요' : '바꾸지 못했어요', lines.join('\n'), rows, { heads: job === 'dates' ? ['폴더', '넣은 파일'] : undefined, log: done ? log : null });
}
async function undoLog(log) {
  const result = await busy('되돌리는 중', () => restore(log, (x) => progress(x)));
  if (!result) return;
  disk = log.root;
  job ??= 'rename';
  await forgetLog();
  finish('되돌렸어요', [`${num(result.done)}개를 처음 이름과 자리로 되돌렸어요.`, ...(result.failed.length ? [`못 되돌린 것 ${num(result.failed.length)}개\n${failNote(result.failed)}`] : [])].join('\n'), []);
}
async function takeCopy() {
  const files = await busy('담는 중', async () => {
    const list = [];
    for (const { item, folder, name } of plan) { const file = item.file ?? await item.handle.getFile(); list.push({ path: folder ? `${folder}/${name}` : name, name, file, time: item.time }); }
    const title = `${job === 'dates' ? '날짜별 사진' : '새 이름'}_${DAYS.dash[1](dayOfTime(Date.now()))}`;
    const pieces = list.length <= 10 ? list.map(({ name, file }) => ({ name, blob: file })) : undefined;
    if (list.length === 1) return [{ name: list[0].name, blob: list[0].file }];
    const made = await bundles(list, (x) => progress(x, `담는 중 ${Math.round(x * 100)}%`));
    return made.map((blob, i) => ({ name: made.length > 1 ? `${title}_${i + 1}.zip` : `${title}.zip`, blob, note: `파일 ${num(list.length)}개를 압축 파일(ZIP)${made.length > 1 ? ` ${made.length}개` : ''}에 담았어요. ${PHONE ? '저장한 곳에서 누르면 폴더로 풀려요. ' : ''}원래 파일은 그대로예요`, pieces }));
  });
  if (files) showResult(files, { save: true });
}
async function saveTable() {
  const file = await busy('표를 만드는 중', async () => {
    const cells = [['번호', (_, i) => i + 1], ['폴더', ({ folder }) => folder], ['파일 이름', ({ name }) => name.normalize('NFC')], ['종류', ({ name }) => parts(name)[1].slice(1).toLowerCase()], ['크기(KB)', ({ size }) => Math.max(1, Math.round(size / 1024))], ['찍은 날', ({ date }) => showDay(date)], ['고친 날', ({ time }) => (time ? showDay(dayOfTime(time)) : '')]]
      .filter(([, value]) => plan.some((p, i) => value(p.item, i))); // 통째로 빈 칸은 뺌
    const title = disk ? `${disk.name} 파일 목록` : '파일 목록';
    const bytes = await toXlsx([{ name: title, cols: cells.map(([name]) => name), rows: plan.map((p, i) => cells.map(([, value]) => value(p.item, i))) }]);
    return { name: `${title}_${DAYS.dash[1](dayOfTime(Date.now()))}.xlsx`, blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
  });
  if (file) showResult([file], { save: true });
}

/* ---------- 화면 옮기기 ---------- */
/** 이 칸들만 보임 */
function only(...ids) { for (const id of ['start', 'ready', 'work', 'bar', 'finish']) $(id).hidden = !ids.includes(id); }
function goHome() {
  only('start');
  [items, disk] = [[], null];
  showLast();
  root.scrollIntoView({ block: 'start' });
}
async function showLast() {
  const log = await keptLog();
  $('back').hidden = !log;
  if (log) $('backNote').textContent = `${dayOf(log.day)} '${log.root.name}' 폴더 ${num(log.moves.length)}개`;
}
function ready(kind) {
  job = kind;
  const { name, how } = JOBS[kind];
  $('readyTitle').textContent = name;
  $('readyHow').textContent = how;
  $('pickFolder').hidden = PHONE;
  $('pickFolder').classList.toggle('pt-main', !PHONE);
  $('pickFiles').classList.toggle('pt-main', PHONE);
  $('pickFiles').textContent = kind === 'dates' ? '사진 고르기' : kind === 'mend' ? '파일·압축 파일 고르기' : '파일 고르기';
  $('files').accept = kind === 'dates' ? 'image/heic,image/heif,image/*,video/*' : '';
  $('readyTip').textContent = kind === 'table' ? '' : DIRECT ? '폴더를 고르면 그 폴더에서 바로 바뀌고, 되돌릴 수 있어요. 브라우저가 폴더를 보고 고쳐도 되는지 물어보면 허락해 주세요.' : PHONE && kind === 'dates' ? '휴대폰 사진첩은 바뀌지 않아요. 고른 사진의 사본을 달마다 폴더로 나눠 압축 파일(ZIP) 하나로 드려요.' : '원래 파일은 그대로 두고, 이름을 바꾼 사본을 압축 파일(ZIP)로 드려요.';
  only('ready');
  root.scrollIntoView({ block: 'start' });
  $(PHONE ? 'pickFiles' : 'pickFolder').focus({ preventScroll: true });
}

setupUi({});
$('job').replaceChildren(...Object.entries(JOBS).map(([value, { name }]) => make('option', { value, textContent: name })));
for (const el of root.querySelectorAll('[data-job]')) el.addEventListener('click', () => ready(el.dataset.job));
$('back').addEventListener('click', async () => { const log = await keptLog(); if (log) undoLog(log); });
$('pickFolder').addEventListener('click', () => (DIRECT ? openFolder() : $('folder').click()));
$('pickFiles').addEventListener('click', () => $('files').click());
for (const id of ['files', 'folder']) $(id).addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) openFiles(files); });
$('sample').addEventListener('click', () => show(SAMPLES[job](), '예시 파일', { example: true }));
$('other').addEventListener('click', goHome);
for (const id of ['reset', 'home']) $(id).addEventListener('click', goHome);
$('again').addEventListener('click', () => openFolder(disk));
$('job').addEventListener('change', async () => {
  job = $('job').value;
  if (JOBS[job].needsDate && items.some((item) => item.date === undefined)) await busy('찍은 날을 읽는 중', () => details(items, true));
  if (sample) show(SAMPLES[job](), from, { example: true }); else show(items, from, { folder: disk });
});
$('go').addEventListener('click', () => (JOBS[job].readOnly ? saveTable() : disk ? changeHere() : takeCopy()));
$('zip').addEventListener('click', takeCopy);
for (const type of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    root.classList.toggle('is-over', type === 'dragover');
    if (type !== 'drop' || root.querySelector('dialog[open]')) return;
    if (!job || !$('start').hidden) { toast('할 일을 먼저 고른 뒤 넣어 주세요'); return; }
    const entries = [...e.dataTransfer.items].map((x) => x.webkitGetAsEntry?.());
    if (entries.some((x) => x?.isDirectory)) { toast("폴더는 끌어다 놓을 수 없어요. '폴더 고르기'로 골라 주세요"); return; }
    openFiles([...e.dataTransfer.files]);
  });
}
showLast();
root.classList.add('is-ready');
