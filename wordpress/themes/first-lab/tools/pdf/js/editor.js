// 쪽 하나를 크게 띄워 글자·서명·형광펜·가리기 등을 얹는 창
import { drawMarks, fitText } from './marks.js';
import { change, now, sources } from './state.js';
import { toCells, toLines, toRuns, zoomOf } from './text.js';
import { newId, renderPage } from './view.js';

const $ = (id) => document.getElementById(id);
const COLORS = { ink: ['#111111', '#1746b8', '#c4281c'], highlight: ['#ffe14d', '#a6f0b2', '#ffc1dc'] };
const DRAG_TOOLS = new Set(['highlight', 'redact', 'box']);
const HINT = {
  move: '얹은 것을 누르면 옮기고, 모서리로 크기를 바꿔요.',
  text: '글자를 넣을 자리를 누르세요.',
  fix: '고칠 글자를 누르세요. 원래 글자를 덮고 그 위에 새로 써요. 글꼴은 조금 달라 보일 수 있어요.',
  sign: '서명을 그려 넣어요.',
  image: '도장이나 사진을 넣어요.',
  highlight: '칠할 곳을 끌어서 표시하세요.',
  redact: '가릴 곳을 끌어서 표시하세요. 저장하면 이 쪽이 그림으로 바뀌어 밑의 글자까지 없어져요.',
  check: '표시할 자리를 누르세요.',
  ink: '손가락이나 마우스로 바로 그리세요.',
  box: '네모를 그릴 곳을 끌어서 표시하세요.',
};

let at = 0; // 지금 쪽 (now.pages 의 자리)
let marks = [];
let past = [];
let dirty = new Map(); // 쪽 id → 바뀐 marks (닫을 때 한 번에 반영)
let tool = 'move';
let selected = null;
let zoom = 1;
let view; // 화면 크기에 맞춘 viewport
let px = 1; // PDF 길이 1이 화면에서 몇 픽셀인가
let texts = null; // '글자 고치기'용 글자 자리
let color = { ink: COLORS.ink[0], highlight: COLORS.highlight[0] };
let textSize = 14;
let toast;
let drawing = 0;

const page = () => now.pages[at];
const turn = () => ((view.rotation % 360) + 360) % 360;
const remember = () => { past.push(marks); if (past.length > 50) past.shift(); };
const setMarks = (next) => { marks = next; dirty.set(page().id, marks); paint(); };
const update = (mark, patch, keep = false) => {
  if (!keep) remember();
  const next = { ...mark, ...patch, rev: newId() };
  if (selected === mark.id) selected = next.id;
  setMarks(marks.map((m) => (m.id === mark.id ? next : m)));
  return next;
};
const current = () => marks.find((m) => m.id === selected);

/* ---------- 그리기 ---------- */
async function openPage(index) {
  at = index;
  marks = dirty.get(page().id) ?? page().marks;
  past = [];
  selected = null;
  texts = null;
  $('edNo').textContent = `${at + 1} / ${now.pages.length}`;
  $('edPrev').disabled = at === 0;
  $('edNext').disabled = at === now.pages.length - 1;
  await layout();
  if (tool === 'fix') await findTexts();
}

async function layout() {
  const turnNo = ++drawing;
  const room = $('edStage').clientWidth - 24;
  const pdfPage = await sources.get(page().src).view.getPage(page().index + 1);
  const rotation = (pdfPage.rotate + page().rotate) % 360;
  const base = pdfPage.getViewport({ scale: 1, rotation });
  const fit = Math.min(room, 860) / base.width;
  const next = pdfPage.getViewport({ scale: fit * zoom, rotation });
  const canvas = await renderPage(sources.get(page().src), page(), { width: Math.round(next.width * Math.min(devicePixelRatio || 1, 2)) });
  if (turnNo !== drawing) return;
  view = next;
  px = zoomOf(view);
  const paper = $('edPaper');
  paper.style.width = `${view.width}px`;
  paper.style.height = `${view.height}px`;
  canvas.className = 'pt-base';
  paper.querySelector('.pt-base').replaceWith(canvas);
  const over = $('edOver');
  const ratio = canvas.width / view.width;
  [over.width, over.height] = [canvas.width, canvas.height];
  over.ratio = ratio;
  paint();
}

function paint() {
  const over = $('edOver');
  const ctx = over.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage($('edPaper').querySelector('.pt-base'), 0, 0, over.width, over.height); // 형광펜이 글자와 겹쳐 보이게 쪽 그림 위에 바로 그림
  ctx.scale(over.ratio, over.ratio);
  if (tool === 'fix' && texts) {
    ctx.fillStyle = 'rgba(23,70,184,.12)';
    for (const t of texts) ctx.fillRect(t.x, t.y - t.size, t.w, t.size * 1.25);
  }
  drawMarks(ctx, view.transform, marks);
  drawFrame();
  drawPanel();
  $('edUndo').disabled = !past.length;
}

function drawFrame() {
  const m = current();
  const frame = $('edFrame');
  frame.hidden = !m;
  if (!m) return;
  const [x, y] = view.convertToViewportPoint(m.cx, m.cy);
  frame.style.width = `${m.w * px}px`;
  frame.style.height = `${m.h * px}px`;
  frame.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${turn() - m.angle}deg)`;
  frame.querySelector('i').hidden = m.type === 'text' && !!m.cover;
}

/* ---------- 고른 것의 설정 ---------- */
function drawPanel() {
  const m = current();
  const kind = m?.type ?? tool;
  $('edText').hidden = m?.type !== 'text';
  if (m?.type === 'text' && $('edText').value !== m.text) $('edText').value = m.text;
  const palette = kind === 'highlight' ? 'highlight' : 'ink';
  const colored = ['text', 'highlight', 'box', 'check', 'ink', 'sign'].includes(kind);
  $('edColors').hidden = !colored;
  if (colored) {
    const on = m?.color ?? color[palette];
    $('edColors').replaceChildren(...COLORS[palette].map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.setProperty('--c', c);
      b.setAttribute('aria-label', { '#111111': '검정', '#1746b8': '파랑', '#c4281c': '빨강', '#ffe14d': '노랑', '#a6f0b2': '연두', '#ffc1dc': '분홍' }[c]);
      b.setAttribute('aria-pressed', c === on);
      b.onclick = () => { color[palette] = c; const cur = current(); if (cur?.color) update(cur, { color: c }); else drawPanel(); };
      return b;
    }));
  }
  document.querySelectorAll('[data-size]').forEach((b) => { b.hidden = !m; });
  $('edBold').hidden = m?.type !== 'text';
  $('edBold').setAttribute('aria-pressed', !!m?.bold);
  $('edWhite').hidden = m?.type !== 'image' || !m.photo;
  $('edWhite').setAttribute('aria-pressed', !!m?.white);
  $('edAll').hidden = !m || now.pages.length < 2 || !!m.cover;
  $('edDelete').hidden = !m;
  $('edHint').textContent = m ? '' : tool === 'move' && !marks.length ? '위에서 넣을 것을 고르세요. 다 봤으면 "완료"를 누르세요.' : HINT[tool];
  $('edHint').hidden = !!m;
}

function resize(m, k) {
  if (m.type === 'text') {
    const size = Math.max(5, Math.min(200, m.size * k));
    if (!m.cover) textSize = size;
    return anchored(m, { size });
  }
  return { w: Math.max(4, m.w * k), h: Math.max(4, m.h * k), ...(m.line ? { line: m.line * (m.type === 'box' ? 1 : k) } : {}) };
}

/** 글자를 바꿔 상자 크기가 달라져도 왼쪽 위는 제자리 */
function anchored(m, patch) {
  const next = fitText({ ...m, ...patch });
  const a = m.angle * Math.PI / 180;
  const [dx, dy] = [(next.w - m.w) / 2, m.cover ? 0 : -(next.h - m.h) / 2];
  return { ...patch, w: next.w, h: next.h, cx: m.cx + dx * Math.cos(a) - dy * Math.sin(a), cy: m.cy + dx * Math.sin(a) + dy * Math.cos(a) };
}

/* ---------- 넣기 ---------- */
function add(mark, pick = true) {
  remember();
  const m = { id: newId(), angle: turn(), ...mark };
  if (pick) selected = m.id;
  setMarks([...marks, m]);
  return m;
}

function addText(x, y) {
  const [cx, cy] = view.convertToPdfPoint(x, y);
  const m = fitText({ type: 'text', text: '', size: textSize, color: color.ink });
  m.cx = cx;
  m.cy = cy;
  add(m);
  setTool('move', true);
  $('edText').hidden = false;
  $('edText').focus();
}

/** 서명 자리: 방금 쓴 이름 오른쪽(자리가 없으면 아래). 쓴 글자가 없으면 지금 보이는 곳 한가운데 */
function signSpot(w, h) {
  const near = marks.findLast((m) => m.type === 'text' && !m.cover);
  if (!near) return null;
  const [x, y] = view.convertToViewportPoint(near.cx, near.cy);
  const [halfW, halfH] = [w * px / 2, h * px / 2];
  const right = x + near.w * px / 2 + halfW + 8;
  return right + halfW < view.width ? [right, y] : [Math.max(halfW, Math.min(x, view.width - halfW)), Math.min(view.height - halfH, y + near.h * px / 2 + halfH + 4)];
}

function addImage(image, extra = {}) {
  const span = Math.min(view.width, view.height) / px;
  const w = span * (extra.photo ? 0.35 : 0.28);
  const stage = $('edStage').getBoundingClientRect();
  const paper = $('edPaper').getBoundingClientRect();
  const y = Math.min(view.height * 0.9, Math.max(40, (stage.top + stage.bottom) / 2 - paper.top)); // 지금 보이는 곳 한가운데
  const h = w * image.height / image.width;
  const [cx, cy] = view.convertToPdfPoint(...((!extra.photo && signSpot(w, h)) || [view.width / 2, y]));
  add({ type: 'image', image, w, h, cx, cy, ...extra });
  setTool('move', true);
  toast('끌어서 자리를 맞추세요');
}

/** 다른 쪽에도 눈에 보이는 같은 자리에 바르게 (돌아간 쪽, 크기가 다른 쪽도) */
async function stampEverywhere(m) {
  const [x, y] = view.convertToViewportPoint(m.cx, m.cy);
  const [fx, fy] = [x / view.width, y / view.height];
  const lean = m.angle - turn();
  for (const p of now.pages) {
    if (p.id === page().id) continue;
    const pdfPage = await sources.get(p.src).view.getPage(p.index + 1);
    const v = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + p.rotate) % 360 });
    const [cx, cy] = v.convertToPdfPoint(fx * v.width, fy * v.height);
    dirty.set(p.id, [...(dirty.get(p.id) ?? p.marks), { ...m, id: newId(), cx, cy, angle: v.rotation + lean }]);
  }
}

/* ---------- 글자 고치기 ---------- */
async function findTexts() {
  const pdfPage = await sources.get(page().src).view.getPage(page().index + 1);
  const { items } = await pdfPage.getTextContent();
  texts = toLines(toRuns(items, view)).flatMap(toCells);
  if (!texts.length) toast('이 쪽에는 고칠 글자가 없어요 (사진이나 스캔이에요)');
  paint();
}

/** 글자 자리의 바탕색(가장 많은 색)과 글자색(바탕과 가장 다른 색) */
function colorsAt(t) {
  const canvas = $('edPaper').querySelector('.pt-base');
  const r = canvas.width / view.width;
  const [x, y, w, h] = [t.x * r, (t.y - t.size) * r, Math.max(2, t.w * r), t.size * 1.2 * r].map(Math.round);
  const { data } = canvas.getContext('2d').getImageData(Math.max(0, x), Math.max(0, y), w, Math.max(2, h));
  const count = new Map();
  for (let i = 0; i < data.length; i += 4) { const k = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]; const c = count.get(k) ?? { n: 0, rgb: [data[i], data[i + 1], data[i + 2]] }; c.n++; count.set(k, c); }
  const all = [...count.values()];
  const back = all.reduce((a, b) => (b.n > a.n ? b : a)).rgb;
  const far = (c) => c.rgb.reduce((s, v, i) => s + Math.abs(v - back[i]), 0);
  const ink = all.reduce((a, b) => (far(b) > far(a) ? b : a)).rgb;
  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return { cover: hex(back), color: hex(ink) };
}

function fixText(x, y) {
  const t = texts?.find((c) => x >= c.x - 3 && x <= c.x + c.w + 3 && y >= c.y - c.size * 1.1 && y <= c.y + c.size * 0.4);
  if (!t) return;
  const size = t.size / px;
  const m = fitText({ type: 'text', text: t.text, size, coverW: t.w / px + size * 0.15, ...colorsAt(t) });
  [m.cx, m.cy] = view.convertToPdfPoint(t.x + (m.w * px) / 2 - size * 0.05 * px, t.y - t.size * 0.36);
  add(m);
  setTool('move', true);
  $('edText').hidden = false;
  $('edText').focus();
}

/* ---------- 손가락·마우스 ---------- */
const spot = (e) => { const r = $('edPaper').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

/** 화면 자리 → 얹은 것 기준 자리 (가운데가 0, 아래로 갈수록 큼, pt) */
function local(m, x, y) {
  const [px, py] = view.convertToPdfPoint(x, y);
  const a = m.angle * Math.PI / 180;
  const [dx, dy] = [px - m.cx, py - m.cy];
  return [dx * Math.cos(a) + dy * Math.sin(a), dx * Math.sin(a) - dy * Math.cos(a)];
}

const hit = (x, y) => marks.findLast((m) => {
  const [lx, ly] = local(m, x, y);
  const slack = 10 / px;
  return Math.abs(lx) <= m.w / 2 + slack && Math.abs(ly) <= m.h / 2 + slack;
});

let act = null;

function down(e) {
  if (e.button) return;
  const [x, y] = spot(e);
  if (e.target.closest('#edFrame i')) act = { kind: 'size', mark: current(), before: marks };
  else if (tool === 'move') {
    const m = hit(x, y);
    selected = m?.id ?? null;
    if (m) act = { kind: 'move', mark: m, x, y, before: marks };
    paint();
    if (!m) return;
  } else if (tool === 'text') { act = { kind: 'tap', run: addText, x, y }; } else if (tool === 'fix') { act = { kind: 'tap', run: fixText, x, y }; } else if (tool === 'check') {
    const side = 16;
    const [cx, cy] = view.convertToPdfPoint(x, y);
    add({ type: 'check', cx, cy, w: side, h: side, color: color.ink }, false);
    return;
  } else if (tool === 'ink') act = { kind: 'ink', points: [[x, y]] };
  else if (DRAG_TOOLS.has(tool)) act = { kind: 'drag', x, y };
  else return;
  if (act.kind !== 'tap') { e.preventDefault(); $('edPaper').setPointerCapture(e.pointerId); }
}

function boxMark(type, x0, y0, x1, y1) {
  const [cx, cy] = view.convertToPdfPoint((x0 + x1) / 2, (y0 + y1) / 2);
  return { type, cx, cy, w: Math.abs(x1 - x0) / px, h: Math.abs(y1 - y0) / px, angle: turn(), color: type === 'highlight' ? color.highlight : type === 'redact' ? undefined : color.ink, ...(type === 'box' ? { line: 1.5 } : {}) };
}

function inkMark(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 0.5, Math.max(...ys) + 0.5];
  return { ...boxMark('ink', x0, y0, x1, y1), line: 1.8, points: points.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]) };
}

function moving(e) {
  if (!act || act.kind === 'tap') return;
  const [x, y] = spot(e);
  if (act.kind === 'move') {
    const [a, b] = [view.convertToPdfPoint(act.x, act.y), view.convertToPdfPoint(x, y)];
    if (!act.moved && Math.hypot(x - act.x, y - act.y) < 3) return;
    act.moved = true;
    marks = act.before.map((m) => (m.id === act.mark.id ? { ...m, cx: act.mark.cx + b[0] - a[0], cy: act.mark.cy + b[1] - a[1], rev: newId() } : m));
    paint();
  } else if (act.kind === 'size') {
    act.moved = true;
    const [lx, ly] = local(act.mark, x, y).map(Math.abs);
    const m = act.mark;
    const free = ['highlight', 'redact', 'box'].includes(m.type);
    const k = Math.max(lx / (m.w / 2), ly / (m.h / 2));
    const patch = free ? { w: Math.max(4, lx * 2), h: Math.max(4, ly * 2) } : m.type === 'text' ? (({ size, w, h }) => ({ size, w, h }))(fitText({ ...m, size: Math.max(5, m.size * k) })) : { w: m.w * k, h: m.h * k };
    marks = act.before.map((o) => (o.id === m.id ? { ...o, ...patch, rev: newId() } : o));
    paint();
  } else if (act.kind === 'ink') {
    act.points.push([x, y]);
    ghost([inkMark(act.points)]);
  } else ghost([boxMark(tool, act.x, act.y, x, y)]);
}

function ghost(extra) {
  const real = marks;
  marks = [...marks, ...extra.map((m) => ({ id: 'ghost', ...m }))];
  paint();
  marks = real;
}

function up(e) {
  if (!act) return;
  const done = act;
  act = null;
  const [x, y] = spot(e);
  if (done.kind === 'tap') { if (Math.hypot(x - done.x, y - done.y) < 10) done.run(x, y); return; }
  if (done.kind === 'ink') { if (done.points.length > 1) add(inkMark(done.points), false); return; }
  if (done.kind === 'drag') {
    if (Math.abs(x - done.x) > 5 && Math.abs(y - done.y) > 5) add(boxMark(tool, done.x, done.y, x, y), false); else paint();
    return;
  }
  if (done.moved) { past.push(done.before); dirty.set(page().id, marks); paint(); }
}

/* ---------- 도구 고르기 ---------- */
function setTool(next, keep = false) {
  tool = next;
  if (!keep) selected = null;
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool));
  $('edPaper').dataset.tool = tool; // 그리는 도구일 때만 화면 밀기를 막음 (tool.css)
  if (view) paint();
}

async function pickTool(next) {
  if (next === 'sign') { openPad(); return; }
  if (next === 'image') { $('edFile').click(); return; }
  setTool(next);
  if (next === 'fix') await findTexts();
}

/* ---------- 서명 판 ---------- */
const SIGN_KEY = 'firstlab-pdf-sign';
let strokes = [];

function openPad() {
  strokes = [];
  $('signKeep').checked = false;
  const saved = localStorage.getItem(SIGN_KEY);
  $('signOld').hidden = !saved;
  $('signForget').hidden = !saved;
  $('edSign').showModal();
  const pad = $('signPad');
  [pad.width, pad.height] = [pad.clientWidth * 2, pad.clientHeight * 2];
  drawPad();
}

function drawPad() {
  const pad = $('signPad');
  const ctx = pad.getContext('2d');
  ctx.clearRect(0, 0, pad.width, pad.height);
  ctx.strokeStyle = color.ink;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = pad.width / 130;
  for (const s of strokes) {
    ctx.beginPath();
    ctx.moveTo(...s[0]);
    if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
    for (let i = 1; i < s.length; i++) ctx.quadraticCurveTo(...s[i - 1], (s[i - 1][0] + s[i][0]) / 2, (s[i - 1][1] + s[i][1]) / 2); // 각지지 않게
    ctx.stroke();
  }
  $('signDone').disabled = !strokes.length;
  $('signPad').parentElement.classList.toggle('is-empty', !strokes.length);
}

function trimmed(canvas) {
  const pts = strokes.flat();
  const pad = canvas.width / 60;
  const [x0, y0] = [Math.max(0, Math.min(...pts.map((p) => p[0])) - pad), Math.max(0, Math.min(...pts.map((p) => p[1])) - pad)];
  const [x1, y1] = [Math.min(canvas.width, Math.max(...pts.map((p) => p[0])) + pad), Math.min(canvas.height, Math.max(...pts.map((p) => p[1])) + pad)];
  const out = document.createElement('canvas');
  [out.width, out.height] = [Math.ceil(x1 - x0), Math.ceil(y1 - y0)];
  out.getContext('2d').drawImage(canvas, -x0, -y0);
  return out;
}

const loadImage = (src) => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => no(new Error('사진을 열 수 없어요'));
  img.src = src;
});

/* ---------- 도장·사진 ---------- */
/** 흰 종이에 찍은 도장 사진에서 흰 바탕만 투명하게 */
function clearWhite(source) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [source.width, source.height];
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const low = Math.min(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (low > 130) img.data[i + 3] = Math.max(0, Math.min(img.data[i + 3], (190 - low) * 4.25));
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

async function addPhoto(file) {
  try {
    const url = URL.createObjectURL(file);
    const img = await loadImage(url).finally(() => URL.revokeObjectURL(url));
    const fit = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.round(img.width * fit), Math.round(img.height * fit)];
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    addImage(canvas, { photo: canvas });
  } catch (e) { toast(e.message); }
}

/* ---------- 열고 닫기 ---------- */
export async function openEditor(target, startTool = 'move') {
  dirty = new Map();
  zoom = 1;
  setTool('move');
  $('editor').showModal();
  await openPage(Math.max(0, now.pages.findIndex((p) => p.id === target.id)));
  if (startTool !== 'move') await pickTool(startTool);
}

function close() {
  $('editor').close();
  const kept = (list) => list.filter((m) => m.type !== 'text' || m.text.trim() || m.cover); // 넣다 만 빈 글자는 버림
  if (dirty.size) change({ pages: now.pages.map((p) => (dirty.has(p.id) ? { ...p, marks: kept(dirty.get(p.id)) } : p)) });
}

export function setupEditor(say) {
  toast = say;
  const paper = $('edPaper');
  paper.addEventListener('pointerdown', down);
  paper.addEventListener('pointermove', moving);
  paper.addEventListener('pointerup', up);
  paper.addEventListener('pointercancel', () => { if (act?.before) marks = act.before; act = null; paint(); });
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => pickTool(b.dataset.tool)));
  $('edText').addEventListener('input', () => {
    const m = current();
    if (m) update(m, { text: $('edText').value, ...anchored(m, { text: $('edText').value }) }, m.typing === true).typing = true;
  });
  document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => { const m = current(); if (m) update(m, resize(m, +b.dataset.size)); }));
  $('edBold').addEventListener('click', () => { const m = current(); update(m, anchored(m, { bold: !m.bold })); });
  $('edWhite').addEventListener('click', () => { const m = current(); update(m, { white: !m.white, image: m.white ? m.photo : clearWhite(m.photo) }); });
  $('edDelete').addEventListener('click', () => { remember(); const id = selected; selected = null; setMarks(marks.filter((m) => m.id !== id)); });
  $('edAll').addEventListener('click', async () => {
    await stampEverywhere(current());
    toast(`${now.pages.length}쪽 모두 같은 자리에 넣었어요`);
  });
  $('edUndo').addEventListener('click', () => { marks = past.pop(); selected = null; dirty.set(page().id, marks); paint(); });
  $('edPrev').addEventListener('click', () => openPage(at - 1));
  $('edNext').addEventListener('click', () => openPage(at + 1));
  $('edClose').addEventListener('click', close);
  $('editor').addEventListener('cancel', (e) => { if (e.target !== $('editor')) return; e.preventDefault(); close(); }); // 사진 고르기를 취소한 신호도 여기까지 올라옴
  document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', async () => {
    zoom = Math.max(1, Math.min(4, zoom * +b.dataset.zoom));
    await layout();
    if (tool === 'fix') await findTexts();
  }));
  $('edFile').addEventListener('change', (e) => { const [f] = e.target.files; e.target.value = ''; if (f) addPhoto(f); });
  addEventListener('resize', () => { if ($('editor').open && !$('edText').matches(':focus')) layout(); }); // 자판이 올라올 때는 그대로

  const pad = $('signPad');
  const where = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  let on = false;
  pad.addEventListener('pointerdown', (e) => { on = true; pad.setPointerCapture(e.pointerId); strokes.push([where(e)]); drawPad(); });
  pad.addEventListener('pointermove', (e) => { if (on) { strokes.at(-1).push(where(e)); drawPad(); } });
  for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { on = false; });
  $('signClear').addEventListener('click', () => { strokes = []; drawPad(); });
  $('signCancel').addEventListener('click', () => $('edSign').close());
  $('signDone').addEventListener('click', () => {
    const image = trimmed(pad);
    if ($('signKeep').checked) { try { localStorage.setItem(SIGN_KEY, image.toDataURL('image/png')); } catch { toast('저장 공간이 없어 서명을 기억하지 못했어요'); } }
    $('edSign').close();
    addImage(image);
  });
  $('signOld').addEventListener('click', async () => { $('edSign').close(); addImage(await loadImage(localStorage.getItem(SIGN_KEY))); });
  $('signForget').addEventListener('click', () => { localStorage.removeItem(SIGN_KEY); $('signOld').hidden = $('signForget').hidden = true; });
}
