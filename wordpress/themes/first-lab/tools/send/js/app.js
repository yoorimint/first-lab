// 화면 묶기: 두 기기 잇기(QR·번호·기억한 기기) → 보내고 받기 → 저장. 끊기면 저절로 다시 이음
import { canShare, isInApp, savedPlace, saveFile, saveFiles, shareFiles } from '../../pdf/js/output.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { askOptions, reason, setupUi, toast } from '../../pdf/js/ui.js';
import { qrcode } from '../vendor/qrcode-generator-2.0.4/qrcode.js';
import { carry } from './carry.js';
import { deviceOf, digitsOf, leftOf, linkIn, withName } from './device.js';
import { joinCode, keyOf, meet, newId, openCode, shutCode } from './link.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const me = deviceOf();
const HERE = `${window.location.origin}${window.location.pathname}`;
const CODE_LIFE = 9 * 60e3; // 번호는 서버에서 10분 뒤 없어짐
const FRIEND = 'fl-send-friend';
const HALF = 'fl-send-half'; // 보내다 페이지를 새로 열어 못 보낸 파일 [이름, 크기]
const TROUBLE = { offline: '인터넷이 끊겼어요. 연결을 보고 다시 해 주세요', busy: '한꺼번에 너무 많이 물어봤어요. 1분쯤 뒤에 다시 해 주세요', many: '이 인터넷에서 번호를 여러 번 틀려서 10분쯤 막혔어요. 상대 화면의 QR 을 카메라로 비추면 바로 이어져요', none: '그 번호를 못 찾았어요. 상대 화면의 번호를 다시 보세요 (10분이 지나면 바뀌어요)' };
const trouble = (e) => TROUBLE[e.kind] ?? '지금은 두 기기를 이을 수 없어요. 잠시 뒤에 다시 해 주세요';

const memory = { // 막아 둔 브라우저면 조용히 넘어감
  get(box, key) { try { return JSON.parse(box.getItem(key)); } catch { return null; } },
  set(box, key, value) { try { if (value) box.setItem(key, JSON.stringify(value)); else box.removeItem(key); } catch { /* 못 적으면 이번만 씀 */ } },
};

/* ---------- 잇기 ---------- */
let seat = null; // { room, side }
let search = null; // 상대를 찾는 중
let line = null; // 이어진 길 (carry)
let other = null; // 상대 { name }
let codeTimer;
let shown = ''; // 지금 보이는 내 번호

/** 자리를 정하고 상대를 찾기 시작 */
function look(next, say) {
  search?.stop();
  seat = next;
  memory.set(sessionStorage, FRIEND, seat); // 새로고침해도 같은 상대를 찾게
  $('wait').textContent = say;
  $('stuck').hidden = true;
  search = meet({ ...seat, on: { open: linked, blocked: () => { $('stuck').hidden = false; }, error: (e) => { search = null; $('wait').textContent = trouble(e); $('who').textContent = trouble(e); offerRetry(); } } });
}
function offerRetry() { toast(trouble({}), false, 9000); $('cut').textContent = '다시 잇기'; }

/** 내 번호와 QR 을 보이고 기다림 */
async function openMine(room = newId()) {
  $('mine').hidden = false; $('theirs').hidden = true;
  $('turn').textContent = '반대로 여기서 번호 적기';
  look({ room, side: 'host' }, friend?.room === room ? `지난번에 이은 ${withName(friend.name)} 다시 이을 수 있어요. 그 기기에서도 이 페이지를 여세요.` : me.hand ? '다른 휴대폰을 기다리는 중이에요' : '휴대폰을 기다리는 중이에요');
  await newCode(room);
}
async function newCode(room) {
  clearTimeout(codeTimer);
  $('code').classList.add('is-busy');
  try {
    const code = await openCode(room);
    if (line || seat?.room !== room) { shutCode(room, code); return; }
    shown = code;
    drawQr(`${HERE}#${code}-${keyOf(room)}`); // QR 에도 이 번호만. 이어지면 없어지니 주소가 어디 남아도 다시 못 씀
    $('code').textContent = `${code.slice(0, 3)} ${code.slice(3)}`;
    $('code').classList.remove('is-busy');
    codeTimer = setTimeout(() => { if (seat?.room === room && !line) newCode(room); }, CODE_LIFE);
  } catch (e) { $('code').textContent = trouble(e); }
}
/** 상대 번호를 적는 화면 */
function openTheirs() {
  if (shown && seat) shutCode(seat.room, shown);
  shown = '';
  search?.stop(); search = null; seat = null;
  clearTimeout(codeTimer);
  $('mine').hidden = true; $('theirs').hidden = false;
  $('turn').textContent = me.hand ? '휴대폰끼리 보내기 (내 번호 보기)' : '내 번호와 QR 보기';
  $('wait').textContent = '';
  if (friend && friend.side === 'guest') look({ room: friend.room, side: 'guest' }, `지난번에 이은 기기(${friend.name})를 찾는 중이에요. 그 기기에서도 이 페이지를 여세요.`);
}
function drawQr(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text); qr.make();
  const n = qr.getModuleCount();
  const edge = 4;
  $('qr').dataset.to = text;
  const canvas = Object.assign($('qr'), { width: n + edge * 2, height: n + edge * 2 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) ctx.fillRect(x + edge, y + edge, 1, 1);
}

/** 이어졌음 */
function linked(channel, close) {
  search = null;
  clearTimeout(codeTimer);
  if (shown) { shutCode(seat.room, shown); shown = ''; }
  const road = carry(channel, {
    hi(m) { cutOff(m.sending); other = { name: String(m.name || '상대 기기').slice(0, 20) }; $('who').textContent = `${withName(other.name)} 이어졌어요`; if (friend?.room === seat.room) remember(true); drawKeep(); },
    text: (text) => add({ id: newId(6), way: 'in', kind: 'text', text, state: 'done' }),
    begin({ id, name, size }) { const old = items.get(id); if (old?.state === 'done') return false; if (old) { Object.assign(old, { got: 0, state: 'going', since: Date.now() }); draw(old); } else add({ id, way: 'in', kind: 'file', name, size, got: 0, state: 'going', since: Date.now() }); return true; },
    part: (id, got) => move(id, got),
    done(id, file) { const item = items.get(id); Object.assign(item, { file, got: item.size, state: 'done' }); draw(item); drawSave(); },
    drop: (id) => finish(id, 'dropped', ['done', 'refused']),
    sent: (id, got) => move(id, got),
    got: (id) => finish(id, 'done', []),
    refused: (id) => finish(id, 'refusedThere', ['done']),
    failed: (id, e) => { finish(id, 'failed', ['done']); toast(reason(e), false, 9000); },
    keep() { remember(true); toast('다음에는 두 기기에서 이 페이지만 열면 저절로 이어져요', false, 6000); },
    forget() { if (friend?.room !== seat.room) return; remember(false); toast(FORGOT, false, 7000); },
    bye() { if (line !== road) return; line = null; goStart(`${other ? other.name : '상대 기기'}에서 끊었어요.`); },
    close() { close(); if (line === road) lost(); },
  });
  line = road;
  $('start').hidden = $('stuck').hidden = true;
  $('linked').hidden = false;
  $('linked').classList.remove('is-lost', 'is-over');
  $('who').textContent = '이어졌어요';
  $('cut').textContent = '끊기';
  drawKeep();
  stayAwake();
  const unsent = [...items.values()].filter((i) => i.way === 'out' && i.kind === 'file' && ['wait', 'going'].includes(i.state));
  for (const item of unsent) Object.assign(item, { got: 0, state: 'wait', since: 0 });
  line.say({ t: 'hi', name: me.name, sending: unsent.map((i) => i.id) });
  if (unsent.length) line.files(unsent);
  const half = memory.get(sessionStorage, HALF);
  memory.set(sessionStorage, HALF, null);
  for (const [name, size] of half ?? []) add({ id: newId(6), way: 'out', kind: 'file', name, size, got: 0, state: 'gone' });
  root.scrollIntoView({ block: 'start' });
}
/** 상대가 페이지를 새로 열면 보내던 파일을 잃어버림 → 오지 않을 것을 기다리지 않게 */
function cutOff(sending) {
  for (const item of items.values()) if (item.way === 'in' && item.state === 'wait' && !(Array.isArray(sending) && sending.includes(item.id))) { item.state = 'lost'; draw(item); }
}
/** 끊겼음 → 같은 자리에서 다시 찾음. 보내다 만 것은 이어지면 처음부터 다시 */
function lost() {
  line = null;
  $('linked').classList.add('is-lost');
  for (const item of items.values()) if (item.way === 'in' && item.state === 'going') { item.state = 'wait'; draw(item); }
  look(seat, '');
  $('who').textContent = `${other ? withName(other.name) : '상대 기기와'} 끊겼어요. 다시 찾는 중이에요. 그 기기 화면이 켜져 있어야 해요.`;
}
function leave() {
  const road = line;
  line = null;
  road?.say({ t: 'bye' });
  setTimeout(() => road?.end(), 300);
  search?.stop(); search = null;
  goStart();
}
/** 첫 화면. 이미 받은 것은 저장할 수 있게 남겨 둠 */
function goStart(say = '끊었어요.') {
  $('start').hidden = false;
  $('stuck').hidden = true;
  for (const item of items.values()) if (!['done', 'refused', 'stopped', 'dropped', 'gone'].includes(item.state)) { item.state = item.way === 'out' ? 'failed' : 'lost'; draw(item); }
  const got = [...items.values()].some((i) => i.way === 'in' && i.state === 'done');
  if (!got) clearAll();
  $('linked').classList.add('is-lost', 'is-over');
  $('who').textContent = `${say} 받은 것은 아래에 남아 있어요.`;
  root.scrollIntoView({ block: 'start' });
  memory.set(sessionStorage, FRIEND, null);
  if (me.hand) openTheirs(); else openMine(friend?.side === 'host' ? friend.room : undefined);
  $('cut').textContent = '받은 것 치우기';
  if (!$('wait').textContent) $('wait').textContent = say;
  toast(say);
}

/* ---------- 기억하기 ---------- */
const FORGOT = "다음부터는 저절로 잇지 않아요. 지금은 '끊기'를 누를 때까지 이어져 있어요";
let friend = memory.get(localStorage, FRIEND); // { room, side, name }
function remember(on) { friend = on ? { ...seat, name: other?.name ?? '상대 기기' } : null; memory.set(localStorage, FRIEND, friend); drawKeep(); }
function drawKeep() { const on = Boolean(friend && friend.room === seat?.room); $('keep').setAttribute('aria-pressed', String(on)); $('keep').textContent = on ? '저절로 잇기 켜짐 ✓' : '다음에도 저절로 잇기'; }

/* ---------- 보내고 받은 것 ---------- */
const items = new Map();
const rows = new Map();
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids.filter(Boolean)); return el; };
const button = (text, onclick) => make('button', { type: 'button', textContent: text, onclick });
const SAID = { wait: '기다리는 중', refused: '받지 않았어요', refusedThere: '상대가 받지 않았어요', dropped: '상대가 그만뒀어요', stopped: '그만뒀어요', failed: '보내지 못했어요', lost: '오다가 끊겼어요. 상대 기기에서 다시 보내 주세요', gone: '페이지를 새로 열어서 끊겼어요. 다시 골라 보내 주세요' };

function add(item) {
  items.set(item.id, item);
  item.at = new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }); // 이름이 같아도 어느 것이 새것인지 알게
  const row = make('li', { className: item.way === 'out' ? 'is-mine' : '' });
  rows.set(item.id, row);
  $('feed').prepend(row);
  draw(item);
}
function draw(item) {
  const row = rows.get(item.id);
  const mine = item.way === 'out';
  const way = make('small', { className: 'sd-way', textContent: `${mine ? '보냄' : '받음'} ${item.at}` });
  if (item.kind === 'text') {
    const link = !mine && linkIn(item.text);
    row.replaceChildren(make('div', { className: 'sd-what' }, way, make('b', { className: 'sd-words', textContent: item.text })), ...(mine ? [] : [make('div', { className: 'sd-acts' }, link && make('a', { className: 'pt-button', href: link, target: '_blank', rel: 'noopener noreferrer', textContent: '열기' }), button('복사하기', () => copy(item.text)))]));
    return;
  }
  if (!item.look && item.file && /^image\//.test(item.file.type)) item.look = make('img', { alt: '', src: URL.createObjectURL(item.file), onerror() { this.remove(); } });
  const going = ['wait', 'going'].includes(item.state);
  item.bar = item.state === 'going' ? make('progress', { max: item.size || 1, value: item.got }) : null;
  item.info = make('small');
  const act = going ? button(mine ? '그만 보내기' : '그만 받기', () => halt(item)) : !mine && item.file ? Object.assign(button(item.saved ? '다시 저장하기' : '저장하기', () => save([item])), { className: item.only ? 'pt-main' : '' }) : null;
  row.replaceChildren(...[item.look, make('div', { className: 'sd-what' }, way, make('b', { textContent: item.name }), item.info, item.bar), act].filter(Boolean));
  drawInfo(item);
}
function drawInfo(item) {
  const speed = (item.got / Math.max(1, Date.now() - item.since)) * 1000;
  item.info.textContent = item.state === 'going' ? [`${fileSize(item.got)} / ${fileSize(item.size)}`, item.got > 0 && Date.now() - item.since > 1500 && leftOf(item.size - item.got, speed)].filter(Boolean).join(' · ')
    : item.state === 'done' ? `${fileSize(item.size)}${item.way === 'out' ? ', 잘 도착했어요' : item.savedAs && item.savedAs !== item.name.normalize('NFC') ? `, '${item.savedAs}'로 저장했어요` : item.saved ? ', 저장했어요' : ''}` : SAID[item.state];
}
function move(id, got) {
  const item = items.get(id);
  if (!item || !['wait', 'going'].includes(item.state)) return;
  if (item.state === 'wait') { Object.assign(item, { state: 'going', since: Date.now() }); draw(item); }
  item.got = Math.max(0, got);
  if (Date.now() - (item.drawn ?? 0) < 150) return;
  item.drawn = Date.now();
  item.bar.value = item.got;
  drawInfo(item);
}
/** 끝난 상태로. already 의 상태면 그대로 둠 */
function finish(id, state, already) {
  const item = items.get(id);
  if (!item || item.state === state || already.includes(item.state) || item.state === 'stopped') return;
  Object.assign(item, { state, got: state === 'done' ? item.size : item.got });
  draw(item);
}
function clearAll() { items.clear(); rows.clear(); $('feed').replaceChildren(); $('savedAt').textContent = ''; drawSave(); $('linked').hidden = true; }
function halt(item) {
  item.state = item.way === 'out' ? 'stopped' : 'refused';
  if (item.way === 'out') line?.cancel(item.id); else line?.refuse(item.id);
  draw(item);
}
function send(files) {
  if ($('linked').classList.contains('is-over')) { toast('먼저 기기를 다시 이어 주세요'); return; }
  const list = files.map((file) => ({ id: newId(6), way: 'out', kind: 'file', file, name: file.name, size: file.size, got: 0, state: 'wait', since: 0 }));
  list.forEach(add);
  if (line) line.files(list); else toast('다시 이어지면 보낼게요');
}
/** 클립보드 쓰기를 막아 둔 브라우저에서 */
function copyOld(text) {
  const box = make('textarea', { value: text, readOnly: true, className: 'sd-away' });
  root.append(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  return done;
}
async function copy(text) {
  const done = await navigator.clipboard?.writeText(text).then(() => true, () => false) || copyOld(text);
  toast(done ? '복사했어요' : '글을 길게 눌러 복사하세요');
}

/* ---------- 저장 ---------- */
const unsaved = () => [...items.values()].filter((i) => i.way === 'in' && i.file && !i.saved);
const GROUP = 10; // 아이폰 저장 창에 한 번에 넣는 수
function drawSave() {
  const left = unsaved();
  const n = left.length;
  for (const item of items.values()) if (Boolean(item.only) !== (n === 1 && item === left[0])) { item.only = !item.only; draw(item); }
  $('gotBar').hidden = n < 2;
  $('saveAll').textContent = me.apple && n > GROUP ? `받은 ${n}개 중 ${GROUP}개 저장하기` : `받은 ${n}개 모두 저장하기`;
  $('saveAll').classList.toggle('pt-main', n > 1); // 지금 할 단추 하나만 빨갛게
  $('pick').classList.toggle('pt-main', n === 0);
}
async function save(list) {
  const files = list.map(({ name, file }) => ({ name, blob: file }));
  if (me.apple && canShare(files)) { if (!await shareFiles(files)) return; } // 아이폰은 '이미지 저장'으로 사진첩에
  else if (list.length === 1 && list[0].folder) { await saveInto(list[0].folder, list, files); return; } // 다시 저장: 아까 그 폴더에
  else if (files.length > 1 && window.showDirectoryPicker && !me.hand) { // 갤럭시 크롬에도 이 창이 있지만 다운로드 폴더를 못 골라 막힘
    const folder = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'downloads' }).catch((e) => { if (e?.name !== 'AbortError') toast('폴더를 열지 못했어요. 한 개씩 저장해 주세요', false, 9000); return null; });
    if (folder) await saveInto(folder, list, files);
    return;
  } else if (files.length > 1) saveFiles(files); else saveFile(files[0]);
  const photo = me.hand && !me.apple && files.every((f) => /^image\//.test(f.blob.type));
  done(list, me.apple && canShare(files) ? '저장했어요' : `${files.length > 1 ? `${files.length}개를 저장했어요` : '저장했어요'}. ${savedPlace()}${photo ? '. 갤러리에서도 보여요' : ''}`);
}
async function saveInto(folder, list, files) {
  let names;
  try {
    const [old] = list;
    if (list.length === 1 && old.savedAs && await folder.getFileHandle(old.savedAs).then(() => true, () => false)) { toast(`이미 '${folder.name}' 폴더에 '${old.savedAs}'로 있어요`, false, 6000); return; }
    names = await into(folder, files);
  } catch (e) { toast(reason(e), false, 9000); return; }
  const changed = names.filter((name, i) => name !== files[i].name.normalize('NFC')).length;
  list.forEach((item, i) => Object.assign(item, { folder, savedAs: names[i] }));
  done(list, `'${folder.name}' 폴더에 ${files.length}개를 저장했어요${changed ? `. 이름이 겹친 ${changed}개는 뒤에 번호를 붙였어요` : ''}`);
}
function done(list, say) {
  for (const item of list) { item.saved = true; draw(item); }
  drawSave();
  $('savedAt').textContent = say; // 안내 띠가 사라진 뒤에도 어디 있는지 보이게
  toast(say);
}
/** 고른 폴더에 넣음 → 저장한 이름들. 이름이 같은 것이 있으면 '이름 (2)' */
async function into(folder, files) {
  const names = [];
  const taken = new Set();
  for await (const name of folder.keys()) taken.add(name.normalize('NFC').toLowerCase());
  for (const { name, blob } of files) {
    const safe = name.normalize('NFC').replace(/[\\/:*?"<>|]/g, '_');
    const dot = safe.lastIndexOf('.') > 0 ? safe.lastIndexOf('.') : safe.length;
    let to = safe;
    for (let n = 2; taken.has(to.toLowerCase()); n++) to = `${safe.slice(0, dot)} (${n})${safe.slice(dot)}`;
    taken.add(to.toLowerCase());
    const out = await (await folder.getFileHandle(to, { create: true })).createWritable();
    await out.write(blob);
    await out.close();
    names.push(to);
  }
  return names;
}

/* ---------- 화면 꺼짐 막기 ---------- */
let awake = null;
async function stayAwake() { if (line && document.visibilityState === 'visible') awake = await navigator.wakeLock?.request('screen').catch(() => null) ?? awake; }

/* ---------- 단추 ---------- */
setupUi({});
for (const el of document.querySelectorAll('.sd-here')) el.textContent = decodeURI(HERE).replace(/^https?:\/\//, '').replace(/\/$/, '');
$('dropHint').hidden = me.hand;
$('away').hidden = !me.hand;
$('turn').addEventListener('click', () => { if ($('mine').hidden) openMine(); else { openTheirs(); $('digits').focus(); } });
const oops = (say) => { $('oops').textContent = say; }; // 띠로 띄우면 몇 초 뒤 사라져 왜 안 이어졌는지 모름
$('digits').addEventListener('input', () => { oops(''); const d = digitsOf($('digits').value); $('digits').value = d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d; });
$('theirs').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = digitsOf($('digits').value);
  oops('');
  if (code.length < 6) { oops('여섯 자리 번호를 모두 적어 주세요'); $('digits').focus(); return; }
  join(code);
});
async function join(code, key) {
  $('join').disabled = true;
  try { look({ room: await joinCode(code, key), side: 'guest' }, '상대 기기와 잇는 중이에요'); $('digits').value = ''; } catch (err) { oops(trouble(err)); $('digits').select(); } finally { $('join').disabled = false; }
}
$('later').addEventListener('click', async () => {
  const url = HERE;
  if (!navigator.share) { copy(url); return; }
  await navigator.share({ title: '휴대폰↔컴퓨터 파일 보내기', url }).catch((e) => { if (e?.name !== 'AbortError') copy(url); });
});
$('pick').addEventListener('click', () => $('files').click());
$('files').addEventListener('change', () => { const files = [...$('files').files]; $('files').value = ''; if (files.length) send(files); });
for (const type of ['dragenter', 'dragover']) $('linked').addEventListener(type, (e) => { e.preventDefault(); $('drop').classList.add('is-over'); });
for (const type of ['dragleave', 'drop']) $('linked').addEventListener(type, (e) => { e.preventDefault(); $('drop').classList.remove('is-over'); });
$('linked').addEventListener('drop', async (e) => {
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.());
  const files = [...e.dataTransfer.files].filter((_, i) => !entries[i]?.isDirectory);
  if (files.length) send(files);
  if (entries.some((x) => x?.isDirectory)) toast('폴더는 못 보내요. 폴더를 열어 안의 파일을 골라 주세요', false, 6000);
});
$('note').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('words').value;
  if (!text.trim()) { toast('보낼 글을 적어 주세요'); $('words').focus(); return; }
  if (text.length > 100000) { toast('글이 너무 길어요. 파일로 만들어 보내 주세요'); return; }
  if (!line) { toast('다시 이어지면 보내 주세요'); return; }
  line.text(text);
  add({ id: newId(6), way: 'out', kind: 'text', text, state: 'done' });
  $('words').value = '';
});
$('saveAll').addEventListener('click', () => save(unsaved().slice(0, me.apple ? GROUP : undefined)));
$('keep').addEventListener('click', () => {
  if (friend && friend.room === seat?.room) { line?.say({ t: 'forget' }); remember(false); toast(FORGOT, false, 7000); return; }
  remember(true); line?.say({ t: 'keep' });
  toast('다음에는 두 기기에서 이 페이지만 열면 저절로 이어져요', false, 6000);
});
$('cut').addEventListener('click', () => {
  if ($('cut').textContent === '다시 잇기') { $('cut').textContent = '끊기'; look(seat, ''); $('who').textContent = '다시 찾는 중이에요'; return; }
  if ($('cut').textContent === '받은 것 치우기') { if (unsaved().length) askOptions({ name: '저장 안 한 파일이 있어요. 치울까요?', hint: '되돌릴 수 없어요.', button: '치우기' }, clearAll); else clearAll(); return; }
  leave();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { stayAwake(); if (seat && !line && !search) look(seat, $('wait').textContent); } });
window.addEventListener('beforeunload', (e) => { if (unsaved().length || [...items.values()].some((i) => i.way === 'out' && ['wait', 'going'].includes(i.state) && line)) e.preventDefault(); });
const sendingNow = () => [...items.values()].filter((i) => i.way === 'out' && ['wait', 'going'].includes(i.state));
window.addEventListener('pagehide', () => { const left = sendingNow(); if (left.length) memory.set(sessionStorage, HALF, left.map((i) => [i.name, i.size])); line?.say({ t: 'away' }); });

/* ---------- 첫 화면 ---------- */
function begin() {
  if (typeof RTCPeerConnection !== 'function') { $('wait').textContent = '이 브라우저에서는 쓸 수 없어요. 크롬이나 사파리에서 열어 주세요.'; $('turn').hidden = true; return; }
  const [, code, key] = window.location.hash.match(/^#(\d{6})-([a-f0-9]{10})$/) ?? [];
  const before = memory.get(sessionStorage, FRIEND);
  if (code) { window.history.replaceState(null, '', HERE); openTheirs(); $('digits').value = `${code.slice(0, 3)} ${code.slice(3)}`; join(code, key); } // QR 로 들어옴
  else if (before?.side === 'host') openMine(before.room);
  else if (before) { openTheirs(); look(before, '방금 이은 기기를 다시 찾는 중이에요'); }
  else if (me.hand) openTheirs();
  else openMine(friend?.side === 'host' ? friend.room : undefined);
  if (isInApp()) toast('지금 보는 앱 안에서는 저장이 안 될 수 있어요. 크롬이나 사파리에서 열어 주세요', false, 12000);
}
begin();
root.classList.add('is-ready');
