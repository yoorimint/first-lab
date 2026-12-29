// 읽은 표를 화면에서 고치기. 칸을 누르면 사진에서 그 자리를 보여 줌
import { asNumber } from '../../pdf/js/text.js';

export const DOUBT = 0.88; // 이보다 자신 없게 읽은 칸은 노랗게
const $ = (id) => document.getElementById(id);
const body = $('table').tBodies[0];
let page = null; // { canvas, rows: [[{text, sure, box}]], past: 되돌릴 옛 모습들 }
let at = null; // 지금 고치는 칸 [줄, 칸]
let changed = () => {};

export const isDoubt = (c) => !!c.text && c.sure < DOUBT;
const blank = () => ({ text: '', sure: 1 });
const widthOf = (rows) => Math.max(1, ...rows.map((r) => r.length));

export function show(next) {
  page = next;
  at = null;
  $('undo').hidden = !page.past?.length;
  $('photo').width = page.canvas.width;
  $('photo').height = page.canvas.height;
  $('photo').getContext('2d').drawImage(page.canvas, 0, 0);
  draw();
  look(null);
}

function draw() {
  const wide = widthOf(page.rows);
  body.replaceChildren(...page.rows.map((row, r) => {
    const tr = document.createElement('tr');
    while (row.length < wide) row.push(blank());
    const title = wide > 1 && row[0].text && !row[0].box && row.every((c, i) => !i || !c.text); // 표 위아래의 제목·비고 줄은 한 칸으로 길게
    tr.append(...Array.from({ length: title ? 1 : wide }, (_, c) => {
      const cell = row[c];
      const td = document.createElement('td');
      td.contentEditable = 'true';
      td.enterKeyHint = 'next';
      td.textContent = cell.text;
      td.spot = [r, c];
      if (title) td.colSpan = wide;
      dress(td, cell);
      return td;
    }));
    return tr;
  }));
  changed();
}

function dress(td, cell) {
  td.classList.toggle('is-doubt', isDoubt(cell));
  td.classList.toggle('is-number', asNumber(cell.text) !== null);
  td.classList.toggle('is-long', cell.text.length > 12);
  td.classList.toggle('is-code', /^[\d\s.,:/()+-]+$/.test(cell.text)); // 전화번호·날짜는 줄을 바꾸지 않음
}

/** 사진에서 그 칸을 크게. 칸이 없으면 사진 전체 */
export function look(box) {
  const [view, photo, spot] = [$('view'), $('photo'), $('spot')];
  const [W, H] = [view.clientWidth, view.clientHeight];
  const whole = Math.min(W / photo.width, H / photo.height);
  const k = box ? Math.max(whole, Math.min((W * 0.8) / box.w, (H * 0.55) / box.h, 1.6)) : whole;
  const place = (size, room, middle) => (size * k <= room ? (room - size * k) / 2 : Math.min(0, Math.max(room - size * k, room / 2 - middle * k)));
  const x = place(photo.width, W, box ? box.x + box.w / 2 : 0);
  const y = place(photo.height, H, box ? box.y + box.h / 2 : 0);
  photo.style.transform = `translate(${x}px,${y}px) scale(${k})`;
  spot.hidden = !box;
  if (box) Object.assign(spot.style, { transform: `translate(${x + box.x * k - 3}px,${y + box.y * k - 3}px)`, width: `${box.w * k + 6}px`, height: `${box.h * k + 6}px` });
}

const tdAt = ([r, c]) => body.rows[r]?.cells[c];
const cellAt = ([r, c]) => page.rows[r]?.[c];

/** 지울 줄을 알아보게: 가로줄은 누른 칸(비었으면 첫 글자), 세로줄은 맨 위 칸 이름 */
export function namesOf(rows, [r, c]) {
  const named = (cell, spare) => (cell?.text ? `'${cell.text.replace(/\s+/g, ' ').slice(0, 12)}'` : spare);
  const head = rows.find((row) => row.filter((x) => x.text).length > 1);
  return [named(rows[r][c].text ? rows[r][c] : rows[r].find((x) => x.text), '빈'), named(head?.[c], '이')];
}

/* ---------- 줄·칸 넣고 지우기 ---------- */
const undo = () => { const old = page.past?.pop(); if (old) show(Object.assign(page, old)); };

const EDITS = {
  addRow: (rows, r) => rows.splice(r + 1, 0, Array.from({ length: widthOf(rows) }, blank)),
  dropRow: (rows, r) => rows.length > 1 && rows.splice(r, 1),
  addCol: (rows, _, c) => rows.forEach((row) => row.splice(c + 1, 0, blank())),
  dropCol: (rows, _, c) => widthOf(rows) > 1 && rows.forEach((row) => row.splice(c, 1)),
};

/** 바꾸기 전 모습을 남겨 둠. 다시 읽기도 되돌릴 수 있게 사진까지 */
export function keep() {
  const { past = [], ...rest } = page;
  page.past = [...past.slice(-29), { ...rest, rows: page.rows.map((r) => r.map((c) => ({ ...c }))) }];
  $('undo').hidden = false;
}

export { undo };

export function setupSheet({ toast, onChange }) {
  changed = onChange;
  let before = '';
  let tapped = false;
  body.addEventListener('pointerdown', () => { tapped = true; });
  body.addEventListener('focusin', (e) => { at = e.target.spot; before = e.target.innerText; look(cellAt(at)?.box ?? null); e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!tapped) getSelection().selectAllChildren(e.target); // 단추·자판으로 옮겨 온 칸은 엑셀처럼 바로 치면 바뀜
    tapped = false;
  });
  body.addEventListener('focusout', (e) => {
    const [cell, text] = [cellAt(e.target.spot), e.target.innerText.replace(/\n$/, '')];
    if (!cell || (text === before.replace(/\n$/, '') && !isDoubt(cell))) return;
    if (text !== cell.text) keep();
    Object.assign(cell, { text, sure: 1 }); // 사람이 보거나 고친 칸은 맞는 것으로
    dress(e.target, cell);
    changed();
  });
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    const [r, c] = e.target.spot;
    (tdAt([r + 1, c]) ?? e.target).focus();
  });
  body.addEventListener('paste', (e) => { e.preventDefault(); e.stopPropagation(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  $('lines').addEventListener('click', () => {
    if (!at) { toast('먼저 표에서 그 줄의 칸을 하나 누르세요'); return; }
    const [row, col] = namesOf(page.rows, at);
    document.querySelector('[data-edit=dropRow]').textContent = `${row} 가로줄 지우기`;
    document.querySelector('[data-edit=dropCol]').textContent = `${col} 세로줄 지우기`;
    $('edit').showModal();
  });
  $('editCancel').addEventListener('click', () => $('edit').close());
  for (const b of document.querySelectorAll('[data-edit]')) b.addEventListener('click', () => {
    keep();
    EDITS[b.dataset.edit](page.rows, ...at);
    at = null; // 고른 칸을 풀어 둠: 잇달아 눌러 다음 사람까지 지우는 일이 없게
    $('edit').close();
    draw();
    look(null);
    toast(b.dataset.edit.startsWith('drop') ? b.textContent.replace(/지우기$/, '지웠어요') : '빈 줄을 넣었어요', true);
  });
  $('undo').addEventListener('click', undo);
  $('nextDoubt').addEventListener('click', () => {
    const list = [...body.querySelectorAll('.is-doubt')];
    if (!list.length) return;
    const now = list.findIndex((td) => at && (td.spot[0] > at[0] || (td.spot[0] === at[0] && td.spot[1] > at[1])));
    tapped = false;
    list[Math.max(0, now)].focus({ preventScroll: true });
  });
  addEventListener('resize', () => page && look(at ? cellAt(at)?.box ?? null : null));
}
