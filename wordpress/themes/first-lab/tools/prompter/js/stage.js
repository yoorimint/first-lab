// 대본을 크게 늘어놓고, 읽는 자리(소리 번호)에 맞춰 부드럽게 올림. 마이크나 빠르기는 모름
const box = document.getElementById('stage');
const sheet = document.getElementById('sheet');
const HAND = 350; // ms. 손으로 민 뒤 이만큼 가만히 있으면 거기서부터
const SOFT = 7; // 클수록 빨리 따라붙음

let script = null;
let spans = []; // 낱말마다의 자리
let rows = []; // 화면의 줄 [{ y, unit: 그 줄 첫 소리 }]
let starts = []; // 낱말마다 첫 소리
let shown = 0; // 읽은 것으로 칠한 낱말 수
let line = 0.3; // 읽는 줄의 높이 (화면의 몇 할)
let tall = 0; // 한 줄의 높이. 읽는 줄이 위로 올라가다 잘리지 않을 만큼은 내려 둠
let handAt = 0;
let moved = () => {};

const last = () => script.units.length;
const lineY = () => Math.min(box.clientHeight * 0.6, Math.max(box.clientHeight * line, tall * 1.6));

/** 줄마다 높이와 첫 소리. 글자 크기나 화면이 바뀌면 다시 */
export function measure() {
  if (!script) return;
  tall = parseFloat(getComputedStyle(sheet).lineHeight);
  sheet.style.paddingTop = `${lineY()}px`;
  sheet.style.paddingBottom = `${box.clientHeight - lineY()}px`;
  rows = [];
  spans.forEach((el, i) => {
    if (script.words[i].aside) return;
    const y = el.offsetTop + el.offsetHeight / 2;
    if (!rows.length || y - rows.at(-1).y > el.offsetHeight / 2) rows.push({ y, unit: starts[i] });
  });
  if (rows.length) rows.push({ y: rows.at(-1).y + tall * 0.3, unit: last() }); // 다 읽어도 마지막 줄은 남김
}
const between = (from, to, value) => { let i = rows.findIndex((row) => row[from] > value) - 1; if (i < 0) i = value < (rows[0]?.[from] ?? 0) ? 0 : rows.length - 2; const [a, b] = [rows[i], rows[i + 1]]; if (!b) return 0; return a[to] + (b[to] - a[to]) * Math.min(1, Math.max(0, (value - a[from]) / ((b[from] - a[from]) || 1))); };
/** 그 소리를 읽을 때 화면의 위쪽 끝. 읽는 줄은 다 읽을 때까지 잘리지 않게 잡아 둠. 처음에는 '(손 흔들며)' 같은 첫머리 글도 보이게 */
function yOf(unit) {
  if (unit <= 0) return 0;
  const row = rows[Math.max(0, rows.findIndex((r) => r.unit > unit) - 1)];
  return Math.min(between('unit', 'y', unit) - lineY(), (unit >= last() ? rows.at(-2) : row).y - tall * 0.55);
}
const unitAt = (y) => between('y', 'unit', y + lineY());

function paint(unit) {
  const isRead = (i) => starts[i] < unit && (starts[i + 1] ?? last()) <= unit;
  let n = shown;
  while (n < starts.length && isRead(n)) n += 1;
  while (n > 0 && !isRead(n - 1)) n -= 1;
  for (; shown < n; shown += 1) spans[shown].classList.add('is-read');
  for (; shown > n; shown -= 1) spans[shown - 1].classList.remove('is-read');
}

export const isByHand = () => performance.now() - handAt < HAND;
/** 읽는 자리를 unit 으로. seconds: 지난번부터 지난 시간 (없으면 바로) */
export function moveTo(unit, seconds = 0) {
  paint(unit);
  if (isByHand() || !rows.length) return;
  const goal = yOf(unit);
  const gap = goal - box.scrollTop;
  box.scrollTop = !seconds || Math.abs(gap) < 0.5 ? goal : box.scrollTop + Math.sign(gap) * Math.max(Math.min(Math.abs(gap), 0.5), Math.abs(gap) * (1 - Math.exp(-SOFT * seconds)));
}

/** made: scriptOf 의 결과 */
export function showScript(made) {
  script = made;
  shown = 0;
  starts = [];
  let u = 0;
  made.words.forEach((_, i) => { starts.push(u); while (made.units[u]?.word === i) u += 1; });
  const lines = [];
  spans = made.words.map((word, i) => {
    const el = Object.assign(document.createElement('span'), { textContent: word.text, className: word.aside ? 'is-aside' : '' });
    el.dataset.i = i;
    (lines[word.line] ??= document.createElement('p')).append(el, ' ');
    return el;
  });
  sheet.replaceChildren(...Array.from(lines, (p) => p ?? Object.assign(document.createElement('p'), { className: 'is-gap' })));
  measure();
}
export function setLine(ratio) { line = ratio; measure(); }

const LONG_WORD = 9; // 이보다 긴 낱말(주소 따위)은 끊어도 됨
const pen = document.createElement('canvas').getContext('2d');
/** 낱말이 가운데에서 안 끊기고 두 줄은 보이는 가장 큰 글자 */
export function biggest() {
  const { fontFamily, fontWeight, paddingLeft } = getComputedStyle(sheet);
  pen.font = `${fontWeight} 100px ${fontFamily}`;
  const widest = Math.max(1, ...script.words.filter(({ text, aside }) => !aside && text.length <= LONG_WORD).map(({ text }) => pen.measureText(text).width / 100));
  return Math.floor(Math.min((sheet.clientWidth - 2 * parseFloat(paddingLeft)) / widest, box.clientHeight * 0.4));
}

/** onMove(소리 번호): 손으로 밀거나 낱말을 눌러 옮겼을 때 */
export function setupStage(onMove) {
  moved = onMove;
  let settle;
  const byHand = () => { handAt = performance.now(); clearTimeout(settle); settle = setTimeout(() => { handAt = 0; moved(unitAt(box.scrollTop)); }, HAND); };
  for (const kind of ['wheel', 'touchmove']) box.addEventListener(kind, byHand, { passive: true });
  box.addEventListener('scroll', () => { if (isByHand()) byHand(); }, { passive: true }); // 손을 뗀 뒤 미끄러지는 동안
  sheet.addEventListener('click', (e) => { const el = e.target.closest('span'); if (el) moved(starts[el.dataset.i]); });
}
/** 화면의 몇 줄 위아래의 자리 */
export function stepRows(unit, by) {
  const i = Math.max(0, rows.findIndex((row) => row.unit > unit) - 1);
  return rows[Math.min(rows.length - 1, Math.max(0, (rows[0] && unit >= last() ? rows.length - 1 : i) + by))]?.unit ?? 0;
}
