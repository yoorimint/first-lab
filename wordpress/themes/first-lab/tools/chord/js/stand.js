// 연주하며 보기: 저절로 내려가는 악보, 화면이 꺼지지 않게
import { toast } from '../../pdf/js/ui.js';
import { halvesOf } from './halves.js';

const $ = (id) => document.getElementById(id);
const PACES = [6, 10, 15, 22, 30, 40, 55, 75]; // 1초에 내려가는 점
let pace = 2;
let isRunning = false;
let isBig = false;
let awake = null;
let end = () => {};
let tell = () => {}; // 빠르기나 크기를 바꾸면 알릴 곳
let sheets = [];
const isNarrow = () => innerWidth < 760 && innerHeight > innerWidth;
let place = 0; // 소수점까지 (scrollTop 은 정수로 잘리는 브라우저가 있음)

function show() {
  $('standRun').textContent = isRunning ? '멈추기' : '저절로 내리기';
  $('standPace').textContent = `빠르기 ${pace + 1}`;
  $('standSlow').disabled = pace === 0;
  $('standFast').disabled = pace === PACES.length - 1;
  $('standZoom').textContent = isBig ? '작게 보기' : '크게 보기';
}
/** 휴대폰을 세워 크게 보면 오선 한 줄을 둘로 나눠 놓고, 그 밖에는 그림을 키움 */
function lay() {
  const isHalved = isBig && isNarrow();
  const list = sheets.map((page) => (isHalved ? (page.halves ??= halvesOf(page.canvas, page.spots) ?? page.canvas) : page.canvas));
  for (const canvas of list) canvas.className = 'cd-sheet';
  $('standSheets').replaceChildren(...list);
  $('standSheets').classList.toggle('is-big', isBig && !(isHalved && list.some((canvas, i) => canvas !== sheets[i].canvas)));
}
function run(isOn) {
  isRunning = isOn;
  show();
  if (!isOn) return;
  const box = $('standSheets');
  if (box.scrollHeight <= box.clientHeight * 1.06) { run(false); toast("악보가 한 화면에 다 보여요. '크게 보기'를 누르면 내려가며 볼 수 있어요"); return; }
  if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) box.scrollTop = 0; // 끝까지 갔으면 처음부터
  place = box.scrollTop;
  let last = performance.now();
  const step = (now) => {
    if (!isRunning) return;
    if (Math.abs(box.scrollTop - place) > 3) place = box.scrollTop; // 손으로 옮겼으면 거기서부터
    place += (PACES[pace] * Math.min(200, now - last)) / 1000;
    last = now;
    box.scrollTop = place;
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 1) { run(false); return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** pages: 놓을 쪽들 [{ canvas, spots }], onEnd: 그만 볼 때 */
export async function openStand(pages, onEnd) {
  end = onEnd;
  sheets = pages;
  lay();
  $('stand').hidden = false;
  $('standSheets').scrollTop = 0;
  document.documentElement.classList.add('mm-lock');
  run(false);
  $('standSheets').focus({ preventScroll: true });
  try { awake = await navigator.wakeLock?.request('screen'); } catch { awake = null; }
}
export function setStand(kept) { isBig = Boolean(kept.isBig); setPace(kept.pace); }
function setPace(n) { pace = Math.min(PACES.length - 1, Math.max(0, Number(n) || 0)); show(); }
export function closeStand() {
  run(false);
  $('stand').hidden = true;
  $('standSheets').replaceChildren();
  sheets = [];
  awake?.release().catch(() => {});
  awake = null;
  end();
}
/** onChange({ pace, isBig }): 빠르기나 크기를 바꾸면 불림 (다음에도 그대로 쓰게) */
export function setupStand(onChange) {
  tell = () => onChange({ pace, isBig });
  addEventListener('resize', () => { if (sheets.length && isBig) lay(); });
  $('standRun').addEventListener('click', () => run(!isRunning));
  $('standSlow').addEventListener('click', () => { setPace(pace - 1); tell(); });
  $('standFast').addEventListener('click', () => { setPace(pace + 1); tell(); });
  $('standZoom').addEventListener('click', () => { const box = $('standSheets'); const at = box.scrollTop / box.scrollHeight; isBig = !isBig; $('toast').hidden = true; lay(); show(); tell(); box.scrollTop = at * box.scrollHeight; });
  $('standEnd').addEventListener('click', closeStand);
  $('stand').addEventListener('keydown', (e) => {
    const box = $('standSheets');
    if (e.key === 'Escape') { closeStand(); return; }
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); run(!isRunning); return; }
    const by = { PageDown: 0.85, ArrowRight: 0.85, PageUp: -0.85, ArrowLeft: -0.85 }[e.key]; // 블루투스 페달은 이 자판을 보냄
    if (by) { e.preventDefault(); box.scrollBy({ top: box.clientHeight * by, behavior: 'smooth' }); }
  });
}
