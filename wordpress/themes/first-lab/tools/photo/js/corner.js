// 표의 네 귀퉁이를 손으로 맞추는 창
import { flatSize } from './image.js';

const $ = (id) => document.getElementById(id);
let corners = [];
let photo = null;
let done = () => {};

function draw() {
  const paper = $('cnPaper');
  const stage = $('cnStage');
  const k = Math.min((stage.clientWidth - 40) / photo.width, (stage.clientHeight - 60) / photo.height);
  const canvas = paper.querySelector('canvas');
  [canvas.width, canvas.height] = [photo.width, photo.height];
  canvas.getContext('2d').drawImage(photo, 0, 0);
  Object.assign(paper.style, { width: `${photo.width * k}px`, height: `${photo.height * k}px` });
  Object.assign(canvas.style, { width: '100%', height: '100%' });
  paper.querySelector('svg').setAttribute('viewBox', `0 0 ${photo.width} ${photo.height}`);
  place();
}

function place() {
  $('cnPaper').querySelector('polygon').setAttribute('points', corners.map((p) => `${p.x},${p.y}`).join(' '));
  $('cnPaper').querySelectorAll('button').forEach((b, i) => Object.assign(b.style, { left: `${(corners[i].x / photo.width) * 100}%`, top: `${(corners[i].y / photo.height) * 100}%` }));
}

/** turn(그림) → 옆으로 돌린 그림과 귀퉁이를 돌려주는 함수, next(그림, 귀퉁이) 다시 읽기 */
export function openCorner(image, start, next) {
  [photo, corners, done] = [image, start.map((p) => ({ ...p })), next];
  $('corner').showModal();
  draw();
}

function turned() {
  const canvas = Object.assign(document.createElement('canvas'), { width: photo.height, height: photo.width });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.translate(photo.height, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(photo, 0, 0);
  const moved = corners.map((p) => ({ x: photo.height - p.y, y: p.x }));
  [photo, corners] = [canvas, [moved[3], moved[0], moved[1], moved[2]]]; // 왼아래가 왼위로 옴
  draw();
}

export function setupCorner(toast) {
  const paper = $('cnPaper');
  ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'].forEach((name, i) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', ariaLabel: `${name} 귀퉁이` });
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); e.preventDefault(); });
    b.addEventListener('pointermove', (e) => {
      if (!b.hasPointerCapture(e.pointerId)) return;
      const r = paper.getBoundingClientRect();
      const inside = (v, max) => Math.min(max, Math.max(0, v));
      corners[i] = { x: inside(((e.clientX - r.left) / r.width) * photo.width, photo.width), y: inside(((e.clientY - r.top) / r.height) * photo.height, photo.height) };
      place();
    });
    b.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!move) return;
      e.preventDefault();
      corners[i] = { x: corners[i].x + move[0] * 4, y: corners[i].y + move[1] * 4 };
      place();
    });
    paper.append(b);
  });
  $('cnTurn').addEventListener('click', turned);
  $('cnCancel').addEventListener('click', () => $('corner').close());
  $('cnDone').addEventListener('click', () => {
    const { width, height } = flatSize(corners);
    const crossed = corners.some((p, i) => { const [a, b] = [corners[(i + 1) % 4], corners[(i + 2) % 4]]; return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x) <= 0; });
    if (crossed || width < 40 || height < 40) { toast('동그라미가 서로 엇갈렸어요. 귀퉁이 순서대로 놓아 주세요'); return; }
    $('corner').close();
    done(photo, corners);
  });
  addEventListener('resize', () => $('corner').open && draw());
}
