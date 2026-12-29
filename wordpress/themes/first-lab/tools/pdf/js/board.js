// 쪽 그림판: 작은 그림을 보일 때만 그리고, 끌어서 순서를 바꾼다
import { moveBefore } from './ranges.js';
import { change, now, picked, sources } from './state.js';
import { renderPage } from './view.js';

const cards = new Map(); // 쪽 id → 카드
let board;
let hooks;

/* ---------- 작은 그림 ---------- */
const queue = [];
let running = 0;
const lookOf = (p) => `${p.src}/${p.index}/${p.rotate}/${p.marks.map((m) => m.rev ?? m.id).join()}`;

const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) {
    e.target.shown = e.isIntersecting;
    if (e.isIntersecting) ask(e.target);
  }
}, { rootMargin: '400px' });

function ask(card) {
  if (card.look === lookOf(card.page) || queue.includes(card)) return;
  queue.push(card);
  pump();
}

async function pump() {
  while (running < 3 && queue.length) {
    const card = queue.shift();
    if (!card.isConnected || !card.shown) continue;
    running++;
    draw(card).catch(() => { card.classList.add('is-bad'); }).finally(() => { running--; pump(); });
  }
}

async function draw(card) {
  const { page } = card;
  const look = lookOf(page);
  const width = Math.round(Math.min(card.clientWidth || 160, 220) * Math.min(devicePixelRatio || 1, 2));
  const canvas = await renderPage(sources.get(page.src), page, { width, marks: page.marks });
  if (card.page !== page && lookOf(card.page) !== look) { ask(card); return; }
  canvas.setAttribute('aria-hidden', 'true');
  card.querySelector('canvas').replaceWith(canvas);
  card.look = look;
}

/* ---------- 카드 ---------- */
const ICON = {
  turn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/></svg>',
  open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 11a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM15 15l5 5M11 9v4M9 11h4"/></svg>',
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
};

function makeCard(page) {
  const card = document.createElement('li');
  card.className = 'pt-card';
  card.dataset.id = page.id;
  card.innerHTML = `<button type="button" class="pt-pick"><canvas></canvas><span class="pt-no"></span></button><span class="pt-from"></span><div class="pt-card-tools"><button type="button" data-do="turn">${ICON.turn}돌리기</button><button type="button" data-do="open">${ICON.open}확대</button><button type="button" data-do="drop">${ICON.drop}빼기</button></div>`;
  watcher.observe(card);
  return card;
}

export function drawBoard() {
  const alive = new Set(now.pages.map((p) => p.id));
  for (const [id, card] of cards) if (!alive.has(id)) { watcher.unobserve(card); card.remove(); cards.delete(id); }
  const colors = new Map(now.files.map((f) => [f.id, f.color]));
  now.pages.forEach((page, i) => {
    let card = cards.get(page.id);
    if (!card) { card = makeCard(page); cards.set(page.id, card); }
    card.page = page;
    if (board.children[i] !== card) board.insertBefore(card, board.children[i] ?? null);
    card.style.setProperty('--file', now.files.length > 1 ? colors.get(page.file) : 'transparent');
    card.querySelector('.pt-no').textContent = i + 1;
    const from = card.querySelector('.pt-from'); // 여러 파일일 때: 어느 파일의 몇 쪽인지
    const file = now.files.length > 1 && page.src === page.file && now.files.find((f) => f.id === page.file);
    from.hidden = !file;
    if (file) from.replaceChildren(Object.assign(document.createElement('span'), { textContent: file.name.replace(/\.\w+$/, '') }), ` ${page.index + 1}쪽`);
    const on = picked.has(page.id);
    card.classList.toggle('is-picked', on);
    const pick = card.querySelector('.pt-pick');
    pick.setAttribute('aria-pressed', on);
    pick.setAttribute('aria-label', `${i + 1}쪽 고르기`);
    const names = { turn: '돌리기', open: '크게 보고 쓰기', drop: '빼기' };
    card.querySelectorAll('[data-do]').forEach((b) => { b.title = names[b.dataset.do]; b.setAttribute('aria-label', `${i + 1}쪽 ${names[b.dataset.do]}`); });
    if (card.shown) ask(card);
  });
}

/* ---------- 끌어서 옮기기 (마우스는 바로, 손가락은 길게 눌러서) ---------- */
let drag = null;

function startDrag(card, e) {
  const ids = picked.has(card.dataset.id) ? new Set(picked) : new Set([card.dataset.id]);
  drag = { ids, x: e.clientX, y: e.clientY, target: undefined, scroll: 0 };
  drag.ghost = document.createElement('div');
  drag.ghost.className = 'pt-ghost';
  const copy = document.createElement('canvas');
  const from = card.querySelector('canvas');
  [copy.width, copy.height] = [from.width, from.height];
  if (from.width) copy.getContext('2d').drawImage(from, 0, 0);
  drag.ghost.append(copy);
  if (ids.size > 1) drag.ghost.append(Object.assign(document.createElement('b'), { textContent: `${ids.size}쪽` }));
  board.closest('.pt').append(drag.ghost);
  for (const id of ids) cards.get(id)?.classList.add('is-moving');
  navigator.vibrate?.(15);
  moveDrag(e);
  drag.timer = setInterval(() => { if (drag.scroll) { scrollBy(0, drag.scroll); aim(); } }, 16);
}

function moveDrag(e) {
  [drag.x, drag.y] = [e.clientX, e.clientY];
  drag.ghost.style.transform = `translate(${e.clientX + 12}px,${e.clientY + 12}px)`;
  const edge = 80;
  drag.scroll = e.clientY < edge ? -12 : e.clientY > innerHeight - edge ? 12 : 0;
  aim();
}

/** 지금 손가락 자리가 어느 쪽 앞인지 */
function aim() {
  const list = [...board.children];
  list.forEach((c) => c.classList.remove('is-before', 'is-after'));
  const over = list.find((c) => { const r = c.getBoundingClientRect(); return drag.y <= r.bottom && drag.y >= r.top && drag.x <= r.right && drag.x >= r.left; });
  if (!over) { drag.target = undefined; return; }
  const r = over.getBoundingClientRect();
  const after = drag.x > r.left + r.width / 2;
  over.classList.add(after ? 'is-after' : 'is-before');
  drag.target = after ? over.nextElementSibling?.dataset.id ?? null : over.dataset.id;
}

function endDrag(drop) {
  clearInterval(drag.timer);
  drag.ghost.remove();
  board.querySelectorAll('.is-before,.is-after,.is-moving').forEach((c) => c.classList.remove('is-before', 'is-after', 'is-moving'));
  const { ids, target } = drag;
  drag = null;
  if (!drop || target === undefined) return;
  const byId = new Map(now.pages.map((p) => [p.id, p]));
  const order = moveBefore([...byId.keys()], ids, target);
  if (order.some((id, i) => id !== now.pages[i].id)) change({ pages: order.map((id) => byId.get(id)) }, { keepPicked: true });
}

/** 고른 쪽을 한 칸 앞·뒤로 (끌기 어려울 때) */
export function nudge(dir) {
  const pages = [...now.pages];
  const at = pages.flatMap((p, i) => (picked.has(p.id) ? [i] : []));
  if (dir > 0) at.reverse();
  for (const i of at) {
    const to = i + dir;
    if (to < 0 || to >= pages.length || picked.has(pages[to].id)) continue;
    [pages[i], pages[to]] = [pages[to], pages[i]];
  }
  change({ pages }, { keepPicked: true });
}

export function setupBoard(el, handlers) {
  board = el;
  hooks = handlers;
  let press = null;
  let justDragged = false;
  const cancel = () => { clearTimeout(press?.timer); press = null; };
  board.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.pt-card');
    justDragged = false;
    if (!card || e.button || e.target.closest('.pt-card-tools')) return;
    press = { card, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' };
    if (press.touch) press.timer = setTimeout(() => { startDrag(card, e); press = null; }, 380);
  });
  addEventListener('pointermove', (e) => {
    if (drag) { moveDrag(e); return; }
    if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) return;
    if (press.touch) cancel(); else { startDrag(press.card, e); press = null; }
  });
  const stop = (drop) => () => { if (drag) { justDragged = true; endDrag(drop); setTimeout(() => { justDragged = false; }, 50); } cancel(); };
  addEventListener('pointerup', stop(true));
  addEventListener('pointercancel', () => { if (!drag) cancel(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) stop(false)(); });
  // 끄는 동안 화면이 같이 밀리지 않게 (손가락)
  board.addEventListener('touchmove', (e) => { if (drag) { e.preventDefault(); moveDrag(e.touches[0]); } }, { passive: false });
  addEventListener('touchend', stop(true));
  board.addEventListener('contextmenu', (e) => { if (drag || press?.touch) e.preventDefault(); });
  board.addEventListener('dragstart', (e) => e.preventDefault());
  let lastPick = null;
  board.addEventListener('click', (e) => {
    const card = e.target.closest('.pt-card');
    if (!card || justDragged) return;
    const act = e.target.closest('[data-do]')?.dataset.do;
    if (act) { hooks[act](card.page); return; }
    const id = card.dataset.id;
    const ids = now.pages.map((p) => p.id);
    if (e.shiftKey && lastPick && ids.includes(lastPick)) {
      const [a, b] = [ids.indexOf(lastPick), ids.indexOf(id)].sort((x, y) => x - y);
      ids.slice(a, b + 1).forEach((x) => picked.add(x));
    } else if (!picked.delete(id)) picked.add(id);
    lastPick = id;
    hooks.picked();
  });
}
