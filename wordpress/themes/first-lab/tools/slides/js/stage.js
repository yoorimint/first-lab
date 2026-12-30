// 발표 화면: 화면 가득 보여 주기, 연습하기(메모·시간)
const $ = (id) => document.getElementById(id);
const stage = () => $('stage');
let now = null; // { count, paint(canvas, i, 폭), noteOf(i), at, began }
let clock = 0;
let quiet = 0;

const time = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
function draw() {
  if (!now) return;
  const { at, count, practice } = now;
  now.paint($('stageView'), at);
  $('stageView').setAttribute('aria-label', now.titleOf(at));
  $('stageWhere').textContent = `${at + 1} / ${count}`;
  $('stagePrev').disabled = at === 0;
  $('stageNext').textContent = at === count - 1 ? '마지막 장' : '다음';
  $('stageNext').disabled = at === count - 1;
  $('stageTurn').hidden = innerWidth >= innerHeight;
  $('stageNote').hidden = !practice;
  $('stageText').textContent = now.noteOf(at) || "이 장에는 메모가 없어요. 글에 '메모: 말할 내용'을 적으면 여기에 나와요";
}
function go(step) {
  const to = Math.max(0, Math.min(now.count - 1, now.at + step));
  if (to === now.at) return;
  now.at = to;
  draw();
}
/** 가만히 있으면 단추를 숨김 (메모를 보며 연습할 때는 그대로) */
function stir() {
  stage().classList.remove('is-quiet');
  clearTimeout(quiet);
  if (!now?.practice) quiet = setTimeout(() => stage().classList.add('is-quiet'), 2600);
}
export function openStage(set) {
  now = { ...set, began: Date.now() };
  stage().hidden = false; // dialog 는 브라우저가 전체 화면을 막아서 보통 칸으로
  still(true);
  draw();
  stir();
  stage().focus();
  $('stageTime').textContent = now.practice ? '0:00' : '';
  if (now.practice) clock = setInterval(() => { $('stageTime').textContent = time(Date.now() - now.began); }, 500);
  Promise.resolve(stage().requestFullscreen?.()).then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); // 아이폰 사파리는 창 그대로 보여 줌
  navigator.wakeLock?.request('screen').then((lock) => { if (now) now.lock = lock; else lock.release(); }).catch(() => {});
}
/** 뒤의 화면은 눌리지도 굴러가지도 않게 */
function still(on) {
  for (const el of stage().parentElement.children) if (el !== stage()) el.inert = on;
  document.documentElement.style.overflow = on ? 'hidden' : '';
}
function close() {
  if (!now) return;
  stage().hidden = true;
  still(false);
  clearInterval(clock);
  clearTimeout(quiet);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  now?.lock?.release();
  now?.onClose(now.at, now.practice ? time(Date.now() - now.began) : '');
  now = null;
}
export function setupStage() {
  const KEYS = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1, Home: -999, End: 999 };
  document.addEventListener('keydown', (e) => {
    if (!now) return;
    if (e.key === 'Escape') { close(); return; }
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button')) return;
    if (KEYS[e.key]) { e.preventDefault(); go(KEYS[e.key]); }
  });
  let hidden = false; // 단추가 숨은 채로 눌렀는지
  stage().addEventListener('pointerdown', () => { hidden = stage().classList.contains('is-quiet'); }, true);
  $('stageView').addEventListener('click', (e) => {
    if (hidden && e.clientY > innerHeight * 0.8) { stir(); return; } // 숨은 단추 자리를 누르면 넘기지 말고 단추부터 보여 줌
    const near = e.clientX < innerWidth * 0.25;
    go(near ? -1 : 1);
    stir();
  });
  $('stagePrev').addEventListener('click', () => { go(-1); stir(); });
  $('stageNext').addEventListener('click', () => { go(1); stir(); });
  $('stageEnd').addEventListener('click', close);
  stage().addEventListener('pointermove', stir);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && now?.wasFull) close(); if (now) now.wasFull = Boolean(document.fullscreenElement); });
  addEventListener('resize', draw);
}
