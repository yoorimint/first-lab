// 화면 묶기: 담을 것 고르기 → 권한 → 녹화 → 앞뒤 자르기 → 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { cut, openMovie } from '../../video/js/movie.js';
import { length } from '../../video/js/plan.js';
import { askMe, askScreen, canMix, canShare, letGo, start } from './recorder.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const player = $('player');
const last = shelf('fl-record', 'last'); // 마지막 녹화 하나는 저장을 잊어도 남아 있게
const TITLE = document.title;
const EXACT = 120; // 이보다 짧으면 고른 순간에 딱 맞춰 새로 만듦. 길면 화질 그대로 옮겨 담음 (1초 안쪽으로 앞에서 시작)
const QUIET = 5; // 이만큼(초) 목소리가 안 들리면 알려 줌

const show = (id) => { for (const s of ['start', 'live', 'cut']) $(s).hidden = s !== id; };
const clockOf = (s) => { const n = Math.floor(s); const [h, m, r] = [Math.floor(n / 3600), Math.floor(n / 60) % 60, String(n % 60).padStart(2, '0')]; return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
const nameNow = () => { const d = new Date(); const two = (n) => String(n).padStart(2, '0'); return `화면 녹화 ${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`; };

/* ---------- 녹화 ---------- */
let rec = null;
let ticking;
let made = null; // { blob, name, seconds, from, to }

async function begin(job) {
  const want = { voice: job !== 'screen', face: job === 'face', sound: $('sound').checked };
  let me = null;
  try {
    me = await askMe(want);
    let screen = await askScreen(want);
    if (screen === 'again') screen = await askAgain(want); // 마이크를 허용하는 사이 시간이 지나면 브라우저가 한 번 더 누르게 함
    if (!screen) { letGo(me); toast('녹화할 화면을 고르지 않았어요'); return; }
    const mirror = !canMix() || screen.getVideoTracks()[0].getSettings().displaySurface === 'monitor'; // 전체 화면이면 미리보기 속에 미리보기가 끝없이 찍힘
    rec = await busy('녹화를 준비하는 중', () => start({ screen, me }, { side: Number($('side').value), view: mirror ? null : $('view'), onEnd: finish }));
    if (!rec) { letGo(screen, me); return; }
    $('view').hidden = mirror;
    openLive(want, screen.getAudioTracks().length > 0);
  } catch (e) { letGo(me); toast(reason(e), false, 9000); }
}
const askAgain = (want) => new Promise((ok, fail) => {
  let picked = false;
  askOptions({ name: '이제 녹화할 화면을 고르세요', button: '화면 고르기', fields: [] }, () => { picked = true; askScreen(want).then((s) => ok(s === 'again' ? null : s), fail); });
  $('ask').addEventListener('close', () => setTimeout(() => { if (!picked) ok(null); }, 0), { once: true });
});

function openLive(want, heard) {
  show('live');
  $('ear').hidden = !want.voice;
  $('where').hidden = !rec.face;
  warn(want.face && !rec.face ? '이 브라우저에서는 얼굴을 못 담아요. 화면과 목소리만 녹화하고 있어요.' : want.sound && !heard ? "컴퓨터 소리는 안 담기고 있어요. 필요하면 다시 시작해, 화면을 고르는 창에서 '오디오 공유'를 켜세요." : '');
  place('right');
  hold(false);
  let loud = !want.voice;
  ticking = setInterval(() => {
    const s = rec.seconds();
    const level = rec.level();
    $('clock').textContent = clockOf(s);
    $('size').textContent = rec.size() > 1e5 ? fileSize(rec.size()) : '';
    $('level').style.width = `${Math.round(level * 100)}%`;
    document.title = `${rec.paused ? '멈춤' : '● 녹화 중'} ${clockOf(s)}`;
    if (level > 0.03 && !loud) { loud = true; if (/목소리가/.test($('warn').textContent)) warn(''); }
    if (!loud && s > QUIET && $('warn').hidden) warn('목소리가 안 들리고 있어요. 마이크가 켜져 있는지 보세요.');
  }, 200);
  root.scrollIntoView({ block: 'start' });
}
function warn(text) { $('warn').textContent = text; $('warn').hidden = !text; }
function place(corner) { rec.corner(corner); for (const b of $('where').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.corner === corner); }
function hold(on) {
  if (on) rec.pause(); else if (rec.paused) rec.resume();
  $('hold').textContent = on ? '이어서 녹화' : '잠깐 멈추기';
  $('state').textContent = on ? '멈춤' : '녹화 중';
  $('live').classList.toggle('is-held', on);
}
function close() { clearInterval(ticking); document.title = TITLE; rec = null; }

async function finish() {
  if (!rec) return;
  const now = rec;
  const seconds = now.seconds();
  close();
  const blob = await busy('영상을 마무리하는 중', () => now.finish());
  if (!blob) { await openStart(); return; }
  const name = nameNow();
  if (!await last.put({ blob, name, seconds, at: Date.now() })) console.warn('지난 녹화를 남기지 못함');
  openCut({ blob, name, seconds });
}

/* ---------- 앞뒤 자르기와 저장 ---------- */
function openCut({ blob, name, seconds }) {
  made = { blob, name, seconds, from: 0, to: seconds };
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(blob);
  player.onloadedmetadata = () => { if (Number.isFinite(player.duration)) { made.seconds = player.duration; if (made.to >= seconds - 0.01) made.to = player.duration; drawRange(); } };
  show('cut');
  drawRange();
}
const isCut = () => made.from > 0.05 || made.to < made.seconds - 0.05;
function drawRange() {
  $('range').textContent = isCut() ? `${clockOf(made.from)}부터 ${clockOf(made.to)}까지 쓰기 (${length(made.to - made.from)})` : `${length(made.seconds)}, ${fileSize(made.blob.size)}`;
  $('save').textContent = isCut() ? '잘라서 저장하기' : '저장하기';
  $('all').hidden = !isCut();
}
function trim(edge) {
  const at = player.currentTime;
  const next = { ...made, [edge]: at };
  if (next.to - next.from < 0.5) { toast(edge === 'from' ? '끝보다 앞쪽에서 멈추고 눌러 주세요' : '시작보다 뒤쪽에서 멈추고 눌러 주세요'); return; }
  made = next;
  drawRange();
}
async function save() {
  player.pause();
  const { name, from, to } = made;
  let { blob } = made;
  if (isCut()) {
    let halt;
    const done = await busy('자르는 중', async () => { const movie = await openMovie(new File([blob], `${name}.mp4`, { type: blob.type })); return cut(movie, { from, to, exact: to - from <= EXACT, sound: true }, { onProgress: (r) => progress(r), onCancel: (f) => { halt = f; } }); }, { stop: () => halt?.() });
    if (!done) return;
    blob = done.blob;
  }
  showResult([{ name: `${name}.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`, blob }], { save: true });
}

/* ---------- 첫 화면 ---------- */
async function openStart() {
  show('start');
  player.removeAttribute('src');
  const [name, at, seconds] = await Promise.all(['name', 'at', 'seconds'].map((k) => last.get(k)));
  $('kept').hidden = !name;
  if (name) $('keptName').textContent = `지난번 녹화 (${dayOf(at)}, ${length(seconds)})`;
}

setupUi({});
for (const b of $('jobs').querySelectorAll('button')) b.addEventListener('click', () => begin(b.dataset.job));
$('finish').addEventListener('click', finish);
$('hold').addEventListener('click', () => hold(!rec.paused));
$('throw').addEventListener('click', () => askOptions({ name: '지금 녹화를 버릴까요?', hint: '되돌릴 수 없어요.', button: '버리기' }, async () => { const now = rec; close(); now?.cancel(); await openStart(); }));
for (const b of $('where').querySelectorAll('button')) b.addEventListener('click', () => place(b.dataset.corner));
$('from').addEventListener('click', () => trim('from'));
$('to').addEventListener('click', () => trim('to'));
$('all').addEventListener('click', () => { Object.assign(made, { from: 0, to: made.seconds }); drawRange(); });
$('save').addEventListener('click', save);
$('again').addEventListener('click', openStart);
$('keptOpen').addEventListener('click', async () => { const [blob, name, seconds] = await Promise.all(['blob', 'name', 'seconds'].map((k) => last.get(k))); if (blob) openCut({ blob, name, seconds }); else toast('지난 녹화를 찾지 못했어요'); });
$('keptDrop').addEventListener('click', () => askOptions({ name: '지난번 녹화를 지울까요?', hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await last.clear(); await openStart(); toast('지웠어요'); }));
window.addEventListener('beforeunload', (e) => { if (rec) e.preventDefault(); });
$('noway').hidden = canShare();
$('jobs').hidden = $('more').hidden = !canShare();
openStart().then(() => root.classList.add('is-ready'));
