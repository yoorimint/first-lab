// 화면 묶기: 그릴 것 고르기 → (글을 적으면 그림으로) → 그림판에서 고치기 → 저장
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { makeBoard } from './board.js';
import { MAP, PIECES } from './parts.js';
import { draw, flow, mind, org, readSeats, seats } from './plan.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (textContent, onclick, className = '') => make('button', { type: 'button', textContent, onclick, className });
const store = shelf('fl-draw', 'boards');

/* ---------- 글로 그리는 것들 ---------- */
const PLANS = {
  flow: {
    name: '순서도', label: '한 줄에 한 단계', run: (text) => flow(text),
    hint: "물음표로 끝나는 줄은 갈림길이 돼요. 바로 아래에 '아니요: 할 일'을 적으면 옆으로 갈라지고, 그다음 줄은 '예'일 때 할 일이에요. 뒤에 '> 단계 이름'을 붙이면 그 단계로 이어져요.",
    text: '반품 접수\n물건 확인\n물건에 흠이 있나요?\n아니요: 배송비 빼고 환불 > 완료 문자\n전액 환불\n완료 문자',
  },
  org: {
    name: '조직도', neat: true, label: '아래 사람은 앞에 빈칸을 넣어 들여 쓰기', run: (text) => org(text),
    hint: '빈칸 두 개가 한 단계예요. 엑셀에서 부서·직급·이름 칸을 복사해 그대로 붙여 넣어도 돼요.',
    text: '대표 김민수\n  영업팀장 이지은\n    박서준\n    최유나\n  관리팀장 정하늘\n    한지민\n  생산팀장 오세훈\n    강다은\n    윤도현',
  },
  mind: {
    name: '마인드맵', label: '첫 줄이 가운데 주제, 가지는 들여 쓰기', run: (text) => mind(text),
    hint: '빈칸 두 개가 한 단계예요.',
    text: '제주 여행\n  숙소\n    바다 보이는 곳\n    2박 3일\n  먹을 것\n    흑돼지\n    갈치조림\n  갈 곳\n    성산일출봉\n    오름\n  준비물\n    운전면허증\n    우산',
  },
  seats: {
    name: '자리 배치도', label: '이름을 한 줄에 하나씩 (엑셀에서 복사해도 돼요)', again: '명단 고치기',
    hint: "앞줄에 앉힐 사람은 이름 뒤에 *, 비워 둘 자리는 '-'. 줄마다 사람 수가 다르면 앞줄부터 한 줄에 쉼표로 이어 적으세요.",
    text: ['김민준', '이서연', '박도윤', '최서윤', '정예준', '강지우', '조하준', '윤하은', '장시우', '임지유', '한지호', '오수아', '서건우', '신다은', '권우진', '황예은', '안선우', '송채원', '류현우', '전소율', '홍준서', '고은서', '문지훈', '양나은'].join('\n'),
    run: (text) => { const { rows, middle } = readSeats(text, Number($('cols').value)); return seats(shuffle ? draw(rows) : rows, { front: $('front').value.trim(), pair: $('pair').checked, middle }); },
  },
};
const MOST = 400; // 이보다 많은 칸은 그리다 멈춘 듯 보임

/* ---------- 지금 그리는 그림 ---------- */
let board = null;
let now = null; // { id, name, plan, text, options } 지금 그림이 무엇에서 나왔는지
let ready = false; // 그림을 다 올린 뒤부터 저장
let writing = 'flow';
let shuffle = true; // 자리를 섞어 뽑을지, 적은 순서대로 앉힐지
let lastText = {}; // 그림 종류마다 마지막에 적은 글

async function openDesk() {
  $('start').hidden = true;
  $('desk').hidden = false;
  document.documentElement.classList.add('dw-lock');
  if (!board) board = await busy('그림판을 여는 중', () => makeBoard($('board'), { onChange: changed }));
  if (!board) goHome();
  return board;
}
/** 새 그림이나 지난 그림을 엶 */
async function open(info, scene) {
  ready = false;
  if (!await openDesk()) return;
  now = info;
  $('again').hidden = !info.plan;
  $('again').textContent = PLANS[info.plan]?.again ?? '글 고치기';
  board.swaps = info.plan === 'seats';
  await board.show(await scene(), { neat: info.neat });
  ready = true;
  keep();
}
const fresh = (name, more = {}) => ({ id: `b${Date.now()}`, name, ...more });
async function goHome() {
  ready = false;
  await saveNow();
  const wiped = now && board && !board.scene().elements.length && await store.get(now.id);
  now = null;
  $('desk').hidden = true;
  $('start').hidden = false;
  document.documentElement.classList.remove('dw-lock');
  await listMine();
  if (wiped) toast("모두 지운 그림이라, 지우기 전 모습을 '내 그림'에 남겨 뒀어요", false, 7000);
}

/* ---------- 간직하기 ---------- */
let timer;
function keep() { clearTimeout(timer); timer = setTimeout(saveNow, 700); }
async function saveNow() {
  clearTimeout(timer);
  if (!now || !board) return;
  const { elements, files } = board.scene();
  const used = new Set(elements.map((e) => e.fileId).filter(Boolean));
  const list = (await store.get('list')) ?? [];
  const rest = list.filter((b) => b.id !== now.id);
  if (!elements.length) return; // 모두 지운 채로 나가도 지우기 전 그림이 남음
  await store.put({ list: [{ id: now.id, name: now.name, at: Date.now() }, ...rest], [now.id]: { info: now, elements, files: Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id))) } });
}
async function listMine() {
  const list = (await store.get('list')) ?? [];
  $('mine').hidden = !list.length;
  $('mineList').replaceChildren(...list.map((b) => {
    const go = button('', () => openMine(b));
    go.append(make('b', { textContent: b.name }), make('span', { textContent: `${dayOf(b.at)}에 고침` }));
    const drop = button('지우기', () => askOptions({ name: `'${b.name}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await store.put({ list: ((await store.get('list')) ?? []).filter((x) => x.id !== b.id), [b.id]: null }); await listMine(); toast('지웠어요'); }));
    drop.setAttribute('aria-label', `${b.name} 지우기`);
    return make('li', {}, go, drop);
  }));
}
async function openMine({ id }) {
  const kept = await store.get(id);
  if (!kept) { toast('이 그림을 찾지 못했어요'); await listMine(); return; }
  await open(kept.info, () => kept);
}

/* ---------- 글로 그리기 ---------- */
function openWrite(kind, text) {
  writing = kind;
  const plan = PLANS[kind];
  $('writeTitle').textContent = `${plan.name} 그리기`;
  $('writeHint').textContent = plan.hint;
  $('writeLabel').textContent = plan.label;
  $('text').value = text ?? lastText[kind] ?? plan.text;
  $('seatBox').hidden = kind !== 'seats';
  if (kind === 'seats' && now?.options) for (const [id, value] of Object.entries(now.options)) if (!$(id)) continue; else if (typeof value === 'boolean') $(id).checked = value; else $(id).value = value;
  nameMake();
  $('write').showModal();
  $('text').scrollTop = 0;
  if (matchMedia('(pointer:fine)').matches) { $('text').focus({ preventScroll: true }); if (text === undefined) $('text').select(); else $('text').setSelectionRange(0, 0); }
}
/** 자리표는 단추가 둘. 줄마다 이어 적은 명단은 자리가 정해진 것이라 '적은 순서대로'가 빨간 단추 */
function nameMake() {
  const seats = writing === 'seats';
  const byLine = seats && readSeats($('text').value, 6).middle; // 줄마다 이어 적었으면 한 줄에 몇 자리인지는 글에 있음
  const fixed = byLine || (seats && now?.options?.mix === false);
  $('cols').parentElement.hidden = byLine;
  $('write').classList.toggle('is-seats', seats);
  $('inOrder').hidden = !seats;
  $('make').textContent = seats ? '섞어서 뽑기' : '그리기';
  $('inOrder').classList.toggle('pt-main', fixed);
  $('make').classList.toggle('pt-main', !fixed);
}
async function makePlan(mix) {
  shuffle = mix;
  const text = $('text').value;
  const plan = PLANS[writing].run(text);
  if (!plan.boxes.length) { toast('적은 글이 없어요'); return; }
  if (plan.boxes.length > MOST) { toast(`한 번에 ${MOST}칸까지만 그릴 수 있어요. 나눠서 그려 주세요`); return; }
  const first = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  const info = { name: writing === 'seats' ? PLANS.seats.name : `${PLANS[writing].name}: ${first.slice(0, 20)}`, plan: writing, text, ...(writing === 'seats' ? { options: { cols: $('cols').value, front: $('front').value, pair: $('pair').checked, mix: shuffle } } : {}) };
  lastText[writing] = text;
  store.put({ lastText });
  $('write').close();
  if (now?.plan === writing) { // 글을 고쳐 다시: 되돌리기로 앞 그림이 돌아옴
    Object.assign(now, info);
    await board.show({ elements: await board.build(plan, now.neat) }, { fresh: false, neat: now.neat });
    toast('다시 그렸어요. 앞 그림이 나았으면 되돌리기를 누르세요', false, 5000);
    keep();
    warnLoose(plan);
    return;
  }
  info.neat = Boolean(PLANS[writing].neat);
  await open(fresh(info.name, info), async () => ({ elements: await board.build(plan, info.neat) }));
  warnLoose(plan);
}
/** 갈림길 옆 칸이 어디로도 안 이어지면 알려 줌 (12/30 방문자: 끊긴 줄 모르고 직원에게 보낼 뻔함) */
function warnLoose({ loose = [] }) {
  if (loose.length) toast(`'${loose[0]}'에서 길이 끝나요. 더 이어지면 글 고치기에서 그 뒤에 '> 단계 이름'을 붙이세요`, false, 9000);
}

/* ---------- 도구와 꾸미기 ---------- */
const TOOLS = [['selection', '고르기', '↖'], ['hand', '옮겨 보기', '✋'], ['rectangle', '네모', '▭'], ['ellipse', '동그라미', '◯'], ['diamond', '마름모', '◇'], ['arrow', '화살표', '→'], ['line', '선', '─'], ['freedraw', '펜', '✎'], ['text', '글씨', '가'], ['eraser', '지우개', '⌫']];
const TIPS = { selection: '눌러서 고르고 끌어서 옮겨요. 두 번 누르면 글씨를 고쳐요.', hand: '빈 곳을 끌면 종이가 움직여요.', text: '글씨를 넣을 곳을 누르세요.', freedraw: '끌어서 그리세요.', eraser: '지울 것 위를 문지르세요.', arrow: '한 칸에서 다른 칸으로 끌면 이어져요.' };
const drawTools = () => {
  $('tools').replaceChildren(...TOOLS.map(([type, name, sign]) => { const b = button('', () => { shown = null; board.pick(type); }); b.dataset.tool = type; b.append(make('i', { textContent: sign }), name); b.lastChild.previousSibling.setAttribute('aria-hidden', 'true'); return b; }),
    (() => { const b = button('', pickPiece); b.append(make('i', { textContent: '＋' }), '그림 넣기'); return b; })());
};
const COLORS = [['검정', '#1e1e1e'], ['빨강', '#e03131'], ['파랑', '#1971c2'], ['초록', '#2f9e44'], ['주황', '#e8590c'], ['보라', '#9c36b5'], ['회색', '#868e96'], ['하양', '#ffffff']];
const FILLS = [['없음', 'transparent'], ['하양', '#ffffff'], ['분홍', '#ffc9c9'], ['하늘', '#a5d8ff'], ['연두', '#b2f2bb'], ['노랑', '#ffec99'], ['보라', '#eebefa'], ['회색', '#dee2e6']];
const STYLES = {
  fill: { name: '칸 색', list: FILLS, dot: true, run: (v) => board.fill(v) },
  line: { name: '선·글씨 색', list: COLORS, dot: true, run: (v) => board.line(v) },
  thick: { name: '선 굵기', list: [['가늘게', 1], ['보통', 2], ['굵게', 4], ['아주 굵게', 8]], run: (v) => board.thick(v) },
  size: { name: '글씨 크기', list: [['작게', 16], ['보통', 20], ['크게', 28], ['아주 크게', 48], ['더 크게', 'up'], ['더 작게', 'down']], run: (v) => (v === 'up' ? board.grow(1.3) : v === 'down' ? board.grow(1 / 1.2) : board.size(v)) },
};
let shown = null; // 펼친 꾸미기
let state = { picked: [], tool: 'selection' };
function changed(next) {
  state = next;
  for (const b of $('tools').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === next.tool);
  $('desk').classList.toggle('is-busy', next.writing || next.picked.length > 0 || next.tool !== 'selection');
  $('tip').textContent = next.writing ? '글씨를 다 적었으면 빈 곳을 누르세요.' : next.picked.length ? (board?.swaps ? '다른 칸 위로 끌어다 놓으면 둘이 자리를 바꿔요.' : '') : next.tool === 'selection' && now?.plan === 'seats' ? '두 사람 자리를 바꾸려면 한 칸을 끌어 다른 칸 위에 놓으세요.' : next.tool === 'selection' && now?.plan ? `칸을 더하거나 빼려면 '${$('again').textContent}', 색을 바꾸거나 옮기려면 칸을 누르세요.` : TIPS[next.tool] ?? '끌어서 그리세요.';
  drawStyle();
  if (ready) keep();
}
function drawStyle() {
  const has = state.picked.length > 0;
  const drawing = ['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'freedraw', 'text'].includes(state.tool);
  if (!has && !drawing) { // 고른 것이 없으면 그림 전체에 하는 일
    shown = null;
    if (state.tool !== 'selection') { $('style').replaceChildren(make('div', { className: 'dw-menu' })); return; }
    const flip = { seats: [board.flipped() ? '처음 방향으로 돌리기' : '반대쪽에서 보기 (같은 자리)', true], map: ['좌우 뒤집기', false] }[now?.plan ?? now?.kind];
    $('style').replaceChildren(make('div', { className: 'dw-menu' }, ...(flip ? [button(flip[0], () => board.flip(flip[1]))] : []), button(now?.neat ? '손그림처럼 바꾸기' : '반듯하게 바꾸기', () => { now.neat = !now.neat; board.neat(now.neat); keep(); drawStyle(); })));
    return;
  }
  const kinds = new Set(has ? state.picked.map((e) => e.type) : [state.tool]);
  const texty = kinds.has('text') || state.picked.some((e) => e.boundElements?.some((b) => b.type === 'text'));
  const shape = ['rectangle', 'ellipse', 'diamond'].some((t) => kinds.has(t));
  const plain = kinds.size === 1 && (kinds.has('text') || kinds.has('image'));
  const keys = [...(shape ? ['fill'] : []), ...(kinds.size === 1 && kinds.has('image') ? [] : ['line']), ...(plain ? [] : ['thick']), ...(texty ? ['size'] : [])];
  if (!keys.includes(shown)) shown = null;
  const menu = keys.map((key) => { const b = button(STYLES[key].name, () => { shown = shown === key ? null : key; drawStyle(); }); b.setAttribute('aria-expanded', shown === key); return b; });
  const acts = has ? [...(state.picked.length === 1 && (shape || texty) ? [['글자 바꾸기', board.write]] : []), ['똑같이 하나 더', board.copy], ['맨 앞으로', board.front], ['맨 뒤로', board.back], ['지우기', board.remove]].map(([name, run]) => button(name, () => run())) : [];
  const options = shown ? make('div', { className: 'dw-options' }, ...STYLES[shown].list.map(([name, value]) => {
    const b = button('', () => STYLES[shown].run(value));
    if (STYLES[shown].dot) { const dot = make('i', { className: value === 'transparent' ? 'is-none' : '' }); dot.style.background = value; b.append(dot); }
    b.append(name);
    b.setAttribute('aria-pressed', state.style?.[shown] === value || Math.abs(state.style?.[shown] - value) < 0.01);
    return b;
  })) : '';
  $('style').replaceChildren(options, make('div', { className: 'dw-menu' }, ...menu, ...acts));
}
function pickPiece() {
  askOptions({ name: '무엇을 넣을까요?', button: '넣기', fields: [{ type: 'radio', name: 'what', label: '', options: [['photo', '내 사진'], ...Object.keys(PIECES).map((k) => [k, k])], start: 'photo' }] }, async ({ what }) => {
    if (what === 'photo') { $('photo').click(); return; }
    await board.add(PIECES[what]);
    toast('가운데에 넣었어요. 끌어서 옮기고, 두 번 누르면 글씨를 고쳐요');
  });
}

const LONGEST = 1600; // 사진의 긴 쪽
async function addPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(/hei[cf]/i.test(file.type + file.name) ? '아이폰 전용 형식(HEIC) 사진이라 이 브라우저에서 못 열어요. 화면을 캡처해서 넣어 주세요' : '사진 파일(JPG, PNG)이 아니거나 깨졌어요'); });
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const canvas = make('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  await board.addPhoto(canvas);
}

/* ---------- 저장 ---------- */
const KINDS = { png: ['png', '사진처럼 어디에나 붙일 수 있어요'], clear: ['png', '흰 바탕이 없어서 다른 그림 위에 얹을 수 있어요'], svg: ['svg', '아무리 키워도 깨지지 않아요. 현수막·전단을 맡길 때 보내세요'], json: ['excalidraw', '다른 기기에서 이 파일을 열면 이어서 그릴 수 있어요'] };
function save() {
  if (!board.scene().elements.length) { toast('아직 그린 것이 없어요'); return; }
  askOptions({ name: '어떻게 저장할까요?', button: '저장하기', fields: [{ type: 'radio', name: 'kind', label: '', options: [['png', '그림으로 저장 (카톡·문서에 붙이기)'], ['print', '종이에 인쇄하기 (A4)'], ['clear', '흰 바탕 없는 그림 (사진 위에 얹기)'], ['svg', '현수막·전단 맡길 파일 (SVG)'], ['json', '나중에 이어 그릴 파일']], start: 'png' }] }, async ({ kind }) => {
    const blob = await busy('그림으로 만드는 중', () => board.file(['clear', 'print'].includes(kind) ? 'png' : kind, { clear: kind === 'clear' }));
    if (!blob) return;
    if (kind === 'print') { await print(blob); return; }
    const [end, note] = KINDS[kind];
    const name = `${now.name}${now.plan === 'seats' && board.flipped() ? ' (반대쪽에서 본 것)' : ''}`.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    showResult([{ name: `${name}.${end}`, blob, note }], { save: true });
  });
}

/** A4 한 장에 꽉 차게. 넓은 그림이면 종이를 눕힘 */
async function print(blob) {
  const img = make('img', { src: URL.createObjectURL(blob), alt: '' });
  await img.decode();
  const paper = make('div', { className: 'dw-paper' }, make('style', { textContent: `@page{size:A4 ${img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait'};margin:12mm}` }), img);
  document.body.append(paper);
  document.documentElement.classList.add('dw-print');
  window.print();
  const done = () => { document.documentElement.classList.remove('dw-print'); paper.remove(); URL.revokeObjectURL(img.src); };
  if (matchMedia('(pointer:coarse)').matches) setTimeout(done, 60000); else done(); // 휴대폰은 인쇄 창이 뜨기 전에 여기로 옴
}

/* ---------- 잇기 ---------- */
setupUi({});
$('ask').addEventListener('change', (e) => { if (e.target.name === 'kind') $('askGo').textContent = e.target.value === 'print' ? '인쇄하기' : '저장하기'; });
store.get('lastText').then((kept) => { lastText = kept ?? {}; });
$('cols').replaceChildren(...Array.from({ length: 12 }, (_, i) => make('option', { value: i + 1, textContent: `${i + 1}자리` })));
$('cols').value = '6';
drawTools();
$('goMind').addEventListener('click', () => { location.href = new URL('../mind-map/', location.href); }); // 마인드맵은 따로 있는 도구로. 전에 여기서 그린 것은 '내 그림'에서 계속 고침
for (const b of root.querySelectorAll('[data-plan]')) b.addEventListener('click', () => { now = null; openWrite(b.dataset.plan); });
$('map').addEventListener('click', () => open(fresh('약도', { kind: 'map' }), async () => ({ elements: await board.build(MAP) })));
$('blank').addEventListener('click', () => open(fresh('내 그림'), async () => ({ elements: [] })));
$('make').addEventListener('click', () => makePlan(true));
$('inOrder').addEventListener('click', () => makePlan(false));
$('text').addEventListener('input', nameMake);
$('writeClose').addEventListener('click', () => $('write').close());
$('again').addEventListener('click', () => openWrite(now.plan, now.text));
$('home').addEventListener('click', goHome);
$('undo').addEventListener('click', async () => { if (!await board.undo()) toast('되돌릴 것이 없어요'); });
$('redo').addEventListener('click', async () => { if (!await board.redo()) toast('다시 할 것이 없어요'); });
$('empty').addEventListener('click', () => { $('text').value = ''; nameMake(); $('text').focus(); });
$('fit').addEventListener('click', () => board.fit());
$('smaller').addEventListener('click', () => board.zoom(1 / 1.25));
$('bigger').addEventListener('click', () => board.zoom(1.25));
$('save').addEventListener('click', save);
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file || !await openDesk()) return;
  try { const scene = await board.load(file); await open(fresh(file.name.normalize('NFC').replace(/\.[^.]+$/, '')), () => scene); } catch (err) { console.warn(err); await goHome(); toast("이 파일은 그림판 파일이 아니에요. '이어 그릴 파일'로 저장한 것을 골라 주세요", false, 8000); }
});
$('photo').addEventListener('change', async (e) => { const [file] = e.target.files; e.target.value = '';
  if (!file) return;
  const marking = $('desk').hidden; // 첫 화면의 '사진에 표시하기'
  if (marking) await open(fresh('표시한 사진', { neat: true }), async () => ({ elements: [] }));
  await busy('사진을 넣는 중', () => addPhoto(file));
  if (!marking) return;
  if (!board.scene().elements.length) { await goHome(); return; } // 못 여는 사진: 까닭은 이미 알려 줌
  board.fit();
  board.pick('arrow');
});
$('mark').addEventListener('click', () => $('photo').click());
// 그림판은 화면 어디서 누른 글쇠든 받으므로, 창이 떠 있거나 첫 화면이면 못 듣게 함. 감춰 둔 창을 여는 글쇠(S·G·?)도 막음
for (const type of ['keydown', 'keyup', 'paste', 'copy', 'cut']) {
  window.addEventListener(type, (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (type === 'keydown' && !$('desk').hidden && (e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); e.stopPropagation(); if (!document.querySelector('dialog[open]')) save(); return; }
    if ($('desk').hidden || document.querySelector('dialog[open]') || (!typing && !e.ctrlKey && !e.metaKey && /^(KeyS|KeyG|KeyI|Slash)$/.test(e.code ?? ''))) e.stopPropagation();
  }, true);
}
window.addEventListener('pagehide', saveNow);
listMine().then(() => root.classList.add('is-ready'));
